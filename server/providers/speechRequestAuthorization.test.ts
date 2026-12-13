import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authorizeSpeechRequest } from './speechRequestAuthorization.ts';
import { validateSpeechJobRequest } from './speechJobContract.ts';

const request = validateSpeechJobRequest({
  projectId: 'project_1', episodeId: 'episode_1', sceneId: 'scene_1',
  permanentCharacterCode: 'CHAR-001', voiceProfileId: 'voice_001',
  voiceProfileRevision: 2, language: 'ur-PK', text: 'السلام علیکم', voice: 'Kore',
});
function fixture() {
  const records = new Map<string, Record<string, unknown>>([
    ['projects/project_1', { id: 'project_1', ownerId: 'user_1' }],
    ['projects/project_1/characters/character_1', {
      id: 'character_1', ownerId: 'user_1', projectId: 'project_1',
      permanentCharacterCode: 'CHAR-001', voiceProfileId: 'voice_001',
      voiceProfileRevision: 2, voiceProviderRef: 'Kore', voiceConsentVerified: true,
    }],
    ['projects/project_1/episodes/episode_1', {
      id: 'episode_1', ownerId: 'user_1', projectId: 'project_1',
      scenes: [{ sceneId: 'scene_1', characterCodes: ['CHAR-001'] }],
    }],
  ]);
  const ref = (path: string) => ({
    get: async () => ({ exists: records.has(path), data: () => records.get(path) }),
    collection: (name: string) => ({ doc: (id: string) => ref(path + '/' + name + '/' + id) }),
  });
  return {
    records,
    db: { collection: (name: string) => ({ doc: (id: string) => ref(name + '/' + id) }) },
  };
}

test('authorizes exact owner, project, episode, scene and locked voice profile', async () => {
  const { db } = fixture();
  await authorizeSpeechRequest({ db: db as never, ownerId: 'user_1', characterId: 'character_1', request });
});

test('rejects cross-owner records and wrong project/episode identities', async () => {
  const { db, records } = fixture();
  records.set('projects/project_1/characters/character_1', {
    ...records.get('projects/project_1/characters/character_1'), ownerId: 'other_user',
  });
  await assert.rejects(authorizeSpeechRequest({ db: db as never, ownerId: 'user_1', characterId: 'character_1', request }), /ownership/);
  const second = fixture();
  second.records.set('projects/project_1/episodes/episode_1', {
    ...second.records.get('projects/project_1/episodes/episode_1'), projectId: 'other_project',
  });
  await assert.rejects(authorizeSpeechRequest({ db: second.db as never, ownerId: 'user_1', characterId: 'character_1', request }), /ownership/);
});


test('rejects missing or mismatched Firestore document identity fields', async () => {
  for (const [path, patch] of [
    ['projects/project_1', { id: 'other_project' }],
    ['projects/project_1/characters/character_1', { id: 'other_character' }],
    ['projects/project_1/episodes/episode_1', { id: 'other_episode' }],
  ] as const) {
    const { db, records } = fixture();
    records.set(path, { ...records.get(path), ...patch });
    await assert.rejects(
      authorizeSpeechRequest({ db: db as never, ownerId: 'user_1', characterId: 'character_1', request }),
      /ownership or record identity/,
    );
  }
});

test('rejects changed voice revision, provider voice, or missing consent', async () => {
  for (const patch of [
    { voiceProfileRevision: 3 }, { voiceProviderRef: 'Puck' }, { voiceConsentVerified: false },
  ]) {
    const { db, records } = fixture();
    const key = 'projects/project_1/characters/character_1';
    records.set(key, { ...records.get(key), ...patch });
    await assert.rejects(authorizeSpeechRequest({ db: db as never, ownerId: 'user_1', characterId: 'character_1', request }), /voice profile or verified consent/);
  }
});

test('rejects a scene without the character binding or a missing scene', async () => {
  const { db, records } = fixture();
  const key = 'projects/project_1/episodes/episode_1';
  records.set(key, { ...records.get(key), scenes: [{ sceneId: 'scene_1', characterCodes: ['CHAR-002'] }] });
  await assert.rejects(authorizeSpeechRequest({ db: db as never, ownerId: 'user_1', characterId: 'character_1', request }), /does not contain/);
  const missingScene = validateSpeechJobRequest({ ...request, sceneId: 'scene_2' });
  await assert.rejects(authorizeSpeechRequest({ db: db as never, ownerId: 'user_1', characterId: 'character_1', request: missingScene }), /does not contain/);
});

test('fails closed when Firestore reads are unavailable', async () => {
  const db = { collection: () => ({ doc: () => ({ get: async () => { throw new Error('offline'); }, collection: () => ({ doc: () => ({ get: async () => { throw new Error('offline'); } }) }) }) }) };
  await assert.rejects(authorizeSpeechRequest({ db: db as never, ownerId: 'user_1', characterId: 'character_1', request }), /generation denied/);
});
