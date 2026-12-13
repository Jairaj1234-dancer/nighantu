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
console.log(`CSO link strings   ${csoTexts}`);
console.log(`code rows          ${codeRows}`);
if (changed !== null) console.log(`changed vs ${DIFF}  ${changed} (limit ${MAX})`);
if (failures.length) {
  console.error(`\nFAIL: ${failures.length} problem(s)`);
  for (const f of failures.slice(0, 40)) console.error(`  ${f}`);
  if (failures.length > 40) console.error(`  ... and ${failures.length - 40} more`);
  process.exit(1);
}
console.log('PASS: every generated record carries sourced facts; link tables are well formed');
