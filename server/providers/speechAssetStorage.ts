import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureRealDirectoryTree } from '../assetFilesystem.ts';
import { writeNewFileAtomic } from '../atomicAssetFile.ts';
import { decodeVerifiedWav, MAX_SPEECH_AUDIO_BYTES } from './speechWav.ts';
import { GEMINI_TTS_MODEL } from './ttsProvider.ts';
import { buildSpeakerIdentityKey, type ValidatedSpeechJobRequest } from './speechJobContract.ts';
import type { GeneratedSpeech } from './ttsProvider.ts';

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const isSafeId = (value: unknown): value is string => typeof value === 'string' && SAFE_ID.test(value);
const LANGUAGE_TAG = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/;

export interface SpeechAssetMetadata {
  assetId: string; projectId: string; ownerId: string; fileName: string;
  mimeType: 'audio/wav'; byteSize: number; sha256: string;
  speakerIdentityKey: string; permanentCharacterCode: string;
  voiceProfileId: string; voiceProfileRevision: number; voice: string; episodeId: string;
  sceneId: string; language: string; providerId: string; modelId: string; model: string; createdAt: string;
}
export interface SpeechAssetPersistenceResult { assetId: string; metadata: SpeechAssetMetadata; }
export interface SpeechAssetPersistenceOptions {
  baseDir: string; ownerId: string;
  verifyProjectOwner: (ownerId: string, projectId: string) => Promise<boolean> | boolean;
  createAssetId?: () => string;
}

/** Writes only bounded, verified Gemini WAV output into the owner/project-scoped asset store. */
export function createOwnerScopedSpeechAssetPersister(options: SpeechAssetPersistenceOptions) {
  if (!options || typeof options.baseDir !== 'string' || !path.isAbsolute(options.baseDir)
    || typeof options.ownerId !== 'string' || !SAFE_ID.test(options.ownerId)
    || typeof options.verifyProjectOwner !== 'function') {
    throw new Error('A valid absolute data directory and authenticated owner ID are required.');
  }
  const createAssetId = options.createAssetId ?? (() => 'speech_' + crypto.randomBytes(12).toString('hex'));
  return async (input: { request: ValidatedSpeechJobRequest; audio: GeneratedSpeech }): Promise<SpeechAssetPersistenceResult> => {
    const { request, audio } = input;
    if (!request || !isSafeId(request.projectId) || !isSafeId(request.episodeId)
      || !isSafeId(request.sceneId)
      || !isSafeId(request.permanentCharacterCode) || !isSafeId(request.voiceProfileId)
      || !/^[a-f0-9]{64}$/.test(request.speakerIdentityKey)
      || request.speakerIdentityKey !== buildSpeakerIdentityKey(request.permanentCharacterCode, request.voiceProfileId, request.voiceProfileRevision, request.voice, request.language, request.providerId, request.modelId)
      || !Number.isSafeInteger(request.voiceProfileRevision) || request.voiceProfileRevision < 1
      || typeof request.language !== 'string' || !LANGUAGE_TAG.test(request.language)) {
      throw new Error('Speech asset identity metadata is invalid.');
    }
    if (!audio || request.providerId !== 'gemini' || request.modelId !== GEMINI_TTS_MODEL
      || audio.mimeType !== 'audio/wav' || audio.model !== request.modelId
      || !Buffer.isBuffer(audio.bytes)) {
      throw new Error('Only verified Gemini WAV speech assets can be persisted.');
    }
    if (audio.bytes.length < 44 || audio.bytes.length > MAX_SPEECH_AUDIO_BYTES) {
      throw new Error('Speech audio size is outside the permitted WAV bounds.');
    }
    const bytes = decodeVerifiedWav(audio.bytes.toString('base64'));
    const assetId = createAssetId();
    if (!isSafeId(assetId)) {
      throw new Error('Speech asset ID generator returned an invalid ID.');
    }
    let isOwner = false;
    try { isOwner = await options.verifyProjectOwner(options.ownerId, request.projectId); } catch { /* fail closed */ }
    if (isOwner !== true) throw new Error('Project ownership could not be verified; speech asset persistence denied.');
    const assetsRoot = path.join(options.baseDir, 'assets');
    const projectDir = ensureRealDirectoryTree(assetsRoot, options.ownerId, request.projectId);
    const filePath = path.join(projectDir, assetId + '.bin');
    const metaPath = path.join(projectDir, assetId + '.meta.json');
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const metadata: SpeechAssetMetadata = {
      assetId, projectId: request.projectId, ownerId: options.ownerId,
      fileName: assetId + '.wav', mimeType: 'audio/wav', byteSize: bytes.length, sha256,
      speakerIdentityKey: request.speakerIdentityKey,
      permanentCharacterCode: request.permanentCharacterCode,
      voiceProfileId: request.voiceProfileId, voiceProfileRevision: request.voiceProfileRevision,
      voice: request.voice,
      episodeId: request.episodeId, sceneId: request.sceneId,
      language: request.language, providerId: request.providerId, modelId: request.modelId,
      model: audio.model, createdAt: new Date().toISOString(),
    };
    writeNewFileAtomic(filePath, bytes);
    try {
      writeNewFileAtomic(metaPath, Buffer.from(JSON.stringify(metadata), 'utf8'));
    } catch (error) {
      try { fs.unlinkSync(filePath); } catch { /* preserve metadata write error */ }
      throw error;
    }
    return { assetId, metadata };
  };
}
