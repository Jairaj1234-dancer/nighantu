#!/usr/bin/env node
/**
 * Write src/data/who-monographs.json: which WHO monograph, if any, covers each herb page.
 *
 *   node scripts/apply-who-monographs.mjs <staging.json> [--dry-run]
 *
 * WHO monographs on selected medicinal plants (Vols 1-4, 1999-2009) is cited as a locator only:
 * monograph name, volume, first page, year. No WHO text is reproduced.
 *
 * THE AUTHORITY IS WHO'S OWN CUMULATIVE INDEX. Vol. 4 prints two indexes covering all four volumes:
 * Annex 2 lists every monograph with its volume and page, and Annex 4 lists every plant binomial with
 * the monographs that define it. A record is written only when:
 *  - "<monograph>, <volume>, <page>" is in the Annex 2 text;
 *  - Annex 4 lists the record's WHO binomial with that monograph, volume and page;
 *  - that WHO binomial is the page's own botanical name, or a synonym of it listed below;
 *  - the page exists and is of the stated kind.
 * Matching on the binomial WHO itself assigns to each monograph is what makes this safe for
 * Vols 1-3 without reading their Definition sections one by one.
 *
 * `basis` says how much of the page the monograph covers: `same-drug` when the page is about the
 * part WHO describes, `same-plant` when WHO describes another part or product of the same plant
 * (the castor-oil monograph on the castor-root page). The page renders the second kind with the
 * part named, so a reader is never told the monograph is about something it is not.
 *
 * Every refusal is printed. Nothing is written with --dry-run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from './lib.mjs';

const DRY = process.argv.includes('--dry-run');
const IN = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!IN || !fs.existsSync(IN)) { console.error('usage: node scripts/apply-who-monographs.mjs <staging.json> [--dry-run]'); process.exit(1); }
const INDEX = path.join('sources-private', 'who-vol4-annexes.txt');
if (!fs.existsSync(INDEX)) { console.error(`missing ${INDEX} (WHO Vol. 4, Annexes 2 and 4)`); process.exit(1); }

const fold = (s) => String(s ?? '').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/-\n/g, '')
  .replace(/\s+/g, ' ').trim();
const raw = fs.readFileSync(INDEX, 'utf8');
const a4at = raw.indexOf('Cumulative index of medicinal plants');
if (a4at < 0) { console.error('Annex 4 heading not found in the index file'); process.exit(1); }
const annex2 = fold(raw.slice(0, a4at)).replace(/=== p\d+ \d+ WHO monographs on selected medicinal plants /g, '');
// Annex 4, with page furniture removed so an entry broken across pages reads as one line.
const annex4 = fold(raw.slice(a4at)).replace(/=== p\d+ \d+ (?:WHO monographs on selected medicinal plants|Annex 4) /g, '');

/**
 * Annex 2 misprints one name ("Oleum Azadriachti"); Annex 4 and the monograph spell it correctly, and
 * the correct spelling is the one published. Annex 2 also lower-cases "foenugraeci", so the Annex 2
 * test ignores case.
 */
const PRINTED_AS = { 'Oleum Azadirachti': 'Oleum Azadriachti' };

/** WHO binomial -> the page's binomial. Each pair is a recorded synonym of the same taxon. */
const SYNONYM = new Map(Object.entries({
  'ocimum sanctum': 'ocimum tenuiflorum',
  'aloe vera': 'aloe barbadensis',
  'cassia senna': 'cassia angustifolia',
  'picrorhiza kurrooa': 'picrorhiza kurroa',
}));
const binomialsOf = (s) => [...String(s ?? '').matchAll(/\b([A-Z][a-z]+)\s+([a-z][a-z-]+)\b/g)].map((m) => `${m[1]} ${m[2]}`.toLowerCase());

const staging = JSON.parse(fs.readFileSync(IN, 'utf8'));
const out = { note: '', source: '', records: {} };
const refused = [];

for (const [slug, rec] of Object.entries(staging.records ?? {})) {
  const file = path.join('content', rec.kind, `${slug}.md`);
  if (!fs.existsSync(file)) { refused.push([slug, `no page ${file}`]); continue; }
  const { data } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  const pageBins = new Set(binomialsOf(data.botanical));
  const kept = [];
  for (const m of rec.monographs ?? []) {
    const entry = `${PRINTED_AS[m.name] ?? m.name}, ${m.volume}, ${m.page}`;
    if (!annex2.toLowerCase().includes(entry.toLowerCase())) { refused.push([slug, `Annex 2 has no "${entry}"`]); continue; }
    const wb = String(m.whoBinomial ?? '');
    // An Annex 4 entry reads "Binomial Author [Family] º Monograph, vol, page º ...", and the next
    // entry's monographs only start after ITS "[Family]". So the monographs listed under this
    // binomial are the text between its own closing bracket and the next opening bracket.
    const at = annex4.indexOf(`${wb} `);
    const close = at < 0 ? -1 : annex4.indexOf(']', at);
    const next = close < 0 ? -1 : annex4.indexOf('[', close);
    const listed = close < 0 ? '' : annex4.slice(close, next < 0 ? undefined : next);
    if (!listed.includes(`${m.name}, ${m.volume}, ${m.page}`)) {
      refused.push([slug, `Annex 4 does not list ${m.name} under ${wb}`]); continue;
    }
    const k = wb.toLowerCase();
    if (!pageBins.has(k) && !pageBins.has(SYNONYM.get(k))) {
      refused.push([slug, `page botanical "${data.botanical}" is not ${wb} or a listed synonym`]); continue;
    }
    if (!['same-drug', 'same-plant'].includes(m.basis)) { refused.push([slug, `unknown basis ${m.basis}`]); continue; }
    kept.push({ name: m.name, volume: m.volume, page: m.page, year: m.year, part: m.part, basis: m.basis });
  }
  if (kept.length) out.records[slug] = { kind: rec.kind, monographs: kept };
}

out.note = 'WHO monographs on selected medicinal plants (Vols 1-4): monograph name, volume, first page and year for each page the series covers, matched on the binomials WHO lists in its Vol. 4 cumulative index. Written by scripts/apply-who-monographs.mjs; never edit by hand.';
out.source = 'WHO monographs on selected medicinal plants, Vol. 4 (2009), Annex 2 and Annex 4';
out.records = Object.fromEntries(Object.entries(out.records).sort(([a], [b]) => a.localeCompare(b)));

console.log(`pages with a WHO monograph: ${Object.keys(out.records).length}; refused: ${refused.length}`);
for (const [s, why] of refused) console.log(`  refused ${s}: ${why}`);
if (DRY) process.exit(0);
fs.writeFileSync(path.join('src', 'data', 'who-monographs.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log('wrote src/data/who-monographs.json');
