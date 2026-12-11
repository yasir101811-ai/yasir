import assert from 'node:assert/strict';
import {
  getAutomaticStoryLimitError,
  getAutomaticStoryTextLength,
  MAX_AUTOMATED_STORY_CHARS,
} from './storyLimits.ts';

const exactLimit = 'a'.repeat(MAX_AUTOMATED_STORY_CHARS);
const overLimit = 'b'.repeat(MAX_AUTOMATED_STORY_CHARS + 1);

assert.equal(getAutomaticStoryTextLength('full_story_analysis', { originalStory: exactLimit }), MAX_AUTOMATED_STORY_CHARS);
assert.equal(getAutomaticStoryLimitError('full_story_analysis', { originalStory: exactLimit }), null);
assert.equal(getAutomaticStoryLimitError('episode_plan', { originalStory: exactLimit }), null);

assert.match(
  getAutomaticStoryLimitError('full_story_analysis', { originalStory: overLimit }) || '',
  /not queued/
);
assert.match(
  getAutomaticStoryLimitError('episode_plan', { originalStory: overLimit }) || '',
  /not queued/
);

// Episode planning includes both Story Bible and selected source story.
assert.equal(
  getAutomaticStoryLimitError('episode_plan', {
    originalStory: 'a'.repeat(60000),
    storyBible: 'b'.repeat(40000),
  }),
  null,
);
assert.match(
  getAutomaticStoryLimitError('episode_plan', {
    originalStory: 'a'.repeat(60000),
    storyBible: 'b'.repeat(40001),
  }) || '',
  /100,001/
);

// Full-story analysis selects one source text; it does not concatenate the Bible.
assert.equal(
  getAutomaticStoryLimitError('full_story_analysis', {
    originalStory: 'short original story',
    storyBible: overLimit,
  }),
  null,
);
assert.match(
  getAutomaticStoryLimitError('full_story_analysis', { storyBible: overLimit }) || '',
  /100,000/
);

assert.equal(
  getAutomaticStoryLimitError('scene_breakdown', { originalStory: overLimit }),
  null,
);
assert.equal(
  getAutomaticStoryTextLength('episode_plan', { storyBible: exactLimit }),
  MAX_AUTOMATED_STORY_CHARS,
);
assert.equal(
  getAutomaticStoryLimitError('episode_plan', { storyBible: exactLimit }),
  null,
);
assert.match(
  getAutomaticStoryLimitError('episode_plan', { storyBible: overLimit }) || '',
  /100,001/,
);
assert.equal(
  getAutomaticStoryTextLength('episode_plan', { logline: 'short logline' }),
  'short logline'.length,
);
assert.equal(
  getAutomaticStoryLimitError('full_story_analysis', { originalStory: '', storyBible: exactLimit }),
  null,
);
// Chunk planning can represent larger stories, but the production worker is
// not yet wired to execute/settle every chunk. Keep the 180k editor ceiling
// rejected by automatic jobs until that end-to-end orchestration is enabled.
const editorMaximumStory = 'اصل کہانی۔' + 'Story continuity detail. '.repeat(7200);
assert.ok(editorMaximumStory.length > MAX_AUTOMATED_STORY_CHARS);
const originalBeforeLimitCheck = editorMaximumStory;
const longStoryError = getAutomaticStoryLimitError('full_story_analysis', {
  originalStory: editorMaximumStory,
});
assert.match(longStoryError || '', /not queued/);
assert.equal(editorMaximumStory, originalBeforeLimitCheck);
assert.equal(getAutomaticStoryTextLength('full_story_analysis', {
  originalStory: editorMaximumStory,
}), editorMaximumStory.length);

console.log('Story length safety tests passed (including explicit 180k automatic-processing block).');
