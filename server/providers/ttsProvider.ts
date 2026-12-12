import { GoogleGenAI } from '@google/genai';

export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const MAX_TTS_TEXT_CHARACTERS = 4_000;
export const MAX_TTS_AUDIO_BYTES = 10 * 1024 * 1024;

export interface SpeechRequest {
  text: string;
  voice: string;
  style?: string;
}

export interface GeneratedSpeech {
  bytes: Buffer;
  mimeType: 'audio/wav';
  model: typeof GEMINI_TTS_MODEL;
}

export interface TtsInteractionClient {
  interactions: {
    create(input: unknown): Promise<{
      output_audio?: { data?: string; mime_type?: string };
    }>;
  };
}

export function validateSpeechRequest(input: SpeechRequest): SpeechRequest {
  if (!input || typeof input.text !== 'string') {
    throw new Error('Speech text is required.');
  }
  const text = input.text.trim();
  if (!text || text.length > MAX_TTS_TEXT_CHARACTERS) {
    throw new Error(`Speech text must contain 1 to ${MAX_TTS_TEXT_CHARACTERS} characters.`);
  }
  if (typeof input.voice !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.voice)) {
    throw new Error('A valid prebuilt voice name is required.');
  }
  const style = input.style?.trim();
  if (style !== undefined && style.length > 200) {
    throw new Error('Speech style must not exceed 200 characters.');
  }
  return { text, voice: input.voice, ...(style ? { style } : {}) };
}

export function decodeVerifiedWav(base64: unknown): Buffer {
  if (typeof base64 !== 'string' || !base64 || base64.length % 4 !== 0
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
    throw new Error('TTS provider returned invalid base64 audio.');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 44 || bytes.length > MAX_TTS_AUDIO_BYTES
    || bytes.toString('base64') !== base64
    || bytes.toString('ascii', 0, 4) !== 'RIFF'
    || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('TTS provider did not return a valid WAV file within the allowed size.');
  }
  return bytes;
}

/** Calls Gemini TTS through the Interactions API. Urdu quality and voice identity are not inferred here. */
export async function generateGeminiSpeech(
  request: SpeechRequest,
  client?: TtsInteractionClient,
): Promise<GeneratedSpeech> {
  const validated = validateSpeechRequest(request);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!client && (!apiKey || apiKey === 'MY_GEMINI_API_KEY')) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const sdk = client ?? new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1beta', headers: { 'User-Agent': 'dastaan-studio' } },
  }) as unknown as TtsInteractionClient;

  const content = [{
    type: 'text',
    text: validated.text,
    ...(validated.style ? {
      annotations: [{ type: 'speech_metadata', style: validated.style }],
    } : {}),
  }];
  const response = await sdk.interactions.create({
    model: GEMINI_TTS_MODEL,
    input: [{ type: 'user_input', content }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: validated.voice }] },
  });
  const audio = response.output_audio;
  if (audio?.mime_type && audio.mime_type !== 'audio/wav') {
    throw new Error(`Unsupported TTS audio MIME type: ${audio.mime_type}`);
  }
  return {
    bytes: decodeVerifiedWav(audio?.data),
    mimeType: 'audio/wav',
    model: GEMINI_TTS_MODEL,
  };
}
