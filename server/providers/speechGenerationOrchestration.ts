import {
  executeSpeechJob,
  type SpeechJobExecutionDependencies,
  type SpeechJobExecutionResult,
} from './speechJobExecution.ts';
import { validateSpeechJobRequest } from './speechJobContract.ts';

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface SpeechGenerationOrchestrationDependencies extends SpeechJobExecutionDependencies {
  ownerId: string;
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
 * Runs one already-authorized speech request through generation, persistence,
 * and Firestore registration. Authentication, project/character/episode/scene
 * authorization and current voice-profile revision must be resolved by the
 * caller from trusted server-side records before invoking this function.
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
