import assert from 'node:assert/strict';
import {
  assertTextWithinLimit,
  MAX_ORIGINAL_STORY_CHARS,
  MAX_STORY_BIBLE_CHARS,
} from './storyInputLimits.ts';

assertTextWithinLimit('a'.repeat(MAX_ORIGINAL_STORY_CHARS), 'Original story', MAX_ORIGINAL_STORY_CHARS);
assert.throws(
  () => assertTextWithinLimit('a'.repeat(MAX_ORIGINAL_STORY_CHARS + 1), 'Original story', MAX_ORIGINAL_STORY_CHARS),
  /Nothing was truncated/
);
assertTextWithinLimit('b'.repeat(MAX_STORY_BIBLE_CHARS), 'Story Bible', MAX_STORY_BIBLE_CHARS);
assert.throws(
  () => assertTextWithinLimit('b'.repeat(MAX_STORY_BIBLE_CHARS + 1), 'Story Bible', MAX_STORY_BIBLE_CHARS),
  /Nothing was truncated/
);
assertTextWithinLimit('', 'Original story', MAX_ORIGINAL_STORY_CHARS);
console.log('Story input save-limit tests passed (exact boundaries accepted; oversized text rejected without truncation).');
