/**
 * Per-section llms files: /llms/<section>.txt lists every page of a section, and
 * /llms/<section>-full.txt (paged at 1 MB as -full-2, -full-3 ...) carries one short block per page
 * built from a data record. llms.txt links to each. See src/lib/llms.ts.
 */
import type { APIRoute } from 'astro';
import { abs, TAGLINE } from '../../lib/site';
import { LLMS_SECTIONS, fullPages, fullName } from '../../lib/llms';

export async function getStaticPaths() {
  const paths: { params: { name: string }; props: { id: string; page: number | null } }[] = [];
  for (const s of LLMS_SECTIONS) {
    paths.push({ params: { name: s.id }, props: { id: s.id, page: null } });
    const pages = await fullPages(s.id);
    pages.forEach((_, i) => paths.push({ params: { name: fullName(s.id, i) }, props: { id: s.id, page: i } }));
  }
  return paths;
}

export const GET: APIRoute = async ({ props }) => {
  const { id, page } = props as { id: string; page: number | null };
  const s = LLMS_SECTIONS.find((x) => x.id === id)!;
  const out: string[] = [];
  if (page === null) {
    const entries = await s.entries();
    const pages = await fullPages(id);
    out.push(`# Nighantu: ${s.label} (${entries.length})`, '', TAGLINE, '', s.blurb, '',
      `Site map for language models: ${abs('/llms.txt')}`);
    if (pages.length) out.push(`Short entry for each data-built page: ${pages.map((_, i) => abs(`/llms/${fullName(id, i)}.txt`)).join(', ')}`);
    out.push('');
    for (const e of entries) out.push(`- [${e.title}](${abs(e.path)})${e.note ? `: ${e.note}` : ''}`);
  } else {
    const pages = await fullPages(id);
    out.push(`# Nighantu: ${s.label}, short entries${pages.length > 1 ? ` (part ${page + 1} of ${pages.length})` : ''}`, '',
      'Published by Age Ayurveda. Educational reference only, not medical advice.',
      `Index of this section: ${abs(`/llms/${id}.txt`)}`, '', ...pages[page]);
  }
  return new Response(out.join('\n') + '\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
