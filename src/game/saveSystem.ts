import { getXpRequiredForLevel } from './data/progressionData';
import {
  EquipmentSlot,
  ItemRarity,
  type AppliedUpgrade,
  type ElementType,
  type EquipmentItem,
  type PersistentRecords,
  type RunSaveSnapshot,
  type RunStats,
  type StatModifiers,
} from './types';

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
    totalGoldEarned: 0,
  };
}

function getBrowserStorage(): KeyValueStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch (err) {
    console.warn('[Spriteling Arena] Save storage is unavailable:', err);
    return null;
  }
  return null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isFiniteNonNeg(v: unknown): v is number {
  return isFiniteNumber(v) && v >= 0;
}

/** Finite non-negative integer, or the fallback when the value is unusable. */
function sanitizeCount(v: unknown, fallback = 0): number {
  return isFiniteNonNeg(v) ? Math.floor(v) : fallback;
}

/** Finite number (any sign), or the fallback when the value is unusable. */
function sanitizeFinite(v: unknown, fallback = 0): number {
  return isFiniteNumber(v) ? v : fallback;
}

function sanitizeString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export function loadPersistentRecords(storage?: KeyValueStorage | null): PersistentRecords {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return createDefaultRecords();

  let raw: string | null;
  try {
    raw = store.getItem(RECORDS_SAVE_KEY);
  } catch (err) {
    console.warn('[Spriteling Arena] Could not read saved records:', err);
    return createDefaultRecords();
  }
  if (!raw) return createDefaultRecords();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    console.warn('[Spriteling Arena] Saved records are corrupt, starting fresh:', err);
    return createDefaultRecords();
  }
  if (!isRecord(parsed)) {
    console.warn('[Spriteling Arena] Saved records have an unexpected shape, starting fresh.');
    return createDefaultRecords();
  }
  if (parsed.version !== RECORDS_SAVE_VERSION) {
    console.warn(
      `[Spriteling Arena] Saved records version ${String(parsed.version)} is not supported ` +
        `(expected ${RECORDS_SAVE_VERSION}); starting fresh.`,
    );
    return createDefaultRecords();
  }
  return {
    version: RECORDS_SAVE_VERSION,
    highestWave: Math.max(1, sanitizeCount(parsed.highestWave, 1)),
    bestScore: sanitizeCount(parsed.bestScore),
    totalEnemiesDefeated: sanitizeCount(parsed.totalEnemiesDefeated),
    totalBossesDefeated: sanitizeCount(parsed.totalBossesDefeated),
    bestSurvivalSeconds: isFiniteNonNeg(parsed.bestSurvivalSeconds)
      ? Math.round(parsed.bestSurvivalSeconds)
      : 0,
    totalRuns: sanitizeCount(parsed.totalRuns),
    totalGoldEarned: sanitizeCount(parsed.totalGoldEarned),
    ...(typeof parsed.lastRecordedRunId === 'string' && parsed.lastRecordedRunId
      ? { lastRecordedRunId: parsed.lastRecordedRunId }
      : {}),
  };
}

/** Returns false (and warns) instead of silently swallowing storage failures. */
export function savePersistentRecords(
  records: PersistentRecords,
  storage?: KeyValueStorage | null,
): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(
      RECORDS_SAVE_KEY,
      JSON.stringify({ ...records, version: RECORDS_SAVE_VERSION }),
    );
    return true;
  } catch (err) {
    console.warn('[Spriteling Arena] Could not save records (quota or private mode?):', err);
    return false;
  }
}

/**
 * Merge a finished run into the persistent records. When `runId` is given
 * and that run was already merged, the records are returned unchanged, so
 * defeat/victory/surrender paths can never count the same run twice.
 */
export function mergeRunIntoRecords(
  prev: PersistentRecords,
  waveNumber: number,
  score: number,
  enemiesDefeated: number,
  bossesDefeated: number,
  survivalSeconds: number,
  runId?: string,
  goldEarned = 0,
): PersistentRecords {
  if (runId && prev.lastRecordedRunId === runId) {
    return prev;
  }
  return {
    version: RECORDS_SAVE_VERSION,
    highestWave: Math.max(prev.highestWave, Math.max(1, Math.floor(sanitizeFinite(waveNumber, 1)))),
    bestScore: Math.max(prev.bestScore, sanitizeCount(score)),
    totalEnemiesDefeated: prev.totalEnemiesDefeated + sanitizeCount(enemiesDefeated),
    totalBossesDefeated: prev.totalBossesDefeated + sanitizeCount(bossesDefeated),
    bestSurvivalSeconds: Math.max(
      prev.bestSurvivalSeconds,
      isFiniteNonNeg(survivalSeconds) ? Math.round(survivalSeconds) : 0,
    ),
    totalRuns: prev.totalRuns + 1,
    totalGoldEarned: (prev.totalGoldEarned ?? 0) + sanitizeCount(goldEarned),
    ...(runId ? { lastRecordedRunId: runId } : {}),
  };
}

/** Returns false (and warns) instead of silently swallowing storage failures. */
export function saveRunSnapshot(
  snapshot: RunSaveSnapshot,
  storage?: KeyValueStorage | null,
): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(RUN_SAVE_KEY, JSON.stringify({ ...snapshot, version: RUN_SAVE_VERSION }));
    return true;
  } catch (err) {
    console.warn('[Spriteling Arena] Could not save the current run:', err);
    return false;
  }
}

const VALID_SLOTS = new Set<string>(Object.values(EquipmentSlot));
const VALID_RARITIES = new Set<string>(Object.values(ItemRarity));
const VALID_ELEMENTS = new Set<string>([
  'Fire',
  'Water',
  'Earth',
  'Lightning',
  'Wind',
  'Ice',
  'Nature',
  'Shadow',
]);

const STAT_MODIFIER_KEYS: (keyof StatModifiers)[] = [
  'attackPower',
  'attackPowerPct',
  'critChance',
  'critDamage',
  'attackSpeedPct',
  'projectileDamagePct',
  'maxHp',
  'maxHpPct',
  'defense',
  'hpRegen',
  'damageReduction',
  'moveSpeedPct',
  'goldBonusPct',
  'xpBonusPct',
  'cooldownReduction',
  'fireDamagePct',
  'waterHealOnHit',
  'earthDefense',
  'lightningAttackSpeedPct',
  'windMoveSpeedPct',
  'iceSlowPct',
  'natureRegen',
  'shadowDamagePct',
  'burnDps',
  'aoeExplosionChance',
  'aoeExplosionPct',
];

function sanitizeModifiers(v: unknown): StatModifiers | null {
  if (!isRecord(v)) return null;
  const out: StatModifiers = {};
  for (const key of STAT_MODIFIER_KEYS) {
    const value = v[key];
    if (isFiniteNumber(value)) {
      out[key] = value;
    }
  }
  return out;
}

function sanitizeUpgrades(v: unknown): AppliedUpgrade[] {
  if (!Array.isArray(v)) return [];
  const byId = new Map<string, number>();
  for (const entry of v.slice(0, 200)) {
    if (!isRecord(entry)) continue;
    const upgradeId = entry.upgradeId;
    if (typeof upgradeId !== 'string' || !upgradeId) continue;
    const stacks = sanitizeCount(entry.stacks);
    if (stacks < 1) continue;
    byId.set(upgradeId, (byId.get(upgradeId) ?? 0) + stacks);
  }
  return [...byId.entries()].map(([upgradeId, stacks]) => ({ upgradeId, stacks }));
}

function sanitizeInventory(v: unknown): EquipmentItem[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const items: EquipmentItem[] = [];
  for (const entry of v.slice(0, 500)) {
    if (!isRecord(entry)) continue;
    const { id, templateId, name, slot, element, rarity } = entry;
    if (typeof id !== 'string' || !id || seen.has(id)) continue;
    if (typeof templateId !== 'string' || !templateId) continue;
    if (typeof name !== 'string' || !name) continue;
    if (typeof slot !== 'string' || !VALID_SLOTS.has(slot)) continue;
    if (typeof element !== 'string' || !VALID_ELEMENTS.has(element)) continue;
    if (typeof rarity !== 'string' || !VALID_RARITIES.has(rarity)) continue;
    const baseStats = sanitizeModifiers(entry.baseStats);
    if (!baseStats) continue;
    const passiveModifiers = sanitizeModifiers(entry.passiveModifiers);
    seen.add(id);
    items.push({
      id,
      templateId,
      name,
      description: sanitizeString(entry.description),
      slot: slot as EquipmentSlot,
      element: element as ElementType,
      rarity: rarity as ItemRarity,
      level: Math.max(1, sanitizeCount(entry.level, 1)),
      baseStats,
      passiveName: sanitizeString(entry.passiveName),
      passiveDescription: sanitizeString(entry.passiveDescription),
      ...(passiveModifiers ? { passiveModifiers } : {}),
      iconKey: sanitizeString(entry.iconKey),
      sellValue: sanitizeCount(entry.sellValue),
    });
  }
  return items;
}

function sanitizeEquippedIds(
  v: unknown,
  inventory: EquipmentItem[],
): Partial<Record<EquipmentSlot, string>> {
  const out: Partial<Record<EquipmentSlot, string>> = {};
  if (!isRecord(v)) return out;
  for (const slot of Object.values(EquipmentSlot)) {
    const id = v[slot];
    if (typeof id !== 'string' || !id) continue;
    const item = inventory.find((entry) => entry.id === id);
    // Only keep equipment that still exists and actually fits the slot.
    if (item && item.slot === slot) {
      out[slot] = id;
    }
  }
  return out;
}

const RUN_STAT_KEYS: (keyof RunStats)[] = [
  'wavesCleared',
  'totalWaves',
  'enemiesDefeated',
  'elitesDefeated',
  'bossesDefeated',
  'damageDealt',
  'damageTaken',
  'criticalHits',
  'goldEarned',
  'goldSpent',
  'xpEarned',
  'levelReached',
  'score',
  'elapsedSeconds',
  'bestWave',
];

function sanitizeRunStats(v: unknown): RunStats {
  const source = isRecord(v) ? v : {};
  const out = {} as RunStats;
  for (const key of RUN_STAT_KEYS) {
    const value = source[key];
    out[key] =
      key === 'elapsedSeconds'
        ? isFiniteNonNeg(value)
          ? value
          : 0
        : sanitizeCount(value);
  }
  return out;
}

/**
 * Load and deep-validate a saved run. Identity fields (character, arrays,
 * objects) must be present or the save is rejected; numeric fields are
 * repaired to safe finite values so the HUD can never show Infinity/NaN
 * (notably xpToNextLevel, which is rebuilt from the level when <= 0).
 */
export function loadRunSnapshot(storage?: KeyValueStorage | null): RunSaveSnapshot | null {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return null;

  let raw: string | null;
  try {
    raw = store.getItem(RUN_SAVE_KEY);
  } catch (err) {
    console.warn('[Spriteling Arena] Could not read the saved run:', err);
    return null;
  }
  if (!raw) return null;

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.warn('[Spriteling Arena] Saved run is corrupt and will be ignored:', err);
    return null;
  }
  if (!isRecord(data)) {
    console.warn('[Spriteling Arena] Saved run has an unexpected shape and will be ignored.');
    return null;
  }
  if (data.version !== RUN_SAVE_VERSION) {
    console.warn(
      `[Spriteling Arena] Saved run version ${String(data.version)} is not supported ` +
        `(expected ${RUN_SAVE_VERSION}); it will be ignored.`,
    );
    return null;
  }
  if (
    typeof data.selectedCharacterId !== 'string' ||
    !data.selectedCharacterId ||
    !Array.isArray(data.selectedUpgrades) ||
    !Array.isArray(data.inventory) ||
    !isRecord(data.equippedIds) ||
    !isRecord(data.stats)
  ) {
    console.warn('[Spriteling Arena] Saved run is missing required fields and will be ignored.');
    return null;
  }

  const level = Math.max(1, sanitizeCount(data.level, 1));
  const xpToNextLevel =
    isFiniteNumber(data.xpToNextLevel) && data.xpToNextLevel > 0
      ? Math.max(1, Math.round(data.xpToNextLevel))
      : getXpRequiredForLevel(level);
  const inventory = sanitizeInventory(data.inventory);

  return {
    version: RUN_SAVE_VERSION,
    ...(typeof data.runId === 'string' && data.runId ? { runId: data.runId } : {}),
    savedAt: sanitizeCount(data.savedAt),
    selectedCharacterId: data.selectedCharacterId,
    waveNumber: Math.max(1, sanitizeCount(data.waveNumber, 1)),
    gold: sanitizeCount(data.gold),
    xp: sanitizeCount(data.xp),
    xpToNextLevel,
    level,
    playerHp: sanitizeCount(data.playerHp),
    playerBaseMaxHpBonus: sanitizeFinite(data.playerBaseMaxHpBonus),
    playerBaseDamageBonus: sanitizeFinite(data.playerBaseDamageBonus),
    playerBaseSpeedBonus: sanitizeFinite(data.playerBaseSpeedBonus),
    playerBaseCritBonus: sanitizeFinite(data.playerBaseCritBonus),
    goldCharmStacks: sanitizeCount(data.goldCharmStacks),
    selectedUpgrades: sanitizeUpgrades(data.selectedUpgrades),
    inventory,
    equippedIds: sanitizeEquippedIds(data.equippedIds, inventory),
    shopRerollCount: sanitizeCount(data.shopRerollCount),
    stats: sanitizeRunStats(data.stats),
    endlessMode: data.endlessMode === true,
  };
}

export function clearPersistentRecords(storage?: KeyValueStorage | null): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    store.removeItem(RECORDS_SAVE_KEY);
    return true;
  } catch (err) {
    console.warn('[Spriteling Arena] Could not clear saved records:', err);
    return false;
  }
}

export function clearRunSnapshot(storage?: KeyValueStorage | null): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    store.removeItem(RUN_SAVE_KEY);
    return true;
  } catch (err) {
    console.warn('[Spriteling Arena] Could not clear the saved run:', err);
    return false;
  }
}
