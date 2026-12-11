import assert from 'node:assert/strict';
import { extractStoryFromBuffer } from './storyExtractor.ts';

const original = '\uFEFF  پہلی سطر\r\nدوسری سطر  \r\n\r\n';
const result = await extractStoryFromBuffer(
  Buffer.from(original, 'utf8'),
  'urdu-story.txt',
  'text/plain',
);

assert.equal(result.sourceType, 'txt');
assert.equal(result.extractedText, '  پہلی سطر\nدوسری سطر  \n\n');
assert.equal(result.characterCount, result.extractedText.length);
assert.equal(result.wordCount, 4);
assert.equal(result.byteSize, Buffer.byteLength(original, 'utf8'));
assert.throws(
  () => extractStoryFromBuffer(Buffer.from(' \r\n  ', 'utf8'), 'empty.txt', 'text/plain'),
  /empty/,
);

console.log('Story extractor tests passed.');
