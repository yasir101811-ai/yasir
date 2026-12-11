import assert from 'node:assert/strict';
import { bindSceneCharacterReferences } from './characterReferenceBindings.ts';

const roster = [
  {
    permanentCharacterCode: 'CHAR-001',
    name: 'Yasir',
    referenceAssetId: 'ref_yasir',
    referenceAssetHash: 'a'.repeat(64),
    additionalRefAssetIds: ['ref_yasir_side'],
    additionalRefAssetHashes: { ref_yasir_side: 'c'.repeat(64) },
    continuityLocked: true,
  },
  {
    permanentCharacterCode: 'CHAR-002',
    name: 'Ali',
    referenceAssetId: 'ref_ali',
    referenceAssetHash: 'b'.repeat(64),
    additionalRefAssetIds: [],
    continuityLocked: true,
  },
];

const scene = bindSceneCharacterReferences(
  { sceneNumber: 1, characterCodes: ['char-001', 'CHAR-002', 'CHAR-001'] },
  roster,
);
assert.equal(scene.characterReferenceBindings.length, 2);
assert.deepEqual(scene.characterReferenceBindings[0], {
  permanentCharacterCode: 'CHAR-001',
  characterName: 'Yasir',
  referenceAssetId: 'ref_yasir',
  referenceAssetHash: 'a'.repeat(64),
  additionalRefAssetIds: ['ref_yasir_side'],
  additionalRefAssetHashes: { ref_yasir_side: 'c'.repeat(64) },
  identityLocked: true,
});
assert.deepEqual(scene.continuityWarnings, []);

const unlocked = bindSceneCharacterReferences(
  { characterCodes: ['CHAR-002'] },
  [{ ...roster[1], continuityLocked: false }],
);
assert.equal(unlocked.characterReferenceBindings[0].identityLocked, false);
assert.ok(unlocked.continuityWarnings.some((warning) => /not continuity-locked/i.test(warning)),
  'an unlocked character must produce a visible continuity warning');

const laterEpisodeScene = bindSceneCharacterReferences(
  { sceneNumber: 1, characterCodes: ['CHAR-001'] },
  roster,
);
assert.equal(laterEpisodeScene.characterReferenceBindings[0].referenceAssetId, 'ref_yasir');
assert.equal(laterEpisodeScene.characterReferenceBindings[0].characterName, 'Yasir');
assert.equal(laterEpisodeScene.characterReferenceBindings[0].identityLocked, true,
  'the same permanent character identity must bind consistently in a later episode');
const snapshotHash = scene.characterReferenceBindings[0].referenceAssetHash;
const snapshotExtraIds = [...scene.characterReferenceBindings[0].additionalRefAssetIds];
const snapshotExtraHash = scene.characterReferenceBindings[0].additionalRefAssetHashes?.ref_yasir_side;
roster[0].referenceAssetHash = 'd'.repeat(64);
Object.assign(roster[0], {
  additionalRefAssetIds: ['ref_yasir_new'],
  additionalRefAssetHashes: { ref_yasir_side: 'e'.repeat(64) },
});
assert.equal(scene.characterReferenceBindings[0].referenceAssetHash, snapshotHash,
  'persisted scene primary reference hash must not follow later roster edits');
assert.deepEqual(scene.characterReferenceBindings[0].additionalRefAssetIds, snapshotExtraIds,
  'persisted scene additional references must not follow later roster edits');
assert.equal(scene.characterReferenceBindings[0].additionalRefAssetHashes?.ref_yasir_side, snapshotExtraHash,
  'persisted scene additional reference hashes must be copied into the scene snapshot');

// Restore the shared roster fixture after the snapshot-mutation assertions.
Object.assign(roster[0], {
  referenceAssetHash: 'a'.repeat(64),
  additionalRefAssetIds: ['ref_yasir_side'],
  additionalRefAssetHashes: { ref_yasir_side: 'c'.repeat(64) },
});

const missing = bindSceneCharacterReferences(
  { sceneNumber: 2, characterCodes: ['CHAR-001', 'UNKNOWN'] },
  [{ ...roster[0], referenceAssetId: undefined, referenceAssetHash: undefined, additionalRefAssetIds: [], additionalRefAssetHashes: {} }],
);
assert.equal(missing.characterReferenceBindings.length, 1);
assert.equal(missing.characterReferenceBindings[0].characterName, 'Yasir');
assert.equal(missing.continuityWarnings.length, 2);
assert.match(missing.continuityWarnings[0], /no primary reference photo/i);
assert.match(missing.continuityWarnings[1], /No registered character/i);

assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001'] },
    [{ ...roster[0], additionalRefAssetIds: ['ref_yasir_new'], additionalRefAssetHashes: { ref_yasir_new: 'e'.repeat(64) } }, { ...roster[1], permanentCharacterCode: 'char-001' }],
  ),
  /duplicate permanent code/i,
);

assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001'] },
    [{ ...roster[0], referenceAssetHash: 'not-a-sha256' }],
  ),
  /invalid primary reference SHA-256/i,
);
assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001'] },
    [{ ...roster[0], referenceAssetHash: 'd'.repeat(64), referenceAssetId: undefined }],
  ),
  /hash without an asset ID/i,
);
assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001'] },
    [{ ...roster[0], additionalRefAssetIds: ['ref_yasir_side', 'ref_yasir_side'] }],
  ),
  /invalid or duplicate additional reference asset IDs/i,
);
assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001'] },
    [{ ...roster[0], additionalRefAssetHashes: { unregistered: 'c'.repeat(64) } }],
  ),
  /invalid or unregistered additional reference hash/i,
);
assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001', 42] } as unknown as { characterCodes: string[] },
    roster,
  ),
  /only non-empty strings/i,
);


assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001', 'CHAR-002'] },
    [roster[0], { ...roster[1], referenceAssetId: roster[0].referenceAssetId }],
  ),
  /assigned to more than one character/i,
);
assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001'] },
    [{ ...roster[0], additionalRefAssetIds: null as unknown as string[] }],
  ),
  /invalid additional reference asset IDs/i,
);


assert.throws(
  () => bindSceneCharacterReferences(
    null as unknown as Record<string, unknown>,
    roster,
  ),
  /Scene data must be an object/i,
);


const unverifiedReferences = bindSceneCharacterReferences(
  { characterCodes: ['CHAR-001'] },
  [{
    ...roster[0],
    referenceAssetHash: undefined,
    additionalRefAssetHashes: {},
  }],
);
assert.equal(unverifiedReferences.continuityWarnings.length, 2);
assert.match(unverifiedReferences.continuityWarnings[0], /primary reference photo without a saved SHA-256/i);
assert.match(unverifiedReferences.continuityWarnings[1], /additional reference photo.*without a saved SHA-256/i);


assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001', 'CHAR-002'] },
    [
      roster[0],
      { ...roster[1], additionalRefAssetIds: ['ref_yasir'] },
    ],
  ),
  /assigned to more than one character/i,
);

console.log('Character reference binding tests passed.');
