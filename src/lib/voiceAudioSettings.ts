export interface VoiceAudioProcessingSettings {
  /** Pitch shift in log-F0 units, matching localUrduVoiceVariants.ts. */
  pitchShift: number;
  /** Playback speed multiplier. */
  speed: number;
}

const MIN_SPEED = 0.88;
const MAX_SPEED = 1.08;
const MAX_PITCH_SEMITONES = 4;

export function normalizeVoiceAudioSettings(settings: VoiceAudioProcessingSettings) {
  if (!Number.isFinite(settings.pitchShift) || !Number.isFinite(settings.speed)) {
    throw new Error('Voice pitch and speed must be valid numbers.');
  }
  return {
    speed: Math.min(MAX_SPEED, Math.max(MIN_SPEED, settings.speed)),
    pitchSemitones: Math.round(
      Math.min(MAX_PITCH_SEMITONES, Math.max(-MAX_PITCH_SEMITONES, settings.pitchShift / 0.058)),
    ),
  };
}
