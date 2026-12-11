import assert from 'node:assert/strict';
import { assertFreeTierModel, FREE_TIER_MODELS, isFreeTierModel } from './freeTierPolicy.ts';

assert.deepEqual(FREE_TIER_MODELS, ['gemini-4-hydrogen', 'local-llm']);
assert.equal(isFreeTierModel('gemini-4-hydrogen'), true);
assert.equal(isFreeTierModel('local-llm'), true);
assert.equal(isFreeTierModel('gemini-3.5-flash-lite'), false);
assert.throws(() => assertFreeTierModel('gemini-3.5-flash-lite'), /not on the verified Free Mode allowlist/);
assert.throws(() => assertFreeTierModel('gemini-4-carbon'), /not on the verified Free Mode allowlist/);
console.log('Free Mode model allowlist tests passed (unprobed and paid models rejected).');
