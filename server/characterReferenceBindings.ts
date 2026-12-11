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
  const codes = Array.isArray(scene.characterCodes) ? scene.characterCodes : [];
  const byCode = new Map<string, CharacterReferenceRosterEntry>();
  for (const character of roster) {
    const key = character.permanentCharacterCode.trim().toUpperCase();
    if (!key || byCode.has(key)) {
      throw new Error(`Character roster contains an empty or duplicate permanent code "${character.permanentCharacterCode}".`);
    }
    byCode.set(key, character);
  }

  const bindings: CharacterReferenceBinding[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const rawCode of codes) {
    if (typeof rawCode !== 'string' || !rawCode.trim()) continue;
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
    if (!character.referenceAssetId) {
      warnings.push(`Character "${character.name}" (${character.permanentCharacterCode}) has no primary reference photo registered.`);
    }
  }
  return { ...scene, characterReferenceBindings: bindings, continuityWarnings: warnings };
}
