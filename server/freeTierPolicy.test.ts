import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const originalCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-free-quota-'));
process.chdir(tempDir);

try {
  const policy = await import('./freeTierPolicy.ts');

  assert.deepEqual(policy.FREE_TIER_MODELS, ['gemini-4-hydrogen', 'local-llm']);
  assert.equal(policy.isFreeTierModel('gemini-4-hydrogen'), true);
  assert.equal(policy.isFreeTierModel('local-llm'), true);
  assert.equal(policy.isFreeTierModel('gemini-3.5-flash-lite'), false);
  assert.throws(() => policy.assertFreeTierModel('gemini-3.5-flash-lite'), /not on the app's Free Mode allowlist/);
  assert.throws(() => policy.assertFreeTierModel('gemini-4-carbon'), /not on the app's Free Mode allowlist/);

  const uid = 'quota-batch-test-user';
  const reserved = policy.reserveUserQuotaBatch(uid, ['call-1', 'call-2', 'call-3']);
  assert.equal(reserved.used, 3);
  assert.equal(reserved.reserved, 3);
  assert.equal(reserved.remaining, policy.FREE_MODE_DAILY_LIMIT - 3);

  // Replaying the same persisted batch is idempotent.
  const replayed = policy.reserveUserQuotaBatch(uid, ['call-1', 'call-2', 'call-3']);
  assert.equal(replayed.used, 3);

  // Insufficient capacity rejects the whole batch and leaves no partial holds.
  const almostFull = Array.from({ length: policy.FREE_MODE_DAILY_LIMIT - 3 }, (_, i) => `fill-${i}`);
  policy.reserveUserQuotaBatch(uid, almostFull);
  assert.throws(
    () => policy.reserveUserQuotaBatch(uid, ['overflow-a', 'overflow-b']),
    /complete multi-call batch was not reserved/
  );
  const afterRejectedBatch = policy.getUserUsage(uid);
  assert.equal(afterRejectedBatch.used, policy.FREE_MODE_DAILY_LIMIT);
  assert.equal(afterRejectedBatch.remaining, 0);
  assert.equal(policy.getUserQuotaReservationState(uid, 'overflow-a'), undefined);
  assert.equal(policy.getUserQuotaReservationState(uid, 'overflow-b'), undefined);

  console.log('Free Mode model allowlist and persisted atomic quota batch tests passed.');
} finally {
  process.chdir(originalCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
}
