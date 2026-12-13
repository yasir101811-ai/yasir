import assert from 'node:assert/strict';
import { resolveCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { buildNawaSpeechProjectAsset } from './nawaSpeechProjectAsset.ts';
import type { NawaCharacterSpeechAssetMetadata } from './nawaCharacterSpeechAssetStorage.ts';

const profile=resolveCharacterVoiceProfile({id:'character_1',permanentCharacterCode:'CHAR_001',voiceProfileId:'voice_001',voiceProfileRevision:2,voiceProviderRef:'ur_male'});
const metadata:NawaCharacterSpeechAssetMetadata={
 assetId:'nawa_asset_1',ownerId:'user_1',projectId:'project_1',episodeId:'episode_1',sceneId:'scene_2',
 characterId:'character_1',permanentCharacterCode:'CHAR_001',voiceProfileId:'voice_001',voiceProfileRevision:2,
 voice:'ur_male',language:'ur-PK',providerId:'nawa',modelId:'nawa-tts-onnx',mimeType:'audio/wav',
 fileName:'nawa_asset_1.wav',byteSize:48,sha256:'a'.repeat(64),speakerIdentityKey:'1b14acf76388ce4bd2ddfc04dbe69e01f887ea8c81af624e54098f92123107f2',createdAt:new Date(0).toISOString(),
};
const context={
 ownerId:'user_1',projectId:'project_1',episodeId:'episode_1',sceneId:'scene_2',voiceConsentVerified:true,
 character:{id:profile.characterId,projectId:'project_1',ownerId:'user_1',permanentCharacterCode:profile.permanentCharacterCode,
 voiceProfileId:profile.voiceProfileId,voiceProfileRevision:2,voiceProviderRef:'ur_male',voiceConsentVerified:true},
 episode:{id:'episode_1',projectId:'project_1',ownerId:'user_1',episodeNumber:2,episodeOrder:1,
 scenes:[{sceneId:'scene_1',characterCodes:['CHAR_002']},{sceneId:'scene_2',sceneOrder:4,characterCodes:['CHAR_001']}]},
};
const asset=buildNawaSpeechProjectAsset(metadata,context);
assert.equal(asset.kind,'generated_audio');assert.equal(asset.characterId,'character_1');
assert.equal(asset.episodeOrder,1);assert.equal(asset.sceneOrder,4);assert.equal(asset.rightsAuthorized,false);
assert.throws(()=>buildNawaSpeechProjectAsset({...metadata,providerId:'gemini'} as unknown as NawaCharacterSpeechAssetMetadata,context),/identity or integrity/);
assert.throws(()=>buildNawaSpeechProjectAsset(metadata,{...context,voiceConsentVerified:false}),/identity or integrity/);
assert.throws(()=>buildNawaSpeechProjectAsset(metadata,{...context,episode:{...context.episode,scenes:[{sceneId:'scene_2',characterCodes:['CHAR_002']}]}}),/does not contain/);
console.log('Nawa Firestore ProjectAsset mapping tests passed.');
