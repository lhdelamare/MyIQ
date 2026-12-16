import fs from 'fs';
import path from 'path';

const LOGS_DIR = path.resolve(__dirname, '../../logs');
const ERROR_LOG_FILE = path.join(LOGS_DIR, 'error.log');

function ensureLogsDir(): void {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
}

export function logError(context: string, err: unknown, meta?: Record<string, unknown>): void {
  const timestamp = new Date().toISOString();
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;

  const entry = {
    timestamp,
    level: 'ERROR',
    context,
    message,
    ...(meta ? { meta } : {}),
    ...(stack ? { stack } : {}),
  };

  console.error(`[${timestamp}] [ERROR] [${context}] ${message}`);

  try {
    ensureLogsDir();
    fs.appendFileSync(ERROR_LOG_FILE, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    // Never crash application if log file write fails
  }
}
