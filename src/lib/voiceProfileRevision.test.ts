import assert from 'node:assert/strict';
import { resolveVoiceProfileRevision } from './voiceProfileRevision.ts';
const base = { id: 'char_001', voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 1, voiceProfileName: 'Ayesha', voiceTone: 'Warm Urdu', voiceDeliveryStyle: 'calm', voiceProviderRef: 'human-actor-direct', voiceConsentVerified: true };
assert.deepEqual(resolveVoiceProfileRevision(base, { voiceTone: 'Warm Urdu' }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 1 });
assert.deepEqual(resolveVoiceProfileRevision(base, { voiceTone: 'Deep Urdu' }), { voiceProfileId: 'voice_permanent_001', voiceProfileRevision: 2 });
assert.equal(resolveVoiceProfileRevision({ ...base, voiceProfileRevision: 7 }, { voiceProfileName: 'Ayesha v2', voiceDeliveryStyle: 'dramatic' }).voiceProfileRevision, 8);
assert.deepEqual(resolveVoiceProfileRevision({ ...base, voiceProfileId: undefined, voiceProfileRevision: undefined }, {}), { voiceProfileId: 'voice_char_001', voiceProfileRevision: 1 });
console.log('Voice profile identity and revision tests passed.');
