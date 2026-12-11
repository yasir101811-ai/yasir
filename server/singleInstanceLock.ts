import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * The current job and quota stores are local JSON files, not a shared database.
 * Enforce one process per data directory so two app instances cannot overwrite
 * each other's read/modify/write cycles.
 *
 * A lock left by SIGKILL or a machine crash is deliberately not auto-removed:
 * an operator must confirm the old process is gone before deleting it.
 */
export function acquireSingleInstanceLock(dataDirectory: string): () => void {
  fs.mkdirSync(dataDirectory, { recursive: true });
  const lockPath = path.join(dataDirectory, '.dastaan-server.lock');
  const token = crypto.randomBytes(24).toString('hex');
  const record = {
    pid: process.pid,
    startedAt: new Date().toISOString(),
    token,
  };

  let fd: number;
  try {
    fd = fs.openSync(lockPath, 'wx', 0o600);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'EEXIST') throw error;
    let owner = 'owner details unavailable';
    try {
      const existing = JSON.parse(fs.readFileSync(lockPath, 'utf-8')) as {
        pid?: unknown;
        startedAt?: unknown;
      };
      owner = `PID ${String(existing.pid ?? 'unknown')}, started ${String(existing.startedAt ?? 'unknown')}`;
    } catch {
      owner = 'lock file is unreadable';
    }
    throw new Error(
      `Another Dastaan Studio process already owns this data directory (${owner}). Stop it before starting another instance. If the old process crashed, confirm it is gone and remove ${lockPath} manually.`,
    );
  }

  try {
    fs.writeFileSync(fd, JSON.stringify(record), 'utf-8');
    fs.fsyncSync(fd);
  } catch (error) {
    try { fs.closeSync(fd); } catch { /* preserve original error */ }
    try { fs.unlinkSync(lockPath); } catch { /* preserve original error */ }
    throw error;
  }
  fs.closeSync(fd);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      const current = JSON.parse(fs.readFileSync(lockPath, 'utf-8')) as { token?: unknown };
      if (current.token === token) fs.unlinkSync(lockPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  };
}
