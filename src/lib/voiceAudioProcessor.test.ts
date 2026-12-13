import assert from 'node:assert/strict';
import { normalizeVoiceAudioSettings } from './voiceAudioSettings';
import { encodePcmWav } from './voiceAudioProcessor';

assert.deepEqual(normalizeVoiceAudioSettings({ pitchShift: 0, speed: 1 }), {
  speed: 1,
  pitchSemitones: 0,
});
assert.deepEqual(normalizeVoiceAudioSettings({ pitchShift: 0.116, speed: 1.5 }), {
  speed: 1.08,
  pitchSemitones: 2,
});
assert.deepEqual(normalizeVoiceAudioSettings({ pitchShift: -0.116, speed: 0.5 }), {
  speed: 0.88,
  pitchSemitones: -2,
});
assert.deepEqual(normalizeVoiceAudioSettings({ pitchShift: 1, speed: 1 }), {
  speed: 1,
  pitchSemitones: 4,
});
assert.throws(() => normalizeVoiceAudioSettings({ pitchShift: Number.NaN, speed: 1 }), /valid numbers/);
assert.throws(() => normalizeVoiceAudioSettings({ pitchShift: 0, speed: Number.POSITIVE_INFINITY }), /valid numbers/);

function fakeAudio(sampleRate: number, channels: Float32Array[]) {
  return {
    sampleRate,
    length: channels[0]?.length ?? 0,
    numberOfChannels: channels.length,
    getChannelData: (index: number) => channels[index],
  } as unknown as AudioBuffer;
}

const mono = encodePcmWav(fakeAudio(22_050, [new Float32Array([-1, -0.5, 0, 0.5, 1])]));
assert.equal(mono.type, 'audio/wav');
const monoBytes = new DataView(await mono.arrayBuffer());
assert.equal(monoBytes.getUint32(24, true), 22_050);
assert.equal(monoBytes.getUint16(22, true), 1);
assert.equal(monoBytes.getUint16(34, true), 16);
assert.equal(monoBytes.getUint32(40, true), 10);
assert.equal(monoBytes.getInt16(44, true), -32768);
assert.equal(monoBytes.getInt16(52, true), 32767);

const stereo = encodePcmWav(fakeAudio(48_000, [
  new Float32Array([0.25, -0.25]),
  new Float32Array([0.75, -0.75]),
]));
const stereoBytes = new DataView(await stereo.arrayBuffer());
assert.equal(stereoBytes.getUint16(22, true), 2);
assert.equal(stereoBytes.getUint32(24, true), 48_000);
assert.equal(stereoBytes.getUint32(40, true), 8);
assert.equal(stereoBytes.getInt16(44, true), 8191);
assert.equal(stereoBytes.getInt16(46, true), 24575);

assert.throws(() => encodePcmWav(fakeAudio(7_999, [new Float32Array([0.1])])), /invalid WAV dimensions/);
assert.throws(() => encodePcmWav(fakeAudio(192_001, [new Float32Array([0.1])])), /invalid WAV dimensions/);
assert.throws(() => encodePcmWav(fakeAudio(22_050, [])), /invalid WAV dimensions/);
assert.throws(() => encodePcmWav(fakeAudio(22_050, [new Float32Array([])])), /invalid WAV dimensions/);

console.log('Voice audio processing settings and PCM WAV encoding tests passed.');
