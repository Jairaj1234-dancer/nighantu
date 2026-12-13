/**
 * Charaka Samhita citations: read them, and link them to Charaka Samhita Online (CSO).
 *
 * parseCitation() turns the forms the site's text uses ("Ca. Su. 1.57", "Ca.Vi.8/95",
 * "Charaka Samhita, Sutrasthana 26", "Caraka Cikitsā 1.4") into { sthana, chapter, verse, verseTo }.
 * csoUrl() turns that into the chapter's CSO page, plus the section heading under which the verse
 * first appears (src/data/cso-map.json). CSO has no per-verse anchors, so no anchor is invented:
 * a verse that is not in the map links to the chapter.
 *
 * csoSegments() is what pages use. It links a citation only when src/data/cso-cites.json lists it
 * for that file and record, so an ambiguous string ("Sutrasthana 21", with no text named) is never
 * guessed at, and the same words in a passage about another text stay plain.
 *
 * Link only: CSO's translation is CC BY-NC-SA and nothing of it is copied onto this site.
 */
import MAP from '../data/cso-map.json' with { type: 'json' };
import CITES from '../data/cso-cites.json' with { type: 'json' };

const STHANA = [
  ['sutra', 'S[uū]t(?:ra)?|S[uū]'],
  ['nidana', 'Nid(?:[aā]na)?|Ni'],
  ['vimana', 'Vim(?:[aā]na)?|Vi'],
  ['sharira', '(?:Sh|Ś|S)[aā]r[iī]ra|Sh[aā]|Ś[aā]|S[aā]|Sh'],
  ['indriya', 'Ind(?:riya)?|In'],
  ['chikitsa', 'C(?:h)?ikits[aā]|Chi|Cik|Ci'],
  ['kalpa', 'Kalpa|Ka'],
  ['siddhi', 'Siddhi|Sid|Si'],
];
const FULL = [
  ['sutra', 'S[uū]tra'],
  ['nidana', 'Nid[aā]na'],
  ['vimana', 'Vim[aā]na'],
  ['sharira', '(?:Sh|Ś|S)[aā]r[iī]ra'],
  ['indriya', 'Indriya'],
  ['chikitsa', 'C(?:h)?ikits[aā]'],
  ['kalpa', 'Kalpa'],
  ['siddhi', 'Siddhi'],
];
const group = (list) => list.map(([n, p]) => `(?<${n}>${p})`).join('|');
const PRE = '(?:Charaka|Caraka|Charak|Ca|Ch|CS|C\\.S\\.)(?:[ ,]+(?:Samhita|Saṃhitā|Saṁhitā|Samhitā))?';
const NUM = '(?<ch>\\d{1,2})(?:\\s*[.:/,]\\s*(?<v>\\d{1,3})(?:\\s*[-–]\\s*(?<v2>\\d{1,3}))?)?';
const SUF = '(?:[ -]?sth[aā]na[mṃ]?)?';
/** A text prefix (Charaka, Caraka, Ca., CS), a sthana, a chapter and an optional verse or range. */
const PREFIXED = new RegExp(`^${PRE}[\\s.,(]*(?:${group(STHANA)})${SUF}\\.?[\\s,]*(?:(?:chapter|ch\\.|adhy[aā]ya)\\s*)?${NUM}$`);
/** A sthana written out in full ("Vimanasthana 8.95"); the text it belongs to is decided by the link table. */
const SPELLED = new RegExp(`^(?:${group(FULL)})[ -]?sth[aā]na[mṃ]?[\\s,]*(?:(?:chapter|ch\\.|adhy[aā]ya)\\s*)?${NUM}$`, 'i');

/** Parse one citation string. Returns null unless the whole string is one citation. */
export function parseCitation(text) {
  const s = String(text ?? '').trim();
  const m = PREFIXED.exec(s) ?? SPELLED.exec(s);
  if (!m) return null;
  const sthana = STHANA.map(([n]) => n).find((n) => m.groups[n]);
  const chapter = Number(m.groups.ch);
  const verse = m.groups.v ? Number(m.groups.v) : null;
  const verseTo = m.groups.v2 ? Number(m.groups.v2) : null;
  return { sthana, chapter, verse, verseTo };
}

/** The CSO page for a chapter, with the section anchor for a verse where the map has one. */
export function csoUrl(cite) {
  if (!cite) return null;
  const ch = MAP.chapters[`${cite.sthana}/${cite.chapter}`];
  if (!ch) return null;
  const page = `${MAP.base}${ch.page}`;
  if (cite.verse == null) return page;
  const sec = ch.sections.find(([from, to]) => from <= cite.verse && cite.verse <= to);
  return sec ? `${page}#${sec[2]}` : page;
}

/** The chapter's DOI and name, for a "read the text" line. */
export const csoChapter = (sthana, chapter) => MAP.chapters[`${sthana}/${chapter}`] ?? null;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cache = new Map();
function matcherFor(from, id) {
  const key = `${from}#${id}`;
  if (cache.has(key)) return cache.get(key);
  const texts = CITES.links?.[from]?.[id] ?? [];
  let re = null;
  if (texts.length) {
    const alts = [...new Set(texts)].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
    // Not inside a longer word, number or range: "Ca.Su.1.44" must not match the start of "Ca.Su.1.44-45".
    re = new RegExp(`(?<![A-Za-z0-9])(?:${alts})(?![0-9]|[.:/–-]\\s*[0-9])`, 'g');
  }
  cache.set(key, re);
  return re;
}

/**
 * Split a string into plain and linked parts: [{ text }, { text, href }].
 * `from` is the repository path of the file the string was written in; `id` the record (or '*').
 */
export function csoSegments(text, from, id = '*') {
  const s = String(text ?? '');
  const re = matcherFor(from, id);
  if (!re || !s) return [{ text: s }];
  const out = [];
  let last = 0;
  for (const m of s.matchAll(re)) {
    const href = csoUrl(parseCitation(m[0]));
    if (!href) continue;
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[0], href });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out.length ? out : [{ text: s }];
}

export const CSO_TITLE = 'Opens this chapter on Charaka Samhita Online (CC BY-NC-SA 4.0)';
