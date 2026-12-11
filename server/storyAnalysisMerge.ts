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

/**
 * Deterministically combines independently analyzed, non-overlapping source
 * chunks. It preserves chunk order and locked registry records; this is a
 * mechanical merge, not a substitute for a human continuity review.
 */
export function mergeStoryAnalysisChunks(
  chunks: StoryAnalysisChunkResult[],
  lockedCharacters: StoryAnalysisCharacter[] = [],
): MergedStoryAnalysis {
  if (chunks.length === 0) throw new Error('At least one analyzed story chunk is required.');
  const ordered = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
  ordered.forEach((chunk, index) => {
    if (!Number.isInteger(chunk.chunkIndex) || chunk.chunkIndex !== index) {
      throw new Error('Analyzed story chunks must have unique, contiguous indices starting at zero.');
    }
    if (!chunk.storyAnalysis || !Array.isArray(chunk.storyAnalysis.events)
      || !Array.isArray(chunk.locations) || !Array.isArray(chunk.extractedCharacters)) {
      throw new Error(`Analyzed story chunk ${index} has an invalid structure.`);
    }
  });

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
    const nameKey = normalizedKey(character.name);
    const existingIndex = mergedCharacters.findIndex((candidate) =>
      (codeKey && normalizedKey(candidate.permanentCharacterCode) === codeKey)
      || (nameKey && normalizedKey(candidate.name) === nameKey)
    );
    if (existingIndex === -1) {
      mergedCharacters.push({ ...character });
      continue;
    }
    const existing = mergedCharacters[existingIndex];
    if (character.continuityLocked) {
      mergedCharacters[existingIndex] = { ...character };
      continue;
    }
    // Fill unknown fields only; never overwrite an established identity.
    for (const [field, value] of Object.entries(character)) {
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
