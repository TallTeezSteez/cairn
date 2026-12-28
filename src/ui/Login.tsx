// The screens before the app: not hooked up yet, first start (set a password), and sign in.
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api.js';

export function Brand({ big = false }: { big?: boolean }) {
  return <div className={`brand ${big ? 'brand-big' : ''}`}><img src="/icon.svg" alt="" width={big ? 44 : 22} height={big ? 44 : 22} />Cairn</div>;
}

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="gate"><div className="card raised gate-card">{children}</div></div>;
}

export function NotReady() {
  return <Frame>
    <Brand big />
    <h2>Cairn isn't hooked up yet</h2>
    <p className="muted">Two things have to be set in Vercel before the first start:</p>
    <ol className="steps">
      <li>A database: <b>Storage</b> → <b>Create Database</b> → <b>Neon</b>, connected to this project. That adds <code>DATABASE_URL</code>.</li>
      <li>A setup key: <b>Settings</b> → <b>Environment Variables</b> → add <code>CAIRN_SECRET</code> (16 characters or more, from 1Password's generator).</li>
    </ol>
    <p className="muted">Then redeploy and reload this page.</p>
    <button className="btn" onClick={() => location.reload()}>Check again</button>
  </Frame>;
}

export function Setup({ onDone }: { onDone: () => void }) {
  const [secret, setSecret] = useState(''), [pw, setPw] = useState(''), [again, setAgain] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw !== again) { setErr('The two passwords don\'t match.'); return; }
    setBusy(true); setErr('');
    try { await api('auth', { body: { action: 'setup', secret, password: pw } }); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return <Frame>
    <Brand big />
    <h2>First start</h2>
    <p className="muted">Set the password you'll sign in with. The setup key is the <code>CAIRN_SECRET</code> value you saved in 1Password; it's only asked for this once.</p>
    <form className="stack" onSubmit={submit}>
      <label className="lbl">Setup key<input type="password" autoFocus required value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" /></label>
      <label className="lbl">New password<input type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></label>
      <label className="lbl">Password again<input type="password" required minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" /></label>
      {err && <div className="notice err" role="alert">{err}</div>}
      <button className="btn primary large" disabled={busy}>{busy ? 'Setting up…' : 'Set password and open Cairn'}</button>
    </form>
  </Frame>;
}

export function SignIn({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await api('auth', { body: { action: 'login', password: pw } }); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return <Frame>
    <Brand big />
    <form className="stack" onSubmit={submit}>
      <label className="lbl">Password<input type="password" autoFocus required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></label>
      {err && <div className="notice err" role="alert">{err}</div>}
      <button className="btn primary large" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </Frame>;
}
