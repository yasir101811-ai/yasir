import assert from 'node:assert/strict';
import { mergeStoryAnalysisChunks, type StoryAnalysisChunkResult } from './storyAnalysisMerge.ts';

function chunk(index: number, overrides: Partial<StoryAnalysisChunkResult> = {}): StoryAnalysisChunkResult {
  return {
    chunkIndex: index,
    storyBible: `Bible ${index + 1}`,
    storyAnalysis: {
      mainPlot: `Plot ${index + 1}`,
      subplots: ['Family conflict', index === 0 ? 'Inheritance' : 'Family conflict'],
      timeline: `Part ${index + 1}`,
      unresolvedStorylines: ['Secret', index === 0 ? 'Missing letter' : 'Secret'],
      events: [{
        order: 1,
        title: `Event ${index + 1}`,
        summary: `Summary ${index + 1}`,
        locationName: 'House',
        charactersInvolved: ['A', 'A'],
        timeMarker: `Day ${index + 1}`,
      }],
    },
    locations: [{
      locationId: `location-${index + 1}`,
      name: 'Main House',
      interiorExterior: 'Interior',
      environment: 'Family home',
      timeOfDay: 'Evening',
      associatedCharacters: [index === 0 ? 'A' : 'B'],
      continuityRequirements: index === 0 ? 'Blue door' : 'Same blue door',
    }],
    extractedCharacters: [{
      permanentCharacterCode: `CHAR-${index + 1}`,
      name: index === 0 ? 'Ayesha' : 'Ayesha',
      role: 'Lead',
      voiceProfileName: 'Urdu female',
      facialFeatures: index === 0 ? 'Oval face' : 'Round face',
    }],
    ...overrides,
  };
}

const locked = {
  permanentCharacterCode: 'CHAR-LOCKED',
  name: 'Ayesha',
  role: 'Lead',
  voiceProfileName: 'Locked Urdu voice',
  voiceTone: 'Warm and calm',
  referenceAssetId: 'asset-primary-01',
  referenceAssetHash: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
  additionalRefAssetIds: ['asset-front-01', 'asset-side-01'],
  additionalRefAssetHashes: { 'asset-front-01': 'a'.repeat(64), 'asset-side-01': 'b'.repeat(64) },
  facialFeatures: 'Exact locked oval face',
  hairstyle: 'Long black hair',
  continuityLocked: true,
};

const merged = mergeStoryAnalysisChunks([chunk(1), chunk(0)], [locked]);
assert.equal(merged.storyAnalysis.events.length, 2);
assert.deepEqual(merged.storyAnalysis.events.map((event) => event.order), [1, 2]);
assert.deepEqual(merged.storyAnalysis.events.map((event) => event.title), ['Event 1', 'Event 2']);
assert.deepEqual(merged.storyAnalysis.events[0].charactersInvolved, ['A']);
assert.equal(merged.locations.length, 1);
assert.deepEqual(merged.locations[0].associatedCharacters, ['A', 'B']);
assert.match(merged.locations[0].continuityRequirements, /Blue door/);
assert.match(merged.locations[0].continuityRequirements, /Same blue door/);
assert.equal(merged.extractedCharacters.length, 1);
assert.equal(merged.extractedCharacters[0].facialFeatures, 'Exact locked oval face');
assert.equal(merged.extractedCharacters[0].hairstyle, 'Long black hair');
assert.equal(merged.extractedCharacters[0].voiceProfileName, 'Locked Urdu voice');
assert.equal(merged.extractedCharacters[0].voiceTone, 'Warm and calm');
assert.equal(merged.extractedCharacters[0].referenceAssetId, 'asset-primary-01');
assert.equal(merged.extractedCharacters[0].referenceAssetHash, 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff');
assert.deepEqual(merged.extractedCharacters[0].additionalRefAssetIds, ['asset-front-01', 'asset-side-01']);
assert.deepEqual(merged.extractedCharacters[0].additionalRefAssetHashes, { 'asset-front-01': 'a'.repeat(64), 'asset-side-01': 'b'.repeat(64) });

const hostileLockedOverride = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-GENERATED',
    name: 'Ayesha',
    role: 'Lead',
    voiceProfileName: 'Generated replacement voice',
    facialFeatures: 'Different generated face',
    hairstyle: 'Short blonde hair',
    hairColour: 'Blonde',
    bodyBuild: 'Different build',
    identifyingTraits: 'Generated scar',
    wardrobeContinuity: 'Red costume',
    continuityLocked: true,
  }],
});
const protectedIdentity = mergeStoryAnalysisChunks([hostileLockedOverride], [locked]).extractedCharacters[0];
assert.equal(protectedIdentity.permanentCharacterCode, 'CHAR-LOCKED');
assert.equal(protectedIdentity.facialFeatures, 'Exact locked oval face');
assert.equal(protectedIdentity.hairstyle, 'Long black hair');
assert.equal(protectedIdentity.voiceProfileName, 'Locked Urdu voice');
assert.equal(protectedIdentity.referenceAssetId, 'asset-primary-01');
assert.equal(protectedIdentity.referenceAssetHash, 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff');
assert.deepEqual(protectedIdentity.additionalRefAssetIds, ['asset-front-01', 'asset-side-01']);
assert.deepEqual(protectedIdentity.additionalRefAssetHashes, { 'asset-front-01': 'a'.repeat(64), 'asset-side-01': 'b'.repeat(64) });
assert.equal(protectedIdentity.ageRange, undefined);
assert.equal(protectedIdentity.hairColour, undefined);
assert.equal(protectedIdentity.bodyBuild, undefined);
assert.equal(protectedIdentity.identifyingTraits, undefined);
assert.equal(protectedIdentity.wardrobeContinuity, undefined);
assert.equal(protectedIdentity.voiceDeliveryStyle, undefined);

// If two locked people share a display name, a model-generated new code is
// ambiguous and must not be attached to either person's canonical identity.
const duplicateNameRegistry = [
  { ...locked, permanentCharacterCode: 'CHAR-LOCKED-1', facialFeatures: 'First person' },
  { ...locked, permanentCharacterCode: 'CHAR-LOCKED-2', facialFeatures: 'Second person' },
];
const ambiguousNameResult = mergeStoryAnalysisChunks([
  chunk(0, {
    extractedCharacters: [{
      permanentCharacterCode: 'CHAR-MODEL-NEW',
      name: 'Ayesha',
      role: 'Lead',
      voiceProfileName: 'Model voice',
      facialFeatures: 'Ambiguous generated face',
    }],
  }),
], duplicateNameRegistry);
assert.equal(ambiguousNameResult.extractedCharacters.length, 3);
assert.deepEqual(
  ambiguousNameResult.extractedCharacters.slice(0, 2).map((item) => item.facialFeatures),
  ['First person', 'Second person'],
);
assert.equal(ambiguousNameResult.extractedCharacters[2].permanentCharacterCode, 'CHAR-MODEL-NEW');
assert.deepEqual(merged.storyAnalysis.subplots, ['Family conflict', 'Inheritance']);
assert.deepEqual(merged.storyAnalysis.unresolvedStorylines, ['Secret', 'Missing letter']);
assert.match(merged.storyBible, /Story section 1/);
assert.match(merged.storyBible, /Story section 2/);

assert.throws(() => mergeStoryAnalysisChunks([chunk(0), chunk(2)]), /contiguous indices/);
assert.throws(() => mergeStoryAnalysisChunks([]), /At least one/);
assert.throws(() => mergeStoryAnalysisChunks([chunk(0, {
  storyAnalysis: null as never,
})]), /invalid story analysis/);

const malformedEvent = chunk(0);
(malformedEvent.storyAnalysis.events[0] as unknown as { title: unknown }).title = 42;
assert.throws(
  () => mergeStoryAnalysisChunks([malformedEvent]),
  /events\[0\]\.title.*string/,
);
const malformedLocation = chunk(0);
(malformedLocation.locations[0] as unknown as { associatedCharacters: unknown }).associatedCharacters = ['A', 7];
assert.throws(
  () => mergeStoryAnalysisChunks([malformedLocation]),
  /associatedCharacters.*array of strings/,
);
const malformedReferenceAssets = chunk(0);
(malformedReferenceAssets.extractedCharacters[0] as unknown as { additionalRefAssetIds: unknown }).additionalRefAssetIds = ['valid', 7];
assert.throws(
  () => mergeStoryAnalysisChunks([malformedReferenceAssets]),
  /additionalRefAssetIds.*array of strings/,
);

const duplicateAdditionalReferenceIds = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-DUPLICATE-REF',
    name: 'Duplicate Ref',
    role: 'Lead',
    voiceProfileName: 'Urdu voice',
    additionalRefAssetIds: ['asset-side', 'asset-side'],
    additionalRefAssetHashes: { 'asset-side': 'e'.repeat(64) },
  }],
});
assert.throws(
  () => mergeStoryAnalysisChunks([duplicateAdditionalReferenceIds]),
  /additionalRefAssetIds.*duplicate asset IDs/,
);

const tooManyAdditionalReferenceIds = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-TOO-MANY-REFS',
    name: 'Too Many Refs',
    role: 'Lead',
    voiceProfileName: 'Urdu voice',
    additionalRefAssetIds: Array.from({ length: 7 }, (_, index) => `asset-${index + 1}`),
  }],
});
assert.throws(
  () => mergeStoryAnalysisChunks([tooManyAdditionalReferenceIds]),
  /additionalRefAssetIds.*six-reference limit/,
);

const emptyAdditionalReferenceId = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-EMPTY-REF',
    name: 'Empty Ref',
    role: 'Lead',
    voiceProfileName: 'Urdu voice',
    additionalRefAssetIds: [''],
  }],
});
assert.throws(
  () => mergeStoryAnalysisChunks([emptyAdditionalReferenceId]),
  /additionalRefAssetIds.*empty asset IDs/,
);

const malformedAdditionalReferenceHashes = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-BAD-HASH',
    name: 'Bad Hash',
    role: 'Lead',
    voiceProfileName: 'Urdu voice',
    additionalRefAssetIds: ['asset-side'],
    additionalRefAssetHashes: { 'asset-side': 'not-a-sha256' },
  }],
});
assert.throws(
  () => mergeStoryAnalysisChunks([malformedAdditionalReferenceHashes]),
  /additionalRefAssetHashes.*invalid asset hash/,
);

const malformedPrimaryReferenceHash = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-BAD-PRIMARY-HASH',
    name: 'Bad Primary Hash',
    role: 'Lead',
    voiceProfileName: 'Urdu voice',
    referenceAssetId: 'asset-primary',
    referenceAssetHash: 'not-a-sha256',
  }],
});
assert.throws(
  () => mergeStoryAnalysisChunks([malformedPrimaryReferenceHash]),
  /referenceAssetHash.*valid SHA-256/,
);

const orphanedPrimaryReferenceHash = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-ORPHAN-PRIMARY-HASH',
    name: 'Orphan Primary Hash',
    role: 'Lead',
    voiceProfileName: 'Urdu voice',
    referenceAssetHash: 'e'.repeat(64),
  }],
});
assert.throws(
  () => mergeStoryAnalysisChunks([orphanedPrimaryReferenceHash]),
  /referenceAssetHash.*requires a registered referenceAssetId/,
);

const emptyPrimaryReferenceId = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-EMPTY-PRIMARY-ID',
    name: 'Empty Primary ID',
    role: 'Lead',
    voiceProfileName: 'Urdu voice',
    referenceAssetId: ' ',
  }],
});
assert.throws(
  () => mergeStoryAnalysisChunks([emptyPrimaryReferenceId]),
  /referenceAssetId.*must not be empty/,
);

const orphanedAdditionalReferenceHash = chunk(0, {
  extractedCharacters: [{
    permanentCharacterCode: 'CHAR-ORPHAN-HASH',
    name: 'Orphan Hash',
    role: 'Lead',
    voiceProfileName: 'Urdu voice',
    additionalRefAssetIds: ['asset-side'],
    additionalRefAssetHashes: { 'asset-not-registered': 'd'.repeat(64) },
  }],
});
assert.throws(
  () => mergeStoryAnalysisChunks([orphanedAdditionalReferenceHash]),
  /additionalRefAssetHashes.*absent from additionalRefAssetIds/,
);

const malformedCharacter = chunk(0);
(malformedCharacter.extractedCharacters[0] as unknown as { continuityLocked: unknown }).continuityLocked = 'yes';
assert.throws(
  () => mergeStoryAnalysisChunks([malformedCharacter]),
  /continuityLocked.*boolean/,
);
const malformedLockedRegistry = mergeStoryAnalysisChunks;
assert.throws(
  () => malformedLockedRegistry([chunk(0)], null as never),
  /Locked character registry must be an array/,
);
assert.throws(
  () => malformedLockedRegistry(null as never),
  /At least one analyzed story chunk/,
);

const emptyIdentity = chunk(0);
emptyIdentity.extractedCharacters[0].permanentCharacterCode = '  ';
assert.throws(
  () => mergeStoryAnalysisChunks([emptyIdentity]),
  /permanentCharacterCode.*must not be empty/,
);
assert.throws(
  () => mergeStoryAnalysisChunks([chunk(0)], [locked, { ...locked, name: 'Ayesha duplicate' }]),
  /duplicate permanent character code/,
);

const sameNameDifferentIds = mergeStoryAnalysisChunks([
  chunk(0, {
    extractedCharacters: [{
      permanentCharacterCode: 'CHAR-ONE',
      name: 'Same Name',
      role: 'Lead',
      voiceProfileName: 'Voice One',
      facialFeatures: 'Oval face',
    }],
  }),
  chunk(1, {
    extractedCharacters: [{
      permanentCharacterCode: 'CHAR-TWO',
      name: 'Same Name',
      role: 'Supporting',
      voiceProfileName: 'Voice Two',
      facialFeatures: 'Round face',
    }],
  }),
]);
assert.equal(sameNameDifferentIds.extractedCharacters.length, 2);
assert.deepEqual(
  sameNameDifferentIds.extractedCharacters.map((character) => character.permanentCharacterCode),
  ['CHAR-ONE', 'CHAR-TWO'],
);
assert.deepEqual(
  sameNameDifferentIds.extractedCharacters.map((character) => character.facialFeatures),
  ['Oval face', 'Round face'],
);

console.log('Story analysis merge tests passed (ordering, de-duplication, locked identity precedence, and validation).');
