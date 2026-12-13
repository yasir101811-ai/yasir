import assert from 'node:assert/strict';
import { isTransientProviderError, reserveRetryAttemptQuota } from './jobRetryPolicy.ts';

for (const message of ['HTTP 429', 'RESOURCE_EXHAUSTED', 'HTTP 503', 'UNAVAILABLE', 'request timeout', 'ECONNRESET']) {
  assert.equal(isTransientProviderError(message), true, message);
}
for (const message of ['HTTP 400', 'invalid JSON', 'PERMISSION_DENIED', 'not found']) {
  assert.equal(isTransientProviderError(message), false, message);
}

const reserved: Array<{ ownerId: string; reservationId: string }> = [];
const reserve = (ownerId: string, reservationId: string) => {
  reserved.push({ ownerId, reservationId });
};
const first = reserveRetryAttemptQuota('user-a', 'job-a', 2, reserve);
const second = reserveRetryAttemptQuota('user-a', 'job-a', 3, reserve);
assert.ok(first.reservationId);
assert.ok(second.reservationId);
assert.notEqual(first.reservationId, second.reservationId);
assert.deepEqual(reserved, [
  { ownerId: 'user-a', reservationId: first.reservationId },
  { ownerId: 'user-a', reservationId: second.reservationId },
]);

const exhausted = reserveRetryAttemptQuota('user-a', 'job-a', 4, () => {
  throw new Error('Daily Free Mode limit reached.');
});
assert.equal(exhausted.reservationId, undefined);
assert.equal(exhausted.error, 'Daily Free Mode limit reached.');

console.log('Job retry policy tests passed (transient classification, unique per-attempt reservations, quota-exhaustion stop).');
