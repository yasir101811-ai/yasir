export const MAX_AUTOMATED_STORY_CHARS = 100000;

export interface StoryLimitPayload {
  originalStory?: string;
  storyBible?: string;
  logline?: string;
}

/**
 * Returns a user-facing error for automatic jobs that cannot safely process
 * the entire source. Manual jobs are not restricted by this guard.
 */
export function getAutomaticStoryLimitError(
  jobType: string,
  payload: StoryLimitPayload
): string | null {
  if (jobType !== 'full_story_analysis' && jobType !== 'episode_plan') return null;

  const storyText = payload.originalStory || payload.storyBible || payload.logline || '';
  if (storyText.length <= MAX_AUTOMATED_STORY_CHARS) return null;

  return `Automatic story analysis currently supports at most ${MAX_AUTOMATED_STORY_CHARS.toLocaleString()} characters. This request was not queued. The app will not silently analyze only part of your story; complete long-story chunk processing is not implemented yet. Use the manual workflow until this limit is removed.`;
}
