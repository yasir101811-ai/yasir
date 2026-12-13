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
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-storage-outside-'));
  const linked = path.join(dir, 'linked');
  try {
    fs.symlinkSync(outside, linked, 'dir');
    const symlinkFailure = probeStorageDirectory(path.join(linked, 'probe'));
    assert.equal(symlinkFailure.ok, false, 'symlinked path components must be rejected');
    assert.match(symlinkFailure.detail, /real directories/);
    assert.deepEqual(fs.readdirSync(outside), [], 'probe must not write outside the configured storage directory');
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }

  console.log('Storage diagnostics tests passed (exclusive write, fsync, rename, read-back, cleanup, failure reporting, symlink rejection).');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
