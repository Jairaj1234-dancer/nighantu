/**
 * Descriptive <title>s for the pages that used to carry a bare name.
 *
 * About 370 pages were titled with their name alone ("Utpala · Age Ayurveda Nighantu",
 * "Oxalidaceae · Age Ayurveda Nighantu"). A bare name tells a reader, and a search result, nothing
 * about what the page holds. src/lib/lead.ts already fixed this for herbs with a verified binomial
 * and for formulations with a formulary record; this module covers everything else by pattern.
 *
 * THE SAME RULE AS lib/lead.ts: A TITLE STATES NOTHING THE PAGE DOES NOT HOLD. Each pattern lists
 * only sections or data the page actually carries, read from its body, its frontmatter or the
 * committed data file that renders it. No title names a disease, a benefit or a use.
 *
 * Only the <title> changes. Headings, breadcrumbs, JSON-LD names and the vault-derived frontmatter
 * title stay as they are, so nothing here touches content/ and a re-ingest cannot undo it.
 *
 * src/data/title-overrides.json, keyed "kind/slug", wins over every pattern. It exists so a page
 * whose title was written by hand from a verified fact (a mineral preparation's composition, for
 * instance) is not replaced by the generic pattern.
 */
import overrides from '../data/title-overrides.json';
import names from '../data/names.json';
import dravyaguna from '../data/dravyaguna.json';
import identity from '../data/identity.json';

const OVERRIDES: Record<string, string> = (overrides as any).records ?? {};
const namePages = (names as any).pages ?? {};
const properties = new Set(((dravyaguna as any).entries ?? []).map((e: any) => `${e.kind}/${e.slug}`));
const substance: Record<string, any> = (identity as any).records ?? {};

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const has = (body: string, re: RegExp) => re.test(body);
const heading = (body: string, re: RegExp) => body.split('\n').some((l) => /^##\s/.test(l) && re.test(l));

export const override = (kind: string, slug: string): string | null => OVERRIDES[`${kind}/${slug}`] ?? null;

/**
 * What kind of thing a herb-section page is, where it has no verified binomial to name. Taken from
 * the identity pass (src/data/identity.json `substanceClass`). A page the pass did not settle is
 * never called a herb, because a few of them are not plants.
 */
const CLASS_PHRASE: Record<string, string> = {
  mineral: 'Ayurvedic mineral preparation',
  'rasa-preparation': 'herbo-mineral preparation',
  salt: 'Ayurvedic salt',
  animal: 'animal-derived Ayurvedic substance',
  formulation: 'Ayurvedic compound preparation',
  'compound-or-isolate': 'compound in Ayurvedic sources',
  'plant-product-mixture': 'Ayurvedic plant preparation',
  // Not settled by the identity pass. "Dravya" (substance) is true of every page in the section,
  // where "herb" would be wrong for the few that are a mineral, a food or a preparation.
  '': 'Ayurvedic dravya',
  uncertain: 'Ayurvedic dravya',
};

/**
 * Herb-section page with no binomial to put in brackets. Same shape as the binomial title in
 * lib/lead.ts, "Name (what it is): what the page holds", with the substance class in the brackets.
 * A page that holds none of names, properties or dose keeps its bare name.
 */
export function herbTitle(d: any, body: string): string {
  const cls = substance[d.slug]?.substanceClass ?? '';
  const phrase = CLASS_PHRASE[cls] ?? '';
  const held: string[] = [];
  if (namePages[`herb/${d.slug}`]) held.push('names');
  if (properties.has(`herb/${d.slug}`)) held.push('properties');
  if (has(body, /\bdos(e|age)\b/i)) held.push('dose');
  if (!held.length) return d.title;
  return phrase ? `${d.title} (${phrase}): ${list(held)}` : `${d.title}: ${list(held)}`;
}

/** Formulation page with no formulary record (lib/lead.ts handles the ones that have one). */
export function formulationTitle(d: any, body: string): string {
  const held: string[] = [];
  if (heading(body, /ingredient|what is it made of|composition/i)) held.push('ingredients');
  if (has(body, /\bdos(e|age)\b/i)) held.push('dose');
  if (heading(body, /classical texts|classical references/i)) held.push('classical source');
  if (heading(body, /studies|research/i)) held.push('research');
  return held.length ? `${d.title}: ${list(held.slice(0, 3))}` : `${d.title}: Ayurvedic formulation`;
}

/** Reference hubs, generated from the vault's _Hub folder. */
export function hubTitle(d: any): string {
  if (/:/.test(d.title)) return d.title;
  switch (d.category) {
    case 'Pharmacology': return `${d.title}: index of Ayurvedic herbs and compounds`;
    case 'Body-Systems': return `${d.title}: index of Ayurvedic herbs and formulations`;
    case 'Compounds': return `${d.title}: Ayurvedic herbs that contain it`;
    case 'Families': return `${d.title.replace(/^Family:\s*/, '')}: Ayurvedic drugs in this plant family`;
    default: return d.title;
  }
}

export function deviceTitle(d: any, body: string): string {
  const held: string[] = [];
  if (heading(body, /used traditionally/i)) held.push('traditional use');
  if (heading(body, /classical texts/i)) held.push('classical source');
  return held.length ? `${d.title}: ${list(held)}` : d.title;
}

export function textTitle(d: any, body: string): string {
  const held: string[] = [];
  if (heading(body, /structure/i)) held.push('structure');
  if (heading(body, /commentar/i)) held.push('commentaries');
  return held.length ? `${d.title}: ${list(held)} of the classical text` : d.title;
}

/** A plain-ASCII form of an IAST name, the way readers type it ("Śirodhārā" to "Shirodhara"). */
export function ascii(s: string): string {
  return String(s ?? '')
    .replace(/[śŚṣṢ]/g, (c) => (c === c.toLowerCase() ? 'sh' : 'Sh'))
    .replace(/ṛ/g, 'ri').replace(/Ṛ/g, 'Ri')
    .replace(/c(?!h)/g, 'ch').replace(/C(?!h)/g, 'Ch')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Practice pages: the procedure named, in the form people type, with what the page answers. */
export function practiceTitle(d: any): string {
  if (/\(/.test(d.title)) return d.title;
  // The ASCII form only: it is what readers type, and the heading keeps the diacritics.
  const name = /[^\x00-\x7F]/.test(d.title) ? ascii(d.title) : d.title;
  return `${name}: procedure and who performs it`;
}

export function familyTitle(family: string): string {
  return `${family}: Ayurvedic drugs in this plant family`;
}

export function vargaTitle(v: any): string {
  return `${v.name} of the Bhavaprakasha Nighantu: ${v.entries.length} entries and verses`;
}

const FACET: Record<string, string> = {
  rasa: 'taste', virya: 'potency', vipaka: 'post-digestive effect', guna: 'quality',
};
export function facetTitle(field: string, value: string, gloss: string, n: number): string {
  const what = gloss && FACET[field] ? ` (${gloss} ${FACET[field]})` : '';
  return `${value} ${field}${what}: ${n} herbs and formulations`;
}

export function glossaryTitle(d: any): string {
  if (/[:(]/.test(d.title)) return d.title;
  return `${d.title}: glossary of Ayurvedic terms`;
}
