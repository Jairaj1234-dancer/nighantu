/**
 * Official terminology codes for a lexicon term (src/data/codes-crosswalk.json): the code and the
 * term as its publisher writes it, never a definition. See that file's "about" for what "exact"
 * and "related" mean.
 */
import data from '../data/codes-crosswalk.json';
import { codeIdentifier } from './codes';

export type CodeRow = { system: 'WHO-IST' | 'NAMASTE' | 'ICD-11-TM2'; code: string; term?: string; english?: string; relation: 'exact' | 'related'; url?: string; via?: string };
export const CODE_SYSTEMS = (data as any).systems as Record<string, { label: string; release: string; url: string; licence?: string }>;

export const codesFor = (slug: string): CodeRow[] => ((data as any).terms?.[slug] ?? []) as CodeRow[];

/** schema.org identifiers for the codes the publisher files this exact term under. */
export const codeIdentifiers = (slug: string) => codesFor(slug).filter((r) => r.relation === 'exact').map((r) => codeIdentifier(r.system, r.code));
