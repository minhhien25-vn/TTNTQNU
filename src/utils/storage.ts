import type { UserProfile } from '../game/types';

export type ThemeMode = 'light' | 'dark';

export interface AppSettings {
  muted: boolean;
  volume: number; // 0..1, default 0.3
  vibrate: boolean;
}

const PROFILE_KEY = 'sangia_profile';
const AUTH_TOKEN_KEY = 'sangia_auth_token';
const THEME_KEY = 'sangia_theme';
const SETTINGS_KEY = 'sangia_settings';

export function loadAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function saveAuthToken(token: string): void {
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(PROFILE_KEY);
  } catch {
    // ignore
  }
}

export function generatePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function loadProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (!parsed.nickname || typeof parsed.nickname !== 'string') return null;
    return {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : generatePlayerId(),
      nickname: parsed.nickname.trim().slice(0, 20),
      avatarId: typeof parsed.avatarId === 'number' ? Math.abs(parsed.avatarId) % 8 : 0,
    };
  } catch {
    return null;
  }
}

export function saveProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function loadTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { muted: false, volume: 0.3, vibrate: true };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      muted: Boolean(parsed.muted),
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.3,
      vibrate: parsed.vibrate !== undefined ? Boolean(parsed.vibrate) : true,
    };
  } catch {
    return { muted: false, volume: 0.3, vibrate: true };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
