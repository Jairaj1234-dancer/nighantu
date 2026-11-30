#!/usr/bin/env node
/**
 * Fill the empty `sanskrit:` frontmatter field of herb pages from src/data/paryaya.json, for the
 * content already on disk. scripts/ingest.mjs does the same on every re-ingest, so this is the
 * one-off for applying it without one.
 *
 * Only an empty field is written. A Sanskrit name the vault note gives is never replaced.
 *
 *   node scripts/apply-paryaya-sanskrit.mjs [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import { yamlValue } from './lib.mjs';
import { paryayaSanskrit } from './lib/paryaya-sanskrit.mjs';

const DRY = process.argv.includes('--dry-run');
const dir = path.join('content', 'herb');
let filled = 0; let kept = 0; let none = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
  const file = path.join(dir, f);
  const text = fs.readFileSync(file, 'utf8');
  const slug = f.replace(/\.md$/, '');
  const value = paryayaSanskrit(slug);
  if (!value) { none += 1; continue; }
  if (!/^sanskrit: ""$/m.test(text)) { kept += 1; continue; }
  filled += 1;
  if (!DRY) fs.writeFileSync(file, text.replace(/^sanskrit: ""$/m, `sanskrit: ${yamlValue(value)}`));
}
console.log(`sanskrit filled ${filled}, already set ${kept}, no agreed names ${none}${DRY ? ' (dry run)' : ''}`);
