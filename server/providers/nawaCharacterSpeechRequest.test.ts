import assert from 'node:assert/strict';
import { resolveCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { buildNawaCharacterSpeechRequest } from './nawaCharacterSpeechRequest.ts';

const profile = resolveCharacterVoiceProfile({
  id: 'character_1',
  permanentCharacterCode: 'CHAR_001',
  voiceProfileId: 'voice_character_1',
  voiceProfileRevision: 2,
  voiceProviderRef: 'ur_male',
  voicePitchSemitones: -2,
  voicePlaybackRate: 0.94,
});
const request = buildNawaCharacterSpeechRequest(profile, '  السلام علیکم  ');
assert.deepEqual(request, {
  text: 'السلام علیکم',
  voiceId: 'ur_male',
  language: 'ur-PK',
  pace: 0.94,
});
assert.equal(Object.isFrozen(request), true);
assert.throws(() => buildNawaCharacterSpeechRequest(profile, ' '), /1 to 1000/);
assert.throws(() => buildNawaCharacterSpeechRequest(profile, 'x'.repeat(1001)), /1 to 1000/);
assert.throws(() => buildNawaCharacterSpeechRequest({
  ...profile, nawaVoiceId: 'ur_female',
}, 'سلام'), /valid resolved/);
console.log('Nawa character request mapping tests passed.');
