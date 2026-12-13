import { GoogleGenAI } from '@google/genai';

export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const MAX_TTS_TEXT_CHARACTERS = 4_000;
export const MAX_TTS_AUDIO_BYTES = 10 * 1024 * 1024;
export const GEMINI_PREBUILT_VOICES = new Set([
  'Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede',
  'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba',
  'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar',
  'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi',
  'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat',
]);

export interface SpeechRequest {
  text: string;
  voice: string;
  style?: string;
  languageCode?: string;
}

export interface GeneratedSpeech {
  bytes: Buffer;
  mimeType: 'audio/wav';
  model: typeof GEMINI_TTS_MODEL;
}

export interface TtsGenerationClient {
  interactions: {
    create(input: unknown): Promise<{
      output_audio?: { data?: string };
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
  if (typeof input.voice !== 'string' || !GEMINI_PREBUILT_VOICES.has(input.voice)) {
    throw new Error('A supported Gemini prebuilt voice name is required.');
  }
  const languageCode = input.languageCode?.trim();
  if (languageCode) {
    throw new Error('This Gemini TTS adapter relies on automatic language detection; explicit languageCode is not supported.');
  }
  const style = input.style?.trim();
  if (style !== undefined && style.length > 1_000) {
    throw new Error('Speech style must not exceed 1000 characters.');
  }
  return { text, voice: input.voice, ...(style ? { style } : {}) };
}

export { decodeVerifiedWav } from './speechWav.ts';
import { decodeVerifiedWav } from './speechWav.ts';


/** Calls the documented Gemini 3.8 TTS Interactions API. Urdu is left to automatic language detection. */
export async function generateGeminiSpeech(
  request: SpeechRequest,
  client?: TtsGenerationClient,
): Promise<GeneratedSpeech> {
  const validated = validateSpeechRequest(request);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!client && (!apiKey || apiKey === 'MY_GEMINI_API_KEY')) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const sdk = client ?? new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1beta' },
  }) as unknown as TtsGenerationClient;

  const interaction = await sdk.interactions.create({
    model: GEMINI_TTS_MODEL,
    input: [{
      type: 'user_input',
      content: [{
        type: 'text',
        text: validated.text,
        ...(validated.style ? {
          annotations: [{ type: 'speech_metadata', style: validated.style }],
        } : {}),
      }],
    }],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [{ voice: validated.voice }],
    },
  });
  return {
    bytes: decodeVerifiedWav(interaction.output_audio?.data),
    mimeType: 'audio/wav',
    model: GEMINI_TTS_MODEL,
  };
}
