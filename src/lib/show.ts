/**
 * The one place that decides whether a value is worth printing.
 *
 * Data-built pages fill tables from records, and a record with a blank, a dash or "unknown" in a
 * field would otherwise render a row with an empty cell, which reads as a defect and says nothing.
 * Templates pass every optional value through show(): null means leave the row out.
 */
const EMPTY = new Set(['', 'n/a', 'na', 'unknown', '-', 'none', 'null', 'undefined']);

export function show<T>(v: T): T | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return EMPTY.has(v.trim().toLowerCase()) ? null : v;
  if (Array.isArray(v)) {
    const kept = v.filter((x) => show(x) !== null);
    return (kept.length ? kept : null) as T | null;
  }
  return v;
}

/** True when show() would print the value. */
export const has = (v: unknown): boolean => show(v) !== null;
