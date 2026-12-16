/**
 * Samhita chapter records for /text/<slug>/<sthana>/<n>/, built by scripts/charaka-chapters.py
 * (Charaka) and scripts/text-chapters.py (the other samhitas).
 * Kept apart from texts.ts so that the chapter pages and the hub's chapter links read one list.
 */
import charakaChapters from '../data/texts/charaka-chapters.json';
import ahChapters from '../data/texts/ashtanga-hridaya-chapters.json';
import suChapters from '../data/texts/sushruta-samhita-chapters.json';
import asChapters from '../data/texts/ashtanga-sangraha-chapters.json';
import bsChapters from '../data/texts/bhela-samhita-chapters.json';
import cdChapters from '../data/texts/chakradatta-chapters.json';
import syChapters from '../data/texts/siddhayoga-chapters.json';

const FILES: Record<string, any> = {
  'charaka-samhita': charakaChapters,
  'ashtanga-hridaya': ahChapters,
  'sushruta-samhita': suChapters,
  'ashtanga-sangraha': asChapters,
  'bhela-samhita': bsChapters,
  'chakradatta': cdChapters,
  'siddhayoga': syChapters,
};

/**
 * Chapter pages, keyed by the text's URL slug. Only records with status "publish" get a page (a held
 * record keeps its reason in `held`).
 */
export const CHAPTERS: Record<string, any[]> = Object.fromEntries(
  Object.entries(FILES).map(([slug, f]) => [slug, f.chapters.filter((c: any) => c.status === 'publish')]));

/** Edition and source notes of a chapter file. */
export const CHAPTER_SOURCES: Record<string, any> = FILES;

/** The published chapter record for a text, sthana slug and chapter number, if there is one. */
export const chapterOf = (slug: string, sthana: string, n: number) =>
  (CHAPTERS[slug] ?? []).find((c: any) => c.sthana === sthana && c.n === n) ?? null;

/** The same, looked up by the sthana's IAST name as the samhita hub lists it. */
export const chapterIn = (slug: string, sthanaName: string, n: number) =>
  (CHAPTERS[slug] ?? []).find((c: any) => c.sthanaName === sthanaName && c.n === n) ?? null;
