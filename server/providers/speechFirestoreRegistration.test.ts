import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerSpeechAssetInFirestore } from './speechFirestoreRegistration.ts';
import { buildSpeakerIdentityKey } from './speechJobContract.ts';
import type { SpeechAssetMetadata } from './speechAssetStorage.ts';

function fixture() {
  const records = new Map<string, Record<string, unknown>>([
    ['projects/project_1', { id: 'project_1', ownerId: 'user_1' }],
    ['projects/project_1/characters/character_1', {
      id: 'character_1', projectId: 'project_1', ownerId: 'user_1',
      permanentCharacterCode: 'CHAR-001', voiceProfileId: 'voice_001',
      voiceProfileRevision: 2, voiceProviderRef: 'Kore', voiceConsentVerified: true,
    }],
    ['projects/project_1/episodes/episode_1', {
      id: 'episode_1', projectId: 'project_1', ownerId: 'user_1',
      episodeNumber: 1, scenes: [{ sceneId: 'scene_1', characterCodes: ['CHAR-001'] }],
    }],
  ]);
  const ref = (path: string) => ({
    get: async () => ({ exists: records.has(path), data: () => records.get(path) }),
    collection: (name: string) => ({ doc: (id: string) => ref(path + '/' + name + '/' + id) }),
    path,
  });
  const db = {
    collection: (name: string) => ({ doc: (id: string) => ref(name + '/' + id) }),
    runTransaction: async <T>(work: (tx: {
      get: (document: { path: string }) => Promise<{ exists: boolean; data: () => Record<string, unknown> | undefined }>;
      create: (document: { path: string }, data: Record<string, unknown>) => void;
    }) => Promise<T>) => {
      const writes: Array<[string, Record<string, unknown>]> = [];
      const result = await work({
        get: async (document) => ({ exists: records.has(document.path), data: () => records.get(document.path) }),
        create: (document, data) => writes.push([document.path, data]),
      });
      for (const [path, data] of writes) records.set(path, data);
      return result;
    },
  };
  const metadata: SpeechAssetMetadata = {
    assetId: 'speech_1', projectId: 'project_1', ownerId: 'user_1',
    fileName: 'speech_1.wav', mimeType: 'audio/wav', byteSize: 100,
    sha256: 'a'.repeat(64), speakerIdentityKey: buildSpeakerIdentityKey('CHAR-001', 'voice_001', 2, 'Kore', 'ur-PK'),
    permanentCharacterCode: 'CHAR-001', voiceProfileId: 'voice_001', voiceProfileRevision: 2,
    voice: 'Kore', episodeId: 'episode_1', sceneId: 'scene_1', language: 'ur-PK',
    providerId: 'gemini', modelId: 'gemini-3.8-flash-tts',
    model: 'gemini-3.8-flash-tts', createdAt: new Date(0).toISOString(),
  };
  return { db, records, metadata };
}

test('registers generated WAV metadata atomically against owner-scoped Firestore records', async () => {
  const { db, records, metadata } = fixture();
  const asset = await registerSpeechAssetInFirestore({
    db: db as never, ownerId: 'user_1', projectId: 'project_1', characterId: 'character_1',
    metadata, timestamp: new Date(1),
  });
  assert.equal(asset.id, 'speech_1');
  assert.equal(asset.kind, 'generated_audio');
  assert.equal(asset.rightsAuthorized, false);
  assert.equal(records.get('projects/project_1/assets/speech_1')?.sha256, 'a'.repeat(64));
});

test('rejects duplicate assets and cross-owner Firestore records', async () => {
  const { db, records, metadata } = fixture();
  const input = { db: db as never, ownerId: 'user_1', projectId: 'project_1', characterId: 'character_1', metadata, timestamp: new Date(1) };
  await registerSpeechAssetInFirestore(input);
  await assert.rejects(registerSpeechAssetInFirestore(input), /already registered/);
  records.set('projects/project_1/characters/character_1', {
    ...records.get('projects/project_1/characters/character_1'), ownerId: 'other_user',
  });
  await assert.rejects(registerSpeechAssetInFirestore({
    ...input, metadata: { ...metadata, assetId: 'speech_2', fileName: 'speech_2.wav' },
  }), /ownership or record identity verification failed/);
});

test('rejects missing or mismatched Firestore document identity fields', async () => {
  for (const [path, patch] of [
    ['projects/project_1', { id: 'other_project' }],
    ['projects/project_1/characters/character_1', { id: 'other_character' }],
    ['projects/project_1/episodes/episode_1', { id: 'other_episode' }],
  ] as const) {
    const { db, records, metadata } = fixture();
    records.set(path, { ...records.get(path), ...patch });
    await assert.rejects(
      registerSpeechAssetInFirestore({
        db: db as never, ownerId: 'user_1', projectId: 'project_1',
        characterId: 'character_1', metadata, timestamp: new Date(1),
      }),
      /ownership or record identity/,
    );
  }
});

test('revalidates voice profile consent and scene binding at registration time', async () => {
  const mutations: Array<(records: Map<string, Record<string, unknown>>) => void> = [
    (records) => {
      const path = 'projects/project_1/characters/character_1';
      records.set(path, { ...records.get(path), voiceProfileRevision: 3 });
    },
    (records) => {
      const path = 'projects/project_1/characters/character_1';
      records.set(path, { ...records.get(path), voiceConsentVerified: false });
    },
    (records) => {
      const path = 'projects/project_1/episodes/episode_1';
      records.set(path, { ...records.get(path), scenes: [{ sceneId: 'scene_1', characterCodes: ['CHAR-002'] }] });
    },
  ];
  for (const mutate of mutations) {
    const { db, records, metadata } = fixture();
    mutate(records);
    await assert.rejects(
      registerSpeechAssetInFirestore({
        db: db as never, ownerId: 'user_1', projectId: 'project_1',
        characterId: 'character_1', metadata, timestamp: new Date(1),
      }),
      /voice profile or verified consent mismatch|scene does not contain/,
    );
  }
});
