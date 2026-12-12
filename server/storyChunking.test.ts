import assert from 'node:assert/strict';
import { reconstructStoryFromChunks, splitStoryIntoChunks, validateStoryChunksAgainstSource } from './storyChunking.ts';

const source = ('پہلا منظر۔ کردار گھر میں داخل ہوتا ہے۔\n\n' +
  'دوسرا منظر: وہ اپنی پرانی بات یاد کرتا ہے۔\n' +
  'تیسرا منظر!\n\n').repeat(900);
const chunks = splitStoryIntoChunks(source, { maxChunkChars: 700, contextChars: 80 });

assert.ok(chunks.length > 1);
assert.equal(reconstructStoryFromChunks(chunks), source);
validateStoryChunksAgainstSource(source, chunks);
assert.throws(() => validateStoryChunksAgainstSource(source.slice(1), chunks), /exact authoritative source/);
const forgedCore = chunks.map((chunk) => ({ ...chunk }));
const forgedOffset = forgedCore[0].sourceStart - forgedCore[0].contextStart;
forgedCore[0].sourceText = 'X' + forgedCore[0].sourceText.slice(1);
forgedCore[0].contextText = forgedCore[0].contextText.slice(0, forgedOffset) + 'X' +
  forgedCore[0].contextText.slice(forgedOffset + 1);
assert.equal(reconstructStoryFromChunks(forgedCore), 'X' + source.slice(1));
assert.throws(() => validateStoryChunksAgainstSource(source, forgedCore), /exact authoritative source/);
const forgedContext = chunks.map((chunk) => ({ ...chunk }));
forgedContext[0].contextText = 'X' + forgedContext[0].contextText.slice(1);
assert.throws(() => validateStoryChunksAgainstSource(source, forgedContext), /context does not contain|context range does not match/);
assert.equal(chunks[0].sourceStart, 0);
assert.equal(chunks.at(-1)?.sourceEnd, source.length);
for (const chunk of chunks) {
  assert.ok(chunk.sourceText.length <= 700);
  assert.equal(chunk.sourceText, source.slice(chunk.sourceStart, chunk.sourceEnd));
  assert.equal(chunk.contextText, source.slice(chunk.contextStart, chunk.contextEnd));
}
assert.ok(chunks.some((chunk) => chunk.contextStart < chunk.sourceStart));
assert.ok(chunks.some((chunk) => chunk.contextEnd > chunk.sourceEnd));

const emojiStory = 'A'.repeat(9) + '😀' + 'B'.repeat(20);
const emojiChunks = splitStoryIntoChunks(emojiStory, { maxChunkChars: 10, contextChars: 2 });
assert.equal(reconstructStoryFromChunks(emojiChunks), emojiStory);
for (const chunk of emojiChunks) {
  assert.ok(!(chunk.sourceText.charCodeAt(0) >= 0xdc00 && chunk.sourceText.charCodeAt(0) <= 0xdfff));
  assert.ok(!(chunk.sourceText.charCodeAt(chunk.sourceText.length - 1) >= 0xd800 &&
    chunk.sourceText.charCodeAt(chunk.sourceText.length - 1) <= 0xdbff));
}
assert.throws(() => reconstructStoryFromChunks(chunks.slice(1)), /missing, overlapping/);

const skippedIndex = chunks.map((chunk) => ({ ...chunk }));
skippedIndex[1].index += 1;
assert.throws(() => reconstructStoryFromChunks(skippedIndex), /missing, overlapping/);

const invalidContext = chunks.map((chunk) => ({ ...chunk }));
invalidContext[0].contextText = 'X' + invalidContext[0].contextText.slice(1);
assert.throws(() => reconstructStoryFromChunks(invalidContext), /context does not contain/);

const emptyCore = chunks.map((chunk) => ({ ...chunk }));
emptyCore[0].sourceEnd = emptyCore[0].sourceStart;
emptyCore[0].sourceText = '';
assert.throws(() => reconstructStoryFromChunks(emptyCore), /missing, overlapping/);

const splitSurrogate = [
  { index: 0, sourceStart: 0, sourceEnd: 1, contextStart: 0, contextEnd: 1, sourceText: '\uD83D', contextText: '\uD83D' },
  { index: 1, sourceStart: 1, sourceEnd: 2, contextStart: 1, contextEnd: 2, sourceText: '\uDE00', contextText: '\uDE00' },
];
assert.throws(() => reconstructStoryFromChunks(splitSurrogate), /surrogate pair/);
assert.throws(() => splitStoryIntoChunks('abc', { maxChunkChars: 1 }), /at least 2/);

const paragraphStory = 'A'.repeat(340) + '\n\n' + 'B'.repeat(340) + '\n\n' + 'C'.repeat(340);
const paragraphChunks = splitStoryIntoChunks(paragraphStory, { maxChunkChars: 500, contextChars: 0 });
assert.ok(paragraphChunks.length > 1);
assert.ok(paragraphChunks[0].sourceText.endsWith('\n\n'), 'Prefer paragraph boundary over hard character cutoff');
validateStoryChunksAgainstSource(paragraphStory, paragraphChunks);

const sentenceStory = 'A'.repeat(340) + '. ' + 'B'.repeat(340) + '. ' + 'C'.repeat(340);
const sentenceChunks = splitStoryIntoChunks(sentenceStory, { maxChunkChars: 500, contextChars: 0 });
assert.ok(sentenceChunks[0].sourceText.endsWith('. '), 'Prefer sentence boundary when no paragraph break is available');
validateStoryChunksAgainstSource(sentenceStory, sentenceChunks);

assert.deepEqual(splitStoryIntoChunks(''), []);
// The editor accepts 180,000 source characters. Verify the chunking foundation
// can preserve that full source exactly; this does not imply AI orchestration is integrated.
const editorLimitStory = 'ا'.repeat(180000);
const editorLimitChunks = splitStoryIntoChunks(editorLimitStory);
assert.ok(editorLimitChunks.length > 1);
assert.equal(reconstructStoryFromChunks(editorLimitChunks), editorLimitStory);
assert.equal(editorLimitChunks[0].sourceStart, 0);
assert.equal(editorLimitChunks.at(-1)?.sourceEnd, editorLimitStory.length);
assert.ok(editorLimitChunks.every((chunk) => chunk.sourceText.length <= 24000));

console.log('Lossless story chunking tests passed.');
