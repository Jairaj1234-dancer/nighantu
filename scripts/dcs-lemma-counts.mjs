#!/usr/bin/env node
/**
 * Exact occurrence counts of chosen lemmas, per text, across the Digital Corpus of Sanskrit files
 * held locally in sources-private/dcs/<text>/*.conllu (one folder per text).
 *
 * The DCS is by Oliver Hellwig and is published under CC BY 4.0. The CoNLL-U files are not
 * committed. This script writes only lemma ids, text names, file counts and occurrence counts to
 * src/data/dcs-lemma-counts.json, which the lexicon pages render. No verse text is written.
 *
 * A token counts when its LemmaId matches, whatever its case, including as a compound member.
 * Loose files at the top of sources-private/dcs/ are earlier single-file copies of chapters that
 * also sit inside the text folders, so only the folders are read.
 *
 *   node scripts/dcs-lemma-counts.mjs            write src/data/dcs-lemma-counts.json
 *   DCS=/path/to/dcs node scripts/dcs-lemma-counts.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const DCS = process.env.DCS || path.join('sources-private', 'dcs');
const OUT = path.join('src', 'data', 'dcs-lemma-counts.json');
/** The DCS commit the files were fetched at. */
const DCS_COMMIT = '8aeed5a1343d0e48b64eb32af8c00e8c6eb29359';

/** The lemmas a lexicon page shows counts for: the page slug and its DCS lemma id. */
const LEMMAS = [
  { slug: 'agni', lemma: 'agni', lemmaId: '5705' },
];

if (!fs.existsSync(DCS)) {
  console.error(`No DCS files at ${DCS}. Run from a checkout that holds sources-private/dcs/.`);
  process.exit(1);
}

const want = new Map(LEMMAS.map((l) => [l.lemmaId, l.slug]));
const counts = Object.fromEntries(LEMMAS.map((l) => [l.slug, new Map()]));
const texts = [];
let files = 0;

const folders = fs.readdirSync(DCS, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort((a, b) => a.localeCompare(b));

for (const folder of folders) {
  const dir = path.join(DCS, folder);
  const list = fs.readdirSync(dir).filter((f) => f.endsWith('.conllu')).sort();
  if (!list.length) continue;
  let name = folder;
  const abbrs = new Map();
  for (const f of list) {
    files += 1;
    for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
      if (line.startsWith('## text:')) { name = line.slice(8).trim(); continue; }
      if (line.startsWith('## chapter:')) {
        // "Ca, Sū., 1" -> "Ca"; "MuA zu RHT, 1, 1.2" -> "MuA"
        const a = line.slice(11).trim().split(' zu ')[0].split(',')[0].trim();
        abbrs.set(a, (abbrs.get(a) ?? 0) + 1);
        continue;
      }
      if (!line || line[0] === '#') continue;
      const m = /LemmaId=(\d+)/.exec(line);
      if (!m || !want.has(m[1])) continue;
      if (!/^\d+\t/.test(line)) continue;
      const c = counts[want.get(m[1])];
      c.set(folder, (c.get(folder) ?? 0) + 1);
    }
  }
  const abbr = [...abbrs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  texts.push({ folder, text: name, abbr, files: list.length });
}

const byFolder = new Map(texts.map((t) => [t.folder, t]));
const lemmas = {};
for (const l of LEMMAS) {
  const occurrences = [...counts[l.slug]]
    .map(([folder, count]) => ({ text: byFolder.get(folder).text, abbr: byFolder.get(folder).abbr, count }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
  lemmas[l.slug] = {
    lemma: l.lemma,
    lemmaId: l.lemmaId,
    total: occurrences.reduce((n, o) => n + o.count, 0),
    textsWithLemma: occurrences.length,
    occurrences,
  };
}

const doc = {
  source: {
    name: 'Digital Corpus of Sanskrit (DCS), Oliver Hellwig',
    licence: 'CC BY 4.0',
    repo: 'https://github.com/OliverHellwig/sanskrit',
    commit: DCS_COMMIT,
  },
  corpus: { texts: texts.length, files },
  texts: texts.map(({ folder, ...t }) => t),
  lemmas,
};
fs.writeFileSync(OUT, `${JSON.stringify(doc, null, 1)}\n`);
console.log(`${OUT}: ${texts.length} texts, ${files} files, ${LEMMAS.map((l) => `${l.slug} ${lemmas[l.slug].total}`).join(', ')}`);
