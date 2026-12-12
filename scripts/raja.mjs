#!/usr/bin/env node
// Build measurement/raja/{toc,entries}.json from the DCS CoNLL-U text of the Rajanighantu.
// Run from a checkout that holds sources-private/dcs and measurement/: node scripts/raja.mjs
// TEXT=madanapala builds measurement/madanapala/ from the Madanapalanighantu files the same way.
// Parser core copied from scripts/paryaya.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { asciiKey } from './lib/devanagari.mjs';
const MAIN = process.env.ATLAS_MAIN || '.';
const DCS = path.join(MAIN, 'sources-private', 'dcs');
const MPN = process.env.TEXT === 'madanapala';
const OUT = process.env.OUT || path.join(MAIN, 'measurement', MPN ? 'madanapala' : 'raja');

// ------------------------------------------------------------------ vocabulary
/**
 * Loose key for comparing a name across sources that spell it differently: diacritics folded,
 * then the common romanisations of one sound collapsed (ch/c, sh/s, w/v, ri/r) and doubled
 * letters collapsed. Final vowels are kept: dropping them made vasu match vasa and vrddhi match
 * vrddha, which are different words. Used for matching only; the published form is the DCS lemma.
 */
const fold = (s) => asciiKey(s)
  .replace(/chh/g, 'ch').replace(/ch/g, 'c').replace(/sh/g, 's').replace(/w/g, 'v')
  .replace(/ri/g, 'r').replace(/ee/g, 'i').replace(/oo/g, 'u')
  .replace(/(.)\1+/g, '$1');
/**
 * One name in its masculine and feminine stems ("amalaka", "amalaki"; "syama", "syama") is one
 * key: a final a, a-long or i-long is set aside. Short final i and u are kept, so vasu and vasa,
 * or vrddhi and vrddha, stay apart.
 */
const lk = (s) => {
  const t = String(s ?? '').normalize('NFC').trim();
  return /[aāī]$/.test(t) ? `${fold(t.slice(0, -1))}0` : fold(t);
};
/** Pharmacopoeia names are printed without length marks: a final i there is usually i-long. */
const apiKey = (s) => lk(String(s ?? '').normalize('NFC').trim().replace(/i$/, 'ī'));

/** Taste, quality, potency and dosha words: a half-verse with two of these describes properties. */
const PROP = new Set([
  'madhura', 'svādu', 'amla', 'lavaṇa', 'kaṭu', 'kaṭuka', 'tikta', 'kaṣāya', 'guru', 'laghu', 'laghvī',
  'snigdha', 'rūkṣa', 'uṣṇa', 'śīta', 'śītala', 'tīkṣṇa', 'sara', 'picchila', 'viśada', 'sūkṣma', 'vīrya',
  'vipāka', 'pāka', 'dīpana', 'pācana', 'rucya', 'rucikara', 'vṛṣya', 'balya', 'medhya', 'grāhin',
  'saṃgrāhin', 'bhedana', 'recana', 'hṛdya', 'vātala', 'pittala', 'kaphala', 'doṣa', 'tridoṣa',
  'vāta', 'pitta', 'kapha', 'śleṣman', 'anila', 'marut', 'samīraṇa', 'pavana', 'vāyu', 'agnidīpana',
  'svādupāka', 'kaṭupāka', 'kaṣāyoṣṇa', 'snigdhoṣṇa', 'tiktoṣṇa', 'gurūṣṇa', 'laghūṣṇa',
]);
/** Compounds of taste and quality words ("svādutikta", "kaṣāyoṣṇa"). */
const PROP_COMPOUND = /^(svādu|madhura|tikta|kaṭu|kaṣāya|amla|lavaṇa|uṣṇa|śīta|guru|laghu|snigdha|rūkṣa|tīkṣṇa)(svādu|madhura|tikta|kaṭu|kaṣāya|kaṣāyā|amla|lavaṇa|uṣṇa|oṣṇa|śīta|guru|laghu|snigdha|rūkṣa|tīkṣṇa|pāka|vīrya|rasa)/;
/** Word endings that state an action ("-nut", "-ghna", "-hara", "-kara"): property, not name. */
const ACTION_ANY = /(nut|ghna|ghnī|hara|harī|hārin|hāriṇī|jit|apaha|nāśana|nāśanī|nāśinī|kara|karī|kṛt|prada|pradā|vardhana|vardhanī|śamana|śamanī)$/;
const DOSHA = /(vāta|pitta|kapha|śleṣm|anila|marut|samīra|pavana|tridoṣ|doṣa)/;
/** Finite verbs that only introduce a list ("is called", "is known", "may be"). */
const LIST_VERBS = new Set(['as', 'bhū', 'vac', 'kathay', 'jñā', 'smṛ', 'kīrtay', 'pracakṣ', 'ācakṣ', 'abhidhā', 'nigad']);
/** Not names: pronouns, numbers, plant parts, list vocabulary. */
const STOP = new Set([
  'tad', 'idam', 'yad', 'dvitīya', 'tṛtīya', 'aparā', 'anyā', 'etad', 'adas', 'anya', 'apara', 'para', 'eka', 'dvi', 'tri', 'catur', 'sarva', 'ādi',
  'nāman', 'saṃjñā', 'abhidhā', 'abhidhāna', 'āhvaya', 'āhva', 'hvaya', 'bheda', 'jāti', 'prakāra', 'dvaya',
  'dvitaya', 'traya', 'varga', 'guṇa', 'rasa', 'karman', 'mūla', 'kanda', 'patra', 'pattra', 'phala',
  'puṣpa', 'bīja', 'tvac', 'sāra', 'niryāsa', 'cūrṇa', 'svarasa', 'kvātha', 'auṣadha', 'dravya', 'vṛkṣa',
  'latā', 'gulma', 'vīrudh', 'tṛṇa', 'śāka', 'kṣupa', 'deśa', 'pradeśa', 'loka', 'bhiṣaj', 'vaidya',
  'roga', 'vyādhi', 'āmaya', 'doṣa', 'nara', 'puruṣa', 'strī', 'jana',
]);
/** Number words, for checking a list against the count the text itself states. */
const NUMBER = {
  dvi: 2, tri: 3, catur: 4, pañcan: 5, ṣaṣ: 6, saptan: 7, aṣṭan: 8, navan: 9, daśan: 10, ekādaśan: 11,
  dvādaśan: 12, trayodaśan: 13, caturdaśan: 14, pañcadaśan: 15, ṣoḍaśan: 16, saptadaśan: 17, aṣṭādaśan: 18,
  ūnaviṃśati: 19, ekonaviṃśati: 19, viṃśati: 20, ekaviṃśati: 21, dvāviṃśati: 22, trayoviṃśati: 23,
  caturviṃśati: 24, pañcaviṃśati: 25, ṣaḍviṃśati: 26, saptaviṃśati: 27, aṣṭāviṃśati: 28, ūnatriṃśat: 29,
  ūnatriṃśati: 29, triṃśat: 30, ekatriṃśat: 31, dvātriṃśat: 32, trayastriṃśat: 33, dviviṃśati: 22,
};
const COUNT_WORD = /(āhvaya|āhva|hvaya|abhidh|nāman|nāma$|saṃjñ|saṃkhy|viṃśati|triṃśat|daśa$|daśan)/;

/**
 * Names built on a disease or an action are held back (claims rule). Two tests:
 *  - a disease stem anywhere in the name;
 *  - an action ending ("-ghna", "-nasini", "-ari" ...) attached to a disease or dosha stem,
 *    or one of the unambiguous action endings on its own.
 */
const DISEASE = /(āmavair|āmaghn|āmahar|jantuhan|jantughn|jvar|kuṣṭh|kṛmi|krimi|kāsa|kāsaghn|śvās|prameh|meha|arśa|arśo|gulmaghn|gulmaket|śūla|vraṇ|pāṇḍu(?!r)|kāmal|raktapitt|atisār|grahaṇ|udar|śoth|śoph|unmād|apasmār|kṣaya|yakṣm|visarp|viṣaghn|galagaṇḍ|gaṇḍamāl|plīh|dadru|kaṇḍū|pāma|vicarc|chardi|tṛṣṇāghn|hikk|mūrcch|bhagandar|ślīpad|vātarakt|āmavāt|mūtrakṛcch|aśmari|aśmarī|netrarog|śirorog|kaphaghn|rog|vyādh|āmay|gad$|gadāri|garāri|viṣāri|viṣahan|viṣaghna|sarpaviṣ)/;
const ACTION_STRONG = /(ghna|ghnī|hanana|hananī|nāśana|nāśanī|nāśinī|apaha|sūdana|sūdanī|hantṛ|hantrī|vināśin|vināśinī|praśamana|praśamanī|śodhana|śodhanī|bhedana|bhedanī)$/;
const ACTION_WEAK = /(ari|āri|ripu|jit|dviṣ|vairin|śatru|antaka|hara|harī|hārin|hāriṇī|hṛt|mardana|mardanī)$/;
function heldBack(name) {
  if (DISEASE.test(name)) return 'disease word';
  if (ACTION_STRONG.test(name)) return 'action word';
  if (ACTION_WEAK.test(name) && DOSHA.test(name)) return 'action word';
  return '';
}

// ------------------------------------------------------------------ parse CoNLL-U
function parseFile(file) {
  const lines = [];
  let cur = null;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    if (raw.startsWith('# text = ')) { cur = { text: raw.slice(9), verse: '', sub: '', tokens: [] }; lines.push(cur); continue; }
    if (!cur) continue;
    if (raw.startsWith('# sent_counter = ')) { cur.verse = raw.split('=')[1].trim(); continue; }
    if (raw.startsWith('# sent_subcounter = ')) { cur.sub = raw.split('=')[1].trim(); continue; }
    if (!/^\d+\t/.test(raw)) continue; // multiword ranges ("1-2") and comments
    const c = raw.split('\t');
    const feats = Object.fromEntries((c[5] === '_' || !c[5] ? [] : c[5].split('|')).map((kv) => kv.split('=')));
    cur.tokens.push({ form: c[1], lemma: c[2], upos: c[3], feats });
  }
  return lines;
}

/** Nominative names in a half-verse, compound members joined to the word they qualify. */
/** "Nine kinds of poison", "seven kinds of haritaki": a list of kinds, not of names. */
const KINDS = /(bheda|jāti|prakāra|vidha)$/;
/**
 * Words the DCS tags as adjectives inside a list ("tad ardram", "when fresh"). Kept when a second
 * witness gives them as a name; dropped from a single-witness list, where nothing else vouches.
 */
const ADJECTIVES = new Set();
function namesOf(line) {
  const out = [];
  let chain = [];
  for (const t of line.tokens) {
    const nominal = ['NOUN', 'ADJ', 'PROPN'].includes(t.upos) && t.feats.VerbForm === undefined;
    if (nominal && t.feats.Case === 'Cpd') { chain.push(t.lemma); continue; }
    if (nominal && (t.feats.Case === 'Nom' || t.feats.Case === undefined)) {
      // Compound members are joined only where no sandhi is needed at the seam; anything else
      // would print a spelling the text does not have. Agreement filters any that slip through.
      let name = t.lemma;
      const chainUsed = chain.length > 0;
      if (chain.length) {
        const all = [...chain, t.lemma];
        const clean = all.every((m, i) => i === 0 || !(/[aāiīuūṛeo]$/.test(all[i - 1]) && /^[aāiīuūṛeo]/.test(m)));
        name = clean ? all.join('') : '';
      }
      chain = [];
      if (name && KINDS.test(name)) { line.kinds = true; chain = []; continue; }
      if (name && name.length >= 3 && !STOP.has(name) && !PROP.has(name) && !COUNT_WORD.test(name)) {
        if (t.upos === 'ADJ' && !chainUsed) ADJECTIVES.add(name);
        out.push(name);
      }
      continue;
    }
    chain = [];
  }
  return out;
}

function classify(line) {
  let score = 0;
  let finite = false;
  let nouns = 0; let obliques = 0;
  for (const t of line.tokens) {
    if (PROP.has(t.lemma) || PROP_COMPOUND.test(t.lemma)) score += 1;
    else if (t.feats.Case !== 'Cpd' && (DOSHA.test(t.lemma) || ACTION_ANY.test(t.lemma))) score += 1;
    if (t.upos === 'VERB' && t.feats.Person && !LIST_VERBS.has(t.lemma)) finite = true;
    if (['NOUN', 'ADJ', 'PROPN'].includes(t.upos) && t.feats.Case && t.feats.Case !== 'Cpd') {
      nouns += 1;
      if (!['Nom', 'Voc'].includes(t.feats.Case)) obliques += 1;
    }
  }
  const names = namesOf(line);
  const first = line.tokens.find((t) => !['CONJ', 'ADV', 'PART'].includes(t.upos));
  const startsKind = !!first && ['anya', 'apara', 'dvitīya', 'tṛtīya'].includes(first.lemma);
  const counts = line.tokens.some((t) => COUNT_WORD.test(t.lemma) || t.upos === 'NUM');
  // "dvi-vimsatih" is parsed as two numerals, the first a compound member: 2 + 20 = 22.
  let stated = null;
  for (let i = 0; i < line.tokens.length; i += 1) {
    const n = NUMBER[line.tokens[i].lemma] ?? (line.tokens[i].lemma === 'eka' ? 1 : undefined);
    if (n === undefined) continue;
    const next = NUMBER[line.tokens[i + 1]?.lemma];
    stated = line.tokens[i].feats.Case === 'Cpd' && next >= 20 ? n + next : n;
    break;
  }
  if (finite || score >= 2 || obliques * 2 > nouns) return { kind: 'break', names: [] };
  if (!names.length) return { kind: 'break', names: [] };
  return { kind: 'names', names, startsKind, counts, stated };
}

/** Synonym lists: maximal runs of name half-verses, cut at property verses and at "another kind". */
function runsOf(lines, meta) {
  const runs = [];
  let run = null;
  const close = () => { if (run && run.items.length) runs.push(run); run = null; };
  for (const line of lines) {
    const c = classify(line);
    if (c.kind !== 'names') {
      // The verse after a list usually opens its properties with the headword ("tulasi katuka
      // tikta ..."). Kept so a single-witness list can be checked for having stayed in one entry.
      if (run) run.next = line.tokens.find((t) => ['NOUN', 'ADJ', 'PROPN'].includes(t.upos))?.lemma ?? '';
      close();
      continue;
    }
    if (run && c.startsKind) close();
    if (!run) run = { ...meta, items: [] };
    run.items.push({ verse: line.verse, sub: line.sub, names: c.names });
    if (line.kinds) run.kinds = true;
    if (c.counts) { run.stated = c.stated; close(); } // "... these are its twelve names"
  }
  close();
  // Each lexicon chapter opens with a contents list of its headwords, which parses exactly like
  // a synonym list. Drop half-verses whose names are mostly other entries' headwords.
  const heads = new Set(runs.map((r) => r.items[0].names[0]));
  for (const r of runs) {
    r.items = r.items.filter((it) => {
      const own = it === r.items[0] ? 1 : 0;
      const hits = it.names.filter((n) => heads.has(n)).length - own;
      return !(it.names.length >= 3 && hits * 5 >= it.names.length * 3);
    });
  }
  const firstVerse = lines[0]?.verse;
  return runs.filter((r) => r.items.length).map((r) => ({
    ...r, head: r.items[0].names[0], opensChapter: r.items[0].verse === firstVerse,
  }));
}


// ------------------------------------------------------------------ chapters
const F = (s) => (MPN ? `Madanapālanighaṇṭu-${s}.conllu` : `Rājanighaṇṭu-${s}.conllu`);
const DCS_COMMIT = '8aeed5a1343d0e48b64eb32af8c00e8c6eb29359';
const DCS_DIR = MPN ? 'Madanap%C4%81lanigha%E1%B9%87%E1%B9%ADu' : 'R%C4%81janigha%E1%B9%87%E1%B9%ADu';
const DCS_URL = (file) => `https://github.com/OliverHellwig/sanskrit/blob/${DCS_COMMIT}/dcs/data/conllu/files/${DCS_DIR}/${encodeURIComponent(file)}`;
// number = the ordinal the chapter's own closing verse (colophon) states, where DCS has it.
let VARGAS = [
  [0, 'Maṅgalācaraṇa (opening benediction)', ['0000-RājNigh, 0-214'], 'front', 'front matter, no colophon ordinal'],
  [0, 'Granthārambha (introduction, method)', ['0001-RājNigh, Gr.-59'], 'front', 'front matter, no colophon ordinal'],
  [1, 'Ānūpādi varga', ['0002-RājNigh, 2-215'], 'lands', 'colophon: ādimaḥ (first)'],
  [2, 'Dharaṇyādi varga', ['0003-RājNigh, Dharaṇyādivarga-227'], 'terms', 'no colophon in DCS; chapter ends on plant-part vocabulary, so DCS copy may be incomplete; number from the order of the 23-varga list in secondary sources'],
  [3, 'Guḍūcyādi varga', ['0004-RājNigh, Guḍ-235'], 'dravya', 'colophon: tārtīyīkatayā (third)'],
  [4, 'Śatāhvādi varga', ['0007-RājNigh, Śat.-236'], 'dravya', 'colophon: turyaḥ (fourth); DCS file order puts it after Pippalyādi'],
  [5, 'Parpaṭādi varga', ['0005-RājNigh, Parp.-238'], 'dravya', 'colophon: pañcamaḥ (fifth)'],
  [6, 'Pippalyādi varga', ['0006-RājNigh, Pipp.-241'], 'dravya', 'colophon: ṣaṣṭhaḥ (sixth)'],
  [7, 'Mūlakādi varga', ['0008-RājNigh, Mūl.-261'], 'dravya', 'colophon: saptamaḥ (seventh)'],
  [8, 'Śālmalyādi varga', ['0009-RājNigh, Śālm.-268'], 'dravya', 'colophon: vasubhiḥ (eight)'],
  [9, 'Prabhadrādi varga', ['0010-RājNigh, Prabh-273'], 'dravya', 'colophon: navamaḥ (ninth)'],
  [10, 'Karavīrādi varga', ['0011-RājNigh, Kar.-278'], 'dravya', 'colophon: daśamaḥ (tenth)'],
  [11, 'Āmrādi varga', ['0012-RājNigh, Āmr-284'], 'dravya', 'colophon: ekādaśaḥ (eleventh)'],
  [12, 'Candanādi varga', ['0013-RājNigh, 12-305'], 'dravya', 'DCS chapter label 12; colophon names Candanādi but its ordinal word is cut off in the DCS line'],
  [13, 'Suvarṇādi varga', ['0014-RājNigh, 13-587'], 'dravya', 'colophon: trayodaśatayā (thirteenth)'],
  [14, 'Pānīyādi varga', ['0015-RājNigh, Pānīyādivarga-1361'], 'dravya', 'colophon: manumitaḥ (fourteen)'],
  [15, 'Kṣīrādi varga', ['0016-RājNigh, Kṣīrādivarga-1874'], 'dravya', 'colophon: tithimitaḥ (fifteen)'],
  [16, 'Śālyādi varga', ['0017-RājNigh, Śālyādivarga-1898'], 'dravya', 'colophon: ṣoḍaśaḥ (sixteenth); called dhānya varga in the colophon'],
  [17, 'Māṃsādi varga', ['0018-RājNigh, Māṃsādivarga-1922'], 'dravya', 'colophon: saptadaśaḥ (seventeenth)'],
  [18, 'Manuṣyādi varga', ['0019-RājNigh, Manuṣyādivargaḥ-1931'], 'people', 'colophon: aṣṭādaśāṅkaḥ (eighteenth)'],
  [19, 'Siṃhādi varga', ['0020-RājNigh, Siṃhādivarga-1946'], 'animals', 'colophon: ekonaviṃśaḥ (nineteenth)'],
  [20, 'Rogādi varga', ['0021-RājNigh, Rogādivarga-1979'], 'diseases', 'colophon: viṃśatitamaḥ (twentieth); called gadādi in the colophon'],
  [21, 'Sattvādi varga', ['0022-RājNigh, Sattvādivarga-1992'], 'qualities', 'colophon: ekaviṃśaḥ (twenty-first)'],
  [22, 'Miśrakādi varga', ['0023-RājNigh, Miśrakādivarga-1998'], 'groups', 'colophon: dvāviṃśaḥ (twenty-second)'],
  [23, 'Ekārthādi varga', ['0024-RājNigh, Ekārthādivarga, Ekārthavarga-2011', '0025-RājNigh, Ekārthādivarga, Dvyarthāḥ-2012', '0026-RājNigh, Ekārthādivarga, Tryarthāḥ-2016', '0027-RājNigh, Ekārthādivarga, Caturarthāḥ-2022', '0028-RājNigh, Ekārthādivarga, Pañcārthāḥ-2023', '0029-RājNigh, Ekārthādivarga, Ṣaḍarthāḥ-2024', '0030-RājNigh, Ekārthādivarga, Saptārthāḥ-2025', '0031-RājNigh, Ekārthādivarga, Aṣṭārthāḥ-2026', '0032-RājNigh, Ekārthādivarga, Navārthāḥ-2027', '0033-RājNigh, Ekārthādivarga, Daśārthāḥ-2028', '0034-RājNigh, Ekārthādivarga, Ekādaśārthāḥ-2029'], 'homonyms', 'no colophon in DCS; the last varga in secondary 23-varga lists'],
];
// Madanapalanighantu: DCS holds three of its thirteen vargas. Numbers are the ordinals the
// colophons state (vargas 1 and 4 name the chapter in the closing verse, varga 2 states dvitiya).
if (MPN) VARGAS = [
  [1, 'Abhayādi varga', ['0000-MPālNigh, Abhayādivarga-2430'], 'dravya', 'colophon names the Abhayādi varga; first in the 13-varga list'],
  [2, 'Śuṇṭhyādi varga', ['0001-MPālNigh, 2-4587'], 'dravya', 'colophon: dvitīyaḥ (second)'],
  [4, 'Suvarṇādi varga', ['0002-MPālNigh, 4-5141'], 'dravya', 'colophon names the Suvarṇa varga; DCS chapter label 4'],
];
const TEXT_NAME = MPN ? 'Madanapala Nighantu' : 'Raja Nighantu';

// ------------------------------------------------------------------ site pages
const herbs = new Map();
for (const f of fs.readdirSync(path.join('content', 'herb'))) {
  const txt = fs.readFileSync(path.join('content', 'herb', f), 'utf8');
  const title = (txt.match(/^title: "(.*)"$/m) || [])[1] || '';
  const sk = ((txt.match(/^sanskrit: "(.*)"$/m) || [])[1] || '').split(/,\s*/).filter(Boolean);
  herbs.set(f.replace(/\.md$/, ''), { title, sk });
}
const toIastBp = (s) => {
  const IAST = [['RU', 'ṝ'], ['Ru', 'ṛ'], ['lRu', 'ḷ'], ['~j', 'ñ'], ['~g', 'ṅ'], ['~N', 'ṅ'], ['~n', 'ṅ'], ['Sh', 'ṣ'], ['sh', 'ś'], ['A', 'ā'], ['I', 'ī'], ['U', 'ū'], ['T', 'ṭ'], ['D', 'ḍ'], ['N', 'ṇ'], ['M', 'ṃ'], ['H', 'ḥ']];
  let out = ''; for (let i = 0; i < s.length;) { const hit = IAST.find(([k]) => s.startsWith(k, i)); if (hit) { out += hit[1]; i += hit[0].length; } else { out += s[i]; i += 1; } }
  return out.replace(/~/g, '');
};
// Exact-name keys -> slugs, by source
const byTitle = new Map(); const bySk = new Map(); const byBp = new Map(); const bpExact = new Map();
const add = (m, k, s) => { if (!k || k.length < 3) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(s); };
// API names are printed without length marks: final i usually long
const pk = (s) => lk(String(s).trim().toLowerCase().replace(/i$/, 'ī').replace(/a$/, 'ā'));
const pk2 = (s) => lk(String(s).trim().toLowerCase());
for (const [slug, h] of herbs) {
  if (!/-(bhasma|patra|ksheera|taila|churna|kwath)$/.test(slug)) { add(byTitle, pk(h.title), slug); add(byTitle, pk2(h.title), slug); }
  for (const n of h.sk) { add(bySk, pk(n), slug); add(bySk, pk2(n), slug); }
}
for (const m of JSON.parse(fs.readFileSync(path.join(MAIN, 'measurement', 'bhavaprakasha', 'map.json'), 'utf8'))) {
  if (m.confidence !== 'high') continue;
  for (const e of m.entry.split(/,\s*/)) { add(byBp, lk(toIastBp(e)), m.slug); if (!bpExact.has(m.slug)) bpExact.set(m.slug, []); bpExact.get(m.slug).push(toIastBp(e)); }
}
// Already-checked Raja witnesses from src/data/paryaya.json: (varga, verse) -> slugs
const par = JSON.parse(fs.readFileSync(path.join('src', 'data', 'paryaya.json'), 'utf8'));
const parW = new Map(); const parNames = new Map();
for (const [slug, list] of Object.entries(par.pages)) for (const n of list) for (const w of n.witnesses) {
  if (w.text !== TEXT_NAME) continue;
  for (const v of String(w.verse).split(/[-,]/)) add(parW, `${w.varga}|${v.trim()}`, slug);
  if (!parNames.has(slug)) parNames.set(slug, []);
  for (const v of String(w.verse).split(/[-,]/)) parNames.get(slug).push({ k: lk(n.name), varga: w.varga, verse: v.trim() });
}

// ------------------------------------------------------------------ build
const toc = MPN ? { builtAt: new Date().toISOString().slice(0, 10), text: 'Madanapālanighaṇṭu (Madanavinoda) of Madanapāla', source: { name: 'Digital Corpus of Sanskrit (DCS), Oliver Hellwig, CoNLL-U files', licence: 'CC BY 4.0', repo: 'https://github.com/OliverHellwig/sanskrit', commit: DCS_COMMIT, local: 'sources-private/dcs/Madanapālanighaṇṭu/*.conllu', numbering: 'Verse numbers are the DCS sent_counter values and may differ from printed editions. Varga numbers are the ordinals stated in each chapter colophon.' }, vargas: [] } : { builtAt: new Date().toISOString().slice(0, 10), text: 'Rājanighaṇṭu (Abhidhānacūḍāmaṇi) of Narahari', source: { name: 'Digital Corpus of Sanskrit (DCS), Oliver Hellwig, CoNLL-U files', licence: 'CC BY 4.0', repo: 'https://github.com/OliverHellwig/sanskrit', commit: DCS_COMMIT, local: 'sources-private/dcs/Rājanighaṇṭu-*.conllu', numbering: 'Verse numbers are the DCS sent_counter values and may differ from printed editions (Anandashram ASS 33, 1896; Tripathi 1982). Varga numbers are the ordinals stated in each chapter colophon.' }, vargas: [] };
const entries = [];
const verseNum = (v) => Number(v);
for (const [number, name, files, kind, numberBasis] of VARGAS) {
  const lines = []; const locs = [];
  for (const f of files) {
    const p = MPN ? path.join(DCS, 'Madanapālanighaṇṭu', F(f)) : path.join(DCS, F(f));
    const L = fs.existsSync(p) ? parseFile(p) : [];
    lines.push(...L.map((l) => ({ ...l, file: F(f) })));
    const vs = L.map((l) => verseNum(l.verse)).filter((n) => !Number.isNaN(n));
    locs.push({ file: F(f), url: DCS_URL(F(f)), halfVerses: L.length, verses: vs.length ? `${Math.min(...vs)}-${Math.max(...vs)}` : '', empty: L.length === 0 });
  }
  const row = { number, name, kind, numberBasis, dcs: locs, halfVerses: lines.length, verses: new Set(lines.map((l) => `${l.file}|${l.verse}`)).size };
  if (kind === 'dravya') {
    const runs = runsOf(lines, { varga: name });
    const vs = (r) => r.items.map((i) => verseNum(i.verse));
    // contents list: the run that opens the chapter
    const opening = runs.find((r) => r.opensChapter);
    row.contentsListNames = opening ? opening.items.reduce((n, i) => n + i.names.length, 0) : 0;
    const contents = new Set(runs.filter((r) => r.opensChapter).flatMap((r) => r.items.flatMap((i) => i.names.map(lk))));
    const pickHead = (r) => {
      const all = r.items.flatMap((i) => i.names);
      if (r.next) { const h = all.find((x) => lk(x) === lk(r.next)); if (h) return [h, 'properties verse opens with it']; }
      const c = all.find((x) => contents.has(lk(x))); if (c) return [c, 'named in the varga contents list'];
      const f = all.find((x) => !heldBack(x) && !ADJECTIVES.has(x)); if (f) return [f, 'first name of the list'];
      return [all[0], 'first word of the list (weak)'];
    };
    // merge a list split by a stray break into one entry: an uncounted list followed within one verse
    // by a counted list whose own head is weak
    const merged = [];
    for (const r of runs) {
      if (r.opensChapter) continue;
      const prev = merged[merged.length - 1];
      const [, basis] = pickHead(r);
      const gap = prev ? Number(r.items[0].verse) - Number(prev.items[prev.items.length - 1].verse) : 99;
      if (prev && prev.stated == null && !(prev.next && prev.items.some((i) => i.names.some((x) => lk(x) === lk(prev.next)))) && gap <= 1 && !/properties|contents/.test(basis)) {
        prev.items.push(...r.items); prev.stated = r.stated; prev.next = r.next; continue;
      }
      merged.push({ ...r, items: [...r.items] });
    }
    const kept = []; let dropped = 0;
    for (const r of merged) {
      [r.head, r.headBasis] = pickHead(r);
      const allNames = r.items.flatMap((i) => i.names);
      const keys = new Set(allNames.map(lk));
      const counted = r.stated != null;
      const nextOk = r.next && keys.has(lk(r.next));
      const status = counted && nextOk ? 'count+properties' : counted ? 'count' : nextOk ? 'properties' : 'unconfirmed';
      if (status === 'unconfirmed' && allNames.length < 3) { dropped += 1; continue; }
      kept.push({ r, allNames, status });
    }
    const lastVerse = Math.max(...lines.map((l) => verseNum(l.verse)).filter((n) => !Number.isNaN(n)));
    kept.forEach((k, i) => {
      const v = vs(k.r); const start = Math.min(...v); const synEnd = Math.max(...v);
      const end = i + 1 < kept.length ? Math.max(synEnd, Math.min(...vs(kept[i + 1].r)) - 1) : lastVerse;
      const head = k.r.head;
      // matching
      const hk = lk(head);
      const cand = new Map();
      const put = (slug, conf, basis) => { if (!herbs.has(slug)) return; const prev = cand.get(slug); const rank = { high: 3, medium: 2, low: 1 }; if (!prev || rank[conf] > rank[prev.confidence]) cand.set(slug, { slug, confidence: conf, basis }); };
      const parHits = new Set(); for (let x = start; x <= synEnd; x++) for (const s of parW.get(`${name}|${x}`) ?? []) parHits.add(s);
      for (const s of parHits) {
        const named = (parNames.get(s) ?? []).some((x) => x.k === hk && x.varga === name && Number(x.verse) >= start && Number(x.verse) <= synEnd);
        const titled = lk(herbs.get(s).title) === hk || (bpExact.get(s) ?? []).some((e) => lk(e) === hk);
        if (named || titled) put(s, 'high', `site paryaya index cites this ${TEXT_NAME} list for the page and the headword is one of its names`);
        else put(s, 'low', 'paryaya index cites a verse in this range for the page, but the parsed headword differs; check');
      }
      // lk() sets a final a/ā/ī aside (palāśa = palāśī); an exact fold() match is required for medium
      const fh = fold(head); const fi = fold(head.replace(/ī$/, 'i'));
      const same = (n) => { const f = fold(String(n).toLowerCase()); return f === fh || f === fi || f === fh.replace(/a$/, '') || fh === `${f}a`; };
      for (const s of byBp.get(hk) ?? []) put(s, bpExact.get(s)?.some(same) ? 'medium' : 'low', 'headword equals the page\'s checked Bhavaprakasha headword');
      for (const s of byTitle.get(hk) ?? []) put(s, same(herbs.get(s).title) ? 'medium' : 'low', 'headword equals the page title');
      for (const s of bySk.get(hk) ?? []) put(s, 'low', 'headword is one of the page\'s listed Sanskrit names');
      let pages = [...cand.values()];
      // two medium-or-better pages on one bare name: demote, needs a look
      if (pages.filter((p) => p.confidence !== 'low').length > 3) pages = pages.map((p) => (p.confidence === 'high' ? p : { ...p, confidence: 'low' }));
      entries.push({
        varga: number, vargaName: name, sanskrit: head, headBasis: k.r.headBasis, synonymsListed: k.allNames.length,
        statedCount: k.r.stated ?? null, verses: start === end ? String(start) : `${start}-${end}`,
        synonymVerses: start === synEnd ? String(start) : `${start}-${synEnd}`,
        dcsFile: lines[0].file, parse: k.status, pages,
      });
    });
    row.entries = kept.length; row.droppedFragments = dropped;
    row.entriesWithStatedCount = kept.filter((k) => k.r.stated != null).length;
  }
  toc.vargas.push(row);
}
toc.method = 'Entries are synonym lists found by the parser core of scripts/paryaya.mjs (half-verses of nominative names, cut at property verses). Each entry is checked against the count the text states ("X names") and against the next verse opening with the headword; parse = count+properties, count, properties or unconfirmed. Unconfirmed lists with fewer than three names are dropped (droppedFragments). Headword = the word the properties verse opens with, else the first list word named in the varga contents list, else the first name. verses = the list start up to the verse before the next entry (includes the properties verses). Only lemmas and locators are stored, no verse text. Site-page matches: high = the site paryaya index already cites this list for the page and the headword is one of its names, or the headword equals the page title or its checked Bhavaprakasha headword with that citation; medium = exact headword match to the page title or checked Bhavaprakasha headword; low = loose or partial match, needs a human check. Vargas 1-2 and 18-23 (lands, earth terms, people, animals, diseases, qualities, groups, homonyms) are counted but not enumerated.';
toc.gaps = MPN ? [
  'The DCS holds three of the thirteen vargas (Abhayādi, Śuṇṭhyādi, Suvarṇādi); the other ten are not in the corpus.',
  'Verse numbers are Digital Corpus of Sanskrit numbering and have not yet been checked against a printed edition (Venkateshwar Press, Bombay, 1902, public domain on archive.org).',
] : [
  'Dharaṇyādi varga: DCS copy has 30 verses and no colophon; may be incomplete.',
  'Ekārthādi varga: DCS sub-files for 5, 6, 9 and 11 meanings are empty; the 3-meanings file holds only verses 52-53; the 4-meanings file holds 5 verses.',
  'Candanādi varga: colophon ordinal word is cut off in the DCS line; number 12 taken from the DCS chapter label.',
  'Varga numbers follow the colophons; DCS file order differs (Śatāhvādi is file 0007 but the colophon calls it fourth).',
  'Verse numbers are Digital Corpus of Sanskrit numbering and have not yet been checked against a printed edition (ASS 33, 1896, public domain on archive.org).',
];
const n = (f) => entries.filter(f).length;
toc.summary = {
  vargas: toc.vargas.filter((v) => v.number > 0).length, dravyaVargasParsed: toc.vargas.filter((v) => v.kind === 'dravya').length,
  entries: entries.length, entriesConfirmed: n((e) => e.parse !== 'unconfirmed'),
  linkedAny: n((e) => e.pages.length), linkedHigh: n((e) => e.pages.some((p) => p.confidence === 'high')), linkedMedium: n((e) => e.pages.some((p) => p.confidence === 'medium') && !e.pages.some((p) => p.confidence === 'high')),
  distinctPagesLinked: new Set(entries.flatMap((e) => e.pages.filter((p) => p.confidence !== 'low').map((p) => p.slug))).size,
  secondaryDravyaTotal: MPN ? { value: 577, source: 'historyofayurveda.org, "An Overview of Madanpala, Raj and Sodhala Nighantus" (secondary, unverified; 510 plant, 56 metal or mineral, 11 animal)' } : { value: 1483, source: 'historyofayurveda.org, "An Overview of Madanpala, Raj and Sodhala Nighantus" (secondary, unverified; includes non-plant vargas)' },
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'toc.json'), `${JSON.stringify(toc, null, 1)}\n`);
fs.writeFileSync(path.join(OUT, 'entries.json'), `${JSON.stringify(entries, null, 1)}\n`);
console.log(JSON.stringify(toc.summary, null, 1));
for (const v of toc.vargas) console.log(v.number, v.name, v.kind, v.verses, v.entries ?? '', v.contentsListNames ?? '', v.droppedFragments ?? '');
