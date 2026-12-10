import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCookieHeader,
  isAllowedCorsOrigin,
  isHttpsRequest,
  isSameOriginMutation,
  parseCookies,
} from './httpSecurity';

test('parseCookies decodes valid values and safely tolerates malformed URI escapes', () => {
  const cookies = parseCookies('ot_session=abc%20123; ot_remember=tok_99; broken=%E0%A4%A');
  assert.equal(cookies.ot_session, 'abc 123');
  assert.equal(cookies.ot_remember, 'tok_99');
  assert.equal(cookies.broken, '%E0%A4%A');
});

test('isHttpsRequest detects multi-hop x-forwarded-proto and https origin headers', () => {
  assert.equal(
    isHttpsRequest({ secure: false, headers: { 'x-forwarded-proto': 'https, http' } }),
    true
  );
  assert.equal(
    isHttpsRequest({
      secure: false,
      headers: { origin: 'https://ais-dev-example.asia-southeast1.run.app' },
    }),
    true
  );
  assert.equal(
    isHttpsRequest({
      secure: false,
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
    }),
    false
  );
});

test('buildCookieHeader emits Partitioned SameSite=None Secure cookies on HTTPS and Lax on HTTP', () => {
  const httpsCookie = buildCookieHeader({
    name: 'ot_session',
    value: 'tok.1',
    isHttps: true,
    maxAgeSeconds: 604800,
  });
  assert.match(httpsCookie, /HttpOnly/);
  assert.match(httpsCookie, /SameSite=None/);
  assert.match(httpsCookie, /Secure/);
  assert.match(httpsCookie, /Partitioned/);
  assert.match(httpsCookie, /Max-Age=604800/);

  const localCookie = buildCookieHeader({
    name: 'ot_admin',
    value: 'adm.1',
    isHttps: false,
  });
  assert.match(localCookie, /SameSite=Lax/);
  assert.doesNotMatch(localCookie, /Secure/);
  assert.doesNotMatch(localCookie, /Max-Age=/);
});

test('isSameOriginMutation validates comma-separated proxy hosts and blocks cross-origin CSRF', () => {
  assert.equal(
    isSameOriginMutation({
      method: 'POST',
      headers: {
        origin: 'https://preview.run.app',
        'x-forwarded-host': 'preview.run.app, internal.proxy',
        host: '127.0.0.1:3000',
      },
    }),
    true
  );

  assert.equal(
    isSameOriginMutation({
      method: 'POST',
      headers: {
        origin: 'https://evil-attacker.example',
        host: 'localhost:3000',
      },
    }),
    false
  );

  assert.equal(
    isSameOriginMutation({
      method: 'POST',
      headers: {
        origin: 'https://app.example.run.app',
        host: '127.0.0.1:3000',
        'x-requested-with': 'XMLHttpRequest',
      },
    }),
    true
  );
});

test('isAllowedCorsOrigin matches exact and wildcard Netlify origins without permitting spoofed domains', () => {
  const allowed = ['https://comforting-pie-4e67af.netlify.app', 'https://*.netlify.app'];
  assert.equal(isAllowedCorsOrigin('https://comforting-pie-4e67af.netlify.app', allowed), true);
  assert.equal(isAllowedCorsOrigin('https://deploy-preview-42--mysite.netlify.app', allowed), true);
  assert.equal(isAllowedCorsOrigin('http://deploy-preview-42--mysite.netlify.app', allowed), false);
  assert.equal(isAllowedCorsOrigin('https://evil-netlify.app', allowed), false);
  assert.equal(isAllowedCorsOrigin('https://netlify.app', allowed), false);
  assert.equal(
    isSameOriginMutation({
      method: 'POST',
      headers: {
        origin: 'https://my-option-site.netlify.app',
        host: 'backend.run.app',
      },
      extraAllowedOrigins: allowed,
    }),
    true
  );
});
