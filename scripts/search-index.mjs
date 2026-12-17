#!/usr/bin/env node
/**
 * Build the site search index from the built pages.
 *
 * Runs after `astro build`. Every index.html in dist/ becomes one entry: its short name, its path,
 * a kind label, and the alternate names the page itself shows (the JSON-LD alternateName list,
 * the "Names in other languages" table and the Sanskrit synonym table). Reading the built pages
 * rather than the data files means a page cannot be searchable without existing, and a name
 * cannot be offered that the page it leads to does not print.
 *
 * Output, read by public/search/suggest.js:
 *   dist/search/pages.json     every page except practice listings and localities
 *   dist/search/clinics.json   practice listings and locality pages, fetched only once a reader
 *                              has typed three characters
 *
 * Format: {"v":1,"kinds":[label,...],"p":[[name, path, kind, [alt,...], context?], ...]}
 * where path has no leading or trailing slash and kind is an index into kinds.
 *
 *   node scripts/search-index.mjs           write the index
 *   node scripts/search-index.mjs --check   fail if the written index disagrees with dist/
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const OUT = path.join(DIST, 'search');
const CHECK = process.argv.includes('--check');

/** Size budget per file. The pages file is fetched on the first focus of the search box. */
const BUDGET = { 'pages.json': 1_500_000, 'clinics.json': 1_000_000 };

const KINDS = ['Herb', 'Formulation', 'Term', 'Text', 'Guide', 'Instrument', 'Clinic', 'Place', 'Research', 'Page'];
const K = Object.fromEntries(KINDS.map((k, i) => [k, i]));

/** Kind of a page from its first path segment. */
const SECTION_KIND = {
  herb: 'Herb',
  formulation: 'Formulation', afi: 'Formulation', crosswalk: 'Formulation',
  lexicon: 'Term', glossary: 'Term', concept: 'Term', reference: 'Term', 'icd-tm2': 'Term',
  dravyaguna: 'Term', family: 'Term', compounds: 'Term',
  text: 'Text', bhavaprakasha: 'Text', chronology: 'Text', nighantus: 'Text',
  practice: 'Guide', choosing: 'Guide', shirodhara: 'Guide', prakriti: 'Guide', 'label-check': 'Guide',
  device: 'Instrument',
  research: 'Research',
};

/** Pages that are not destinations: the search page itself. */
const SKIP = new Set(['search']);

const isStub = (html) => /^<!doctype html><title>Redirecting to: [^<]*<\/title><meta http-equiv="refresh"/i.test(html);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', ndash: '-', mdash: '-' };
const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
const clean = (s) => decode(String(s ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The same folding the client uses, here only to drop duplicate names. */
const fold = (s) => s.toLowerCase()
  .replace(/[ṛṝ]/g, 'ri').replace(/[ḷḹ]/g, 'li')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, '');

/** Split "a / b" and "a, b" lists into names, but never inside parentheses. */
function splitNames(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth += 1;
    else if (c === ')') depth = Math.max(0, depth - 1);
    if (!depth && (c === ',' || (c === '/' && s[i - 1] === ' '))) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

function pagesIn(dir) {
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'index.html') out.push(p);
    }
  })(dir);
  return out.sort();
}

function jsonld(html) {
  const blocks = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { blocks.push(JSON.parse(m[1])); } catch { /* site-audit reports bad blocks */ }
  }
  return blocks;
}

/** Every node in a JSON-LD tree. */
function nodes(v, out = []) {
  if (Array.isArray(v)) { v.forEach((x) => nodes(x, out)); return out; }
  if (!v || typeof v !== 'object') return out;
  out.push(v);
  for (const k of Object.keys(v)) nodes(v[k], out);
  return out;
}

const typeOf = (n) => [].concat(n['@type'] ?? []);
/** Nodes whose alternateName is not this page's subject. */
const FOREIGN = new Set(['WebSite', 'Organization', 'Person', 'ListItem', 'ItemList', 'BreadcrumbList', 'DataDownload', 'Dataset', 'DataCatalog', 'DefinedTermSet']);

function entryFor(file, html) {
  const rel = path.relative(DIST, path.dirname(file)).split(path.sep).join('/');
  const segs = rel ? rel.split('/') : [];
  if (SKIP.has(segs[0])) return null;
  // Later pages of a paged list (/research/d/2/) repeat the first page's name: the first page stands for them.
  // Letter and form lists of Browse A-Z, and the archived verification attempts, are not destinations.
  if ((segs[0] === 'browse' && segs.length > 1) || (segs[0] === 'verification' && segs.length > 1 && /attempt|rejected/i.test(html.slice(0, 3000)))) return null;
  if (segs[0] === 'research' && segs.length >= 3 && /^\d+$/.test(segs[segs.length - 1])) return null;
  const blocks = jsonld(html);
  const all = blocks.flatMap((b) => nodes(b));

  // Short name: the last breadcrumb, which every template sets to the page's own name.
  const crumbs = all.find((n) => typeOf(n).includes('BreadcrumbList'))?.itemListElement ?? [];
  const last = crumbs[crumbs.length - 1];
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const title = /<title>([\s\S]*?)<\/title>/i.exec(html);
  let name = clean(last?.name) || clean(h1?.[1]) || clean(title?.[1]).replace(/ · Age Ayurveda Nighantu$/, '');
  if (!segs.length) name = 'Age Ayurveda Nighantu (home)';
  if (!name) return null;

  // Kind
  let kind = SECTION_KIND[segs[0]] ?? 'Page';
  let ctx = '';
  if (segs[0] === 'practitioners') {
    const city = crumbs.find((c) => /\/practitioners\/(?!state\/)[^/]+\/$/.test(String(c.item ?? '')));
    if (segs.length === 4) { kind = 'Clinic'; ctx = [crumbs[crumbs.length - 2]?.name, city?.name].filter(Boolean).map(clean).filter((x, i, a) => a.indexOf(x) === i).join(', '); }
    else if (segs.length === 3 && segs[1] !== 'state') { kind = 'Place'; ctx = clean(city?.name); }
    else if (segs.length === 3 || (segs.length === 2 && !['about', 'submit'].includes(segs[1]))) kind = 'Place';
    else kind = 'Page';
  }
  // A chapter or varga name alone ("Śāka varga") says little in a list: show the work it belongs to.
  const parent = crumbs.length >= 3 ? clean(crumbs[crumbs.length - 2]?.name) : '';
  if (!ctx && (kind === 'Text' || kind === 'Research') && parent && !name.includes(parent)) ctx = parent;

  // Alternate names the page shows.
  const alts = [];
  // Only the node that describes this page: a hub's JSON-LD also lists the terms it links to.
  const self = `/${rel ? `${rel}/` : ''}`;
  const own = (n) => [n['@id'], n.url].some((u) => typeof u === 'string' && u.replace(/^https?:\/\/[^/]+/, '').split('#')[0] === self);
  for (const n of all) {
    if (typeOf(n).some((t) => FOREIGN.has(t)) || !own(n)) continue;
    for (const a of [].concat(n.alternateName ?? [])) alts.push(...splitNames(clean(a)));
  }
  // A chapter's own name ("Rasāyana Adhyāya") is its heading; the breadcrumb gives only its number.
  if (kind === 'Text' && h1) alts.push(clean(h1[1]));
  for (const m of html.matchAll(/<span class="nf"[^>]*>([\s\S]*?)<\/span>/g)) alts.push(clean(m[1]));
  for (const m of html.matchAll(/<span class="nf-iast"[^>]*>\s*\(([\s\S]*?)\)<\/span>/g)) alts.push(clean(m[1]));
  const py = /<section class="paryaya"[\s\S]*?<\/section>/.exec(html);
  if (py) {
    for (const m of py[0].matchAll(/<span lang="sa-Latn"[^>]*>([\s\S]*?)<\/span>/g)) alts.push(clean(m[1]));
    for (const m of py[0].matchAll(/<span class="py-plain"[^>]*>\s*\(([\s\S]*?)\)<\/span>/g)) alts.push(clean(m[1]));
  }
  const seen = new Set([fold(name)]);
  const kept = [];
  for (const raw of alts) {
    // Editorial notes in parentheses ("(related state)", "(syn. ...)") are not names: cut at the first "(".
    const a = raw.replace(/\s*\(.*$/, '').trim();
    // A description ("Compound: Piper longum + ...") is not a name either.
    if (/[:+]/.test(a)) continue;
    const f = fold(a);
    if (!f || a.length < 2 || a.length > 60 || seen.has(f)) continue;
    seen.add(f);
    kept.push(a);
  }
  const row = [name, rel, K[kind], kept];
  if (ctx) row.push(ctx);
  return { row, kind, parent };
}

if (!fs.existsSync(DIST)) {
  console.error('dist/ missing. Run `npx astro build` first.');
  process.exit(1);
}

const main = [];
const clinics = [];
const byKind = {};
const parents = new Map();
for (const file of pagesIn(DIST)) {
  const html = fs.readFileSync(file, 'utf8');
  if (isStub(html)) continue;
  const e = entryFor(file, html);
  if (!e) continue;
  byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
  if (e.parent && e.parent !== 'Nighantu') parents.set(e.row[1], e.parent);
  const local = e.kind === 'Clinic' || (e.kind === 'Place' && e.row.length > 4);
  (local ? clinics : main).push(e.row);
}

// Two pages with one name ("Laboratory and animal studies") are told apart by the page above them.
const count = new Map();
for (const r of main) count.set(r[0], (count.get(r[0]) ?? 0) + 1);
for (const r of main) if (count.get(r[0]) > 1 && r.length < 5 && parents.get(r[1])) r.push(parents.get(r[1]));

const files = {
  'pages.json': JSON.stringify({ v: 1, kinds: KINDS, p: main }),
  'clinics.json': JSON.stringify({ v: 1, kinds: KINDS, p: clinics }),
};

let bad = 0;
const problem = (msg) => { bad += 1; console.error(`  FAIL  ${msg}`); };

for (const [f, body] of Object.entries(files)) {
  const n = Buffer.byteLength(body);
  if (n > BUDGET[f]) problem(`${f} is ${n} bytes, over its ${BUDGET[f]} byte budget: split it`);
}

// Names a reader is known to search by, which must lead to the right page.
const must = [
  ['herb/lasuna', 'Garlic'],
  ['herb/ashwagandha', null],
];
for (const [p, alt] of must) {
  const r = main.find((x) => x[1] === p);
  if (!r) problem(`${p} is not in the index`);
  else if (alt && !r[3].some((a) => a.toLowerCase() === alt.toLowerCase())) problem(`${p} does not carry "${alt}"`);
}
for (const k of ['Herb', 'Formulation', 'Term', 'Text', 'Clinic']) if (!byKind[k]) problem(`no ${k} pages indexed`);

if (CHECK) {
  for (const [f, body] of Object.entries(files)) {
    const p = path.join(OUT, f);
    if (!fs.existsSync(p)) problem(`${p} missing: run node scripts/search-index.mjs`);
    else if (fs.readFileSync(p, 'utf8') !== body) problem(`${p} is out of date with dist/`);
  }
} else {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(OUT, f), body);
}

const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} KB`;
console.log(`search index  ${main.length} pages (${kb(files['pages.json'])}), ${clinics.length} listings (${kb(files['clinics.json'])})`);
console.log(`              ${Object.entries(byKind).map(([k, n]) => `${k} ${n}`).join(', ')}`);
if (bad) { console.error(`search index: ${bad} problem(s)`); process.exit(1); }
