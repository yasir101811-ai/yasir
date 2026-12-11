export interface StoryAnalysisEvent {
  order: number;
  title: string;
  summary: string;
  locationName: string;
  charactersInvolved: string[];
  timeMarker: string;
}

export interface StoryAnalysisCharacter {
  permanentCharacterCode: string;
  name: string;
  role: string;
  ageRange?: string;
  facialFeatures?: string;
  hairstyle?: string;
  hairColour?: string;
  bodyBuild?: string;
  identifyingTraits?: string;
  wardrobeContinuity?: string;
  speakingStyle?: string;
  relationships?: string;
  characterDevelopment?: string;
  voiceProfileName: string;
  voiceDeliveryStyle?: string;
  voiceTone?: string;
  referenceAssetId?: string;
  referenceAssetHash?: string;
  additionalRefAssetIds?: string[];
  additionalRefAssetHashes?: Record<string, string>;
  continuityLocked?: boolean;
}

export interface StoryAnalysisLocation {
  locationId: string;
  name: string;
  interiorExterior: string;
  environment: string;
  timeOfDay: string;
  associatedCharacters: string[];
  continuityRequirements: string;
}

export interface StoryAnalysisChunkResult {
  chunkIndex: number;
  storyBible: string;
  storyAnalysis: {
    mainPlot: string;
    subplots: string[];
    timeline: string;
    unresolvedStorylines: string[];
    events: StoryAnalysisEvent[];
  };
  locations: StoryAnalysisLocation[];
  extractedCharacters: StoryAnalysisCharacter[];
}

export interface MergedStoryAnalysis {
  storyBible: string;
  storyAnalysis: StoryAnalysisChunkResult['storyAnalysis'];
  locations: StoryAnalysisLocation[];
  extractedCharacters: StoryAnalysisCharacter[];
}

function normalizedKey(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = normalizedKey(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function assertString(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string') throw new Error(`Story analysis field "${field}" must be a string.`);
}

function assertStringArray(value: unknown, field: string): asserts value is string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`Story analysis field "${field}" must be an array of strings.`);
  }
}

function validateCharacter(character: StoryAnalysisCharacter, field: string): void {
  if (!character || typeof character !== 'object' || Array.isArray(character)) {
    throw new Error(`Story analysis character "${field}" is invalid.`);
  }
  for (const key of ['permanentCharacterCode', 'name', 'role', 'voiceProfileName'] as const) {
    assertString(character[key], `${field}.${key}`);
    if (!character[key].trim()) {
      throw new Error(`Story analysis field "${field}.${key}" must not be empty.`);
    }
  }
  for (const key of [
    'ageRange', 'facialFeatures', 'hairstyle', 'hairColour', 'bodyBuild',
    'identifyingTraits', 'wardrobeContinuity', 'speakingStyle', 'relationships',
    'characterDevelopment', 'voiceDeliveryStyle', 'voiceTone', 'referenceAssetId', 'referenceAssetHash',
  ] as const) {
    if (character[key] !== undefined) assertString(character[key], `${field}.${key}`);
  }
  if (character.referenceAssetId !== undefined && !character.referenceAssetId.trim()) {
    throw new Error(`Story analysis field "${field}.referenceAssetId" must not be empty.`);
  }
  if (character.referenceAssetHash !== undefined) {
    if (!/^[a-f0-9]{64}$/i.test(character.referenceAssetHash)) {
      throw new Error(`Story analysis field "${field}.referenceAssetHash" must be a valid SHA-256 hash.`);
    }
    if (!character.referenceAssetId?.trim()) {
      throw new Error(`Story analysis field "${field}.referenceAssetHash" requires a registered referenceAssetId.`);
    }
  }
  if (character.additionalRefAssetIds !== undefined) {
    assertStringArray(character.additionalRefAssetIds, `${field}.additionalRefAssetIds`);
    if (character.additionalRefAssetIds.some((assetId) => !assetId.trim())) {
      throw new Error(`Story analysis field "${field}.additionalRefAssetIds" must not contain empty asset IDs.`);
    }
    if (character.additionalRefAssetIds.length > 6) {
      throw new Error(`Story analysis field "${field}.additionalRefAssetIds" exceeds the six-reference limit.`);
    }
    if (new Set(character.additionalRefAssetIds).size !== character.additionalRefAssetIds.length) {
      throw new Error(`Story analysis field "${field}.additionalRefAssetIds" must not contain duplicate asset IDs.`);
    }
  }
  if (character.additionalRefAssetHashes !== undefined) {
    if (!character.additionalRefAssetHashes || typeof character.additionalRefAssetHashes !== 'object' || Array.isArray(character.additionalRefAssetHashes)) {
      throw new Error(`Story analysis field \"${field}.additionalRefAssetHashes\" must be an object.`);
    }
    const additionalAssetIds = new Set(character.additionalRefAssetIds || []);
    for (const [assetId, hash] of Object.entries(character.additionalRefAssetHashes)) {
      if (!assetId.trim() || typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) {
        throw new Error(`Story analysis field "${field}.additionalRefAssetHashes" contains an invalid asset hash.`);
      }
      if (!additionalAssetIds.has(assetId)) {
        throw new Error(`Story analysis field "${field}.additionalRefAssetHashes" references an asset absent from additionalRefAssetIds.`);
      }
    }
  }
  if (character.continuityLocked !== undefined && typeof character.continuityLocked !== 'boolean') {
    throw new Error(`Story analysis field "${field}.continuityLocked" must be a boolean.`);
  }
}

function validateChunkResult(chunk: StoryAnalysisChunkResult, index: number): void {
  if (!chunk || typeof chunk !== 'object' || Array.isArray(chunk)) {
    throw new Error(`Analyzed story chunk ${index} has an invalid structure.`);
  }
  assertString(chunk.storyBible, `chunk[${index}].storyBible`);
  const analysis = chunk.storyAnalysis;
  if (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)) {
    throw new Error(`Analyzed story chunk ${index} has an invalid story analysis.`);
  }
  assertString(analysis.mainPlot, `chunk[${index}].storyAnalysis.mainPlot`);
  assertString(analysis.timeline, `chunk[${index}].storyAnalysis.timeline`);
  assertStringArray(analysis.subplots, `chunk[${index}].storyAnalysis.subplots`);
  assertStringArray(analysis.unresolvedStorylines, `chunk[${index}].storyAnalysis.unresolvedStorylines`);
  if (!Array.isArray(analysis.events)) {
    throw new Error(`Analyzed story chunk ${index} has invalid events.`);
  }
  analysis.events.forEach((event, eventIndex) => {
    const field = `chunk[${index}].events[${eventIndex}]`;
    if (!event || typeof event !== 'object' || Array.isArray(event)
      || !Number.isFinite(event.order)) {
      throw new Error(`Story analysis event "${field}" is invalid.`);
    }
    for (const key of ['title', 'summary', 'locationName', 'timeMarker'] as const) {
      assertString(event[key], `${field}.${key}`);
    }
    assertStringArray(event.charactersInvolved, `${field}.charactersInvolved`);
  });
  if (!Array.isArray(chunk.locations)) {
    throw new Error(`Analyzed story chunk ${index} has invalid locations.`);
  }
  chunk.locations.forEach((location, locationIndex) => {
    const field = `chunk[${index}].locations[${locationIndex}]`;
    if (!location || typeof location !== 'object' || Array.isArray(location)) {
      throw new Error(`Story analysis location "${field}" is invalid.`);
    }
    for (const key of ['locationId', 'name', 'interiorExterior', 'environment', 'timeOfDay', 'continuityRequirements'] as const) {
      assertString(location[key], `${field}.${key}`);
    }
    assertStringArray(location.associatedCharacters, `${field}.associatedCharacters`);
  });
  if (!Array.isArray(chunk.extractedCharacters)) {
    throw new Error(`Analyzed story chunk ${index} has invalid characters.`);
  }
  chunk.extractedCharacters.forEach((character, characterIndex) =>
    validateCharacter(character, `chunk[${index}].characters[${characterIndex}]`)
  );
}

/** Validate one provider/saved chunk result before it can advance the worker. */
export function validateStoryAnalysisChunkResult(
  chunk: StoryAnalysisChunkResult,
  expectedIndex: number,
): void {
  if (!Number.isInteger(expectedIndex) || expectedIndex < 0
    || !chunk || chunk.chunkIndex !== expectedIndex) {
    throw new Error('Story analysis chunk result index does not match its planned position.');
  }
  validateChunkResult(chunk, expectedIndex);
}

/**
 * Deterministically combines independently analyzed, non-overlapping source
 * chunks. It preserves chunk order and locked registry records; this is a
 * mechanical merge, not a substitute for a human continuity review.
 */
export function mergeStoryAnalysisChunks(
  chunks: StoryAnalysisChunkResult[],
  lockedCharacters: StoryAnalysisCharacter[] = [],
): MergedStoryAnalysis {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    throw new Error('At least one analyzed story chunk is required.');
  }
  if (!Array.isArray(lockedCharacters)) {
    throw new Error('Locked character registry must be an array.');
  }
  const ordered = [...chunks].sort((a, b) =>
    (a && Number.isFinite(a.chunkIndex) ? a.chunkIndex : Number.POSITIVE_INFINITY)
      - (b && Number.isFinite(b.chunkIndex) ? b.chunkIndex : Number.POSITIVE_INFINITY)
  );
  ordered.forEach((chunk, index) => {
    if (!Number.isInteger(chunk?.chunkIndex) || chunk.chunkIndex !== index) {
      throw new Error('Analyzed story chunks must have unique, contiguous indices starting at zero.');
    }
    validateChunkResult(chunk, index);
  });
  lockedCharacters.forEach((character, index) => validateCharacter(character, `lockedCharacters[${index}]`));
  const lockedCodes = new Set<string>();
  const lockedNameCounts = new Map<string, number>();
  for (const character of lockedCharacters) {
    const code = normalizedKey(character.permanentCharacterCode);
    if (lockedCodes.has(code)) {
      throw new Error(`Locked character registry contains duplicate permanent character code "${character.permanentCharacterCode}".`);
    }
    lockedCodes.add(code);
    const name = normalizedKey(character.name);
    lockedNameCounts.set(name, (lockedNameCounts.get(name) || 0) + 1);
  }

  const events = ordered.flatMap((chunk) =>
    [...chunk.storyAnalysis.events]
      .sort((a, b) => a.order - b.order)
      .map((event) => ({ ...event, charactersInvolved: uniqueStrings(event.charactersInvolved || []) }))
  ).map((event, index) => ({ ...event, order: index + 1 }));

  const locationsByKey = new Map<string, StoryAnalysisLocation>();
  for (const chunk of ordered) {
    for (const location of chunk.locations) {
      const key = normalizedKey(location.name);
      if (!key) continue;
      const existing = locationsByKey.get(key);
      if (!existing) {
        locationsByKey.set(key, {
          ...location,
          associatedCharacters: uniqueStrings(location.associatedCharacters || []),
        });
      } else {
        existing.associatedCharacters = uniqueStrings([
          ...existing.associatedCharacters,
          ...(location.associatedCharacters || []),
        ]);
        existing.continuityRequirements = uniqueStrings([
          existing.continuityRequirements,
          location.continuityRequirements,
        ]).join('; ');
      }
    }
  }

  const mergedCharacters: StoryAnalysisCharacter[] = [];
  for (const character of [...lockedCharacters, ...ordered.flatMap((chunk) => chunk.extractedCharacters)]) {
    const codeKey = normalizedKey(character.permanentCharacterCode);
    // Permanent IDs are authoritative. A shared display name is not proof of
    // identity: two different people may legitimately have the same name.
    const nameKey = normalizedKey(character.name);
    const existingIndex = mergedCharacters.findIndex((candidate) => {
      const candidateCode = normalizedKey(candidate.permanentCharacterCode);
      const samePermanentId = candidateCode === codeKey;
      // A locked registry record may be matched by its display name when the
      // model emitted a different/new code; generated records never merge by
      // name alone, so two distinct people sharing a name remain separate.
      const matchesLockedIdentity = lockedCodes.has(candidateCode)
        && lockedNameCounts.get(nameKey) === 1
        && normalizedKey(candidate.name) === nameKey;
      return samePermanentId || matchesLockedIdentity;
    });
    if (existingIndex === -1) {
      mergedCharacters.push({ ...character });
      continue;
    }
    const existing = mergedCharacters[existingIndex];
    // A registry record is the sole authority for appearance and voice.
    // Never let model output fill even currently-empty identity fields on a locked record.
    // The model's continuityLocked flag is untrusted and has no authority here.
    const existingIsLocked = lockedCodes.has(normalizedKey(existing.permanentCharacterCode));
    const immutableIdentityFields = new Set([
      'permanentCharacterCode', 'ageRange', 'facialFeatures', 'hairstyle',
      'hairColour', 'bodyBuild', 'identifyingTraits', 'wardrobeContinuity',
      'voiceProfileName', 'voiceDeliveryStyle', 'voiceTone',
      'referenceAssetId', 'referenceAssetHash', 'additionalRefAssetIds', 'additionalRefAssetHashes',
    ]);
    for (const [field, value] of Object.entries(character)) {
      if (existingIsLocked && immutableIdentityFields.has(field)) continue;
      if ((existing as unknown as Record<string, unknown>)[field] === undefined && value !== undefined) {
        (existing as unknown as Record<string, unknown>)[field] = value;
      }
    }
  }

  return {
    storyBible: ordered
      .filter((chunk) => chunk.storyBible.trim().length > 0)
      .map((chunk) => `[Story section ${chunk.chunkIndex + 1}]\n${chunk.storyBible.trim()}`)
      .join('\n\n'),
    storyAnalysis: {
      mainPlot: ordered.map((chunk) => chunk.storyAnalysis.mainPlot.trim()).filter(Boolean).join('\n\n'),
      subplots: uniqueStrings(ordered.flatMap((chunk) => chunk.storyAnalysis.subplots || [])),
      timeline: ordered.map((chunk) => chunk.storyAnalysis.timeline.trim()).filter(Boolean).join('\n'),
      unresolvedStorylines: uniqueStrings(ordered.flatMap((chunk) => chunk.storyAnalysis.unresolvedStorylines || [])),
      events,
    },
    locations: [...locationsByKey.values()],
    extractedCharacters: mergedCharacters,
  };
}
