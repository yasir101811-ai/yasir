import assert from 'node:assert/strict';
import { getLocalUrduVoiceSettings, getLocalUrduVoiceVariantIds, inferVoiceAgeCategory } from './localUrduVoiceVariants.ts';

const ids = getLocalUrduVoiceVariantIds();
assert.equal(ids.length, 10);
assert.equal(new Set(ids).size, 10);

for (const id of ids) {
  for (const baseVoice of ['ur_male', 'ur_female'] as const) {
    const first = getLocalUrduVoiceSettings(id, baseVoice);
    const second = getLocalUrduVoiceSettings(id, baseVoice);
    assert.deepEqual(first, second, 'voice settings must remain deterministic for a character');
    assert.equal(first.baseVoice, baseVoice);
    assert.ok(first.pitchShift >= -0.12 && first.pitchShift <= 0.12, 'pitch shift must remain conservative');
    assert.ok(first.speed >= 0.94 && first.speed <= 1.06, 'speed must remain in a natural range');
    assert.ok(Number.isSafeInteger(first.seed) && first.seed > 0);
  }
}

const male = ids.map((id) => getLocalUrduVoiceSettings(id, 'ur_male'));
const female = ids.map((id) => getLocalUrduVoiceSettings(id, 'ur_female'));
assert.equal(new Set(male.map((voice) => voice.pitchShift)).size, 10);
assert.equal(new Set(male.map((voice) => voice.seed)).size, 10);
assert.ok(male.every((voice, index) => voice.pitchShift === female[index].pitchShift
  && voice.speed === female[index].speed));
assert.throws(() => getLocalUrduVoiceSettings('unknown', 'ur_male'), /Unknown/);
assert.throws(() => getLocalUrduVoiceSettings('warm-lead', 'other' as never), /base voice/);
console.log('Ten deterministic, conservative Urdu pitch/speed variants passed.');

for (const category of ['child', 'teen', 'adult', 'elder'] as const) {
  const settings = getLocalUrduVoiceSettings('warm-lead', 'ur_male', category);
  assert.equal(settings.ageCategory, category);
}
const child = getLocalUrduVoiceSettings('warm-lead', 'ur_female', 'child');
const elder = getLocalUrduVoiceSettings('warm-lead', 'ur_female', 'elder');
const adult = getLocalUrduVoiceSettings('warm-lead', 'ur_female', 'adult');
assert.ok(child.pitchShift > adult.pitchShift, 'child profile must raise pitch relative to adult');
assert.ok(elder.pitchShift < adult.pitchShift, 'elder profile must lower pitch relative to adult');
assert.ok(child.speed > elder.speed, 'child profile should have a livelier pace than elder profile');

assert.equal(inferVoiceAgeCategory('8-10 years'), 'child');
assert.equal(inferVoiceAgeCategory('16 years'), 'teen');
assert.equal(inferVoiceAgeCategory('28-34'), 'adult');
assert.equal(inferVoiceAgeCategory('65-72 سال'), 'elder');
assert.equal(inferVoiceAgeCategory('९-११ साल'), 'child');
assert.equal(inferVoiceAgeCategory('१६ वर्ष'), 'teen');
assert.equal(inferVoiceAgeCategory('६८ سال'), 'elder');
assert.equal(inferVoiceAgeCategory('بچہ، 9 سال'), 'child');
assert.equal(inferVoiceAgeCategory('لڑکا، 8 سال'), 'child');
assert.equal(inferVoiceAgeCategory('لڑکی، 16 سال'), 'teen');
assert.equal(inferVoiceAgeCategory('لڑکا، 35 سال'), 'adult');
assert.equal(inferVoiceAgeCategory('بزرگ، 70 سال'), 'elder');
assert.equal(inferVoiceAgeCategory('نامعلوم'), 'adult');
