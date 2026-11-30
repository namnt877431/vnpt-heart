import type { Config } from '../config';
import type { AuthProvider, Identity } from './provider';

/**
 * OneBSS login provider (TEST-GRADE).
 *
 * Verifies the username/password against OneBSS's own credential-check endpoint
 * `/quantri/user/xacthuc_tapdoan_v3` and trusts its verdict. One step is enough:
 *   - correct password -> HTTP 200, error_code "BSS-00000000"
 *   - wrong password   -> HTTP 400, error_code "BSS_00004000"
 * so the OAuth token step (/quantri/oauth/token) is not needed just to log in.
 * The password is never stored.
 *
 * Caveat: OneBSS binds logins to a device (mobile_id/device_id) and can require
 * OTP for an unrecognised device. We send the same device ids the browser uses
 * (captured into ONEBSS_* env). For production, prefer a sanctioned OAuth2 client
 * (OneBSS already exposes /quantri/oauth/token) or LDAP over this.
 */

const CODE_OK = 'BSS-00000000';
const CODE_BAD_CREDENTIALS = 'BSS_00004000';

const pick = (obj: unknown, keys: string[]): string | undefined => {
  if (!obj || typeof obj !== 'object') return undefined;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
};

export const onebssProvider = (cfg: Config['onebss']): AuthProvider => ({
  name: 'onebss',
  async authenticate(username, password): Promise<Identity | null> {
    if (!password) return null; // guard against anonymous/empty login
    if (!cfg.loginUrl) throw new Error('ONEBSS_LOGIN_URL chưa cấu hình');

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), cfg.timeoutMs);
    let res: Response;
    let text: string;
    try {
      res = await fetch(cfg.loginUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'Mac-address': cfg.macAddress,
          ...(cfg.tokenId ? { 'Token-id': cfg.tokenId } : {}),
        },
        body: JSON.stringify({
          username,
          password,
          mobile_id: cfg.mobileId,
          device_id: cfg.deviceId,
          otp_type: cfg.otpType,
        }),
        signal: ac.signal,
      });
      text = await res.text();
    } catch (e) {
      // DNS / connection / timeout: OneBSS unreachable -> infrastructure problem (route turns this into 503)
      throw new Error(`OneBSS không phản hồi (${cfg.loginUrl}): ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }

    let body: Record<string, unknown> | undefined;
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
    } catch {
      /* non-JSON response handled below */
    }
    const code = typeof body?.error_code === 'string' ? body.error_code : undefined;

    // Correct credentials
    if (res.ok && code === CODE_OK) {
      const data = body?.data;
      return {
        username,
        name: pick(data, ['fullName', 'full_name', 'displayName', 'name', 'hoTen', 'ho_ten', 'tenNhanVien', 'fullname']),
        email: pick(data, ['email', 'mail']),
        unit: pick(data, ['unit', 'department', 'orgName', 'donVi', 'phongBan', 'tenDonVi', 'don_vi']),
        title: pick(data, ['title', 'position', 'chucVu', 'chucDanh', 'chuc_vu']),
      };
    }

    // Explicit wrong username/password
    if (code === CODE_BAD_CREDENTIALS) return null;

    // Anything else (5xx, a token/config error, an unmapped code): surface it so it
    // shows up in the error log as a set-up problem rather than a silent wrong password.
    const msg = typeof body?.message === 'string' ? body.message : text.slice(0, 160);
    throw new Error(`OneBSS trả về bất thường: HTTP ${res.status} ${code ?? ''} ${msg}`.trim());
  },
});
