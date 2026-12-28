// The app's data on this device: every item's light fields, collections and highlights, kept current by /api/sync.
// Changes show right away and are sent to the server; if the server says no, the change is undone and a message shows.
import { useSyncExternalStore } from 'react';
import type { Collection, Highlight, ImportRow, Item, ItemPatch, SyncData } from '../../shared/types.js';
import { api, ApiError } from './api.js';

export interface Toast { text: string; kind?: 'ok' | 'err'; undo?: () => void; id: number }

export interface State {
  loaded: boolean;
  syncing: boolean;
  items: Item[];
  trash: Item[];
  collections: Collection[];
  highlights: Highlight[];
  /** hand-picked orders, one per list */
  orders: Record<string, string[]>;
  since: string | null;
  toast: Toast | null;
  /** ids of items being fetched right now (shows a spinner on the row) */
  busy: string[];
}

let state: State = { loaded: false, syncing: false, items: [], trash: [], collections: [], highlights: [], orders: {}, since: null, toast: null, busy: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()); };

export const getState = (): State => state;
export const useStore = (): State => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, getState);

let toastId = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string, kind: Toast['kind'] = 'ok', undo?: () => void): void {
  clearTimeout(toastTimer);
  set({ toast: { text, kind, undo, id: ++toastId } });
  toastTimer = setTimeout(() => set({ toast: null }), undo ? 7000 : kind === 'err' ? 6000 : 3200);
}
export const clearToast = () => { clearTimeout(toastTimer); set({ toast: null }); };
const oops = (e: unknown) => { if (!(e instanceof ApiError && e.status === 401)) toast(e instanceof Error ? e.message : 'Something went wrong.', 'err'); };

/** Puts changed rows into a list by id (new ones are added). */
function merge<T extends { id: string }>(list: T[], changed: T[]): T[] {
  if (!changed.length) return list;
  const map = new Map(list.map((x) => [x.id, x]));
  for (const c of changed) map.set(c.id, c);
  return [...map.values()];
}

function applyItems(changed: Item[]): void {
  const live = changed.filter((i) => !i.deleted_at), gone = changed.filter((i) => i.deleted_at);
  const goneIds = new Set(gone.map((i) => i.id)), liveIds = new Set(live.map((i) => i.id));
  set({
    items: merge(state.items.filter((i) => !goneIds.has(i.id)), live),
    trash: merge(state.trash.filter((i) => !liveIds.has(i.id)), gone),
  });
}

let syncRun: Promise<void> | null = null;
/** Brings this device up to date. The first call loads everything; later calls only what changed. */
export function syncNow(): Promise<void> {
  syncRun ??= (async () => {
    set({ syncing: true });
    try {
      const first = !state.since;
      const d = await api<SyncData>(first ? 'sync' : `sync?since=${encodeURIComponent(state.since!)}`);
      if (first) set({ items: d.items, collections: d.collections, highlights: d.highlights, orders: d.orders ?? {}, since: d.now, loaded: true });
      else {
        applyItems(d.items);
        set({
          collections: merge(state.collections, d.collections).filter((c) => !c.deleted_at),
          highlights: merge(state.highlights, d.highlights).filter((h) => !h.deleted_at),
          orders: d.orders ?? state.orders,
          since: d.now,
        });
      }
    } catch (e) { oops(e); } finally { set({ syncing: false }); syncRun = null; }
  })();
  return syncRun;
}

export async function loadTrash(): Promise<void> {
  try { set({ trash: (await api<{ items: Item[] }>('sync?trash=1')).items }); } catch (e) { oops(e); }
}

/** Forgets everything on this device (after signing out). */
export function resetStore(): void {
  state = { loaded: false, syncing: false, items: [], trash: [], collections: [], highlights: [], orders: {}, since: null, toast: null, busy: [] };
  listeners.forEach((fn) => fn());
}

/** Saves a link. Returns the item so the caller can open it. */
export async function saveLink(url: string, extra: { collection_id?: string | null; tags?: string[] } = {}): Promise<Item | null> {
  const tempId = crypto.randomUUID();
  set({ busy: [...state.busy, tempId] });
  toast('Saving…');
  try {
    const r = await api<{ item: Item; existed: boolean; note?: string }>('items', { body: { action: 'save', url, id: tempId, ...extra } });
    applyItems([r.item]);
    toast(r.existed ? 'Already saved. Brought it up to date.' : r.note ?? 'Saved to Inbox.', 'ok');
    return r.item;
  } catch (e) { oops(e); return null; } finally { set({ busy: state.busy.filter((x) => x !== tempId) }); }
}

/** Changes one or many items. Shows at once; undone if the server refuses. */
export async function patchItems(ids: string[], patch: ItemPatch): Promise<boolean> {
  if (!ids.length) return true;
  const idSet = new Set(ids);
  const before = [...state.items, ...state.trash].filter((i) => idSet.has(i.id));
  const now = new Date().toISOString();
  const { deleted, ...fields } = patch;
  applyItems(before.map((i) => ({ ...i, ...fields, ...(deleted === undefined ? {} : { deleted_at: deleted ? now : null }) }) as Item));
  try {
    const r = await api<{ items: Item[] }>('items', { method: 'PATCH', body: { ids, patch } });
    applyItems(r.items);
    return true;
  } catch (e) { applyItems(before); oops(e); return false; }
}

export async function trashItems(ids: string[]): Promise<void> {
  if (await patchItems(ids, { deleted: true }))
    toast(ids.length === 1 ? 'Moved to the Trash.' : `Moved ${ids.length} to the Trash.`, 'ok', () => { clearToast(); void patchItems(ids, { deleted: false }); });
}

/** "Get the article text" for a plain bookmark. */
export async function refetch(id: string): Promise<Item | null> {
  set({ busy: [...state.busy, id] });
  try {
    const r = await api<{ item: Item; note?: string }>('items', { body: { action: 'refetch', id } });
    const { content: _content, ...light } = r.item;
    applyItems([light as Item]);
    toast(r.note ?? 'Got the article text.', r.note ? 'err' : 'ok');
    return r.item;
  } catch (e) { oops(e); return null; } finally { set({ busy: state.busy.filter((x) => x !== id) }); }
}

/** Full-text search on the server: ids, best match first. Empty when offline or on an error (local matching still works). */
export async function searchServer(q: string): Promise<string[]> {
  try { return (await api<{ ids: string[] }>(`items?q=${encodeURIComponent(q)}`)).ids; } catch { return []; }
}

/** Saves a list's hand-picked order (ids, top first). Shows at once; undone if the server refuses. */
export async function setOrder(list: string, ids: string[]): Promise<void> {
  const before = state.orders;
  set({ orders: { ...before, [list]: ids } });
  try { await api('items', { body: { action: 'order', list, ids } }); } catch (e) { set({ orders: before }); oops(e); }
}

export async function createCollection(name: string, parent_id: string | null = null): Promise<Collection | null> {
  try {
    const r = await api<{ collection: Collection }>('collections', { body: { name, parent_id } });
    set({ collections: merge(state.collections, [r.collection]) });
    return r.collection;
  } catch (e) { oops(e); return null; }
}

export async function patchCollection(id: string, patch: { name?: string; parent_id?: string | null; color?: string; deleted?: boolean }): Promise<boolean> {
  try {
    await api('collections', { method: 'PATCH', body: { id, patch } });
    await syncNow(); // a delete or a move also changes the items and collections inside it
    return true;
  } catch (e) { oops(e); return false; }
}

/** Sends import rows 100 at a time. `onProgress` gets how many have been sent so far. */
export async function importRows(rows: ImportRow[], source: string, onProgress: (done: number) => void): Promise<{ added: number; skipped: number; bad: number }> {
  const total = { added: 0, skipped: 0, bad: 0 };
  for (let i = 0; i < rows.length; i += 100) {
    const r = await api<{ added: number; skipped: number; bad: number }>('import', { body: { rows: rows.slice(i, i + 100), source } });
    total.added += r.added; total.skipped += r.skipped; total.bad += r.bad;
    onProgress(Math.min(rows.length, i + 100));
  }
  set({ since: null });
  await syncNow();
  return total;
}
