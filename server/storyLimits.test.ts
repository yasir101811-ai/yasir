import assert from 'node:assert/strict';
import {
  getAutomaticStoryLimitError,
  getAutomaticStoryTextLength,
  MAX_AUTOMATED_STORY_CHARS,
  MAX_EPISODE_PLAN_CHARS,
} from './storyLimits.ts';

const exactLimit = 'a'.repeat(MAX_AUTOMATED_STORY_CHARS);
const overLimit = 'b'.repeat(MAX_AUTOMATED_STORY_CHARS + 1);
const exactPlanLimit = 'p'.repeat(MAX_EPISODE_PLAN_CHARS);
const overPlanLimit = 'q'.repeat(MAX_EPISODE_PLAN_CHARS + 1);

assert.equal(MAX_AUTOMATED_STORY_CHARS, 180000);
assert.equal(MAX_EPISODE_PLAN_CHARS, 100000);
assert.equal(getAutomaticStoryTextLength('full_story_analysis', { originalStory: exactLimit }), MAX_AUTOMATED_STORY_CHARS);
assert.equal(getAutomaticStoryLimitError('full_story_analysis', { originalStory: exactLimit }), null);
assert.equal(getAutomaticStoryLimitError('full_story_analysis', { originalStory: overLimit })?.includes('not queued'), true);
assert.equal(getAutomaticStoryLimitError('episode_plan', { originalStory: exactPlanLimit }), null);
assert.match(getAutomaticStoryLimitError('episode_plan', { originalStory: overPlanLimit }) || '', /100,001/);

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
  /100,001/,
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
  /180,001/,
);

assert.equal(
  getAutomaticStoryLimitError('scene_breakdown', { originalStory: overLimit }),
  null,
);
assert.equal(
  getAutomaticStoryTextLength('episode_plan', { storyBible: exactPlanLimit }),
  MAX_EPISODE_PLAN_CHARS,
);
assert.equal(
  getAutomaticStoryLimitError('episode_plan', { storyBible: exactPlanLimit }),
  null,
);
assert.match(
  getAutomaticStoryLimitError('episode_plan', { storyBible: overPlanLimit }) || '',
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

// The full-story worker now has bounded chunk orchestration and per-chunk
// quota reservations; the complete 180k enqueue/worker path is covered by the
// job-store integration test. Episode planning remains a single provider call
// and therefore keeps its separate 100k combined-source limit.
const editorMaximumStory = 'اصل کہانی۔' + 'Story continuity detail. '.repeat(7200);
assert.ok(editorMaximumStory.length > MAX_EPISODE_PLAN_CHARS);
assert.ok(editorMaximumStory.length <= MAX_AUTOMATED_STORY_CHARS);
assert.equal(getAutomaticStoryLimitError('full_story_analysis', {
  originalStory: editorMaximumStory,
}), null);
assert.match(getAutomaticStoryLimitError('episode_plan', {
  originalStory: editorMaximumStory,
}) || '', /not queued/);
assert.equal(getAutomaticStoryTextLength('full_story_analysis', {
  originalStory: editorMaximumStory,
}), editorMaximumStory.length);

console.log('Story length safety tests passed (180k chunked full analysis, 100k single-call episode planning).');
