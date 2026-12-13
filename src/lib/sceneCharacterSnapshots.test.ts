import assert from 'node:assert/strict';
import { attachMissingSceneCharacterReferences } from './sceneCharacterSnapshots.ts';
import type { CharacterProfile, SceneShot } from '../types/studio';

const roster = [
  {
    permanentCharacterCode: 'CHAR-001',
    name: 'Yasir',
    referenceAssetId: 'ref_yasir_new',
    referenceAssetHash: 'd'.repeat(64),
    additionalRefAssetIds: ['ref_yasir_side_new'],
    additionalRefAssetHashes: { ref_yasir_side_new: 'e'.repeat(64) },
    continuityLocked: true,
  },
  {
    permanentCharacterCode: 'CHAR-002',
    name: 'Ali',
    referenceAssetId: 'ref_ali',
    referenceAssetHash: 'b'.repeat(64),
    additionalRefAssetIds: [],
    additionalRefAssetHashes: {},
    continuityLocked: false,
  },
] as unknown as CharacterProfile[];

const legacyScene = {
  sceneNumber: 1,
  characterCodes: ['CHAR-001', 'CHAR-002'],
} as unknown as SceneShot;
const firstPass = attachMissingSceneCharacterReferences([legacyScene], roster);
assert.equal(firstPass[0].characterReferenceBindings?.length, 2);
assert.match(firstPass[0].sceneId || '', /^scene_[a-f0-9]{32}$/);
assert.equal(firstPass[0].characterReferenceBindings?.[0].referenceAssetId, 'ref_yasir_new');
assert.equal(firstPass[0].characterReferenceBindings?.[0].referenceAssetHash, 'd'.repeat(64));
assert.equal(firstPass[0].characterReferenceBindings?.[0].additionalRefAssetIds[0], 'ref_yasir_side_new');
assert.ok(firstPass[0].continuityWarnings?.some((warning) => /not continuity-locked/i.test(warning)));

// Existing snapshots must survive later edits to the character library.
const historicalScene = {
  sceneId: 'scene_historical_002',
  sceneNumber: 2,
  characterCodes: ['CHAR-001', 'CHAR-002'],
  characterReferenceBindings: [{
    permanentCharacterCode: 'CHAR-001',
    characterName: 'Yasir',
    referenceAssetId: 'ref_yasir_old',
    referenceAssetHash: 'a'.repeat(64),
    additionalRefAssetIds: ['ref_yasir_side_old'],
    additionalRefAssetHashes: { ref_yasir_side_old: 'c'.repeat(64) },
    identityLocked: true,
  }],
} as unknown as SceneShot;
const preserved = attachMissingSceneCharacterReferences([historicalScene], roster)[0];
assert.equal(preserved.characterReferenceBindings?.length, 2);
assert.equal(preserved.sceneId, historicalScene.sceneId);
assert.equal(preserved.characterReferenceBindings?.[0].referenceAssetId, 'ref_yasir_old');
assert.equal(preserved.characterReferenceBindings?.[0].referenceAssetHash, 'a'.repeat(64));
assert.equal(preserved.characterReferenceBindings?.[0].additionalRefAssetIds[0], 'ref_yasir_side_old');
assert.equal(preserved.characterReferenceBindings?.[1].permanentCharacterCode, 'CHAR-002');
assert.equal(preserved.characterReferenceBindings?.[1].referenceAssetId, 'ref_ali');

// Unregistered character codes remain visible as continuity warnings.
const unknownScene = {
  sceneNumber: 3,
  characterCodes: ['UNKNOWN-001'],
} as unknown as SceneShot;
const unknown = attachMissingSceneCharacterReferences([unknownScene], roster)[0];
assert.deepEqual(unknown.characterReferenceBindings, []);
assert.ok(unknown.continuityWarnings?.some((warning) => /No registered character/i.test(warning)));

// Scenes without character-code data remain unchanged for legacy compatibility.
const noCodes = { sceneNumber: 4 } as unknown as SceneShot;
assert.equal(attachMissingSceneCharacterReferences([noCodes], roster)[0], noCodes);

console.log('Scene character snapshot persistence tests passed.');
