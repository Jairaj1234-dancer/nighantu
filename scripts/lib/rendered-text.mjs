/**
 * The text a reader sees on a built page, for the date ledger's rendered hash.
 *
 * scripts/stamp-dates.mjs hashes each page's SOURCES: its markdown, its frontmatter and the data
 * records it knows to look up. That misses any change that arrives through a template, a component
 * or a data file the script does not list. On 27 November the lexicon template gave all 277 lexicon
 * pages a new title and opening, and the ledger recorded no change, because the lexicon records
 * themselves had not moved. The same happened on 26 November to the short-answer block on 68
 * formulation pages, which reads src/data/quick-answers.json.
 *
 * Reading the built page closes that class of miss for every source at once, including data files
 * that do not exist yet. What is hashed is the page's own content, not everything in the HTML:
 *
 *   kept      <title>, the meta description, and the text inside <main>
 *   dropped   markup, attributes and link targets; scripts, styles and inline SVG;
 *             every <nav> (breadcrumbs, the "On this page" rail);
 *             the cite card, which prints the page's own ledger date, so hashing it would make
 *             every date change look like a content change and the ledger would never settle;
 *             the reviewer byline (a byline is not a revision, as stamp-dates.mjs explains);
 *             the related-pages lists, the product module, the WhatsApp line and the disclaimer,
 *             which are navigation, commerce or site-wide boilerplate rather than this page's
 *             content, and would otherwise move hundreds of dates for one edit elsewhere;
 *             on practitioner listings, the "Verify, correct or remove it" line, the badge embed
 *             and the list of other practices in the locality; on lexicon entries, the list of
 *             other terms in the same group. Those are the same kind of thing without a class:
 *             adding one practice to a locality, or one term to a group, is not a revision of
 *             every neighbour.
 *
 * Spacing is normalised so that markup alone cannot read as a change: a separator is inserted only
 * at block boundaries, and a space before punctuation is dropped, so turning a word into a link
 * leaves the hash alone.
 *
 * Tested rather than assumed: building the same tree twice, once with every ledger date moved to
 * 2099, gave identical hashes for all 3,967 ledger pages, as did two builds of the same commit, and so did building for a different host
 * and base path. A date change therefore never reads as a content change, and the ledger settles
 * after one rebuild. (Replacing the page's own dates in the text was tried and rejected: content
 * dates that happen to equal the ledger date, such as "Data exported 2026-10-08", then stop
 * matching after a bump and the page is bumped again on every run.)
 */
import fs from 'node:fs';
import path from 'node:path';

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'template', 'svg', 'noscript']);
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'br', 'caption', 'dd', 'details', 'div', 'dl', 'dt',
  'figcaption', 'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'ol', 'p', 'pre',
  'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul']);

/** A heading that introduces a list of neighbouring pages, which is skipped with the element after it. */
const SIBLING_LIST = /<h2\b[^>]*>\s*(?:Other terms filed under|Other Ayurvedic practices in)\b[\s\S]*?<\/h2>\s*<(p|ul)\b[\s\S]*?<\/\1>/y;
/**
 * Build stamps: "Rebuilt 2026-11-30", "Last rebuilt ...", "Data exported ...". Several generators
 * (scripts/verification.mjs, the dravyaguna, compounds and Bhavaprakasha indexes) write the day they
 * ran, and the deploy workflow reruns them, so /verification/ would otherwise read as revised on
 * every build day. The date a dataset was regenerated is not a change to what the page says; a
 * change in its numbers still is, and is still hashed.
 */
const BUILD_STAMP = /\b(Last rebuilt|Rebuilt|Data exported) \d{4}-\d{2}-\d{2}/g;
/** A paragraph that opens with a call-to-action link (the listing's "Verify, correct or remove it"). */
const CTA_LEAD = /\s*<a\b[^>]*class="(?:[^"]*\s)?[\w-]*cta(?:\s[^"]*)?"/y;

const attr = (attrs, name) => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null;
};
const hasClass = (attrs, cls) => (attr(attrs, 'class') ?? '').split(/\s+/).includes(cls);
const hasAttr = (attrs, name) => new RegExp(`(?:^|\\s)${name}(?:\\s|=|$)`, 'i').test(attrs);

/**
 * The site's own origin, wherever it is printed as text (the lexicon's "how to cite" line prints the
 * page URL). Normalised so that a build for a different host or base path hashes the same.
 */
const own = [process.env.ATLAS_SITE, 'https://nighantu.ageayurveda.com', 'https://jairajsharma.github.io/nighantu']
  .filter(Boolean).map((u) => u.replace(/\/$/, '').replace(/^https?:\/\//, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const SITE_ORIGINS = new RegExp(`https?://(?:${[...new Set(own)].join('|')})`, 'g');

/** Elements whose whole subtree is not this page's content. */
function skipped(tag, attrs) {
  if (RAW.has(tag) || tag === 'nav') return true;
  if (tag === 'aside' && (hasClass(attrs, 'cite') || hasClass(attrs, 'ask') || hasClass(attrs, 'toc'))) return true;
  if (tag === 'p' && (hasClass(attrs, 'reviewed') || hasClass(attrs, 'disclaimer'))) return true;
  if (tag === 'section' && (hasClass(attrs, 'related') || hasClass(attrs, 'product'))) return true;
  if (tag === 'details' && hasClass(attrs, 'badge-embed')) return true;
  if (hasAttr(attrs, 'data-product-module') || hasAttr(attrs, 'data-whatsapp-cta')) return true;
  return false;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') {
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) ? String.fromCodePoint(n) : m;
  }
  return ENT[e.toLowerCase()] ?? m;
});

/** The page's content text from a built HTML document, whitespace-normalised. */
export function renderedText(html) {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
  const descTag = /<meta\s[^>]*name=["']description["'][^>]*>/i.exec(html)?.[0] ?? '';
  const desc = attr(descTag.slice(5), 'content') ?? '';

  const hasMain = /<main[\s>]/i.test(html);
  const scope = hasMain ? 'main' : 'body';
  const out = [];
  const stack = [];
  let inScope = 0; // depth in the stack where the scope element sits, or 0 when outside it
  let skipAt = 0; // depth where a skipped subtree began, or 0
  const tok = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</g;
  let m;
  while ((m = tok.exec(html))) {
    const [whole, close, rawName, attrs = ''] = m;
    if (!rawName) {
      if (whole.startsWith('<')) continue; // comment, doctype or a stray '<'
      if (inScope && !skipAt) out.push(whole);
      continue;
    }
    const tag = rawName.toLowerCase();
    if (close) {
      const at = stack.lastIndexOf(tag);
      if (at === -1) continue;
      stack.length = at; // implicit closes of anything left open inside it
      if (skipAt && stack.length < skipAt) skipAt = 0;
      if (inScope && stack.length < inScope) inScope = 0;
      if (!skipAt && inScope && BLOCK.has(tag)) out.push(' ');
      continue;
    }
    const selfClosing = /\/\s*$/.test(attrs) || VOID.has(tag);
    if (selfClosing) {
      if (inScope && !skipAt && BLOCK.has(tag)) out.push(' ');
      continue;
    }
    if (inScope && !skipAt && tag === 'h2') {
      SIBLING_LIST.lastIndex = m.index;
      if (SIBLING_LIST.test(html)) { tok.lastIndex = SIBLING_LIST.lastIndex; out.push(' '); continue; }
    }
    stack.push(tag);
    if (!inScope && tag === scope) inScope = stack.length;
    if (inScope && !skipAt && skipped(tag, attrs)) skipAt = stack.length;
    if (inScope && !skipAt && tag === 'p') {
      CTA_LEAD.lastIndex = tok.lastIndex;
      if (CTA_LEAD.test(html)) skipAt = stack.length;
    }
    if (RAW.has(tag)) {
      // Raw-text elements: jump straight to the matching close tag.
      const end = new RegExp(`</${tag}\\s*>`, 'ig');
      end.lastIndex = tok.lastIndex;
      const e = end.exec(html);
      tok.lastIndex = e ? e.index : html.length;
    } else if (inScope && !skipAt && BLOCK.has(tag)) {
      out.push(' ');
    }
  }
  const norm = (s) => decode(s).replace(SITE_ORIGINS, '<site>').replace(BUILD_STAMP, '$1 <date>').replace(/\s+/g, ' ')
    .replace(/ ([,.;:!?)\]])/g, '$1').replace(/([(\[]) /g, '$1').trim();
  return `${norm(title)}\n${norm(desc)}\n${norm(out.join(''))}`;
}

/**
 * The built file for a ledger key, mirroring the lookup in astro.config.mjs serialize():
 * the key is the URL path without slashes, except guides, which are served under /shirodhara/.
 */
export function distFileFor(key, dist = 'dist') {
  const paths = [key];
  if (key.startsWith('guide/')) paths.push(key === 'guide/shirodhara' ? 'shirodhara' : `shirodhara/${key.slice(6)}`);
  for (const p of paths) {
    const f = path.join(dist, p, 'index.html');
    if (fs.existsSync(f)) return f;
  }
  return null;
}
