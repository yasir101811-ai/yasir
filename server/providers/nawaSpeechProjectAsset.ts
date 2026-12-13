import crypto from 'node:crypto';
import type { ProjectAsset } from '../../src/types/studio.ts';
import type { NawaCharacterSpeechAssetMetadata } from './nawaCharacterSpeechAssetStorage.ts';
import type { NawaCharacterAssetContext } from './nawaCharacterSpeechAssetStorage.ts';

export interface NawaProjectAssetRegistrationContext extends NawaCharacterAssetContext {
  character: {
    id: string; projectId: string; ownerId: string; permanentCharacterCode: string;
    voiceProfileId: string; voiceProfileRevision: number; voiceProviderRef: string;
    voiceConsentVerified: boolean;
  };
  episode: {
    id: string; projectId: string; ownerId: string; episodeNumber: number;
    episodeOrder?: number;
    scenes: Array<{ sceneId?: string; sceneOrder?: number; characterCodes?: string[] }>;
  };
}
const SAFE_ID=/^[A-Za-z0-9_-]{1,128}$/;
export function buildNawaSpeechProjectAsset(
 metadata:NawaCharacterSpeechAssetMetadata,
 context:NawaProjectAssetRegistrationContext,
):Omit<ProjectAsset,'createdAt'> {
 const c=context.character,e=context.episode;
 if(!metadata||!context||!c||!e||!Array.isArray(e.scenes)
  ||![context.ownerId,context.projectId,context.episodeId,context.sceneId,c.id,e.id,metadata.assetId].every(v=>typeof v==='string'&&SAFE_ID.test(v))
  ||context.ownerId!==metadata.ownerId||context.projectId!==metadata.projectId||context.episodeId!==metadata.episodeId
  ||context.sceneId!==metadata.sceneId||context.voiceConsentVerified!==true
  ||c.ownerId!==context.ownerId||c.projectId!==context.projectId||e.ownerId!==context.ownerId||e.projectId!==context.projectId
  ||c.id!==metadata.characterId||c.permanentCharacterCode!==metadata.permanentCharacterCode
  ||c.voiceProfileId!==metadata.voiceProfileId||c.voiceProfileRevision!==metadata.voiceProfileRevision
  ||c.voiceProviderRef!==metadata.voice||c.voiceConsentVerified!==true
  ||metadata.providerId!=='nawa'||metadata.modelId!=='nawa-tts-onnx'||metadata.language!=='ur-PK'
  ||metadata.mimeType!=='audio/wav'||metadata.fileName!==metadata.assetId+'.wav'
  ||!Number.isSafeInteger(metadata.byteSize)||metadata.byteSize<44||metadata.byteSize>10*1024*1024
  ||!/^[a-f0-9]{64}$/.test(metadata.sha256)||!/^[a-f0-9]{64}$/.test(metadata.speakerIdentityKey)
  ||metadata.speakerIdentityKey!==crypto.createHash('sha256').update([metadata.permanentCharacterCode,metadata.voiceProfileId,String(metadata.voiceProfileRevision),'nawa','nawa-tts-onnx',metadata.voice,'ur-pk'].join(String.fromCharCode(31))).digest('hex')
  ||!Number.isSafeInteger(e.episodeNumber)||e.episodeNumber<1
  ||(e.episodeOrder!==undefined&&(!Number.isSafeInteger(e.episodeOrder)||e.episodeOrder<0))) {
  throw new Error('Nawa ProjectAsset registration identity or integrity metadata is invalid.');
 }
 const sceneIndex=e.scenes.findIndex(s=>s.sceneId===metadata.sceneId);
 const scene=e.scenes[sceneIndex];
 if(!scene||!Array.isArray(scene.characterCodes)||!scene.characterCodes.includes(metadata.permanentCharacterCode))
  throw new Error('Nawa speech scene does not contain the selected character.');
 if(e.scenes.some(s=>!s|| (s.sceneId!==undefined&&!SAFE_ID.test(s.sceneId))
  ||(s.sceneOrder!==undefined&&(!Number.isSafeInteger(s.sceneOrder)||s.sceneOrder<0))
  ||(s.characterCodes!==undefined&&(!Array.isArray(s.characterCodes)||s.characterCodes.some(code=>typeof code!=='string'||!/^[A-Z0-9_-]{3,32}$/.test(code))))))
  throw new Error('Nawa episode scene metadata is invalid.');
 return {
  id:metadata.assetId,projectId:context.projectId,ownerId:context.ownerId,kind:'generated_audio',
  fileName:metadata.fileName,mimeType:'audio/wav',byteSize:metadata.byteSize,sha256:metadata.sha256,
  characterId:c.id,episodeId:e.id,
  episodeOrder:Number.isSafeInteger(e.episodeOrder)?e.episodeOrder:e.episodeNumber,
  sceneOrder:Number.isSafeInteger(scene.sceneOrder)?scene.sceneOrder:sceneIndex,
  sourceType:'ai_generated',rightsAuthorized:false,archived:false,
 };
}
