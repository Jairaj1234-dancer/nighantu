import { defineCollection, z } from 'astro:content';
import { file, glob } from 'astro/loaders';

const pageSchema = z.object({
  title: z.string(),
  slug: z.string(),
  kind: z.string(),
  section: z.string().optional(),
  category: z.string().optional(),
  subcategory: z.string().optional(),
  group: z.string().optional(),
  answer: z.string(),
  botanical: z.string().optional(),
  family: z.string().optional(),
  sanskrit: z.string().optional(),
  ayurvedicCategory: z.string().optional(),
  whoStatus: z.string().optional(),
  aliases: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  sources: z.array(z.string()).default([]),
  productHints: z.array(z.string()).default([]),
  words: z.number().optional(),
  srcRel: z.string().optional(),
});

const guideSchema = z.object({
  title: z.string(),
  slug: z.string(),
  order: z.number(),
  answer: z.string(),
  description: z.string().optional(),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
  products: z.string().optional(),
});

const glossarySchema = z.object({
  title: z.string(),
  slug: z.string(),
  kind: z.literal('glossary'),
  group: z.string(),
  groupTitle: z.string(),
  range: z.string(),
  part: z.number(),
  partCount: z.number(),
  entryCount: z.number(),
  answer: z.string(),
});

/**
 * Practice pages: what a procedure is, who may perform it, and where it comes from.
 *
 * `level` is the load-bearing field. It decides how the page is written and framed, and
 * a vaidya-only procedure written as home instructions is the failure this section has
 * to avoid. `citationVerified` records whether the classical reference was actually
 * checked, so a page can say which it is rather than implying certainty it does not have.
 */
const practiceSchema = z.object({
  title: z.string(),
  slug: z.string(),
  kind: z.literal('practice'),
  level: z.enum(['self-care', 'supervised', 'vaidya-only']),
  sanskrit: z.string().optional(),
  answer: z.string(),
  classicalSource: z.string().optional(),
  citationVerified: z.boolean().default(false),
  citationNote: z.string().optional(),
  dravyas: z.array(z.string()).default([]),
  // Drugs the page names that have no monograph here yet, so the renderer knows not to
  // attempt a cross-link. Recorded rather than removed: the gap is real information.
  dravyasWithoutPages: z.array(z.string()).default([]),
  cautions: z.array(z.string()).default([]),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
});

/**
 * Choosing pages: decision-shaped guides for a reader who has already understood what a
 * substance is and now has to pick one. They are hand-authored, like the practice pages,
 * and every factual claim in them has to be traceable to data this site has verified: the
 * formulary compositions, the Pharmacopoeia identities, the monographs themselves.
 */
const choosingSchema = z.object({
  title: z.string(),
  /** The <title>, where the page's own heading is editorial and names none of the words a reader searches with. */
  seoTitle: z.string().optional(),
  slug: z.string(),
  kind: z.literal('choosing'),
  order: z.number(),
  answer: z.string(),
  description: z.string(),
  grounding: z.array(z.string()).default([]),
  /**
   * Set where the page's content IS a measurement of this project's own making, rather than a
   * restatement of material verified elsewhere on the site.
   *
   * The grounding section otherwise closes with "Nothing on this page is a new factual claim",
   * which is the right thing to say about a page explaining what the formulary fixes and a false
   * thing to say about one reporting what seven named companies published on their own websites.
   * A page that states a new claim has to say so where it says where its material comes from.
   */
  ownMeasurement: z.boolean().default(false),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
});

const mk = (dir: string, schema: any) => defineCollection({
  loader: glob({ pattern: '**/*.md', base: `./content/${dir}` }),
  schema,
});

const guide = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './guides' }),
  schema: guideSchema,
});

/**
 * Pages built from data records rather than markdown (src/data/gen/*.json, one array per section).
 * Every printed fact is a row in `facts` naming a key of `sources` and a locator; a record that
 * cannot reach its section's minimum stays `hold`, which keeps the data and builds no page.
 * scripts/gen-gate.mjs checks the same rules before the build with readable messages.
 */
const genRecordSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  names: z.object({ sa: z.string().optional(), dev: z.string().optional(), alt: z.array(z.string()).default([]) }).default({}),
  facts: z.array(z.object({ field: z.string(), value: z.any(), src: z.string(), loc: z.string() })).default([]),
  sources: z.record(z.object({ label: z.string(), url: z.string().optional(), ledger: z.string().optional() })).default({}),
  links: z.record(z.array(z.union([z.string(), z.object({ slug: z.string(), title: z.string(), note: z.string().optional() })]))).default({}),
  /** Plant records: notes on how the sources were read (a conflict between two sources, a value left out). */
  sourceNotes: z.array(z.string()).optional(),
  codes: z.array(z.any()).default([]),
  status: z.enum(['publish', 'hold']),
  builtFrom: z.string().optional(),
  checkedOn: z.string().optional(),
});
const gen = (name: string) => defineCollection({ loader: file(`src/data/gen/${name}.json`), schema: genRecordSchema });

export const collections = {
  guide,
  herb: mk('herb', pageSchema),
  formulation: mk('formulation', pageSchema),
  device: mk('device', pageSchema),
  reference: mk('reference', pageSchema),
  text: mk('text', pageSchema),
  glossary: mk('glossary', glossarySchema),
  practice: mk('practice', practiceSchema),
  choosing: mk('choosing', choosingSchema),
  herbGen: gen('herbs-gen'),
  formulationGen: gen('formulations-afi'),
  recipeGen: gen('formulations-classical'),
  chapterGen: gen('samhita-chapters'),
};
