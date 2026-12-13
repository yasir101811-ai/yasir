import assert from 'node:assert/strict';
import { decodeVerifiedWav, MAX_SPEECH_AUDIO_BYTES, readVerifiedWavInfo } from './speechWav.ts';

function wav(): Buffer {
  const bytes = Buffer.alloc(46);
  bytes.write('RIFF', 0, 'ascii'); bytes.writeUInt32LE(38, 4);
  bytes.write('WAVE', 8, 'ascii'); bytes.write('fmt ', 12, 'ascii');
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8_000, 24); bytes.writeUInt32LE(8_000, 28);
  bytes.writeUInt16LE(1, 32); bytes.writeUInt16LE(8, 34);
  bytes.write('data', 36, 'ascii'); bytes.writeUInt32LE(2, 40);
  bytes[44] = 128; bytes[45] = 129;
  return bytes;
}
const valid = wav();
assert.deepEqual(decodeVerifiedWav(valid.toString('base64')), valid);
assert.deepEqual(readVerifiedWavInfo(valid), {
  audioFormat: 1, channels: 1, sampleRateHz: 8_000, bitsPerSample: 8,
});
assert.equal(MAX_SPEECH_AUDIO_BYTES, 10 * 1024 * 1024);
assert.throws(() => decodeVerifiedWav('not-base64'), /base64|oversized/);
assert.throws(() => decodeVerifiedWav(Buffer.from('RIFFxxxxNOPE').toString('base64')), /WAV/);
const wrongLength = Buffer.from(valid); wrongLength.writeUInt32LE(999, 4);
assert.throws(() => decodeVerifiedWav(wrongLength.toString('base64')), /WAV/);
const wrongByteRate = Buffer.from(valid); wrongByteRate.writeUInt32LE(7_999, 28);
assert.throws(() => decodeVerifiedWav(wrongByteRate.toString('base64')), /WAV/);
const missingData = Buffer.from(valid); missingData.write('JUNK', 36, 'ascii');
assert.throws(() => decodeVerifiedWav(missingData.toString('base64')), /WAV/);
const duplicateFormat = Buffer.from(valid); duplicateFormat.write('fmt ', 36, 'ascii');
assert.throws(() => decodeVerifiedWav(duplicateFormat.toString('base64')), /format chunk/);
const trailingByte = Buffer.concat([valid, Buffer.from([0])]); trailingByte.writeUInt32LE(trailingByte.length - 8, 4);
assert.throws(() => decodeVerifiedWav(trailingByte.toString('base64')), /WAV/);
console.log('Provider-neutral WAV validation tests passed.');
