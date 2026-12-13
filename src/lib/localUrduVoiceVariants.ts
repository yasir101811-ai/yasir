/**
 * Conservative, deterministic local Urdu TTS variants.
 *
 * These are derived settings over one of two base voices, not ten independent
 * speakers. Keep the selected base voice and these values fixed per character.
 * pitchShift is expressed in log-F0 units (about 0.058 per semitone).
 */
export type LocalUrduBaseVoice = 'ur_male' | 'ur_female';

export type VoiceAgeCategory = 'child' | 'teen' | 'adult' | 'elder';


/** Infer an age-appropriate voice direction from the character bible's age text. */
export function inferVoiceAgeCategory(ageText: string | undefined): VoiceAgeCategory {
  const raw = (ageText || '').toLowerCase().trim();
  // Normalize Western, Urdu/Persian, and Devanagari digits before applying age thresholds.
  const normalized = raw
    .replace(/[۰-۹]/g, (digit: string) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[०-९]/g, (digit: string) => String('०१२३४५६७८९'.indexOf(digit)));
  const numbers = normalized.match(/\d{1,3}/g)?.map(Number).filter((n) => n >= 0 && n <= 120) || [];
  // A stated numeric age takes precedence over ambiguous gender/role words such as لڑکا/لڑکی.
  if (numbers.length) {
    const representativeAge = numbers.length > 1
      ? (Math.min(...numbers) + Math.max(...numbers)) / 2
      : numbers[0];
    if (representativeAge <= 12) return 'child';
    if (representativeAge <= 19) return 'teen';
    if (representativeAge >= 60) return 'elder';
    return 'adult';
  }
  if (/\b(?:baby|infant|toddler|child|kid)\b/.test(raw)
    || ['بچہ', 'بچی', 'کمسن', 'ننھا', 'ننھی'].some((word) => raw.includes(word))) return 'child';
  if (/\b(?:elder|elderly|old|senior)\b/.test(raw)
    || ['بزرگ', 'بوڑھا', 'بوڑھی', 'عمر رسیدہ'].some((word) => raw.includes(word))) return 'elder';
  if (/\b(?:teen|teenager|adolescent)\b/.test(raw)
    || ['نوجوان', 'لڑکا', 'لڑکی'].some((word) => raw.includes(word))) return 'teen';
  return 'adult';
}

export interface LocalUrduVoiceSettings {
  baseVoice: LocalUrduBaseVoice;
  pitchShift: number;
  speed: number;
  seed: number;
  ageCategory: VoiceAgeCategory;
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
  ageCategory: VoiceAgeCategory = 'adult',
): LocalUrduVoiceSettings {
  if (baseVoice !== 'ur_male' && baseVoice !== 'ur_female') {
    throw new Error('A supported local Urdu base voice is required.');
  }
  if (!['child', 'teen', 'adult', 'elder'].includes(ageCategory)) throw new Error('A supported voice age category is required.');
  const variant = VARIANTS.find((item) => item.id === directionId);
  if (!variant) throw new Error('Unknown character voice direction.');
  const ageAdjustment = {
    child: { pitch: 0.16, speed: 1.035 },
    teen: { pitch: 0.075, speed: 1.015 },
    adult: { pitch: 0, speed: 1 },
    elder: { pitch: -0.15, speed: 0.94 },
  }[ageCategory];
  return {
    baseVoice,
    // Age is the dominant cue; direction adds only a restrained character-specific variation.
    pitchShift: Math.max(-0.24, Math.min(0.24, ageAdjustment.pitch + variant.pitchShift * 0.35)),
    speed: Math.max(0.88, Math.min(1.08, ageAdjustment.speed * variant.speed)),
    seed: variant.seed,
    ageCategory,
  };
}

export function getLocalUrduVoiceVariantIds(): string[] {
  return VARIANTS.map((item) => item.id);
}

export function buildAgeVoiceInstruction(ageCategory: VoiceAgeCategory): string {
  switch (ageCategory) {
    case 'child': return 'Child voice profile: use a naturally youthful, lighter, higher vocal register and slightly lively pace; keep Urdu pronunciation clear and never caricature.';
    case 'teen': return 'Teen voice profile: use a youthful, moderately higher register with natural conversational pace and clear Urdu articulation.';
    case 'adult': return 'Adult voice profile: use a balanced mid-range register and natural conversational pace.';
    case 'elder': return 'Elder voice profile: use a mature, lower, weightier register and measured pace; remain warm, clear, and intelligible without caricature.';
    default: throw new Error('A supported voice age category is required.');
  }
}
