import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertRegularAssetFile } from './assetFilesystem.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-asset-path-'));
try {
  const regular = path.join(dir, 'asset.bin');
  const target = path.join(dir, 'target.bin');
  fs.writeFileSync(regular, 'asset');
  fs.writeFileSync(target, 'target');
  assert.doesNotThrow(() => assertRegularAssetFile(regular));
  const link = path.join(dir, 'link.bin');
  try {
    fs.symlinkSync(target, link);
    assert.throws(() => assertRegularAssetFile(link), /regular file/);
  } catch (error) {
    if (!(error instanceof Error) || !/EPERM|EACCES|operation not permitted/i.test(error.message)) throw error;
  }
  assert.throws(() => assertRegularAssetFile(dir), /regular file/);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log('Asset filesystem tests passed.');
