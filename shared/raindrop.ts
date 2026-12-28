// Raindrop.io import (one time). Reads the CSV or HTML file from Raindrop's Settings > Backups (or Export) and keeps
// folders (as collections), tags, notes, favorites and highlights. Nothing here touches the network. Ported from Drift's Reading.
import type { ImportRow } from './types.js';

/** Splits CSV text into rows (quoted fields, commas and new lines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Raindrop's highlights column: "Highlight:text\nNote:text" blocks (older files) or one quote per line. */
function highlightsOf(cell: string): { text: string; note?: string }[] {
  if (!cell.trim()) return [];
  const out: { text: string; note?: string }[] = [];
  for (const b of cell.split(/\n(?=Highlight:)/)) {
    const m = /^Highlight:\s*([\s\S]*?)(?:\nNote:\s*([\s\S]*))?$/.exec(b.trim());
    if (m) out.push({ text: m[1].trim(), note: m[2]?.trim() || undefined });
    else b.split(/\n+/).map((x) => x.trim()).filter(Boolean).forEach((t) => out.push({ text: t }));
  }
  return out.filter((h) => h.text);
}

export function fromCsv(text: string): ImportRow[] {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  const head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const c = { url: col('url'), title: col('title'), note: col('note'), excerpt: col('excerpt'), folder: col('folder'), tags: col('tags'), created: col('created'), cover: col('cover'), hl: col('highlights'), fav: col('favorite') };
  if (c.url < 0) throw new Error('This doesn\'t look like a Raindrop CSV (no "url" column).');
  return rows.map((r) => {
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const url = get(c.url);
    return {
      url, title: get(c.title) || url, excerpt: get(c.excerpt), note: get(c.note), cover: /^https:\/\//.test(get(c.cover)) ? get(c.cover) : '',
      folder: get(c.folder), tags: get(c.tags).split(/\s*,\s*/).filter(Boolean), highlights: highlightsOf(get(c.hl)),
      created: get(c.created), favorite: /^true$/i.test(get(c.fav)),
    };
  }).filter((s) => s.url);
}

/** Raindrop's HTML backup is a browser bookmarks file: <DT><H3> folders around <DT><A HREF> links. Browser only (DOMParser). */
export function fromHtml(text: string): ImportRow[] {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const out: ImportRow[] = [];
  const walk = (dl: Element, path: string[]) => {
    for (const dt of Array.from(dl.children).filter((e) => e.tagName === 'DT')) {
      const h3 = dt.querySelector(':scope > h3');
      const a = dt.querySelector(':scope > a');
      if (h3) {
        const sub = dt.querySelector(':scope > dl') ?? (dt.nextElementSibling?.tagName === 'DL' ? dt.nextElementSibling : null);
        if (sub) walk(sub, [...path, h3.textContent?.trim() ?? 'Folder']);
      } else if (a) {
        const dd = dt.nextElementSibling?.tagName === 'DD' ? dt.nextElementSibling.textContent?.trim() ?? '' : '';
        const added = Number(a.getAttribute('add_date'));
        out.push({
          url: a.getAttribute('href') ?? '', title: a.textContent?.trim() || a.getAttribute('href') || '', note: dd,
          tags: (a.getAttribute('tags') ?? '').split(',').map((t) => t.trim()).filter(Boolean),
          folder: path.join(' / '), created: added ? new Date(added * 1000).toISOString() : undefined,
        });
      }
    }
  };
  const top = doc.querySelector('dl');
  if (top) walk(top, []);
  return out.filter((s) => /^https?:/i.test(s.url));
}

/** Picks the reader by what the file looks like. */
export function readImportFile(name: string, text: string): ImportRow[] {
  const looksHtml = /\.html?$/i.test(name) || /^\s*<!doctype netscape-bookmark|^\s*<(html|dl|meta)/i.test(text);
  return looksHtml ? fromHtml(text) : fromCsv(text);
}
