import assert from 'node:assert/strict';
import { resolveCharacterVoiceProfile } from './characterVoiceProfile.ts';

const base = {
  id: 'character_1',
  permanentCharacterCode: 'CHAR_001',
  voiceProfileId: 'voice_character_1',
  voiceProfileRevision: 3,
  voiceProviderRef: 'ur_female',
  voiceAgeCategory: 'adult',
  voicePitchSemitones: 2,
  voicePlaybackRate: 1.04,
};

{
  const profile = resolveCharacterVoiceProfile(base);
  assert.equal(profile.baseVoiceId, 'ur_female');
  assert.equal(profile.nawaVoiceId, 'ur_female');
  assert.equal(profile.pitchSemitones, 2);
  assert.equal(profile.playbackRate, 1.04);
  assert.equal(profile.voiceProfileRevision, 3);
  assert.equal(Object.isFrozen(profile), true);
}
{
  const profile = resolveCharacterVoiceProfile({
    ...base, voiceProviderRef: 'ur_male', voicePitchSemitones: undefined,
    voicePlaybackRate: undefined, voiceAgeCategory: undefined,
  });
  assert.equal(profile.baseVoiceId, 'ur_male');
  assert.equal(profile.nawaVoiceId, 'ur_male');
  assert.equal(profile.pitchSemitones, 0);
  assert.equal(profile.playbackRate, 1);
  assert.equal(profile.ageCategory, 'adult');
}
for (const patch of [
  { voiceProviderRef: 'Kore' },
  { voiceProfileRevision: 0 },
  { voicePitchSemitones: 4.5 },
  { voicePitchSemitones: -5 },
  { voicePlaybackRate: 0.87 },
  { voicePlaybackRate: 1.09 },
  { voicePlaybackRate: Number.NaN },
  { voiceAgeCategory: 'unknown' },
  { permanentCharacterCode: 'bad code' },
]) {
  assert.throws(() => resolveCharacterVoiceProfile({ ...base, ...patch }));
}
assert.throws(() => resolveCharacterVoiceProfile(null));
console.log('Trusted character voice profile resolver tests passed.');
