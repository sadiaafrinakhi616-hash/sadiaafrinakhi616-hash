import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FirebasePopupAuthError,
  buildFirebaseAuthorizedDomainsUrl,
  extractFirebaseAuthErrorCode,
  parseFirebaseGoogleAuthError,
} from './firebaseAuthHelpers.ts';

test('buildFirebaseAuthorizedDomainsUrl returns direct Firebase Authentication Settings link', () => {
  assert.equal(
    buildFirebaseAuthorizedDomainsUrl('gen-lang-client-0991323613'),
    'https://console.firebase.google.com/project/gen-lang-client-0991323613/authentication/settings'
  );
  assert.equal(buildFirebaseAuthorizedDomainsUrl(''), 'https://console.firebase.google.com/');
});

test('extractFirebaseAuthErrorCode extracts code from FirebaseError object or message text', () => {
  assert.equal(
    extractFirebaseAuthErrorCode({ code: 'auth/unauthorized-domain', message: 'err' }),
    'auth/unauthorized-domain'
  );
  assert.equal(
    extractFirebaseAuthErrorCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'auth/unauthorized-domain'
  );
  assert.equal(
    extractFirebaseAuthErrorCode(new Error('Firebase: Error (auth/popup-blocked).')),
    'auth/popup-blocked'
  );
  assert.equal(extractFirebaseAuthErrorCode(new Error('Network error')), '');
});

test('parseFirebaseGoogleAuthError formats actionable unauthorized-domain, popup-blocked, and closed errors', () => {
  const unauth = parseFirebaseGoogleAuthError(
    new Error('Firebase: Error (auth/unauthorized-domain).'),
    'magical-beijinho-166f0f.netlify.app',
    'gen-lang-client-0991323613'
  );
  assert.equal(unauth.isUnauthorizedDomain, true);
  assert.equal(unauth.code, 'auth/unauthorized-domain');
  assert.equal(unauth.host, 'magical-beijinho-166f0f.netlify.app');
  assert.equal(
    unauth.authorizedDomainsUrl,
    'https://console.firebase.google.com/project/gen-lang-client-0991323613/authentication/settings'
  );
  assert.match(unauth.message, /magical-beijinho-166f0f\.netlify\.app/);
  assert.match(unauth.message, /Authorized domains/);

  const wrapped = new FirebasePopupAuthError(unauth);
  assert.equal(wrapped.isUnauthorizedDomain, true);
  assert.equal(wrapped.host, 'magical-beijinho-166f0f.netlify.app');

  const blocked = parseFirebaseGoogleAuthError(
    { code: 'auth/popup-blocked', message: 'Popup blocked' },
    'optiontradingus.netlify.app',
    'gen-lang-client-0991323613'
  );
  assert.equal(blocked.isUnauthorizedDomain, false);
  assert.match(blocked.message, /popup was blocked/i);

  const closed = parseFirebaseGoogleAuthError(
    { code: 'auth/popup-closed-by-user' },
    'optiontradingus.netlify.app',
    'gen-lang-client-0991323613'
  );
  assert.equal(closed.isUnauthorizedDomain, false);
  assert.match(closed.message, /closed before completing/i);
});
