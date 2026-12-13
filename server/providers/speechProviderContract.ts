/** Provider-neutral speech contracts. This registry is scaffolding only: no engine is enabled by default. */
import { MAX_SPEECH_AUDIO_BYTES, readVerifiedWavInfo } from './speechWav.ts';

export const MAX_SPEECH_TEXT_CHARACTERS = 4_000;
export const MAX_SPEECH_STYLE_CHARACTERS = 1_000;

export interface SpeechProviderRequest {
  text: string;
  voiceId: string;
  language: string;
  /** Optional bounded model-native speaking pace; adapters may reject unsupported controls. */
  pace?: number;
  style?: string;
}

export interface SpeechProviderOutput {
  bytes: Buffer;
  mimeType: 'audio/wav';
  sampleRateHz: number;
  providerId: string;
  modelId: string;
}

export interface SpeechProviderAdapter {
  readonly providerId: string;
  readonly modelId: string;
  readonly outputMimeType: 'audio/wav';
  readonly sampleRateHz: number;
  readonly allowedVoiceIds: readonly string[];
  generate(request: SpeechProviderRequest): Promise<SpeechProviderOutput>;
}

export interface SpeechProviderPolicyEntry {
  providerId: string;
  modelId: string;
  voiceIds: readonly string[];
  enabled: boolean;
  reason?: string;
}

/** Deliberately empty: candidates must pass licensing, runtime, Urdu audio and zero-cost gates first. */
export const SPEECH_PROVIDER_POLICY: readonly SpeechProviderPolicyEntry[] = Object.freeze([
  {
    providerId: 'gemini',
    modelId: 'gemini-3.8-flash-tts',
    voiceIds: Object.freeze([]),
    enabled: false,
    reason: 'Urdu output and no-cost/no-card eligibility are not verified for this account.',
  },
  {
    providerId: 'nawa',
    modelId: 'nawa-tts-onnx',
    voiceIds: Object.freeze(['ur_female', 'ur_male']),
    enabled: false,
    reason: 'Runtime installation and native Urdu audio acceptance tests are pending; keep disabled.',
  },
]);

export function validateSpeechProviderRequest(input: SpeechProviderRequest): SpeechProviderRequest {
  if (!input || typeof input.text !== 'string') throw new Error('Speech text is required.');
  const text = input.text.trim();
  if (!text || text.length > MAX_SPEECH_TEXT_CHARACTERS) {
    throw new Error(`Speech text must contain 1 to ${MAX_SPEECH_TEXT_CHARACTERS} characters.`);
  }
  if (typeof input.voiceId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(input.voiceId)) {
    throw new Error('A valid provider voice ID is required.');
  }
  if (typeof input.language !== 'string' || !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/.test(input.language)) {
    throw new Error('A valid BCP-47 language tag is required.');
  }
  if (input.pace !== undefined && (typeof input.pace !== 'number' || !Number.isFinite(input.pace) || input.pace < 0.88 || input.pace > 1.08)) {
    throw new Error('Speech pace must be between 0.88 and 1.08.');
  }
  if (input.style !== undefined && typeof input.style !== 'string') {
    throw new Error('Speech style must be text when provided.');
  }
  const style = input.style?.trim();
  if (style !== undefined && style.length > MAX_SPEECH_STYLE_CHARACTERS) throw new Error(`Speech style must not exceed ${MAX_SPEECH_STYLE_CHARACTERS} characters.`);
  return { text, voiceId: input.voiceId, language: input.language, ...(input.pace === undefined ? {} : { pace: input.pace }), ...(style ? { style } : {}) };
}

/** Creates a closed registry from explicit policy and adapters; unknown or disabled engines fail closed. */
export function createSpeechProviderRegistry(
  policy: readonly SpeechProviderPolicyEntry[],
  adapters: readonly SpeechProviderAdapter[],
) {
  const entries = new Map<string, { policy: SpeechProviderPolicyEntry; adapter?: SpeechProviderAdapter }>();
  const adapterKeys = new Set<string>();
  for (const adapter of adapters) {
    const key = `${adapter.providerId}:${adapter.modelId}`;
    if (adapterKeys.has(key)) throw new Error('Duplicate speech provider adapter registration.');
    adapterKeys.add(key);
  }
  for (const entry of policy) {
    const key = `${entry.providerId}:${entry.modelId}`;
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(entry.providerId)
      || !/^[A-Za-z0-9._-]{1,100}$/.test(entry.modelId) || entries.has(key)
      || !Array.isArray(entry.voiceIds) || new Set(entry.voiceIds).size !== entry.voiceIds.length
      || entry.voiceIds.some((voice) => typeof voice !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(voice))) {
      throw new Error('Speech provider policy contains an invalid or duplicate entry.');
    }
    const adapter = adapters.find((candidate) => candidate.providerId === entry.providerId && candidate.modelId === entry.modelId);
    if (entry.enabled && !adapter) throw new Error('An enabled speech provider has no matching adapter.');
    if (adapter && (adapter.outputMimeType !== 'audio/wav' || !Number.isSafeInteger(adapter.sampleRateHz)
      || adapter.sampleRateHz < 8_000 || adapter.sampleRateHz > 192_000
      || new Set(adapter.allowedVoiceIds).size !== adapter.allowedVoiceIds.length
      || entry.voiceIds.some((voice) => !adapter.allowedVoiceIds.includes(voice)))) {
      throw new Error('Speech adapter capabilities do not match the approved provider policy.');
    }
    entries.set(key, { policy: entry, ...(adapter ? { adapter } : {}) });
  }
  if (adapters.some((adapter) => !entries.has(`${adapter.providerId}:${adapter.modelId}`))) {
    throw new Error('An unregistered speech adapter was supplied.');
  }

  return {
    resolve(providerId: string, modelId: string, voiceId: string): SpeechProviderAdapter {
      const found = entries.get(`${providerId}:${modelId}`);
      if (!found || !found.policy.enabled || !found.adapter) {
        throw new Error(found?.policy.reason || 'Speech provider is not approved or enabled.');
      }
      if (!found.policy.voiceIds.includes(voiceId)) throw new Error('Voice ID is not approved for this speech provider.');
      return found.adapter;
    },
    list(): readonly SpeechProviderPolicyEntry[] {
      return policy.map((entry) => ({ ...entry, voiceIds: [...entry.voiceIds] }));
    },
  };
}

export function validateSpeechProviderOutput(
  output: SpeechProviderOutput,
  expected: { providerId: string; modelId: string; sampleRateHz: number },
): SpeechProviderOutput {
  if (!output || !Buffer.isBuffer(output.bytes) || output.bytes.length < 44
    || output.bytes.length > MAX_SPEECH_AUDIO_BYTES || output.mimeType !== 'audio/wav'
    || output.providerId !== expected.providerId || output.modelId !== expected.modelId
    || output.sampleRateHz !== expected.sampleRateHz) {
    throw new Error('Speech provider output does not match the approved audio contract.');
  }
  const wav = readVerifiedWavInfo(output.bytes);
  if (wav.sampleRateHz !== expected.sampleRateHz) {
    throw new Error('Speech WAV sample rate does not match the approved adapter capability.');
  }
  if (wav.channels !== 1) {
    throw new Error('Speech WAV output must be mono so dialogue assets have a consistent channel layout.');
  }
  if (wav.audioFormat === 3 && wav.bitsPerSample !== 32) {
    throw new Error('IEEE-float WAV speech output must use 32-bit samples.');
  }
  return output;
}
