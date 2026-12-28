// The details panel for one bookmark: title, where it's filed, tags, your note, and what you can do with it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink, FileDown, RotateCcw, Star, Trash2, X } from 'lucide-react';
import type { Item } from '../../shared/types.js';
import { cleanTags } from '../../shared/types.js';
import { flatten, niceDate, readTime, tagCounts, tree, type Route } from '../lib/filter.js';
import { patchItems, refetch, toast, trashItems, useStore } from '../lib/store.js';
import { copyLink, openOriginal } from './itemActions.js';

export function ItemPanel({ item, onClose, go }: { item: Item; onClose: () => void; go: (r: Route) => void }) {
  const store = useStore();
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);
  const [tagText, setTagText] = useState('');
  const [noImg, setNoImg] = useState(false);
  const titleBox = useRef<HTMLTextAreaElement>(null);
  const gone = !!item.deleted_at;
  const busy = store.busy.includes(item.id);

  // A different bookmark, or a change from another device: show its text. (Typing isn't interrupted: these only change on save.)
  useEffect(() => { setTitle(item.title); setNote(item.note); setTagText(''); setNoImg(false); }, [item.id]);
  useEffect(() => { setTitle(item.title); }, [item.title]);
  useEffect(() => { setNote(item.note); }, [item.note]);
  useEffect(() => { const el = titleBox.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }, [title, item.id]);

  const options = useMemo(() => flatten(tree(store.collections)), [store.collections]);
  const known = useMemo(() => tagCounts(store.items).map((t) => t.tag), [store.items]);
  const highlights = useMemo(() => store.highlights.filter((h) => h.item_id === item.id), [store.highlights, item.id]);

  const saveTitle = () => { const t = title.trim(); if (t && t !== item.title) void patchItems([item.id], { title: t }); else setTitle(item.title); };
  const saveNote = () => { if (note !== item.note) void patchItems([item.id], { note }); };
  const addTags = (raw: string) => {
    const next = cleanTags([...item.tags, ...raw.split(',')]);
    setTagText('');
    if (next.length !== item.tags.length) void patchItems([item.id], { tags: next });
  };
  const dropTag = (t: string) => void patchItems([item.id], { tags: item.tags.filter((x) => x !== t) });

  return <aside className="panel" aria-label="Details">
    <header className="panel-head">
      <b>Details</b><span className="grow" />
      {!gone && <button className={`iconbtn ${item.favorite ? 'on' : ''}`} data-tip={item.favorite ? 'Remove from Favorites' : 'Favorite'} aria-label="Favorite" aria-pressed={item.favorite}
        onClick={() => void patchItems([item.id], { favorite: !item.favorite })}><Star className="icon" fill={item.favorite ? 'currentColor' : 'none'} /></button>}
      <button className="iconbtn" aria-label="Close details" onClick={onClose}><X className="icon" /></button>
    </header>
    <div className="panel-body">
      {item.cover && !noImg && <img className="panel-cover" src={item.cover} alt="" referrerPolicy="no-referrer" onError={() => setNoImg(true)} />}
      <textarea ref={titleBox} className="panel-title bare" rows={1} value={title} disabled={gone} aria-label="Title" onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
      <div className="panel-meta muted">
        {[item.site, item.author, readTime(item.words) && `${readTime(item.words)} read`, `saved ${niceDate(item.saved_at)}`].filter(Boolean).join(' · ')}
      </div>
      <div className="cluster">
        <button className="btn primary" onClick={() => openOriginal(item)}><ExternalLink className="icon" />Open original</button>
        <button className="btn" onClick={() => void copyLink(item)}><Copy className="icon" />Copy link</button>
      </div>

      {gone ? <div className="notice warn">This bookmark is in the Trash.</div> : <>
        <div className="fieldlabel">List</div>
        <div className="segmented wide" role="group" aria-label="List">
          {(['inbox', 'later', 'archive'] as const).map((s) => <button key={s} className={item.status === s ? 'on' : ''} aria-pressed={item.status === s} onClick={() => void patchItems([item.id], { status: s })}>{s === 'inbox' ? 'Inbox' : s === 'later' ? 'Later' : 'Archive'}</button>)}
        </div>

        <div className="fieldlabel">Collection</div>
        <select value={item.collection_id ?? ''} aria-label="Collection" onChange={(e) => void patchItems([item.id], { collection_id: e.target.value || null })} style={{ width: '100%' }}>
          <option value="">No collection</option>
          {options.map((n) => <option key={n.collection.id} value={n.collection.id}>{' '.repeat(n.depth)}{n.collection.name}</option>)}
        </select>

        <div className="fieldlabel">Tags</div>
        <div className="cluster tags-edit">
          {item.tags.map((t) => <span key={t} className="chip" onClick={() => go({ kind: 'tag', tag: t })}>#{t}
            <button aria-label={`Remove tag ${t}`} onClick={(e) => { e.stopPropagation(); dropTag(t); }}><X className="icon" /></button></span>)}
          <input type="text" list="known-tags" value={tagText} placeholder="Add a tag" aria-label="Add a tag" onChange={(e) => { if (e.target.value.endsWith(',')) addTags(e.target.value); else setTagText(e.target.value); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && tagText.trim()) { e.preventDefault(); addTags(tagText); } else if (e.key === 'Backspace' && !tagText && item.tags.length) dropTag(item.tags[item.tags.length - 1]); }}
            onBlur={() => { if (tagText.trim()) addTags(tagText); }} />
          <datalist id="known-tags">{known.filter((t) => !item.tags.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
        </div>

        <div className="fieldlabel">Note</div>
        <textarea value={note} placeholder="Why you saved it, or what to remember" aria-label="Note" onChange={(e) => setNote(e.target.value)} onBlur={saveNote} style={{ width: '100%' }} />
      </>}

      {item.excerpt && <><div className="fieldlabel">About</div><div className="muted">{item.excerpt}</div></>}

      {highlights.length > 0 && <>
        <div className="fieldlabel">Highlights</div>
        <div className="stack">{highlights.map((h) => <blockquote key={h.id} className="quote">{h.quote}{h.note && <div className="muted">{h.note}</div>}</blockquote>)}</div>
      </>}

      {!gone && item.kind === 'bookmark' && <div className="card getit">
        <div><b>Saved as a plain bookmark</b><div className="muted">Only the link is kept. Get the article text to search inside it and keep a copy if the page ever disappears.</div></div>
        <button className="btn soft" disabled={busy} onClick={() => void refetch(item.id)}>{busy ? <span className="spinner" /> : <FileDown className="icon" />}Get the article text</button>
      </div>}
    </div>
    <footer className="panel-foot">
      {gone
        ? <button className="btn" onClick={() => void patchItems([item.id], { deleted: false }).then((ok) => { if (ok) toast('Put back.'); })}><RotateCcw className="icon" />Put back</button>
        : <button className="btn ghost" onClick={() => { void trashItems([item.id]); onClose(); }}><Trash2 className="icon" />Delete</button>}
    </footer>
  </aside>;
}
