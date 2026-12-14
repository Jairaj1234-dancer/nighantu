/**
 * Browse indexes: the herb and formulation sections listed by first letter and, for formulations,
 * by dosage form, so that no single listing page has to carry every entry of a section.
 *
 * /herb/ and /formulation/ become hubs that link to one page per letter (/browse/herb/a/ ...).
 * Hand-written monographs and pages built from data records are listed together, each under the
 * URL it is published at.
 */
import { getCollection } from 'astro:content';
import { initial } from './collections';
import { genFormulations, fact as formFact, FORM_LABEL } from './gen-formulation';
import { genHerbs, valueOf as herbValue } from './gen-herb';
import { genRecipes, recipePlace } from './gen-recipe';

export type BrowseSection = 'herb' | 'formulation';
export const BROWSE_SECTIONS: Record<BrowseSection, { label: string; href: string; noun: string }> = {
  herb: { label: 'Herbs', href: '/herb/', noun: 'herb' },
  formulation: { label: 'Formulations', href: '/formulation/', noun: 'formulation' },
};

export interface BrowseEntry { title: string; href: string; note?: string; form?: string }

/** URL segment of a letter bucket: a to z, and "other" for titles that start with a digit or a sign. */
export const letterSlug = (L: string) => (/^[A-Z]$/.test(L) ? L.toLowerCase() : 'other');
export const letterLabel = (slug: string) => (slug === 'other' ? '0-9 and other' : slug.toUpperCase());

/**
 * Dosage form of a hand-written formulation page, read from the form word in its title only
 * (a page named "... Churna" is listed under churna). Formulary-entry pages carry the form the
 * formulary itself files them under, so they are never classified by name.
 */
const FORM_WORDS: [RegExp, string][] = [
  [/\b(kvatha|kwatha|kwath) (churna|curna)\b/i, 'kvatha churna'],
  [/\b(churna|curna|choornam|churnam)\b/i, 'churna'],
  [/\b(vati|vatika|gutika|gulika)\b/i, 'vati'],
  [/\b(taila|tailam|thailam|thaila|tel)\b/i, 'taila'],
  [/\b(ghrita|ghritam|ghrta|ghee)\b/i, 'ghrita'],
  [/\b(avaleha|lehya|leha|prash|prasha|prasham)\b/i, 'avaleha'],
  [/(asava|asav|arishta|arishtam|arista)\b/i, 'asava arishta'],
  [/\bguggul(u)?\b/i, 'guggulu'],
  [/\b(lepa|lep)\b/i, 'lepa'],
  [/\b(lauha|lauh|loha|mandura|mandur)\b/i, 'lauha'],
];
export const formOfTitle = (title: string): string | undefined => FORM_WORDS.find(([re]) => re.test(title))?.[1];

export async function browseEntries(section: BrowseSection): Promise<BrowseEntry[]> {
  const out: BrowseEntry[] = [];
  if (section === 'herb') {
    for (const e of await getCollection('herb')) out.push({ title: e.data.title, href: `/herb/${e.data.slug}/`, note: e.data.botanical || undefined });
    for (const r of await genHerbs()) out.push({ title: r.data.title, href: `/herb/${r.data.slug}/`, note: herbValue(r, 'acceptedName')?.name });
  } else {
    for (const e of await getCollection('formulation')) out.push({ title: e.data.title, href: `/formulation/${e.data.slug}/`, form: formOfTitle(e.data.title) });
    for (const r of await genFormulations()) {
      const form = formFact(r, 'dosageForm');
      const e = formFact(r, 'afiEntry');
      out.push({ title: r.data.title, href: `/formulation/${r.data.slug}/`, note: `AFI Part ${e.part}, entry ${e.entry}`, form });
    }
    // Classical recipes are listed under their form only where the formulary's grouping has it.
    for (const r of await genRecipes()) {
      const form = formFact(r, 'dosageForm');
      out.push({ title: r.data.title, href: `/formulation/${r.data.slug}/`, note: `Charaka, ${recipePlace(r, true)}`, form: FORM_LABEL[form] ? form : undefined });
    }
  }
  return out.sort((a, b) => a.title.localeCompare(b.title, 'en'));
}

export interface LetterGroup { slug: string; label: string; items: BrowseEntry[] }

export async function letterGroups(section: BrowseSection): Promise<LetterGroup[]> {
  const entries = await browseEntries(section);
  const by = new Map<string, BrowseEntry[]>();
  for (const e of entries) {
    const s = letterSlug(initial(e.title));
    if (!by.has(s)) by.set(s, []);
    by.get(s)!.push(e);
  }
  return [...by.entries()]
    .sort(([a], [b]) => (a === 'other' ? 1 : b === 'other' ? -1 : a.localeCompare(b)))
    .map(([slug, items]) => ({ slug, label: letterLabel(slug), items }));
}

export interface FormGroup { slug: string; key: string; name: string; gloss: string; items: BrowseEntry[] }

export async function formGroups(): Promise<FormGroup[]> {
  const entries = await browseEntries('formulation');
  return Object.entries(FORM_LABEL)
    .map(([key, v]) => ({ slug: key.replace(/\s+/g, '-'), key, name: v.name, gloss: v.gloss, items: entries.filter((e) => e.form === key) }))
    .filter((g) => g.items.length > 0);
}
