import fs from 'node:fs';

/** Reject symlinks and special files before reading user-owned asset paths. */
export function assertRegularAssetFile(filePath: string): void {
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error('Stored asset path must be a regular file, not a symlink or special file.');
  }
}
