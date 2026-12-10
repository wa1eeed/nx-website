// render_image: turns an HTML design into a PNG/JPEG with headless Chromium on
// the server and stores it on R2. Only text travels from the chat, so this
// works the same from Claude and ChatGPT.
import { chromium } from 'playwright-core';
import { config } from './config.js';
import { putObject, makeKey } from './media.js';

export const BRAND = {
  logo: `${config.siteUrl}/assets/images/logo.png`,
  logoNote: 'Logo is teal on transparent. On dark backgrounds show it white with CSS: filter: brightness(0) invert(1).',
  colors: {
    canvas: '#F6F7F9', surface: '#FFFFFF', ink: '#0A1A2F', ink2: '#3A4A60', muted: '#6B7888', line: '#E7EBF0',
    brand: '#144272', brand2: '#205295', highlight: '#2C74B3', sky: '#5BA3DF', gold: '#B7902E (accent, sparingly)', teal: '#136B7E',
    gradient: 'linear-gradient(135deg,#144272 0%,#205295 50%,#2C74B3 100%)',
  },
  fonts: 'Arabic: Tajawal (400/500/700/800). Latin: Plus Jakarta Sans (400-800). Labels and numbers: JetBrains Mono. All three are preloaded.',
  style: 'Premium, light and clean with tasteful depth: generous white space, hairline borders, soft shadows, line icons (SVG), no emoji, no stock-photo clichés. Vary layouts between posts.',
};

const BASE_CSS = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{--canvas:#F6F7F9;--surface:#fff;--ink:#0A1A2F;--ink-2:#3A4A60;--muted:#6B7888;--line:#E7EBF0;
--brand:#144272;--brand-2:#205295;--hi:#2C74B3;--sky:#5BA3DF;--gold:#B7902E;--teal:#136B7E;
--grad:linear-gradient(135deg,#144272 0%,#205295 50%,#2C74B3 100%);
--sans:'Plus Jakarta Sans','Tajawal',sans-serif;--ar:'Tajawal','Plus Jakarta Sans',sans-serif;--mono:'JetBrains Mono',monospace}
html,body{width:100%;height:100%}
body{font-family:var(--sans);color:var(--ink);background:var(--canvas);-webkit-font-smoothing:antialiased;overflow:hidden}
[dir=rtl],[lang=ar]{font-family:var(--ar)}
`;

const FONTS = '<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=block" rel="stylesheet">';

function wrap(html, width, height) {
  if (/<html[\s>]/i.test(html)) {
    return html.replace(/<head>/i, `<head>${FONTS}<style>${BASE_CSS}</style>`);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${FONTS}<style>${BASE_CSS}body{width:${width}px;height:${height}px}</style></head><body>${html}</body></html>`;
}

let browser = null;
let idle = null;
async function getBrowser() {
  clearTimeout(idle);
  if (!browser || !browser.isConnected()) {
    browser = await chromium.launch({ executablePath: config.chromiumPath, args: ['--no-sandbox', '--font-render-hinting=none'] });
  }
  idle = setTimeout(() => { browser?.close().catch(() => {}); browser = null; }, 5 * 60_000);
  return browser;
}

export async function renderToBuffer({ html, width = 1200, height = 630, format = 'png', scale = 1, quality = 90 }) {
  width = Math.min(Math.max(Number(width) || 1200, 100), 4000);
  height = Math.min(Math.max(Number(height) || 630, 100), 4000);
  scale = [1, 2].includes(Number(scale)) ? Number(scale) : 1;
  const b = await getBrowser();
  const page = await b.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  try {
    await page.setContent(wrap(String(html || ''), width, height), { waitUntil: 'networkidle', timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const type = format === 'jpeg' || format === 'jpg' ? 'jpeg' : 'png';
    const buf = await page.screenshot({ type, quality: type === 'jpeg' ? quality : undefined, clip: { x: 0, y: 0, width, height } });
    return { buf, type: type === 'jpeg' ? 'image/jpeg' : 'image/png' };
  } finally {
    await page.close().catch(() => {});
  }
}

export async function renderImage({ html, width, height, format, scale, filename, folder }) {
  const { buf, type } = await renderToBuffer({ html, width, height, format, scale });
  const stored = await putObject(makeKey(filename || 'image', type, folder), buf, type);
  return { ...stored, width: (Number(width) || 1200) * (Number(scale) || 1), height: (Number(height) || 630) * (Number(scale) || 1) };
}
