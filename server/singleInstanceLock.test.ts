import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { acquireSingleInstanceLock } from './singleInstanceLock.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-single-instance-'));
const lockPath = path.join(dir, '.dastaan-server.lock');

try {
  const release = acquireSingleInstanceLock(dir);
  assert.equal(fs.existsSync(lockPath), true);
  const owner = JSON.parse(fs.readFileSync(lockPath, 'utf-8')) as { pid: number; token: string };
  assert.equal(owner.pid, process.pid);
  assert.ok(owner.token.length >= 32);

  assert.throws(
    () => acquireSingleInstanceLock(dir),
    /Another Dastaan Studio process already owns this data directory/,
    'a second server process must fail closed',
  );
  assert.equal(fs.existsSync(lockPath), true, 'a rejected second process must not remove the active lock');

  release();
  assert.equal(fs.existsSync(lockPath), false);
  release();
  assert.equal(fs.existsSync(lockPath), false, 'release must be idempotent');

  // A crash can leave a lock behind. Never assume it is stale or delete it automatically.
  fs.writeFileSync(lockPath, JSON.stringify({ pid: 99999999, startedAt: 'old' }), { mode: 0o600 });
  assert.throws(() => acquireSingleInstanceLock(dir), /confirm it is gone and remove .* manually/);
  assert.equal(fs.existsSync(lockPath), true, 'stale-looking locks must be preserved for operator review');

  console.log('Single-instance lock tests passed (exclusive acquisition, duplicate rejection, safe release, stale-lock fail-closed).');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
