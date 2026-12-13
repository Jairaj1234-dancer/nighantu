/**
 * Official terminology codes for a lexicon term (src/data/codes-crosswalk.json): the code and the
 * term as its publisher writes it, never a definition. See that file's "about" for what "exact"
 * and "related" mean.
 */
import data from '../data/codes-crosswalk.json';
import { codeIdentifier } from './codes';

export type CodeRow = { system: 'WHO-IST' | 'NAMASTE' | 'ICD-11-TM2'; code: string; term?: string; english?: string; relation: 'exact' | 'related'; url?: string; via?: string; export?: 'NAMC' | 'SAT'; iastFrom?: 'SAT' };
export const CODE_SYSTEMS = (data as any).systems as Record<string, { label: string; release: string; url: string; licence?: string }>;

export const codesFor = (slug: string): CodeRow[] => ((data as any).terms?.[slug] ?? []) as CodeRow[];

/** schema.org identifiers for the codes the publisher files this exact term under. */
export const codeIdentifiers = (slug: string) => codesFor(slug).filter((r) => r.relation === 'exact').map((r) => codeIdentifier(r.system, r.code));

/**
 * Which NAMASTE export a page's NAMASTE rows were read from, as one sentence for the source line, or
 * '' when the rows do not say. Morbidity codes come from the National Ayurveda Morbidity Codes
 * export and SAT codes from the Standard Ayurveda Terminology export.
 */
export const namasteExportNote = (rows: CodeRow[]): string => {
  const n = rows.filter((r) => r.system === 'NAMASTE');
  const parts: string[] = [];
  if (n.some((r) => r.export === 'NAMC')) parts.push("morbidity codes and their English labels as given in the portal's National Ayurveda Morbidity Codes export");
  if (n.some((r) => r.export === 'SAT')) parts.push("SAT codes as given in its Standard Ayurveda Terminology export");
  if (!parts.length) return '';
  const iast = n.some((r) => r.iastFrom === 'SAT')
    ? '; where the morbidity export gives a term only in its keyboard spelling, the IAST shown is the one the terminology export gives'
    : '';
  return `NAMASTE ${parts.join(', ')}${iast}.`;
};
