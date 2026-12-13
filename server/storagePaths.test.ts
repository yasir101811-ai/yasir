import assert from 'node:assert/strict';
import path from 'node:path';
import { resolveDataDirectory } from './storagePaths.ts';

assert.equal(resolveDataDirectory(undefined, '/app'), path.resolve('/app', 'data'));
assert.equal(resolveDataDirectory('', '/app'), path.resolve('/app', 'data'));
assert.equal(resolveDataDirectory('/mnt/persistent/dastaan', '/app'), '/mnt/persistent/dastaan');
assert.throws(() => resolveDataDirectory('relative/data', '/app'), /must be an absolute path/);

console.log('Persistent storage path tests passed.');
