/**
 * The `sanskrit` frontmatter value for a herb page whose vault note gives none: the headword and
 * up to three synonyms that at least two classical sources agree on, from src/data/paryaya.json.
 *
 * Only agreed names. Key facts prints this row with no source beside it, so a name from a single
 * text, which the site publishes only with its text and verse shown, does not belong here.
 *
 * Used by scripts/ingest.mjs (so a re-ingest keeps it) and scripts/apply-paryaya-sanskrit.mjs
 * (to fill the current content without a re-ingest). Must stay in step with sanskritLine() in
 * src/lib/paryaya.ts.
 */
import fs from 'node:fs';
import path from 'node:path';

let pages = null;
export function paryayaSanskrit(slug, kind = 'herb') {
  if (kind !== 'herb') return '';
  if (pages === null) {
    const f = path.join('src', 'data', 'paryaya.json');
    pages = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).pages ?? {} : {};
  }
  return (pages[slug] ?? []).filter((n) => n.witnesses.length >= 2).slice(0, 4).map((n) => n.plain).join(', ');
}
