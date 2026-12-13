import assert from 'node:assert/strict';
import express, { type Request, type Response } from 'express';
import type { AddressInfo } from 'node:net';
import { createProjectExportAuthorizationMiddleware } from './projectExportAccess.ts';

async function withServer(
  ensureProjectOwner: (req: Request, res: Response, projectId: unknown) => Promise<boolean>,
  run: (baseUrl: string, exportCalls: () => number) => Promise<void>,
) {
  const app = express();
  app.use(express.json());
  let exports = 0;
  app.post('/api/exports/zip',
    (req, _res, next) => { (req as Request & { uid?: string }).uid = 'user-a'; next(); },
    createProjectExportAuthorizationMiddleware(ensureProjectOwner),
    (_req, res) => { exports++; res.status(200).json({ exported: true }); },
  );
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${address.port}`, () => exports);
  } finally {
    if (server.listening) {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => error ? reject(error) : resolve()));
    }
  }
}

const body = JSON.stringify({ project: { id: 'project_1', title: 'Private drama' } });
const post = (base: string, payload = body) => fetch(base + '/api/exports/zip', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: payload,
});

{
  await withServer(async (_req, res) => {
    res.status(403).json({ error: 'Project not found or access denied.' });
    return false;
  }, async (base, exportCalls) => {
    const response = await post(base);
    assert.equal(response.status, 403);
    assert.equal(exportCalls(), 0, 'denied requests must never reach ZIP generation');
  });
}

{
  await withServer(async (_req, res) => {
    res.status(503).json({ error: 'Project ownership could not be verified. Please retry.' });
    return false;
  }, async (base, exportCalls) => {
    const response = await post(base);
    assert.equal(response.status, 503);
    assert.equal(exportCalls(), 0, 'Firestore outages must fail closed before ZIP generation');
  });
}

{
  await withServer(async () => { throw new Error('Firestore unavailable'); },
    async (base, exportCalls) => {
      const response = await post(base);
      assert.equal(response.status, 503);
      assert.equal(exportCalls(), 0, 'unexpected ownership errors must fail closed');
    });
}

{
  let checkedProjectId: unknown;
  await withServer(async (_req, _res, projectId) => {
    checkedProjectId = projectId;
    return true;
  }, async (base, exportCalls) => {
    const response = await post(base);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { exported: true });
    assert.equal(exportCalls(), 1);
    assert.equal(checkedProjectId, 'project_1');
  });
}

{
  let ownershipChecks = 0;
  await withServer(async () => { ownershipChecks++; return true; },
    async (base, exportCalls) => {
      const response = await post(base, JSON.stringify({ project: { id: '../other' } }));
      assert.equal(response.status, 400);
      assert.equal(ownershipChecks, 0);
      assert.equal(exportCalls(), 0);
    });
}

console.log('Project ZIP export HTTP authorization tests passed (5 scenarios: denied, ownership outage, thrown lookup, authorized export, invalid project ID).');
