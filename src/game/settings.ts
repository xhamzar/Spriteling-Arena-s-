export const GAME_VERSION_MARKER = 'v25';
export const SETTINGS_SAVE_KEY = 'spriteling_arena_settings_v1';
export const SETTINGS_SAVE_VERSION = 1;

export type GraphicsQuality = 'low' | 'medium' | 'high';
export type CameraShakeMode = 'full' | 'reduced' | 'off';
export type BattleSpeed = 1 | 2;

export interface GameSettings {
  /** Master mute shared by the menu, HUD, keyboard, and settings sheet. */
  muted: boolean;
  /** 0..1 gain for the background-music channel (menu/battle loops). */
  musicVolume: number;
  /** Separate on/off switch for UI and combat sound effects. */
  sfxEnabled: boolean;
  /** 0..1 gain for UI and combat sound effects. */
  sfxVolume: number;
  vibration: boolean;
  graphicsQuality: GraphicsQuality;
  battleSpeed: BattleSpeed;
  damageNumbers: boolean;
  cameraShake: CameraShakeMode;
}

export const DEFAULT_SETTINGS: GameSettings = {
  muted: false,
  musicVolume: 0.55,
  sfxEnabled: true,
  sfxVolume: 0.85,
  vibration: true,
  graphicsQuality: 'high',
  battleSpeed: 1,
  damageNumbers: true,
  cameraShake: 'full',
};

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getBrowserStorage(): SettingsStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch (err) {
    console.warn('[Spriteling Arena] Settings storage is unavailable:', err);
    return null;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Repair any saved/partial settings object into a complete safe value. */
export function sanitizeSettings(value: unknown): GameSettings {
  const source = isRecord(value) ? value : {};
  return {
    muted: booleanOr(source.muted, DEFAULT_SETTINGS.muted),
    musicVolume: clampVolume(source.musicVolume, DEFAULT_SETTINGS.musicVolume),
    sfxEnabled: booleanOr(source.sfxEnabled, DEFAULT_SETTINGS.sfxEnabled),
    sfxVolume: clampVolume(source.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    vibration: booleanOr(source.vibration, DEFAULT_SETTINGS.vibration),
    graphicsQuality:
      source.graphicsQuality === 'low' ||
      source.graphicsQuality === 'medium' ||
      source.graphicsQuality === 'high'
        ? source.graphicsQuality
        : DEFAULT_SETTINGS.graphicsQuality,
    battleSpeed: source.battleSpeed === 2 ? 2 : 1,
    damageNumbers: booleanOr(source.damageNumbers, DEFAULT_SETTINGS.damageNumbers),
    cameraShake:
      source.cameraShake === 'full' ||
      source.cameraShake === 'reduced' ||
      source.cameraShake === 'off'
        ? source.cameraShake
        : DEFAULT_SETTINGS.cameraShake,
  };
}

export function loadSettings(storage?: SettingsStorage | null): GameSettings {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return { ...DEFAULT_SETTINGS };

  let raw: string | null;
  try {
    raw = store.getItem(SETTINGS_SAVE_KEY);
  } catch (err) {
    console.warn('[Spriteling Arena] Could not read saved settings:', err);
    return { ...DEFAULT_SETTINGS };
  }
  if (!raw) return { ...DEFAULT_SETTINGS };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== SETTINGS_SAVE_VERSION) {
      return { ...DEFAULT_SETTINGS };
    }
    return sanitizeSettings(parsed.settings);
  } catch (err) {
    console.warn('[Spriteling Arena] Saved settings are corrupt, using defaults:', err);
    return { ...DEFAULT_SETTINGS };
  }
}

/** Returns false instead of silently pretending a failed write persisted. */
export function saveSettings(
  settings: GameSettings,
  storage?: SettingsStorage | null,
): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(
      SETTINGS_SAVE_KEY,
      JSON.stringify({
        version: SETTINGS_SAVE_VERSION,
        settings: sanitizeSettings(settings),
      }),
    );
    return true;
  } catch (err) {
    console.warn('[Spriteling Arena] Could not save settings:', err);
    return false;
  }
}
