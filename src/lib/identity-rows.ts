/**
 * Pharmacopoeial identity rows shared by the HTML page, the .md twin, the .jsonld twin and
 * llms-full.txt, so the four cannot drift apart.
 *
 * Three sources, all structured data:
 *  - src/data/identity.json `api`, `apiAlso` and `textsDiffer` (scripts/apply-identity.mjs and
 *    scripts/apply-api-anchors.mjs);
 *  - src/data/who-monographs.json (scripts/apply-who-monographs.mjs).
 *
 * WHY THE FREE-TEXT `whoStatus` IS NOT SHOWN ON HERB PAGES. It was written per page with no
 * source and was wrong in both directions: Haritaki, Tulsi and Gokshura said no WHO monograph
 * exists when WHO publishes one on each, and several pages credited WHO with monographs that are
 * not in the series. On herb pages the WHO row is now built only from the WHO cumulative index,
 * and the Pharmacopoeia row only from a monograph found in the Pharmacopoeia text. Other kinds keep
 * `whoStatus` until they get the same treatment.
 */
import identity from '../data/identity.json';
import who from '../data/who-monographs.json';

const API = 'Ayurvedic Pharmacopoeia of India';
const WHO = 'WHO monographs on selected medicinal plants';

export function identityRecord(kind?: string, slug?: string): any {
  return kind === 'herb' && slug ? (identity as any).records?.[slug] ?? null : null;
}

/** "Ayurvedic Pharmacopoeia of India, Part I, Vol. I: GOKSURA (Root); Vol. VI: GOKSURA (Whole Plant)" */
export function apiCitation(ident: any, botanical?: string): string {
  if (!ident?.api || !botanical) return '';
  const rest = (ident.apiAlso ?? []).map((a: any) => `Vol. ${a.volume}: ${a.heading}`);
  return [`${API}, Part I, Vol. ${ident.api.volume}: ${ident.api.heading}`, ...rest].join('; ');
}

/** Each disagreeing source, then the identity this entry follows. */
export function textsDiffer(ident: any, botanical?: string): string {
  const list = ident?.textsDiffer ?? [];
  if (!list.length) return '';
  const said = list.map((t: any) => `${t.source}${t.locator ? `, ${t.locator}` : ''}: ${t.binomial}`);
  const ours = botanical ? ` This entry follows ${botanical.replace(/\s*\(.*$/, '').replace(/\.+$/, '')}.` : '';
  return `${said.join('. ')}.${ours}`;
}

export function whoMonographs(kind?: string, slug?: string): any[] {
  const r = slug ? (who as any).records?.[slug] : null;
  return r && r.kind === kind ? r.monographs ?? [] : [];
}

/** "Fructus Chebulae, WHO monographs on selected medicinal plants, Vol. 4 (2009), p. 71" */
export function whoCitation(kind?: string, slug?: string): string {
  return whoMonographs(kind, slug).map((m: any) =>
    `${m.name}, ${WHO}, Vol. ${m.volume} (${m.year}), p. ${m.page}${m.basis === 'same-plant' ? ` (covers the plant's ${m.part})` : ''}`,
  ).join('; ');
}

/** The rows, in display order. `whoStatus` survives only on kinds this pass has not replaced. */
export function identityRows(kind?: string, slug?: string, botanical?: string, whoStatus?: string): [string, string][] {
  const ident = identityRecord(kind, slug);
  return ([
    ['Identity source', apiCitation(ident, botanical)],
    ['The texts differ', textsDiffer(ident, botanical)],
    ['WHO monograph', whoCitation(kind, slug)],
    ['Pharmacopoeia status', kind === 'herb' ? '' : whoStatus ?? ''],
  ] as [string, string][]).filter(([, v]) => v && v.trim().length > 0);
}
