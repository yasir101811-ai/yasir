import assert from 'node:assert/strict';
import { resolveCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { generateNawaCharacterDialogue } from './nawaCharacterSpeechExecution.ts';
import type { SpeechProviderAdapter } from './speechProviderContract.ts';

function wav() {
  const out = Buffer.alloc(48);
  out.write('RIFF', 0); out.writeUInt32LE(40, 4); out.write('WAVE', 8);
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22); out.writeUInt32LE(22050, 24);
  out.writeUInt32LE(44100, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(4, 40);
  return out;
}
const profile = resolveCharacterVoiceProfile({
  id: 'character_2', permanentCharacterCode: 'CHAR_002',
  voiceProfileId: 'voice_character_2', voiceProfileRevision: 4,
  voiceProviderRef: 'ur_female', voicePitchSemitones: 2, voicePlaybackRate: 0.96,
});
let received: unknown;
const output = { bytes: wav(), mimeType: 'audio/wav' as const, sampleRateHz: 22050,
  providerId: 'nawa', modelId: 'nawa-tts-onnx' };
const adapter: SpeechProviderAdapter = {
  providerId: 'nawa', modelId: 'nawa-tts-onnx', outputMimeType: 'audio/wav',
  sampleRateHz: 22050, allowedVoiceIds: ['ur_female', 'ur_male'],
  async generate(request) { received = request; return output; },
};
const result = await generateNawaCharacterDialogue(profile, '  یہ ایک آزمائشی مکالمہ ہے۔  ', adapter);
assert.deepEqual(received, { text: 'یہ ایک آزمائشی مکالمہ ہے۔', voiceId: 'ur_female', language: 'ur-PK', pace: 0.96 });
assert.equal(result, output);
const wrongAdapter: SpeechProviderAdapter = { ...adapter, providerId: 'gemini' };
await assert.rejects(() => generateNawaCharacterDialogue(profile, 'سلام', wrongAdapter), /approved Nawa adapter/);
const badOutputAdapter: SpeechProviderAdapter = { ...adapter, async generate() { return { ...output, providerId: 'gemini' }; } };
await assert.rejects(() => generateNawaCharacterDialogue(profile, 'سلام', badOutputAdapter), /approved audio contract/);
console.log('Nawa character dialogue execution integration tests passed.');
