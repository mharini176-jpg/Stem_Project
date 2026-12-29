import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

const rawOrigins = process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173';

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  clientOrigins: rawOrigins.split(',').map((s) => s.trim()).filter(Boolean),
  dbDriver: (process.env.DB_DRIVER || 'auto').toLowerCase(),
  databaseUrl: process.env.DATABASE_URL || '',
  sqlitePath: path.resolve(
    REPO_ROOT,
    process.env.SQLITE_PATH || './database/faceattend_local.db'
  ),
  jwtSecret: process.env.JWT_SECRET || 'faceattend-local-dev-jwt-secret-256bit-key',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, ''),
  aiServiceApiKey: process.env.AI_SERVICE_API_KEY || 'faceattend-internal-ai-key-change-me',
  aiTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS || 8000),
  requiredConsecutiveFrames: Number(process.env.REQUIRED_CONSECUTIVE_FRAMES || 5),
  lbphConfidenceThreshold: Number(process.env.LBPH_CONFIDENCE_THRESHOLD || 65.0),
  absenceMarkAfterSessionEnd: (process.env.ABSENCE_MARK_AFTER_SESSION_END || 'true') === 'true',
};
