#!/usr/bin/env node
/**
 * Generated pages carry their facts.
 *
 * Runs before the build. Every page that is built from a data record (src/data/gen/*.json) must
 * reach its section's minimum of sourced facts or stay on hold, and every fact must name a source
 * the record declares. Sites that are reference works in their own right (their text is their
 * authors', under their own licences) may be linked to, but are never accepted as the source of a
 * fact: a record citing one of them fails here.
 *
 * Formulation records are also checked against the hand-written pages, including the prepared
 * formulations that live under /herb/: a record that repeats one of them by name or by formulary
 * entry fails, so one preparation never gets two pages.
 *
 * Herb records are also checked against the hand-written pages, at the level of species and synonyms,
 * so that a plant the site already has does not get a second page.
 *
 * It also checks the two link tables that change existing pages, src/data/cso-cites.json (verse
 * links to Charaka Samhita Online) and src/data/codes-crosswalk.json (official terminology codes on
 * lexicon pages): every code row carries a code, an official term, a release and an official URL.
 *
 * Batch size. With --diff <ref> it counts the records and link-table entries that differ from <ref>
 * and fails over --max (default 150), so a change set larger than one review cannot slip through:
 *
 *   node scripts/gen-gate.mjs                     schema, sources, wording
 *   node scripts/gen-gate.mjs --diff origin/main  the same, plus the batch count against main
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const DIFF = opt('--diff', null);
const MAX = Number(opt('--max', 150));

const GEN_DIR = path.join('src', 'data', 'gen');
const CSO = path.join('src', 'data', 'cso-cites.json');
const CODES = path.join('src', 'data', 'codes-crosswalk.json');

/** Hosts whose pages may be linked to but never cited as the source of a fact. */
const LINK_ONLY_HOSTS = [
  'ayurwiki.org', 'wisdomlib.org', 'askayurveda.com', 'easyayurveda.com', 'ayurmedinfo.com',
  'cb.imsc.res.in', 'frlht.org', 'envis.frlht.org', 'ncbs.res.in', 'carakasamhitaonline.com',
];
/** Official publishers a terminology code may point at. */
const CODE_HOSTS = ['who.int', 'icd.who.int', 'namaste.ayush.gov.in'];

/** The same house rules audit.mjs applies to pages, applied to the strings a record will print. */
const WORDING = [
  [/—/, 'em dash'],
  [/\b(cures?|cured|treats?|heals?|remedy for)\b/i, 'therapeutic claim'],
];

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };
const onHost = (u, list) => { const h = hostOf(u); return !!h && list.some((d) => h === d || h.endsWith(`.${d}`)); };

const failures = [];
const fail = (where, msg) => failures.push(`${where}: ${msg}`);

const MIN_FACTS = { herb: 3, formulation: 3, chapter: 2 };
const sectionOf = (file) => (/herb/.test(file) ? 'herb' : /formulation/.test(file) ? 'formulation' : /chapter/.test(file) ? 'chapter' : null);

function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

function checkWording(where, value) {
  for (const s of strings(value)) {
    for (const [re, label] of WORDING) if (re.test(s)) fail(where, `${label} in "${s.slice(0, 60)}"`);
  }
}

// ------------------------------------------------------------------ generated records
const genFiles = fs.existsSync(GEN_DIR) ? fs.readdirSync(GEN_DIR).filter((f) => f.endsWith('.json')).sort() : [];
let records = 0;
let published = 0;
for (const f of genFiles) {
  const rel = path.join(GEN_DIR, f);
  let arr;
  try { arr = JSON.parse(fs.readFileSync(rel, 'utf8')); } catch (e) { fail(rel, `does not parse: ${e.message}`); continue; }
  if (!Array.isArray(arr)) { fail(rel, 'must be a JSON array of records'); continue; }
  const ids = new Set();
  const slugs = new Set();
  for (const r of arr) {
    records += 1;
    const where = `${rel} ${r?.id ?? '(no id)'}`;
    if (!r || typeof r !== 'object') { fail(rel, 'a record is not an object'); continue; }
    for (const k of ['id', 'slug', 'title', 'status']) if (typeof r[k] !== 'string' || !r[k]) fail(where, `missing ${k}`);
    if (!['publish', 'hold'].includes(r.status)) fail(where, `status must be publish or hold, not ${r.status}`);
    if (ids.has(r.id)) fail(where, 'duplicate id'); ids.add(r.id);
    if (slugs.has(r.slug)) fail(where, 'duplicate slug'); slugs.add(r.slug);
    const sources = r.sources && typeof r.sources === 'object' ? r.sources : {};
    for (const [key, s] of Object.entries(sources)) {
      if (s?.url && onHost(s.url, LINK_ONLY_HOSTS)) fail(where, `source ${key} is ${hostOf(s.url)}, which may be linked to but not cited for a fact`);
    }
    const facts = Array.isArray(r.facts) ? r.facts : [];
    for (const fact of facts) {
      if (!fact?.src || !sources[fact.src]) fail(where, `fact ${fact?.field ?? '?'} names no declared source`);
      if (!fact?.loc) fail(where, `fact ${fact?.field ?? '?'} has no locator`);
    }
    checkWording(where, { title: r.title, facts: facts.map((x) => x.value) });
    if (r.status === 'publish') {
      published += 1;
      const min = MIN_FACTS[sectionOf(f)] ?? 1;
      if (facts.length < min) fail(where, `publishes with ${facts.length} sourced fact(s), the minimum for its section is ${min}`);
    }
  }
}

// ------------------------------------------------------------------ formulation duplicates
// A formulary entry may already have a hand-written page, either under /formulation/ or under
// /herb/, where the bhasma, pishti, lauha, parpati and rasa preparations live. A slug check alone
// misses those (Dhatri Lauha against /herb/dhatri-loha/), so a published formulation record fails
// here when (a) its title, slug or an alternative name has the same consonant skeleton as the
// title, slug or an alias of any herb or formulation page, or (b) a formulation-kind page already
// cites the same formulary part and entry.
const MD_DIRS = [path.join('content', 'formulation'), path.join('content', 'herb')];
/** Herb-section subcategories that hold prepared formulations rather than single substances. */
const PREP_SUBCATS = new Set(['Mineral-Metal-Preparations', 'Rasa-Shastra-Alchemical-Preparations']);
const AFI_CITE = /(?:Formulary of India|AFI)[^\n]{0,60}?Part[- ]?(III|II|I|3|2|1)\b[^\n]{0,40}?(?:entry|no\.|number)?\s*(\d{1,2})\s*[:.]\s*(\d{1,3})/g;
const ROMAN = { 1: 'I', 2: 'II', 3: 'III', I: 'I', II: 'II', III: 'III' };
/** Spelling-blind key: no diacritics, vowels or h, w as v (Lauha = Loha, Pisti = Pishti). */
const skeleton = (s) => String(s ?? '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase()
  .replace(/w/g, 'v').replace(/[^a-z]/g, '').replace(/[aeiouh]/g, '');
const frontValue = (text, key) => {
  const m = new RegExp(`^${key}:\\s*(.*)$`, 'm').exec(text);
  return m ? m[1].trim() : '';
};
const unquote = (v) => v.replace(/^"(.*)"$/, '$1');
let formulationDupChecks = 0;
{
  const names = new Map(); // skeleton -> page URL
  const entries = new Map(); // "I 18:1" -> page URL
  for (const dir of MD_DIRS) {
    if (!fs.existsSync(dir)) continue;
    const section = path.basename(dir);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      const slug = unquote(frontValue(text, 'slug')) || f.replace(/\.md$/, '');
      const url = `/${section}/${slug}/`;
      let aliases = [];
      try { aliases = JSON.parse(frontValue(text, 'aliases') || '[]'); } catch { aliases = []; }
      for (const n of [slug, unquote(frontValue(text, 'title')), ...aliases]) {
        const k = skeleton(n);
        if (k.length >= 3 && !names.has(k)) names.set(k, url);
      }
      const prep = section === 'formulation' || PREP_SUBCATS.has(unquote(frontValue(text, 'subcategory')));
      if (prep) for (const m of text.matchAll(AFI_CITE)) entries.set(`${ROMAN[m[1]]} ${Number(m[2])}:${Number(m[3])}`, url);
    }
  }
  const file = path.join(GEN_DIR, 'formulations-afi.json');
  const recs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  const seenEntry = new Map();
  const afiNames = new Map(); // skeleton -> formulary-entry page URL, for the classical recipes below
  for (const r of recs) {
    if (r?.status !== 'publish') continue;
    formulationDupChecks += 1;
    const where = `${file} ${r.id}`;
    for (const n of [r.title, r.slug, ...(r.names?.alt ?? [])]) {
      const k = skeleton(n);
      if (k.length >= 3 && !afiNames.has(k)) afiNames.set(k, `/formulation/${r.slug}/`);
    }
    for (const n of [r.title, r.slug, ...(r.names?.alt ?? [])]) {
      const hit = names.get(skeleton(n));
      if (hit) { fail(where, `"${n}" is the name of ${hit}: extend that page instead`); break; }
    }
    const e = (r.facts ?? []).find((x) => x.field === 'afiEntry')?.value;
    if (e?.part && e?.entry) {
      const key = `${e.part} ${e.entry.split(':').map(Number).join(':')}`;
      if (entries.has(key)) fail(where, `formulary Part ${key} is already the subject of ${entries.get(key)}`);
      if (seenEntry.has(key)) fail(where, `formulary Part ${key} is also record ${seenEntry.get(key)}`);
      seenEntry.set(key, r.id);
    }
  }
  // Classical recipes (formulations-classical.json) are checked the same way by name, against the
  // hand-written pages and the formulary-entry records, so a recipe never repeats a live page under
  // another spelling. A title's text-and-chapter qualifier ("(Caraka, Cikitsa 5)") is not part of
  // the name compared.
  const cfile = path.join(GEN_DIR, 'formulations-classical.json');
  const crecs = fs.existsSync(cfile) ? JSON.parse(fs.readFileSync(cfile, 'utf8')) : [];
  for (const r of crecs) {
    if (r?.status !== 'publish') continue;
    formulationDupChecks += 1;
    const where = `${cfile} ${r.id}`;
    const bare = [String(r.title).replace(/\s*\(.*\)$/, ''), String(r.slug).replace(/-caraka-cikitsa-\d+$/, ''), r.names?.sa, ...(r.names?.alt ?? [])].filter(Boolean);
    for (const n of bare) {
      const hit = names.get(skeleton(n)) ?? afiNames.get(skeleton(n));
      if (hit) { fail(where, `"${n}" is the name of ${hit}: extend that page instead`); break; }
    }
    const rc = (r.facts ?? []).find((x) => x.field === 'classicalRecipe')?.value;
    if (!rc?.chapter || !rc?.from || !rc?.to) fail(where, 'a classical recipe names no chapter and verse range');
  }
}

// ------------------------------------------------------------------ herb records: no second page for a plant
/**
 * A herb record may not duplicate a page the site already has. It is compared, at the level of
 * species and of synonyms, with every botanical name the hand-written herb and formulation pages
 * carry (src/data/taxonomy.json holds each one as published, with its GBIF canonical and accepted
 * name), and its slug, title and Sanskrit name with the herb pages' slugs, titles and Sanskrit names.
 * Two distinct drugs of the Pharmacopoeia can share a species with an existing page (Kulanjana and
 * the Rasna page, which lists Alpinia galanga among its plants); such a record names that page in
 * links.see, which records the decision on the page itself, and is then allowed.
 */
let herbChecked = 0;
{
  const species = (s) => (String(s ?? '').match(/\b([A-Z][a-z]+) (?:x )?([a-z][a-z-]{2,})/) ?? []).slice(1, 3).join(' ');
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/sh/g, 's').replace(/ch/g, 'c').replace(/[^a-z]/g, '');
  const TAX = path.join('src', 'data', 'taxonomy.json');
  const bySpecies = new Map();
  const addSp = (sp, slug) => { if (!sp) return; if (!bySpecies.has(sp)) bySpecies.set(sp, new Set()); bySpecies.get(sp).add(slug); };
  if (fs.existsSync(TAX)) {
    for (const t of JSON.parse(fs.readFileSync(TAX, 'utf8')).taxa ?? []) {
      for (const p of t.pages ?? []) {
        const slug = p.kind === 'herb' ? p.slug : `${p.kind}/${p.slug}`;
        for (const n of [t.query, t.canonicalName, t.acceptedName]) addSp(species(n), slug);
        // every binomial a page prints, synonyms included ("Solanum xanthocarpum (syn. S. surattense ...)")
        let genus = '';
        for (const m of String(p.asPublished ?? '').matchAll(/\b([A-Z][a-z]+|[A-Z]\.) ([a-z][a-z-]{2,})/g)) {
          if (!m[1].endsWith('.')) genus = m[1];
          if (['ex', 'syn', 'var', 'subsp', 'and'].includes(m[2])) continue;
          addSp(`${m[1].endsWith('.') ? genus : m[1]} ${m[2]}`, slug);
        }
      }
    }
  }
  const byName = new Map();
  const HERB_MD = path.join('content', 'herb');
  if (fs.existsSync(HERB_MD)) {
    for (const f of fs.readdirSync(HERB_MD).filter((x) => x.endsWith('.md'))) {
      const fm = fs.readFileSync(path.join(HERB_MD, f), 'utf8').split('---')[1] ?? '';
      const get = (k) => (fm.match(new RegExp(`^${k}:\\s*"?(.*?)"?\\s*$`, 'm')) ?? [])[1] ?? '';
      const slug = get('slug') || f.replace(/\.md$/, '');
      for (const n of [slug, get('title'), ...get('sanskrit').split(',')]) if (fold(n).length > 2) byName.set(fold(n), slug);
    }
  }
  for (const f of genFiles.filter((x) => /herb/.test(x))) {
    const rel = path.join(GEN_DIR, f);
    let arr; try { arr = JSON.parse(fs.readFileSync(rel, 'utf8')); } catch { continue; }
    for (const r of arr) {
      herbChecked += 1;
      const where = `${rel} ${r.id}`;
      const allowed = new Set((r.links?.see ?? []).map((x) => (typeof x === 'string' ? x : x.slug)));
      const acc = (r.facts ?? []).find((x) => x.field === 'acceptedName')?.value ?? {};
      if (r.status === 'publish' && !acc.name) fail(where, 'a herb record names no accepted botanical name');
      for (const sp of new Set([species(acc.name), species(acc.printedAs)].filter(Boolean))) {
        const hit = [...(bySpecies.get(sp) ?? [])].filter((s) => !allowed.has(s));
        if (hit.length) fail(where, `${sp} is already the plant of ${hit.join(', ')}: merge it there, or name the page in links.see if the drug is distinct`);
      }
      for (const n of [r.slug, r.title, r.names?.sa]) {
        const s = byName.get(fold(n));
        if (s && !allowed.has(s)) fail(where, `the name "${n}" is already the page /herb/${s}/`);
      }
    }
  }
}

// ------------------------------------------------------------------ CSO link table
let csoTexts = 0;
if (fs.existsSync(CSO)) {
  const t = JSON.parse(fs.readFileSync(CSO, 'utf8'));
  for (const [file, byRecord] of Object.entries(t.links ?? {})) {
    for (const [id, texts] of Object.entries(byRecord)) {
      if (!Array.isArray(texts) || !texts.every((x) => typeof x === 'string' && x.trim())) fail(`${CSO} ${file} ${id}`, 'entries must be citation strings');
      else csoTexts += texts.length;
    }
  }
}

// ------------------------------------------------------------------ code crosswalk
let codeRows = 0;
if (fs.existsSync(CODES)) {
  const t = JSON.parse(fs.readFileSync(CODES, 'utf8'));
  const systems = t.systems ?? {};
  for (const [slug, rows] of Object.entries(t.terms ?? {})) {
    for (const row of rows) {
      codeRows += 1;
      const where = `${CODES} ${slug} ${row.code ?? '?'}`;
      for (const k of ['system', 'code', 'relation']) if (!row[k]) fail(where, `missing ${k}`);
      // A code the publisher files this term under must carry its official term. A related ICD-11
      // code may stand alone: its title is printed only where WHO's own title is on file.
      if (!row.term && !(row.system === 'ICD-11-TM2' && row.relation === 'related')) fail(where, 'missing the official term');
      const sys = systems[row.system];
      if (!sys) { fail(where, `unknown system ${row.system}`); continue; }
      for (const k of ['label', 'release', 'url']) if (!sys[k]) fail(`${CODES} system ${row.system}`, `missing ${k}`);
      const url = row.url ?? sys.url;
      if (!onHost(url, CODE_HOSTS)) fail(where, `${url} is not an official publisher of this code`);
      if (!['exact', 'related'].includes(row.relation)) fail(where, `relation must be exact or related`);
      if ('definition' in row || 'description' in row) fail(where, 'code rows carry the code and the official term only');
      checkWording(where, [row.term, row.english]);
    }
  }
}

// ------------------------------------------------------------------ batch size
let changed = null;
if (DIFF) {
  const at = (file) => {
    try { return JSON.parse(execFileSync('git', ['show', `${DIFF}:${file.split(path.sep).join('/')}`], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })); }
    catch { return null; }
  };
  const now = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
  const keyed = new Map();
  const add = (key, before, after) => { if (JSON.stringify(before) !== JSON.stringify(after)) keyed.set(key, true); };
  // (a record file counts per record; a link table counts per page it changes)
  for (const f of genFiles) {
    const rel = path.join(GEN_DIR, f);
    const pub = (arr) => new Map((arr ?? []).filter((r) => r.status === 'publish').map((r) => [r.id, r]));
    const a = pub(at(rel)); const b = pub(now(rel));
    for (const id of new Set([...a.keys(), ...b.keys()])) add(`${rel}#${id}`, a.get(id), b.get(id));
  }
  // Link-table entries are counted by the page they change, so two tables touching one page count once.
  const pageOf = (file, id) => {
    if (/lexicon(-meanings)?\.json$/.test(file)) return `/lexicon/${id}/`;
    if (/concepts\.json$/.test(file)) return `/concept/${id}/`;
    const md = /^content\/([^/]+)\/(.+)\.md$/.exec(file);
    return md ? `/${md[1]}/${md[2]}/` : file;
  };
  {
    const a = at(CSO)?.links ?? {}; const b = now(CSO)?.links ?? {};
    for (const file of new Set([...Object.keys(a), ...Object.keys(b)])) {
      for (const id of new Set([...Object.keys(a[file] ?? {}), ...Object.keys(b[file] ?? {})])) add(pageOf(file, id), a[file]?.[id], b[file]?.[id]);
    }
  }
  {
    const a = at(CODES)?.terms ?? {}; const b = now(CODES)?.terms ?? {};
    for (const slug of new Set([...Object.keys(a), ...Object.keys(b)])) add(`/lexicon/${slug}/`, a[slug], b[slug]);
  }
  changed = keyed.size;
  if (changed > MAX) fail('batch', `${changed} records or pages differ from ${DIFF}, over the limit of ${MAX}: split the batch`);
}

console.log(`generated records  ${records} in ${genFiles.length} file(s), ${published} to publish`);
console.log(`herb records       ${herbChecked} checked against the site's herb and formulation pages`);
console.log(`CSO link strings   ${csoTexts}`);
console.log(`code rows          ${codeRows}`);
console.log(`formulation dups   ${formulationDupChecks} record(s) checked against herb and formulation pages`);
if (changed !== null) console.log(`changed vs ${DIFF}  ${changed} (limit ${MAX})`);
if (failures.length) {
  console.error(`\nFAIL: ${failures.length} problem(s)`);
  for (const f of failures.slice(0, 40)) console.error(`  ${f}`);
  if (failures.length > 40) console.error(`  ... and ${failures.length - 40} more`);
  process.exit(1);
}
console.log('PASS: every generated record carries sourced facts; link tables are well formed');
