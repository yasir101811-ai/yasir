export const MAX_AUTOMATED_STORY_CHARS = 180000;
export const MAX_EPISODE_PLAN_CHARS = 100000;

export interface StoryLimitPayload {
  originalStory?: string;
  storyBible?: string;
  logline?: string;
}

/**
 * Measures the source text actually sent to the model. Episode planning sends
 * both the Story Bible and a separately supplied original source story. If
 * no separate original is supplied, the Story Bible is sent only once. Full
 * analysis sends only the selected source story.
 */
export function getAutomaticStoryTextLength(
  jobType: string,
  payload: StoryLimitPayload
): number {
  if (jobType !== 'full_story_analysis' && jobType !== 'episode_plan') return 0;

  const storyText = payload.originalStory || payload.storyBible || payload.logline || '';
  if (jobType === 'episode_plan') {
    // The planner receives the Story Bible once, plus the original source only
    // when a separate originalStory was actually supplied.
    return (payload.storyBible || '').length
      + (payload.originalStory ? payload.originalStory.length : payload.storyBible ? 0 : (payload.logline || '').length);
  }
  return storyText.length;
}

/**
 * Rejects automatic jobs whose complete source text exceeds the safe budget.
 * It never truncates or silently discards any part of the submitted story.
 */
export function getAutomaticStoryLimitError(
  jobType: string,
  payload: StoryLimitPayload
): string | null {
  const totalChars = getAutomaticStoryTextLength(jobType, payload);
  const maximum = jobType === 'full_story_analysis'
    ? MAX_AUTOMATED_STORY_CHARS
    : jobType === 'episode_plan'
      ? MAX_EPISODE_PLAN_CHARS
      : MAX_AUTOMATED_STORY_CHARS;
  if (totalChars <= maximum) return null;

  const sourceLabel = jobType === 'episode_plan' ? 'combined source' : 'source';
  return `Automatic story processing currently supports at most ${maximum.toLocaleString()} ${sourceLabel} characters for this operation. This request contains ${totalChars.toLocaleString()} characters and was not queued. The app will not silently analyze only part of your story; shorten the source or split it into separate projects.`;
}
