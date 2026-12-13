import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { reconstructStoryFromChunks } from './storyChunking.ts';

const originalCwd = process.cwd();
const originalFetch = globalThis.fetch;
const originalLocalUrl = process.env.LOCAL_LLM_BASE_URL;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-story-chunks-'));
process.chdir(tempDir);
process.env.LOCAL_LLM_BASE_URL = 'http://local-llm.test/v1';

async function waitForTerminalJob(getUserJob: (ownerId: string, jobId: string) => Promise<any>, ownerId: string, jobId: string): Promise<any> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const job = await getUserJob(ownerId, jobId);
    if (job?.status === 'completed' || job?.status === 'failed') return job;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('Timed out waiting for chunked story analysis.');
}

const payload = (story: string) => ({
  projectTitle: 'Chunk integration test',
  genre: 'Drama',
  language: 'Urdu',
  logline: '',
  storyBible: '',
  originalStory: story,
  characters: [],
});
const providerResult = (index: number) => ({
  storyBible: `Story Bible section ${index + 1}`,
  storyAnalysis: {
    mainPlot: `Plot section ${index + 1}`,
    subplots: [],
    timeline: `Timeline section ${index + 1}`,
    unresolvedStorylines: [],
    events: [{
      order: 1,
      title: `Event ${index + 1}`,
      summary: `Event summary ${index + 1}`,
      locationName: 'Home',
      charactersInvolved: [],
      timeMarker: `Part ${index + 1}`,
    }],
  },
  locations: [],
  extractedCharacters: [],
});
const response = (value: unknown) => new Response(JSON.stringify({
  choices: [{ message: { content: JSON.stringify(value) } }],
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

try {
  const jobs = await import('./jobStore.ts');
  const quota = await import('./freeTierPolicy.ts');

  // The editor's exact 180k source ceiling now traverses the real JobStore
  // enqueue/worker/quota/merge path using a deterministic local mock provider.
  const maximumStory = 'کہانی '.repeat(30000);
  assert.equal(maximumStory.length, 180000);
  let maximumCalls = 0;
  globalThis.fetch = (async () => response(providerResult(maximumCalls++))) as typeof fetch;
  const maximumOwner = 'story-chunks-180k';
  const maximumSubmission = await jobs.enqueueJob({
    ownerId: maximumOwner,
    projectId: 'project-chunks-180k',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'chunk-worker-180k',
    payload: payload(maximumStory),
  });
  const maximumPlan = maximumSubmission.job.storyAnalysisPlan;
  assert.ok(maximumPlan);
  assert.ok(maximumPlan.chunks.length > 1 && maximumPlan.chunks.length <= 16);
  assert.equal(reconstructStoryFromChunks(maximumPlan.chunks), maximumStory);
  const maximumCompleted = await waitForTerminalJob(jobs.getUserJob, maximumOwner, maximumSubmission.job.id);
  assert.equal(maximumCompleted.status, 'completed');
  assert.equal(maximumCalls, maximumPlan.chunks.length);
  assert.deepEqual(
    maximumCompleted.providerCalls?.map((call: { state: string }) => call.state),
    maximumPlan.chunks.map(() => 'succeeded'),
  );
  assert.equal(quota.getUserUsage(maximumOwner).used, maximumPlan.chunks.length);
  assert.equal(quota.getUserUsage(maximumOwner).reserved, 0);

  // A 30k source is split into two provider calls, each saved in order and merged.
  let successCalls = 0;
  globalThis.fetch = (async () => response(providerResult(successCalls++))) as typeof fetch;
  const successOwner = 'story-chunks-success';
  const success = await jobs.enqueueJob({
    ownerId: successOwner,
    projectId: 'project-chunks-success',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'chunk-worker-success',
    payload: payload('A'.repeat(30000)),
  });
  assert.equal(success.job.storyAnalysisPlan?.chunks.length, 2);
  assert.equal(success.job.providerCalls?.length, 2);
  const completed = await waitForTerminalJob(jobs.getUserJob, successOwner, success.job.id);
  assert.equal(completed.status, 'completed');
  assert.equal(successCalls, 2);
  assert.deepEqual(completed.providerCalls?.map((call: { state: string }) => call.state), ['succeeded', 'succeeded']);
  assert.deepEqual(
    (completed.result?.storyAnalysis as { events: Array<{ title: string; order: number }> }).events.map((event) => [event.order, event.title]),
    [[1, 'Event 1'], [2, 'Event 2']],
  );
  assert.equal(quota.getUserUsage(successOwner).used, 2);
  assert.equal(quota.getUserUsage(successOwner).reserved, 0);

  // Simulate a process stopping after every chunk result is durably saved but
  // before the parent job's merged result is written. Startup must merge from
  // the persisted execution ledger without calling the provider again.
  const jobsFile = path.join(tempDir, 'data', 'jobs.json');
  const persistedJobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
  const persistedSuccess = persistedJobs.find((item: { id: string }) => item.id === success.job.id);
  assert.ok(persistedSuccess);
  persistedSuccess.status = 'processing';
  delete persistedSuccess.result;
  delete persistedSuccess.resultSummary;
  fs.writeFileSync(jobsFile, JSON.stringify(persistedJobs), 'utf8');
  await jobs.resumePendingJobs();
  const recoveredCompleted = await jobs.getUserJob(successOwner, success.job.id);
  assert.equal(recoveredCompleted?.status, 'completed');
  assert.equal(successCalls, 2, 'startup merge recovery must not repeat completed provider calls');
  assert.deepEqual(
    (recoveredCompleted?.result?.storyAnalysis as { events: Array<{ title: string; order: number }> }).events.map((event) => [event.order, event.title]),
    [[1, 'Event 1'], [2, 'Event 2']],
  );

  // Simulate a process restart after chunk one was durably saved but before
  // chunk two started. Restore the job and quota files to that exact prefix,
  // then ask JobStore startup recovery to continue only the reserved suffix.
  const partialExecution = JSON.parse(JSON.stringify(persistedSuccess.storyAnalysisExecution));
  partialExecution.status = 'ready';
  partialExecution.attempts = partialExecution.attempts.map((attempt: { index: number; reservationId: string; state: string; result?: unknown }) =>
    attempt.index === 0
      ? { ...attempt, state: 'succeeded', result: persistedSuccess.storyAnalysisExecution.attempts[0].result }
      : { index: attempt.index, reservationId: attempt.reservationId, state: 'reserved' },
  );
  persistedSuccess.status = 'processing';
  persistedSuccess.storyAnalysisExecution = partialExecution;
  persistedSuccess.providerCalls = partialExecution.attempts.map((attempt: { reservationId: string; state: string }) => ({
    reservationId: attempt.reservationId,
    state: attempt.state,
  }));
  delete persistedSuccess.result;
  delete persistedSuccess.resultSummary;
  fs.writeFileSync(jobsFile, JSON.stringify(persistedJobs), 'utf8');
  const usageFile = path.join(tempDir, 'data', 'usage.json');
  const persistedUsage = JSON.parse(fs.readFileSync(usageFile, 'utf8'));
  const successDay = persistedUsage[successOwner].days[persistedUsage[successOwner].date];
  successDay.used = 1;
  successDay.reservations[partialExecution.attempts[0].reservationId] = 'committed';
  successDay.reservations[partialExecution.attempts[1].reservationId] = 'reserved';
  fs.writeFileSync(usageFile, JSON.stringify(persistedUsage), 'utf8');
  let resumedCalls = 0;
  globalThis.fetch = (async () => {
    resumedCalls += 1;
    return response(providerResult(1));
  }) as typeof fetch;
  await jobs.resumePendingJobs();
  const prefixRecovered = await waitForTerminalJob(jobs.getUserJob, successOwner, success.job.id);
  assert.equal(prefixRecovered.status, 'completed');
  assert.equal(resumedCalls, 1, 'restart must call only the unsaved suffix chunk');
  assert.deepEqual(prefixRecovered.providerCalls?.map((call: { state: string }) => call.state), ['succeeded', 'succeeded']);
  assert.equal(quota.getUserUsage(successOwner).used, 2);
  assert.equal(quota.getUserUsage(successOwner).reserved, 0);

  // Failure on chunk two must stop the worker and release every later chunk.
  let failureCalls = 0;
  globalThis.fetch = (async () => {
    failureCalls += 1;
    if (failureCalls === 2) {
      return new Response(JSON.stringify({ error: 'temporary unavailable' }), {
        status: 503, headers: { 'Content-Type': 'application/json' },
      });
    }
    return response(providerResult(failureCalls - 1));
  }) as typeof fetch;
  const failureOwner = 'story-chunks-failure';
  const failedSubmission = await jobs.enqueueJob({
    ownerId: failureOwner,
    projectId: 'project-chunks-failure',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'chunk-worker-failure',
    payload: payload('B'.repeat(50000)),
  });
  assert.equal(failedSubmission.job.storyAnalysisPlan?.chunks.length, 3);
  const failed = await waitForTerminalJob(jobs.getUserJob, failureOwner, failedSubmission.job.id);
  assert.equal(failed.status, 'failed');
  assert.equal(failureCalls, 2);
  assert.deepEqual(failed.providerCalls?.map((call: { state: string }) => call.state), ['succeeded', 'failed', 'released']);
  assert.equal(quota.getUserUsage(failureOwner).reserved, 0);
  assert.equal(quota.getUserUsage(failureOwner).used, 2);

  // Cancelling a queued multi-chunk job releases the entire reservation batch.
  let blockerStarted!: () => void;
  let releaseBlocker!: () => void;
  const blockerStartedPromise = new Promise<void>((resolve) => { blockerStarted = resolve; });
  const blockerGate = new Promise<void>((resolve) => { releaseBlocker = resolve; });
  globalThis.fetch = (async () => {
    blockerStarted();
    await blockerGate;
    return response({ storyBibleAddition: 'ok', synopsis: 'ok' });
  }) as typeof fetch;
  const cancelOwner = 'story-chunks-cancel';
  const blocker = await jobs.enqueueJob({
    ownerId: cancelOwner,
    projectId: 'project-chunk-blocker',
    jobType: 'story_outline',
    model: 'local-llm',
    idempotencyKey: 'chunk-blocker',
    payload: payload('A short blocker story.'),
  });
  await blockerStartedPromise;
  const queued = await jobs.enqueueJob({
    ownerId: cancelOwner,
    projectId: 'project-chunk-queued',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'chunk-queued-cancel',
    payload: payload('C'.repeat(50000)),
  });
  assert.equal(queued.job.status, 'pending');
  const cancelled = await jobs.cancelUserJob(cancelOwner, queued.job.id);
  assert.deepEqual(cancelled.providerCalls?.map((call: { state: string }) => call.state), ['released', 'released', 'released']);
  assert.equal(quota.getUserUsage(cancelOwner).reserved, 0);
  releaseBlocker();
  const blockerDone = await waitForTerminalJob(jobs.getUserJob, cancelOwner, blocker.job.id);
  assert.equal(blockerDone.status, 'completed');

  // Cancelling while a provider call is in flight must not start later chunks
  // or refund the already committed provider attempt.
  let inFlightStarted!: () => void;
  let releaseInFlight!: () => void;
  const inFlightStartedPromise = new Promise<void>((resolve) => { inFlightStarted = resolve; });
  const inFlightGate = new Promise<void>((resolve) => { releaseInFlight = resolve; });
  let inFlightCalls = 0;
  globalThis.fetch = (async () => {
    inFlightCalls += 1;
    inFlightStarted();
    await inFlightGate;
    return response(providerResult(0));
  }) as typeof fetch;
  const inFlightOwner = 'story-chunks-inflight-cancel';
  const inFlightSubmission = await jobs.enqueueJob({
    ownerId: inFlightOwner,
    projectId: 'project-chunk-inflight-cancel',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'chunk-inflight-cancel',
    payload: payload('D'.repeat(50000)),
  });
  await inFlightStartedPromise;
  const inFlightCancelled = await jobs.cancelUserJob(inFlightOwner, inFlightSubmission.job.id);
  assert.equal(inFlightCancelled.status, 'cancelled');
  releaseInFlight();
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const current = await jobs.getUserJob(inFlightOwner, inFlightSubmission.job.id);
    if (current?.storyAnalysisExecution?.status === 'interrupted') break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const interrupted = await jobs.getUserJob(inFlightOwner, inFlightSubmission.job.id);
  assert.equal(interrupted?.status, 'cancelled');
  assert.equal(interrupted?.storyAnalysisExecution?.status, 'interrupted');
  assert.equal(inFlightCalls, 1, 'no later chunk may start after cancellation');
  assert.deepEqual(interrupted?.providerCalls?.map((call: { state: string }) => call.state), ['failed', 'released', 'released']);
  assert.equal(quota.getUserUsage(inFlightOwner).reserved, 0);
  assert.equal(quota.getUserUsage(inFlightOwner).used, 1, 'in-flight committed provider quota remains charged');

  console.log('Chunked Job System integration passed (ordered merge, failure release, queued/in-flight cancellation, and conservative quota settlement).');
} finally {
  globalThis.fetch = originalFetch;
  if (originalLocalUrl === undefined) delete process.env.LOCAL_LLM_BASE_URL;
  else process.env.LOCAL_LLM_BASE_URL = originalLocalUrl;
  process.chdir(originalCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
}
