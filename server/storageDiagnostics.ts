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
 * fsync, rename, read-back and removal of probe files. It intentionally does
 * NOT claim that the underlying disk survives host replacement or redeployment.
 */
export function probeStorageDirectory(directory: string): StorageProbeResult {
  const id = crypto.randomBytes(12).toString('hex');
  const source = path.join(directory, `.dastaan-storage-probe-${id}.tmp`);
  const target = path.join(directory, `.dastaan-storage-probe-${id}.check`);
  const payload = `dastaan-storage-probe:${id}`;
  let fd: number | undefined;
  let renamed = false;
  let ok = false;
  let detail = 'Storage write probe failed.';
  let cleanupError: string | undefined;
  let directoryValidated = false;

  try {
    // Create and inspect every path component without accepting symlinked parents.
    const absoluteDirectory = path.resolve(directory);
    const parsed = path.parse(absoluteDirectory);
    let current = parsed.root;
    for (const segment of path.relative(parsed.root, absoluteDirectory).split(path.sep).filter(Boolean)) {
      current = path.join(current, segment);
      try {
        fs.mkdirSync(current);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
      const stat = fs.lstatSync(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) {
        throw new Error('Storage probe path must contain only real directories, not symlinks or special files.');
      }
    }
    directoryValidated = true;
    fd = fs.openSync(source, 'wx', 0o600);
    fs.writeFileSync(fd, payload, 'utf-8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(source, target);
    renamed = true;
    const readBack = fs.readFileSync(target, 'utf-8');
    if (readBack !== payload) {
      detail = 'Storage probe read-back did not match the written bytes.';
    } else {
      ok = true;
      detail = 'Exclusive create, fsync, same-directory rename and read-back succeeded.';
    }
  } catch (error) {
    detail = error instanceof Error ? error.message.slice(0, 300) : 'Storage write probe failed.';
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch (error) {
        cleanupError ??= error instanceof Error ? error.message.slice(0, 200) : 'Could not close probe file.';
      }
    }
    for (const file of (directoryValidated ? [source, target] : [])) {
      try {
        fs.unlinkSync(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          cleanupError ??= error instanceof Error ? error.message.slice(0, 200) : 'Could not remove probe file.';
        }
      }
      try {
        if (fs.existsSync(file)) cleanupError ??= 'A temporary storage probe file remains after cleanup.';
      } catch (error) {
        cleanupError ??= error instanceof Error ? error.message.slice(0, 200) : 'Could not verify probe cleanup.';
      }
    }
  }

  if (cleanupError) {
    return {
      ok: false,
      atomicRename: renamed,
      detail: `${detail} Cleanup verification failed: ${cleanupError}`,
    };
  }
  return {
    ok,
    atomicRename: renamed,
    detail: ok
      ? 'Exclusive create, fsync, same-directory rename, read-back and verified cleanup succeeded. Persistence across host replacement/redeploy is not proven by this test.'
      : detail,
  };
}
