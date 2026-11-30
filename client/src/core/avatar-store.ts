import { DEFAULT_AVATAR, type AvatarConfig } from '../data/avatar';
import { bus } from './events';

/**
 * The player's custom character. DEMO ONLY: stored in this browser's
 * localStorage (config + a rendered PNG for quick display elsewhere). With a
 * backend, keep this API and back it with server calls.
 */

interface Saved {
  v: 1;
  config: AvatarConfig;
  /** Last rendered PNG data URL, for avatars shown outside the builder. */
  png?: string;
}

const KEY = 'vnpt-heart:avatar:v1';

const fresh = (): Saved => ({ v: 1, config: { ...DEFAULT_AVATAR } });

const load = (): Saved => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Saved;
      if (parsed.v === 1 && parsed.config) return { ...fresh(), ...parsed, config: { ...DEFAULT_AVATAR, ...parsed.config } };
    }
  } catch {
    /* storage blocked or corrupt: fall through */
  }
  return fresh();
};

let state = load();

/** Has the player ever saved a character? (false = still on the default.) */
export const hasCustomAvatar = (): boolean => {
  try {
    return localStorage.getItem(KEY) != null;
  } catch {
    return false;
  }
};

export const getAvatar = (): AvatarConfig => ({ ...state.config });
export const getAvatarPng = (): string | undefined => state.png;

export const setAvatar = (config: AvatarConfig, png?: string): void => {
  state = { v: 1, config: { ...config }, png: png ?? state.png };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode etc.: lives for this session only */
  }
  bus.emit('avatar:changed');
};
