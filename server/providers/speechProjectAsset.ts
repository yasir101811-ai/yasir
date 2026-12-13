import type { ProjectAsset } from '../../src/types/studio.ts';
import type { SpeechAssetMetadata } from './speechAssetStorage.ts';
import { buildSpeakerIdentityKey } from './speechJobContract.ts';
import { GEMINI_TTS_MODEL, MAX_TTS_AUDIO_BYTES } from './ttsProvider.ts';

interface SpeechCharacterRecord {
  id: string; projectId: string; ownerId: string; permanentCharacterCode: string;
  voiceProfileId?: string; voiceProfileRevision?: number; voiceProviderRef?: string; voiceConsentVerified?: boolean;
}
interface SpeechSceneRecord { sceneId?: string; sceneOrder?: number; sceneNumber?: number; characterCodes?: string[]; }
interface SpeechEpisodeRecord {
  id: string; projectId: string; ownerId: string; episodeNumber: number; episodeOrder?: number;
  scenes: SpeechSceneRecord[];
}
export interface SpeechAssetRegistrationContext {
  ownerId: string; projectId: string;
  character: SpeechCharacterRecord;
  episode: SpeechEpisodeRecord;
}

/** Maps verified sidecar metadata to the strict Firestore ProjectAsset schema.
 * Character and scene identifiers are resolved from owner-scoped Firestore records,
 * never accepted from an untrusted client payload.
 */
export function buildSpeechProjectAsset(
  metadata: SpeechAssetMetadata,
  context: SpeechAssetRegistrationContext,
): Omit<ProjectAsset, 'createdAt'> {
  if (!metadata || !context || !context.character || typeof context.character !== 'object'
    || !context.episode || typeof context.episode !== 'object' || !Array.isArray(context.episode.scenes)
    || context.episode.scenes.some((scene) => !scene || typeof scene !== 'object'
      || (scene.sceneId !== undefined && (typeof scene.sceneId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(scene.sceneId)))
      || (scene.sceneOrder !== undefined && (!Number.isSafeInteger(scene.sceneOrder) || scene.sceneOrder! < 0))
      || (scene.sceneNumber !== undefined && (!Number.isSafeInteger(scene.sceneNumber) || scene.sceneNumber! < 1))
      || (scene.characterCodes !== undefined && (!Array.isArray(scene.characterCodes)
        || scene.characterCodes.some((code) => typeof code !== 'string' || !/^[A-Z0-9-]{3,32}$/.test(code)))))
    || typeof context.character.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(context.character.id)
    || typeof context.character.projectId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(context.character.projectId)
    || typeof context.character.ownerId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(context.character.ownerId)
    || typeof context.character.permanentCharacterCode !== 'string' || !/^[A-Z0-9-]{3,32}$/.test(context.character.permanentCharacterCode)
    || typeof context.character.voiceProfileId !== 'string' || !/^voice_[A-Za-z0-9_-]{1,120}$/.test(context.character.voiceProfileId)
    || typeof context.character.voiceProviderRef !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(context.character.voiceProviderRef)
    || !Number.isSafeInteger(context.character.voiceProfileRevision) || context.character.voiceProfileRevision! < 1
    || typeof context.episode.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(context.episode.id)
    || typeof context.episode.projectId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(context.episode.projectId)
    || typeof context.episode.ownerId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(context.episode.ownerId)
    || !/^[A-Za-z0-9_-]{1,128}$/.test(metadata.assetId)
    || !/^[A-Za-z0-9_-]{1,128}$/.test(metadata.projectId)
    || !/^[A-Za-z0-9_-]{1,128}$/.test(metadata.ownerId)
    || !/^[A-Za-z0-9_-]{1,128}$/.test(metadata.episodeId)
    || typeof metadata.sceneId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(metadata.sceneId)
    || !/^[A-Z0-9-]{3,32}$/.test(metadata.permanentCharacterCode)
    || !/^voice_[A-Za-z0-9_-]{1,120}$/.test(metadata.voiceProfileId)
    || !Number.isSafeInteger(metadata.voiceProfileRevision) || metadata.voiceProfileRevision < 1
    || !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/.test(metadata.language)
    || !/^[A-Za-z0-9_-]{1,80}$/.test(metadata.voice)
    || metadata.providerId !== 'gemini' || metadata.modelId !== GEMINI_TTS_MODEL
    || metadata.model !== metadata.modelId || metadata.model !== GEMINI_TTS_MODEL
    || !/^[A-Za-z0-9_-]{1,128}$/.test(context.ownerId)
    || !/^[A-Za-z0-9_-]{1,128}$/.test(context.projectId)
    || !Number.isSafeInteger(context.episode.episodeNumber) || context.episode.episodeNumber < 1
    || (context.episode.episodeOrder !== undefined
      && (!Number.isSafeInteger(context.episode.episodeOrder) || context.episode.episodeOrder < 0))) {
    throw new Error('Speech asset registration identity is invalid.');
  }
  if (metadata.ownerId !== context.ownerId || metadata.projectId !== context.projectId
    || context.character.ownerId !== context.ownerId || context.character.projectId !== context.projectId
    || context.episode.ownerId !== context.ownerId || context.episode.projectId !== context.projectId
    || metadata.episodeId !== context.episode.id) {
    throw new Error('Speech asset owner, project, or episode identity does not match.');
  }
  const character = context.character;
  if (metadata.permanentCharacterCode !== character.permanentCharacterCode
    || metadata.voiceProfileId !== character.voiceProfileId
    || metadata.voiceProfileRevision !== character.voiceProfileRevision
    || metadata.voice !== character.voiceProviderRef
    || character.voiceConsentVerified !== true) {
    throw new Error('Speech character voice identity or verified voice consent does not match.');
  }
  if (metadata.mimeType !== 'audio/wav' || metadata.fileName !== `${metadata.assetId}.wav`
    || !Number.isSafeInteger(metadata.byteSize) || metadata.byteSize < 44 || metadata.byteSize > MAX_TTS_AUDIO_BYTES
    || !/^[a-f0-9]{64}$/.test(metadata.sha256)
    || typeof metadata.voice !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(metadata.voice)
    || !/^[a-f0-9]{64}$/.test(metadata.speakerIdentityKey)
    || metadata.speakerIdentityKey !== buildSpeakerIdentityKey(metadata.permanentCharacterCode, metadata.voiceProfileId, metadata.voiceProfileRevision, metadata.voice, metadata.language, metadata.providerId, metadata.modelId)) {
    throw new Error('Speech WAV metadata failed integrity validation.');
  }

  let sceneOrder: number | undefined;
  {
    const index = context.episode.scenes.findIndex((candidate) => candidate.sceneId === metadata.sceneId);
    const scene = context.episode.scenes.find((candidate) => candidate.sceneId === metadata.sceneId);
    if (index < 0 || !scene) throw new Error('Speech scene does not belong to the selected episode.');
    if (!Array.isArray(scene.characterCodes) || !scene.characterCodes.includes(character.permanentCharacterCode)) {
      throw new Error('Speech character is not bound to the selected scene.');
    }
    sceneOrder = Number.isSafeInteger(scene.sceneOrder) && scene.sceneOrder! >= 0
      ? scene.sceneOrder : index;
  }

  return {
    id: metadata.assetId,
    projectId: context.projectId,
    ownerId: context.ownerId,
    kind: 'generated_audio',
    fileName: metadata.fileName,
    mimeType: 'audio/wav',
    byteSize: metadata.byteSize,
    sha256: metadata.sha256,
    characterId: character.id,
    episodeId: context.episode.id,
    episodeOrder: Number.isSafeInteger(context.episode.episodeOrder)
      ? context.episode.episodeOrder! : context.episode.episodeNumber,
    ...(sceneOrder === undefined ? {} : { sceneOrder }),
    sourceType: 'ai_generated',
    // Generated output is not a user-upload rights attestation.
    rightsAuthorized: false,
    archived: false,
  };
}
