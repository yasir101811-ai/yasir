import { validateSpeechJobRequest, type ValidatedSpeechJobRequest } from './speechJobContract.ts';
import { generateGeminiSpeech, type GeneratedSpeech, type SpeechRequest } from './ttsProvider.ts';

export interface SpeechJobExecutionDependencies {
  reserveQuota(reservationId: string): Promise<void> | void;
  commitQuota(reservationId: string): Promise<void> | void;
  releaseQuota(reservationId: string): Promise<void> | void;
  generateSpeech(request: SpeechRequest): Promise<GeneratedSpeech>;
  persistAudio(input: {
    request: ValidatedSpeechJobRequest;
    audio: GeneratedSpeech;
  }): Promise<{ assetId: string }>;
}

export interface SpeechJobExecutionResult {
  assetId: string;
  speakerIdentityKey: string;
  mimeType: 'audio/wav';
  model: string;
}

/**
 * Executes one speech attempt with explicit quota boundaries.
 * The quota is committed immediately before calling the provider. Once committed,
 * provider errors are not refunded because the remote call may have been accepted.
 * Durable queueing, ownership checks and retry policy belong to the caller.
 */
export async function executeSpeechJob(
  input: unknown,
  reservationId: string,
  dependencies: SpeechJobExecutionDependencies,
): Promise<SpeechJobExecutionResult> {
  if (typeof reservationId !== 'string' || !/^[A-Za-z0-9:_-]{8,180}$/.test(reservationId)) {
    throw new Error('A valid speech quota reservation ID is required.');
  }
  const request = validateSpeechJobRequest(input);
  let reserved = false;
  let committed = false;
  try {
    await dependencies.reserveQuota(reservationId);
    reserved = true;
    await dependencies.commitQuota(reservationId);
    committed = true;
    const audio = await dependencies.generateSpeech({
      text: request.text,
      voice: request.voice,
      ...(request.style ? { style: request.style } : {}),
    });
    if (!audio || audio.mimeType !== 'audio/wav' || !Buffer.isBuffer(audio.bytes) || audio.bytes.length < 44) {
      throw new Error('Speech provider returned an invalid WAV asset.');
    }
    const saved = await dependencies.persistAudio({ request, audio });
    if (!saved || typeof saved.assetId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(saved.assetId)) {
      throw new Error('Speech audio storage did not return a valid asset ID.');
    }
    return {
      assetId: saved.assetId,
      speakerIdentityKey: request.speakerIdentityKey,
      mimeType: audio.mimeType,
      model: audio.model,
    };
  } catch (error) {
    if (reserved && !committed) {
      await dependencies.releaseQuota(reservationId);
    }
    throw error;
  }
}

/** Production adapter; callers still supply quota and owner-scoped persistence. */
export function createGeminiSpeechGenerator(
  client?: Parameters<typeof generateGeminiSpeech>[1],
): (request: SpeechRequest) => Promise<GeneratedSpeech> {
  return (request) => generateGeminiSpeech(request, client);
}
