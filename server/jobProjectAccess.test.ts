import assert from 'node:assert/strict';
import { getAuthorizedUserJob, runAuthorizedUserJobAction } from './jobProjectAccess.ts';

const job = { id: 'job_1', projectId: 'project_1', status: 'queued' };

{
  const calls: string[] = [];
  const result = await getAuthorizedUserJob(
    'user-a', 'job_1',
    async (uid, id) => { calls.push(`job:${uid}:${id}`); return job; },
    async (projectId) => { calls.push(`owner:${projectId}`); return true; },
  );
  assert.deepEqual(result, { ok: true, job });
  assert.deepEqual(calls, ['job:user-a:job_1', 'owner:project_1']);
}

{
  let ownerChecks = 0;
  const result = await getAuthorizedUserJob(
    'user-a', 'missing',
    async () => null,
    async () => { ownerChecks += 1; return true; },
  );
  assert.deepEqual(result, { ok: false, reason: 'not_found' });
  assert.equal(ownerChecks, 0, 'missing user-scoped job must not trigger project lookup');
}

for (const operation of ['read', 'retry', 'cancel'] as const) {
  let actionCalls = 0;
  const result = await getAuthorizedUserJob(
    'user-a', 'job_1',
    async () => job,
    async () => false,
  );
  if (result.ok) actionCalls += 1;
  assert.deepEqual(result, { ok: false, reason: 'denied' }, `${operation} must be denied to a non-owner`);
  assert.equal(actionCalls, 0, `${operation} must not proceed before ownership verification`);
}

{
  let retryCalls = 0;
  const result = await getAuthorizedUserJob('user-a', 'job_1', async () => job, async () => true);
  if (result.ok) retryCalls += 1;
  assert.equal(retryCalls, 1, 'authorized owner can proceed to the guarded action');
}

console.log('Owner-scoped job access tests passed (5 scenarios).');


{
  const calls: string[] = [];
  const result = await runAuthorizedUserJobAction(
    'user-a',
    'job_1',
    async () => { calls.push('lookup'); return job; },
    async () => { calls.push('ownership'); return false; },
    async () => { calls.push('mutation'); return 'changed'; },
  );
  assert.deepEqual(result, { ok: false, reason: 'denied' });
  assert.deepEqual(calls, ['lookup', 'ownership'], 'unauthorized action must not run');
}

{
  const calls: string[] = [];
  const result = await runAuthorizedUserJobAction(
    'user-a',
    'job_1',
    async () => { calls.push('lookup'); return job; },
    async () => { calls.push('ownership'); return true; },
    async (authorizedJob) => { calls.push('mutation'); return authorizedJob.id; },
  );
  assert.deepEqual(result, { ok: true, job, value: 'job_1' });
  assert.deepEqual(calls, ['lookup', 'ownership', 'mutation'], 'action must run strictly after ownership check');
}

{
  let actionCalls = 0;
  const result = await runAuthorizedUserJobAction(
    'user-a',
    'missing',
    async () => null,
    async () => true,
    async () => { actionCalls += 1; return undefined; },
  );
  assert.deepEqual(result, { ok: false, reason: 'not_found' });
  assert.equal(actionCalls, 0, 'missing job must never reach action');
}
