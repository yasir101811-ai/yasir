export const MAX_ORIGINAL_STORY_CHARS = 180_000;
export const MAX_STORY_BIBLE_CHARS = 50_000;

export function assertTextWithinLimit(
  value: string,
  label: string,
  maxCharacters: number
): void {
  if (value.length > maxCharacters) {
    throw new Error(
      `${label} is ${value.length.toLocaleString()} characters; the supported limit is ${maxCharacters.toLocaleString()}. Nothing was truncated. Shorten the text or split it into a separate project before saving.`
    );
  }
}
