import fs from 'node:fs';
import path from 'node:path';

/**
 * Open an asset without following symlinks where the platform supports O_NOFOLLOW,
 * then validate the opened descriptor itself to avoid a lstat/read path race.
 */
export function readRegularAssetFile(filePath: string): Buffer {
  const pathStat = fs.lstatSync(filePath);
  if (!pathStat.isFile()) {
    throw new Error('Stored asset path must be a regular file, not a symlink or special file.');
  }
  const noFollow = fs.constants.O_NOFOLLOW ?? 0;
  // O_NONBLOCK prevents a path swapped to a FIFO between lstat and open from hanging the worker.
  const nonBlock = fs.constants.O_NONBLOCK ?? 0;
  const fd = fs.openSync(filePath, fs.constants.O_RDONLY | noFollow | nonBlock);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error('Stored asset path must be a regular file, not a symlink or special file.');
    }
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}


/**
 * Create owner/project storage directories one component at a time and reject
 * symlinks or special files at every level. This prevents a pre-existing
 * directory link from redirecting authenticated uploads outside the data root.
 */
export function ensureRealDirectoryTree(baseDir: string, ...segments: string[]): string {
  let current = path.resolve(baseDir);
  const assertDirectory = (directory: string): void => {
    const stat = fs.lstatSync(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new Error('Asset storage directory must be a real directory, not a symlink or special file.');
    }
  };
  assertDirectory(current);
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' ||
        segment.includes('/') || segment.includes('\\\\') ||
        /[\\u0000-\\u001f\\u007f]/.test(segment)) {
      throw new Error('Invalid asset storage directory segment.');
    }
    current = path.join(current, segment);
    try {
      fs.mkdirSync(current);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error &&
          (error as NodeJS.ErrnoException).code === 'EEXIST')) throw error;
    }
    assertDirectory(current);
  }
  return current;
}
