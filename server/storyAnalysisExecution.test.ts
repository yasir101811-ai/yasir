import assert from 'node:assert/strict';
import { createStoryAnalysisPlan } from './storyAnalysisPlan.ts';
import {
  commitNextStoryChunk,
  createStoryAnalysisExecution,
  recoverStoryAnalysisExecution,
  settleStoryChunk,
  validateStoryAnalysisExecution,
} from './storyAnalysisExecution.ts';

const source = 'کہانی کا آغاز۔\n\n' + 'Story detail. '.repeat(2400) + '\n\nاختتام۔';
const plan = createStoryAnalysisPlan('job_exec_01', source, {
  maxChunkChars: 10000,
  contextChars: 200,
});
assert.ok(plan.chunks.length > 1);
const forgedPlan = structuredClone(plan);
forgedPlan.chunks[0].sourceText = 'forged source';
assert.throws(
  () => createStoryAnalysisExecution(forgedPlan),
  /malformed/,
);
const forgedReservationPlan = structuredClone(plan);
forgedReservationPlan.reservationIds[0] = 'job:other:story-chunk:001';
assert.throws(
  () => createStoryAnalysisExecution(forgedReservationPlan),
  /reservation IDs/,
);
const outOfBoundsContextPlan = structuredClone(plan);
outOfBoundsContextPlan.chunks[0].contextEnd = plan.sourceLength + 10;
outOfBoundsContextPlan.chunks[0].contextText += '0123456789';
assert.throws(
  () => createStoryAnalysisExecution(outOfBoundsContextPlan),
  /malformed/,
);

const incompletePlan = structuredClone(plan);
incompletePlan.sourceLength += 1;
assert.throws(
  () => createStoryAnalysisExecution(incompletePlan),
  /complete source length/,
);

const initial = createStoryAnalysisExecution(plan);
validateStoryAnalysisExecution(initial);
const restoredExecution = JSON.parse(JSON.stringify(initial));
validateStoryAnalysisExecution(restoredExecution);
const invalidRestoredExecution = structuredClone(initial);
invalidRestoredExecution.attempts[0].reservationId = 'job:tampered:story-chunk:001';
assert.throws(() => validateStoryAnalysisExecution(invalidRestoredExecution), /ledger is invalid/);
assert.equal(initial.status, 'ready');
assert.ok(initial.attempts.every((item) => item.state === 'reserved'));

assert.throws(() => commitNextStoryChunk(initial, 1), /source order/);
let running = commitNextStoryChunk(initial, 0);
assert.equal(running.attempts[0].state, 'committed');
assert.throws(() => commitNextStoryChunk(running, 0), /reserved/);
running = settleStoryChunk(running, 0, { state: 'succeeded', result: { events: [] } });
assert.equal(running.status, 'ready');
assert.deepEqual(running.attempts[0].result, { events: [] });
const restoredPartial = JSON.parse(JSON.stringify(running));
validateStoryAnalysisExecution(restoredPartial);
assert.deepEqual(restoredPartial.attempts[0].result, { events: [] }, 'completed chunk result survives JSON persistence');
assert.equal(restoredPartial.attempts[1].state, 'reserved', 'only the next ordered chunk remains reserved');


// Restart with a successfully saved prefix and untouched reservations is safe:
// retain the prefix and resume only the next ordered chunk.
const recoveredActivePrefix = recoverStoryAnalysisExecution(restoredPartial, true);
assert.equal(recoveredActivePrefix.status, 'ready');
assert.equal(recoveredActivePrefix.attempts[0].state, 'succeeded');
assert.ok(recoveredActivePrefix.attempts.slice(1).every((item) => item.state === 'reserved'));
validateStoryAnalysisExecution(JSON.parse(JSON.stringify(recoveredActivePrefix)));
// If the parent is no longer active, preserve saved work but release the tail.
const recoveredInactivePrefix = recoverStoryAnalysisExecution(restoredPartial, false);
assert.equal(recoveredInactivePrefix.status, 'abandoned');
assert.equal(recoveredInactivePrefix.attempts[0].state, 'succeeded');
assert.ok(recoveredInactivePrefix.attempts.slice(1).every((item) => item.state === 'released'));
\nconst failed = settleStoryChunk(
  commitNextStoryChunk(running, 1),
  1,
  { state: 'failed', error: 'provider unavailable' },
);
assert.equal(failed.status, 'failed');
assert.ok(failed.attempts.slice(2).every((item) => item.state === 'released'), 'failed analysis releases every later chunk reservation');
validateStoryAnalysisExecution(JSON.parse(JSON.stringify(failed)));
const failedWithHeldLaterReservation = structuredClone(failed);
failedWithHeldLaterReservation.attempts[2].state = 'reserved';
assert.throws(() => validateStoryAnalysisExecution(failedWithHeldLaterReservation), /release every later chunk/);
assert.throws(() => commitNextStoryChunk(failed, 2), /not accepting/);

let complete = createStoryAnalysisExecution(plan);
for (let index = 0; index < plan.chunks.length; index += 1) {
  complete = commitNextStoryChunk(complete, index);
  complete = settleStoryChunk(complete, index, { state: 'succeeded', result: { index } });
}
assert.equal(complete.status, 'completed');

const interrupted = recoverStoryAnalysisExecution(
  commitNextStoryChunk(createStoryAnalysisExecution(plan), 0),
  true,
);
assert.equal(interrupted.status, 'interrupted');
assert.equal(interrupted.attempts[0].state, 'failed');
assert.match(interrupted.attempts[0].error || '', /uncertain/);
assert.ok(interrupted.attempts.slice(1).every((item) => item.state === 'released'));
const forgedInterruptedWithHeldQuota = structuredClone(interrupted);
forgedInterruptedWithHeldQuota.attempts[1].state = 'reserved';
assert.throws(
  () => recoverStoryAnalysisExecution(forgedInterruptedWithHeldQuota, true),
  /release every later chunk/,
);
const recoveredAgain = recoverStoryAnalysisExecution(interrupted, true);
assert.equal(recoveredAgain.status, 'interrupted');
assert.equal(recoveredAgain.attempts[0].state, 'failed');
assert.ok(recoveredAgain.attempts.slice(1).every((item) => item.state === 'released'));

const failedWithPending = settleStoryChunk(
  commitNextStoryChunk(createStoryAnalysisExecution(plan), 0),
  0,
  { state: 'failed', error: 'provider rejected request' },
);
const recoveredFailed = recoverStoryAnalysisExecution(failedWithPending, true);
assert.equal(recoveredFailed.status, 'failed');
assert.ok(recoveredFailed.attempts.slice(1).every((item) => item.state === 'released'));
validateStoryAnalysisExecution(JSON.parse(JSON.stringify(recoveredFailed)));
const recoveredFailedAgain = recoverStoryAnalysisExecution(recoveredFailed, true);
assert.equal(recoveredFailedAgain.status, 'failed', 'terminal failure cannot be revived after restart');
assert.deepEqual(recoveredFailedAgain.attempts, recoveredFailed.attempts, 'repeated recovery preserves settled chunk history');

const abandoned = recoverStoryAnalysisExecution(createStoryAnalysisExecution(plan), false);
assert.equal(abandoned.status, 'abandoned');
assert.ok(abandoned.attempts.every((item) => item.state === 'released'));
assert.equal(recoverStoryAnalysisExecution(abandoned, false).status, 'abandoned');
assert.equal(recoverStoryAnalysisExecution(abandoned, true).status, 'abandoned');
assert.throws(() => commitNextStoryChunk(abandoned, 0), /not accepting/);

let partialBeforeAbandon = commitNextStoryChunk(createStoryAnalysisExecution(plan), 0);
partialBeforeAbandon = settleStoryChunk(partialBeforeAbandon, 0, {
  state: 'succeeded', result: { events: ['first chunk'] },
});
const partiallyAbandoned = recoverStoryAnalysisExecution(partialBeforeAbandon, false);
assert.equal(partiallyAbandoned.status, 'abandoned');
assert.equal(partiallyAbandoned.attempts[0].state, 'succeeded');
assert.ok(partiallyAbandoned.attempts.slice(1).every((item) => item.state === 'released'));
assert.equal(recoverStoryAnalysisExecution(partiallyAbandoned, true).status, 'abandoned');

assert.throws(
  () => settleStoryChunk(
    commitNextStoryChunk(initial, 0),
    0,
    { state: 'succeeded', result: [] as unknown as Record<string, unknown> },
  ),
  /structured chunk result/,
);

const malformedOutcome = { state: 'unknown' } as unknown as Parameters<typeof settleStoryChunk>[2];
assert.throws(
  () => settleStoryChunk(commitNextStoryChunk(initial, 0), 0, malformedOutcome),
  /valid story chunk settlement/,
);
const nonStringFailure = { state: 'failed', error: 7 } as unknown as Parameters<typeof settleStoryChunk>[2];
assert.throws(
  () => settleStoryChunk(commitNextStoryChunk(initial, 0), 0, nonStringFailure),
  /failure reason/,
);

const completedButReady = structuredClone(complete);
completedButReady.status = 'ready';
assert.throws(
  () => recoverStoryAnalysisExecution(completedButReady, true),
  /pending reserved chunks/,
);

const duplicateReservation = structuredClone(initial);
duplicateReservation.attempts[1].reservationId = duplicateReservation.attempts[0].reservationId;
assert.throws(
  () => commitNextStoryChunk(duplicateReservation, 0),
  /ledger is invalid/,
);

const foreignJobReservation = structuredClone(initial);
foreignJobReservation.attempts[0].reservationId = 'job:another_job:story-chunk:001';
assert.throws(
  () => commitNextStoryChunk(foreignJobReservation, 0),
  /ledger is invalid/,
);

const forgedCompletion = structuredClone(initial);
forgedCompletion.status = 'completed';
assert.throws(
  () => commitNextStoryChunk(forgedCompletion, 0),
  /every chunk succeeded/,
);

const outOfOrderCommit = structuredClone(initial);
outOfOrderCommit.attempts[1].state = 'committed';
outOfOrderCommit.status = 'running';
assert.throws(
  () => commitNextStoryChunk(outOfOrderCommit, 0),
  /succeeded source prefix/,
);
const outOfOrderFailure = structuredClone(initial);
outOfOrderFailure.attempts[1].state = 'failed';
outOfOrderFailure.attempts[1].error = 'provider error';
outOfOrderFailure.status = 'failed';
assert.throws(
  () => recoverStoryAnalysisExecution(outOfOrderFailure, false),
  /succeeded source prefix/,
);

const contradictoryFailedState = structuredClone(failed);
contradictoryFailedState.attempts[2].state = 'committed';
assert.throws(
  () => recoverStoryAnalysisExecution(contradictoryFailedState, false),
  /succeeded source prefix/,
);

const malformedFailure = structuredClone(failed);
malformedFailure.attempts[1].error = '   ';
assert.throws(
  () => recoverStoryAnalysisExecution(malformedFailure, false),
  /failure reason/,
);

const malformedSuccess = structuredClone(complete);
malformedSuccess.attempts[0].result = [] as unknown as Record<string, unknown>;
assert.throws(
  () => recoverStoryAnalysisExecution(malformedSuccess, false),
  /valid ordered prefix/,
);

console.log('Long-story execution state-machine tests passed (ordering, failure stop, success, and crash recovery).');
