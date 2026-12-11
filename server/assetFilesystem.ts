import fs from 'node:fs';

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
