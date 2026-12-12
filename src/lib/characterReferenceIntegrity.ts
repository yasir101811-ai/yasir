export interface CharacterReferenceSet {
  referenceAssetId?: unknown;
  referenceAssetHash?: unknown;
  additionalRefAssetIds?: unknown;
  additionalRefAssetHashes?: unknown;
}

/**
 * Validate the durable identity references before writing a character profile.
 * Never silently truncate IDs or keep hashes for references that are not registered.
 */
export function assertCharacterReferenceSet(value: CharacterReferenceSet): void {
  const primaryId = value.referenceAssetId;
  const primaryHash = value.referenceAssetHash;
  if (primaryId !== undefined && primaryId !== '' && (typeof primaryId !== 'string' || primaryId.length > 128)) {
    throw new Error('Primary character reference asset ID is invalid.');
  }
  if (primaryHash !== undefined && primaryHash !== '' &&
      (typeof primaryHash !== 'string' || !/^[a-f0-9]{64}$/i.test(primaryHash) || typeof primaryId !== 'string' || !primaryId)) {
    throw new Error('Primary character reference hash must be a valid SHA-256 value for a registered asset.');
  }

  const ids = value.additionalRefAssetIds === undefined ? [] : value.additionalRefAssetIds;
  if (!Array.isArray(ids) || ids.length > 6 ||
      ids.some((id) => typeof id !== 'string' || id.length === 0 || id.length > 128)) {
    throw new Error('Additional character reference asset IDs are invalid.');
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error('Additional character reference asset IDs must be unique.');
  }
  if (typeof primaryId === 'string' && primaryId && ids.includes(primaryId)) {
    throw new Error('Primary character reference cannot also be an additional reference.');
  }

  const hashes = value.additionalRefAssetHashes === undefined ? {} : value.additionalRefAssetHashes;
  if (!hashes || typeof hashes !== 'object' || Array.isArray(hashes)) {
    throw new Error('Additional character reference hashes must be a valid record.');
  }
  for (const [assetId, hash] of Object.entries(hashes)) {
    if (!ids.includes(assetId) || typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) {
      throw new Error('Additional character reference hashes must match registered asset IDs and valid SHA-256 values.');
    }
  }
}
