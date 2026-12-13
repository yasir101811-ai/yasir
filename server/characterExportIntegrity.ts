type VerifyReference = (assetId: unknown, expectedHash: unknown, label: string) => void;

function validateReferenceIds(primaryId: unknown, additionalIds: unknown, label: string): string[] {
  if (additionalIds !== undefined && !Array.isArray(additionalIds)) {
    throw new Error(`Export blocked: ${label} has an invalid additional reference list.`);
  }
  const ids = (additionalIds ?? []) as unknown[];
  if (ids.length > 6 || ids.some((id) => typeof id !== 'string' || !id.trim())
    || new Set(ids).size !== ids.length
    || (typeof primaryId === 'string' && ids.includes(primaryId))) {
    throw new Error(`Export blocked: ${label} has duplicate or invalid reference asset IDs.`);
  }
  return ids as string[];
}

function validateAdditionalHashMap(
  owner: Record<string, unknown>,
  ids: unknown[],
  label: string,
): Record<string, unknown> {
  if (!Object.prototype.hasOwnProperty.call(owner, 'additionalRefAssetHashes')) return {};
  const value = owner.additionalRefAssetHashes;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Export blocked: ${label} has an invalid additional reference hash map.`);
  }
  const hashes = value as Record<string, unknown>;
  const allowed = new Set(ids.filter((id): id is string => typeof id === 'string'));
  for (const key of Object.keys(hashes)) {
    if (!allowed.has(key)) {
      throw new Error(`Export blocked: ${label} has an unexpected additional reference hash.`);
    }
  }
  return hashes;
}

/** Validate every identity reference included in a project export. */
export function validateCharacterExportReferences(
  characters: unknown,
  episodes: unknown,
  verifyReference: VerifyReference,
): void {
  if (characters !== undefined && !Array.isArray(characters)) {
    throw new Error('Export blocked: character registry is malformed.');
  }
  if (episodes !== undefined && !Array.isArray(episodes)) {
    throw new Error('Export blocked: episode list is malformed.');
  }

  for (const rawCharacter of (characters ?? []) as unknown[]) {
    if (!rawCharacter || typeof rawCharacter !== 'object' || Array.isArray(rawCharacter)) {
      throw new Error('Export blocked: character registry contains a malformed entry.');
    }
    const character = rawCharacter as Record<string, unknown>;
    const name = typeof character.name === 'string' ? character.name : 'Unnamed character';
    verifyReference(character.referenceAssetId, character.referenceAssetHash, `${name} primary portrait`);
    const extraIds = validateReferenceIds(character.referenceAssetId, character.additionalRefAssetIds, name);
    const hashes = validateAdditionalHashMap(character, extraIds, name);
    for (const assetId of extraIds) {
      const hash = typeof assetId === 'string' ? hashes[assetId] : undefined;
      verifyReference(assetId, hash, `${name} additional portrait`);
    }
  }

  for (const rawEpisode of (episodes ?? []) as unknown[]) {
    if (!rawEpisode || typeof rawEpisode !== 'object' || Array.isArray(rawEpisode)) {
      throw new Error('Export blocked: episode list contains a malformed entry.');
    }
    const episode = rawEpisode as Record<string, unknown>;
    const scenes = episode.scenes;
    if (scenes !== undefined && !Array.isArray(scenes)) {
      throw new Error('Export blocked: an episode contains a malformed scene list.');
    }
    for (const rawScene of (scenes ?? []) as unknown[]) {
      if (!rawScene || typeof rawScene !== 'object' || Array.isArray(rawScene)) {
        throw new Error('Export blocked: an episode contains a malformed scene.');
      }
      const scene = rawScene as Record<string, unknown>;
      const bindings = scene.characterReferenceBindings;
      if (bindings !== undefined && !Array.isArray(bindings)) {
        throw new Error('Export blocked: a scene contains malformed character identity bindings.');
      }
      for (const rawBinding of (bindings ?? []) as unknown[]) {
        if (!rawBinding || typeof rawBinding !== 'object' || Array.isArray(rawBinding)) {
          throw new Error('Export blocked: a scene contains a malformed character identity binding.');
        }
        const binding = rawBinding as Record<string, unknown>;
        if (typeof binding.permanentCharacterCode !== 'string' || !binding.permanentCharacterCode.trim()) {
          throw new Error('Export blocked: a scene contains a malformed character identity binding.');
        }
        const label = `Episode ${episode.episodeNumber} scene ${scene.sceneNumber} character ${binding.permanentCharacterCode}`;
        verifyReference(binding.referenceAssetId, binding.referenceAssetHash, `${label} primary portrait`);
        const extraIds = validateReferenceIds(binding.referenceAssetId, binding.additionalRefAssetIds, label);
        const hashes = validateAdditionalHashMap(binding, extraIds, label);
        for (const assetId of extraIds) {
          const hash = typeof assetId === 'string' ? hashes[assetId] : undefined;
          verifyReference(assetId, hash, `${label} additional portrait`);
        }
      }
    }
  }
}
