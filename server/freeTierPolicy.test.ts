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


  // Persisted multi-call batches reconcile after a simulated process restart.
  const recoveryUid = 'quota-batch-recovery-user';
  policy.reserveUserQuotaBatch(recoveryUid, [
    'recover-active', 'recover-completed', 'recover-failed',
    'recover-orphan', 'recover-already-committed',
  ]);
  policy.commitUserQuota(recoveryUid, 'recover-already-committed');
  policy.reconcileQuotaForPersistedJobs([
    { ownerId: recoveryUid, quotaReservationId: 'recover-active', status: 'queued' },
    { ownerId: recoveryUid, quotaReservationId: 'recover-completed', status: 'completed' },
    { ownerId: recoveryUid, quotaReservationId: 'recover-failed', status: 'failed' },
    // recover-orphan is intentionally absent: its job record was never persisted.
    { ownerId: recoveryUid, quotaReservationId: 'recover-already-committed', status: 'failed' },
  ]);
  assert.equal(policy.getUserQuotaReservationState(recoveryUid, 'recover-active'), 'reserved');
  assert.equal(policy.getUserQuotaReservationState(recoveryUid, 'recover-completed'), 'committed');
  assert.equal(policy.getUserQuotaReservationState(recoveryUid, 'recover-failed'), 'released');
  assert.equal(policy.getUserQuotaReservationState(recoveryUid, 'recover-orphan'), 'released');
  assert.equal(policy.getUserQuotaReservationState(recoveryUid, 'recover-already-committed'), 'committed');
  const recovered = policy.getUserUsage(recoveryUid);
  assert.equal(recovered.committed, 2);
  assert.equal(recovered.reserved, 1);
  assert.equal(recovered.used, 3);

  // Reconcile a job's entire persisted provider-attempt history, not only its latest pointer.
  const attemptsUid = 'quota-provider-attempt-history-user';
  policy.reserveUserQuotaBatch(attemptsUid, [
    'attempt-committed', 'attempt-succeeded', 'attempt-failed', 'attempt-never-started',
  ]);
  policy.commitUserQuota(attemptsUid, 'attempt-committed');
  policy.commitUserQuota(attemptsUid, 'attempt-succeeded');
  policy.commitUserQuota(attemptsUid, 'attempt-failed');
  policy.reconcileQuotaForPersistedJobs([{
    ownerId: attemptsUid,
    quotaReservationId: 'attempt-never-started',
    status: 'failed',
    providerCalls: [
      { reservationId: 'attempt-committed', state: 'committed' },
      { reservationId: 'attempt-succeeded', state: 'succeeded' },
      { reservationId: 'attempt-failed', state: 'failed' },
      { reservationId: 'attempt-never-started', state: 'reserved' },
    ],
  }]);
  assert.equal(policy.getUserQuotaReservationState(attemptsUid, 'attempt-committed'), 'committed');
  assert.equal(policy.getUserQuotaReservationState(attemptsUid, 'attempt-succeeded'), 'committed');
  assert.equal(policy.getUserQuotaReservationState(attemptsUid, 'attempt-failed'), 'committed');
  assert.equal(policy.getUserQuotaReservationState(attemptsUid, 'attempt-never-started'), 'released');
  assert.equal(policy.getUserUsage(attemptsUid).committed, 3);
  assert.equal(policy.getUserUsage(attemptsUid).reserved, 0);

  console.log('Free Mode model allowlist, persisted atomic quota batch, and restart reconciliation tests passed.');
} finally {
  process.chdir(originalCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
}
