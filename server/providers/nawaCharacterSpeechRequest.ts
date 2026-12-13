import type { ResolvedCharacterVoiceProfile } from './characterVoiceProfile.ts';
import type { SpeechProviderRequest } from './speechProviderContract.ts';

/**
 * Build the Nawa request from a server-resolved character profile.
 * Pitch is intentionally not represented here: Nawa currently exposes pace,
 * but not a pitch-shift control. Do not silently pretend pitch was applied.
 */
export function buildNawaCharacterSpeechRequest(
  profile: ResolvedCharacterVoiceProfile,
  text: string,
): SpeechProviderRequest {
  if (!profile || (profile.baseVoiceId !== 'ur_male' && profile.baseVoiceId !== 'ur_female')
    || profile.nawaVoiceId !== profile.baseVoiceId) {
    throw new Error('A valid resolved Nawa character voice profile is required.');
  }
  if (typeof text !== 'string' || !text.trim() || text.trim().length > 1_000) {
    throw new Error('Nawa character dialogue must contain 1 to 1000 characters.');
  }
  if (!Number.isFinite(profile.playbackRate) || profile.playbackRate < 0.88 || profile.playbackRate > 1.08) {
    throw new Error('Character playback rate is outside the approved Nawa pace range.');
  }
  return Object.freeze({
    text: text.trim(),
    voiceId: profile.nawaVoiceId,
    language: 'ur-PK',
    pace: profile.playbackRate,
  });
}
