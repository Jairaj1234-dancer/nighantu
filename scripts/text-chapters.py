#!/usr/bin/env python3
"""
Build the chapter records of the samhitas other than the Charaka, the data behind
/text/<slug>/<section>/<n>/, in the same record shape as scripts/charaka-chapters.py:

  python3 scripts/text-chapters.py ashtanga-hridaya     -> src/data/texts/ashtanga-hridaya-chapters.json
  python3 scripts/text-chapters.py sushruta-samhita     -> src/data/texts/sushruta-samhita-chapters.json
  python3 scripts/text-chapters.py ashtanga-sangraha    -> src/data/texts/ashtanga-sangraha-chapters.json

A text's config may set:
- `structure`: 'sthana' (the default), 'khanda' (books in place of sthanas) or 'flat' (one run of
  chapters with no section level; its single section slug is the unit word in the URL, such as
  'adhikara', so that /text/<slug>/<unit>/<n>/ never meets the two-segment varga route).
- `units`: what the count counts, as {'one': 'passage', 'many': 'passages'}; verses by default.
- `rows`: where the chapter names and counts come from; chapter-gaps.tsv by default.
- `topicsDir`: the folder of topic files under measurement/expansion; topics-ah-su by default.
- `idRe` and `idTok`: the xml:id pattern of the e-text and the map from its section token to the
  section number, for e-texts whose ids name the section in letters (AS.Sū.1.1).

Inputs, all read in place and never copied into the repository:
- the SARIT TEI e-text of each work, for verse counts and to confirm that every substance named on a
  page occurs in that chapter. SARIT is CC BY-SA, so only counts, numbers and single headwords are
  written, never verse text.
- measurement/expansion/topics-ah-su/*.json: topic lines with verse ranges, written in our own words
  from the Sanskrit (no translation is used).
- measurement/expansion/chapter-gaps.tsv: the chapter name and where it was read.
- content/*.md, src/data/lexicon.json and src/data/concepts.json, for the pages of this site that
  cite each chapter by text, section and chapter number.

A chapter is written with status "hold" when it lacks a verse count, three topic lines or the
600-character floor, and the reason is kept in `held`. Only "publish" records get a page.
PUBLISH_UPTO (env, e.g. "6/29") holds every chapter after that sthana/chapter, so one text can ship
in more than one review.
"""
import csv, json, os, re, sys, unicodedata
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAIN = os.environ.get('ATLAS_MAIN', ROOT)
MEAS = os.path.join(MAIN, 'measurement', 'expansion')
CHECKED_ON = os.environ.get('CHECKED_ON', '2026-12-13')
FLOOR = 600

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

TEXTS = {
    'ashtanga-hridaya': {
        'label': 'Ashtanga Hridaya', 'code': 'Ah', 'sarit': 'astangahrdayasamhita.xml', 'loc': 'AH',
        'title': 'Ashtanga Hridaya', 'iast': 'Aṣṭāṅgahṛdayasaṃhitā',
        'sthanas': [('sutrasthana', 'Sūtrasthāna', 'Sū'), ('sarirasthana', 'Śārīrasthāna', 'Śā'),
                    ('nidanasthana', 'Nidānasthāna', 'Ni'), ('cikitsasthana', 'Cikitsāsthāna', 'Ci'),
                    ('kalpasiddhisthana', 'Kalpasiddhisthāna', 'Ka'), ('uttarasthana', 'Uttarasthāna', 'U')],
        'edition': "R. P. Das and R. E. Emmerick (eds.), Vāgbhaṭa's Aṣṭāṅgahṛdayasaṃhitā: the romanised text, Egbert Forsten, Groningen, 1998",
        'editionShort': 'the Das and Emmerick edition (1998)',
        'countNote': 'Last verse number in the SARIT TEI e-text, the transcription of R. P. Das and R. E. Emmerick printed in 1998. Other printings number some verses differently.',
        'names': re.compile(r"(?<![\w.])(?:Ashtanga[ -]?Hrid?ayam?(?: Samhita)?|Ashtanga Hrdaya|Aṣṭāṅga[ -]?[Hh]ṛdaya(?:m|saṃhitā)?|Aṣṭāṅgahṛdaya(?:m|saṃhitā)?|A\.\s?H\.?|AHS?)"),
        'sthanaRe': [
            ('sutrasthana', r'S[uū]tra(?:[ -]?[Ss]th[aā]na)?|S[uū]\.?'),
            ('sarirasthana', r'(?:Ś[aā]r[iī]ra|Sh?ar[iī]ra|Shareera)(?:[ -]?[Ss]th[aā]na)?|Sh?a\.|Śā\.?'),
            ('nidanasthana', r'Nid[aā]na(?:[ -]?[Ss]th[aā]na)?|Ni\.?'),
            ('cikitsasthana', r'(?:Cikits[aā]|Chikits[aā])(?:[ -]?[Ss]th[aā]na)?|Ch?i\.?'),
            ('kalpasiddhisthana', r'Kalpa(?:[ -]?[Ss]iddhi)?(?:[ -]?[Ss]th[aā]na)?|Ka\.?'),
            ('uttarasthana', r'Uttara(?:[ -]?[Ss]th[aā]na|tantra)?|Utt?\.?|U\.'),
        ],
    },
    'sushruta-samhita': {
        'label': 'Sushruta Samhita', 'code': 'Su', 'sarit': 'susrutasamhita.xml', 'loc': 'Su',
        'title': 'Sushruta Samhita', 'iast': 'Suśrutasaṃhitā',
        'sthanas': [('sutrasthana', 'Sūtrasthāna', 'Sū'), ('nidanasthana', 'Nidānasthāna', 'Ni'),
                    ('sarirasthana', 'Śārīrasthāna', 'Śā'), ('cikitsasthana', 'Cikitsāsthāna', 'Ci'),
                    ('kalpasthana', 'Kalpasthāna', 'Ka'), ('uttaratantra', 'Uttaratantra', 'U')],
        'edition': 'Yādavaśarman Trivikramātmaja Ācārya (ed.), Suśrutasaṃhitā with Ḍalhaṇa\'s Nibandhasaṃgraha, Bombay, 1931 (Sūtrasthāna and Śārīrasthāna) and Nirnaya Sagar Press, Bombay, 1938 (the other sections)',
        'editionShort': 'the Ācārya editions (1931 and 1938)',
        'countNote': 'Last verse or passage number in the SARIT TEI e-text, which follows the Ācārya editions of 1931 (Sūtrasthāna, Śārīrasthāna) and 1938 (the other sections). Prose passages carry their own numbers, and other printings number some differently.',
        'names': re.compile(r"(?<![\w.])(?:Sushruta|Suśruta|Susruta)(?:[ -]?(?:Saṃhitā|Samhita|Samhitā))?"),
        'sthanaRe': [
            ('sutrasthana', r'S[uū]tra(?:[ -]?[Ss]th[aā]na)?|S[uū]\.?'),
            ('nidanasthana', r'Nid[aā]na(?:[ -]?[Ss]th[aā]na)?|Ni\.?'),
            ('sarirasthana', r'(?:Ś[aā]r[iī]ra|Sh?ar[iī]ra|Shareera)(?:[ -]?[Ss]th[aā]na)?|Sh?a\.|Śā\.?'),
            ('cikitsasthana', r'(?:Cikits[aā]|Chikits[aā])(?:[ -]?[Ss]th[aā]na)?|Ch?i\.?'),
            ('kalpasthana', r'Kalpa(?:[ -]?[Ss]th[aā]na)?|Ka\.?'),
            ('uttaratantra', r'Uttara(?:[ -]?[Tt]antra|[ -]?[Ss]th[aā]na)?|Utt?\.?|U\.'),
        ],
    },
}

TEXTS['ashtanga-sangraha'] = {
    'label': 'Ashtanga Sangraha', 'code': 'As', 'sarit': 'astangasangraha.xml', 'loc': 'AS',
    'title': 'Ashtanga Sangraha', 'iast': 'Aṣṭāṅgasaṅgraha',
    'units': {'one': 'passage', 'many': 'passages'},
    'rows': 'texts-candidates', 'topicsDir': 'topics-as',
    'idRe': r'AS\.([^.]+)\.(\d+)\.(\d+)$',
    'idTok': {'Sū': 1, 'Śā': 2, 'ni': 3, 'Ni': 3, 'Ci': 4, 'Ka': 5, 'Utt': 6, 'U': 6},
    'sthanas': [('sutrasthana', 'Sūtrasthāna', 'Sū'), ('sarirasthana', 'Śārīrasthāna', 'Śā'),
                ('nidanasthana', 'Nidānasthāna', 'Ni'), ('cikitsasthana', 'Cikitsāsthāna', 'Ci'),
                ('kalpasthana', 'Kalpasthāna', 'Ka'), ('uttarasthana', 'Uttarasthāna', 'U')],
    'edition': "Anaṃta Dāmodara Āṭhavale (ed.), Vṛddhavāgbhaṭa's Aṣṭāṅgasaṅgraha with Indu's commentary, Āyurvidyā Mudraṇālaya, Pune, 1980",
    'editionShort': 'the Āṭhavale edition (1980)',
    'countNote': 'Last passage number in the SARIT TEI e-text, which follows the Āṭhavale edition of 1980. A passage is a numbered verse or prose section; a few chapters skip numbers, and other printings number some differently.',
    'names': re.compile(r"(?<![\w.])(?:Ashtanga[ -]?Sa[mn]graha|Ashtanga Samgraha|Aṣṭāṅga[ -]?[Ss]aṅgraha|Aṣṭāṅgasaṅgraha|Aṣṭāṅgasaṃgraha)"),
    'sthanaRe': [
        ('sutrasthana', r'S[uū]tra(?:[ -]?[Ss]th[aā]na)?|S[uū]\.?'),
        ('sarirasthana', r'(?:Ś[aā]r[iī]ra|Sh?ar[iī]ra|Shareera)(?:[ -]?[Ss]th[aā]na)?|Sh?a\.|Śā\.?'),
        ('nidanasthana', r'Nid[aā]na(?:[ -]?[Ss]th[aā]na)?|Ni\.?'),
        ('cikitsasthana', r'(?:Cikits[aā]|Chikits[aā])(?:[ -]?[Ss]th[aā]na)?|Ch?i\.?'),
        ('kalpasthana', r'Kalpa(?:[ -]?[Ss]th[aā]na)?|Ka\.?'),
        ('uttarasthana', r'Uttara(?:[ -]?[Ss]th[aā]na|tantra)?|Utt?\.?|U\.'),
    ],
}

# Chapter names misspelt in the e-text, corrected here (the page says so).
SPELLING = {
    'Virecanadravyaviklpavijñānīya': 'Virecanadravyavikalpavijñānīya',
    'Netrabastipramāṇapravibhāgacikitstita': 'Netrabastipramāṇapravibhāgacikitsita',
    'Agnikarmavidhai': 'Agnikarmavidhi',
    'Svasvavṛtta': 'Svasthavṛtta',
    'Doṣaghatumalakṣayavṛddhivijñānīyaa': 'Doṣadhātumalakṣayavṛddhivijñānīya',
    'Sirāvrṇavibhaktiśārīra': 'Sirāvarṇavibhaktiśārīra',
    'Sadyocraṇacikitsita': 'Sadyovraṇacikitsita',
    'Kiṭakalpa': 'Kīṭakalpa',
    'Bhaṅgadarapratiṣedha': 'Bhagandarapratiṣedha',
    'Vraṇavijñanīyapratiṣedha': 'Vraṇavijñānīyapratiṣedha',
    # Ashtanga Sangraha: names as the opening formula gives them, with the e-text's slips mended.
    'Prakṛtibheddīya': 'Prakṛtibhedīya',
    'Chardrihṛdrogatṛṣṇācikitsita': 'Chardihṛdrogatṛṣṇācikitsita',
    'Arśasa cikitsita': 'Arśasāṃ cikitsita',
    'Sandhisitāsitarogavijñānīyaṃ nāmā dhyāya': 'Sandhisitāsitarogavijñānīya',
    'Karṇarogamapratiṣedha': 'Karṇarogapratiṣedha',
}

BASIS = {
    'chapter head (SARIT)': 'chapter heading in the SARIT e-text',
    'closing colophon (SARIT)': 'closing colophon of the chapter in the SARIT e-text',
    'opening formula (SARIT)': 'opening formula of the chapter in the SARIT e-text',
}

# Ashtanga Sangraha chapters whose name is read from the opening formula but has had no read-through
# yet: listed on the hub without a page until the next review.
AS_UNREVIEWED = {
    (1, 9): 'viruddhānnavijñānīya', (1, 12): 'dvividhauṣadhavijñānīya', (1, 13): 'agryasaṅgrahaṇīya',
    (1, 14): 'śodhanādigaṇasaṅgraha', (1, 15): 'mahākaṣāyasaṅgraha', (1, 16): 'vividhadravyagaṇasaṅgraha',
    (1, 17): 'dravyādivijñānīya', (1, 23): 'bheṣajāvacaraṇīya', (1, 32): 'āścyotanāñjanavidhi',
    (2, 10): 'vikṛtehāvijñānīya', (2, 11): 'vikṛtavyādhivijñānīya', (3, 11): 'vidradhivṛddhigulmanidāna',
    (4, 17): 'udaracikitsita', (5, 3): 'vamanavirecanavyāpatsiddhi', (5, 8): 'bheṣajakalpa',
    (6, 9): 'unmādapratiṣedha', (6, 29): 'vraṇavibhaktiparijñānīya',
    (6, 34): 'granthyarbudaślīpadāpacīnāḍīvijñānīya', (6, 43): 'kīṭaviṣapratiṣedha',
}


def chapter_rows(cfg):
    """Chapter rows as {sthana_no, chapter_no, chapter_name_iast, verse_count, name_basis, note}."""
    if cfg.get('rows') != 'texts-candidates':
        return [r for r in csv.DictReader(open(os.path.join(MEAS, 'chapter-gaps.tsv'), encoding='utf-8'), delimiter='\t')
                if r['text'] == cfg['label']]
    names = [nm for _, nm, _ in cfg['sthanas']]
    out = []
    for r in csv.DictReader(open(os.path.join(MEAS, 'domains', 'texts', 'texts-candidates.tsv'), encoding='utf-8'), delimiter='\t'):
        if r['text'] != cfg['label'] or r['section'] not in names:
            continue
        si, n = names.index(r['section']) + 1, int(r['chapter_no'])
        nm, review = r['chapter_name_iast'].strip(), False
        if not nm and (si, n) in AS_UNREVIEWED:
            nm, review = AS_UNREVIEWED[(si, n)], True
        out.append({'sthana_no': str(si), 'chapter_no': str(n), 'chapter_name_iast': nm,
                    'verse_count': r['verse_count'], 'name_basis': 'opening formula (SARIT)' if nm else '',
                    'note': 'unreviewed name' if review else ''})
    return out

# ----------------------------------------------------------------------------- IAST helpers
CONS = {'kh': 'ख', 'gh': 'घ', 'ch': 'छ', 'jh': 'झ', 'ṭh': 'ठ', 'ḍh': 'ढ', 'th': 'थ', 'dh': 'ध', 'ph': 'फ', 'bh': 'भ',
        'k': 'क', 'g': 'ग', 'ṅ': 'ङ', 'c': 'च', 'j': 'ज', 'ñ': 'ञ', 'ṭ': 'ट', 'ḍ': 'ड', 'ṇ': 'ण', 't': 'त', 'd': 'द',
        'n': 'न', 'p': 'प', 'b': 'ब', 'm': 'म', 'y': 'य', 'r': 'र', 'l': 'ल', 'v': 'व', 'ś': 'श', 'ṣ': 'ष', 's': 'स', 'h': 'ह'}
VOW = {'ai': ('ऐ', 'ै'), 'au': ('औ', 'ौ'), 'ā': ('आ', 'ा'), 'ī': ('ई', 'ी'), 'ū': ('ऊ', 'ू'), 'ṝ': ('ॠ', 'ॄ'),
       'ṛ': ('ऋ', 'ृ'), 'ḷ': ('ऌ', 'ॢ'), 'a': ('अ', ''), 'i': ('इ', 'ि'), 'u': ('उ', 'ु'), 'e': ('ए', 'े'), 'o': ('ओ', 'ो')}
MARK = {'ṃ': 'ं', 'ṁ': 'ं', 'ḥ': 'ः'}


def deva(s):
    s = unicodedata.normalize('NFC', s.lower())
    out, i, after_c = [], 0, False
    while i < len(s):
        two, one = s[i:i + 2], s[i]
        if two in CONS or one in CONS:
            t = two if two in CONS else one
            if after_c:
                out.append('्')
            out.append(CONS[t]); after_c = True; i += len(t)
        elif two in VOW or one in VOW:
            t = two if two in VOW else one
            out.append(VOW[t][1] if after_c else VOW[t][0]); after_c = False; i += len(t)
        else:
            if after_c:
                out.append('्'); after_c = False
            if one in MARK:
                out.append(MARK[one])
            elif one == ' ':
                out.append(' ')
            else:
                sys.exit(f'deva: cannot transliterate {one!r} in {s!r}')
            i += 1
    if after_c:
        out.append('्')
    return ''.join(out)


def fold(s):
    """IAST to a plain lower-case ASCII key, the spelling the site's slugs use."""
    s = unicodedata.normalize('NFC', s.lower())
    for a, b in (('ś', 'sh'), ('ṣ', 'sh'), ('ṛ', 'ri'), ('c', 'ch'), ('chh', 'chh')):
        s = s.replace(a, b)
    s = unicodedata.normalize('NFD', s)
    return re.sub(r'[^a-z]', '', ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn'))


def plain(s):
    s = unicodedata.normalize('NFD', s.lower())
    return ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn')


# ----------------------------------------------------------------------------- SARIT
NS = '{http://www.tei-c.org/ns/1.0}'
XID = '{http://www.w3.org/XML/1998/namespace}id'


def tag(e):
    return e.tag.replace(NS, '')


def text_of(e):
    parts = []

    def rec(x, top):
        if tag(x) in ('note', 'label'):
            if x.tail and not top:
                parts.append(x.tail)
            return
        if x.text:
            parts.append(x.text)
        for c in x:
            rec(c, False)
        if x.tail and not top:
            parts.append(x.tail)
    rec(e, True)
    return re.sub(r'\s+', ' ', ''.join(parts)).strip()


def sarit_chapters(cfg):
    """Verse count and plain text per 'sthana_no/chapter_no'. Verses are found by their xml:id
    (Ah.1.1.001a, Su.1.1.8.2), wherever they sit, because a few chapters' verses lie outside their
    chapter div. The count is the highest verse number of the chapter; in Ah 1.3 a closing half-verse
    carries the id 002 after verse 58, which is why it is the highest and not the last."""
    path = os.environ.get('SARIT_FILE', os.path.join(MAIN, 'sources-private', '318', cfg['sarit']))
    root = ET.parse(path).getroot()
    body = root.find(f'.//{NS}body')
    rx = re.compile(cfg.get('idRe') or rf"{cfg['code']}\.(\d+)\.(\d+)\.0*(\d+)")
    tok = cfg.get('idTok')
    out, cur = {}, None
    for e in body.iter():
        m = rx.match(e.get(XID) or '')
        if m and (not tok or m.group(1) in tok):
            si = tok[m.group(1)] if tok else int(m.group(1))
            cur = (f'{si}/{int(m.group(2))}', int(m.group(3)))
        if cur is None or tag(e) not in ('ab', 'l', 'p'):
            continue
        rec = out.setdefault(cur[0], {'verses': 0, 'words': []})
        rec['verses'] = max(rec['verses'], cur[1])
        rec['words'].append(text_of(e))
    for rec in out.values():
        # The AH e-text hyphenates compounds (tri-phalā); the headword check reads them joined.
        rec['text'] = plain(' '.join(rec.pop('words'))).replace('-', '')
    return out


# ----------------------------------------------------------------------------- pages that cite
def frontmatter(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'---\r?\n([\s\S]*?)\r?\n---\r?\n?', raw)
    head = m.group(1) if m else ''
    t = re.search(r'^title:\s*"?(.*?)"?\s*$', head, re.M)
    return (t.group(1) if t else None), raw[m.end():] if m else raw


def find_cites(cfg, counts, text):
    """(sthana slug, chapter, cite string) for every citation of this text in `text` that names the
    text, a section and a chapter number within that section's chapter count."""
    out = []
    sth = '|'.join(f'(?P<s{i}>{r})' for i, (_, r) in enumerate(cfg['sthanaRe']))
    rx = re.compile(rf"(?P<name>{cfg['names'].pattern})[\s,.]*(?:{sth})(?![A-Za-zāīūśṣṛ])[\s,.]*(?:[Ss]th[aā]na|[Tt]antra)?[\s,.]*(?:[Cc]hapter|[Aa]dhy[aā]ya|Ch\.)?[\s,.]*(?P<ch>\d{{1,2}})(?![\d])(?P<v>\s?[./:]\s?\d+(?:\s?-\s?\d+)?)?")
    for m in rx.finditer(text):
        i = next(i for i in range(len(cfg['sthanaRe'])) if m.group(f's{i}'))
        sslug = cfg['sthanaRe'][i][0]
        ch = int(m.group('ch'))
        if 1 <= ch <= counts[sslug]:
            out.append((sslug, ch, re.sub(r'\s+', ' ', m.group(0)).strip()))
    return out


def citing_pages(cfg, counts):
    cites = {}

    def add(href, title, found):
        for sslug, ch, c in found:
            e = cites.setdefault(f'{sslug}/{ch}', {}).setdefault(href, {'href': href, 'title': title, 'cites': []})
            if c not in e['cites']:
                e['cites'].append(c)

    cdir = os.path.join(ROOT, 'content')
    for kind in sorted(os.listdir(cdir)):
        if not os.path.isdir(os.path.join(cdir, kind)):
            continue
        for f in sorted(os.listdir(os.path.join(cdir, kind))):
            if not f.endswith('.md'):
                continue
            slug = f[:-3]
            if kind == 'text' and slug == cfg.get('hubSlug'):
                continue
            title, body = frontmatter(os.path.join(cdir, kind, f))
            add(f'/{kind}/{slug}/', title or slug, find_cites(cfg, counts, body))
    for rel, kind, tkey in (('src/data/lexicon.json', 'lexicon', 'iast'), ('src/data/concepts.json', 'concept', 'title')):
        doc = json.load(open(os.path.join(ROOT, rel), encoding='utf-8'))
        for r in doc.get('records', []):
            if not r.get('slug'):
                continue
            add(f"/{kind}/{r['slug']}/", r.get(tkey) or r.get('name') or r['slug'],
                find_cites(cfg, counts, json.dumps(r, ensure_ascii=False)))
    return cites


# ----------------------------------------------------------------------------- herbs
# Headwords whose spelling also names a different herb page, or a food or base liquid rather than a
# plant page: named, never linked.
HOMONYMS = {'madhuka', 'vasā', 'madhu', 'kṣīra', 'ghṛta', 'taila', 'lavaṇa', 'saindhava', 'sarpis', 'māṃsa',
            'mūtra', 'dadhi', 'takra', 'jala', 'udaka', 'rasa', 'yava', 'śāli', 'kṣāra', 'agni', 'arka',
            # The page check ignores vowel length, so these could be another word: madhūka/madhuka
            # (licorice), vāsā/vasā (fat), tāla/tala (a measure).
            'madhūka', 'vāsā', 'tāla'}


# Words of the topic lines that share a spelling with a herb page but name a disorder there.
NOT_SUBSTANCES = {'kāmalā', 'kumbhīkā', 'sūryāvarta', 'vṛddhi'}


def herb_index():
    out = {}
    d = os.path.join(ROOT, 'content', 'herb')
    for f in sorted(os.listdir(d)):
        if not f.endswith('.md'):
            continue
        slug = f[:-3]
        with open(os.path.join(d, f), encoding='utf-8') as fh:
            head = fh.read(2000)
        t = re.search(r'^title:\s*"?(.*?)"?\s*$', head, re.M)
        s = re.search(r'^sanskrit:\s*"?(.*?)"?\s*$', head, re.M)
        title = t.group(1) if t else slug
        keys = {re.sub(r'[^a-z]', '', slug)}
        if s and s.group(1).strip():
            keys.add(re.sub(r'[^a-z]', '', s.group(1).split(',')[0].lower()))
        for k in keys:
            out.setdefault(k, (slug, title))
    return out


# ----------------------------------------------------------------------------- build
def main():
    slug = sys.argv[1] if len(sys.argv) > 1 else sys.exit('usage: text-chapters.py <ashtanga-hridaya|sushruta-samhita>')
    cfg = TEXTS[slug]
    cfg['hubSlug'] = slug
    upto = os.environ.get('PUBLISH_UPTO')
    upto = tuple(int(x) for x in upto.split('/')) if upto else None
    sarit = sarit_chapters(cfg)
    topics = {}
    tdir = os.path.join(MEAS, cfg.get('topicsDir', 'topics-ah-su'))
    for f in sorted(os.listdir(tdir)):
        if f.endswith('.json'):
            for k, v in json.load(open(os.path.join(tdir, f), encoding='utf-8')).items():
                topics[k] = v
    gaps = chapter_rows(cfg)
    counts = {}
    for r in gaps:
        sslug = cfg['sthanas'][int(r['sthana_no']) - 1][0]
        counts[sslug] = max(counts.get(sslug, 0), int(r['chapter_no']))
    cites = citing_pages(cfg, counts)
    herbs = herb_index()
    code = cfg['code'].lower()
    records, held = [], []
    for r in sorted(gaps, key=lambda r: (int(r['sthana_no']), int(r['chapter_no']))):
        si, n = int(r['sthana_no']), int(r['chapter_no'])
        sslug, sname, abbr = cfg['sthanas'][si - 1]
        key = f'{sslug}/{n}'
        sa = sarit.get(f'{si}/{n}')
        tp = topics.get(f'{code}/{si}/{n}') or {}
        why = []
        name = re.sub(r'\s*Adhyāya$', '', r['chapter_name_iast']).strip()
        name = re.sub(r'adhyāya$', '', re.sub(r'ādhyāya$', 'a', name))
        if name and cfg.get('rows') == 'texts-candidates':
            name = name[0].upper() + name[1:]
        basis = BASIS[r['name_basis']] if name else None
        if name in SPELLING:
            name = SPELLING[name]
            basis += ', with a misspelling in the e-text corrected'
        if not name:
            why.append('chapter name not yet read')
        if r['note'] == 'unreviewed name':
            why.append('kept for the next review')
        if r['note'] and 'typo' in r['note']:
            basis += ', where the e-text misspells it'
        if r['note'] and 'colophon repeats' in r['note']:
            basis = BASIS['opening formula (SARIT)'] + ' (its closing colophon repeats the previous chapter\'s name)'
        if not sa or not sa['verses']:
            why.append('no verse count in the SARIT file')
        elif str(sa['verses']) != r['verse_count']:
            why.append(f"count {sa['verses']} differs from the source table {r['verse_count']}")
        tlist = [{'pada': None, 'from': int(t['from']), 'to': int(t['to']), 'text': t['text'].strip()} for t in tp.get('topics', [])]
        last = 0
        for t in tlist:
            if not (1 <= t['from'] <= t['to'] <= (sa['verses'] if sa else 0)) or t['from'] <= last:
                why.append(f"topic range {t['from']}-{t['to']} out of order or out of range")
            last = t['to']
        if len(tlist) < (2 if sa and sa['verses'] < 6 else 3):
            why.append('fewer than three topic lines')
        if upto and (si, n) > upto:
            why.append('kept for the next review')
        named, seen = [], set()
        cands = tp.get('named')
        if cands is None and cfg.get('rows') == 'texts-candidates':
            # No hand list: the Sanskrit plant names our own topic lines use that match a herb page.
            words = re.findall(r"[a-zāīūṛṝḷṃṁḥṅñṭḍṇśṣ]+", unicodedata.normalize('NFC', ' '.join(
                [tp.get('summary', ''), *[t['text'] for t in tp.get('topics', [])]]).lower()))
            cands = [w for w in dict.fromkeys(words)
                     if len(plain(w)) >= 4 and w not in HOMONYMS and w not in NOT_SUBSTANCES
                     and fold(w) in herbs and not w.isascii()]
        for nm in cands or []:
            nm = unicodedata.normalize('NFC', nm.strip().lower())
            p = plain(nm)
            stem = p[:max(4, len(p) - 1)]
            if not nm or nm in seen or not sa or stem not in sa['text']:
                continue
            seen.add(nm)
            h = None if nm in HOMONYMS else herbs.get(fold(nm))
            named.append({'name': nm, **({'herb': h[0], 'herbTitle': h[1]} if h else {})})
        cited = sorted(cites.get(key, {}).values(), key=lambda x: x['href'])
        rec = {
            'key': key,
            'sthana': sslug,
            'sthanaName': sname,
            'abbr': abbr,
            'n': n,
            'iast': f'{name} Adhyāya' if name else None,
            'devanagari': deva(f'{name} Adhyāya') if name else None,
            'nameBasis': basis,
            'padaNames': None,
            'verses': sa['verses'] if sa else None,
            'padaVerses': None,
            'summary': (tp.get('summary') or '').strip(),
            'topics': tlist,
            'named': named,
            'cso': None,
            'citedBy': cited,
            'checkedOn': CHECKED_ON,
        }
        visible = ' '.join([rec['iast'] or '', rec['summary'], *[t['text'] for t in tlist],
                            *[x['name'] for x in named], *[x['title'] for x in cited]])
        if len(visible) + 250 < FLOOR:
            why.append(f'under the {FLOOR}-character floor')
        rec['status'] = 'hold' if why else 'publish'
        if why:
            rec['held'] = why
            held.append((key, why))
        records.append(rec)

    data = {
        'text': slug,
        'built': CHECKED_ON,
        'loc': cfg['loc'],
        'edition': cfg['edition'],
        'editionShort': cfg['editionShort'],
        'countNote': cfg['countNote'],
        **({'units': cfg['units']} if cfg.get('units') else {}),
        **({'structure': cfg['structure']} if cfg.get('structure') else {}),
        'sarit': {'url': 'http://sarit.indology.info/', 'licence': 'CC BY-SA 3.0'},
        'meta': {
            'slug': slug, 'title': cfg['title'], 'iast': cfg['iast'], 'devanagari': deva(cfg['iast']),
            'sthanas': [{'slug': s, 'name': nm, 'abbr': ab,
                         'chapters': [{'n': c['n'], 'iast': c['iast']} for c in records if c['sthana'] == s]}
                        for s, nm, ab in cfg['sthanas']],
        },
        'chapters': records,
    }
    txt = json.dumps(data, ensure_ascii=False, indent=1)
    for bad in ('—', '–'):
        if bad in txt:
            sys.exit(f'{slug}-chapters.json: contains an em or en dash')
    out = os.path.join(ROOT, 'src', 'data', 'texts', f'{slug}-chapters.json')
    with open(out, 'w', encoding='utf-8') as fh:
        fh.write(txt + '\n')
    pub = sum(1 for r in records if r['status'] == 'publish')
    print(f'wrote {os.path.relpath(out, ROOT)}: {len(records)} chapters, {pub} publish, {len(held)} hold, '
          f'{sum(len(r["citedBy"]) for r in records if r["status"] == "publish")} citing links, '
          f'{sum(1 for r in records if r["status"] == "publish" for x in r["named"] if x.get("herb"))} herb links')
    for k, w in held:
        print('  hold', k, '; '.join(w))


main()
