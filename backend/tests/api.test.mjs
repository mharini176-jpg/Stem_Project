import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_API_URL || 'http://127.0.0.1:5000/api';

async function login(email, password) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('Auth login, RBAC, 5-frame enforcement, duplicate prevention & CSV export', async () => {
  const admin = await login('admin@faceattend.ai', 'Admin@123');
  assert.equal(admin.status, 200);
  assert.ok(admin.data.token);
  const adminHeaders = { Authorization: `Bearer ${admin.data.token}`, 'Content-Type': 'application/json' };

  const student = await login('student@faceattend.ai', 'Student@123');
  assert.equal(student.status, 200);
  const studentHeaders = { Authorization: `Bearer ${student.data.token}`, 'Content-Type': 'application/json' };

  // RBAC: student cannot read audit logs
  const forbidden = await fetch(`${BASE}/audit-logs`, { headers: studentHeaders });
  assert.equal(forbidden.status, 403);

  // 5-frame rule enforcement
  const reject = await fetch(`${BASE}/attendance`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ studentId: 'stu-18', sessionId: 'ses-live-1', status: 'PRESENT', framesValidated: 3 }),
  });
  assert.equal(reject.status, 400);

  // Duplicate prevention on existing seeded record
  const dup = await fetch(`${BASE}/attendance`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ studentId: 'stu-01', sessionId: 'ses-live-1', status: 'PRESENT', framesValidated: 5 }),
  });
  assert.equal(dup.status, 409);

  // Report export CSV
  const csvRes = await fetch(`${BASE}/reports/export?format=csv&reportType=weekly`, { headers: adminHeaders });
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.match(csvText, /Roll Number,Student Name/);
});
