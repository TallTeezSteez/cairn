import { beforeAll, describe, expect, it } from 'vitest';
import * as auth from '../api/auth.js';
import * as sync from '../api/sync.js';
import { call, freshDb, PASSWORD, SECRET } from './helpers.js';

describe('sign-in', () => {
  let cookie = '';
  beforeAll(async () => { await freshDb(); });

  it('starts with no password', async () => {
    expect((await call(auth.GET, 'GET', '/api/auth')).data).toEqual({ ready: true, setup: false, signedIn: false });
  });
  it('refuses setup with the wrong key', async () => {
    const r = await call(auth.POST, 'POST', '/api/auth', { body: { action: 'setup', secret: 'nope', password: PASSWORD }, ip: '9.9.9.1' });
    expect(r.status).toBe(403);
  });
  it('refuses a short password', async () => {
    const r = await call(auth.POST, 'POST', '/api/auth', { body: { action: 'setup', secret: SECRET, password: 'short' } });
    expect(r.status).toBe(400);
  });
  it('sets the password with the right key and signs in', async () => {
    const r = await call(auth.POST, 'POST', '/api/auth', { body: { action: 'setup', secret: SECRET, password: PASSWORD } });
    expect(r.status).toBe(200);
    expect(r.cookie).toMatch(/^cairn_s=v1\./);
    cookie = r.cookie;
    expect((await call(auth.GET, 'GET', '/api/auth', { cookie })).data).toEqual({ ready: true, setup: true, signedIn: true });
  });
  it('refuses a second setup', async () => {
    const r = await call(auth.POST, 'POST', '/api/auth', { body: { action: 'setup', secret: SECRET, password: 'another one' } });
    expect(r.status).toBe(409);
  });
  it('answers 401 "Please sign in." with no cookie or a tampered one', async () => {
    const none = await call(sync.GET, 'GET', '/api/sync');
    expect(none.status).toBe(401);
    expect(none.data).toEqual({ error: 'Please sign in.' });
    const forged = cookie.replace(/\.[^.]+$/, '.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect((await call(sync.GET, 'GET', '/api/sync', { cookie: forged })).status).toBe(401);
    const longer = cookie.replace(/^cairn_s=v1\.\d+/, 'cairn_s=v1.99999999999');
    expect((await call(sync.GET, 'GET', '/api/sync', { cookie: longer })).status).toBe(401);
    expect((await call(sync.GET, 'GET', '/api/sync', { cookie })).status).toBe(200);
  });
  it('refuses changes sent from another site', async () => {
    const r = await call(auth.POST, 'POST', '/api/auth', { body: { action: 'login', password: PASSWORD }, origin: 'https://evil.example' });
    expect(r.status).toBe(403);
  });
  it('locks sign-in after 5 wrong tries from one sender', async () => {
    for (let i = 0; i < 5; i++) expect((await call(auth.POST, 'POST', '/api/auth', { body: { action: 'login', password: 'wrong' }, ip: '7.7.7.7' })).status).toBe(401);
    const sixth = await call(auth.POST, 'POST', '/api/auth', { body: { action: 'login', password: PASSWORD }, ip: '7.7.7.7' });
    expect(sixth.status).toBe(429);
    expect((await call(auth.POST, 'POST', '/api/auth', { body: { action: 'login', password: PASSWORD }, ip: '8.8.8.8' })).status).toBe(200);
  });
  it('signs every other device out when the password changes', async () => {
    const r = await call(auth.POST, 'POST', '/api/auth', { body: { action: 'password', current: PASSWORD, next: 'a brand new one' }, cookie });
    expect(r.status).toBe(200);
    expect((await call(sync.GET, 'GET', '/api/sync', { cookie })).status).toBe(401);
    expect((await call(sync.GET, 'GET', '/api/sync', { cookie: r.cookie })).status).toBe(200);
  });
});
