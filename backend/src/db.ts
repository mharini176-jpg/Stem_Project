import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

let dbInstance: DatabaseSync | null = null;
let activeDriver: 'sqlite' | 'mysql' = 'sqlite';

export function getDbDriver(): 'sqlite' | 'mysql' {
  return activeDriver;
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(config.sqlitePath);
  fs.mkdirSync(dir, { recursive: true });

  // Automatic local SQLite fallback via Node's built-in node:sqlite module.
  activeDriver = 'sqlite';
  const db = new DatabaseSync(config.sqlitePath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initializeSchema(db);
  dbInstance = db;
  return db;
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      passwordHash TEXT NOT NULL,
      fullName TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN','FACULTY','STUDENT')) DEFAULT 'STUDENT',
      isActive INTEGER NOT NULL DEFAULT 1,
      isDemo INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faculty (
      id TEXT PRIMARY KEY,
      userId TEXT UNIQUE,
      employeeCode TEXT NOT NULL UNIQUE,
      fullName TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      departmentId TEXT NOT NULL,
      designation TEXT NOT NULL DEFAULT 'Assistant Professor',
      isDemo INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id),
      FOREIGN KEY (departmentId) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      userId TEXT UNIQUE,
      rollNumber TEXT NOT NULL UNIQUE,
      fullName TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      departmentId TEXT NOT NULL,
      year INTEGER NOT NULL DEFAULT 1,
      section TEXT NOT NULL DEFAULT 'A',
      lbphLabel INTEGER UNIQUE,
      isEnrolled INTEGER NOT NULL DEFAULT 0,
      isDemo INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id),
      FOREIGN KEY (departmentId) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      departmentId TEXT NOT NULL,
      year INTEGER NOT NULL DEFAULT 3,
      section TEXT NOT NULL DEFAULT 'A',
      FOREIGN KEY (departmentId) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      courseId TEXT NOT NULL,
      facultyId TEXT NOT NULL,
      title TEXT NOT NULL,
      room TEXT NOT NULL DEFAULT 'LH-101',
      status TEXT NOT NULL CHECK(status IN ('SCHEDULED','ACTIVE','PAUSED','ENDED')) DEFAULT 'SCHEDULED',
      startedAt TEXT,
      endedAt TEXT,
      scheduledAt TEXT NOT NULL,
      isDemo INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (courseId) REFERENCES courses(id),
      FOREIGN KEY (facultyId) REFERENCES faculty(id)
    );

    CREATE TABLE IF NOT EXISTS face_enrollments (
      id TEXT PRIMARY KEY,
      studentId TEXT NOT NULL,
      lbphLabel INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PENDING','IN_PROGRESS','ENROLLED','FAILED')) DEFAULT 'PENDING',
      frameCount INTEGER NOT NULL DEFAULT 0,
      qualityScore REAL,
      modelVersion TEXT NOT NULL DEFAULT 'lbph-v1.0',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (studentId) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY,
      studentId TEXT NOT NULL,
      sessionId TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PRESENT','LATE','ABSENT','EXCUSED')) DEFAULT 'PRESENT',
      confidence REAL,
      framesValidated INTEGER NOT NULL DEFAULT 0,
      isManualOverride INTEGER NOT NULL DEFAULT 0,
      overrideReason TEXT,
      changeHistory TEXT,
      isDemo INTEGER NOT NULL DEFAULT 0,
      markedAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      UNIQUE(studentId, sessionId),
      FOREIGN KEY (studentId) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (sessionId) REFERENCES sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS consent_records (
      id TEXT PRIMARY KEY,
      studentId TEXT NOT NULL UNIQUE,
      consentGiven INTEGER NOT NULL DEFAULT 1,
      purpose TEXT NOT NULL DEFAULT 'Automated Classroom Attendance (LBPH Multi-Frame Validation)',
      retentionDays INTEGER NOT NULL DEFAULT 365,
      updatedBy TEXT,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (studentId) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      userId TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      isRead INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      userId TEXT,
      actorEmail TEXT,
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      details TEXT,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS research_benchmarks (
      id TEXT PRIMARY KEY,
      metricKey TEXT NOT NULL UNIQUE,
      metricLabel TEXT NOT NULL,
      singleFrame REAL,
      fiveFrame REAL,
      unit TEXT NOT NULL DEFAULT '%',
      notes TEXT,
      createdAt TEXT NOT NULL
    );
  `);
}

export function writeAuditLog(params: {
  userId?: string | null;
  actorEmail?: string | null;
  action: string;
  resource: string;
  details?: Record<string, unknown>;
}): void {
  const db = getDb();
  const id = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(
    `INSERT INTO audit_logs (id, userId, actorEmail, action, resource, details, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId ?? null,
    params.actorEmail ?? null,
    params.action,
    params.resource,
    params.details ? JSON.stringify(params.details) : null,
    new Date().toISOString()
  );
}
