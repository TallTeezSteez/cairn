// The front door (hooked up? first start? signed in?) and the app's frame: left menu, top bar, list, details panel.
import { useCallback, useEffect, useState } from 'react';
import { api, SIGNED_OUT } from './lib/api.js';
import { parseRoute, routeHash, type Route } from './lib/filter.js';
import { flipTheme } from './lib/prefs.js';
import { loadTrash, resetStore, syncNow, useStore } from './lib/store.js';
import { NotReady, Setup, SignIn } from './ui/Login.js';
import { Overlays } from './ui/overlays.js';
import { Sidebar } from './ui/Sidebar.js';
import { Library } from './ui/Library.js';
import { ItemPanel } from './ui/ItemPanel.js';
import { Settings, type SettingsSection } from './ui/Settings.js';

type Gate = 'loading' | 'offline' | 'notready' | 'setup' | 'signin' | 'in';

export function App() {
  const [gate, setGate] = useState<Gate>('loading');

  const check = useCallback(async () => {
    try {
      const s = await api<{ ready: boolean; setup: boolean; signedIn: boolean }>('auth');
      setGate(!s.ready ? 'notready' : !s.setup ? 'setup' : s.signedIn ? 'in' : 'signin');
    } catch { setGate('offline'); }
  }, []);

  useEffect(() => { void check(); }, [check]);
  useEffect(() => {
    const out = () => { resetStore(); setGate('signin'); };
    window.addEventListener(SIGNED_OUT, out);
    return () => window.removeEventListener(SIGNED_OUT, out);
  }, []);

  if (gate === 'loading') return <div className="gate"><span className="spinner" aria-label="Loading" /></div>;
  if (gate === 'offline') return <div className="gate"><div className="card raised gate-card"><h2>Can't reach Cairn</h2><p className="muted">Check your connection, then try again.</p><button className="btn primary" onClick={() => { setGate('loading'); void check(); }}>Try again</button></div></div>;
  if (gate === 'notready') return <NotReady />;
  if (gate === 'setup') return <><Setup onDone={() => setGate('in')} /><Overlays /></>;
  if (gate === 'signin') return <><SignIn onDone={() => setGate('in')} /><Overlays /></>;
  return <Shell onSignedOut={() => { resetStore(); setGate('signin'); }} />;
}

function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [route, (r) => { location.hash = routeHash(r); }];
}

function Shell({ onSignedOut }: { onSignedOut: () => void }) {
  const store = useStore();
  const [route, go] = useRoute();
  const [openId, setOpenId] = useState<string | null>(null);
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const [drawer, setDrawer] = useState(false);

  // Load once, then keep current: when the window comes back into view, and every minute while it's showing.
  useEffect(() => {
    void syncNow();
    const again = () => { if (document.visibilityState === 'visible') void syncNow(); };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('focus', again);
    const timer = setInterval(again, 60_000);
    return () => { document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again); clearInterval(timer); };
  }, []);

  useEffect(() => { if (route.kind === 'trash') void loadTrash(); setDrawer(false); }, [route.kind, (route as any).id, (route as any).tag]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '');
      if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); setSettings((s) => s ?? 'look'); }
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); flipTheme(); }
      else if (e.key === '/' && !typing && !document.querySelector('.scrim')) { e.preventDefault(); document.getElementById('omnibox')?.focus(); }
      else if (e.key === 'Escape' && !document.querySelector('.scrim')) { if (typing) (e.target as HTMLElement).blur(); else { setOpenId(null); setDrawer(false); } }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const open = openId ? [...store.items, ...store.trash].find((i) => i.id === openId) ?? null : null;

  return <div className={`app shell ${drawer ? 'drawer-open' : ''} ${open ? 'has-panel' : ''}`}>
    <Sidebar route={route} go={go} onSettings={() => setSettings('look')} />
    <div className="drawer-scrim" onClick={() => setDrawer(false)} />
    <Library route={route} go={go} openId={openId} onOpen={setOpenId} onMenu={() => setDrawer(true)} />
    {open && <ItemPanel item={open} onClose={() => setOpenId(null)} go={go} />}
    {settings && <Settings section={settings} onSection={setSettings} onClose={() => setSettings(null)} onSignedOut={onSignedOut} />}
    <Overlays />
  </div>;
}
