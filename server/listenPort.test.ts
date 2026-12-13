import assert from 'node:assert/strict';
import { DEFAULT_APP_PORT, resolveAppPort } from './listenPort.ts';

assert.equal(DEFAULT_APP_PORT, 3000);
assert.equal(resolveAppPort(undefined), 3000);
assert.equal(resolveAppPort(''), 3000);
assert.equal(resolveAppPort('8080'), 8080);
assert.equal(resolveAppPort('65535'), 65535);
for (const invalid of ['0', '-1', '65536', '3.5', 'abc', '3000x']) {
  assert.throws(() => resolveAppPort(invalid), /PORT must be an integer/);
}

console.log('Application listen port tests passed.');
