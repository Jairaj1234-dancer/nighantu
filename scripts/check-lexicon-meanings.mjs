#!/usr/bin/env node
/**
 * Gate for src/data/lexicon-meanings.json: the one-sentence meanings that open a lexicon page.
 *
 *   node scripts/check-lexicon-meanings.mjs          check, exit 1 on any refusal
 *
 * A lexicon page whose term has no usable WHO description opened by saying only that the WHO
 * "keeps it untranslated", or that the term "is an Ayurvedic technical term". Neither says what
 * the word means. lexicon-meanings.json supplies that sentence in this project's own words.
 *
 * Every sentence has to stand on a classical passage that is already on the term's own record and
 * already checked there, so each entry carries a `cite` ("Charaka Samhita, Sutrasthana 26") and this
 * script refuses any cite that does not match one of the record's `classical` entries by text,
 * section and chapter. It also refuses:
 *   - a slug that is not a lexicon record;
 *   - a sentence that does not begin with the term, so the page answers first;
 *   - an em dash (U+2014), which the house style does not use;
 *   - therapeutic-claim verbs ("treats", "cures", "heals", "prevents") and the word "safe";
 *   - a sentence over 60 words, which stops being an opener.
 *
 * Nothing here writes. The page reads the file directly; this is the check that runs before it.
 */
import fs from 'node:fs';
import path from 'node:path';

const LEX = JSON.parse(fs.readFileSync(path.join('src', 'data', 'lexicon.json'), 'utf8'));
const MEAN = JSON.parse(fs.readFileSync(path.join('src', 'data', 'lexicon-meanings.json'), 'utf8'));
const records = new Map(LEX.records.map((r) => [r.slug, r]));

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// Transliteration variants that name the same text or section.
const canon = (s) => fold(s)
  .replace(/\bcaraka\b/g, 'charaka').replace(/\bsusruta\b/g, 'sushruta').replace(/\bastanga\b/g, 'ashtanga')
  .replace(/\bhrdaya\b/g, 'hridaya').replace(/\bsarngadhara\b|\bsharngadhara\b/g, 'sharngadhara')
  .replace(/\bsamhita\b/g, 'samhita')
  .replace(/\b(sutra|nidana|vimana|sharira|sarira|cikitsa|chikitsa|kalpa|siddhi|indriya) sthana\b/g, '$1sthana')
  .replace(/\bsarirasthana\b/g, 'sharirasthana').replace(/\bchikitsasthana\b/g, 'cikitsasthana');
const firstToken = (s) => {
  const t = canon(s);
  return (t.match(/\b([0-9]+)\b/) ?? t.match(/^(?:lesson )?([ivxlc]+)\b/) ?? [])[1] ?? t.split(' ')[0];
};

function matches(cite, c) {
  const [text, where = ''] = cite.split(/,\s*/);
  const ws = canon(where).split(' ');
  const chapter = ws.length > 1 ? ws[ws.length - 1] : '';
  const sthana = ws.length > 1 ? ws.slice(0, -1).join(' ') : ws[0];
  const ct = canon(c.text);
  if (!ct.startsWith(canon(text).split(' ')[0])) return false;
  if (sthana && !canon(c.sthana).replace(/\s/g, '').startsWith(sthana.replace(/\s/g, '').slice(0, 6))) return false;
  if (chapter && firstToken(c.chapter) !== chapter) return false;
  return true;
}

const BANNED = /\b(treats?|treating|cures?|cured|curing|heals?|healing|prevents?|safe|safely)\b/i;
const refusals = [];
let ok = 0;
for (const [slug, e] of Object.entries(MEAN.records ?? {})) {
  const r = records.get(slug);
  const why = [];
  if (!r) why.push('no such lexicon record');
  const m = String(e.meaning ?? '');
  if (!m) why.push('empty meaning');
  if (m.includes('\u2014')) why.push('em dash');
  if (BANNED.test(m)) why.push(`claim word "${m.match(BANNED)[0]}"`);
  if (m.split(/\s+/).length > 60) why.push('over 60 words');
  if (r) {
    const names = [r.slug.replace(/-/g, ' '), r.iast, ...(r.alternates ?? [])].map(fold).filter(Boolean);
    const lead = fold(m).replace(/\s/g, '');
    if (!names.some((n) => lead.startsWith(n.replace(/\s/g, '').slice(0, Math.min(6, n.replace(/\s/g, '').length)))))
      why.push('does not open with the term');
    if (e.cite && !(r.classical ?? []).some((c) => matches(e.cite, c)))
      why.push(`cite "${e.cite}" matches none of the record's ${(r.classical ?? []).length} classical entries`);
  }
  if (why.length) refusals.push(`${slug}: ${why.join('; ')}`);
  else ok += 1;
}

console.log(`lexicon meanings: ${ok} accepted, ${refusals.length} refused`);
for (const x of refusals) console.log(`  REFUSED ${x}`);
process.exit(refusals.length ? 1 : 0);
