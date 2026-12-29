import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const procs = [
  { name: 'AI', color: '\x1b[35m', cmd: 'python', args: ['-m', 'uvicorn', 'app.main:app', '--app-dir', 'ai-service', '--host', '127.0.0.1', '--port', '8000'] },
  { name: 'API', color: '\x1b[36m', cmd: npmCmd, args: ['--prefix', 'backend', 'run', 'dev'] },
  { name: 'WEB', color: '\x1b[32m', cmd: npmCmd, args: ['--prefix', 'frontend', 'run', 'dev'] },
];

const children = procs.map((p) => {
  const child = spawn(p.cmd, p.args, { cwd: root, shell: isWin });
  child.stdout.on('data', (d) => process.stdout.write(`${p.color}[${p.name}]\x1b[0m ${d}`));
  child.stderr.on('data', (d) => process.stderr.write(`${p.color}[${p.name}]\x1b[0m ${d}`));
  return child;
});

const shutdown = () => {
  children.forEach((c) => c.kill('SIGTERM'));
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
