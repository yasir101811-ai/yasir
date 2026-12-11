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
  status: 'ready' | 'running' | 'completed' | 'failed' | 'interrupted';
}

/**
 * Call only after reserveUserQuotaBatch succeeds and the plan is durably saved.
 * This ledger is intentionally pure; persistence and provider calls belong to
 * the job store, which must save each transition before continuing.
 */
export function createStoryAnalysisExecution(plan: StoryAnalysisPlan): StoryAnalysisExecution {
  if (plan.chunks.length === 0 || plan.chunks.length !== plan.reservationIds.length) {
    throw new Error('A complete, non-empty reserved story plan is required.');
  }
  return {
    version: 1,
    jobId: plan.jobId,
    sourceSha256: plan.sourceSha256,
    attempts: plan.chunks.map((chunk, index) => {
      if (chunk.index !== index || chunk.reservationId !== plan.reservationIds[index]) {
        throw new Error('Story plan chunks and reservation IDs are inconsistent.');
      }
      return { index, reservationId: chunk.reservationId, state: 'reserved' as const };
    }),
    status: 'ready',
  };
}

function assertExecution(execution: StoryAnalysisExecution): void {
  if (execution.version !== 1 || !execution.jobId || !execution.sourceSha256
    || execution.attempts.length === 0
    || execution.attempts.some((attempt, index) =>
      attempt.index !== index || !attempt.reservationId.trim())) {
    throw new Error('Story analysis execution ledger is invalid.');
  }
}

export function commitNextStoryChunk(
  execution: StoryAnalysisExecution,
  index: number,
): StoryAnalysisExecution {
  assertExecution(execution);
  if (execution.status === 'failed' || execution.status === 'completed' || execution.status === 'interrupted') {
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
  if (outcome.state === 'succeeded' && (!outcome.result || typeof outcome.result !== 'object' || Array.isArray(outcome.result))) {
    throw new Error('A structured chunk result is required.');
  }
  if (outcome.state === 'failed' && !outcome.error.trim()) {
    throw new Error('A failure reason is required.');
  }
  const attempts = execution.attempts.map((item) => item.index !== index ? item : (
    outcome.state === 'succeeded'
      ? { ...item, state: 'succeeded' as const, result: outcome.result }
      : { ...item, state: 'failed' as const, error: outcome.error.slice(0, 950) }
  ));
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
  let uncertain = false;
  const attempts = execution.attempts.map((attempt) => {
    if (attempt.state === 'committed') {
      uncertain = true;
      return { ...attempt, state: 'failed' as const, error: 'Interrupted after commit; provider outcome is uncertain. Manual review required.' };
    }
    if (attempt.state === 'reserved' && !parentIsActive) {
      return { ...attempt, state: 'released' as const };
    }
    return attempt;
  });
  const status = uncertain ? 'interrupted'
    : attempts.some((attempt) => attempt.state === 'failed') ? 'failed'
      : attempts.every((attempt) => attempt.state === 'succeeded') ? 'completed'
        : parentIsActive ? 'ready' : 'failed';
  return { ...execution, attempts, status };
}
