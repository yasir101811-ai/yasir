import { createHash } from 'node:crypto';

export interface ExportAssetMetadata {
  assetId?: unknown;
  projectId?: unknown;
  ownerId?: unknown;
  fileName?: unknown;
  sha256?: unknown;
  byteSize?: unknown;
}

export interface ExportAssetRequest {
  assetId: unknown;
  fileName: unknown;
  folder?: unknown;
}

export const MAX_EXPORT_ASSET_BYTES = 35 * 1024 * 1024;

export interface VerifiedExportAsset {
  zipPath: string;
  bytes: Buffer;
  sha256: string;
}

/** Verify ownership and bytes before adding a user-selected asset to a ZIP. */
export function verifyExportAsset(
  request: ExportAssetRequest,
  projectId: string,
  ownerId: string,
  metadata: ExportAssetMetadata,
  bytes: Buffer,
  usedPaths: Set<string>,
): VerifiedExportAsset | null {
  if (typeof request.assetId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(request.assetId)) {
    throw new Error('Export blocked: media asset has an invalid ID.');
  }
  if (typeof request.fileName !== 'string' || !request.fileName.trim()) {
    throw new Error('Export blocked: media asset has no valid file name.');
  }
  const normalizedName = request.fileName.replace(/\\/g, '/');
  const fileName = normalizedName.split('/').pop() || '';
  if (!fileName || fileName === '.' || fileName === '..' || /[\u0000-\u001f\u007f]/.test(fileName)) {
    throw new Error('Export blocked: media asset has an invalid file name.');
  }
  if (fileName.toLowerCase().endsWith('.zip')) return null;

  const folder = request.folder === undefined || request.folder === null || request.folder === ''
    ? 'media'
    : typeof request.folder === 'string' ? request.folder.replace(/[^a-zA-Z0-9_-]/g, '') : '';
  if (!folder) throw new Error('Export blocked: media asset has an invalid folder.');
  if (
    metadata.assetId !== request.assetId ||
    metadata.fileName !== fileName ||
    metadata.projectId !== projectId ||
    metadata.ownerId !== ownerId
  ) {
    throw new Error('Export blocked: media asset belongs to a different project or owner.');
  }

  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > MAX_EXPORT_ASSET_BYTES) {
    throw new Error('Export blocked: media asset is empty or exceeds the 35 MB per-file limit.');
  }

  const actualHash = createHash('sha256').update(bytes).digest('hex');
  if (
    typeof metadata.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(metadata.sha256) ||
    metadata.sha256.toLowerCase() !== actualHash ||
    (metadata.byteSize !== undefined && metadata.byteSize !== bytes.length)
  ) {
    throw new Error('Export blocked: media asset failed SHA-256 or size integrity verification.');
  }

  const zipPath = `${folder}/${fileName}`;
  if (usedPaths.has(zipPath)) {
    throw new Error(`Export blocked: duplicate media filename "${zipPath}".`);
  }
  usedPaths.add(zipPath);
  return { zipPath, bytes, sha256: actualHash };
}
