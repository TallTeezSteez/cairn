// The main area: the box on top (paste a link to save, or type to search), then the list in one of three views.
import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import { AlignJustify, Archive, Bookmark, Clock, FileText, Highlighter, LayoutGrid, List, Menu as MenuIcon, MoreHorizontal, Plus, RefreshCw, Search, Star, X } from 'lucide-react';
import type { Collection, Item } from '../../shared/types.js';
import { looksLikeUrl } from '../../shared/url.js';
import { moveId, niceDate, readTime, routeKey, visible, type Route } from '../lib/filter.js';
import { getPrefs, onPrefs, setPrefs, type CardSize, type Sort, type View } from '../lib/prefs.js';
import { patchItems, saveLink, searchServer, setOrder, syncNow, toast, useStore } from '../lib/store.js';
import { DRAG_TYPE } from './Sidebar.js';
import { itemMenu, renameItem, type Reorder } from './itemActions.js';
import { SiteIcon } from './SiteIcon.js';
import { menuAt } from './overlays.js';

const TITLES: Record<string, string> = { inbox: 'Inbox', later: 'Later', favorites: 'Favorites', archive: 'Archive', all: 'All bookmarks', trash: 'Trash' };
const EMPTY: Record<string, [string, string]> = {
  inbox: ['Your Inbox is empty', 'Paste a link in the box above to save it. New saves land here until you file them.'],
  later: ['Nothing set aside for later', 'Use the clock on any bookmark to put it here.'],
  favorites: ['No favorites yet', 'Star a bookmark to keep it one click away.'],
  archive: ['Nothing archived', 'Things you\'re done with go here. They stay searchable.'],
  all: ['No bookmarks yet', 'Paste a link in the box above, or bring your Raindrop bookmarks in from Settings → Import.'],
  trash: ['The Trash is empty', 'Deleted bookmarks wait here so nothing is lost by accident.'],
  collection: ['This collection is empty', 'Drag bookmarks onto it in the left menu, or use Move to a collection.'],
  tag: ['Nothing has this tag', 'Tags are added in a bookmark\'s details.'],
  search: ['Nothing matched', 'Search looks at titles, sites, tags, your notes and the full article text.'],
};

function usePrefs() {
  const [, tick] = useState(0);
  useEffect(() => onPrefs(() => tick((n) => n + 1)), []);
  return getPrefs();
}

export function Library({ route, go, openId, onOpen, onMenu }: { route: Route; go: (r: Route) => void; openId: string | null; onOpen: (id: string | null) => void; onMenu: () => void }) {
  const store = useStore();
  const prefs = usePrefs();
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ q: string; ids: string[] }>({ q: '', ids: [] });
  const [limit, setLimit] = useState(150);
  const more = useRef<HTMLDivElement>(null);
  const isUrl = looksLikeUrl(text);
  const query = isUrl ? '' : text.trim();
  // Each list remembers its own sort. "My order" is the hand-picked one (not for the Trash).
  const key = routeKey(route);
  const picked = (key && prefs.sortBy[key]) || prefs.sort;
  const sort: Sort = picked === 'custom' && !key ? 'saved' : picked;
  const order = key ? store.orders[key] : undefined;
  const arranging = sort === 'custom' && !query;
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  const dragging = useRef<string | null>(null);

  // Full-text search on the server, a beat after typing stops. Local matches show right away meanwhile.
  useEffect(() => {
    if (query.length < 2) return;
    let stale = false;
    const t = setTimeout(async () => { const ids = await searchServer(query); if (!stale) setFound({ q: query, ids }); }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [query]);

  const list = useMemo(
    () => visible(route.kind === 'trash' ? store.trash : store.items, route, { text: route.kind === 'trash' ? '' : query, sort, order, collections: store.collections, found: found.q === query ? found.ids : [] }),
    [store.items, store.trash, store.collections, route, query, sort, order, found],
  );
  useEffect(() => { setLimit(150); }, [route, query, sort]);

  const pickSort = (s: Sort) => { if (key) setPrefs({ sortBy: { ...prefs.sortBy, [key]: s } }); else setPrefs({ sort: s }); };
  // Rearranging saves the whole list's order as it now stands (so things never placed before get a spot too).
  const reorder = (id: string, to: Parameters<typeof moveId>[2]) => {
    if (!key) return;
    const ids = list.map((i) => i.id);
    const next = moveId(ids, id, to);
    if (next.some((x, n) => x !== ids[n])) void setOrder(key, next);
  };
  const overRow = (e: DragEvent, id: string) => {
    if (!arranging || !dragging.current || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const r = e.currentTarget.getBoundingClientRect();
    // Cards sit side by side, so left / right decides; rows stack, so top / bottom does.
    const after = prefs.view === 'cards' ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
    if (drop?.id !== id || drop.after !== after) setDrop({ id, after });
  };
  const dropRow = (e: DragEvent, id: string) => {
    const moved = dragging.current;
    const at = drop;
    setDrop(null); dragging.current = null;
    if (!arranging || !moved || !at) return;
    e.preventDefault();
    if (moved !== id) reorder(moved, { target: id, after: at.after });
  };

  // Draw more rows as the bottom comes into view (thousands of bookmarks stay quick).
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((n) => n + 150); }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [list.length > limit]);

  const save = async (url: string) => {
    setText('');
    await saveLink(url, { collection_id: route.kind === 'collection' ? route.id : undefined, tags: route.kind === 'tag' ? [route.tag] : undefined });
  };

  // Ctrl+V anywhere outside a text box saves the link on the clipboard.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '') || document.querySelector('.scrim')) return;
      const t = e.clipboardData?.getData('text/plain')?.trim() ?? '';
      if (looksLikeUrl(t)) { e.preventDefault(); void save(t); }
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  });

  const colName = route.kind === 'collection' ? store.collections.find((c) => c.id === route.id)?.name ?? 'Collection' : '';
  const title = query ? `Search: ${query}` : route.kind === 'collection' ? colName : route.kind === 'tag' ? `#${route.tag}` : TITLES[route.kind];
  const [emptyHead, emptyText] = EMPTY[query ? 'search' : route.kind];
  const byId = useMemo(() => new Map(store.collections.map((c) => [c.id, c])), [store.collections]);
  const hl = useMemo(() => { const m = new Map<string, number>(); for (const h of store.highlights) if (h.item_id) m.set(h.item_id, (m.get(h.item_id) ?? 0) + 1); return m; }, [store.highlights]);

  return <main className="main">
    <div className="topbar">
      <button className="iconbtn menu-btn" aria-label="Menu" onClick={onMenu}><MenuIcon className="icon" /></button>
      <form className="searchbox omni" onSubmit={(e) => { e.preventDefault(); if (isUrl) void save(text.trim()); }}>
        {isUrl ? <Plus className="icon" /> : <Search className="icon" />}
        <input id="omnibox" className="bare" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a link to save, or search" aria-label="Paste a link to save, or search" autoComplete="off" spellCheck={false} />
        {text && <button type="button" className="iconbtn" aria-label="Clear" onClick={() => setText('')}><X className="icon" /></button>}
      </form>
      {isUrl && <button className="btn primary" onClick={() => void save(text.trim())}>Save</button>}
      <div className="segmented view-switch" role="group" aria-label="View">
        {([['list', List, 'List'], ['cards', LayoutGrid, 'Cards'], ['compact', AlignJustify, 'Compact']] as [View, typeof List, string][]).map(([v, Icon, name]) =>
          <button key={v} className={prefs.view === v ? 'on' : ''} data-tip={name} aria-label={name} aria-pressed={prefs.view === v} onClick={() => setPrefs({ view: v })}><Icon className="icon" /></button>)}
      </div>
      <button className="iconbtn" data-tip="Check for changes" aria-label="Check for changes" onClick={() => void syncNow().then(() => toast('Up to date.'))}><RefreshCw className={`icon ${store.syncing ? 'spin' : ''}`} /></button>
    </div>

    <div className="list-head">
      <h1>{title}</h1>
      {store.loaded && <span className="muted">{list.length === 1 ? '1 bookmark' : `${list.length.toLocaleString()} bookmarks`}</span>}
      {query && <button className="btn link" onClick={() => setText('')}>Clear search</button>}
      {route.kind === 'trash' && list.length > 0 && <span className="muted">· Use ⋯ → Put back to restore one.</span>}
      {arranging && list.length > 1 && <span className="muted">· Drag to rearrange</span>}
      <span className="grow" />
      {prefs.view === 'cards' && <div className="segmented card-size" role="group" aria-label="Card size">
        {([['s', 'S', 'Small cards'], ['m', 'M', 'Medium cards'], ['l', 'L', 'Large cards']] as [CardSize, string, string][]).map(([v, letter, name]) =>
          <button key={v} className={prefs.cardSize === v ? 'on' : ''} data-tip={name} aria-label={name} aria-pressed={prefs.cardSize === v} onClick={() => setPrefs({ cardSize: v })}>{letter}</button>)}
      </div>}
      {route.kind !== 'trash' && <select className="sort" aria-label="Sort by" value={sort} onChange={(e) => pickSort(e.target.value as Sort)}>
        <option value="saved">Newest first</option><option value="title">Title A to Z</option><option value="site">By site</option><option value="custom">My order</option>
      </select>}
    </div>

    <div className="list-scroll">
      {!store.loaded ? <div className="empty"><span className="spinner" aria-label="Loading" /></div>
        : list.length === 0 ? <div className="empty"><div><Bookmark className="icon empty-icon" /><h2>{emptyHead}</h2><div>{emptyText}</div></div></div>
        : <div className={`items view-${prefs.view} ${prefs.view === 'cards' ? `cards-${prefs.cardSize}` : ''} ${arranging ? 'arranging' : ''}`} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }}>
          {list.slice(0, limit).map((it) => <Row key={it.id} item={it} view={prefs.view} open={openId === it.id} onOpen={() => onOpen(openId === it.id ? null : it.id)}
            dropMark={drop?.id === it.id && dragging.current !== it.id ? (drop.after ? 'after' : 'before') : undefined}
            onDragBegin={() => { dragging.current = it.id; }} onDragDone={() => { dragging.current = null; setDrop(null); }} onOver={(e) => overRow(e, it.id)} onDropOn={(e) => dropRow(e, it.id)}
            reorder={arranging ? (how) => reorder(it.id, how) : undefined}
            go={go} collection={it.collection_id ? byId.get(it.collection_id) : undefined} highlights={hl.get(it.id) ?? 0} collections={store.collections} showStatus={!!query || !['inbox', 'later', 'archive', 'trash'].includes(route.kind)} />)}
          {list.length > limit && <div ref={more} className="more"><span className="spinner" /></div>}
        </div>}
    </div>
  </main>;
}

const STATUS_NAME = { inbox: 'Inbox', later: 'Later', archive: 'Archive' } as const;

function Row({ item, view, open, onOpen, go, collection, highlights, collections, showStatus, dropMark, onDragBegin, onDragDone, onOver, onDropOn, reorder }: {
  item: Item; view: View; open: boolean; onOpen: () => void; go: (r: Route) => void; collection?: Collection; highlights: number; collections: Collection[]; showStatus: boolean;
  dropMark?: 'before' | 'after'; onDragBegin: () => void; onDragDone: () => void; onOver: (e: DragEvent) => void; onDropOn: (e: DragEvent) => void; reorder?: Reorder;
}) {
  const stop = (fn: () => void) => (e: MouseEvent) => { e.stopPropagation(); fn(); };
  const drag = (e: DragEvent) => { onDragBegin(); e.dataTransfer.setData(DRAG_TYPE, JSON.stringify([item.id])); e.dataTransfer.setData('text/uri-list', item.url); e.dataTransfer.effectAllowed = 'copyMove'; };
  const time = readTime(item.words);
  const gone = !!item.deleted_at;


  const meta = <div className="meta">
    <span className="site">{item.site}</span>
    {time && <span>{time}</span>}
    <span>{niceDate(item.saved_at)}</span>
    {showStatus && !gone && <span>{STATUS_NAME[item.status]}</span>}
    {collection && <button className="metalink" onClick={stop(() => go({ kind: 'collection', id: collection.id }))}>{collection.name}</button>}
    {highlights > 0 && <span className="hl"><Highlighter className="icon" />{highlights}</span>}
    {item.tags.map((t) => <button key={t} className="tag" onClick={stop(() => go({ kind: 'tag', tag: t }))}>#{t}</button>)}
  </div>;

  const acts = <div className="acts">
    {!gone && <>
      <button className={`iconbtn small ${item.favorite ? 'on' : ''}`} data-tip={item.favorite ? 'Remove from Favorites' : 'Favorite'} aria-label="Favorite" aria-pressed={item.favorite}
        onClick={stop(() => void patchItems([item.id], { favorite: !item.favorite }))}><Star className="icon" fill={item.favorite ? 'currentColor' : 'none'} /></button>
      {item.status !== 'later' && <button className="iconbtn small" data-tip="Read later" aria-label="Read later" onClick={stop(() => void patchItems([item.id], { status: 'later' }).then((ok) => { if (ok) toast('Moved to Later.'); }))}><Clock className="icon" /></button>}
      {item.status !== 'archive' && <button className="iconbtn small" data-tip="Archive" aria-label="Archive" onClick={stop(() => void patchItems([item.id], { status: 'archive' }).then((ok) => { if (ok) toast('Archived.'); }))}><Archive className="icon" /></button>}
    </>}
    <button className="iconbtn small" aria-label="More" onClick={(e) => { e.stopPropagation(); itemMenu(menuAt(e), item, collections, reorder); }}><MoreHorizontal className="icon" /></button>
  </div>;

  return <article className={`item ${open ? 'open' : ''} ${item.favorite ? 'fav' : ''} ${dropMark ? `drop-${dropMark}` : ''}`} draggable={!gone} onDragStart={drag} onDragEnd={onDragDone}
    onDragOver={onOver} onDrop={onDropOn} onClick={onOpen}
    onContextMenu={(e) => { e.preventDefault(); itemMenu({ x: e.clientX, y: e.clientY }, item, collections, reorder); }}
    tabIndex={0} onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter') onOpen(); else if (e.key === 'F2' && !gone) { e.preventDefault(); void renameItem(item); } }}>
    <SiteIcon item={item} size={view === 'compact' ? 'mini' : view === 'cards' ? 'card' : 'row'} />
    <div className="body">
      <div className="title">{item.kind === 'article' && view !== 'cards' && <FileText className="icon kind" aria-label="Article" />}{item.title || item.url}</div>
      {view !== 'compact' && item.excerpt && <div className="excerpt">{item.excerpt}</div>}
      {meta}
    </div>
    {acts}
  </article>;
}
