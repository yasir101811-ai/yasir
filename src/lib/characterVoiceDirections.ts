import type { VoiceDeliveryStyle } from '../types/studio';

export interface CharacterVoiceDirection {
  id: string;
  label: string;
  tone: string;
  delivery: VoiceDeliveryStyle;
  instruction: string;
}

/**
 * Original, non-imitative Urdu voice directions. These are prompt directions,
 * not ten independently verified speakers; actual acoustic distinction needs listening tests.
 */
export const CHARACTER_VOICE_DIRECTIONS: readonly CharacterVoiceDirection[] = [
  { id: 'warm-lead', label: 'نرم اور پُراعتماد مرکزی کردار', tone: 'گرم، صاف اور متوازن', delivery: 'calm', instruction: 'Speak Urdu with a warm, clear, steady mid-range delivery, natural pauses, and confident but gentle emphasis.' },
  { id: 'deep-authority', label: 'گہری اور باوقار آواز', tone: 'گہرا اور پُرسکون', delivery: 'mature', instruction: 'Use a naturally grounded, lower-sounding Urdu delivery with measured pacing and restrained, dignified emphasis; avoid an artificial growl.' },
  { id: 'bright-youth', label: 'جوان اور چست آواز', tone: 'روشن اور پُرجوش', delivery: 'young', instruction: 'Deliver Urdu with a bright, lively, lighter-feeling tone, quicker but intelligible pacing, and conversational energy.' },
  { id: 'soft-sensitive', label: 'نرم اور حساس آواز', tone: 'ملائم اور جذباتی', delivery: 'emotional', instruction: 'Speak Urdu softly with a tender, intimate tone, gentle phrase endings, and emotionally sincere pauses.' },
  { id: 'firm-command', label: 'سخت اور فیصلہ کن آواز', tone: 'مضبوط اور دوٹوک', delivery: 'dramatic', instruction: 'Use a firm, focused Urdu delivery with crisp consonants, deliberate pacing, and controlled emphasis; do not shout.' },
  { id: 'quick-witty', label: 'تیز اور حاضر جواب آواز', tone: 'چنچل اور پھرتیلا', delivery: 'happy', instruction: 'Use a nimble, conversational Urdu rhythm with light playful energy and clean articulation; keep the delivery believable.' },
  { id: 'restrained-sad', label: 'دبی ہوئی اداس آواز', tone: 'مدھم اور غمگین', delivery: 'sad', instruction: 'Speak Urdu with subdued energy, slightly slower pacing, delicate pauses, and restrained sadness without melodramatic distortion.' },
  { id: 'elder-wise', label: 'بزرگ اور تجربہ کار آواز', tone: 'ٹھہرا ہوا اور سنجیدہ', delivery: 'elderly', instruction: 'Use a patient, measured Urdu cadence with thoughtful pauses and calm authority; keep pronunciation clear and avoid caricature.' },
  { id: 'energetic-bold', label: 'توانا اور بے باک آواز', tone: 'توانا اور پُرعزم', delivery: 'dramatic', instruction: 'Deliver Urdu with energetic projection, decisive rhythm, and confident emphasis while preserving natural conversational texture.' },
  { id: 'cool-observer', label: 'ٹھنڈی اور مشاہدہ کرنے والی آواز', tone: 'ٹھنڈا اور غیر متزلزل', delivery: 'calm', instruction: 'Use an even, composed Urdu delivery with precise articulation, minimal pitch movement, and controlled, thoughtful pauses.' },
] as const;

export function getCharacterVoiceDirection(id: string): CharacterVoiceDirection {
  const direction = CHARACTER_VOICE_DIRECTIONS.find((item) => item.id === id);
  if (!direction) throw new Error('Unknown character voice direction.');
  return direction;
}

/** Keep this selected direction unchanged for the character's entire series. */
export function buildCharacterVoiceStyle(id: string, sceneEmotion?: string): string {
  const direction = getCharacterVoiceDirection(id);
  const emotion = typeof sceneEmotion === 'string' ? sceneEmotion.trim().slice(0, 48) : '';
  const suffix = emotion ? ` Scene emotion: ${emotion}; express it without changing the character's underlying voice identity.` : '';
  return (direction.instruction + suffix).slice(0, 200);
}

/**
 * Stable provider voice references for character profiles. These are only
 * routing identifiers: they do not certify Urdu support or acoustic quality.
 * Keep a character's selected direction unchanged across every episode.
 */
export const CHARACTER_PROVIDER_VOICE_MAP: Readonly<Record<string, string>> = {
  'warm-lead': 'Kore',
  'deep-authority': 'Charon',
  'bright-youth': 'Puck',
  'soft-sensitive': 'Aoede',
  'firm-command': 'Fenrir',
  'quick-witty': 'Zephyr',
  'restrained-sad': 'Leda',
  'elder-wise': 'Orus',
  'energetic-bold': 'Algieba',
  'cool-observer': 'Schedar',
};

export function getCharacterProviderVoice(directionId: string): string {
  const voice = CHARACTER_PROVIDER_VOICE_MAP[directionId];
  if (!voice) throw new Error('Unknown character voice direction.');
  return voice;
}
