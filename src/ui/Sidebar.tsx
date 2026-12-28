// The left menu: the reading lists, collections (folders inside folders), the most-used tags, Trash and Settings.
import { useMemo, useState, type DragEvent } from 'react';
import { Archive, Bookmark, ChevronDown, ChevronRight, Clock, Folder, FolderPlus, Hash, Inbox, MoreHorizontal, Pencil, Plus, Settings as Gear, Star, Trash2 } from 'lucide-react';
import { counts, flatten, tagCounts, tree, type Route } from '../lib/filter.js';
import { getPrefs, setPrefs } from '../lib/prefs.js';
import { createCollection, patchCollection, patchItems, toast, useStore } from '../lib/store.js';
import { Brand } from './Login.js';
import { askText, confirmBox, menuAt, openMenu } from './overlays.js';

/** What a dragged row carries: the ids of the items being moved. */
export const DRAG_TYPE = 'application/x-cairn-items';

const MAIN: { kind: 'inbox' | 'later' | 'favorites' | 'archive' | 'all'; label: string; icon: typeof Inbox }[] = [
  { kind: 'inbox', label: 'Inbox', icon: Inbox },
  { kind: 'later', label: 'Later', icon: Clock },
  { kind: 'favorites', label: 'Favorites', icon: Star },
  { kind: 'archive', label: 'Archive', icon: Archive },
  { kind: 'all', label: 'All bookmarks', icon: Bookmark },
];

export function Sidebar({ route, go, onSettings }: { route: Route; go: (r: Route) => void; onSettings: () => void }) {
  const { items, collections } = useStore();
  const [folded, setFolded] = useState<Set<string>>(() => new Set(getPrefs().foldCollections));
  const [allTags, setAllTags] = useState(getPrefs().showAllTags);
  const [dropOn, setDropOn] = useState<string | null>(null);

  const c = useMemo(() => counts(items), [items]);
  const nodes = useMemo(() => tree(collections), [collections]);
  const rows = useMemo(() => flatten(nodes, folded), [nodes, folded]);
  const tags = useMemo(() => tagCounts(items), [items]);

  const fold = (id: string) => {
    const next = new Set(folded);
    if (next.has(id)) next.delete(id); else next.add(id);
    setFolded(next);
    setPrefs({ foldCollections: [...next] });
  };

  const add = async (parent: string | null) => {
    const name = await askText(parent ? 'New collection inside' : 'New collection', { ok: 'Create', label: 'Name' });
    if (!name) return;
    const made = await createCollection(name, parent);
    if (made) { if (parent && folded.has(parent)) fold(parent); go({ kind: 'collection', id: made.id }); }
  };

  const rename = async (id: string, current: string) => {
    const name = await askText('Rename collection', { initial: current, ok: 'Rename', label: 'Name' });
    if (name && name !== current) await patchCollection(id, { name });
  };

  const remove = async (id: string, name: string) => {
    const ok = await confirmBox(`Delete "${name}"?`, 'The bookmarks inside are kept. They move up one level, along with any collections inside this one.', 'Delete collection', true);
    if (!ok) return;
    if (await patchCollection(id, { deleted: true })) { toast(`Deleted "${name}".`); if (route.kind === 'collection' && route.id === id) go({ kind: 'all' }); }
  };

  const more = (e: { currentTarget: Element }, id: string, name: string) => openMenu(menuAt(e), [
    { label: 'New collection inside', icon: <FolderPlus className="icon" />, onClick: () => void add(id) },
    { label: 'Rename', icon: <Pencil className="icon" />, onClick: () => void rename(id, name) },
    'sep',
    { label: 'Delete', icon: <Trash2 className="icon" />, danger: true, onClick: () => void remove(id, name) },
  ]);

  // Dropping dragged bookmarks on a collection moves them there.
  const over = (e: DragEvent, id: string) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropOn(id); } };
  const drop = (e: DragEvent, id: string, name: string) => {
    setDropOn(null);
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    if (!raw) return;
    e.preventDefault();
    const ids: string[] = JSON.parse(raw);
    void patchItems(ids, { collection_id: id }).then((ok) => { if (ok) toast(ids.length === 1 ? `Moved to ${name}.` : `Moved ${ids.length} to ${name}.`); });
  };

  const shownTags = allTags ? tags : tags.slice(0, 8);

  return <aside className="side" aria-label="Menu">
    <div className="side-top"><Brand /></div>
    <nav className="side-scroll">
      {MAIN.map((m) => <button key={m.kind} className={`navbtn ${route.kind === m.kind ? 'on' : ''}`} onClick={() => go({ kind: m.kind })}>
        <m.icon className="icon" />{m.label}{c[m.kind] > 0 && <span className="count">{c[m.kind]}</span>}
      </button>)}

      <div className="section">Collections<span className="grow" />
        <button className="iconbtn small" data-tip="New collection" aria-label="New collection" onClick={() => void add(null)}><Plus className="icon" /></button>
      </div>
      {rows.length === 0 && <div className="side-hint">Collections are folders for your bookmarks. Press + to make one.</div>}
      {rows.map(({ collection: col, depth, children }) => {
        const on = route.kind === 'collection' && route.id === col.id;
        return <div key={col.id} className={`navrow ${dropOn === col.id ? 'drop' : ''}`} style={{ paddingLeft: depth * 14 }}
          onDragOver={(e) => over(e, col.id)} onDragLeave={() => setDropOn((d) => (d === col.id ? null : d))} onDrop={(e) => drop(e, col.id, col.name)}
          onContextMenu={(e) => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY }, [
            { label: 'New collection inside', icon: <FolderPlus className="icon" />, onClick: () => void add(col.id) },
            { label: 'Rename', icon: <Pencil className="icon" />, onClick: () => void rename(col.id, col.name) },
            'sep',
            { label: 'Delete', icon: <Trash2 className="icon" />, danger: true, onClick: () => void remove(col.id, col.name) },
          ]); }}>
          <button className={`navbtn ${on ? 'on' : ''}`} onClick={() => go({ kind: 'collection', id: col.id })}>
            {children.length > 0
              ? <span className="twist" role="button" aria-label={folded.has(col.id) ? 'Open' : 'Fold'} onClick={(e) => { e.stopPropagation(); fold(col.id); }}>
                  {folded.has(col.id) ? <ChevronRight className="icon" /> : <ChevronDown className="icon" />}</span>
              : <Folder className="icon" />}
            <span className="navname">{col.name}</span>
            {(c.byCollection.get(col.id) ?? 0) > 0 && <span className="count">{c.byCollection.get(col.id)}</span>}
          </button>
          <button className="iconbtn small rowmore" aria-label={`More for ${col.name}`} onClick={(e) => more(e, col.id, col.name)}><MoreHorizontal className="icon" /></button>
        </div>;
      })}

      {tags.length > 0 && <>
        <div className="section">Tags</div>
        {shownTags.map((t) => <button key={t.tag} className={`navbtn ${route.kind === 'tag' && route.tag.toLowerCase() === t.tag.toLowerCase() ? 'on' : ''}`} onClick={() => go({ kind: 'tag', tag: t.tag })}>
          <Hash className="icon" /><span className="navname">{t.tag}</span><span className="count">{t.n}</span>
        </button>)}
        {tags.length > 8 && <button className="btn link side-link" onClick={() => { setAllTags(!allTags); setPrefs({ showAllTags: !allTags }); }}>{allTags ? 'Show fewer' : `Show all ${tags.length}`}</button>}
      </>}
    </nav>
    <div className="side-bottom">
      <button className={`navbtn ${route.kind === 'trash' ? 'on' : ''}`} onClick={() => go({ kind: 'trash' })}><Trash2 className="icon" />Trash</button>
      <button className="navbtn" onClick={onSettings}><Gear className="icon" />Settings<span className="count"><kbd>Ctrl ,</kbd></span></button>
    </div>
  </aside>;
}
