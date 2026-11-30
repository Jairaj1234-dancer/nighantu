#!/usr/bin/env node
/**
 * Anchor herb pages to their Ayurvedic Pharmacopoeia of India monographs, and record where the
 * Pharmacopoeia and a page disagree about what the drug is.
 *
 *   node scripts/apply-api-anchors.mjs <staging.json> [--dry-run]
 *
 * WHAT IT WRITES, into src/data/identity.json (merged; nothing already there is overwritten):
 *  - `api` {volume, heading, sentence} and `apiAlso` [...] for pages whose botanical name is the
 *    Pharmacopoeia's. KeyFacts then shows the "Identity source" row with no template change.
 *  - `textsDiffer` [{source, locator, binomial, note?}] for pages that follow a different identity
 *    from the Pharmacopoeia. Both are shown; neither is silently preferred. These pages get no `api`,
 *    because citing the Pharmacopoeia beside a botanical name it does not give would contradict itself.
 *
 * Nothing is trusted as handed over. A monograph is written only when:
 *  - its heading, as the OCR text prints it, is in sources-private/api-all.txt;
 *  - the monograph's opening "<Name> consists of ..." sentence (first 60 characters, whitespace
 *    folded) is in the text, and the heading occurs within 400 characters before it;
 *  - the cleaned heading differs from the printed one only by OCR spacing or one of the four
 *    corrections listed in HEADING_FIX, each of which the monograph's own sentence spells correctly;
 *  - for `api`: a binomial in that sentence is the page's botanical name or a listed synonym;
 *  - the page exists, has a botanical name, and has no `api` already.
 * A classical witness (one page) is checked against its Digital Corpus of Sanskrit file.
 * Every refusal is printed and written to data/runs/api-anchors.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from './lib.mjs';

const DRY = process.argv.includes('--dry-run');
const IN = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!IN || !fs.existsSync(IN)) { console.error('usage: node scripts/apply-api-anchors.mjs <staging.json> [--dry-run]'); process.exit(1); }
const API_TEXT = path.join('sources-private', 'api-all.txt');
if (!fs.existsSync(API_TEXT)) { console.error(`missing ${API_TEXT} (see scripts/api-index.mjs)`); process.exit(1); }
const api = fs.readFileSync(API_TEXT, 'utf8').replace(/\s+/g, ' ');
const DCS = path.join('sources-private', 'dcs', 'madanapala-abhayadivarga.conllu');

const API_NAME = 'Ayurvedic Pharmacopoeia of India';
const HEADING_FIX = { AGN1MANTHA: 'AGNIMANTHA', ATEBALA: 'ATIBALA', KHADERA: 'KHADIRA', GAJAPEPPALI: 'GAJAPIPPALI' };

/**
 * Older or alternative binomials for the same taxon, as the Pharmacopoeia prints them -> the name the
 * page uses. Each is a recorded synonym; an OCR misspelling the Pharmacopoeia text carries is listed
 * as such, so a reader of this file can see why it is here.
 */
const SYNONYM = new Map(Object.entries({
  'emblica officinalis': 'phyllanthus emblica', 'pongamia pinnata': 'millettia pinnata',
  'swertia chirata': 'swertia chirayita', 'holarrhena antidysenterica': 'holarrhena pubescens',
  'madhuca indica': 'madhuca longifolia', 'elaeocarpus sphaericus': 'elaeocarpus ganitrus',
  'valeriana wallichii': 'valeriana jatamansi', 'coccinia indica': 'coccinia grandis',
  'adhatoda zeylanica': 'adhatoda vasica', 'justicia adhatoda': 'adhatoda vasica',
  'mucuna prurita': 'mucuna pruriens', 'hibiscus abelmoschus': 'abelmoschus moschatus',
  'xeromphis spinosa': 'randia dumetorum', 'aloe vera': 'aloe barbadensis',
  'ocimum sanctum': 'ocimum tenuiflorum', 'rauwolfia serpentina': 'rauvolfia serpentina',
  'cassia tora': 'senna tora', 'amorphophallus paeoniifolius': 'amorphophallus campanulatus',
  'vachellia nilotica': 'acacia nilotica', 'chrysopogon zizanioides': 'vetiveria zizanioides',
  'vigna trilobata': 'phaseolus trilobus',
  'eclipta alba': 'eclipta prostrata',
  // OCR spellings in the API text
  'syzygium cuminii': 'syzygium cumini', 'melia azedarachta': 'melia azedarach',
  'mallotus philippinensis': 'mallotus philippensis', 'vigil a': 'phaseolus trilobus',
}));
const norm = (b) => SYNONYM.get(b) ?? b;
const binomialsOf = (s) => [...String(s ?? '').replace(/Vigil a trilobata/g, 'Vigna trilobata')
  .matchAll(/\b([A-Z][a-z]+)\s+([a-z][a-z-]+)\b/g)].map((m) => norm(`${m[1]} ${m[2]}`.toLowerCase()));

function checkMonograph(m) {
  const probe = String(m.sentence ?? '').replace(/\s+/g, ' ').slice(0, 60);
  const at = api.indexOf(probe);
  if (at < 0) return 'monograph sentence not in the API text';
  const printed = String(m.ocrHeading ?? '').replace(/\s+/g, ' ');
  const h = api.lastIndexOf(printed, at);
  if (!printed || h < 0 || at - h > 400) return `heading "${printed}" not found just before its sentence`;
  const squash = (s) => s.replace(/\s+/g, '').replace(/\)\)+/g, ')').toUpperCase();
  let fixed = squash(printed);
  for (const [bad, good] of Object.entries(HEADING_FIX)) fixed = fixed.replace(bad, good);
  if (squash(m.heading).replace('(LEAL)', '(LEAF)') !== fixed.replace('(LEAL)', '(LEAF)')) return `heading "${m.heading}" does not match the printed "${printed}"`;
  return '';
}

const staging = JSON.parse(fs.readFileSync(IN, 'utf8'));
const identityFile = path.join('src', 'data', 'identity.json');
const identity = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
const records = { ...(identity.records ?? {}) };
const ledger = { run: 'api-anchors', anchored: [], textsDiffer: [], refused: [] };
const refuse = (slug, why) => ledger.refused.push({ slug, why });

const page = (slug) => {
  const f = path.join('content', 'herb', `${slug}.md`);
  return fs.existsSync(f) ? parseFrontmatter(fs.readFileSync(f, 'utf8')).data : null;
};

// ---------------------------------------------------------------- anchors
for (const [slug, rec] of Object.entries(staging.anchors ?? {})) {
  const d = page(slug);
  if (!d) { refuse(slug, 'no herb page'); continue; }
  if (!String(d.botanical ?? '').trim()) { refuse(slug, 'page has no botanical name'); continue; }
  if (records[slug]?.api) { refuse(slug, 'already anchored; not overwritten'); continue; }
  if (records[slug]?.substanceClass) { refuse(slug, `classified ${records[slug].substanceClass}`); continue; }
  const pageBins = new Set(binomialsOf(d.botanical));
  const ok = [];
  for (const m of [rec.api, ...(rec.also ?? [])]) {
    const bad = checkMonograph(m);
    if (bad) { refuse(slug, `${m.heading}: ${bad}`); continue; }
    if (!binomialsOf(m.sentence.slice(0, 220)).some((b) => pageBins.has(b))) {
      refuse(slug, `${m.heading}: no binomial in the monograph sentence matches "${d.botanical}"`); continue;
    }
    ok.push(m);
  }
  if (!ok.length || ok[0] !== rec.api) { if (ok.length) refuse(slug, 'primary monograph refused; nothing written'); continue; }
  const slim = (m) => ({ volume: m.volume, heading: m.heading, sentence: m.sentence.slice(0, 300) });
  records[slug] = {
    ...(records[slug] ?? {}),
    api: slim(ok[0]),
    ...(ok.length > 1 ? { apiAlso: ok.slice(1).map(({ volume, heading }) => ({ volume, heading })) } : {}),
    ...(rec.otherAttributions?.length ? { otherAttributions: rec.otherAttributions } : {}),
  };
  ledger.anchored.push({ slug, api: `${ok[0].volume}: ${ok[0].heading}`, also: ok.length - 1, tier: rec.tier });
}

// ---------------------------------------------------------------- texts differ
for (const [slug, rec] of Object.entries(staging.textsDiffer ?? {})) {
  const d = page(slug);
  if (!d) { refuse(slug, 'no herb page'); continue; }
  if (records[slug]?.api) { refuse(slug, 'page carries an API anchor; a disagreement record would contradict it'); continue; }
  const bad = checkMonograph(rec);
  if (bad) { refuse(slug, `${rec.heading}: ${bad}`); continue; }
  const says = String(rec.binomial).toLowerCase();
  if (!binomialsOf(rec.sentence.slice(0, 220)).includes(norm(says)) && !rec.sentence.toLowerCase().includes(says.replace('unguiculata', 'unquiculata'))) {
    refuse(slug, `the API sentence does not name ${rec.binomial}`); continue;
  }
  // The page's first binomial is the identity it follows; later ones are its own notes on alternatives.
  if (binomialsOf(d.botanical)[0] === norm(says)) { refuse(slug, 'page already follows the API identity; nothing differs'); continue; }
  const list = [{ source: API_NAME, locator: `Part I, Vol. ${rec.volume}: ${rec.heading}`, binomial: rec.binomial, ...(rec.note ? { note: rec.note } : {}) }];
  if (rec.also) {
    const bad2 = checkMonograph(rec.also);
    if (bad2) { refuse(slug, `${rec.also.heading}: ${bad2}`); continue; }
    list.push({ source: API_NAME, locator: `Part I, Vol. ${rec.also.volume}: ${rec.also.heading}`, binomial: rec.also.binomial });
  }
  if (rec.classical) {
    if (!fs.existsSync(DCS) || !fs.readFileSync(DCS, 'utf8').includes('nikocakaḥ')) { refuse(slug, `classical witness not found in ${DCS}`); continue; }
    list.push({ source: rec.classical.text, locator: `${rec.classical.varga}, verse ${rec.classical.verse} (Digital Corpus of Sanskrit numbering)`, binomial: rec.classical.binomial });
  }
  records[slug] = { ...(records[slug] ?? {}), textsDiffer: list };
  ledger.textsDiffer.push({ slug, sources: list.length });
}

identity.records = Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b)));
ledger.summary = { anchored: ledger.anchored.length, textsDiffer: ledger.textsDiffer.length, refused: ledger.refused.length };
console.log(JSON.stringify(ledger.summary));
for (const r of ledger.refused) console.log(`  refused ${r.slug}: ${r.why}`);
if (DRY) process.exit(0);
fs.writeFileSync(identityFile, `${JSON.stringify(identity, null, 1)}\n`);
fs.mkdirSync(path.join('data', 'runs'), { recursive: true });
fs.writeFileSync(path.join('data', 'runs', 'api-anchors.json'), `${JSON.stringify(ledger, null, 1)}\n`);
console.log('wrote src/data/identity.json, data/runs/api-anchors.json');
