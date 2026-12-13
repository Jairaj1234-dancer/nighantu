#!/usr/bin/env node
/**
 * Sweep the built site for the defects the other gates do not look for.
 *
 * WHY A SEPARATE SWEEP. The existing gates are narrow on purpose and each one guards a specific
 * failure this project has already had: audit.mjs guards compliance, linkcheck.mjs guards internal
 * links, crawl-audit.mjs guards crawlability, dose-provenance.mjs guards one figure. None of them
 * asks the blunt question "is any page on this site broken", and the site passed all six while
 * carrying four dangling dataset identifiers in its knowledge graph and a markdown twin that named
 * no canonical.
 *
 * WHAT IT CHECKS, and what each check exists because of.
 *
 *   empty-ish pages      A route that renders but says almost nothing. The lexicon added 277
 *                        pages in one commit; a schema change that emptied a section would show
 *                        up here and nowhere else.
 *   broken jsonld        Every ld+json block must parse and carry a @type. A template that
 *                        interpolates undefined produces valid HTML and invalid JSON-LD, which is
 *                        invisible to a reader and fatal to a crawler.
 *   dangling @id         An @id pointing at a #fragment on this site that nothing mints. The
 *                        knowledge graph did exactly this to four dataset nodes for weeks.
 *   duplicate titles     Two pages claiming the same <title> compete with each other and a
 *                        retrieval index picks one without asking.
 *   missing canonical    Covered for twins by crawl-audit; checked here for HTML too.
 *   build-time dates     A dateModified equal to today on a page whose content did not change
 *                        today is the spam signal stamp-dates.mjs was written to stop, and that
 *                        ledger only covers content/ files, not generated routes.
 *   advertised downloads Every dataset URL named in llms.txt, on /datasets/ and in the knowledge
 *                        graph must exist in dist and parse. A dataset advertised and absent is
 *                        worse than one never advertised.
 *   orphans              A page no other page links to. Not always a bug, so reported and not
 *                        failed: an index may legitimately be reachable only from llms.txt.
 *   oversized pages      A page so large it will be truncated by a retrieval pipeline.
 *
 *   node scripts/site-audit.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const SITE = 'https://nighantu.ageayurveda.com';

const failures = [];
const warnings = [];
const fail = (check, detail) => failures.push({ check, detail });
const warn = (check, detail) => warnings.push({ check, detail });

/**
 * Every built HTML page, as {rel, file, html}. The html is dropped once the per-page pass has taken
 * what it needs from it (see the end of that loop), so the sweep holds one page's markup at a time
 * instead of the whole site's.
 */
const pages = [];
const found = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === 'index.html') {
      const rel = `/${path.relative(DIST, path.dirname(p)).split(path.sep).join('/')}/`.replace('//', '/');
      found.push({ rel, file: p });
    }
  }
})(DIST);
// Redirect stubs (astro.config.mjs `redirects`) are not pages: noindex, canonical to their target.
const isStub = (html) => /^<!doctype html><title>Redirecting to: [^<]*<\/title><meta http-equiv="refresh"/i.test(html);

const textOf = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&[a-z#0-9]+;/gi, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const LEDGER = JSON.parse(fs.readFileSync(path.join('src', 'data', 'page-dates.json'), 'utf8'));
const ALIASES = (() => {
  const f = path.join('src', 'data', 'duplicates.json');
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')).aliases ?? {}) : {};
})();

// ------------------------------------------------------------------ per page
const titles = new Map();
const mintedIds = new Set();
const referencedIds = [];
const linkedTo = new Set();
let jsonldBlocks = 0;
const pageDownloads = [];

for (const f of found) {
  const html = fs.readFileSync(f.file, 'utf8');
  if (isStub(html)) continue;
  const p = { ...f, html };
  pages.push(p);
  const body = textOf(p.html);

  // 1. a page that renders but says nothing
  if (body.length < 400) fail('thin-page', `${p.rel} renders only ${body.length} characters of text`);

  // 1a. generated pages (marked data-gen) carry a higher floor and may not print an empty cell
  const gen = /<div[^>]*data-gen="[^"]+"[^>]*>([\s\S]*)<\/main>/.exec(p.html);
  if (gen) {
    const genText = textOf(gen[1]);
    if (genText.length < 600) fail('thin-generated', `${p.rel} renders only ${genText.length} characters in its generated body`);
    if (/<(td|dd|li)[^>]*>\s*<\/\1>/.test(gen[1])) fail('empty-cell', `${p.rel} prints an empty table cell or list item`);
  }

  // 2. JSON-LD must parse and be typed
  for (const m of p.html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    jsonldBlocks += 1;
    let parsed;
    try {
      parsed = JSON.parse(m[1]);
    } catch (err) {
      fail('jsonld-invalid', `${p.rel}: ${err.message.slice(0, 90)}`);
      continue;
    }
    /**
     * Minted ids come from the WHOLE tree, not just the top level and @graph.
     *
     * The first version flattened only those two, and /datasets/ mints its seven Dataset ids
     * inside the DataCatalog's `dataset` array. So it reported all seven as dangling: an audit
     * accusing the site of a bug the audit itself could not see. A node is a node wherever it sits.
     */
    const nodes = [];
    (function collect(v) {
      if (Array.isArray(v)) { v.forEach(collect); return; }
      if (!v || typeof v !== 'object') return;
      if (v['@type'] || v['@id']) nodes.push(v);
      for (const key of Object.keys(v)) if (key !== '@type') collect(v[key]);
    })(parsed);

    for (const n of nodes) {
      // A bare {"@id": "..."} is a REFERENCE to a node defined elsewhere and carries no type by
      // design; a node with other properties and no type is a template bug.
      const keys = Object.keys(n).filter((k) => k !== '@id');
      if (!n['@type'] && keys.length) fail('jsonld-untyped', `${p.rel}: a node with ${keys.length} properties and no @type`);
      if (JSON.stringify(n).includes('"undefined"')) fail('jsonld-undefined', `${p.rel}: a field is the string "undefined"`);
      // Only a node that DEFINES something mints its id.
      if (typeof n['@id'] === 'string' && n['@id'].startsWith(SITE) && (n['@type'] || keys.length)) mintedIds.add(n['@id']);
    }
    for (const r of JSON.stringify(parsed).matchAll(/"@id":"([^"]+#[^"]+)"/g)) {
      if (r[1].startsWith(SITE)) referencedIds.push({ id: r[1], on: p.rel });
    }
  }

  // 3. one canonical, pointing at itself
  const canon = [...p.html.matchAll(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/gi)].map((m) => m[1]);
  if (!canon.length) fail('no-canonical', `${p.rel} names no canonical`);
  else if (canon.length > 1) fail('multiple-canonical', `${p.rel} names ${canon.length} canonicals`);
  else if (!canon[0].endsWith(p.rel) && canon[0] !== `${SITE}${p.rel}`) {
    // A duplicate page deliberately points at its primary through src/data/duplicates.json. That
    // is the mechanism working, so it is only reported when the page is not a declared alias.
    const aslug = p.rel.split('/').filter(Boolean).pop();
    if (!ALIASES[aslug]) warn('canonical-elsewhere', `${p.rel} points its canonical at ${canon[0]}`);
  }

  // 4. duplicate titles
  const title = p.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
  if (!title) fail('no-title', `${p.rel} has no title`);
  else {
    if (!titles.has(title)) titles.set(title, []);
    titles.get(title).push(p.rel);
  }

  /**
   * 5. The stamp must agree with the ledger.
   *
   * The first version flagged only a date equal to today, as a warning, and 105 pages tripped it
   * of which 52 were legitimately modified today. Buried in the other 53 was a real production
   * defect: content/reference/*.md declares `kind: "hub"` while the ledger keys those pages under
   * `reference/`, so every lookup missed and the fallback stamped build time. All 53 were telling
   * search engines they had been revised on every deploy, which is the precise signal the ledger
   * exists to stop.
   *
   * Comparing against the ledger catches that and says nothing about a page that really did
   * change today. It is a FAILURE and not a warning, because a warning is what let it sit live.
   */
  const segs = p.rel.split('/').filter(Boolean);
  const pslug = segs[segs.length - 1];
  const stamped = [...p.html.matchAll(/"dateModified":"(\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]);
  if (stamped.length && pslug) {
    /**
     * Resolved by the page's own DIRECTORY, not by a bare slug search.
     *
     * Two slugs exist under two kinds each, brahma-rasayana as formulation and practice, and
     * shirodhara as guide and practice. A bare-slug search took whichever came first in the
     * ledger and then accused both practice pages of a date mismatch they did not have, which is
     * the same class of error as the one this check exists to find.
     */
    const dir = segs.length > 1 ? segs[segs.length - 2] : '';

    /**
     * Routes DATED FROM THEIR DATASET, which the ledger does not key and must not be compared to.
     *
     * The ledger covers content/ and guides/, the hand-written material. /lexicon/ and /concept/
     * are generated from corpora that record their own export date, so they stamp that date and
     * have no ledger entry at all. The endsWith fallback below then resolved `/lexicon/amla/` to
     * the ledger entry for `herb/amla` — a different page that happens to share a slug — and
     * accused five lexicon pages of a mismatch they could not have. Precisely the error this check
     * exists to find, committed by the check itself, for the second time: the brahma-rasayana and
     * shirodhara collisions above are the same shape.
     *
     * The fallback cannot simply go, because it is load-bearing for the guides: /shirodhara/x/ is
     * keyed `guide/x` and its directory never matches. So the data-dated directories are named
     * instead, which is the honest statement of where the ledger's authority ends.
     */
    // /practitioners/ is dated by when each listing was checked, not by the ledger, and its locality
    // slugs collide with herb slugs: /practitioners/ahmedabad/bhadra/ resolved to herb/bhadra.
    const DATA_DATED = new Set(['lexicon', 'concept', 'practitioners']);

    const entry = DATA_DATED.has(dir) || DATA_DATED.has(segs[0])
      ? null
      : LEDGER[`${dir}/${pslug}`]
        ?? Object.entries(LEDGER).filter(([k]) => k.endsWith(`/${pslug}`)).map(([, v]) => v)[0];
    const candidates = Object.entries(LEDGER).filter(([k]) => k.endsWith(`/${pslug}`));
    // Only assert when the key is unambiguous or the directory resolved it.
    if (entry && (LEDGER[`${dir}/${pslug}`] || candidates.length === 1)
      && !stamped.includes(entry.modified)) {
      fail('date-disagrees-with-ledger', `${p.rel} stamps ${stamped[0]}, the ledger says ${entry.modified}`);
    }
  }

  // 6. page size
  if (p.html.length > 900_000) warn('oversized', `${p.rel} is ${(p.html.length / 1024).toFixed(0)} KB`);

  // 7. collect internal links, for the orphan pass
  for (const m of p.html.matchAll(/href=["'](?:https:\/\/nighantu\.ageayurveda\.com)?(\/[^"'#?]*)/g)) {
    linkedTo.add(m[1].endsWith('/') || /\.[a-z0-9]+$/i.test(m[1]) ? m[1] : `${m[1]}/`);
  }

  // 8. dataset links, for the advertised-downloads pass below; then let the markup go.
  for (const m of p.html.matchAll(/href=["'](?:https:\/\/nighantu\.ageayurveda\.com)?(\/[^"']+\.(?:jsonld|json|csv|parquet))["']/g)) pageDownloads.push(m[1]);
  p.html = null;
}

for (const [title, where] of titles) {
  if (where.length > 1) fail('duplicate-title', `${where.length} pages share the title "${title.slice(0, 70)}": ${where.slice(0, 4).join(', ')}`);
}

// ------------------------------------------------------------------ dangling @id
const unminted = referencedIds.filter((r) => !mintedIds.has(r.id));
for (const r of unminted.slice(0, 20)) fail('dangling-id', `${r.on} references ${r.id}, which nothing mints`);
if (unminted.length > 20) fail('dangling-id', `and ${unminted.length - 20} more`);

// ------------------------------------------------------------------ advertised downloads
const advertised = new Set();
const sources = ['llms.txt', 'llms-full.txt', 'datasets.md', 'knowledge-graph.jsonld'];
for (const f of sources) {
  const p = path.join(DIST, f);
  if (!fs.existsSync(p)) { fail('missing-file', `${f} is advertised by the site and absent from dist`); continue; }
  const txt = fs.readFileSync(p, 'utf8');
  for (const m of txt.matchAll(/https:\/\/nighantu\.ageayurveda\.com(\/[^\s)"'<>,]+\.(?:jsonld|json|csv|parquet|txt|md))/g)) advertised.add(m[1]);
}
for (const u of pageDownloads) advertised.add(u);
let parsedOk = 0;
for (const url of [...advertised].sort()) {
  const f = path.join(DIST, url.replace(/^\//, ''));
  if (!fs.existsSync(f)) { fail('advertised-missing', `${url} is linked from the site and does not exist in dist`); continue; }
  if (fs.statSync(f).size === 0) { fail('advertised-empty', `${url} exists and is empty`); continue; }
  if (/\.(json|jsonld)$/.test(url)) {
    try { JSON.parse(fs.readFileSync(f, 'utf8')); parsedOk += 1; } catch (err) { fail('advertised-unparseable', `${url}: ${err.message.slice(0, 80)}`); }
  } else parsedOk += 1;
}

// ------------------------------------------------------------------ sitemap
// The index plus one child per section (sitemap-herb-0.xml ... sitemap-pages-0.xml); see src/lib/sitemap.mjs.
const smFiles = fs.readdirSync(DIST).filter((f) => /^sitemap-[a-z0-9-]+\.xml$/.test(f));
const inSitemap = new Set();
for (const f of smFiles) {
  for (const m of fs.readFileSync(path.join(DIST, f), 'utf8').matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    const u = m[1].replace(SITE, '').replace(/&amp;/g, '&');
    if (u.endsWith('.xml')) continue;
    inSitemap.add(u.endsWith('/') ? u : `${u}/`);
  }
}
const missingFromSitemap = pages.map((p) => p.rel).filter((r) => !inSitemap.has(r));
if (missingFromSitemap.length) {
  warn('not-in-sitemap', `${missingFromSitemap.length} built pages are absent from the sitemap, e.g. ${missingFromSitemap.slice(0, 5).join(', ')}`);
}

// ------------------------------------------------------------------ llms section files
/**
 * llms.txt names each large section once and links to /llms/<section>.txt, which lists every page
 * of that section (src/lib/llms.ts). Checked both ways: a listed URL must be a built page, and a
 * built page under the section's paths must be listed, so the per-section files cannot drift from
 * the routes. Sizes are capped: llms-full.txt (hand-written monographs only) at 500 KB, and each
 * /llms/<section>-full*.txt page at 1 MB, since many fetchers stop reading well before that.
 */
const LLMS_DIR = path.join(DIST, 'llms');
const LLMS_PATHS = { herbs: ['/herb/'], formulations: ['/formulation/'], texts: ['/text/'], lexicon: ['/lexicon/', '/glossary/', '/concept/'] };
const pageSet = new Set(pages.map((p) => p.rel));
let llmsListed = 0;
if (!fs.existsSync(LLMS_DIR)) fail('llms-missing', 'dist/llms/ is missing');
else {
  for (const [id, prefixes] of Object.entries(LLMS_PATHS)) {
    const f = path.join(LLMS_DIR, `${id}.txt`);
    if (!fs.existsSync(f)) { fail('llms-missing', `/llms/${id}.txt is absent from dist`); continue; }
    const listed = new Set([...fs.readFileSync(f, 'utf8').matchAll(/\]\((https:\/\/nighantu\.ageayurveda\.com)?(\/[^)\s]*\/)\)/g)].map((m) => m[2]));
    llmsListed += listed.size;
    for (const u of listed) if (!pageSet.has(u)) fail('llms-not-a-page', `/llms/${id}.txt lists ${u}, which is not a built page`);
    const unlisted = pages.map((p) => p.rel).filter((r) => prefixes.some((x) => r.startsWith(x) && r !== x) && !listed.has(r));
    for (const u of unlisted.slice(0, 10)) fail('llms-unlisted', `${u} is a built page absent from /llms/${id}.txt`);
    if (unlisted.length > 10) fail('llms-unlisted', `... and ${unlisted.length - 10} more absent from /llms/${id}.txt`);
  }
  for (const f of fs.readdirSync(LLMS_DIR).filter((x) => /-full(-\d+)?\.txt$/.test(x))) {
    const size = fs.statSync(path.join(LLMS_DIR, f)).size;
    if (size > 1_000_000) fail('llms-too-large', `/llms/${f} is ${size} bytes, over 1 MB: page it`);
  }
}
{
  const f = path.join(DIST, 'llms-full.txt');
  if (fs.existsSync(f) && fs.statSync(f).size > 500_000) fail('llms-too-large', `llms-full.txt is ${fs.statSync(f).size} bytes, over 500 KB`);
}

// ------------------------------------------------------------------ orphans
const orphans = pages.map((p) => p.rel).filter((r) => r !== '/' && !linkedTo.has(r));
if (orphans.length) {
  warn('orphan', `${orphans.length} pages are linked from no other page, e.g. ${orphans.slice(0, 6).join(', ')}`);
}

// ------------------------------------------------------------------ report
console.log(`pages              ${pages.length}`);
console.log(`json-ld blocks     ${jsonldBlocks}, all parsing: ${!failures.some((f) => f.check.startsWith('jsonld'))}`);
console.log(`distinct titles    ${titles.size}`);
console.log(`@id minted         ${mintedIds.size}, referenced ${referencedIds.length}, dangling ${unminted.length}`);
console.log(`downloads          ${advertised.size} advertised, ${parsedOk} present and readable`);
console.log(`in sitemap         ${pages.length - missingFromSitemap.length} of ${pages.length}`);
console.log(`llms section files ${llmsListed} page links checked`);
console.log('');

if (warnings.length) {
  console.log(`WARNINGS (${warnings.length}), not failures:`);
  const byCheck = {};
  for (const w of warnings) (byCheck[w.check] ??= []).push(w.detail);
  for (const [k, v] of Object.entries(byCheck)) {
    console.log(`  ${k} (${v.length})`);
    for (const d of v.slice(0, 4)) console.log(`     ${d}`);
    if (v.length > 4) console.log(`     and ${v.length - 4} more`);
  }
  console.log('');
}

if (failures.length) {
  console.log(`FAILURES (${failures.length}):`);
  const byCheck = {};
  for (const f of failures) (byCheck[f.check] ??= []).push(f.detail);
  for (const [k, v] of Object.entries(byCheck)) {
    console.log(`  ${k} (${v.length})`);
    for (const d of v.slice(0, 6)) console.log(`     ${d}`);
    if (v.length > 6) console.log(`     and ${v.length - 6} more`);
  }
  console.log('');
  console.log('FAIL: the site has defects no other gate looks for.');
  process.exit(1);
}
console.log('PASS: no broken page, no invalid structured data, no dangling identifier, no missing download.');
