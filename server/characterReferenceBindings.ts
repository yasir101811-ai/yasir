export interface CharacterReferenceRosterEntry {
  permanentCharacterCode: string;
  name: string;
  referenceAssetId?: string;
  referenceAssetHash?: string;
  additionalRefAssetIds?: string[];
  additionalRefAssetHashes?: Record<string, string>;
  continuityLocked: boolean;
}

export interface CharacterReferenceBinding {
  permanentCharacterCode: string;
  characterName: string;
  referenceAssetId?: string;
  referenceAssetHash?: string;
  additionalRefAssetIds: string[];
  additionalRefAssetHashes: Record<string, string>;
  identityLocked: boolean;
}

/**
 * Attach authoritative registry image references to a scene by permanent ID.
 * Display names are descriptive only and are never used to guess identity.
 */
export function bindSceneCharacterReferences<T extends Record<string, unknown>>(
  scene: T,
  roster: CharacterReferenceRosterEntry[],
): T & { characterReferenceBindings: CharacterReferenceBinding[]; continuityWarnings: string[] } {
  if (!scene || typeof scene !== 'object' || Array.isArray(scene)) {
    throw new Error('Scene data must be an object.');
  }
  if (!Array.isArray(roster)) {
    throw new Error('Character roster must be an array.');
  }
  if (scene.characterCodes !== undefined && !Array.isArray(scene.characterCodes)) {
    throw new Error('Scene characterCodes must be an array when provided.');
  }
  const codes = (scene.characterCodes || []) as unknown[];
  const byCode = new Map<string, CharacterReferenceRosterEntry>();
  const assetOwners = new Map<string, string>();
  for (const [index, character] of roster.entries()) {
    if (!character || typeof character !== 'object'
      || typeof character.permanentCharacterCode !== 'string'
      || !character.permanentCharacterCode.trim()
      || typeof character.name !== 'string' || !character.name.trim()
      || typeof character.continuityLocked !== 'boolean') {
      throw new Error(`Character roster entry ${index} has invalid identity fields.`);
    }
    if (character.referenceAssetId !== undefined
      && (typeof character.referenceAssetId !== 'string' || !character.referenceAssetId.trim())) {
      throw new Error(`Character "${character.name}" has an empty primary reference asset ID.`);
    }
    if (character.referenceAssetHash !== undefined) {
      if (typeof character.referenceAssetHash !== 'string' || !/^[a-f0-9]{64}$/i.test(character.referenceAssetHash)) {
        throw new Error(`Character "${character.name}" has an invalid primary reference SHA-256 hash.`);
      }
      if (!character.referenceAssetId?.trim()) {
        throw new Error(`Character "${character.name}" has a primary reference hash without an asset ID.`);
      }
    }
    if (character.additionalRefAssetIds !== undefined && !Array.isArray(character.additionalRefAssetIds)) {
      throw new Error(`Character "${character.name}" has invalid additional reference asset IDs.`);
    }
    const extraIds = character.additionalRefAssetIds || [];
    if (extraIds.length > 6
      || extraIds.some((id) => typeof id !== 'string' || !id.trim())
      || new Set(extraIds).size !== extraIds.length
      || (character.referenceAssetId && extraIds.includes(character.referenceAssetId))) {
      throw new Error(`Character "${character.name}" has invalid or duplicate additional reference asset IDs.`);
    }
    if (character.additionalRefAssetHashes !== undefined
      && (!character.additionalRefAssetHashes || typeof character.additionalRefAssetHashes !== 'object' || Array.isArray(character.additionalRefAssetHashes))) {
      throw new Error(`Character "${character.name}" has invalid additional reference hashes.`);
    }
    const extraHashes = character.additionalRefAssetHashes || {};
    const ownedAssetIds = [
      ...(character.referenceAssetId ? [character.referenceAssetId] : []),
      ...extraIds,
    ];
    for (const assetId of ownedAssetIds) {
      const owner = assetOwners.get(assetId);
      if (owner && owner !== character.permanentCharacterCode.trim().toUpperCase()) {
        throw new Error(`Reference asset "${assetId}" is assigned to more than one character.`);
      }
      assetOwners.set(assetId, character.permanentCharacterCode.trim().toUpperCase());
    }
    for (const [assetId, hash] of Object.entries(extraHashes)) {
      if (!extraIds.includes(assetId) || typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) {
        throw new Error(`Character "${character.name}" has an invalid or unregistered additional reference hash.`);
      }
    }
    const key = character.permanentCharacterCode.trim().toUpperCase();
    if (byCode.has(key)) {
      throw new Error(`Character roster contains a duplicate permanent code "${character.permanentCharacterCode}".`);
    }
    byCode.set(key, character);
  }

  const bindings: CharacterReferenceBinding[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const rawCode of codes) {
    if (typeof rawCode !== 'string' || !rawCode.trim()) {
      throw new Error('Scene characterCodes must contain only non-empty strings.');
    }
    const code = rawCode.trim().toUpperCase();
    if (seen.has(code)) continue;
    seen.add(code);
    const character = byCode.get(code);
    if (!character) {
      warnings.push(`No registered character matches scene character code "${rawCode}".`);
      continue;
    }
    bindings.push({
      permanentCharacterCode: character.permanentCharacterCode,
      characterName: character.name,
      ...(character.referenceAssetId ? { referenceAssetId: character.referenceAssetId } : {}),
      ...(character.referenceAssetHash ? { referenceAssetHash: character.referenceAssetHash } : {}),
      additionalRefAssetIds: [...(character.additionalRefAssetIds || [])],
      additionalRefAssetHashes: { ...(character.additionalRefAssetHashes || {}) },
      identityLocked: character.continuityLocked,
    });
    if (!character.continuityLocked) {
      warnings.push(`Character "${character.name}" (${character.permanentCharacterCode}) is not continuity-locked; visual identity may drift between scenes.`);
    }
    if (!character.referenceAssetId) {
      warnings.push(`Character "${character.name}" (${character.permanentCharacterCode}) has no primary reference photo registered.`);
    } else if (!character.referenceAssetHash) {
      warnings.push(`Character "${character.name}" (${character.permanentCharacterCode}) has a primary reference photo without a saved SHA-256 integrity check.`);
    }
    for (const assetId of character.additionalRefAssetIds || []) {
      if (!character.additionalRefAssetHashes?.[assetId]) {
        warnings.push(`Additional reference photo "${assetId}" for character "${character.name}" has no saved SHA-256 integrity check.`);
      }
    }
  }
  return { ...scene, characterReferenceBindings: bindings, continuityWarnings: warnings };
}
