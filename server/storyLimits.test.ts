import assert from 'node:assert/strict';
import { getAutomaticStoryLimitError, MAX_AUTOMATED_STORY_CHARS } from './storyLimits.ts';

const exactLimit = 'a'.repeat(MAX_AUTOMATED_STORY_CHARS);
const overLimit = 'b'.repeat(MAX_AUTOMATED_STORY_CHARS + 1);

assert.equal(getAutomaticStoryLimitError('full_story_analysis', { originalStory: exactLimit }), null);
assert.equal(getAutomaticStoryLimitError('episode_plan', { originalStory: exactLimit }), null);
assert.match(
  getAutomaticStoryLimitError('full_story_analysis', { originalStory: overLimit }) || '',
  /not queued/
);
assert.match(
  getAutomaticStoryLimitError('episode_plan', { originalStory: overLimit }) || '',
  /will not silently analyze/
);
assert.equal(
  getAutomaticStoryLimitError('scene_breakdown', { originalStory: overLimit }),
  null,
);
assert.equal(
  getAutomaticStoryLimitError('full_story_analysis', { originalStory: '', storyBible: exactLimit }),
  null,
);
assert.match(
  getAutomaticStoryLimitError('full_story_analysis', { storyBible: overLimit }) || '',
  /100,000/
);
console.log('Story length safety tests passed.');
