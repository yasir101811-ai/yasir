import {
  executeSpeechJob,
  type SpeechJobExecutionDependencies,
  type SpeechJobExecutionResult,
} from './speechJobExecution.ts';
import { validateSpeechJobRequest, type ValidatedSpeechJobRequest } from './speechJobContract.ts';

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface SpeechGenerationOrchestrationDependencies extends SpeechJobExecutionDependencies {
  ownerId: string;
  /** Must load owner-scoped Firestore records and verify project, episode, scene binding, voice profile revision and consent before any quota is committed or provider is called. */
  authorizeRequest(input: { request: ValidatedSpeechJobRequest; characterId: string }): Promise<void>;
  registerAsset(input: {
    ownerId: string;
    projectId: string;
    characterId: string;
    asset: SpeechJobExecutionResult['asset'];
  }): Promise<unknown>;
  /**
   * Must re-check Firestore and delete only this exact owner's asset when no
   * registration exists. If registration status is uncertain, it must retain
   * the files rather than risk breaking a committed Firestore record.
   */
  cleanupUnregisteredAsset(input: {
    ownerId: string;
    projectId: string;
    assetId: string;
  }): Promise<void>;
}

export interface SpeechGenerationOrchestrationResult extends SpeechJobExecutionResult {
  registration: unknown;
}

/**
 * Runs one speech request through trusted-record authorization, generation,
 * persistence and Firestore registration. The required authorization callback
 * must resolve owner-scoped project/character/episode/scene records and current
 * voice-profile revision/consent before quota reservation or provider invocation.
 */
export async function generateAndRegisterSpeech(
  input: unknown,
  reservationId: string,
  characterId: string,
  dependencies: SpeechGenerationOrchestrationDependencies,
): Promise<SpeechGenerationOrchestrationResult> {
  const { ownerId } = dependencies;
  if (typeof ownerId !== 'string' || !SAFE_ID.test(ownerId)
    || typeof characterId !== 'string' || !SAFE_ID.test(characterId)) {
    throw new Error('Authenticated owner and character IDs are required for speech generation.');
  }

  const validatedRequest = validateSpeechJobRequest(input);
  // Fail closed before consuming quota or invoking an external speech provider.
  await dependencies.authorizeRequest({ request: validatedRequest, characterId });
  const result = await executeSpeechJob(validatedRequest, reservationId, dependencies);
  if (result.asset.ownerId !== ownerId
    || result.asset.projectId !== validatedRequest.projectId
    || !SAFE_ID.test(result.asset.projectId)
    || result.asset.assetId !== result.assetId) {
    throw new Error('Persisted speech asset does not match the authenticated owner or project.');
  }

  try {
    const registration = await dependencies.registerAsset({
      ownerId,
      projectId: result.asset.projectId,
      characterId,
      asset: result.asset,
    });
    return { ...result, registration };
  } catch (registrationError) {
    try {
      await dependencies.cleanupUnregisteredAsset({
        ownerId,
        projectId: result.asset.projectId,
        assetId: result.assetId,
      });
    } catch (cleanupError) {
      const registrationMessage = registrationError instanceof Error
        ? registrationError.message : String(registrationError);
      const cleanupMessage = cleanupError instanceof Error
        ? cleanupError.message : String(cleanupError);
      throw new Error(
        `Speech registration failed (${registrationMessage}); safe cleanup also failed (${cleanupMessage}). Asset files were retained for recovery.`,
      );
    }
    throw registrationError;
  }
}
