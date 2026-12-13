import assert from 'node:assert/strict';
import { getGoogleSignInErrorMessage } from './googleSignInErrors.ts';

const cases: Array<[string, string]> = [
  ['auth/unauthorized-domain', 'not authorized'],
  ['auth/popup-blocked', 'blocked'],
  ['auth/popup-closed-by-user', 'closed'],
  ['auth/cancelled-popup-request', 'closed'],
  ['auth/operation-not-allowed', 'disabled'],
  ['auth/network-request-failed', 'internet'],
  ['auth/too-many-requests', 'limited'],
  ['auth/account-exists-with-different-credential', 'different sign-in method'],
];
for (const [code, expected] of cases) {
  assert.match(getGoogleSignInErrorMessage({ code, message: 'raw provider message' }), new RegExp(expected, 'i'));
}
assert.equal(getGoogleSignInErrorMessage(new Error('Unexpected failure')), 'Unexpected failure');
assert.equal(getGoogleSignInErrorMessage({}), 'Google Sign-In failed. Please try again.');
assert.equal(getGoogleSignInErrorMessage({ message: 'x'.repeat(300) }).length, 240);
console.log('Google Sign-In error guidance tests passed.');
