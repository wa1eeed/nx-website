'use strict';
/* Social Intelligence Center (owner 6.163): quota reserve/commit/release. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
let pool, VF, owner, calls = [];
const resp = (body, status = 200) => ({ ok: status < 300, status,
  headers: { get: () => null }, json: async () => body });
test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  VF = require('../src/modules/verify/service');
  owner = { id: 1, label: 'Owner', type: 'user', channel: 'admin',
    roles: ['super_admin'], permissions: new Set(['*']) };
  await VF.saveKey(owner, { key: 'test-monid-key' });
  VF._setFetchForTest(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    const q = JSON.parse(opts.body).input.query;
    if (q === 'empty') return resp({ status: 'COMPLETED', output: { videos: [] }, resultCount: 0,
      providerResponse: { httpStatus: 200 }, billing: { actualCost: { value: 0 } } });
    if (q === 'fail') return resp({ status: 'FAILED', message: 'boom' }, 500);
    return resp({ status: 'COMPLETED', runId: 'r1', resultCount: 1,
      output: { videos: [{ title: 'Video ' + q, url: 'https://example.com/v' }] },
      providerResponse: { httpStatus: 200 }, billing: { actualCost: { value: 0 } } });
  });
});
test.after(async () => { await pool.end(); await H.dropDb(); });

test('catalog registers exactly the 56 live free endpoints', async () => {
  const c = await VF.catalog(owner);
  assert.equal(c.total, 56);
  assert.ok(c.items.every(x => x.price_usd === 0 && x.enabled));
  assert.equal(c.items.filter(x => x.provider === 'sft').length, 25);
  assert.equal(c.items.filter(x => x.provider === 'tinyfish').length, 2);
  assert.equal(c.items.filter(x => x.provider === 'defillama').length, 29);
});
test('success commits 1, cache and idempotency consume 0, maxCost is 0', async () => {
  const a = await VF.runTool(owner, { provider: 'sft', endpoint: '/free/tiktok/search',
    input: { query: 'nx' }, idempotency_key: 'k1' });
  assert.equal(a.quota_used, 1); assert.ok(a.result_id);
  assert.equal(calls.at(-1).body.maxCost, 0);
  const b = await VF.runTool(owner, { provider: 'sft', endpoint: '/free/tiktok/search', input: { query: 'nx' } });
  assert.equal(b.cached, true); assert.equal(b.quota_used, 0);
  const d = await VF.runTool(owner, { provider: 'sft', endpoint: '/free/tiktok/search',
    input: { query: 'other' }, idempotency_key: 'k1' });
  assert.equal(d.duplicate, true); assert.equal(d.quota_used, 0);
  const q = await VF.quota(); assert.equal(q.buckets.social_day.used, 1);
});
test('empty and failed calls release the reservation', async () => {
  const e = await VF.runTool(owner, { provider: 'sft', endpoint: '/free/tiktok/search', input: { query: 'empty' } });
  assert.equal(e.empty, true); assert.equal(e.quota_used, 0);
  await assert.rejects(() => VF.runTool(owner,
    { provider: 'sft', endpoint: '/free/tiktok/search', input: { query: 'fail' } }), /لم يُخصم/);
  const q = await VF.quota(); assert.equal(q.buckets.social_day.used, 1);
});
test('allocation sum is enforced and borrowing is recorded', async () => {
  await assert.rejects(() => VF.saveSettings(owner,
    { allocations: { tiktok: 10, youtube: 10, instagram: 10, reddit: 10, linkedin: 10 } }), /100%/);
  await VF.saveSettings(owner, { allocations: { tiktok: 0, youtube: 50, instagram: 20, reddit: 20, linkedin: 10 },
    borrowing: true });
  const r = await VF.runTool(owner, { provider: 'sft', endpoint: '/free/tiktok/search', input: { query: 'borrow' } });
  assert.ok(r.borrowed_from);
  await VF.saveSettings(owner, { allocations: { tiktok: 35, youtube: 25, instagram: 20, reddit: 10, linkedin: 10 } });
});
test('two concurrent calls at remaining quota 1: one wins, one refused', async () => {
  await pool.query("DELETE FROM verify_runs");
  await VF.saveSettings(owner, { limits: { social_day: 1, social_hour: 50, sft_day: 300 } });
  const settled = await Promise.allSettled([
    VF.runTool(owner, { provider: 'sft', endpoint: '/free/tiktok/search', input: { query: 'a1' } }),
    VF.runTool(owner, { provider: 'sft', endpoint: '/free/youtube/search', input: { query: 'a2' } })]);
  assert.equal(settled.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(settled.filter(x => x.status === 'rejected').length, 1);
  const q = await VF.quota(); assert.equal(q.buckets.social_day.used, 1);
});
test('claim plan declares quota before execution', async () => {
  const p = await VF.verifyClaim(owner, { claim: 'خبر منتشر', plan_only: true });
  assert.equal(p.plan.total_quota, 4);
  assert.ok(p.plan.steps.every(s => s.quota === 1));
});

test('visual normalization extracts media, author and metrics for cards (owner 6.164)', () => {
  const n = VF.normalize({ name: 'TikTok Search' }, { query: 'nx' }, { videos: [
    { title: 'First', cover: 'https://img.example/1.jpg', share_url: 'https://example.com/1',
      author: { nickname: 'NX', unique_id: 'nx', avatar: 'https://img.example/a.jpg' },
      play_count: '1.2M', digg_count: 3400, comment_count: 56 },
    { title: 'Second', thumbnail_url: 'https://img.example/2.jpg', view_count: 800, like_count: 40 }] });
  assert.equal(n.item_count, 2);
  assert.equal(n.cover, 'https://img.example/1.jpg');
  assert.equal(n.avatar, 'https://img.example/a.jpg');
  assert.equal(n.items[0].author, 'NX'); assert.equal(n.items[0].handle, 'nx');
  assert.equal(n.metrics.views, 1200800); assert.equal(n.metrics.likes, 3440);
  assert.equal(n.metrics.comments, 56);
});

test('nested provider media and video are extracted for display (owner 6.165)', () => {
  const n = VF.normalize({ name: 'TikTok Search' }, {}, { data: { videos: [
    { desc: 'Nested', video: { cover: { url_list: ['https://img.example/nested.jpg'] },
        play_addr: { url_list: ['https://cdn.example/v.mp4'] }, duration: 31 },
      author: { nickname: 'NX', unique_id: 'nx', avatar_thumb: { url_list: ['https://img.example/av.jpg'] } },
      stats: { play_count: 9000, digg_count: 120 } },
    { title: 'YT', videoId: 'abcdefghijk', channelTitle: 'NX', viewCount: 50 }] } });
  assert.equal(n.items[0].image, 'https://img.example/nested.jpg');
  assert.equal(n.items[0].video, 'https://cdn.example/v.mp4');
  assert.equal(n.items[0].avatar, 'https://img.example/av.jpg');
  assert.equal(n.items[1].image, 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
  assert.equal(n.video, 'https://cdn.example/v.mp4');
});
