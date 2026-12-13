import assert from 'node:assert/strict';
import {executeSpeechJob} from './speechJobExecution.ts';
import {validateSpeechJobRequest} from './speechJobContract.ts';
import type {GeneratedSpeech} from './ttsProvider.ts';
const input={projectId:'project_1',episodeId:'episode_1',sceneId:'scene_1',permanentCharacterCode:'CHAR_001',voiceProfileId:'voice_001',voiceProfileRevision:1,language:'ur-PK',text:'السلام علیکم',voice:'Kore'};
function wav(){const b=Buffer.alloc(46);b.write('RIFF',0,'ascii');b.writeUInt32LE(38,4);b.write('WAVE',8,'ascii');b.write('fmt ',12,'ascii');b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(8000,28);b.writeUInt16LE(1,32);b.writeUInt16LE(8,34);b.write('data',36,'ascii');b.writeUInt32LE(2,40);b[44]=128;b[45]=129;return b;}
const audio:GeneratedSpeech={bytes:wav(),mimeType:'audio/wav',model:'gemini-3.8-flash-tts'};
const invalidGeneratedSpeech = (value: unknown): GeneratedSpeech => value as GeneratedSpeech;
function savedAsset(assetId='asset_audio_1'){
 const request=validateSpeechJobRequest(input);
 return {assetId,metadata:{assetId,projectId:request.projectId,ownerId:'user_123',fileName:assetId+'.wav',mimeType:'audio/wav' as const,byteSize:wav().length,sha256:'b'.repeat(64),speakerIdentityKey:request.speakerIdentityKey,permanentCharacterCode:request.permanentCharacterCode,voiceProfileId:request.voiceProfileId,voiceProfileRevision:request.voiceProfileRevision,voice:request.voice,episodeId:request.episodeId,sceneId:request.sceneId,language:request.language,providerId:request.providerId,modelId:request.modelId,model:'gemini-3.8-flash-tts',createdAt:new Date(0).toISOString()}};
}
{
 const events:string[]=[];const result=await executeSpeechJob(input,'speech:job_123:attempt:1',{
 reserveQuota:id=>{events.push('reserve:'+id);},commitQuota:id=>{events.push('commit:'+id);},releaseQuota:()=>{events.push('release');},
 generateSpeech:async(request)=>{events.push('generate');assert.equal(request.languageCode,undefined);return audio;},persistAudio:async({request,audio})=>{events.push('persist');assert.equal(request.permanentCharacterCode,'CHAR_001');assert.deepEqual(audio.bytes,wav());return savedAsset();}
 });
 assert.deepEqual(events,['reserve:speech:job_123:attempt:1','commit:speech:job_123:attempt:1','generate','persist']);assert.equal(result.assetId,'asset_audio_1');assert.equal(result.asset.projectId,'project_1');assert.equal(result.asset.sha256,'b'.repeat(64));assert.match(result.speakerIdentityKey,/^[a-f0-9]{64}$/);
}
{
 const events:string[]=[];await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:2',{reserveQuota:()=>{events.push('reserve');},commitQuota:()=>{throw Error('commit failed');},releaseQuota:()=>{events.push('release');},generateSpeech:async()=>audio,persistAudio:async()=>savedAsset('asset')}),/commit failed/);assert.deepEqual(events,['reserve','release']);
}
{
 const events:string[]=[];await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:3',{reserveQuota:()=>{events.push('reserve');},commitQuota:()=>{events.push('commit');},releaseQuota:()=>{events.push('release');},generateSpeech:async()=>{events.push('generate');throw Error('provider unavailable');},persistAudio:async()=>savedAsset('asset')}),/provider unavailable/);assert.deepEqual(events,['reserve','commit','generate']);
}
{
 const events:string[]=[];await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:4',{reserveQuota:()=>{events.push('reserve');},commitQuota:()=>{events.push('commit');},releaseQuota:()=>{events.push('release');},generateSpeech:async()=>audio,persistAudio:async()=>{throw Error('disk full');}}),/disk full/);assert.deepEqual(events,['reserve','commit']);
}
await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:5',{reserveQuota:()=>{},commitQuota:()=>{},releaseQuota:()=>{},generateSpeech:async()=>({...audio,bytes:Buffer.from('not WAV')}),persistAudio:async()=>savedAsset('asset')}),/WAV/);
await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:7',{reserveQuota:()=>{},commitQuota:()=>{},releaseQuota:()=>{},generateSpeech:async()=>audio,persistAudio:async()=>{const saved=savedAsset('asset');saved.metadata.voice='Puck';return saved;}}),/metadata that does not match/);
await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:6',{reserveQuota:()=>{},commitQuota:()=>{},releaseQuota:()=>{},generateSpeech:async()=>audio,persistAudio:async()=>{const saved=savedAsset('asset');saved.metadata.projectId='other_project';return saved;}}),/metadata that does not match/);
await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:11',{reserveQuota:()=>{},commitQuota:()=>{},releaseQuota:()=>{},generateSpeech:async()=>invalidGeneratedSpeech({...audio,model:'unapproved-model'}),persistAudio:async()=>savedAsset('asset')}),/metadata that does not match/);
await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:9',{reserveQuota:()=>{},commitQuota:()=>{},releaseQuota:()=>{},generateSpeech:async()=>audio,persistAudio:async()=>{const saved=savedAsset('asset');saved.metadata.providerId='nawa' as typeof saved.metadata.providerId;return saved;}}),/metadata that does not match/);
await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:10',{reserveQuota:()=>{},commitQuota:()=>{},releaseQuota:()=>{},generateSpeech:async()=>audio,persistAudio:async()=>{const saved=savedAsset('asset');saved.metadata.modelId='different-model' as typeof saved.metadata.modelId;return saved;}}),/metadata that does not match/);
await assert.rejects(executeSpeechJob(input,'speech:job_123:attempt:8',{reserveQuota:()=>{},commitQuota:()=>{},releaseQuota:()=>{},generateSpeech:async()=>audio,persistAudio:async()=>{const saved=savedAsset('asset');saved.metadata.fileName='../outside.wav';return saved;}}),/metadata that does not match/);
await assert.rejects(executeSpeechJob(input,'bad id',{reserveQuota:()=>{},commitQuota:()=>{},releaseQuota:()=>{},generateSpeech:async()=>audio,persistAudio:async()=>savedAsset('asset')}),/reservation ID/);
console.log('Speech execution tests passed: quota ordering, WAV verification, and persisted asset metadata binding.');
