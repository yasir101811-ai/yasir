import assert from 'node:assert/strict';
import {
  createSpeechProviderRegistry,
  SPEECH_PROVIDER_POLICY,
  MAX_SPEECH_STYLE_CHARACTERS,
  validateSpeechProviderOutput,
  validateSpeechProviderRequest,
  type SpeechProviderAdapter,
} from './speechProviderContract.ts';

function wav(sampleRate: number, channels = 1, audioFormat = 1, bitsPerSample = 8) {
  const blockAlign = channels * bitsPerSample / 8;
  const dataSize = blockAlign * 2;
  const bytes = Buffer.alloc(44 + dataSize);
  bytes.write('RIFF', 0, 'ascii'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVE', 8, 'ascii');
  bytes.write('fmt ', 12, 'ascii'); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(audioFormat, 20);
  bytes.writeUInt16LE(channels, 22); bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * blockAlign, 28); bytes.writeUInt16LE(blockAlign, 32);
  bytes.writeUInt16LE(bitsPerSample, 34); bytes.write('data', 36, 'ascii');
  bytes.writeUInt32LE(dataSize, 40);
  return bytes;
}
assert.equal(SPEECH_PROVIDER_POLICY.every((entry) => !entry.enabled), true);
const disabledRegistry = createSpeechProviderRegistry(SPEECH_PROVIDER_POLICY, []);
assert.throws(() => disabledRegistry.resolve('nawa', 'nawa-tts-onnx', 'ur_female'), /pending|not verified/);
assert.deepEqual(validateSpeechProviderRequest({
  text: '  السلام علیکم  ', voiceId: 'ur_female', language: 'ur-PK',
}), { text: 'السلام علیکم', voiceId: 'ur_female', language: 'ur-PK' });
assert.throws(() => validateSpeechProviderRequest({ text: '', voiceId: 'ur_female', language: 'ur-PK' }), /Speech text/);
assert.throws(() => validateSpeechProviderRequest({ text: 'سلام', voiceId: '../voice', language: 'ur-PK' }), /voice ID/);
assert.throws(() => validateSpeechProviderRequest({ text: 'سلام', voiceId: 'ur_female', language: 'Urdu' }), /BCP-47/);
assert.deepEqual(validateSpeechProviderRequest({ text: 'سلام', voiceId: 'ur_female', language: 'ur', pace: 0.92 }), { text: 'سلام', voiceId: 'ur_female', language: 'ur', pace: 0.92 });
assert.throws(() => validateSpeechProviderRequest({ text: 'سلام', voiceId: 'ur_female', language: 'ur', pace: 0.87 }), /pace/);
assert.throws(() => validateSpeechProviderRequest({ text: 'سلام', voiceId: 'ur_female', language: 'ur', pace: Number.NaN }), /pace/);
assert.throws(() => validateSpeechProviderRequest({ text: 'سلام', voiceId: 'ur_female', language: 'ur-PK', style: 12 as unknown as string }), /must be text/);
assert.equal(MAX_SPEECH_STYLE_CHARACTERS, 1_000);
const longStyle = 'x'.repeat(MAX_SPEECH_STYLE_CHARACTERS);
assert.equal(validateSpeechProviderRequest({ text: 'سلام', voiceId: 'ur_female', language: 'ur-PK', style: longStyle }).style, longStyle);
assert.throws(() => validateSpeechProviderRequest({ text: 'سلام', voiceId: 'ur_female', language: 'ur-PK', style: 'x'.repeat(MAX_SPEECH_STYLE_CHARACTERS + 1) }), /1000 characters/);

const adapter: SpeechProviderAdapter = {
  providerId: 'test-local', modelId: 'test-urdu-1', outputMimeType: 'audio/wav',
  sampleRateHz: 22_050, allowedVoiceIds: ['ur_male', 'ur_female'],
  async generate() {
    return {
      bytes: wav(22_050), mimeType: 'audio/wav', sampleRateHz: 22_050,
      providerId: 'test-local', modelId: 'test-urdu-1',
    };
  },
};
const policy = [{
  providerId: 'test-local', modelId: 'test-urdu-1',
  voiceIds: ['ur_male', 'ur_female'], enabled: true,
}];
const registry = createSpeechProviderRegistry(policy, [adapter]);
assert.equal(registry.resolve('test-local', 'test-urdu-1', 'ur_female'), adapter);
assert.throws(() => registry.resolve('test-local', 'test-urdu-1', 'admin'), /not approved/);
assert.throws(() => registry.resolve('other', 'test-urdu-1', 'ur_female'), /not approved/);
assert.throws(() => createSpeechProviderRegistry(policy, []), /no matching adapter/);
assert.throws(() => createSpeechProviderRegistry(policy, [{
  ...adapter, allowedVoiceIds: ['ur_male'],
}]), /capabilities/);
assert.throws(() => createSpeechProviderRegistry(policy, [adapter, adapter]), /Duplicate speech provider adapter/);
const valid = {
  bytes: wav(22_050), mimeType: 'audio/wav' as const, sampleRateHz: 22_050,
  providerId: 'test-local', modelId: 'test-urdu-1',
};
assert.equal(validateSpeechProviderOutput(valid, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), valid);
assert.throws(() => validateSpeechProviderOutput({ ...valid, providerId: 'spoofed' }, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), /does not match/);
assert.throws(() => validateSpeechProviderOutput({ ...valid, bytes: wav(8_000) }, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), /sample rate/);
assert.throws(() => validateSpeechProviderOutput({ ...valid, bytes: wav(22_050, 2) }, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), /mono/);
assert.throws(() => validateSpeechProviderOutput({ ...valid, bytes: wav(22_050, 1, 3, 16) }, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), /32-bit/);
const validFloat32 = {
  ...valid,
  bytes: wav(22_050, 1, 3, 32),
};
assert.equal(validateSpeechProviderOutput(validFloat32, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), validFloat32);
const validPcm16 = {
  ...valid,
  bytes: wav(22_050, 1, 1, 16),
};
assert.equal(validateSpeechProviderOutput(validPcm16, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), validPcm16);
assert.throws(() => validateSpeechProviderOutput({
  ...valid, bytes: wav(22_050, 1, 3, 64),
}, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), /unsupported|incomplete/);
console.log('Provider-neutral speech contract tests passed (closed allowlist, adapter capability matching, and output identity checks).');
