/**
 * Helpers for pages built from data records (src/data/gen/*.json).
 *
 * Hand-written markdown and data records share one URL space per section. Curated markdown always
 * wins: a record whose slug matches a markdown page is dropped by its builder before it reaches
 * the data file, and assertNoClash() fails the build if one gets through, so two pages can never
 * claim the same URL.
 */
type Slugged = { id?: string; data: { slug: string } };

export function assertNoClash(md: Slugged[], gen: Slugged[], section: string): void {
  const taken = new Set(md.map((e) => e.data.slug));
  const clashes = gen.filter((r) => taken.has(r.data.slug)).map((r) => r.data.slug);
  if (clashes.length) {
    throw new Error(`${section}: ${clashes.length} data record(s) share a slug with a markdown page: ${clashes.slice(0, 10).join(', ')}`);
  }
}

/** Only records marked publish become pages; hold keeps the data without building a page. */
export const published = <T extends { data: { status: string } }>(records: T[]): T[] => records.filter((r) => r.data.status === 'publish');
