import type { PersistentRecords, RunSaveSnapshot } from './types';

export const RUN_SAVE_KEY = 'spriteling_arena_run_v1';
export const RECORDS_SAVE_KEY = 'spriteling_arena_records_v1';
export const RUN_SAVE_VERSION = 1;
export const RECORDS_SAVE_VERSION = 1;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createDefaultRecords(): PersistentRecords {
  return {
    version: RECORDS_SAVE_VERSION,
    highestWave: 1,
    bestScore: 0,
    totalEnemiesDefeated: 0,
    totalBossesDefeated: 0,
    bestSurvivalSeconds: 0,
    totalRuns: 0,
  };
}

function getBrowserStorage(): KeyValueStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

export function loadPersistentRecords(storage?: KeyValueStorage | null): PersistentRecords {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return createDefaultRecords();

  try {
    const raw = store.getItem(RECORDS_SAVE_KEY);
    if (!raw) return createDefaultRecords();
    const parsed = JSON.parse(raw) as Partial<PersistentRecords>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== RECORDS_SAVE_VERSION) {
      return createDefaultRecords();
    }
    return {
      version: RECORDS_SAVE_VERSION,
      highestWave: isFiniteNonNeg(parsed.highestWave) ? Math.max(1, Math.floor(parsed.highestWave)) : 1,
      bestScore: isFiniteNonNeg(parsed.bestScore) ? Math.floor(parsed.bestScore) : 0,
      totalEnemiesDefeated: isFiniteNonNeg(parsed.totalEnemiesDefeated)
        ? Math.floor(parsed.totalEnemiesDefeated)
        : 0,
      totalBossesDefeated: isFiniteNonNeg(parsed.totalBossesDefeated)
        ? Math.floor(parsed.totalBossesDefeated)
        : 0,
      bestSurvivalSeconds: isFiniteNonNeg(parsed.bestSurvivalSeconds)
        ? Math.round(parsed.bestSurvivalSeconds)
        : 0,
      totalRuns: isFiniteNonNeg(parsed.totalRuns) ? Math.floor(parsed.totalRuns) : 0,
    };
  } catch {
    return createDefaultRecords();
  }
}

export function savePersistentRecords(
  records: PersistentRecords,
  storage?: KeyValueStorage | null,
): void {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return;
  try {
    store.setItem(
      RECORDS_SAVE_KEY,
      JSON.stringify({ ...records, version: RECORDS_SAVE_VERSION }),
    );
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function mergeRunIntoRecords(
  prev: PersistentRecords,
  waveNumber: number,
  score: number,
  enemiesDefeated: number,
  bossesDefeated: number,
  survivalSeconds: number,
): PersistentRecords {
  return {
    version: RECORDS_SAVE_VERSION,
    highestWave: Math.max(prev.highestWave, Math.max(1, Math.floor(waveNumber))),
    bestScore: Math.max(prev.bestScore, Math.max(0, Math.floor(score))),
    totalEnemiesDefeated: prev.totalEnemiesDefeated + Math.max(0, Math.floor(enemiesDefeated)),
    totalBossesDefeated: prev.totalBossesDefeated + Math.max(0, Math.floor(bossesDefeated)),
    bestSurvivalSeconds: Math.max(prev.bestSurvivalSeconds, Math.max(0, Math.round(survivalSeconds))),
    totalRuns: prev.totalRuns + 1,
  };
}

export function saveRunSnapshot(
  snapshot: RunSaveSnapshot,
  storage?: KeyValueStorage | null,
): void {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return;
  try {
    store.setItem(RUN_SAVE_KEY, JSON.stringify({ ...snapshot, version: RUN_SAVE_VERSION }));
  } catch {
    // Ignore storage errors
  }
}

export function loadRunSnapshot(storage?: KeyValueStorage | null): RunSaveSnapshot | null {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return null;
  try {
    const raw = store.getItem(RUN_SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<RunSaveSnapshot>;
    if (!data || typeof data !== 'object' || data.version !== RUN_SAVE_VERSION) {
      return null;
    }
    if (
      typeof data.selectedCharacterId !== 'string' ||
      !isFiniteNonNeg(data.waveNumber) ||
      data.waveNumber < 1 ||
      !isFiniteNonNeg(data.gold) ||
      !isFiniteNonNeg(data.xp) ||
      !isFiniteNonNeg(data.xpToNextLevel) ||
      !isFiniteNonNeg(data.level) ||
      data.level < 1 ||
      !Array.isArray(data.selectedUpgrades) ||
      !Array.isArray(data.inventory) ||
      !data.equippedIds ||
      typeof data.equippedIds !== 'object' ||
      !data.stats ||
      typeof data.stats !== 'object'
    ) {
      return null;
    }
    return data as RunSaveSnapshot;
  } catch {
    return null;
  }
}

export function clearRunSnapshot(storage?: KeyValueStorage | null): void {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return;
  try {
    store.removeItem(RUN_SAVE_KEY);
  } catch {
    // Ignore
  }
}
