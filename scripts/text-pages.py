#!/usr/bin/env python3
"""
Build the JSON files the classical-text, chronology, nighantu index, lexicon and studies pages render from.

Reads the gather outputs in the local measurement/ folder (gitignored) and the
herb collection, and writes src/data/texts/*.json. Only words, counts, locators,
dates with their citations and links are written. No verse text and no abstract text.

Run from the repository root:  python3 scripts/text-pages.py
"""
import csv, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAIN = os.environ.get('ATLAS_MAIN', ROOT)
MEAS = os.path.join(MAIN, 'measurement')
OUT = os.path.join(ROOT, 'src', 'data', 'texts')
os.makedirs(OUT, exist_ok=True)

HIML = 'https://archive.org/details/Meulenbeld-HIML'
HIML_IA = 'Meulenbeld, A History of Indian Medical Literature, vol. IA (Groningen: Egbert Forsten, 1999)'
HIML_IIA = 'Meulenbeld, A History of Indian Medical Literature, vol. IIA (Groningen: Egbert Forsten, 2000)'


def herb_titles():
    out = {}
    d = os.path.join(ROOT, 'content', 'herb')
    for f in os.listdir(d):
        if not f.endswith('.md'):
            continue
        with open(os.path.join(d, f), encoding='utf-8') as fh:
            head = fh.read(800)
        m = re.search(r'^title:\s*"?(.*?)"?\s*$', head, re.M)
        out[f[:-3]] = m.group(1) if m else f[:-3]
    return out


HERBS = herb_titles()


def slugify(s):
    import unicodedata
    s = unicodedata.normalize('NFD', s)
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def write(name, data):
    p = os.path.join(OUT, name)
    txt = json.dumps(data, ensure_ascii=False, indent=1)
    for bad in ('—', '–'):
        if bad in txt:
            sys.exit(f'{name}: contains an em or en dash; fix the source string')
    with open(p, 'w', encoding='utf-8') as fh:
        fh.write(txt + '\n')
    print('wrote', os.path.relpath(p, ROOT), len(txt), 'bytes')


# ----------------------------------------------------------------------------- nighantu detail
detail = json.load(open(os.path.join(MEAS, 'coverage/ext/13-nighantus-detail.json'), encoding='utf-8'))
by_rank = {n['rank']: n for n in detail['nighantus']}


def open_copies(n):
    rows = []
    for o in n.get('open_copies', []):
        if not o.get('url'):
            rows.append({'where': o['where'], 'status': o.get('status', '')})
            continue
        rows.append({
            'where': o['where'], 'url': o['url'],
            'label': o.get('label', '').replace('(GOVT-CITE: cite, do not copy)', '(linked for reading, not copied)'),
            'licence': o.get('licence_note', ''), 'checked': o.get('verified', ''),
        })
    return rows


def editions(n):
    return [{
        'editor': e.get('editor'), 'title': e.get('title'), 'publisher': e.get('publisher'),
        'year': e.get('year'), 'licence': e.get('copyright'),
        'verified': e.get('verified') if e.get('verified') else False,
    } for e in n.get('editions', [])]


# ----------------------------------------------------------------------------- 1-2. Raja Nighantu
toc = json.load(open(os.path.join(MEAS, 'raja/toc.json'), encoding='utf-8'))
entries = json.load(open(os.path.join(MEAS, 'raja/entries.json'), encoding='utf-8'))
raja_detail = by_rank[2]
enigh = {v['number']: v for v in raja_detail['vargas']}

KIND_LABEL = {
    'lands': 'lands and terrain', 'terms': 'earth and plant-part terms', 'dravya': 'substances (dravya)',
    'people': 'people and the body', 'animals': 'animals', 'diseases': 'diseases',
    'qualities': 'qualities (guna)', 'groups': 'named groups of drugs', 'homonyms': 'words with several meanings',
}

vargas = []
for v in toc['vargas']:
    if v['kind'] == 'front':
        continue
    rows = [e for e in entries if e['varga'] == v['number']]
    ents = []
    for e in rows:
        pages = []
        for p in e.get('pages', []):
            # Low matches are kept so the page can name them as plain text; only high and medium link.
            if p['confidence'] not in ('high', 'medium', 'low') or p['slug'] not in HERBS:
                continue
            pages.append({'slug': p['slug'], 'title': HERBS[p['slug']], 'confidence': p['confidence']})
        # Unconfirmed entries (no stated count and no properties verse) stay in the data, flagged,
        # and are left off the published pages.
        ents.append({
            'sanskrit': e['sanskrit'], 'synonyms': e['synonymsListed'], 'statedCount': e['statedCount'],
            'verses': e['verses'], 'synonymVerses': e['synonymVerses'], 'parse': e['parse'],
            'confirmed': e['parse'] != 'unconfirmed', 'pages': pages,
        })
    gap = [g for g in toc['gaps'] if g.lower().startswith(v['name'].split(' ')[0].lower())]
    vargas.append({
        'number': v['number'], 'name': v['name'], 'slug': slugify(v['name'].replace(' varga', '')),
        'kind': v['kind'], 'kindLabel': KIND_LABEL.get(v['kind'], v['kind']),
        'verses': v['verses'], 'numberBasis': v['numberBasis'],
        'dcsUrl': v['dcs'][0]['url'] if v.get('dcs') else None,
        'eNighantuSections': enigh.get(v['number'], {}).get('e_nighantu_sections'),
        'enumerated': v['kind'] == 'dravya',
        'gap': gap[0] if gap else None,
        'entries': ents,
    })

raja = {
    'slug': 'raja-nighantu',
    'title': 'Raja Nighantu',
    'iast': 'Rājanighaṇṭu',
    'devanagari': 'राजनिघण्टु',
    'altTitle': 'Abhidhānacūḍāmaṇi',
    'author': 'Narahari Paṇḍita',
    'genre': 'nighantu',
    'description': raja_detail['description'],
    'date': {
        'display': '15th or 16th century CE, and not earlier than the 15th',
        'start': 1400, 'end': 1600,
        'sources': [{
            'cite': f'{HIML_IIA}, pp. 269-270', 'url': HIML,
            'basis': 'It names the Madanapalanighantu (1375) as a source, so it is later. The Bhavaprakasha (c. 1550-1590) draws on it (same volume, p. 241).',
        }],
        'disagreement': [
            {'view': 'an earlier date', 'held': 'given in some Indian textbooks', 'source': None,
             'note': 'It is not stated or drawn here until it is traced to a named scholarly source.'},
            {'view': 'late 15th or early 16th century', 'held': 'Alandi Ashram overview', 'source': 'historyofayurveda.org library, 13 May 2018 (secondary)',
             'note': 'Sits inside the HIML range.'},
        ],
    },
    'structure': {
        'vargas': 23,
        'versesDcs': sum(v['verses'] for v in toc['vargas']),
        'entriesParsed': len(entries),
        'entriesConfirmed': toc['summary']['entriesConfirmed'],
        'dravyaVargasParsed': toc['summary']['dravyaVargasParsed'],
        'secondaryTotal': toc['summary']['secondaryDravyaTotal'],
    },
    'editions': editions(raja_detail),
    'openCopies': open_copies(raja_detail),
    'source': toc['source'],
    'gaps': toc['gaps'],
    'vargas': vargas,
    'builtAt': toc['builtAt'],
}
write('raja-nighantu.json', raja)

# ----------------------------------------------------------------------------- 2b. Madanapala Nighantu
# The DCS holds three of its thirteen vargas; those three are indexed entry by entry from
# measurement/madanapala/ (scripts/raja.mjs with TEXT=madanapala). The other ten are listed by
# name from the NIIMH e-Nighantu table of contents and get no page of their own yet.
mtoc = json.load(open(os.path.join(MEAS, 'madanapala/toc.json'), encoding='utf-8'))
ments = json.load(open(os.path.join(MEAS, 'madanapala/entries.json'), encoding='utf-8'))
mp_detail = by_rank[3]
# Abhayadi verses 9-15 name the seven kinds of haritaki; they are not separate substances.
MP_SKIP = lambda e: e['varga'] == 1 and int(e['verses'].split('-')[0]) < 19
# Name matches checked by hand and found to point at a different plant.
MP_DEMOTE = {('bilva', 'kapittha'), ('jīvaka', 'rishabhaka'), ('śatapuṣpā', 'fennel'), ('śatapuṣpā', 'fennel-herb'),
             ('śatapuṣpā', 'mishreya'), ('brāhmī', 'mandukparni')}
MP_CONTENTS = {
    3: 'camphor and other aromatics', 5: 'trees, from the banyan (vaṭa)', 6: 'fruits', 7: 'vegetables (śāka)',
    8: 'waters, milks and other liquids', 9: 'sugarcane and its products', 10: 'grains', 11: 'cooked foods made from grains',
    12: 'meats', 13: 'mixed groups (miśraka)',
}
mdcs = {v['number']: v for v in mtoc['vargas']}
mvargas = []
for ev in mp_detail['vargas']:
    num = ev['number']
    name = ev['name'].replace('varga', ' varga').replace('ādi ', 'ādi ').strip()
    name = name[0].upper() + name[1:]
    d = mdcs.get(num)
    if d:
        ents = []
        for e in ments:
            if e['varga'] != num or MP_SKIP(e):
                continue
            pages = []
            for pg in e.get('pages', []):
                if pg['slug'] not in HERBS:
                    continue
                conf = 'low' if (e['sanskrit'], pg['slug']) in MP_DEMOTE else pg['confidence']
                pages.append({'slug': pg['slug'], 'title': HERBS[pg['slug']], 'confidence': conf})
            ents.append({
                'sanskrit': e['sanskrit'], 'synonyms': e['synonymsListed'], 'statedCount': e['statedCount'],
                'verses': e['verses'], 'synonymVerses': e['synonymVerses'], 'parse': e['parse'],
                'confirmed': e['parse'] != 'unconfirmed', 'pages': pages,
            })
        mvargas.append({
            'number': num, 'name': d['name'], 'slug': slugify(d['name'].replace(' varga', '')),
            'kind': 'dravya', 'kindLabel': 'substances (dravya)', 'verses': d['verses'], 'numberBasis': d['numberBasis'],
            'dcsUrl': d['dcs'][0]['url'], 'eNighantuSections': ev.get('e_nighantu_sections'),
            'enumerated': True, 'gap': None, 'entries': ents,
        })
    else:
        mvargas.append({
            'number': num, 'name': name, 'slug': slugify(name.replace(' varga', '')), 'kind': 'other',
            'kindLabel': MP_CONTENTS.get(num, ''), 'verses': None, 'numberBasis': 'NIIMH e-Nighantu table of contents',
            'dcsUrl': None, 'eNighantuSections': ev.get('e_nighantu_sections'), 'enumerated': False, 'gap': None,
            'page': False, 'entries': [],
        })
mconf = sum(1 for v in mvargas for e in v['entries'] if e['confirmed'])
madanapala = {
    'slug': 'madanapala-nighantu',
    'title': 'Madanapala Nighantu',
    'iast': 'Madanapālanighaṇṭu',
    'devanagari': 'मदनपालनिघण्टु',
    'altTitle': 'Madanavinoda',
    'author': 'King Madanapāla',
    'authorNote': 'Each varga closes by naming the work Madanavinoda and its maker as King Madana (DCS colophons of vargas 1 and 4). Whether the king or a court scholar wrote it is debated.',
    'genre': 'nighantu',
    'description': mp_detail['description'],
    'lead': ('The Madanapala Nighantu (Madanapālanighaṇṭu, also called the Madanavinoda) is a Sanskrit lexicon of drugs, '
             'foods and minerals attributed to King Madanapāla. Meulenbeld\'s History of Indian Medical Literature dates it to 1375 CE. '
             'It is arranged in 13 vargas. The Digital Corpus of Sanskrit holds three of them, and this page lists their '
             f'{mconf} entries that the text confirms, with links to this site\'s page for the same dravya.'),
    'date': {
        'display': '1375 CE',
        'start': 1375, 'end': 1375,
        'sources': [{
            'cite': f'{HIML_IIA}, p. 195', 'url': HIML,
            'basis': 'The Raja Nighantu names it as a source and is therefore later (same volume, p. 269).',
        }],
        'disagreement': [
            {'view': 'authorship', 'held': 'debated', 'source': None,
             'note': 'Whether King Madanapāla himself or a scholar at his court composed it is debated.'},
        ],
    },
    'structure': {
        'vargas': 13,
        'versesDcs': sum(v['verses'] for v in mtoc['vargas']),
        'dcsNote': '3 of the 13 vargas are in the DCS copy',
        'entriesParsed': sum(len(v['entries']) for v in mvargas),
        'entriesConfirmed': mconf,
        'dravyaVargasParsed': len(mtoc['vargas']),
        'secondaryTotal': mtoc['summary']['secondaryDravyaTotal'],
    },
    'vargaNote': ('Varga numbers and names follow the table of contents of the NIIMH e-Nighantu edition; for the three vargas the '
                  'Digital Corpus of Sanskrit holds, the closing verse of each chapter agrees. Only those three have an entry list here.'),
    'editionCheck': ('The Venkateshwar Press print of 1902 is out of copyright (two scans on archive.org) and is the edition the '
                     'numbers will be checked against.'),
    'citeEdition': 'Venkateshwar Press, Bombay, 1902',
    'editions': [{**e, 'editor': None if (e['editor'] or '').startswith('not given') else e['editor'],
                  'licence': 'copyright status not yet checked' if e['licence'] == 'check' else e['licence']} for e in editions(mp_detail)],
    'openCopies': [o for o in open_copies(mp_detail) if o.get('url') and o['licence'] in ('PD', 'GOVT-CITE')] + [{
        'where': 'DCS (Digital Corpus of Sanskrit)', 'label': 'lemmatised text of vargas 1, 2 and 4', 'licence': 'CC BY 4.0',
        'url': 'https://github.com/OliverHellwig/sanskrit/tree/master/dcs/data/conllu/files/Madanap%C4%81lanigha%E1%B9%87%E1%B9%ADu'}],
    'source': mtoc['source'],
    'gaps': mtoc['gaps'] + ['The opening verses of the Abhayādi varga (9-15) name the seven kinds of harītakī; they are part of the harītakī entry and are not listed as entries of their own.'],
    'vargas': mvargas,
    'builtAt': mtoc['builtAt'],
}
write('madanapala-nighantu.json', madanapala)

# ----------------------------------------------------------------------------- 3. chronology
ver = list(csv.DictReader(open(os.path.join(MEAS, 'coverage/ext/12-chronology-verified.tsv'), encoding='utf-8'), delimiter='\t'))

# Plotting bounds are our reading of each cited range, in years CE (negative = BCE). They are
# a drawing aid only; the cited wording in `display` is what the page states as the date.
#   s, e: start and end of the main range. so/eo: the bound is open (before X / after X).
#   alt: other views that the cited HIML page itself reports, with who holds them.
#   layer: a second dated layer of the same work.
P = {
    "Caraka Samhita (Caraka's redaction)": dict(s=-100, e=200, g='samhita', link='/text/charaka-samhita/'),
    "Caraka Samhita (Dridhabala's completion)": dict(s=300, e=500, g='samhita', link='/text/charaka-samhita/'),
    'Sushruta Samhita': dict(s=-200, e=500, so=True, g='samhita',
                             layer=dict(s=500, e=800, label='extant text with the Uttaratantra known by the late 8th c.')),
    'Ashtanga Sangraha': dict(s=600, e=750, eo=True, g='samhita'),
    'Ashtanga Hridaya': dict(s=600, e=850, so=True, g='samhita', link='/text/ashtanga-hridaya/'),
    'Bhela Samhita': dict(s=600, e=900, g='samhita'),
    'Kashyapa Samhita': dict(s=600, e=900, g='samhita',
                             alt=[dict(s=1000, e=1300, who='Tewari (later changes), as reported by Meulenbeld, IIA p. 40')]),
    'Harita Samhita (printed text)': dict(s=700, e=1000, g='samhita'),
    'Bower Manuscript': dict(s=350, e=375, g='manuscript',
                             alt=[dict(s=300, e=600, who='Filliozat, as reported by Meulenbeld, IIA pp. 4, 11')]),
    'Nirantarapadavyakhya (on Caraka)': dict(s=600, e=800, g='commentary'),
    'Ayurvedadipika (on Caraka)': dict(s=1050, e=1075, g='commentary'),
    'Bhanumati (on Sushruta)': dict(s=1050, e=1075, g='commentary'),
    'Cikitsasangraha (Cakradatta)': dict(s=1050, e=1075, g='compendium'),
    'Carakatattvapradipika (on Caraka)': dict(s=1475, e=1500, g='commentary'),
    'Nyayacandrika Panjika (on Sushruta)': dict(s=980, e=1020, g='commentary',
                                                alt=[dict(s=900, e=1100, who='Haldar (10th or 10th-11th c.), as reported by Meulenbeld, IA pp. 382-383')]),
    'Nibandhasangraha (on Sushruta)': dict(s=1150, e=1200, g='commentary'),
    "Indu's commentaries (Shashilekha on AS; on AH)": dict(s=1000, e=1150, g='commentary',
                                                         alt=[dict(s=1200, e=1300, who='P.V. Sharma, as reported by Meulenbeld, IA p. 674')]),
    'Sarvangasundara (on AH)': dict(s=1150, e=1200, g='commentary',
                                    alt=[dict(s=1215, e=1225, who='Hoernle (c. 1220), which Meulenbeld rejects, IA pp. 663-664')]),
    'Ayurvedarasayana (on AH)': dict(s=1250, e=1300, g='commentary'),
    'Madhava Nidana (Rugvinishcaya)': dict(s=650, e=900, g='compendium'),
    'Madhukosha (on Madhava Nidana)': dict(s=1100, e=1200, g='commentary',
                                           alt=[dict(s=1240, e=1300, who='Hoernle (c. 1240), which Meulenbeld rejects, IIA pp. 75-76')]),
    'Atankadarpana (on Madhava Nidana)': dict(s=1325, e=1375, g='commentary'),
    'Siddhayoga (Vrinda Madhava)': dict(s=875, e=925, g='compendium',
                                        alt=[dict(s=975, e=1000, who='Bhattacharyya, as reported by Meulenbeld, IIA p. 82')]),
    'Sharangadhara Samhita': dict(s=1300, e=1400, g='compendium', link='/text/sharangadhara-samhita/',
                                  alt=[dict(s=1200, e=1300, who='the usual placement that Meulenbeld reports, IIA p. 207')]),
    'Dipika (on Sharangadhara)': dict(s=1300, e=1400, g='commentary'),
    'Bhavaprakasha': dict(s=1550, e=1590, g='compendium'),
    'Bhavaprakasha Nighantu': dict(s=1550, e=1590, g='nighantu', link='/bhavaprakasha/'),
    'Cikitsasarasangraha (Vangasena)': dict(s=1050, e=1100, g='compendium',
                                            alt=[dict(s=1200, e=1210, who='P.V. Sharma (c. 1205), as reported by Meulenbeld, IIA p. 228')]),
    'Gadanigraha': dict(s=1200, e=1250, g='compendium'),
    'Shodhala Nighantu': dict(s=1200, e=1250, g='nighantu'),
    'Yogaratnakara': dict(s=1700, e=1750, g='compendium',
                          alt=[dict(s=1650, e=1725, who='Gode, as reported by Meulenbeld, IIA p. 325')]),
    'Bhaishajya Ratnavali': dict(s=1700, e=1800, g='compendium',
                                 layer=dict(s=1800, e=1900, label='chapters 2, 4 and 76-106 added in the 19th c.')),
    'Ashtanga Nighantu': dict(s=800, e=1000, g='nighantu'),
    'Dhanvantari Nighantu': dict(s=1000, e=1100, g='nighantu'),
    'Madanapala Nighantu (Madanavinoda)': dict(s=1374, e=1376, g='nighantu', link='/text/madanapala-nighantu/'),
    'Kaiyadeva Nighantu (Pathyapathyavibodhaka)': dict(s=1400, e=1450, g='nighantu'),
    'Raja Nighantu (Abhidhanacudamani)': dict(s=1400, e=1600, g='nighantu', link='/text/raja-nighantu/'),
    'Rasahridayatantra': dict(s=900, e=1100, g='rasa',
                              alt=[dict(s=775, e=825, who='Kale (late 8th or early 9th c.), which Meulenbeld rejects, IIA p. 621')]),
    'Rasarnava': dict(s=1100, e=1350, so=True, g='rasa',
                      alt=[dict(s=1100, e=1200, who='most scholars, after P.C. Ray, as reported by Meulenbeld, IIA p. 684')]),
    'Rasendracudamani': dict(s=1100, e=1375, so=True, g='rasa',
                             alt=[dict(s=1100, e=1300, who='the usual placement that Meulenbeld reports, IIA p. 713')]),
    'Rasaratnasamuccaya': dict(s=1500, e=1600, g='rasa'),
    'Anandakanda': dict(s=1200, e=1500, eo=True, g='rasa'),
}
GENRES = {
    'samhita': 'Samhitas', 'commentary': 'Commentaries', 'compendium': 'Compendia and formularies',
    'nighantu': 'Nighantus', 'rasa': 'Rasa shastra', 'manuscript': 'Manuscripts',
}

# Public wording for the texts not yet placed: what was looked at, without working notes.
UNPLACED_CITE = {
    'Jalpakalpataru (on Caraka)': 'Meulenbeld, HIML vol. IA (1999), pp. 180-200 read; no dated passage found there',
    'Carakanyasa (on Caraka)': 'Meulenbeld, HIML vol. IA (1999), p. 189 mentions it but gives no date range',
    'Sahasrayoga': 'not yet looked up in HIML',
}

chron, unplaced = [], []
for r in ver:
    t = r['text']
    page = re.sub(r'\s*\(archive\.org/details/Meulenbeld-HIML\)', '', r['source'])
    row = {
        'text': t, 'author': r['author'], 'display': r['date_range'], 'cite': page,
        'url': HIML if 'Meulenbeld' in page else None, 'agreement': r['agreement'],
    }
    if t not in P:
        row['cite'] = UNPLACED_CITE.get(t, row['cite'])
        unplaced.append(row)
        continue
    p = P[t]
    row.update({
        'genre': p['g'], 'start': p['s'], 'end': p['e'], 'startOpen': p.get('so', False),
        'endOpen': p.get('eo', False), 'alt': p.get('alt', []), 'layer': p.get('layer'), 'link': p.get('link'),
    })
    chron.append(row)
chron.sort(key=lambda x: (x['start'], x['end']))
write('chronology.json', {
    'axis': {'start': -200, 'end': 1900},
    'genres': GENRES, 'rows': chron, 'unplaced': unplaced,
    'checkedAgainst': 'HIML page scans on archive.org, read page by page on 12 Dec 2026',
})

# ----------------------------------------------------------------------------- 6. nighantus index
VERIFIED = {r['text']: r for r in ver}
NMAP = {
    1: ('Bhavaprakasha Nighantu', '/bhavaprakasha/'),
    2: ('Raja Nighantu (Abhidhanacudamani)', '/text/raja-nighantu/'),
    3: ('Madanapala Nighantu (Madanavinoda)', '/text/madanapala-nighantu/'),
    4: ('Dhanvantari Nighantu', None),
    5: ('Kaiyadeva Nighantu (Pathyapathyavibodhaka)', None),
    12: ('Shodhala Nighantu', None),
}
# Other views shown on each card. Only a view with a named source carries a date; the rest are
# described without one. Ranks with nothing recorded show nothing.
NDIS = {
    2: 'Some Indian textbooks give an earlier date; it is not stated here until it is traced to a named scholarly source. '
       'An overview on historyofayurveda.org (Alandi Ashram, 2018, secondary) gives the late 15th or early 16th c.',
    3: 'Whether the king himself or a court scholar wrote it is debated.',
    4: 'Meulenbeld keeps it apart from a different work also called Dhanvantarinighantu, the Akaradinighantu of Amrtanandin '
       '(c. 1300; HIML IIA p. 157). Other ranges in review literature are not yet traced to a page.',
    5: 'A 2022 review (IJSRA-2022-0168) gives 1425-1450.',
    6: 'Vogel (1979) prefers the 6th c. Other proposals are not yet traced to a page.',
    8: 'Volume dates differ across printings (vol. 4 scan dated 1898, vol. 1 Kalyan reprint 1901).',
    12: 'Placed after the Dhanvantari and before the Madanapala Nighantu. Soni (IJFMR 5(3), 2023) gives the 12th to 13th c.',
}
cards = []
for n in detail['nighantus']:
    vk, link = NMAP.get(n['rank'], (None, None))
    v = VERIFIED.get(vk) if vk else None
    if v:
        date = {'display': v['date_range'], 'cite': re.sub(r'\s*\(archive\.org.*\)', '', v['source']), 'checked': True}
    else:
        src = n['date']['source']
        checked = False
        # Printed-book imprints are dated by the imprint itself, not by a scholar.
        if re.match(r'^1[89]\d\d', n['date']['range']):
            checked = 'imprint'
        cite = re.sub(r';?\s*\(?date carried from [^)]*\)?', '', src)
        cite = re.sub(r',?\s*via 12-chronology\.tsv', '', cite)
        cite = cite.replace('credibility-map.md First Schedule entry', 'Drugs and Cosmetics Act 1940, First Schedule, entry')
        date = {'display': n['date']['range'], 'cite': cite.strip(' ;'), 'checked': checked}
        if n['rank'] == 9:
            c = VERIFIED['Cikitsasangraha (Cakradatta)']
            date = {'display': c['date_range'] + ' (the date of its author, Cakrapanidatta)',
                    'cite': re.sub(r'\s*\(archive\.org.*\)', '', c['source']), 'checked': True}
    vt = n.get('varga_total')
    oc = [o for o in open_copies(n) if o.get('url')]
    best = next((o for o in oc if o['licence'] == 'PD'), None) or next((o for o in oc if o['where'] == 'archive.org'), None) or (oc[0] if oc else None)
    cards.append({
        'rank': n['rank'], 'name': n['name'], 'iast': n['iast'], 'author': n['author'],
        'date': date, 'disagreement': NDIS.get(n['rank']),
        'vargas': vt if isinstance(vt, int) else None, 'vargasNote': None if isinstance(vt, int) else vt,
        'openCopy': best, 'openCopies': len(oc),
        'noOpenCopy': [o['status'] for o in open_copies(n) if not o.get('url') and o['where'] == 'archive.org'],
        'description': n['description'], 'link': link,
        'sortYear': {1: 1550, 2: 1400, 3: 1374, 4: 1000, 5: 1400, 6: 500, 7: 1675, 8: 1889, 9: 1050, 10: 1867, 11: 1894, 12: 1200}[n['rank']],
    })
cards.sort(key=lambda c: c['sortYear'])
write('nighantus.json', {'cards': cards, 'countNote': detail['count_note'], 'built': detail['built']})

# ----------------------------------------------------------------------------- 4. Charaka Samhita
SU = ['Dīrghaṃjīvitīya', 'Apāmārgataṇḍulīya', 'Āragvadhīya', 'Ṣaḍvirecanaśatāśritīya', 'Mātrāśitīya',
      'Tasyāśitīya', 'Navegāndhāraṇīya', 'Indriyopakramaṇīya', 'Khuḍḍākacatuṣpāda', 'Mahācatuṣpāda',
      'Tisraiṣaṇīya', 'Vātakalākalīya', 'Sneha', 'Sveda', 'Upakalpanīya', 'Cikitsāprābhṛtīya',
      'Kiyantaḥśirasīya', 'Triśothīya', 'Aṣṭodarīya', 'Mahāroga', 'Aṣṭauninditīya', 'Laṅghanabṛṃhaṇīya',
      'Saṃtarpaṇīya', 'Vidhiśoṇitīya', 'Yajjaḥpuruṣīya', 'Ātreyabhadrakāpyīya', 'Annapānavidhi',
      'Vividhāśitapītīya', 'Daśaprāṇāyatanīya', 'Arthedaśamahāmūlīya']
NI = ['Jvara', 'Raktapitta', 'Gulma', 'Prameha', 'Kuṣṭha', 'Śoṣa', 'Unmāda', 'Apasmāra']
VI = ['Rasa', 'Trividhakukṣīya', 'Janapadoddhvaṃsanīya', 'Trividharogaviśeṣavijñānīya', 'Srotas',
      'Rogānīka', 'Vyādhitarūpīya', 'Rogabhiṣagjitīya']
SA = ['Katidhāpuruṣīya', 'Atulyagotrīya', 'Khuḍḍikā Garbhāvakrānti', 'Mahatī Garbhāvakrānti', 'Puruṣavicaya',
      'Śarīravicaya', 'Śarīrasaṃkhyā', 'Jātisūtrīya']
IN = ['Varṇasvarīya', 'Puṣpitaka', 'Parimarśanīya', 'Indriyānīka', 'Pūrvarūpīya', 'Katamāniśarīrīya',
      'Pannarūpīya', 'Avākśirasīya', 'Yasyaśyāvanimittīya', 'Sadyomaraṇīya', 'Aṇujyotīya', 'Gomayacūrṇīya']
CI = {1: 'Rasāyana (four pādas: Abhayāmalakīya, Prāṇakāmīya, Karapracitīya, Āyurvedasamutthānīya)',
      2: 'Vājīkaraṇa (four pādas: Saṃyogaśaramūlīya, Āsiktakṣīrika, Māṣaparṇabhṛtīya, Pumāñjātabalādika)',
      3: 'Jvara', 4: 'Raktapitta', 5: 'Gulma', 22: 'Tṛṣṇā'}
dcs_dir = os.path.join(MAIN, 'sources-private', 'dcs', 'Carakasaṃhitā')
held = set()
for f in os.listdir(dcs_dir):
    m = re.search(r'Ca, (\w+)\.?, (\d+)', f)
    if m:
        held.add((m.group(1).rstrip('.'), int(m.group(2))))


def chapters(key, names, total):
    return [{'n': i, 'name': names.get(i) if isinstance(names, dict) else (names[i - 1] if i <= len(names) else None),
             'dcs': (key, i) in held} for i in range(1, total + 1)]


sthanas = [
    dict(name='Sūtrasthāna', abbr='Sū', chapters=chapters('Sū', SU, 30)),
    dict(name='Nidānasthāna', abbr='Ni', chapters=chapters('Nid', NI, 8)),
    dict(name='Vimānasthāna', abbr='Vi', chapters=chapters('Vim', VI, 8)),
    dict(name='Śārīrasthāna', abbr='Śā', chapters=chapters('Śār', SA, 8)),
    dict(name='Indriyasthāna', abbr='In', chapters=chapters('Indr', IN, 12)),
    dict(name='Cikitsāsthāna', abbr='Ci', chapters=chapters('Cik', CI, 30)),
    dict(name='Kalpasthāna', abbr='Ka', chapters=chapters('Ka', {}, 12)),
    dict(name='Siddhisthāna', abbr='Si', chapters=chapters('Si', {12: 'Uttarabastisiddhi'}, 12)),
]
for s in sthanas:
    s['dcsHeld'] = sum(1 for c in s['chapters'] if c['dcs'])


def vrow(t):
    r = VERIFIED[t]
    cite = UNPLACED_CITE.get(t, re.sub(r'\s*\(archive\.org.*\)', '', r['source']))
    return {'display': r['date_range'], 'cite': cite, 'agreement': r['agreement']}


charaka = {
    'slug': 'charaka-samhita', 'title': 'Charaka Samhita', 'iast': 'Carakasaṃhitā', 'devanagari': 'चरकसंहिता',
    'author': 'Agniveśa\'s teaching of Ātreya Punarvasu, redacted by Caraka and completed by Dṛḍhabala',
    'genre': 'samhita (one of the brihat trayi)',
    'dates': [
        {'layer': "Caraka's redaction", **vrow("Caraka Samhita (Caraka's redaction)")},
        {'layer': "Dridhabala's completion", **vrow("Caraka Samhita (Dridhabala's completion)")},
    ],
    'structureNote': 'The printed vulgate has eight sthanas and 120 chapters. Dṛḍhabala\'s supplement is stated in the closing colophon of Siddhisthāna 12 (DCS file Ca, Si., 12), which says the work was completed by him where it had not come down.',
    'chapterNameBasis': 'Chapter names are taken from each chapter\'s opening formula in the DCS files ("athāto ... vyākhyāsyāmaḥ"). Chapters not held in DCS show only their number until a printed edition is checked.',
    'sthanas': sthanas,
    'dcsFiles': len([f for f in os.listdir(dcs_dir) if f.endswith('.conllu')]),
    'commentaries': [
        {'name': 'Nirantarapadavyākhyā', 'author': 'Jejjaṭa', **vrow('Nirantarapadavyakhya (on Caraka)')},
        {'name': 'Āyurvedadīpikā', 'author': 'Cakrapāṇidatta', **vrow('Ayurvedadipika (on Caraka)'),
         'openCopy': {'label': 'DCS (CC BY 4.0)', 'url': 'https://github.com/OliverHellwig/sanskrit/tree/master/dcs/data/conllu/files/%C4%80yurvedad%C4%ABpik%C4%81'}},
        {'name': 'Carakatattvapradīpikā', 'author': 'Śivadāsasena', **vrow('Carakatattvapradipika (on Caraka)'),
         'openCopy': {'label': 'DCS (CC BY 4.0)', 'url': 'https://github.com/OliverHellwig/sanskrit/tree/master/dcs/data/conllu/files/Carakatattvaprad%C4%ABpik%C4%81'}},
        {'name': 'Carakanyāsa', 'author': 'Bhaṭṭāra Hariścandra', **vrow('Carakanyasa (on Caraka)')},
        {'name': 'Jalpakalpataru', 'author': 'Gaṅgādhara Kaviratna Rāya', **vrow('Jalpakalpataru (on Caraka)')},
    ],
    'editions': [
        {'editor': 'Jādavji Trikamji Ācārya', 'title': 'Carakasaṃhitā with Cakrapāṇidatta\'s Āyurvedadīpikā',
         'publisher': 'Nirnaya Sagar Press, Bombay', 'year': '1941', 'licence': 'probably public domain in India; not yet confirmed',
         'url': 'https://archive.org/details/jTZt_charaka-samhita-sanskrit-of-agnivesha-with-ayurveda-dipika-commentary-ed.-by-vai',
         'verified': 'archive.org metadata, 12 Dec 2026'},
        {'editor': 'Avinash Chandra Kaviratna (tr.)', 'title': 'Charaka-Samhita, translated into English',
         'publisher': 'Calcutta, issued in parts', 'year': '1890 onward', 'licence': 'PD',
         'url': 'https://archive.org/details/BIUSante_47357', 'verified': 'archive.org metadata (BIU Sante copy), 12 Dec 2026'},
    ],
    'openCopies': [
        {'where': 'DCS (Digital Corpus of Sanskrit)', 'label': 'lemmatised text, partial', 'licence': 'CC BY 4.0',
         'url': 'https://github.com/OliverHellwig/sanskrit/tree/master/dcs/data/conllu/files/Carakasa%E1%B9%83hit%C4%81'},
        {'where': 'GRETIL', 'label': 'e-text', 'licence': 'see GRETIL terms',
         'url': 'https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_agniveza-carakasaMhitA-parts-comm.htm'},
        {'where': 'SARIT', 'label': 'TEI e-text', 'licence': 'CC BY-SA', 'url': 'https://sarit.indology.info/'},
        {'where': 'NIIMH e-Caraka', 'label': 'text with translation online', 'licence': 'government copyright: linked for reading, not copied',
         'url': 'https://niimh.nic.in/ebooks/ecaraka/'},
    ],
    'schedule': 'Drugs and Cosmetics Act 1940, First Schedule, entry 13 (to be checked against the gazette text)',
}
write('charaka-samhita.json', charaka)

# ----------------------------------------------------------------------------- 5. lexicon upgrade (agni)
lexrow = next(r for r in csv.DictReader(open(os.path.join(MEAS, 'coverage/ext/11-lexicon.tsv'), encoding='utf-8'), delimiter='\t') if r['lemma'] == 'agni')
# Exact counts over every DCS file held locally, from scripts/dcs-lemma-counts.mjs.
dcs_counts = json.load(open(os.path.join(ROOT, 'src', 'data', 'dcs-lemma-counts.json'), encoding='utf-8'))
agni_counts = dcs_counts['lemmas']['agni']
assert agni_counts['lemmaId'] == lexrow['dcs_lemma_id'], 'lemma id mismatch'
occ = [{'abbr': o['abbr'], 'count': o['count'], 'text': o['text']} for o in agni_counts['occurrences']]
write('lexicon-agni.json', {
    'slug': 'agni', 'iast': 'agni', 'devanagari': 'अग्नि', 'dcsLemmaId': lexrow['dcs_lemma_id'], 'pos': lexrow['pos'],
    'meanings': [
        {'dict': 'Monier-Williams, A Sanskrit-English Dictionary (1899)', 'locator': 'p. 5, col. 1',
         'url': 'https://www.sanskrit-lexicon.uni-koeln.de/scans/MWScan/2020/web/webtc/indexcaller.php',
         'senses': ['fire, including the three sacrificial fires', 'the fire god', 'the fire of the stomach: digestive power, gastric juice',
                    'bile (marked as a lexicographers\' sense)', 'gold (lexicographers)', 'a name for several plants, among them Semecarpus anacardium and Plumbago zeylanica',
                    'the number three']},
        {'dict': 'Apte, The Practical Sanskrit-English Dictionary (1890)', 'locator': 'p. 10, col. c',
         'url': 'https://www.sanskrit-lexicon.uni-koeln.de/scans/AP90Scan/2020/web/webtc/indexcaller.php',
         'senses': ['fire', 'the fire god', 'sacrificial fire of three kinds', 'the fire of the stomach: digestive power, gastric juice',
                    'bile', 'cauterisation (agnikarman)', 'gold', 'the number three',
                    'a name for several plants: citraka (Plumbago zeylanica), raktacitraka, bhallātaka (Semecarpus anacardium), nimbaka']},
    ],
    'meaningsNote': 'Senses are summarised in our words from the printed entries, which are out of copyright, and keep their order. Read through the Cologne Digital Sanskrit Dictionaries scans.',
    'occurrences': occ,
    'occurrenceTotal': agni_counts['total'],
    'occurrenceNote': (f"Every occurrence of the lemma agni, including as part of a compound, in the {dcs_counts['corpus']['texts']} "
                       f"Ayurvedic, rasa and lexicon texts taken from the Digital Corpus of Sanskrit ({dcs_counts['corpus']['files']:,} files; "
                       "Oliver Hellwig, CC BY 4.0). A text the DCS holds only in part is counted for the part it holds: "
                       "the Carakasaṃhitā there lacks most of its Cikitsā, Kalpa and Siddhi chapters."),
    'paryaya': {
        'source': 'Amarakośa, kāṇḍa 1, verses 62-66 in DCS numbering (DCS file AKośa, 1)',
        'basis': 'The words DCS tags as one synonym set (WordSem 42956) with agni. The Amarakośa lists names of fire in general, not of the digestive fire; it is given here because later Ayurvedic texts draw on these names.',
        'words': ['agni', 'vaiśvānara', 'vahni', 'vītihotra', 'dhanaṃjaya', 'kṛpīṭayoni', 'jvalana', 'jātavedas', 'tanūnapāt',
                  'barhis', 'śuṣman', 'kṛṣṇavartman', 'śociṣkeśa', 'uṣarbudha', 'āśrayāśa', 'bṛhadbhānu', 'kṛśānu', 'pāvaka',
                  'anala', 'rohitāśva', 'vāyusakha', 'śikhāvant', 'āśuśukṣaṇi', 'hiraṇyaretas', 'hutabhuj', 'dahana',
                  'havyavāhana', 'saptārcis', 'damunas', 'śukra', 'citrabhānu', 'vibhāvasu', 'śuci', 'appitta'],
    },
})

# ----------------------------------------------------------------------------- 7. studies (guduchi)
lit = next(r for r in csv.DictReader(open(os.path.join(MEAS, 'coverage/ext/14-literature.tsv'), encoding='utf-8'), delimiter='\t') if r['url'].endswith('/herb/guduchi/'))
write('studies-guduchi.json', {
    'page': 'herb/guduchi',
    'query': lit['query'], 'pubmedHits': int(lit['pubmed_hits']), 'reviewHits': int(lit['review_hits']), 'countedOn': '2026-12-12',
    'studies': [
        {'pmid': '33480818', 'doi': '10.1080/19390211.2021.1873214', 'year': 2022, 'type': 'review',
         'authors': 'Yates CR, Bruno EJ, Yates MED', 'journal': 'Journal of Dietary Supplements', 'title': 'Tinospora cordifolia: a review of its immunomodulatory properties',
         'finding': 'Narrative review of the plant\'s chemistry, laboratory pharmacology and safety record as they bear on immune function. It notes that the active constituents of the different extracts have not yet been pinned down.'},
        {'pmid': '38049897', 'doi': '10.1186/s40001-023-01507-7', 'year': 2023, 'type': 'human',
         'authors': 'Verma M, Rawat N, Rani R and others', 'journal': 'European Journal of Medical Research', 'title': 'Adhatoda vasica and Tinospora cordifolia extracts ameliorate clinical and molecular markers in mild COVID-19 patients: a randomized open-label three-armed study',
         'finding': 'Open-label trial in 150 adults who had tested positive for COVID-19 with mild or no symptoms, comparing 14 days of a Tinospora extract, an Adhatoda extract and the two together. There was no placebo arm. The authors report changes in some blood markers; a 14-day open-label trial of this size cannot settle whether the extract helps or harms.'},
        {'pmid': '37573808', 'doi': '10.1016/j.phymed.2023.154976', 'year': 2023, 'type': 'animal',
         'authors': 'Tiwari P, Ali SA, Puri B, Kumar A, Datusalia AK', 'journal': 'Phytomedicine', 'title': 'Tinospora cordifolia Miers enhances the immune response in mice immunized with JEV-vaccine: a network pharmacology and experimental approach',
         'finding': 'Mice given an ethanolic extract daily for 56 days, with a Japanese encephalitis vaccine on day 28, were studied for immune-cell markers against vaccine alone.'},
        {'pmid': '42014374', 'doi': '10.1021/acs.jnatprod.6c00126', 'year': 2026, 'type': 'invitro',
         'authors': 'Rani D, Saroch D, Bhushan A and others', 'journal': 'Journal of Natural Products', 'title': 'Structurally diverse secondary metabolites from the stem of Tinospora cordifolia and their anti-inflammatory potential on RAW264.7 macrophages',
         'finding': 'Compounds isolated from the stem were tested on a mouse macrophage cell line for markers of inflammation.'},
    ],
})
print('done')
