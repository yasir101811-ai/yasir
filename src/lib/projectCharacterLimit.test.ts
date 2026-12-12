import assert from 'node:assert/strict';
import {
  getProjectCharacterCountAfterAdd,
  MAX_PROJECT_CHARACTERS,
} from './projectCharacterLimit.ts';

assert.equal(MAX_PROJECT_CHARACTERS, 500);

// Exact limit is accepted; the first value above it is rejected.
assert.equal(getProjectCharacterCountAfterAdd(499, 499, 1), 500);
assert.throws(
  () => getProjectCharacterCountAfterAdd(500, 500, 1),
  /at most 500 characters.*No analysis changes were saved/
);

// Never trust an under-counted persisted counter over the loaded roster.
assert.equal(getProjectCharacterCountAfterAdd(10, 499, 1), 500);
assert.throws(
  () => getProjectCharacterCountAfterAdd(10, 500, 1),
  /at most 500 characters/
);

// A stale higher counter must also be respected.
assert.throws(
  () => getProjectCharacterCountAfterAdd(500, 2, 1),
  /at most 500 characters/
);

// Invalid counts fail closed instead of writing an unsafe total.
assert.throws(() => getProjectCharacterCountAfterAdd(Infinity, 0, 0), /at most 500 characters/);
assert.throws(() => getProjectCharacterCountAfterAdd(0, -1, 0), /existing project character count is invalid/);
assert.throws(() => getProjectCharacterCountAfterAdd(0, 0, -1), /number of new characters is invalid/);

console.log('Project-wide character limit tests passed (500 boundary, stale counters, and invalid values).');
