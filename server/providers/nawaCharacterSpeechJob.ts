import type { ResolvedCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { generateNawaCharacterDialogue } from './nawaCharacterSpeechExecution.ts';
import type { SpeechProviderAdapter } from './speechProviderContract.ts';
import { createNawaCharacterSpeechAssetPersister, removeNawaCharacterSpeechAsset, type NawaCharacterAssetContext, type NawaCharacterSpeechAssetOptions, type NawaCharacterSpeechAssetResult } from './nawaCharacterSpeechAssetStorage.ts';
import { isNawaSpeechAssetRegistered, registerNawaSpeechAssetInFirestore, type NawaSpeechFirestoreLike } from './nawaSpeechFirestoreRegistration.ts';

/** Generates and stores Nawa audio; optional Firestore registration is compensated by deleting only this new asset on failure. */
export async function executeNawaCharacterSpeechJob(input: {
  profile: ResolvedCharacterVoiceProfile;
  text: string;
  context: NawaCharacterAssetContext;
  storage: NawaCharacterSpeechAssetOptions;
  adapter?: SpeechProviderAdapter;
  registration?: { db: NawaSpeechFirestoreLike; timestamp: unknown };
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
  const saved = await persist({ profile: input.profile, context: input.context, audio });
  if (!input.registration) return saved;
  try {
    await registerNawaSpeechAssetInFirestore({
      db: input.registration.db,
      ownerId: input.context.ownerId,
      projectId: input.context.projectId,
      characterId: input.profile.characterId,
      metadata: saved.metadata,
      timestamp: input.registration.timestamp,
    });
    return saved;
  } catch (registrationError) {
    let registrationExists: boolean;
    try {
      registrationExists = await isNawaSpeechAssetRegistered(
        input.registration.db, input.context.projectId, saved.assetId,
      );
    } catch (lookupError) {
      throw new AggregateError(
        [registrationError, lookupError],
        'Nawa registration outcome is uncertain; the audio file was preserved for reconciliation.',
      );
    }
    if (registrationExists) throw registrationError;
    try {
      await removeNawaCharacterSpeechAsset(input.storage, input.context, saved.assetId);
    } catch (cleanupError) {
      throw new AggregateError(
        [registrationError, cleanupError],
        'Nawa Firestore registration failed and compensating asset cleanup also failed.',
      );
    }
    throw registrationError;
  }
}
