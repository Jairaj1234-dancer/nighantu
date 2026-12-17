/**
 * Published opening hours, read into schema.org OpeningHoursSpecification ONLY when the text the
 * practice published says it unambiguously.
 *
 * The page always shows the hours exactly as published. This reader exists for the structured data,
 * which wants days and 24-hour times, and it refuses rather than guesses: a string with no days
 * ("9 am to 2 pm"), separate consultation and pharmacy hours, an aside in brackets, a note that two
 * pages of the practice disagree, or any word it does not recognise gives null, and the structured
 * data then carries no hours at all. A time range with no days is accepted only when the same text
 * names the day it is closed ("10 am to 7 pm, Thursday closed"), because then the week is stated.
 */
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY = '(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?';
const dayIndex = (w: string) => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(w.slice(0, 3));
const TIME = '(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)';
const RANGE = `${TIME}\\s*(?:to|-)\\s*${TIME}`;

export interface OpeningSpec { '@type': 'OpeningHoursSpecification'; dayOfWeek: string[]; opens: string; closes: string }

function hhmm(h: string, m: string | undefined, ap: string): string | null {
  let n = Number(h);
  const mm = Number(m ?? '0');
  if (n < 1 || n > 12 || mm > 59) return null;
  if (ap === 'pm' && n !== 12) n += 12;
  if (ap === 'am' && n === 12) n = 0;
  return `${String(n).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** "monday to saturday", "mon-sat", "7 days a week", "monday, tuesday and thursday" -> day indexes, or null. */
function days(spec: string): number[] | null {
  const s = spec.trim().replace(/[,:]$/, '').trim();
  if (/^(open )?(7 days a week|all days|every day|daily|all 7 days)$/.test(s)) return [0, 1, 2, 3, 4, 5, 6];
  let m = new RegExp(`^(${DAY})\\s*(?:to|-)\\s*(${DAY})$`).exec(s);
  if (m) {
    const a = dayIndex(m[1]); const b = dayIndex(m[2]);
    if (a < 0 || b < 0 || b < a) return null;
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }
  const parts = s.split(/\s*,\s*|\s+and\s+/).filter(Boolean);
  if (parts.length && parts.every((p) => new RegExp(`^${DAY}$`).test(p))) {
    const out = parts.map(dayIndex);
    return new Set(out).size === out.length ? out : null;
  }
  return null;
}

/** "10:00 am to 1:00 pm and 5 pm to 8 pm" -> ranges, or null if anything is left over. */
function ranges(text: string): [string, string][] | null {
  const parts = text.trim().split(/\s*(?:,|and|&)\s*/).filter(Boolean);
  if (!parts.length) return null;
  const out: [string, string][] = [];
  for (const p of parts) {
    const m = new RegExp(`^${RANGE}$`).exec(p);
    if (!m) return null;
    const o = hhmm(m[1], m[2], m[3]); const c = hhmm(m[4], m[5], m[6]);
    if (!o || !c || c <= o) return null;
    out.push([o, c]);
  }
  for (let i = 1; i < out.length; i++) if (out[i][0] < out[i - 1][1]) return null;
  return out;
}

export function openingSpecOf(raw?: string | null): OpeningSpec[] | null {
  if (!raw) return null;
  let s = raw.toLowerCase().trim()
    .replace(/(\d)\.(\d{2})/g, '$1:$2')
    .replace(/\b(a\.m\.?|am)\b/g, 'am').replace(/\b(p\.m\.?|pm)\b/g, 'pm')
    .replace(/(\d)(am|pm)\b/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .replace(/\.$/, '');
  // A bracket is allowed only around a closed day: "(monday closed)".
  s = s.replace(new RegExp(`\\((closed on ${DAY}|${DAY} closed)\\)`, 'g'), '; $1');
  if (/[()]/.test(s)) return null;
  const clauses = s.split(/\s*;\s*/).flatMap((c) => {
    // "10 am to 7 pm, thursday closed" -> two clauses; a comma inside a day list stays.
    const m = new RegExp(`^(.*\\d\\s*(?:am|pm))\\s*,\\s*((?:closed (?:on )?${DAY})|(?:${DAY} (?:closed|holiday)))$`).exec(c);
    return m ? [m[1], m[2]] : [c];
  }).filter(Boolean);

  const closed = new Set<number>();
  const open: { days: number[] | null; ranges: [string, string][] }[] = [];
  for (const c of clauses) {
    let m = new RegExp(`^(?:closed (?:on )?(${DAY})|(${DAY}) (?:closed|holiday))$`).exec(c);
    if (m) { closed.add(dayIndex(m[1] ?? m[2])); continue; }
    const t = c.search(/\d{1,2}(?::\d{2})?\s*(am|pm)/);
    if (t < 0) return null;
    const head = c.slice(0, t).replace(/^open\s*/, '').trim();
    const r = ranges(c.slice(t));
    if (!r) return null;
    if (!head) { open.push({ days: null, ranges: r }); continue; }
    const d = days(head);
    if (!d) return null;
    open.push({ days: d, ranges: r });
  }
  if (!open.length) return null;
  // A range with no days needs a stated closed day, and must be the only open clause.
  if (open.some((o) => !o.days)) {
    if (open.length !== 1 || !closed.size) return null;
    open[0].days = [0, 1, 2, 3, 4, 5, 6];
  }
  const seen = new Set<number>();
  for (const o of open) for (const d of o.days!) { if (seen.has(d)) return null; seen.add(d); }
  const out: OpeningSpec[] = [];
  for (const o of open) {
    const ds = o.days!.filter((d) => !closed.has(d));
    if (!ds.length) return null;
    for (const [opens, closes] of o.ranges) out.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: ds.map((d) => DAYS[d]), opens, closes });
  }
  return out;
}
