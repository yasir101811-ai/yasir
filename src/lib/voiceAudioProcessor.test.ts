import assert from 'node:assert/strict';
import { normalizeVoiceAudioSettings } from './voiceAudioProcessor';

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

console.log('Voice audio processing settings tests passed.');
