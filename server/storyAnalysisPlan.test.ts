import assert from 'node:assert/strict';
import {
  createStoryAnalysisPlan,
  validateStoryAnalysisPlan,
} from './storyAnalysisPlan.ts';

const source = [
  'پہلا منظر۔ کردار گھر میں داخل ہوتا ہے۔',
  'A long English passage with a stable source boundary. '.repeat(900),
  'آخری منظر میں راز کھلتا ہے۔',
].join('\n\n');
const plan = createStoryAnalysisPlan('job_test_01', source, {
  maxChunkChars: 12000,
  contextChars: 400,
});
assert.ok(plan.chunks.length > 1);
assert.equal(plan.sourceLength, source.length);
assert.equal(plan.reservationIds.length, plan.chunks.length);
assert.equal(new Set(plan.reservationIds).size, plan.reservationIds.length);
assert.equal(plan.chunks[0].sourceStart, 0);
assert.equal(plan.chunks.at(-1)?.sourceEnd, source.length);
validateStoryAnalysisPlan('job_test_01', source, plan);

assert.throws(
  () => validateStoryAnalysisPlan('job_test_02', source, plan),
  /job identity/,
);
assert.throws(
  () => validateStoryAnalysisPlan('job_test_01', source + ' changed', plan),
  /original story changed/,
);
const altered = structuredClone(plan);
altered.chunks[0].sourceText = 'tampered';
assert.throws(
  () => validateStoryAnalysisPlan('job_test_01', source, altered),
  /exact authoritative source|reconstruct|declared source range/,
);
const forgedIds = structuredClone(plan);
forgedIds.reservationIds[0] = 'job:other:chunk:001';
assert.throws(
  () => validateStoryAnalysisPlan('job_test_01', source, forgedIds),
  /reservation IDs/,
);
assert.throws(
  () => createStoryAnalysisPlan('job_test_01', source, { maxChunkChars: 1000, maxChunks: 1 }),
  /safe plan limit/,
);
assert.throws(
  () => createStoryAnalysisPlan('bad id', source),
  /valid job ID/,
);
assert.throws(
  () => createStoryAnalysisPlan('job_empty', '   '),
  /empty/,
);

// The editor's 180,000-character source capacity is represented by a
// lossless plan within the bounded 16-call execution ceiling. The JobStore
// integration suite exercises this same size through quota and worker execution.
const editorMaximumStory = ('ابتدائی منظر۔\n\n' + 'Story continuity detail. '.repeat(7200) + '\n\nآخری منظر۔').slice(0, 180000);
const editorMaximumPlan = createStoryAnalysisPlan('job_editor_180k', editorMaximumStory);
assert.ok(editorMaximumPlan.chunks.length > 1);
assert.ok(editorMaximumPlan.chunks.length <= 16);
assert.equal(editorMaximumPlan.sourceLength, editorMaximumStory.length);
assert.equal(editorMaximumPlan.chunks[0].sourceStart, 0);
assert.equal(editorMaximumPlan.chunks.at(-1)?.sourceEnd, editorMaximumStory.length);
assert.equal(editorMaximumPlan.chunks.map((part) => part.sourceText).join(''), editorMaximumStory);
validateStoryAnalysisPlan('job_editor_180k', editorMaximumStory, editorMaximumPlan);
assert.ok(editorMaximumPlan.chunks.every((part, index) =>
  part.reservationId === `job:job_editor_180k:story-chunk:${String(index + 1).padStart(3, '0')}`
));

console.log('Long-story analysis plan tests passed (exact source, hash, chunk bounds, reservation IDs, tamper rejection, and 180k planning).');
