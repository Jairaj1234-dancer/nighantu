/**
 * Classical-recipe pages built from data records (src/data/gen/formulations-classical.json): one
 * record per named recipe of a classical text, read from the text itself. The templates read these
 * records only through this module.
 *
 * A record gives the recipe's place in the text (sthana, chapter, verse range), the ingredient rows
 * and preparation steps in our own words with quantities as the text states them, and what the text
 * gives the recipe for, attributed to the text. No verse text is carried.
 */
import { getCollection } from 'astro:content';
import { assertNoClash, published } from './gen';
import { FORM_LABEL, fact, type GenRecord } from './gen-formulation';

/** Recipe forms that the formulary's grouping does not have; they are not listed on the form pages. */
const EXTRA_FORM: Record<string, { name: string; gloss: string }> = {
  rasayana: { name: 'rasayana', gloss: 'rejuvenative regimen or preparation' },
  rasakriya: { name: 'rasakriya', gloss: 'decoction boiled down to a thick extract' },
  agada: { name: 'agada', gloss: 'preparation against poison' },
};

export const recipeForm = (rec: GenRecord): { key: string; name: string; gloss: string } => {
  const key = fact(rec, 'dosageForm');
  return { key, ...(FORM_LABEL[key] ?? EXTRA_FORM[key] ?? { name: key, gloss: '' }) };
};

/** Published recipe records, after checking that none takes the URL of a markdown page or a formulary-entry record. */
export async function genRecipes(): Promise<GenRecord[]> {
  const md = await getCollection('formulation');
  const afi = published(await getCollection('formulationGen')) as GenRecord[];
  const gen = published(await getCollection('recipeGen')) as GenRecord[];
  assertNoClash([...md, ...afi] as any, gen as any, 'formulation (classical recipes)');
  return gen;
}

/** Place of the recipe in its text, for headings and notes: "Cikitsasthana 15, verses 160-162". */
export function recipePlace(rec: GenRecord, short = false): string {
  const r = fact(rec, 'classicalRecipe');
  const range = r.from === r.to ? `verse ${r.from}` : `verses ${r.from}-${r.to}`;
  const pada = r.pada ? `, quarter ${r.pada}` : '';
  return short ? `${r.sthana} ${r.chapter}${r.pada ? `.${r.pada}` : ''}.${r.from === r.to ? r.from : `${r.from}-${r.to}`}` : `${r.sthana} ${r.chapter}${pada}, ${range}`;
}

/** URL of the chapter page on this site. */
export const recipeChapterHref = (rec: GenRecord): string => {
  const r = fact(rec, 'classicalRecipe');
  return `/text/${r.textSlug}/${r.sthanaSlug}/${r.chapter}/`;
};

/** One-line description used for the opener, the meta description and the twins. */
export function recipeAnswer(rec: GenRecord): string {
  const r = fact(rec, 'classicalRecipe');
  const form = recipeForm(rec);
  const rows: any[] = fact(rec, 'ingredients') ?? [];
  return `${rec.data.title.replace(/ \(.*\)$/, '')} is ${/^[aeiou]/i.test(form.name) ? 'an' : 'a'} ${form.name}${form.gloss ? ` (${form.gloss})` : ''} given in the Charaka Samhita, ${recipePlace(rec)}, in the ${r.chapterName}. `
    + `The recipe as read here has ${rows.length} ingredient rows.`;
}
