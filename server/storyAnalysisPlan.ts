import { createHash } from 'node:crypto';
import {
  splitStoryIntoChunks,
  validateStoryChunksAgainstSource,
  type StoryChunk,
  type StoryChunkOptions,
} from './storyChunking.ts';

export interface StoryAnalysisPlanChunk extends StoryChunk {
  reservationId: string;
}

export interface StoryAnalysisPlan {
  version: 1;
  jobId: string;
  sourceSha256: string;
  sourceLength: number;
  chunks: StoryAnalysisPlanChunk[];
  reservationIds: string[];
}

export interface StoryAnalysisPlanOptions extends StoryChunkOptions {
  maxChunks?: number;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Builds a deterministic, lossless execution plan for long-story analysis.
 * This function does not reserve quota or call a provider; callers must batch
 * reserve every reservationId before persisting/enqueuing the plan.
 */
export function createStoryAnalysisPlan(
  jobId: string,
  source: string,
  options: StoryAnalysisPlanOptions = {},
): StoryAnalysisPlan {
  if (!jobId.trim() || !/^[a-zA-Z0-9_-]{1,100}$/.test(jobId)) {
    throw new Error('A stable, valid job ID is required for a story analysis plan.');
  }
  if (!source.trim()) throw new Error('The original story is empty.');
  const { maxChunks = 16, ...chunkOptions } = options;
  if (!Number.isInteger(maxChunks) || maxChunks < 1) {
    throw new Error('maxChunks must be a positive integer.');
  }

  const chunks = splitStoryIntoChunks(source, chunkOptions);
  if (chunks.length > maxChunks) {
    throw new Error(`Story requires ${chunks.length} analysis calls; the safe plan limit is ${maxChunks}.`);
  }
  validateStoryChunksAgainstSource(source, chunks);

  const plannedChunks = chunks.map((chunk) => ({
    ...chunk,
    reservationId: `job:${jobId}:story-chunk:${String(chunk.index + 1).padStart(3, '0')}`,
  }));

  return {
    version: 1,
    jobId,
    sourceSha256: sha256(source),
    sourceLength: source.length,
    chunks: plannedChunks,
    reservationIds: plannedChunks.map((chunk) => chunk.reservationId),
  };
}

/** Revalidates persisted plans against the exact authoritative story before use. */
export function validateStoryAnalysisPlan(
  jobId: string,
  source: string,
  plan: StoryAnalysisPlan,
): void {
  if (plan.version !== 1 || plan.jobId !== jobId) {
    throw new Error('Story analysis plan version or job identity does not match.');
  }
  if (plan.sourceLength !== source.length || plan.sourceSha256 !== sha256(source)) {
    throw new Error('The original story changed after its analysis plan was created.');
  }
  validateStoryChunksAgainstSource(source, plan.chunks);
  const expectedIds = plan.chunks.map((chunk) =>
    `job:${jobId}:story-chunk:${String(chunk.index + 1).padStart(3, '0')}`
  );
  if (JSON.stringify(plan.reservationIds) !== JSON.stringify(expectedIds)
    || plan.chunks.some((chunk, index) => chunk.reservationId !== expectedIds[index])) {
    throw new Error('Story analysis quota reservation IDs do not match the planned chunks.');
  }
}
