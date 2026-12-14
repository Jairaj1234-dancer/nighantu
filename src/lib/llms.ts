/**
 * Sections of the site as the llms files list them.
 *
 * llms.txt is a map, not a catalogue: it names each large section once, with its page count read
 * from the data, and points to a per-section index at /llms/<section>.txt that lists every page in
 * it. Sections built from data records also get /llms/<section>-full.txt, one short block per
 * record, paged at 1 MB (<section>-full-2.txt and so on) because many fetchers stop reading long
 * before a file of several megabytes ends. llms-full.txt keeps the hand-written monographs only.
 *
 * Every list here is read from the same collections and data files the page routes read, so a page
 * cannot be listed without existing or exist without being listed. site-audit checks both
 * directions for the URLs in these files.
 */
import { getCollection } from 'astro:content';
import { abs } from './site';
import { TEXTS } from './texts';
import { CHAPTERS, CHAPTER_SOURCES } from './chapters';
import { genFormulations, genAnswer, fact } from './gen-formulation';
import { genHerbs, herbAnswer, valueOf } from './gen-herb';
import { genRecipes, recipeAnswer, recipePlace } from './gen-recipe';
import lexicon from '../data/lexicon.json';
import meanings from '../data/lexicon-meanings.json';
import concepts from '../data/concepts.json';
import bhavaprakasha from '../data/bhavaprakasha.json';
import { codesFor } from './codes-crosswalk';

export type LlmsEntry = { title: string; path: string; note?: string; full?: string[] };
export type LlmsSection = { id: string; label: string; blurb: string; entries: () => Promise<LlmsEntry[]> };

const byTitle = (a: LlmsEntry, b: LlmsEntry) => a.title.localeCompare(b.title, 'en');
const address = (c: any) => [c.text, c.sthana, [c.chapter, c.verse].filter(Boolean).join(':')].filter(Boolean).join(', ');

export const LLMS_SECTIONS: LlmsSection[] = [
  {
    id: 'herbs',
    label: 'Herbs',
    blurb: 'Single-herb monographs (identification, Ayurvedic pharmacology, phytochemistry, classical references and published research), and plant pages read from the Ayurvedic Pharmacopoeia of India monographs or from the Kaiyadeva Nighantu (1928 edition) with Kirtikar and Basu, Indian Medicinal Plants (1918), or from Kirtikar and Basu with Pharmacographia Indica (1890 to 1893) where it gives the Sanskrit name.',
    entries: async () => [
      ...(await getCollection('herb'))
        .map((e) => ({ title: e.data.title, path: `/herb/${e.data.slug}/`, note: e.data.botanical || e.data.ayurvedicCategory || '' })),
      ...(await genHerbs()).map((r) => ({
        title: r.data.title,
        path: `/herb/${r.data.slug}/`,
        note: valueOf(r, 'acceptedName')?.name ?? '',
        full: [herbAnswer(r)],
      })),
    ].sort(byTitle),
  },
  {
    id: 'formulations',
    label: 'Formulations',
    blurb: 'Classical preparations: hand-written monographs, entry pages read from the Ayurvedic Formulary of India, and named recipes read from the Charaka Samhita (Cikitsasthana), with ingredients and preparation in our own words.',
    entries: async () => [
      ...(await getCollection('formulation'))
        .map((e) => ({ title: e.data.title, path: `/formulation/${e.data.slug}/`, note: e.data.ayurvedicCategory || '' })),
      ...(await genFormulations()).map((r) => ({
        title: r.data.title,
        path: `/formulation/${r.data.slug}/`,
        note: [fact(r, 'dosageForm'), r.data.facts.find((f: any) => f.field === 'afiEntry')?.loc].filter(Boolean).join(', '),
        full: [genAnswer(r)],
      })),
      ...(await genRecipes()).map((r) => ({
        title: r.data.title,
        path: `/formulation/${r.data.slug}/`,
        note: [fact(r, 'dosageForm'), `Charaka Samhita, ${recipePlace(r)}`].join(', '),
        full: [recipeAnswer(r)],
      })),
    ].sort(byTitle),
  },
  {
    id: 'texts',
    label: 'Classical texts',
    blurb: 'The samhitas and nighantus: a page per text, per nighantu chapter (varga) and per samhita chapter, with verse counts and topics.',
    entries: async () => {
      const md = (await getCollection('text')).map((e) => e.data);
      const titleOf = (slug: string) => TEXTS[slug]?.data?.title ?? CHAPTER_SOURCES[slug]?.meta?.title
        ?? md.find((t) => t.slug === slug)?.title ?? slug;
      const out: LlmsEntry[] = [
        ...md.map((t) => ({ title: t.title, path: `/text/${t.slug}/` })),
        ...Object.entries(TEXTS).map(([slug, r]) => ({ title: r.data.title, path: `/text/${slug}/` })),
      ];
      for (const r of Object.values(TEXTS).filter((x) => x.kind === 'nighantu')) {
        for (const v of r.data.vargas.filter((x: any) => x.page !== false)) {
          out.push({ title: `${r.data.title}, ${v.name}`, path: `/text/${r.data.slug}/${v.slug}/`, note: v.verses ? `${v.verses} verses` : '' });
        }
      }
      // The Bhavaprakasha Nighantu chapters are routed under /bhavaprakasha/, not /text/.
      for (const v of (bhavaprakasha as any).vargas) {
        out.push({ title: `Bhavaprakasha Nighantu, ${v.name}`, path: `/bhavaprakasha/${v.slug}/`, note: `${v.entries.length} entries` });
      }
      for (const [slug, chapters] of Object.entries(CHAPTERS)) {
        for (const c of chapters) {
          const title = `${titleOf(slug)}, ${c.sthanaName} ${c.n}: ${c.iast}`;
          // A chapter whose printed numbering skips a number has one verse fewer than its last number.
          const n = c.gap?.skip ? c.gap.count : c.verses;
          out.push({
            title,
            path: `/text/${slug}/${c.sthana}/${c.n}/`,
            note: n ? `${n} verses` : '',
            full: [c.summary, n ? `Verses: ${n}.` : ''].filter(Boolean),
          });
        }
      }
      return out;
    },
  },
  {
    id: 'lexicon',
    label: 'Terminology',
    blurb: 'Ayurvedic technical terms with their classical locators and official codes, the glossaries, and the concept records.',
    entries: async () => {
      const mean = (meanings as any).records ?? {};
      const terms = ((lexicon as any).records as any[]).map((r) => {
        const own = mean[r.slug]?.meaning ?? null;
        const codes = codesFor(r.slug).filter((x) => x.relation === 'exact').map((x) => `${x.system} ${x.code}${x.term ? ` (${x.term}${x.english ? `, ${x.english}` : ''})` : ''}`);
        return {
          title: `${r.iast ?? r.slug}${r.devanagari ? ` (${r.devanagari})` : ''}`,
          path: `/lexicon/${r.slug}/`,
          note: own ? own.split(/(?<=[.;])\s/)[0].replace(/[.;]$/, '') : (r.renderings?.[0]?.english ?? ''),
          full: [
            own ?? '',
            (r.classical ?? []).length ? `Classical locators: ${(r.classical as any[]).map(address).join('; ')}.` : '',
            codes.length ? `Official codes: ${codes.join('; ')}.` : '',
          ].filter(Boolean),
        };
      });
      const glossary = (await getCollection('glossary')).map((e) => ({ title: e.data.title, path: `/glossary/${e.data.slug}/`, note: `${e.data.entryCount} entries` }));
      const con = ((concepts as any).records as any[]).map((r) => ({ title: r.title, path: `/concept/${r.slug}/` }));
      return [...terms.sort(byTitle), ...glossary.sort(byTitle), ...con.sort(byTitle)];
    },
  },
];

export const llmsSection = (id: string) => LLMS_SECTIONS.find((s) => s.id === id) ?? null;

/** Largest size of one -full file, in bytes, before it pages. */
export const FULL_PAGE_BYTES = 1_000_000;

/** The -full file name for page i (0-based): lexicon-full.txt, lexicon-full-2.txt ... */
export const fullName = (id: string, i: number) => `${id}-full${i ? `-${i + 1}` : ''}`;

/** The blocks of a section's -full file, split into pages of at most FULL_PAGE_BYTES. */
export async function fullPages(id: string): Promise<string[][]> {
  const s = llmsSection(id);
  if (!s) return [];
  const blocks = (await s.entries()).filter((e) => e.full?.length)
    .map((e) => [`### ${e.title}`, `URL: ${abs(e.path)}`, ...(e.full ?? []), ''].join('\n'));
  const pages: string[][] = [];
  let cur: string[] = [];
  let size = 0;
  for (const b of blocks) {
    const n = Buffer.byteLength(b, 'utf8') + 1;
    if (cur.length && size + n > FULL_PAGE_BYTES - 4_000) { pages.push(cur); cur = []; size = 0; }
    cur.push(b);
    size += n;
  }
  if (cur.length) pages.push(cur);
  return pages;
}
