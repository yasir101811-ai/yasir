/**
 * Conservative, deterministic local Urdu TTS variants.
 *
 * These are derived settings over one of two base voices, not ten independent
 * speakers. Keep the selected base voice and these values fixed per character.
 * pitchShift is expressed in log-F0 units (about 0.058 per semitone).
 */
export type LocalUrduBaseVoice = 'ur_male' | 'ur_female';

export interface LocalUrduVoiceSettings {
  baseVoice: LocalUrduBaseVoice;
  pitchShift: number;
  speed: number;
  seed: number;
}

interface Variant {
  id: string;
  pitchShift: number;
  speed: number;
  seed: number;
}

const VARIANTS: readonly Variant[] = [
  { id: 'warm-lead', pitchShift: 0.000, speed: 1.000, seed: 1103 },
  { id: 'deep-authority', pitchShift: -0.105, speed: 0.960, seed: 2207 },
  { id: 'bright-youth', pitchShift: 0.105, speed: 1.045, seed: 3301 },
  { id: 'soft-sensitive', pitchShift: 0.045, speed: 0.970, seed: 4409 },
  { id: 'firm-command', pitchShift: -0.055, speed: 1.015, seed: 5519 },
  { id: 'quick-witty', pitchShift: 0.075, speed: 1.060, seed: 6619 },
  { id: 'restrained-sad', pitchShift: -0.075, speed: 0.940, seed: 7723 },
  { id: 'elder-wise', pitchShift: -0.115, speed: 0.955, seed: 8837 },
  { id: 'energetic-bold', pitchShift: 0.115, speed: 1.035, seed: 9941 },
  { id: 'cool-observer', pitchShift: -0.025, speed: 0.985, seed: 10007 },
] as const;

export function getLocalUrduVoiceSettings(
  directionId: string,
  baseVoice: LocalUrduBaseVoice,
): LocalUrduVoiceSettings {
  if (baseVoice !== 'ur_male' && baseVoice !== 'ur_female') {
    throw new Error('A supported local Urdu base voice is required.');
  }
  const variant = VARIANTS.find((item) => item.id === directionId);
  if (!variant) throw new Error('Unknown character voice direction.');
  return { baseVoice, pitchShift: variant.pitchShift, speed: variant.speed, seed: variant.seed };
}

export function getLocalUrduVoiceVariantIds(): string[] {
  return VARIANTS.map((item) => item.id);
}
