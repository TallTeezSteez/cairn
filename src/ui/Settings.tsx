// The settings window, built to theme/SETTINGS.md: sections on the left, rows on the right, every change applies at once.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Info, Palette, Upload, UserRound, X } from 'lucide-react';
import type { ImportRow } from '../../shared/types.js';
import { toBookmarksHtml, toCsv } from '../../shared/export.js';
import { readImportFile } from '../../shared/raindrop.js';
import { api } from '../lib/api.js';
import { applyTheme, findTheme, getPrefs, THEMES, type Theme } from '../lib/prefs.js';
import { importRows, toast, useStore } from '../lib/store.js';

export type SettingsSection = 'look' | 'import' | 'export' | 'account' | 'about';
const SECTIONS: { id: SettingsSection; name: string; icon: typeof Palette }[] = [
  { id: 'look', name: 'Look', icon: Palette },
  { id: 'import', name: 'Import', icon: Download },
  { id: 'export', name: 'Export', icon: Upload },
  { id: 'account', name: 'Account', icon: UserRound },
  { id: 'about', name: 'About', icon: Info },
];

export function Settings({ section, onSection, onClose, onSignedOut }: { section: SettingsSection; onSection: (s: SettingsSection) => void; onClose: () => void; onSignedOut: () => void }) {
  // Escape closes it (when the cursor is inside; theme/dialog-keys.js covers the case where it's behind the window).
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && document.querySelectorAll('.scrim').length === 1) onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="dialog settings" role="dialog" aria-label="Settings">
      <header>Settings <span className="grow" /> <button className="iconbtn" aria-label="Close settings" onClick={onClose}><X className="icon" /></button></header>
      <div className="cols">
        <nav>{SECTIONS.map((s) => <button key={s.id} className={`navbtn ${section === s.id ? 'on' : ''}`} onClick={() => onSection(s.id)}><s.icon className="icon" />{s.name}</button>)}</nav>
        <div className="setpane">
          {section === 'look' && <Look />}
          {section === 'import' && <Import />}
          {section === 'export' && <Export />}
          {section === 'account' && <Account onSignedOut={onSignedOut} />}
          {section === 'about' && <About />}
        </div>
      </div>
    </div>
  </div>;
}

function ThemeCard({ t, picked, onPick }: { t: Theme; picked: boolean; onPick: () => void }) {
  const s = t.swatch;
  const vars = { '--tg': s.ground, '--tp': s.panel, '--ts': s.surface, '--tl': s.line, '--ti': s.ink, '--tm': s.muted, '--ta': s.accent } as React.CSSProperties;
  return <button type="button" className={`themecard ${picked ? 'on' : ''}`} aria-pressed={picked} style={vars} onClick={onPick}>
    <span className="themeprev"><span className="tside"><i /><i /><i /></span><span className="tpane"><i /><i /><i /><b /></span></span>
    <span className="themename">{t.name}</span><span className="themeabout">{t.about}</span>
  </button>;
}

function Look() {
  const [theme, setTheme] = useState(getPrefs().theme);
  const [filter, setFilter] = useState<'all' | 'dark' | 'light'>('all');
  const shown = THEMES.filter((t) => filter === 'all' || t.mode === filter);
  return <>
    <h3>Look</h3>
    <div className="field"><label>Theme <div className="hint">Pick a theme and the whole app follows it. Ctrl+Shift+L flips between your last dark and last light one.</div></label> <span className="muted">{findTheme(theme).name}</span></div>
    <div className="themepick">
      <div className="themebar">
        <div className="segmented">{(['all', 'dark', 'light'] as const).map((f) => <button key={f} type="button" className={f === filter ? 'on' : ''} onClick={() => setFilter(f)}>{f[0].toUpperCase() + f.slice(1)}</button>)}</div>
        <span className="hint">{shown.length} themes</span>
      </div>
      <div className="themegrid">{shown.map((t) => <ThemeCard key={t.id} t={t} picked={t.id === theme} onPick={() => { applyTheme(t.id); setTheme(t.id); }} />)}</div>
    </div>
  </>;
}

function Import() {
  const { items } = useStore();
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; rows: ImportRow[] } | null>(null);
  const [err, setErr] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState<{ added: number; skipped: number; bad: number } | null>(null);
  const folders = useMemo(() => new Set((file?.rows ?? []).map((r) => r.folder).filter((f) => f && !/^unsorted$/i.test(f))).size, [file]);

  const read = async (f: File | undefined) => {
    setErr(''); setDone(null); setFile(null);
    if (!f) return;
    if (f.size > 40_000_000) { setErr('That file is over 40 MB. A Raindrop backup is usually far smaller. Is it the right file?'); return; }
    try {
      const rows = readImportFile(f.name, await f.text());
      if (!rows.length) { setErr('No bookmarks were found in that file.'); return; }
      setFile({ name: f.name, rows });
    } catch (e: any) { setErr(e?.message ?? 'That file couldn\'t be read.'); }
  };

  const run = async () => {
    if (!file) return;
    setProgress(0); setErr('');
    try { setDone(await importRows(file.rows, /raindrop/i.test(file.name) ? 'raindrop' : 'import', setProgress)); setFile(null); }
    catch (e: any) { setErr(`${e?.message ?? 'The import stopped.'} What was already sent is saved; run it again to pick up the rest.`); }
    finally { setProgress(null); }
  };

  return <>
    <h3>Import</h3>
    <p className="muted">Bring your bookmarks in from Raindrop (or any browser's bookmarks file). Folders become collections; tags, notes, favorites and highlights come along. Anything already in Cairn is skipped, so running it twice is safe.</p>
    <h4>From Raindrop</h4>
    <ol className="steps">
      <li>Open <b>app.raindrop.io</b> → <b>Settings</b> → <b>Backups</b> → <b>Create new backup</b>.</li>
      <li>Download the <b>CSV</b> file when it's ready.</li>
      <li>Choose that file here.</li>
    </ol>
    <div className="field">
      <label>Backup file <div className="hint">{file ? `${file.name}: ${file.rows.length.toLocaleString()} bookmarks${folders ? ` in ${folders} folder${folders === 1 ? '' : 's'}` : ''}` : 'A .csv from Raindrop, or a bookmarks .html file'}</div></label>
      <input ref={pick} type="file" accept=".csv,.html,.htm,text/csv,text/html" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      <button className="btn" disabled={progress !== null} onClick={() => pick.current?.click()}>{file ? 'Choose another…' : 'Choose file…'}</button>
    </div>
    {file && progress === null && <div className="field"><label>Ready <div className="hint">Nothing is fetched from the web. Links come in as plain bookmarks; you can get the article text for any of them later.</div></label>
      <button className="btn primary" onClick={() => void run()}>Import {file.rows.length.toLocaleString()} bookmarks</button></div>}
    {progress !== null && file && <div className="stack import-run"><div className="progress"><i style={{ width: `${Math.round((progress / file.rows.length) * 100)}%` }} /></div>
      <div className="muted">Importing… {progress.toLocaleString()} of {file.rows.length.toLocaleString()}. Keep this window open.</div></div>}
    {done && <div className="notice ok"><Check className="icon" /><div><b>Done.</b> Added {done.added.toLocaleString()}.{done.skipped > 0 && ` Skipped ${done.skipped.toLocaleString()} already in Cairn.`}{done.bad > 0 && ` ${done.bad.toLocaleString()} had no usable web address.`}</div></div>}
    {err && <div className="notice err" role="alert">{err}</div>}
    <div className="field"><label>In Cairn now</label><span className="muted">{items.length.toLocaleString()} bookmarks</span></div>
  </>;
}

/** Saves text as a file on this device. */
function saveFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Export() {
  const { loaded, items, collections, highlights } = useStore();
  const day = new Date().toISOString().slice(0, 10);
  const off = !loaded || !items.length;
  return <>
    <h3>Export</h3>
    <p className="muted">Save a copy of your bookmarks on this device. Nothing in Cairn changes. The Trash and the saved text of articles aren't included.</p>
    <div className="field"><label>Everything <div className="hint">A .csv with links, collections, tags, notes, favorites and highlights. Opens in Excel.</div></label>
      <button className="btn" disabled={off} onClick={() => saveFile(`cairn-bookmarks-${day}.csv`, toCsv(items, collections, highlights), 'text/csv;charset=utf-8')}>Save .csv</button></div>
    <div className="field"><label>For a browser <div className="hint">An .html file that Brave, Safari and other browsers can import, folders included.</div></label>
      <button className="btn" disabled={off} onClick={() => saveFile(`cairn-bookmarks-${day}.html`, toBookmarksHtml(items, collections), 'text/html;charset=utf-8')}>Save .html</button></div>
    <div className="field"><label>In Cairn now</label><span className="muted">{items.length.toLocaleString()} bookmarks</span></div>
  </>;
}

function Account({ onSignedOut }: { onSignedOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(''), [next, setNext] = useState(''), [again, setAgain] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== again) { setErr('The two new passwords don\'t match.'); return; }
    setBusy(true); setErr('');
    try { await api('auth', { body: { action: 'password', current: cur, next } }); toast('Password changed. Other devices were signed out.'); setOpen(false); setCur(''); setNext(''); setAgain(''); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const signOut = async () => { try { await api('auth', { body: { action: 'logout' } }); } finally { onSignedOut(); } };
  return <>
    <h3>Account</h3>
    <div className="field"><label>Password <div className="hint">Changing it signs every other device out.</div></label><button className="btn" onClick={() => setOpen(!open)}>{open ? 'Cancel' : 'Change…'}</button></div>
    {open && <form className="stack pwform" onSubmit={change}>
      <label className="lbl">Current password<input type="password" required autoFocus value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></label>
      <label className="lbl">New password<input type="password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></label>
      <label className="lbl">New password again<input type="password" required minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" /></label>
      {err && <div className="notice err" role="alert">{err}</div>}
      <div><button className="btn primary" disabled={busy}>{busy ? 'Changing…' : 'Change password'}</button></div>
    </form>}
    <div className="field"><label>This device <div className="hint">You stay signed in for 90 days.</div></label><button className="btn" onClick={() => void signOut()}>Sign out</button></div>
  </>;
}

function About() {
  return <>
    <h3>About</h3>
    <div className="field"><label>Cairn <div className="hint">Your bookmarks and read-it-later, in one place you own.</div></label><span className="pill">version {__APP_VERSION__}</span></div>
    <div className="field"><label>Shortcuts <div className="hint">Press <kbd>/</kbd> to jump to the box. Paste a link anywhere to save it. <kbd>Ctrl ,</kbd> opens Settings. <kbd>Ctrl Shift L</kbd> flips light and dark. Right-click a bookmark or a collection for more.</div></label></div>
    <div className="field"><label>Built with <div className="hint">Defuddle (MIT) cleans up articles. Icons by Lucide (ISC). Fonts: IBM Plex (OFL).</div></label></div>
  </>;
}
