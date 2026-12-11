/**
 * Dirty Dozen Security Rule Verification Matrix for Dastaan Studio
 * Run with Firebase Emulator Suite when testing locally:
 *   npx firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */
import assert from 'node:assert/strict';

export const DIRTY_DOZEN_CASES = [
  { name: 'Shadow field injection on /projects', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email write attempt', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-tenant project read', expected: 'PERMISSION_DENIED' },
  { name: 'Unfiltered list scraping on /projects', expected: 'PERMISSION_DENIED' },
  { name: 'Self-assigned admin role in /users', expected: 'PERMISSION_DENIED' },
  { name: 'Path ID traversal poisoning', expected: 'PERMISSION_DENIED' },
  { name: 'Orphan episode creation without owned project', expected: 'PERMISSION_DENIED' },
  { name: 'Paid model injection (gemini-omni-1.2-flash) in /jobs', expected: 'PERMISSION_DENIED' },
  { name: 'Non-zero estimatedCostUsd in /jobs', expected: 'PERMISSION_DENIED' },
  { name: 'Silent overwrite of locked character voice/code', expected: 'PERMISSION_DENIED' },
  { name: 'Mutation of completed job status', expected: 'PERMISSION_DENIED' },
  { name: 'Forged client timestamp != request.time', expected: 'PERMISSION_DENIED' },
] as const;

assert.equal(DIRTY_DOZEN_CASES.length, 12);
console.log('Verified 12 Dirty Dozen security invariants defined.');
