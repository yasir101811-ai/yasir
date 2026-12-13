import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerNawaSpeechAssetInFirestore } from './nawaSpeechFirestoreRegistration.ts';
import type { NawaCharacterSpeechAssetMetadata } from './nawaCharacterSpeechAssetStorage.ts';
function fixture(){
 const records=new Map<string,Record<string,unknown>>([
 ['projects/project_1',{id:'project_1',ownerId:'user_1'}],
 ['projects/project_1/characters/character_1',{id:'character_1',projectId:'project_1',ownerId:'user_1',
 permanentCharacterCode:'CHAR_001',voiceProfileId:'voice_001',voiceProfileRevision:2,voiceProviderRef:'ur_male',voiceConsentVerified:true}],
 ['projects/project_1/episodes/episode_1',{id:'episode_1',projectId:'project_1',ownerId:'user_1',episodeNumber:1,
 scenes:[{sceneId:'scene_1',characterCodes:['CHAR_001']}] }],
 ]);
 const ref=(path:string)=>({path,get:async()=>({exists:records.has(path),data:()=>records.get(path)}),
 collection:(name:string)=>({doc:(id:string)=>ref(path+'/'+name+'/'+id)})});
 const db={collection:(name:string)=>({doc:(id:string)=>ref(name+'/'+id)}),
 runTransaction:async<T>(work:(tx:{get:(ref:{path:string})=>Promise<{exists:boolean;data:()=>Record<string,unknown>|undefined}>;
 create:(ref:{path:string},data:Record<string,unknown>)=>void})=>Promise<T>)=>{
 const writes:Array<[string,Record<string,unknown>]>=[];const result=await work({get:async r=>({exists:records.has(r.path),data:()=>records.get(r.path)}),
 create:(r,d)=>writes.push([r.path,d])});for(const [p,d] of writes)records.set(p,d);return result;}};
 const metadata:NawaCharacterSpeechAssetMetadata={assetId:'nawa_1',ownerId:'user_1',projectId:'project_1',
 episodeId:'episode_1',sceneId:'scene_1',characterId:'character_1',permanentCharacterCode:'CHAR_001',
 voiceProfileId:'voice_001',voiceProfileRevision:2,voice:'ur_male',language:'ur-PK',providerId:'nawa',
 modelId:'nawa-tts-onnx',mimeType:'audio/wav',fileName:'nawa_1.wav',byteSize:48,sha256:'a'.repeat(64),
 speakerIdentityKey:'1b14acf76388ce4bd2ddfc04dbe69e01f887ea8c81af624e54098f92123107f2',createdAt:new Date(0).toISOString()};
 return {db,records,metadata};
}
test('registers owner-scoped Nawa audio metadata as a ProjectAsset',async()=>{
 const {db,records,metadata}=fixture();
 const asset=await registerNawaSpeechAssetInFirestore({db:db as never,ownerId:'user_1',projectId:'project_1',
 characterId:'character_1',metadata,timestamp:new Date(1)});
 assert.equal(asset.id,'nawa_1');assert.equal(asset.kind,'generated_audio');assert.equal(asset.rightsAuthorized,false);
 assert.equal(records.get('projects/project_1/assets/nawa_1')?.sha256,'a'.repeat(64));
});
test('rejects duplicate, unconsented and cross-scene Nawa assets',async()=>{
 const {db,records,metadata}=fixture();const input={db:db as never,ownerId:'user_1',projectId:'project_1',characterId:'character_1',metadata,timestamp:new Date(1)};
 await registerNawaSpeechAssetInFirestore(input);
 await assert.rejects(registerNawaSpeechAssetInFirestore(input),/already registered/);
 records.set('projects/project_1/characters/character_1',{...records.get('projects/project_1/characters/character_1'),voiceConsentVerified:false});
 await assert.rejects(registerNawaSpeechAssetInFirestore({...input,metadata:{...metadata,assetId:'nawa_2',fileName:'nawa_2.wav'}}),/identity or integrity/);
});
