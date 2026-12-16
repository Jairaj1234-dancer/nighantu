/**
 * Data for the classical-text hubs, the chronology, the nighantu index, the lexicon corpus block
 * and the studies block.
 *
 * Each JSON file under src/data/texts/ is built by scripts/text-pages.py; the lexicon occurrence
 * counts in it come from scripts/dcs-lemma-counts.mjs and the Raja Nighantu entries from
 * scripts/raja.mjs. The templates read only through this module.
 */
import raja from '../data/texts/raja-nighantu.json';
import madanapala from '../data/texts/madanapala-nighantu.json';
import charaka from '../data/texts/charaka-samhita.json';
import sushruta from '../data/texts/sushruta-samhita.json';
import sangraha from '../data/texts/ashtanga-sangraha.json';
import bhela from '../data/texts/bhela-samhita.json';
import chakradatta from '../data/texts/chakradatta.json';
import siddhayoga from '../data/texts/siddhayoga.json';
import chronology from '../data/texts/chronology.json';
import nighantus from '../data/texts/nighantus.json';
import agni from '../data/texts/lexicon-agni.json';
import guduchi from '../data/texts/studies-guduchi.json';

/**
 * Text hubs, keyed by URL slug under /text/. `kind` picks the template. These slugs must not
 * repeat a slug of the Markdown `text` collection, which is served from the same route. A `chapters`
 * hub is built from its chapter file in src/lib/chapters.ts plus a short record of dates and editions.
 */
export const TEXTS: Record<string, { kind: 'nighantu' | 'samhita' | 'chapters'; data: any }> = {
  'raja-nighantu': { kind: 'nighantu', data: raja },
  'madanapala-nighantu': { kind: 'nighantu', data: madanapala },
  'charaka-samhita': { kind: 'samhita', data: charaka },
  'sushruta-samhita': { kind: 'chapters', data: sushruta },
  'ashtanga-sangraha': { kind: 'chapters', data: sangraha },
  'bhela-samhita': { kind: 'chapters', data: bhela },
  'chakradatta': { kind: 'chapters', data: chakradatta },
  'siddhayoga': { kind: 'chapters', data: siddhayoga },
};

export const CHRONOLOGY = chronology as any;
export const NIGHANTUS = nighantus as any;

/** Lexicon corpus records, keyed by the existing /lexicon/<slug>/ page they extend. */
export const LEXICON_CORPUS: Record<string, any> = { agni };

/** Studies blocks, keyed by `<kind>/<slug>` as citations.json is. */
export const STUDIES: Record<string, any> = { 'herb/guduchi': guduchi };

/** The date the text data was built, used as dateModified for the text hubs. */
export const TEXTS_BUILT = '2026-12-12';

/** A nighantu entry is published only when the text confirms it (a stated count or the next verse). */
export const confirmedEntries = (v: any) => (v.entries ?? []).filter((e: any) => e.confirmed);

/** A year as a reader writes it: 100 BCE, 1375 CE. */
export function fmtYear(y: number): string {
  return y < 0 ? `${-y} BCE` : `${y} CE`;
}
