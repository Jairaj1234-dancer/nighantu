import type { APIRoute } from 'astro';
import { practices, urlOf, cityOf, localityOf, summaryOf, longDate, addressOf, mapHrefOf, sourceHostsOf, contactHeadingOf } from '../../../../lib/practitioners';
import { abs, PUBLISHER } from '../../../../lib/site';

/**
 * Plain-Markdown twin of one listing, for the same reason the monographs have one: an agent that
 * prefers text gets the four admitted fields without parsing a page. The canonical HTML address sits
 * in the first lines, so a consumer that truncates still knows where the text came from.
 */
export function getStaticPaths() {
  return practices.map((p) => ({ params: { city: cityOf(p), locality: localityOf(p), practice: p.id }, props: { p } }));
}

const FIELD: Record<string, string> = { practiceName: 'Practice name', practitioners: 'Practitioners', address: 'Address', phone: 'Phone', hours: 'Timings', services: 'Services' };

export const GET: APIRoute = ({ props }) => {
  const { p } = props as { p: any };
  const canonical = abs(urlOf(p));
  const body = [
    `# ${p.practiceName}`,
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    `> ${summaryOf(p)}`,
    '',
    `## ${contactHeadingOf(p)}`,
    '',
    `- **Address:** ${addressOf(p)} ([search this address on Google Maps](${mapHrefOf(p)}))`,
    ...(p.phone.length ? [`- **Phone:** ${p.phone.join(', ')}`] : []),
    ...(p.website ? [`- **Website:** ${p.website}`] : []),
    ...(p.email ? [`- **Email:** ${p.email}`] : []),
    ...(p.hours ? [`- **Timings, as published:** ${p.hours} (please call to confirm before you visit)`] : []),
    ...p.practitioners.map((d: any) => `- **Doctor:** ${d.name}${d.qualification ? `, ${d.qualification}` : ''}${d.registration ? `, registration ${d.registration.number}` : ''}`),
    ...(p.services?.length ? [`- **Services, as published:** ${p.services.join(', ')}`] : []),
    '',
    `Details last checked ${longDate(p.checkedOn)}${sourceHostsOf(p).length ? ` from ${sourceHostsOf(p).join(', ')}` : ''}.`,
    '',
    '## Where each detail comes from',
    '',
    ...Object.entries(p.sources).filter(([k]) => FIELD[k]).map(([k, u]) => `- ${FIELD[k]}: ${u}`),
    ...(p.hours && !p.sources?.hours ? ['- Timings: read with the other details from the sources above, on the date checked'] : []),
    '',
    `Checked ${longDate(p.checkedOn)}. A listing is not an endorsement or a referral; ${PUBLISHER} has no arrangement with this practice.`,
    '',
    '---',
    '',
    `Canonical version of this page: ${canonical}`,
    '',
    'Published by Age Ayurveda in the Nighantu practitioner directory. Not medical advice.',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
};
