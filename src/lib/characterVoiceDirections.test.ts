import assert from 'node:assert/strict';
import { buildCharacterVoiceStyle, CHARACTER_PROVIDER_VOICE_MAP, CHARACTER_VOICE_DIRECTIONS, getCharacterProviderVoice, getCharacterVoiceDirection } from './characterVoiceDirections.ts';

assert.equal(CHARACTER_VOICE_DIRECTIONS.length, 10);
assert.equal(new Set(CHARACTER_VOICE_DIRECTIONS.map((item) => item.id)).size, 10);
assert.equal(new Set(CHARACTER_VOICE_DIRECTIONS.map((item) => item.instruction)).size, 10);
assert.equal(Object.keys(CHARACTER_PROVIDER_VOICE_MAP).length, 10);
assert.equal(new Set(Object.values(CHARACTER_PROVIDER_VOICE_MAP)).size, 10, 'each preset must map to a distinct provider voice');
for (const direction of CHARACTER_VOICE_DIRECTIONS) {
  assert.ok(direction.label.length > 0);
  assert.ok(direction.instruction.length > 0);
  assert.ok(buildCharacterVoiceStyle(direction.id).length <= 200);
  assert.equal(getCharacterVoiceDirection(direction.id).id, direction.id);
  assert.equal(getCharacterProviderVoice(direction.id), CHARACTER_PROVIDER_VOICE_MAP[direction.id]);
  assert.equal(buildCharacterVoiceStyle(direction.id), buildCharacterVoiceStyle(direction.id), 'same character profile must produce stable direction');
}
assert.match(buildCharacterVoiceStyle('warm-lead', 'اداسی'), /Scene emotion/);
assert.throws(() => getCharacterVoiceDirection('celebrity-imitation'), /Unknown/);
assert.throws(() => getCharacterProviderVoice('celebrity-imitation'), /Unknown/);
console.log('Ten original Urdu character voice direction presets passed.');
