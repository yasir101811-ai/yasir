import assert from 'node:assert/strict';
import {
  commitQuota,
  getQuotaSnapshot,
  releaseQuota,
  reserveQuota,
  reserveQuotaBatch,
  reconcileQuotaReservations,
  type UserUsageLedger,
} from './quotaLedger.ts';

const date = '2026-12-11';
let ledger: UserUsageLedger | undefined;

ledger = reserveQuota(ledger, date, 'job-a-attempt-1', 2);
assert.deepEqual(getQuotaSnapshot(ledger, date, 2), {
  date, used: 1, committed: 0, reserved: 1, limit: 2, remaining: 1,
});

// A duplicate enqueue/replay with the same reservation ID does not charge twice.
ledger = reserveQuota(ledger, date, 'job-a-attempt-1', 2);
assert.equal(getQuotaSnapshot(ledger, date, 2).used, 1);

// A second in-flight request reserves the final slot; a third is rejected.
ledger = reserveQuota(ledger, date, 'job-b-attempt-1', 2);
assert.equal(getQuotaSnapshot(ledger, date, 2).remaining, 0);
assert.throws(() => reserveQuota(ledger, date, 'job-c-attempt-1', 2), /Daily Free Mode limit reached/);

// Commit is idempotent and converts a reservation into exactly one used request.
ledger = commitQuota(ledger, date, 'job-a-attempt-1');
ledger = commitQuota(ledger, date, 'job-a-attempt-1');
assert.deepEqual(getQuotaSnapshot(ledger, date, 2), {
  date, used: 2, committed: 1, reserved: 1, limit: 2, remaining: 0,
});

// Releasing an uncommitted reservation restores one slot, and repeated release is harmless.
ledger = releaseQuota(ledger, date, 'job-b-attempt-1');
ledger = releaseQuota(ledger, date, 'job-b-attempt-1');
assert.equal(getQuotaSnapshot(ledger, date, 2).remaining, 1);

// A committed request can never be refunded by a late/double release.
ledger = releaseQuota(ledger, date, 'job-a-attempt-1');
assert.equal(getQuotaSnapshot(ledger, date, 2).committed, 1);
assert.equal(getQuotaSnapshot(ledger, date, 2).remaining, 1);

// A released reservation ID cannot be reused; a retry must receive a new ID.
assert.throws(
  () => reserveQuota(ledger, date, 'job-b-attempt-1', 2),
  /already released/
);
ledger = reserveQuota(ledger, date, 'job-b-retry-1', 2);
assert.equal(getQuotaSnapshot(ledger, date, 2).reserved, 1);

// Existing usage.json entries are migrated without losing today's historical count.
const legacy: UserUsageLedger = { date, count: 7 };
assert.equal(getQuotaSnapshot(legacy, date, 40).used, 7);
const migrated = reserveQuota(legacy, date, 'new-job', 40);
assert.equal(getQuotaSnapshot(migrated, date, 40).used, 8);

// Reservations are scoped by UTC day; yesterday's pending state does not block today's new jobs.
assert.equal(getQuotaSnapshot(migrated, '2026-12-12', 40).used, 0);

// The same reservation ID remains idempotent across midnight and settles against its original day.
let overnight = reserveQuota(undefined, date, 'overnight-job', 2);
const nextDate = '2026-12-12';
assert.equal(reserveQuota(overnight, nextDate, 'overnight-job', 2), overnight);
overnight = commitQuota(overnight, date, 'overnight-job');
overnight = commitQuota(overnight, date, 'overnight-job');
assert.equal(getQuotaSnapshot(overnight, date, 2).committed, 1);
assert.equal(getQuotaSnapshot(overnight, nextDate, 2).used, 0);

// Multi-call pipelines reserve the complete request budget atomically before any provider call.
let batch: UserUsageLedger | undefined;
batch = reserveQuotaBatch(batch, date, ['chunk-1', 'chunk-2', 'chunk-3'], 3);
assert.deepEqual(getQuotaSnapshot(batch, date, 3), {
  date, used: 3, committed: 0, reserved: 3, limit: 3, remaining: 0,
});
// Repeating the same batch is idempotent and does not reserve duplicate slots.
const repeatedBatch = reserveQuotaBatch(batch, date, ['chunk-1', 'chunk-2', 'chunk-3'], 3);
assert.deepEqual(getQuotaSnapshot(repeatedBatch, date, 3), getQuotaSnapshot(batch, date, 3));
// A batch that cannot fit is rejected without partially reserving any IDs.
let insufficient: UserUsageLedger | undefined;
insufficient = reserveQuota(insufficient, date, 'already-held', 3);
assert.throws(
  () => reserveQuotaBatch(insufficient, date, ['next-1', 'next-2', 'next-3'], 3),
  /complete multi-call batch was not reserved/
);
assert.deepEqual(getQuotaSnapshot(insufficient, date, 3), {
  date, used: 1, committed: 0, reserved: 1, limit: 3, remaining: 2,
});
assert.equal(insufficient?.days?.[date]?.reservations['next-1'], undefined);
assert.throws(() => reserveQuotaBatch(batch, date, ['duplicate', 'duplicate'], 5), /must be unique/);
assert.throws(() => reserveQuotaBatch(batch, date, [''], 5), /non-empty string/);
assert.throws(() => reserveQuotaBatch(batch, date, [], 5), /At least one/);
batch = commitQuota(batch, date, 'chunk-1');
batch = releaseQuota(batch, '2026-12-11', 'chunk-2');
assert.deepEqual(getQuotaSnapshot(batch, date, 3), {
  date, used: 2, committed: 1, reserved: 1, limit: 3, remaining: 1,
});
assert.throws(() => reserveQuotaBatch(batch, date, ['chunk-1', 'chunk-2'], 5), /already released/);
console.log('Atomic multi-call quota batch tests passed (all-or-nothing reservation, idempotency, unique IDs, per-call settlement).');

console.log('Quota ledger tests passed (idempotent reserve/commit/release, limits, retries, legacy migration).');

let recovery: UserUsageLedger | undefined;
recovery = reserveQuota(recovery, date, 'recovery-active', 5);
recovery = reserveQuota(recovery, date, 'recovery-completed', 5);
recovery = reserveQuota(recovery, date, 'recovery-failed', 5);
recovery = reserveQuota(recovery, date, 'recovery-orphan', 5);
recovery = reconcileQuotaReservations(recovery, {
  'recovery-active': 'processing',
  'recovery-completed': 'completed',
  'recovery-failed': 'failed',
});
assert.equal(getQuotaSnapshot(recovery, date, 5).committed, 1);
assert.equal(getQuotaSnapshot(recovery, date, 5).reserved, 1);
assert.equal(getQuotaSnapshot(recovery, date, 5).remaining, 3);
assert.equal(recovery?.days?.[date]?.reservations['recovery-failed'], 'released');
assert.equal(recovery?.days?.[date]?.reservations['recovery-orphan'], 'released');
console.log('Quota restart reconciliation tests passed (active holds retained, completed committed, failed/orphaned released).');

// Crash point: the durable job intent says "committed", but the separate quota
// file still says "reserved". Startup reconciliation must conservatively charge
// that uncertain call and release every later unstarted chunk.
let intentBeforeQuotaCommit: UserUsageLedger | undefined;
intentBeforeQuotaCommit = reserveQuotaBatch(intentBeforeQuotaCommit, date, ['chunk-intent-1', 'chunk-intent-2'], 5);
intentBeforeQuotaCommit = reconcileQuotaReservations(intentBeforeQuotaCommit, {
  'chunk-intent-1': 'completed',
  'chunk-intent-2': 'failed',
});
assert.deepEqual(getQuotaSnapshot(intentBeforeQuotaCommit, date, 5), {
  date, used: 1, committed: 1, reserved: 0, limit: 5, remaining: 4,
});
assert.equal(intentBeforeQuotaCommit?.days?.[date]?.reservations['chunk-intent-1'], 'committed');
assert.equal(intentBeforeQuotaCommit?.days?.[date]?.reservations['chunk-intent-2'], 'released');
console.log('Crash-point quota intent reconciliation passed (uncertain intent charged; future chunk released).');
