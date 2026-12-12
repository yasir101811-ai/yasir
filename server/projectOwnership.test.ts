import assert from 'node:assert/strict';
import { verifyProjectOwnership } from './projectOwnership.ts';

assert.deepEqual(await verifyProjectOwnership('user-a', 'project_1', async () => 'user-a'), { ok: true });
assert.deepEqual(await verifyProjectOwnership('user-a', 'project_1', async () => null), { ok: false, reason: 'not_found' });
assert.deepEqual(await verifyProjectOwnership('user-a', 'project_1', async () => 'user-b'), { ok: false, reason: 'not_owner' });
assert.deepEqual(await verifyProjectOwnership('user-a', '../private', async () => 'user-a'), { ok: false, reason: 'invalid' });
assert.deepEqual(await verifyProjectOwnership('user-a', 'project_1', async () => { throw new Error('Firestore unavailable'); }), { ok: false, reason: 'unavailable' });

console.log('Project ownership verification tests passed (5 cases).');
