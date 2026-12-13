#!/usr/bin/env python3
"""
Build src/data/texts/charaka-chapters.json, the records behind /text/charaka-samhita/<sthana>/<n>/.

Inputs, all read in place and never copied into the repository:
- the SARIT TEI e-text of the Carakasamhita (1941 Trikamji edition numbering), for verse counts and
  to confirm that every substance named on a page occurs in that chapter. SARIT is CC BY-SA, so
  only counts, numbers and single headwords are written, never verse text.
- measurement/expansion/charaka-topics.json: the topic lines with verse ranges, written in our own
  words from the Sanskrit (no translation is used).
- measurement/expansion/cso-chapters.tsv: the Charaka Samhita Online chapter URL and DOI (link only;
  its text is CC BY-NC-SA and is not reproduced).
- measurement/expansion/cso-citations.tsv: high-confidence rows, giving the pages of this site that
  cite each chapter.
- src/data/texts/charaka-samhita.json for the chapter names already shown on the samhita hub.

A chapter is written with status "hold" when it lacks a verse count, a topic line, the CSO link or
the 600-character floor, and the reason is kept in `held`. Only "publish" records get a page.

Run from the repository root:  python3 scripts/charaka-chapters.py
"""
import csv, json, os, re, sys, unicodedata
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAIN = os.environ.get('ATLAS_MAIN', ROOT)
MEAS = os.path.join(MAIN, 'measurement', 'expansion')
SARIT = os.environ.get('SARIT_CARAKA', os.path.join(MAIN, 'sources-private', '318', 'carakasamhita.xml'))
OUT = os.path.join(ROOT, 'src', 'data', 'texts', 'charaka-chapters.json')
CHECKED_ON = os.environ.get('CHECKED_ON', '2026-12-13')
FLOOR = 600

STHANAS = [
    ('sutrasthana', 'Sutra'), ('nidanasthana', 'Nidana'), ('vimanasthana', 'Vimana'), ('sarirasthana', 'Sharira'),
    ('indriyasthana', 'Indriya'), ('cikitsasthana', 'Chikitsa'), ('kalpasthana', 'Kalpa'), ('siddhisthana', 'Siddhi'),
]

# ----------------------------------------------------------------------------- IAST to Devanagari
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
    """Diacritics off, for matching a headword inside the Sanskrit text."""
    s = unicodedata.normalize('NFD', s.lower())
    return ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn')


# ----------------------------------------------------------------------------- SARIT: counts and text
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


def sarit_chapters():
    root = ET.parse(SARIT).getroot()
    body = root.find(f'.//{NS}body')
    out = {}
    for s in body.findall(f'{NS}div'):
        sslug = STHANAS[int(s.get('n')) - 1][0]
        for ch in s.findall(f'{NS}div'):
            n = int(ch.get('n'))
            padas = ch.findall(f'{NS}div')
            last = {}
            words = []
            for e in ch.iter():
                if tag(e) not in ('p', 'l', 'lg'):
                    continue
                xid = e.get(XID) or ''
                if re.match(r'Ca\.\d+\.\d+\.\d', xid):
                    p = xid.split('.')
                    pada, v = (int(p[3]), p[4]) if padas else (0, p[3])
                    last[pada] = int(re.match(r'(\d+)', v).group(1))
                if tag(e) != 'lg':
                    words.append(text_of(e))
            # The verse count is the number of the chapter's last verse (per pada where the
            # numbering restarts). One stray label in Ni 7 ("71" inside verse 6) is why this is
            # the last number and not the largest.
            verses = sum(last.values())
            out[f'{sslug}/{n}'] = {
                'verses': verses,
                'padas': [last[k] for k in sorted(last)] if padas else None,
                'text': plain(' '.join(words)),
            }
    return out


# ----------------------------------------------------------------------------- pages of this site
def frontmatter_title(path):
    with open(path, encoding='utf-8') as fh:
        head = fh.read(1500)
    m = re.search(r'^title:\s*"?(.*?)"?\s*$', head, re.M)
    return m.group(1) if m else None


def json_record_at(path, line_no, array_key):
    """The record of `array_key` that contains line `line_no` of a pretty-printed JSON file."""
    lines = open(path, encoding='utf-8').read().split('\n')
    start = next(i for i, l in enumerate(lines) if re.match(rf'\s*"{array_key}":\s*\[', l))
    indent = None
    begin = None
    for i in range(start + 1, len(lines)):
        l = lines[i]
        if indent is None and l.strip() == '{':
            indent = len(l) - len(l.lstrip())
        if indent is not None and l == ' ' * indent + '{':
            begin = i
        if i + 1 >= line_no:
            break
    if begin is None:
        return None
    for j in range(begin + 1, len(lines)):
        m = re.match(r'\s*"slug":\s*"([^"]+)"', lines[j])
        if m and len(lines[j]) - len(lines[j].lstrip()) == indent + 2:
            return m.group(1)
        if lines[j] == ' ' * indent + '}' or lines[j] == ' ' * indent + '},':
            return None
    return None


def load_json(rel):
    return json.load(open(os.path.join(ROOT, rel), encoding='utf-8'))


LEX = {r['slug']: r for r in load_json('src/data/lexicon.json')['records']}
CON = {r['slug']: r for r in load_json('src/data/concepts.json').get('records', [])}


def page_for(file, line):
    """(href, title) for a cso-citations row, or None when the row is not on a page we can name."""
    if file.startswith('content/') and file.endswith('.md'):
        kind, slug = file[len('content/'):-3].split('/', 1)
        p = os.path.join(ROOT, file)
        if not os.path.exists(p):
            return None
        return f'/{kind}/{slug}/', frontmatter_title(p) or slug
    if file == 'src/data/lexicon.json':
        slug = json_record_at(os.path.join(ROOT, file), line, 'records')
        r = LEX.get(slug)
        return (f'/lexicon/{slug}/', r.get('iast') or slug) if r else None
    if file == 'src/data/concepts.json':
        slug = json_record_at(os.path.join(ROOT, file), line, 'records')
        r = CON.get(slug)
        return (f'/concept/{slug}/', r.get('title') or r.get('name') or slug) if r else None
    return None


# Headwords whose plain spelling also names a different herb page: named, never linked.
# madhuka in Charaka usually means yastimadhu, not the Madhuca page; vasa (fat) is not vasa (Adhatoda).
HOMONYMS = {'madhuka', 'vasā'}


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
    sarit = sarit_chapters()
    topics = json.load(open(os.path.join(MEAS, 'charaka-topics.json'), encoding='utf-8'))
    hub = load_json('src/data/texts/charaka-samhita.json')
    gaps = [r for r in csv.DictReader(open(os.path.join(MEAS, 'chapter-gaps.tsv'), encoding='utf-8'), delimiter='\t')
            if r['text'] == 'Charaka Samhita']
    cso = list(csv.DictReader(open(os.path.join(MEAS, 'cso-chapters.tsv'), encoding='utf-8'), delimiter='\t'))
    cso_by = {(r['sthana'], int(r['chapter_no'])): r for r in cso}
    gap_by = {}
    for r in gaps:
        sslug = STHANAS[int(r['sthana_no']) - 1][0]
        gap_by[f"{sslug}/{int(r['chapter_no'])}"] = r

    cites = {}
    for r in csv.DictReader(open(os.path.join(MEAS, 'cso-citations.tsv'), encoding='utf-8'), delimiter='\t'):
        if not r['confidence'].startswith('high'):
            continue
        sslug = next((a for a, b in STHANAS if b == r['sthana']), None)
        if not sslug or not r['chapter'].isdigit():
            continue
        pg = page_for(r['file'], int(r['line']))
        if not pg:
            continue
        key = f"{sslug}/{int(r['chapter'])}"
        entry = cites.setdefault(key, {}).setdefault(pg[0], {'href': pg[0], 'title': pg[1], 'cites': []})
        c = re.sub(r'\s+', ' ', r['citation_text']).strip()
        if c not in entry['cites']:
            entry['cites'].append(c)

    herbs = herb_index()
    records, held = [], []
    for si, s in enumerate(hub['sthanas']):
        sslug, cso_label = STHANAS[si]
        for c in s['chapters']:
            n = c['n']
            key = f'{sslug}/{n}'
            why = []
            sa = sarit.get(key)
            tp = topics.get(key) or {}
            gp = gap_by[key]
            cs = cso_by.get((cso_label, n))
            # Name: the hub's name (DCS opening formula) where it has one, else the SARIT colophon.
            if c.get('name'):
                name = c['name'].split(' (')[0]
                basis = 'opening formula of the chapter in the Digital Corpus of Sanskrit'
            else:
                name = re.sub(r'\s+Adhyāya$', '', gp['chapter_name_iast'])
                basis = 'closing colophon of the chapter in the SARIT e-text'
            pada_names = None
            m = re.search(r'\(four pādas: ([^)]*)\)', c.get('name') or '')
            if m:
                pada_names = [x.strip() for x in m.group(1).split(',')]
            if not sa or not sa['verses']:
                why.append('no verse count in the SARIT file')
            tlist = []
            for t in tp.get('topics', []):
                tlist.append({k: t[k] for k in ('pada', 'from', 'to', 'text') if t.get(k) is not None or k == 'pada'})
            if not tlist:
                why.append('no topic line')
            if not cs or not cs['cso_url'] or not cs['doi']:
                why.append('no CSO link or DOI')
            named = []
            for nm in tp.get('named', []):
                stem = plain(nm)[:max(4, len(plain(nm)) - 1)]
                if sa and stem in sa['text']:
                    h = None if nm in HOMONYMS else herbs.get(fold(nm))
                    named.append({'name': nm, **({'herb': h[0], 'herbTitle': h[1]} if h else {})})
            cited = sorted(cites.get(key, {}).values(), key=lambda x: x['href'])
            rec = {
                'key': key,
                'sthana': sslug,
                'sthanaName': s['name'],
                'abbr': s['abbr'],
                'n': n,
                'iast': f'{name} Adhyāya',
                'devanagari': deva(f'{name} Adhyāya'),
                'nameBasis': basis,
                'padaNames': pada_names,
                'verses': sa['verses'] if sa else None,
                'padaVerses': sa['padas'] if sa else None,
                'summary': tp.get('summary', ''),
                'topics': tlist,
                'named': named,
                'cso': {'url': cs['cso_url'], 'doi': cs['doi'], 'title': cs['cso_page_title']} if cs else None,
                'citedBy': cited,
                'checkedOn': CHECKED_ON,
            }
            # Visible text the page will carry, measured the way site-audit measures <main>.
            visible = ' '.join([rec['iast'], rec['summary'], *[t['text'] for t in tlist],
                                *[x['name'] for x in named], *[x['title'] for x in cited]])
            if len(visible) + 250 < FLOOR:
                why.append(f'under the {FLOOR}-character floor')
            rec['status'] = 'hold' if why else 'publish'
            if why:
                rec['held'] = why
                held.append((key, why))
            records.append(rec)

    data = {
        'text': 'charaka-samhita',
        'built': CHECKED_ON,
        'edition': 'Yādavaśarman Trivikramātmaja Ācārya (ed.), Carakasaṃhitā, 3rd ed., Nirnaya Sagar Press, Bombay, 1941',
        'sarit': {'url': 'http://sarit.indology.info/', 'licence': 'CC BY-SA 3.0'},
        'chapters': records,
    }
    txt = json.dumps(data, ensure_ascii=False, indent=1)
    for bad in ('—', '–'):
        if bad in txt:
            sys.exit('charaka-chapters.json: contains an em or en dash')
    with open(OUT, 'w', encoding='utf-8') as fh:
        fh.write(txt + '\n')
    pub = sum(1 for r in records if r['status'] == 'publish')
    print(f'wrote {os.path.relpath(OUT, ROOT)}: {len(records)} chapters, {pub} publish, {len(held)} hold')
    for k, w in held:
        print('  hold', k, '; '.join(w))


main()
