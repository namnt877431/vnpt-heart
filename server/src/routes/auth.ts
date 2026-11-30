import { eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthOptions, MeResponse, VtoolExchangeResponse } from '../../../shared/api-types';
import type { AuthProvider, Identity } from '../auth/provider';
import { liveVtool, mockVtool, pendingLogins, type VtoolGateway } from '../auth/vtool';
import { createSession, deleteSession, SESSION_COOKIE } from '../auth/session';
import { groups, users } from '../db/schema';
import { HttpError, requireUser, type SessionUser } from '../http';
import { slug } from './admin/people';
import type { Db } from '../db/client';
import { classifyServerError, recordError } from '../services/errors';

/**
 * Reconcile the directory's unit (from SSO/OneBSS/LDAP) against our own list of
 * competition groups and return the matching group id, or null.
 *
 * Matches on the normalised NAME (accent/case/punctuation-insensitive, via the
 * same `slug` used for import), so "Nhóm Kỹ Thuật" ↔ a group named "Nhóm Kỹ thuật".
 * We only MATCH existing groups — we never create one here, so the group list
 * stays curated by BTC (unlike CSV import, which may add groups).
 */
export const matchGroupByUnit = async (db: Db, unit: string): Promise<string | null> => {
  const key = slug(unit);
  const rows = await db.select({ id: groups.id, name: groups.name }).from(groups);
  return rows.find((g) => g.id === key || slug(g.name) === key)?.id ?? null;
};

const loginBody = z.object({ username: z.string().trim().min(1).max(100), password: z.string().min(1).max(200) });
const vtoolExchangeBody = z.object({ code: z.string().min(1).max(2000), state: z.string().max(200).optional() });
const vtoolConfirmBody = z.object({ ticket: z.string().min(1).max(200) });
const VTOOL_STATE_COOKIE = 'vh_vtool_state';
const html = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const meOf = async (app: FastifyInstance, u: SessionUser): Promise<MeResponse> => {
  const group = u.groupId ? (await app.db.select().from(groups).where(eq(groups.id, u.groupId)).limit(1))[0] : undefined;
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    title: u.title,
    unit: u.unit,
    role: u.role,
    groupId: u.groupId,
    groupName: group?.name ?? null,
  };
};

export const authRoutes = (provider: AuthProvider) => async (app: FastifyInstance) => {
  const { db, config } = app;

  /** Record a login backend (LDAP, Vtool) that failed to answer as a set-up problem. */
  const loginBackendDown = async (req: FastifyRequest, err: unknown, backend: string, who: string) => {
    req.log.error(err);
    const e = err as Error;
    await recordError(db, {
      source: 'server',
      category: 'config',
      message: `Không đăng nhập được qua ${backend}: ${e.message ?? String(err)}`,
      stack: e.stack,
      url: `${req.method} ${req.url.split('?')[0]}`,
      detail: [who ? `tài khoản đang đăng nhập: ${who}` : '', classifyServerError(err).detail].filter(Boolean).join(' · '),
      userAgent: String(req.headers['user-agent'] ?? ''),
      ip: req.ip,
    }).catch((logErr) => req.log.error(logErr));
  };

  /** Create or update the user from the identity and start a session (cookie). */
  const signIn = async (identity: Identity, reply: FastifyReply): Promise<MeResponse> => {
    const username = identity.username.toLowerCase();
    const isAdmin = config.adminUsernames.includes(username);
    const [existing] = await db.select().from(users).where(eq(users.username, username)).limit(1);
    if (existing && !existing.active) throw new HttpError(403, 'Tài khoản đã bị khóa, liên hệ BTC');

    const profile = {
      ...(identity.name ? { name: identity.name } : {}),
      ...(identity.email ? { email: identity.email } : {}),
      ...(identity.unit ? { unit: identity.unit } : {}),
      ...(identity.title ? { title: identity.title } : {}),
      lastLoginAt: new Date(),
    };
    let user: SessionUser;
    if (existing) {
      [user] = await db
        .update(users)
        .set({ ...profile, ...(isAdmin ? { role: 'admin' as const } : {}) })
        .where(eq(users.id, existing.id))
        .returning();
    } else {
      [user] = await db
        .insert(users)
        .values({ username, name: identity.name ?? username, ...profile, role: isAdmin ? 'admin' : 'player' })
        .returning();
    }

    // Auto-join a competition group by matching the directory unit to our list.
    // Only when the user has no group yet, so a manual assignment in admin wins.
    if (!user.groupId && identity.unit) {
      const groupId = await matchGroupByUnit(db, identity.unit);
      if (groupId) {
        [user] = await db.update(users).set({ groupId }).where(eq(users.id, user.id)).returning();
      }
    }

    const session = await createSession(db, user.id, config.sessionDays);
    reply.setCookie(SESSION_COOKIE, session.token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      expires: session.expiresAt,
    });
    return meOf(app, user);
  };

  // ---- Vtool (see auth/vtool.ts)
  if (config.vtool.mode === 'mock' && config.authProvider !== 'dev') {
    throw new Error('VTOOL_MODE=mock chỉ dùng cùng AUTH_PROVIDER=dev (tài khoản thử nghiệm)');
  }
  const mock = config.vtool.mode === 'mock' ? mockVtool(db) : null;
  const vtool: VtoolGateway | null = mock ? mock.gateway : config.vtool.mode === 'live' ? liveVtool(config.vtool) : null;
  const pending = pendingLogins();

  app.get('/auth/options', async (): Promise<AuthOptions> => ({ password: config.passwordLogin, vtool: !!vtool }));

  // Limit per IP; generous because staff behind one office NAT share an address.
  app.post('/auth/login', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!config.passwordLogin) throw new HttpError(403, 'Hãy đăng nhập bằng tài khoản Vtool');
    const body = loginBody.parse(req.body);
    const username = body.username.toLowerCase();
    let identity: Identity | null;
    try {
      identity = await provider.authenticate(username, body.password);
    } catch (err) {
      // the login backend (LDAP) is unreachable or misconfigured: log it as a set-up problem
      await loginBackendDown(req, err, provider.name.toUpperCase(), username);
      throw new HttpError(503, 'Chưa kết nối được máy chủ đăng nhập, vui lòng thử lại sau ít phút');
    }
    if (!identity) throw new HttpError(401, 'Sai tên đăng nhập hoặc mật khẩu');
    return signIn({ ...identity, username }, reply);
  });

  if (vtool) {
    /** Web login: remember a random state in a cookie, then go to Vtool's login page. */
    app.get<{ Querystring: { next?: string } }>('/auth/vtool/start', async (req, reply) => {
      const state = randomBytes(16).toString('base64url');
      const next = req.query.next === 'admin' ? 'admin' : 'game';
      let target: string;
      try {
        target = vtool.loginUrl(state);
      } catch (err) {
        await loginBackendDown(req, err, 'Vtool', '');
        throw new HttpError(503, 'Chưa kết nối được đăng nhập Vtool, vui lòng thử lại sau');
      }
      reply.setCookie(VTOOL_STATE_COOKIE, `${state}.${next}`, {
        path: '/api/auth/vtool',
        httpOnly: true,
        sameSite: 'lax',
        secure: config.cookieSecure,
        maxAge: 600,
      });
      return reply.redirect(target);
    });

    /** Code from the app or the login page → who it is (the player still confirms). */
    app.post('/auth/vtool/exchange', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply): Promise<VtoolExchangeResponse> => {
      const body = vtoolExchangeBody.parse(req.body);
      let identity: Identity | null;
      try {
        identity = await vtool.exchange(body.code);
      } catch (err) {
        await loginBackendDown(req, err, 'Vtool', '');
        throw new HttpError(503, 'Chưa kết nối được Vtool, vui lòng thử lại sau ít phút');
      }
      if (!identity) throw new HttpError(401, 'Mã đăng nhập Vtool không hợp lệ hoặc đã hết hạn. Mở lại game từ Vtool.');
      const username = identity.username.toLowerCase();
      const [existing] = await db.select().from(users).where(eq(users.username, username)).limit(1);
      if (existing && !existing.active) throw new HttpError(403, 'Tài khoản đã bị khóa, liên hệ BTC');

      // web login started in this browser: the state cookie matches what Vtool sent back
      const [state, next] = (req.cookies[VTOOL_STATE_COOKIE] ?? '').split('.');
      const trusted = !!body.state && body.state === state;
      reply.clearCookie(VTOOL_STATE_COOKIE, { path: '/api/auth/vtool' });
      const dest = trusted && next === 'admin' ? 'admin' : 'game';
      return {
        ticket: pending.add({ ...identity, username }, dest),
        username,
        name: identity.name || existing?.name || username,
        unit: identity.unit || existing?.unit || '',
        title: identity.title || existing?.title || '',
        trusted,
        next: dest,
      };
    });

    /** "Tiếp tục với tài khoản …": start the session. */
    app.post('/auth/vtool/confirm', async (req, reply) => {
      const { ticket } = vtoolConfirmBody.parse(req.body);
      const entry = pending.take(ticket);
      if (!entry) throw new HttpError(401, 'Phiên xác nhận đã hết hạn. Mở lại game từ Vtool.');
      return signIn(entry.identity, reply);
    });

    if (mock) {
      /** Test stand-in for Vtool's login page: pick a dev account. */
      app.get<{ Querystring: { state?: string } }>('/auth/vtool/mock', async (req, reply) => {
        const list = await db.select().from(users).where(eq(users.active, true)).orderBy(users.username);
        const state = req.query.state ?? '';
        const link = (u: string, inApp: boolean) =>
          `/api/auth/vtool/mock/pick?u=${encodeURIComponent(u)}${inApp ? '&app=1' : `&state=${encodeURIComponent(state)}`}`;
        const rows = list
          .map(
            (u) => `<li><b>${html(u.name)}</b> <small>${html(u.username)} · ${html(u.unit)}</small>
            <span><a href="${html(link(u.username, false))}">Đăng nhập (web)</a><a href="${html(link(u.username, true))}">Mở như trong app Vtool</a></span></li>`,
          )
          .join('');
        reply.type('text/html; charset=utf-8');
        return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vtool giả lập</title><link rel="icon" href="data:,">
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:24px 16px;background:#eef4ff;color:#0d2350}main{max-width:560px;margin:auto}
h1{font-size:22px;margin:0 0 4px}p{color:#4a5f8a;margin:0 0 14px}ul{list-style:none;padding:0;display:grid;gap:10px}
li{background:#fff;border-radius:12px;padding:12px 14px;display:grid;gap:4px}small{color:#4a5f8a}
a{display:inline-block;margin-right:16px;padding:6px 0;font-weight:600;color:#1b5fd6}</style></head>
<body><main><h1>Vtool giả lập</h1><p>Thay cho trang đăng nhập Vtool khi chưa có tài liệu API (VTOOL_MODE=mock). Chọn một tài khoản thử nghiệm.</p>
<ul>${rows}</ul></main></body></html>`;
      });

      app.get<{ Querystring: { u?: string; state?: string; app?: string } }>('/auth/vtool/mock/pick', async (req, reply) => {
        const params = new URLSearchParams({ login: 'vtool', code: mock.issue(String(req.query.u ?? '')) });
        if (req.query.app) params.set('embed', 'vtool');
        else if (req.query.state) params.set('state', req.query.state);
        return reply.redirect(`/?${params}`);
      });
    }
  }

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await deleteSession(db, token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/me', async (req) => meOf(app, requireUser(req)));
};
