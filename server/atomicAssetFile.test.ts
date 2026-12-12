import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeNewFileAtomic } from './atomicAssetFile.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-asset-'));
try {
  const target = path.join(dir, 'asset.bin');
  const payload = Buffer.from('asset-bytes');
  writeNewFileAtomic(target, payload);
  assert.deepEqual(fs.readFileSync(target), payload);
  assert.throws(() => writeNewFileAtomic(target, Buffer.from('replacement')), /EEXIST/);
  assert.deepEqual(fs.readFileSync(target), payload);
  assert.deepEqual(fs.readdirSync(dir), ['asset.bin']);

  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-asset-outside-'));
  const linkedDir = path.join(dir, 'linked-directory');
  try {
    fs.symlinkSync(outsideDir, linkedDir, 'dir');
    assert.throws(
      () => writeNewFileAtomic(path.join(linkedDir, 'escaped.bin'), Buffer.from('blocked')),
      /real directory/
    );
    assert.deepEqual(fs.readdirSync(outsideDir), []);
  } finally {
    fs.rmSync(outsideDir, { recursive: true, force: true });
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log('Atomic asset file tests passed.');
