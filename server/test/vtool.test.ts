import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminErrorList, AuthOptions, VtoolExchangeResponse } from '../../shared/api-types';
import { buildApp } from '../src/app';
import { config } from '../src/config';
import { openDb, type DbHandle } from '../src/db/client';
import { users } from '../src/db/schema';
import { DEV_PASSWORD, seed } from '../src/db/seed';

let handle: DbHandle;
let app: FastifyInstance;
const base = { ...config, authProvider: 'dev' as const, uploadDir: './.data/test-uploads', clientDist: '' };

const cookieOf = (res: { cookies: { name: string; value: string }[] }, name: string) => {
  const c = res.cookies.find((x) => x.name === name);
  return c ? `${name}=${c.value}` : '';
};
/** Follow the mock "Vtool" to a one-time code, like the app or the login page would. */
const pick = async (username: string, extra: string) => {
  const res = await app.inject({ method: 'GET', url: `/api/auth/vtool/mock/pick?u=${username}${extra}` });
  expect(res.statusCode).toBe(302);
  return new URL(res.headers.location as string, 'http://game').searchParams;
};

beforeAll(async () => {
  handle = await openDb('pglite://memory', './drizzle');
  await seed(handle.db, { devUsers: true });
  app = await buildApp({ config: { ...base, vtool: { mode: 'mock', redirectUri: '' } }, db: handle.db, logger: false });
}, 60_000);

afterAll(async () => {
  await app?.close();
  await handle?.close();
});

describe('Vtool login (mock)', () => {
  it('offers Vtool next to the password form', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/auth/options' })).json<AuthOptions>()).toEqual({ password: true, vtool: true });
  });

  it('web login: Vtool page → code + state → trusted, then a session', async () => {
    const start = await app.inject({ method: 'GET', url: '/api/auth/vtool/start' });
    expect(start.statusCode).toBe(302);
    const stateCookie = cookieOf(start, 'vh_vtool_state');
    const state = new URL(start.headers.location as string, 'http://game').searchParams.get('state')!;
    expect(stateCookie).toContain(state);

    const page = await app.inject({ method: 'GET', url: start.headers.location as string });
    expect(page.body).toContain('Nguyễn Thị Lan');

    const back = await pick('lan', `&state=${state}`);
    expect(back.get('login')).toBe('vtool');
    expect(back.get('state')).toBe(state);

    const ex = await app.inject({ method: 'POST', url: '/api/auth/vtool/exchange', headers: { cookie: stateCookie }, payload: { code: back.get('code'), state } });
    expect(ex.statusCode).toBe(200);
    const who = ex.json<VtoolExchangeResponse>();
    expect(who).toMatchObject({ username: 'lan', name: 'Nguyễn Thị Lan', trusted: true, next: 'game' });

    const ok = await app.inject({ method: 'POST', url: '/api/auth/vtool/confirm', payload: { ticket: who.ticket } });
    expect(ok.json()).toMatchObject({ username: 'lan' });
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: cookieOf(ok, 'vh_session') } });
    expect(me.json()).toMatchObject({ username: 'lan' });

    // the same code and ticket cannot be used again
    expect((await app.inject({ method: 'POST', url: '/api/auth/vtool/exchange', payload: { code: back.get('code') } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/auth/vtool/confirm', payload: { ticket: who.ticket } })).statusCode).toBe(401);
  });

  it('in-app: code without state → the player has to confirm', async () => {
    const q = await pick('dung', '&app=1');
    expect(q.get('embed')).toBe('vtool');
    expect(q.get('state')).toBeNull();
    const who = (await app.inject({ method: 'POST', url: '/api/auth/vtool/exchange', payload: { code: q.get('code') } })).json<VtoolExchangeResponse>();
    expect(who).toMatchObject({ username: 'dung', trusted: false });
    // a state that does not match this browser's cookie is not trusted either
    const q2 = await pick('dung', '&state=khong-phai');
    const who2 = (await app.inject({ method: 'POST', url: '/api/auth/vtool/exchange', payload: { code: q2.get('code'), state: 'khong-phai' } })).json<VtoolExchangeResponse>();
    expect(who2.trusted).toBe(false);
  });

  it('refuses unknown codes and locked accounts', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/auth/vtool/exchange', payload: { code: 'bia-dat' } })).statusCode).toBe(401);
    await handle.db.update(users).set({ active: false }).where(eq(users.username, 'anh'));
    // the mock only hands out codes for active accounts; a locked account is refused at exchange
    const q = await pick('anh', '&app=1');
    expect((await app.inject({ method: 'POST', url: '/api/auth/vtool/exchange', payload: { code: q.get('code') } })).statusCode).toBe(401);
    await handle.db.update(users).set({ active: true }).where(eq(users.username, 'anh'));
  });
});

describe('Vtool settings', () => {
  it('mock is only allowed with the dev test accounts', async () => {
    await expect(buildApp({ config: { ...base, authProvider: 'ldap', vtool: { mode: 'mock', redirectUri: '' } }, db: handle.db, logger: false })).rejects.toThrow(/VTOOL_MODE=mock/);
  });

  it('PASSWORD_LOGIN=false leaves Vtool only', async () => {
    const vtoolOnly = await buildApp({ config: { ...base, passwordLogin: false, vtool: { mode: 'mock', redirectUri: '' } }, db: handle.db, logger: false });
    expect((await vtoolOnly.inject({ method: 'GET', url: '/api/auth/options' })).json()).toEqual({ password: false, vtool: true });
    expect((await vtoolOnly.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'lan', password: DEV_PASSWORD } })).statusCode).toBe(403);
    await vtoolOnly.close();
  });

  it('live without the Vtool API configured: 503 and a set-up error in the log', async () => {
    const live = await buildApp({ config: { ...base, vtool: { mode: 'live', redirectUri: '' } }, db: handle.db, logger: false });
    expect((await live.inject({ method: 'POST', url: '/api/auth/vtool/exchange', payload: { code: 'x' } })).statusCode).toBe(503);
    expect((await live.inject({ method: 'GET', url: '/api/auth/vtool/start' })).statusCode).toBe(503);
    const login = await live.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'btc', password: DEV_PASSWORD } });
    const list = (await live.inject({ method: 'GET', url: '/api/admin/errors?category=config', headers: { cookie: cookieOf(login, 'vh_session') } })).json<AdminErrorList>();
    expect(list.reports.some((r) => r.message.startsWith('Không đăng nhập được qua Vtool'))).toBe(true);
    await live.close();
  });
});
