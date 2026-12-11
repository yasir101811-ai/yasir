import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Read JSON without treating corruption as an empty database.
 * A malformed file must stop writes rather than silently reset jobs or quota.
 */
export function readJsonFile<T>(
  filePath: string,
  fallback: T,
  isValid: (value: unknown) => value is T
): T {
  if (!fs.existsSync(filePath)) return fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Persistent data file is corrupt and was not reset: ${filePath} (${detail})`);
  }
  if (!isValid(parsed)) {
    throw new Error(`Persistent data file has an unexpected structure and was not reset: ${filePath}`);
  }
  return parsed;
}

/**
 * Write to a unique same-directory temp file, then atomically rename it.
 * Same-directory rename avoids exposing a partially-written destination file.
 */
export function writeJsonFileAtomic(filePath: string, value: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    const fd = fs.openSync(tempPath, 'wx', 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(value, null, 2), 'utf-8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      // Preserve the original write error.
    }
    throw error;
  }
}
