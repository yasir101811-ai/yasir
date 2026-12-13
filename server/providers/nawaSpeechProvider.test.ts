import assert from 'node:assert/strict';
import { createNawaSpeechProviderAdapter, NAWA_MODEL_ID, NAWA_PROVIDER_ID } from './nawaSpeechProvider.ts';

function pcmWav(sampleRate = 22_050, channels = 1, bits = 16) {
  const block = channels * bits / 8;
  const dataSize = block * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVE', 8);
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(channels, 22); wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * block, 28); wav.writeUInt16LE(block, 32);
  wav.writeUInt16LE(bits, 34); wav.write('data', 36); wav.writeUInt32LE(dataSize, 40);
  return wav;
}

const output = pcmWav();
const calls: Array<{text:string;speaker:'female'|'male';pace:number}> = [];
const adapter = createNawaSpeechProviderAdapter(async (input) => { calls.push(input); return output; });
assert.equal(adapter.providerId, NAWA_PROVIDER_ID);
assert.equal(adapter.modelId, NAWA_MODEL_ID);
assert.deepEqual(adapter.allowedVoiceIds, ['ur_female', 'ur_male']);
const female = await adapter.generate({ text: '  السلام علیکم  ', voiceId: 'ur_female', language: 'ur-PK' });
assert.equal(female.bytes, output);
assert.deepEqual(calls[0], { text: 'السلام علیکم', speaker: 'female', pace: 1 });
await adapter.generate({ text: 'آپ کیسے ہیں؟', voiceId: 'ur_male', language: 'ur' });
assert.deepEqual(calls[1], { text: 'آپ کیسے ہیں؟', speaker: 'male', pace: 1 });
await adapter.generate({ text: 'ذرا آہستہ بولیں۔', voiceId: 'ur_male', language: 'ur', pace: 0.92 });
assert.deepEqual(calls[2], { text: 'ذرا آہستہ بولیں۔', speaker: 'male', pace: 0.92 });
await assert.rejects(() => adapter.generate({ text: 'سلام', voiceId: 'ur_female', language: 'ur', pace: 1.09 }), /pace/);
await assert.rejects(() => adapter.generate({ text: 'Hello', voiceId: 'ur_female', language: 'en' }), /Urdu/);
await assert.rejects(() => adapter.generate({ text: 'سلام', voiceId: 'unknown', language: 'ur' }), /ur_female or ur_male/);
await assert.rejects(() => adapter.generate({ text: 'سلام', voiceId: 'ur_female', language: 'ur', style: 'angry' }), /does not support expressive/);
await assert.rejects(() => adapter.generate({ text: 'x'.repeat(1001), voiceId: 'ur_female', language: 'ur' }), /1000 characters/);
const badRate = createNawaSpeechProviderAdapter(async () => pcmWav(16_000));
await assert.rejects(() => badRate.generate({ text: 'سلام', voiceId: 'ur_female', language: 'ur' }), /22.05 kHz/);
const stereo = createNawaSpeechProviderAdapter(async () => pcmWav(22_050, 2));
await assert.rejects(() => stereo.generate({ text: 'سلام', voiceId: 'ur_female', language: 'ur' }), /22.05 kHz/);
console.log('Nawa Urdu TTS adapter contract tests passed.');
