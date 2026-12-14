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
    '/api/hub/auth/me', '/api/aff/options', '/api/aff/register', '/api/aff/login', '/site/_preview/tok']) {
    assert.ok(re.test(p), 'nginx.conf does not proxy ' + p + ' to the Hub');
  }
  for (const p of ['/ar/', '/en/contact/', '/assets/css/nx.css', '/api/other']) assert.ok(!re.test(p), p + ' must stay static');
});

test('media.nx.sa is served read-only from the R2 bucket, and nx.sa stays the default server', () => {
  const tpl = fs.readFileSync(path.join(__dirname, '..', '..', 'deploy', 'nginx', 'media.conf.template'), 'utf8');
  const docker = fs.readFileSync(path.join(__dirname, '..', '..', 'Dockerfile'), 'utf8');
  assert.match(conf, /include \/etc\/nginx\/snippets\/media\.conf;/);
  assert.match(conf, /listen 80 default_server;/, 'unknown hosts must keep reaching the site, not the media block');
  assert.match(tpl, /server_name media\.nx\.sa;/);
  assert.match(tpl, /limit_except GET HEAD \{ deny all; \}/);
  assert.match(tpl, /proxy_pass \$nx_r2;/);
  assert.match(tpl, /script-src 'none'/);
  assert.match(docker, /R2_PUBLIC_ORIGIN=pub-[a-f0-9]+\.r2\.dev/);
  assert.match(docker, /media\.conf\.template \/etc\/nginx\/templates\//);
});
