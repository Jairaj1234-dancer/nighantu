#!/usr/bin/env node
/**
 * Build src/data/paryaya.json: the Sanskrit synonyms (paryaya) of each herb page, as listed in
 * the classical lexicons, with the text, chapter (varga) and verse behind every name.
 *
 * Source text. The Digital Corpus of Sanskrit (DCS, Oliver Hellwig), CoNLL-U dump, licensed
 * CC BY 4.0, which is the site's own content licence. Used: Raja Nighantu (the herb and mineral
 * chapters), Dhanvantari Nighantu (the four chapters in DCS), Madanapala Nighantu (the three
 * chapters in DCS) and the four Bhavaprakasha Nighantu chapters in DCS. Only lemmas (single
 * names) and verse locators are published, never verse text. Verse numbers are the DCS
 * numbering, which can differ from printed editions; the page says so.
 *
 * Which entry belongs to which page. Keyed on the checked Bhavaprakasha map
 * (src/data/bhavaprakasha.json herbs, high-confidence rows of measurement/bhavaprakasha/map.json).
 * An entry in another lexicon is matched to a page when its synonym list OPENS with the same
 * headword, or names it in its first verse and then shares two names with a list that opens with
 * it (or with the Pharmacopoeia). A name that is merely somewhere in a list is not enough: amrta
 * is a synonym of guduchi, haritaki and amalaki alike.
 *
 * Publish rule. A name is published for a page when at least two witnesses list it for that
 * entry. A witness is one text: Raja, Dhanvantari, Madanapala, Bhavaprakasha (the DCS chapters,
 * or for the headword itself the map's e-Nighantu locator), or the Sanskrit synonyms the
 * Ayurvedic Pharmacopoeia of India prints (src/data/names.json). Two independent lists agreeing
 * is also what removes parsing noise, since a stray word picked up from one verse is very
 * unlikely to be picked up from another text's list for the same drug.
 *
 * The one exception is a single text's list, published labelled with its text and verses, when
 * fewer than three names are agreed and the list checks out on its own: its length matches the
 * count the text states ("these are its nineteen names"), or the next verse opens the entry's
 * properties with the headword, which shows the list did not run into the next entry.
 *
 * Held back, whatever the agreement: names built on a disease word or an action word (for
 * example a name meaning "enemy of fever"). They describe a use, not the plant, and the site
 * does not carry therapeutic claims. Every held-back name is written to the review ledger.
 *
 *   node scripts/paryaya.mjs [--dcs sources-private/dcs] [--out src/data/paryaya.json]
 *                            [--ledger measurement/paryaya/ledger.json] [--dry-run]
 *   node scripts/paryaya.mjs --fetch      # download the DCS chapter files listed below first
 */
import fs from 'node:fs';
import path from 'node:path';
import { asciiKey } from './lib/devanagari.mjs';

const arg = (f, d) => { const i = process.argv.indexOf(f); return i < 0 ? d : process.argv[i + 1]; };
const DCS = arg('--dcs', path.join('sources-private', 'dcs'));
const OUT = arg('--out', path.join('src', 'data', 'paryaya.json'));
const LEDGER = arg('--ledger', path.join('measurement', 'paryaya', 'ledger.json'));
const MAP = arg('--map', path.join('measurement', 'bhavaprakasha', 'map.json'));
const DRY = process.argv.includes('--dry-run');

/** The DCS release read. Pinned so a rebuild reads the same verse numbers. */
const DCS_COMMIT = '8aeed5a1343d0e48b64eb32af8c00e8c6eb29359';
const DCS_REPO = 'https://github.com/OliverHellwig/sanskrit';
const DCS_RAW = `https://raw.githubusercontent.com/OliverHellwig/sanskrit/${DCS_COMMIT}/dcs/data/conllu/files`;

/**
 * Chapters read, with the varga name shown on the page. Varga NAMES only, not numbers: DCS
 * orders some Raja Nighantu chapters differently from printed editions, and a wrong chapter
 * number is worse than none. Chapters that are not about drugs (lands, people, animals,
 * diseases, homonyms, groups) are not read.
 */
const TEXTS = {
  raja: 'Raja Nighantu',
  dhanvantari: 'Dhanvantari Nighantu',
  madanapala: 'Madanapala Nighantu',
  bhavaprakasha: 'Bhavaprakasha Nighantu',
};
const CHAPTERS = [
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0004-RājNigh, Guḍ-235.conllu', 'Guḍūcyādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0005-RājNigh, Parp.-238.conllu', 'Parpaṭādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0006-RājNigh, Pipp.-241.conllu', 'Pippalyādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0007-RājNigh, Śat.-236.conllu', 'Śatāhvādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0008-RājNigh, Mūl.-261.conllu', 'Mūlakādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0009-RājNigh, Śālm.-268.conllu', 'Śālmalyādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0010-RājNigh, Prabh-273.conllu', 'Prabhadrādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0011-RājNigh, Kar.-278.conllu', 'Karavīrādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0012-RājNigh, Āmr-284.conllu', 'Āmrādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0013-RājNigh, 12-305.conllu', 'Candanādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0014-RājNigh, 13-587.conllu', 'Suvarṇādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0015-RājNigh, Pānīyādivarga-1361.conllu', 'Pānīyādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0016-RājNigh, Kṣīrādivarga-1874.conllu', 'Kṣīrādi varga'],
  ['raja', 'Rājanighaṇṭu', 'Rājanighaṇṭu-0017-RājNigh, Śālyādivarga-1898.conllu', 'Śālyādi varga'],
  ['dhanvantari', 'Dhanvantarinighaṇṭu', 'Dhanvantarinighaṇṭu-0000-DhanvNigh, 1-5209.conllu', 'Guḍūcyādi varga'],
  ['dhanvantari', 'Dhanvantarinighaṇṭu', 'Dhanvantarinighaṇṭu-0001-DhanvNigh, 2-5210.conllu', 'Śatapuṣpādi varga'],
  ['dhanvantari', 'Dhanvantarinighaṇṭu', 'Dhanvantarinighaṇṭu-0002-DhanvNigh, Candanādivarga-5211.conllu', 'Candanādi varga'],
  ['dhanvantari', 'Dhanvantarinighaṇṭu', 'Dhanvantarinighaṇṭu-0003-DhanvNigh, 6-5214.conllu', 'Suvarṇādi varga'],
  ['madanapala', 'Madanapālanighaṇṭu', 'Madanapālanighaṇṭu-0000-MPālNigh, Abhayādivarga-2430.conllu', 'Abhayādi varga'],
  ['madanapala', 'Madanapālanighaṇṭu', 'Madanapālanighaṇṭu-0001-MPālNigh, 2-4587.conllu', 'Śuṇṭhyādi varga'],
  ['madanapala', 'Madanapālanighaṇṭu', 'Madanapālanighaṇṭu-0002-MPālNigh, 4-5141.conllu', 'Suvarṇādi varga'],
  ['bhavaprakasha', 'Bhāvaprakāśa', 'Bhāvaprakāśa-0000-BhPr, 6, 2-1917.conllu', 'Harītakyādi varga'],
  ['bhavaprakasha', 'Bhāvaprakāśa', 'Bhāvaprakāśa-0001-BhPr, 6, Karpūrādivarga-1973.conllu', 'Karpūrādi varga'],
  ['bhavaprakasha', 'Bhāvaprakāśa', 'Bhāvaprakāśa-0002-BhPr, 6, Guḍūcyādivarga-2039.conllu', 'Guḍūcyādi varga'],
  ['bhavaprakasha', 'Bhāvaprakāśa', 'Bhāvaprakāśa-0003-BhPr, 6, 8-4558.conllu', 'Dhātvādi varga'],
];
const API_TEXT = 'Ayurvedic Pharmacopoeia of India';
/** DCS Bhavaprakasha chapters against the chapter numbers of the e-Nighantu edition the map uses. */
const BP_VARGA = { 'Harītakyādi varga': 2, 'Karpūrādi varga': 3, 'Guḍūcyādi varga': 4, 'Dhātvādi varga': 8 };

// ------------------------------------------------------------------ fetch (optional)
if (process.argv.includes('--fetch')) {
  fs.mkdirSync(DCS, { recursive: true });
  for (const [, folder, file] of CHAPTERS) {
    const dest = path.join(DCS, file);
    if (fs.existsSync(dest)) continue;
    const res = await fetch(`${DCS_RAW}/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`);
    if (!res.ok) { console.error(`fetch failed ${res.status}: ${file}`); process.exit(1); }
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
    console.log(`fetched ${file}`);
  }
}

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
export function heldBack(name) {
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

const allRuns = [];
const missing = [];
for (const [text, , file, varga] of CHAPTERS) {
  const bpVarga = text === 'bhavaprakasha' ? BP_VARGA[varga] : null;
  const p = path.join(DCS, file);
  if (!fs.existsSync(p)) { missing.push(file); continue; }
  allRuns.push(...runsOf(parseFile(p), { text, varga, file, bpVarga }));
}
if (missing.length) {
  console.error(`missing ${missing.length} DCS chapter file(s) in ${DCS}; run with --fetch first:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}

// ------------------------------------------------------------------ pages and keys
const bp = JSON.parse(fs.readFileSync(path.join('src', 'data', 'bhavaprakasha.json'), 'utf8'));
const confidence = new Map();
if (fs.existsSync(MAP)) for (const m of JSON.parse(fs.readFileSync(MAP, 'utf8'))) confidence.set(m.slug, m.confidence);
const names = JSON.parse(fs.readFileSync(path.join('src', 'data', 'names.json'), 'utf8'));

/** Sanskrit synonyms the Pharmacopoeia prints for a page, as loose keys. */
const apiNames = (slug) => (names.pages?.[`herb/${slug}`]?.sa ?? [])
  .filter((f) => (f.sources ?? []).some((s) => s.startsWith(API_TEXT)))
  .map((f) => (f.iast ? lk(f.iast) : apiKey(f.name)));

const verseOf = (items) => {
  const v = [...new Set(items.map((i) => i.verse))].map(Number);
  return v.length === 1 ? String(v[0]) : `${Math.min(...v)}-${Math.max(...v)}`;
};

/** Practical romanisation for search and the Key facts row: IAST with the marks taken off. */
export const plain = (iast) => {
  const s = iast
    .replace(/ch/g, 'chh').replace(/c/g, 'ch').replace(/chhh/g, 'chh')
    .replace(/[śṣ]/g, 'sh').replace(/ṛ/g, 'ri').replace(/ṝ/g, 'ri').replace(/ṅ|ñ|ṃ/g, 'n')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const pages = {};
const ledger = { run: 'paryaya', dcsCommit: DCS_COMMIT, runs: allRuns.length, pages: [], skipped: [], heldBack: [] };

const herbTitle = new Map();
for (const f of fs.readdirSync(path.join('content', 'herb'))) {
  const t = fs.readFileSync(path.join('content', 'herb', f), 'utf8').match(/^title: "(.*)"$/m);
  herbTitle.set(f.replace(/\.md$/, ''), t ? t[1] : '');
}

/**
 * Some Bhavaprakasha entries describe two drugs together ("Bilva, kapittha"; "Rddhi, vrddhi").
 * The page's own headword is the one its title names. Where the title is an English or Hindi
 * name, the choice is made here, by hand, from the map's own basis note.
 */
const HOLD = {
  riddhi: 'the texts name rddhi and vrddhi in one verse; the names cannot be split per drug by parsing',
  vriddhi: 'the texts name rddhi and vrddhi in one verse; the names cannot be split per drug by parsing',
};
const HEAD_CHOICE = {
  fennel: 'miśreyā', 'fennel-herb': 'miśreyā', mishreya: 'miśreyā', shatavari: 'śatāvarī',
  mandukparni: 'maṇḍūkaparṇī', 'water-hyssop': 'brāhmī', gorakhmundi: 'śrāvaṇī',
  cumin: 'śuklajīraka', 'cumin-herb': 'śuklajīraka', jeeraka: 'śuklajīraka',
};
/** "Harītakīguṇa, prabhāva" is the properties section of Harītakī: the headword is Harītakī. */
const entryHeads = (h) => {
  const all = h.entry.split(/,\s*/).map((e) => e.replace(/(guṇa|guṇāḥ|prabhāva)$/i, '')).filter(Boolean);
  if (all.length === 1) return { own: all.map(lk), siblings: [] };
  const want = HEAD_CHOICE[h.slug] ? [lk(HEAD_CHOICE[h.slug])] : [apiKey(herbTitle.get(h.slug) ?? ''), apiKey(h.slug.replace(/-/g, ''))];
  const own = all.map(lk).filter((k) => want.includes(k));
  return { own, siblings: all.map(lk).filter((k) => !own.includes(k)) };
};

const keysOf = (r) => [...new Set(r.items.flatMap((i) => i.names.map(lk)))];
/** Cut a list where a sibling drug of a two-drug entry begins ("rddhi ... | vrddhi ..."). */
const cutAtSibling = (r, siblings) => {
  const k = r.items.findIndex((it, i) => i > 0 && siblings.includes(lk(it.names[0])));
  return k > 0 ? { ...r, items: r.items.slice(0, k), stated: null } : r;
};

for (const h of bp.herbs) {
  const conf = confidence.get(h.slug) ?? 'unknown';
  if (conf !== 'high') { ledger.skipped.push({ slug: h.slug, why: `Bhavaprakasha match confidence ${conf}` }); continue; }
  if (HOLD[h.slug]) { ledger.skipped.push({ slug: h.slug, entry: h.entry, why: `held: ${HOLD[h.slug]}` }); continue; }
  const { own, siblings } = entryHeads(h);
  if (!own.length) { ledger.skipped.push({ slug: h.slug, entry: h.entry, why: 'two-drug entry, page headword not settled' }); continue; }
  const strict = new Set(own);
  const loose = new Set([apiKey(herbTitle.get(h.slug) ?? ''), apiKey(h.slug.replace(/-/g, ''))].filter((k) => k.length >= 4 && !strict.has(k)));
  const api = apiNames(h.slug);

  // A Bhavaprakasha list counts only from the chapter the map places the entry in.
  // Every Raja Nighantu chapter opens with a contents list of its headwords, which parses like
  // a synonym list; the opening list of a Raja chapter is never used.
  const usable = (r) => !(r.text === 'raja' && r.opensChapter) && (r.text !== 'bhavaprakasha' || r.bpVarga === h.varga);
  // Exact headword spelling first: a text that has an entry opening with "palasa" is not also
  // matched on "palasi", a different plant. Only a text with no exact entry may use the other
  // stem ("amalaka" for "amalaki").
  const exact = new Set(h.entry.split(/,\s*/).map((e) => e.replace(/(guṇa|guṇāḥ|prabhāva)$/i, '')).filter((e) => strict.has(lk(e))).map(fold));
  const textsWithExact = new Set(allRuns.filter((r) => usable(r) && exact.has(fold(r.head))).map((r) => r.text));
  const headOk = (r) => strict.has(lk(r.head)) && (exact.has(fold(r.head)) || !textsWithExact.has(r.text));
  // Lists that open with the headword.
  const opens = allRuns.filter((r) => usable(r) && headOk(r)).map((r) => cutAtSibling(r, siblings));
  // Lists that open with the page title, or name the headword in their first verse
  // ("srikhanda, candana ..."). These count only when they share at least two names with a list
  // that opens with the headword, or with the Pharmacopoeia: two loose matches agreeing with each
  // other prove nothing (the title "Vasa" loosely matches the vasu/rddhi list in two texts).
  const near = allRuns.filter((r) => usable(r) && !strict.has(lk(r.head)) && (loose.has(lk(r.head))
    || r.items.filter((i) => i.verse === r.items[0].verse).some((i) => i.names.some((n) => strict.has(lk(n))))))
    .map((r) => cutAtSibling(r, siblings));
  const corroborated = near.filter((r) => {
    const pool = new Set([...api, ...opens.filter((o) => o.text !== r.text).flatMap(keysOf)]);
    return keysOf(r).filter((k) => pool.has(k)).length >= 2;
  });
  const candidates = [...opens, ...corroborated];

  // One list per text: the one that agrees best with the other texts' lists for this headword.
  const byText = new Map();
  for (const r of candidates) { if (!byText.has(r.text)) byText.set(r.text, []); byText.get(r.text).push(r); }
  const chosen = [];
  for (const [text, rs] of byText) {
    const others = new Set([...api, ...candidates.filter((r) => r.text !== text).flatMap(keysOf)]);
    const scored = rs.map((r) => ({ r, s: keysOf(r).filter((k) => others.has(k)).length, strict: strict.has(lk(r.head)) }));
    scored.sort((a, b) => b.s - a.s || b.strict - a.strict);
    chosen.push(scored[0]);
  }

  // Group names across witnesses by loose key.
  const groups = new Map();
  const group = (k) => { if (!groups.has(k)) groups.set(k, { forms: new Map(), witnesses: new Map() }); return groups.get(k); };
  for (const { r } of chosen) {
    for (const it of r.items) {
      for (const n of it.names) {
        const g = group(lk(n));
        g.forms.set(n, (g.forms.get(n) ?? 0) + 1);
        if (!g.witnesses.has(r.text)) g.witnesses.set(r.text, { text: TEXTS[r.text], varga: r.varga, verse: String(Number(it.verse)) });
      }
    }
  }
  // The Bhavaprakasha headword is itself a witness: the map places it at a checked chapter and
  // verse of the e-Nighantu edition (the same locator the page already prints).
  for (const k of strict) {
    const g = groups.get(k);
    if (g && !g.witnesses.has('bhavaprakasha')) {
      g.witnesses.set('bhavaprakasha', { text: TEXTS.bhavaprakasha, varga: h.vargaName, verse: h.verses, numbering: 'e-Nighantu' });
    }
  }
  for (const k of api) if (groups.has(k)) groups.get(k).witnesses.set('api', { text: API_TEXT, varga: '', verse: '' });

  const out = [];
  for (const [, g] of groups) {
    const name = [...g.forms.entries()].sort((a, b) => b[1] - a[1])[0][0];
    if (g.witnesses.size < 2) continue;
    const why = heldBack(name);
    if (why) { ledger.heldBack.push({ slug: h.slug, name, why, witnesses: g.witnesses.size }); continue; }
    out.push({ name, plain: plain(name), witnesses: [...g.witnesses.values()] });
  }
  const isHead = (n) => strict.has(lk(n.name));
  out.sort((a, b) => isHead(b) - isHead(a) || b.witnesses.length - a.witnesses.length);
  const texts = chosen.map(({ r }) => `${r.text}:${r.varga}:${verseOf(r.items)}`);
  if (out.length >= 3) {
    pages[h.slug] = out;
    ledger.pages.push({ slug: h.slug, entry: h.entry, mode: 'agreed', published: out.length, texts });
    continue;
  }

  /**
   * Single-witness list. Published only as a list labelled with its text and verses, and only
   * when the list opens with the headword itself and the text states how many names it has given
   * and the parsed list matches that count (within one, for a name lost to sandhi). The count
   * check is what stands in for a second witness: a list that has run into the next entry, or
   * stopped short, does not match the text's own number. A list may also pass when the verse
   * after it opens the properties with the headword, which shows the list stayed in one entry.
   * Names in it that a second witness also gives carry both witnesses.
   */
  const closes = (r) => !!r.next && strict.has(lk(r.next));
  const counted = chosen.filter((c) => c.strict && !c.r.kinds && (c.r.stated || closes(c.r)));
  const lone = counted.length === 1 ? counted[0].r : null;
  if (lone) {
    const seen = new Set();
    const list = [];
    for (const it of lone.items) for (const n of it.names) {
      const k = lk(n);
      if (seen.has(k)) continue;
      seen.add(k);
      const why = heldBack(n);
      if (why) { ledger.heldBack.push({ slug: h.slug, name: n, why, witnesses: 1 }); continue; }
      const g = groups.get(k);
      if (ADJECTIVES.has(n) && !(g && g.witnesses.size >= 2)) { ledger.heldBack.push({ slug: h.slug, name: n, why: 'adjective, one witness', witnesses: 1 }); continue; }
      const own = { text: TEXTS[lone.text], varga: lone.varga, verse: String(Number(it.verse)) };
      const more = g ? [...g.witnesses.entries()].filter(([t]) => t !== lone.text).map(([, w]) => w) : [];
      list.push({ name: n, plain: plain(n), witnesses: [own, ...more] });
    }
    const fits = (lone.stated && Math.abs(seen.size - lone.stated) <= 1) || closes(lone);
    if (fits && list.length >= 3 && seen.size <= 30) {
      pages[h.slug] = list;
      ledger.pages.push({ slug: h.slug, entry: h.entry, mode: out.length ? 'single+agreed' : 'single', check: lone.stated ? `text states ${lone.stated} names` : 'next verse opens with the headword', parsed: seen.size, published: list.length, texts: [`${lone.text}:${lone.varga}:${verseOf(lone.items)}`] });
      continue;
    }
    if (out.length < 2) {
      ledger.skipped.push({ slug: h.slug, entry: h.entry, why: lone.stated ? `single list, text states ${lone.stated} names, parsed ${seen.size}` : 'single list too short or too long', texts });
      continue;
    }
  }
  if (out.length >= 2) {
    pages[h.slug] = out;
    ledger.pages.push({ slug: h.slug, entry: h.entry, mode: 'agreed', published: out.length, texts });
    continue;
  }
  ledger.skipped.push({ slug: h.slug, entry: h.entry, why: chosen.length ? `entry found in ${chosen.length} text(s), ${out.length} agreed name(s), no stated count` : 'entry not found in the DCS chapters read', texts });
}

const result = {
  updatedAt: new Date().toISOString().slice(0, 10),
  attribution: {
    text: 'Sanskrit text from the Digital Corpus of Sanskrit (DCS), Oliver Hellwig, CC BY 4.0',
    url: DCS_REPO,
    licence: 'https://creativecommons.org/licenses/by/4.0/',
    commit: DCS_COMMIT,
    numbering: 'Verse numbers follow the DCS and may differ from printed editions.',
  },
  rule: 'A name is listed when at least two witnesses give it for the same entry. Witnesses: Raja, Dhanvantari, Madanapala and Bhavaprakasha Nighantu (DCS text) and the Sanskrit synonyms in the Ayurvedic Pharmacopoeia of India. Names built on a disease or an action word are not listed.',
  summary: { pages: Object.keys(pages).length, names: Object.values(pages).reduce((n, v) => n + v.length, 0) },
  pages,
};

console.log(`synonym lists parsed ${allRuns.length}; pages ${result.summary.pages}; names ${result.summary.names}; held back ${ledger.heldBack.length}; skipped ${ledger.skipped.length}`);
if (DRY) process.exit(0);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(result, null, 1)}\n`);
fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
fs.writeFileSync(LEDGER, `${JSON.stringify(ledger, null, 1)}\n`);
