import assert from 'node:assert/strict';
import { resolveVoiceProfileRevision } from './voiceProfileRevision.ts';
const base = { id: 'char_001', voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 1, voiceProfileName: 'Ayesha', voiceAgeCategory: 'adult' as const, voiceTone: 'Warm Urdu', voiceDeliveryStyle: 'calm', voiceProviderRef: 'human-actor-direct', voiceConsentVerified: true };
assert.deepEqual(resolveVoiceProfileRevision(base, { voiceTone: 'Warm Urdu' }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 1 });
assert.deepEqual(resolveVoiceProfileRevision(base, { voiceTone: 'Deep Urdu' }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 2 });
assert.deepEqual(resolveVoiceProfileRevision(base, { voiceProviderRef: 'Kore' }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 2 }, 'changing the provider voice must advance the persistent voice revision');
assert.deepEqual(resolveVoiceProfileRevision({ ...base, voiceProviderRef: 'Kore', voiceProfileRevision: 4 }, { voiceProviderRef: 'Kore' }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 4 }, 'an unchanged provider voice must preserve the revision');
assert.equal(resolveVoiceProfileRevision({ ...base, voiceProfileRevision: 7 }, { voiceProfileName: 'Ayesha v2', voiceDeliveryStyle: 'dramatic' }).voiceProfileRevision, 8);
assert.deepEqual(resolveVoiceProfileRevision({ ...base, voiceProfileId: undefined, voiceProfileRevision: undefined }, {}), { voiceProfileId: 'voice_char_001', voiceProfileRevision: 1 });
assert.deepEqual(resolveVoiceProfileRevision(base, { voicePitchSemitones: 2 }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 2 }, 'changing saved pitch must advance the voice revision');
assert.deepEqual(resolveVoiceProfileRevision(base, { voicePlaybackRate: 0.96 }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 2 }, 'changing saved playback rate must advance the voice revision');
console.log('Voice profile identity and revision tests passed.');

assert.deepEqual(resolveVoiceProfileRevision(base, { voiceAgeCategory: 'elder' }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 2 }, 'changing the age-based voice profile must advance its revision');
