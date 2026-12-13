#!/usr/bin/env node
/** Verify every internal link in dist/ resolves, and no wikilink artifacts survive. */
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const BASE = (process.env.ATLAS_BASE || '').replace(/\/$/, '');

const html = [];
/**
 * Every path under dist/, read once. The check used to call fs.existsSync up to three times per
 * link, which at a few hundred thousand links is millions of stat calls; a Set lookup gives the
 * same answer without touching the disk again. Directories are kept apart from files because a
 * path with a trailing slash only exists when it names a directory.
 */
const files = new Set();
const dirs = new Set([DIST]);
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { dirs.add(p); walk(p); }
    else {
      files.add(p);
      if (e.name.endsWith('.html')) html.push(p);
    }
  }
};
walk(DIST);
const onDisk = (c) => (c.endsWith(path.sep) ? dirs.has(c.slice(0, -1)) : files.has(c) || dirs.has(c));

const exists = (urlPath) => {
  // An absolute link that does not carry the configured base is broken in
  // production even though the file exists at the dist root. Catch it here.
  if (BASE && !urlPath.startsWith(`${BASE}/`) && urlPath !== BASE) return false;
  const rel = urlPath.replace(new RegExp(`^${BASE}`), '') || '/';
  const candidates = [
    path.join(DIST, rel),
    path.join(DIST, rel, 'index.html'),
    path.join(DIST, `${rel.replace(/\/$/, '')}.html`),
  ];
  return candidates.some(onDisk);
};

const broken = new Map();
let artifacts = 0;
let checked = 0;

for (const file of html) {
  const src = fs.readFileSync(file, 'utf8');
  if (src.includes('[[') || /\]\]/.test(src)) artifacts++;
  for (const m of src.matchAll(/(?:href|src)="([^"]+)"/g)) {
    let raw = m[1];

    /**
     * An absolute link to our OWN origin is internal and must be checked.
     *
     * In-content links are emitted absolute by src/lib/rehype-base-links.mjs, so that a page
     * copied onto someone else's domain still links back here instead of resolving against
     * theirs. That is worth having, and it very nearly cost the gate: the external-link test
     * below matches any URL scheme, so every one of those links would have been skipped and
     * tens of thousands of internal links would have stopped being checked, silently, while
     * this script went on reporting a pass.
     *
     * So the origin is stripped first and the link checked as the site-relative path it is.
     * Anything pointing at another host is still external and still skipped.
     */
    const SELF = (process.env.ATLAS_SITE ?? 'https://nighantu.ageayurveda.com').replace(/\/$/, '');
    if (raw.startsWith(`${SELF}/`) || raw === SELF) {
      raw = raw.slice(SELF.length) || '/';
    }

    if (/^(?:[a-z]+:|\/\/|#|mailto:|data:)/i.test(raw)) continue;

    let clean = raw.split('#')[0].split('?')[0];
    if (!clean) continue;

    if (!clean.startsWith('/')) {
      // Resolve a relative link against the page's own directory.
      const dir = '/' + path.relative(DIST, path.dirname(file)).split(path.sep).join('/');
      clean = new URL(clean, `http://x${BASE}${dir === '/' ? '' : dir}/`).pathname;
    }

    checked++;
    if (!exists(clean)) {
      if (!broken.has(clean)) broken.set(clean, []);
      broken.get(clean).push(file);
    }
  }
}

console.log(`checked ${checked} internal links across ${html.length} pages`);
console.log(`pages with wikilink artifacts: ${artifacts}`);
if (broken.size) {
  console.error(`\nFAIL: ${broken.size} broken internal target(s)`);
  for (const [target, from] of [...broken].slice(0, 25)) {
    console.error(`  ${target}  (from ${from.length} page(s), e.g. ${from[0]})`);
  }
  process.exit(1);
}
if (artifacts) { console.error('FAIL: wikilink artifacts present'); process.exit(1); }
console.log('PASS: no broken internal links, no wikilink artifacts');
