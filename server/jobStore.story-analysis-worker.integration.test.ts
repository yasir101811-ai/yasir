import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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

  console.log('Chunked Job System integration passed (ordered multi-call merge, failure release, and full-batch cancellation).');
} finally {
  globalThis.fetch = originalFetch;
  if (originalLocalUrl === undefined) delete process.env.LOCAL_LLM_BASE_URL;
  else process.env.LOCAL_LLM_BASE_URL = originalLocalUrl;
  process.chdir(originalCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
}
