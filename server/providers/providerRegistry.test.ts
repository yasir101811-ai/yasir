import assert from 'node:assert/strict';
import { getProviderMatrix, probeGeminiTextAccess } from './providerRegistry.ts';

const envKeys = [
  'GEMINI_API_KEY',
  'LOCAL_LLM_BASE_URL',
  'LOCAL_VIDEO_PROVIDER_URL',
  'LOCAL_TTS_PROVIDER_URL',
  'LOCAL_LIPSYNC_PROVIDER_URL',
] as const;
const previous = new Map(envKeys.map((key) => [key, process.env[key]]));

try {
  for (const key of envKeys) delete process.env[key];

  const unavailable = getProviderMatrix();
  assert.equal(unavailable.length, 7);
  for (const provider of unavailable) {
    assert.equal(provider.connected, false, `${provider.id} must not claim an unverified connection`);
  }
  assert.equal(unavailable.find((provider) => provider.id === 'gemini-free-text')?.configured, false);
  assert.equal(unavailable.find((provider) => provider.id === 'image-provider')?.freeTierEligible, false);
  assert.match(unavailable.find((provider) => provider.id === 'video-provider')!.statusMessage, /no working video provider/i);
  const unavailableTts = unavailable.find((provider) => provider.id === 'tts-provider')!;
  assert.equal(unavailableTts.configured, false);
  assert.equal(unavailableTts.freeTierEligible, false, 'account access and Urdu output remain unverified, so eligibility must not be claimed');
  assert.equal(unavailableTts.connected, false);
  assert.match(unavailableTts.modelOrEndpoint, /gemini-3\.8-flash-tts/);
  assert.match(unavailableTts.statusMessage, /pricing, account access, and Urdu language quality\/support are not verified/i);
  assert.match(unavailable.find((provider) => provider.id === 'lipsync-provider')!.statusMessage, /unavailable/i);
  const nawa = unavailable.find((provider) => provider.id === 'nawa-local-tts')!;
  assert.equal(nawa.modality, 'tts');
  assert.equal(nawa.configured, true, 'the pinned local Nawa worker is included in the deployment image');
  assert.equal(nawa.connected, false, 'a container smoke test is not character-to-scene generation integration');
  assert.equal(nawa.freeTierEligible, false, 'target-host zero-cost eligibility is not yet verified');
  assert.match(nawa.statusMessage, /deployment-container smoke test/i);
  assert.match(nawa.statusMessage, /character-to-scene job integration.*pending/i);

  const blocked = await probeGeminiTextAccess();
  assert.deepEqual(blocked, {
    ok: false,
    status: 'blocked',
    detail: 'GEMINI_API_KEY is not configured in server secrets.',
  });

  process.env.GEMINI_API_KEY = 'test-placeholder-not-a-real-key';
  process.env.LOCAL_VIDEO_PROVIDER_URL = 'http://127.0.0.1:9001';
  process.env.LOCAL_TTS_PROVIDER_URL = 'http://127.0.0.1:9002';
  const configured = getProviderMatrix();
  const gemini = configured.find((provider) => provider.id === 'gemini-free-text')!;
  const video = configured.find((provider) => provider.id === 'video-provider')!;
  const tts = configured.find((provider) => provider.id === 'tts-provider')!;
  assert.equal(gemini.configured, true);
  assert.equal(gemini.connected, false, 'a configured API key is not proof of successful model access');
  assert.match(gemini.statusMessage, /does not verify model access/i);
  assert.equal(video.configured, true);
  assert.equal(video.connected, false, 'an endpoint URL is not proof of a compatible provider');
  assert.match(video.statusMessage, /no compatible generation test/i);
  assert.equal(tts.configured, true);
  assert.equal(tts.connected, false);
  assert.equal(tts.freeTierEligible, false, 'a configured local TTS URL must not be treated as zero-cost eligibility');
  assert.match(tts.statusMessage, /no compatible Urdu generation test/i);
  assert.equal(tts.modelOrEndpoint, 'http://127.0.0.1:9002', 'a configured local endpoint takes precedence over the Gemini candidate');

  console.log('Provider registry tests passed (unavailable, configured-but-unverified, and no-key diagnostic states).');
} finally {
  for (const key of envKeys) {
    const value = previous.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
