import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Publishes a new file atomically without replacing an existing asset.
 * Temp and destination live in the same directory so the hard-link publish
 * is atomic on supported local filesystems.
 */
export function writeNewFileAtomic(destination: string, bytes: Buffer): void {
  const directory = path.dirname(destination);
  const directoryStat = fs.lstatSync(directory);
  if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
    throw new Error('Asset destination directory must be a real directory, not a symlink or special file.');
  }
  const temporary = path.join(
    directory,
    `.tmp-${path.basename(destination)}-${process.pid}-${crypto.randomBytes(8).toString('hex')}`,
  );
  let fd: number | undefined;
  try {
    fd = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(fd, bytes);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    // linkSync fails with EEXIST instead of silently overwriting an asset.
    fs.linkSync(temporary, destination);
    fs.unlinkSync(temporary);
    try {
      const dirFd = fs.openSync(directory, 'r');
      try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
    } catch {
      // Some platforms/filesystems do not support syncing directory handles.
    }
  } catch (error) {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* preserve original error */ }
    }
    try { fs.unlinkSync(temporary); } catch { /* no temp file remains */ }
    throw error;
  }
}
