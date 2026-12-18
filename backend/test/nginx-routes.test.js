'use strict';
// The site nginx must proxy every public path the Hub serves to the browser.
// A missing prefix fails silently in production (nginx answers with the static
// 404), as /api/aff did for affiliate sign-up and login (fixed 2026-12-13).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const conf = fs.readFileSync(path.join(__dirname, '..', '..', 'nginx.conf'), 'utf8');
const m = conf.match(/location ~ (\^\/\((?:admin)[^\s]*) \{/);

test('nginx proxies every browser-facing Hub path', () => {
  assert.ok(m, 'Hub location block not found in nginx.conf');
  const re = new RegExp(m[1]);
  for (const p of ['/admin/', '/landing/', '/affiliate/', '/mcp/x', '/go/abc', '/t/e', '/pay/return',
    '/api/hub/auth/me', '/api/aff/options', '/api/aff/register', '/api/aff/login', '/api/health', '/site/_preview/tok']) {
    assert.ok(re.test(p), 'nginx.conf does not proxy ' + p + ' to the Hub');
  }
  for (const p of ['/ar/', '/en/contact/', '/assets/css/nx.css', '/api/other']) assert.ok(!re.test(p), p + ' must stay static');
});

