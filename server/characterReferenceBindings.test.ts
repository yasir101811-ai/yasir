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

const missing = bindSceneCharacterReferences(
  { sceneNumber: 2, characterCodes: ['CHAR-001', 'UNKNOWN'] },
  [{ ...roster[0], referenceAssetId: '' }],
);
assert.equal(missing.characterReferenceBindings.length, 1);
assert.equal(missing.characterReferenceBindings[0].characterName, 'Yasir');
assert.equal(missing.continuityWarnings.length, 2);
assert.match(missing.continuityWarnings[0], /no primary reference photo/i);
assert.match(missing.continuityWarnings[1], /No registered character/i);

assert.throws(
  () => bindSceneCharacterReferences(
    { characterCodes: ['CHAR-001'] },
    [roster[0], { ...roster[1], permanentCharacterCode: 'char-001' }],
  ),
  /duplicate permanent code/i,
);
console.log('Character reference binding tests passed.');
