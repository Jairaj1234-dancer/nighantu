#!/usr/bin/env node
/**
 * Apply data/afi-reread-corrections.json to src/data/composition.json.
 *
 * The composition tables were transcribed from the OCR text layer of the formulary scan. A later
 * re-read of the printed page images found cells the OCR had damaged or dropped: parts printed as
 * "P1." or "?1.", quantities printed as "960 2." or left blank, glosses that were unreadable.
 * Each correction names the row, the field, the value the page showed and the value printed in
 * the book, with the printed page it was read from.
 *
 * Gated: an entry whose old value no longer matches is refused and fails the run, so a correction
 * can never land on a row that has moved. Idempotent: an entry already in place is skipped.
 * A corrected row carries a note saying the cell was read from the printed page, and its
 * row-level illegible flag is cleared only when no cell of the row is still unreadable.
 *
 *   node scripts/apply-reread-corrections.mjs            report what would change
 *   node scripts/apply-reread-corrections.mjs --write    apply it
 */
import fs from 'node:fs';
import path from 'node:path';

const WRITE = process.argv.includes('--write');
const COMPOSITION = path.join('src', 'data', 'composition.json');
const data = JSON.parse(fs.readFileSync(path.join('data', 'afi-reread-corrections.json'), 'utf8'));
const raw = fs.readFileSync(COMPOSITION, 'utf8');
const comp = JSON.parse(raw);

const FIELDS = new Set(['name', 'gloss', 'part', 'quantity']);
const damaged = (v) => /\[illegible/i.test(String(v ?? ''));
const damagedPart = (v) => v != null && String(v).trim() !== '' && (damaged(v) || /[?0-9]/.test(String(v)));

let applied = 0;
let already = 0;
const problems = [];
const touched = new Map();

for (const c of data.corrections) {
  if (!FIELDS.has(c.field)) { problems.push(`${c.slug} #${c.n}: unknown field ${c.field}`); continue; }
  const row = comp.records[c.slug]?.rows?.find((r) => r.n === c.n && !r.structural);
  if (!row) { problems.push(`${c.slug} #${c.n}: no such row`); continue; }
  const cur = row[c.field] ?? null;
  if (cur === c.new) { already += 1; continue; }
  if (cur !== (c.old ?? null)) { problems.push(`${c.slug} #${c.n} ${c.field} is ${JSON.stringify(cur)}, expected ${JSON.stringify(c.old)}`); continue; }
  row[c.field] = c.new;
  applied += 1;
  const key = `${c.slug}#${c.n}`;
  if (!touched.has(key)) touched.set(key, { row, fields: [], source: c.source });
  touched.get(key).fields.push(c.field);
}

for (const { row, fields, source } of touched.values()) {
  const said = `Checked against the printed page, ${source}: the ${fields.join(' and ')} ${fields.length > 1 ? 'are' : 'is'} given as printed there.`;
  // The house style has no dashes of that kind in prose; an older note gets a semicolon instead.
  const prior = row.ocrCorrected ? String(row.ocrCorrected).replace(/\s\u2014\s/g, '; ') : '';
  if (!prior.includes(said)) row.ocrCorrected = prior ? `${prior} ${said}` : said;
  if (row.illegible && !damaged(row.name) && !damaged(row.gloss) && !damaged(row.quantity) && !damagedPart(row.part)
    && row.quantity != null && String(row.quantity).trim() !== '') row.illegible = false;
}

console.log(`${WRITE ? 'applied' : 'would apply'} ${applied} to ${touched.size} rows, already in place ${already}, problems ${problems.length}`);
for (const p of problems) console.error(`  ${p}`);
if (problems.length) process.exit(1);
if (WRITE) {
  fs.writeFileSync(COMPOSITION, `${JSON.stringify(comp, null, raw.startsWith('{\n  ') ? 2 : 0)}${raw.endsWith('\n') ? '\n' : ''}`);
}
