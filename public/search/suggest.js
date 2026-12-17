/*
 * Site search: suggestions under the search box, and the result list on /search/.
 *
 * Progressive enhancement only. Without this file the search box is a plain form that submits to
 * /search/. Nothing is fetched until a reader focuses a search box, and then only this site's own
 * index (/search/pages.json; /search/clinics.json once three characters are typed). No cookies,
 * no storage, no requests anywhere else.
 */
(() => {
  'use strict';

  const forms = document.querySelectorAll('form[data-site-search]');
  const results = document.getElementById('search-results');
  if (!forms.length && !results) return;

  const MAX = 8;
  // Where the index lives (/search/ under the site base); the base is what precedes it.
  const indexDir = (forms[0] || results).getAttribute('data-index') || '/search/';
  const base = indexDir.replace(/search\/$/, '');

  // ------------------------------------------------------------------ matching
  /**
   * Fold a name to the letters that decide it: no case, no diacritics, and the spelling variants
   * of romanised Sanskrit treated as one (ā = a, ṣ = ś = sh = s, ṛ = ri, w = v, ch = c, aspirate
   * h dropped, doubled letters single). Devanagari is left as written.
   */
  const fold = (s) => s.toLowerCase()
    .replace(/[ṛṝ]/g, 'ri').replace(/[ḷḹ]/g, 'li')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/sh/g, 's').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'v')
    .replace(/([bcdgjkpt])h/g, '$1')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .replace(/(\p{L})\1+/gu, '$1')
    .trim();

  /** Smallest edit distance between q and any prefix of t (adjacent swaps count as one), or k + 1. */
  function prefixDistance(q, t, k) {
    const m = q.length;
    const n = Math.min(t.length, m + k);
    let prev2 = null;
    let prev = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = new Array(n + 1);
      cur[0] = i;
      let rowMin = i;
      for (let j = 1; j <= n; j++) {
        const cost = q[i - 1] === t[j - 1] ? 0 : 1;
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (prev2 && i > 1 && j > 1 && q[i - 1] === t[j - 2] && q[i - 2] === t[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > k) return k + 1;
      prev2 = prev;
      prev = cur;
    }
    let best = k + 1;
    for (let j = 0; j <= n; j++) if (prev[j] < best) best = prev[j];
    // Whether the whole of t is also within reach, which ranks "Triphala" above "Tripaksi" for "triphla".
    return t.length <= n && prev[t.length] <= k ? best : best + 0.25;
  }

  /** How well one folded name matches the folded query; 0 for no match. */
  function score(name, q, qWords, qJoined) {
    const joined = name.j;
    if (joined === qJoined) return 100;
    if (joined.startsWith(qJoined)) return 90 - Math.min(20, joined.length - qJoined.length) / 2;
    const words = name.w;
    if (qWords.every((qw) => words.some((w) => w.startsWith(qw)))) return 70 - Math.min(20, joined.length - qJoined.length) / 4;
    if (qJoined.length >= 4 && words.some((w) => w.includes(qJoined))) return 40;
    return 0;
  }

  /**
   * A near miss ("triphla" for Triphala). Only names that start with the same letter and are at
   * least as long as the query are tried: a word shorter than what was typed is not what was meant.
   */
  function fuzzy(name, qJoined, k) {
    let best = k + 1;
    const fits = (t) => t[0] === qJoined[0] && t.length >= qJoined.length;
    if (fits(name.j)) best = prefixDistance(qJoined, name.j, k);
    for (const w of name.w) {
      if (best === 0) break;
      if (w !== name.j && fits(w)) best = Math.min(best, prefixDistance(qJoined, w, k));
    }
    return best < k + 1 ? 30 - 8 * best : 0;
  }

  // ------------------------------------------------------------------ index
  const sets = { pages: null, clinics: null };
  const loading = {};
  let kinds = [];

  function prepare(data) {
    if (data.v !== 1) return null;
    kinds = data.kinds;
    return data.p.map(([title, path, kind, alts, ctx]) => {
      const names = [title, ...(alts || [])].map((raw, i) => {
        const f = fold(raw);
        return { raw, j: f.replace(/ /g, ''), w: f.split(' ').filter(Boolean), alt: i > 0 };
      }).filter((x) => x.j);
      if (ctx) {
        const f = fold(ctx);
        names.push({ raw: ctx, j: f.replace(/ /g, ''), w: f.split(' ').filter(Boolean), alt: true, ctx: true });
        // Name and context together, so "charaka sutra" finds Sutrasthana chapters of the Charaka Samhita.
        const both = fold(`${title} ${ctx}`);
        names.push({ raw: title, j: both.replace(/ /g, ''), w: both.split(' ').filter(Boolean), alt: true, combo: true });
      }
      return { title, href: `${base}${path ? `${path}/` : ''}`, kind, ctx, names };
    });
  }

  function load(which) {
    if (sets[which] || loading[which]) return loading[which] || Promise.resolve();
    loading[which] = fetch(`${indexDir}${which}.json`, { credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => { sets[which] = prepare(d); })
      .catch(() => { loading[which] = null; });
    return loading[which];
  }

  /** Kinds a reader most often wants first, when two matches are otherwise equal. */
  const KIND_RANK = { Herb: 6, Formulation: 5, Term: 4, Text: 3, Guide: 3, Instrument: 2, Place: 2, Clinic: 1 };

  function search(raw, limit) {
    const q = fold(raw);
    const qJoined = q.replace(/ /g, '');
    // The typed length decides (sh, ch and bh fold to one letter); the folded query needs only one.
    if (raw.trim().length < 2 || !qJoined) return [];
    const qWords = q.split(' ').filter(Boolean);
    const pool = [...(sets.pages || []), ...(qJoined.length >= 3 && sets.clinics ? sets.clinics : [])];
    const scoreAll = (fn) => {
      const out = [];
      for (const e of pool) {
        let best = 0;
        let via = null;
        for (const n of e.names) {
          let s = fn(n);
          if (!s) continue;
          if (n.ctx) s -= 25;
          else if (n.alt) s -= 6;
          if (s > best) { best = s; via = n; }
        }
        if (best > 0) out.push({ e, s: best + (KIND_RANK[kinds[e.kind]] || 0) / 2, via });
      }
      return out;
    };
    let found = scoreAll((n) => score(n, q, qWords, qJoined));
    // Typo tolerance fills in only when the spelling as typed finds too little.
    if (found.length < 3 && qJoined.length >= 4) {
      const k = qJoined.length >= 8 ? 2 : 1;
      const have = new Set(found.map((x) => x.e));
      found = found.concat(scoreAll((n) => fuzzy(n, qJoined, k)).filter((x) => !have.has(x.e)));
    }
    found.sort((a, b) => b.s - a.s || a.e.title.length - b.e.title.length || a.e.title.localeCompare(b.e.title));
    return found.slice(0, limit);
  }

  // ------------------------------------------------------------------ rendering
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };

  /** The matched name, when it is not the page's own title ("Garlic" leads to Lasuna). */
  const viaName = (hit) => (hit.via && hit.via.alt && !hit.via.ctx && !hit.via.combo ? hit.via.raw : '');

  // ------------------------------------------------------------------ combobox
  let seq = 0;
  forms.forEach((form) => {
    const input = form.querySelector('input[name="q"]');
    const list = form.querySelector('[role="listbox"]');
    const status = form.querySelector('[data-search-status]');
    if (!input || !list) return;
    const id = list.id || `site-search-list-${++seq}`;
    list.id = id;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', id);

    let hits = [];
    let active = -1;
    let timer = 0;

    const close = () => {
      list.hidden = true;
      list.textContent = '';
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
      hits = [];
    };

    const setActive = (i) => {
      const items = list.children;
      if (active >= 0 && items[active]) items[active].setAttribute('aria-selected', 'false');
      active = i;
      if (active >= 0 && items[active]) {
        items[active].setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', items[active].id);
        items[active].scrollIntoView({ block: 'nearest' });
      } else input.removeAttribute('aria-activedescendant');
    };

    const go = (hit) => { location.href = hit.e.href; };

    const render = () => {
      const q = input.value;
      hits = search(q, MAX);
      list.textContent = '';
      active = -1;
      input.removeAttribute('aria-activedescendant');
      if (q.trim().length < 2 || !fold(q)) { close(); if (status) status.textContent = ''; return; }
      // If the index could not be loaded, offer only the full search, rather than "No suggestions".
      if (!sets.pages) hits = [];
      hits.forEach((hit, i) => {
        const li = el('li', 'ss-opt');
        li.id = `${id}-o${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        const main = el('span', 'ss-main');
        main.appendChild(el('span', 'ss-title', hit.e.title));
        const via = viaName(hit);
        if (via) main.appendChild(el('span', 'ss-via', via));
        else if (hit.e.ctx) main.appendChild(el('span', 'ss-via', hit.e.ctx === hit.e.title ? `Area of ${hit.e.ctx}` : hit.e.ctx));
        li.appendChild(main);
        li.appendChild(el('span', 'ss-kind', kinds[hit.e.kind]));
        li.addEventListener('mousedown', (ev) => ev.preventDefault());
        li.addEventListener('click', () => go(hit));
        list.appendChild(li);
      });
      const more = el('li', 'ss-opt ss-all');
      more.id = `${id}-all`;
      more.setAttribute('role', 'option');
      more.setAttribute('aria-selected', 'false');
      more.textContent = hits.length || !sets.pages ? `All results for "${q.trim()}"` : `No suggestions. Search for "${q.trim()}"`;
      more.addEventListener('mousedown', (ev) => ev.preventDefault());
      more.addEventListener('click', () => form.requestSubmit ? form.requestSubmit() : form.submit());
      list.appendChild(more);
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      if (status) status.textContent = hits.length ? `${hits.length} suggestion${hits.length === 1 ? '' : 's'}, use up and down arrows to choose` : 'No suggestions';
    };

    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const n = input.value.trim().length;
        const waits = [load('pages')];
        if (n >= 3) waits.push(load('clinics'));
        Promise.all(waits).then(() => { if (document.activeElement === input) render(); });
      }, 60);
    };

    input.addEventListener('focus', () => { load('pages'); if (input.value) update(); });
    input.addEventListener('input', update);
    input.addEventListener('keydown', (ev) => {
      // Keys pressed while an input method is composing (Hindi transliteration) belong to it.
      if (ev.isComposing || ev.keyCode === 229) return;
      const count = list.hidden ? 0 : list.children.length;
      if (ev.key === 'ArrowDown') {
        if (!count) { update(); return; }
        ev.preventDefault();
        setActive((active + 1) % count);
      } else if (ev.key === 'ArrowUp') {
        if (!count) return;
        ev.preventDefault();
        setActive(active <= 0 ? count - 1 : active - 1);
      } else if (ev.key === 'Enter') {
        if (count && active >= 0 && active < hits.length) { ev.preventDefault(); go(hits[active]); }
        // Otherwise the form submits to the result page, which lists every match.
      } else if (ev.key === 'Escape') {
        if (count) { ev.preventDefault(); close(); } else if (input.value) { ev.preventDefault(); input.value = ''; }
      } else if (ev.key === 'Tab') close();
    });
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) close(); }, 150));
    form.addEventListener('submit', (ev) => { if (!input.value.trim()) ev.preventDefault(); });
  });

  // ------------------------------------------------------------------ /search/ result page
  if (results) {
    const q = (new URLSearchParams(location.search).get('q') || '').slice(0, 100);
    const box = document.querySelector('#search-page-form input[name="q"]');
    if (box && q) box.value = q;
    const say = document.getElementById('search-summary');
    if (q.trim().length < 2 || !fold(q)) { if (say) say.textContent = 'Type a name above: a herb, a formulation, a term, a text or a town.'; return; }
    if (say) say.textContent = 'Searching...';
    Promise.all([load('pages'), load('clinics')]).then(() => {
      if (!sets.pages) { if (say) say.textContent = 'The search index could not be loaded. Try again, or use Browse A-Z.'; return; }
      const all = search(q, 1000);
      if (say) say.textContent = all.length ? `${all.length}${all.length === 1000 ? '+' : ''} result${all.length === 1 ? '' : 's'} for "${q}"` : `Nothing matched "${q}". Check the spelling, or try the Sanskrit, Hindi or English name.`;
      const groups = new Map();
      for (const hit of all) {
        const k = kinds[hit.e.kind];
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(hit);
      }
      results.textContent = '';
      for (const [k, list] of groups) {
        const sec = el('section', 'sr-group');
        sec.appendChild(el('h2', null, `${k} (${list.length})`));
        const ul = el('ul', 'sr-list');
        for (const hit of list) {
          const li = el('li');
          const a = el('a', null, hit.e.title);
          a.href = hit.e.href;
          li.appendChild(a);
          const via = viaName(hit);
          const note = [via ? `also called ${via}` : '', hit.e.ctx !== hit.e.title ? hit.e.ctx : ''].filter(Boolean).join(', ');
          if (note) li.appendChild(el('span', 'sr-note', ` ${note}`));
          ul.appendChild(li);
        }
        sec.appendChild(ul);
        results.appendChild(sec);
      }
    });
  }
})();
