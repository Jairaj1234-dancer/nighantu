import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { KINDS } from '../../lib/collections';
import safety from '../../data/safety.json';
import names from '../../data/names.json';
import { paryayaView, paryayaFor, cite, display, noteText, PARYAYA_ATTRIBUTION } from '../../lib/paryaya';
import { abs } from '../../lib/site';
import { formularySentence } from '../../lib/lead';
import { related } from '../../lib/related';
import { identityRows } from '../../lib/identity-rows';
import { genFormulations, fact, afiLocator, genAnswer, FORM_LABEL } from '../../lib/gen-formulation';
import { genRecipes, recipeForm, recipePlace, recipeAnswer, recipeChapterHref } from '../../lib/gen-recipe';
import { genHerbs, kaiEntry, kbEntry, kaiPhrase, kbPhrase, numberingLabel, piEntry, piPhrase, refOnly, rowsOf, valueOf, partRows, monographRows, propCell, herbAnswer, cautionText, afiPhrase, synNotShown, NO_DOSE_SHOWN, doseMore } from '../../lib/gen-herb';

/**
 * Plain-Markdown twin of every monograph. Several crawlers and agents prefer a
 * raw text source over parsing HTML, and it costs nothing to serve both.
 *
 * Serving both does have one real cost: it creates a near-duplicate pair for every
 * page, and a retrieval index that clusters near-duplicates picks ONE representative
 * without asking us which. If it picks the .md twin, citations land on a page with no
 * navigation and no markup. So each twin names its canonical HTML URL in the body.
 *
 * A `Link: rel="canonical"` HTTP header would be the correct mechanism, but GitHub
 * Pages serves these as static files and drops response headers set at build time.
 * An in-body declaration is what is actually available here, so that is what this does.
 */
export async function getStaticPaths() {
  const out: any[] = [];
  // 'practice' is not in KINDS, which drives the section indexes, but it is a monograph
  // kind for this purpose: its pages are cited and CiteThis offers a .md twin for them.
  for (const kind of [...KINDS, 'practice' as const, 'choosing' as const]) {
    for (const entry of await getCollection(kind)) {
      out.push({ params: { kind, slug: entry.data.slug }, props: { entry } });
    }
  }
  // Formulary-entry pages built from data records have the same twin as the hand-written ones.
  for (const rec of await genFormulations()) {
    out.push({ params: { kind: 'formulation', slug: rec.data.slug }, props: { entry: null, rec } });
  }
  // Classical-recipe pages built from data records have a twin built from the same record.
  for (const rec of await genRecipes()) {
    out.push({ params: { kind: 'formulation', slug: rec.data.slug }, props: { entry: null, rec, recipe: true } });
  }
  // Plant pages built from data records have a twin built from the same record.
  for (const rec of await genHerbs()) {
    out.push({ params: { kind: 'herb', slug: rec.data.slug }, props: { entry: null, rec, herb: true } });
  }
  return out;
}

/** Markdown twin of a plant page built from a record, in the same order as the page. */
function herbTwin(rec: any): string {
  const d = rec.data;
  const canonical = abs(`/herb/${d.slug}/`);
  const acc = valueOf(rec, 'acceptedName');
  const wfo = valueOf(rec, 'wfoName');
  const rows = partRows(rec);
  const syn: string[] = valueOf(rec, 'sanskritSynonyms') ?? [];
  const afi = rowsOf(rec, 'afiPlantList');
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const kai = kaiEntry(rec);
  const kb = kbEntry(rec);
  const kbSa: string[] = valueOf(rec, 'kbSanskrit') ?? [];
  const pi = piEntry(rec);
  const key = [
    d.names?.sa ? `- **Sanskrit name:** ${d.names.sa}` : '',
    `- **Accepted botanical name:** ${acc.withAuthor} (World Flora Online, ${wfo.url})`,
    acc.family ? `- **Family:** ${acc.family}` : '',
    kai ? `- **Identified in:** ${kaiPhrase(kai)}: the editor prints ${kai.printedName}` : '',
    kb ? `- **Reference description:** ${kbPhrase(kb)}, as ${kb.printedName}` : '',
    pi ? `- **Also named in:** ${piPhrase(pi)}, under ${pi.printedName}, as ${pi.sanskrit.join(', ')}` : '',
    acc.printedAs && !kai && !refOnly(rec) ? `- **Name printed in the Pharmacopoeia:** ${acc.printedAs}; World Flora Online accepts the name ${acc.name}` : '',
    monographRows(rows).length ? `- **Pharmacopoeia monographs:** Ayurvedic Pharmacopoeia of India, Part I: ${monographRows(rows).map((r) => `${r.title} (${r.part}), Vol ${r.vol}`).join('; ')}` : '',
    syn.length ? `- **Sanskrit synonyms, as printed:** ${syn.join(', ')}${synNotShown(rec) ? ` (${synNotShown(rec)})` : ''}` : '',
    afi.length ? `- **Ayurvedic Formulary of India:** ${afi.map((a: any) => afiPhrase(a.value)).join('; ')}` : '',
  ].filter(Boolean);
  const props = rows.filter((r) => r.rasa || r.guna || r.virya || r.vipaka);
  const locs = rowsOf(rec, 'locator');
  const sat = rowsOf(rec, 'satGana');
  return [
    `# ${d.title}`,
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    `> ${herbAnswer(rec)}`,
    '',
    '## Key facts',
    '',
    ...key,
    '',
    ...(props.length ? [
      '## Rasa, guna, virya and vipaka (Ayurvedic Pharmacopoeia of India, as printed)',
      '',
      '| Part (volume) | Rasa | Guna | Virya | Vipaka |',
      '| --- | --- | --- | --- | --- |',
      ...props.map((r) => `| ${r.part} (Vol ${r.vol}) | ${propCell(r, 'rasa')}${r.anurasa ? ` (anurasa ${r.anurasa.join(', ')})` : ''} | ${propCell(r, 'guna')} | ${propCell(r, 'virya')} | ${propCell(r, 'vipaka')} |`),
      '',
    ] : []),
    ...(rows.some((r) => r.karma?.length) ? ['## Karma, as printed', '', ...rows.filter((r) => r.karma?.length).map((r) => `- **${cap(r.part)} (Vol ${r.vol}):** ${r.karma!.join(', ')}`), ''] : []),
    ...(rows.some((r) => r.formulations?.length) ? ['## Formulations the Pharmacopoeia names', '', ...rows.filter((r) => r.formulations?.length).map((r) => `- **${cap(r.part)} (Vol ${r.vol}):** ${r.formulations!.map((f) => (f.href ? `[${f.name}](${abs(f.href)})` : f.name)).join(', ')}`), ''] : []),
    ...(rows.some((r) => r.dose || r.doseNotShown || r.cautions?.length) ? ['## Dose, as printed (not advice)', '', 'Where the monograph prints a caution or a processing note for the drug, it is quoted beside the figure in the monograph\'s own words.', '', ...rows.filter((r) => r.dose || r.doseNotShown || r.cautions?.length).map((r) => `- **${cap(r.part)} (Vol ${r.vol}):** ${r.dose ?? NO_DOSE_SHOWN}${doseMore(r) ? ` (${doseMore(r)})` : ''}${r.cautions?.length ? ` ${cautionText(r)} (Ayurvedic Pharmacopoeia of India, Part I, Vol ${r.vol}, ${r.title}, ${r.part})` : ''}`), ''] : []),
    ...(rows.some((r) => r.constituents) ? ['## Constituents named in the monograph', '', ...rows.filter((r) => r.constituents).map((r) => `- **${cap(r.part)} (Vol ${r.vol}):** ${r.constituents}`), ''] : []),
    ...(kai ? ['## In the Kaiyadeva Nighaṇṭu', '', ...[
      `- **Entry:** ${kai.entry}, ${kai.heading} (edition of 1928, Oṣadhivarga, page ${kai.page})`,
      `- **Botanical name printed by the editor:** ${kai.printedName}${acc.name !== kai.printedName.replace(/\.$/, '') ? ` (World Flora Online accepts ${acc.name})` : ''}`,
      kai.english?.length ? `- **How the editor describes the plant:** ${kai.english.join(' ')}` : '',
      kai.synVerses ? `- **Verses giving its names:** ${kai.synVerses}` : '',
      kai.propVerses ? `- **Verses giving its properties:** ${kai.propVerses}` : '',
    ].filter(Boolean), ''] : []),
    ...(kb ? ['## In Kirtikar and Basu, Indian Medicinal Plants (1918)', '', 'What the entry states, in our own words. The entry\'s account of uses is not reproduced here.', '', ...[
      `- **Entry:** ${kbPhrase(kb)}, as ${kb.printedName}`,
      kbSa.length ? `- **Sanskrit names, as printed:** ${kbSa.join(', ')}` : '',
      valueOf(rec, 'kbHabitat') ? `- **Range:** ${valueOf(rec, 'kbHabitat')}` : '',
      valueOf(rec, 'kbDescription') ? `- **Description:** ${valueOf(rec, 'kbDescription')}` : '',
      valueOf(rec, 'kbParts') ? `- **Parts used:** ${valueOf(rec, 'kbParts')}` : '',
      (valueOf(rec, 'kbVernacular') ?? []).length ? `- **Names in Indian languages, as printed:** ${valueOf(rec, 'kbVernacular').join('; ')}` : '',
    ].filter(Boolean), ''] : []),
    ...(pi ? ['## In Pharmacographia Indica (1890 to 1893)', '', 'Where Dymock, Warden and Hooper give the plant a Sanskrit name. Their account of uses is not reproduced here.', '',
      `- **Entry:** ${piPhrase(pi)}, under ${pi.printedName}`,
      `- **Sanskrit names, as printed:** ${pi.sanskrit.join(', ')}`, ''] : []),
    ...((locs.length || sat.length) ? ['## Classical and official references', '',
      ...locs.map((l) => `- ${l.value.text}, ${l.value.place}, verse${/-/.test(l.value.verses) ? 's' : ''} ${l.value.verses} (${numberingLabel(l.value.numbering)})`),
      ...sat.map((x) => `- NAMASTE Standard Ayurveda Terminology ${x.value.code}, ${x.value.term}: listed as ${x.value.listedAs}`), ''] : []),
    ...((d.sourceNotes ?? []).length ? ['## Notes on the sources', '', ...d.sourceNotes.map((n: string) => `- ${n}`), ''] : []),
    '---',
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    '## Sources',
    '',
    ...Object.values(d.sources).map((x: any) => `- ${x.label}${x.url ? `, ${x.url}` : ''}`),
    '',
    'Published by Age Ayurveda in the Nighantu. Educational reference only, not medical advice.',
  ].join('\n');
}

/** Markdown twin of a formulary-entry page, from the same record and in the same order as the page. */
function genTwin(rec: any): string {
  const d = rec.data;
  const canonical = abs(`/formulation/${d.slug}/`);
  const e = fact(rec, 'afiEntry');
  const form = FORM_LABEL[fact(rec, 'dosageForm')] ?? { name: fact(rec, 'dosageForm'), gloss: '' };
  const rows: any[] = fact(rec, 'ingredients') ?? [];
  const cell = (v: string) => String(v).replace(/\|/g, '\\|');
  const src = d.sources[d.facts.find((f: any) => f.field === 'afiEntry')?.src ?? 'afi-1'];
  const hasPart = rows.some((r) => r.part);
  const printed = [
    ['Dosage', fact(rec, 'dose')],
    ['Anupana', fact(rec, 'anupana')],
    ['Praksepa (added after preparation)', fact(rec, 'praksepa')],
    ['Direction', fact(rec, 'direction')],
  ].filter(([, v]) => v);
  return [
    `# ${d.title}`,
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    `> ${genAnswer(rec)}`,
    '',
    '## Key facts',
    '',
    `- **Formulary entry:** Ayurvedic Formulary of India, ${afiLocator(rec)} (heading as printed: ${e.heading})`,
    `- **Dosage form:** ${form.name}${form.gloss ? `, ${form.gloss}` : ''}`,
    `- **Classical source named:** ${fact(rec, 'classicalSource')}`,
    `- **Ingredients:** ${rows.length}`,
    '',
    '## Composition',
    '',
    hasPart ? '| # | Ingredient | Part | Quantity |' : '| # | Ingredient | Quantity |',
    hasPart ? '| --- | --- | --- | --- |' : '| --- | --- | --- |',
    ...rows.flatMap((r, i) => {
      const name = `${r.herb ? `[${cell(r.name)}](${abs(`/herb/${r.herb}/`)})` : cell(r.name)}${r.gloss ? ` (${cell(r.gloss)})` : ''}`;
      const head = r.group && r.group !== rows[i - 1]?.group ? [hasPart ? `| | **${cell(r.group)}** | | |` : `| | **${cell(r.group)}** | |`] : [];
      return [...head, hasPart ? `| ${r.n} | ${name} | ${r.part ? `${r.part} (${r.partLabel})` : 'none printed'} | ${cell(r.quantity)} |` : `| ${r.n} | ${name} | ${cell(r.quantity)} |`];
    }),
    '',
    ...(fact(rec, 'method') ? ['## Method, in our words', '', 'A short retelling of the special method of preparation the entry prints, in our own words. The row numbers are those of the composition table above.', '', fact(rec, 'method'), ''] : []),
    ...(printed.length ? ['## Dose and use, as the formulary prints them', '', ...printed.map(([k, v]) => `- **${k}:** ${v}`), ''] : []),
    '---',
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    '## Sources',
    '',
    `- ${src.label}, ${src.url}`,
    '',
    'Published by Age Ayurveda in the Nighantu. Educational reference only, not medical advice.',
  ].join('\n');
}

/** Markdown twin of a classical-recipe page, from the same record and in the same order as the page. */
function recipeTwin(rec: any): string {
  const d = rec.data;
  const canonical = abs(`/formulation/${d.slug}/`);
  const r = fact(rec, 'classicalRecipe');
  const form = recipeForm(rec);
  const rows: any[] = fact(rec, 'ingredients') ?? [];
  const steps: string[] = fact(rec, 'preparation') ?? [];
  const cell = (v: string) => String(v).replace(/\|/g, '\\|');
  const src = d.sources[d.facts.find((f: any) => f.field === 'classicalRecipe')?.src];
  return [
    `# ${d.title}`,
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    `> ${recipeAnswer(rec)}`,
    '',
    '## Key facts',
    '',
    `- **Text:** Charaka Samhita (${r.text})`,
    `- **Place in the text:** ${r.sthana} ${r.chapter}, ${r.chapterName}${r.pada ? `, quarter ${r.pada} (${r.padaName})` : ''} (${abs(recipeChapterHref(rec))})`,
    `- **Verses:** ${r.from === r.to ? r.from : `${r.from} to ${r.to}`} (SARIT numbering: ${r.saritFrom === r.saritTo ? r.saritFrom : `${r.saritFrom} to ${r.saritTo}`})`,
    `- **Form:** ${form.name}${form.gloss ? `, ${form.gloss}` : ''}`,
    `- **Ingredient rows:** ${rows.length}`,
    '',
    '## Ingredients',
    '',
    '| # | Ingredient | Quantity |',
    '| --- | --- | --- |',
    ...rows.flatMap((x, i) => {
      const head = x.group !== rows[i - 1]?.group ? [`| | **${cell(x.group)}** | |`] : [];
      const name = `${x.herb ? `[${cell(x.name)}](${abs(`/herb/${x.herb}/`)})` : cell(x.name)}${x.note ? ` (${cell(x.note)})` : ''}`;
      return [...head, `| ${x.n} | ${name} | ${cell(x.quantity)} |`];
    }),
    '',
    ...(steps.length ? ['## Preparation, in our own words', '', ...steps.map((s, i) => `${i + 1}. ${s}`), ''] : []),
    ...(fact(rec, 'indication') ? ['## What the text gives it for', '', fact(rec, 'indication'), '', 'This reports the classical text. It is not a statement that the recipe works for any condition. Nighantu gives no dose advice; quantities are those the text states for preparing the recipe.', ''] : []),
    ...((d.sourceNotes ?? []).length ? ['## Reading notes', '', ...d.sourceNotes.map((n: string) => `- ${n}`), ''] : []),
    '---',
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    '## Sources',
    '',
    `- ${src.label}, ${src.url}`,
    '',
    'Published by Age Ayurveda in the Nighantu. Educational reference only, not medical advice.',
  ].join('\n');
}

export const GET: APIRoute = async ({ props }) => {
  const { entry, rec: genRec, herb, recipe } = props as { entry: any; rec?: any; herb?: boolean; recipe?: boolean };
  if (!entry && genRec && recipe) {
    return new Response(recipeTwin(genRec), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
  }
  if (!entry && genRec && herb) {
    return new Response(herbTwin(genRec), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
  }
  if (!entry && genRec) {
    return new Response(genTwin(genRec), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
  }
  const d = entry.data;
  const facts = [
    ['Botanical name', d.botanical],
    ['Family', d.family],
    ['Sanskrit name', d.sanskrit],
    ['Ayurvedic category', d.ayurvedicCategory],
    ...identityRows(entry.collection, d.slug, d.botanical, d.whoStatus),
  ].filter(([, v]) => v);

  const rec = (safety as any).records?.[d.slug];
  const sourceTitle = (ids: string[] = []) => {
    const byId = new Map((rec?.sources ?? []).map((x: any) => [x.id, x]));
    const names = ids.map((i) => byId.get(i)).filter(Boolean).map((x: any) => `${x.title}, ${x.url}`);
    return names.length ? ` (${names.join('; ')})` : '';
  };

  const safetyLines: string[] = [];
  if (rec) {
    safetyLines.push('## Safety, contraindications and cautions', '');
    if (rec.insufficientData) {
      safetyLines.push(`No authoritative safety data was found for this entry. ${rec.insufficientReason}`, '');
    }
    if (rec.pregnancy) safetyLines.push(`- **Pregnancy:** ${rec.pregnancy.status}${rec.pregnancy.note ? `, ${rec.pregnancy.note}` : ''}${sourceTitle(rec.pregnancy.sourceIds)}`);
    if (rec.lactation) safetyLines.push(`- **Breastfeeding:** ${rec.lactation.status}${rec.lactation.note ? `, ${rec.lactation.note}` : ''}${sourceTitle(rec.lactation.sourceIds)}`);
    if (rec.heavyMetals?.text) safetyLines.push(`- **Heavy metal content:** ${rec.heavyMetals.text}${sourceTitle(rec.heavyMetals.sourceIds)}`);
    for (const c of rec.contraindications ?? []) safetyLines.push(`- **Contraindication (${c.severity}):** ${c.condition}${c.note ? `, ${c.note}` : ''}${sourceTitle(c.sourceIds)}`);
    for (const x of rec.interactions ?? []) safetyLines.push(`- **Interaction (${x.severity}):** ${x.drugClass}${x.mechanism ? `, ${x.mechanism}` : ''}${sourceTitle(x.sourceIds)}`);
    for (const a of rec.adverseEffects ?? []) safetyLines.push(`- **Adverse effect:** ${a.effect}${a.frequency ? ` (${a.frequency})` : ''}${sourceTitle(a.sourceIds)}`);
    if (rec.doseLimits?.text) safetyLines.push(`- **Dose and duration limits:** ${rec.doseLimits.text}${sourceTitle(rec.doseLimits.sourceIds)}`);
    safetyLines.push('', 'Each statement above was checked by four independent reviewers and published only if its source could be confirmed to state it.', '');
  }

  const canonical = abs(`/${entry.collection}/${d.slug}/`);

  /**
   * THE NAMES IN THE INDIAN LANGUAGES, which this twin was silently dropping.
   *
   * src/data/names.json holds 3,761 name forms across fifteen languages for 270 monographs, with a
   * source cited per name, and NameForms.astro renders the whole table on the HTML page. The
   * markdown twin carried none of it: a survey in October 2026 found Devanagari in 1 of roughly 650
   * herb and formulation twins, and in that one only by accident.
   *
   * That matters more than a missing section usually would, because llms.txt tells AI crawlers the
   * twin is the canonical plain-text version of the page. A crawler that takes the route this site
   * recommends was being handed a page with the multilingual table removed, which is the one part
   * of a monograph a reader who knows the drug by another name actually needs. The lexicon's twins
   * already carry their Devanagari and IAST forms; this copies that.
   *
   * The source is carried per language rather than per name to keep the block readable, and the
   * script forms are given before the transliterations because the script is the identifying thing.
   */
  const nameBlock: string[] = [];
  const nameRec = (names as any).pages?.[`${entry.collection}/${d.slug}`];
  if (nameRec) {
    const labels: Record<string, string> = (names as any).languages ?? {};
    const order: string[] = (names as any).languageOrder ?? Object.keys(nameRec);
    const lines: string[] = [];
    for (const lang of order) {
      const arr = nameRec[lang];
      if (!Array.isArray(arr) || !arr.length) continue;
      const forms = arr
        .map((x: any) => [x.name, x.iast && x.iast !== x.name ? `(${x.iast})` : null].filter(Boolean).join(' '))
        .filter(Boolean);
      if (!forms.length) continue;
      lines.push(`| ${labels[lang] ?? lang} | ${forms.join(', ').replace(/\|/g, '\\|')} |`);
    }
    if (lines.length) {
      nameBlock.push(
        '## Names in the Indian languages', '',
        'Every name form this project holds for this drug, with the script form first and the',
        'transliteration after it. Sources per name are on the canonical page.', '',
        '| Language | Names |', '| --- | --- |', ...lines, '',
      );
    }
  }

  // The Sanskrit synonyms table from the classical lexicons, as on the page (src/lib/paryaya.ts).
  const paryayaBlock: string[] = [];
  const pv = entry.collection === 'herb' ? paryayaView(d.slug, d.title) : null;
  if (pv) {
    paryayaBlock.push(
      `## What is ${d.title} called in Sanskrit?`, '', pv.lead, '',
      '| Name | Given in |', '| --- | --- |',
      ...paryayaFor(d.slug).map((n) => `| ${display(n.name)}${n.plain && n.plain.toLowerCase() !== n.name.toLowerCase() ? ` (${n.plain})` : ''} | ${n.witnesses.map(cite).join('; ')} |`),
      '',
      `${noteText(pv)} ${PARYAYA_ATTRIBUTION}.`,
      '',
    );
  }

  // The same related links as the page, from src/lib/related.ts, so the two cannot disagree.
  const rl = await related();
  const md = (items: { href: string; title: string }[]) => items.map((x) => `[${x.title}](${abs(x.href)})`).join(', ');
  const key = `${entry.collection}/${d.slug}`;
  const sib = rl.siblings(entry.collection, d);
  const subs = entry.collection === 'practice' ? rl.substances(d.slug) : [];
  const relatedLines = [
    ...(subs.length
      ? ['## Substances named', '', subs.map((x: any) => (typeof x === 'string' ? x : `[${x.title}](${abs(x.href)})`)).join(', '), ''] : []),
    ...(rl.lists(key).length ? ['## Reference lists that include it', '', md(rl.lists(key)), ''] : []),
    ...(rl.procedures(key).length ? ['## Procedures that name it', '', md(rl.procedures(key)), ''] : []),
    ...(sib ? [`## ${sib.label}`, '', md(sib.items), ''] : []),
  ];

  const body = [
    `# ${d.title}`,
    '',
    // The canonical URL sits here, in the first four lines, and not only in the footer where it
    // used to live alone. A consumer that truncates a long document to fit a context window keeps
    // the opening and discards the end, so on a 200-line monograph the one line that says where
    // this text came from was the line most likely to be dropped. A twin an engine can quote but
    // cannot attribute is worse for this site than no twin at all.
    `Canonical version of this page: ${canonical}`,
    '',
    `> ${[d.answer, formularySentence(d)].filter(Boolean).join(' ')}`,
    '',
    ...(facts.length ? ['## Key facts', '', ...facts.map(([k, v]) => `- **${k}:** ${v}`), ''] : []),
    ...nameBlock,
    ...paryayaBlock,
    entry.body?.trim() ?? '',
    '',
    ...safetyLines,
    ...relatedLines,
    '---',
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    ...(d.sources?.length ? ['## Sources', '', ...d.sources.map((s: string) => `- ${s}`), ''] : []),
    'Published by Age Ayurveda in the Nighantu. Educational reference only, not medical advice.',
    'Incorporates material from the Amidha Ayurveda Herb Database under CC BY 4.0.',
  ].join('\n');

  return new Response(body, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
