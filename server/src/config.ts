import { existsSync } from 'node:fs';

/** Runtime configuration from environment variables (see .env.example). */
if (existsSync('.env')) process.loadEnvFile('.env');

const env = process.env;

const list = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export const config = {
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '0.0.0.0',
  databaseUrl: env.DATABASE_URL ?? 'pglite://./.data/pglite',
  migrationsDir: env.MIGRATIONS_DIR ?? './drizzle',
  authProvider: (env.AUTH_PROVIDER ?? 'dev') as 'dev' | 'ldap' | 'onebss',
  onebss: {
    loginUrl: env.ONEBSS_LOGIN_URL ?? 'https://api-onebss.vnpt.vn/quantri/user/xacthuc_tapdoan_v3',
    tokenId: env.ONEBSS_TOKEN_ID ?? '',
    macAddress: env.ONEBSS_MAC_ADDRESS ?? 'WEB',
    mobileId: env.ONEBSS_MOBILE_ID ?? '',
    deviceId: env.ONEBSS_DEVICE_ID ?? '',
    otpType: Number(env.ONEBSS_OTP_TYPE ?? 0),
    timeoutMs: Number(env.ONEBSS_TIMEOUT_MS ?? 8000),
  },
  ldap: {
    url: env.LDAP_URL ?? '',
    baseDn: env.LDAP_BASE_DN ?? '',
    bindDn: env.LDAP_BIND_DN ?? '',
    bindPassword: env.LDAP_BIND_PASSWORD ?? '',
    userAttr: env.LDAP_USER_ATTR ?? 'sAMAccountName',
    tlsVerify: env.LDAP_TLS_VERIFY !== 'false',
  },
  /** false = no username/password form (only Vtool), e.g. once Vtool login is live. */
  passwordLogin: env.PASSWORD_LOGIN !== 'false',
  vtool: {
    /** off | mock (test logins, only with AUTH_PROVIDER=dev) | live (real Vtool API) */
    mode: (env.VTOOL_MODE ?? 'off') as 'off' | 'mock' | 'live',
    /** live: absolute URL Vtool's login page sends the browser back to, e.g. https://game.example.vn/?login=vtool */
    redirectUri: env.VTOOL_REDIRECT_URI ?? '',
  },
  adminUsernames: list(env.ADMIN_USERNAMES),
  uploadDir: env.UPLOAD_DIR ?? './.data/uploads',
  cookieSecure: env.COOKIE_SECURE === 'true',
  sessionDays: Number(env.SESSION_DAYS ?? 30),
  clientDist: env.CLIENT_DIST ?? '',
  /** Max upload size in bytes. */
  uploadMaxBytes: 5 * 1024 * 1024,
};

export type Config = typeof config;
