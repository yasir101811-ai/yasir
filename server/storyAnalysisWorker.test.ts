import assert from 'node:assert/strict';
import { commitNextStoryChunk, createStoryAnalysisExecution, recoverStoryAnalysisExecution, settleStoryChunk } from './storyAnalysisExecution.ts';
import { createStoryAnalysisPlan } from './storyAnalysisPlan.ts';
import { executeStoryAnalysisChunks } from './storyAnalysisWorker.ts';
import type { StoryAnalysisChunkResult } from './storyAnalysisMerge.ts';

function result(chunkIndex: number): StoryAnalysisChunkResult {
  return {
    chunkIndex,
    storyBible: `Chunk ${chunkIndex + 1}`,
    storyAnalysis: {
      mainPlot: `Plot ${chunkIndex + 1}`,
      subplots: [],
      timeline: `Timeline ${chunkIndex + 1}`,
      unresolvedStorylines: [],
      events: [{
        order: 1,
        title: `Event ${chunkIndex + 1}`,
        summary: 'Source event',
        locationName: 'Home',
        charactersInvolved: [],
        timeMarker: 'Day 1',
      }],
    },
    locations: [{
      locationId: `loc-${chunkIndex}`,
      name: 'Home',
      interiorExterior: 'Interior',
      environment: 'House',
      timeOfDay: 'Day',
      associatedCharacters: [],
      continuityRequirements: 'Same layout',
    }],
    extractedCharacters: [],
  };
}

async function successRunsSequentiallyAndPersistsBeforeNextChunk(): Promise<void> {
  const source = 'First story passage.\n\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_success', source, { maxChunkChars: 25, contextChars: 0 });
  assert.equal(plan.chunks.length, 2);
  const initial = createStoryAnalysisExecution(plan);
  let execution = initial;
  const calls: string[] = [];
  const persistedStates: string[] = [];
  const committed: string[] = [];
  const settled: string[] = [];
  const released: string[] = [];
  const transitionOrder: string[] = [];

  const output = await executeStoryAnalysisChunks(plan, source, initial, [], {
    async persistExecution(next) {
      execution = next;
      persistedStates.push(next.attempts.map((item) => item.state).join(','));
      transitionOrder.push(`persist:${next.attempts.map((item) => item.state).join(',')}`);
    },
    async commitQuota(id) {
      const attempt = execution.attempts.find((item) => item.reservationId === id);
      assert.equal(attempt?.state, 'committed', 'commit intent must be durable before quota mutation');
      transitionOrder.push(`quota:${id}`);
      committed.push(id);
    },
    async settleQuota(id, outcome) { settled.push(`${id}:${outcome}`); },
    async releaseQuota(id) { released.push(id); },
    async analyzeChunk(chunk) {
      assert.equal(execution.attempts[chunk.index].state, 'committed');
      if (chunk.index > 0) {
        assert.equal(execution.attempts[chunk.index - 1].state, 'succeeded');
      }
      calls.push(String(chunk.index));
      return result(chunk.index);
    },
  });

  assert.deepEqual(calls, ['0', '1']);
  assert.deepEqual(committed, plan.reservationIds);
  assert.ok(transitionOrder.indexOf(`persist:committed,reserved`) < transitionOrder.indexOf(`quota:${plan.reservationIds[0]}`), 'durable commit intent precedes quota commit');
  assert.deepEqual(settled, plan.reservationIds.map((id) => `${id}:succeeded`));
  assert.deepEqual(released, []);
  assert.equal(output.execution.status, 'completed');
  assert.deepEqual(output.result.storyAnalysis.events.map((event) => event.order), [1, 2]);
  assert.ok(persistedStates.includes('succeeded,reserved'));
  assert.ok(persistedStates.includes('succeeded,committed'));
}

async function failureReleasesAllLaterReservations(): Promise<void> {
  const source = 'First story passage.\n\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_failure', source, { maxChunkChars: 25, contextChars: 0 });
  assert.equal(plan.chunks.length, 2);
  const initial = createStoryAnalysisExecution(plan);
  let saved = initial;
  const settled: string[] = [];
  const released: string[] = [];

  await assert.rejects(() => executeStoryAnalysisChunks(plan, source, initial, [], {
    async persistExecution(next) { saved = next; },
    async commitQuota() {},
    async settleQuota(id, outcome) { settled.push(`${id}:${outcome}`); },
    async releaseQuota(id) {
      assert.equal(saved.status, 'failed', 'failure must be persisted before quota release');
      assert.equal(saved.attempts[1].state, 'released', 'future chunk release must be durable first');
      assert.deepEqual(settled, [`${plan.reservationIds[0]}:failed`], 'failed provider quota must settle before future reservations release');
      released.push(id);
    },
    async analyzeChunk(chunk) {
      if (chunk.index === 0) throw new Error('Provider rejected first chunk');
      return result(chunk.index);
    },
  }), /Provider rejected first chunk/);

  assert.equal(saved.status, 'failed');
  assert.equal(saved.attempts[0].state, 'failed');
  assert.equal(saved.attempts[1].state, 'released');
  assert.deepEqual(settled, [`${plan.reservationIds[0]}:failed`]);
  assert.deepEqual(released, [plan.reservationIds[1]]);
}


async function resumesSavedChunkWithoutRepeatingProviderCall(): Promise<void> {
  const source = 'First story passage.\\n\\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_resume', source, { maxChunkChars: 25, contextChars: 0 });
  assert.equal(plan.chunks.length, 2);
  let execution = createStoryAnalysisExecution(plan);
  execution = commitNextStoryChunk(execution, 0);
  execution = settleStoryChunk(execution, 0, {
    state: 'succeeded',
    result: result(0) as unknown as Record<string, unknown>,
  });
  // Simulate a real restart: serialize to disk and restore before recovery.
  execution = JSON.parse(JSON.stringify(execution)) as typeof execution;
  execution = recoverStoryAnalysisExecution(execution, true);
  assert.equal(execution.status, 'ready');
  assert.equal(execution.attempts[0].state, 'succeeded');
  assert.equal(execution.attempts[1].state, 'reserved');
  const committed: string[] = [];
  const called: number[] = [];
  const output = await executeStoryAnalysisChunks(plan, source, execution, [], {
    async persistExecution(next) { execution = next; },
    async commitQuota(id) { committed.push(id); },
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk(chunk) { called.push(chunk.index); return result(chunk.index); },
  });
  assert.deepEqual(committed, [plan.reservationIds[1]]);
  assert.deepEqual(called, [1]);
  assert.equal(output.execution.status, 'completed');
  assert.deepEqual(output.result.storyAnalysis.events.map((event) => event.order), [1, 2]);
}


async function rejectsLatePlanMismatchBeforeAnyQuotaOrProviderCall(): Promise<void> {
  const plan = createStoryAnalysisPlan('worker_preflight', 'First story passage.\\n\\nSecond story passage.', { maxChunkChars: 25, contextChars: 0 });
  assert.equal(plan.chunks.length, 2);
  const initial = createStoryAnalysisExecution(plan);
  const malformed = {
    ...initial,
    attempts: initial.attempts.map((attempt, index) =>
      index === 1 ? { ...attempt, reservationId: 'wrong-reservation-id' } : attempt
    ),
  };
  const committed: string[] = [];
  const called: number[] = [];
  await assert.rejects(() => executeStoryAnalysisChunks(plan, 'First story passage.\\n\\nSecond story passage.', malformed, [], {
    async persistExecution() {},
    async commitQuota(id) { committed.push(id); },
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk(chunk) { called.push(chunk.index); return result(chunk.index); },
  }), /ledger is invalid|reservation order is invalid/);
  assert.deepEqual(committed, []);
  assert.deepEqual(called, []);
}


async function invalidProviderChunkIsRejectedBeforeNextReservation(): Promise<void> {
  const source = 'First story passage.\\n\\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_bad_result', source, { maxChunkChars: 25, contextChars: 0 });
  assert.equal(plan.chunks.length, 2);
  const initial = createStoryAnalysisExecution(plan);
  let saved = initial;
  const called: number[] = [];
  const released: string[] = [];
  await assert.rejects(() => executeStoryAnalysisChunks(plan, source, initial, [], {
    async persistExecution(next) { saved = next; },
    async commitQuota() {},
    async settleQuota() {},
    async releaseQuota(id) { released.push(id); },
    async analyzeChunk(chunk) {
      called.push(chunk.index);
      return { ...result(chunk.index), storyAnalysis: null } as unknown as StoryAnalysisChunkResult;
    },
  }), /invalid story analysis/);
  assert.deepEqual(called, [0]);
  assert.equal(saved.status, 'failed');
  assert.equal(saved.attempts[1].state, 'released');
  assert.deepEqual(released, [plan.reservationIds[1]]);
}


async function rejectsSourceMismatchBeforeQuotaOrProviderCall(): Promise<void> {
  const source = 'Original story passage.';
  const plan = createStoryAnalysisPlan('worker_source_mismatch', source);
  const initial = createStoryAnalysisExecution(plan);
  let committed = false;
  await assert.rejects(() => executeStoryAnalysisChunks(plan, 'Altered story passage.', initial, [], {
    async persistExecution() {},
    async commitQuota() { committed = true; },
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk(chunk) { return result(chunk.index); },
  }), /original story|source|hash|chunk/i);
  assert.equal(committed, false);
}


async function rejectsMalformedSavedChunkBeforeAnyNewQuotaUse(): Promise<void> {
  const source = 'First story passage.\\n\\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_bad_saved', source, { maxChunkChars: 25, contextChars: 0 });
  let execution = createStoryAnalysisExecution(plan);
  execution = commitNextStoryChunk(execution, 0);
  execution = settleStoryChunk(execution, 0, {
    state: 'succeeded',
    result: { ...result(0), storyAnalysis: null } as unknown as Record<string, unknown>,
  });
  const committed: string[] = [];
  const called: number[] = [];
  await assert.rejects(() => executeStoryAnalysisChunks(plan, source, execution, [], {
    async persistExecution() {},
    async commitQuota(id) { committed.push(id); },
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk(chunk) { called.push(chunk.index); return result(chunk.index); },
  }), /invalid story analysis/);
  assert.deepEqual(committed, []);
  assert.deepEqual(called, []);
}


async function startupRecoveryNeverReplaysAnUncertainCommittedChunk(): Promise<void> {
  const source = 'First story passage.\\n\\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_crash_recovery', source, { maxChunkChars: 25, contextChars: 0 });
  const initial = createStoryAnalysisExecution(plan);
  const inFlight = commitNextStoryChunk(initial, 0);
  const recovered = recoverStoryAnalysisExecution(inFlight, true);
  assert.equal(recovered.status, 'interrupted');
  assert.equal(recovered.attempts[0].state, 'failed');
  assert.match(recovered.attempts[0].error || '', /uncertain/i);
  assert.equal(recovered.attempts[1].state, 'released');
  const committed: string[] = [];
  const called: number[] = [];
  await assert.rejects(() => executeStoryAnalysisChunks(plan, source, recovered, [], {
    async persistExecution() {},
    async commitQuota(id) { committed.push(id); },
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk(chunk) { called.push(chunk.index); return result(chunk.index); },
  }), /cannot replay a committed, failed, or released chunk/);
  assert.deepEqual(committed, []);
  assert.deepEqual(called, []);
}

async function terminalParentRecoveryReleasesEveryUnstartedReservation(): Promise<void> {
  const source = 'First story passage.\\n\\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_terminal_recovery', source, { maxChunkChars: 25, contextChars: 0 });
  const initial = createStoryAnalysisExecution(plan);
  const recovered = recoverStoryAnalysisExecution(initial, false);
  assert.equal(recovered.status, 'abandoned');
  assert.ok(recovered.attempts.every((attempt) => attempt.state === 'released'));
}

async function persistsMatchingProviderCallStatesForEveryTransition(): Promise<void> {
  const source = 'First story passage.\\n\\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_matching_ledgers', source, { maxChunkChars: 25, contextChars: 0 });
  const initial = createStoryAnalysisExecution(plan);
  const snapshots: Array<Array<{ reservationId: string; state: string }>> = [];
  await executeStoryAnalysisChunks(plan, source, initial, [], {
    async persistExecution(next, providerCallStates) {
      assert.deepEqual(
        providerCallStates,
        next.attempts.map((attempt) => ({
          reservationId: attempt.reservationId,
          state: attempt.state,
        })),
        'provider-call ledger must be a complete exact mirror of the chunk execution ledger',
      );
      snapshots.push(providerCallStates.map((call) => ({ ...call })));
    },
    async commitQuota() {},
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk(chunk) { return result(chunk.index); },
  });

  assert.deepEqual(snapshots[0], [
    { reservationId: plan.reservationIds[0], state: 'committed' },
    { reservationId: plan.reservationIds[1], state: 'reserved' },
  ]);
  assert.deepEqual(snapshots.at(-1), [
    { reservationId: plan.reservationIds[0], state: 'succeeded' },
    { reservationId: plan.reservationIds[1], state: 'succeeded' },
  ]);
}

async function persistsFailedAndReleasedProviderCallStatesTogether(): Promise<void> {
  const source = 'First story passage.\\n\\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_failed_matching_ledgers', source, { maxChunkChars: 25, contextChars: 0 });
  const initial = createStoryAnalysisExecution(plan);
  let lastSnapshot: Array<{ reservationId: string; state: string }> = [];
  await assert.rejects(() => executeStoryAnalysisChunks(plan, source, initial, [], {
    async persistExecution(next, providerCallStates) {
      lastSnapshot = providerCallStates.map((call) => ({ ...call }));
      assert.deepEqual(
        lastSnapshot.map((call) => call.state),
        next.attempts.map((attempt) => attempt.state),
      );
    },
    async commitQuota() {},
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk(chunk) {
      if (chunk.index === 0) throw new Error('expected test failure');
      return result(chunk.index);
    },
  }), /expected test failure/);
  assert.deepEqual(lastSnapshot, [
    { reservationId: plan.reservationIds[0], state: 'failed' },
    { reservationId: plan.reservationIds[1], state: 'released' },
  ]);
}

async function quotaCommitFailureReleasesCurrentAndFutureReservations(): Promise<void> {
  const source = 'First story passage.\\n\\nSecond story passage.';
  const plan = createStoryAnalysisPlan('worker_quota_commit_failure', source, { maxChunkChars: 25, contextChars: 0 });
  const initial = createStoryAnalysisExecution(plan);
  let saved = initial;
  const released: string[] = [];
  let providerCalls = 0;
  let settlements = 0;
  await assert.rejects(() => executeStoryAnalysisChunks(plan, source, initial, [], {
    async persistExecution(next) { saved = next; },
    async commitQuota() { throw new Error('quota disk write failed'); },
    async settleQuota() { settlements += 1; },
    async releaseQuota(id) { released.push(id); },
    async analyzeChunk() { providerCalls += 1; return result(0); },
  }), /quota disk write failed/);
  assert.equal(saved.status, 'failed');
  assert.equal(saved.attempts[0].state, 'failed');
  assert.equal(saved.attempts[1].state, 'released');
  assert.deepEqual(released, plan.reservationIds);
  assert.equal(providerCalls, 0, 'provider must not be called when quota commit fails');
  assert.equal(settlements, 0, 'a provider outcome does not exist before the call');
}

async function durableIntentWriteFailureStopsBeforeQuotaAndProvider(): Promise<void> {
  const plan = createStoryAnalysisPlan('worker_intent_write_failure', 'A complete story passage.');
  const initial = createStoryAnalysisExecution(plan);
  let attemptedState: string | undefined;
  let quotaCommits = 0;
  let providerCalls = 0;
  await assert.rejects(() => executeStoryAnalysisChunks(plan, 'A complete story passage.', initial, [], {
    async persistExecution(next) {
      attemptedState = next.attempts[0].state;
      throw new Error('simulated durable write failure');
    },
    async commitQuota() { quotaCommits += 1; },
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk() { providerCalls += 1; return result(0); },
  }), /simulated durable write failure/);
  assert.equal(attemptedState, 'committed', 'the attempted durable record must carry the no-replay intent');
  assert.equal(quotaCommits, 0, 'quota is untouched when the intent write fails');
  assert.equal(providerCalls, 0, 'provider is never called when the intent write fails');
}

async function refusesToReplayCommittedChunk(): Promise<void> {
  const plan = createStoryAnalysisPlan('worker_no_replay', 'A complete story passage.');
  const initial = createStoryAnalysisExecution(plan);
  const committed = {
    ...initial,
    attempts: [{ ...initial.attempts[0], state: 'committed' as const }],
    status: 'running' as const,
  };
  await assert.rejects(() => executeStoryAnalysisChunks(plan, 'A complete story passage.', committed, [], {
    async persistExecution() {},
    async commitQuota() {},
    async settleQuota() {},
    async releaseQuota() {},
    async analyzeChunk() { throw new Error('Must never replay'); },
  }), /cannot replay a committed/);
}

await successRunsSequentiallyAndPersistsBeforeNextChunk();
await failureReleasesAllLaterReservations();
await resumesSavedChunkWithoutRepeatingProviderCall();
await rejectsLatePlanMismatchBeforeAnyQuotaOrProviderCall();
await invalidProviderChunkIsRejectedBeforeNextReservation();
await rejectsSourceMismatchBeforeQuotaOrProviderCall();
await rejectsMalformedSavedChunkBeforeAnyNewQuotaUse();
await startupRecoveryNeverReplaysAnUncertainCommittedChunk();
await terminalParentRecoveryReleasesEveryUnstartedReservation();
await durableIntentWriteFailureStopsBeforeQuotaAndProvider();
await refusesToReplayCommittedChunk();
await quotaCommitFailureReleasesCurrentAndFutureReservations();
await persistsMatchingProviderCallStatesForEveryTransition();
await persistsFailedAndReleasedProviderCallStatesTogether();
console.log('Story analysis worker tests passed.');
