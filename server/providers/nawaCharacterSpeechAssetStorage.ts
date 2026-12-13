import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureRealDirectoryTree } from '../assetFilesystem.ts';
import { writeNewFileAtomic } from '../atomicAssetFile.ts';
import { MAX_SPEECH_AUDIO_BYTES, decodeVerifiedWav } from './speechWav.ts';
import type { ResolvedCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { NAWA_MODEL_ID, NAWA_PROVIDER_ID } from './nawaSpeechProvider.ts';
import type { SpeechProviderOutput } from './speechProviderContract.ts';

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
export interface NawaCharacterAssetContext {
  ownerId: string;
  projectId: string;
  episodeId: string;
  sceneId: string;
  voiceConsentVerified: boolean;
}
export interface NawaCharacterSpeechAssetMetadata {
  assetId: string; ownerId: string; projectId: string; episodeId: string; sceneId: string;
  characterId: string; permanentCharacterCode: string; voiceProfileId: string;
  voiceProfileRevision: number; voice: 'ur_male' | 'ur_female'; language: 'ur-PK';
  providerId: 'nawa'; modelId: 'nawa-tts-onnx'; mimeType: 'audio/wav';
  fileName: string; byteSize: number; sha256: string; speakerIdentityKey: string; createdAt: string;
}
export interface NawaCharacterSpeechAssetResult {
  assetId: string; metadata: NawaCharacterSpeechAssetMetadata;
}
export interface NawaCharacterSpeechAssetOptions {
  baseDir: string; ownerId: string;
  verifyProjectOwner: (ownerId: string, projectId: string) => Promise<boolean> | boolean;
  createAssetId?: () => string;
}
/** Remove only this job's two regular files after a downstream registration failure. */
export async function removeNawaCharacterSpeechAsset(
  options: NawaCharacterSpeechAssetOptions,
  context: NawaCharacterAssetContext,
  assetId: string,
): Promise<void> {
  if (!options || !path.isAbsolute(options.baseDir) || !SAFE_ID.test(options.ownerId)
    || context.ownerId !== options.ownerId || !SAFE_ID.test(context.projectId)
    || !SAFE_ID.test(assetId) || typeof options.verifyProjectOwner !== 'function') {
    throw new Error('Nawa asset cleanup identity is invalid.');
  }
  let isOwner = false;
  try { isOwner = await options.verifyProjectOwner(options.ownerId, context.projectId); } catch { /* fail closed */ }
  if (isOwner !== true) throw new Error('Project ownership could not be reverified; Nawa cleanup denied.');
  const dir = ensureRealDirectoryTree(options.baseDir, 'assets', options.ownerId, context.projectId);
  for (const suffix of ['.meta.json', '.bin']) {
    const target = path.join(dir, assetId + suffix);
    try {
      const stat = fs.lstatSync(target);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error('Nawa cleanup target must be a regular file.');
      }
      fs.unlinkSync(target);
    } catch (error) {
      if (error instanceof Error && 'code' in error
        && (error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
  }
}

export function createNawaCharacterSpeechAssetPersister(options: NawaCharacterSpeechAssetOptions) {
  if (!options || typeof options.baseDir !== 'string' || !path.isAbsolute(options.baseDir)
    || typeof options.ownerId !== 'string' || !SAFE_ID.test(options.ownerId)
    || typeof options.verifyProjectOwner !== 'function') {
    throw new Error('A valid absolute data directory and authenticated owner ID are required.');
  }
  const createAssetId = options.createAssetId ?? (() => 'nawa_speech_' + crypto.randomBytes(12).toString('hex'));
  return async (input: { profile: ResolvedCharacterVoiceProfile; context: NawaCharacterAssetContext; audio: SpeechProviderOutput }): Promise<NawaCharacterSpeechAssetResult> => {
    const { profile, context, audio } = input;
    if (!profile || !context || !SAFE_ID.test(context.projectId) || !SAFE_ID.test(context.episodeId)
      || !SAFE_ID.test(context.sceneId) || context.ownerId !== options.ownerId
      || context.voiceConsentVerified !== true
      || !SAFE_ID.test(profile.characterId) || !/^[A-Z0-9_-]{3,32}$/.test(profile.permanentCharacterCode)
      || !/^voice_[A-Za-z0-9_-]{1,120}$/.test(profile.voiceProfileId)
      || !Number.isSafeInteger(profile.voiceProfileRevision) || profile.voiceProfileRevision < 1
      || (profile.baseVoiceId !== 'ur_male' && profile.baseVoiceId !== 'ur_female')
      || profile.nawaVoiceId !== profile.baseVoiceId) {
      throw new Error('Nawa character asset identity or verified voice consent is invalid.');
    }
    if (!audio || audio.providerId !== NAWA_PROVIDER_ID || audio.modelId !== NAWA_MODEL_ID
      || audio.mimeType !== 'audio/wav' || audio.sampleRateHz !== 22050 || !Buffer.isBuffer(audio.bytes)
      || audio.bytes.length < 44 || audio.bytes.length > MAX_SPEECH_AUDIO_BYTES) {
      throw new Error('Only verified Nawa WAV output can be persisted by this storage adapter.');
    }
    const bytes = decodeVerifiedWav(audio.bytes.toString('base64'));
    let isOwner = false;
    try { isOwner = await options.verifyProjectOwner(options.ownerId, context.projectId); } catch { /* fail closed */ }
    if (isOwner !== true) throw new Error('Project ownership could not be verified; Nawa speech persistence denied.');
    const assetId = createAssetId();
    if (typeof assetId !== 'string' || !SAFE_ID.test(assetId)) throw new Error('Nawa speech asset ID is invalid.');
    const dir = ensureRealDirectoryTree(options.baseDir, 'assets', options.ownerId, context.projectId);
    const filePath = path.join(dir, assetId + '.bin');
    const metaPath = path.join(dir, assetId + '.meta.json');
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const speakerIdentityKey = crypto.createHash('sha256').update([
      profile.permanentCharacterCode, profile.voiceProfileId, String(profile.voiceProfileRevision),
      NAWA_PROVIDER_ID, NAWA_MODEL_ID, profile.nawaVoiceId, 'ur-pk',
    ].join('\u001f')).digest('hex');
    const metadata: NawaCharacterSpeechAssetMetadata = {
      assetId, ownerId: options.ownerId, projectId: context.projectId, episodeId: context.episodeId,
      sceneId: context.sceneId, characterId: profile.characterId,
      permanentCharacterCode: profile.permanentCharacterCode, voiceProfileId: profile.voiceProfileId,
      voiceProfileRevision: profile.voiceProfileRevision, voice: profile.nawaVoiceId, language: 'ur-PK',
      providerId: NAWA_PROVIDER_ID, modelId: NAWA_MODEL_ID, mimeType: 'audio/wav',
      fileName: assetId + '.wav', byteSize: bytes.length, sha256, speakerIdentityKey,
      createdAt: new Date().toISOString(),
    };
    writeNewFileAtomic(filePath, bytes);
    try { writeNewFileAtomic(metaPath, Buffer.from(JSON.stringify(metadata), 'utf8')); }
    catch (error) { try { fs.unlinkSync(filePath); } catch { /* preserve original error */ } throw error; }
    return { assetId, metadata };
  };
}
