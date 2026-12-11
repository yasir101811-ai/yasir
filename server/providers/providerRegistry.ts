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
      modelOrEndpoint: 'gemini-4-hydrogen / gemini-3.5-flash-lite',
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
      name: 'Urdu Voice-Over (TTS)',
      configured: Boolean(localTtsUrl),
      connected: false,
      freeTierEligible: Boolean(localTtsUrl),
      modelOrEndpoint: localTtsUrl || 'Disabled in Free Mode (no Urdu TTS provider connected)',
      statusMessage: localTtsUrl
        ? `Custom local TTS endpoint configured at ${localTtsUrl}; no compatible generation test has verified it.`
        : 'Urdu TTS is unavailable in Free Mode. Dialogue scripts, speaker IDs, emotions, and manual WAV/MP3 uploads remain active.',
      hardwareNote: 'Local neural Urdu TTS / XTTS-v2 requires 4-8 GB VRAM or fast multi-core CPU.',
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
