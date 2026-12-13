/** Trusted, provider-neutral character voice profile resolution.
 * This only resolves stored settings; it does not activate or invoke a speech engine.
 */
export type CharacterBaseVoiceId = 'ur_male' | 'ur_female';
export type CharacterVoiceAge = 'child' | 'teen' | 'adult' | 'elder';

export interface ResolvedCharacterVoiceProfile {
  characterId: string;
  permanentCharacterCode: string;
  voiceProfileId: string;
  voiceProfileRevision: number;
  baseVoiceId: CharacterBaseVoiceId;
  /** Nawa's provider-specific speaker ID corresponding to the selected base voice. */
  nawaVoiceId: 'ur_male' | 'ur_female';
  ageCategory: CharacterVoiceAge;
  pitchSemitones: number;
  playbackRate: number;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const CHARACTER_CODE = /^[A-Z0-9_-]{3,32}$/;
const VOICE_PROFILE_ID = /^voice_[A-Za-z0-9_-]{1,120}$/;
const AGE_CATEGORIES = new Set<CharacterVoiceAge>(['child', 'teen', 'adult', 'elder']);

/** Resolve only trusted server-loaded character data; never pass a client-supplied profile here. */
export function resolveCharacterVoiceProfile(input: unknown): ResolvedCharacterVoiceProfile {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A trusted character voice profile is required.');
  }
  const profile = input as Record<string, unknown>;
  const characterId = profile.id;
  const permanentCharacterCode = profile.permanentCharacterCode;
  const voiceProfileId = profile.voiceProfileId;
  const revision = profile.voiceProfileRevision;
  const baseVoiceId = profile.voiceProviderRef;
  const ageCategory = profile.voiceAgeCategory ?? 'adult';
  const pitch = profile.voicePitchSemitones ?? 0;
  const rate = profile.voicePlaybackRate ?? 1;

  if (typeof characterId !== 'string' || !SAFE_ID.test(characterId)
    || typeof permanentCharacterCode !== 'string' || !CHARACTER_CODE.test(permanentCharacterCode)
    || typeof voiceProfileId !== 'string' || !VOICE_PROFILE_ID.test(voiceProfileId)
    || !Number.isSafeInteger(revision) || (revision as number) < 1) {
    throw new Error('Character voice profile identity or revision is invalid.');
  }
  if (baseVoiceId !== 'ur_male' && baseVoiceId !== 'ur_female') {
    throw new Error('Character base voice must be ur_male or ur_female.');
  }
  if (typeof ageCategory !== 'string' || !AGE_CATEGORIES.has(ageCategory as CharacterVoiceAge)) {
    throw new Error('Character voice age category is invalid.');
  }
  if (!Number.isInteger(pitch) || (pitch as number) < -4 || (pitch as number) > 4) {
    throw new Error('Character pitch must be an integer from -4 to +4 semitones.');
  }
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0.88 || rate > 1.08) {
    throw new Error('Character playback rate must be between 0.88 and 1.08.');
  }

  return Object.freeze({
    characterId,
    permanentCharacterCode,
    voiceProfileId,
    voiceProfileRevision: revision as number,
    baseVoiceId,
    nawaVoiceId: baseVoiceId,
    ageCategory: ageCategory as CharacterVoiceAge,
    pitchSemitones: pitch as number,
    playbackRate: rate,
  });
}
