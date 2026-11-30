#!/usr/bin/env node
/**
 * Composition-first answer blocks for the mineral, metal and rasa preparation pages.
 *
 *   node scripts/apply-mineral-openers.mjs                 report what would change
 *   node scripts/apply-mineral-openers.mjs --write         apply it
 *   node scripts/apply-mineral-openers.mjs --offline       skip the PubMed checks (reported)
 *   node scripts/apply-mineral-openers.mjs --data <file>   read records from another file
 *
 * WHY. answer.mjs gives a page with no Ayurvedic category a class sentence from CLASS_PHRASE, and on
 * these pages that is all the answer block held: "X is a bhasma, a mineral or metal preparation
 * reduced to ash by repeated calcination", word for word on 30 pages, and "X is a rasa preparation,
 * a herbo-mineral formulation of the rasa shastra tradition" on 16 more. It says nothing about what
 * the preparation is made of, which is the one thing a reader of these pages wants to know, and it
 * is also the meta description. The records in src/data/mineral-openers.json state the composition
 * in the first sentence, each fact cited to its Ayurvedic Formulary of India entry or to a named,
 * PubMed-indexed analysis.
 *
 * WHY A TRANSFORM AND NOT AN EDIT. ingest.mjs rewrites the front matter of every herb page, so a hand
 * edit to `answer` is lost on the next run. This script is idempotent and driven by the data file,
 * and runs in the `npm run ingest` chain after the dose fixes, the same way those are kept.
 *
 * NOTHING IS TRUSTED AS WRITTEN. A record is refused unless:
 *  - the page exists and identity.json classes it as mineral or rasa-preparation;
 *  - every AFI basis is found: the entry heading is located in the local formulary text and every
 *    `find` string occurs in that entry (case and whitespace folded), or, for a glossary or chapter
 *    basis, in that region of the book;
 *  - every PubMed basis resolves: first author and year match, and every `find` string occurs in the
 *    title or abstract (skipped, and reported, with --offline);
 *  - every "(Name and others YEAR, PMID n)" citation in the answer has a matching PubMed basis;
 *  - the first sentence names the formulary or a cited analysis;
 *  - the answer passes answer-safety (no dose, no measured quantity with a unit, no disease claim, no
 *    markup), carries no disease word at all, never says "safe" or claims a cure, has no em dash,
 *    and is 10 to 75 words, the audit's limits.
 * The formulary texts are in sources-private/, which is not in the repository, so this runs only
 * where they are present; without them it refuses rather than writes unchecked text.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from './lib.mjs';
import { answerViolations, DISEASE_WORD } from './lib/answer-safety.mjs';

const args = process.argv.slice(2);
const WRITE = args.includes('--write');
const OFFLINE = args.includes('--offline');
const DATA = args.includes('--data') ? args[args.indexOf('--data') + 1] : path.join('src', 'data', 'mineral-openers.json');

const AFI_FILES = {
  'AFI-I': path.join('sources-private', 'afi-b32232184.txt'),
  'AFI-II': path.join('sources-private', 'afi-b32232172.txt'),
};
for (const f of Object.values(AFI_FILES)) {
  if (!fs.existsSync(f)) { console.error(`missing ${f}: the formulary text is needed to check every record; nothing written`); process.exit(1); }
}
const LINES = Object.fromEntries(Object.entries(AFI_FILES).map(([k, f]) => [k, fs.readFileSync(f, 'utf8').split('\n')]));
const fold = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const foldHead = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '');

/** Regions of the book that hold the English-name glossaries, found by their printed headings. */
function region(part, marker, before, after) {
  const L = LINES[part];
  const i = L.findIndex((l) => l.includes(marker));
  if (i < 0) return null;
  return fold(L.slice(Math.max(0, i - before), i + after).join('\n'));
}
const REGIONS = {
  'AFI-I-glossary-mineral': region('AFI-I', 'NAMES OF MINERAL DRUGS APPEARING IN FORMULATIONS WITH', 0, 600),
  'AFI-I-glossary-animal': region('AFI-I', 'LIST OF NAMES OF ANIMAL PRODUCTS APPEARING IN THE', 0, 500),
  'AFI-II-glossary-mineral': region('AFI-II', 'DRUGS OF MINERAL ORIGIN USED IN THE FORMULATIONS', 80, 260),
};

/**
 * One formulary entry: the line carrying "<n>:<m> <HEADING>", to the next entry heading.
 *
 * The OCR drops leading digits ("8:1 ABHRAKA BHASMA" for 18:1, "6 : 1 PANCAMRTA PARPATI" for 16:1),
 * so the printed chapter number only has to be a suffix of the expected one; the heading text must
 * match. Two-column pages interleave entries, so a basis may ask for `before` lines above the heading.
 */
const ENTRY = /(\d{1,2})\s*:\s*(\d{1,2})\.?\s+([A-Z][A-Za-z !()\-]{3,})/;
function entryText(part, entry, heading, before = 0) {
  const L = LINES[part];
  const [a, b] = entry.split(':');
  const want = foldHead(heading);
  for (let i = 0; i < L.length; i++) {
    const m = ENTRY.exec(L[i]);
    if (!m || m[2] !== b || !a.endsWith(m[1]) || !foldHead(m[3]).startsWith(want)) continue;
    let j = i + 1;
    for (; j < Math.min(L.length, i + 1500); j++) {
      const n = ENTRY.exec(L[j]);
      if (n && n[3].trim().length > 4 && !(n[2] === b && a.endsWith(n[1]))) break;
    }
    return fold(L.slice(Math.max(0, i - before), j).join('\n'));
  }
  return null;
}

/** PubMed: first author, year, title and abstract, fetched from NCBI E-utilities. */
const pubmedCache = new Map();
async function pubmed(pmid) {
  if (pubmedCache.has(pmid)) return pubmedCache.get(pmid);
  const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
  const sum = await (await fetch(`${base}/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`)).json();
  const rec = sum?.result?.[pmid];
  const text = await (await fetch(`${base}/efetch.fcgi?db=pubmed&id=${pmid}&rettype=abstract&retmode=text`)).text();
  const out = rec ? { author: String(rec.sortfirstauthor ?? rec.authors?.[0]?.name ?? ''), year: String(rec.pubdate ?? '').slice(0, 4), text: fold(text) } : null;
  pubmedCache.set(pmid, out);
  await new Promise((r) => setTimeout(r, 400)); // stay under the E-utilities rate limit
  return out;
}

const BANNED = /\b(safe|safely|safer|safest|cures?|cured|treats?|treated|treatment|heals?|healing|remed(?:y|ies))\b/i;
const CITE = /(?:\(|;\s)([A-Z][A-Za-z'-]+) and others (\d{4}), PMID (\d+)/g;
const words = (s) => (String(s).match(/\S+/g) || []).length;

const identity = JSON.parse(fs.readFileSync(path.join('src', 'data', 'identity.json'), 'utf8')).records ?? {};
const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const report = { applied: [], unchanged: [], refused: [], offlineSkipped: [], printChecks: [] };

for (const [slug, r] of Object.entries(data.records ?? {})) {
  const why = [];
  const file = path.join('content', 'herb', `${slug}.md`);
  if (!fs.existsSync(file)) { report.refused.push({ slug, why: ['no such page'] }); continue; }
  const raw = fs.readFileSync(file, 'utf8');
  const { body } = parseFrontmatter(raw);
  const cls = identity[slug]?.substanceClass;
  if (!['mineral', 'rasa-preparation'].includes(cls)) why.push(`identity class is ${cls ?? 'unset'}, not mineral or rasa-preparation`);

  const a = String(r.answer ?? '');
  const t = String(r.title ?? '');
  if (/\u2014/.test(a + t)) why.push('em dash');
  if (words(a) < 10 || words(a) > 75) why.push(`answer is ${words(a)} words`);
  if (t && (t.length > 70 || !t.startsWith(slug.split('-')[0].replace(/^./, (c) => c.toUpperCase())))) why.push('title too long or does not start with the page name');
  if (BANNED.test(a) || BANNED.test(t)) why.push(`banned word: ${(a + ' ' + t).match(BANNED)[0]}`);
  if (DISEASE_WORD.test(a)) why.push(`disease word: ${a.match(DISEASE_WORD)[0]}`);
  for (const v of answerViolations(a, { kind: 'herb' })) why.push(`answer-safety ${v.kind}: ${v.sentence.slice(0, 80)}`);
  const first = a.split(/(?<=[.!?])\s+(?=[A-Z])/)[0];
  if (!/Ayurvedic Formulary of India|PMID \d+/.test(first)) why.push('first sentence cites no source');

  const pmidBases = new Map((r.basis ?? []).filter((b) => b.source.startsWith('pmid:')).map((b) => [b.source.slice(5), b]));
  for (const m of a.matchAll(CITE)) {
    const b = pmidBases.get(m[3]);
    if (!b) why.push(`answer cites PMID ${m[3]} with no basis`);
    else if (b.author !== m[1] || (b.year && b.year !== m[2])) why.push(`PMID ${m[3]} cited as ${m[1]} ${m[2]}, basis says ${b.author} ${b.year}`);
  }
  if ((a.match(/PMID \d+/g) ?? []).length !== [...a.matchAll(CITE)].length) why.push('a PMID is cited without "(Author and others YEAR, PMID n)"');

  for (const b of r.basis ?? []) {
    let hay = null;
    if (b.source === 'AFI-I' || b.source === 'AFI-II') {
      hay = entryText(b.source, b.entry, b.heading, b.before ?? 0);
      if (!hay) { why.push(`${b.source} ${b.entry} ${b.heading}: entry not found`); continue; }
    } else if (b.source === 'AFI-I-text') {
      hay = region('AFI-I', b.near, 0, b.lines ?? 20);
      if (!hay) { why.push(`AFI-I passage "${b.near}" not found`); continue; }
    } else if (REGIONS[b.source] !== undefined) {
      hay = REGIONS[b.source];
      if (!hay) { why.push(`${b.source}: region not found`); continue; }
    } else if (b.source === 'page') {
      hay = fold(body);
    } else if (b.source.startsWith('pmid:')) {
      const pmid = b.source.slice(5);
      if (!a.includes(`PMID ${pmid}`)) why.push(`basis PMID ${pmid} is not cited in the answer`);
      if (OFFLINE) { report.offlineSkipped.push(`${slug} PMID ${pmid}`); continue; }
      let p;
      try { p = await pubmed(pmid); } catch (e) { why.push(`PMID ${pmid}: fetch failed (${e.message}); rerun, or use --offline knowingly`); continue; }
      if (!p) { why.push(`PMID ${pmid}: no record`); continue; }
      if (!fold(p.author).startsWith(fold(b.author))) why.push(`PMID ${pmid}: first author is ${p.author}, not ${b.author}`);
      if (b.year && p.year !== b.year) why.push(`PMID ${pmid}: year is ${p.year}, not ${b.year}`);
      hay = p.text;
    } else { why.push(`unknown source ${b.source}`); continue; }
    for (const f of b.find ?? []) if (!hay.includes(fold(f))) why.push(`${b.source}${b.entry ? ` ${b.entry}` : ''}: "${f}" not found`);
  }

  if (why.length) { report.refused.push({ slug, why }); continue; }
  if (r.printCheck) report.printChecks.push({ slug, note: r.printCheck });

  const line = `answer: ${JSON.stringify(a)}`;
  const next = raw.replace(/^answer: .*$/m, line);
  if (next === raw) { report.unchanged.push(slug); continue; }
  const old = (/^answer: (.*)$/m.exec(raw) ?? [])[1] ?? '';
  report.applied.push({ slug, from: old.slice(0, 120) });
  if (WRITE) fs.writeFileSync(file, next);
}

const n = Object.keys(data.records ?? {}).length;
console.log(`${WRITE ? 'applied' : 'would apply'} ${report.applied.length} of ${n}; unchanged ${report.unchanged.length}; refused ${report.refused.length}`);
for (const x of report.applied) console.log(`  ${WRITE ? 'wrote' : 'would write'} ${x.slug}  (was ${x.from}...)`);
for (const x of report.refused) console.log(`  REFUSED ${x.slug}\n    - ${x.why.join('\n    - ')}`);
if (report.offlineSkipped.length) console.log(`PubMed checks skipped (--offline): ${report.offlineSkipped.length}`);
if (report.printChecks.length) {
  console.log('Read on the printed page before the next revision:');
  for (const x of report.printChecks) console.log(`  ${x.slug}: ${x.note}`);
}
if (WRITE) {
  fs.mkdirSync(path.join('data', 'runs'), { recursive: true });
  fs.writeFileSync(path.join('data', 'runs', 'mineral-openers.json'), JSON.stringify({
    run: 'mineral-openers', records: n, applied: report.applied.map((x) => x.slug),
    unchanged: report.unchanged, refused: report.refused, pubmedChecked: !OFFLINE,
  }, null, 2) + '\n');
}
process.exit(report.refused.length ? 1 : 0);
