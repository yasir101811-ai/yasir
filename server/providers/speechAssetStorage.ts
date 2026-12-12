import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureRealDirectoryTree } from '../assetFilesystem.ts';
import { writeNewFileAtomic } from '../atomicAssetFile.ts';
import { decodeVerifiedWav } from './ttsProvider.ts';
import type { ValidatedSpeechJobRequest } from './speechJobContract.ts';
import type { GeneratedSpeech } from './ttsProvider.ts';

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface SpeechAssetMetadata {
  assetId: string;
  projectId: string;
  ownerId: string;
  fileName: string;
  mimeType: 'audio/wav';
  byteSize: number;
  sha256: string;
  speakerIdentityKey: string;
  permanentCharacterCode: string;
  voiceProfileId: string;
  voiceProfileRevision: number;
  episodeId: string;
  sceneId?: string;
  language: string;
  model: string;
  createdAt: string;
}

export interface SpeechAssetPersistenceOptions {
  baseDir: string;
  ownerId: string;
  createAssetId?: () => string;
}

/** Writes verified speech audio into the existing owner/project-scoped asset store. */
export function createOwnerScopedSpeechAssetPersister(options: SpeechAssetPersistenceOptions) {
  if (!options || typeof options.baseDir !== 'string' || !path.isAbsolute(options.baseDir)
    || typeof options.ownerId !== 'string' || !SAFE_ID.test(options.ownerId)) {
    throw new Error('A valid absolute data directory and authenticated owner ID are required.');
  }
  const createAssetId = options.createAssetId ?? (() => 'speech_' + crypto.randomBytes(12).toString('hex'));

  return async (input: {
    request: ValidatedSpeechJobRequest;
    audio: GeneratedSpeech;
  }): Promise<{ assetId: string }> => {
    const { request, audio } = input;
    if (!request || !SAFE_ID.test(request.projectId) || !SAFE_ID.test(request.episodeId)
      || !SAFE_ID.test(request.permanentCharacterCode) || !SAFE_ID.test(request.voiceProfileId)
      || !/^[a-f0-9]{64}$/.test(request.speakerIdentityKey)
      || !Number.isSafeInteger(request.voiceProfileRevision) || request.voiceProfileRevision < 1) {
      throw new Error('Speech asset identity metadata is invalid.');
    }
    if (!audio || audio.mimeType !== 'audio/wav' || !Buffer.isBuffer(audio.bytes)) {
      throw new Error('Only WAV speech assets can be persisted.');
    }
    const bytes = decodeVerifiedWav(audio.bytes.toString('base64'));
    const assetId = createAssetId();
    if (typeof assetId !== 'string' || !SAFE_ID.test(assetId)) {
      throw new Error('Speech asset ID generator returned an invalid ID.');
    }

    const assetsRoot = path.join(options.baseDir, 'assets');
    const projectDir = ensureRealDirectoryTree(assetsRoot, options.ownerId, request.projectId);
    const filePath = path.join(projectDir, assetId + '.bin');
    const metaPath = path.join(projectDir, assetId + '.meta.json');
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const metadata: SpeechAssetMetadata = {
      assetId,
      projectId: request.projectId,
      ownerId: options.ownerId,
      fileName: assetId + '.wav',
      mimeType: 'audio/wav',
      byteSize: bytes.length,
      sha256,
      speakerIdentityKey: request.speakerIdentityKey,
      permanentCharacterCode: request.permanentCharacterCode,
      voiceProfileId: request.voiceProfileId,
      voiceProfileRevision: request.voiceProfileRevision,
      episodeId: request.episodeId,
      ...(request.sceneId ? { sceneId: request.sceneId } : {}),
      language: request.language,
      model: audio.model,
      createdAt: new Date().toISOString(),
    };

    writeNewFileAtomic(filePath, bytes);
    try {
      writeNewFileAtomic(metaPath, Buffer.from(JSON.stringify(metadata), 'utf8'));
    } catch (error) {
      try { fs.unlinkSync(filePath); } catch { /* preserve metadata write error */ }
      throw error;
    }
    return { assetId };
  };
}
