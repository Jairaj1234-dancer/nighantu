#!/usr/bin/env node
/**
 * Identity-first answer blocks for herb pages, and no unsourced WHO statements in any of them.
 *
 *   node scripts/apply-herb-openers.mjs            # dry run: report only
 *   node scripts/apply-herb-openers.mjs --write
 *
 * Runs after scripts/ingest.mjs (see `npm run ingest`), because ingest recomposes every answer block
 * from the vault. It is a transform driven by src/data/herb-openers.json, idempotent, and safe to
 * run any number of times.
 *
 * TWO JOBS.
 *
 * 1. OPENERS. For each record in herb-openers.json the page's `answer` becomes the recorded text,
 *    which states what the drug is (part, binomial, family, Pharmacopoeia volume), its rasa, guna,
 *    virya and vipaka where the Pharmacopoeia prints them, and the WHO monograph where one exists.
 *    Nothing in that text is trusted as handed over. Before a record is applied:
 *     - identity.json must hold the same Pharmacopoeia volume and heading the text cites;
 *     - the monograph's opening sentence must be in sources-private/api-all.txt;
 *     - the rasa, guna, virya and vipaka are re-read from the monograph's PROPERTIES AND ACTION block
 *       by the parser below and must equal the recorded values, and each must appear in the text;
 *     - a WHO citation must match src/data/who-monographs.json;
 *     - an English name (`english`) must be printed in the same monograph's text;
 *     - a disagreement record must match identity.json `textsDiffer`;
 *     - an AFI-based record's quoted phrases must be in the AFI text, and so must the quotes of any
 *       other record that adds an AFI sentence;
 *     - the text must pass the answer-block rules audit.mjs enforces (no dose, no quantity, no
 *       disease claim, 10-75 words), contain no em dash, and none of "treat", "cure" or "safe".
 *
 * 2. WHO SWEEP. Every other herb answer loses any sentence that mentions WHO, because those
 *    sentences came from the free-text `whoStatus` field and were wrong in both directions (Haritaki
 *    "No dedicated WHO monograph"; Bakuchi credited with a WHO Vol. 4 monograph that does not exist).
 *    Where who-monographs.json has a record, one sourced WHO sentence is added in its place. A page
 *    whose answer would fall under 10 words is left alone and reported.
 */
import fs from 'node:fs';
import path from 'node:path';
import { answerViolations } from './lib/answer-safety.mjs';
import { wordCount } from './lib.mjs';

const WRITE = process.argv.includes('--write');
const DIR = path.join('content', 'herb');
const load = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const openers = load(path.join('src', 'data', 'herb-openers.json')).records ?? {};
const identity = load(path.join('src', 'data', 'identity.json')).records ?? {};
const who = load(path.join('src', 'data', 'who-monographs.json')).records ?? {};
// Pages whose answer block scripts/apply-mineral-openers.mjs owns. That script runs first in the
// ingest chain; this one never touches its pages, so the two cannot overwrite each other.
const MINERAL_FILE = path.join('src', 'data', 'mineral-openers.json');
const mineralOwned = new Set(Object.keys(fs.existsSync(MINERAL_FILE) ? load(MINERAL_FILE).records ?? {} : {}));

const API_TEXT = path.join('sources-private', 'api-all.txt');
const AFI_TEXT = path.join('sources-private', 'afi-b32232172.txt');
for (const f of [API_TEXT, AFI_TEXT]) if (!fs.existsSync(f)) { console.error(`missing ${f}`); process.exit(1); }
const api = fs.readFileSync(API_TEXT, 'utf8').replace(/\s+/g, ' ');
const afi = fs.readFileSync(AFI_TEXT, 'utf8').replace(/\s+/g, ' ');

// ------------------------------------------------------------------ the properties parser
// Mirrors measurement-side build_herbs.py parse_props exactly; a disagreement refuses the record.
const RASA = new Set(['Madhura', 'Amla', 'Lavana', 'Katu', 'Tikta', 'Kasaya']);
const GUNA = new Set(['Guru', 'Laghu', 'Snigdha', 'Ruksa', 'Tiksna', 'Sara', 'Picchila', 'Mrdu', 'Sita', 'Suksma', 'Visada', 'Usna']);
const VIRYA = new Set(['Usna', 'Sita']);
const VIPAKA = new Set(['Madhura', 'Katu', 'Amla']);
// How each term is spelt on the page (the API prints IAST without diacritics).
const SPELT = { Kasaya: 'Kashaya', Ruksa: 'Ruksha', Tiksna: 'Tikshna', Sita: 'Shita', Usna: 'Ushna', Suksma: 'Sukshma', Visada: 'Vishada', Mrdu: 'Mridu' };

function propsBlock(sentence) {
  const p = api.indexOf(String(sentence).replace(/\s+/g, ' ').slice(0, 60));
  if (p < 0) return null;
  const end = api.indexOf('THERAPEUTIC USES', p);
  const q = api.indexOf('PROPERTIES AND ACTION', p);
  if (q < 0 || (end > 0 && q > end)) return '';
  const stops = [api.indexOf('IMPORTANT FORMULATIONS', q), end].filter((x) => x > 0);
  return api.slice(q + 'PROPERTIES AND ACTION'.length, stops.length ? Math.min(...stops) : q + 600);
}
function normaliseProps(t) {
  t = t.replace(/\b[VY]\s?i\s?p\s?a\s?k\s?a\b/g, 'Vipaka')
    .replace(/\b[VY]\s?i\s?[rt]\s?y\s?a\b/g, 'Virya')
    .replace(/\b(?:Puna|C\s?hina|Gxrna|Gima|Guria)\b/g, 'Guna')
    .replace(/\bT\s(iksna)\b/g, 'T$1')
    .replace(/\bS\s?i\s(ta)\b/g, 'Si$1');
  t = ` ${t} `.replace(/(?<=\s)(?:\d{1,3}|[_\u2014•r-])(?=\s)/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}
function parseProps(sentence) {
  const block = propsBlock(sentence);
  if (!block) return null;
  const t = normaliseProps(block);
  const terms = (s, vocab) => {
    const xs = s.trim().split(/[,\s]+/).filter(Boolean);
    return xs.length && xs.every((x) => vocab.has(x)) && new Set(xs).size === xs.length ? xs : null;
  };
  let m = /Rasa\s*:?\s*([A-Za-z, ]+?)\s+Guna\s*:?\s*([A-Za-z, ]+?)\s+Virya\s*:?\s*([A-Za-z]+)\s+Vipaka\s*:?\s*([A-Za-z]+)\s+Karma/.exec(t);
  if (m) {
    const r = terms(m[1], RASA); const g = terms(m[2], GUNA);
    if (r && g && VIRYA.has(m[3]) && VIPAKA.has(m[4])) return { rasa: r, guna: g, virya: m[3], vipaka: m[4], layout: 'labelled' };
    return null;
  }
  m = /Rasa\s+Guna\s+Virya\s+Vipaka\s+Karma\s+(.*)$/.exec(t);
  if (!m) return null;
  const toks = m[1].match(/[A-Za-z]+,?/g) ?? [];
  const all = new Set([...RASA, ...GUNA, ...VIRYA, ...VIPAKA]);
  while (toks.length && !all.has(toks[0].replace(/,$/, ''))) toks.shift();
  const chains = []; let cur = [];
  for (const tk of toks) {
    cur.push(tk.replace(/,$/, ''));
    if (!tk.endsWith(',')) { chains.push(cur); cur = []; }
    if (chains.length === 4) break;
  }
  if (chains.length < 4) return null;
  const [r, g, v, p] = chains;
  const ok = r.every((x) => RASA.has(x)) && g.every((x) => GUNA.has(x)) && v.length === 1 && VIRYA.has(v[0])
    && p.length === 1 && VIPAKA.has(p[0]) && new Set(r).size === r.length && new Set(g).size === g.length;
  return ok ? { rasa: r, guna: g, virya: v[0], vipaka: p[0], layout: 'tabular' } : null;
}

// ------------------------------------------------------------------ gates
const BANNED = /\b(treats?|treating|treatment|cures?|curing|safe|safely|heals?)\b/i;
const DISEASE_NAME = /(ghn|jvar|jwar|krimi|krmi|prameh|shool|sool|roga\b)/i;

function whoSentenceFor(slug) {
  const ms = who[slug]?.monographs ?? [];
  if (!ms.length) return '';
  const same = ms.find((m) => m.basis === 'same-drug');
  const m = same ?? ms[0];
  return same
    ? `WHO publishes a monograph on it (${m.name}, WHO monographs on selected medicinal plants, Vol. ${m.volume}).`
    : `WHO publishes a monograph on the plant's ${m.part} (${m.name}, WHO monographs on selected medicinal plants, Vol. ${m.volume}).`;
}

function gate(slug, rec) {
  const a = String(rec.answer ?? '');
  const out = [];
  if (!a) return ['empty answer'];
  if (a.includes('\u2014')) out.push('em dash');
  if (BANNED.test(a)) out.push(`banned word: ${BANNED.exec(a)[0]}`);
  if (DISEASE_NAME.test(a)) out.push(`disease-word name: ${DISEASE_NAME.exec(a)[0]}`);
  const words = wordCount(a);
  if (words < 10 || words > 75) out.push(`${words} words`);
  for (const v of answerViolations(a, { kind: 'herb' })) out.push(`${v.kind}: ${v.sentence.slice(0, 80)}`);

  if (rec.basis === 'api-identity' || rec.basis === 'texts-differ') {
    const id = identity[slug] ?? {};
    if (rec.basis === 'api-identity') {
      if (!id.api) out.push('identity.json has no api anchor');
      else if (id.api.volume !== rec.api.volume || id.api.heading !== rec.api.heading) out.push(`identity.json cites ${id.api.volume}: ${id.api.heading}`);
    } else {
      const t = (id.textsDiffer ?? [])[0];
      if (!t || !String(t.locator).includes(`Vol. ${rec.api.volume}: ${rec.api.heading}`)) out.push('identity.json has no matching textsDiffer record');
    }
    if (!a.includes(`Vol. ${rec.api.volume}`)) out.push(`text does not cite Vol. ${rec.api.volume}`);
    const sentence = id.api?.sentence ?? rec.api.sentence;
    if (api.indexOf(String(sentence).replace(/\s+/g, ' ').slice(0, 60)) < 0) out.push('monograph sentence not in the API text');
    if (rec.props) {
      const got = parseProps(sentence);
      if (JSON.stringify(got) !== JSON.stringify(rec.props)) out.push(`properties re-read as ${JSON.stringify(got)}`);
      else for (const x of [...got.rasa, ...got.guna, got.virya, got.vipaka]) {
        if (!a.includes(SPELT[x] ?? x)) out.push(`property ${x} not in text`);
      }
    } else if (/\brasa\b|\bvipaka\b/.test(a)) out.push('text states properties the record does not carry');
  } else if (rec.basis === 'api-absence') {
    for (const h of rec.absentHeadings ?? []) if (api.includes(h)) out.push(`API text does contain ${h}`);
    if (api.indexOf(String(rec.api.sentence).replace(/\s+/g, ' ').slice(0, 60)) < 0) out.push('cited monograph sentence not in the API text');
  } else if (rec.basis === 'afi') {
    for (const q of rec.afi?.quotes ?? []) if (!afi.includes(q)) out.push(`AFI text lacks "${q}"`);
  } else out.push(`unknown basis ${rec.basis}`);
  // A record of any basis may add a sentence drawn from the AFI; its quoted phrases are checked too.
  if (rec.basis !== 'afi') {
    for (const q of rec.afi?.quotes ?? []) if (!afi.includes(q)) out.push(`AFI text lacks "${q}"`);
    if (rec.afi && /Formulary of India/.test(a) === false) out.push('record carries AFI quotes but the text does not cite the AFI');
  }

  // A record may give the English name the monograph prints in its SYNONYMS block. The name must be
  // in that monograph's text (read from its opening sentence on) and the answer must give it as
  // "<name> in English".
  if (rec.english) {
    const norm = (s) => String(s).toLowerCase().replace(/[-\s]+/g, ' ').trim();
    const sentence = identity[slug]?.api?.sentence ?? rec.api?.sentence;
    const at = api.indexOf(String(sentence ?? '').replace(/\s+/g, ' ').slice(0, 60));
    if (at < 0 || !norm(api.slice(at, at + 2500)).includes(norm(rec.english))) out.push(`English name "${rec.english}" not in the monograph text`);
    if (!a.includes(`${rec.english} in English`)) out.push('text does not give the English name');
  }

  if (/\bWHO\b/.test(a)) {
    const w = whoSentenceFor(slug);
    if (!w || !a.includes(w)) out.push('WHO statement does not match who-monographs.json');
  }
  return out;
}

// ------------------------------------------------------------------ apply
const SPLIT = /(?<!\b[A-Z]\.)(?<!\b(?:Vol|No|Nos|Fig|Figs|Ed|Eds|pp|cf|al|var|subsp|ssp|syn|sp|spp|St|Mt|Dr|Mr|Mrs|Ms|Prof|approx|etc|e\.g|i\.e)\.)(?<=[.!?])\s+/;
const ANSWER_LINE = /^answer: (".*")$/m;
const stats = { opened: 0, unchangedOpeners: 0, refused: [], swept: 0, whoAdded: 0, sweepSkipped: [] };

for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.md')).sort()) {
  const slug = f.replace(/\.md$/, '');
  const file = path.join(DIR, f);
  const raw = fs.readFileSync(file, 'utf8');
  const m = ANSWER_LINE.exec(raw);
  if (!m) continue;
  const current = JSON.parse(m[1]);
  let next = current;
  if (mineralOwned.has(slug)) {
    if (openers[slug]) stats.refused.push({ slug, why: ['answer block owned by apply-mineral-openers.mjs'] });
    continue;
  }

  if (openers[slug]) {
    const bad = gate(slug, openers[slug]);
    if (bad.length) { stats.refused.push({ slug, why: bad }); continue; }
    next = openers[slug].answer;
    if (next === current) stats.unchangedOpeners += 1; else stats.opened += 1;
  } else {
    const kept = current.split(SPLIT).filter((s) => !/\bWHO\b/.test(s));
    const w = whoSentenceFor(slug);
    if (w) kept.push(w);
    const candidate = kept.join(' ').replace(/\s+/g, ' ').trim();
    if (candidate === current) continue;
    if (wordCount(candidate) < 10) { stats.sweepSkipped.push({ slug, why: `would leave ${wordCount(candidate)} words` }); continue; }
    if (answerViolations(candidate, { kind: 'herb' }).length) { stats.sweepSkipped.push({ slug, why: 'result fails answer rules' }); continue; }
    next = candidate;
    stats.swept += 1;
    if (w && !current.includes(w)) stats.whoAdded += 1;
  }
  if (next !== current && WRITE) {
    fs.writeFileSync(file, raw.replace(ANSWER_LINE, () => `answer: ${JSON.stringify(next)}`));
  }
}

console.log(`openers: ${stats.opened} changed, ${stats.unchangedOpeners} already current, ${stats.refused.length} refused`);
for (const r of stats.refused) console.log(`  refused ${r.slug}: ${r.why.join('; ')}`);
console.log(`WHO sweep: ${stats.swept} answers changed (${stats.whoAdded} given a sourced WHO sentence), ${stats.sweepSkipped.length} left alone`);
for (const r of stats.sweepSkipped) console.log(`  left ${r.slug}: ${r.why}`);
if (!WRITE) console.log('dry run; pass --write to apply');
