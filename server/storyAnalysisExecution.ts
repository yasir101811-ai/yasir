import type { StoryAnalysisPlan } from './storyAnalysisPlan.ts';

export type StoryChunkAttemptState = 'reserved' | 'committed' | 'succeeded' | 'failed' | 'released';

export interface StoryChunkAttempt {
  index: number;
  reservationId: string;
  state: StoryChunkAttemptState;
  result?: Record<string, unknown>;
  error?: string;
}

export interface StoryAnalysisExecution {
  version: 1;
  jobId: string;
  sourceSha256: string;
  attempts: StoryChunkAttempt[];
  status: 'ready' | 'running' | 'completed' | 'failed' | 'interrupted' | 'abandoned';
}

/**
 * Call only after reserveUserQuotaBatch succeeds and the plan is durably saved.
 * This ledger is intentionally pure; persistence and provider calls belong to
 * the job store, which must save each transition before continuing.
 */
export function createStoryAnalysisExecution(plan: StoryAnalysisPlan): StoryAnalysisExecution {
  if (!plan || plan.version !== 1
    || typeof plan.jobId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(plan.jobId)
    || typeof plan.sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(plan.sourceSha256)
    || !Number.isInteger(plan.sourceLength) || plan.sourceLength < 1
    || !Array.isArray(plan.chunks) || plan.chunks.length === 0
    || !Array.isArray(plan.reservationIds) || plan.chunks.length !== plan.reservationIds.length) {
    throw new Error('A complete, non-empty reserved story plan is required.');
  }

  let expectedSourceStart = 0;
  const attempts = plan.chunks.map((chunk, index) => {
    const expectedId = `job:${plan.jobId}:story-chunk:${String(index + 1).padStart(3, '0')}`;
    if (!chunk || chunk.index !== index
      || chunk.reservationId !== expectedId || plan.reservationIds[index] !== expectedId
      || !Number.isInteger(chunk.sourceStart) || chunk.sourceStart !== expectedSourceStart
      || !Number.isInteger(chunk.sourceEnd) || chunk.sourceEnd <= chunk.sourceStart
      || typeof chunk.sourceText !== 'string'
      || chunk.sourceText.length !== chunk.sourceEnd - chunk.sourceStart
      || !Number.isInteger(chunk.contextStart) || chunk.contextStart < 0 || chunk.contextStart > chunk.sourceStart
      || !Number.isInteger(chunk.contextEnd) || chunk.contextEnd < chunk.sourceEnd || chunk.contextEnd > plan.sourceLength
      || typeof chunk.contextText !== 'string'
      || chunk.contextText.length !== chunk.contextEnd - chunk.contextStart
      || chunk.contextText.slice(chunk.sourceStart - chunk.contextStart,
        chunk.sourceStart - chunk.contextStart + chunk.sourceText.length) !== chunk.sourceText) {
      throw new Error('Story plan chunks and reservation IDs are inconsistent or malformed.');
    }
    expectedSourceStart = chunk.sourceEnd;
    return { index, reservationId: expectedId, state: 'reserved' as const };
  });
  if (expectedSourceStart !== plan.sourceLength) {
    throw new Error('Story plan chunks do not cover the complete source length.');
  }
  return {
    version: 1,
    jobId: plan.jobId,
    sourceSha256: plan.sourceSha256,
    attempts,
    status: 'ready',
  };
}

function assertExecution(execution: StoryAnalysisExecution): void {
  const validStatuses = ['ready', 'running', 'completed', 'failed', 'interrupted', 'abandoned'];
  const validStates = ['reserved', 'committed', 'succeeded', 'failed', 'released'];
  if (!execution || execution.version !== 1
    || typeof execution.jobId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(execution.jobId)
    || typeof execution.sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(execution.sourceSha256)
    || !validStatuses.includes(execution.status)
    || !Array.isArray(execution.attempts) || execution.attempts.length === 0) {
    throw new Error('Story analysis execution ledger is invalid.');
  }

  const ids = new Set<string>();
  let committedCount = 0;
  let failedCount = 0;
  let releasedCount = 0;
  let sawNonSuccess = false;
  let succeededPrefixLength = 0;
  for (let index = 0; index < execution.attempts.length; index += 1) {
    const attempt = execution.attempts[index];
    const expectedReservationId = `job:${execution.jobId}:story-chunk:${String(index + 1).padStart(3, '0')}`;
    if (!attempt || attempt.index !== index
      || typeof attempt.reservationId !== 'string' || attempt.reservationId !== expectedReservationId
      || ids.has(attempt.reservationId) || !validStates.includes(attempt.state)) {
      throw new Error('Story analysis execution ledger is invalid.');
    }
    ids.add(attempt.reservationId);

    if (attempt.state === 'succeeded') {
      if (sawNonSuccess || !attempt.result || typeof attempt.result !== 'object' || Array.isArray(attempt.result)) {
        throw new Error('Story analysis execution results are not a valid ordered prefix.');
      }
      if (attempt.error !== undefined) throw new Error('A successful story chunk cannot contain an error.');
      succeededPrefixLength += 1;
      continue;
    }

    sawNonSuccess = true;
    if (attempt.state === 'committed') {
      if (attempt.index !== succeededPrefixLength) {
        throw new Error('A committed story chunk must immediately follow the fully succeeded source prefix.');
      }
      committedCount += 1;
      if (committedCount > 1 || attempt.result !== undefined || attempt.error !== undefined) {
        throw new Error('Story analysis execution contains an invalid committed attempt.');
      }
    } else if (attempt.state === 'failed') {
      if (attempt.index !== succeededPrefixLength) {
        throw new Error('A failed story chunk must immediately follow the fully succeeded source prefix.');
      }
      failedCount += 1;
      if (typeof attempt.error !== 'string' || !attempt.error.trim() || attempt.result !== undefined) {
        throw new Error('A failed story chunk must contain only a failure reason.');
      }
    } else if (attempt.state === 'released') {
      releasedCount += 1;
      if (attempt.result !== undefined || attempt.error !== undefined) {
        throw new Error('A released story chunk cannot contain a result or error.');
      }
    } else if (attempt.state === 'reserved') {
      if (attempt.result !== undefined || attempt.error !== undefined) {
        throw new Error('A reserved story chunk cannot contain a result or error.');
      }
    }
  }

  if (execution.status === 'running' && committedCount !== 1) {
    throw new Error('A running story analysis must have exactly one committed chunk.');
  }
  if (execution.status === 'completed'
    && !execution.attempts.every((attempt) => attempt.state === 'succeeded')) {
    throw new Error('A completed story analysis must have every chunk succeeded.');
  }
  if (execution.status === 'ready'
    && (committedCount > 0 || failedCount > 0 || releasedCount > 0
      || execution.attempts.every((attempt) => attempt.state === 'succeeded'))) {
    throw new Error('A ready story analysis must have pending reserved chunks and no committed, failed, or released chunks.');
  }
  if (execution.status === 'failed') {
    const failedIndex = execution.attempts.findIndex((attempt) => attempt.state === 'failed');
    if (failedCount !== 1 || committedCount > 0
      || failedIndex !== succeededPrefixLength
      || execution.attempts.slice(failedIndex + 1).some((attempt) => attempt.state !== 'released')) {
      throw new Error('A failed story analysis must contain one failed chunk after the succeeded prefix and release every later chunk.');
    }
  }
  if (execution.status === 'abandoned'
    && (failedCount > 0 || committedCount > 0 || releasedCount === 0
      || execution.attempts.some((attempt) => attempt.state === 'reserved'))) {
    throw new Error('An abandoned story analysis must contain only settled successes and released unstarted chunks.');
  }
  if (execution.status === 'interrupted') {
    const uncertainIndex = execution.attempts.findIndex(
      (attempt) => attempt.state === 'failed' && attempt.error?.includes('uncertain'),
    );
    if (failedCount !== 1 || committedCount > 0
      || uncertainIndex !== succeededPrefixLength
      || execution.attempts.slice(uncertainIndex + 1).some((attempt) => attempt.state !== 'released')) {
      throw new Error('An interrupted story analysis must preserve one uncertain outcome after the succeeded prefix and release every later chunk.');
    }
  }
}

/** Validate a JSON-restored execution ledger before any recovery or provider work. */
export function validateStoryAnalysisExecution(execution: StoryAnalysisExecution): void {
  assertExecution(execution);
}

export function commitNextStoryChunk(
  execution: StoryAnalysisExecution,
  index: number,
): StoryAnalysisExecution {
  assertExecution(execution);
  if (execution.status === 'failed' || execution.status === 'completed'
    || execution.status === 'interrupted' || execution.status === 'abandoned') {
    throw new Error('Story analysis execution is not accepting another provider call.');
  }
  const attempt = execution.attempts[index];
  if (!attempt || attempt.state !== 'reserved') {
    throw new Error('Only a reserved story chunk can be committed.');
  }
  if (index !== 0 && execution.attempts[index - 1].state !== 'succeeded') {
    throw new Error('Story chunks must be analyzed and saved in source order.');
  }
  const attempts = execution.attempts.map((item) =>
    item.index === index ? { ...item, state: 'committed' as const } : item);
  return { ...execution, attempts, status: 'running' };
}

export function settleStoryChunk(
  execution: StoryAnalysisExecution,
  index: number,
  outcome: { state: 'succeeded'; result: Record<string, unknown> } | { state: 'failed'; error: string },
): StoryAnalysisExecution {
  assertExecution(execution);
  const attempt = execution.attempts[index];
  if (!attempt || attempt.state !== 'committed') {
    throw new Error('Only a committed story chunk can be settled.');
  }
  if (!outcome || typeof outcome !== 'object'
    || (outcome.state !== 'succeeded' && outcome.state !== 'failed')) {
    throw new Error('A valid story chunk settlement outcome is required.');
  }
  if (outcome.state === 'succeeded'
    && (!outcome.result || typeof outcome.result !== 'object' || Array.isArray(outcome.result))) {
    throw new Error('A structured chunk result is required.');
  }
  if (outcome.state === 'failed'
    && (typeof outcome.error !== 'string' || !outcome.error.trim())) {
    throw new Error('A failure reason is required.');
  }
  const attempts = execution.attempts.map((item) => {
    if (item.index === index) {
      return outcome.state === 'succeeded'
        ? { ...item, state: 'succeeded' as const, result: outcome.result }
        : { ...item, state: 'failed' as const, error: outcome.error.slice(0, 950) };
    }
    // A terminal failure must not leave future chunk reservations held.
    if (outcome.state === 'failed' && item.index > index && item.state === 'reserved') {
      return { ...item, state: 'released' as const };
    }
    return item;
  });
  const status = outcome.state === 'failed'
    ? 'failed'
    : attempts.every((item) => item.state === 'succeeded') ? 'completed' : 'ready';
  return { ...execution, attempts, status };
}

/**
 * Recovery never replays a committed call: it may have reached the provider.
 * Reserved calls can be retained for a live job or released for a terminal job.
 */
export function recoverStoryAnalysisExecution(
  execution: StoryAnalysisExecution,
  parentIsActive: boolean,
): StoryAnalysisExecution {
  assertExecution(execution);
  const hasUncertainOutcome = execution.status === 'interrupted'
    || execution.attempts.some((attempt) => attempt.state === 'committed'
      || (attempt.state === 'failed' && attempt.error?.includes('uncertain')));
  // Once a provider outcome is uncertain, or the execution is already terminal,
  // later chunks must never remain held for an automatic continuation.
  const releaseUnstarted = !parentIsActive || hasUncertainOutcome
    || execution.status === 'failed' || execution.status === 'abandoned';
  const attempts = execution.attempts.map((attempt) => {
    if (attempt.state === 'committed') {
      return { ...attempt, state: 'failed' as const, error: 'Interrupted after commit; provider outcome is uncertain. Manual review required.' };
    }
    if (attempt.state === 'reserved' && releaseUnstarted) {
      return { ...attempt, state: 'released' as const };
    }
    return attempt;
  });
  const uncertain = hasUncertainOutcome;
  const status = execution.status === 'abandoned' ? 'abandoned'
    : uncertain ? 'interrupted'
      : attempts.some((attempt) => attempt.state === 'failed') ? 'failed'
        : attempts.every((attempt) => attempt.state === 'succeeded') ? 'completed'
          : parentIsActive ? 'ready' : 'abandoned';
  return { ...execution, attempts, status };
}
