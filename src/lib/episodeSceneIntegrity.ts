import type { SceneShot } from '../types/studio';

const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const MAX_REFERENCE_ID_LENGTH = 128;

/**
 * Validate persisted per-scene identity snapshots before they are written.
 * Legacy scenes without snapshots remain readable and saveable; once a
 * snapshot is present, its codes and media references must be internally sound.
 *
 * This deliberately does not compare a snapshot with the current character
 * roster: an episode's recorded reference identity must not drift when a
 * character profile is edited later.
 */
export function assertEpisodeSceneReferenceBindings(scenes: SceneShot[]): void {
  if (!Array.isArray(scenes) || scenes.length > 60) {
    throw new Error('Episode scenes must be an array containing no more than 60 scenes.');
  }

  for (const [sceneIndex, scene] of scenes.entries()) {
    if (!scene || typeof scene !== 'object' || Array.isArray(scene)) {
      throw new Error(`Scene ${sceneIndex + 1} must be an object.`);
    }

    const bindings = (scene as SceneShot).characterReferenceBindings;
    if (bindings === undefined) continue;
    if (!Array.isArray(bindings)) {
      throw new Error(`Scene ${sceneIndex + 1} has invalid character reference bindings.`);
    }

    const rawCodes: unknown = (scene as SceneShot).characterCodes;
    if (!Array.isArray(rawCodes) || rawCodes.some((code) => typeof code !== 'string' || !code.trim())) {
      throw new Error(`Scene ${sceneIndex + 1} must contain valid character codes when identity bindings are saved.`);
    }
    const sceneCodes = new Set((rawCodes as string[]).map((code) => code.trim().toUpperCase()));
    const seenCodes = new Set<string>();

    for (const [bindingIndex, candidate] of bindings.entries()) {
      const label = `Scene ${sceneIndex + 1} identity binding ${bindingIndex + 1}`;
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        throw new Error(`${label} must be an object.`);
      }

      const binding = candidate as unknown as Record<string, unknown>;
      const code = binding.permanentCharacterCode;
      const name = binding.characterName;
      if (typeof code !== 'string' || !code.trim() || code.trim().length > 32) {
        throw new Error(`${label} has an invalid permanent character code.`);
      }
      const normalizedCode = code.trim().toUpperCase();
      if (!sceneCodes.has(normalizedCode)) {
        throw new Error(`${label} does not match a character code in its scene.`);
      }
      if (seenCodes.has(normalizedCode)) {
        throw new Error(`${label} duplicates a permanent character code.`);
      }
      seenCodes.add(normalizedCode);

      if (typeof name !== 'string' || !name.trim() || name.length > 100) {
        throw new Error(`${label} has an invalid character name.`);
      }
      if (typeof binding.identityLocked !== 'boolean') {
        throw new Error(`${label} has an invalid identity lock state.`);
      }

      const primaryId = binding.referenceAssetId;
      const primaryHash = binding.referenceAssetHash;
      if (primaryId !== undefined
        && (typeof primaryId !== 'string' || !primaryId.trim() || primaryId.length > MAX_REFERENCE_ID_LENGTH)) {
        throw new Error(`${label} has an invalid primary reference asset ID.`);
      }
      if (primaryHash !== undefined) {
        if (typeof primaryHash !== 'string' || !SHA256_PATTERN.test(primaryHash)) {
          throw new Error(`${label} has an invalid primary reference SHA-256 hash.`);
        }
        if (typeof primaryId !== 'string' || !primaryId.trim()) {
          throw new Error(`${label} has a primary reference hash without an asset ID.`);
        }
      }

      const additionalIds = binding.additionalRefAssetIds;
      if (!Array.isArray(additionalIds)
        || additionalIds.length > 6
        || additionalIds.some((id) => typeof id !== 'string' || !id.trim() || id.length > MAX_REFERENCE_ID_LENGTH)
        || new Set(additionalIds).size !== additionalIds.length
        || (typeof primaryId === 'string' && additionalIds.includes(primaryId))) {
        throw new Error(`${label} has invalid or duplicate additional reference asset IDs.`);
      }

      const additionalHashes = binding.additionalRefAssetHashes;
      if (additionalHashes !== undefined) {
        if (!additionalHashes || typeof additionalHashes !== 'object' || Array.isArray(additionalHashes)) {
          throw new Error(`${label} has an invalid additional reference hash record.`);
        }
        for (const [assetId, hash] of Object.entries(additionalHashes as Record<string, unknown>)) {
          if (!additionalIds.includes(assetId) || typeof hash !== 'string' || !SHA256_PATTERN.test(hash)) {
            throw new Error(`${label} has an unregistered or invalid additional reference hash.`);
          }
        }
      }
    }
  }
}
