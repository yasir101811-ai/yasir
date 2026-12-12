import assert from 'node:assert/strict';
import express, { type Request, type Response } from 'express';
import type { AddressInfo } from 'node:net';
import { createJobRouter } from './jobRoutes.ts';
import type { PersistedJob } from './jobStore.ts';

const job = {
  id: 'job_1', ownerId: 'user-a', projectId: 'project_1',
  jobType: 'story_outline', provider: 'test', model: 'local-llm',
  idempotencyKey: 'key', status: 'queued', attempts: 0, maxAttempts: 3,
  estimatedCostUsd: 0, payload: {
    projectTitle: 'Test', genre: 'Drama', language: 'Urdu', logline: '',
    storyBible: '', characters: [],
  }, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
} as PersistedJob;

async function withServer(
  ensureProjectOwner: (req: Request, res: Response, projectId: unknown) => Promise<boolean>,
  actions: { retry: () => Promise<PersistedJob>; cancel: () => Promise<PersistedJob> },
  run: (baseUrl: string) => Promise<void>,
  listJobs: (uid: string, projectId?: string) => Promise<PersistedJob[]> = async () => [job],
) {
  const app = express();
  app.use(express.json());
  app.use(createJobRouter({
    requireAuth: (req, _res, next) => { (req as Request & { uid?: string }).uid = 'user-a'; next(); },
    getUid: (req) => (req as Request & { uid?: string }).uid!,
    ensureProjectOwner,
    listUserJobs: listJobs,
    getUserJob: async (uid, id) => uid === job.ownerId && id === job.id ? job : null,
    retryUserJob: actions.retry,
    cancelUserJob: actions.cancel,
    getUserUsage: () => ({ used: 0 }),
  }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }
}

{
  let mutations = 0;
  await withServer(async (_req, res) => { res.status(403).json({ error: 'denied' }); return false; },
    { retry: async () => { mutations++; return job; }, cancel: async () => { mutations++; return job; } },
    async (base) => {
      const read = await fetch(base + '/job_1');
      assert.equal(read.status, 403);
      const retry = await fetch(base + '/job_1/retry', { method: 'POST' });
      assert.equal(retry.status, 403);
      const cancel = await fetch(base + '/job_1/cancel', { method: 'POST' });
      assert.equal(cancel.status, 403);
    });
  assert.equal(mutations, 0, 'unauthorized HTTP actions must not mutate job/quota state');
}

{
  let mutations = 0;
  await withServer(async (_req, res) => { res.status(503).json({ error: 'ownership unavailable' }); return false; },
    { retry: async () => { mutations++; return job; }, cancel: async () => { mutations++; return job; } },
    async (base) => {
      const retry = await fetch(base + '/job_1/retry', { method: 'POST' });
      assert.equal(retry.status, 503);
      const cancel = await fetch(base + '/job_1/cancel', { method: 'POST' });
      assert.equal(cancel.status, 503);
    });
  assert.equal(mutations, 0, 'Firestore outage must fail closed before mutation');
}

{
  const calls: string[] = [];
  await withServer(async () => true,
    { retry: async () => { calls.push('retry'); return job; }, cancel: async () => { calls.push('cancel'); return job; } },
    async (base) => {
      const read = await fetch(base + '/job_1');
      assert.equal(read.status, 200);
      const retry = await fetch(base + '/job_1/retry', { method: 'POST' });
      assert.equal(retry.status, 200);
      const cancel = await fetch(base + '/job_1/cancel', { method: 'POST' });
      assert.equal(cancel.status, 200);
      const missing = await fetch(base + '/missing');
      assert.equal(missing.status, 404);
    });
  assert.deepEqual(calls, ['retry', 'cancel']);
}


{
  let listCalls = 0;
  await withServer(async (_req, res) => { res.status(403).json({ error: 'project denied' }); return false; },
    { retry: async () => job, cancel: async () => job },
    async (base) => {
      const response = await fetch(base + '/?projectId=project_1');
      assert.equal(response.status, 403);
      assert.deepEqual(await response.json(), { error: 'project denied' });
    },
    async () => { listCalls++; return [job]; });
  assert.equal(listCalls, 0, 'project-filtered job listing must verify ownership before reading jobs');
}

{
  let ownershipChecks = 0;
  let listCalls = 0;
  const secondJob = { ...job, id: 'job_2', projectId: 'project_2' } as PersistedJob;
  await withServer(async (_req, res, projectId) => {
    ownershipChecks++;
    if (projectId === 'project_2') {
      res.status(503).json({ error: 'ownership unavailable' });
      return false;
    }
    return true;
  }, { retry: async () => job, cancel: async () => job },
  async (base) => {
    const response = await fetch(base + '/');
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'ownership unavailable' });
  }, async () => { listCalls++; return [job, secondJob]; });
  assert.equal(listCalls, 1);
  assert.equal(ownershipChecks, 2, 'unfiltered listing must verify each distinct project before returning any jobs');
}

{
  await withServer(async () => true, { retry: async () => job, cancel: async () => job },
    async (base) => {
      const badProject = await fetch(base + '/?projectId=bad%2Fid');
      assert.equal(badProject.status, 400);
      const badJob = await fetch(base + '/bad%2Fid');
      assert.equal(badJob.status, 400);
    });
}


{
  await withServer(async () => true,
    { retry: async () => job, cancel: async () => job },
    async (base) => {
      const response = await fetch(base + '/');
      assert.equal(response.status, 500, 'rejected async job-list reads must reach Express error handling');
    },
    async () => { throw new Error('simulated job store read failure'); });
}

console.log('Job HTTP route integration tests passed (7 scenarios; includes async storage failure forwarding).');
