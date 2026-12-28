// The actions one bookmark offers, shared by the list rows and the details panel.
import { Archive, ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Clock, Copy, ExternalLink, FolderInput, Inbox, Pencil, RotateCcw, Star, StarOff, Trash2 } from 'lucide-react';
import type { Collection, Item } from '../../shared/types.js';
import { flatten, tree } from '../lib/filter.js';
import { patchItems, toast, trashItems } from '../lib/store.js';
import { askText, openMenu, type MenuEntry } from './overlays.js';

/** Moves a bookmark within a hand-picked order. Only passed in when the list is in "My order". */
export type Reorder = (how: 'top' | 'up' | 'down' | 'bottom') => void;

/** Asks for a new name and saves it. */
export async function renameItem(item: Item) {
  const name = await askText('Rename bookmark', { initial: item.title, ok: 'Rename', label: 'Name' });
  if (name && name !== item.title) void patchItems([item.id], { title: name });
}

export const openOriginal = (item: Item) => { window.open(item.url, '_blank', 'noopener,noreferrer'); };

export async function copyLink(item: Item) {
  try { await navigator.clipboard.writeText(item.url); toast('Link copied.'); } catch { toast('Couldn\'t copy the link.', 'err'); }
}

/** A second menu listing every collection (indented), to move the bookmark into. */
export function moveMenu(at: { x: number; y: number }, item: Item, collections: Collection[]) {
  const rows = flatten(tree(collections));
  const entries: MenuEntry[] = [{ heading: 'Move to' },
    { label: 'No collection', on: !item.collection_id, onClick: () => void patchItems([item.id], { collection_id: null }) },
    ...rows.map((n): MenuEntry => ({ label: `${' '.repeat(n.depth)}${n.collection.name}`, on: item.collection_id === n.collection.id, onClick: () => void patchItems([item.id], { collection_id: n.collection.id }) }))];
  if (!rows.length) entries.push({ heading: 'No collections yet. Make one in the left menu.' });
  openMenu(at, entries);
}

export function itemMenu(at: { x: number; y: number }, item: Item, collections: Collection[], reorder?: Reorder) {
  if (item.deleted_at) {
    openMenu(at, [
      { label: 'Put back', icon: <RotateCcw className="icon" />, onClick: () => void patchItems([item.id], { deleted: false }).then((ok) => { if (ok) toast('Put back.'); }) },
      { label: 'Open original', icon: <ExternalLink className="icon" />, onClick: () => openOriginal(item) },
    ]);
    return;
  }
  const to = (status: Item['status'], label: string) => () => void patchItems([item.id], { status }).then((ok) => { if (ok) toast(`Moved to ${label}.`); });
  openMenu(at, [
    { label: 'Open original', icon: <ExternalLink className="icon" />, onClick: () => openOriginal(item) },
    { label: 'Copy link', icon: <Copy className="icon" />, onClick: () => void copyLink(item) },
    { label: 'Rename', icon: <Pencil className="icon" />, hint: 'F2', onClick: () => void renameItem(item) },
    'sep',
    ...(reorder ? [
      { label: 'Move to top', icon: <ArrowUpToLine className="icon" />, onClick: () => reorder('top') },
      { label: 'Move up', icon: <ArrowUp className="icon" />, onClick: () => reorder('up') },
      { label: 'Move down', icon: <ArrowDown className="icon" />, onClick: () => reorder('down') },
      { label: 'Move to bottom', icon: <ArrowDownToLine className="icon" />, onClick: () => reorder('bottom') },
      'sep' as const,
    ] : []),
    item.favorite
      ? { label: 'Remove from Favorites', icon: <StarOff className="icon" />, onClick: () => void patchItems([item.id], { favorite: false }) }
      : { label: 'Add to Favorites', icon: <Star className="icon" />, onClick: () => void patchItems([item.id], { favorite: true }) },
    ...(item.status !== 'inbox' ? [{ label: 'Move to Inbox', icon: <Inbox className="icon" />, onClick: to('inbox', 'Inbox') }] : []),
    ...(item.status !== 'later' ? [{ label: 'Read later', icon: <Clock className="icon" />, onClick: to('later', 'Later') }] : []),
    ...(item.status !== 'archive' ? [{ label: 'Archive', icon: <Archive className="icon" />, onClick: to('archive', 'Archive') }] : []),
    { label: 'Move to a collection…', icon: <FolderInput className="icon" />, onClick: () => moveMenu(at, item, collections) },
    'sep',
    { label: 'Delete', icon: <Trash2 className="icon" />, danger: true, onClick: () => void trashItems([item.id]) },
  ]);
}
