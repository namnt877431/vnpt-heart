/**
 * Running inside the Vtool app (webview)? The app opens the game with
 * `?embed=vtool` or adds "VtoolApp/x.y" to its user agent. Remembered for the
 * tab so in-game navigation keeps it. CSS hook: <html class="is-embedded">.
 */

const KEY = 'vnpt-heart:embed';

const detect = (): boolean => {
  try {
    if (new URLSearchParams(location.search).get('embed') === 'vtool') sessionStorage.setItem(KEY, 'vtool');
    return sessionStorage.getItem(KEY) === 'vtool' || /VtoolApp/i.test(navigator.userAgent);
  } catch {
    return /VtoolApp/i.test(navigator.userAgent);
  }
};

export const EMBEDDED = detect();

if (EMBEDDED) document.documentElement.classList.add('is-embedded');
