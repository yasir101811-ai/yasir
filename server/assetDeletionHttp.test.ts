import assert from 'node:assert/strict';
import { getAssetDeletionHttpStatus } from './assetDeletionHttp.ts';

assert.equal(getAssetDeletionHttpStatus(new Error('Asset ownership metadata does not authorize deletion.')), 403);
assert.equal(getAssetDeletionHttpStatus(new Error('Asset metadata is missing; refusing unsafe cleanup.')), 409);
assert.equal(getAssetDeletionHttpStatus(new Error('Invalid asset ownership or identifier.')), 400);
assert.equal(getAssetDeletionHttpStatus(new Error('Asset binary must be a regular file.')), 400);
assert.equal(getAssetDeletionHttpStatus('unexpected failure'), 400);
console.log('Asset deletion HTTP status mapping tests passed.');
