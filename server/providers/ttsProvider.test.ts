import assert from 'node:assert/strict';
import {
  decodeVerifiedWav,
  generateGeminiSpeech,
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

assert.deepEqual(validateSpeechRequest({ text: '  سلام دنیا  ', voice: 'Kore' }), {
  text: 'سلام دنیا',
  voice: 'Kore',
  languageCode: 'ur-PK',
});
assert.throws(() => validateSpeechRequest({ text: '', voice: 'Kore' }), /1 to 4000/);
assert.throws(() => validateSpeechRequest({ text: 'x'.repeat(MAX_TTS_TEXT_CHARACTERS + 1), voice: 'Kore' }), /1 to 4000/);
assert.throws(() => validateSpeechRequest({ text: 'hello', voice: '../bad' }), /voice name/);
assert.throws(() => validateSpeechRequest({ text: 'hello', voice: 'Kore', style: 'x'.repeat(201) }), /200 characters/);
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
    models: {
      async generateContent(input: unknown) {
        captured = input;
        return { candidates: [{ content: { parts: [{ inlineData: { data: expected.toString('base64'), mimeType: 'audio/wav' } }] } }] };
      },
    },
  },
);
assert.equal(generated.mimeType, 'audio/wav');
assert.equal(generated.model, 'gemini-3.8-flash-tts');
assert.deepEqual(generated.bytes, expected);
assert.ok(captured && typeof captured === 'object');
assert.equal((captured as { model: string }).model, 'gemini-3.8-flash-tts');
const request = captured as { contents: Array<{ parts: Array<{ text: string; speechMetadata?: { style: string } }> }>; config: { responseModalities: string[]; speechConfig: { languageCode: string; voiceConfig: { voice: string } } } };
assert.equal(request.contents[0].parts[0].text, 'السلام علیکم');
assert.equal(request.contents[0].parts[0].speechMetadata?.style, 'warm and calm');
assert.deepEqual(request.config.responseModalities, ['AUDIO']);
assert.equal(request.config.speechConfig.languageCode, 'ur-PK');
assert.equal(request.config.speechConfig.voiceConfig.voice, 'Kore');

await assert.rejects(
  generateGeminiSpeech({ text: 'hello', voice: 'Kore' }, {
    models: { async generateContent() { return { candidates: [{ content: { parts: [{ inlineData: { data: wav().toString('base64'), mimeType: 'audio/mpeg' } }] } }] }; } },
  }),
  /Unsupported TTS audio MIME type/,
);

console.log('TTS provider adapter tests passed (request bounds, base64/WAV verification, SDK request, and MIME rejection).');
