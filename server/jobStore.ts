import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDirectory } from './storagePaths.ts';
import crypto from 'node:crypto';
import { readJsonFile, writeJsonFileAtomic } from './atomicJsonFile.ts';
import { GoogleGenAI, Type } from '@google/genai';
import {
  assertFreeTierModel,
  commitUserQuota,
  releaseUserQuota,
  reserveUserQuota,
  reserveUserQuotaBatch,
  reconcileQuotaForPersistedJobs,
  getUserQuotaReservationState,
  type FreeTierModel,
} from './freeTierPolicy.ts';
import { getAutomaticStoryLimitError } from './storyLimits.ts';
import { isTransientProviderError, reserveRetryAttemptQuota } from './jobRetryPolicy.ts';
import { commitProviderCall, createProviderCallLedger, isValidProviderCallLedger, releaseProviderCall, settleProviderCall, type ProviderCallLedger } from './providerCallLedger.ts';
import { mergeStoryAnalysisChunks, validateStoryAnalysisChunkResult, type StoryAnalysisCharacter, type StoryAnalysisChunkResult } from './storyAnalysisMerge.ts';
import { createStoryAnalysisPlan, validateStoryAnalysisPlan, type StoryAnalysisPlan } from './storyAnalysisPlan.ts';
import { createStoryAnalysisExecution } from './storyAnalysisExecution.ts';
import { executeStoryAnalysisChunks } from './storyAnalysisWorker.ts';
import { recoverStoryAnalysisExecution, validateStoryAnalysisExecution, type StoryAnalysisExecution } from './storyAnalysisExecution.ts';
import { bindSceneCharacterReferences } from './characterReferenceBindings.ts';

export type JobType =
  | 'full_story_analysis'
  | 'episode_plan'
  | 'story_outline'
  | 'scene_breakdown'
  | 'urdu_dialogue'
  | 'continuity_audit'
  | 'prompt_synthesis';

export type JobStatus =
  | 'pending'
  | 'queued'
  | 'processing'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface JobCharacterContext {
  permanentCharacterCode: string;
  name: string;
  role: string;
  ageRange?: string;
  appearanceNotes?: string;
  facialFeatures?: string;
  hairstyle?: string;
  hairColour?: string;
  bodyBuild?: string;
  identifyingTraits?: string;
  wardrobeContinuity?: string;
  speakingStyle?: string;
  voiceProfileName: string;
  voiceTone?: string;
  voiceDeliveryStyle?: string;
  referenceAssetId?: string;
  referenceAssetHash?: string;
  additionalRefAssetIds?: string[];
  additionalRefAssetHashes?: Record<string, string>;
  continuityLocked: boolean;
}

export interface PersistedJob {
  id: string;
  ownerId: string;
  projectId: string;
  episodeId?: string;
  sceneId?: string;
  clipId?: string;
  jobType: JobType;
  provider: string;
  model: FreeTierModel;
  idempotencyKey: string;
  quotaReservationId?: string;
  providerCalls?: ProviderCallLedger;
  storyAnalysisPlan?: StoryAnalysisPlan;
  storyAnalysisExecution?: StoryAnalysisExecution;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  estimatedCostUsd: number;
  payload: {
    projectTitle: string;
    genre: string;
    language: string;
    logline: string;
    storyBible: string;
    originalStory?: string;
    preferredEpisodeCount?: number;
    desiredEpisodeMinutes?: number;
    supportedClipSeconds?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    episodeSynopsis?: string;
    existingUrduScript?: string;
    userNotes?: string;
    characters: JobCharacterContext[];
  };
  result?: Record<string, unknown>;
  resultSummary?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

const DATA_DIR = resolveDataDirectory(process.env.DASTAAN_DATA_DIR);
const JOBS_FILE = path.join(DATA_DIR, 'jobs.json');

function assertStoryFitsAutomaticAnalysis(
  jobType: JobType,
  payload: PersistedJob['payload']
): void {
  const error = getAutomaticStoryLimitError(jobType, payload);
  if (error) throw new Error(error);
}
function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function isValidPersistedJobArray(value: unknown): value is PersistedJob[] {
  const validStatuses = ['pending', 'queued', 'processing', 'running', 'completed', 'failed', 'cancelled'];
  const validJobTypes = [
    'full_story_analysis', 'episode_plan', 'story_outline', 'scene_breakdown',
    'urdu_dialogue', 'continuity_audit', 'prompt_synthesis',
  ];
  return Array.isArray(value) && value.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const job = item as Partial<PersistedJob>;
    const payload = job.payload as PersistedJob['payload'] | undefined;
    return typeof job.id === 'string'
      && typeof job.ownerId === 'string'
      && typeof job.projectId === 'string'
      && typeof job.jobType === 'string' && validJobTypes.includes(job.jobType)
      && typeof job.model === 'string'
      && typeof job.idempotencyKey === 'string'
      && typeof job.status === 'string' && validStatuses.includes(job.status)
      && typeof job.attempts === 'number' && Number.isFinite(job.attempts) && job.attempts >= 0
      && typeof job.maxAttempts === 'number' && Number.isFinite(job.maxAttempts) && job.maxAttempts >= 1
      && (job.providerCalls === undefined || isValidProviderCallLedger(job.providerCalls))
      && ((job.storyAnalysisPlan === undefined && job.storyAnalysisExecution === undefined)
        || (payload !== undefined && job.jobType === 'full_story_analysis'
          && Boolean(job.storyAnalysisPlan) && Boolean(job.storyAnalysisExecution)
          && typeof (payload.originalStory || payload.storyBible || payload.logline) === 'string'
          && validatePersistedStoryAnalysisState(job, payload)))
      && typeof job.createdAt === 'string'
      && typeof job.updatedAt === 'string'
      && Boolean(payload) && typeof payload === 'object'
      && typeof payload.projectTitle === 'string'
      && typeof payload.genre === 'string'
      && typeof payload.language === 'string'
      && typeof payload.logline === 'string'
      && typeof payload.storyBible === 'string'
      && Array.isArray(payload.characters)
      && payload.characters.every((character) =>
        Boolean(character)
        && typeof character.permanentCharacterCode === 'string'
        && typeof character.name === 'string'
        && typeof character.role === 'string'
        && typeof character.voiceProfileName === 'string'
        && typeof character.continuityLocked === 'boolean'
      );
  });
}

function validatePersistedStoryAnalysisState(
  job: Partial<PersistedJob>,
  payload: PersistedJob['payload'],
): boolean {
  try {
    const source = payload.originalStory || payload.storyBible || payload.logline;
    const plan = job.storyAnalysisPlan;
    const execution = job.storyAnalysisExecution;
    if (!plan || !execution || plan.jobId !== job.id || execution.jobId !== job.id
      || execution.sourceSha256 !== plan.sourceSha256
      || execution.attempts.length !== plan.chunks.length
      || !job.providerCalls
      || job.providerCalls.length !== plan.reservationIds.length) return false;
    validateStoryAnalysisPlan(job.id!, source, plan);
    validateStoryAnalysisExecution(execution);
    // The job-level provider ledger is the quota-recovery authority. Its state
    // for every planned chunk must agree with the durable chunk execution state.
    const callsById = new Map(job.providerCalls.map((call) => [call.reservationId, call.state]));
    const expectedStates = {
      reserved: 'reserved',
      committed: 'committed',
      succeeded: 'succeeded',
      failed: 'failed',
      released: 'released',
    } as const;
    return execution.attempts.every((attempt) =>
      callsById.get(attempt.reservationId) === expectedStates[attempt.state]
    );
  } catch {
    return false;
  }
}

function readJobsFromDisk(): PersistedJob[] {
  ensureDir();
  return readJsonFile<PersistedJob[]>(JOBS_FILE, [], isValidPersistedJobArray);
}

function writeJobsToDisk(jobs: PersistedJob[]): void {
  writeJsonFileAtomic(JOBS_FILE, jobs);
}

let writeQueue = Promise.resolve();
function withStoreLock<T>(fn: () => T): Promise<T> {
  const next = writeQueue.then(() => fn());
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in server environment. Add a free-tier Gemini API key in Settings > Secrets or edit manually.'
    );
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

const activeQueue: string[] = [];
let workerRunning = false;

export async function listUserJobs(ownerId: string, projectId?: string): Promise<PersistedJob[]> {
  const jobs = readJobsFromDisk();
  return jobs
    .filter((j) => j.ownerId === ownerId && (!projectId || j.projectId === projectId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getUserJob(ownerId: string, jobId: string): Promise<PersistedJob | null> {
  const jobs = readJobsFromDisk();
  return jobs.find((j) => j.id === jobId && j.ownerId === ownerId) ?? null;
}

export async function enqueueJob(input: {
  ownerId: string;
  projectId: string;
  episodeId?: string;
  sceneId?: string;
  clipId?: string;
  jobType: JobType;
  model: string;
  idempotencyKey: string;
  payload: PersistedJob['payload'];
}): Promise<{ job: PersistedJob; deduplicated: boolean }> {
  const verifiedModel = assertFreeTierModel(input.model);
  assertStoryFitsAutomaticAnalysis(input.jobType, input.payload);

  return withStoreLock(() => {
    const jobs = readJobsFromDisk();
    const existing = jobs.find(
      (j) =>
        j.ownerId === input.ownerId &&
        j.projectId === input.projectId &&
        j.idempotencyKey === input.idempotencyKey
    );
    if (existing) {
      return { job: existing, deduplicated: true };
    }

    const jobId = 'job_' + crypto.randomBytes(8).toString('hex');
    const storySource = input.payload.originalStory || input.payload.storyBible || input.payload.logline;
    const storyAnalysisPlan = input.jobType === 'full_story_analysis'
      ? createStoryAnalysisPlan(jobId, storySource, { maxChunks: 16 })
      : undefined;
    const reservationIds = storyAnalysisPlan?.reservationIds
      || ['job:' + jobId + ':attempt:1'];
    if (storyAnalysisPlan) reserveUserQuotaBatch(input.ownerId, reservationIds);
    else reserveUserQuota(input.ownerId, reservationIds[0]);
    const quotaReservationId = reservationIds[0];

    const now = new Date().toISOString();
    const job: PersistedJob = {
      id: jobId,
      ownerId: input.ownerId,
      projectId: input.projectId,
      episodeId: input.episodeId,
      sceneId: input.sceneId,
      clipId: input.clipId,
      jobType: input.jobType,
      provider: verifiedModel === 'local-llm' ? 'local-openai-compatible' : 'google-gemini-free',
      model: verifiedModel,
      idempotencyKey: input.idempotencyKey,
      quotaReservationId,
      providerCalls: createProviderCallLedger(reservationIds),
      storyAnalysisPlan,
      storyAnalysisExecution: storyAnalysisPlan ? createStoryAnalysisExecution(storyAnalysisPlan) : undefined,
      status: 'pending',
      attempts: 0,
      maxAttempts: 3,
      estimatedCostUsd: 0,
      payload: input.payload,
      createdAt: now,
      updatedAt: now,
    };

    jobs.push(job);
    try {
      writeJobsToDisk(jobs);
    } catch (error) {
      for (const reservationId of reservationIds) releaseUserQuota(input.ownerId, reservationId);
      throw error;
    }

    activeQueue.push(job.id);
    void scheduleWorker();

    return { job, deduplicated: false };
  });
}

export async function retryUserJob(ownerId: string, jobId: string): Promise<PersistedJob> {
  return withStoreLock(() => {
    const jobs = readJobsFromDisk();
    const idx = jobs.findIndex((j) => j.id === jobId && j.ownerId === ownerId);
    if (idx === -1) throw new Error('Job not found.');
    const job = jobs[idx];
    assertFreeTierModel(job.model);
    assertStoryFitsAutomaticAnalysis(job.jobType, job.payload);
    if (job.status === 'completed') return job;
    if (job.status === 'pending' || job.status === 'queued' || job.status === 'processing' || job.status === 'running') return job;
    if (job.status === 'cancelled') throw new Error('Cancelled jobs cannot be retried. Submit a new request instead.');
    if (job.storyAnalysisPlan) {
      throw new Error('A chunked story analysis with a terminal or uncertain chunk cannot be replayed safely. Submit a new analysis job after reviewing its saved results.');
    }

    const reservationId = 'job:' + job.id + ':retry:' + crypto.randomBytes(8).toString('hex');
    reserveUserQuota(ownerId, reservationId);
    job.quotaReservationId = reservationId;
    job.providerCalls = [...(job.providerCalls || []), ...createProviderCallLedger([reservationId])];
    job.maxAttempts = Math.max(job.maxAttempts, job.attempts + 3);
    job.status = 'queued';
    job.errorMessage = undefined;
    job.updatedAt = new Date().toISOString();
    jobs[idx] = job;
    try {
      writeJobsToDisk(jobs);
    } catch (error) {
      releaseUserQuota(ownerId, reservationId);
      throw error;
    }
    if (!activeQueue.includes(job.id)) activeQueue.push(job.id);
    void scheduleWorker();
    return job;
  });
}

export async function cancelUserJob(ownerId: string, jobId: string): Promise<PersistedJob> {
  return withStoreLock(() => {
    const jobs = readJobsFromDisk();
    const idx = jobs.findIndex((j) => j.id === jobId && j.ownerId === ownerId);
    if (idx === -1) {
      throw new Error('Job not found.');
    }
    const job = jobs[idx];
    if (job.status === 'completed' || job.status === 'failed') {
      return job;
    }
    const reservationsToRelease: string[] = [];
    if (job.storyAnalysisPlan && job.storyAnalysisExecution) {
      // For chunked work, cancellation releases every unstarted chunk. A
      // committed in-flight call becomes uncertain and is never replayed.
      const recovered = recoverStoryAnalysisExecution(job.storyAnalysisExecution, false);
      job.storyAnalysisExecution = recovered;
      job.providerCalls = recovered.attempts.map((attempt) => ({
        reservationId: attempt.reservationId,
        state: attempt.state,
      }));
      for (const attempt of recovered.attempts) {
        if (attempt.state === 'released') reservationsToRelease.push(attempt.reservationId);
      }
    } else {
      const releaseReservation =
        (job.status === 'pending' || job.status === 'queued') ? job.quotaReservationId : undefined;
      if (releaseReservation && job.providerCalls) {
        const pendingCall = job.providerCalls.find((call) => call.reservationId === releaseReservation);
        if (pendingCall?.state === 'reserved') {
          job.providerCalls = releaseProviderCall(job.providerCalls, releaseReservation);
          reservationsToRelease.push(releaseReservation);
        }
      }
    }
    job.status = 'cancelled';
    job.updatedAt = new Date().toISOString();
    jobs[idx] = job;
    writeJobsToDisk(jobs);
    // Persist cancellation first; quota releases follow the durable job record.
    for (const reservationId of reservationsToRelease) releaseUserQuota(ownerId, reservationId);
    return job;
  });
}

export async function resumePendingJobs(): Promise<void> {
  await withStoreLock(() => {
    const jobs = readJobsFromDisk();
    reconcileQuotaForPersistedJobs(jobs);
    let changed = false;
    for (const job of jobs) {
      // Chunked story jobs recover from their complete execution ledger, not
      // only quotaReservationId (which is merely the first planned reservation).
      if (job.storyAnalysisPlan && job.storyAnalysisExecution
        && ['processing', 'running', 'queued', 'pending'].includes(job.status)) {
        const recovered = recoverStoryAnalysisExecution(job.storyAnalysisExecution, true);
        job.storyAnalysisExecution = recovered;
        job.providerCalls = recovered.attempts.map((attempt) => ({
          reservationId: attempt.reservationId,
          state: attempt.state,
        }));
        if (recovered.status === 'interrupted' || recovered.status === 'failed'
          || recovered.status === 'abandoned') {
          job.status = 'failed';
          job.errorMessage = recovered.status === 'interrupted'
            ? 'A story chunk was interrupted after provider commit. Its outcome is uncertain; automatic replay was blocked and all unstarted chunks were released.'
            : 'Story analysis cannot resume because its saved chunk execution is terminal.';
          job.updatedAt = new Date().toISOString();
          changed = true;
          continue;
        }
        if (recovered.status === 'completed') {
          const chunkResults = recovered.attempts.map((attempt, index) => {
            const saved = attempt.result as unknown as StoryAnalysisChunkResult;
            validateStoryAnalysisChunkResult(saved, index);
            return saved;
          });
          const lockedCharacters: StoryAnalysisCharacter[] = job.payload.characters.map((character) => ({
            permanentCharacterCode: character.permanentCharacterCode,
            name: character.name,
            role: character.role,
            ageRange: character.ageRange,
            facialFeatures: character.facialFeatures || character.appearanceNotes,
            hairstyle: character.hairstyle,
            hairColour: character.hairColour,
            bodyBuild: character.bodyBuild,
            identifyingTraits: character.identifyingTraits,
            wardrobeContinuity: character.wardrobeContinuity,
            speakingStyle: character.speakingStyle,
            voiceProfileName: character.voiceProfileName,
            voiceDeliveryStyle: character.voiceDeliveryStyle,
            voiceTone: character.voiceTone,
            referenceAssetId: character.referenceAssetId,
            referenceAssetHash: character.referenceAssetHash,
            additionalRefAssetIds: character.additionalRefAssetIds,
            additionalRefAssetHashes: character.additionalRefAssetHashes,
            continuityLocked: true,
          }));
          const merged = mergeStoryAnalysisChunks(chunkResults, lockedCharacters);
          job.status = 'completed';
          job.result = {
            storyBibleAddition: merged.storyBible,
            storyAnalysis: {
              ...merged.storyAnalysis,
              analyzedAt: new Date().toISOString(),
              analyzedByModel: job.model,
              reviewedByUser: false,
            },
            locations: merged.locations,
            extractedCharacters: merged.extractedCharacters,
          };
          job.resultSummary = `Recovered completed story analysis: ${merged.extractedCharacters.length} characters, ${merged.locations.length} locations merged from saved chunks.`;
          job.completedAt = new Date().toISOString();
          job.updatedAt = job.completedAt;
          changed = true;
          continue;
        }
        // No provider call was committed: safely queue the remaining reserved chunks.
        job.status = 'queued';
        job.updatedAt = new Date().toISOString();
        changed = true;
        if (!activeQueue.includes(job.id)) activeQueue.push(job.id);
        continue;
      }
      if (job.status === 'processing' || job.status === 'running') {
        const reservationState = job.quotaReservationId
          ? getUserQuotaReservationState(job.ownerId, job.quotaReservationId)
          : undefined;
        const currentCall = job.providerCalls?.find((item) => item.reservationId === job.quotaReservationId);
        const currentCallMayHaveReachedProvider =
          currentCall?.state === 'committed' || currentCall?.state === 'succeeded' || currentCall?.state === 'failed';
        if (reservationState === 'committed' || currentCallMayHaveReachedProvider) {
          // Quota is authoritative if the process stopped after charging but before
          // the matching job-state write. Never replay an uncertain provider call.
          if (reservationState === 'committed' && currentCall?.state === 'reserved' && job.providerCalls) {
            job.providerCalls = commitProviderCall(job.providerCalls, job.quotaReservationId!);
            changed = true;
          }
          job.status = 'failed';
          job.errorMessage =
            'Generation may have completed just before the server stopped. Automatic replay was blocked to avoid a duplicate provider request. Review the project, then use Retry if needed.';
          job.updatedAt = new Date().toISOString();
          changed = true;
          continue;
        }
      }
      if (job.status === 'running' || job.status === 'processing' || job.status === 'queued' || job.status === 'pending') {
        job.status = 'queued';
        job.updatedAt = new Date().toISOString();
        changed = true;
        if (!activeQueue.includes(job.id)) {
          activeQueue.push(job.id);
        }
      }
    }
    if (changed) {
      writeJobsToDisk(jobs);
      // Reconcile all attempt reservations again after terminalizing uncertain jobs;
      // unstarted reservations are released, while committed calls stay charged.
      reconcileQuotaForPersistedJobs(jobs);
    }
  });
  if (activeQueue.length > 0) {
    void scheduleWorker();
  }
}

async function scheduleWorker(): Promise<void> {
  if (workerRunning) return;
  workerRunning = true;
  try {
    while (activeQueue.length > 0) {
      const nextId = activeQueue.shift();
      if (!nextId) continue;
      await processSingleJob(nextId);
    }
  } finally {
    workerRunning = false;
  }
}

async function updateJobRecord(
  jobId: string,
  updater: (job: PersistedJob) => void
): Promise<PersistedJob | null> {
  return withStoreLock(() => {
    const jobs = readJobsFromDisk();
    const idx = jobs.findIndex((j) => j.id === jobId);
    if (idx === -1) return null;
    updater(jobs[idx]);
    jobs[idx].updatedAt = new Date().toISOString();
    writeJobsToDisk(jobs);
    return jobs[idx];
  });
}

async function processSingleJob(jobId: string): Promise<void> {
  const current = readJobsFromDisk().find((j) => j.id === jobId);
  if (!current || current.status === 'cancelled' || current.status === 'completed') {
    return;
  }

  try {
    assertStoryFitsAutomaticAnalysis(current.jobType, current.payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Story exceeds the current automatic analysis limit.';
    const failed = await updateJobRecord(jobId, (j) => {
      j.status = 'failed';
      j.errorMessage = message.slice(0, 950);
    });
    if (failed?.quotaReservationId) releaseUserQuota(failed.ownerId, failed.quotaReservationId);
    return;
  }

  const job = await updateJobRecord(jobId, (j) => {
    if (j.status === 'cancelled') return;
    j.status = 'processing';
    j.attempts += 1;
    j.errorMessage = undefined;
  });
  if (!job || job.status === 'cancelled') return;

  let attemptQuotaCommitted = false;
  try {
    const verifiedModel = assertFreeTierModel(job.model);
    // Validate local credentials/configuration before consuming a provider-attempt slot.
    if (verifiedModel !== 'local-llm') getGeminiClient();
    // Commit immediately before entering the provider call. A crash after this point
    // is treated as an attempted call and startup recovery blocks automatic replay.
    // Chunked stories own one reservation and ledger entry per provider call.
    // The worker persists both execution and provider-call states together before
    // each call, then merges only after every source chunk is saved successfully.
    if (job.storyAnalysisPlan && job.storyAnalysisExecution) {
      attemptQuotaCommitted = true; // suppress legacy single-call retry/release handling
      const lockedCharacters: StoryAnalysisCharacter[] = job.payload.characters
        .filter((character) => character.continuityLocked)
        .map((character) => ({
          permanentCharacterCode: character.permanentCharacterCode,
          name: character.name,
          role: character.role,
          ageRange: character.ageRange,
          facialFeatures: character.facialFeatures || character.appearanceNotes,
          hairstyle: character.hairstyle,
          hairColour: character.hairColour,
          bodyBuild: character.bodyBuild,
          identifyingTraits: character.identifyingTraits,
          wardrobeContinuity: character.wardrobeContinuity,
          speakingStyle: character.speakingStyle,
          voiceProfileName: character.voiceProfileName,
          voiceDeliveryStyle: character.voiceDeliveryStyle,
          voiceTone: character.voiceTone,
          referenceAssetId: character.referenceAssetId,
          referenceAssetHash: character.referenceAssetHash,
          additionalRefAssetIds: character.additionalRefAssetIds,
          additionalRefAssetHashes: character.additionalRefAssetHashes,
          continuityLocked: true,
        }));
      const completed = await executeStoryAnalysisChunks(
        job.storyAnalysisPlan,
        job.payload.originalStory || job.payload.storyBible || job.payload.logline,
        job.storyAnalysisExecution,
        lockedCharacters,
        {
          commitQuota: async (reservationId) => { commitUserQuota(job.ownerId, reservationId); },
          settleQuota: async () => { /* committed quota remains charged for any provider outcome */ },
          releaseQuota: async (reservationId) => { releaseUserQuota(job.ownerId, reservationId); },
          persistExecution: async (execution, providerCallStates) => {
            let cancelled = false;
            await updateJobRecord(jobId, (record) => {
              if (record.status === 'cancelled') {
                cancelled = true;
                return;
              }
              record.storyAnalysisExecution = execution;
              record.providerCalls = providerCallStates.map((call) => ({ ...call }));
            });
            if (cancelled) throw new Error('Story analysis was cancelled; no further chunks will be started.');
          },
          analyzeChunk: async (chunk) => {
            const generated = await executeFreeTierGeneration(
              verifiedModel,
              'full_story_analysis',
              { ...job.payload, originalStory: chunk.contextText },
              chunk.index,
            );
            return generated.data as unknown as StoryAnalysisChunkResult;
          },
        },
      );
      await updateJobRecord(jobId, (record) => {
        if (record.status === 'cancelled') return;
        record.status = 'completed';
        record.result = {
          storyBibleAddition: completed.result.storyBible,
          storyAnalysis: {
            ...completed.result.storyAnalysis,
            analyzedAt: new Date().toISOString(),
            analyzedByModel: verifiedModel,
            reviewedByUser: false,
          },
          locations: completed.result.locations,
          extractedCharacters: completed.result.extractedCharacters,
        };
        record.resultSummary = `Analyzed full story in ${completed.execution.attempts.length} ordered chunks: ${completed.result.extractedCharacters.length} characters, ${completed.result.locations.length} locations; locked registry identity enforced.`;
        record.completedAt = new Date().toISOString();
      });
      return;
    }
    // Legacy single-reservation jobs continue through the original execution path.
    if (job.quotaReservationId) {
      commitUserQuota(job.ownerId, job.quotaReservationId);
      attemptQuotaCommitted = true;
      await updateJobRecord(jobId, (j) => {
        if (!j.providerCalls) return;
        j.providerCalls = commitProviderCall(j.providerCalls, job.quotaReservationId!);
      });
    }
    const result = await executeFreeTierGeneration(verifiedModel, job.jobType, job.payload);
    await updateJobRecord(jobId, (j) => {
      // The provider response settles the charged attempt even if the user
      // cancelled while the request was in flight. Cancellation suppresses
      // applying its result, not recording the provider outcome.
      if (!job.storyAnalysisPlan && j.providerCalls && job.quotaReservationId) {
        const call = j.providerCalls.find((item) => item.reservationId === job.quotaReservationId);
        if (call?.state === 'committed') {
          j.providerCalls = settleProviderCall(j.providerCalls, job.quotaReservationId, 'succeeded');
        }
      }
      if (j.status === 'cancelled') return;
      j.status = 'completed';
      j.result = result.data;
      j.resultSummary = result.summary;
      j.completedAt = new Date().toISOString();
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const msg = /free tier is not available|PERMISSION_DENIED/i.test(rawMsg)
      ? `This feature is unavailable in Free Mode for the current Gemini project key (${rawMsg}). All manual Story Bible, Scene Breakdown, Urdu Script, Asset Upload, and Download tools remain fully functional at $0.00 cost.`
      : rawMsg;
    const isTransient = isTransientProviderError(rawMsg);
    // If a chunked job fails before its first durable commit (for example,
    // missing credentials or a quota-store error), release the whole untouched
    // batch. If a commit may have happened, recovery marks it uncertain and
    // releases only later chunks; it is never replayed automatically.
    if (job.storyAnalysisPlan) {
      const latest = readJobsFromDisk().find((record) => record.id === jobId);
      if (latest?.storyAnalysisExecution) {
        const wasNeverStarted = latest.storyAnalysisExecution.status === 'ready';
        const recovered = recoverStoryAnalysisExecution(
          latest.storyAnalysisExecution,
          latest.status !== 'cancelled' && !wasNeverStarted,
        );
        await updateJobRecord(jobId, (record) => {
          record.storyAnalysisExecution = recovered;
          record.providerCalls = recovered.attempts.map((attempt) => ({
            reservationId: attempt.reservationId,
            state: attempt.state,
          }));
        });
        for (const attempt of recovered.attempts) {
          if (attempt.state === 'released') {
            try { releaseUserQuota(job.ownerId, attempt.reservationId); } catch { /* preserve the original failure */ }
          }
        }
      }
    }
    let nextAttemptReservationId: string | undefined;
    let retryQuotaError: string | undefined;

    if (!job.storyAnalysisPlan && isTransient && job.attempts < job.maxAttempts && attemptQuotaCommitted) {
      const retryReservation = reserveRetryAttemptQuota(job.ownerId, job.id, job.attempts + 1);
      nextAttemptReservationId = retryReservation.reservationId;
      retryQuotaError = retryReservation.error;
    }

    const updated = await updateJobRecord(jobId, (j) => {
      if (j.providerCalls && job.quotaReservationId) {
        const currentCall = j.providerCalls.find((call) => call.reservationId === job.quotaReservationId);
        if (currentCall?.state === 'committed') {
          j.providerCalls = settleProviderCall(j.providerCalls, job.quotaReservationId, 'failed');
        } else if (currentCall?.state === 'reserved' && attemptQuotaCommitted) {
          j.providerCalls = commitProviderCall(j.providerCalls, job.quotaReservationId);
          j.providerCalls = settleProviderCall(j.providerCalls, job.quotaReservationId, 'failed');
        } else if (currentCall?.state === 'reserved') {
          j.providerCalls = releaseProviderCall(j.providerCalls, job.quotaReservationId);
        }
      }
      // A cancelled job still records the settled provider attempt, but never
      // schedules a retry or applies an error/result to the cancelled job.
      if (j.status === 'cancelled') return;
      j.errorMessage = (retryQuotaError ? `${msg}; automatic retry stopped: ${retryQuotaError}` : msg).slice(0, 950);
      if (isTransient && j.attempts < j.maxAttempts && nextAttemptReservationId) {
        j.quotaReservationId = nextAttemptReservationId;
        j.providerCalls = [...(j.providerCalls || []), ...createProviderCallLedger([nextAttemptReservationId])];
        j.status = 'queued';
      } else {
        j.status = 'failed';
      }
    });

    if (nextAttemptReservationId && (!updated || updated.status !== 'queued')) {
      releaseUserQuota(job.ownerId, nextAttemptReservationId);
    }
    if (updated && updated.status === 'failed' && !attemptQuotaCommitted && job.quotaReservationId) {
      releaseUserQuota(job.ownerId, job.quotaReservationId);
    }

    if (updated && updated.status === 'queued') {
      const backoffMs = 1500 * updated.attempts;
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
      if (!activeQueue.includes(jobId)) {
        activeQueue.push(jobId);
      }
    }
  }
}

async function callLocalOpenAICompatible(
  systemInstruction: string,
  prompt: string
): Promise<string> {
  const baseUrl = process.env.LOCAL_LLM_BASE_URL?.trim();
  if (!baseUrl) {
    throw new Error('LOCAL_LLM_BASE_URL is not configured.');
  }
  const modelName = process.env.LOCAL_LLM_MODEL?.trim() || 'qwen2.5:7b';
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: modelName,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`Local LLM endpoint returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content || '{}';
}

async function generateStructuredJson(
  model: FreeTierModel,
  systemInstruction: string,
  prompt: string,
  schema: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (model === 'local-llm') {
    const raw = await callLocalOpenAICompatible(
      `${systemInstruction}\nReturn valid JSON only.`,
      prompt
    );
    return JSON.parse(raw) as Record<string, unknown>;
  }

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: schema as never,
    },
  });
  return JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
}

async function executeFreeTierGeneration(
  model: FreeTierModel,
  jobType: JobType,
  payload: PersistedJob['payload'],
  storyChunkIndex?: number
): Promise<{ data: Record<string, unknown>; summary: string }> {
  const characterSheet =
    payload.characters.length > 0
      ? payload.characters
          .map(
            (c) =>
              `- [${c.permanentCharacterCode}] ${c.name} (${c.role}, age ${c.ageRange || 'unspecified'}) | Face: ${c.facialFeatures || c.appearanceNotes || 'unknown'} | Hair: ${c.hairstyle || 'unspecified'} / ${c.hairColour || 'unspecified'} | Build: ${c.bodyBuild || 'unspecified'} | Identifiers: ${c.identifyingTraits || 'unspecified'} | Wardrobe profile: ${c.wardrobeContinuity || 'unspecified'} | Speaking style: ${c.speakingStyle || 'unspecified'} | Voice: ${c.voiceProfileName} (${c.voiceTone || 'natural'}, ${c.voiceDeliveryStyle || 'unspecified'}) | Reference asset: ${c.referenceAssetId || 'none'} / SHA-256 ${c.referenceAssetHash || 'not set'} | Extra angles: ${(c.additionalRefAssetIds || []).join(', ') || 'none'} | Identity locked: ${c.continuityLocked ? 'YES - preserve all listed traits and IDs' : 'NO'}`
          )
          .join('\n')
      : 'No characters registered yet.';

  if (jobType === 'full_story_analysis') {
    const storyText = payload.originalStory || payload.storyBible || payload.logline;
    const parsed = await generateStructuredJson(
      model,
      'You are an archival drama script analyst. Analyze the submitted original story FAITHFULLY. Never invent facts, characters, events, or dialogue not supported by the story. Mark any unspecified physical trait or age as "[UNKNOWN - NEEDS REVIEW]". Preserve original chronology. Existing locked character identity records are authoritative: preserve their permanent codes, names, age, face, hairstyle, hair colour, body build, identifying traits, wardrobe profile, voice profile, and reference IDs exactly. Never create a duplicate or alternate version of a locked character.',
      `Analyze this complete original drama story and extract structured Story Bible data:
Project: ${payload.projectTitle} (${payload.genre}, ${payload.language})
Existing Locked Characters (preserve exact permanentCharacterCode if matching):
${characterSheet}

ORIGINAL STORY:
${storyText}`,
      {
        type: Type.OBJECT,
        properties: {
          storyBible: { type: Type.STRING },
          storyAnalysis: {
            type: Type.OBJECT,
            properties: {
              mainPlot: { type: Type.STRING },
              subplots: { type: Type.ARRAY, items: { type: Type.STRING } },
              timeline: { type: Type.STRING },
              unresolvedStorylines: { type: Type.ARRAY, items: { type: Type.STRING } },
              events: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    order: { type: Type.INTEGER },
                    title: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    locationName: { type: Type.STRING },
                    charactersInvolved: { type: Type.ARRAY, items: { type: Type.STRING } },
                    timeMarker: { type: Type.STRING },
                  },
                  required: ['order', 'title', 'summary', 'locationName', 'charactersInvolved', 'timeMarker'],
                },
              },
            },
            required: ['mainPlot', 'subplots', 'timeline', 'unresolvedStorylines', 'events'],
          },
          locations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                locationId: { type: Type.STRING },
                name: { type: Type.STRING },
                interiorExterior: { type: Type.STRING },
                environment: { type: Type.STRING },
                timeOfDay: { type: Type.STRING },
                associatedCharacters: { type: Type.ARRAY, items: { type: Type.STRING } },
                continuityRequirements: { type: Type.STRING },
              },
              required: ['locationId', 'name', 'interiorExterior', 'environment', 'timeOfDay', 'associatedCharacters', 'continuityRequirements'],
            },
          },
          extractedCharacters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                permanentCharacterCode: { type: Type.STRING },
                name: { type: Type.STRING },
                role: { type: Type.STRING },
                ageRange: { type: Type.STRING },
                facialFeatures: { type: Type.STRING },
                hairstyle: { type: Type.STRING },
                hairColour: { type: Type.STRING },
                bodyBuild: { type: Type.STRING },
                identifyingTraits: { type: Type.STRING },
                wardrobeContinuity: { type: Type.STRING },
                speakingStyle: { type: Type.STRING },
                relationships: { type: Type.STRING },
                characterDevelopment: { type: Type.STRING },
                voiceProfileName: { type: Type.STRING },
                voiceDeliveryStyle: { type: Type.STRING },
              },
              required: ['permanentCharacterCode', 'name', 'role', 'voiceProfileName'],
            },
          },
        },
        required: ['storyBible', 'storyAnalysis', 'locations', 'extractedCharacters'],
      }
    );

    const chars = Array.isArray(parsed.extractedCharacters) ? parsed.extractedCharacters : [];
    const locs = Array.isArray(parsed.locations) ? parsed.locations : [];
    const lockedCharacters: StoryAnalysisCharacter[] = payload.characters
      .filter((character) => character.continuityLocked)
      .map((character) => ({
        permanentCharacterCode: character.permanentCharacterCode,
        name: character.name,
        role: character.role,
        ageRange: character.ageRange,
        facialFeatures: character.facialFeatures || character.appearanceNotes,
        hairstyle: character.hairstyle,
        hairColour: character.hairColour,
        bodyBuild: character.bodyBuild,
        identifyingTraits: character.identifyingTraits,
        wardrobeContinuity: character.wardrobeContinuity,
        speakingStyle: character.speakingStyle,
        voiceProfileName: character.voiceProfileName,
        voiceDeliveryStyle: character.voiceDeliveryStyle,
        voiceTone: character.voiceTone,
        referenceAssetId: character.referenceAssetId,
        referenceAssetHash: character.referenceAssetHash,
        additionalRefAssetIds: character.additionalRefAssetIds,
        continuityLocked: true,
      }));
    // Apply the canonical registry after model output. Prompt instructions alone
    // cannot protect locked face, age, hair, build, wardrobe, voice or permanent IDs.
    const merged = mergeStoryAnalysisChunks([{
      chunkIndex: 0,
      storyBible: String(parsed.storyBible || ''),
      storyAnalysis: parsed.storyAnalysis as StoryAnalysisChunkResult['storyAnalysis'],
      locations: locs as StoryAnalysisChunkResult['locations'],
      extractedCharacters: chars as StoryAnalysisChunkResult['extractedCharacters'],
    }], lockedCharacters);
    return {
      data: storyChunkIndex === undefined ? {
        storyBibleAddition: merged.storyBible,
        storyAnalysis: {
          ...merged.storyAnalysis,
          analyzedAt: new Date().toISOString(),
          analyzedByModel: model,
          reviewedByUser: false,
        },
        locations: merged.locations,
        extractedCharacters: merged.extractedCharacters,
      } : {
        chunkIndex: storyChunkIndex,
        storyBible: merged.storyBible,
        storyAnalysis: merged.storyAnalysis,
        locations: merged.locations,
        extractedCharacters: merged.extractedCharacters,
      },
      summary: `Analyzed full story: ${merged.extractedCharacters.length} characters, ${merged.locations.length} locations extracted via ${model} ($0.00); locked registry identity enforced.`,
    };
  }

  if (jobType === 'episode_plan') {
    const epCount = Math.max(1, Math.min(20, payload.preferredEpisodeCount || 3));
    const epMinutes = Math.max(1, Math.min(60, payload.desiredEpisodeMinutes || 5));
    const clipSec = Math.max(2, Math.min(30, payload.supportedClipSeconds || 5));
    const storyText = payload.originalStory || (payload.storyBible ? '' : payload.logline);

    const parsed = await generateStructuredJson(
      model,
      'You are an executive drama planner. Divide the original story chronologically into episodes, scenes, and shots WITHOUT altering events or adding unrelated characters. LOCKED CHARACTER CONTINUITY IS MANDATORY: in every scene and every episode, reuse the exact permanent character code and the same age appearance, facial features, hairstyle, hair colour, body build, identifying traits, wardrobe profile and voice identity supplied in the character registry. Never redesign, age, recast, rename, duplicate, or drift a locked character. Keep reference asset IDs and hashes attached as continuity anchors; do not claim to have visually inspected the image bytes. If a trait is unknown, keep it unknown rather than inventing a new one. Wardrobe may change only when the source story explicitly requires a costume change, while the character identity remains unchanged. Calculate clipCount = ceil(durationSeconds / supportedClipSeconds). Set backgroundMusicEnabled = false by default.',
      `Plan ${epCount} episode(s) (~${epMinutes} min target each, supported clip duration: ${clipSec}s) from this story:
Characters:
${characterSheet}

Story Bible:
${payload.storyBible}

Original Story:
${storyText || 'Not provided separately; use the Story Bible above as the complete source.'}

Creator Notes: ${payload.userNotes || 'Follow strict chronological story order.'}`,
      {
        type: Type.OBJECT,
        properties: {
          episodePlans: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                episodeNumber: { type: Type.INTEGER },
                title: { type: Type.STRING },
                synopsis: { type: Type.STRING },
                storyDivisionSummary: { type: Type.STRING },
                targetDurationMinutes: { type: Type.INTEGER },
                urduScript: { type: Type.STRING },
                voiceDirectionNotes: { type: Type.STRING },
                scenes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sceneNumber: { type: Type.INTEGER },
                      heading: { type: Type.STRING },
                      sceneDescription: { type: Type.STRING },
                      location: { type: Type.STRING },
                      timeOfDay: { type: Type.STRING },
                      charactersPresent: { type: Type.ARRAY, items: { type: Type.STRING } },
                      characterCodes: { type: Type.ARRAY, items: { type: Type.STRING } },
                      characterActions: { type: Type.STRING },
                      facialExpressions: { type: Type.STRING },
                      speakerId: { type: Type.STRING },
                      cameraFraming: { type: Type.STRING },
                      cameraMovement: { type: Type.STRING },
                      lighting: { type: Type.STRING },
                      visualPrompt: { type: Type.STRING },
                      videoPrompt: { type: Type.STRING },
                      cameraDirection: { type: Type.STRING },
                      urduDialogue: { type: Type.STRING },
                      voiceDirection: { type: Type.STRING },
                      emotion: { type: Type.STRING },
                      pronunciationNotes: { type: Type.STRING },
                      soundEffects: { type: Type.STRING },
                      durationSeconds: { type: Type.INTEGER },
                      continuityNotes: { type: Type.STRING },
                    },
                    required: ['sceneNumber', 'heading', 'location', 'timeOfDay', 'charactersPresent', 'characterCodes', 'visualPrompt', 'videoPrompt', 'cameraDirection', 'urduDialogue', 'voiceDirection', 'durationSeconds', 'continuityNotes'],
                  },
                },
              },
              required: ['episodeNumber', 'title', 'synopsis', 'storyDivisionSummary', 'targetDurationMinutes', 'urduScript', 'voiceDirectionNotes', 'scenes'],
            },
          },
        },
        required: ['episodePlans'],
      }
    );

    const plans = Array.isArray(parsed.episodePlans) ? parsed.episodePlans : [];
    // Attach deterministic numeric ordering & filenames
    let globalDramaOrder = 1;
    for (const ep of plans as Array<{ episodeNumber: number; scenes: Array<Record<string, unknown>> }>) {
      const epPad = String(ep.episodeNumber).padStart(2, '0');
      for (const sc of ep.scenes || []) {
        const scNum = Number(sc.sceneNumber || 1);
        const scPad = String(scNum).padStart(2, '0');
        const dur = Number(sc.durationSeconds || clipSec);
        sc.episodeOrder = ep.episodeNumber;
        sc.sceneOrder = scNum;
        sc.clipOrder = 1;
        sc.dramaOrder = globalDramaOrder++;
        sc.clipCount = Math.max(1, Math.ceil(dur / clipSec));
        sc.backgroundMusicEnabled = false;
        Object.assign(sc, bindSceneCharacterReferences(sc, payload.characters));
        sc.mediaFileName = `Episode_${epPad}_Scene_${scPad}_Clip_001.mp4`;
        sc.clipStatus = 'pending';
      }
    }

    return {
      data: { episodePlans: plans },
      summary: `Planned ${plans.length} episodes with numeric shot ordering via ${model} ($0.00).`,
    };
  }

  if (jobType === 'story_outline') {
    const parsed = await generateStructuredJson(
      model,
      'You are an experienced television drama showrunner. Never alter permanent character codes, locked face/age/hair/build/identifying traits, wardrobe profile, reference IDs, or locked voice profiles. Reuse every locked character identity exactly in all episode outlines; do not invent alternate versions. Write crisp production-ready drama outlines.',
      `Project: ${payload.projectTitle} (${payload.genre}, ${payload.language})
Logline: ${payload.logline}
Existing Story Bible:
${payload.storyBible || 'None yet.'}

Registered Characters (preserve permanent character codes verbatim):
${characterSheet}

Creator Notes: ${payload.userNotes || 'Develop dramatic arc and episode premise.'}`,
      {
        type: Type.OBJECT,
        properties: {
          storyBibleAddition: { type: Type.STRING },
          synopsis: { type: Type.STRING },
        },
        required: ['storyBibleAddition', 'synopsis'],
      }
    );
    return {
      data: {
        storyBibleAddition: String(parsed.storyBibleAddition ?? ''),
        synopsis: String(parsed.synopsis ?? ''),
      },
      summary: `Generated story bible expansion & episode synopsis using ${model} ($0.00 Free Tier).`,
    };
  }

  if (jobType === 'scene_breakdown' || jobType === 'prompt_synthesis') {
    const clipSec = Math.max(2, Math.min(30, payload.supportedClipSeconds || 5));
    const parsed = await generateStructuredJson(
      model,
      'You are a drama director and continuity supervisor. Every scene must reference exact permanentCharacterCode values from the roster and repeat the locked character visual identity exactly in every visualPrompt and videoPrompt: same age appearance, face, hairstyle, hair colour, body build, identifying traits, and reference IDs. Never redesign or create alternate versions. Calculate clipCount = ceil(durationSeconds / supportedClipSeconds), and keep backgroundMusicEnabled = false.',
      `Project: ${payload.projectTitle} (${payload.genre}, ${payload.language})
Episode #${payload.episodeNumber ?? 1}: ${payload.episodeTitle ?? 'Untitled Episode'}
Synopsis: ${payload.episodeSynopsis || payload.logline}
Supported Clip Duration: ${clipSec}s
Story Bible: ${payload.storyBible || 'Standard realist drama.'}

Permanent Character Roster (MUST reference exact characterCodes in every scene):
${characterSheet}

Additional Direction: ${payload.userNotes || 'Create 4 to 6 cinematic drama scenes.'}`,
      {
        type: Type.OBJECT,
        properties: {
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sceneNumber: { type: Type.INTEGER },
                heading: { type: Type.STRING },
                sceneDescription: { type: Type.STRING },
                location: { type: Type.STRING },
                timeOfDay: { type: Type.STRING },
                charactersPresent: { type: Type.ARRAY, items: { type: Type.STRING } },
                characterCodes: { type: Type.ARRAY, items: { type: Type.STRING } },
                characterActions: { type: Type.STRING },
                facialExpressions: { type: Type.STRING },
                speakerId: { type: Type.STRING },
                cameraFraming: { type: Type.STRING },
                cameraMovement: { type: Type.STRING },
                lighting: { type: Type.STRING },
                visualPrompt: { type: Type.STRING },
                videoPrompt: { type: Type.STRING },
                cameraDirection: { type: Type.STRING },
                urduDialogue: { type: Type.STRING },
                voiceDirection: { type: Type.STRING },
                emotion: { type: Type.STRING },
                pronunciationNotes: { type: Type.STRING },
                soundEffects: { type: Type.STRING },
                durationSeconds: { type: Type.INTEGER },
                continuityNotes: { type: Type.STRING },
              },
              required: [
                'sceneNumber',
                'heading',
                'location',
                'timeOfDay',
                'charactersPresent',
                'characterCodes',
                'visualPrompt',
                'videoPrompt',
                'cameraDirection',
                'urduDialogue',
                'voiceDirection',
                'durationSeconds',
                'continuityNotes',
              ],
            },
          },
        },
        required: ['scenes'],
      }
    );
    const epNum = payload.episodeNumber ?? 1;
    const epPad = String(epNum).padStart(2, '0');
    const scenes = (Array.isArray(parsed.scenes) ? parsed.scenes : []).slice(0, 24).map((sc: Record<string, unknown>, i: number) => {
      const scNum = Number(sc.sceneNumber || i + 1);
      const scPad = String(scNum).padStart(2, '0');
      const dur = Number(sc.durationSeconds || clipSec);
      return {
        ...sc,
        episodeOrder: epNum,
        sceneOrder: scNum,
        clipOrder: 1,
        dramaOrder: (epNum - 1) * 100 + scNum,
        clipCount: Math.max(1, Math.ceil(dur / clipSec)),
        backgroundMusicEnabled: false,
        ...bindSceneCharacterReferences(sc, payload.characters),
        mediaFileName: `Episode_${epPad}_Scene_${scPad}_Clip_001.mp4`,
        clipStatus: 'pending',
      };
    });
    return {
      data: { scenes },
      summary: `Broke down ${scenes.length} scenes with character continuity codes & prompts using ${model} ($0.00 Free Tier).`,
    };
  }

  if (jobType === 'urdu_dialogue') {
    const parsed = await generateStructuredJson(
      model,
      'You are an acclaimed Urdu drama scriptwriter. Write natural, culturally authentic Urdu dialogue in Urdu Unicode script paired with exact speaker codes, emotion tags, and pronunciation/voice-acting direction. Never rename speakers or change a locked character voice profile, voice identity, speaking style, or delivery baseline; emotional variation must not change the character identity.',
      `Project: ${payload.projectTitle} (${payload.genre})
Episode #${payload.episodeNumber ?? 1}: ${payload.episodeTitle ?? 'Untitled'}
Synopsis: ${payload.episodeSynopsis || payload.logline}
Existing Script Draft:
${payload.existingUrduScript || 'None yet.'}

Registered Characters & Locked Voice Profiles:
${characterSheet}

Notes: ${payload.userNotes || 'Extract and prepare Urdu screenplay dialogue with speaker IDs and emotion cues.'}`,
      {
        type: Type.OBJECT,
        properties: {
          urduScript: { type: Type.STRING },
          voiceDirectionNotes: { type: Type.STRING },
        },
        required: ['urduScript', 'voiceDirectionNotes'],
      }
    );
    return {
      data: {
        urduScript: String(parsed.urduScript ?? ''),
        voiceDirectionNotes: String(parsed.voiceDirectionNotes ?? ''),
      },
      summary: `Prepared Urdu dialogue & voice direction script using ${model} ($0.00 Free Tier).`,
    };
  }

  // continuity_audit
  const parsed = await generateStructuredJson(
    model,
    'You are a meticulous script & character continuity supervisor. Treat locked registry records as immutable canon. Identify any missing character codes, unreferenced wardrobe continuity, age/face/hairstyle/hair-colour/body-build/identifying-trait mismatches, reference-ID changes, or voice profile inconsistencies. Do not normalize mismatches by changing the canonical character.',
    `Audit continuity for Episode #${payload.episodeNumber ?? 1} (${payload.episodeTitle ?? 'Untitled'}).
Characters:
${characterSheet}

Episode Synopsis: ${payload.episodeSynopsis || ''}
Urdu Script: ${payload.existingUrduScript || ''}
Notes: ${payload.userNotes || ''}`,
    {
      type: Type.OBJECT,
      properties: {
        continuityReport: { type: Type.STRING },
      },
      required: ['continuityReport'],
    }
  );
  return {
    data: {
      continuityReport: String(parsed.continuityReport ?? ''),
    },
    summary: `Completed continuity validation audit using ${model} ($0.00 Free Tier).`,
  };
}
