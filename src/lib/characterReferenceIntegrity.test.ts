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
assert.throws(() => assertCharacterReferenceSet({ referenceAssetId: null }), /Primary character reference asset ID is invalid/);
assert.throws(() => assertCharacterReferenceSet({ referenceAssetHash: null }), /Primary character reference hash/);
assert.throws(() => assertCharacterReferenceSet({ additionalRefAssetIds: null }), /Additional character reference asset IDs are invalid/);
assert.throws(() => assertCharacterReferenceSet({ additionalRefAssetHashes: null }), /Additional character reference hashes must be a valid record/);
console.log('Character reference integrity tests passed.');
