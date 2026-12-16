// Static site generator: turns blog/content into HTML under dist/.
// A full build takes well under a second, so every change rebuilds everything.
import { localOg } from './og.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, LANGS, CATEGORIES, APP_DIR } from './config.js';
import { listPosts, isLive } from './content.js';
import { renderMarkdown, esc } from './markdown.js';
import { loadShell } from './shell.js';
import { indexPage, postPage, notFoundPage, postUrl, abs, catLabel, T, fmtDate } from './templates.js';
import { indexNowKey } from './indexnow.js';

export function previewKey(slug, lang) {
  return crypto.createHmac('sha256', config.previewSecret).update(`${slug}:${lang}`).digest('hex').slice(0, 20);
}
export const previewPath = (lang, slug) => `/${lang}/blog/_preview/${previewKey(slug, lang)}/${slug}/`;

const byDateDesc = (a, b) => new Date(b.data.date || 0) - new Date(a.data.date || 0);

function write(root, rel, content) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function rss(lang, posts) {
  const t = T[lang];
  const items = posts.slice(0, 30).map((p) => `<item>
<title>${esc(p.data.title)}</title>
<link>${abs(postUrl(lang, p.slug))}</link>
<guid isPermaLink="true">${abs(postUrl(lang, p.slug))}</guid>
<pubDate>${new Date(p.data.date || Date.now()).toUTCString()}</pubDate>
<category>${esc(catLabel(lang, p.data.category))}</category>
<description>${esc(p.data.description)}</description>
</item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(t.blogName)}</title>
<link>${config.siteUrl}/${lang}/blog/</link>
<atom:link href="${config.siteUrl}/${lang}/blog/rss.xml" rel="self" type="application/rss+xml"/>
<description>${esc(t.metaDesc)}</description>
<language>${lang}</language>
${items}
</channel>
</rss>
`;
}

function sitemap(liveBySlug, categoriesUsed) {
  const urls = [];
  const pair = (paths) => {
    const alts = Object.entries(paths).map(([l, p]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${abs(p)}"/>`).join('');
    return Object.values(paths).map((p) => ({ loc: abs(p), alts }));
  };
  urls.push(...pair({ ar: '/ar/blog/', en: '/en/blog/' }));
  for (const [c, langs] of Object.entries(categoriesUsed)) {
    urls.push(...pair(Object.fromEntries(langs.map((l) => [l, `/${l}/blog/c/${c}/`]))));
  }
  for (const [slug, versions] of Object.entries(liveBySlug)) {
    const paths = {};
    for (const v of versions) paths[v.lang] = postUrl(v.lang, slug);
    for (const u of pair(paths)) {
      const v = versions.find((x) => abs(postUrl(x.lang, slug)) === u.loc);
      urls.push({ ...u, lastmod: String(v.data.updated || v.data.date || '').slice(0, 10), image: v.data.cover ? abs(v.data.cover) : null });
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.map((u) => `<url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${u.alts}${u.image ? `<image:image><image:loc>${esc(u.image)}</image:loc></image:image>` : ''}</url>`).join('\n')}
</urlset>
`;
}

// Clean Markdown copy of an article for AI assistants and answer engines.
function markdownCopy(lang, p) {
  const d = p.data;
  const lines = [`# ${d.title}`, '', `> ${d.description}`, '',
    `- URL: ${abs(postUrl(lang, p.slug))}`,
    `- Published: ${String(d.date || '').slice(0, 10)}${d.updated ? ` (updated ${String(d.updated).slice(0, 10)})` : ''}`,
    `- Category: ${catLabel(lang, d.category)}`,
    `- Publisher: NX Solutions (${config.siteUrl})`, ''];
  if (d.summary) lines.push(`## ${T[lang].summary}`, '', d.summary, '');
  if (Array.isArray(d.takeaways) && d.takeaways.length) lines.push(`## ${T[lang].takeaways}`, '', ...d.takeaways.map((x) => `- ${x}`), '');
  lines.push(p.body.trim(), '');
  if (Array.isArray(d.faq) && d.faq.length) {
    lines.push(`## ${T[lang].faq}`, '');
    for (const f of d.faq) lines.push(`### ${f.q}`, '', f.a, '');
  }
  return lines.join('\n');
}

function llmsTxt(lang, posts) {
  const t = T[lang];
  return [`# ${t.blogName}`, '', `> ${t.metaDesc}`, '',
    lang === 'ar'
      ? 'المقالات أدناه منشورة من NX Solutions. لكل مقال نسخة Markdown نظيفة بإضافة index.md إلى رابطه.'
      : 'Articles published by NX Solutions. Each article has a clean Markdown copy: add index.md to its URL.',
    '', `## ${t.blog}`, '',
    ...posts.map((p) => `- [${p.data.title}](${abs(postUrl(lang, p.slug))}): ${p.data.summary || p.data.description}`),
    ''].join('\n');
}

// A private page of text that is not saved yet (the article editor in nx.sa/admin). It lives at a random address in
// the built site and is gone with the next build.
export function previewUnsaved(slug, lang, data, body) {
  const css = fs.readFileSync(path.join(APP_DIR, 'assets', 'blog.css'));
  const js = fs.readFileSync(path.join(APP_DIR, 'assets', 'blog.js'));
  const assetsV = crypto.createHash('md5').update(css).update(js).digest('hex').slice(0, 8);
  const all = listPosts(); const rendered = renderMarkdown(body, { lang });
  const post = { slug, lang, data, body, rendered, minutes: rendered.minutes };
  const related = all.filter((p) => p.lang === lang && p.slug !== slug && isLive(p)).sort(byDateDesc).slice(0, 3)
    .map((p) => ({ ...p, minutes: renderMarkdown(p.body, { lang }).minutes }));
  const html = postPage({ lang, shell: loadShell(lang), post, rendered, translation: all.find((p) => p.slug === slug && p.lang !== lang), related, assetsV, preview: true });
  const rel = `/${lang}/blog/_preview/${crypto.randomBytes(12).toString('hex')}/${slug}/`;
  write(config.distDir, `${rel.slice(1)}index.html`, html);
  return rel;
}

export const lastBuild = { at: null, live: 0, drafts: 0, scheduled: 0, nextScheduled: null, error: null };

export function build() {
  const now = new Date();
  const all = listPosts();
  const tmp = `${config.distDir}.tmp-${process.pid}-${Date.now()}`;
  fs.mkdirSync(tmp, { recursive: true });

  const css = fs.readFileSync(path.join(APP_DIR, 'assets', 'blog.css'));
  const js = fs.readFileSync(path.join(APP_DIR, 'assets', 'blog.js'));
  const assetsV = crypto.createHash('md5').update(css).update(js).digest('hex').slice(0, 8);

  const moveMedia = (v) => config.r2.oldPublicUrls.reduce((acc, old) => acc.split(old).join(config.r2.publicUrl), String(v));
  for (const p of all) {
    if (config.r2.oldPublicUrls.length) {
      p.body = moveMedia(p.body);
      if (p.data.cover) p.data.cover = moveMedia(p.data.cover);
    }
    // Share image served from nx.sa next to the article (same domain as the page).
    const og = localOg(p.data.ogImage);
    if (og) {
      p.shareFile = og;
      p.data.shareImage = `/${p.lang}/blog/${p.slug}/${path.basename(og)}`;
    }
    const r = renderMarkdown(p.body, { lang: p.lang });
    p.rendered = r;
    p.minutes = r.minutes;
  }
  const live = all.filter((p) => isLive(p, now));
  const liveBySlug = {};
  for (const p of live) (liveBySlug[p.slug] ||= []).push(p);
  // category -> languages that have live posts in it
  const categoriesUsed = {};
  for (const p of live) {
    const langs = (categoriesUsed[p.data.category] ||= []);
    if (!langs.includes(p.lang)) langs.push(p.lang);
  }

  for (const lang of LANGS) {
    const shell = loadShell(lang);
    const mine = live.filter((p) => p.lang === lang).sort(byDateDesc);
    const usedHere = Object.keys(CATEGORIES).filter((k) => mine.some((p) => p.data.category === k));
    const catCounts = Object.fromEntries(usedHere.map((k) => [k, mine.filter((p) => p.data.category === k).length]));

    write(tmp, `${lang}/blog/index.html`, indexPage({ lang, shell, posts: mine, categoriesUsed: usedHere, catCounts, total: mine.length, assetsV }));
    for (const cat of usedHere) {
      write(tmp, `${lang}/blog/c/${cat}/index.html`, indexPage({
        lang, shell, posts: mine.filter((p) => p.data.category === cat), category: cat, categoriesUsed: usedHere, catCounts, total: mine.length, catLangs: categoriesUsed[cat], assetsV,
      }));
    }

    const pagesFor = (p, preview) => {
      const other = all.find((x) => x.slug === p.slug && x.lang !== lang && (preview || isLive(x, now)));
      const pool = mine.filter((x) => x.slug !== p.slug);
      const related = pool.filter((x) => x.data.category === p.data.category)
        .concat(pool.filter((x) => x.data.category !== p.data.category)).slice(0, 3);
      return postPage({ lang, shell, post: p, rendered: p.rendered, translation: other, related, assetsV, preview });
    };
    for (const p of mine) {
      write(tmp, `${lang}/blog/${p.slug}/index.html`, pagesFor(p, false));
      write(tmp, `${lang}/blog/${p.slug}/index.md`, markdownCopy(lang, p));
      if (p.shareFile) write(tmp, `${lang}/blog/${p.slug}/${path.basename(p.shareFile)}`, fs.readFileSync(p.shareFile));
    }
    write(tmp, `${lang}/blog/llms.txt`, llmsTxt(lang, mine));
    write(tmp, `${lang}/blog/${indexNowKey()}.txt`, indexNowKey());
    for (const p of all.filter((x) => x.lang === lang)) {
      write(tmp, `${previewPath(lang, p.slug).slice(1)}index.html`, pagesFor(p, true));
    }

    write(tmp, `${lang}/blog/rss.xml`, rss(lang, mine));
    write(tmp, `${lang}/blog/404.html`, notFoundPage({ lang, shell, assetsV }));
    write(tmp, `${lang}/blog/_a/blog.css`, css);
    write(tmp, `${lang}/blog/_a/blog.js`, js);
  }
  write(tmp, 'ar/blog/sitemap.xml', sitemap(liveBySlug, categoriesUsed));

  // Swap the new build in.
  const old = `${config.distDir}.old-${Date.now()}`;
  if (fs.existsSync(config.distDir)) fs.renameSync(config.distDir, old);
  fs.renameSync(tmp, config.distDir);
  if (fs.existsSync(old)) fs.rmSync(old, { recursive: true, force: true });

  const future = all.filter((p) => p.data.status === 'published' && !isLive(p, now));
  Object.assign(lastBuild, {
    at: now.toISOString(),
    live: live.length,
    drafts: all.filter((p) => p.data.status !== 'published').length,
    scheduled: future.length,
    nextScheduled: future.map((p) => p.data.date).sort()[0] || null,
    error: null,
  });
  return { ...lastBuild };
}
