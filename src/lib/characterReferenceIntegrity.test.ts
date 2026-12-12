import assert from 'node:assert/strict';
import { assertCharacterReferenceSet } from './characterReferenceIntegrity.ts';

const hash = 'a'.repeat(64);
assert.doesNotThrow(() => assertCharacterReferenceSet({
  referenceAssetId: 'primary',
  referenceAssetHash: hash,
  additionalRefAssetIds: ['side-1', 'side-2'],
  additionalRefAssetHashes: { 'side-1': hash },
}));
assert.doesNotThrow(() => assertCharacterReferenceSet({ additionalRefAssetIds: [] }));
assert.throws(() => assertCharacterReferenceSet({ additionalRefAssetIds: ['same', 'same'] }), /unique/);
assert.throws(() => assertCharacterReferenceSet({ referenceAssetId: 'primary', additionalRefAssetIds: ['primary'] }), /also be an additional/);
assert.throws(() => assertCharacterReferenceSet({ additionalRefAssetIds: ['registered'], additionalRefAssetHashes: { unknown: hash } }), /match registered asset IDs/);
assert.throws(() => assertCharacterReferenceSet({ additionalRefAssetIds: ['registered'], additionalRefAssetHashes: { registered: 'bad' } }), /SHA-256/);
assert.throws(() => assertCharacterReferenceSet({ additionalRefAssetIds: ['1','2','3','4','5','6','7'] }), /IDs are invalid/);
assert.throws(() => assertCharacterReferenceSet({ referenceAssetId: 'primary', referenceAssetHash: 'bad' }), /SHA-256/);
assert.throws(() => assertCharacterReferenceSet({ additionalRefAssetHashes: [] }), /valid record/);
console.log('Character reference integrity tests passed.');
