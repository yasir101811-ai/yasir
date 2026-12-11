import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { verifyExportAsset } from './exportAssetIntegrity.ts';

const bytes = Buffer.from('verified video bytes');
const sha256 = createHash('sha256').update(bytes).digest('hex');
const request = { assetId: 'clip_001', fileName: 'Episode_01_Scene_01.mp4', folder: 'media' };
const metadata = {
  assetId: 'clip_001',
  projectId: 'project_1',
  ownerId: 'user_1',
  fileName: request.fileName,
  sha256,
  byteSize: bytes.length,
};
const paths = new Set<string>();
const verified = verifyExportAsset(request, 'project_1', 'user_1', metadata, bytes, paths);
assert.equal(verified?.zipPath, 'media/Episode_01_Scene_01.mp4');
assert.equal(verified?.sha256, sha256);
assert.equal(verified?.bytes, bytes);
assert.ok(paths.has('media/Episode_01_Scene_01.mp4'));

assert.throws(
  () => verifyExportAsset(request, 'another_project', 'user_1', metadata, bytes, new Set()),
  /different project or owner/,
);
assert.throws(
  () => verifyExportAsset(request, 'project_1', 'another_user', metadata, bytes, new Set()),
  /different project or owner/,
);
assert.throws(
  () => verifyExportAsset(request, 'project_1', 'user_1', { ...metadata, assetId: 'other_clip' }, bytes, new Set()),
  /different project or owner/,
);
assert.throws(
  () => verifyExportAsset(request, 'project_1', 'user_1', { ...metadata, sha256: '0'.repeat(64) }, bytes, new Set()),
  /SHA-256 or size integrity/,
);
assert.throws(
  () => verifyExportAsset(request, 'project_1', 'user_1', { ...metadata, byteSize: bytes.length + 1 }, bytes, new Set()),
  /SHA-256 or size integrity/,
);
assert.throws(
  () => verifyExportAsset(request, 'project_1', 'user_1', { ...metadata, byteSize: undefined }, bytes, new Set()),
  /SHA-256 or size integrity/,
  'ZIP export must reject legacy media metadata without an exact byte size',
);
assert.throws(
  () => verifyExportAsset({ ...request, assetId: '../clip' }, 'project_1', 'user_1', metadata, bytes, new Set()),
  /invalid ID/,
);
assert.throws(
  () => verifyExportAsset({ ...request, fileName: '..' }, 'project_1', 'user_1', metadata, bytes, new Set()),
  /invalid file name/,
);
assert.throws(
  () => verifyExportAsset({ ...request, folder: '!!!' }, 'project_1', 'user_1', metadata, bytes, new Set()),
  /invalid folder/,
);
assert.equal(
  verifyExportAsset({ ...request, fileName: 'archive.ZIP' }, 'project_1', 'user_1', metadata, bytes, new Set()),
  null,
  'nested ZIP files must be excluded',
);
const duplicatePaths = new Set<string>();
verifyExportAsset(request, 'project_1', 'user_1', metadata, bytes, duplicatePaths);
assert.throws(
  () => verifyExportAsset(request, 'project_1', 'user_1', metadata, bytes, duplicatePaths),
  /duplicate media filename/,
);

console.log('Export asset integrity tests passed.');

assert.throws(
  () => verifyExportAsset({ ...request, fileName: 'renamed.mp4' }, 'project_1', 'user_1', metadata, bytes, new Set()),
  /different project or owner/,
);

assert.throws(
  () => verifyExportAsset(request, 'project_1', 'user_1', metadata, Buffer.alloc(35 * 1024 * 1024 + 1), new Set()),
  /35 MB per-file limit/,
);
assert.throws(
  () => verifyExportAsset(request, 'project_1', 'user_1', metadata, Buffer.alloc(0), new Set()),
  /empty or exceeds/,
);
