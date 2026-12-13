import { processOffline } from '@soundtouchjs/audio-worklet';
import processorUrl from '@soundtouchjs/audio-worklet/processor?url';
import { normalizeVoiceAudioSettings, type VoiceAudioProcessingSettings } from './voiceAudioSettings';

const MAX_INPUT_BYTES = 25 * 1024 * 1024;

/**
 * Applies a character's saved pitch and pace to an uploaded/generated audio sample.
 * Processing is local in the browser; no audio is uploaded to a third-party service.
 */
export async function processCharacterVoiceSample(
  file: Blob,
  settings: VoiceAudioProcessingSettings,
): Promise<Blob> {
  if (!(file instanceof Blob) || file.size <= 0 || file.size > MAX_INPUT_BYTES) {
    throw new Error('Choose a non-empty audio file smaller than 25 MB.');
  }
  // Existing profiles store log-F0 units; ~0.058 corresponds to one semitone.
  const { speed, pitchSemitones } = normalizeVoiceAudioSettings(settings);

  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) throw new Error('This browser does not support Web Audio processing.');

  const context = new AudioContextConstructor();
  try {
    const input = await context.decodeAudioData(await file.arrayBuffer());
    if (input.length === 0 || input.numberOfChannels < 1) {
      throw new Error('The selected audio file contains no usable audio.');
    }
    const output = await processOffline({
      input,
      processorUrl,
      pitchSemitones,
      playbackRate: speed,
    });
    return encodePcmWav(output);
  } finally {
    await context.close().catch(() => undefined);
  }
}

export function encodePcmWav(audio: AudioBuffer): Blob {
  if (!Number.isSafeInteger(audio.sampleRate) || audio.sampleRate < 8_000 || audio.sampleRate > 192_000
    || !Number.isSafeInteger(audio.length) || audio.length <= 0
    || !Number.isSafeInteger(audio.numberOfChannels) || audio.numberOfChannels < 1) {
    throw new Error('Processed audio has invalid WAV dimensions or sample rate.');
  }
  const channels = Math.min(2, Math.max(1, audio.numberOfChannels));
  const bytesPerSample = 2;
  const dataLength = audio.length * channels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);
  const writeText = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, audio.sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, dataLength, true);

  const channelData = Array.from({ length: channels }, (_, channel) => audio.getChannelData(channel));
  let offset = 44;
  for (let frame = 0; frame < audio.length; frame += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += bytesPerSample;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}
