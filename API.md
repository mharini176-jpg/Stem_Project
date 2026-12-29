# FaceAttend AI — REST API Documentation

Base URL: `/api`  
Authentication: `Authorization: Bearer <JWT_TOKEN>` (for all protected routes)

---

## 1. Authentication

### `POST /api/auth/login`
Request:
```json
{ "email": "admin@faceattend.ai", "password": "Admin@123" }
```
Response (`200`):
```json
{
  "token": "<jwt>",
  "user": { "id": "usr-admin-1", "email": "admin@faceattend.ai", "fullName": "Dr. Ananya Krishnan", "role": "ADMIN" }
}
```

### `POST /api/auth/logout` (Authenticated)
Logs audit trail entry and returns `{ "success": true }`.

### `GET /api/auth/profile` (Authenticated)
Returns current user profile & role metadata.

---

## 2. Students

- `GET /api/students?search=&departmentId=&year=&section=&sortBy=&sortOrder=&page=1&pageSize=12`
- `POST /api/students` *(ADMIN, FACULTY)* — creates student + initial `ConsentRecord`
- `GET /api/students/:id` — returns student profile + `attendanceHistory`, `presentDays`, `absentDays`, `attendancePercentage`
- `PUT /api/students/:id` *(ADMIN, FACULTY)*
- `DELETE /api/students/:id` *(ADMIN)*

---

## 3. Face Enrollment

- `POST /api/enrollment/start` *(ADMIN, FACULTY)* `{ "studentId": "..." }` — allocates unique `lbphLabel`
- `POST /api/enrollment/capture` *(ADMIN, FACULTY)* `{ "studentId": "...", "frame": "data:image/jpeg;base64,..." }` — runs Python `/detect` + quality check
- `POST /api/enrollment/complete` *(ADMIN, FACULTY)* `{ "studentId": "...", "frames": ["..."] }` — aligns & trains LBPH model in Python AI service; never returns raw descriptors
- `GET /api/enrollment/status/:studentId`

---

## 4. Attendance

- `GET /api/attendance?search=&date=&fromDate=&toDate=&studentId=&departmentId=&sessionId=&status=&includeDemo=true&page=1&pageSize=15`
- `POST /api/attendance` *(ADMIN, FACULTY)* — enforces `framesValidated >= 5` unless `isManualOverride: true`, prevents duplicate `(studentId, sessionId)` (`409 Conflict`), emits Socket.IO `attendance:marked`
- `GET /api/attendance/:id`
- `PUT /api/attendance/:id` *(ADMIN, FACULTY)* `{ "attendanceStatus": "LATE", "reason": "Mandatory >= 5 chars" }` — appends `changeHistory` and `AuditLog`
- `GET /api/attendance/summary`

---

## 5. Classroom Sessions

- `GET /api/sessions?status=&facultyId=&includeDemo=true`
- `POST /api/sessions` *(ADMIN, FACULTY)*
- `GET /api/sessions/:id`
- `PUT /api/sessions/:id` *(ADMIN, FACULTY)*
- `POST /api/sessions/:id/start` *(ADMIN, FACULTY)*
- `POST /api/sessions/:id/pause` *(ADMIN, FACULTY)*
- `POST /api/sessions/:id/end` *(ADMIN, FACULTY)* — marks unmarked roster students `ABSENT` only on session completion

---

## 6. Analytics, Reports, Governance & AI Proxy

- `GET /api/analytics/overview`
- `GET /api/analytics/recognition`
- `GET /api/analytics/attendance`
- `GET /api/analytics/performance`
- `GET /api/reports/daily | weekly | monthly`
- `GET /api/reports/export?format=csv|xlsx|pdf&reportType=daily|weekly|monthly`
- `GET /api/ai/health`
- `POST /api/ai/detect` | `/api/ai/recognize` | `/api/ai/enroll` | `/api/ai/reset-validation`
- `GET /api/faculty` | `POST /api/faculty` *(ADMIN)* | `PUT /api/faculty/:id` *(ADMIN)*
- `GET /api/notifications` | `PUT /api/notifications/:id/read` | `POST /api/notifications/read-all`
- `GET /api/audit-logs` *(ADMIN)*
- `GET /api/privacy/consents` *(ADMIN, FACULTY)* | `PUT /api/privacy/consents` *(ADMIN, FACULTY)*
