/**
 * Herb pages built from data records (src/data/gen/herbs-gen.json): one record per plant, built
 * from its official identity (an Ayurvedic Pharmacopoeia of India monograph, the Ayurvedic Formulary
 * of India list of plant drugs, or NAMASTE Standard Ayurveda Terminology), its accepted botanical
 * name as World Flora Online gives it, and the classical nighantu verses that describe it. The templates read records only through
 * this module.
 *
 * Plants with no Pharmacopoeia monograph rest instead on the Kaiyadeva Nighantu as edited in 1928, whose
 * editor prints a botanical identification under each entry, and on Kirtikar and Basu's Indian
 * Medicinal Plants (1918), a public-domain reference read for the plant's range, description, parts
 * used and the Sanskrit names it lists (fields kaiEntry and kb*). Such a page says which reference it
 * rests on.
 *
 * A plant may also rest on the public-domain references alone (no Pharmacopoeia monograph and no
 * Kaiyadeva entry): Kirtikar and Basu (1918), and where it names the plant in Sanskrit, Dymock, Warden
 * and Hooper's Pharmacographia Indica (1890 to 1893) (field piEntry). Such a page names in its first
 * sentence the reference that gives the Sanskrit name, and says that matching a classical entry to the
 * species rests on those references.
 *
 * Every printed fact is a row of `facts` naming its source and locator. Pharmacopoeia facts carry the
 * part the monograph covers (leaf, root ...), because the Pharmacopoeia describes each part in a
 * monograph of its own and can give the parts different properties.
 */
import { getCollection } from 'astro:content';
import { assertNoClash, published } from './gen';

export type GenRecord = { id: string; data: any };

export const rowsOf = (rec: GenRecord, field: string): any[] => rec.data.facts.filter((f: any) => f.field === field);
export const valueOf = (rec: GenRecord, field: string): any => rowsOf(rec, field)[0]?.value ?? null;

/** Published herb records, after checking that none takes the URL of a markdown herb page. */
export async function genHerbs(): Promise<GenRecord[]> {
  const md = await getCollection('herb');
  const gen = published(await getCollection('herbGen')) as GenRecord[];
  assertNoClash(md as any, gen as any, 'herb');
  return gen;
}

export interface PartRow {
  part: string; vol: string; title: string; loc: string;
  rasa?: string[]; anurasa?: string[]; guna?: string[]; virya?: string[]; vipaka?: string[]; prabhava?: string[];
  karma?: string[]; formulations?: { name: string; href?: string }[]; notLegible?: number; dose?: string; constituents?: string;
  /** Lines of the printed DOSE entry that the scan text does not give with certainty: counted, never guessed. */
  doseNotShown?: number;
  /** Terms of a property cell that the scan text garbles: counted, never guessed. */
  illegible?: Record<string, number>;
  /** Cautions and processing notes the monograph itself prints, quoted line by line, with where they stand. */
  cautions?: { where: string; lines: string[] }[];
  /** Set on a row for one part inside a monograph that covers several parts and prints values for each (root, stem). */
  sub?: { part: string; of: string };
}

/**
 * One row per Pharmacopoeia monograph (a plant part), in the order the record lists them. A monograph
 * that covers two parts and prints values for each (Kaliyaka, root and stem) gets one more row per
 * part, right after it, from the facts whose locator names that part's values.
 */
export function partRows(rec: GenRecord): PartRow[] {
  const mons: PartRow[] = rowsOf(rec, 'apiMonograph').map((f) => ({ part: f.value.part, vol: f.value.vol, title: f.value.title, loc: f.loc }));
  const subs = new Map<string, PartRow>();
  const at = (f: any): PartRow | undefined => {
    const m = mons.find((r) => r.loc === f.loc);
    if (m) return m;
    const parent = mons.find((r) => f.loc.startsWith(`${r.loc}, `));
    if (!parent || !f.value?.part) return undefined;
    if (!subs.has(f.loc)) {
      subs.set(f.loc, { part: `${f.value.part}, in the ${parent.part} monograph`, vol: parent.vol, title: parent.title, loc: f.loc, sub: { part: f.value.part, of: parent.part } });
    }
    return subs.get(f.loc);
  };
  for (const f of rec.data.facts) {
    if (f.src !== 'api') continue;
    const r = at(f);
    if (!r) continue;
    const v = f.value;
    if (['rasa', 'guna', 'virya', 'vipaka', 'prabhava', 'karma'].includes(f.field)) {
      (r as any)[f.field] = v.terms;
      if (v.illegible) r.illegible = { ...(r.illegible ?? {}), [f.field]: v.illegible };
    }
    if (f.field === 'rasa' && v.anurasa) r.anurasa = v.anurasa;
    if (f.field === 'formulations') { r.formulations = v.names; r.notLegible = v.notLegible; }
    if (f.field === 'dose') { r.dose = v.text; if (v.notShown) r.doseNotShown = v.notShown; }
    if (f.field === 'constituents') r.constituents = v.text;
    if (f.field === 'caution') r.cautions = [...(r.cautions ?? []), { where: v.where, lines: v.lines }];
  }
  return mons.flatMap((m) => [m, ...[...subs.values()].filter((s) => s.loc.startsWith(`${m.loc}, `))]);
}

/** The monograph rows only (no per-part rows inside a monograph): for lists of monographs. */
export const monographRows = (rows: PartRow[]): PartRow[] => rows.filter((r) => !r.sub);

/** A property cell as printed, with a count of the terms the scan text garbles. */
export function propCell(r: PartRow, field: 'rasa' | 'guna' | 'virya' | 'vipaka'): string {
  const xs = (r as any)[field] as string[] | undefined;
  const n = r.illegible?.[field] ?? 0;
  const more = n ? `${n} more ${n === 1 ? 'term' : 'terms'} not legible in the scan text` : '';
  if (xs?.length) return more ? `${xs.join(', ')} (${more})` : xs.join(', ');
  return more ? `${n === 1 ? 'one term' : `${n} terms`}, not legible in the scan text` : 'none in the scan text';
}

/** The monograph's own cautions for a part, as one sentence of quoted lines: printed under the dose: "…" "…". */
export function cautionText(r: PartRow): string {
  return (r.cautions ?? []).map((c) => `The monograph prints, ${c.where}: ${c.lines.map((l) => `\u201C${l}\u201D`).join(' ')}`).join(' ');
}

/** What stands in the dose cell of a part whose monograph prints a caution but whose dose figure is not shown. */
export const NO_DOSE_SHOWN = 'No dose figure is shown here: the scan text does not give it with certainty.';

/** "1 more printed line is not shown: the scan text does not give it with certainty" for a dose row that shows part of the entry, or ''. */
export function doseMore(r: PartRow): string {
  const n = r.dose ? r.doseNotShown ?? 0 : 0;
  return n ? `${n} more printed ${n === 1 ? 'line is not shown: the scan text does not give it' : 'lines are not shown: the scan text does not give them'} with certainty` : '';
}

/** One Formulary list row: "Part I, list of plant drugs used in the formulations, serial 497 (printed as kucila, main name visamusti)". */
export function afiPhrase(v: { part: string; sl: string; printedName?: string | null; mainName?: string }): string {
  const bits = [
    v.printedName ? `printed as ${v.printedName}` : 'entry name not legible in the scan text',
    v.mainName ? `main name ${v.mainName}` : '',
  ].filter(Boolean);
  return `Part ${v.part}, list of plant drugs used in the formulations, serial ${v.sl} (${bits.join(', ')})`;
}

/** "(1 more name is not shown: the scan text does not give it with certainty)" for a synonym row, or ''. */
export function synNotShown(rec: GenRecord): string {
  const n = valueOf(rec, 'sanskritSynonymsNotShown')?.count ?? 0;
  return n ? `${n} more ${n === 1 ? 'name is not shown: the scan text does not give it' : 'names are not shown: the scan text does not give them'} with certainty` : '';
}

/** "leaf (Vol I) and root (Vol III)" */
export function partsPhrase(rows: PartRow[]): string {
  const ps = rows.map((r) => `${r.part} (Vol ${r.vol})`);
  return ps.length <= 1 ? ps.join('') : `${ps.slice(0, -1).join(', ')} and ${ps.at(-1)}`;
}

const lower = (xs: string[] = []) => xs.map((x) => x.toLowerCase());
const and = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** The Kaiyadeva Nighantu entry of a plant resting on the 1928 edition, or null. */
export interface KaiEntry { entry: string; heading: string; printedName: string; page: string; english?: string[]; synVerses?: string; propVerses?: string }
export const kaiEntry = (rec: GenRecord): KaiEntry | null => valueOf(rec, 'kaiEntry');

/**
 * Kirtikar and Basu entry of a plant: volume, page and entry number, with the name as printed. On a page
 * resting on the references alone, `binomial` is the printed name with the genus written out, and
 * `saPrinted` the Sanskrit name the entry prints that matches the page's name.
 */
export interface KbEntry { vol: string; page: string; no: string; printedName: string; binomial?: string; saPrinted?: string }
export const kbEntry = (rec: GenRecord): KbEntry | null => valueOf(rec, 'kbEntry');

/** Pharmacographia Indica entry that gives the plant a Sanskrit name: volume, page, the plant's name and the Sanskrit names as printed. */
export interface PiEntry { vol: string; page: string; printedName: string; binomial: string; sanskrit: string[]; saPrinted: string }
export const piEntry = (rec: GenRecord): PiEntry | null => valueOf(rec, 'piEntry');
/** "Dymock, Warden and Hooper, Pharmacographia Indica (1890 to 1893), Vol I, page 131" */
export const piPhrase = (p: PiEntry): string => `Dymock, Warden and Hooper, Pharmacographia Indica (1890 to 1893), Vol ${p.vol}, page ${p.page}`;

/** A plant resting on the public-domain references alone: a Kirtikar and Basu entry, no Kaiyadeva entry, no Pharmacopoeia monograph. */
export const refOnly = (rec: GenRecord): boolean => !!kbEntry(rec) && !kaiEntry(rec) && rowsOf(rec, 'apiMonograph').length === 0;

const plain = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');

/** "Kaiyadeva Nighantu, Osadhivarga, entry 13 (1928 edition, page 15)" */
export const kaiPhrase = (k: KaiEntry): string => `Kaiyadeva Nighaṇṭu, Oṣadhivarga, entry ${k.entry} (edition of 1928, page ${k.page})`;
/** "Kirtikar and Basu, Indian Medicinal Plants (1918), Vol I, page 229, entry 204" */
export const kbPhrase = (k: KbEntry): string => `Kirtikar and Basu, Indian Medicinal Plants (1918), Vol ${k.vol}, page ${k.page}, entry ${k.no}`;

/** Label for the numbering a classical locator follows. */
export function numberingLabel(n: string): string {
  if (n === 'DCS') return 'Digital Corpus of Sanskrit numbering';
  if (n === 'kai-1928') return 'numbering of the 1928 Lahore edition';
  return 'e-Nighantu numbering';
}

/** One-paragraph description used for the opener, the meta description and the twins. */
export function herbAnswer(rec: GenRecord): string {
  const d = rec.data;
  const acc = valueOf(rec, 'acceptedName');
  const rows = partRows(rec);
  const kai = kaiEntry(rec);
  const kb = kbEntry(rec);
  const sa = d.names?.sa && d.names.sa !== d.title ? ` (Sanskrit ${d.names.sa})` : '';
  // A Kaiyadeva page whose Sanskrit name a live page also uses for another plant (links.see) names the
  // 1928 editor in its first sentence, so the identity is never stated in the site's own voice.
  const attributed = !!kai && (d.links?.see?.length ?? 0) > 0;
  const printed = kai ? kai.printedName.replace(/\.$/, '') : '';
  if (refOnly(rec) && kb) {
    const pi = piEntry(rec);
    const first = kb.saPrinted
      ? { who: "Kirtikar and Basu's Indian Medicinal Plants (1918)", as: kb.saPrinted, bin: kb.binomial ?? acc.name }
      : { who: 'Pharmacographia Indica (1890 to 1893)', as: pi!.saPrinted, bin: pi!.binomial };
    const printedAs = plain(first.as) === plain(d.names?.sa ?? d.title) ? '' : `, printed there as ${first.as},`;
    const where = first.bin === acc.name ? `, accepted in World Flora Online as ${acc.withAuthor}` : `, which World Flora Online now places under ${acc.withAuthor}`;
    let r = `In ${first.who}, ${d.title}${sa}${printedAs} is a Sanskrit name of ${first.bin}${where}${acc.family ? `, of the family ${acc.family}` : ''}.`;
    if (kb.saPrinted && pi) {
      r += ` Pharmacographia Indica (1890 to 1893) gives ${plain(pi.saPrinted) === plain(first.as) ? 'the same name' : `the name ${pi.saPrinted}`} for ${pi.binomial === first.bin ? 'the same plant' : pi.binomial}.`;
    }
    if (!kb.saPrinted) r += ` Kirtikar and Basu's Indian Medicinal Plants (1918) describes the plant in Vol ${kb.vol}, page ${kb.page}.`;
    const several = !!pi || !kb.saPrinted;
    r += ` This page rests on ${several ? 'these references' : 'this reference'}.`;
    const rl = rowsOf(rec, 'locator');
    if (rl.length) {
      const texts = [...new Set(rl.map((l) => l.value.text))];
      r += ` The ${and(texts)} ${texts.length > 1 ? 'have' : 'has'} verses under this name; matching them to the species rests on the ${several ? 'references' : 'reference'} above.`;
    }
    return r;
  }
  let s = attributed
    ? `${d.title}${sa} is identified by the 1928 editor of the Kaiyadeva Nighaṇṭu as ${printed === acc.name ? acc.withAuthor : `${printed}, which World Flora Online accepts as ${acc.withAuthor}`}${acc.family ? `, of the family ${acc.family}` : ''}.`
    : `${d.title}${sa} is the plant ${acc.withAuthor}${acc.family ? `, of the family ${acc.family}` : ''}.`;
  if (rows.length) {
    s += ` The Ayurvedic Pharmacopoeia of India describes its ${partsPhrase(monographRows(rows))}`;
    s += acc.printedAs ? `, under the name ${acc.printedAs}.` : '.';
    const r = rows.find((x) => x.rasa && x.virya && x.vipaka);
    if (r) {
      s += ` For the ${r.sub?.part ?? r.part} it gives ${and(lower(r.rasa))} rasa, ${and(lower(r.virya))} virya and ${and(lower(r.vipaka))} vipaka.`;
    }
  }
  if (kai) {
    s += ` This page rests on two references: entry ${kai.entry} of the Kaiyadeva Nighaṇṭu${attributed ? '' : `, whose editor of 1928 identifies the plant as ${kai.printedName}`}, and ${kb ? `Kirtikar and Basu's Indian Medicinal Plants (1918, Vol ${kb.vol}, page ${kb.page})` : 'the references listed below'}.`;
  }
  const locs = rowsOf(rec, 'locator');
  if (locs.length) {
    const texts = [...new Set(locs.map((l) => l.value.text))];
    s += ` It is named in the ${and(texts)}.`;
  }
  return s;
}
