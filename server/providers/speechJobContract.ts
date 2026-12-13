import crypto from 'node:crypto';
import { validateSpeechRequest, type SpeechRequest } from './ttsProvider.ts';

const SAFE_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const LANGUAGE_TAG = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/;

export interface SpeechJobRequest {
  projectId: string;
  episodeId: string;
  sceneId?: string;
  permanentCharacterCode: string;
  voiceProfileId: string;
  voiceProfileRevision: number;
  language: string;
  text: string;
  voice: string;
  style?: string;
}

export interface ValidatedSpeechJobRequest extends SpeechJobRequest {
  speakerIdentityKey: string;
}

/** Episode/scene IDs are deliberately excluded so locked character voices remain stable across episodes. */
export function buildSpeakerIdentityKey(
  permanentCharacterCode: string,
  voiceProfileId: string,
  voiceProfileRevision: number,
  voice: string,
  language: string,
): string {
  const identityMaterial = [
    permanentCharacterCode,
    voiceProfileId,
    String(voiceProfileRevision),
    voice,
    language.toLowerCase(),
  ].join('\\u001f');
  return crypto.createHash('sha256').update(identityMaterial).digest('hex');
}

export function validateSpeechJobRequest(input: unknown): ValidatedSpeechJobRequest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Speech job request must be an object.');
  }
  const value = input as Partial<SpeechJobRequest>;
  for (const [field, candidate] of [
    ['projectId', value.projectId],
    ['episodeId', value.episodeId],
    ['permanentCharacterCode', value.permanentCharacterCode],
    ['voiceProfileId', value.voiceProfileId],
  ] as const) {
    if (typeof candidate !== 'string' || !SAFE_ID.test(candidate)) {
      throw new Error(`Invalid speech job ${field}.`);
    }
  }
  if (value.sceneId !== undefined && (typeof value.sceneId !== 'string' || !SAFE_ID.test(value.sceneId))) {
    throw new Error('Invalid speech job sceneId.');
  }
  if (!Number.isSafeInteger(value.voiceProfileRevision) || (value.voiceProfileRevision ?? 0) < 1) {
    throw new Error('A positive voice profile revision is required.');
  }
  if (typeof value.language !== 'string' || !LANGUAGE_TAG.test(value.language)) {
    throw new Error('A valid BCP-47 language tag is required.');
  }
  const speech: SpeechRequest = validateSpeechRequest({
    text: value.text as string,
    voice: value.voice as string,
    ...(value.style === undefined ? {} : { style: value.style }),
  });
  const identityMaterial = [
    value.permanentCharacterCode,
    value.voiceProfileId,
    String(value.voiceProfileRevision),
    speech.voice,
    value.language.toLowerCase(),
  ].join('\u001f');
  const speakerIdentityKey = crypto.createHash('sha256').update(identityMaterial).digest('hex');
  return {
    projectId: value.projectId!,
    episodeId: value.episodeId!,
    ...(value.sceneId ? { sceneId: value.sceneId } : {}),
    permanentCharacterCode: value.permanentCharacterCode!,
    voiceProfileId: value.voiceProfileId!,
    voiceProfileRevision: value.voiceProfileRevision!,
    language: value.language,
    ...speech,
    speakerIdentityKey,
  };
}
