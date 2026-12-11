import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { probeStorageDirectory } from './storageDiagnostics.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-storage-probe-'));
try {
  const result = probeStorageDirectory(dir);
  assert.equal(result.ok, true, result.detail);
  assert.equal(result.atomicRename, true);
  assert.match(result.detail, /Persistence across host replacement\/redeploy is not proven/);
  assert.deepEqual(fs.readdirSync(dir), [], 'probe must clean up all temporary files');

  const blocked = path.join(dir, 'not-a-directory');
  fs.writeFileSync(blocked, 'file');
  const failed = probeStorageDirectory(blocked);
  assert.equal(failed.ok, false, 'a regular file cannot be used as a data directory');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['not-a-directory']);
  console.log('Storage diagnostics tests passed (exclusive write, fsync, rename, read-back, cleanup, failure reporting).');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
