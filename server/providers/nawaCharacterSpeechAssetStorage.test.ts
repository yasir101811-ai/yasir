import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveCharacterVoiceProfile } from './characterVoiceProfile.ts';
import { createNawaCharacterSpeechAssetPersister } from './nawaCharacterSpeechAssetStorage.ts';
import { NAWA_MODEL_ID, NAWA_PROVIDER_ID } from './nawaSpeechProvider.ts';

function wav() {
  const out = Buffer.alloc(48);
  out.write('RIFF',0); out.writeUInt32LE(40,4); out.write('WAVE',8);
  out.write('fmt ',12); out.writeUInt32LE(16,16); out.writeUInt16LE(1,20);
  out.writeUInt16LE(1,22); out.writeUInt32LE(22050,24); out.writeUInt32LE(44100,28);
  out.writeUInt16LE(2,32); out.writeUInt16LE(16,34); out.write('data',36); out.writeUInt32LE(4,40);
  return out;
}
const profile = resolveCharacterVoiceProfile({
  id:'character_1', permanentCharacterCode:'CHAR-001', voiceProfileId:'voice_001',
  voiceProfileRevision:2, voiceProviderRef:'ur_male',
});
const audio = { bytes:wav(), mimeType:'audio/wav' as const, sampleRateHz:22050,
  providerId:NAWA_PROVIDER_ID, modelId:NAWA_MODEL_ID };
const root = fs.mkdtempSync(path.join(os.tmpdir(),'nawa-assets-'));
try {
  const persist = createNawaCharacterSpeechAssetPersister({
    baseDir:root, ownerId:'user_1', verifyProjectOwner:async()=>true, createAssetId:()=>'nawa_asset_1',
  });
  const context = { ownerId:'user_1', projectId:'project_1', episodeId:'episode_1', sceneId:'scene_1', voiceConsentVerified:true };
  const saved = await persist({profile,context,audio});
  assert.equal(saved.metadata.providerId,'nawa');
  assert.equal(saved.metadata.permanentCharacterCode,'CHAR-001');
  assert.equal(fs.readFileSync(path.join(root,'assets','user_1','project_1','nawa_asset_1.bin')).length,48);
  await assert.rejects(()=>persist({profile,context:{...context,voiceConsentVerified:false},audio}),/consent/);
  const denied = createNawaCharacterSpeechAssetPersister({baseDir:root,ownerId:'user_1',verifyProjectOwner:()=>false,createAssetId:()=>'denied'});
  await assert.rejects(()=>denied({profile,context,audio}),/ownership/);
  const invalid = createNawaCharacterSpeechAssetPersister({baseDir:root,ownerId:'user_1',verifyProjectOwner:()=>true,createAssetId:()=>'bad'});
  await assert.rejects(()=>invalid({profile,context,audio:{...audio,providerId:'gemini'}}),/Only verified Nawa/);
  console.log('Nawa character speech asset storage tests passed.');
} finally { fs.rmSync(root,{recursive:true,force:true}); }
