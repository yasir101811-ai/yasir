import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOwnerScopedSpeechAssetPersister } from './speechAssetStorage.ts';
import { buildSpeakerIdentityKey } from './speechJobContract.ts';
import { readRegularAssetFile } from '../assetFilesystem.ts';
import { MAX_TTS_AUDIO_BYTES } from './ttsProvider.ts';
function wav(): Buffer {
 const b=Buffer.alloc(46); b.write('RIFF',0,'ascii'); b.writeUInt32LE(38,4); b.write('WAVE',8,'ascii');
 b.write('fmt ',12,'ascii'); b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
 b.writeUInt32LE(8000,24); b.writeUInt32LE(8000,28); b.writeUInt16LE(1,32); b.writeUInt16LE(8,34);
 b.write('data',36,'ascii'); b.writeUInt32LE(2,40); b[44]=128; b[45]=129; return b;
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dastaan-speech-assets-'));
try {
 fs.mkdirSync(path.join(root,'assets'));
 const persist=createOwnerScopedSpeechAssetPersister({baseDir:root,ownerId:'user_123',verifyProjectOwner:(owner,project)=>owner==='user_123' && project==='project_1',createAssetId:()=> 'speech_asset_1'});
 const request={providerId:'gemini' as const,modelId:'gemini-3.8-flash-tts' as const,projectId:'project_1',episodeId:'episode_1',sceneId:'scene_1',permanentCharacterCode:'CHAR_001',voiceProfileId:'voice_001',voiceProfileRevision:3,language:'ur-PK',text:'السلام علیکم',voice:'Kore',speakerIdentityKey:buildSpeakerIdentityKey('CHAR_001','voice_001',3,'Kore','ur-PK')};
 const audio={bytes:wav(),mimeType:'audio/wav' as const,model:'gemini-3.8-flash-tts' as const};
 const result=await persist({request,audio}); assert.equal(result.assetId,'speech_asset_1'); assert.equal(result.metadata.fileName,'speech_asset_1.wav'); assert.equal(result.metadata.byteSize,audio.bytes.length); assert.match(result.metadata.sha256,/^[a-f0-9]{64}$/); assert.equal(result.metadata.speakerIdentityKey,request.speakerIdentityKey); assert.equal(result.metadata.voice,'Kore'); assert.equal(result.metadata.sceneId,request.sceneId);
 const dir=path.join(root,'assets','user_123','project_1');
 assert.deepEqual(readRegularAssetFile(path.join(dir,'speech_asset_1.bin')),audio.bytes);
 const meta=JSON.parse(readRegularAssetFile(path.join(dir,'speech_asset_1.meta.json')).toString('utf8'));
 assert.equal(meta.providerId,'gemini'); assert.equal(meta.modelId,'gemini-3.8-flash-tts'); assert.equal(meta.ownerId,'user_123'); assert.equal(meta.projectId,'project_1');
 assert.equal(meta.permanentCharacterCode,'CHAR_001'); assert.equal(meta.voiceProfileRevision,3);
 assert.equal(meta.speakerIdentityKey,request.speakerIdentityKey); assert.equal(meta.voice,'Kore'); assert.equal(meta.byteSize,audio.bytes.length); assert.equal(meta.sceneId,request.sceneId);
 assert.match(meta.sha256,/^[a-f0-9]{64}$/); assert.equal(meta.mimeType,'audio/wav');
 await assert.rejects(persist({request,audio:{...audio,bytes:Buffer.from('bad')}}),/WAV|base64|size/);
 await assert.rejects(persist({request:{...request,sceneId:'../bad'},audio}),/identity metadata/);
 await assert.rejects(persist({request:{...request,sceneId:undefined} as never,audio}),/identity metadata/);
 await assert.rejects(persist({request:{...request,voice:'Puck'},audio}),/identity metadata/);
 await assert.rejects(persist({request,audio:{...audio,model:'unverified-model' as typeof audio.model}}),/Gemini WAV/);
 await assert.rejects(persist({request,audio:{...audio,bytes:Buffer.alloc(MAX_TTS_AUDIO_BYTES+1)}}),/size/);
 assert.throws(()=>createOwnerScopedSpeechAssetPersister({baseDir:root,ownerId:'../bad',verifyProjectOwner:()=>true}),/owner ID/);
 const deniedRoot=path.join(root,'denied');
 const denied=createOwnerScopedSpeechAssetPersister({baseDir:deniedRoot,ownerId:'user_123',verifyProjectOwner:()=>false});
 await assert.rejects(denied({request,audio}),/ownership could not be verified/);
 assert.equal(fs.existsSync(path.join(deniedRoot,'assets')),false);
 const unavailable=createOwnerScopedSpeechAssetPersister({baseDir:path.join(root,'offline'),ownerId:'user_123',verifyProjectOwner:()=>{throw new Error('Firestore offline');}});
 await assert.rejects(unavailable({request,audio}),/ownership could not be verified/);
 const bad=createOwnerScopedSpeechAssetPersister({baseDir:root,ownerId:'user_123',verifyProjectOwner:()=>true,createAssetId:()=> '../bad'});
 await assert.rejects(bad({request,audio}),/invalid ID/);
 
 // Existing asset IDs must never overwrite user data. A metadata collision after
 // the binary publish must roll back only the newly written binary.
 const collisionDir=path.join(root,'assets','user_123','project_1');
 fs.mkdirSync(collisionDir,{recursive:true});
 const existingBinary=Buffer.from('keep existing asset');
 fs.writeFileSync(path.join(collisionDir,'speech_collision.bin'),existingBinary);
 const binaryCollision=createOwnerScopedSpeechAssetPersister({baseDir:root,ownerId:'user_123',verifyProjectOwner:()=>true,createAssetId:()=> 'speech_collision'});
 await assert.rejects(binaryCollision({request,audio}),/EEXIST/);
 assert.deepEqual(fs.readFileSync(path.join(collisionDir,'speech_collision.bin')),existingBinary);
 assert.equal(fs.existsSync(path.join(collisionDir,'speech_collision.meta.json')),false);

 const existingMetadata=Buffer.from(JSON.stringify({assetId:'speech_meta_collision',ownerId:'user_123',projectId:'project_1',preserve:true}));
 fs.writeFileSync(path.join(collisionDir,'speech_meta_collision.meta.json'),existingMetadata);
 const metadataCollision=createOwnerScopedSpeechAssetPersister({baseDir:root,ownerId:'user_123',verifyProjectOwner:()=>true,createAssetId:()=> 'speech_meta_collision'});
 await assert.rejects(metadataCollision({request,audio}),/EEXIST/);
 assert.equal(fs.existsSync(path.join(collisionDir,'speech_meta_collision.bin')),false);
 assert.deepEqual(fs.readFileSync(path.join(collisionDir,'speech_meta_collision.meta.json')),existingMetadata);

console.log('Owner-scoped speech asset tests passed: WAV structure, size, model, metadata and path validation.');
} finally { fs.rmSync(root,{recursive:true,force:true}); }
