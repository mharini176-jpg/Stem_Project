import bcrypt from 'bcryptjs';
import { getDb, writeAuditLog } from './db.js';
import { config } from './config.js';

export function seedDatabase(force = false): void {
  const db = getDb();
  const existing = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (existing.count > 0 && !force) {
    return;
  }

  const now = new Date();
  const iso = (d: Date) => d.toISOString();
  const daysAgo = (days: number, hour = 9, minute = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    d.setHours(hour, minute, 0, 0);
    return iso(d);
  };

  // 1. Departments
  const departments = [
    { id: 'dept-cse', code: 'CSE', name: 'Computer Science & Engineering' },
    { id: 'dept-aids', code: 'AI&DS', name: 'Artificial Intelligence & Data Science' },
    { id: 'dept-ece', code: 'ECE', name: 'Electronics & Communication Engineering' },
    { id: 'dept-it', code: 'IT', name: 'Information Technology' },
  ];
  const insertDept = db.prepare(
    'INSERT OR IGNORE INTO departments (id, code, name, createdAt) VALUES (?, ?, ?, ?)'
  );
  for (const d of departments) insertDept.run(d.id, d.code, d.name, iso(now));

  // 2. Users (demo credentials documented in README.md)
  const adminHash = bcrypt.hashSync('Admin@123', config.bcryptRounds);
  const facultyHash = bcrypt.hashSync('Faculty@123', config.bcryptRounds);
  const studentHash = bcrypt.hashSync('Student@123', config.bcryptRounds);

  const insertUser = db.prepare(
    `INSERT OR IGNORE INTO users (id, email, passwordHash, fullName, role, isActive, isDemo, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)`
  );
  insertUser.run('usr-admin-1', 'admin@faceattend.ai', adminHash, 'Dr. Ananya Krishnan', 'ADMIN', iso(now), iso(now));
  insertUser.run('usr-faculty-1', 'faculty@faceattend.ai', facultyHash, 'Prof. Rajesh Sundaram', 'FACULTY', iso(now), iso(now));
  insertUser.run('usr-student-1', 'student@faceattend.ai', studentHash, 'Aarav Menon', 'STUDENT', iso(now), iso(now));

  // 3. Faculty
  const insertFaculty = db.prepare(
    `INSERT OR IGNORE INTO faculty (id, userId, employeeCode, fullName, email, departmentId, designation, isDemo, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  insertFaculty.run('fac-1', 'usr-faculty-1', 'FAC-101', 'Prof. Rajesh Sundaram', 'faculty@faceattend.ai', 'dept-cse', 'Associate Professor', iso(now));
  insertFaculty.run('fac-2', null, 'FAC-102', 'Dr. Meera Nair', 'meera.nair@faceattend.ai', 'dept-aids', 'Professor & HoD', iso(now));
  insertFaculty.run('fac-3', null, 'FAC-103', 'Prof. Karthik Rao', 'karthik.rao@faceattend.ai', 'dept-ece', 'Assistant Professor', iso(now));

  // 4. Students
  const studentSeed = [
    { id: 'stu-01', userId: 'usr-student-1', roll: 'CSE23001', name: 'Aarav Menon', email: 'student@faceattend.ai', dept: 'dept-cse', year: 3, section: 'A', label: 101, enrolled: 1 },
    { id: 'stu-02', userId: null, roll: 'CSE23002', name: 'Divya Sharma', email: 'divya.sharma@faceattend.ai', dept: 'dept-cse', year: 3, section: 'A', label: 102, enrolled: 1 },
    { id: 'stu-03', userId: null, roll: 'CSE23003', name: 'Rohan Verma', email: 'rohan.verma@faceattend.ai', dept: 'dept-cse', year: 3, section: 'A', label: 103, enrolled: 1 },
    { id: 'stu-04', userId: null, roll: 'CSE23004', name: 'Neha Patel', email: 'neha.patel@faceattend.ai', dept: 'dept-cse', year: 3, section: 'A', label: 104, enrolled: 1 },
    { id: 'stu-05', userId: null, roll: 'CSE23005', name: 'Vikram Iyer', email: 'vikram.iyer@faceattend.ai', dept: 'dept-cse', year: 3, section: 'B', label: 105, enrolled: 1 },
    { id: 'stu-06', userId: null, roll: 'CSE23006', name: 'Sneha Reddy', email: 'sneha.reddy@faceattend.ai', dept: 'dept-cse', year: 3, section: 'B', label: 106, enrolled: 1 },
    { id: 'stu-07', userId: null, roll: 'AIDS23001', name: 'Aditya Kulkarni', email: 'aditya.k@faceattend.ai', dept: 'dept-aids', year: 3, section: 'A', label: 107, enrolled: 1 },
    { id: 'stu-08', userId: null, roll: 'AIDS23002', name: 'Priya Subramanian', email: 'priya.s@faceattend.ai', dept: 'dept-aids', year: 3, section: 'A', label: 108, enrolled: 1 },
    { id: 'stu-09', userId: null, roll: 'AIDS23003', name: 'Siddharth Joshi', email: 'siddharth.j@faceattend.ai', dept: 'dept-aids', year: 2, section: 'A', label: 109, enrolled: 1 },
    { id: 'stu-10', userId: null, roll: 'AIDS23004', name: 'Kavya Nair', email: 'kavya.n@faceattend.ai', dept: 'dept-aids', year: 2, section: 'A', label: null, enrolled: 0 },
    { id: 'stu-11', userId: null, roll: 'ECE23001', name: 'Harshvardhan Rao', email: 'harsh.r@faceattend.ai', dept: 'dept-ece', year: 3, section: 'A', label: 110, enrolled: 1 },
    { id: 'stu-12', userId: null, roll: 'ECE23002', name: 'Anjali Menon', email: 'anjali.m@faceattend.ai', dept: 'dept-ece', year: 3, section: 'A', label: 111, enrolled: 1 },
    { id: 'stu-13', userId: null, roll: 'ECE23003', name: 'Pranav Deshmukh', email: 'pranav.d@faceattend.ai', dept: 'dept-ece', year: 2, section: 'B', label: null, enrolled: 0 },
    { id: 'stu-14', userId: null, roll: 'IT23001', name: 'Ishita Ghosh', email: 'ishita.g@faceattend.ai', dept: 'dept-it', year: 4, section: 'A', label: 112, enrolled: 1 },
    { id: 'stu-15', userId: null, roll: 'IT23002', name: 'Nikhil Bansal', email: 'nikhil.b@faceattend.ai', dept: 'dept-it', year: 4, section: 'A', label: 113, enrolled: 1 },
    { id: 'stu-16', userId: null, roll: 'IT23003', name: 'Megha Kapoor', email: 'megha.k@faceattend.ai', dept: 'dept-it', year: 2, section: 'A', label: 114, enrolled: 1 },
    { id: 'stu-17', userId: null, roll: 'CSE22011', name: 'Arjun Malhotra', email: 'arjun.m@faceattend.ai', dept: 'dept-cse', year: 4, section: 'A', label: 115, enrolled: 1 },
    { id: 'stu-18', userId: null, roll: 'CSE22012', name: 'Tanvi Deshpande', email: 'tanvi.d@faceattend.ai', dept: 'dept-cse', year: 4, section: 'A', label: 116, enrolled: 1 },
  ];

  const insertStudent = db.prepare(
    `INSERT OR IGNORE INTO students (id, userId, rollNumber, fullName, email, departmentId, year, section, lbphLabel, isEnrolled, isDemo, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  const insertConsent = db.prepare(
    `INSERT OR IGNORE INTO consent_records (id, studentId, consentGiven, purpose, retentionDays, updatedBy, updatedAt)
     VALUES (?, ?, ?, ?, 365, 'admin@faceattend.ai', ?)`
  );
  const insertEnrollment = db.prepare(
    `INSERT OR IGNORE INTO face_enrollments (id, studentId, lbphLabel, status, frameCount, qualityScore, modelVersion, createdAt, updatedAt)
     VALUES (?, ?, ?, 'ENROLLED', 10, ?, 'lbph-v1.0', ?, ?)`
  );

  studentSeed.forEach((s, i) => {
    insertStudent.run(s.id, s.userId, s.roll, s.name, s.email, s.dept, s.year, s.section, s.label, s.enrolled, iso(now), iso(now));
    insertConsent.run(`con-${s.id}`, s.id, i === 12 ? 0 : 1, 'Automated Classroom Attendance (LBPH Multi-Frame Validation)', iso(now));
    if (s.enrolled && s.label) {
      insertEnrollment.run(`enr-${s.id}`, s.id, s.label, 84 + (i % 12), daysAgo(14), daysAgo(14));
    }
  });

  // 5. Courses
  const insertCourse = db.prepare(
    'INSERT OR IGNORE INTO courses (id, code, title, departmentId, year, section) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertCourse.run('crs-cv', 'CS304', 'Computer Vision & Biometrics', 'dept-cse', 3, 'A');
  insertCourse.run('crs-ml', 'AI301', 'Applied Machine Learning', 'dept-aids', 3, 'A');
  insertCourse.run('crs-dsp', 'EC302', 'Digital Signal Processing', 'dept-ece', 3, 'A');
  insertCourse.run('crs-web', 'IT401', 'Enterprise Web Systems', 'dept-it', 4, 'A');

  // 6. Sessions
  const insertSession = db.prepare(
    `INSERT OR IGNORE INTO sessions (id, courseId, facultyId, title, room, status, startedAt, endedAt, scheduledAt, isDemo, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  insertSession.run('ses-live-1', 'crs-cv', 'fac-1', 'CS304 — LBPH Live Classroom Lab', 'LH-301', 'ACTIVE', daysAgo(0, now.getHours(), 0), null, daysAgo(0, now.getHours(), 0), daysAgo(0, now.getHours(), 0));
  insertSession.run('ses-ended-1', 'crs-cv', 'fac-1', 'CS304 — Multi-Frame Validation Lecture', 'LH-301', 'ENDED', daysAgo(1, 10, 0), daysAgo(1, 11, 0), daysAgo(1, 10, 0), daysAgo(1, 9, 45));
  insertSession.run('ses-ended-2', 'crs-ml', 'fac-2', 'AI301 — Feature Extraction Seminar', 'LH-204', 'ENDED', daysAgo(2, 11, 0), daysAgo(2, 12, 0), daysAgo(2, 11, 0), daysAgo(2, 10, 40));
  insertSession.run('ses-ended-3', 'crs-dsp', 'fac-3', 'EC302 — Image Filtering Workshop', 'LAB-102', 'ENDED', daysAgo(4, 14, 0), daysAgo(4, 15, 30), daysAgo(4, 14, 0), daysAgo(4, 13, 30));
  insertSession.run('ses-sched-1', 'crs-web', 'fac-1', 'IT401 — Real-Time Socket.IO Architecture', 'LH-402', 'SCHEDULED', null, null, daysAgo(-1, 10, 0), iso(now));

  // 7. Attendance Records (realistic multi-day history)
  const insertAttendance = db.prepare(
    `INSERT OR IGNORE INTO attendance_records
     (id, studentId, sessionId, status, confidence, framesValidated, isManualOverride, overrideReason, changeHistory, isDemo, markedAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  // Live session partial attendance
  ['stu-01', 'stu-02', 'stu-03', 'stu-05', 'stu-07'].forEach((sid, idx) => {
    insertAttendance.run(
      `att-live-${idx}`,
      sid,
      'ses-live-1',
      idx === 4 ? 'LATE' : 'PRESENT',
      31.5 + idx * 3.2,
      5,
      0,
      null,
      JSON.stringify([{ status: idx === 4 ? 'LATE' : 'PRESENT', by: 'ai-service', at: daysAgo(0, now.getHours(), 5 + idx), note: 'Validated across 5 consecutive LBPH frames' }]),
      daysAgo(0, now.getHours(), 5 + idx),
      daysAgo(0, now.getHours(), 5 + idx)
    );
  });

  // Ended sessions attendance across roster
  const endedSessions = [
    { id: 'ses-ended-1', days: 1, hour: 10 },
    { id: 'ses-ended-2', days: 2, hour: 11 },
    { id: 'ses-ended-3', days: 4, hour: 14 },
  ];
  endedSessions.forEach((ses, sIdx) => {
    studentSeed.forEach((stu, i) => {
      const mod = (i + sIdx * 3) % 10;
      const status = mod === 0 ? 'ABSENT' : mod === 1 ? 'LATE' : mod === 2 && sIdx === 2 ? 'EXCUSED' : 'PRESENT';
      const isAbsent = status === 'ABSENT';
      const at = daysAgo(ses.days, ses.hour, 6 + (i % 18));
      insertAttendance.run(
        `att-${ses.id}-${stu.id}`,
        stu.id,
        ses.id,
        status,
        isAbsent ? null : 29.0 + ((i * 3 + sIdx * 5) % 24),
        isAbsent ? 0 : 5,
        0,
        null,
        JSON.stringify([{ status, by: isAbsent ? 'session-end-job' : 'ai-service', at, note: isAbsent ? 'Marked absent after session end' : '5-frame LBPH validation passed' }]),
        at,
        at
      );
    });
  });

  // 8. Research Benchmarks (published IEEE metrics from README.md)
  const insertBench = db.prepare(
    `INSERT OR IGNORE INTO research_benchmarks (id, metricKey, metricLabel, singleFrame, fiveFrame, unit, notes, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertBench.run('bm-acc', 'accuracy', 'Recognition Accuracy', 87.4, 98.0, '%', '60 enrolled students across 15 experimental trials', iso(now));
  insertBench.run('bm-far', 'far', 'Impostor False Accept Rate (FAR)', 18.7, 3.1, '%', '83.4% relative reduction in impostor false accepts', iso(now));
  insertBench.run('bm-eer', 'eer', 'Equal Error Rate (EER)', 12.5, 4.2, '%', 'Baseline single-frame EER reported at 12.5%', iso(now));
  insertBench.run('bm-fps-min', 'fps_min', 'Throughput (60 occupancy)', 10.6, 10.6, 'FPS', 'Lower bound at full classroom occupancy', iso(now));
  insertBench.run('bm-fps-max', 'fps_max', 'Throughput (10 occupancy)', 18.2, 18.2, 'FPS', 'Upper bound at light classroom occupancy', iso(now));

  // 9. Notifications
  const insertNotif = db.prepare(
    `INSERT OR IGNORE INTO notifications (id, userId, title, message, severity, isRead, createdAt)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  );
  insertNotif.run('not-1', null, 'Live Session Active', 'CS304 — LBPH Live Classroom Lab is actively validating frames in LH-301.', 'success', daysAgo(0, now.getHours(), 2));
  insertNotif.run('not-2', null, 'Pending Face Enrollments', '2 students (Kavya Nair, Pranav Deshmukh) have not completed LBPH enrollment yet.', 'warning', daysAgo(0, Math.max(0, now.getHours() - 1), 15));
  insertNotif.run('not-3', null, 'Research Scope Reminder', 'Photo/video replay spoofing (liveness detection) is documented as a future enhancement.', 'info', daysAgo(1, 16, 0));

  // 10. Audit Log
  writeAuditLog({
    userId: 'usr-admin-1',
    actorEmail: 'admin@faceattend.ai',
    action: 'SYSTEM_SEED',
    resource: 'database',
    details: { isDemo: true, students: studentSeed.length, sessions: 5 },
  });
}
