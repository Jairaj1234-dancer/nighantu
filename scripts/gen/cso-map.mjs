#!/usr/bin/env node
/**
 * Build src/data/cso-map.json: where each Charaka Samhita chapter lives on Charaka Samhita Online
 * (carakasamhitaonline.com), and which section heading on that page holds a given verse.
 *
 * CSO pages have no per-verse anchors. Verses are marked in the text as [n], and the only anchors
 * are section headings, so a verse link is the chapter page plus the heading under which the verse
 * first appears. The map stores page titles, DOIs and heading anchors only: names, not text. CSO's
 * translation is CC BY-NC-SA and is never copied here; the site links to it.
 *
 * Inputs (tab-separated, read from a local working folder given by CSO_TABLES):
 *   cso-chapters.tsv            sthana, chapter_no, chapter_name_iast, cso_page_title, cso_url, doi, ...
 *   cso-verse-first-anchor.tsv  sthana, chapter_no, verse, anchor
 *
 *   CSO_TABLES=/path/to/tables node scripts/gen/cso-map.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.env.CSO_TABLES;
if (!DIR) { console.error('Set CSO_TABLES to the folder holding cso-chapters.tsv and cso-verse-first-anchor.tsv'); process.exit(1); }
const OUT = path.join('src', 'data', 'cso-map.json');

const tsv = (f) => {
  const [head, ...rows] = fs.readFileSync(path.join(DIR, f), 'utf8').trimEnd().split('\n').map((l) => l.split('\t'));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};

/** Percent-encode an anchor the way the chapter URLs were recorded: keep letters, digits and _.-~,()' */
const quote = (s) => [...Buffer.from(s, 'utf8')].map((b) => {
  const c = String.fromCharCode(b);
  return /[A-Za-z0-9_.\-~,()']/.test(c) && b < 128 ? c : `%${b.toString(16).toUpperCase().padStart(2, '0')}`;
}).join('');

const chapters = {};
for (const r of tsv('cso-chapters.tsv')) {
  const key = `${r.sthana.toLowerCase()}/${Number(r.chapter_no)}`;
  const url = new URL(r.cso_url);
  chapters[key] = {
    name: r.chapter_name_iast,
    page: url.pathname.replace(/^\/index\.php\//, ''),
    doi: r.doi.split(/\s+/).find((d) => /\.s0\d\.\d+$/.test(d)) ?? r.doi.split(/\s+/)[0] ?? '',
    sections: [],
  };
}

const byChapter = new Map();
for (const r of tsv('cso-verse-first-anchor.tsv')) {
  const key = `${r.sthana.toLowerCase()}/${Number(r.chapter_no)}`;
  if (!byChapter.has(key)) byChapter.set(key, []);
  byChapter.get(key).push([Number(r.verse), quote(r.anchor)]);
}
for (const [key, verses] of byChapter) {
  if (!chapters[key]) continue;
  verses.sort((a, b) => a[0] - b[0]);
  const out = chapters[key].sections;
  for (const [v, a] of verses) {
    const last = out[out.length - 1];
    if (last && last[2] === a && last[1] === v - 1) last[1] = v;
    else out.push([v, v, a]);
  }
}

const doc = {
  about: 'Charaka Samhita chapters on Charaka Samhita Online (carakasamhitaonline.com): page title, DOI, and the section heading under which each verse first appears. Names only; the CC BY-NC-SA translation is linked, not copied. Built by scripts/gen/cso-map.mjs.',
  base: 'https://www.carakasamhitaonline.com/index.php/',
  licence: 'CC BY-NC-SA 4.0 (Charak Samhita New Edition)',
  chapters,
};
// One line per chapter keeps the file small and its diffs readable. sections: [fromVerse, toVerse, anchor].
const lines = Object.entries(chapters).map(([k, c]) => `    ${JSON.stringify(k)}: ${JSON.stringify(c)}`);
const head = JSON.stringify({ ...doc, chapters: {} }, null, 2).replace(/"chapters": \{\}\n\}$/, '');
fs.writeFileSync(OUT, `${head}"chapters": {\n${lines.join(',\n')}\n  }\n}\n`);
JSON.parse(fs.readFileSync(OUT, 'utf8'));
console.log(`wrote ${OUT}: ${Object.keys(chapters).length} chapters, ${Object.values(chapters).reduce((n, c) => n + c.sections.length, 0)} verse ranges`);
