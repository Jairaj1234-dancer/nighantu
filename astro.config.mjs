import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { rehypeBaseLinks } from './src/lib/rehype-base-links.mjs';
import { rehypeTableScope } from './src/lib/rehype-table-scope.mjs';
import { rehypeCso } from './src/lib/rehype-cso.mjs';
import { sitemapChunks, withLastmod } from './src/lib/sitemap.mjs';
import PAGE_DATES from './src/data/page-dates.json' with { type: 'json' };

const SITE = process.env.ATLAS_SITE || 'https://nighantu.ageayurveda.com';
const BASE = process.env.ATLAS_BASE || '';

export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: 'always',
  build: { format: 'directory' },
  /**
   * Old URLs that keep working. Listings that moved because the practice corrected its address,
   * and a second spelling of one formulation (AFI Part I 8:8, KUNKUMADI TAILA) folded into its page.
   */
  redirects: {
    '/practitioners/jodhpur/air-force-area/l-n-ayurveda-and-kshar-sutra-clinic/': '/practitioners/jodhpur/basani/l-n-ayurveda-and-kshar-sutra-clinic/',
    '/practitioners/jodhpur/air-force-area/': '/practitioners/jodhpur/basani/',
    '/formulation/kumkumadi-thailam/': '/formulation/kumkumadi-tailam/',
  },
  /**
   * The sitemap carries a real lastmod per URL, from the date ledger.
   *
   * It previously sent changefreq and priority and no lastmod at all, which is the worst of
   * both: Google's documentation states plainly that it ignores changefreq and priority, and
   * uses lastmod as a recrawl signal. So 905 URLs were advertising only the two hints Google
   * discards while withholding the one it reads. Pages edited on 19 September gave Googlebot
   * no indication anything had changed, which is a plausible reason none of those edits moved.
   *
   * src/data/page-dates.json already tracks published and modified per page, hashed on
   * content and gated in CI by stamp-dates.mjs --check, so the dates are honest rather than
   * build timestamps. A URL with no ledger entry gets no lastmod rather than a guess: an
   * invented date is a worse signal than an absent one, because it trains the crawler to
   * distrust the field. The lastmod logic and the section split live in src/lib/sitemap.mjs.
   */
  integrations: [sitemap({
    /**
     * No changefreq and no priority, because both engines that matter say in writing that they
     * ignore them. Bing stated flatly on 31 July 2025 that "changefreq and priority are ignored by
     * Bing", and Google's sitemap documentation says the same of both. They were set here to
     * 'monthly' and 0.7 on all 1,234 URLs, which told every crawler the same uninformative thing
     * about every page and made the file larger for nothing.
     *
     * lastmod is the one field both engines document reading, and it is set per URL below from the
     * committed date ledger.
     */
    serialize: withLastmod(PAGE_DATES, BASE),
    /** The site search result page is noindex, so it stays out of the sitemap too. */
    filter: (page) => !/\/search\/$/.test(new URL(page).pathname),
    /**
     * One file per section (sitemap-herb-0.xml, sitemap-lexicon-0.xml ... and sitemap-pages-0.xml
     * for the rest), listed in sitemap-index.xml. See src/lib/sitemap.mjs.
     */
    chunks: sitemapChunks(BASE),
  })],
  markdown: {
    shikiConfig: { theme: 'github-light' },
    // Hand-authored pages write links as "/herb/haritaki/" and this applies whatever base
    // the build is using, repairing the legacy "/nighantu" prefix on the way. See the
    // module for why hardcoding the base broke ten links the day the subdomain went live.
    // Charaka citations listed in src/data/cso-cites.json link to Charaka Samhita Online.
    rehypePlugins: [rehypeBaseLinks, rehypeTableScope, rehypeCso],
  },
});
