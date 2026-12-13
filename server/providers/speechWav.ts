/** Provider-neutral bounded WAV validation shared by all approved speech engines. */
export const MAX_SPEECH_AUDIO_BYTES = 10 * 1024 * 1024;

export function decodeVerifiedWav(base64: unknown): Buffer {
  if (typeof base64 !== 'string' || !base64 || base64.length % 4 !== 0
    || base64.length > Math.ceil(MAX_SPEECH_AUDIO_BYTES / 3) * 4
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
    throw new Error('TTS provider returned invalid base64 or oversized audio.');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 44 || bytes.length > MAX_SPEECH_AUDIO_BYTES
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


export interface VerifiedWavInfo {
  sampleRateHz: number;
  channels: number;
  audioFormat: number;
  bitsPerSample: number;
}

/** Reads the actual PCM/float format chunk after full RIFF validation; never trusts adapter metadata. */
export function readVerifiedWavInfo(input: Buffer): VerifiedWavInfo {
  if (!Buffer.isBuffer(input)) throw new Error('A WAV Buffer is required.');
  const bytes = decodeVerifiedWav(input.toString('base64'));
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkId = bytes.toString('ascii', offset, offset + 4);
    const chunkSize = bytes.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    if (chunkId === 'fmt ') {
      return {
        audioFormat: bytes.readUInt16LE(chunkStart),
        channels: bytes.readUInt16LE(chunkStart + 2),
        sampleRateHz: bytes.readUInt32LE(chunkStart + 4),
        bitsPerSample: bytes.readUInt16LE(chunkStart + 14),
      };
    }
    offset = chunkStart + chunkSize + (chunkSize % 2);
  }
  throw new Error('A valid WAV format chunk is required.');
}
