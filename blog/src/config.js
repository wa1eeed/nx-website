// Runtime configuration. Everything comes from environment variables so the
// same image runs locally and on Coolify. See blog/README.md for the full list.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const APP_DIR = path.resolve(here, '..');

const env = process.env;
const bool = (v) => ['1', 'true', 'yes'].includes(String(v || '').toLowerCase());

export const config = {
  port: Number(env.PORT || 3000),
  dev: bool(env.BLOG_DEV),

  // Public site. Blog pages live at {siteUrl}/{lang}/blog/...
  siteUrl: (env.SITE_URL || 'https://nx.sa').replace(/\/$/, ''),
  // Host the blog app answers on directly (Coolify domain). Visitors who open
  // it are redirected to siteUrl; the MCP endpoint lives here.
  appHost: env.APP_HOST || 'blog.nx.sa',
  // Header the main site's nginx adds when it proxies /ar/blog and /en/blog.
  proxyHeader: 'x-nx-proxy',

  // MCP endpoint: {appHost}/mcp/{MCP_TOKEN}. Keep the URL secret.
  mcpToken: String(env.MCP_TOKEN || '').trim().replace(/^['"]|['"]$/g, ''),
  // Signs draft preview links so they cannot be guessed.
  previewSecret: env.PREVIEW_SECRET || env.MCP_TOKEN || 'dev-preview-secret',

  // Articles (Markdown). R2 is the permanent store; this folder is the
  // working copy, restored from R2 on every start.
  contentDir: env.CONTENT_DIR || path.join(APP_DIR, 'content'),
  // Cached copy of the site's header/footer pages, refreshed from the live site.
  cacheDir: env.CACHE_DIR || path.join(APP_DIR, '.cache'),
  // Local development only: read the header/footer and sitemap from this repo.
  localRepoRoot: env.LOCAL_REPO_ROOT || path.resolve(APP_DIR, '..'),

  // Built pages.
  distDir: env.DIST_DIR || path.join(APP_DIR, 'dist'),

  // Cloudflare R2 (S3-compatible) for images and files.
  r2: {
    accountId: env.R2_ACCOUNT_ID || '',
    accessKeyId: env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: env.R2_SECRET_ACCESS_KEY || '',
    bucket: env.R2_BUCKET || 'nx-media',
    publicUrl: (env.R2_PUBLIC_URL || 'https://media.nx.sa').replace(/\/$/, ''),
    // Earlier public URLs of the media bucket (e.g. the r2.dev URL before moving
    // to media.nx.sa). Links saved with them are rewritten to publicUrl when
    // pages are built, so old articles follow the move automatically.
    oldPublicUrls: (env.R2_OLD_PUBLIC_URLS || '').split(',').map((u) => u.trim().replace(/\/$/, '')).filter(Boolean),
    prefix: (env.R2_PREFIX || 'blog').replace(/^\/|\/$/g, ''),
    // Private bucket (no public domain) holding the articles and their history.
    contentBucket: env.R2_CONTENT_BUCKET || 'nx-blog-content',
    // Optional override (tests or another S3-compatible host).
    endpoint: (env.R2_ENDPOINT || '').replace(/\/$/, ''),
  },

  // Article audio (natural voice MP3 made on publish). Azure AI Speech.
  tts: {
    key: String(env.AZURE_SPEECH_KEY || '').trim(),
    region: String(env.AZURE_SPEECH_REGION || '').trim(),
    voiceAr: env.TTS_VOICE_AR || 'ar-SA-HamedNeural',
    voiceEn: env.TTS_VOICE_EN || 'en-US-AndrewNeural',
  },

  // Chromium for render_image (installed in the Docker image).
  chromiumPath: env.CHROMIUM_PATH || '/usr/bin/chromium',

  // How often to refresh the site header/footer and publish scheduled posts (minutes).
  syncMinutes: Number(env.SYNC_MINUTES || 10),
};

export const LANGS = ['ar', 'en'];

// Fixed category list keeps URLs clean and the blog organised.
export const CATEGORIES = {
  'digital-transformation': { ar: 'التحول الرقمي', en: 'Digital Transformation' },
  fintech: { ar: 'التقنية المالية', en: 'Fintech' },
  'government-integration': { ar: 'الربط الحكومي', en: 'Government Integration' },
  compliance: { ar: 'الامتثال وحماية البيانات', en: 'Compliance & Data Protection' },
  ecommerce: { ar: 'التجارة الإلكترونية', en: 'E-commerce' },
  automation: { ar: 'الأتمتة', en: 'Automation' },
  'customer-experience': { ar: 'تجربة العملاء', en: 'Customer Experience' },
  logistics: { ar: 'اللوجستيات والنقل', en: 'Logistics' },
  'business-growth': { ar: 'نمو الأعمال', en: 'Business Growth' },
  'tech-news': { ar: 'أخبار التقنية', en: 'Tech News' },
};

export function ready() {
  return {
    r2: Boolean(config.r2.accountId && config.r2.accessKeyId && config.r2.secretAccessKey),
    mcp: Boolean(config.mcpToken),
    tts: Boolean(config.tts.key && config.tts.region),
  };
}
