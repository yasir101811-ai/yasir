import assert from 'node:assert/strict';
import { assertProjectMediaCanBeDuplicated } from './projectDuplicateSafety.ts';

assert.doesNotThrow(() => assertProjectMediaCanBeDuplicated({
  assetCount: 0,
  hasCharacterMediaRefs: false,
  hasSceneMediaRefs: false,
  hasStorySourceAsset: false,
}));

for (const check of [
  { assetCount: 1, hasCharacterMediaRefs: false, hasSceneMediaRefs: false, hasStorySourceAsset: false },
  { assetCount: 0, hasCharacterMediaRefs: true, hasSceneMediaRefs: false, hasStorySourceAsset: false },
  { assetCount: 0, hasCharacterMediaRefs: false, hasSceneMediaRefs: true, hasStorySourceAsset: false },
  { assetCount: 0, hasCharacterMediaRefs: false, hasSceneMediaRefs: false, hasStorySourceAsset: true },
]) {
  assert.throws(() => assertProjectMediaCanBeDuplicated(check), /Duplicate is paused/);
}

assert.throws(() => assertProjectMediaCanBeDuplicated({
  assetCount: -1,
  hasCharacterMediaRefs: false,
  hasSceneMediaRefs: false,
  hasStorySourceAsset: false,
}), /asset count is invalid/);

console.log('Project duplicate media safety tests passed.');
