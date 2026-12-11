import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const originalCwd = process.cwd();
const originalFetch = globalThis.fetch;
const originalLocalUrl = process.env.LOCAL_LLM_BASE_URL;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-job-retry-'));
process.chdir(tempDir);
process.env.LOCAL_LLM_BASE_URL = 'http://local-llm.test/v1';

const analysis = {
  storyBible: 'Verified story bible',
  storyAnalysis: {
    mainPlot: 'A short test plot',
    subplots: [],
    timeline: 'Chronological',
    unresolvedStorylines: [],
    events: [],
  },
  locations: [],
  extractedCharacters: [],
};

async function waitForTerminalJob(
  getUserJob: (ownerId: string, jobId: string) => Promise<any>,
  ownerId: string,
  jobId: string
): Promise<any> {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const job = await getUserJob(ownerId, jobId);
    if (job?.status === 'completed' || job?.status === 'failed') return job;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for the retry integration job to finish.');
}

try {
  const jobs = await import('./jobStore.ts');
  const quota = await import('./freeTierPolicy.ts');

  const payload = {
    projectTitle: 'Retry integration test',
    genre: 'Drama',
    language: 'Urdu',
    logline: 'A short test story.',
    storyBible: '',
    originalStory: 'A short test story with a beginning, middle and end.',
    characters: [],
  };

  // A transient 503 must commit attempt one, reserve a new slot, then complete
  // successfully on attempt two. This exercises the real persisted worker path.
  let firstScenarioCalls = 0;
  globalThis.fetch = (async () => {
    firstScenarioCalls += 1;
    if (firstScenarioCalls === 1) {
      return new Response(JSON.stringify({ error: 'temporary unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(analysis) } }],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const firstOwner = 'retry-integration-success';
  const first = await jobs.enqueueJob({
    ownerId: firstOwner,
    projectId: 'project-success',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'transient-retry-success',
    payload,
  });
  const completed = await waitForTerminalJob(jobs.getUserJob, firstOwner, first.job.id);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.attempts, 2);
  assert.deepEqual(completed.providerCalls?.map((call: { state: string }) => call.state), ['failed', 'succeeded']);
  assert.equal(completed.providerCalls?.length, 2);
  assert.equal(firstScenarioCalls, 2);
  assert.equal(quota.getUserUsage(firstOwner).used, 2);
  assert.equal(quota.getUserUsage(firstOwner).committed, 2);
  assert.equal(quota.getUserUsage(firstOwner).reserved, 0);

  // Fill all but one daily slot before enqueue. The first provider attempt uses
  // the final slot; a transient failure must not retry without another reservation.
  const secondOwner = 'retry-integration-exhausted';
  const limit = quota.getUserUsage(secondOwner).limit;
  for (let index = 0; index < limit - 1; index += 1) {
    const reservationId = 'prefill-' + index;
    quota.reserveUserQuota(secondOwner, reservationId);
    quota.commitUserQuota(secondOwner, reservationId);
  }

  let secondScenarioCalls = 0;
  globalThis.fetch = (async () => {
    secondScenarioCalls += 1;
    return new Response(JSON.stringify({ error: 'temporary unavailable' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const second = await jobs.enqueueJob({
    ownerId: secondOwner,
    projectId: 'project-exhausted',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'transient-retry-quota-exhausted',
    payload,
  });
  const failed = await waitForTerminalJob(jobs.getUserJob, secondOwner, second.job.id);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.attempts, 1);
  assert.deepEqual(failed.providerCalls?.map((call: { state: string }) => call.state), ['failed']);
  assert.match(failed.errorMessage || '', /automatic retry stopped: Daily Free Mode limit reached/i);
  assert.equal(secondScenarioCalls, 1);
  assert.equal(quota.getUserUsage(secondOwner).used, limit);
  assert.equal(quota.getUserUsage(secondOwner).reserved, 0);

  // Cancelling while the provider request is in flight must preserve the
  // cancelled job state while still settling the already-charged provider call.
  const cancelOwner = 'retry-integration-cancel-in-flight';
  let signalStarted!: () => void;
  let releaseProvider!: () => void;
  const providerStarted = new Promise<void>((resolve) => { signalStarted = resolve; });
  const providerGate = new Promise<void>((resolve) => { releaseProvider = resolve; });
  globalThis.fetch = (async () => {
    signalStarted();
    await providerGate;
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(analysis) } }],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const cancelPending = await jobs.enqueueJob({
    ownerId: cancelOwner,
    projectId: 'project-cancel',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'cancel-in-flight',
    payload,
  });
  await providerStarted;
  const cancelled = await jobs.cancelUserJob(cancelOwner, cancelPending.job.id);
  assert.equal(cancelled.status, 'cancelled');
  releaseProvider();

  let settledCancelled: any;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    settledCancelled = await jobs.getUserJob(cancelOwner, cancelPending.job.id);
    if (settledCancelled?.providerCalls?.[0]?.state === 'succeeded') break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.equal(settledCancelled.status, 'cancelled');
  assert.deepEqual(settledCancelled.providerCalls?.map((call: { state: string }) => call.state), ['succeeded']);
  assert.equal(quota.getUserUsage(cancelOwner).used, 1);
  assert.equal(quota.getUserUsage(cancelOwner).committed, 1);
  assert.equal(quota.getUserUsage(cancelOwner).reserved, 0);

  // Cancelling a queued job before its provider call starts must release
  // both the quota hold and the matching persisted provider-call ledger entry.
  const queuedCancelOwner = 'retry-integration-cancel-queued';
  let blockerStarted!: () => void;
  let releaseBlocker!: () => void;
  const blockerProviderStarted = new Promise<void>((resolve) => { blockerStarted = resolve; });
  const blockerProviderGate = new Promise<void>((resolve) => { releaseBlocker = resolve; });
  globalThis.fetch = (async () => {
    blockerStarted();
    await blockerProviderGate;
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(analysis) } }],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const blocker = await jobs.enqueueJob({
    ownerId: queuedCancelOwner,
    projectId: 'project-queued-cancel-blocker',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'queued-cancel-blocker',
    payload,
  });
  await blockerProviderStarted;
  const queued = await jobs.enqueueJob({
    ownerId: queuedCancelOwner,
    projectId: 'project-queued-cancel-target',
    jobType: 'full_story_analysis',
    model: 'local-llm',
    idempotencyKey: 'queued-cancel-target',
    payload,
  });
  // enqueueJob persists pending before the worker can pick it up; the
  // blocker keeps this second job unstarted throughout the cancellation check.
  assert.equal(queued.job.status, 'pending');
  const cancelledQueued = await jobs.cancelUserJob(queuedCancelOwner, queued.job.id);
  assert.equal(cancelledQueued.status, 'cancelled');
  assert.deepEqual(cancelledQueued.providerCalls?.map((call: { state: string }) => call.state), ['released']);
  // The blocker has already committed its call; cancelling the only
  // remaining unstarted job must leave no reserved quota behind.
  assert.equal(quota.getUserUsage(queuedCancelOwner).reserved, 0);
  releaseBlocker();
  const blockerCompleted = await waitForTerminalJob(jobs.getUserJob, queuedCancelOwner, blocker.job.id);
  assert.equal(blockerCompleted.status, 'completed');
  assert.equal(quota.getUserUsage(queuedCancelOwner).reserved, 0);
  assert.equal(quota.getUserUsage(queuedCancelOwner).used, 1);

  // Concurrent duplicate submissions with the same idempotency key must
  // return the original persisted job and must not reserve or call the provider twice.
  const duplicateOwner = 'retry-integration-idempotency';
  let duplicateStarted!: () => void;
  let releaseDuplicate!: () => void;
  const duplicateProviderStarted = new Promise<void>((resolve) => { duplicateStarted = resolve; });
  const duplicateProviderGate = new Promise<void>((resolve) => { releaseDuplicate = resolve; });
  let duplicateProviderCalls = 0;
  globalThis.fetch = (async () => {
    duplicateProviderCalls += 1;
    duplicateStarted();
    await duplicateProviderGate;
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(analysis) } }],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const duplicateInput = {
    ownerId: duplicateOwner,
    projectId: 'project-idempotency',
    jobType: 'full_story_analysis' as const,
    model: 'local-llm',
    idempotencyKey: 'same-request-key-123',
    payload,
  };
  const originalSubmission = await jobs.enqueueJob(duplicateInput);
  await duplicateProviderStarted;
  const duplicateSubmission = await jobs.enqueueJob(duplicateInput);
  assert.equal(originalSubmission.deduplicated, false);
  assert.equal(duplicateSubmission.deduplicated, true);
  assert.equal(duplicateSubmission.job.id, originalSubmission.job.id);
  assert.equal(quota.getUserUsage(duplicateOwner).used, 1);
  assert.equal(quota.getUserUsage(duplicateOwner).reserved, 0);
  assert.equal(duplicateProviderCalls, 1);
  releaseDuplicate();
  const deduplicatedCompleted = await waitForTerminalJob(
    jobs.getUserJob, duplicateOwner, originalSubmission.job.id
  );
  assert.equal(deduplicatedCompleted.status, 'completed');
  assert.equal(deduplicatedCompleted.attempts, 1);
  assert.equal(duplicateProviderCalls, 1);
  assert.equal(quota.getUserUsage(duplicateOwner).committed, 1);

  console.log('Job retry integration tests passed (retry quota, exhausted quota, and cancellation settlement).');
} finally {
  globalThis.fetch = originalFetch;
  if (originalLocalUrl === undefined) delete process.env.LOCAL_LLM_BASE_URL;
  else process.env.LOCAL_LLM_BASE_URL = originalLocalUrl;
  process.chdir(originalCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
}
