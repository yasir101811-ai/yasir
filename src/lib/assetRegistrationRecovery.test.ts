import assert from 'node:assert/strict';
import { isEquivalentRegisteredAsset } from './assetRegistrationRecovery.ts';

const expected = {
  id: 'story_123',
  projectId: 'proj_123',
  ownerId: 'user_123',
  kind: 'story_source',
  fileName: 'story.txt',
  mimeType: 'text/plain',
  byteSize: 120,
  sha256: 'a'.repeat(64),
  rightsAuthorized: true,
  archived: false,
  sourceType: 'ai_generated' as const,
};

assert.equal(isEquivalentRegisteredAsset({ ...expected, createdAt: 'server timestamp' }, expected), true);
assert.equal(isEquivalentRegisteredAsset({ ...expected, createdAt: 'different retry timestamp' }, expected), true);
assert.equal(isEquivalentRegisteredAsset({ ...expected, sha256: 'b'.repeat(64) }, expected), false);
assert.equal(isEquivalentRegisteredAsset({ ...expected, ownerId: 'other-user' }, expected), false);
assert.equal(isEquivalentRegisteredAsset({ ...expected, byteSize: 121 }, expected), false);
assert.equal(isEquivalentRegisteredAsset({ ...expected, rightsAuthorized: false }, expected), false);
assert.equal(isEquivalentRegisteredAsset({ ...expected, sourceType: 'manual_upload' }, expected), false);
assert.equal(isEquivalentRegisteredAsset({ ...expected, sourceType: 'sample_demo' }, expected), false);
assert.equal(isEquivalentRegisteredAsset({ ...expected, sourceType: 'ai_generated' }, expected), true);
const legacyExpected = { ...expected, sourceType: undefined };
assert.equal(isEquivalentRegisteredAsset({ ...legacyExpected }, legacyExpected), true);
assert.equal(isEquivalentRegisteredAsset({ ...expected, sourceType: 'ai_generated' }, legacyExpected), false);
assert.equal(isEquivalentRegisteredAsset(null, expected), false);
assert.equal(isEquivalentRegisteredAsset([], expected), false);
assert.equal(isEquivalentRegisteredAsset('not-an-object', expected), false);

console.log('Asset registration recovery tests passed.');
