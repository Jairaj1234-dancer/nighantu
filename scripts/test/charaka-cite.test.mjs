#!/usr/bin/env node
/**
 * Tests for the Charaka citation reader and the Charaka Samhita Online links built from it.
 *
 * A wrong parse sends a reader to the wrong chapter of a classical text under this site's name, so
 * the cases below are the citation shapes the site's own text uses, plus the shapes that must NOT
 * parse (another text, a bare chapter number, a range where the verse is missing). The last block
 * checks every citation listed in src/data/cso-cites.json: each must parse and resolve to a page.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseCitation, csoUrl, csoSegments } from '../../src/lib/charaka-cite.mjs';

let n = 0;
const eq = (label, actual, expected) => { assert.deepEqual(actual, expected, label); n += 1; };
const P = (sthana, chapter, verse = null, verseTo = null) => ({ sthana, chapter, verse, verseTo });

// The abbreviated forms.
eq('Ca. Su. 1.57', parseCitation('Ca. Su. 1.57'), P('sutra', 1, 57));
eq('Ca.Su.23.3-23', parseCitation('Ca.Su.23.3-23'), P('sutra', 23, 3, 23));
eq('Ca.In.12/62-64', parseCitation('Ca.In.12/62-64'), P('indriya', 12, 62, 64));
eq('Ca.Śā.1.21', parseCitation('Ca.Śā.1.21'), P('sharira', 1, 21));
eq('Ca. Vi. 8.97', parseCitation('Ca. Vi. 8.97'), P('vimana', 8, 97));
eq('Charaka Ci.28.9', parseCitation('Charaka Ci.28.9'), P('chikitsa', 28, 9));
eq('Charaka Sha 5', parseCitation('Charaka Sha 5'), P('sharira', 5));
eq('Charaka Su.8', parseCitation('Charaka Su.8'), P('sutra', 8));

// The spelled-out forms.
eq('Charaka Samhita, Sutrasthana 26', parseCitation('Charaka Samhita, Sutrasthana 26'), P('sutra', 26));
eq('Charaka Sutrasthana 17/117', parseCitation('Charaka Sutrasthana 17/117'), P('sutra', 17, 117));
eq('Caraka Siddhisthāna 9', parseCitation('Caraka Siddhisthāna 9'), P('siddhi', 9));
eq('Charaka Chikitsasthana 2', parseCitation('Charaka Chikitsasthana 2'), P('chikitsa', 2));
eq('Vimanasthana 8.95', parseCitation('Vimanasthana 8.95'), P('vimana', 8, 95));

// Not a single Charaka citation: another text, prose around it, nothing to locate.
eq('Sushruta', parseCitation('Su.Su.6.10'), null);
eq('Ashtanga Hridaya', parseCitation('AH Su 1.7'), null);
eq('prose around it', parseCitation('see Ca.Su.1.57 for this'), null);
eq('no chapter', parseCitation('Charaka Samhita'), null);

// URLs: the chapter page, and the section heading where the verse first appears.
eq('chapter link', csoUrl(P('sutra', 1)), 'https://www.carakasamhitaonline.com/index.php/Deerghanjiviteeya_Adhyaya');
eq('verse link', csoUrl(P('sutra', 1, 57)), 'https://www.carakasamhitaonline.com/index.php/Deerghanjiviteeya_Adhyaya#Three_Sharira_dosha_and_two_Manas_dosha');
eq('chapter out of range', csoUrl(P('sutra', 31)), null);
eq('verse beyond the map falls back to the chapter', csoUrl(P('sutra', 1, 999)), 'https://www.carakasamhitaonline.com/index.php/Deerghanjiviteeya_Adhyaya');

// Unlisted strings are never linked.
eq('unlisted file', csoSegments('as Ca. Su. 1.57 says', 'content/none.md'), [{ text: 'as Ca. Su. 1.57 says' }]);

// Every listed citation parses and resolves, and links only at a word boundary.
const table = JSON.parse(fs.readFileSync('src/data/cso-cites.json', 'utf8'));
let listed = 0;
for (const [from, byId] of Object.entries(table.links ?? {})) {
  for (const [id, texts] of Object.entries(byId)) {
    for (const t of texts) {
      const url = csoUrl(parseCitation(t));
      assert.ok(url, `${from} ${id}: "${t}" does not resolve to a Charaka Samhita Online page`);
      const seg = csoSegments(`(${t})`, from, id);
      assert.equal(seg.filter((s) => s.href).length, 1, `${from} ${id}: "${t}" is not linked in its own sentence`);
      const longer = csoSegments(`${t}1`, from, id).filter((s) => s.href && s.text === t).length;
      assert.equal(longer, 0, `${from} ${id}: "${t}" links inside a longer number`);
      listed += 1;
    }
  }
}
console.log(`PASS: ${n} parse and link cases, ${listed} listed citations resolve`);
