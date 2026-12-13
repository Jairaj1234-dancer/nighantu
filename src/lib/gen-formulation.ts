/**
 * Formulation pages built from data records (src/data/gen/formulations-afi.json, one record per
 * entry of the Ayurvedic Formulary of India). The templates read records only through this module.
 *
 * A record holds its printed facts as rows of `facts`, each naming its source and locator; fact()
 * returns the value of one field, or null when the record does not carry it, so a template prints
 * a row only when there is something in it.
 */
import { getCollection } from 'astro:content';
import { assertNoClash, published } from './gen';

/** Plain-language names of the formulary's dosage-form groups, used in headings and the opener. */
export const FORM_LABEL: Record<string, { name: string; gloss: string }> = {
  'kvatha churna': { name: 'kvatha churna', gloss: 'coarse powder for preparing a decoction' },
  churna: { name: 'churna', gloss: 'fine powder' },
  vati: { name: 'vati', gloss: 'tablet or pill' },
  taila: { name: 'taila', gloss: 'medicated oil' },
  ghrita: { name: 'ghrita', gloss: 'medicated ghee' },
  avaleha: { name: 'avaleha', gloss: 'confection, a semi-solid preparation' },
  'asava arishta': { name: 'asava or arishta', gloss: 'self-fermented liquid' },
  guggulu: { name: 'guggulu', gloss: 'preparation based on guggulu resin' },
  lepa: { name: 'lepa', gloss: 'paste for external application' },
  varti: { name: 'varti', gloss: 'preparation for application to the eye' },
  lauha: { name: 'lauha', gloss: 'preparation containing processed iron' },
  'rasa yoga': { name: 'rasa yoga', gloss: 'preparation containing processed minerals or metals' },
  'lavana kshara': { name: 'lavana or kshara', gloss: 'saline or alkaline preparation obtained from the ash of drugs' },
  parpati: { name: 'parpati', gloss: 'thin flake prepared from melted kajjali' },
  arka: { name: 'arka', gloss: 'liquid preparation obtained by distillation' },
  anjana: { name: 'anjana', gloss: 'very fine powder applied to the eye' },
};

export type GenRecord = { id: string; data: any };

export const fact = (rec: GenRecord, field: string): any => rec.data.facts.find((f: any) => f.field === field)?.value ?? null;
export const factRow = (rec: GenRecord, field: string): any => rec.data.facts.find((f: any) => f.field === field) ?? null;

/** Published formulation records, after checking that none takes the URL of a markdown page. */
export async function genFormulations(): Promise<GenRecord[]> {
  const md = await getCollection('formulation');
  const gen = published(await getCollection('formulationGen')) as GenRecord[];
  assertNoClash(md as any, gen as any, 'formulation');
  return gen;
}

/** "Part I, entry 4:17, page 200": the locator every fact on these pages carries. */
export function afiLocator(rec: GenRecord): string {
  const e = fact(rec, 'afiEntry');
  return `Part ${e.part}, entry ${e.entry}${e.page ? `, page ${e.page}` : ''}`;
}

/** One-line description used for the opener, the meta description and the twins. */
export function genAnswer(rec: GenRecord): string {
  const e = fact(rec, 'afiEntry');
  const form = FORM_LABEL[fact(rec, 'dosageForm')] ?? { name: fact(rec, 'dosageForm'), gloss: '' };
  const ing = fact(rec, 'ingredients') ?? [];
  const src = fact(rec, 'classicalSource');
  return `${rec.data.title} is ${/^[aeiou]/i.test(form.name) ? 'an' : 'a'} ${form.name}${form.gloss ? ` (${form.gloss})` : ''} listed in the Ayurvedic Formulary of India, Part ${e.part}, as entry ${e.entry}. `
    + `The formulary gives its source as ${src} and lists ${ing.length} ingredients.`;
}
