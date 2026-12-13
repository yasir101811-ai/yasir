import type { CharacterProfile } from '../types/studio';

export type VoiceProfileRevisionInput = Pick<CharacterProfile,
  'id' | 'voiceProfileId' | 'voiceProfileRevision' | 'voiceProfileName' | 'voiceAgeCategory' | 'voicePitchSemitones' | 'voicePlaybackRate' |
  'voiceTone' | 'voiceDeliveryStyle' | 'voiceProviderRef' | 'voiceConsentVerified'
>;
export type VoiceProfileRevisionUpdates = Partial<Pick<CharacterProfile,
  'voiceProfileName' | 'voiceAgeCategory' | 'voicePitchSemitones' | 'voicePlaybackRate' | 'voiceTone' | 'voiceDeliveryStyle' | 'voiceProviderRef' | 'voiceConsentVerified'
>>;
const VOICE_FIELDS = ['voiceProfileName', 'voiceAgeCategory', 'voicePitchSemitones', 'voicePlaybackRate', 'voiceTone', 'voiceDeliveryStyle', 'voiceProviderRef', 'voiceConsentVerified'] as const;

/** Stable speaker identity across episodes; only actual voice-setting changes advance the revision. */
export function resolveVoiceProfileRevision(current: VoiceProfileRevisionInput, updates: VoiceProfileRevisionUpdates): { voiceProfileId: string; voiceProfileRevision: number } {
  const revision = Number.isSafeInteger(current.voiceProfileRevision) && (current.voiceProfileRevision || 0) > 0 ? current.voiceProfileRevision! : 1;
  const changed = VOICE_FIELDS.some((field) => updates[field] !== undefined && updates[field] !== current[field]);
  return { voiceProfileId: current.voiceProfileId || `voice_${current.id}`, voiceProfileRevision: changed ? revision + 1 : revision };
}
