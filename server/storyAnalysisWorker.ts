import {
  commitNextStoryChunk,
  settleStoryChunk,
  validateStoryAnalysisExecution,
  type StoryAnalysisExecution,
} from './storyAnalysisExecution.ts';
import {
  mergeStoryAnalysisChunks,
  type MergedStoryAnalysis,
  type StoryAnalysisCharacter,
  type StoryAnalysisChunkResult,
} from './storyAnalysisMerge.ts';
import type { StoryAnalysisPlan } from './storyAnalysisPlan.ts';

export interface StoryAnalysisWorkerDependencies {
  /** Persist the job ledger before any provider request is started. */
  persistExecution(execution: StoryAnalysisExecution): Promise<void>;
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
    if (attempt.state === 'succeeded'
      && (!attempt.result || typeof attempt.result !== 'object'
        || Array.isArray(attempt.result)
        || (attempt.result as { chunkIndex?: unknown }).chunkIndex !== index)) {
      throw new Error('Saved story chunk result does not match its planned index.');
    }
  }

  let execution = initialExecution;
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

    await dependencies.commitQuota(attempt.reservationId);
    execution = commitNextStoryChunk(execution, index);
    await dependencies.persistExecution(execution);

    let result: StoryAnalysisChunkResult;
    try {
      result = await dependencies.analyzeChunk(chunk);
      if (!result || result.chunkIndex !== index) {
        throw new Error('AI returned a story chunk with an unexpected index.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      execution = settleStoryChunk(execution, index, { state: 'failed', error: message });
      await dependencies.persistExecution(execution);
      await dependencies.settleQuota(attempt.reservationId, 'failed');
      for (const future of execution.attempts.slice(index + 1)) {
        if (future.state === 'released') await dependencies.releaseQuota(future.reservationId);
      }
      throw error;
    }
    execution = settleStoryChunk(execution, index, {
      state: 'succeeded',
      result: result as unknown as Record<string, unknown>,
    });
    await dependencies.persistExecution(execution);
    await dependencies.settleQuota(attempt.reservationId, 'succeeded');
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
