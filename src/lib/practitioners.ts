/**
 * The practitioner directory: one record per practice location, read from src/data/practitioners.json.
 *
 * WHAT IS ADMITTED. A practice is listed only when four things are published for it by the practice
 * itself or by an official list: a named Ayurvedic practitioner, the practice's name, a full address
 * and a business telephone number. Each of the four carries the URL it was read from and the date it
 * was checked, and the page shows both. Nothing is taken from map or review platforms; their pages are
 * linked, never copied.
 *
 * WHAT A LISTING IS NOT. It is not an endorsement, a rating or a referral. The directory records who
 * practises where and how to reach them, so that a reader can check for themselves.
 */
import data from '../data/practitioners.json';

export interface Practitioner { name: string; qualification?: string | null; registration?: { number: string; source: string } | null }
export interface Practice {
  id: string;
  practiceName: string;
  practitioners: Practitioner[];
  address: { line: string; locality: string; city: string; pin: string; state?: string };
  phone: string[];
  website?: string | null;
  email?: string | null;
  hours?: string | null;
  services?: string[];
  sources: Record<string, string>;
  testimonials?: { excerpt: string; attribution: string; url: string }[];
  reviewLinks?: { platform: string; url: string }[];
  checkedOn: string;
  geo?: { lat: number; lon: number } | null;
}

export const slug = (s: string) => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const practices: Practice[] = ((data as any).practices ?? []) as Practice[];
export const updatedAt: string = (data as any).updatedAt ?? '';

/** City names shared by towns in more than one state (Bilaspur, for one); those carry the state. */
const SHARED_CITY = (() => {
  const states = new Map<string, Set<string>>();
  for (const p of practices) {
    const c = slug(p.address.city);
    if (!states.has(c)) states.set(c, new Set());
    if (p.address.state) states.get(c)!.add(p.address.state);
  }
  return new Set([...states].filter(([, s]) => s.size > 1).map(([c]) => c));
})();
const shared = (p: Practice) => SHARED_CITY.has(slug(p.address.city)) && !!p.address.state;

export const cityOf = (p: Practice) => (shared(p) ? slug(`${p.address.city} ${p.address.state}`) : slug(p.address.city));
export const cityNameOf = (p: Practice) => (shared(p) ? `${p.address.city} (${p.address.state})` : p.address.city);
export const localityOf = (p: Practice) => slug(p.address.locality);
export const urlOf = (p: Practice) => `/practitioners/${cityOf(p)}/${localityOf(p)}/${p.id}/`;

/** Cities, each with its localities, every list sorted by name. */
export function cities() {
  const byCity = new Map<string, { slug: string; name: string; localities: Map<string, { slug: string; name: string; practices: Practice[] }> }>();
  for (const p of practices) {
    const c = cityOf(p);
    if (!byCity.has(c)) byCity.set(c, { slug: c, name: cityNameOf(p), localities: new Map() });
    const city = byCity.get(c)!;
    const l = localityOf(p);
    if (!city.localities.has(l)) city.localities.set(l, { slug: l, name: p.address.locality, practices: [] });
    city.localities.get(l)!.practices.push(p);
  }
  return [...byCity.values()]
    .map((c) => ({
      ...c,
      localities: [...c.localities.values()]
        .map((l) => ({ ...l, practices: l.practices.sort((a, b) => a.practiceName.localeCompare(b.practiceName)) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const telHref = (t: string) => `tel:${t.replace(/[^\d+]/g, '')}`;

/** The state for structured data. A record may carry its own; otherwise it follows the city. */
const CITY_STATE: Record<string, string> = {
  mumbai: 'Maharashtra', thane: 'Maharashtra', 'navi-mumbai': 'Maharashtra', panvel: 'Maharashtra',
  kalyan: 'Maharashtra', dombivli: 'Maharashtra', 'mira-bhayandar': 'Maharashtra', pune: 'Maharashtra',
  delhi: 'Delhi', 'new-delhi': 'Delhi', gurugram: 'Haryana', noida: 'Uttar Pradesh', bengaluru: 'Karnataka',
  hyderabad: 'Telangana', chennai: 'Tamil Nadu', kolkata: 'West Bengal', ahmedabad: 'Gujarat',
  'pimpri-chinchwad': 'Maharashtra', 'greater-noida': 'Uttar Pradesh', ghaziabad: 'Uttar Pradesh',
  faridabad: 'Haryana', secunderabad: 'Telangana', gandhinagar: 'Gujarat', howrah: 'West Bengal',
  kochi: 'Kerala', aluva: 'Kerala', tripunithura: 'Kerala', thiruvananthapuram: 'Kerala', thrissur: 'Kerala', nattika: 'Kerala',
  kozhikode: 'Kerala', mukkam: 'Kerala', jaipur: 'Rajasthan', 'rampura-dabri': 'Rajasthan',
  mysuru: 'Karnataka', kergalli: 'Karnataka', mosambayanhalli: 'Karnataka', udupi: 'Karnataka', manipal: 'Karnataka', koteshwara: 'Karnataka', mangaluru: 'Karnataka', moodbidri: 'Karnataka', puttur: 'Karnataka', narimogru: 'Karnataka',
  nagpur: 'Maharashtra', nashik: 'Maharashtra', besa: 'Maharashtra', butibori: 'Maharashtra', wanadongri: 'Maharashtra', chandwad: 'Maharashtra', dhamangaon: 'Maharashtra', manmad: 'Maharashtra',
  goa: 'Goa', assagao: 'Goa', mandrem: 'Goa', panaji: 'Goa', mapusa: 'Goa', dhargal: 'Goa', valpoi: 'Goa', shiroda: 'Goa', colva: 'Goa', margao: 'Goa', ponda: 'Goa', varca: 'Goa', benaulim: 'Goa', chicalim: 'Goa', curchorem: 'Goa', balli: 'Goa', chinchinim: 'Goa', curtorim: 'Goa', dharbandora: 'Goa',
  rishikesh: 'Uttarakhand', haridwar: 'Uttarakhand', dehradun: 'Uttarakhand', doiwala: 'Uttarakhand', selaqui: 'Uttarakhand', manduwala: 'Uttarakhand', kunaw: 'Uttarakhand', guruvayur: 'Kerala', irinjalakuda: 'Kerala', chalakudy: 'Kerala', kodungallur: 'Kerala',
  kunnamkulam: 'Kerala', neyyattinkara: 'Kerala', feroke: 'Kerala', koyilandy: 'Kerala',
  kalaburagi: 'Karnataka', bidar: 'Karnataka',
};
export const stateOf = (p: Practice) => (p.address as any).state ?? CITY_STATE[cityOf(p)] ?? '';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : iso;
};
export const placeOf = (p: Practice) => [p.address.locality, p.address.city, stateOf(p)].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');

/**
 * The one sentence a reader should be able to lift from a listing whole: who
 * practises where, with what qualification, at what address and number, and on whose say-so. The
 * page's lead, its MedicalClinic description and its Markdown twin all use this, so they cannot drift.
 */
export function summaryOf(p: Practice) {
  const who = p.practitioners.map((d) => (d.qualification ? `${d.name} (${d.qualification})` : d.name)).join(', ');
  const services = (p.services ?? []).slice(0, 6);
  return [
    `${p.practiceName} is an Ayurvedic practice in ${[placeOf(p), p.address.pin].filter(Boolean).join(' ')}.`,
    p.practitioners.length ? `${p.practitioners.length === 1 ? 'Practitioner' : 'Practitioners'}: ${who}.` : '',
    `Address: ${p.address.line}, ${p.address.locality}, ${[p.address.city, p.address.pin].filter(Boolean).join(' ')}. Phone: ${p.phone.join(', ')}.`,
    services.length ? `Services it lists: ${services.join(', ')}.` : '',
    `Details as published by the practice${p.website ? '' : ' or an official list'}, checked ${longDate(p.checkedOn)}.`,
  ].filter(Boolean).join(' ');
}

/** Where a listing's Markdown twin lives: the page path without its trailing slash, plus .md. */
export const mdOf = (path: string) => `${path.replace(/\/$/, '')}.md`;

/** States, each with its cities, for the state hubs. A city's state is the one its records carry. */
export function states() {
  const byState = new Map<string, { slug: string; name: string; cities: ReturnType<typeof cities> }>();
  for (const c of cities()) {
    const s = stateOf(c.localities[0].practices[0]);
    if (!s) continue;
    const k = slug(s);
    if (!byState.has(k)) byState.set(k, { slug: k, name: s, cities: [] });
    byState.get(k)!.cities.push(c);
  }
  return [...byState.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * THE CONTACT DETAILS A READER COMES FOR, stated once here so the page, its title, its description,
 * its structured data and its Markdown twin all name the same fields. Each helper reads only what the
 * record holds: a field the record does not have is left out, never filled in or estimated.
 */

/**
 * The schema.org type, read from the practice's own name. "Hospital" in the name makes it a Hospital,
 * "College" (or Mahavidyalaya, Vidyapeeth, University) a CollegeOrUniversity, and a teaching hospital
 * that names both is both. A college the address merely stands near ("Near WIT College") is not one.
 */
export function schemaTypeOf(p: Practice): string | string[] {
  const n = p.practiceName.replace(/\b(near|opp\.?|opposite|behind|beside)\b[^,)]*/gi, '');
  const college = /\b(college|mahavidyalaya|vidyapeeth|vidyapith|university|vishwavidyalaya)\b/i.test(n);
  const hospital = /\b(hospitals?|rugnalaya|arogyashala)\b/i.test(n);
  if (college && hospital) return ['Hospital', 'CollegeOrUniversity'];
  if (college) return 'CollegeOrUniversity';
  if (hospital) return 'Hospital';
  return 'MedicalClinic';
}

/** One line for the address as held, for the page and for a map search. */
export function addressOf(p: Practice) {
  const said = new Set(p.address.line.split(',').map((x) => x.trim().toLowerCase()));
  const place = [p.address.locality, p.address.city, stateOf(p)].filter((x, i, a) => x && a.indexOf(x) === i && (i > 0 || !said.has(x.toLowerCase())));
  return `${[p.address.line, ...place].join(', ')}${p.address.pin ? ` ${p.address.pin}` : ''}`;
}

/**
 * A map search for the held name and address. It links out and copies nothing back: the place the map
 * shows is the map's own reading of the address, which is why the link says what it searches for.
 */
export const mapHrefOf = (p: Practice) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.practiceName}, ${addressOf(p)}`)}`;

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** The sites the four admitted fields were read from, most used first. */
export function sourceHostsOf(p: Practice): string[] {
  const n = new Map<string, number>();
  for (const k of ['practiceName', 'practitioners', 'address', 'phone']) {
    const h = p.sources?.[k] ? hostOf(p.sources[k]) : '';
    if (h) n.set(h, (n.get(h) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([h]) => h);
}

/** "address, phone, timings, doctors", naming only what the page holds. */
function heldFields(p: Practice) {
  return ['address', p.phone.length && p.sources?.phone ? 'phone' : '', p.hours ? 'timings' : '', p.practitioners.length ? 'doctors' : ''].filter(Boolean).join(', ');
}

/** Name, then locality and city unless the name already carries them. */
function nameWithPlace(p: Practice) {
  const has = (w: string) => new RegExp(`(^|[^a-z0-9])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(p.practiceName.toLowerCase());
  const city = p.address.city;
  const loc = p.address.locality;
  const parts = [p.practiceName];
  if (loc && !has(loc) && loc.toLowerCase() !== city.toLowerCase()) parts.push(loc);
  if (city && !has(city)) parts.push(city);
  return parts.join(', ');
}

/** The listing's title, as a reader looking for this practice would phrase the search. */
export const titleOf = (p: Practice) => `${nameWithPlace(p)}: ${heldFields(p)}`;

/**
 * The listing's description: phone first, then the hours when held and short enough to read whole,
 * the address, and the named practitioners. Every value is the record's own.
 */
export function descriptionOf(p: Practice) {
  const docs = p.practitioners.map((d) => d.name);
  return [
    `${nameWithPlace(p)}.`,
    p.phone.length && p.sources?.phone ? `Phone ${p.phone.slice(0, 2).join(', ')}.` : '',
    p.hours ? (p.hours.length <= 70 ? `Timings, as published: ${p.hours}.` : 'Timings listed on the page.') : '',
    `Address: ${addressOf(p)}.`,
    docs.length ? `${docs.length === 1 ? 'Doctor' : 'Doctors'}: ${docs.slice(0, 3).join(', ')}${docs.length > 3 ? ` and ${docs.length - 3} more` : ''}.` : '',
    `Checked ${longDate(p.checkedOn)}.`,
  ].filter(Boolean).map((x) => x.replace(/\.\.$/, '.')).join(' ');
}

/** The contact block's heading, naming only what the listing holds. */
export const contactHeadingOf = (p: Practice) => {
  const f = ['Address', p.phone.length ? 'phone' : '', p.hours ? 'timings' : ''].filter(Boolean);
  return f.length > 1 ? `${f.slice(0, -1).join(', ')} and ${f.at(-1)}` : f[0];
};
