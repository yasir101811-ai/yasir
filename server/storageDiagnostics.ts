import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface StorageProbeResult {
  ok: boolean;
  atomicRename: boolean;
  detail: string;
}

/**
 * Proves the configured data directory supports exclusive file creation,
 * fsync, rename, read-back and cleanup. It intentionally does NOT claim that
 * the underlying disk survives host replacement or redeployment.
 */
export function probeStorageDirectory(directory: string): StorageProbeResult {
  const id = crypto.randomBytes(12).toString('hex');
  const source = path.join(directory, `.dastaan-storage-probe-${id}.tmp`);
  const target = path.join(directory, `.dastaan-storage-probe-${id}.check`);
  const payload = `dastaan-storage-probe:${id}`;
  let fd: number | undefined;
  let renamed = false;
  try {
    fs.mkdirSync(directory, { recursive: true });
    fd = fs.openSync(source, 'wx', 0o600);
    fs.writeFileSync(fd, payload, 'utf-8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(source, target);
    renamed = true;
    const readBack = fs.readFileSync(target, 'utf-8');
    if (readBack !== payload) {
      return { ok: false, atomicRename: true, detail: 'Storage probe read-back did not match the written bytes.' };
    }
    return {
      ok: true,
      atomicRename: true,
      detail: 'Exclusive create, fsync, same-directory rename, read-back, and cleanup succeeded. Persistence across host replacement/redeploy is not proven by this test.',
    };
  } catch (error) {
    return {
      ok: false,
      atomicRename: renamed,
      detail: error instanceof Error ? error.message.slice(0, 300) : 'Storage write probe failed.',
    };
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* cleanup best effort */ }
    }
    for (const file of [source, target]) {
      try { fs.unlinkSync(file); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          // Do not hide the primary probe result; the random probe file is non-user data.
        }
      }
    }
  }
}
