import assert from 'node:assert/strict';
import { validateCharacterExportReferences } from './characterExportIntegrity.ts';

const verified: Array<{ assetId: unknown; hash: unknown; label: string }> = [];
const verify = (assetId: unknown, hash: unknown, label: string) => {
  if (assetId === undefined || assetId === null || assetId === '') return;
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) {
    throw new Error(`${label} has no valid SHA-256 identity checksum`);
  }
  verified.push({ assetId, hash, label });
};

validateCharacterExportReferences(
  [{ name: 'Yasir', referenceAssetId: 'yasir-main', referenceAssetHash: 'a'.repeat(64), additionalRefAssetIds: ['yasir-side'], additionalRefAssetHashes: { 'yasir-side': 'b'.repeat(64) } }],
  [{ episodeNumber: 1, scenes: [{ sceneNumber: 2, characterReferenceBindings: [{ permanentCharacterCode: 'CHAR-001', referenceAssetId: 'yasir-main', referenceAssetHash: 'a'.repeat(64), additionalRefAssetIds: ['yasir-side'], additionalRefAssetHashes: { 'yasir-side': 'b'.repeat(64) } }] }] }],
  verify,
);
assert.equal(verified.length, 4);
assert.ok(verified.some((entry) => entry.label.includes('Episode 1 scene 2 character CHAR-001')));

assert.throws(
  () => validateCharacterExportReferences([{ name: 'Yasir', additionalRefAssetIds: 'not-an-array' }], [], verify),
  /invalid additional reference list/,
);
assert.throws(
  () => validateCharacterExportReferences([], [{ episodeNumber: 1, scenes: [{ sceneNumber: 1, characterReferenceBindings: {} }] }], verify),
  /malformed character identity bindings/,
);
assert.throws(
  () => validateCharacterExportReferences([], [{ episodeNumber: 1, scenes: [{ sceneNumber: 1, characterReferenceBindings: [{ permanentCharacterCode: '', additionalRefAssetIds: [] }] }] }], verify),
  /malformed character identity binding/,
);
assert.throws(
  () => validateCharacterExportReferences(null, [], verify),
  /character registry is malformed/,
);
assert.throws(
  () => validateCharacterExportReferences([], null, verify),
  /episode list is malformed/,
);
assert.throws(
  () => validateCharacterExportReferences([{ name: 'Yasir', referenceAssetId: 'yasir-main' }], [], verify),
  /Yasir primary portrait has no valid SHA-256/,
);
assert.throws(
  () => validateCharacterExportReferences([{ name: 'Yasir', additionalRefAssetIds: ['yasir-side'], additionalRefAssetHashes: {} }], [], verify),
  /Yasir additional portrait has no valid SHA-256/,
);
assert.throws(
  () => validateCharacterExportReferences([], [{ episodeNumber: 2, scenes: [{ sceneNumber: 3, characterReferenceBindings: [{ permanentCharacterCode: 'CHAR-001', referenceAssetId: 'yasir-main', additionalRefAssetIds: [] }] }] }], verify),
  /Episode 2 scene 3 character CHAR-001 primary portrait has no valid SHA-256/,
);

assert.throws(
  () => validateCharacterExportReferences([{ name: 'Yasir', additionalRefAssetIds: [], additionalRefAssetHashes: null }], [], verify),
  /Yasir has an invalid additional reference hash map/,
);
assert.throws(
  () => validateCharacterExportReferences([{ name: 'Yasir', additionalRefAssetIds: [], additionalRefAssetHashes: [] }], [], verify),
  /Yasir has an invalid additional reference hash map/,
);
assert.throws(
  () => validateCharacterExportReferences([{ name: 'Yasir', additionalRefAssetIds: ['yasir-side'], additionalRefAssetHashes: { 'other-person': 'b'.repeat(64) } }], [], verify),
  /Yasir has an unexpected additional reference hash/,
);
assert.throws(
  () => validateCharacterExportReferences([], [{ episodeNumber: 1, scenes: [{ sceneNumber: 1, characterReferenceBindings: [{ permanentCharacterCode: 'CHAR-001', additionalRefAssetIds: [], additionalRefAssetHashes: null }] }] }], verify),
  /Episode 1 scene 1 character CHAR-001 has an invalid additional reference hash map/,
);
