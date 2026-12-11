import assert from 'node:assert/strict';
import { createStoryAnalysisPlan } from './storyAnalysisPlan.ts';
import { commitNextStoryChunk, createStoryAnalysisExecution, recoverStoryAnalysisExecution, settleStoryChunk } from './storyAnalysisExecution.ts';
import { createProviderCallLedger } from './providerCallLedger.ts';
import { isValidPersistedJobArray } from './jobStore.ts';

const jobId = 'job_persisted_story_01';
const source = 'اصل کہانی کا مکمل متن۔\n\n' + 'A continuous story passage. '.repeat(120);
const plan = createStoryAnalysisPlan(jobId, source, { maxChunkChars: 1200, contextChars: 100 });
const execution = createStoryAnalysisExecution(plan);
const job = {
  id: jobId,
  ownerId: 'owner_01',
  projectId: 'project_01',
  jobType: 'full_story_analysis',
  provider: 'google-gemini-free',
  model: 'gemini-4-hydrogen',
  idempotencyKey: 'persisted-story-validation',
  status: 'pending',
  attempts: 0,
  maxAttempts: 3,
  estimatedCostUsd: 0,
  payload: {
    projectTitle: 'Test drama',
    genre: 'Drama',
    language: 'Urdu',
    logline: '',
    storyBible: '',
    originalStory: source,
    characters: [],
  },
  storyAnalysisPlan: plan,
  storyAnalysisExecution: execution,
  providerCalls: createProviderCallLedger(plan.reservationIds),
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
};

assert.equal(isValidPersistedJobArray([job]), true, 'valid planned job is accepted');
const restored = JSON.parse(JSON.stringify([job]));
assert.equal(isValidPersistedJobArray(restored), true, 'JSON-restored job retains valid chunk state');

const changedSource = structuredClone(restored);
changedSource[0].payload.originalStory += 'tampered';
assert.equal(isValidPersistedJobArray(changedSource), false, 'changed source invalidates the persisted plan');

const foreignPlan = structuredClone(restored);
foreignPlan[0].storyAnalysisPlan.jobId = 'job_another_story';
assert.equal(isValidPersistedJobArray(foreignPlan), false, 'plan from another job is rejected');

const mismatchedExecution = structuredClone(restored);
mismatchedExecution[0].storyAnalysisExecution.attempts.pop();
assert.equal(isValidPersistedJobArray(mismatchedExecution), false, 'execution with missing chunk entries is rejected');

const incompletePair = structuredClone(restored);
delete incompletePair[0].storyAnalysisExecution;
assert.equal(isValidPersistedJobArray(incompletePair), false, 'plan and execution must be persisted together');


const mismatchedQuotaLedger = structuredClone(restored);
mismatchedQuotaLedger[0].providerCalls[0].state = 'committed';
assert.equal(isValidPersistedJobArray(mismatchedQuotaLedger), false, 'quota call state must agree with the saved chunk execution');
const missingQuotaLedger = structuredClone(restored);
delete missingQuotaLedger[0].providerCalls;
assert.equal(isValidPersistedJobArray(missingQuotaLedger), false, 'planned chunks require a matching quota ledger');


const extraQuotaLedgerEntry = structuredClone(restored);
extraQuotaLedgerEntry[0].providerCalls.push({
  reservationId: 'job:foreign:story-chunk:999',
  state: 'reserved',
});
assert.equal(isValidPersistedJobArray(extraQuotaLedgerEntry), false, 'extra quota reservations outside the saved plan are rejected');

// Startup recovery must mark the one in-flight chunk uncertain and release every later chunk.
let inFlight = createStoryAnalysisExecution(plan);
inFlight = commitNextStoryChunk(inFlight, 0);
inFlight = settleStoryChunk(inFlight, 0, {
  state: 'succeeded',
  result: {
    chunkIndex: 0,
    storyBible: 'Saved first chunk',
    storyAnalysis: { mainPlot: 'Plot', subplots: [], timeline: 'Day 1', unresolvedStorylines: [], events: [] },
    locations: [],
    extractedCharacters: [],
  },
});
inFlight = commitNextStoryChunk(inFlight, 1);
const recovered = recoverStoryAnalysisExecution(inFlight, true);
assert.equal(recovered.status, 'interrupted');
assert.equal(recovered.attempts[0].state, 'succeeded');
assert.equal(recovered.attempts[1].state, 'failed');
assert.match(recovered.attempts[1].error || '', /uncertain/i);
assert.equal(recovered.attempts[2].state, 'released');
assert.deepEqual(
  recovered.attempts.map((attempt) => ({ reservationId: attempt.reservationId, state: attempt.state })),
  plan.reservationIds.map((reservationId, index) => ({
    reservationId,
    state: recovered.attempts[index].state,
  })),
  'recovered execution provides the complete authoritative provider-call ledger mapping',
);

// If every chunk was saved successfully but the parent result write was interrupted,
// startup can safely reconstruct the terminal execution without another provider call.
let allSaved = createStoryAnalysisExecution(plan);
for (let index = 0; index < plan.chunks.length; index += 1) {
  allSaved = commitNextStoryChunk(allSaved, index);
  allSaved = settleStoryChunk(allSaved, index, {
    state: 'succeeded',
    result: {
      chunkIndex: index,
      storyBible: `Saved chunk ${index}`,
      storyAnalysis: { mainPlot: `Plot ${index}`, subplots: [], timeline: 'Day 1', unresolvedStorylines: [], events: [] },
      locations: [],
      extractedCharacters: [],
    },
  });
}
assert.equal(recoverStoryAnalysisExecution(allSaved, true).status, 'completed');

console.log('Persisted job validation tests passed (JSON restore, source binding, job identity, and chunk ledger shape).');
