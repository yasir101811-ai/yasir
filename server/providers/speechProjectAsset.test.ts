import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSpeechProjectAsset } from './speechProjectAsset.ts';
import { buildSpeakerIdentityKey } from './speechJobContract.ts';
import type { SpeechAssetMetadata } from './speechAssetStorage.ts';

const metadata: SpeechAssetMetadata = {
  assetId: 'speech_123', projectId: 'project_1', ownerId: 'user_1',
  fileName: 'speech_123.wav', mimeType: 'audio/wav', byteSize: 1024,
  sha256: 'a'.repeat(64), speakerIdentityKey: buildSpeakerIdentityKey('CHAR-001', 'voice_001', 3, 'Kore', 'ur-PK'), voice: 'Kore',
  permanentCharacterCode: 'CHAR-001', voiceProfileId: 'voice_001',
  voiceProfileRevision: 3, episodeId: 'episode_1', sceneId: 'scene_2',
  language: 'ur-PK', providerId: 'gemini', modelId: 'gemini-3.8-flash-tts', model: 'gemini-3.8-flash-tts', createdAt: new Date(0).toISOString(),
};
const context = {
  ownerId: 'user_1', projectId: 'project_1',
  character: {
    id: 'character_1', projectId: 'project_1', ownerId: 'user_1',
    permanentCharacterCode: 'CHAR-001', voiceProfileId: 'voice_001',
    voiceProfileRevision: 3, voiceProviderRef: 'Kore', voiceConsentVerified: true,
  },
  episode: {
    id: 'episode_1', projectId: 'project_1', ownerId: 'user_1',
    episodeNumber: 4, episodeOrder: 3,
    scenes: [
      { sceneId: 'scene_1', sceneNumber: 1, characterCodes: ['CHAR-002'] },
      { sceneId: 'scene_2', sceneNumber: 2, characterCodes: ['CHAR-001'] },
    ],
  },
};

test('maps validated speech output to the exact Firestore ProjectAsset schema', () => {
  const asset = buildSpeechProjectAsset(metadata, context);
  assert.deepEqual(asset, {
    id: 'speech_123', projectId: 'project_1', ownerId: 'user_1',
    kind: 'generated_audio', fileName: 'speech_123.wav', mimeType: 'audio/wav',
    byteSize: 1024, sha256: 'a'.repeat(64), characterId: 'character_1',
    episodeId: 'episode_1', episodeOrder: 3, sceneOrder: 1,
    sourceType: 'ai_generated', rightsAuthorized: false, archived: false,
  });
});

test('rejects owner, project, episode, and voice identity mismatches', () => {
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, ownerId: 'other' }, context), /owner, project, or episode/);
  assert.throws(() => buildSpeechProjectAsset(metadata, { ...context, character: { ...context.character, voiceProfileRevision: 2 } }), /voice identity/);
  assert.throws(() => buildSpeechProjectAsset(metadata, { ...context, character: { ...context.character, voiceConsentVerified: false } }), /voice identity/);
  assert.throws(() => buildSpeechProjectAsset(metadata, { ...context, character: { ...context.character, voiceProviderRef: 'Puck' } }), /voice identity/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, episodeId: 'other_episode' }, context), /owner, project, or episode/);
});

test('rejects a scene that is not in the episode or lacks the permanent character binding', () => {
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, sceneId: 'missing_scene' }, context), /does not belong/);
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, episode: { ...context.episode, scenes: [{ sceneId: 'scene_2', characterCodes: ['CHAR-002'] }] },
  }), /not bound/);
});

test('rejects unsafe filenames and invalid episode ordering', () => {
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, fileName: '../../outside.wav' }, context), /integrity/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, fileName: 'other.wav' }, context), /integrity/);
  assert.throws(() => buildSpeechProjectAsset(metadata, { ...context, episode: { ...context.episode, episodeOrder: -1 } }), /identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, { ...context, episode: { ...context.episode, episodeNumber: 0 } }), /identity is invalid/);
});

test('rejects malformed integrity metadata and marks AI output as not user-rights-attested', () => {
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, sha256: 'bad' }, context), /integrity/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, voice: 'Puck' }, context), /voice identity/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, speakerIdentityKey: 'b'.repeat(64) }, context), /integrity/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, byteSize: 10 }, context), /integrity/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, language: 'not a language' }, context), /identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, model: 'unverified-model' }, context), /identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, voiceProfileId: '../voice' }, context), /identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, permanentCharacterCode: '../CHAR' }, context), /identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset({ ...metadata, sceneId: '../scene' }, context), /identity is invalid/);
  assert.equal(buildSpeechProjectAsset(metadata, context).rightsAuthorized, false);
});

test('rejects malformed trusted character and episode identity fields', () => {
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, character: { ...context.character, permanentCharacterCode: '../CHAR' },
  }), /registration identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, character: { ...context.character, voiceProfileId: 'bad/profile' },
  }), /registration identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, character: { ...context.character, voiceProfileRevision: 0 },
  }), /registration identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, episode: { ...context.episode, id: '../episode' },
  }), /registration identity is invalid/);
});

test('rejects malformed trusted scene identities across the selected episode', () => {
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, episode: { ...context.episode, scenes: [
      ...context.episode.scenes,
      { sceneId: '../unsafe', characterCodes: ['CHAR-001'] },
    ] },
  }), /registration identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, episode: { ...context.episode, scenes: [
      ...context.episode.scenes,
      { sceneId: 'scene_3', sceneOrder: -1, characterCodes: ['CHAR-001'] },
    ] },
  }), /registration identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, episode: { ...context.episode, scenes: [
      ...context.episode.scenes,
      { sceneId: 'scene_3', characterCodes: ['../CHAR'] },
    ] },
  }), /registration identity is invalid/);
});

test('fails closed for malformed Firestore registration context', () => {
  assert.throws(() => buildSpeechProjectAsset(metadata, { ...context, character: null } as never), /registration identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, { ...context, episode: null } as never), /registration identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, episode: { ...context.episode, scenes: [null] },
  } as never), /registration identity is invalid/);
  assert.throws(() => buildSpeechProjectAsset(metadata, {
    ...context, character: { ...context.character, id: '../other-project' },
  }), /registration identity is invalid/);
});
