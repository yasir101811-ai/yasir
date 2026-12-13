import type { ResolvedCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { generateNawaCharacterDialogue } from './nawaCharacterSpeechExecution.ts';
import type { SpeechProviderAdapter } from './speechProviderContract.ts';
import { createNawaCharacterSpeechAssetPersister, type NawaCharacterAssetContext, type NawaCharacterSpeechAssetOptions, type NawaCharacterSpeechAssetResult } from './nawaCharacterSpeechAssetStorage.ts';

/** Runs the offline Nawa adapter and persists its verified WAV under the authenticated owner/project.
 * The caller remains responsible for loading the profile and scene context from trusted storage.
 */
export async function executeNawaCharacterSpeechJob(input: {
  profile: ResolvedCharacterVoiceProfile;
  text: string;
  context: NawaCharacterAssetContext;
  storage: NawaCharacterSpeechAssetOptions;
  adapter?: SpeechProviderAdapter;
}): Promise<NawaCharacterSpeechAssetResult> {
  if (!input || !input.profile || !input.context || !input.storage) {
    throw new Error('A resolved character profile, trusted scene context, and storage policy are required.');
  }
  if (input.profile.characterId.length < 1
    || input.context.ownerId !== input.storage.ownerId
    || input.context.voiceConsentVerified !== true) {
    throw new Error('Character ownership or verified voice consent is required before Nawa execution.');
  }
  const audio = await generateNawaCharacterDialogue(input.profile, input.text, input.adapter);
  const persist = createNawaCharacterSpeechAssetPersister(input.storage);
  return persist({ profile: input.profile, context: input.context, audio });
}
