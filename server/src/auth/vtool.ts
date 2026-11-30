import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { users } from '../db/schema';
import type { Identity } from './provider';

/**
 * Login through Vtool (the company app). Both ways end with a one-time code:
 *   - in the app: Vtool opens the game in a webview at /?login=vtool&code=…&embed=vtool
 *   - on the web: the game sends the browser to Vtool's login page, which comes
 *     back to /?login=vtool&code=…&state=…
 * The server turns the code into an identity (exchange), the player confirms,
 * then a normal session starts. See docs/vtool.md.
 */
export interface VtoolGateway {
  mode: 'mock' | 'live';
  /** Where to send the browser for the web login (Vtool's login page). */
  loginUrl: (state: string) => string;
  /** One-time code → who it is. null = unknown, expired or already used. Throws when Vtool can't be reached. */
  exchange: (code: string) => Promise<Identity | null>;
}

const CODE_TTL_MS = 60_000;

/**
 * Stand-in for Vtool while its API docs are pending: a page that lists the dev
 * accounts (/api/auth/vtool/mock) and hands out one-time codes like Vtool would.
 * Only allowed together with AUTH_PROVIDER=dev.
 */
export const mockVtool = (db: Db) => {
  const codes = new Map<string, { username: string; expires: number }>();
  const issue = (username: string): string => {
    const now = Date.now();
    for (const [c, v] of codes) if (v.expires < now) codes.delete(c);
    const code = randomBytes(18).toString('base64url');
    codes.set(code, { username, expires: now + CODE_TTL_MS });
    return code;
  };
  const gateway: VtoolGateway = {
    mode: 'mock',
    loginUrl: (state) => `/api/auth/vtool/mock?state=${encodeURIComponent(state)}`,
    async exchange(code) {
      const entry = codes.get(code);
      codes.delete(code); // one use only
      if (!entry || entry.expires < Date.now()) return null;
      const [u] = await db
        .select()
        .from(users)
        .where(and(eq(users.username, entry.username), eq(users.active, true)))
        .limit(1);
      return u ? { username: u.username, name: u.name, email: u.email, unit: u.unit, title: u.title } : null;
    },
  };
  return { gateway, issue };
};

/** Real Vtool: filled in once the Vtool team sends their API (code exchange, login page). */
export const liveVtool = (cfg: Config['vtool']): VtoolGateway => ({
  mode: 'live',
  loginUrl: () => {
    throw new Error(`Chưa cấu hình trang đăng nhập Vtool (VTOOL_MODE=live, redirect ${cfg.redirectUri || 'chưa đặt'})`);
  },
  exchange: async () => {
    throw new Error('Chưa cấu hình API đổi mã đăng nhập Vtool (chờ tài liệu từ đội Vtool)');
  },
});

/**
 * Codes already exchanged, waiting for the player to press "Tiếp tục" (5 minutes,
 * once). In memory: one API process (as deployed); a restart only means opening
 * the game from Vtool again.
 */
export const pendingLogins = () => {
  const tickets = new Map<string, { identity: Identity; next: 'game' | 'admin'; expires: number }>();
  return {
    add(identity: Identity, next: 'game' | 'admin'): string {
      const now = Date.now();
      for (const [t, v] of tickets) if (v.expires < now) tickets.delete(t);
      const ticket = randomBytes(24).toString('base64url');
      tickets.set(ticket, { identity, next, expires: now + 5 * 60_000 });
      return ticket;
    },
    take(ticket: string) {
      const entry = tickets.get(ticket);
      tickets.delete(ticket);
      return entry && entry.expires >= Date.now() ? entry : null;
    },
  };
};
