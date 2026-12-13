import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deleteOwnedAssetFiles } from './assetDeletion.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-asset-delete-'));
const owner = 'user_123';
const project = 'project_123';
const asset = 'asset_123';
const dir = path.join(root, owner, project);
fs.mkdirSync(dir, { recursive: true });
const filePath = path.join(dir, `${asset}.bin`);
const metaPath = path.join(dir, `${asset}.meta.json`);
const metadata = { ownerId: owner, projectId: project, assetId: asset };

try {
  assert.equal(deleteOwnedAssetFiles({ baseDir: root, ownerId: owner, projectId: project, assetId: asset }), 'absent');

  fs.writeFileSync(filePath, 'media bytes');
  fs.writeFileSync(metaPath, JSON.stringify(metadata));
  assert.equal(deleteOwnedAssetFiles({ baseDir: root, ownerId: owner, projectId: project, assetId: asset }), 'deleted');
  assert.equal(fs.existsSync(filePath), false);
  assert.equal(fs.existsSync(metaPath), false);
  assert.equal(deleteOwnedAssetFiles({ baseDir: root, ownerId: owner, projectId: project, assetId: asset }), 'absent');

  fs.writeFileSync(filePath, 'protected bytes');
  fs.writeFileSync(metaPath, JSON.stringify({ ...metadata, ownerId: 'another_user' }));
  assert.throws(
    () => deleteOwnedAssetFiles({ baseDir: root, ownerId: owner, projectId: project, assetId: asset }),
    /ownership metadata/
  );
  assert.equal(fs.readFileSync(filePath, 'utf8'), 'protected bytes');

  fs.unlinkSync(metaPath);
  assert.throws(
    () => deleteOwnedAssetFiles({ baseDir: root, ownerId: owner, projectId: project, assetId: asset }),
    /metadata is missing/
  );
  assert.equal(fs.existsSync(filePath), true);

  assert.throws(
    () => deleteOwnedAssetFiles({ baseDir: root, ownerId: owner, projectId: '../outside', assetId: asset }),
    /Invalid asset ownership/
  );
  assert.throws(
    () => deleteOwnedAssetFiles({ baseDir: root, ownerId: '../outside', projectId: project, assetId: asset }),
    /Invalid asset ownership/
  );

  const symlinkAsset = 'asset_link';
  const symlinkPath = path.join(dir, `${symlinkAsset}.bin`);
  const targetPath = path.join(dir, 'target.bin');
  fs.writeFileSync(targetPath, 'do not remove target');
  fs.symlinkSync(targetPath, symlinkPath);
  fs.writeFileSync(path.join(dir, `${symlinkAsset}.meta.json`), JSON.stringify({
    ownerId: owner, projectId: project, assetId: symlinkAsset,
  }));
  assert.throws(
    () => deleteOwnedAssetFiles({ baseDir: root, ownerId: owner, projectId: project, assetId: symlinkAsset }),
    /regular file/
  );
  assert.equal(fs.readFileSync(targetPath, 'utf8'), 'do not remove target');
  assert.equal(fs.lstatSync(symlinkPath).isSymbolicLink(), true);

  // lstat must also detect a dangling link; existsSync follows it and returns false.
  const danglingAsset = 'asset_dangling';
  const danglingPath = path.join(dir, `${danglingAsset}.bin`);
  fs.symlinkSync(path.join(dir, 'missing-target.bin'), danglingPath);
  fs.writeFileSync(path.join(dir, `${danglingAsset}.meta.json`), JSON.stringify({
    ownerId: owner, projectId: project, assetId: danglingAsset,
  }));
  assert.throws(
    () => deleteOwnedAssetFiles({ baseDir: root, ownerId: owner, projectId: project, assetId: danglingAsset }),
    /regular file/
  );
  assert.equal(fs.lstatSync(danglingPath).isSymbolicLink(), true);
  assert.equal(fs.existsSync(path.join(dir, `${danglingAsset}.meta.json`)), true);

  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside);
  const outsideAsset = 'asset_outside';
  fs.writeFileSync(path.join(outside, `${outsideAsset}.bin`), 'outside protected');
  fs.writeFileSync(path.join(outside, `${outsideAsset}.meta.json`), JSON.stringify({
    ownerId: owner, projectId: project, assetId: outsideAsset,
  }));
  const symlinkOwner = 'user_link';
  fs.symlinkSync(outside, path.join(root, symlinkOwner), 'dir');
  assert.throws(
    () => deleteOwnedAssetFiles({ baseDir: root, ownerId: symlinkOwner, projectId: project, assetId: outsideAsset }),
    /real directory/
  );
  assert.equal(fs.readFileSync(path.join(outside, `${outsideAsset}.bin`), 'utf8'), 'outside protected');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log('Owner-verified asset deletion tests passed.');
