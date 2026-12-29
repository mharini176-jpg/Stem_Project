import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';

import { config, REPO_ROOT } from './config.js';
import { getDb, getDbDriver, writeAuditLog } from './db.js';
import { seedDatabase } from './seed.js';
import { requireAuth, requireRole, signToken, type AuthedRequest } from './auth.js';
import { callAiService } from './aiClient.js';
import { buildCsv, buildPdfBuffer, buildXlsxBuffer, type ReportRow } from './reports.js';

const ENROLLED_PHOTOS_DIR = path.join(REPO_ROOT, 'database', 'enrolled_photos');
fs.mkdirSync(ENROLLED_PHOTOS_DIR, { recursive: true });

function saveReferencePhoto(studentId: string, dataUri: string): boolean {
  try {
    const raw = dataUri.includes(',') ? dataUri.split(',', 2)[1] : dataUri;
    const buf = Buffer.from(raw, 'base64');
    if (buf.length === 0) return false;
    fs.writeFileSync(path.join(ENROLLED_PHOTOS_DIR, `${studentId}.jpg`), buf);
    return true;
  } catch {
    return false;
  }
}

function readReferencePhoto(studentId: string): string | null {
  try {
    const p = path.join(ENROLLED_PHOTOS_DIR, `${studentId}.jpg`);
    if (!fs.existsSync(p)) return null;
    const b64 = fs.readFileSync(p).toString('base64');
    return `data:image/jpeg;base64,${b64}`;
  } catch {
    return null;
  }
}

const uid = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

// Initialize & auto-seed local SQLite DB on startup.
getDb();
seedDatabase(false);

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
  },
});

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '15mb' }));

// Health check
app.get('/api/health', async (_req: Request, res: Response) => {
  const ai = await callAiService('/health', { method: 'GET' });
  res.json({
    status: 'ok',
    service: 'faceattend-backend',
    dbDriver: getDbDriver(),
    aiService: ai.ok ? ai.data : { status: 'unavailable', error: (ai.data as any)?.error },
    timestamp: new Date().toISOString(),
  });
});

// ============================================================================
// 1. AUTHENTICATION
// ============================================================================
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required' });
    return;
  }
  const db = getDb();
  const user = db
    .prepare('SELECT id, email, passwordHash, fullName, role, isActive FROM users WHERE lower(email) = lower(?)')
    .get(parsed.data.email) as any;

  if (!user || !user.isActive || !bcrypt.compareSync(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const payload = { id: user.id, email: user.email, fullName: user.fullName, role: user.role };
  const token = signToken(payload);
  writeAuditLog({
    userId: user.id,
    actorEmail: user.email,
    action: 'LOGIN',
    resource: 'auth',
  });
  res.json({ token, user: payload });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'LOGOUT',
    resource: 'auth',
  });
  res.json({ success: true });
});

app.get('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const user = db
    .prepare('SELECT id, email, fullName, role, isDemo, createdAt FROM users WHERE id = ?')
    .get(req.user!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user });
});

// ============================================================================
// DEPARTMENTS & COURSES (helper endpoints for dropdowns)
// ============================================================================
app.get('/api/departments', requireAuth, (_req: Request, res: Response) => {
  const rows = getDb().prepare('SELECT * FROM departments ORDER BY code ASC').all();
  res.json({ data: rows });
});

app.get('/api/courses', requireAuth, (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare(
      `SELECT c.*, d.code as departmentCode, d.name as departmentName
       FROM courses c JOIN departments d ON d.id = c.departmentId
       ORDER BY c.code ASC`
    )
    .all();
  res.json({ data: rows });
});

// ============================================================================
// 2. STUDENTS
// ============================================================================
app.get('/api/students', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const departmentId = String(req.query.departmentId || '').trim();
  const year = req.query.year ? Number(req.query.year) : null;
  const section = String(req.query.section || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 12)));
  const offset = (page - 1) * pageSize;

  const where: string[] = ['1=1'];
  const params: any[] = [];
  if (search) {
    where.push('(s.fullName LIKE ? OR s.rollNumber LIKE ? OR s.email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (departmentId) {
    where.push('s.departmentId = ?');
    params.push(departmentId);
  }
  if (year) {
    where.push('s.year = ?');
    params.push(year);
  }
  if (section) {
    where.push('s.section = ?');
    params.push(section);
  }

  const sortColMap: Record<string, string> = {
    fullName: 's.fullName',
    rollNumber: 's.rollNumber',
    year: 's.year',
    createdAt: 's.createdAt',
  };
  const sortBy = sortColMap[String(req.query.sortBy || 'rollNumber')] || 's.rollNumber';
  const sortOrder = String(req.query.sortOrder || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  const whereSql = where.join(' AND ');
  const totalRow = db
    .prepare(`SELECT COUNT(*) as total FROM students s WHERE ${whereSql}`)
    .get(...params) as { total: number };

  const items = db
    .prepare(
      `SELECT s.*, d.code as departmentCode, d.name as departmentName,
              c.consentGiven,
              (SELECT COUNT(*) FROM attendance_records a WHERE a.studentId = s.id AND a.status IN ('PRESENT','LATE')) as presentCount,
              (SELECT COUNT(*) FROM attendance_records a WHERE a.studentId = s.id) as totalRecords
       FROM students s
       JOIN departments d ON d.id = s.departmentId
       LEFT JOIN consent_records c ON c.studentId = s.id
       WHERE ${whereSql}
       ORDER BY ${sortBy} ${sortOrder}
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset)
    .map((r: any) => ({
      ...r,
      isEnrolled: Boolean(r.isEnrolled),
      isDemo: Boolean(r.isDemo),
      consentGiven: Boolean(r.consentGiven),
      hasReferencePhoto: fs.existsSync(path.join(ENROLLED_PHOTOS_DIR, `${r.id}.jpg`)),
      attendancePercentage:
        r.totalRecords > 0 ? Math.round((r.presentCount / r.totalRecords) * 1000) / 10 : 0,
    }));

  res.json({
    data: items,
    pagination: {
      page,
      pageSize,
      total: totalRow.total,
      totalPages: Math.max(1, Math.ceil(totalRow.total / pageSize)),
    },
  });
});

const studentSchema = z.object({
  rollNumber: z.string().min(2),
  fullName: z.string().min(2),
  email: z.string().email(),
  departmentId: z.string().min(1),
  year: z.coerce.number().int().min(1).max(5).default(1),
  section: z.string().min(1).max(8).default('A'),
});

app.post('/api/students', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const parsed = studentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student data' });
    return;
  }
  const db = getDb();
  const id = uid('stu');
  const now = new Date().toISOString();
  try {
    db.prepare(
      `INSERT INTO students (id, rollNumber, fullName, email, departmentId, year, section, isEnrolled, isDemo, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
    ).run(id, parsed.data.rollNumber, parsed.data.fullName, parsed.data.email, parsed.data.departmentId, parsed.data.year, parsed.data.section, now, now);

    db.prepare(
      `INSERT INTO consent_records (id, studentId, consentGiven, purpose, retentionDays, updatedBy, updatedAt)
       VALUES (?, ?, 1, 'Automated Classroom Attendance (LBPH Multi-Frame Validation)', 365, ?, ?)`
    ).run(uid('con'), id, req.user!.email, now);

    writeAuditLog({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'STUDENT_CREATE',
      resource: `students/${id}`,
      details: { rollNumber: parsed.data.rollNumber },
    });

    const created = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
    res.status(201).json({ data: created });
  } catch (err: any) {
    res.status(409).json({ error: err?.message || 'Student with same roll number or email already exists' });
  }
});

app.get('/api/students/:id', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const student = db
    .prepare(
      `SELECT s.*, d.code as departmentCode, d.name as departmentName, c.consentGiven
       FROM students s
       JOIN departments d ON d.id = s.departmentId
       LEFT JOIN consent_records c ON c.studentId = s.id
       WHERE s.id = ?`
    )
    .get(String(req.params.id)) as any;

  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  const attendanceHistory = db
    .prepare(
      `SELECT a.*, ses.title as sessionTitle, ses.room, crs.code as courseCode
       FROM attendance_records a
       JOIN sessions ses ON ses.id = a.sessionId
       JOIN courses crs ON crs.id = ses.courseId
       WHERE a.studentId = ?
       ORDER BY a.markedAt DESC`
    )
    .all(student.id) as any[];

  const presentDays = attendanceHistory.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
  const absentDays = attendanceHistory.filter((r) => r.status === 'ABSENT').length;
  const attendancePercentage =
    attendanceHistory.length > 0 ? Math.round((presentDays / attendanceHistory.length) * 1000) / 10 : 0;

  res.json({
    data: {
      ...student,
      isEnrolled: Boolean(student.isEnrolled),
      consentGiven: Boolean(student.consentGiven),
      presentDays,
      absentDays,
      attendancePercentage,
      attendanceHistory: attendanceHistory.map((h) => ({
        ...h,
        isManualOverride: Boolean(h.isManualOverride),
        changeHistory: h.changeHistory ? JSON.parse(h.changeHistory) : [],
      })),
    },
  });
});

app.put('/api/students/:id', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const parsed = studentSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update data' });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(String(req.params.id)) as any;
  if (!existing) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }
  const next = { ...existing, ...parsed.data };
  db.prepare(
    `UPDATE students SET rollNumber=?, fullName=?, email=?, departmentId=?, year=?, section=?, updatedAt=? WHERE id=?`
  ).run(next.rollNumber, next.fullName, next.email, next.departmentId, next.year, next.section, new Date().toISOString(), String(req.params.id));

  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'STUDENT_UPDATE',
    resource: `students/${String(req.params.id)}`,
    details: parsed.data,
  });

  res.json({ data: db.prepare('SELECT * FROM students WHERE id = ?').get(String(req.params.id)) });
});

app.delete('/api/students/:id', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const result = db.prepare('DELETE FROM students WHERE id = ?').run(String(req.params.id));
  if (!result.changes) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }
  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'STUDENT_DELETE',
    resource: `students/${String(req.params.id)}`,
  });
  res.json({ success: true });
});

// ============================================================================
// 3. FACE ENROLLMENT
// ============================================================================
app.post('/api/enrollment/start', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const { studentId } = req.body || {};
  if (!studentId) {
    res.status(400).json({ error: 'studentId is required' });
    return;
  }
  const db = getDb();
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(studentId) as any;
  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  let lbphLabel = student.lbphLabel as number | null;
  if (!lbphLabel) {
    const maxRow = db.prepare('SELECT COALESCE(MAX(lbphLabel), 100) as maxLabel FROM students').get() as { maxLabel: number };
    lbphLabel = maxRow.maxLabel + 1;
    db.prepare('UPDATE students SET lbphLabel = ?, updatedAt = ? WHERE id = ?').run(lbphLabel, new Date().toISOString(), studentId);
  }

  const now = new Date().toISOString();
  const enrId = uid('enr');
  db.prepare(
    `INSERT INTO face_enrollments (id, studentId, lbphLabel, status, frameCount, modelVersion, createdAt, updatedAt)
     VALUES (?, ?, ?, 'IN_PROGRESS', 0, 'lbph-v1.0', ?, ?)`
  ).run(enrId, studentId, lbphLabel, now, now);

  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'ENROLLMENT_START',
    resource: `students/${studentId}`,
    details: { lbphLabel },
  });

  res.json({ enrollmentId: enrId, studentId, lbphLabel, status: 'IN_PROGRESS' });
});

app.post('/api/enrollment/capture', requireAuth, requireRole('ADMIN', 'FACULTY'), async (req: Request, res: Response) => {
  const { studentId, frame } = req.body || {};
  if (!studentId || !frame) {
    res.status(400).json({ error: 'studentId and frame are required' });
    return;
  }
  const ai = await callAiService('/detect', { body: { frame } });
  if (!ai.ok) {
    res.status(ai.status).json(ai.data);
    return;
  }
  res.json({ studentId, ...ai.data });
});

app.post('/api/enrollment/complete', requireAuth, requireRole('ADMIN', 'FACULTY'), async (req: AuthedRequest, res: Response) => {
  const { studentId, frames } = req.body || {};
  if (!studentId || !Array.isArray(frames) || frames.length === 0) {
    res.status(400).json({ error: 'studentId and non-empty frames array are required' });
    return;
  }
  const db = getDb();
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(studentId) as any;
  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  let lbphLabel = student.lbphLabel as number | null;
  if (!lbphLabel) {
    const maxRow = db.prepare('SELECT COALESCE(MAX(lbphLabel), 100) as maxLabel FROM students').get() as { maxLabel: number };
    lbphLabel = maxRow.maxLabel + 1;
  }

  const ai = await callAiService('/enroll', { body: { lbphLabel, frames } });
  if (!ai.ok) {
    res.status(ai.status).json(ai.data);
    return;
  }

  // Persist first uploaded photo locally for side-by-side live verification confirmation.
  const hasReferencePhoto = saveReferencePhoto(studentId, String(frames[0]));

  const now = new Date().toISOString();
  db.prepare('UPDATE students SET lbphLabel = ?, isEnrolled = 1, updatedAt = ? WHERE id = ?').run(lbphLabel, now, studentId);
  db.prepare(
    `INSERT INTO face_enrollments (id, studentId, lbphLabel, status, frameCount, qualityScore, modelVersion, createdAt, updatedAt)
     VALUES (?, ?, ?, 'ENROLLED', ?, ?, ?, ?, ?)`
  ).run(
    uid('enr'),
    studentId,
    lbphLabel,
    (ai.data as any).framesProcessed || frames.length,
    (ai.data as any).qualityScore || 88.0,
    (ai.data as any).modelVersion || 'lbph-v1.0',
    now,
    now
  );

  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'ENROLLMENT_COMPLETE',
    resource: `students/${studentId}`,
    details: { lbphLabel, framesProcessed: frames.length, qualityScore: (ai.data as any).qualityScore },
  });

  // Never expose raw descriptors.
  res.json({
    studentId,
    lbphLabel,
    status: 'ENROLLED',
    framesProcessed: (ai.data as any).framesProcessed || frames.length,
    qualityScore: (ai.data as any).qualityScore,
    modelVersion: (ai.data as any).modelVersion || 'lbph-v1.0',
    hasReferencePhoto,
  });
});

app.get('/api/enrollment/photo/:studentId', requireAuth, (req: Request, res: Response) => {
  const sid = String(req.params.studentId);
  const dataUrl = readReferencePhoto(sid);
  res.json({ studentId: sid, hasPhoto: Boolean(dataUrl), dataUrl });
});

app.get('/api/enrollment/status/:studentId', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const student = db
    .prepare('SELECT id, fullName, rollNumber, lbphLabel, isEnrolled FROM students WHERE id = ?')
    .get(String(req.params.studentId)) as any;
  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }
  const latest = db
    .prepare('SELECT id, lbphLabel, status, frameCount, qualityScore, modelVersion, updatedAt FROM face_enrollments WHERE studentId = ? ORDER BY updatedAt DESC LIMIT 1')
    .get(student.id);
  res.json({
    data: {
      ...student,
      isEnrolled: Boolean(student.isEnrolled),
      latestEnrollment: latest || null,
    },
  });
});

// ============================================================================
// 4. ATTENDANCE
// ============================================================================
app.get('/api/attendance/summary', requireAuth, (_req: Request, res: Response) => {
  const db = getDb();
  const totals = db
    .prepare(
      `SELECT status, COUNT(*) as count FROM attendance_records GROUP BY status`
    )
    .all() as { status: string; count: number }[];

  const map: Record<string, number> = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
  let total = 0;
  totals.forEach((t) => {
    map[t.status] = t.count;
    total += t.count;
  });
  const attendanceRate = total > 0 ? Math.round(((map.PRESENT + map.LATE) / total) * 1000) / 10 : 0;
  res.json({ data: { ...map, total, attendanceRate } });
});

app.get('/api/attendance', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const studentId = String(req.query.studentId || '').trim();
  const departmentId = String(req.query.departmentId || '').trim();
  const sessionId = String(req.query.sessionId || '').trim();
  const status = String(req.query.status || '').trim();
  const date = String(req.query.date || '').trim();
  const fromDate = String(req.query.fromDate || '').trim();
  const toDate = String(req.query.toDate || '').trim();
  const includeDemo = String(req.query.includeDemo || 'true') !== 'false';
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 15)));
  const offset = (page - 1) * pageSize;

  const where: string[] = ['1=1'];
  const params: any[] = [];
  if (!includeDemo) where.push('a.isDemo = 0');
  if (search) {
    where.push('(s.fullName LIKE ? OR s.rollNumber LIKE ? OR ses.title LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (studentId) {
    where.push('a.studentId = ?');
    params.push(studentId);
  }
  if (departmentId) {
    where.push('s.departmentId = ?');
    params.push(departmentId);
  }
  if (sessionId) {
    where.push('a.sessionId = ?');
    params.push(sessionId);
  }
  if (status) {
    where.push('a.status = ?');
    params.push(status);
  }
  if (date) {
    where.push('substr(a.markedAt, 1, 10) = ?');
    params.push(date);
  }
  if (fromDate) {
    where.push('substr(a.markedAt, 1, 10) >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    where.push('substr(a.markedAt, 1, 10) <= ?');
    params.push(toDate);
  }

  const whereSql = where.join(' AND ');
  const totalRow = db
    .prepare(
      `SELECT COUNT(*) as total
       FROM attendance_records a
       JOIN students s ON s.id = a.studentId
       JOIN sessions ses ON ses.id = a.sessionId
       WHERE ${whereSql}`
    )
    .get(...params) as { total: number };

  const items = db
    .prepare(
      `SELECT a.*, s.fullName as studentName, s.rollNumber, d.code as departmentCode,
              ses.title as sessionTitle, ses.room, crs.code as courseCode
       FROM attendance_records a
       JOIN students s ON s.id = a.studentId
       JOIN departments d ON d.id = s.departmentId
       JOIN sessions ses ON ses.id = a.sessionId
       JOIN courses crs ON crs.id = ses.courseId
       WHERE ${whereSql}
       ORDER BY a.markedAt DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset)
    .map((r: any) => ({
      ...r,
      isManualOverride: Boolean(r.isManualOverride),
      isDemo: Boolean(r.isDemo),
      changeHistory: r.changeHistory ? JSON.parse(r.changeHistory) : [],
    }));

  res.json({
    data: items,
    pagination: {
      page,
      pageSize,
      total: totalRow.total,
      totalPages: Math.max(1, Math.ceil(totalRow.total / pageSize)),
    },
  });
});

const markAttendanceSchema = z.object({
  studentId: z.string().min(1),
  sessionId: z.string().min(1),
  status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED']).default('PRESENT'),
  confidence: z.number().optional().nullable(),
  framesValidated: z.number().int().min(0).default(0),
  isManualOverride: z.boolean().default(false),
  overrideReason: z.string().optional().nullable(),
});

app.post('/api/attendance', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const parsed = markAttendanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid attendance payload' });
    return;
  }
  const d = parsed.data;
  if (!d.isManualOverride && d.framesValidated < config.requiredConsecutiveFrames) {
    res.status(400).json({
      error: `Multi-frame validation required: expected >= ${config.requiredConsecutiveFrames} consecutive frames (got ${d.framesValidated}) unless isManualOverride=true`,
    });
    return;
  }

  const db = getDb();
  const duplicate = db
    .prepare('SELECT id FROM attendance_records WHERE studentId = ? AND sessionId = ?')
    .get(d.studentId, d.sessionId);
  if (duplicate) {
    res.status(409).json({ error: 'Duplicate attendance record: student already marked for this session' });
    return;
  }

  const student = db.prepare('SELECT id, fullName, rollNumber FROM students WHERE id = ?').get(d.studentId) as any;
  const session = db.prepare('SELECT id, title FROM sessions WHERE id = ?').get(d.sessionId) as any;
  if (!student || !session) {
    res.status(404).json({ error: 'Student or session not found' });
    return;
  }

  const id = uid('att');
  const now = new Date().toISOString();
  const history = [
    {
      status: d.status,
      by: req.user!.email,
      at: now,
      note: d.isManualOverride
        ? d.overrideReason || 'Manual faculty override'
        : `Validated across ${d.framesValidated} consecutive LBPH frames`,
    },
  ];

  db.prepare(
    `INSERT INTO attendance_records
     (id, studentId, sessionId, status, confidence, framesValidated, isManualOverride, overrideReason, changeHistory, isDemo, markedAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    id,
    d.studentId,
    d.sessionId,
    d.status,
    d.confidence ?? null,
    d.framesValidated,
    d.isManualOverride ? 1 : 0,
    d.overrideReason ?? null,
    JSON.stringify(history),
    now,
    now
  );

  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: d.isManualOverride ? 'ATTENDANCE_MANUAL_MARK' : 'ATTENDANCE_AI_MARK',
    resource: `attendance/${id}`,
    details: { studentId: d.studentId, sessionId: d.sessionId, status: d.status, framesValidated: d.framesValidated },
  });

  const payload = {
    id,
    studentId: d.studentId,
    studentName: student.fullName,
    rollNumber: student.rollNumber,
    sessionId: d.sessionId,
    sessionTitle: session.title,
    status: d.status,
    confidence: d.confidence ?? null,
    framesValidated: d.framesValidated,
    isManualOverride: d.isManualOverride,
    markedAt: now,
  };
  io.emit('attendance:marked', payload);
  res.status(201).json({ data: payload });
});

// Live AI attendance upsert: creates PRESENT record, or upgrades existing ABSENT -> PRESENT after 5-frame validation.
app.post('/api/attendance/mark-live', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    studentId: z.string().min(1),
    sessionId: z.string().min(1),
    confidence: z.number().optional().nullable(),
    framesValidated: z.number().int().min(0).default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid live attendance payload' });
    return;
  }
  const d = parsed.data;
  if (d.framesValidated < config.requiredConsecutiveFrames) {
    res.status(400).json({
      error: `Multi-frame validation required: expected >= ${config.requiredConsecutiveFrames} consecutive frames (got ${d.framesValidated})`,
    });
    return;
  }

  const db = getDb();
  const student = db.prepare('SELECT id, fullName, rollNumber FROM students WHERE id = ?').get(d.studentId) as any;
  const session = db.prepare('SELECT id, title FROM sessions WHERE id = ?').get(d.sessionId) as any;
  if (!student || !session) {
    res.status(404).json({ error: 'Student or session not found' });
    return;
  }

  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT * FROM attendance_records WHERE studentId = ? AND sessionId = ?')
    .get(d.studentId, d.sessionId) as any;

  if (existing && (existing.status === 'PRESENT' || existing.status === 'LATE')) {
    res.json({
      action: 'already_present',
      data: {
        id: existing.id,
        studentId: d.studentId,
        studentName: student.fullName,
        rollNumber: student.rollNumber,
        sessionId: d.sessionId,
        sessionTitle: session.title,
        status: existing.status,
        confidence: existing.confidence,
        framesValidated: existing.framesValidated,
        markedAt: existing.markedAt,
      },
    });
    return;
  }

  if (existing) {
    const history = existing.changeHistory ? JSON.parse(existing.changeHistory) : [];
    history.push({
      previousStatus: existing.status,
      status: 'PRESENT',
      by: req.user!.email,
      at: now,
      note: `Live 5-frame LBPH match verified (upgraded from ${existing.status})`,
    });
    db.prepare(
      `UPDATE attendance_records
       SET status='PRESENT', confidence=?, framesValidated=?, isManualOverride=0, overrideReason=NULL, changeHistory=?, updatedAt=?
       WHERE id=?`
    ).run(d.confidence ?? null, d.framesValidated, JSON.stringify(history), now, existing.id);

    writeAuditLog({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'ATTENDANCE_LIVE_UPDATE',
      resource: `attendance/${existing.id}`,
      details: { studentId: d.studentId, sessionId: d.sessionId, from: existing.status, to: 'PRESENT', framesValidated: d.framesValidated },
    });

    const payload = {
      id: existing.id,
      studentId: d.studentId,
      studentName: student.fullName,
      rollNumber: student.rollNumber,
      sessionId: d.sessionId,
      sessionTitle: session.title,
      status: 'PRESENT',
      previousStatus: existing.status,
      confidence: d.confidence ?? null,
      framesValidated: d.framesValidated,
      isManualOverride: false,
      markedAt: now,
    };
    io.emit('attendance:marked', payload);
    res.json({ action: 'updated', data: payload });
    return;
  }

  const id = uid('att');
  const history = [
    {
      status: 'PRESENT',
      by: req.user!.email,
      at: now,
      note: `Validated across ${d.framesValidated} consecutive LBPH frames`,
    },
  ];
  db.prepare(
    `INSERT INTO attendance_records
     (id, studentId, sessionId, status, confidence, framesValidated, isManualOverride, overrideReason, changeHistory, isDemo, markedAt, updatedAt)
     VALUES (?, ?, ?, 'PRESENT', ?, ?, 0, NULL, ?, 0, ?, ?)`
  ).run(id, d.studentId, d.sessionId, d.confidence ?? null, d.framesValidated, JSON.stringify(history), now, now);

  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'ATTENDANCE_LIVE_MARK',
    resource: `attendance/${id}`,
    details: { studentId: d.studentId, sessionId: d.sessionId, status: 'PRESENT', framesValidated: d.framesValidated },
  });

  const payload = {
    id,
    studentId: d.studentId,
    studentName: student.fullName,
    rollNumber: student.rollNumber,
    sessionId: d.sessionId,
    sessionTitle: session.title,
    status: 'PRESENT',
    confidence: d.confidence ?? null,
    framesValidated: d.framesValidated,
    isManualOverride: false,
    markedAt: now,
  };
  io.emit('attendance:marked', payload);
  res.status(201).json({ action: 'created', data: payload });
});

app.get('/api/attendance/:id', requireAuth, (req: Request, res: Response) => {
  const row = getDb()
    .prepare(
      `SELECT a.*, s.fullName as studentName, s.rollNumber, ses.title as sessionTitle
       FROM attendance_records a
       JOIN students s ON s.id = a.studentId
       JOIN sessions ses ON ses.id = a.sessionId
       WHERE a.id = ?`
    )
    .get(String(req.params.id)) as any;
  if (!row) {
    res.status(404).json({ error: 'Attendance record not found' });
    return;
  }
  res.json({
    data: {
      ...row,
      isManualOverride: Boolean(row.isManualOverride),
      changeHistory: row.changeHistory ? JSON.parse(row.changeHistory) : [],
    },
  });
});

app.put('/api/attendance/:id', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    attendanceStatus: z.enum(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED']),
    reason: z.string().min(5, 'Reason must be at least 5 characters'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(String(req.params.id)) as any;
  if (!existing) {
    res.status(404).json({ error: 'Attendance record not found' });
    return;
  }

  const history = existing.changeHistory ? JSON.parse(existing.changeHistory) : [];
  const now = new Date().toISOString();
  history.push({
    previousStatus: existing.status,
    status: parsed.data.attendanceStatus,
    by: req.user!.email,
    at: now,
    note: parsed.data.reason,
  });

  db.prepare(
    `UPDATE attendance_records
     SET status = ?, isManualOverride = 1, overrideReason = ?, changeHistory = ?, updatedAt = ?
     WHERE id = ?`
  ).run(parsed.data.attendanceStatus, parsed.data.reason, JSON.stringify(history), now, String(req.params.id));

  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'ATTENDANCE_OVERRIDE',
    resource: `attendance/${String(req.params.id)}`,
    details: { from: existing.status, to: parsed.data.attendanceStatus, reason: parsed.data.reason },
  });

  res.json({
    data: {
      ...existing,
      status: parsed.data.attendanceStatus,
      isManualOverride: true,
      overrideReason: parsed.data.reason,
      changeHistory: history,
      updatedAt: now,
    },
  });
});

// ============================================================================
// 5. CLASSROOM SESSIONS
// ============================================================================
app.get('/api/sessions', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const status = String(req.query.status || '').trim();
  const facultyId = String(req.query.facultyId || '').trim();
  const includeDemo = String(req.query.includeDemo || 'true') !== 'false';

  const where: string[] = ['1=1'];
  const params: any[] = [];
  if (!includeDemo) where.push('ses.isDemo = 0');
  if (status) {
    where.push('ses.status = ?');
    params.push(status);
  }
  if (facultyId) {
    where.push('ses.facultyId = ?');
    params.push(facultyId);
  }

  const rows = db
    .prepare(
      `SELECT ses.*, c.code as courseCode, c.title as courseTitle, f.fullName as facultyName,
              d.code as departmentCode,
              (SELECT COUNT(*) FROM attendance_records a WHERE a.sessionId = ses.id AND a.status IN ('PRESENT','LATE')) as presentCount,
              (SELECT COUNT(*) FROM attendance_records a WHERE a.sessionId = ses.id AND a.status = 'ABSENT') as absentCount,
              (SELECT COUNT(*) FROM students) as rosterSize
       FROM sessions ses
       JOIN courses c ON c.id = ses.courseId
       JOIN faculty f ON f.id = ses.facultyId
       JOIN departments d ON d.id = c.departmentId
       WHERE ${where.join(' AND ')}
       ORDER BY CASE ses.status WHEN 'ACTIVE' THEN 0 WHEN 'PAUSED' THEN 1 WHEN 'SCHEDULED' THEN 2 ELSE 3 END, ses.scheduledAt DESC`
    )
    .all(...params);
  res.json({ data: rows });
});

app.post('/api/sessions', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    courseId: z.string().min(1),
    facultyId: z.string().min(1),
    title: z.string().min(3),
    room: z.string().min(1).default('LH-101'),
    scheduledAt: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid session payload' });
    return;
  }
  const db = getDb();
  const id = uid('ses');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO sessions (id, courseId, facultyId, title, room, status, scheduledAt, isDemo, createdAt)
     VALUES (?, ?, ?, ?, ?, 'SCHEDULED', ?, 0, ?)`
  ).run(id, parsed.data.courseId, parsed.data.facultyId, parsed.data.title, parsed.data.room, parsed.data.scheduledAt || now, now);

  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'SESSION_CREATE',
    resource: `sessions/${id}`,
    details: { title: parsed.data.title },
  });
  res.status(201).json({ data: db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) });
});

app.get('/api/sessions/:id', requireAuth, (req: Request, res: Response) => {
  const row = getDb()
    .prepare(
      `SELECT ses.*, c.code as courseCode, c.title as courseTitle, f.fullName as facultyName
       FROM sessions ses
       JOIN courses c ON c.id = ses.courseId
       JOIN faculty f ON f.id = ses.facultyId
       WHERE ses.id = ?`
    )
    .get(String(req.params.id));
  if (!row) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  res.json({ data: row });
});

app.put('/api/sessions/:id', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM sessions WHERE id = ?').get(String(req.params.id)) as any;
  if (!existing) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const title = req.body.title ?? existing.title;
  const room = req.body.room ?? existing.room;
  db.prepare('UPDATE sessions SET title=?, room=? WHERE id=?').run(title, room, String(req.params.id));
  res.json({ data: db.prepare('SELECT * FROM sessions WHERE id = ?').get(String(req.params.id)) });
});

app.post('/api/sessions/:id/start', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const now = new Date().toISOString();
  const resu = db.prepare("UPDATE sessions SET status='ACTIVE', startedAt=COALESCE(startedAt, ?) WHERE id=?").run(now, String(req.params.id));
  if (!resu.changes) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const updated = db.prepare('SELECT * FROM sessions WHERE id = ?').get(String(req.params.id));
  io.emit('session:updated', updated);
  writeAuditLog({ userId: req.user!.id, actorEmail: req.user!.email, action: 'SESSION_START', resource: `sessions/${String(req.params.id)}` });
  res.json({ data: updated });
});

app.post('/api/sessions/:id/pause', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const resu = db.prepare("UPDATE sessions SET status='PAUSED' WHERE id=?").run(String(req.params.id));
  if (!resu.changes) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const updated = db.prepare('SELECT * FROM sessions WHERE id = ?').get(String(req.params.id));
  io.emit('session:updated', updated);
  writeAuditLog({ userId: req.user!.id, actorEmail: req.user!.email, action: 'SESSION_PAUSE', resource: `sessions/${String(req.params.id)}` });
  res.json({ data: updated });
});

app.post('/api/sessions/:id/end', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(String(req.params.id)) as any;
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE sessions SET status='ENDED', endedAt=? WHERE id=?").run(now, String(req.params.id));

  let autoMarkedAbsent = 0;
  if (config.absenceMarkAfterSessionEnd) {
    const unmarked = db
      .prepare(
        `SELECT id FROM students WHERE id NOT IN (SELECT studentId FROM attendance_records WHERE sessionId = ?)`
      )
      .all(String(req.params.id)) as { id: string }[];
    const stmt = db.prepare(
      `INSERT INTO attendance_records
       (id, studentId, sessionId, status, confidence, framesValidated, isManualOverride, overrideReason, changeHistory, isDemo, markedAt, updatedAt)
       VALUES (?, ?, ?, 'ABSENT', NULL, 0, 0, 'Unmarked at session completion', ?, 0, ?, ?)`
    );
    for (const s of unmarked) {
      stmt.run(
        uid('att'),
        s.id,
        String(req.params.id),
        JSON.stringify([{ status: 'ABSENT', by: 'session-end-job', at: now, note: 'Marked absent automatically on session end' }]),
        now,
        now
      );
      autoMarkedAbsent++;
    }
  }

  const updated = db.prepare('SELECT * FROM sessions WHERE id = ?').get(String(req.params.id));
  io.emit('session:updated', updated);
  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'SESSION_END',
    resource: `sessions/${String(req.params.id)}`,
    details: { autoMarkedAbsent },
  });
  res.json({ data: updated, autoMarkedAbsent });
});

// ============================================================================
// 6. ANALYTICS
// ============================================================================
app.get('/api/analytics/overview', requireAuth, (_req: Request, res: Response) => {
  const db = getDb();
  const totalStudents = (db.prepare('SELECT COUNT(*) as c FROM students').get() as any).c;
  const enrolledStudents = (db.prepare('SELECT COUNT(*) as c FROM students WHERE isEnrolled=1').get() as any).c;
  const activeSessions = (db.prepare("SELECT COUNT(*) as c FROM sessions WHERE status='ACTIVE'").get() as any).c;
  const totalRecords = (db.prepare('SELECT COUNT(*) as c FROM attendance_records').get() as any).c;
  const presentRecords = (db.prepare("SELECT COUNT(*) as c FROM attendance_records WHERE status IN ('PRESENT','LATE')").get() as any).c;
  const pendingConsents = (db.prepare('SELECT COUNT(*) as c FROM consent_records WHERE consentGiven=0').get() as any).c;
  const benchmarks = db.prepare('SELECT * FROM research_benchmarks').all();

  res.json({
    data: {
      totalStudents,
      enrolledStudents,
      enrollmentRate: totalStudents > 0 ? Math.round((enrolledStudents / totalStudents) * 1000) / 10 : 0,
      activeSessions,
      totalAttendanceRecords: totalRecords,
      overallAttendanceRate: totalRecords > 0 ? Math.round((presentRecords / totalRecords) * 1000) / 10 : 0,
      pendingConsents,
      requiredConsecutiveFrames: config.requiredConsecutiveFrames,
      benchmarks,
    },
  });
});

app.get('/api/analytics/recognition', requireAuth, (_req: Request, res: Response) => {
  const benchmarks = getDb().prepare('SELECT * FROM research_benchmarks').all();
  res.json({
    data: {
      benchmarks,
      comparisonSeries: [
        { metric: 'Accuracy', singleFrame: 87.4, fiveFrame: 98.0 },
        { metric: 'Impostor FAR', singleFrame: 18.7, fiveFrame: 3.1 },
        { metric: 'EER', singleFrame: 12.5, fiveFrame: 4.2 },
      ],
      dataset: { enrolledStudents: 60, trials: 15, requiredFrames: 5 },
      scopeNote: 'Photo/video replay spoofing (liveness detection) was not evaluated in the IEEE paper and is documented as a future enhancement.',
    },
  });
});

app.get('/api/analytics/attendance', requireAuth, (_req: Request, res: Response) => {
  const db = getDb();
  const byDepartment = db
    .prepare(
      `SELECT d.code as department, d.name,
              COUNT(a.id) as total,
              SUM(CASE WHEN a.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) as present,
              SUM(CASE WHEN a.status = 'ABSENT' THEN 1 ELSE 0 END) as absent
       FROM departments d
       LEFT JOIN students s ON s.departmentId = d.id
       LEFT JOIN attendance_records a ON a.studentId = s.id
       GROUP BY d.id, d.code, d.name
       ORDER BY d.code`
    )
    .all()
    .map((r: any) => ({
      ...r,
      rate: r.total > 0 ? Math.round((r.present / r.total) * 1000) / 10 : 0,
    }));

  const bySession = db
    .prepare(
      `SELECT ses.title, substr(ses.scheduledAt, 1, 10) as date,
              SUM(CASE WHEN a.status = 'PRESENT' THEN 1 ELSE 0 END) as present,
              SUM(CASE WHEN a.status = 'LATE' THEN 1 ELSE 0 END) as late,
              SUM(CASE WHEN a.status = 'ABSENT' THEN 1 ELSE 0 END) as absent
       FROM sessions ses
       LEFT JOIN attendance_records a ON a.sessionId = ses.id
       WHERE ses.status IN ('ENDED','ACTIVE')
       GROUP BY ses.id
       ORDER BY ses.scheduledAt ASC`
    )
    .all();

  res.json({ data: { byDepartment, bySession } });
});

app.get('/api/analytics/performance', requireAuth, (_req: Request, res: Response) => {
  res.json({
    data: {
      throughputSeries: [
        { occupancy: 10, fps: 18.2, latencyMs: 54.9 },
        { occupancy: 20, fps: 16.4, latencyMs: 61.0 },
        { occupancy: 30, fps: 14.8, latencyMs: 67.6 },
        { occupancy: 45, fps: 12.5, latencyMs: 80.0 },
        { occupancy: 60, fps: 10.6, latencyMs: 94.3 },
      ],
      dbDriver: getDbDriver(),
      threshold: config.lbphConfidenceThreshold,
      requiredFrames: config.requiredConsecutiveFrames,
    },
  });
});

// ============================================================================
// 7. REPORTS & EXPORTS
// ============================================================================
function fetchReportRows(reportType: string): ReportRow[] {
  const days = reportType === 'daily' ? 1 : reportType === 'weekly' ? 7 : 30;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = cutoff.toISOString();

  const rows = getDb()
    .prepare(
      `SELECT s.rollNumber, s.fullName as studentName, d.code as department,
              ses.title as sessionTitle, a.status, a.confidence, a.framesValidated,
              a.isManualOverride, a.markedAt
       FROM attendance_records a
       JOIN students s ON s.id = a.studentId
       JOIN departments d ON d.id = s.departmentId
       JOIN sessions ses ON ses.id = a.sessionId
       WHERE a.markedAt >= ?
       ORDER BY a.markedAt DESC`
    )
    .all(cutoffStr) as any[];

  return rows.map((r) => ({
    rollNumber: r.rollNumber,
    studentName: r.studentName,
    department: r.department,
    sessionTitle: r.sessionTitle,
    status: r.status,
    confidence: r.confidence != null ? Number(r.confidence).toFixed(1) : 'N/A',
    framesValidated: r.framesValidated,
    isManualOverride: r.isManualOverride ? 'Yes' : 'No',
    markedAt: r.markedAt,
  }));
}

for (const rt of ['daily', 'weekly', 'monthly'] as const) {
  app.get(`/api/reports/${rt}`, requireAuth, (_req: Request, res: Response) => {
    const rows = fetchReportRows(rt);
    const present = rows.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
    res.json({
      reportType: rt,
      summary: {
        totalRecords: rows.length,
        presentCount: present,
        absentCount: rows.filter((r) => r.status === 'ABSENT').length,
        attendanceRate: rows.length > 0 ? Math.round((present / rows.length) * 1000) / 10 : 0,
      },
      data: rows,
    });
  });
}

app.get('/api/reports/export', requireAuth, async (req: Request, res: Response) => {
  const format = String(req.query.format || 'csv').toLowerCase();
  const reportType = String(req.query.reportType || 'weekly').toLowerCase();
  const rows = fetchReportRows(reportType);
  const baseName = `faceattend_${reportType}_report`;

  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.csv"`);
    res.send(buildCsv(rows));
    return;
  }
  if (format === 'xlsx') {
    const buf = await buildXlsxBuffer(reportType, rows);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.xlsx"`);
    res.send(buf);
    return;
  }
  if (format === 'pdf') {
    const buf = await buildPdfBuffer(reportType, rows);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.pdf"`);
    res.send(buf);
    return;
  }
  res.status(400).json({ error: 'Unsupported format. Use csv, xlsx, or pdf.' });
});

// ============================================================================
// 8. AI PROXY
// ============================================================================
app.get('/api/ai/health', requireAuth, async (_req: Request, res: Response) => {
  const ai = await callAiService('/health', { method: 'GET' });
  res.status(ai.ok ? 200 : 503).json(ai.data);
});

for (const ep of ['detect', 'recognize', 'enroll', 'reset-validation']) {
  app.post(`/api/ai/${ep}`, requireAuth, async (req: Request, res: Response) => {
    const ai = await callAiService(`/${ep}`, { body: req.body || {} });
    res.status(ai.ok ? 200 : ai.status).json(ai.data);
  });
}

// ============================================================================
// 9. GOVERNANCE (FACULTY, NOTIFICATIONS, AUDIT LOGS, PRIVACY CONSENTS)
// ============================================================================
app.get('/api/faculty', requireAuth, (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare(
      `SELECT f.*, d.code as departmentCode, d.name as departmentName
       FROM faculty f JOIN departments d ON d.id = f.departmentId
       ORDER BY f.employeeCode ASC`
    )
    .all();
  res.json({ data: rows });
});

app.post('/api/faculty', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    employeeCode: z.string().min(2),
    fullName: z.string().min(2),
    email: z.string().email(),
    departmentId: z.string().min(1),
    designation: z.string().default('Assistant Professor'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid faculty payload' });
    return;
  }
  const id = uid('fac');
  getDb()
    .prepare(
      `INSERT INTO faculty (id, employeeCode, fullName, email, departmentId, designation, isDemo, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(id, parsed.data.employeeCode, parsed.data.fullName, parsed.data.email, parsed.data.departmentId, parsed.data.designation, new Date().toISOString());
  writeAuditLog({ userId: req.user!.id, actorEmail: req.user!.email, action: 'FACULTY_CREATE', resource: `faculty/${id}` });
  res.status(201).json({ data: getDb().prepare('SELECT * FROM faculty WHERE id = ?').get(id) });
});

app.put('/api/faculty/:id', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM faculty WHERE id = ?').get(String(req.params.id)) as any;
  if (!existing) {
    res.status(404).json({ error: 'Faculty not found' });
    return;
  }
  db.prepare('UPDATE faculty SET fullName=?, designation=?, departmentId=? WHERE id=?').run(
    req.body.fullName ?? existing.fullName,
    req.body.designation ?? existing.designation,
    req.body.departmentId ?? existing.departmentId,
    String(req.params.id)
  );
  res.json({ data: db.prepare('SELECT * FROM faculty WHERE id = ?').get(String(req.params.id)) });
});

app.get('/api/notifications', requireAuth, (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare('SELECT * FROM notifications ORDER BY createdAt DESC LIMIT 50')
    .all()
    .map((r: any) => ({ ...r, isRead: Boolean(r.isRead) }));
  res.json({ data: rows });
});

app.put('/api/notifications/:id/read', requireAuth, (req: Request, res: Response) => {
  getDb().prepare('UPDATE notifications SET isRead=1 WHERE id=?').run(String(req.params.id));
  res.json({ success: true });
});

app.post('/api/notifications/read-all', requireAuth, (_req: Request, res: Response) => {
  getDb().prepare('UPDATE notifications SET isRead=1').run();
  res.json({ success: true });
});

app.get('/api/audit-logs', requireAuth, requireRole('ADMIN'), (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare('SELECT * FROM audit_logs ORDER BY createdAt DESC LIMIT 100')
    .all()
    .map((r: any) => ({ ...r, details: r.details ? JSON.parse(r.details) : null }));
  res.json({ data: rows });
});

app.get('/api/privacy/consents', requireAuth, requireRole('ADMIN', 'FACULTY'), (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare(
      `SELECT c.*, s.fullName as studentName, s.rollNumber, d.code as departmentCode
       FROM consent_records c
       JOIN students s ON s.id = c.studentId
       JOIN departments d ON d.id = s.departmentId
       ORDER BY s.rollNumber ASC`
    )
    .all()
    .map((r: any) => ({ ...r, consentGiven: Boolean(r.consentGiven) }));
  res.json({ data: rows });
});

app.put('/api/privacy/consents', requireAuth, requireRole('ADMIN', 'FACULTY'), (req: AuthedRequest, res: Response) => {
  const { studentId, consentGiven, retentionDays } = req.body || {};
  if (!studentId || typeof consentGiven !== 'boolean') {
    res.status(400).json({ error: 'studentId and boolean consentGiven are required' });
    return;
  }
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE consent_records SET consentGiven=?, retentionDays=COALESCE(?, retentionDays), updatedBy=?, updatedAt=? WHERE studentId=?`
    )
    .run(consentGiven ? 1 : 0, retentionDays ?? null, req.user!.email, now, studentId);
  writeAuditLog({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'CONSENT_UPDATE',
    resource: `privacy/consents/${studentId}`,
    details: { consentGiven },
  });
  res.json({ success: true });
});

io.on('connection', (socket) => {
  socket.emit('connected', { status: 'ok', time: new Date().toISOString() });
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(`[FaceAttend Backend] Listening on http://127.0.0.1:${config.port} (DB: ${getDbDriver()})`);
});
