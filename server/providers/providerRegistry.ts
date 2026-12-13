import { GoogleGenAI } from '@google/genai';

export interface ProviderStatus {
  id: string;
  modality: 'text' | 'image' | 'video' | 'tts' | 'lipsync';
  name: string;
  configured: boolean;
  connected: boolean;
  freeTierEligible: boolean;
  modelOrEndpoint: string;
  statusMessage: string;
  hardwareNote?: string;
}

export function getProviderMatrix(): ProviderStatus[] {
  const hasGeminiKey = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  const localLlmUrl = process.env.LOCAL_LLM_BASE_URL?.trim();
  const localVideoUrl = process.env.LOCAL_VIDEO_PROVIDER_URL?.trim();
  const localTtsUrl = process.env.LOCAL_TTS_PROVIDER_URL?.trim();
  const localLipSyncUrl = process.env.LOCAL_LIPSYNC_PROVIDER_URL?.trim();

  return [
    {
      id: 'gemini-free-text',
      modality: 'text',
      name: 'Google Gemini Free-Tier Text',
      configured: hasGeminiKey,
      connected: false,
      freeTierEligible: true,
      modelOrEndpoint: 'gemini-4-hydrogen',
      statusMessage: hasGeminiKey
        ? 'API key is configured, but this synchronous status does not verify model access. Run Diagnostics for a live Gemini test.'
        : 'GEMINI_API_KEY not set on server. Manual Story Bible, planning & exports remain active.',
      hardwareNote: 'Cloud API (requires free-tier eligible project key; zero local GPU needed).',
    },
    {
      id: 'local-llm-openai',
      modality: 'text',
      name: 'Local OpenAI-Compatible LLM (Optional Ollama / llama.cpp)',
      configured: Boolean(localLlmUrl),
      connected: false,
      freeTierEligible: true,
      modelOrEndpoint: localLlmUrl || 'Not configured (set LOCAL_LLM_BASE_URL)',
      statusMessage: localLlmUrl
        ? `Endpoint configured at ${localLlmUrl}; reachability and compatibility have not been tested.`
        : 'Not connected. Configure LOCAL_LLM_BASE_URL for offline local LLM story analysis.',
      hardwareNote: 'Local host requires 16+ GB RAM or 8+ GB VRAM GPU (e.g., Qwen 2.5 7B/14B via Ollama).',
    },
    {
      id: 'image-provider',
      modality: 'image',
      name: 'Image Reference Generator',
      configured: false,
      connected: false,
      freeTierEligible: false,
      modelOrEndpoint: 'Disabled in Free Mode (paid Gemini image models blocked)',
      statusMessage: 'This feature is unavailable in Free Mode. Upload authorized character reference PNG/JPEG/WebP files manually.',
      hardwareNote: 'Optional future local Stable Diffusion/Flux requires 8-12 GB NVIDIA VRAM.',
    },
    {
      id: 'video-provider',
      modality: 'video',
      name: 'Video Clip Generator',
      configured: Boolean(localVideoUrl),
      connected: false,
      freeTierEligible: Boolean(localVideoUrl),
      modelOrEndpoint: localVideoUrl || 'Disabled in Free Mode (no free video provider connected)',
      statusMessage: localVideoUrl
        ? `Custom local video endpoint configured at ${localVideoUrl}; no compatible generation test has verified it.`
        : 'Video generation is currently unavailable because no working video provider is connected.',
      hardwareNote: 'Local open-weights video models (Wan/CogVideoX/HunyuanVideo) require 16-24+ GB VRAM GPU.',
    },
    {
      id: 'tts-provider',
      modality: 'tts',
      name: 'Gemini TTS Candidate (pricing, access & Urdu unverified)',
      configured: Boolean(localTtsUrl || hasGeminiKey),
      connected: false,
      freeTierEligible: false,
      modelOrEndpoint: localTtsUrl || (hasGeminiKey ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-tts (GEMINI_API_KEY required)'),
      statusMessage: localTtsUrl
        ? `Custom local TTS endpoint configured at ${localTtsUrl}; no compatible Urdu generation test has verified it.`
        : hasGeminiKey
          ? 'Gemini 3.8 Flash TTS candidate detected. Pricing, account access, and Urdu language quality/support are not verified for this account. Automatic voice generation remains disabled.'
          : 'Gemini 3.8 Flash TTS is only a candidate. Pricing, account access, and Urdu language quality/support are not verified. Do not enable voice generation until zero-cost eligibility and real Urdu audio are tested.',
      hardwareNote: 'Cloud TTS candidate; no local GPU required. Urdu support and speaker consistency require real-audio acceptance tests.',
    },
    {
      id: 'nawa-local-tts',
      modality: 'tts',
      name: 'Nawa Urdu TTS (Local CPU Candidate)',
      // The worker and pinned runtime are included in the deployment image and both
      // speaker paths passed the CI container smoke test. This is not job integration.
      configured: true,
      connected: false,
      // Free inference avoids a paid API, but the actual target host and no-cost
      // deployment eligibility have not yet been validated.
      freeTierEligible: false,
      modelOrEndpoint: 'nawa-tts-onnx (offline CPU, 22.05 kHz mono PCM-16)',
      statusMessage: 'Male and female Urdu WAV generation passed the deployment-container smoke test. Native Pakistani Urdu listening acceptance, target-host performance, and character-to-scene job integration are still pending; automatic Free Mode generation remains disabled.',
      hardwareNote: 'Local CPU inference in the container; target-host CPU, memory, latency and no-cost eligibility still require validation.',
    },
    {
      id: 'lipsync-provider',
      modality: 'lipsync',
      name: 'Facial Lip-Sync',
      configured: Boolean(localLipSyncUrl),
      connected: false,
      freeTierEligible: Boolean(localLipSyncUrl),
      modelOrEndpoint: localLipSyncUrl || 'Disabled in Free Mode (no lip-sync provider connected)',
      statusMessage: localLipSyncUrl
        ? `Custom local lip-sync endpoint configured at ${localLipSyncUrl}; no compatible generation test has verified it.`
        : 'Lip-sync is unavailable in Free Mode. Separate audio and video clips remain downloadable.',
      hardwareNote: 'Local Wav2Lip/MuseTalk requires 8+ GB VRAM GPU.',
    },
  ];
}

export async function probeGeminiTextAccess(): Promise<{
  ok: boolean;
  status: 'pass' | 'blocked' | 'fail';
  detail: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      ok: false,
      status: 'blocked',
      detail: 'GEMINI_API_KEY is not configured in server secrets.',
    };
  }
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const res = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: 'Reply with OK',
    });
    return {
      ok: true,
      status: 'pass',
      detail: `gemini-4-hydrogen responded (${(res.text || '').trim().slice(0, 32)}).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const blocked = /free tier is not available|PERMISSION_DENIED|403|429|RESOURCE_EXHAUSTED/i.test(msg);
    return {
      ok: false,
      status: blocked ? 'blocked' : 'fail',
      detail: msg.slice(0, 400),
    };
  }
}
