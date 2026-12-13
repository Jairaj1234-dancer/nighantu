/**
 * Lookup maps built once per build, so a template does not scan a whole data array per page.
 *
 * Each map keeps the FIRST record for a key, which is what Array.prototype.find returned in the
 * templates these replace, so every page renders exactly as before. Add a map here when a new
 * template needs a reverse lookup (chapter to pages, herb to formulations) instead of filtering
 * an array inside the page.
 */
import bhavaprakasha from '../data/bhavaprakasha.json';
import plates from '../data/plates.json';
import taxonomy from '../data/taxonomy.json';
import lexicon from '../data/lexicon.json';

function firstBy<T>(rows: T[], keys: (row: T) => (string | undefined)[]): Map<string, T> {
  const m = new Map<string, T>();
  for (const row of rows) {
    for (const k of keys(row)) {
      if (k !== undefined && !m.has(k)) m.set(k, row);
    }
  }
  return m;
}

/** Bhavaprakasha Nighantu entry by herb slug. */
export const bpBySlug = firstBy<any>((bhavaprakasha as any).herbs ?? [], (h) => [h.slug]);

/** Botanical plate by the herb slug it illustrates. */
export const plateByHerb = firstBy<any>((plates as any).plates ?? [], (p) => p.pages ?? []);

const taxa: any[] = (taxonomy as any).taxa ?? [];
/** GBIF crosswalk row by `<kind>/<slug>` of a page it was resolved for. */
export const taxonByPage = firstBy<any>(taxa, (t) => (t.pages ?? []).map((p: any) => `${p.kind}/${p.slug}`));
/** GBIF crosswalk row by its query string, lower case. */
export const taxonByQuery = firstBy<any>(taxa, (t) => [String(t.query ?? '').toLowerCase()]);

/** How many lexicon records share each display name (IAST, else slug). */
export const lexiconNameCount = (() => {
  const m = new Map<string, number>();
  for (const x of (lexicon as any).records ?? []) {
    const k = x.iast ?? x.slug;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
})();
