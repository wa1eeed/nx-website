// Manually uploaded podcast episodes on the NX blog (owner request
// 2026-12-30): MP3 upload through upload_media_base64 and a prominent
// player at the top of the article.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('blog media accepts MP3 podcast audio with its own size ceiling', () => {
  const media = read('blog/src/media.js');
  assert.match(media, /'audio\/mpeg': 'mp3'/);
  assert.match(media, /MAX_AUDIO_BASE64 = 12 \* 1024 \* 1024/);
  assert.match(media, /type === 'audio\/mpeg' \? MAX_AUDIO_BASE64 : MAX_BASE64/);
  // A non-MP3 payload named .mp3 is refused before storage is touched.
  assert.match(media, /does not look like an MP3/);
});

test('article fields expose podcastUrl, podcastTitle and podcastSeconds', () => {
  const tools = read('blog/src/tools.js');
  for (const field of ['podcastUrl', 'podcastTitle', 'podcastSeconds']) {
    assert.match(tools, new RegExp(`${field}: \\{ type:`), field);
  }
  assert.match(tools, /podcastUrl: a\.podcastUrl/);
});

test('podcast player renders at the top of the article in both languages', () => {
  const templates = read('blog/src/templates.js');
  assert.match(templates, /function podcastPlayer\(t, d\)/);
  assert.match(templates, /بودكاست المقال/);
  assert.match(templates, /Article podcast/);
  const hero = templates.indexOf('bx-post-hero');
  const player = templates.indexOf('${d.podcastUrl ? podcastPlayer(t, d) : \'\'}');
  const cover = templates.indexOf('bx-hero-img');
  assert.ok(hero > -1 && player > hero && player < cover, 'player sits in the hero, before the cover and body');
  const css = read('blog/assets/blog.css');
  assert.match(css, /\.bx-podcast\{/);
  assert.match(css, /@media\(max-width:640px\)\{\.bx-podcast/);
});

test('podcast strip reads as playable audio: big play button, waveform, motion', () => {
  const templates = read('blog/src/templates.js');
  assert.match(templates, /bx-podcast-play/);
  assert.match(templates, /bx-wave/);
  assert.match(templates, /bx-podcast-ring/);
  const css = read('blog/assets/blog.css');
  assert.match(css, /\.bx-podcast-play\{[^}]*width:76px;height:76px;border-radius:50%/);
  assert.match(css, /@keyframes bx-podcast-pulse/);
  assert.match(css, /@keyframes bx-wave-dance/);
  assert.match(css, /\.bx-podcast-player\.on \.bx-wave span\{animation:bx-wave-dance/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  const js = read('blog/assets/blog.js');
  assert.match(js, /querySelectorAll\('\.bx-wave span'\)/);
  assert.match(js, /classList\.toggle\('played'/);
});
