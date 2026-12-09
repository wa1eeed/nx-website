// Git sync. The blog's content lives in the website repo under blog/content.
// In production the app keeps a small sparse clone of the repo (only the blog
// content plus the pages it borrows the site header/footer from), commits each
// change and pushes it, so GitHub holds the full history of every article.
//
// Without BLOG_GITHUB_TOKEN (local development) it works straight on the local repo
// and never commits or pushes.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const SPARSE = [
  '/blog/content/',
  '/ar/contact/index.html',
  '/en/contact/index.html',
  '/sitemap.xml',
];

const enabled = () => Boolean(config.git.token);

export function repoRoot() {
  return enabled() ? config.git.workdir : config.localRepoRoot;
}

export function contentDir() {
  return path.join(repoRoot(), config.contentPath);
}

function authedUrl() {
  if (!config.git.repo.startsWith('https://')) return config.git.repo; // e.g. a local test repo
  const u = new URL(config.git.repo);
  u.username = 'x-access-token';
  u.password = config.git.token;
  return u.toString();
}

function scrub(text) {
  return config.git.token ? String(text).split(config.git.token).join('***') : String(text);
}

function git(args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile('git', args, {
      cwd: opts.cwd || config.git.workdir,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_AUTHOR_NAME: config.git.authorName,
        GIT_AUTHOR_EMAIL: config.git.authorEmail,
        GIT_COMMITTER_NAME: config.git.authorName,
        GIT_COMMITTER_EMAIL: config.git.authorEmail,
      },
      maxBuffer: 20 * 1024 * 1024,
    }, (err, stdout, stderr) => {
      if (err) {
        const e = new Error(scrub(`git ${args[0]} failed: ${stderr || err.message}`));
        e.stderr = scrub(stderr);
        return reject(e);
      }
      resolve(stdout.trim());
    });
  });
}

let pendingPush = false;

// All git work runs one step at a time.
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

export function init() {
  return serial(async () => {
    if (!enabled()) {
      console.log(`[git] no BLOG_GITHUB_TOKEN: using local repo at ${config.localRepoRoot} (no commits)`);
      return;
    }
    const dir = config.git.workdir;
    if (fs.existsSync(path.join(dir, '.git'))) {
      await git(['remote', 'set-url', 'origin', authedUrl()]);
      await git(['fetch', '--depth=50', 'origin', config.git.branch]);
      await git(['reset', '--hard', `origin/${config.git.branch}`]);
      await git(['sparse-checkout', 'set', '--no-cone', ...SPARSE]);
      console.log('[git] repo synced');
      return;
    }
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    await git(['clone', '--depth=50', '--filter=blob:none', '--no-checkout',
      '--branch', config.git.branch, authedUrl(), dir], { cwd: path.dirname(dir) });
    await git(['sparse-checkout', 'set', '--no-cone', ...SPARSE]);
    await git(['checkout', config.git.branch]);
    console.log('[git] repo cloned');
  });
}

// Bring in changes made elsewhere (edits on GitHub, site header/footer).
// Returns true when something changed.
export function pull() {
  return serial(async () => {
    if (!enabled()) return false;
    const before = await git(['rev-parse', 'HEAD']);
    await git(['fetch', '--depth=50', 'origin', config.git.branch]);
    if (pendingPush) {
      // A previous push failed: replay our commits on top, then push them.
      await git(['rebase', `origin/${config.git.branch}`]).catch(async (e) => {
        await git(['rebase', '--abort']).catch(() => {});
        throw e;
      });
      await git(['push', 'origin', `HEAD:${config.git.branch}`]);
      pendingPush = false;
    } else {
      // Everything of ours is already on GitHub, so GitHub's version wins.
      await git(['reset', '--hard', `origin/${config.git.branch}`]);
    }
    const after = await git(['rev-parse', 'HEAD']);
    return before !== after;
  });
}

// Commit everything changed under blog/content and push it.
export function commit(message) {
  return serial(async () => {
    if (!enabled()) return { committed: false, reason: 'local mode' };
    await git(['add', '-A', '--', config.contentPath]);
    const staged = await git(['diff', '--cached', '--name-only']);
    if (!staged) return { committed: false, reason: 'no changes' };
    await git(['commit', '-m', message]);
    pendingPush = true;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await git(['push', 'origin', `HEAD:${config.git.branch}`]);
        pendingPush = false;
        return { committed: true, sha: await git(['rev-parse', '--short', 'HEAD']) };
      } catch (e) {
        if (attempt === 3) throw new Error(`Saved on the server but not pushed to GitHub yet (will retry on the next sync): ${e.message}`);
        await git(['fetch', '--depth=50', 'origin', config.git.branch]);
        await git(['rebase', `origin/${config.git.branch}`]);
      }
    }
  });
}

export async function head() {
  if (!enabled()) return 'local';
  return serial(() => git(['rev-parse', '--short', 'HEAD']));
}
