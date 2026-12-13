/**
 * Samhita chapter records for /text/<slug>/<sthana>/<n>/, built by scripts/charaka-chapters.py.
 * Kept apart from texts.ts so that the chapter pages and the hub's chapter links read one list.
 */
import charakaChapters from '../data/texts/charaka-chapters.json';

/**
 * Chapter pages, keyed by the text's URL slug. Built by scripts/charaka-chapters.py; only records
 * with status "publish" get a page (a held record keeps its reason in `held`).
 */
export const CHAPTERS: Record<string, any[]> = {
  'charaka-samhita': (charakaChapters as any).chapters.filter((c: any) => c.status === 'publish'),
};

/** Edition and source notes of a chapter file. */
export const CHAPTER_SOURCES: Record<string, any> = { 'charaka-samhita': charakaChapters };

/** The published chapter record for a text, sthana slug and chapter number, if there is one. */
export const chapterOf = (slug: string, sthana: string, n: number) =>
  (CHAPTERS[slug] ?? []).find((c: any) => c.sthana === sthana && c.n === n) ?? null;

/** The same, looked up by the sthana's IAST name as the samhita hub lists it. */
export const chapterIn = (slug: string, sthanaName: string, n: number) =>
  (CHAPTERS[slug] ?? []).find((c: any) => c.sthanaName === sthanaName && c.n === n) ?? null;
