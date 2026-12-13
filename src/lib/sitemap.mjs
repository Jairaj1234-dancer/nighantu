/**
 * Sitemap sections and lastmod, used by astro.config.mjs.
 *
 * One sitemap file per section of the site, so coverage can be read per section in Google Search
 * Console and Bing Webmaster Tools instead of as one 5,000-URL list. The @astrojs/sitemap
 * integration still discovers every built page and writes sitemap-index.xml; its `chunks` option
 * routes each URL to the first section whose pattern matches its path, and anything unmatched goes
 * to its "pages" file. The files are named sitemap-<section>-<n>.xml (n from 0, a new file every
 * 45,000 URLs), which crawl-audit, site-audit and indexnow read by the pattern
 * /^sitemap-[a-z0-9-]+\.xml$/ (less sitemap-index.xml).
 *
 * lastmod comes from the committed date ledger (src/data/page-dates.json), as it did before the
 * split: a URL with no ledger entry gets no lastmod rather than a guessed one.
 */

/** Section name, and the ledger-key pattern (path without leading and trailing slash) it takes. */
export const SITEMAP_SECTIONS = [
  ['herb', /^herb(\/|$)/],
  ['formulation', /^(formulation|afi|crosswalk)(\/|$)/],
  ['text', /^(text|chronology|nighantus|bhavaprakasha)(\/|$)/],
  ['lexicon', /^(lexicon|glossary|concept|icd-tm2)(\/|$)/],
  ['practitioners', /^practitioners(\/|$)/],
];

/** The ledger key of a page URL: its path without the base, leading or trailing slash. */
export function keyOf(url, base = '') {
  const b = base.replace(/\/$/, '');
  let p = new URL(url).pathname;
  if (b && p.startsWith(b)) p = p.slice(b.length);
  return p.replace(/^\/|\/$/g, '');
}

/** The section a ledger key belongs to, or "pages" for everything else. */
export function sectionOf(key) {
  for (const [name, re] of SITEMAP_SECTIONS) if (re.test(key)) return name;
  return 'pages';
}

/** `chunks` for @astrojs/sitemap: one callback per section, returning the item when it belongs. */
export function sitemapChunks(base = '') {
  return Object.fromEntries(SITEMAP_SECTIONS.map(([name]) => [
    name,
    (item) => (sectionOf(keyOf(item.url, base)) === name ? item : undefined),
  ]));
}

/** `serialize` for @astrojs/sitemap: set lastmod from the date ledger, and nothing else. */
export function withLastmod(pageDates, base = '') {
  return (item) => {
    const key = keyOf(item.url, base);
    // Guide pages live at /shirodhara/<slug>/ but are keyed guide/<slug> in the ledger.
    const candidates = [key, key.replace(/^shirodhara\//, 'guide/')];
    if (key === 'shirodhara') candidates.push('guide/shirodhara');
    for (const c of candidates) {
      const entry = pageDates[c];
      if (entry?.modified) { item.lastmod = `${entry.modified}T00:00:00+00:00`; break; }
    }
    return item;
  };
}
