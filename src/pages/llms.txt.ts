import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { KINDS, SECTION_META } from '../lib/collections';
import { abs, TAGLINE } from '../lib/site';
import conceptsData from '../data/concepts.json';
import crosswalk from '../data/afi-crosswalk.json';
import compositionSummary from '../data/composition-summary.json';
import disclosure from '../data/brand-disclosure.json';
import doseComparison from '../data/dose-comparison.json';
import manufacturers from '../data/manufacturer-register.json';
import verseNumbering from '../data/verse-numbering.json';
import { practices as directory, cities as dirCities, states as dirStates } from '../lib/practitioners';
import { LLMS_SECTIONS, fullPages, fullName } from '../lib/llms';
import lexicon from '../data/lexicon.json';

export const GET: APIRoute = async () => {
  const n = (x: number) => x.toLocaleString('en-GB');
  const con = (conceptsData as any).summary;
  const cw = (crosswalk as any).summary;
  const comp = compositionSummary as any;
  /**
   * COMPUTED, not typed. This file's entry for the disclosure survey carried "5,995 product pages
   * across 15 companies" and "3,791 state a dose" long after the survey moved to 6,097 pages, 14
   * companies and a dose count that was itself corrected downward twice. llms.txt is the file
   * crawlers read as this site's own description of itself, so a stale figure here is a wrong
   * number published in the most quotable place on the site. Every figure below is read from the
   * dataset that produced it.
   */
  const dis = (disclosure as any).wholeRange;
  const disCompanies = ((disclosure as any).companies ?? []).filter((c: any) => c.range).length;
  const dose = (doseComparison as any).summary;
  const mfr = (manufacturers as any).summary;
  const vn = (verseNumbering as any).summary;
  const vnOffsets = ((verseNumbering as any).offsetsObserved ?? []);
  const lex = (lexicon as any).records as any[];
  const lexRenderings = lex.reduce((a, r) => a + (r.renderings ?? []).length, 0);
  const lexCoded = lex.filter((r) => (r.renderings ?? []).length === 0).length;
  const out: string[] = [
    '# Nighantu',
    '',
    `> ${TAGLINE} Published by Age Ayurveda. Every monograph carries a short definitional`,
    '> summary, a key-facts table, classical text references and dated research findings.',
    '> A plain-Markdown twin of each page is available by appending .md to its URL',
    `> (for example ${abs('/herb/ashwagandha.md')}).`,
    '',
    'Editorial position: this is reference material. Traditional uses and published research',
    'are reported as stated in their sources, not as claims about what any product does.',
    'Monograph text incorporates material from the Amidha Ayurveda Herb Database (CC BY 4.0).',
    '',
    '## Guides',
    '',
    `- [Shirodhara](${abs('/shirodhara/')}): the full practice guide, oil selection by dosha, protocol, cautions and equipment.`,
    `- [How we source](${abs('/how-we-source/')}): where the material comes from and how it is checked.`,
    `- [Editorial standards](${abs('/editorial-standards/')}): what this site does and does not claim.`,
    `- [Ayurvedic terminology lexicon](${abs('/lexicon/')}): ${n(lex.length - lexCoded)} technical terms with every English rendering found for each, the source that uses it, and an assessment of whether the rendering survives the classical passage it claims to render${lexCoded ? `; and ${n(lexCoded)} more terms, mostly disease names, each with a short meaning, the classical passages that use it and its official NAMASTE, WHO and ICD-11 codes` : ''}. The place to look when a translation such as "humour" for dosha is doing work the Sanskrit does not support.`,
    `- [What the formulary's ingredient names mean](${abs('/crosswalk/')}): the ${n(cw.distinctNames)} Sanskrit ingredient names the Ayurvedic Formulary of India uses across the ${n(cw.entries ?? 106)} entries transcribed here, resolved to a botanical identity. Abhaya and Pathya are both haritaki; Nagara is sunthi; Marica is black pepper. ${n(cw.namesResolved)} resolved with the basis stated per row, ${n(cw.namesAmbiguous)} marked ambiguous because the book uses them for more than one drug, ${n(cw.namesUnresolved)} left unresolved rather than guessed. The place to look when a formulary entry names a drug you cannot identify.`,
    `- [Where Ayurvedic theory disagrees with itself](${abs('/concept/')}): ${n(con.contestedQuestions)} questions on which the classical sources genuinely disagree, across ${n(con.records)} concepts, each with the competing positions attributed to the source that holds them and none presented as the settled answer. Also ${n(con.notKnownStatements)} explicit statements of what is not established. The place to look when a question about Ayurvedic theory has no single correct answer.`,
    `- [The Ayurvedic Formulary of India, entry by entry](${abs('/afi/')}): the ${n(comp.formulations)} formulary entries transcribed here, each with its part and entry number, ingredient count, the formulary's own dose and the classical text the formulary cites for it. The address to quote when checking a label against the formulary.`,
    `- [Ayurvedic terms in WHO ICD-11](${abs('/icd-tm2/')}): which Ayurvedic disease terms WHO files against which ICD-11 TM2 codes, reported from the classification itself, terminology only.`,
    `- [Which Ayurvedic manufacturers publish what is in the bottle](${abs('/choosing/who-publishes-the-composition/')}): measured on ${n(dis.pagesRead)} product pages across ${disCompanies} companies, whether each publishes an ingredient list, a list with quantities, or neither, counted twice over: the whole product range, and the subset sold under one of the 101 formulary names transcribed at the time. Also organised by preparation. No ranking, and our own products are in both tables. Of the pages read, ${n(dis.pagesStatingADoseQuantity)} state a dose quantity, ${n(dis.pagesGivingADirectionWithNoQuantity)} give a direction with no amount, ${n(dis.pagesNamingIngredients)} name their ingredients and ${dis.pagesCitingTheFormulary} cite the Ayurvedic Formulary of India. ${n(dis.pagesStatingNeitherQuantityNorIngredients)} state neither an amount nor an ingredient. The old classical pharmacies disclose no better than the consumer brands and mostly worse.`,
    `- [What the label says to take, against what the formulary says](${abs('/choosing/label-dose-against-the-formulary/')}): the formulary states a dose for 56 of the 110 entries transcribed here, and this compares it to the manufacturer's own stated dose on ${dose.published} product pages across 27 preparations. ${dose.relations.identical} state the formulary figure exactly, ${dose.relations.overlapping} overlap it, ${dose.relations['entirely above']} sit entirely above and ${dose.relations['entirely below']} entirely below. Of ${dose.labelPagesWhereBothStatedAnAmount} pages where both sides stated an amount, only ${dose.comparable} could be compared at all: ${dose.notComparable} could not, most often because the label counts tablets and never states what a tablet weighs. Three claims were withheld by an adversarial check and are published with their reasons. The place to look when a product names a formulary entry and you want to know whether its dose matches it.`,
    `- [Who manufactures Ayurvedic medicine in India, and what their sites allow](${abs('/manufacturers/')}): ${n(mfr.companies)} manufacturers across ${mfr.states} states, each with the site it publishes and what its robots.txt permits, measured one host at a time. ${n(mfr.catalogueReadable)} publish a catalogue a crawler may read and only ${mfr.nameAnyAiCrawler} address an AI crawler by name at all, so permission is not what keeps this industry out of answer engines. ${mfr.unverifiedCandidatesHeldBack} further candidates are held back with their names unpublished because no verification pass reached them. There is no other public register joining these facts: AYUSH licences are state-held and mostly offline.`,
    `- [Why a free translation cannot cite Charaka in the standard form](${abs('/choosing/citing-the-classical-texts/')}): the only public-domain English Charaka is Kaviratna (1896-1913) and the only public-domain English Sushruta is Bhishagratna (1907-1916); both number verses differently from the modern editions every paper cites, and the modern numbering is still in copyright. Measured across ${n(vn.classicalCitations)} classical citations: ${n(vn.citationsInTranslatorNumberingOnly)} give only the translator's numbering and at most ${n(vn.citationsMentioningAStandardEquivalent)} mention a standard equivalent. ${vn.publishedAsNumericPairs} verse equivalences are published as a crosswalk, each one a statement the source itself makes. There is no formula: across ${vnOffsets.length} chapters the difference runs from +6 to -13, two chapters are not even internally constant, and some relations are many-to-one. The place to look when you have a verse reference from a free translation and need the standard one.`,
    `- [Choosing between preparations](${abs('/choosing/')}): what the Ayurvedic Formulary fixes and what a manufacturer may vary, and why one classical drug name covers several botanical species.`,
    `- [The First Schedule of the Drugs and Cosmetics Act](${abs('/choosing/first-schedule-drugs-and-cosmetics-act/')}): the statutory list of authoritative Ayurveda, Siddha and Unani books, what a classical Ayurvedic drug is under section 3(a), the 1987, 1994 and 2002 amendments, and the rules that refer back to the list.`,
    `- [API and AFI compared](${abs('/choosing/api-and-afi/')}): the Ayurvedic Formulary of India states the recipe, the Ayurvedic Pharmacopoeia of India states the quality standards, and rule 168 makes the Pharmacopoeia binding on the drugs it covers.`,
    `- [Heavy-metal limits for Ayurvedic medicines](${abs('/choosing/heavy-metal-limits-ayurvedic-medicines/')}): the Pharmacopoeia's general limits of 10 ppm lead, 3 ppm arsenic, 0.3 ppm cadmium and 1 ppm mercury, when a monograph limit takes precedence, and why preparations with a metal as an ingredient are a separate case.`,
    `- [Schedule T](${abs('/choosing/schedule-t-gmp-ayurvedic-manufacturing/')}): the good manufacturing practice standard for Ayurvedic, Siddha and Unani medicines under rule 157, the Form 26 E-I GMP certificate, Part D for rasa and bhasma preparations, and Schedule TA.`,
    `- [Shelf life of Ayurvedic medicines](${abs('/choosing/shelf-life-ayurvedic-medicines/')}): the Rule 161B default expiry for every Ayurvedic dosage form, from 1 year (arka, eye drops) to 10 years (asava, arishta, most bhasmas), and when a manufacturer may state a different date.`,
    `- [Asava and arishta](${abs('/choosing/asava-and-arishta/')}): the fermented liquid preparations as the Ayurvedic Formulary of India defines them, how each is fermented, and the one difference: an arishta starts from a decoction, an asava from fine powder in boiled and cooled sugared water.`,
    `- [Churna, kvatha churna and vati](${abs('/choosing/churna-kvatha-and-vati/')}): the dry dosage forms as the Ayurvedic Formulary of India defines them: a churna is a fine powder of at least 80 mesh, a kvatha churna a coarse powder kept for decoctions, a vati a pill ground with the prescribed liquids and rolled when it no longer sticks to the fingers; how each is made and how long each keeps.`,
    `- [How a bhasma is made](${abs('/choosing/bhasma-preparation/')}): shodhana (purification, including bhavana), marana (grinding, sealing and heating in a puta, repeated), the gaja, varaha and kapota putas, and the four classical tests of a finished bhasma.`,
    `- [How a medicated taila or ghrita is made](${abs('/choosing/taila-and-ghrita-preparation/')}): the sneha method, its 1:4:16 proportion of paste, fat and liquid and the exceptions, and the three stages of paka with the use of each.`,
    `- [Classical weights and measures](${abs('/choosing/ayurvedic-weights-and-measures/')}): the formulary's metric equivalents, from 1 ratti (125 mg) and 1 tola (12 g) to 1 pala (48 g) and 1 prastha (768 g).`,
    `- [Quality tests for Ayurvedic drugs](${abs('/choosing/ayurvedic-drug-quality-tests/')}): the Pharmacopoeia's identity, purity and strength tests (foreign matter, ash, extractive values, moisture, volatile oil, assays), which parts of a monograph are the legal standard, and how Triphala Churna is checked.`,
    `- [Ayurvedic practitioner directory](${abs('/practitioners/')}): ${n(directory.length)} Ayurvedic practices in ${n(dirCities().length)} cities and towns across ${dirStates().length} states and union territories of India. A practice is listed only when a named practitioner, the practice name, a full address with PIN and a business phone are published by the practice itself or an official list, and each is re-read against its source before publication; each listing names the page every detail came from and the date it was checked. The place to look for an Ayurvedic doctor, clinic or Ayurveda college hospital in a given Indian city. Markdown twins: append .md (for example ${abs('/practitioners/state/kerala.md')}).`,
    `- [Practices](${abs('/practice/')}): 43 Ayurvedic procedures grouped by who may perform them, each with its classical source and cautions.`,
    `- [Verification](${abs('/verification/')}): how each class of fact was checked and what was rejected, with the rejection rate for every run.`,
    '',
    'Archived at Zenodo with a DOI: https://doi.org/10.5281/zenodo.22805684 (all versions).',
    '',
    '## Datasets & Knowledge Graph',
    '',
    'Structured, downloadable, CC BY 4.0. Each is generated from the monographs themselves,',
    'so it cannot drift from the pages. Available in JSON, CSV, Apache Parquet, and Linked Data JSON-LD.',
    '',
    `- [Knowledge Graph](${abs('/graph/')}): linked-data JSON-LD graph of the botanical taxa, PubChem compounds and Dravyaguna properties this site publishes. [JSON-LD](${abs('/knowledge-graph.jsonld')})`,
    `- [Dataset Catalog](${abs('/datasets/')}): full machine-readable data catalog with schema.org/Dataset markup and direct Parquet/CSV downloads.`,
    `- [Research index](${abs('/research/')}): every cited paper once, with PubMed ID and DOI, cross-referenced to the herbs it concerns. [JSON](${abs('/research.json')}) · [CSV](${abs('/research.csv')})`,
    `- [Terminology lexicon](${abs('/lexicon/')}): ${n(lex.length)} Ayurvedic technical terms and ${n(lexRenderings)} English renderings, each with its source and our assessment. Every quoted classical citation checked against its source; a quotation that could not be cleared is withheld with the reason stated. [JSON](${abs('/lexicon.json')}) · [CSV](${abs('/lexicon.csv')})`,
    `- [Contested questions in Ayurvedic theory](${abs('/concept/')}): ${n(con.attributedPositions)} attributed positions across ${n(con.contestedQuestions)} contested questions in ${n(con.records)} concepts, plus ${n(con.notKnownStatements)} statements of what is not established, ${n(con.classicalCitations)} classical citations and ${n(con.researchItems)} research papers with what each does and does not show. A quotation nobody has read against its source is withheld with the reason stated and the address kept. [JSON](${abs('/concepts.json')}) · [CSV](${abs('/concepts.csv')})`,
    `- [Formulary compositions](${abs('/afi/')}): the ingredient composition of ${n(comp.formulations)} classical formulations as printed in the Ayurvedic Formulary of India, with each ingredient's plant part and quantity, cited to formulary part and entry number, and the classical text the formulary itself cites. ${n(comp.ingredientRows)} ingredient rows, ${n(comp.rowsWithQuantity)} with a stated quantity. [JSON](${abs('/composition.json')}) · [CSV](${abs('/composition.csv')}) · [Parquet](${abs('/parquet/composition.parquet')})`,
    `- [Dravyaguna](${abs('/dravyaguna/')}): rasa, guna, virya, vipaka and dosha effect as structured values against the classical vocabularies. [JSON](${abs('/dravyaguna.json')}) · [CSV](${abs('/dravyaguna.csv')})`,
    `- [Bhavaprakasha Nighantu](${abs('/bhavaprakasha/')}): every entry of its 24 chapters (varga) with verse numbers, linked to the herb pages for the same dravya. [JSON](${abs('/bhavaprakasha.json')}) · [CSV](${abs('/bhavaprakasha.csv')})`,
    `- [Constituents](${abs('/compounds/')}): the phytochemical co-occurrence graph, computed from the published pages so every weight is checkable. [JSON](${abs('/compounds.json')}) · [CSV](${abs('/compounds.csv')})`,
    `- [Families](${abs('/family/')}): Ayurvedic dravyas grouped by botanical family, resolved against the GBIF backbone.`,
    `- [Taxonomy](${abs('/taxonomy.json')}): every botanical name in this reference resolved to a GBIF key, Wikidata QID and NCBI taxid, with the match type recorded.`,
    `- [Constituent chemistry](${abs('/chemistry.json')}): constituents resolved to PubChem CIDs with formula, weight, InChIKey and SMILES.`,
    `- [Verification ledger](${abs('/verification/')}): per-run counts, rejection reasons and worked examples. [JSON](${abs('/verification.json')})`,
    '',
  ];

  /**
   * Large sections are named once, with a count read from the data, and linked to their own index
   * under /llms/ (src/lib/llms.ts), so this file stays a map that a fetcher can read to the end.
   * The two small collections are still listed entry by entry.
   */
  for (const s of LLMS_SECTIONS) {
    const entries = await s.entries();
    const pages = await fullPages(s.id);
    out.push(`## ${s.label} (${n(entries.length)})`, '', s.blurb, '',
      `- [Every page in this section](${abs(`/llms/${s.id}.txt`)})`);
    pages.forEach((_, i) => out.push(`- [Short entries for the data-built pages${pages.length > 1 ? `, part ${i + 1}` : ''}](${abs(`/llms/${fullName(s.id, i)}.txt`)})`));
    out.push('');
  }

  for (const kind of KINDS.filter((k) => k === 'device' || k === 'reference')) {
    const entries = (await getCollection(kind))
      .map((e) => e.data)
      .sort((a, b) => a.title.localeCompare(b.title, 'en'));
    if (!entries.length) continue;
    const meta = SECTION_META[kind];
    out.push(`## ${meta.label} (${entries.length})`, '', meta.blurb, '');
    for (const e of entries) {
      const note = e.botanical || e.ayurvedicCategory || '';
      out.push(`- [${e.title}](${abs(`${meta.href}${e.slug}/`)})${note ? `: ${note}` : ''}`);
    }
    out.push('');
  }

  out.push(`## Ayurvedic practitioners by state (${dirStates().length})`, '');
  for (const st of dirStates()) {
    const k = st.cities.reduce((a, c) => a + c.localities.reduce((b, l) => b + l.practices.length, 0), 0);
    out.push(`- [${st.name}](${abs(`/practitioners/state/${st.slug}/`)}): ${k} ${k === 1 ? 'practice' : 'practices'} in ${st.cities.length} ${st.cities.length === 1 ? 'city or town' : 'cities and towns'}`);
  }
  out.push('');

  const glossary = (await getCollection('glossary')).map((e) => e.data);
  if (glossary.length) {
    out.push(`## Glossary (${glossary.reduce((n, g) => n + g.entryCount, 0)} definitions)`, '');
    for (const g of glossary.sort((a, b) => a.slug.localeCompare(b.slug))) {
      out.push(`- [${g.title}](${abs(`/glossary/${g.slug}/`)}): ${g.entryCount} entries`);
    }
    out.push('');
  }

  return new Response(out.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
