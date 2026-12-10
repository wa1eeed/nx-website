// Markdown to article HTML, with a table of contents, lazy images, YouTube
// embeds (a line holding only a YouTube link) and safe external links.
import { Marked } from 'marked';
import { config } from './config.js';

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const YT_RE = /^https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})\S*$/;

// A video file link alone on a line, optionally followed by a poster image link.
const VIDEO_RE = /^(https?:\/\/\S+\.(?:mp4|webm)(?:\?\S*)?)(?:\s+(https?:\/\/\S+\.(?:jpe?g|png|webp)(?:\?\S*)?))?$/i;

function youtube(id, title) {
  return `<figure class="bx-video"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="${esc(title || 'YouTube video')}" loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></figure>`;
}

export function renderMarkdown(md, { lang }) {
  const toc = [];
  let n = 0;
  const site = new URL(config.siteUrl);

  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        if (depth === 1) depth = 2; // the page title is the only h1
        if (depth > 3) return `<h${depth}>${html}</h${depth}>\n`;
        const id = `s${++n}`;
        if (depth <= 3) toc.push({ id, depth, text: html.replace(/<[^>]+>/g, '') });
        return `<h${depth} id="${id}">${html}</h${depth}>\n`;
      },
      paragraph({ tokens, text }) {
        const t = String(text || '').trim();
        const m = YT_RE.exec(t);
        if (m) return youtube(m[1]);
        // A line holding only a video file link (e.g. on media.nx.sa) becomes a player.
        const v = VIDEO_RE.exec(t);
        if (v) return `<figure class="bx-video bx-video-file"><video src="${esc(v[1])}"${v[2] ? ` poster="${esc(v[2])}"` : ''} controls playsinline preload="metadata"></video></figure>\n`;
        // A paragraph holding only an image becomes a figure.
        if (tokens.length === 1 && tokens[0].type === 'image') return this.parser.parseInline(tokens) + '\n';
        return `<p>${this.parser.parseInline(tokens)}</p>\n`;
      },
      image({ href, title, text }) {
        const cap = title ? `<figcaption>${esc(title)}</figcaption>` : '';
        return `<figure class="bx-fig"><img src="${esc(href)}" alt="${esc(text)}" loading="lazy" decoding="async">${cap}</figure>`;
      },
      link({ href, title, tokens }) {
        const inner = this.parser.parseInline(tokens);
        let url = href;
        let external = false;
        try {
          const u = new URL(href, config.siteUrl);
          if (u.host === site.host) url = u.pathname + u.search + u.hash;
          else external = /^https?:/.test(u.protocol);
        } catch { /* relative or anchor */ }
        const t = title ? ` title="${esc(title)}"` : '';
        const ext = external ? ' target="_blank" rel="noopener"' : '';
        return `<a href="${esc(url)}"${t}${ext}>${inner}</a>`;
      },
      code({ text, lang: codeLang }) {
        return `<pre dir="ltr"><code${codeLang ? ` class="language-${esc(codeLang)}"` : ''}>${esc(text)}</code></pre>\n`;
      },
    },
  });

  let html = marked.parse(String(md || ''));
  html = html.replace(/<table>/g, '<div class="bx-tbl"><table>').replace(/<\/table>/g, '</table></div>');

  const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const words = plain ? plain.split(' ').length : 0;
  const minutes = Math.max(1, Math.round(words / (lang === 'ar' ? 180 : 220)));

  // Videos with a poster, for VideoObject structured data.
  const videos = [];
  for (const m of html.matchAll(/<video\b[^>]*>/g)) {
    const src = (/\ssrc="([^"]+)"/.exec(m[0]) || [])[1];
    const poster = (/\sposter="([^"]+)"/.exec(m[0]) || [])[1];
    const title = (/\stitle="([^"]+)"/.exec(m[0]) || [])[1];
    if (src && poster) videos.push({ src, poster, title });
  }

  return { html, toc, words, minutes, videos };
}
