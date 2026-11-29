import test from 'node:test';
import assert from 'node:assert/strict';
import { friendlyAuthError } from './authErrors';

test('does not expose invalid credential details', () => {
  assert.equal(friendlyAuthError({ code: 'auth/invalid-credential' }, 'login'), 'Email or password is incorrect.');
  assert.equal(friendlyAuthError({ code: 'auth/wrong-password' }, 'login'), 'Email or password is incorrect.');
});

test('explains unavailable provider and registration errors', () => {
  assert.match(friendlyAuthError({ code: 'auth/operation-not-allowed' }, 'register'), /not enabled/);
  assert.match(friendlyAuthError({ code: 'auth/email-already-in-use' }, 'register'), /Sign in instead/);
});
