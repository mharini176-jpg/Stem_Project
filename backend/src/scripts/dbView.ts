import { getDb } from '../db.js';

const db = getDb();
console.log('\n--- Students (sample) ---');
console.table(db.prepare('SELECT rollNumber, fullName, year, section, lbphLabel, isEnrolled FROM students LIMIT 10').all());
console.log('\n--- Sessions ---');
console.table(db.prepare('SELECT id, title, room, status FROM sessions').all());
