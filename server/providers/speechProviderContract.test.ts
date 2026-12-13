import assert from 'node:assert/strict';
import {
  createSpeechProviderRegistry,
  SPEECH_PROVIDER_POLICY,
  validateSpeechProviderOutput,
  validateSpeechProviderRequest,
  type SpeechProviderAdapter,
} from './speechProviderContract.ts';

assert.equal(SPEECH_PROVIDER_POLICY.every((entry) => !entry.enabled), true);
const disabledRegistry = createSpeechProviderRegistry(SPEECH_PROVIDER_POLICY, []);
assert.throws(() => disabledRegistry.resolve('nawa', 'nawa-tts-onnx', 'ur_female'), /pending|not verified/);
assert.deepEqual(validateSpeechProviderRequest({
  text: '  السلام علیکم  ', voiceId: 'ur_female', language: 'ur-PK',
}), { text: 'السلام علیکم', voiceId: 'ur_female', language: 'ur-PK' });
assert.throws(() => validateSpeechProviderRequest({ text: '', voiceId: 'ur_female', language: 'ur-PK' }), /Speech text/);
assert.throws(() => validateSpeechProviderRequest({ text: 'سلام', voiceId: '../voice', language: 'ur-PK' }), /voice ID/);
assert.throws(() => validateSpeechProviderRequest({ text: 'سلام', voiceId: 'ur_female', language: 'Urdu' }), /BCP-47/);

const adapter: SpeechProviderAdapter = {
  providerId: 'test-local', modelId: 'test-urdu-1', outputMimeType: 'audio/wav',
  sampleRateHz: 22_050, allowedVoiceIds: ['ur_male', 'ur_female'],
  async generate() {
    return {
      bytes: Buffer.alloc(44), mimeType: 'audio/wav', sampleRateHz: 22_050,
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
  bytes: Buffer.alloc(44), mimeType: 'audio/wav' as const, sampleRateHz: 22_050,
  providerId: 'test-local', modelId: 'test-urdu-1',
};
assert.equal(validateSpeechProviderOutput(valid, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), valid);
assert.throws(() => validateSpeechProviderOutput({ ...valid, providerId: 'spoofed' }, {
  providerId: 'test-local', modelId: 'test-urdu-1', sampleRateHz: 22_050,
}), /does not match/);
console.log('Provider-neutral speech contract tests passed (closed allowlist, adapter capability matching, and output identity checks).');
