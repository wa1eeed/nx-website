'use strict';
/* Owner 6.98: unified UTM convention, server-side tagging of system-generated links. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { tagUrl, tagText, campaignForPath } = require('../src/modules/tracking/utm');

test('campaign derives from landing key (both languages roll up) and article slug', () => {
  assert.equal(campaignForPath('/landing/smart-business-website/'), 'smart-business-website');
  assert.equal(campaignForPath('/landing/smart-business-website-en/'), 'smart-business-website');
  assert.equal(campaignForPath('/ar/blog/automate-operations/'), 'automate-operations');
  assert.equal(campaignForPath('/en/blog/automate-operations/'), 'automate-operations');
  assert.equal(campaignForPath('/ar/'), 'home');
  assert.equal(campaignForPath('/ar/solutions/fintech/'), 'solutions-fintech');
});

test('social post links are tagged by platform, twitter named x', () => {
  assert.equal(
    tagUrl('https://nx.sa/landing/smart-business-website/', { source: 'instagram', medium: 'social' }),
    'https://nx.sa/landing/smart-business-website/?utm_source=instagram&utm_medium=social&utm_campaign=smart-business-website');
  assert.match(tagUrl('https://nx.sa/ar/blog/a-b/', { source: 'twitter', medium: 'blog-share' }),
    /utm_source=x&utm_medium=blog-share&utm_campaign=a-b/);
});

test('tagging is idempotent and preserves existing params and hash', () => {
  const once = tagUrl('https://nx.sa/landing/x/?ref=ABC&utm_source=partner#form', { source: 'instagram', medium: 'social' });
  assert.match(once, /ref=ABC/);
  assert.match(once, /utm_source=partner/); // never overwritten
  assert.ok(once.endsWith('#form'));
  assert.equal(tagUrl(once, { source: 'tiktok', medium: 'social' }), once);
});

test('external, short-link, admin and non-http links are untouched', () => {
  for (const u of ['https://example.com/page', 'https://nx.sa/go/Ab12', 'https://nx.sa/admin/', 'mailto:hello@nx.sa', 'not a url'])
    assert.equal(tagUrl(u, { source: 'x', medium: 'social' }), u);
});

test('tagText tags NX links inside Arabic post text, punctuation stays outside', () => {
  const out = tagText('جرّب العرض https://nx.sa/landing/zatca-fatoora-integration/. وتابع https://example.com/x', { source: 'tiktok', medium: 'social' });
  assert.match(out, /utm_source=tiktok&utm_medium=social&utm_campaign=zatca-fatoora-integration\./);
  assert.match(out, /https:\/\/example\.com\/x$/);
  assert.equal(tagText(out, { source: 'tiktok', medium: 'social' }), out);
});
