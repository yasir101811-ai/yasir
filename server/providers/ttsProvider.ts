import { GoogleGenAI } from '@google/genai';

export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const MAX_TTS_TEXT_CHARACTERS = 4_000;
export const MAX_TTS_AUDIO_BYTES = 10 * 1024 * 1024;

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
  models: {
    generateContent(input: unknown): Promise<{
      candidates?: Array<{
        content?: {
          parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
        };
      }>;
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
  const languageCode = input.languageCode?.trim();
  if (languageCode !== undefined && !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/.test(languageCode)) {
    throw new Error('A valid BCP-47 language code is required when explicitly supplied.');
  }
  const style = input.style?.trim();
  if (style !== undefined && style.length > 200) {
    throw new Error('Speech style must not exceed 200 characters.');
  }
  return { text, voice: input.voice, ...(languageCode ? { languageCode } : {}), ...(style ? { style } : {}) };
}

export function decodeVerifiedWav(base64: unknown): Buffer {
  if (typeof base64 !== 'string' || !base64 || base64.length % 4 !== 0
    || base64.length > Math.ceil(MAX_TTS_AUDIO_BYTES / 3) * 4
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
    throw new Error('TTS provider returned invalid base64 or oversized audio.');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 44 || bytes.length > MAX_TTS_AUDIO_BYTES
    || bytes.toString('base64') !== base64
    || bytes.toString('ascii', 0, 4) !== 'RIFF'
    || bytes.toString('ascii', 8, 12) !== 'WAVE'
    || bytes.readUInt32LE(4) !== bytes.length - 8) {
    throw new Error('TTS provider did not return a structurally valid WAV file within the allowed size.');
  }

  let offset = 12;
  let format: { audioFormat: number; channels: number; sampleRate: number; byteRate: number; blockAlign: number; bitsPerSample: number } | undefined;
  let dataBytes = 0;
  while (offset + 8 <= bytes.length) {
    const chunkId = bytes.toString('ascii', offset, offset + 4);
    const chunkSize = bytes.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;
    if (chunkEnd > bytes.length) {
      throw new Error('TTS provider returned a WAV chunk outside the file boundary.');
    }
    if (chunkId === 'fmt ') {
      if (format || chunkSize < 16) throw new Error('TTS provider returned an invalid WAV format chunk.');
      format = {
        audioFormat: bytes.readUInt16LE(chunkStart),
        channels: bytes.readUInt16LE(chunkStart + 2),
        sampleRate: bytes.readUInt32LE(chunkStart + 4),
        byteRate: bytes.readUInt32LE(chunkStart + 8),
        blockAlign: bytes.readUInt16LE(chunkStart + 12),
        bitsPerSample: bytes.readUInt16LE(chunkStart + 14),
      };
    } else if (chunkId === 'data') {
      dataBytes += chunkSize;
    }
    offset = chunkEnd + (chunkSize % 2);
  }

  if (offset !== bytes.length || !format || dataBytes < 1
    || ![1, 3].includes(format.audioFormat)
    || ![1, 2].includes(format.channels)
    || format.sampleRate < 8_000 || format.sampleRate > 192_000
    || ![8, 16, 24, 32].includes(format.bitsPerSample)
    || format.blockAlign !== format.channels * format.bitsPerSample / 8
    || format.byteRate !== format.sampleRate * format.blockAlign
    || dataBytes % format.blockAlign !== 0) {
    throw new Error('TTS provider returned an unsupported or incomplete WAV audio stream.');
  }
  return bytes;
}

/** Calls Gemini 3.8 TTS through generateContent. Urdu is left to automatic language detection unless a supported locale is explicitly supplied. */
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
    httpOptions: { apiVersion: 'v1beta', headers: { 'User-Agent': 'dastaan-studio' } },
  }) as unknown as TtsGenerationClient;

  const response = await sdk.models.generateContent({
    model: GEMINI_TTS_MODEL,
    contents: [{
      role: 'user',
      parts: [{
        text: validated.text,
        ...(validated.style ? { speechMetadata: { style: validated.style } } : {}),
      }],
    }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: { ...(validated.languageCode ? { languageCode: validated.languageCode } : {}), voiceConfig: { voice: validated.voice } },
    },
  });
  const audio = response.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData;
  if (audio?.mimeType && !audio.mimeType.toLowerCase().startsWith('audio/wav')) {
    throw new Error(`Unsupported TTS audio MIME type: ${audio.mimeType}`);
  }
  return {
    bytes: decodeVerifiedWav(audio?.data),
    mimeType: 'audio/wav',
    model: GEMINI_TTS_MODEL,
  };
}
