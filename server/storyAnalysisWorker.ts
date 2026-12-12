import {
  commitNextStoryChunk,
  settleStoryChunk,
  validateStoryAnalysisExecution,
  type StoryAnalysisExecution,
} from './storyAnalysisExecution.ts';
import {
  mergeStoryAnalysisChunks,
  validateStoryAnalysisChunkResult,
  type MergedStoryAnalysis,
  type StoryAnalysisCharacter,
  type StoryAnalysisChunkResult,
} from './storyAnalysisMerge.ts';
import { validateStoryAnalysisPlan, type StoryAnalysisPlan } from './storyAnalysisPlan.ts';

export interface StoryAnalysisWorkerDependencies {
  /**
   * Persist execution and its matching provider-call states in ONE job-record
   * write. The job-store validator rejects any mismatch between these ledgers.
   * This does not make the separate quota file transactional.
   */
  persistExecution(
    execution: StoryAnalysisExecution,
    providerCallStates: Array<{ reservationId: string; state: 'reserved' | 'committed' | 'succeeded' | 'failed' | 'released' }>,
  ): Promise<void>;
  /** Commit this exact pre-reserved provider attempt in the quota ledger. */
  commitQuota(reservationId: string): Promise<void>;
  /** Settle a committed provider attempt after its outcome is known. */
  settleQuota(reservationId: string, outcome: 'succeeded' | 'failed'): Promise<void>;
  /** Release every future reservation after a terminal failure. */
  releaseQuota(reservationId: string): Promise<void>;
  analyzeChunk(chunk: StoryAnalysisPlan['chunks'][number]): Promise<StoryAnalysisChunkResult>;
}

/**
 * Executes a pre-reserved story plan in source order. Each committed transition
 * is persisted before calling the provider; results are persisted before the
 * next chunk is allowed to start. A committed call is never replayed here.
 */
export async function executeStoryAnalysisChunks(
  plan: StoryAnalysisPlan,
  source: string,
  initialExecution: StoryAnalysisExecution,
  lockedCharacters: StoryAnalysisCharacter[],
  dependencies: StoryAnalysisWorkerDependencies,
): Promise<{ execution: StoryAnalysisExecution; result: MergedStoryAnalysis }> {
  if (plan.jobId !== initialExecution.jobId
    || plan.sourceSha256 !== initialExecution.sourceSha256
    || plan.chunks.length !== initialExecution.attempts.length
    || plan.reservationIds.length !== plan.chunks.length) {
    throw new Error('Story worker plan and execution ledger do not match.');
  }
  validateStoryAnalysisPlan(plan.jobId, source, plan);
  validateStoryAnalysisExecution(initialExecution);
  // Validate the complete ordered mapping before reserving/committing or calling
  // any provider. A malformed later entry must not leave a partially-run job.
  for (let index = 0; index < plan.chunks.length; index += 1) {
    const chunk = plan.chunks[index];
    const attempt = initialExecution.attempts[index];
    if (!chunk || !attempt || chunk.index !== index || attempt.index !== index
      || chunk.reservationId !== attempt.reservationId
      || plan.reservationIds[index] !== chunk.reservationId) {
      throw new Error('Story worker chunk and quota reservation order is invalid.');
    }
    if (attempt.state === 'succeeded') {
      validateStoryAnalysisChunkResult(
        attempt.result as unknown as StoryAnalysisChunkResult,
        index,
      );
    }
  }

  let execution = initialExecution;
  const persistMatchingLedgers = async (next: StoryAnalysisExecution): Promise<void> => {
    await dependencies.persistExecution(next, next.attempts.map((attempt) => ({
      reservationId: attempt.reservationId,
      state: attempt.state,
    })));
  };
  const results: StoryAnalysisChunkResult[] = [];
  for (let index = 0; index < plan.chunks.length; index += 1) {
    const chunk = plan.chunks[index];
    const attempt = execution.attempts[index];
    if (attempt.state === 'succeeded' && attempt.result) {
      results.push(attempt.result as unknown as StoryAnalysisChunkResult);
      continue;
    }
    if (attempt.state !== 'reserved') {
      throw new Error('Story worker cannot replay a committed, failed, or released chunk.');
    }

    // Persist the committed intent before touching the separate quota file.
    // If the process stops after this write, startup treats the call as uncertain
    // and will not replay it; quota reconciliation conservatively charges it.
    execution = commitNextStoryChunk(execution, index);
    await persistMatchingLedgers(execution);
    try {
      await dependencies.commitQuota(attempt.reservationId);
    } catch (error) {
      // The provider has not been invoked. Settle the intent as a definite
      // pre-call failure and release the current and future reservations.
      const message = error instanceof Error ? error.message : String(error);
      execution = settleStoryChunk(execution, index, {
        state: 'failed',
        error: `Quota commit failed before provider call: ${message}`,
      });
      await persistMatchingLedgers(execution);
      await dependencies.releaseQuota(attempt.reservationId);
      for (const future of execution.attempts.slice(index + 1)) {
        if (future.state === 'released') await dependencies.releaseQuota(future.reservationId);
      }
      throw error;
    }

    let result: StoryAnalysisChunkResult;
    try {
      result = await dependencies.analyzeChunk(chunk);
      validateStoryAnalysisChunkResult(result, index);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      execution = settleStoryChunk(execution, index, { state: 'failed', error: message });
      await dependencies.settleQuota(attempt.reservationId, 'failed');
      await persistMatchingLedgers(execution);
      for (const future of execution.attempts.slice(index + 1)) {
        if (future.state === 'released') await dependencies.releaseQuota(future.reservationId);
      }
      throw error;
    }
    execution = settleStoryChunk(execution, index, {
      state: 'succeeded',
      result: result as unknown as Record<string, unknown>,
    });
    await dependencies.settleQuota(attempt.reservationId, 'succeeded');
    await persistMatchingLedgers(execution);
    results.push(result);
  }

  if (execution.status !== 'completed') {
    throw new Error('Story worker cannot merge until every planned chunk is saved successfully.');
  }
  return {
    execution,
    result: mergeStoryAnalysisChunks(results, lockedCharacters),
  };
}
