import type { AuthOptions, MeResponse, VtoolExchangeResponse } from '../../../shared/api-types';
import { EMBEDDED } from '../core/embed';
import { apiGet, apiPost, apiUrl } from '../data/api';
import { avatar } from './components/avatar';
import { $, esc } from './dom';
import { icon } from './icons';

/**
 * Full-screen gate shown before the game boots (API mode): the login form, or
 * a message (no content yet, server unreachable). Lives outside #ui, which
 * stays hidden until the game is ready.
 */
const gate = (): HTMLElement => {
  let el = document.getElementById('gate');
  if (!el) {
    el = document.createElement('div');
    el.id = 'gate';
    el.className = 'login-gate';
    document.body.append(el);
  }
  return el;
};

const brand = `
  <div class="login-gate__brand">
    <span class="brand__mark">${icon('heart', 26)}</span>
    <h1 class="game-logo login-gate__logo">VNPT <span>HEART</span></h1>
    <p>Hành trình văn hóa VNPT Đắk Lắk</p>
  </div>`;

const startVtoolLogin = (next: 'game' | 'admin') => {
  location.href = apiUrl(`/auth/vtool/start${next === 'admin' ? '?next=admin' : ''}`);
};

/**
 * Login screen: "Đăng nhập bằng tài khoản Vtool" and/or the username + password
 * form, as the server offers (GET /auth/options). Resolves once signed in with
 * the form; the Vtool button leaves the page (Vtool's login page comes back
 * with a code, handled by finishVtoolLogin).
 */
export const showLogin = async (opts: { next?: 'game' | 'admin' } = {}): Promise<MeResponse> => {
  const options = await apiGet<AuthOptions>('/auth/options').catch((): AuthOptions => ({ password: true, vtool: false }));
  return new Promise((resolve) => {
    const el = gate();
    const vtoolBlock = options.vtool
      ? `<button class="btn btn--gold btn--block" type="button" data-vtool>${icon('users', 20)} Đăng nhập bằng tài khoản Vtool</button>
         ${EMBEDDED ? '<small class="login-gate__hint">Hoặc đóng game và mở lại từ ứng dụng Vtool.</small>' : ''}
         ${options.password ? '<p class="login-gate__or"><span>hoặc</span></p>' : ''}`
      : '';
    el.innerHTML = `
      <form class="panel login-gate__card" data-login novalidate>
        ${brand}
        ${vtoolBlock}
        ${options.password ? `<label class="field"><span>Tên đăng nhập</span>
          <input name="username" autocomplete="username" required autofocus placeholder="Tài khoản email / mã nhân viên" />
        </label>
        <label class="field"><span>Mật khẩu</span>
          <input name="password" type="password" autocomplete="current-password" required />
        </label>
        <p class="login-gate__error" data-error hidden></p>
        <button class="btn ${options.vtool ? 'btn--blue' : 'btn--gold'} btn--block" type="submit">${icon('unlock', 20)} Đăng nhập</button>
        <small class="login-gate__hint">Dùng tài khoản nội bộ VNPT. Quên mật khẩu: liên hệ bộ phận CNTT.</small>` : '<p class="login-gate__error" data-error hidden></p>'}
      </form>`;
    const form = $<HTMLFormElement>(el, '[data-login]');
    const error = $(el, '[data-error]');
    el.querySelector('[data-vtool]')?.addEventListener('click', () => startVtoolLogin(opts.next ?? 'game'));
    const submit = el.querySelector<HTMLButtonElement>('[type="submit"]');
    if (!submit) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const username = String(fd.get('username') ?? '').trim();
      const password = String(fd.get('password') ?? '');
      if (!username || !password) {
        error.hidden = false;
        error.textContent = 'Nhập tên đăng nhập và mật khẩu.';
        return;
      }
      submit.disabled = true;
      error.hidden = true;
      try {
        const me = await apiPost<MeResponse>('/auth/login', { username, password });
        resolve(me);
      } catch (err) {
        error.hidden = false;
        error.textContent = (err as Error).message;
        form.querySelector<HTMLInputElement>('[name="password"]')!.value = '';
      } finally {
        submit.disabled = false;
      }
    });
  });
};

// ---- Vtool: back from the Vtool app / login page with a one-time code

/** `?login=vtool&code=…[&state=…]` in the address: a Vtool login to finish. */
export const vtoolReturn = (): { code: string; state?: string } | null => {
  const q = new URLSearchParams(location.search);
  const code = q.get('code');
  return q.get('login') === 'vtool' && code ? { code, state: q.get('state') ?? undefined } : null;
};

/** Drop the one-time code from the address bar (keeps ?embed=vtool and the rest). */
const cleanAddress = () => {
  const u = new URL(location.href);
  for (const k of ['login', 'code', 'state']) u.searchParams.delete(k);
  history.replaceState(history.state, '', `${u.pathname}${u.search}${u.hash}`);
};

const vtoolProblem = (message: string): Promise<MeResponse> =>
  new Promise((resolve) => {
    const el = gate();
    el.innerHTML = `
      <div class="panel login-gate__card">
        ${brand}
        <h2 class="login-gate__title">Chưa đăng nhập được</h2>
        <p class="login-gate__text">${esc(message)}</p>
        <button class="btn btn--blue btn--block" data-other>${icon('unlock', 18)} Đăng nhập cách khác</button>
      </div>`;
    el.querySelector('[data-other]')!.addEventListener('click', () => resolve(showLogin()));
  });

/**
 * Turn the code into "who is this", ask "Tiếp tục với tài khoản …?" (skipped for
 * a web login started in this browser), then start the session.
 */
export const finishVtoolLogin = async (ret: { code: string; state?: string }): Promise<MeResponse> => {
  const el = gate();
  el.innerHTML = `<div class="panel login-gate__card">${brand}<p class="login-gate__text">Đang kiểm tra tài khoản Vtool…</p></div>`;
  let who: VtoolExchangeResponse;
  try {
    who = await apiPost<VtoolExchangeResponse>('/auth/vtool/exchange', ret);
  } catch (err) {
    cleanAddress();
    return vtoolProblem((err as Error).message);
  } finally {
    cleanAddress();
  }

  const confirm = async (): Promise<MeResponse> => {
    const me = await apiPost<MeResponse>('/auth/vtool/confirm', { ticket: who.ticket });
    if (who.next === 'admin' && !location.pathname.endsWith('admin.html')) {
      location.replace('admin.html');
      return new Promise(() => undefined); // leaving the page
    }
    return me;
  };
  if (who.trusted) return confirm().catch((err: Error) => vtoolProblem(err.message));

  return new Promise((resolve) => {
    el.innerHTML = `
      <div class="panel login-gate__card login-gate__confirm">
        ${brand}
        <p class="login-gate__text">Tiếp tục với tài khoản Vtool</p>
        <div class="login-gate__who">
          ${avatar(who.name, 56)}
          <div><strong>${esc(who.name)}</strong><small>${esc([who.title, who.unit].filter(Boolean).join(' · ') || who.username)}</small></div>
        </div>
        <p class="login-gate__error" data-error hidden></p>
        <button class="btn btn--gold btn--block" data-ok>${icon('check', 20)} Tiếp tục</button>
        <button class="btn btn--ghost btn--block" data-not-me>Không phải tôi</button>
      </div>`;
    const ok = $<HTMLButtonElement>(el, '[data-ok]');
    ok.addEventListener('click', async () => {
      ok.disabled = true;
      try {
        resolve(await confirm());
      } catch (err) {
        resolve(vtoolProblem((err as Error).message));
      }
    });
    $(el, '[data-not-me]').addEventListener('click', () =>
      resolve(vtoolProblem('Đăng xuất khỏi Vtool rồi mở lại game bằng tài khoản của bạn, hoặc đăng nhập cách khác.')),
    );
  });
};

/** A message instead of the game (e.g. no published content yet). */
export const showGateMessage = (title: string, text: string): void => {
  gate().innerHTML = `
    <div class="panel login-gate__card">
      ${brand}
      <h2 class="login-gate__title">${esc(title)}</h2>
      <p class="login-gate__text">${esc(text)}</p>
      <button class="btn btn--blue btn--block" onclick="location.reload()">${icon('arrowUp', 18)} Tải lại</button>
    </div>`;
};

export const closeGate = (): void => document.getElementById('gate')?.remove();
