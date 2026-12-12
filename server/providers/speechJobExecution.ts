import { validateSpeechJobRequest, type ValidatedSpeechJobRequest } from './speechJobContract.ts';
import { decodeVerifiedWav, generateGeminiSpeech, type GeneratedSpeech, type SpeechRequest } from './ttsProvider.ts';
export interface SpeechJobExecutionDependencies {
 reserveQuota(id:string):Promise<void>|void; commitQuota(id:string):Promise<void>|void; releaseQuota(id:string):Promise<void>|void;
 generateSpeech(request:SpeechRequest):Promise<GeneratedSpeech>;
 persistAudio(input:{request:ValidatedSpeechJobRequest;audio:GeneratedSpeech}):Promise<{assetId:string}>;
}
export interface SpeechJobExecutionResult {assetId:string;speakerIdentityKey:string;mimeType:'audio/wav';model:string;}
/** Commits quota immediately before provider invocation; committed remote attempts are never refunded. */
export async function executeSpeechJob(input:unknown,reservationId:string,deps:SpeechJobExecutionDependencies):Promise<SpeechJobExecutionResult>{
 if(typeof reservationId!=='string'||!/^[A-Za-z0-9:_-]{8,180}$/.test(reservationId))throw new Error('A valid speech quota reservation ID is required.');
 const request=validateSpeechJobRequest(input);let reserved=false;let committed=false;
 try{
  await deps.reserveQuota(reservationId);reserved=true;await deps.commitQuota(reservationId);committed=true;
  const audio=await deps.generateSpeech({text:request.text,voice:request.voice,...(request.style?{style:request.style}:{})});
  if(!audio||audio.mimeType!=='audio/wav'||!Buffer.isBuffer(audio.bytes))throw new Error('Speech provider returned an invalid WAV asset.');
  const bytes=decodeVerifiedWav(audio.bytes.toString('base64'));if(!bytes.equals(audio.bytes))throw new Error('Speech provider WAV verification did not preserve audio bytes.');
  const saved=await deps.persistAudio({request,audio:{...audio,bytes}});
  if(!saved||typeof saved.assetId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(saved.assetId))throw new Error('Speech audio storage did not return a valid asset ID.');
  return {assetId:saved.assetId,speakerIdentityKey:request.speakerIdentityKey,mimeType:'audio/wav',model:audio.model};
 }catch(error){if(reserved&&!committed)await deps.releaseQuota(reservationId);throw error;}
}
export function createGeminiSpeechGenerator(client?:Parameters<typeof generateGeminiSpeech>[1]):(request:SpeechRequest)=>Promise<GeneratedSpeech>{return request=>generateGeminiSpeech(request,client);}
