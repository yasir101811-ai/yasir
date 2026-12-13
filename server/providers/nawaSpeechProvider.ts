import { spawn } from 'node:child_process';
import path from 'node:path';
import { MAX_SPEECH_AUDIO_BYTES, readVerifiedWavInfo } from './speechWav.ts';
import type { SpeechProviderAdapter, SpeechProviderOutput, SpeechProviderRequest } from './speechProviderContract.ts';

export const NAWA_PROVIDER_ID = 'nawa';
export const NAWA_MODEL_ID = 'nawa-tts-onnx';
export const NAWA_SAMPLE_RATE_HZ = 22_050;
export const NAWA_VOICE_IDS = Object.freeze(['ur_female', 'ur_male'] as const);
const MAX_TEXT_CHARACTERS = 1_000;
const DEFAULT_TIMEOUT_MS = 120_000;

type WorkerRunner = (input: { text: string; speaker: 'female' | 'male'; pace: number }) => Promise<Buffer>;

function runNawaWorker(input: { text: string; speaker: 'female' | 'male'; pace: number }): Promise<Buffer> {
  const python = process.env.NAWA_PYTHON?.trim() || 'python3';
  const workerPath = process.env.NAWA_WORKER_PATH?.trim()
    || path.join(process.cwd(), 'server', 'providers', 'nawa_tts_worker.py');
  const timeoutMs = Number(process.env.NAWA_TTS_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 300_000) {
    return Promise.reject(new Error('NAWA_TTS_TIMEOUT_MS must be between 1000 and 300000.'));
  }

  return new Promise((resolve, reject) => {
    const child = spawn(python, [workerPath], { shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let outputBytes = 0;
    let errorBytes = 0;
    let settled = false;
    const finish = (error?: Error, bytes?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(bytes!);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error('Nawa Urdu TTS worker timed out.'));
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_SPEECH_AUDIO_BYTES) {
        child.kill('SIGKILL');
        finish(new Error('Nawa Urdu TTS output exceeded the audio size limit.'));
        return;
      }
      stdout.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (errorBytes < 4_096) {
        const keep = chunk.subarray(0, 4_096 - errorBytes);
        stderr.push(keep);
        errorBytes += keep.length;
      }
    });
    child.once('error', (error) => finish(new Error(`Unable to start Nawa TTS worker: ${error.message}`)));
    child.once('close', (code) => {
      if (settled) return;
      if (code !== 0) {
        finish(new Error(Buffer.concat(stderr).toString('utf8').trim() || `Nawa TTS worker exited with code ${code}.`));
        return;
      }
      finish(undefined, Buffer.concat(stdout));
    });
    child.stdin.once('error', (error) => finish(new Error(`Unable to send text to Nawa TTS worker: ${error.message}`)));
    child.stdin.end(JSON.stringify(input), 'utf8');
  });
}

/** Offline Urdu CPU adapter. It stays opt-in until the installed model passes native audio acceptance tests. */
export function createNawaSpeechProviderAdapter(runner: WorkerRunner = runNawaWorker): SpeechProviderAdapter {
  return {
    providerId: NAWA_PROVIDER_ID,
    modelId: NAWA_MODEL_ID,
    outputMimeType: 'audio/wav',
    sampleRateHz: NAWA_SAMPLE_RATE_HZ,
    allowedVoiceIds: NAWA_VOICE_IDS,
    async generate(request: SpeechProviderRequest): Promise<SpeechProviderOutput> {
      if (!request || typeof request.text !== 'string' || !request.text.trim()
        || request.text.trim().length > MAX_TEXT_CHARACTERS) {
        throw new Error(`Nawa Urdu text must contain 1 to ${MAX_TEXT_CHARACTERS} characters.`);
      }
      if (request.language.toLowerCase() !== 'ur' && request.language.toLowerCase() !== 'ur-pk') {
        throw new Error('Nawa supports Urdu (ur or ur-PK) only.');
      }
      if (request.style?.trim()) {
        throw new Error('Nawa does not support expressive style instructions; use character delivery cues outside TTS.');
      }
      const speaker = request.voiceId === 'ur_female' ? 'female'
        : request.voiceId === 'ur_male' ? 'male' : null;
      if (!speaker) throw new Error('Nawa voice must be ur_female or ur_male.');
      const pace = request.pace ?? 1;
      if (typeof pace !== 'number' || !Number.isFinite(pace) || pace < 0.88 || pace > 1.08) {
        throw new Error('Nawa speaking pace must be between 0.88 and 1.08.');
      }
      const bytes = await runner({ text: request.text.trim(), speaker, pace });
      if (!Buffer.isBuffer(bytes) || bytes.length < 44 || bytes.length > MAX_SPEECH_AUDIO_BYTES) {
        throw new Error('Nawa returned an invalid or oversized WAV file.');
      }
      const wav = readVerifiedWavInfo(bytes);
      if (wav.sampleRateHz !== NAWA_SAMPLE_RATE_HZ || wav.channels !== 1 || wav.audioFormat !== 1 || wav.bitsPerSample !== 16) {
        throw new Error('Nawa must return 22.05 kHz mono PCM-16 WAV audio.');
      }
      return {
        bytes,
        mimeType: 'audio/wav',
        sampleRateHz: NAWA_SAMPLE_RATE_HZ,
        providerId: NAWA_PROVIDER_ID,
        modelId: NAWA_MODEL_ID,
      };
    },
  };
}
