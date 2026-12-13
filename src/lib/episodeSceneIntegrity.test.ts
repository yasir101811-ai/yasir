import assert from 'node:assert/strict';
import { assertEpisodeSceneReferenceBindings } from './episodeSceneIntegrity.ts';
import type { SceneShot } from '../types/studio';

const hash = 'a'.repeat(64);
const validScene = {
  sceneNumber: 1,
  characterCodes: ['CHAR-001', 'CHAR-002'],
  characterReferenceBindings: [
    {
      permanentCharacterCode: 'CHAR-001',
      characterName: 'Ayesha',
      referenceAssetId: 'primary-ayesha',
      referenceAssetHash: hash,
      additionalRefAssetIds: ['side-ayesha'],
      additionalRefAssetHashes: { 'side-ayesha': 'b'.repeat(64) },
      identityLocked: true,
    },
  ],
} as unknown as SceneShot;

assert.doesNotThrow(() => assertEpisodeSceneReferenceBindings([validScene]));
assert.doesNotThrow(() => assertEpisodeSceneReferenceBindings([
  { sceneNumber: 1, characterCodes: ['CHAR-001'] } as unknown as SceneShot,
]), 'legacy scenes without saved snapshots remain compatible');
assert.doesNotThrow(() => assertEpisodeSceneReferenceBindings([]));

assert.throws(
  () => assertEpisodeSceneReferenceBindings([{
    ...validScene,
    characterReferenceBindings: [{ ...validScene.characterReferenceBindings![0], permanentCharacterCode: 'CHAR-999' }],
  } as SceneShot]),
  /does not match a character code/i,
);
assert.throws(
  () => assertEpisodeSceneReferenceBindings([{
    ...validScene,
    characterReferenceBindings: [
      validScene.characterReferenceBindings![0],
      { ...validScene.characterReferenceBindings![0] },
    ],
  } as SceneShot]),
  /duplicates a permanent character code/i,
);
assert.throws(
  () => assertEpisodeSceneReferenceBindings([{
    ...validScene,
    characterReferenceBindings: [{ ...validScene.characterReferenceBindings![0], referenceAssetHash: 'bad' }],
  } as SceneShot]),
  /invalid primary reference SHA-256/i,
);
assert.throws(
  () => assertEpisodeSceneReferenceBindings([{
    ...validScene,
    characterReferenceBindings: [{
      ...validScene.characterReferenceBindings![0],
      referenceAssetId: undefined,
    }],
  } as SceneShot]),
  /hash without an asset ID/i,
);
assert.throws(
  () => assertEpisodeSceneReferenceBindings([{
    ...validScene,
    characterReferenceBindings: [{
      ...validScene.characterReferenceBindings![0],
      additionalRefAssetIds: ['same', 'same'],
    }],
  } as SceneShot]),
  /invalid or duplicate additional reference asset IDs/i,
);
assert.throws(
  () => assertEpisodeSceneReferenceBindings([{
    ...validScene,
    characterReferenceBindings: [{
      ...validScene.characterReferenceBindings![0],
      additionalRefAssetHashes: { unregistered: hash },
    }],
  } as SceneShot]),
  /unregistered or invalid additional reference hash/i,
);
assert.throws(
  () => assertEpisodeSceneReferenceBindings([{
    ...validScene,
    characterReferenceBindings: [{
      ...validScene.characterReferenceBindings![0],
      identityLocked: 'true',
    }],
  } as unknown as SceneShot]),
  /invalid identity lock state/i,
);
assert.throws(
  () => assertEpisodeSceneReferenceBindings([{
    ...validScene,
    characterCodes: null,
  } as unknown as SceneShot]),
  /valid character codes/i,
);
assert.throws(
  () => assertEpisodeSceneReferenceBindings(Array.from({ length: 61 }, () => validScene)),
  /no more than 60 scenes/i,
);

// A snapshot remains valid when the live roster changes; this validator
// checks the persisted episode record rather than rewriting history.
assert.doesNotThrow(() => assertEpisodeSceneReferenceBindings([validScene]));

console.log('Episode scene identity snapshot integrity tests passed.');
