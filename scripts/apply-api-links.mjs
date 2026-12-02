#!/usr/bin/env node
/**
 * Link formulary ingredient rows to their Ayurvedic Pharmacopoeia of India (API) monographs.
 *
 *   node scripts/apply-api-links.mjs <api-links.tsv> [--dry-run]
 *
 * The input is a reviewed table, one row per formulary ingredient row, naming the API
 * monograph that row resolves to. Only rows marked "exact" or "very confident" are taken:
 *  - exact: the printed ingredient name is the monograph's own name, and the plant part the
 *    formulary prints is the part the monograph covers;
 *  - very confident: the same, matched on the synonym the formulary prints beside the name.
 * A name that matches but names a different part (Sigru root bark is not Sigru seed), a name
 * with two candidate monographs, and a row whose identity elsewhere on this site disagrees
 * with the monograph's binomial are all left out by the review, not guessed here.
 *
 * Nothing in the input is trusted as handed over. A link is written only when:
 *  - the formulation has a composition record and its row n carries the same printed name;
 *  - the monograph (volume plus heading, or volume plus name where the scan lost the heading)
 *    is in data/sources/api-botanicals.json, the pattern-extracted index of API Part I,
 *    Volumes I to VI, and its binomial there is the binomial the input states.
 * Refusals are counted and printed.
 */
import fs from 'node:fs';
import path from 'node:path';

const DRY = process.argv.includes('--dry-run');
const IN = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!IN || !fs.existsSync(IN)) { console.error('usage: node scripts/apply-api-links.mjs <api-links.tsv> [--dry-run]'); process.exit(1); }

const comp = JSON.parse(fs.readFileSync(path.join('src', 'data', 'composition.json'), 'utf8')).records;
const api = JSON.parse(fs.readFileSync(path.join('data', 'sources', 'api-botanicals.json'), 'utf8')).records;
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
const byKey = new Map();
for (const r of api) {
  const k = `${r.volume}|${norm(r.heading ?? r.name)}`;
  if (!byKey.has(k)) byKey.set(k, []);
  byKey.get(k).push(r);
}

const [head, ...lines] = fs.readFileSync(IN, 'utf8').split('\n').filter(Boolean);
const cols = head.split('\t');
const at = (cells, c) => cells[cols.indexOf(c)];

const out = {};
const refused = {};
const refuse = (why) => { refused[why] = (refused[why] ?? 0) + 1; };
let written = 0;
for (const line of lines) {
  const c = line.split('\t');
  const confidence = at(c, 'confidence');
  if (confidence !== 'exact' && confidence !== 'very confident') { refuse('not exact or very confident'); continue; }
  const slug = at(c, 'formulation');
  const n = Number(at(c, 'n'));
  const row = comp[slug]?.rows?.find((r) => r.n === n && !r.structural);
  if (!row) { refuse('no such composition row'); continue; }
  if (row.name !== at(c, 'ingredient')) { refuse('printed name differs from the composition row'); continue; }
  const cands = byKey.get(`${at(c, 'api_volume')}|${norm(at(c, 'api_heading'))}`) ?? [];
  const mono = cands.find((r) => r.binomial === at(c, 'api_binomial'));
  if (!mono) { refuse('monograph not in the API index'); continue; }
  out[slug] ??= {};
  out[slug][n] = { volume: mono.volume, title: at(c, 'api_title') };
  written += 1;
}

const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
const doc = {
  note: 'Formulary ingredient rows linked to their Ayurvedic Pharmacopoeia of India monographs. Written by scripts/apply-api-links.mjs; never edit by hand.',
  source: 'The Ayurvedic Pharmacopoeia of India, Part I, Volumes I-VI (Government of India)',
  sourceUrl: 'https://archive.org/details/AyurvedicPharmacopoeiaOfIndiaAllVolume',
  records: sorted,
};
console.log(`written  ${written} rows on ${Object.keys(sorted).length} formulations`);
console.log(`refused  ${JSON.stringify(refused)}`);
if (DRY) process.exit(0);
fs.writeFileSync(path.join('src', 'data', 'api-links.json'), `${JSON.stringify(doc, null, 1)}\n`);
console.log('wrote src/data/api-links.json');
