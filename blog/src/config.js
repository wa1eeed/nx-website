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
  mcpToken: env.MCP_TOKEN || '',
  // Signs draft preview links so they cannot be guessed.
  previewSecret: env.PREVIEW_SECRET || env.MCP_TOKEN || 'dev-preview-secret',

  // Git: content is committed to the website repo so GitHub keeps every version.
  git: {
    repo: env.GIT_REPO || 'https://github.com/wa1eeed/nx-website.git',
    branch: env.GIT_BRANCH || 'main',
    token: env.BLOG_GITHUB_TOKEN || '',
    authorName: env.GIT_AUTHOR_NAME || 'NX Blog Bot',
    authorEmail: env.GIT_AUTHOR_EMAIL || 'blog-bot@nx.sa',
    workdir: env.GIT_WORKDIR || '/data/repo',
  },

  // Where the repo root is when running without git sync (local dev):
  // blog/ sits inside the website repo, so the root is one level up.
  localRepoRoot: env.LOCAL_REPO_ROOT || path.resolve(APP_DIR, '..'),

  // Path of the content folder inside the repo.
  contentPath: 'blog/content',

  // Built pages.
  distDir: env.DIST_DIR || path.join(APP_DIR, 'dist'),

  // Cloudflare R2 (S3-compatible) for images and files.
  r2: {
    accountId: env.R2_ACCOUNT_ID || '',
    accessKeyId: env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: env.R2_SECRET_ACCESS_KEY || '',
    bucket: env.R2_BUCKET || 'nx-media',
    publicUrl: (env.R2_PUBLIC_URL || 'https://media.nx.sa').replace(/\/$/, ''),
    prefix: (env.R2_PREFIX || 'blog').replace(/^\/|\/$/g, ''),
  },

  // Chromium for render_image (installed in the Docker image).
  chromiumPath: env.CHROMIUM_PATH || '/usr/bin/chromium',

  // How often to pull from GitHub and check for scheduled posts (minutes).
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
    git: Boolean(config.git.token),
    r2: Boolean(config.r2.accountId && config.r2.accessKeyId && config.r2.secretAccessKey),
    mcp: Boolean(config.mcpToken),
  };
}
