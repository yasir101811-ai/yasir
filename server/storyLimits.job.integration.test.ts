import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const originalCwd = process.cwd();
const originalFetch = globalThis.fetch;
const originalLocalUrl = process.env.LOCAL_LLM_BASE_URL;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-story-limit-job-'));
process.chdir(tempDir);
process.env.LOCAL_LLM_BASE_URL = 'http://local-llm.test/v1';

let providerCalls = 0;
globalThis.fetch = (async () => {
  providerCalls += 1;
  throw new Error('Provider must not be called for a rejected oversized story.');
}) as typeof fetch;

try {
  const jobs = await import('./jobStore.ts');
  const quota = await import('./freeTierPolicy.ts');
  const ownerId = 'oversized-story-integration-user';
  const story = 'اصل کہانی کا آغاز۔\n\n' + 'Story continuity detail. '.repeat(8000);
  assert.ok(story.length > 180_000);

  await assert.rejects(
    jobs.enqueueJob({
      ownerId,
      projectId: 'oversized-story-project',
      jobType: 'full_story_analysis',
      model: 'local-llm',
      idempotencyKey: 'oversized-story-rejected',
      payload: {
        projectTitle: 'Oversized story safety test',
        genre: 'Drama',
        language: 'Urdu',
        logline: 'Long source safety test',
        storyBible: '',
        originalStory: story,
        characters: [],
      },
    }),
    /not queued/
  );

  await assert.rejects(
    jobs.enqueueJob({
      ownerId,
      projectId: 'oversized-episode-plan-project',
      jobType: 'episode_plan',
      model: 'local-llm',
      idempotencyKey: 'oversized-episode-plan-rejected',
      payload: {
        projectTitle: 'Oversized episode planning safety test',
        genre: 'Drama',
        language: 'Urdu',
        logline: 'Long source safety test',
        storyBible: '',
        originalStory: 'E'.repeat(100001),
        characters: [],
      },
    }),
    /not queued/
  );

  assert.equal((await jobs.listUserJobs(ownerId)).length, 0);
  assert.equal(quota.getUserUsage(ownerId).used, 0);
  assert.equal(quota.getUserUsage(ownerId).reserved, 0);
  assert.equal(providerCalls, 0);

  console.log('Over-180k analysis and over-100k episode-plan integration tests passed: rejected before persistence, quota reservation, or provider call.');
} finally {
  globalThis.fetch = originalFetch;
  if (originalLocalUrl === undefined) delete process.env.LOCAL_LLM_BASE_URL;
  else process.env.LOCAL_LLM_BASE_URL = originalLocalUrl;
  process.chdir(originalCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
}
