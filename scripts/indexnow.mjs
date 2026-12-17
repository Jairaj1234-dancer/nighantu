#!/usr/bin/env node
/**
 * Push CHANGED URLs to IndexNow (Bing, Yandex, Naver, Seznam). No account needed.
 *
 * Change detection is not an optimisation, it is the contract. IndexNow's own FAQ
 * says to avoid resubmitting unchanged URLs, to leave at least five minutes between
 * updates, and that unnecessary submissions waste crawl quota. The penalty is 429
 * throttling and host-level deprioritisation. Re-POSTing the whole sitemap on every
 * deploy is exactly the pattern that earns it.
 *
 * So: hash each built page, compare against data/monitor-state.json, submit only what
 * actually changed. The first run after a rebuild-from-scratch will look like a large
 * batch; steady state is a handful of URLs or none at all.
 *
 *   node scripts/indexnow.mjs              # submit changed URLs
 *   node scripts/indexnow.mjs --dry-run    # report what would go, write nothing
 *   node scripts/indexnow.mjs --all        # ignore state and submit everything
 *   node scripts/indexnow.mjs --baseline   # record hashes WITHOUT submitting
 *
 * --baseline is for adopting a site whose URLs were already submitted by hand. It
 * establishes the comparison point so the next real run sends only genuine changes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadState, saveState, hash } from './lib/state.mjs';

/**
 * The key Bing issued for nighantu.ageayurveda.com when the property was added there.
 *
 * IndexNow keys are self-generated and a host may serve several: the previous key,
 * bf9a6ad9a651b9775c941d4fd074a13a, is still served from public/ and still valid, and is
 * left in place because the old github.io origin advertised it and anything holding that
 * location keeps resolving. Submissions use the new one.
 */
const KEY = process.env.INDEXNOW_KEY || '48b00b5328104973bf7720049486b654';
const SITE = (process.env.ATLAS_SITE || 'https://nighantu.ageayurveda.com').replace(/\/$/, '');
const HOST = new URL(SITE).host;
const KEY_LOCATION = process.env.INDEXNOW_KEY_LOCATION || `${SITE}/${KEY}.txt`;
const DRY = process.argv.includes('--dry-run');
const ALL = process.argv.includes('--all');
const BASELINE = process.argv.includes('--baseline');

// IndexNow caps a single POST at 10,000 URLs.
const MAX_BATCH = 10000;

const sitemaps = fs.existsSync('dist')
  // One child sitemap per section (sitemap-herb-0.xml ... sitemap-pages-0.xml), not the index.
  ? fs.readdirSync('dist').filter((f) => /^sitemap-[a-z0-9-]+\.xml$/.test(f) && f !== 'sitemap-index.xml').map((f) => path.join('dist', f))
  : [];

if (!sitemaps.length) {
  console.error('No dist/sitemap-<section>-<n>.xml found. Run the build first.');
  process.exit(1);
}

const urls = [...new Set(
  sitemaps.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])),
)];

/** Map a public URL back to the file that produced it, so we can hash its content. */
function localFileFor(url) {
  const base = (process.env.ATLAS_BASE ?? '/nighantu').replace(/\/$/, '');
  let p = new URL(url).pathname;
  if (base && p.startsWith(base)) p = p.slice(base.length);
  const candidates = [
    path.join('dist', p, 'index.html'),
    path.join('dist', p),
    path.join('dist', `${p.replace(/\/$/, '')}.html`),
  ];
  return candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) ?? null;
}

/**
 * The page as a reader sees it, for hashing.
 *
 * Astro names bundled assets by their content hash (`/_astro/_slug_.DGrcNw_b.css`), and every
 * page links the shared stylesheet. So a one-line CSS edit renamed that file, changed the HTML
 * of every page, and made the whole sitemap look revised: measured on 16 October, a change that
 * touched 757 pages would have submitted all 1,244. Asset names are build plumbing, not content.
 */
function pageContent(html) {
  return html
    .replace(/\/_astro\/[^"'\s)]+/g, '/_astro/*')
    // The site search box and its script are on every page and say nothing about the page, so
    // adding or restyling them must not make the whole sitemap look revised.
    .replace(/\s*<script[^>]*\/search\/suggest\.js[^>]*><\/script>/g, '')
    .replace(/\s*<form class="site-search"[\s\S]*?<\/form>/g, '');
}

const state = loadState();
const previous = state.indexnow.hashes ?? {};
/**
 * Which URLs have actually been POSTed, as distinct from which have been hashed.
 *
 * Bing's SEO report flagged "some important pages weren't submitted via IndexNow" on
 * 6 October, and the cause was this gap. The old state recorded a hash for every URL in the
 * sitemap whenever any submission succeeded, so a URL whose hash was first recorded by a
 * --baseline run, or by a run in which it was not among the changed set, looked permanently
 * "already known". It would never be submitted unless its content later changed. The hash
 * answered "has this page changed?" and nothing answered "has this page ever been sent?".
 */
const submitted = new Set(state.indexnow.submitted ?? []);
const current = {};
const changed = [];
const neverSent = [];

for (const url of urls) {
  const file = localFileFor(url);
  if (!file) continue;
  const h = hash(pageContent(fs.readFileSync(file, 'utf8')));
  current[url] = h;
  if (ALL || previous[url] !== h) changed.push(url);
  else if (!submitted.has(url)) neverSent.push(url);
}

/**
 * Catch-up is rate-limited on purpose. IndexNow's FAQ warns against bulk resubmission and
 * throttles hosts that do it, so a backlog of ~900 never-sent URLs is cleared a slice at a
 * time across successive deploys rather than in one POST that looks like exactly the abuse
 * the protocol is guarding against.
 */
const CATCHUP = Math.max(0, Number(process.env.INDEXNOW_CATCHUP ?? 200));
const catchUp = neverSent.slice(0, CATCHUP);
const toSubmit = [...new Set([...changed, ...catchUp])];

const missing = urls.length - Object.keys(current).length;
console.log(`host        ${HOST}`);
console.log(`keyLocation ${KEY_LOCATION}`);
console.log(`urls        ${urls.length} in sitemap${missing ? `, ${missing} with no local file` : ''}`);
console.log(`changed     ${changed.length}${ALL ? ' (--all: change detection bypassed)' : ''}`);
console.log(`never sent  ${neverSent.length}${neverSent.length > catchUp.length ? `, submitting ${catchUp.length} this run` : ''}`);
console.log(`to submit   ${toSubmit.length}`);

if (DRY) {
  toSubmit.slice(0, 10).forEach((u) => console.log(`  ${u}`));
  if (toSubmit.length > 10) console.log(`  ... and ${toSubmit.length - 10} more`);
  process.exit(0);
}

if (BASELINE) {
  // Deliberately does NOT populate `submitted`: a baseline records what the pages currently
  // look like, not a claim that anyone sent them. Asserting otherwise is what caused the gap.
  state.indexnow.hashes = current;
  state.indexnow.lastSubmittedAt = state.indexnow.lastSubmittedAt ?? new Date().toISOString();
  saveState(state);
  console.log(`baseline recorded for ${Object.keys(current).length} URLs; nothing submitted`);
  process.exit(0);
}

if (!toSubmit.length) {
  // Still record hashes: a first run on an existing site establishes the baseline
  // without submitting, which is correct rather than a missed opportunity.
  state.indexnow.hashes = current;
  saveState(state);
  console.log('nothing changed, nothing submitted');
  process.exit(0);
}

const probe = await fetch(KEY_LOCATION).catch(() => null);
if (!probe?.ok) {
  console.error(`Key file unreachable at ${KEY_LOCATION} (${probe ? `HTTP ${probe.status}` : 'network error'}).`);
  process.exit(1);
}

const ENDPOINTS = ['https://api.indexnow.org/IndexNow', 'https://www.bing.com/IndexNow'];
let anyOk = false;

for (let i = 0; i < toSubmit.length; i += MAX_BATCH) {
  const batch = toSubmit.slice(i, i + MAX_BATCH);
  const body = JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: batch });

  for (const endpoint of ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body,
      });
      const text = (await res.text()).slice(0, 120);
      const ok = res.status === 200 || res.status === 202;
      anyOk ||= ok;
      console.log(`${ok ? 'ok  ' : 'fail'} ${endpoint} -> HTTP ${res.status} ${text}`);
      if (res.status === 429) {
        const retry = res.headers.get('retry-after');
        console.error(`  throttled${retry ? `, retry-after ${retry}s` : ''}. Not retrying in this run.`);
      }
    } catch (e) {
      console.log(`fail ${endpoint} -> ${e.message}`);
    }
  }
}

// Only advance the baseline on success, so a failed submission is retried next run
// rather than silently forgotten.
if (anyOk) {
  toSubmit.forEach((u) => submitted.add(u));
  state.indexnow.hashes = current;
  state.indexnow.submitted = [...submitted].sort();
  state.indexnow.lastSubmittedAt = new Date().toISOString();
  state.indexnow.lastSubmittedCount = toSubmit.length;
  saveState(state);
  console.log(`\nsubmitted ${toSubmit.length} URL(s) (${changed.length} changed, ${catchUp.length} catch-up); ${neverSent.length - catchUp.length} still never sent`);
} else {
  console.error('\nNo endpoint accepted the submission. Baseline NOT advanced; will retry next run.');
}
