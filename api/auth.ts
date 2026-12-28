// Sign-in, first-start setup, sign-out and changing the password.
import { hasDb, ready, setSetting } from './_lib/db.js';
import { answer, bad, body, fail, hit, json, sameOrigin, str, tooMany, who } from './_lib/http.js';
import { checkPassword, getAccount, hashPassword, hasSecret, makeSession, readSession, secretMatches, sessionCookie, SESSION_DAYS } from './_lib/auth.js';

const signedIn = (pwv: number) => ({ 'set-cookie': sessionCookie(makeSession(pwv), SESSION_DAYS * 86400) });

/** What the opening screen needs to know: is Cairn hooked up, is there a password yet, am I signed in. */
export const GET = (req: Request) => answer(async () => {
  if (!hasDb() || !hasSecret()) return json({ ready: false, setup: false, signedIn: false });
  await ready();
  const acct = await getAccount();
  const s = readSession(req);
  return json({ ready: true, setup: !!acct, signedIn: !!acct && !!s && s.pwv === acct.pwv });
});

export const POST = (req: Request) => answer(async () => {
  if (!sameOrigin(req)) return bad('That request came from somewhere else.', 403);
  const b = await body(req, 4000);
  if (b.action === 'logout') return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  await ready();
  const acct = await getAccount();
  const key = who(req, 'signin');

  if (b.action === 'setup') {
    if (acct) throw fail('Cairn already has a password. Sign in instead.', 409);
    if (await tooMany(key, 5, 10)) throw fail('Too many tries. Wait 10 minutes and try again.', 429);
    if (!secretMatches(str(b.secret, 500))) { await hit(key); throw fail('That setup key doesn\'t match CAIRN_SECRET in Vercel.', 403); }
    const pw = str(b.password, 200);
    if (pw.length < 8) throw fail('Use a password with 8 characters or more.', 400);
    await setSetting('account', { hash: hashPassword(pw), pwv: 1 });
    return json({ ok: true }, 200, signedIn(1));
  }

  if (b.action === 'login') {
    if (!acct) throw fail('Cairn has no password yet. Finish the first-start screen.', 409);
    if (await tooMany(key, 5, 10)) throw fail('Too many tries. Wait 10 minutes and try again.', 429);
    if (!checkPassword(str(b.password, 200), acct.hash)) { await hit(key); throw fail('Wrong password.', 401); }
    return json({ ok: true }, 200, signedIn(acct.pwv));
  }

  if (b.action === 'password') {
    const s = readSession(req);
    if (!acct || !s || s.pwv !== acct.pwv) throw fail('Please sign in.', 401);
    if (await tooMany(key, 5, 10)) throw fail('Too many tries. Wait 10 minutes and try again.', 429);
    if (!checkPassword(str(b.current, 200), acct.hash)) { await hit(key); throw fail('The current password is wrong.', 401); }
    const next = str(b.next, 200);
    if (next.length < 8) throw fail('Use a password with 8 characters or more.', 400);
    const pwv = acct.pwv + 1; // every other device gets signed out
    await setSetting('account', { hash: hashPassword(next), pwv });
    return json({ ok: true }, 200, signedIn(pwv));
  }

  return bad('Unknown action.');
});
