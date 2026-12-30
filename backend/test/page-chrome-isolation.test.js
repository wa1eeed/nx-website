'use strict';
/* Owner rule (2026-12-31): a new page must never affect the unified site
 * chrome — main menu (mobile drawer included), header and footer stay
 * exactly as they are site-wide. Page stylesheets are scoped to the page
 * content only. This guard fails a page stylesheet that:
 *  1. targets a chrome class (nav bar, burger, drawer, logo, language
 *     switch, footer) without a page-content ancestor scoping it
 *     (@media print hiding chrome is the one allowed exception);
 *  2. applies a universal-selector margin/padding reset at page root
 *     (body.<page> *), which zeroes chrome container padding;
 *  3. redefines an nx.css custom property (--ink, --line, --brand, ...)
 *     on body/html/:root, which recolours the chrome. Page variables use
 *     a page prefix (--lx-*, --gc-*, ...) or live on content elements.
 * Incident behind it: service-agent-ready.css shipped all three leaks and
 * broke header/footer/mobile menu in preview (fixed 2026-12-31). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS_DIR = path.join(__dirname, '..', '..', 'assets', 'css');
const CHROME_CLASSES = [
  'bar', 'bar-in', 'burger', 'nav-drawer', 'nav-links', 'nav-cta',
  'nav-backdrop', 'logo', 'logo-img', 'lang',
];
const CHROME_PREFIXES = ['sft-']; // unified footer classes

function rules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  // Walk top level, tracking @media context (print exception).
  let i = 0;
  const walk = (text, inPrint) => {
    let j = 0;
    while (j < text.length) {
      const open = text.indexOf('{', j);
      if (open === -1) break;
      const prelude = text.slice(j, open).trim();
      let depth = 1;
      let k = open + 1;
      while (k < text.length && depth > 0) {
        if (text[k] === '{') depth++;
        else if (text[k] === '}') depth--;
        k++;
      }
      const body = text.slice(open + 1, k - 1);
      if (prelude.startsWith('@media')) {
        walk(body, inPrint || /\bprint\b/.test(prelude));
      } else if (!prelude.startsWith('@')) {
        out.push({ selectors: prelude.split(',').map(s => s.trim()).filter(Boolean), decl: body, inPrint });
      }
      j = k;
    }
  };
  walk(clean, false);
  return out;
}

test('page stylesheets never leak into unified menu/header/footer chrome', () => {
  const nxCss = fs.readFileSync(path.join(CSS_DIR, 'nx.css'), 'utf8');
  const nxVars = new Set([...nxCss.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
  const files = fs.readdirSync(CSS_DIR).filter(f => f.endsWith('.css') && f !== 'nx.css');
  assert.ok(files.length > 10, 'page stylesheets found');
  const violations = [];

  for (const file of files) {
    const css = fs.readFileSync(path.join(CSS_DIR, file), 'utf8');
    for (const { selectors, decl, inPrint } of rules(css)) {
      for (const sel of selectors) {
        // 2. universal reset at page root
        if (/^(body\.[\w-]+)?\s*\*(::(before|after))?$/.test(sel) && /(margin|padding)\s*:/.test(decl)) {
          violations.push(`${file}: universal reset "${sel}" zeroes chrome padding`);
        }
        // 3. nx.css variable redefined on body/html/:root
        if (/^(body\.[\w-]+|:root|html)$/.test(sel)) {
          for (const m of decl.matchAll(/(--[\w-]+)\s*:/g)) {
            if (nxVars.has(m[1])) {
              violations.push(`${file}: "${sel}" redefines site variable ${m[1]} (recolours chrome)`);
            }
          }
        }
        // 1. chrome class without a page-content ancestor
        if (!inPrint) {
          const classes = [...sel.matchAll(/\.([\w-]+)/g)].map(m => m[1]);
          classes.forEach((cls, idx) => {
            const isChrome = CHROME_CLASSES.includes(cls)
              || CHROME_PREFIXES.some(p => cls.startsWith(p));
            if (!isChrome) return;
            // Scoped only if a non-body class ancestor precedes it
            // (e.g. body.gc .gc-bd .bar). body.<page> alone is not scoping:
            // the chrome also lives inside that body.
            const before = classes.slice(0, idx);
            const scoped = before.some(c => !/^body/.test(sel.split('.')[0]) || before.length > 1)
              && before.length >= 1
              && !(before.length === 1 && /^body\.[\w-]+$/.test(sel.trim().split(/\s+/)[0]));
            if (!scoped) {
              violations.push(`${file}: chrome class .${cls} targeted unscoped by "${sel}"`);
            }
          });
        }
      }
    }
  }
  assert.deepEqual(violations, [], violations.join('\n'));
});
