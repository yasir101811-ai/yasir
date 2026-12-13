import assert from 'node:assert/strict';
import {
  decodeVerifiedWav,
  generateGeminiSpeech,
  GEMINI_PREBUILT_VOICES,
  MAX_TTS_AUDIO_BYTES,
  MAX_TTS_TEXT_CHARACTERS,
  validateSpeechRequest,
} from './ttsProvider.ts';

function wav(): Buffer {
  const bytes = Buffer.alloc(46);
  bytes.write('RIFF', 0, 'ascii');
  bytes.writeUInt32LE(38, 4);
  bytes.write('WAVE', 8, 'ascii');
  bytes.write('fmt ', 12, 'ascii');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(24000, 24);
  bytes.writeUInt32LE(48000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'ascii');
  bytes.writeUInt32LE(2, 40);
  bytes.writeUInt16LE(0, 44);
  return bytes;
}

assert.equal(GEMINI_PREBUILT_VOICES.size, 30);
assert.deepEqual(validateSpeechRequest({ text: '  سلام دنیا  ', voice: 'Kore' }), {
  text: 'سلام دنیا',
  voice: 'Kore',
});
assert.throws(() => validateSpeechRequest({ text: '', voice: 'Kore' }), /1 to 4000/);
assert.throws(() => validateSpeechRequest({ text: 'x'.repeat(MAX_TTS_TEXT_CHARACTERS + 1), voice: 'Kore' }), /1 to 4000/);
assert.throws(() => validateSpeechRequest({ text: 'hello', voice: '../bad' }), /supported Gemini prebuilt voice/);
assert.throws(() => validateSpeechRequest({ text: 'hello', voice: 'Phoebe' }), /supported Gemini prebuilt voice/);
assert.throws(() => validateSpeechRequest({ text: 'سلام', voice: 'Kore', languageCode: 'ur-PK' }), /automatic language detection/);
assert.throws(() => validateSpeechRequest({ text: 'hello', voice: 'Kore', style: 'x'.repeat(1_001) }), /1000 characters/);
assert.throws(() => decodeVerifiedWav('not base64!'), /invalid base64/);
assert.throws(() => decodeVerifiedWav(Buffer.from('not a wav').toString('base64')), /valid WAV/);
const malformedWav = wav();
malformedWav.writeUInt32LE(1, 4);
assert.throws(() => decodeVerifiedWav(malformedWav.toString('base64')), /structurally valid WAV/);
const truncatedWav = wav();
truncatedWav.writeUInt32LE(100, 40);
assert.throws(() => decodeVerifiedWav(truncatedWav.toString('base64')), /chunk outside the file boundary/);
const emptyWav = wav().subarray(0, 44);
emptyWav.writeUInt32LE(0, 40);
emptyWav.writeUInt32LE(36, 4);
assert.throws(() => decodeVerifiedWav(emptyWav.toString('base64')), /incomplete WAV audio stream/);
assert.ok(MAX_TTS_AUDIO_BYTES > 0);

const expected = wav();
let captured: unknown;
const generated = await generateGeminiSpeech(
  { text: 'السلام علیکم', voice: 'Kore', style: 'warm and calm' },
  {
    interactions: {
      async create(input: unknown) {
        captured = input;
        return { output_audio: { data: expected.toString('base64') } };
      },
    },
  },
);
assert.equal(generated.mimeType, 'audio/wav');
assert.equal(generated.model, 'gemini-3.8-flash-tts');
assert.deepEqual(generated.bytes, expected);
assert.ok(captured && typeof captured === 'object');
assert.equal((captured as { model: string }).model, 'gemini-3.8-flash-tts');
const request = captured as { model: string; input: Array<{ type: string; content: Array<{ type: string; text: string; annotations?: Array<{ type: string; style: string }> }> }>; response_format: { type: string }; generation_config: { speech_config: Array<{ voice: string }> } };
assert.equal(request.input[0].type, 'user_input');
assert.equal(request.input[0].content[0].text, 'السلام علیکم');
assert.deepEqual(request.input[0].content[0].annotations, [{ type: 'speech_metadata', style: 'warm and calm' }]);
assert.deepEqual(request.response_format, { type: 'audio' });
assert.deepEqual(request.generation_config.speech_config, [{ voice: 'Kore' }]);

await assert.rejects(
  generateGeminiSpeech({ text: 'hello', voice: 'Kore' }, {
    interactions: { async create() { return { output_audio: { data: 'not base64!' } }; } },
  }),
  /invalid base64 or oversized audio/,
);

console.log('TTS provider adapter tests passed (request bounds, documented Interactions API shape, and base64/WAV verification).');
