import { bindSceneCharacterReferences } from '../../server/characterReferenceBindings';
import type { CharacterProfile, SceneShot } from '../types/studio';

const SAFE_SCENE_ID = /^[A-Za-z0-9_-]{1,128}$/;
function ensureSceneId(scene: SceneShot): string {
  return typeof scene.sceneId === 'string' && SAFE_SCENE_ID.test(scene.sceneId)
    ? scene.sceneId
    : `scene_${crypto.randomUUID().replace(/-/g, '')}`;
}

/**
 * Add registry snapshots for characters not yet captured by a scene.
 * Existing episode bindings are immutable history and are never replaced by
 * current profile data. This also fills missing bindings in partially migrated
 * scenes without changing references already recorded for that episode.
 */
export function attachMissingSceneCharacterReferences(
  scenes: SceneShot[],
  roster: CharacterProfile[],
): SceneShot[] {
  return scenes.map((scene) => {
    // Keep malformed/legacy records untouched here; the persistence validator
    // reports malformed identity-bound scenes without hiding the original data.
    if (!Array.isArray(scene.characterCodes)) return scene;

    const generated = bindSceneCharacterReferences(
      { characterCodes: scene.characterCodes },
      roster.map((character) => ({
        permanentCharacterCode: character.permanentCharacterCode,
        name: character.name,
        referenceAssetId: character.referenceAssetId,
        referenceAssetHash: character.referenceAssetHash,
        additionalRefAssetIds: character.additionalRefAssetIds,
        additionalRefAssetHashes: character.additionalRefAssetHashes,
        continuityLocked: character.continuityLocked,
      })),
    );
    const existingBindings = scene.characterReferenceBindings || [];
    const existingCodes = new Set(
      existingBindings.map((binding) => binding.permanentCharacterCode.trim().toUpperCase()),
    );
    const missingBindings = generated.characterReferenceBindings.filter(
      (binding) => !existingCodes.has(binding.permanentCharacterCode.trim().toUpperCase()),
    );
    const continuityWarnings = [...new Set([
      ...(scene.continuityWarnings || []),
      ...generated.continuityWarnings,
    ])];

    return {
      ...scene,
      sceneId: ensureSceneId(scene),
      characterReferenceBindings: [...existingBindings, ...missingBindings],
      continuityWarnings,
    };
  });
}
