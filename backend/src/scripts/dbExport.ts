import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db.js';
import { REPO_ROOT } from '../config.js';

const db = getDb();
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
  .all() as { name: string }[];

const dump: Record<string, unknown[]> = {};
for (const t of tables) {
  dump[t.name] = db.prepare(`SELECT * FROM ${t.name}`).all();
}
const outPath = path.join(REPO_ROOT, 'database', 'export_dump.json');
fs.writeFileSync(outPath, JSON.stringify(dump, null, 2));
console.log(`Exported ${tables.length} tables to ${outPath}`);
