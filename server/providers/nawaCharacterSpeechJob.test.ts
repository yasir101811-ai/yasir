import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { executeNawaCharacterSpeechJob } from './nawaCharacterSpeechJob.ts';
import type { SpeechProviderAdapter } from './speechProviderContract.ts';

function wav() {
  const out=Buffer.alloc(48); out.write('RIFF',0); out.writeUInt32LE(40,4); out.write('WAVE',8);
  out.write('fmt ',12); out.writeUInt32LE(16,16); out.writeUInt16LE(1,20); out.writeUInt16LE(1,22);
  out.writeUInt32LE(22050,24); out.writeUInt32LE(44100,28); out.writeUInt16LE(2,32); out.writeUInt16LE(16,34);
  out.write('data',36); out.writeUInt32LE(4,40); return out;
}
const profile=resolveCharacterVoiceProfile({id:'character_1',permanentCharacterCode:'CHAR-001',voiceProfileId:'voice_001',voiceProfileRevision:2,voiceProviderRef:'ur_female'});
const root=fs.mkdtempSync(path.join(os.tmpdir(),'nawa-job-'));
let generated=0;
const adapter:SpeechProviderAdapter={
 providerId:'nawa',modelId:'nawa-tts-onnx',outputMimeType:'audio/wav',sampleRateHz:22050,allowedVoiceIds:['ur_female','ur_male'],
 async generate(request){generated++;assert.equal(request.voiceId,'ur_female');return {bytes:wav(),mimeType:'audio/wav',sampleRateHz:22050,providerId:'nawa',modelId:'nawa-tts-onnx'};}
};
const input={
 profile,text:'یہ مکمل آزمائش ہے۔',
 context:{ownerId:'user_1',projectId:'project_1',episodeId:'episode_1',sceneId:'scene_1',voiceConsentVerified:true},
 storage:{baseDir:root,ownerId:'user_1',verifyProjectOwner:()=>true,createAssetId:()=>'job_asset_1'},
 adapter,
};
try {
 const result=await executeNawaCharacterSpeechJob(input);
 assert.equal(result.metadata.characterId,'character_1');
 assert.equal(result.metadata.providerId,'nawa');
 assert.equal(generated,1);
 const badAdapter:SpeechProviderAdapter={...adapter,async generate(){throw new Error('synthetic failure');}};
 await assert.rejects(()=>executeNawaCharacterSpeechJob({...input,adapter:badAdapter,storage:{...input.storage,createAssetId:()=>'never_saved'}}),/synthetic failure/);
 assert.equal(fs.existsSync(path.join(root,'assets','user_1','project_1','never_saved.bin')),false);
 await assert.rejects(()=>executeNawaCharacterSpeechJob({...input,context:{...input.context,voiceConsentVerified:false}}),/consent/);
 const failingDb = {
  collection(){return {doc(){return {get:async()=>({exists:false}),collection(){return {doc(){return {get:async()=>({exists:false})};}};}};}};},
  async runTransaction(){throw new Error('synthetic Firestore outage');},
 };
 await assert.rejects(()=>executeNawaCharacterSpeechJob({
  ...input,
  storage:{...input.storage,createAssetId:()=>'rollback_asset_1'},
  registration:{db:failingDb as never,timestamp:new Date()},
 }),/synthetic Firestore outage/);
 assert.equal(fs.existsSync(path.join(root,'assets','user_1','project_1','rollback_asset_1.bin')),false);
 assert.equal(fs.existsSync(path.join(root,'assets','user_1','project_1','rollback_asset_1.meta.json')),false);
 const committedDb = {
  collection(){return {doc(){return {get:async()=>({exists:false}),collection(){return {doc(){return {get:async()=>({exists:true})};}};}};}};},
  async runTransaction(){throw new Error('late Firestore response failure');},
 };
 await assert.rejects(()=>executeNawaCharacterSpeechJob({
  ...input,storage:{...input.storage,createAssetId:()=>'preserve_registered_asset'},
  registration:{db:committedDb as never,timestamp:new Date()},
 }),/late Firestore response failure/);
 assert.equal(fs.existsSync(path.join(root,'assets','user_1','project_1','preserve_registered_asset.bin')),true);
 const unknownDb = {
  collection(){return {doc(){return {get:async()=>({exists:false}),collection(){return {doc(){return {get:async()=>{throw new Error('lookup unavailable');}};}};}};}};},
  async runTransaction(){throw new Error('transaction outcome unknown');},
 };
 await assert.rejects(()=>executeNawaCharacterSpeechJob({
  ...input,storage:{...input.storage,createAssetId:()=>'preserve_uncertain_asset'},
  registration:{db:unknownDb as never,timestamp:new Date()},
 }),/outcome is uncertain/);
 assert.equal(fs.existsSync(path.join(root,'assets','user_1','project_1','preserve_uncertain_asset.bin')),true);


 console.log('Nawa character speech job orchestration tests passed.');
} finally {fs.rmSync(root,{recursive:true,force:true});}
