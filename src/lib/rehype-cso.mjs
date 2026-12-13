/**
 * Link Charaka Samhita citations in markdown pages to their chapter on Charaka Samhita Online.
 *
 * Only citations that src/data/cso-cites.json lists for the page's own file are linked (see
 * src/lib/charaka-cite.mjs), so the same words in a passage about Sushruta or Vagbhata stay plain.
 * Text already inside a link, code or a heading is left alone. The citation's own wording is kept
 * as the link text; nothing is added to the page but the link.
 */
import { csoSegments, CSO_TITLE } from './charaka-cite.mjs';

const SKIP = new Set(['a', 'code', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'script', 'style']);

/** The repository path of the markdown file being rendered ("content/practice/nasya.md"). */
function repoPath(file) {
  const p = String(file?.path ?? file?.history?.[0] ?? '').split('\\').join('/');
  const i = p.lastIndexOf('/content/');
  return i >= 0 ? p.slice(i + 1) : null;
}

export function rehypeCso() {
  return (tree, file) => {
    const from = repoPath(file);
    if (!from) return;
    (function walk(node) {
      if (!node.children) return;
      const next = [];
      for (const child of node.children) {
        if (child.type === 'element') {
          if (!SKIP.has(child.tagName)) walk(child);
          next.push(child);
          continue;
        }
        if (child.type !== 'text') { next.push(child); continue; }
        const parts = csoSegments(child.value, from, '*');
        if (parts.length === 1 && !parts[0].href) { next.push(child); continue; }
        for (const p of parts) {
          if (!p.href) { next.push({ type: 'text', value: p.text }); continue; }
          next.push({
            type: 'element',
            tagName: 'a',
            properties: { className: ['cso'], href: p.href, rel: ['noopener'], title: CSO_TITLE },
            children: [{ type: 'text', value: p.text }],
          });
        }
      }
      node.children = next;
    })(tree);
  };
}
