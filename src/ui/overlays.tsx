// The small floating parts: right-click menus, the "type a name" box, the "are you sure" box and the toast.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { clearToast, useStore } from '../lib/store.js';

export type MenuEntry = { label: string; icon?: ReactNode; danger?: boolean; hint?: string; on?: boolean; onClick: () => void } | 'sep' | { heading: string };

interface MenuState { x: number; y: number; entries: MenuEntry[] }
let showMenu: (m: MenuState | null) => void = () => {};
/** Opens a menu at the pointer (or under a button: pass its bottom-left corner). */
export const openMenu = (at: { x: number; y: number }, entries: MenuEntry[]) => showMenu({ ...at, entries });
export const menuAt = (e: { currentTarget: Element }) => { const r = e.currentTarget.getBoundingClientRect(); return { x: r.left, y: r.bottom + 4 }; };

interface AskState { title: string; label?: string; initial?: string; ok: string; danger?: boolean; text?: string; input: boolean; done: (v: string | null) => void }
let showAsk: (a: AskState | null) => void = () => {};
/** Asks for a short piece of text. Resolves to null when cancelled. */
export const askText = (title: string, opts: { initial?: string; ok?: string; label?: string } = {}) =>
  new Promise<string | null>((done) => showAsk({ title, initial: opts.initial, label: opts.label, ok: opts.ok ?? 'Save', input: true, done }));
/** Asks yes or no. */
export const confirmBox = (title: string, text: string, ok: string, danger = false) =>
  new Promise<boolean>((done) => showAsk({ title, text, ok, danger, input: false, done: (v) => done(v !== null) }));

export function Overlays() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [ask, setAsk] = useState<AskState | null>(null);
  const [value, setValue] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const { toast } = useStore();
  showMenu = setMenu;
  showAsk = (a) => { setValue(a?.initial ?? ''); setAsk(a); };

  // Keep the menu on screen.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !menu) return;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(menu.x, window.innerWidth - r.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - r.height - 8))}px`;
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return; if (e.type === 'mousedown' && box.current?.contains(e.target as Node)) return; setMenu(null); };
    window.addEventListener('mousedown', close); window.addEventListener('keydown', close); window.addEventListener('resize', close); window.addEventListener('scroll', close, true);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true); };
  }, [menu]);

  const finish = (v: string | null) => { ask?.done(v); setAsk(null); };
  useEffect(() => {
    if (!ask) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); finish(null); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [ask]);

  return <>
    {menu && <div className="menu" ref={box} style={{ left: menu.x, top: menu.y }} role="menu">
      {menu.entries.map((e, i) => e === 'sep' ? <hr key={i} /> : 'heading' in e ? <div className="label" key={i}>{e.heading}</div> :
        <button key={i} role="menuitem" className={`${e.danger ? 'danger' : ''} ${e.on ? 'on' : ''}`} onClick={() => { setMenu(null); e.onClick(); }}>
          {e.icon}{e.label}{e.hint && <span className="hint">{e.hint}</span>}
        </button>)}
    </div>}
    {ask && <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) finish(null); }}>
      <form className="dialog narrow" onSubmit={(e) => { e.preventDefault(); if (!ask.input || value.trim()) finish(ask.input ? value.trim() : ''); }}>
        <header>{ask.title}</header>
        <div className="bodypad stack">
          {ask.text && <div>{ask.text}</div>}
          {ask.input && <input type="text" autoFocus value={value} placeholder={ask.label} aria-label={ask.label ?? ask.title} onChange={(e) => setValue(e.target.value)} style={{ width: '100%' }} />}
        </div>
        <footer><span className="grow" /><button type="button" className="btn" onClick={() => finish(null)}>Cancel</button>
          <button type="submit" className={`btn ${ask.danger ? 'danger' : 'primary'}`} autoFocus={!ask.input} disabled={ask.input && !value.trim()}>{ask.ok}</button></footer>
      </form>
    </div>}
    {toast && <div className={`toast ${toast.kind === 'err' ? 'toast-err' : ''}`} role="status" key={toast.id}>
      {toast.text}{toast.undo && <button className="btn link" onClick={toast.undo}>Undo</button>}
      {toast.kind === 'err' && <button className="btn link" onClick={clearToast}>OK</button>}
    </div>}
  </>;
}
