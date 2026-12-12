import fs from 'node:fs';
import path from 'node:path';
import { readRegularAssetFile } from './assetFilesystem.ts';

export type AssetDeletionResult = 'deleted' | 'absent';

function resolveAssetPath(baseDir: string, ...segments: string[]): string {
  const resolved = path.resolve(baseDir, ...segments);
  const normalizedBase = path.resolve(baseDir) + path.sep;
  if (!resolved.startsWith(normalizedBase)) {
    throw new Error('Invalid asset path outside storage boundary.');
  }
  return resolved;
}

function assertRealDirectoryIfPresent(directoryPath: string): boolean {
  try {
    const stat = fs.lstatSync(directoryPath);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new Error('Asset storage directory must be a real directory, not a symlink or special file.');
    }
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

export function deleteOwnedAssetFiles(input: {
  baseDir: string;
  ownerId: string;
  projectId: string;
  assetId: string;
}): AssetDeletionResult {
  const { baseDir, ownerId, projectId, assetId } = input;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(ownerId) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(projectId) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(assetId)) {
    throw new Error('Invalid asset ownership or identifier.');
  }

  const normalizedBase = path.resolve(baseDir);
  if (!assertRealDirectoryIfPresent(normalizedBase)) return 'absent';
  const ownerDir = resolveAssetPath(normalizedBase, ownerId);
  if (!assertRealDirectoryIfPresent(ownerDir)) return 'absent';
  const projectDir = resolveAssetPath(ownerDir, projectId);
  if (!assertRealDirectoryIfPresent(projectDir)) return 'absent';
  const filePath = resolveAssetPath(projectDir, `${assetId}.bin`);
  const metaPath = resolveAssetPath(projectDir, `${assetId}.meta.json`);
  // lstat detects dangling symlinks too; existsSync follows links and reports
  // false for a broken link, which could otherwise leave an orphaned path behind.
  const pathExists = (target: string): boolean => {
    try {
      fs.lstatSync(target);
      return true;
    } catch (error) {
      if (error instanceof Error && 'code' in error &&
          (error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  };
  const hasFile = pathExists(filePath);
  const hasMeta = pathExists(metaPath);
  if (!hasFile && !hasMeta) return 'absent';
  if (!hasMeta) throw new Error('Asset metadata is missing; refusing unsafe cleanup.');

  const meta = JSON.parse(readRegularAssetFile(metaPath).toString('utf8')) as {
    assetId?: unknown;
    projectId?: unknown;
    ownerId?: unknown;
  };
  if (meta.assetId !== assetId || meta.projectId !== projectId || meta.ownerId !== ownerId) {
    throw new Error('Asset ownership metadata does not authorize deletion.');
  }

  if (hasFile) {
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile()) throw new Error('Asset binary must be a regular file.');
    fs.unlinkSync(filePath);
  }
  fs.unlinkSync(metaPath);
  return 'deleted';
}
