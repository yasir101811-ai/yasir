import type { ResolvedCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { buildNawaCharacterSpeechRequest } from './nawaCharacterSpeechRequest.ts';
import { createNawaSpeechProviderAdapter, NAWA_MODEL_ID, NAWA_PROVIDER_ID } from './nawaSpeechProvider.ts';
import { validateSpeechProviderOutput, type SpeechProviderAdapter, type SpeechProviderOutput } from './speechProviderContract.ts';

/**
 * Server-side character-to-Nawa generation seam.
 * The caller must load the character from trusted storage before resolving its profile.
 * This helper does not enable the Free Mode route or persist assets.
 */
export async function generateNawaCharacterDialogue(
  profile: ResolvedCharacterVoiceProfile,
  text: string,
  adapter: SpeechProviderAdapter = createNawaSpeechProviderAdapter(),
): Promise<SpeechProviderOutput> {
  if (adapter.providerId !== NAWA_PROVIDER_ID || adapter.modelId !== NAWA_MODEL_ID) {
    throw new Error('Character dialogue requires the approved Nawa adapter.');
  }
  const request = buildNawaCharacterSpeechRequest(profile, text);
  if (!adapter.allowedVoiceIds.includes(request.voiceId)) {
    throw new Error('Character base voice is not supported by the selected Nawa adapter.');
  }
  const output = await adapter.generate(request);
  return validateSpeechProviderOutput(output, {
    providerId: NAWA_PROVIDER_ID,
    modelId: NAWA_MODEL_ID,
    sampleRateHz: adapter.sampleRateHz,
  });
}
