import assert from 'node:assert/strict';
import {
  commitProviderCall,
  createProviderCallLedger,
  isValidProviderCallLedger,
  recoverProviderCallLedger,
  releaseProviderCall,
  settleProviderCall,
} from './providerCallLedger.ts';

assert.throws(() => createProviderCallLedger([]), /At least one/);
assert.throws(() => createProviderCallLedger(['x', 'x']), /unique/);
assert.throws(() => createProviderCallLedger(['']), /non-empty/);

assert.equal(isValidProviderCallLedger(createProviderCallLedger(['a', 'b'])), true);
assert.equal(isValidProviderCallLedger([
  { reservationId: 'a', state: 'succeeded' },
  { reservationId: 'b', state: 'reserved' },
]), true);
assert.equal(isValidProviderCallLedger([
  { reservationId: 'a', state: 'reserved' },
  { reservationId: 'a', state: 'failed' },
]), false);
assert.equal(isValidProviderCallLedger([
  { reservationId: 'a', state: 'committed' },
  { reservationId: 'b', state: 'committed' },
]), false);
assert.equal(isValidProviderCallLedger([
  { reservationId: 'a', state: 'unknown' },
]), false);
assert.equal(isValidProviderCallLedger([{ reservationId: ' ', state: 'reserved' }]), false);
assert.equal(isValidProviderCallLedger({}), false);

let calls = createProviderCallLedger(['chunk-1', 'chunk-2', 'chunk-3']);
assert.deepEqual(calls.map((call) => call.state), ['reserved', 'reserved', 'reserved']);

// A provider call is charged/committed before network invocation and may never be replayed.
calls = commitProviderCall(calls, 'chunk-1');
calls = commitProviderCall(calls, 'chunk-1'); // idempotent
assert.equal(calls[0].state, 'committed');
assert.throws(() => releaseProviderCall(calls, 'chunk-1'), /Invalid provider call transition/);

// Completed calls settle, and cannot later be rewritten as failures.
calls = settleProviderCall(calls, 'chunk-1', 'succeeded');
calls = settleProviderCall(calls, 'chunk-1', 'succeeded');
assert.equal(calls[0].state, 'succeeded');
assert.throws(() => settleProviderCall(calls, 'chunk-1', 'failed'), /Invalid provider call transition/);

// A call that never entered the provider can release its reserved slot.
calls = releaseProviderCall(calls, 'chunk-2');
assert.equal(calls[1].state, 'released');
assert.throws(() => commitProviderCall(calls, 'chunk-2'), /Invalid provider call transition/);

// Restart with an active parent job retains unstarted calls.
const activeRecovery = recoverProviderCallLedger(calls, 'queued');
assert.equal(activeRecovery[2].state, 'reserved');
assert.equal(activeRecovery[0].state, 'succeeded');

// Restart after terminal parent status releases only unstarted reservations.
// A committed/in-flight call is retained conservatively and must not be replayed.
let interrupted = createProviderCallLedger(['reserved-before-crash', 'provider-may-have-received']);
interrupted = commitProviderCall(interrupted, 'provider-may-have-received');
const recovered = recoverProviderCallLedger(interrupted, 'processing');
assert.equal(recovered[0].state, 'released');
assert.equal(recovered[1].state, 'committed');

assert.throws(() => commitProviderCall(calls, 'missing'), /was not found/);
console.log('Provider call ledger tests passed (idempotent transitions, safe release, and no replay after uncertain provider delivery).');
