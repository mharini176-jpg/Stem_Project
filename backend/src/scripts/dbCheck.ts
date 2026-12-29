import { getDb, getDbDriver } from '../db.js';

const db = getDb();
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all() as { name: string }[];

console.log(`Database driver: ${getDbDriver()}`);
console.log(`Tables (${tables.length}):`);
for (const t of tables) {
  const c = db.prepare(`SELECT COUNT(*) as c FROM ${t.name}`).get() as { c: number };
  console.log(`  - ${t.name}: ${c.c} rows`);
}
