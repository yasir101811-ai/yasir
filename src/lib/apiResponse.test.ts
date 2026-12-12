import assert from 'node:assert/strict';
import { parseJsonResponse } from './apiResponse.ts';

const success = await parseJsonResponse<{ ok: boolean }>(
  new Response(JSON.stringify({ ok: true }), { status: 200 })
);
assert.deepEqual(success, { ok: true });

await assert.rejects(
  parseJsonResponse(new Response(JSON.stringify({ error: 'Not allowed' }), { status: 403 })),
  /Not allowed/
);
await assert.rejects(
  parseJsonResponse(new Response('<html>proxy error</html>', { status: 502 })),
  /Request failed with status 502/
);
await assert.rejects(
  parseJsonResponse(new Response('not json', { status: 200 })),
  /invalid JSON response/
);
await assert.rejects(
  parseJsonResponse(new Response('', { status: 200 })),
  /invalid JSON response/
);

console.log('API response parsing tests passed (JSON success, API errors, non-JSON HTTP errors, malformed and empty success bodies).');
