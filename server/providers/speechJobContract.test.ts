import assert from 'node:assert/strict';
import { buildSpeakerIdentityKey, validateSpeechJobRequest } from './speechJobContract.ts';

const base = {
  projectId: 'project_1',
  episodeId: 'episode_1',
  sceneId: 'scene_1',
  permanentCharacterCode: 'CHAR_001',
  voiceProfileId: 'voice_001',
  voiceProfileRevision: 1,
  language: 'ur-PK',
  text: 'السلام علیکم، یہ ایک آزمائشی مکالمہ ہے۔',
  voice: 'Kore',
  style: 'warm dramatic narration',
};
const first = validateSpeechJobRequest(base);
assert.equal(first.language, 'ur-PK');
assert.equal(first.text, base.text);
assert.match(first.speakerIdentityKey, /^[a-f0-9]{64}$/);
assert.equal(
  first.speakerIdentityKey,
  buildSpeakerIdentityKey('CHAR_001', 'voice_001', 1, 'Kore', 'ur-PK'),
);
assert.equal(
  validateSpeechJobRequest({ ...base, language: 'UR-pk' }).speakerIdentityKey,
  first.speakerIdentityKey,
);
assert.notEqual(
  validateSpeechJobRequest({ ...base, voice: 'Puck' }).speakerIdentityKey,
  first.speakerIdentityKey,
);
const nextEpisode = validateSpeechJobRequest({ ...base, episodeId: 'episode_20', sceneId: 'scene_8' });
assert.equal(nextEpisode.speakerIdentityKey, first.speakerIdentityKey);
assert.notEqual(
  buildSpeakerIdentityKey('CHAR_001', 'voice_001', 1, 'Kore', 'ur-PK', 'nawa', 'nawa-tts-onnx'),
  first.speakerIdentityKey,
);
assert.notEqual(
  buildSpeakerIdentityKey('CHAR_001', 'voice_001', 1, 'Kore', 'ur-PK', 'gemini', 'different-model'),
  first.speakerIdentityKey,
);
assert.equal(
  buildSpeakerIdentityKey('CHAR_001', 'voice_001', 1, 'Kore', 'ur-PK', 'nawa', 'nawa-tts-onnx'),
  buildSpeakerIdentityKey('CHAR_001', 'voice_001', 1, 'Kore', 'ur-PK', 'nawa', 'nawa-tts-onnx'),
);
assert.throws(
  () => buildSpeakerIdentityKey('CHAR_001', 'voice_001', 1, 'Kore', 'ur-PK', 'Bad Provider', 'nawa-tts-onnx'),
  /provider identity/,
);
const changedRevision = validateSpeechJobRequest({ ...base, voiceProfileRevision: 2 });
assert.notEqual(changedRevision.speakerIdentityKey, first.speakerIdentityKey);
assert.throws(() => validateSpeechJobRequest({ ...base, permanentCharacterCode: '../other' }), /permanentCharacterCode/);
assert.throws(() => validateSpeechJobRequest({ ...base, voiceProfileId: '' }), /voiceProfileId/);
assert.throws(() => validateSpeechJobRequest({ ...base, voiceProfileRevision: 0 }), /revision/);
assert.throws(() => validateSpeechJobRequest({ ...base, language: 'Urdu' }), /BCP-47/);
assert.throws(() => validateSpeechJobRequest({ ...base, text: '   ' }), /Speech text/);
assert.throws(() => validateSpeechJobRequest({ ...base, text: 'x'.repeat(4001) }), /4000/);
assert.throws(() => validateSpeechJobRequest({ ...base, voice: '../voice' }), /voice name/);
assert.throws(() => validateSpeechJobRequest({ ...base, sceneId: undefined }), /sceneId/);
assert.throws(() => validateSpeechJobRequest({ ...base, providerId: 'nawa', modelId: 'nawa-tts-onnx' }), /not approved/);
assert.throws(() => validateSpeechJobRequest({ ...base, providerId: 'gemini', modelId: 'different-model' }), /not approved/);
assert.equal(first.providerId, 'gemini');
assert.equal(first.modelId, 'gemini-3.8-flash-tts');
assert.throws(() => validateSpeechJobRequest(null), /object/);
console.log('Speech job contract and cross-episode speaker identity tests passed.');
