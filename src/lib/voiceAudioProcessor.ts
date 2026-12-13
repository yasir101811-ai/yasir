import { processOffline } from '@soundtouchjs/audio-worklet';
import processorUrl from '@soundtouchjs/audio-worklet/processor?url';
import { encodePcmWav } from './voiceWavEncoder';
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
