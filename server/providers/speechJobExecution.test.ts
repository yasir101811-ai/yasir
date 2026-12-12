import assert from 'node:assert/strict';
import { executeSpeechJob } from './speechJobExecution.ts';
import type { GeneratedSpeech } from './ttsProvider.ts';

const input = {
  projectId: 'project_1',
  episodeId: 'episode_1',
  sceneId: 'scene_1',
  permanentCharacterCode: 'CHAR_001',
  voiceProfileId: 'voice_001',
  voiceProfileRevision: 1,
  language: 'ur-PK',
  text: 'السلام علیکم، یہ ایک آزمائشی مکالمہ ہے۔',
  voice: 'Kore',
};
const wav = Buffer.alloc(46);
wav.write('RIFF', 0, 'ascii');
wav.writeUInt32LE(38, 4);
wav.write('WAVE', 8, 'ascii');
const generated: GeneratedSpeech = { bytes: wav, mimeType: 'audio/wav', model: 'gemini-3.8-flash-tts' };

{
  const events: string[] = [];
  const result = await executeSpeechJob(input, 'speech:job_123:attempt:1', {
    reserveQuota: (id) => { events.push('reserve:' + id); },
    commitQuota: (id) => { events.push('commit:' + id); },
    releaseQuota: () => { events.push('release'); },
    generateSpeech: async () => { events.push('generate'); return generated; },
    persistAudio: async ({ request, audio }) => {
      events.push('persist');
      assert.equal(request.permanentCharacterCode, 'CHAR_001');
      assert.equal(audio.mimeType, 'audio/wav');
      return { assetId: 'asset_audio_1' };
    },
  });
  assert.deepEqual(events, [
    'reserve:speech:job_123:attempt:1',
    'commit:speech:job_123:attempt:1',
    'generate',
    'persist',
  ]);
  assert.equal(result.assetId, 'asset_audio_1');
  assert.match(result.speakerIdentityKey, /^[a-f0-9]{64}$/);
  assert.equal(result.mimeType, 'audio/wav');
}

{
  const events: string[] = [];
  await assert.rejects(executeSpeechJob(input, 'speech:job_123:attempt:2', {
    reserveQuota: () => { events.push('reserve'); },
    commitQuota: () => { throw new Error('commit failed'); },
    releaseQuota: () => { events.push('release'); },
    generateSpeech: async () => { events.push('generate'); return generated; },
    persistAudio: async () => ({ assetId: 'asset_audio_2' }),
  }), /commit failed/);
  assert.deepEqual(events, ['reserve', 'release']);
}

{
  const events: string[] = [];
  await assert.rejects(executeSpeechJob(input, 'speech:job_123:attempt:3', {
    reserveQuota: () => { events.push('reserve'); },
    commitQuota: () => { events.push('commit'); },
    releaseQuota: () => { events.push('release'); },
    generateSpeech: async () => { events.push('generate'); throw new Error('provider unavailable'); },
    persistAudio: async () => ({ assetId: 'asset_audio_3' }),
  }), /provider unavailable/);
  assert.deepEqual(events, ['reserve', 'commit', 'generate'], 'committed provider attempts must not be refunded');
}

{
  const events: string[] = [];
  await assert.rejects(executeSpeechJob(input, 'speech:job_123:attempt:4', {
    reserveQuota: () => { events.push('reserve'); },
    commitQuota: () => { events.push('commit'); },
    releaseQuota: () => { events.push('release'); },
    generateSpeech: async () => generated,
    persistAudio: async () => { throw new Error('disk full'); },
  }), /disk full/);
  assert.deepEqual(events, ['reserve', 'commit'], 'storage failure after generation does not refund a provider call');
}

await assert.rejects(executeSpeechJob(input, 'bad id', {
  reserveQuota: () => undefined,
  commitQuota: () => undefined,
  releaseQuota: () => undefined,
  generateSpeech: async () => generated,
  persistAudio: async () => ({ assetId: 'asset' }),
}), /reservation ID/);

console.log('Speech job execution tests passed (quota ordering, pre-call release, committed-call charging, and WAV persistence contract).');
