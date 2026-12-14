#!/usr/bin/env node
/**
 * Stable per-page publication and modification dates.
 *
 * The layouts previously stamped `new Date()` at build time into the JSON-LD
 * `dateModified` and into the visible "Last reviewed" line. That meant every
 * rebuild told search engines all 752 pages had been revised that day, which is
 * false, is a known spam signal, and quietly undermines the credibility of a
 * reference work whose whole pitch is dated, sourced material. It also made the
 * built HTML unhashable, so IndexNow change detection could never work.
 *
 * This computes a content hash per page and only advances `modified` when the
 * content actually changes. The ledger is committed, so dates survive CI, clean
 * checkouts and rebuilds.
 *
 *   node scripts/stamp-dates.mjs                       # update the ledger from the sources
 *   node scripts/stamp-dates.mjs --check               # fail if it would change (CI guard)
 *   node scripts/stamp-dates.mjs --rendered            # after a build: also compare the built pages
 *   node scripts/stamp-dates.mjs --rendered --check    # fail if the built pages are not yet stamped
 *
 * TWO HASHES PER PAGE, because the sources are not the whole page.
 *
 * `hash` is computed from the page's sources, before the build, and needs nothing but the
 * checkout, so CI can verify it. `render` is computed from the built page (scripts/lib/
 * rendered-text.mjs: title, description and the text of <main>, without navigation, the cite card,
 * bylines and commercial modules). It exists because a change made in a template, a component or a
 * data file this script does not list reaches the reader without touching any source hashed here.
 * On 27 November the lexicon template gave all 277 lexicon pages a new title and opening; on
 * 26 November quick-answers.json added a short-answer block to 68 formulation pages. The source
 * hash saw neither, so the sitemap kept the October dates.
 *
 * The rendered pass runs only with --rendered, after `astro build`. A page whose rendered text
 * differs from its recorded `render` is dated today; a page with no recorded `render` adopts one
 * without any date change, because a missing baseline is not evidence of a change. Without
 * --rendered, `render` is carried forward untouched, so the CI check and the scheduled workflows,
 * which run before any build, behave exactly as before.
 *
 * The rendered text excludes the page's own dates, so stamping a date and rebuilding does not
 * read as a further change: a second --rendered run after the rebuild reports `revised 0`, and
 * --rendered --check asserts exactly that.
 */
import fs from 'node:fs';
import path from 'node:path';
import { walk, parseFrontmatter } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import { hash } from './lib/state.mjs';
import { renderedText, distFileFor } from './lib/rendered-text.mjs';

const LEDGER = path.join('src', 'data', 'page-dates.json');
const previousLedger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')) : {};
const CHECK = process.argv.includes('--check');
/** Adopt new hashes without advancing any date: only for a change to the hash DEFINITION. */
const REHASH = process.argv.includes('--rehash');
/** Also hash the built pages in dist/. Run after `astro build`; see the header. */
const RENDERED = process.argv.includes('--rendered');
const DIST = process.env.STAMP_DIST || 'dist';
const TODAY = (process.env.STAMP_DATE || new Date().toISOString()).slice(0, 10);

/**
 * A rendered pass against a stale build would date pages by an old reading of them, so refuse it.
 * The build must be newer than every input it renders. The ledger itself is excluded, because a
 * ledger write after the build changes only dates, which the rendered text does not contain.
 */
if (RENDERED) {
  const built = path.join(DIST, 'index.html');
  if (!fs.existsSync(built)) {
    console.error(`--rendered needs a build: ${built} not found. Run \`npx astro build\` first.`);
    process.exit(1);
  }
  const builtAt = fs.statSync(built).mtimeMs;
  const newest = (dir) => {
    let best = { t: 0, f: '' };
    if (!fs.existsSync(dir)) return best;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (p === LEDGER) continue;
      const cand = e.isDirectory() ? newest(p) : { t: fs.statSync(p).mtimeMs, f: p };
      if (cand.t > best.t) best = cand;
    }
    return best;
  };
  const inputs = [newest('src'), newest('content'), newest('guides'),
    { t: fs.existsSync('astro.config.mjs') ? fs.statSync('astro.config.mjs').mtimeMs : 0, f: 'astro.config.mjs' }];
  const stale = inputs.sort((a, b) => b.t - a.t)[0];
  if (stale.t > builtAt) {
    console.error(`--rendered: ${stale.f} is newer than the build in ${DIST}/. Rebuild before stamping.`);
    process.exit(1);
  }
}

/** The rendered-content hash of a ledger key's built page, or undefined when there is none. */
function renderHash(key) {
  if (!RENDERED) return undefined;
  const f = distFileFor(key, DIST);
  return f ? hash(renderedText(fs.readFileSync(f, 'utf8'))) : undefined;
}

const sources = [];
if (fs.existsSync('content')) {
  for (const rel of walk('content')) {
    const kind = rel.split(path.sep)[0];
    const slug = path.basename(rel, '.md');
    sources.push({ key: `${kind}/${slug}`, file: path.join('content', rel) });
  }
}
if (fs.existsSync('guides')) {
  for (const f of fs.readdirSync('guides').filter((x) => x.endsWith('.md'))) {
    sources.push({ key: `guide/${path.basename(f, '.md')}`, file: path.join('guides', f) });
  }
}

/**
 * DATA-BACKED PAGES, which had no ledger entry at all and therefore no sitemap lastmod.
 *
 * THE SAME BUG CLASS AS THE ONE DOCUMENTED ABOVE, one layer out. That comment records widening
 * the hash so the ledger could see changes arriving through src/data, after the sitemap spent
 * three weeks telling Google nothing had been modified. It fixed the hash for pages that have a
 * file in content/. It did not notice that some collections have no file in content/ at all.
 *
 * `sources` was built only from content/ and guides/, so every collection rendered straight from
 * a data file was invisible to it: 277 lexicon pages, 28 concept records, 40 family pages, 25
 * research tiers, 16 dravyaguna facets and 7 verification runs. 421 of 1,239 sitemap URLs shipped
 * with no <lastmod>.
 *
 * HOW THIS WAS FOUND, because it was not found by reading the code. Bing's webmaster API was
 * asked about 53 sampled URLs. Of the 35 that carry a lastmod, Bing holds 25. Of the 18 that do
 * not, Bing holds 2. That is 71% against 11%, Fisher exact p = 3.4e-05. The lexicon, the second
 * largest collection on the site, scored 0 of 11.
 *
 * ON CAUSATION, honestly: the two groups also differ in internal link depth, 7 inbound links
 * against 2 at the median, and 53 URLs cannot separate the two explanations. So this is not proof
 * that the missing lastmod caused the missing index entry. It does not need to be. A sitemap that
 * omits a documented crawl-scheduling signal for a third of its URLs is a defect on its own terms,
 * and it is the cheapest of the candidate fixes.
 *
 * The loop that acts on this sits below, after `stable` is defined.
 */

/**
 * A page's content is its markdown AND the data records that render into it.
 *
 * This used to hash the markdown body alone, which made the ledger blind to every change
 * that arrives through src/data. On 6 October a names table in up to fifteen languages
 * appeared on 271 monographs, dose and anupana on 62 formulations, and a 48-row ingredient
 * table on Chyawanprash. A reader sees all of that, and the ledger recorded no change, so the
 * sitemap kept telling Google nothing had been modified since 19 September while Google had
 * indexed nothing since 19 September.
 *
 * review.json is deliberately NOT in here. The practitioner credit is a byline, not a
 * revision of the page's content, and treating it as one would have bumped all 815 pages for
 * the addition of one line. That is the freshness-faking this script exists to prevent, and
 * the distinction between "the page now says more" and "the page now says who read it" is the
 * whole reason the two cases are separated.
 */
const DATA = Object.fromEntries(
  ['names', 'composition', 'citations', 'identity', 'brand-disclosure']
    .map((n) => [n, path.join('src', 'data', `${n}.json`)])
    .filter(([, p]) => fs.existsSync(p))
    .map(([n, p]) => [n, JSON.parse(fs.readFileSync(p, 'utf8'))]),
);

/** Stable stringify, so a key reordering in a data file is not read as a content change. */
const stable = (v) => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
};

function dataFor(key, slug) {
  const parts = [
    DATA.names?.pages?.[key],
    DATA.citations?.pages?.[key],
    DATA.composition?.records?.[slug],
    DATA.identity?.records?.[slug],
    /**
     * The manufacturer-disclosure table, which src/components/Disclosure.astro renders on 63
     * formulation pages from src/data/brand-disclosure.json.
     *
     * It is here for the reason the whole of dataFor exists: that section is visible page content
     * arriving through src/data rather than through the markdown body, so without it a re-survey
     * would change what 63 pages say about named companies while the ledger reported the pages
     * unmodified. The dates on those pages are a claim about when their content last changed, and
     * a claim nobody is checking is the one that goes wrong.
     *
     * SCOPED TO formulation/ BECAUSE THE SLUG IS NOT UNIQUE ACROSS COLLECTIONS. Matching on slug
     * alone also hit practice/brahma-rasayana, which shares a slug with a preparation and does not
     * render the section, since the component only renders for kind 'formulation'. That page would
     * then have had its revision date advanced by a survey it does not show. The condition here
     * has to mirror the component's, or the ledger dates a page for content it never displayed.
     */
    key.startsWith('formulation/')
      ? DATA['brand-disclosure']?.preparations?.find((p) => p.slug === slug)
      : undefined,
  ].filter((x) => x !== undefined);
  return parts.length ? stable(parts) : '';
}

const DATA_BACKED = [
  { kind: 'lexicon', file: path.join('src', 'data', 'lexicon.json') },
  { kind: 'concept', file: path.join('src', 'data', 'concepts.json') },
];
for (const { kind, file } of DATA_BACKED) {
  if (!fs.existsSync(file)) continue;
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const rec of doc.records ?? []) {
    if (!rec?.slug) continue;
    /**
     * `since` is the record's OWN date, not today's.
     *
     * These 305 pages have been live for days. A first ledger run would otherwise stamp them
     * published and modified today, which is a freshness claim about pages that did not change,
     * and this script's entire purpose is to not make that claim. The lexicon records carry
     * verifiedOn, 137 on 7 October and 137 on 8 October, and the file carries updatedAt as the
     * fallback for the three that have neither.
     *
     * The whole record is the page's content, so the whole record is what gets hashed. A file
     * mtime would move on every rebuild, which is the same fault from the other direction.
     */
    const since = String(rec.verifiedOn ?? doc.updatedAt ?? TODAY).slice(0, 10);
    sources.push({ key: `${kind}/${rec.slug}`, text: stable(rec), since });
  }
}

/**
 * PAGES BUILT FROM DATA RECORDS (src/data/gen/*.json): formulary-entry and classical-recipe pages at
 * /formulation/<slug>/ and plant pages at /herb/<slug>/.
 * Same rule as the chapter pages below: each key is hashed on its own record and dated from the
 * record's checkedOn, never from git, and only records marked publish have a page.
 */
const GEN_RECORDS = [
  { kind: 'formulation', file: path.join('src', 'data', 'gen', 'formulations-afi.json') },
  { kind: 'formulation', file: path.join('src', 'data', 'gen', 'formulations-classical.json') },
  { kind: 'herb', file: path.join('src', 'data', 'gen', 'herbs-gen.json') },
];
for (const { kind, file } of GEN_RECORDS) {
  if (!fs.existsSync(file)) continue;
  for (const rec of JSON.parse(fs.readFileSync(file, 'utf8'))) {
    if (rec?.status !== 'publish' || !rec.slug) continue;
    sources.push({ key: `${kind}/${rec.slug}`, text: stable(rec), since: String(rec.checkedOn ?? TODAY).slice(0, 10) });
  }
}

/**
 * THE CLASSICAL-TEXT HUBS AND THEIR VARGA PAGES, rendered from src/data/texts/*.json through
 * src/lib/texts.ts with no file in content/, so /text/raja-nighantu/, /text/madanapala-nighantu/,
 * /text/charaka-samhita/ and every varga page under them shipped with no ledger entry and no
 * sitemap lastmod. The same gap the lexicon had, for the same reason.
 *
 * The slugs and their data files are read from the TEXTS map in src/lib/texts.ts, so there is one
 * list and a new hub is not silently missed. A hub is hashed on its whole data record; a varga page
 * on its own varga record plus the title of the text, which is what it renders. Varga pages exist
 * only for the nighantu hubs and only for vargas not marked `page: false`, mirroring
 * src/pages/text/[slug]/[varga].astro. `since` is the date git last saw the data file change, not
 * today, for the reason given in the lexicon note above.
 */
/** Ledger keys of the data-built text pages, kept out of the /text/ collection index below. */
const DATA_TEXT_KEYS = new Set();
const TEXTS_TS = path.join('src', 'lib', 'texts.ts');
/**
 * GENERATED CHAPTER PAGES, /text/<slug>/<sthana>/<n>/, one per published record of a chapter file
 * (src/data/texts/*-chapters.json, keyed by the file's `text` slug; the same filter as src/pages/text/[slug]/[sthana]/[chapter].astro).
 * Each is hashed on its own record and dated from the record's checkedOn, never from git: a first run
 * over hundreds of new keys would otherwise spawn one `git log` per key, and git's date is the date
 * of the commit, not of the reading of the source.
 */
const CHAPTERS = {};
for (const f of fs.existsSync(path.join('src', 'data', 'texts')) ? fs.readdirSync(path.join('src', 'data', 'texts')) : []) {
  const m = /^([a-z0-9-]+)-chapters\.json$/.exec(f);
  if (!m) continue;
  const doc = JSON.parse(fs.readFileSync(path.join('src', 'data', 'texts', f), 'utf8'));
  CHAPTERS[doc.text ?? m[1]] = (doc.chapters ?? []).filter((c) => c.status === 'publish');
}
if (fs.existsSync(TEXTS_TS)) {
  const ts = fs.readFileSync(TEXTS_TS, 'utf8');
  const fileOf = Object.fromEntries([...ts.matchAll(/^import\s+(\w+)\s+from\s+'\.\.\/data\/texts\/([\w-]+\.json)';/gm)]
    .map((m) => [m[1], path.join('src', 'data', 'texts', m[2])]));
  const mapSrc = /export const TEXTS[^=]*=\s*\{([\s\S]*?)\n\};/.exec(ts)?.[1] ?? '';
  for (const m of mapSrc.matchAll(/'([a-z0-9-]+)':\s*\{\s*kind:\s*'(\w+)',\s*data:\s*(\w+)\s*\}/g)) {
    const [, slug, kind, ref] = m;
    const file = fileOf[ref];
    if (!file || !fs.existsSync(file)) continue;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const since = gitDate(file) ?? TODAY;
    const chapters = CHAPTERS[slug] ?? [];
    // A samhita hub links its chapter pages, so the list of published chapters is part of what it renders.
    const hubText = chapters.length ? stable({ data, chapters: chapters.map((c) => c.key) }) : stable(data);
    sources.push({ key: `text/${slug}`, text: hubText, since });
    DATA_TEXT_KEYS.add(`text/${slug}`);
    for (const c of chapters) {
      const key = `text/${slug}/${c.key}`;
      sources.push({ key, text: stable(c), since: c.checkedOn });
      DATA_TEXT_KEYS.add(key);
    }
    if (kind !== 'nighantu') continue;
    for (const v of data.vargas ?? []) {
      if (!v?.slug || v.page === false) continue;
      const key = `text/${slug}/${v.slug}`;
      sources.push({ key, text: stable({ title: data.title, varga: v }), since });
      DATA_TEXT_KEYS.add(key);
    }
  }
}
/**
 * Chapter pages of a text whose hub is a Markdown page in content/text/ (the Ashtanga Hridaya): the
 * loop above only sees the data-built hubs, so these keys are added here, dated the same way. The
 * hub itself is a file source; the main loop adds its published chapter keys to its hash, because
 * the hub lists and links them.
 */
const HUB_SLUGS = new Set(DATA_TEXT_KEYS.size ? [...DATA_TEXT_KEYS].filter((k) => k.split('/').length === 2).map((k) => k.slice(5)) : []);
for (const [slug, chapters] of Object.entries(CHAPTERS)) {
  if (HUB_SLUGS.has(slug)) continue;
  for (const c of chapters) {
    const key = `text/${slug}/${c.key}`;
    sources.push({ key, text: stable(c), since: c.checkedOn });
    DATA_TEXT_KEYS.add(key);
  }
}

/**
 * THE PRACTITIONER DIRECTORY, rendered from src/data/practitioners.json with no file per page, so
 * 2,805 of its URLs shipped with no lastmod: every listing, locality, city and state page.
 *
 * Each page is keyed by its URL path and hashed on exactly the records it renders, so a listing is
 * revised when its own record changes and a city page when any practice in it does. `since` is the
 * newest checkedOn among those records, the date the details on the page were last read at source.
 *
 * The paths must match src/lib/practitioners.ts (slug, cityOf, localityOf, stateOf), including the
 * city-state suffix for a city name used in two states. A key that matches no URL is written and
 * never read, which is the failure the ROOT PAGES note below warns about.
 */
/** State hub key -> the city keys it lists, dated after the main loop like the collection indexes. */
const PRACTITIONER_HUBS = new Map();
const PAGES_DIR_P = path.join('src', 'pages', 'practitioners');
const PRACTITIONERS = path.join('src', 'data', 'practitioners.json');
if (fs.existsSync(PRACTITIONERS)) {
  const recs = JSON.parse(fs.readFileSync(PRACTITIONERS, 'utf8')).practices ?? [];
  const pslug = (x) => String(x).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const statesOf = new Map();
  for (const p of recs) {
    const c = pslug(p.address.city);
    if (!statesOf.has(c)) statesOf.set(c, new Set());
    if (p.address.state) statesOf.get(c).add(p.address.state);
  }
  const shared = (p) => (statesOf.get(pslug(p.address.city))?.size ?? 0) > 1 && !!p.address.state;
  const cityOf = (p) => (shared(p) ? pslug(`${p.address.city} ${p.address.state}`) : pslug(p.address.city));
  // A record's state, else the city's entry in CITY_STATE, read from the TS module so there is one map.
  const ts = fs.readFileSync(path.join('src', 'lib', 'practitioners.ts'), 'utf8');
  const mapSrc = /const CITY_STATE[^=]*=\s*\{([\s\S]*?)\n\};/.exec(ts)?.[1] ?? '';
  const CITY_STATE = Object.fromEntries([...mapSrc.matchAll(/'?([a-z0-9-]+)'?:\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
  const stateOf = (p) => p.address.state ?? CITY_STATE[cityOf(p)] ?? '';
  const groups = new Map();
  const add = (key, p) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(p); };
  for (const p of recs) {
    const c = cityOf(p);
    add(`practitioners/${c}/${pslug(p.address.locality)}/${p.id}`, p);
    add(`practitioners/${c}/${pslug(p.address.locality)}`, p);
    add(`practitioners/${c}`, p);
  }
  for (const [key, ps] of groups) {
    const since = ps.map((p) => p.checkedOn).sort().at(-1);
    sources.push({ key, text: stable(ps.map(({ geo, ...rest }) => rest)), since });
  }
  // A city sits under the state of its first record in display order, as states() in the TS module has it.
  const byCity = new Map();
  for (const p of recs) { const c = cityOf(p); if (!byCity.has(c)) byCity.set(c, []); byCity.get(c).push(p); }
  for (const [c, ps] of byCity) {
    const first = [...ps].sort((a, b) => a.address.locality.localeCompare(b.address.locality) || a.practiceName.localeCompare(b.practiceName))[0];
    const st = stateOf(first);
    if (!st) continue;
    const k = `practitioners/state/${pslug(st)}`;
    if (!PRACTITIONER_HUBS.has(k)) PRACTITIONER_HUBS.set(k, []);
    PRACTITIONER_HUBS.get(k).push(`practitioners/${c}`);
  }
  for (const sub of ['about', 'submit']) {
    const file = path.join(PAGES_DIR_P, `${sub}.astro`);
    if (fs.existsSync(file)) sources.push({ key: `practitioners/${sub}`, file, astro: true, since: gitDate(file) ?? TODAY });
  }
}

/**
 * ROOT PAGES, which are .astro files and were also absent from the ledger.
 *
 * /datasets/, /manufacturers/, /corrections/, /crosswalk/ and the collection indexes are real
 * pages making real claims, and they shipped with no lastmod for the same reason the lexicon did:
 * `sources` only ever looked in content/ and guides/.
 *
 * A KNOWN LIMITATION, stated rather than hidden: hashing the .astro source catches a change to the
 * page's own markup and prose, and does NOT catch a change that arrives purely through the data it
 * renders. /datasets/ is the clearest case. That is the same blindness the comment above describes
 * fixing for monographs via dataFor, and it is not fixed here, because each of these pages pulls
 * from different data and wiring them individually is a larger job than this one. The failure mode
 * is a missed revision date, not a false one, which is the safe direction.
 *
 * THE KEY SHAPE IS NOT FREE. astro.config.mjs looks the ledger up by the URL path with its
 * slashes stripped, so /datasets/ is the key `datasets` and the home page is the empty string. A
 * key of `page/datasets` would be written, committed, and never read by anything. Checked against
 * the serialize() function rather than assumed.
 */

/**
 * The first date for a page the ledger has never seen, from git rather than from today.
 *
 * These pages are weeks old and stamping them as published today would be exactly the freshness
 * claim this script exists to refuse. git knows when the file last changed.
 *
 * It is consulted ONLY for a page with no ledger entry, and the ledger is committed, so a shallow
 * CI checkout never reaches this: by then every entry exists. The fallback is still TODAY, because
 * a missing date must not crash a build.
 */
function gitDate(file) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', file], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : null;
  } catch {
    return null;
  }
}

/**
 * Root pages, found on disk rather than listed by hand so a new one is not silently missed.
 *
 * src/pages/about.astro serves /about/ and src/pages/herb/index.astro serves /herb/. Skipped:
 * dynamic routes, which are the per-record pages already covered above, and the endpoint files
 * (.md.ts, .txt.ts, .xml.ts) which are alternate representations rather than pages.
 */
const PAGES_DIR = path.join('src', 'pages');
const rootPages = [];
if (fs.existsSync(PAGES_DIR)) {
  for (const e of fs.readdirSync(PAGES_DIR, { withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith('.astro') && !e.name.includes('[')) {
      const name = path.basename(e.name, '.astro');
      rootPages.push({ key: name === 'index' ? '' : name, file: path.join(PAGES_DIR, e.name) });
    } else if (e.isDirectory() && !e.name.startsWith('[')) {
      const idx = path.join(PAGES_DIR, e.name, 'index.astro');
      if (fs.existsSync(idx)) rootPages.push({ key: e.name, file: idx });
    }
  }
}
/**
 * Root pages that render a data file, hashed on that file as well as their markup, so a new row in
 * the chronology or a new card on the nighantu index revises the page. This is the KNOWN LIMITATION
 * stated above, fixed for these two because their whole content is the data file.
 */
const ROOT_DATA = {
  chronology: [path.join('src', 'data', 'texts', 'chronology.json'), TEXTS_TS],
  nighantus: [path.join('src', 'data', 'texts', 'nighantus.json')],
};
const rootData = (key) => (ROOT_DATA[key] ?? []).filter((f) => fs.existsSync(f))
  .map((f) => fs.readFileSync(f, 'utf8').trim()).join(' ');
for (const { key, file } of rootPages) {
  const extra = rootData(key);
  if (previousLedger[key]) {
    sources.push({ key, file, astro: true, extra });
  } else {
    sources.push({ key, file, astro: true, extra, since: gitDate(file) ?? TODAY });
  }
}

/**
 * The one-time migration, and why it is not a mass bump.
 *
 * Widening the hash changes every page's hash at once, so a plain run would mark all 815 as
 * revised today, which is precisely the false signal being avoided. Instead, --migrate
 * records the new hashes and advances `modified` ONLY for the pages that demonstrably gained
 * content in the three commits of 6 October: the 271 with a names entry, the 62 with a dose
 * or anupana, and Chyawanprash. Every other page keeps the date it already had.
 */
const MIGRATE = process.argv.includes('--migrate');
const genuinelyChangedToday = new Set();
if (MIGRATE) {
  for (const k of Object.keys(DATA.names?.pages ?? {})) genuinelyChangedToday.add(k);
  for (const [slug, rec] of Object.entries(DATA.composition?.records ?? {})) {
    if (rec.dose || rec.anupana || rec.counts) genuinelyChangedToday.add(`formulation/${slug}`);
  }
}

/** Frontmatter keys rendered by the choosing, practice and guide templates (see the main loop). */
const AUTHORED = ['seoTitle', 'description', 'faq', 'grounding', 'ownMeasurement', 'products',
  'cautions', 'classicalSource', 'citationNote', 'citationVerified', 'dravyas', 'level'];

/**
 * The raw frontmatter lines of the given top-level keys, each with the indented or list lines that
 * belong to it, in file order. Trailing spaces are dropped so whitespace alone is not a revision.
 */
function rawFields(raw, keys) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
  if (!m) return '';
  const want = new Set(keys);
  const out = [];
  let on = false;
  for (const line of m[1].split(/\r?\n/)) {
    const top = /^([A-Za-z_][A-Za-z0-9_]*):/.exec(line);
    if (top) on = want.has(top[1]);
    if (on) out.push(line.trimEnd());
  }
  return out.join('\n');
}

const previous = previousLedger;
const next = {};
let added = 0;
let revised = 0;
let rehashed = 0;
/** Revised because the built page changed while every hashed source stayed the same. */
let renderOnly = 0;
/** Pages that adopted a first rendered baseline, with no date change. */
let baselined = 0;

for (const { key, file, text, since, astro, extra: astroData } of sources) {
  const slug = key.slice(key.indexOf('/') + 1);
  let h;
  if (file && astro) {
    // An .astro file's "frontmatter" is JS, not YAML, so parseFrontmatter does not apply.
    const markup = fs.readFileSync(file, 'utf8').trim();
    h = hash(astroData ? `${markup} ${astroData}` : markup);
  } else if (file) {
    const raw = fs.readFileSync(file, 'utf8');
    // Hash the body and the meaningful frontmatter, not the whole file, so a
    // formatting-only reserialisation of frontmatter does not read as a revision.
    const { data, body } = parseFrontmatter(raw);
    /**
     * EVERY FRONTMATTER FIELD THAT RENDERS, not just title and answer.
     *
     * THIS IS THE THIRD TIME THIS LEDGER HAS BEEN BLIND TO A REAL CHANGE, and the comment above
     * records the first two. It once hashed the markdown body alone and missed everything arriving
     * through src/data. It was widened to cover those, and still covered only `title` and `answer`
     * out of the frontmatter.
     *
     * So a backfill of 189 `family` fields reported "revised 0". That field renders as
     * `botanicalFamily` in [slug].jsonld.ts, as the `Family` row of the markdown twin, and through
     * answer.mjs into the answer block itself. The pages had changed on all three surfaces and the
     * sitemap would have gone on telling Google they had not, which is precisely the failure that
     * left the index frozen for three weeks in September.
     *
     * The list is DERIVED FROM THE RENDER TARGETS rather than chosen: these are the fields
     * [slug].md.ts and [slug].jsonld.ts actually read. `tags`, `aliases`, `words` and `srcRel` are
     * left out because nothing renders them as prose, and `review.json` stays out for the reason
     * given above: a byline is not a revision.
     */
    const RENDERED = ['title', 'answer', 'botanical', 'family', 'sanskrit', 'ayurvedicCategory', 'whoStatus', 'partsUsed', 'sources'];
    const front = RENDERED.map((k) => `${k}=${stable(data[k] ?? '')}`).join(' ');
    /**
     * THE HAND-AUTHORED PAGES' OWN FIELDS: the choosing, practice and guide templates also render
     * the page title override, the description, the question list (also as FAQPage JSON-LD), the
     * grounding notes and, on practice pages, the cautions, dravyas and classical source.
     *
     * None of those was in the list above, and two of them could not have been: parseFrontmatter
     * reads one line per key, so a YAML list such as `faq:` comes back as an empty string. A new
     * question added to /choosing/citing-the-classical-texts/ on 8 December, and four added to
     * other choosing pages on 4 and 7 December, left the hash unchanged and the date unmoved.
     *
     * So these fields are hashed from their raw frontmatter lines, nested lines included. The
     * segment is appended only when a page has at least one of them, so the hash of every other
     * page is unchanged by this definition.
     */
    const extra = rawFields(raw, AUTHORED);
    // A Markdown text hub that lists chapter pages (see the chapter note above) also hashes their keys.
    const listed = key.startsWith('text/') ? CHAPTERS[slug] : null;
    const chapterKeys = listed?.length ? ` chapters=${listed.map((c) => c.key).join(',')}` : '';
    h = hash(`${front} ${body.trim()} ${dataFor(key, slug)}${extra ? ` ${extra}` : ''}${chapterKeys}`);
  } else {
    // A data-backed page: its record IS its content, already stably stringified. dataFor is still
    // consulted so a citation added to one of these pages counts as a revision, exactly as it does
    // for a file-backed page.
    h = hash(`${text} ${dataFor(key, slug)}`);
  }

  const prev = previous[key];
  /**
   * The built page's hash, when this is a --rendered run, else whatever was recorded before.
   * `renderMoved` is true only when there is a recorded baseline AND the built page differs from
   * it. A page with no baseline adopts one silently: absence of a record is not a revision.
   */
  const r = renderHash(key);
  const render = r ?? prev?.render;
  const renderMoved = Boolean(r && prev?.render && prev.render !== r);
  if (r && !prev?.render && prev) baselined += 1;
  const withRender = (entry) => (render ? { ...entry, render } : entry);
  if (!prev) {
    // `since` carries a data-backed page's own date so a first run does not claim it is new.
    const first = since ?? TODAY;
    next[key] = withRender({ hash: h, published: first, modified: first });
    added += 1;
  } else if (MIGRATE) {
    // Record the wider hash, but only date the pages that actually gained content today.
    const changed = genuinelyChangedToday.has(key);
    next[key] = withRender({
      hash: h,
      published: prev.published ?? TODAY,
      modified: changed ? TODAY : prev.modified,
    });
    if (changed) revised += 1;
  } else if ((prev.hash !== h || renderMoved) && REHASH) {
    /**
     * A CHANGE TO THE HASH DEFINITION IS NOT A CHANGE TO THE PAGES.
     *
     * Widening what goes into the hash makes every hash differ, so every page looks revised. On 11
     * October widening it to cover the rendered frontmatter fields reported "revised 819" when 189
     * pages had actually changed. Writing that would have told search engines 819 pages were
     * revised in one day, which is false, is a known spam signal, and is the exact behaviour the
     * header of this file says it exists to prevent. The ledger would have been faking freshness in
     * the name of reporting it.
     *
     * So `--rehash` adopts the new hashes and leaves every date alone. The procedure is: revert the
     * real content change, run --rehash to re-baseline against the new definition, re-apply the
     * change, then run normally so only the pages that genuinely moved are stamped.
     */
    next[key] = withRender({ hash: h, published: prev.published ?? TODAY, modified: prev.modified });
    rehashed += 1;
  } else if (prev.hash !== h || renderMoved) {
    next[key] = withRender({ hash: h, published: prev.published ?? TODAY, modified: TODAY });
    revised += 1;
    if (prev.hash === h) renderOnly += 1;
  } else {
    next[key] = withRender(prev);
  }
}

/**
 * COLLECTION INDEX PAGES, which are generated by src/pages/[kind]/ and so have no file of their own.
 *
 * /herb/, /formulation/, /device/, /reference/ and /text/ list their collection. A listing page's
 * honest modification date is the newest date among the things it lists: the page genuinely changes
 * when a member is added or revised, because the list it renders changes.
 *
 * This runs AFTER the main loop because it reads the dates that loop just computed.
 *
 * The four remaining collections without a lastmod are left alone deliberately: /family/<x>,
 * /dravyaguna/<facet>, /research/<tier> and /verification/<run> are facets over the herb corpus
 * and over run data, so the same rule would give all 40 family pages one shared date that moves
 * whenever any of 505 herbs changes. That is a freshness signal with no information in it, and
 * this script exists to refuse exactly that. 88 URLs therefore still ship with no lastmod, which
 * is the honest state rather than a padded one.
 */
const INDEXED_KINDS = ['herb', 'formulation', 'device', 'reference', 'text'];
for (const kind of INDEXED_KINDS) {
  // The data-built text hubs and varga pages are not listed by src/pages/[kind]/index.astro.
  const members = Object.entries(next).filter(([k]) => k.startsWith(`${kind}/`) && !DATA_TEXT_KEYS.has(k));
  if (!members.length) continue;
  const newest = members.map(([, v]) => v.modified).sort().at(-1);
  const oldest = members.map(([, v]) => v.published).sort()[0];
  const prev = previous[kind];
  next[kind] = {
    // The hash is of the member set and their dates, so the index is revised when the list is.
    hash: hash(members.map(([k, v]) => `${k}:${v.hash}`).join('|')),
    published: prev?.published ?? oldest,
    modified: newest,
  };
  if (!prev) added += 1;
  else if (prev.modified !== newest) revised += 1;
}

/**
 * DIRECTORY HUBS, dated by the rule above: a state page is revised when a city it lists is, and the
 * directory front door when anything in the directory is. The front door is an .astro root page whose
 * own hash only sees its markup, so its date is the newer of that and its newest member.
 */
for (const [key, members] of PRACTITIONER_HUBS) {
  const rows = members.filter((k) => next[k]).map((k) => [k, next[k]]);
  if (!rows.length) continue;
  const newest = rows.map(([, v]) => v.modified).sort().at(-1);
  const prev = previous[key];
  next[key] = {
    hash: hash(rows.map(([k, v]) => `${k}:${v.hash}`).join('|')),
    published: prev?.published ?? rows.map(([, v]) => v.published).sort()[0],
    modified: newest,
  };
  if (!prev) added += 1;
  else if (prev.modified !== newest) revised += 1;
}
if (next.practitioners) {
  const newest = Object.entries(next).filter(([k]) => k.startsWith('practitioners/')).map(([, v]) => v.modified).sort().at(-1);
  if (newest && newest > next.practitioners.modified) next.practitioners = { ...next.practitioners, modified: newest };
}

/**
 * THE LEXICON INDEX lists every lexicon record, so it is revised when a record is, by the
 * collection-index rule above. It is an .astro root page whose own hash sees only its markup, so its
 * date is the newer of that and its newest member, as for the directory front door.
 */
if (next.lexicon) {
  const newest = Object.entries(next).filter(([k]) => k.startsWith('lexicon/')).map(([, v]) => v.modified).sort().at(-1);
  if (newest && newest > next.lexicon.modified) next.lexicon = { ...next.lexicon, modified: newest };
}

const removed = Object.keys(previous).filter((k) => !(k in next));
const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)));
const serialised = JSON.stringify(sorted, null, 2) + '\n';
const current = fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, 'utf8') : '';

console.log(`pages ${sources.length}  new ${added}  revised ${revised}  removed ${removed.length}${rehashed ? `  rehashed ${rehashed} (dates untouched)` : ''}`);
if (RENDERED) {
  const missing = sources.filter(({ key }) => !distFileFor(key, DIST)).length;
  console.log(`rendered: ${renderOnly} revised by the built page alone, ${baselined} first baselines (dates untouched)${missing ? `, ${missing} with no built page` : ''}`);
}

if (CHECK) {
  if (serialised !== current) {
    console.error(RENDERED
      ? 'The date ledger does not match the built pages. Run `node scripts/stamp-dates.mjs --rendered`, rebuild, and commit the ledger.'
      : 'The date ledger is stale. Run `node scripts/stamp-dates.mjs` and commit the result.');
    process.exit(1);
  }
  console.log('ledger is current');
  process.exit(0);
}

fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
fs.writeFileSync(LEDGER, serialised);
if (serialised !== current) console.log(`wrote ${LEDGER}`);
