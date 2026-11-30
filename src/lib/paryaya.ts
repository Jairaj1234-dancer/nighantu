/**
 * Read-side helpers for src/data/paryaya.json, shared by the Paryaya component and the Markdown
 * twin so the two cannot disagree.
 *
 * A name with two or more witnesses is an agreed name. A name with one witness can only come
 * from a single-witness list (scripts/paryaya.mjs publishes nothing else with one witness), and
 * every such name on a page shares that one text, so the list is labelled with it.
 */
import paryaya from '../data/paryaya.json';

export interface Witness { text: string; varga: string; verse: string; numbering?: string }
export interface Paryaya { name: string; plain: string; witnesses: Witness[] }

const data = paryaya as any;

export const PARYAYA_ATTRIBUTION: string = data.attribution?.text ?? '';
export const PARYAYA_SOURCE_URL: string = data.attribution?.url ?? '';
export const PARYAYA_LICENCE_URL: string = data.attribution?.licence ?? '';

export function paryayaFor(slug: string): Paryaya[] {
  return (data.pages?.[slug] ?? []) as Paryaya[];
}

const API = 'Ayurvedic Pharmacopoeia of India';
const SHORT: Record<string, string> = { [API]: 'API' };

/** "Raja Nighantu 13", or "API" for the Pharmacopoeia, which has no verse. */
export function cite(w: Witness): string {
  if (w.text === API) return SHORT[API];
  return `${w.text} ${w.verse}${w.numbering ? '†' : ''}`;
}

/** Each text once, with the chapter its verses come from: "Raja Nighantu, Guḍūcyādi varga". */
export function legend(list: Paryaya[]): string[] {
  const seen = new Map<string, Set<string>>();
  for (const n of list) for (const w of n.witnesses) {
    if (w.text === API) continue;
    if (!seen.has(w.text)) seen.set(w.text, new Set());
    if (w.varga) seen.get(w.text)!.add(w.varga);
  }
  const out = [...seen.entries()].map(([t, v]) => `${t}, ${[...v].join(' and ')}`);
  if (list.some((n) => n.witnesses.some((w) => w.text === API))) out.push('API: Ayurvedic Pharmacopoeia of India, Sanskrit synonyms');
  return out;
}

/** IAST name for display, capitalised as a name is in English prose: "Guḍūcī". */
export const display = (name: string) => name.charAt(0).toLocaleUpperCase() + name.slice(1);

const join = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const verses = (ws: Witness[]) => {
  const v = [...new Set(ws.map((w) => Number(w.verse)))].filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
  return v.length === 1 ? `verse ${v[0]}` : `verses ${v[0]}-${v[v.length - 1]}`;
};

/** The note under the table: which chapter each text's verses come from, numbering, licence. */
export function noteText(v: ParyayaView): string {
  const numbering = `Verse numbers follow the Digital Corpus of Sanskrit and may differ from printed editions${v.hasEditionNumbering ? '; those marked \u2020 follow the e-Nighantu edition of the Bhavaprakasha Nighantu' : ''}.`;
  return `${v.legend.join('. ')}. ${numbering}`;
}

export interface ParyayaView {
  agreed: Paryaya[];
  single: Paryaya[];
  singleSource: string;
  lead: string;
  legend: string[];
  hasEditionNumbering: boolean;
}

/**
 * The opening sentence states the answer in full. Names are given in IAST with the plain form after
 * each, because readers search in the plain form and the texts print the IAST one.
 */
export function paryayaView(slug: string, title: string): ParyayaView | null {
  const all = paryayaFor(slug);
  if (!all.length) return null;
  const agreed = all.filter((n) => n.witnesses.length >= 2);
  const single = all.filter((n) => n.witnesses.length === 1);
  const own = single[0]?.witnesses[0];
  const singleWs = all.map((n) => n.witnesses.find((w) => own && w.text === own.text)).filter(Boolean) as Witness[];
  const singleSource = own ? `${own.text}, ${own.varga}, ${verses(singleWs)}` : '';

  const label = (n: Paryaya) => (n.plain && n.plain.toLowerCase() !== n.name.toLowerCase() ? `${display(n.name)} (${n.plain})` : display(n.name));
  let lead = '';
  if (!single.length) {
    const texts = new Set(agreed.flatMap((n) => n.witnesses.map((w) => w.text)));
    lead = `${title}'s Sanskrit synonyms (paryaya) given by at least two of ${texts.size === 2 ? 'the two' : `these ${texts.size}`} sources are ${join(agreed.slice(0, 12).map(label))}${agreed.length > 12 ? `, among ${agreed.length} in all` : ''}.`;
  } else {
    lead = `${singleSource}, gives these Sanskrit names for ${title}: ${join(all.slice(0, 12).map(label))}${all.length > 12 ? ', and the others in the table' : ''}.`;
    const both = all.filter((n) => n.witnesses.length >= 2);
    if (both.length) lead += ` ${join(both.map((n) => display(n.name)))} ${both.length === 1 ? 'is' : 'are'} also given by a second source.`;
  }
  return {
    agreed, single, singleSource, lead, legend: legend(all),
    hasEditionNumbering: all.some((n) => n.witnesses.some((w) => w.numbering)),
  };
}

/**
 * Names safe to state as alternateName in structured data: agreed by two or more sources AND not
 * given for any other drug in this file. Many paryaya are shared (amrta is guduchi, haritaki and
 * amalaki), and alternateName says "this same thing", so a shared name stays in the table only.
 * Pages for one drug under two titles (manjishtha, manjistha) share a headword and count as one.
 */
let owners: Map<string, Set<string>> | null = null;
export function alternateNames(slug: string): string[] {
  if (!owners) {
    owners = new Map();
    for (const [s, list] of Object.entries((data.pages ?? {}) as Record<string, Paryaya[]>)) {
      const head = list[0]?.name ?? s;
      for (const n of list) {
        const k = n.plain.toLowerCase();
        if (!owners.has(k)) owners.set(k, new Set());
        owners.get(k)!.add(head);
      }
    }
  }
  return paryayaFor(slug).filter((n) => n.witnesses.length >= 2 && (owners!.get(n.plain.toLowerCase())?.size ?? 0) === 1).map((n) => n.plain);
}

/** For Key facts and the frontmatter: the headword and up to three agreed synonyms, plain form. */
export function sanskritLine(slug: string): string {
  const agreed = paryayaFor(slug).filter((n) => n.witnesses.length >= 2);
  return agreed.slice(0, 4).map((n) => n.plain).join(', ');
}
