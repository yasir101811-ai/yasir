import assert from 'node:assert/strict';
import { generateAndRegisterSpeech, type SpeechGenerationOrchestrationDependencies } from './speechGenerationOrchestration.ts';
import type { GeneratedSpeech } from './ttsProvider.ts';

const input = {
  projectId: 'project_1', episodeId: 'episode_1', sceneId: 'scene_1',
  permanentCharacterCode: 'CHAR_001', voiceProfileId: 'voice_001',
  voiceProfileRevision: 1, language: 'ur-PK', text: 'السلام علیکم', voice: 'Kore',
};
function wav(): Buffer {
  const b = Buffer.alloc(46);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(38, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36, 'ascii');
  b.writeUInt32LE(2, 40); b[44] = 128; b[45] = 129;
  return b;
}
const audio: GeneratedSpeech = {
  bytes: wav(), mimeType: 'audio/wav', model: 'gemini-3.8-flash-tts',
};
function dependencies(overrides: Partial<Pick<SpeechGenerationOrchestrationDependencies, 'ownerId' | 'authorizeRequest' | 'registerAsset' | 'cleanupUnregisteredAsset'>> = {}) {
  const events: string[] = [];
  const deps = {
    ownerId: 'user_123',
    authorizeRequest: async () => { events.push('authorize'); },
    reserveQuota: () => { events.push('reserve'); },
    commitQuota: () => { events.push('commit'); },
    releaseQuota: () => { events.push('release'); },
    generateSpeech: async () => { events.push('generate'); return audio; },
    persistAudio: async ({ request }: { request: { projectId: string; episodeId: string; sceneId: string; permanentCharacterCode: string; voiceProfileId: string; voiceProfileRevision: number; language: string; voice: string; providerId: string; modelId: string; speakerIdentityKey: string } }) => {
      events.push('persist');
      const assetId = 'speech_asset_1';
      return {
        assetId,
        metadata: {
          assetId, projectId: request.projectId, ownerId: 'user_123',
          fileName: assetId + '.wav', mimeType: 'audio/wav' as const,
          byteSize: audio.bytes.length, sha256: 'a'.repeat(64),
          speakerIdentityKey: request.speakerIdentityKey,
          permanentCharacterCode: request.permanentCharacterCode,
          voiceProfileId: request.voiceProfileId,
          voiceProfileRevision: request.voiceProfileRevision,
          voice: request.voice, episodeId: request.episodeId,
          sceneId: request.sceneId, language: request.language,
          providerId: request.providerId, modelId: request.modelId,
          model: 'gemini-3.8-flash-tts', createdAt: new Date(0).toISOString(),
        },
      };
    },
    registerAsset: async () => { events.push('register'); return { id: 'speech_asset_1' }; },
    cleanupUnregisteredAsset: async () => { events.push('cleanup'); },
    ...overrides,
  };
  return { deps, events };
}
{
  const { deps, events } = dependencies();
  const result = await generateAndRegisterSpeech(input, 'speech:job_123:attempt:1', 'character_1', deps);
  assert.equal(result.assetId, 'speech_asset_1');
  assert.deepEqual(events, ['authorize', 'reserve', 'commit', 'generate', 'persist', 'register']);
}
{
  const { deps, events } = dependencies({
    registerAsset: async () => { events.push('register'); throw new Error('Firestore rejected registration'); },
  });
  await assert.rejects(
    generateAndRegisterSpeech(input, 'speech:job_123:attempt:2', 'character_1', deps),
    /Firestore rejected registration/,
  );
  assert.deepEqual(events, ['authorize', 'reserve', 'commit', 'generate', 'persist', 'register', 'cleanup']);
}
{
  const { deps, events } = dependencies({
    registerAsset: async () => { events.push('register'); throw new Error('Firestore timeout'); },
    cleanupUnregisteredAsset: async () => { events.push('cleanup'); throw new Error('registration state unknown'); },
  });
  await assert.rejects(
    generateAndRegisterSpeech(input, 'speech:job_123:attempt:3', 'character_1', deps),
    /Asset files were retained for recovery/,
  );
  assert.deepEqual(events, ['authorize', 'reserve', 'commit', 'generate', 'persist', 'register', 'cleanup']);
}
{
  const { deps, events } = dependencies({ ownerId: 'other_user' });
  await assert.rejects(
    generateAndRegisterSpeech(input, 'speech:job_123:attempt:4', 'character_1', deps),
    /authenticated owner or project/,
  );
  assert.deepEqual(events, ['authorize', 'reserve', 'commit', 'generate', 'persist']);
}
console.log('Speech orchestration tests passed: registration order, compensation and fail-safe retention.');

{
  const { deps, events } = dependencies({
    authorizeRequest: async () => { events.push('authorize'); throw new Error('character voice consent is not verified'); },
  });
  await assert.rejects(
    generateAndRegisterSpeech(input, 'speech:job_123:attempt:5', 'character_1', deps),
    /voice consent is not verified/,
  );
  assert.deepEqual(events, ['authorize']);
}
