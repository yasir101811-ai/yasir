import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readRegularAssetFile } from './assetFilesystem.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-asset-path-'));
try {
  const regular = path.join(dir, 'asset.bin');
  const target = path.join(dir, 'target.bin');
  fs.writeFileSync(regular, 'asset bytes');
  fs.writeFileSync(target, 'target bytes');
  assert.equal(readRegularAssetFile(regular).toString('utf8'), 'asset bytes');
  assert.throws(() => readRegularAssetFile(dir), /regular file/);
  // A FIFO can block an ordinary read-only open; it must be rejected by the lstat check.
  if (process.platform === 'linux') {
    const fifo = path.join(dir, 'asset.pipe');
    execFileSync('mkfifo', [fifo]);
    assert.throws(() => readRegularAssetFile(fifo), /regular file/);
  }
  const link = path.join(dir, 'link.bin');
  try {
    fs.symlinkSync(target, link);
    assert.throws(() => readRegularAssetFile(link));
  } catch (error) {
    if (!(error instanceof Error) || !/EPERM|EACCES|operation not permitted/i.test(error.message)) throw error;
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log('Asset filesystem tests passed.');
