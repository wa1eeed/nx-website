// IndexNow: tells Bing, Yandex, Seznam, Naver (and so ChatGPT search and
// Copilot, which use Bing's index) about new and changed pages within minutes.
// The key file is served by the blog itself at /{lang}/blog/<key>.txt.
import crypto from 'node:crypto';
import { config } from './config.js';

export const indexNowKey = () => process.env.INDEXNOW_KEY
  || crypto.createHash('sha256').update(`indexnow:${config.mcpToken || 'dev'}`).digest('hex').slice(0, 32);

export async function submit(urls) {
  if (config.dev || !config.mcpToken || !urls.length) return { submitted: 0, skipped: true };
  const host = new URL(config.siteUrl).host;
  const results = [];
  for (const lang of ['ar', 'en']) {
    const list = urls.filter((u) => u.includes(`/${lang}/blog/`));
    if (!list.length) continue;
    try {
      const res = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host, key: indexNowKey(), keyLocation: `${config.siteUrl}/${lang}/blog/${indexNowKey()}.txt`, urlList: list }),
        signal: AbortSignal.timeout(15_000),
      });
      results.push({ lang, status: res.status });
    } catch (e) {
      results.push({ lang, error: e.message });
    }
  }
  return { submitted: urls.length, results };
}
