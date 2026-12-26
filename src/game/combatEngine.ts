import { getBossDefinition, resolveBossPhase } from './data/bossData';
import { BASE_DEFENSE_FACTOR, getCharacterById } from './data/characters';
import {
  computeEquipmentPrice,
  computeEquipmentUpgradeCost,
  computeGoldReward,
  computeRerollCost,
  ECONOMY_CONFIG,
  SPECIAL_SHOP_ITEMS,
} from './data/economyData';
import { getEnemyById } from './data/enemies';
import {
  createStarterEquipmentForElement,
  generateRandomEquipment,
  getScaledEquipmentStats,
} from './data/equipmentData';
import {
  generateEndlessWave,
  getNextBossWave,
  getXpRequiredForLevel,
  PROGRESSION_CONFIG,
} from './data/progressionData';
import { computeActiveSynergies, sumSynergyModifiers } from './data/synergyData';
import {
  getUpgradeById,
  mergeModifiers,
  rollLevelUpChoices,
} from './data/upgradeData';
import { getSignatureSkill } from './data/skillData';
import { pickRewardOptions } from './data/waves';
import {
  ARENA_CONFIG,
  AttackType,
  CombatStatusLabel,
  EnemyArchetype,
  GamePhase,
  ItemRarity,
  Team,
  UnitState,
  type ActiveSynergy,
  type AppliedUpgrade,
  type ArenaConfig,
  type BossPhaseInfo,
  type CombatEvent,
  type DerivedPlayerStats,
  type ElementType,
  type EquipmentItem,
  type EquipmentSlot,
  type HudSnapshot,
  type PersistentRecords,
  type ProjectileSnapshot,
  type RewardOption,
  type RunSaveSnapshot,
  type RunStats,
  type ShopOffer,
  type StatModifiers,
  type UnitSnapshot,
  type UpgradeDefinition,
  type WaveDefinition,
} from './types';
import {
  createDefaultRecords,
  mergeRunIntoRecords,
  RUN_SAVE_VERSION,
} from './saveSystem';

interface SimUnit extends UnitSnapshot {
  attackDamage: number;
  attackRange: number;
  preferredRange?: number;
  attackCooldown: number;
  windupDuration: number;
  recoveryDuration: number;
  moveSpeed: number;
  baseMoveSpeed: number;
  critChance: number;
  critMultiplier: number;
  attackType: AttackType;
  projectileSpeed?: number;
  projectileRadius?: number;
  projectileColor?: number;
  projectileEmissiveColor?: number;
  projectileMaxDistance?: number;
  goldReward: number;
  xpReward: number;
  knockVx: number;
  knockVz: number;
  attackDidFire: boolean;
  specialCooldownTimer: number;
  specialCooldown: number;
  burnDps: number;
  burnTickTimer: number;
  slowPct: number;
  slamActive: boolean;
  slamDamage: number;
  activePattern: string;
}

interface PendingSpawn {
  enemyId: string;
  x: number;
  z: number;
  timer: number;
  hpScale: number;
  damageScale: number;
  speedScale: number;
  goldScale: number;
  xpScale: number;
  isBoss: boolean;
}

export type CombatEventListener = (event: CombatEvent) => void;

export interface CombatEngineOptions {
  arenaConfig?: Partial<ArenaConfig>;
  rng?: () => number;
  waves?: WaveDefinition[];
  endlessMode?: boolean;
}

export function clampToArena(
  x: number,
  z: number,
  unitRadius: number,
  arenaRadius: number,
): { x: number; z: number } {
  const maxR = Math.max(0.5, arenaRadius - unitRadius);
  const distSq = x * x + z * z;
  if (distSq <= maxR * maxR) {
    return { x, z };
  }
  const dist = Math.sqrt(distSq);
  return {
    x: (x / dist) * maxR,
    z: (z / dist) * maxR,
  };
}

export function calculateDamage(
  baseDamage: number,
  critChance: number,
  critMultiplier: number,
  rngValue: number,
): { amount: number; isCrit: boolean } {
  const isCrit = rngValue < critChance;
  const amount = Math.max(1, Math.round(isCrit ? baseDamage * critMultiplier : baseDamage));
  return { amount, isCrit };
}

export function applyDefenseReduction(
  rawDamage: number,
  defense: number,
  damageReductionPct = 0,
): number {
  const safeDef = Math.max(0, defense);
  const defMult = 100 / (100 + safeDef);
  const redMult = 1 - Math.min(0.65, Math.max(0, damageReductionPct));
  return Math.max(1, Math.round(rawDamage * defMult * redMult));
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(current: number, target: number, alpha: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.min(1, Math.max(0, alpha));
}

let runSeq = 0;

/** Unique id per run, kept across Continue so records merge exactly once. */
function createRunId(): string {
  runSeq += 1;
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10);
  return `run_${Date.now().toString(36)}_${runSeq}_${random}`;
}

function getElementDamageBonus(mods: StatModifiers, element: string): number {
  switch (element) {
    case 'Fire':
      return mods.fireDamagePct ?? 0;
    case 'Shadow':
      return mods.shadowDamagePct ?? 0;
    default:
      return 0;
  }
}

export class CombatEngine {
  public readonly config: ArenaConfig;
  public readonly customWaves?: WaveDefinition[];
  public readonly endlessMode: boolean;
  private readonly rng: () => number;

  private phase: GamePhase = GamePhase.MAIN_MENU;
  private previousPhase: GamePhase | null = null;
  private selectedCharacterId = 'ignis';
  private currentWaveNumber = 1;
  private currentWaveDef: WaveDefinition | null = null;
  private units: SimUnit[] = [];
  private projectiles: ProjectileSnapshot[] = [];
  private pendingSpawns: PendingSpawn[] = [];
  private listeners: CombatEventListener[] = [];

  private nextUnitSeq = 1;
  private nextProjectileSeq = 1;
  private nextOfferSeq = 1;
  private simTime = 0;
  private accumulator = 0;
  private hitstopTimer = 0;
  private regenAccumulator = 0;
  private bossIntroTimer = 0;

  // Economy & Progression
  private gold = 0;
  private lastGoldGain = 0;
  private lastGoldGainSeq = 0;
  private xp = 0;
  private level = 1;
  private xpToNextLevel = getXpRequiredForLevel(1);
  private pendingLevelUps = 0;
  private levelUpChoices: UpgradeDefinition[] = [];
  private selectedUpgrades: AppliedUpgrade[] = [];
  private waveRewardClaimedForWave = 0;
  private gameOverRecordedForRun = false;
  private runId: string | null = null;

  // Permanent run bonuses from wave rewards / special shop potions
  private playerBaseMaxHpBonus = 0;
  private playerBaseDamageBonus = 0;
  private playerBaseSpeedBonus = 0;
  private playerBaseCritBonus = 0;
  private goldCharmStacks = 0;

  // Equipment, Synergies & Shop
  private inventory: EquipmentItem[] = [];
  private equippedIds: Partial<Record<EquipmentSlot, string>> = {};
  private activeSynergies: ActiveSynergy[] = [];
  private shopOffers: ShopOffer[] = [];
  private shopRerollCount = 0;

  // Derived cached stats
  private derivedStats: DerivedPlayerStats;

  private speedMultiplier: 1 | 2 = 1;
  private muted = false;
  private enemiesTotalInWave = 0;
  private rewardOptions: RewardOption[] = [];
  private rewardGoldBonus = 0;
  private phaseTransitionTimer = 0;
  private pendingOutcome: 'victory' | 'defeat' | 'reward' | null = null;
  private stats: RunStats;
  private records: PersistentRecords = createDefaultRecords();
  private hasSavedRunFlag = false;

  // Signature Ultimate Skill state
  private skillCooldownRemaining = 2.4;
  private skillAutoCast = true;
  private skillWindupTimer = 0;
  private skillWindupDuration = 0.42;
  private skillTargetX = 0;
  private skillTargetZ = 0;
  private skillBannerTimer = 0;
  private skillBannerName: string | null = null;

  constructor(options: CombatEngineOptions = {}) {
    this.config = { ...ARENA_CONFIG, ...options.arenaConfig };
    this.rng = options.rng ?? Math.random;
    this.customWaves = options.waves;
    this.endlessMode = options.endlessMode ?? !options.waves;
    this.stats = this.createInitialStats();
    this.derivedStats = this.computeDerivedStats();
    this.spawnShowcasePlayer();
  }

  private createInitialStats(): RunStats {
    return {
      wavesCleared: 0,
      totalWaves: this.customWaves?.length ?? PROGRESSION_CONFIG.bossEveryNWaves,
      enemiesDefeated: 0,
      elitesDefeated: 0,
      bossesDefeated: 0,
      damageDealt: 0,
      damageTaken: 0,
      criticalHits: 0,
      goldEarned: 0,
      goldSpent: 0,
      xpEarned: 0,
      levelReached: 1,
      score: 0,
      elapsedSeconds: 0,
      bestWave: this.records.highestWave,
    };
  }

  public onEvent(listener: CombatEventListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== listener);
    };
  }

  private emit(event: Omit<CombatEvent, 'timestamp'>): void {
    const fullEvent: CombatEvent = { ...event, timestamp: this.simTime };
    for (let i = 0; i < this.listeners.length; i++) {
      this.listeners[i](fullEvent);
    }
  }

  public setRecords(records: PersistentRecords): void {
    this.records = { ...records };
    this.stats.bestWave = Math.max(this.stats.bestWave, records.highestWave);
  }

  public setHasSavedRun(flag: boolean): void {
    this.hasSavedRunFlag = flag;
  }

  public setBestWave(wave: number): void {
    const best = Math.max(this.records.highestWave, wave);
    this.records.highestWave = best;
    this.stats.bestWave = best;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public isBattlePhase(phase: GamePhase = this.phase): boolean {
    return phase === GamePhase.BATTLE || phase === GamePhase.BOSS_BATTLE;
  }

  public selectCharacter(characterId: string): void {
    const def = getCharacterById(characterId);
    this.selectedCharacterId = def.id;
    this.recomputePlayerStats(false);
    if (this.phase === GamePhase.MAIN_MENU || this.phase === GamePhase.CHARACTER_SELECT) {
      this.spawnShowcasePlayer();
    }
  }

  public setSpeedMultiplier(speed: 1 | 2): void {
    this.speedMultiplier = speed;
  }

  public cycleSpeed(): 1 | 2 {
    const next: 1 | 2 = this.speedMultiplier === 1 ? 2 : 1;
    this.speedMultiplier = next;
    return next;
  }

  /** Clear lifetime records without touching the current run or Continue save. */
  public resetRecords(): void {
    this.records = createDefaultRecords();
    this.stats.bestWave = this.records.highestWave;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public spawnShowcasePlayer(): void {
    this.units = [];
    this.projectiles = [];
    this.pendingSpawns = [];
    this.hitstopTimer = 0;
    this.pendingOutcome = null;
    this.phaseTransitionTimer = 0;
    this.recomputePlayerStats(false);
    const player = this.createPlayerUnit(this.selectedCharacterId, 0, 0);
    player.rotationY = 0;
    player.state = UnitState.IDLE;
    this.units.push(player);
  }

  public startNewRun(characterId?: string): void {
    if (characterId) {
      this.selectedCharacterId = getCharacterById(characterId).id;
    }
    const def = getCharacterById(this.selectedCharacterId);

    this.currentWaveNumber = 1;
    this.gold = 40;
    this.lastGoldGain = 0;
    this.xp = 0;
    this.level = 1;
    this.xpToNextLevel = getXpRequiredForLevel(1);
    this.pendingLevelUps = 0;
    this.levelUpChoices = [];
    this.selectedUpgrades = [];
    this.waveRewardClaimedForWave = 0;
    this.gameOverRecordedForRun = false;
    this.runId = createRunId();

    this.playerBaseMaxHpBonus = 0;
    this.playerBaseDamageBonus = 0;
    this.playerBaseSpeedBonus = 0;
    this.playerBaseCritBonus = 0;
    this.goldCharmStacks = 0;

    this.inventory = [];
    this.equippedIds = {};
    this.shopOffers = [];
    this.shopRerollCount = 0;

    // Give each Spriteling a matching elemental starter item
    const starter = createStarterEquipmentForElement(def.element);
    if (starter) {
      this.inventory.push(starter);
      this.equippedIds[starter.slot] = starter.id;
    }

    this.simTime = 0;
    this.accumulator = 0;
    this.hitstopTimer = 0;
    this.regenAccumulator = 0;
    this.bossIntroTimer = 0;
    this.skillCooldownRemaining = 2.6;
    this.skillWindupTimer = 0;
    this.skillBannerTimer = 0;
    this.skillBannerName = null;
    this.pendingOutcome = null;
    this.phaseTransitionTimer = 0;
    this.rewardOptions = [];
    this.rewardGoldBonus = 0;
    this.units = [];
    this.projectiles = [];
    this.pendingSpawns = [];
    this.stats = this.createInitialStats();

    this.recomputePlayerStats(false);
    const player = this.createPlayerUnit(
      this.selectedCharacterId,
      this.config.playerSpawn.x,
      this.config.playerSpawn.z,
    );
    player.rotationY = Math.PI;
    this.units.push(player);

    this.phase = GamePhase.BATTLE;
    this.beginWave(1);
  }

  /** Dev probe: jump straight to the Game Over / Victory panel. */
  public probeEndPhase(victory: boolean): void {
    if (victory) this.finishVictory();
    else this.triggerGameOver();
  }

  public startWaveForTesting(waveNumber: number): void {
    this.currentWaveNumber = Math.max(1, waveNumber);
    this.pendingOutcome = null;
    this.phaseTransitionTimer = 0;
    this.rewardOptions = [];
    this.waveRewardClaimedForWave = Math.max(0, this.currentWaveNumber - 1);
    const player = this.getPrimaryPlayer();
    if (!player) {
      const created = this.createPlayerUnit(
        this.selectedCharacterId,
        this.config.playerSpawn.x,
        this.config.playerSpawn.z,
      );
      this.units.push(created);
    } else {
      player.hp = player.maxHp;
      player.state = UnitState.IDLE;
    }
    this.beginWave(this.currentWaveNumber);
  }

  public pause(): void {
    if (this.isBattlePhase()) {
      this.previousPhase = this.phase;
      this.phase = GamePhase.PAUSED;
    }
  }

  public resume(): void {
    if (this.phase === GamePhase.PAUSED) {
      this.phase = this.previousPhase ?? (this.hasActiveBoss() ? GamePhase.BOSS_BATTLE : GamePhase.BATTLE);
      this.previousPhase = null;
    }
  }

  public togglePause(): void {
    if (this.isBattlePhase()) {
      this.pause();
    } else if (this.phase === GamePhase.PAUSED) {
      this.resume();
    }
  }

  public returnToMenu(): void {
    this.phase = GamePhase.MAIN_MENU;
    this.previousPhase = null;
    this.rewardOptions = [];
    this.levelUpChoices = [];
    this.pendingLevelUps = 0;
    this.pendingOutcome = null;
    this.phaseTransitionTimer = 0;
    this.bossIntroTimer = 0;
    this.spawnShowcasePlayer();
  }

  public openCharacterSelect(): void {
    this.phase = GamePhase.CHARACTER_SELECT;
    this.spawnShowcasePlayer();
  }

  // ---- Derived Stat & Synergy Computation ----

  private getEquippedMap(): Partial<Record<EquipmentSlot, EquipmentItem>> {
    const map: Partial<Record<EquipmentSlot, EquipmentItem>> = {};
    const slots = Object.keys(this.equippedIds) as EquipmentSlot[];
    for (const slot of slots) {
      const id = this.equippedIds[slot];
      if (!id) continue;
      const item = this.inventory.find((entry) => entry.id === id);
      if (item) map[slot] = item;
    }
    return map;
  }

  private computeDerivedStats(): DerivedPlayerStats {
    const def = getCharacterById(this.selectedCharacterId);
    const equipped = this.getEquippedMap();
    this.activeSynergies = computeActiveSynergies(equipped, def.element);

    const mods: StatModifiers = {};
    // 1. Selected upgrades
    for (const applied of this.selectedUpgrades) {
      const uDef = getUpgradeById(applied.upgradeId);
      if (uDef) mergeModifiers(mods, uDef.modifiers, applied.stacks);
    }
    // 2. Equipped items (base scaled by level + passive)
    for (const item of Object.values(equipped)) {
      if (!item) continue;
      mergeModifiers(mods, getScaledEquipmentStats(item));
    }
    // 3. Active elemental synergies
    mergeModifiers(mods, sumSynergyModifiers(this.activeSynergies));

    const maxHpBase = def.maxHp + this.playerBaseMaxHpBonus + (mods.maxHp ?? 0);
    const maxHp = Math.max(40, Math.round(maxHpBase * (1 + (mods.maxHpPct ?? 0))));

    const elemBonus = getElementDamageBonus(mods, def.element);
    const totalAtkPct =
      (mods.attackPowerPct ?? 0) + elemBonus + (mods.projectileDamagePct ?? 0);
    const attackDamage = Math.max(
      1,
      Math.round((def.attackDamage + this.playerBaseDamageBonus + (mods.attackPower ?? 0)) * (1 + totalAtkPct)),
    );

    const defense = Math.max(0, Math.round(def.defense * BASE_DEFENSE_FACTOR + (mods.defense ?? 0) + (mods.earthDefense ?? 0)));
    const damageReduction = Math.min(0.6, Math.max(0, mods.damageReduction ?? 0));

    const totalAtkSpeedPct =
      this.playerBaseSpeedBonus +
      (mods.attackSpeedPct ?? 0) +
      (mods.lightningAttackSpeedPct ?? 0);
    const cdr = Math.min(0.45, Math.max(0, mods.cooldownReduction ?? 0));
    const attackCooldown = Math.max(
      0.28,
      Number(((def.attackCooldown / (1 + totalAtkSpeedPct)) * (1 - cdr)).toFixed(3)),
    );

    const moveSpeed = Number(
      (def.moveSpeed * (1 + (mods.moveSpeedPct ?? 0) + (mods.windMoveSpeedPct ?? 0))).toFixed(2),
    );

    const critChance = Math.min(
      0.85,
      Math.max(0, def.critChance + this.playerBaseCritBonus + (mods.critChance ?? 0)),
    );
    const critMultiplier = Number((def.critMultiplier + (mods.critDamage ?? 0)).toFixed(2));

    const hpRegen = Number(((mods.hpRegen ?? 0) + (mods.natureRegen ?? 0)).toFixed(2));
    const goldBonusPct = (mods.goldBonusPct ?? 0) + this.goldCharmStacks * 0.12;
    const xpBonusPct = mods.xpBonusPct ?? 0;

    return {
      maxHp,
      attackDamage,
      defense,
      attackCooldown,
      moveSpeed,
      critChance,
      critMultiplier,
      hpRegen,
      damageReduction,
      goldBonusPct,
      xpBonusPct,
      cooldownReduction: cdr,
      projectileDamagePct: mods.projectileDamagePct ?? 0,
      burnDps: mods.burnDps ?? 0,
      waterHealOnHit: mods.waterHealOnHit ?? 0,
      iceSlowPct: Math.min(0.55, mods.iceSlowPct ?? 0),
      aoeExplosionChance: Math.min(0.85, mods.aoeExplosionChance ?? 0),
      aoeExplosionPct: mods.aoeExplosionPct ?? 0,
    };
  }

  private recomputePlayerStats(preserveRatio = true): void {
    const prevMax = this.derivedStats?.maxHp ?? getCharacterById(this.selectedCharacterId).maxHp;
    this.derivedStats = this.computeDerivedStats();
    const player = this.getPrimaryPlayer();
    if (!player) return;

    const deltaMax = this.derivedStats.maxHp - prevMax;
    player.maxHp = this.derivedStats.maxHp;
    if (preserveRatio && deltaMax > 0) {
      player.hp = Math.min(player.maxHp, player.hp + deltaMax);
    } else {
      player.hp = Math.min(player.maxHp, player.hp);
    }
    player.defense = this.derivedStats.defense;
    player.attackDamage = this.derivedStats.attackDamage;
    player.attackCooldown = this.derivedStats.attackCooldown;
    player.moveSpeed = this.derivedStats.moveSpeed;
    player.baseMoveSpeed = this.derivedStats.moveSpeed;
    player.critChance = this.derivedStats.critChance;
    player.critMultiplier = this.derivedStats.critMultiplier;
  }

  // ---- XP & Level-Up Flow ----

  public grantXp(rawAmount: number): void {
    if (rawAmount <= 0) return;
    const amount = Math.max(1, Math.round(rawAmount * (1 + this.derivedStats.xpBonusPct)));
    this.xp += amount;
    this.stats.xpEarned += amount;

    this.emit({ type: 'xp_gained', xp: amount });

    let leveled = false;
    while (this.xp >= this.xpToNextLevel) {
      this.xp -= this.xpToNextLevel;
      this.level += 1;
      this.xpToNextLevel = getXpRequiredForLevel(this.level);
      this.pendingLevelUps += 1;
      this.stats.levelReached = Math.max(this.stats.levelReached, this.level);
      leveled = true;
      this.emit({
        type: 'level_up',
        level: this.level,
      });
    }

    if (leveled && this.isBattlePhase()) {
      this.openNextLevelUpSelection();
    }
  }

  private openNextLevelUpSelection(): void {
    if (this.pendingLevelUps <= 0) return;
    if (this.phase !== GamePhase.LEVEL_UP_SELECTION) {
      this.previousPhase = this.isBattlePhase()
        ? this.phase
        : this.phase === GamePhase.EQUIPMENT_SHOP
          ? GamePhase.EQUIPMENT_SHOP
          : this.phase === GamePhase.WAVE_REWARD
            ? GamePhase.WAVE_REWARD
            : this.hasActiveBoss()
              ? GamePhase.BOSS_BATTLE
              : GamePhase.BATTLE;
    }
    this.levelUpChoices = rollLevelUpChoices(this.selectedUpgrades, this.rng, 3);
    this.phase = GamePhase.LEVEL_UP_SELECTION;
  }

  public selectUpgrade(upgradeId: string): boolean {
    if (this.phase !== GamePhase.LEVEL_UP_SELECTION) return false;
    const choice = this.levelUpChoices.find((u) => u.id === upgradeId);
    if (!choice) return false;

    const existing = this.selectedUpgrades.find((u) => u.upgradeId === choice.id);
    if (existing) {
      if (existing.stacks < choice.maxStacks) {
        existing.stacks += 1;
      }
    } else {
      this.selectedUpgrades.push({ upgradeId: choice.id, stacks: 1 });
    }

    this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
    this.recomputePlayerStats(true);

    const player = this.getPrimaryPlayer();
    if (player && choice.modifiers.maxHp) {
      this.emit({
        type: 'heal_applied',
        sourceId: player.id,
        team: Team.PLAYER,
        x: player.x,
        z: player.z,
        amount: choice.modifiers.maxHp,
      });
    }

    this.emit({
      type: 'upgrade_selected',
      rewardId: choice.id,
      itemName: choice.name,
      level: this.level,
    });

    if (this.pendingLevelUps > 0) {
      this.levelUpChoices = rollLevelUpChoices(this.selectedUpgrades, this.rng, 3);
      return true;
    }

    this.levelUpChoices = [];
    if (this.pendingOutcome === 'reward') {
      this.pendingOutcome = null;
      this.phase = GamePhase.WAVE_REWARD;
    } else {
      this.phase = this.previousPhase ?? (this.hasActiveBoss() ? GamePhase.BOSS_BATTLE : GamePhase.BATTLE);
    }
    this.previousPhase = null;
    return true;
  }

  // ---- Gold Economy, Shop & Equipment ----

  public addGold(rawAmount: number, x?: number, z?: number, applyBonus = true): number {
    if (rawAmount <= 0) return 0;
    const amount = applyBonus
      ? computeGoldReward(rawAmount, 1, this.derivedStats.goldBonusPct)
      : Math.round(rawAmount);
    this.gold += amount;
    this.lastGoldGain = amount;
    this.lastGoldGainSeq += 1;
    this.stats.goldEarned += amount;
    this.emit({
      type: 'gold_earned',
      amount,
      gold: amount,
      x,
      z,
    });
    return amount;
  }

  public spendGold(amount: number): boolean {
    if (!Number.isFinite(amount) || amount <= 0) return false;
    if (this.gold < amount) return false;
    this.gold = Math.max(0, Math.round(this.gold - amount));
    this.stats.goldSpent += Math.round(amount);
    return true;
  }

  public equipItem(itemId: string): boolean {
    const item = this.inventory.find((i) => i.id === itemId);
    if (!item) return false;
    this.equippedIds[item.slot] = item.id;
    this.recomputePlayerStats(true);
    this.emit({ type: 'equipment_changed', itemName: item.name });
    return true;
  }

  public unequipSlot(slot: EquipmentSlot): boolean {
    if (!this.equippedIds[slot]) return false;
    delete this.equippedIds[slot];
    this.recomputePlayerStats(false);
    this.emit({ type: 'equipment_changed' });
    return true;
  }

  public upgradeEquipment(itemId: string): boolean {
    const item = this.inventory.find((i) => i.id === itemId);
    if (!item || item.level >= ECONOMY_CONFIG.maxEquipmentLevel) return false;
    const cost = computeEquipmentUpgradeCost(item.level, item.rarity);
    if (!this.spendGold(cost)) return false;
    item.level += 1;
    item.sellValue = Math.round(item.sellValue + cost * 0.42);
    this.recomputePlayerStats(true);
    this.emit({ type: 'equipment_changed', itemName: item.name, gold: cost });
    return true;
  }

  public sellEquipment(itemId: string): boolean {
    const idx = this.inventory.findIndex((i) => i.id === itemId);
    if (idx === -1) return false;
    const item = this.inventory[idx];
    if (this.equippedIds[item.slot] === item.id) {
      delete this.equippedIds[item.slot];
    }
    this.inventory.splice(idx, 1);
    this.addGold(item.sellValue, undefined, undefined, false);
    this.recomputePlayerStats(false);
    this.emit({ type: 'equipment_changed', itemName: item.name });
    return true;
  }

  public addEquipmentToInventory(item: EquipmentItem, autoEquipIfEmpty = true): void {
    this.inventory.push(item);
    if (autoEquipIfEmpty && !this.equippedIds[item.slot]) {
      this.equippedIds[item.slot] = item.id;
      this.recomputePlayerStats(true);
    }
  }

  private generateShopOffers(): ShopOffer[] {
    const offers: ShopOffer[] = [];
    const def = getCharacterById(this.selectedCharacterId);
    const preferredElem = def.element as ElementType;

    for (let i = 0; i < ECONOMY_CONFIG.shopEquipmentOfferCount; i++) {
      const item = generateRandomEquipment(this.currentWaveNumber, this.rng, undefined, preferredElem);
      const baseCost = item.sellValue / ECONOMY_CONFIG.raritySellMultipliers[item.rarity];
      const cost = computeEquipmentPrice(
        Math.max(42, baseCost / ECONOMY_CONFIG.rarityPriceMultipliers[item.rarity]),
        item.rarity,
        this.currentWaveNumber,
      );
      offers.push({
        id: `offer_eq_${this.nextOfferSeq++}`,
        kind: 'equipment',
        cost,
        purchased: false,
        item,
      });
    }

    const pool = [...SPECIAL_SHOP_ITEMS];
    for (let i = 0; i < ECONOMY_CONFIG.shopSpecialOfferCount && pool.length > 0; i++) {
      const pickIdx = Math.floor(this.rng() * pool.length) % pool.length;
      const special = pool.splice(pickIdx, 1)[0];
      offers.push({
        id: `offer_sp_${this.nextOfferSeq++}`,
        kind: 'special',
        cost: Math.round(special.cost * (1 + (this.currentWaveNumber - 1) * 0.05)),
        purchased: false,
        special,
      });
    }

    return offers;
  }

  public openEquipmentShop(): void {
    this.shopOffers = this.generateShopOffers();
    this.shopRerollCount = 0;
    this.phase = GamePhase.EQUIPMENT_SHOP;
  }

  public rerollShop(): boolean {
    if (this.phase !== GamePhase.EQUIPMENT_SHOP) return false;
    const cost = computeRerollCost(this.shopRerollCount, this.currentWaveNumber);
    if (!this.spendGold(cost)) return false;
    this.shopRerollCount += 1;
    this.shopOffers = this.generateShopOffers();
    return true;
  }

  public buyShopOffer(offerId: string): boolean {
    const offer = this.shopOffers.find((o) => o.id === offerId && !o.purchased);
    if (!offer) return false;
    if (!this.spendGold(offer.cost)) return false;

    offer.purchased = true;
    const player = this.getPrimaryPlayer();

    if (offer.kind === 'equipment' && offer.item) {
      this.addEquipmentToInventory(offer.item, true);
      this.emit({
        type: 'item_purchased',
        itemName: offer.item.name,
        gold: offer.cost,
      });
    } else if (offer.kind === 'special' && offer.special) {
      const sp = offer.special;
      switch (sp.kind) {
        case 'heal_pct':
          if (player) {
            const heal = Math.round(player.maxHp * sp.value);
            player.hp = Math.min(player.maxHp, player.hp + heal);
            this.emit({
              type: 'heal_applied',
              sourceId: player.id,
              team: Team.PLAYER,
              x: player.x,
              z: player.z,
              amount: heal,
            });
          }
          break;
        case 'max_hp_potion':
          this.playerBaseMaxHpBonus += sp.value;
          this.recomputePlayerStats(true);
          break;
        case 'xp_tome':
          this.grantXp(sp.value);
          break;
        case 'gold_charm':
          this.goldCharmStacks += 1;
          this.recomputePlayerStats(false);
          break;
        case 'attack_elixir':
          this.playerBaseDamageBonus += sp.value;
          this.recomputePlayerStats(false);
          break;
      }
      this.emit({
        type: 'item_purchased',
        itemName: sp.name,
        gold: offer.cost,
      });
    }

    return true;
  }

  public applyRewardAndAdvance(rewardId?: string, openShopAfter = false): void {
    if (this.phase !== GamePhase.WAVE_REWARD) return;

    const player = this.getPrimaryPlayer();
    if (player && player.state !== UnitState.DEAD && player.state !== UnitState.DYING) {
      const reward =
        this.rewardOptions.find((r) => r.id === rewardId) ?? this.rewardOptions[0];
      if (reward) {
        switch (reward.kind) {
          case 'heal':
            player.hp = Math.min(player.maxHp, player.hp + reward.value);
            break;
          case 'damage':
            this.playerBaseDamageBonus += reward.value;
            this.recomputePlayerStats(false);
            break;
          case 'speed':
            this.playerBaseSpeedBonus += reward.value;
            this.recomputePlayerStats(false);
            break;
          case 'crit':
            this.playerBaseCritBonus += reward.value;
            this.recomputePlayerStats(false);
            break;
          case 'maxHp':
            this.playerBaseMaxHpBonus += reward.value;
            this.recomputePlayerStats(true);
            break;
        }
        this.emit({
          type: 'reward_applied',
          sourceId: player.id,
          team: Team.PLAYER,
          x: player.x,
          z: player.z,
          amount: reward.kind === 'heal' || reward.kind === 'maxHp' ? reward.value : 0,
          rewardId: reward.id,
        });
      }
      player.targetId = null;
      player.state = UnitState.IDLE;
      player.attackCooldownTimer = Math.min(player.attackCooldownTimer, 0.2);
    }

    this.rewardOptions = [];
    this.rewardGoldBonus = 0;

    if (!this.endlessMode && this.customWaves && this.currentWaveNumber >= this.customWaves.length) {
      this.finishVictory();
      return;
    }

    if (openShopAfter) {
      this.openEquipmentShop();
      return;
    }

    this.advanceToNextWave();
  }

  public advanceToNextWave(): void {
    this.currentWaveNumber += 1;
    const player = this.getPrimaryPlayer();
    if (player && player.state !== UnitState.DEAD && player.state !== UnitState.DYING) {
      player.targetId = null;
      player.state = UnitState.IDLE;
      player.attackCooldownTimer = Math.min(player.attackCooldownTimer, 0.2);
    }
    this.shopOffers = [];
    this.beginWave(this.currentWaveNumber);
  }

  // ---- Unit Creation ----

  private createPlayerUnit(characterId: string, x: number, z: number): SimUnit {
    const def = getCharacterById(characterId);
    const clamped = clampToArena(x, z, def.radius, this.config.playableRadius);
    const stats = this.derivedStats;
    return {
      id: `player_${this.nextUnitSeq++}`,
      definitionId: def.id,
      name: def.name,
      team: Team.PLAYER,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      defense: stats.defense,
      attackDamage: stats.attackDamage,
      attackRange: def.attackRange,
      attackCooldown: stats.attackCooldown,
      windupDuration: def.windupDuration,
      recoveryDuration: def.recoveryDuration,
      moveSpeed: stats.moveSpeed,
      baseMoveSpeed: stats.moveSpeed,
      critChance: stats.critChance,
      critMultiplier: stats.critMultiplier,
      attackType: def.attackType,
      projectileSpeed: def.projectile?.speed,
      projectileRadius: def.projectile?.radius,
      projectileColor: def.projectile?.color,
      projectileEmissiveColor: def.projectile?.emissiveColor,
      projectileMaxDistance: def.projectile?.maxDistance,
      goldReward: 0,
      xpReward: 0,
      x: clamped.x,
      z: clamped.z,
      rotationY: Math.PI,
      radius: def.radius,
      state: UnitState.IDLE,
      stateTimer: 0,
      attackCooldownTimer: 0.15,
      hurtFlashTimer: 0,
      deathTimer: 0,
      walkDistance: 0,
      targetId: null,
      hasAttackToken: true,
      windupProgress: 0,
      isBossScaled: false,
      isBoss: false,
      bossPhase: 0,
      burnTimer: 0,
      slowTimer: 0,
      slamTelegraphTimer: 0,
      slamRadius: 0,
      knockVx: 0,
      knockVz: 0,
      attackDidFire: false,
      specialCooldownTimer: 0,
      specialCooldown: 0,
      burnDps: 0,
      burnTickTimer: 0,
      slowPct: 0,
      slamActive: false,
      slamDamage: 0,
      activePattern: '',
    };
  }

  private createEnemyUnit(spawn: PendingSpawn): SimUnit {
    const def = getEnemyById(spawn.enemyId);
    const isBoss = spawn.isBoss || def.archetype === EnemyArchetype.BOSS;
    const isElite = def.archetype === EnemyArchetype.ELITE;
    const scaledRadius = isBoss ? def.radius : spawn.hpScale >= 1.8 && !isElite ? def.radius * 1.12 : def.radius;
    const clamped = clampToArena(spawn.x, spawn.z, scaledRadius, this.config.playableRadius);
    const maxHp = Math.max(10, Math.round(def.maxHp * spawn.hpScale));
    const speed = Number((def.moveSpeed * spawn.speedScale).toFixed(2));
    return {
      id: `${isBoss ? 'boss' : 'enemy'}_${this.nextUnitSeq++}`,
      definitionId: def.id,
      name: def.name,
      team: Team.ENEMY,
      archetype: def.archetype,
      hp: maxHp,
      maxHp,
      defense: def.defense,
      attackDamage: Math.max(1, Math.round(def.attackDamage * spawn.damageScale)),
      attackRange: def.attackRange,
      preferredRange: def.preferredRange,
      attackCooldown: def.attackCooldown,
      windupDuration: def.windupDuration,
      recoveryDuration: def.recoveryDuration,
      moveSpeed: speed,
      baseMoveSpeed: speed,
      critChance: def.critChance,
      critMultiplier: def.critMultiplier,
      attackType: def.attackType,
      projectileSpeed: def.projectile?.speed,
      projectileRadius: def.projectile?.radius,
      projectileColor: def.projectile?.color,
      projectileEmissiveColor: def.projectile?.emissiveColor,
      projectileMaxDistance: def.projectile?.maxDistance,
      goldReward: Math.max(1, Math.round(def.goldReward * spawn.goldScale)),
      xpReward: Math.max(1, Math.round(def.xpReward * spawn.xpScale)),
      x: clamped.x,
      z: clamped.z,
      rotationY: 0,
      radius: scaledRadius,
      state: UnitState.SPAWNING,
      stateTimer: isBoss ? 0.8 : 0.4,
      attackCooldownTimer: isBoss ? 1.1 : 0.45,
      hurtFlashTimer: 0,
      deathTimer: 0,
      walkDistance: 0,
      targetId: null,
      hasAttackToken: isBoss || isElite,
      windupProgress: 0,
      isBossScaled: isBoss || isElite,
      isBoss,
      bossPhase: isBoss ? 1 : 0,
      burnTimer: 0,
      slowTimer: 0,
      slamTelegraphTimer: 0,
      slamRadius: 0,
      knockVx: 0,
      knockVz: 0,
      attackDidFire: false,
      specialCooldownTimer: def.specialCooldown ? def.specialCooldown * 0.75 : 0,
      specialCooldown: def.specialCooldown ?? 0,
      burnDps: 0,
      burnTickTimer: 0,
      slowPct: 0,
      slamActive: false,
      slamDamage: 0,
      activePattern: isBoss ? 'Royal Volley' : '',
    };
  }

  private getWaveDefinition(waveNumber: number): WaveDefinition {
    if (this.customWaves) {
      return this.customWaves[waveNumber - 1] ?? generateEndlessWave(waveNumber, this.rng);
    }
    return generateEndlessWave(waveNumber, this.rng);
  }

  private beginWave(waveNumber: number): void {
    const wave = this.getWaveDefinition(waveNumber);
    this.currentWaveDef = wave;
    this.pendingSpawns = [];
    this.projectiles = [];
    this.units = this.units.filter((u) => u.team === Team.PLAYER || u.state !== UnitState.DEAD);

    let totalCount = 0;
    for (const entry of wave.spawns) {
      for (let i = 0; i < entry.count; i++) {
        const pos = entry.spawnPositions[i % entry.spawnPositions.length] ?? { x: 0, z: -5 };
        this.pendingSpawns.push({
          enemyId: entry.enemyId,
          x: pos.x,
          z: pos.z,
          timer: entry.delay + i * 0.34,
          hpScale: entry.hpScale,
          damageScale: entry.damageScale,
          speedScale: entry.speedScale,
          goldScale: entry.goldScale,
          xpScale: entry.xpScale ?? entry.goldScale,
          isBoss: Boolean(entry.isBoss),
        });
        totalCount += 1;
      }
    }

    this.enemiesTotalInWave = totalCount;
    this.pendingOutcome = null;
    this.phaseTransitionTimer = 0;
    this.setBestWave(wave.waveNumber);

    if (wave.isBossWave) {
      this.phase = GamePhase.BOSS_BATTLE;
      this.bossIntroTimer = getBossDefinition('king_umbra_puff').introDuration;
    } else {
      this.phase = GamePhase.BATTLE;
      this.bossIntroTimer = 0;
    }

    this.emit({
      type: 'wave_started',
      waveNumber: wave.waveNumber,
    });
  }

  // ---- Simulation Loop ----

  public update(rawDeltaSeconds: number): void {
    const clampedDt = Math.min(Math.max(rawDeltaSeconds, 0), 0.05);

    if (this.phase === GamePhase.MAIN_MENU || this.phase === GamePhase.CHARACTER_SELECT) {
      this.simTime += clampedDt;
      return;
    }

    if (!this.isBattlePhase()) {
      return;
    }

    const scaledDt = clampedDt * this.speedMultiplier;
    this.accumulator += scaledDt;

    let steps = 0;
    while (this.accumulator >= this.config.fixedTimestep && steps < this.config.maxSubSteps) {
      this.fixedStep(this.config.fixedTimestep);
      this.accumulator -= this.config.fixedTimestep;
      steps += 1;
    }
  }

  public fixedStep(dt: number): void {
    if (!this.isBattlePhase()) return;

    this.simTime += dt;
    this.stats.elapsedSeconds += dt;

    if (this.bossIntroTimer > 0) {
      this.bossIntroTimer = Math.max(0, this.bossIntroTimer - dt);
    }

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.hurtFlashTimer > 0) {
        u.hurtFlashTimer = Math.max(0, u.hurtFlashTimer - dt);
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.pendingOutcome !== null) {
      this.phaseTransitionTimer -= dt;
      this.updateDyingUnits(dt);
      if (this.phaseTransitionTimer <= 0) {
        const outcome = this.pendingOutcome;
        this.pendingOutcome = null;
        if (outcome === 'defeat') {
          this.triggerGameOver();
        } else if (outcome === 'victory') {
          this.finishVictory();
        } else if (outcome === 'reward') {
          this.phase = GamePhase.WAVE_REWARD;
        }
      }
      return;
    }

    this.updatePlayerRegen(dt);
    this.updatePlayerSkill(dt);
    this.updatePendingSpawns(dt);
    this.assignEnemyAttackTokens();
    this.updateStatusEffects(dt);
    this.updateUnits(dt);
    this.resolveUnitSeparation();
    this.updateProjectiles(dt);
    this.checkEndConditions();
  }

  public getSkillCooldownMax(): number {
    const skill = getSignatureSkill(this.selectedCharacterId);
    return Math.max(3.2, Number((skill.cooldownSeconds * (1 - this.derivedStats.cooldownReduction)).toFixed(2)));
  }

  public toggleSkillAutoCast(): boolean {
    this.skillAutoCast = !this.skillAutoCast;
    return this.skillAutoCast;
  }

  public triggerPlayerSkill(forceForTesting = false): boolean {
    if (!this.isBattlePhase()) return false;
    if (this.skillWindupTimer > 0) return false;
    if (!forceForTesting && this.skillCooldownRemaining > 0) return false;

    const player = this.getPrimaryPlayer();
    if (!player || !this.isUnitAlive(player)) return false;

    const aliveEnemies = this.units.filter((u) => u.team === Team.ENEMY && this.isUnitAlive(u));
    if (aliveEnemies.length === 0 && !forceForTesting) return false;

    const skill = getSignatureSkill(this.selectedCharacterId);
    const target = this.findActiveBoss() ?? this.selectTarget(player) ?? aliveEnemies[0];
    this.skillTargetX = target ? target.x : player.x;
    this.skillTargetZ = target ? target.z : Math.max(-4, player.z - 3);
    this.skillWindupDuration = skill.windupDuration;
    this.skillWindupTimer = skill.windupDuration;
    this.skillCooldownRemaining = this.getSkillCooldownMax();
    this.skillBannerName = skill.name;
    this.skillBannerTimer = 1.65;

    player.isCastingSkill = true;
    player.skillProgress = 0;
    if (target) {
      player.rotationY = Math.atan2(target.x - player.x, target.z - player.z);
    }

    this.emit({
      type: 'skill_windup',
      sourceId: player.id,
      team: Team.PLAYER,
      x: this.skillTargetX,
      z: this.skillTargetZ,
      radius: skill.radius,
      skillName: skill.name,
      vfxStyle: skill.vfxStyle,
      primaryColor: skill.primaryColor,
      secondaryColor: skill.secondaryColor,
      duration: skill.windupDuration,
    });
    return true;
  }

  private updatePlayerSkill(dt: number): void {
    if (this.skillBannerTimer > 0) {
      this.skillBannerTimer = Math.max(0, this.skillBannerTimer - dt);
      if (this.skillBannerTimer === 0) {
        this.skillBannerName = null;
      }
    }

    const player = this.getPrimaryPlayer();
    if (!player || !this.isUnitAlive(player)) {
      if (player) {
        player.isCastingSkill = false;
        player.skillProgress = 0;
      }
      this.skillWindupTimer = 0;
      return;
    }

    if (this.skillWindupTimer > 0) {
      this.skillWindupTimer -= dt;
      player.isCastingSkill = true;
      player.skillProgress = Math.min(
        1,
        1 - Math.max(0, this.skillWindupTimer) / Math.max(0.01, this.skillWindupDuration),
      );
      if (this.skillWindupTimer <= 0) {
        this.skillWindupTimer = 0;
        this.detonatePlayerSkill(player);
      }
      return;
    }

    player.isCastingSkill = false;
    player.skillProgress = 0;

    if (this.skillCooldownRemaining > 0) {
      this.skillCooldownRemaining = Math.max(0, this.skillCooldownRemaining - dt);
    } else if (this.skillAutoCast) {
      const hasEnemies = this.units.some((u) => u.team === Team.ENEMY && this.isUnitAlive(u));
      if (hasEnemies) {
        this.triggerPlayerSkill(false);
      }
    }
  }

  private detonatePlayerSkill(player: SimUnit): void {
    const skill = getSignatureSkill(this.selectedCharacterId);
    const tx = this.skillTargetX;
    const tz = this.skillTargetZ;

    player.isCastingSkill = false;
    player.skillProgress = 0;
    // Brief badass hitstop freeze on impact
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.085);

    this.emit({
      type: 'skill_cast',
      sourceId: player.id,
      team: Team.PLAYER,
      x: tx,
      z: tz,
      radius: skill.radius,
      skillName: skill.name,
      vfxStyle: skill.vfxStyle,
      primaryColor: skill.primaryColor,
      secondaryColor: skill.secondaryColor,
    });

    // Self heal for Water / Nature ultimates
    if (skill.healPct && skill.healPct > 0) {
      const healAmt = Math.max(10, Math.round(player.maxHp * skill.healPct));
      player.hp = Math.min(player.maxHp, player.hp + healAmt);
      this.emit({
        type: 'heal_applied',
        sourceId: player.id,
        team: Team.PLAYER,
        x: player.x,
        z: player.z,
        amount: healAmt,
      });
    }

    const baseSkillDmg = this.derivedStats.attackDamage * skill.damageMultiplier;
    for (let i = 0; i < this.units.length; i++) {
      const enemy = this.units[i];
      if (enemy.team !== Team.ENEMY || !this.isUnitAlive(enemy)) continue;
      const dx = enemy.x - tx;
      const dz = enemy.z - tz;
      const dist = Math.hypot(dx, dz);
      if (dist <= skill.radius + enemy.radius) {
        const critRes = calculateDamage(
          baseSkillDmg,
          Math.min(0.95, this.derivedStats.critChance + 0.25),
          this.derivedStats.critMultiplier,
          this.rng(),
        );
        this.applyDamage(player, enemy, critRes.amount, critRes.isCrit, dx, dz);
        // Extra badass knockback impulse
        if (this.isUnitAlive(enemy)) {
          const inv = dist > 0.01 ? 1 / dist : 1;
          const kb = enemy.isBoss ? skill.knockbackStrength * 0.2 : skill.knockbackStrength;
          enemy.knockVx += dx * inv * kb;
          enemy.knockVz += dz * inv * kb;
          if (skill.applyBurnDps) {
            enemy.burnTimer = 4.0;
            enemy.burnDps = Math.max(enemy.burnDps, skill.applyBurnDps);
          }
          if (skill.applySlowPct) {
            enemy.slowTimer = 3.2;
            enemy.slowPct = Math.max(enemy.slowPct, skill.applySlowPct);
          }
        }
      }
    }
  }

  private updatePlayerRegen(dt: number): void {
    const player = this.getPrimaryPlayer();
    if (!player || !this.isUnitAlive(player) || this.derivedStats.hpRegen <= 0) return;
    if (player.hp >= player.maxHp) return;
    this.regenAccumulator += this.derivedStats.hpRegen * dt;
    if (this.regenAccumulator >= 1) {
      const heal = Math.floor(this.regenAccumulator);
      this.regenAccumulator -= heal;
      player.hp = Math.min(player.maxHp, player.hp + heal);
      this.emit({
        type: 'heal_applied',
        sourceId: player.id,
        team: Team.PLAYER,
        x: player.x,
        z: player.z,
        amount: heal,
      });
    }
  }

  private updatePendingSpawns(dt: number): void {
    let activeEnemies = this.units.filter(
      (u) => u.team === Team.ENEMY && u.state !== UnitState.DEAD,
    ).length;

    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const spawn = this.pendingSpawns[i];
      spawn.timer -= dt;
      if (spawn.timer <= 0 && (spawn.isBoss || activeEnemies < this.config.maxActiveEnemies)) {
        const unit = this.createEnemyUnit(spawn);
        this.units.push(unit);
        this.pendingSpawns.splice(i, 1);
        activeEnemies += 1;

        if (unit.isBoss) {
          this.emit({
            type: 'boss_spawned',
            sourceId: unit.id,
            team: Team.ENEMY,
            x: unit.x,
            z: unit.z,
            unitName: unit.name,
          });
        } else {
          this.emit({
            type: 'unit_spawned',
            sourceId: unit.id,
            team: Team.ENEMY,
            x: unit.x,
            z: unit.z,
            unitName: unit.name,
          });
        }
      }
    }
  }

  private assignEnemyAttackTokens(): void {
    const aliveEnemies = this.units.filter(
      (u) => u.team === Team.ENEMY && this.isUnitAlive(u),
    );
    let activeTokens = 0;
    for (const e of aliveEnemies) {
      if (e.isBoss || e.archetype === EnemyArchetype.ELITE) {
        e.hasAttackToken = true;
      } else if (e.hasAttackToken) {
        activeTokens += 1;
      }
    }
    for (const e of aliveEnemies) {
      if (e.hasAttackToken) continue;
      if (activeTokens < this.config.maxAttackTokens) {
        e.hasAttackToken = true;
        activeTokens += 1;
      }
    }
  }

  private updateStatusEffects(dt: number): void {
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!this.isUnitAlive(u)) continue;

      if (u.slowTimer > 0) {
        u.slowTimer = Math.max(0, u.slowTimer - dt);
        u.moveSpeed = u.baseMoveSpeed * (1 - u.slowPct);
        if (u.slowTimer === 0) {
          u.slowPct = 0;
          u.moveSpeed = u.baseMoveSpeed;
        }
      } else {
        u.moveSpeed = u.baseMoveSpeed;
      }

      if (u.burnTimer > 0) {
        u.burnTimer = Math.max(0, u.burnTimer - dt);
        u.burnTickTimer += dt;
        if (u.burnTickTimer >= 0.5) {
          u.burnTickTimer -= 0.5;
          const tickDmg = Math.max(1, Math.round(u.burnDps * 0.5));
          this.applyRawDamageToUnit(null, u, tickDmg, false, true);
        }
      }
    }
  }

  private updateUnits(dt: number): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (unit.state === UnitState.DEAD) continue;

      if (unit.state === UnitState.DYING) {
        unit.deathTimer += dt;
        if (unit.deathTimer >= this.config.deathTransitionDuration) {
          unit.state = UnitState.DEAD;
        }
        continue;
      }

      // Boss Slam telegraph resolution
      if (unit.slamActive && unit.slamTelegraphTimer > 0) {
        unit.slamTelegraphTimer -= dt;
        if (unit.slamTelegraphTimer <= 0) {
          unit.slamActive = false;
          unit.slamTelegraphTimer = 0;
          this.executeBossSlam(unit);
        }
      }

      // Apply knockback decay
      if (Math.abs(unit.knockVx) > 0.01 || Math.abs(unit.knockVz) > 0.01) {
        unit.x += unit.knockVx * dt;
        unit.z += unit.knockVz * dt;
        const decay = Math.exp(-10 * dt);
        unit.knockVx *= decay;
        unit.knockVz *= decay;
        const clamped = clampToArena(unit.x, unit.z, unit.radius, this.config.playableRadius);
        unit.x = clamped.x;
        unit.z = clamped.z;
      }

      if (unit.state === UnitState.SPAWNING) {
        unit.stateTimer -= dt;
        if (unit.stateTimer <= 0) {
          unit.state = UnitState.IDLE;
        }
        continue;
      }

      if (unit.attackCooldownTimer > 0) {
        unit.attackCooldownTimer = Math.max(0, unit.attackCooldownTimer - dt);
      }
      if (unit.specialCooldownTimer > 0) {
        unit.specialCooldownTimer = Math.max(0, unit.specialCooldownTimer - dt);
      }

      if (unit.state === UnitState.HURT) {
        unit.stateTimer -= dt;
        if (unit.stateTimer <= 0) {
          unit.state = UnitState.IDLE;
        }
        continue;
      }

      if (unit.state === UnitState.WINDUP) {
        unit.stateTimer -= dt;
        unit.windupProgress = Math.min(
          1,
          1 - unit.stateTimer / Math.max(0.01, unit.windupDuration),
        );
        const target = this.findUnitById(unit.targetId);
        if (target && this.isUnitAlive(target)) {
          const desiredAngle = Math.atan2(target.x - unit.x, target.z - unit.z);
          unit.rotationY = lerpAngle(unit.rotationY, desiredAngle, 12 * dt);
        }
        if (unit.stateTimer <= 0) {
          unit.state = UnitState.ATTACKING;
          unit.stateTimer = 0.08;
          unit.attackDidFire = false;
          unit.windupProgress = 1;
        }
        continue;
      }

      if (unit.state === UnitState.ATTACKING) {
        if (!unit.attackDidFire) {
          this.executeAttack(unit);
          unit.attackDidFire = true;
        }
        unit.stateTimer -= dt;
        if (unit.stateTimer <= 0) {
          unit.state = UnitState.RECOVERY;
          unit.stateTimer = unit.recoveryDuration;
          unit.windupProgress = 0;
        }
        continue;
      }

      if (unit.state === UnitState.RECOVERY) {
        unit.stateTimer -= dt;
        if (unit.stateTimer <= 0) {
          unit.state = UnitState.IDLE;
        }
        continue;
      }

      // Target selection
      const target = this.selectTarget(unit);
      if (!target) {
        unit.targetId = null;
        unit.state = UnitState.IDLE;
        continue;
      }

      unit.targetId = target.id;
      const dx = target.x - unit.x;
      const dz = target.z - unit.z;
      const dist = Math.hypot(dx, dz);
      const desiredAngle = Math.atan2(dx, dz);
      unit.rotationY = lerpAngle(unit.rotationY, desiredAngle, 10 * dt);

      // Elite & Boss special ability check
      if (
        unit.team === Team.ENEMY &&
        (unit.isBoss || unit.archetype === EnemyArchetype.ELITE) &&
        unit.specialCooldown > 0 &&
        unit.specialCooldownTimer <= 0 &&
        !unit.slamActive
      ) {
        if (unit.isBoss) {
          this.triggerBossSpecial(unit, target);
        } else {
          this.triggerEliteSpecial(unit, target);
        }
        continue;
      }

      // Ranged kite spacing for both Player and RANGED enemies
      const kiteDist =
        unit.team === Team.PLAYER
          ? 2.65
          : unit.preferredRange
            ? unit.preferredRange * 0.72
            : 0;
      if (
        unit.attackType === AttackType.RANGED &&
        kiteDist > 0 &&
        dist < kiteDist &&
        unit.attackCooldownTimer > 0.14
      ) {
        const inv = dist > 0.001 ? 1 / dist : 1;
        const step = unit.moveSpeed * (unit.team === Team.PLAYER ? 0.74 : 0.6) * dt;
        const next = clampToArena(
          unit.x - dx * inv * step,
          unit.z - dz * inv * step,
          unit.radius,
          this.config.playableRadius,
        );
        const moved = Math.hypot(next.x - unit.x, next.z - unit.z);
        unit.x = next.x;
        unit.z = next.z;
        unit.walkDistance += moved;
        unit.state = moved > 0.001 ? UnitState.MOVING : UnitState.IDLE;
        continue;
      }

      const effectiveRange = unit.attackRange + target.radius * 0.5;
      if (dist <= effectiveRange) {
        if (unit.attackCooldownTimer <= 0 && (unit.team === Team.PLAYER || unit.hasAttackToken)) {
          unit.state = UnitState.WINDUP;
          unit.stateTimer = unit.windupDuration;
          unit.windupProgress = 0;
          this.emit({
            type: 'unit_attack_windup',
            sourceId: unit.id,
            targetId: target.id,
            team: unit.team,
            x: unit.x,
            z: unit.z,
          });
        } else {
          unit.state = UnitState.IDLE;
        }
      } else {
        const inv = dist > 0.001 ? 1 / dist : 1;
        const moveDist = Math.min(unit.moveSpeed * dt, Math.max(0, dist - effectiveRange * 0.92));
        const next = clampToArena(
          unit.x + dx * inv * moveDist,
          unit.z + dz * inv * moveDist,
          unit.radius,
          this.config.playableRadius,
        );
        const actualMove = Math.hypot(next.x - unit.x, next.z - unit.z);
        unit.x = next.x;
        unit.z = next.z;
        unit.walkDistance += actualMove;
        unit.state = UnitState.MOVING;
      }
    }
  }

  private triggerEliteSpecial(elite: SimUnit, target: SimUnit): void {
    elite.specialCooldownTimer = elite.specialCooldown;
    elite.attackCooldownTimer = Math.max(elite.attackCooldownTimer, 0.9);
    const dx = target.x - elite.x;
    const dz = target.z - elite.z;
    const baseAngle = Math.atan2(dz, dx);
    const spread = 0.28;
    for (let i = -1; i <= 1; i++) {
      const a = baseAngle + i * spread;
      this.spawnDirectionalProjectile(elite, Math.cos(a), Math.sin(a), elite.attackDamage * 0.85, false);
    }
  }

  private triggerBossSpecial(boss: SimUnit, target: SimUnit): void {
    const bossDef = getBossDefinition(boss.definitionId);
    const phaseDef = resolveBossPhase(bossDef, boss.hp / Math.max(1, boss.maxHp));
    boss.specialCooldownTimer = boss.specialCooldown * phaseDef.attackCooldownMultiplier;

    const patternRoll = this.rng();
    const aliveEnemies = this.units.filter(
      (u) => u.team === Team.ENEMY && this.isUnitAlive(u),
    ).length;

    if (patternRoll < 0.42) {
      // Pattern 1: Radial starlight orb volley
      boss.activePattern = 'Starlight Volley';
      const count = phaseDef.volleyCount;
      const startAngle = Math.atan2(target.z - boss.z, target.x - boss.x);
      for (let i = 0; i < count; i++) {
        const angle = startAngle + (i / count) * Math.PI * 2;
        this.spawnDirectionalProjectile(boss, Math.cos(angle), Math.sin(angle), boss.attackDamage * 0.9, false);
      }
    } else if (patternRoll < 0.78) {
      // Pattern 2: Telegraphed royal slam AoE
      boss.activePattern = 'Crown Slam';
      boss.slamActive = true;
      boss.slamTelegraphTimer = 0.95;
      boss.slamRadius = phaseDef.slamRadius;
      boss.slamDamage = Math.round(boss.attackDamage * phaseDef.slamDamageMultiplier);
    } else if (aliveEnemies < this.config.maxActiveEnemies) {
      // Pattern 3: Summon mini shadowlings
      boss.activePattern = 'Summon Court';
      const summonCount = Math.min(
        phaseDef.summonCount,
        this.config.maxActiveEnemies - aliveEnemies,
      );
      for (let i = 0; i < summonCount; i++) {
        const angle = this.rng() * Math.PI * 2;
        this.pendingSpawns.push({
          enemyId: 'shadowling',
          x: boss.x + Math.cos(angle) * 2.1,
          z: boss.z + Math.sin(angle) * 2.1,
          timer: 0.15 + i * 0.25,
          hpScale: 1 + (this.currentWaveNumber - 1) * 0.1,
          damageScale: 1 + (this.currentWaveNumber - 1) * 0.06,
          speedScale: 1.05,
          goldScale: 0.6,
          xpScale: 0.6,
          isBoss: false,
        });
      }
    } else {
      boss.activePattern = 'Starlight Volley';
      const startAngle = Math.atan2(target.z - boss.z, target.x - boss.x);
      for (let i = 0; i < phaseDef.volleyCount; i++) {
        const angle = startAngle + (i / phaseDef.volleyCount) * Math.PI * 2;
        this.spawnDirectionalProjectile(boss, Math.cos(angle), Math.sin(angle), boss.attackDamage * 0.9, false);
      }
    }
  }

  private executeBossSlam(boss: SimUnit): void {
    if (!this.isUnitAlive(boss)) return;
    this.emit({
      type: 'boss_slam',
      sourceId: boss.id,
      team: Team.ENEMY,
      x: boss.x,
      z: boss.z,
      radius: boss.slamRadius,
    });
    const player = this.getPrimaryPlayer();
    if (player && this.isUnitAlive(player)) {
      const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
      if (dist <= boss.slamRadius + player.radius) {
        this.applyDamage(boss, player, boss.slamDamage, false, player.x - boss.x, player.z - boss.z);
      }
    }
  }

  private spawnDirectionalProjectile(
    attacker: SimUnit,
    nx: number,
    nz: number,
    damage: number,
    isCrit: boolean,
  ): void {
    const speed = attacker.projectileSpeed ?? 8.0;
    const def = getCharacterById(this.selectedCharacterId);
    const projectile: ProjectileSnapshot = {
      id: `proj_${this.nextProjectileSeq++}`,
      sourceId: attacker.id,
      team: attacker.team,
      x: attacker.x + nx * (attacker.radius + 0.2),
      y: attacker.isBoss ? 1.45 : 1.02,
      z: attacker.z + nz * (attacker.radius + 0.2),
      vx: nx * speed,
      vz: nz * speed,
      radius: attacker.projectileRadius ?? 0.25,
      damage: Math.max(1, Math.round(damage)),
      isCrit,
      distanceTraveled: 0,
      maxDistance: attacker.projectileMaxDistance ?? 14,
      color: attacker.projectileColor ?? 0xff8c1a,
      emissiveColor: attacker.projectileEmissiveColor ?? 0xff4500,
      active: true,
      sourceElement: attacker.team === Team.PLAYER ? (def.element as ElementType) : undefined,
    };
    this.projectiles.push(projectile);
    this.emit({
      type: 'projectile_fired',
      sourceId: attacker.id,
      team: attacker.team,
      x: projectile.x,
      z: projectile.z,
      isCrit,
      element: projectile.sourceElement,
      dirX: nx,
      dirZ: nz,
    });
  }

  private updateDyingUnits(dt: number): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (unit.state === UnitState.DYING) {
        unit.deathTimer += dt;
        if (unit.deathTimer >= this.config.deathTransitionDuration) {
          unit.state = UnitState.DEAD;
        }
      }
    }
  }

  private resolveUnitSeparation(): void {
    const activeUnits = this.units.filter(
      (u) => u.state !== UnitState.DEAD && u.state !== UnitState.DYING,
    );
    for (let i = 0; i < activeUnits.length; i++) {
      for (let j = i + 1; j < activeUnits.length; j++) {
        const a = activeUnits[i];
        const b = activeUnits[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = a.radius + b.radius + 0.14;
        if (dist < minDist && dist > 0.0001) {
          const overlap = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          const aWeight = a.isBoss ? 0.15 : 0.5;
          const bWeight = b.isBoss ? 0.15 : 0.5;
          const nextA = clampToArena(
            a.x - nx * overlap * (aWeight * 2),
            a.z - nz * overlap * (aWeight * 2),
            a.radius,
            this.config.playableRadius,
          );
          const nextB = clampToArena(
            b.x + nx * overlap * (bWeight * 2),
            b.z + nz * overlap * (bWeight * 2),
            b.radius,
            this.config.playableRadius,
          );
          a.x = nextA.x;
          a.z = nextA.z;
          b.x = nextB.x;
          b.z = nextB.z;
        }
      }
    }
  }

  private executeAttack(attacker: SimUnit): void {
    if (attacker.isBoss) {
      const bossDef = getBossDefinition(attacker.definitionId);
      const phaseDef = resolveBossPhase(bossDef, attacker.hp / Math.max(1, attacker.maxHp));
      attacker.attackCooldownTimer = attacker.attackCooldown * phaseDef.attackCooldownMultiplier;
    } else {
      attacker.attackCooldownTimer = attacker.attackCooldown;
    }

    const target = this.findUnitById(attacker.targetId);
    if (!target || !this.isUnitAlive(target)) return;

    const dmgResult = calculateDamage(
      attacker.attackDamage,
      attacker.critChance,
      attacker.critMultiplier,
      this.rng(),
    );

    if (attacker.attackType === AttackType.RANGED && attacker.projectileSpeed) {
      const dx = target.x - attacker.x;
      const dz = target.z - attacker.z;
      const dist = Math.max(0.001, Math.hypot(dx, dz));
      this.spawnDirectionalProjectile(attacker, dx / dist, dz / dist, dmgResult.amount, dmgResult.isCrit);
    } else {
      const dist = Math.hypot(target.x - attacker.x, target.z - attacker.z);
      if (dist <= attacker.attackRange + target.radius + 0.55) {
        this.applyDamage(attacker, target, dmgResult.amount, dmgResult.isCrit);
      }
      if (attacker.team === Team.ENEMY && !attacker.isBoss && attacker.archetype !== EnemyArchetype.ELITE) {
        attacker.hasAttackToken = false;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.active) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const stepX = p.vx * dt;
      const stepZ = p.vz * dt;
      p.x += stepX;
      p.z += stepZ;
      p.distanceTraveled += Math.hypot(stepX, stepZ);

      if (
        p.distanceTraveled >= p.maxDistance ||
        Math.hypot(p.x, p.z) > this.config.playableRadius + 1.8
      ) {
        p.active = false;
        this.projectiles.splice(i, 1);
        continue;
      }

      let hitTarget: SimUnit | null = null;
      for (let j = 0; j < this.units.length; j++) {
        const u = this.units[j];
        if (u.team === p.team || !this.isUnitAlive(u)) continue;
        const distSq = (u.x - p.x) * (u.x - p.x) + (u.z - p.z) * (u.z - p.z);
        const hitRadius = u.radius + p.radius + 0.08;
        if (distSq <= hitRadius * hitRadius) {
          hitTarget = u;
          break;
        }
      }

      if (hitTarget) {
        const source = this.findUnitById(p.sourceId);
        this.applyDamage(source, hitTarget, p.damage, p.isCrit, p.vx, p.vz);
        p.active = false;
        this.projectiles.splice(i, 1);
      }
    }
  }

  private applyDamage(
    attacker: SimUnit | null,
    target: SimUnit,
    rawAmount: number,
    isCrit: boolean,
    dirX?: number,
    dirZ?: number,
  ): void {
    if (!this.isUnitAlive(target)) return;

    const damageReduction = target.team === Team.PLAYER ? this.derivedStats.damageReduction : 0;
    const finalAmount = applyDefenseReduction(rawAmount, target.defense, damageReduction);

    this.applyRawDamageToUnit(attacker, target, finalAmount, isCrit, false, dirX, dirZ);

    // Player elemental on-hit effects (Burn, Slow, Water heal, Fire/Storm AoE explosion)
    if (attacker && attacker.team === Team.PLAYER && target.team === Team.ENEMY) {
      if (this.derivedStats.waterHealOnHit > 0 && this.isUnitAlive(attacker)) {
        const heal = Math.round(this.derivedStats.waterHealOnHit);
        if (heal > 0 && attacker.hp < attacker.maxHp) {
          attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
          this.emit({
            type: 'heal_applied',
            sourceId: attacker.id,
            team: Team.PLAYER,
            x: attacker.x,
            z: attacker.z,
            amount: heal,
          });
        }
      }

      if (this.isUnitAlive(target) && this.derivedStats.burnDps > 0) {
        target.burnTimer = 3.0;
        target.burnDps = Math.max(target.burnDps, this.derivedStats.burnDps);
      }

      if (this.isUnitAlive(target) && this.derivedStats.iceSlowPct > 0) {
        target.slowTimer = 2.4;
        target.slowPct = Math.max(target.slowPct, this.derivedStats.iceSlowPct);
      }

      if (
        this.derivedStats.aoeExplosionChance > 0 &&
        this.rng() < this.derivedStats.aoeExplosionChance
      ) {
        const radius = 2.35;
        const aoeDmg = Math.max(1, Math.round(finalAmount * (this.derivedStats.aoeExplosionPct || 0.55)));
        this.emit({
          type: 'aoe_explosion',
          sourceId: attacker.id,
          team: Team.PLAYER,
          x: target.x,
          z: target.z,
          radius,
          amount: aoeDmg,
        });
        for (let i = 0; i < this.units.length; i++) {
          const other = this.units[i];
          if (other.id === target.id || other.team !== Team.ENEMY || !this.isUnitAlive(other)) continue;
          const dist = Math.hypot(other.x - target.x, other.z - target.z);
          if (dist <= radius + other.radius) {
            this.applyRawDamageToUnit(attacker, other, aoeDmg, false, true);
          }
        }
      }
    }
  }

  private applyRawDamageToUnit(
    attacker: SimUnit | null,
    target: SimUnit,
    amount: number,
    isCrit: boolean,
    isDoT: boolean,
    dirX?: number,
    dirZ?: number,
  ): void {
    if (!this.isUnitAlive(target)) return;

    target.hp = Math.max(0, target.hp - amount);
    if (!isDoT) {
      target.hurtFlashTimer = isCrit ? 0.14 : 0.09;
      let kx = dirX ?? target.x - (attacker?.x ?? 0);
      let kz = dirZ ?? target.z - (attacker?.z ?? 0);
      const kLen = Math.hypot(kx, kz);
      if (kLen > 0.001) {
        kx /= kLen;
        kz /= kLen;
      }
      const knockStrength = target.isBoss ? 0.45 : target.isBossScaled ? 1.5 : isCrit ? 4.2 : 2.4;
      target.knockVx += kx * knockStrength;
      target.knockVz += kz * knockStrength;
    }

    if (target.team === Team.ENEMY) {
      this.stats.damageDealt += amount;
      if (isCrit) this.stats.criticalHits += 1;
      // Boss phase transitions
      if (target.isBoss && target.hp > 0) {
        const def = getBossDefinition(target.definitionId);
        const phase = resolveBossPhase(def, target.hp / Math.max(1, target.maxHp));
        if (phase.phaseNumber > target.bossPhase) {
          target.bossPhase = phase.phaseNumber;
          target.baseMoveSpeed *= 1.08;
          this.emit({
            type: 'boss_phase_changed',
            sourceId: target.id,
            team: Team.ENEMY,
            x: target.x,
            z: target.z,
            phaseNumber: phase.phaseNumber,
            phaseName: phase.name,
            unitName: target.name,
          });
        }
      }
    } else {
      this.stats.damageTaken += amount;
    }

    if (!isDoT) {
      if (isCrit) {
        this.hitstopTimer = Math.max(this.hitstopTimer, this.config.hitstopCritDuration);
      } else if (target.hp <= 0 || target.team === Team.PLAYER) {
        this.hitstopTimer = Math.max(this.hitstopTimer, this.config.hitstopHeavyDuration);
      }
    }

    this.emit({
      type: 'damage_dealt',
      sourceId: attacker?.id,
      targetId: target.id,
      team: target.team,
      x: target.x,
      z: target.z,
      amount,
      isCrit,
      isDoT,
      element:
        attacker && attacker.team === Team.PLAYER
          ? (getCharacterById(this.selectedCharacterId).element as ElementType)
          : undefined,
    });

    if (target.hp <= 0) {
      target.state = UnitState.DYING;
      target.deathTimer = 0;
      target.hasAttackToken = false;
      target.slamActive = false;
      this.emit({
        type: 'unit_died',
        sourceId: attacker?.id,
        targetId: target.id,
        team: target.team,
        x: target.x,
        z: target.z,
        unitName: target.name,
        gold: target.goldReward,
        xp: target.xpReward,
      });

      if (target.team === Team.ENEMY) {
        this.stats.enemiesDefeated += 1;
        if (target.archetype === EnemyArchetype.ELITE) {
          this.stats.elitesDefeated += 1;
          this.stats.score += 120;
        } else if (target.isBoss) {
          this.stats.bossesDefeated += 1;
          this.stats.score += 1200;
          // Guaranteed Epic+ gear reward from defeating a boss
          const drop = generateRandomEquipment(this.currentWaveNumber + 2, this.rng, ItemRarity.EPIC);
          this.addEquipmentToInventory(drop, true);
        } else {
          this.stats.score += 35;
        }

        this.addGold(target.goldReward, target.x, target.z, true);
        this.grantXp(target.xpReward);
      }
    } else if (!isDoT && target.state !== UnitState.WINDUP && target.state !== UnitState.ATTACKING) {
      target.state = UnitState.HURT;
      target.stateTimer = 0.09;
    }
  }

  private checkEndConditions(): void {
    const alivePlayers = this.units.filter((u) => u.team === Team.PLAYER && this.isUnitAlive(u));
    if (alivePlayers.length === 0) {
      this.pendingOutcome = 'defeat';
      this.phaseTransitionTimer = 0.55;
      return;
    }

    if (this.waveRewardClaimedForWave >= this.currentWaveNumber) return;

    const aliveEnemies = this.units.filter((u) => u.team === Team.ENEMY && this.isUnitAlive(u));
    if (aliveEnemies.length === 0 && this.pendingSpawns.length === 0) {
      this.waveRewardClaimedForWave = this.currentWaveNumber;
      const waveBonus = this.currentWaveDef?.goldBonus ?? 0;
      const earned = this.addGold(waveBonus, undefined, undefined, true);
      this.stats.wavesCleared = this.currentWaveNumber;
      this.stats.score += this.currentWaveNumber * 100;
      this.setBestWave(this.currentWaveNumber);

      this.emit({
        type: 'wave_cleared',
        waveNumber: this.currentWaveNumber,
        gold: earned,
      });

      if (!this.endlessMode && this.customWaves && this.currentWaveNumber >= this.customWaves.length) {
        this.pendingOutcome = 'victory';
        this.phaseTransitionTimer = 0.6;
      } else {
        this.rewardGoldBonus = earned;
        this.rewardOptions = pickRewardOptions(this.currentWaveNumber);
        if (this.phase === GamePhase.LEVEL_UP_SELECTION) {
          this.pendingOutcome = 'reward';
          this.phaseTransitionTimer = 0;
        } else {
          this.pendingOutcome = 'reward';
          this.phaseTransitionTimer = 0.55;
        }
      }
    }
  }

  private triggerGameOver(): void {
    this.phase = GamePhase.DEFEAT;
    // Clean up enemies and projectiles on Game Over
    this.pendingSpawns = [];
    this.projectiles = [];
    this.units = this.units.filter((u) => u.team === Team.PLAYER);
    if (!this.gameOverRecordedForRun) {
      this.gameOverRecordedForRun = true;
      this.records = mergeRunIntoRecords(
        this.records,
        this.currentWaveNumber,
        this.stats.score,
        this.stats.enemiesDefeated,
        this.stats.bossesDefeated,
        this.stats.elapsedSeconds,
        this.runId ?? undefined,
        this.stats.goldEarned,
      );
      this.stats.bestWave = this.records.highestWave;
    }
    this.emit({ type: 'battle_defeat', waveNumber: this.currentWaveNumber });
  }

  private finishVictory(): void {
    this.phase = GamePhase.VICTORY;
    this.setBestWave(this.currentWaveNumber);
    if (!this.gameOverRecordedForRun) {
      this.gameOverRecordedForRun = true;
      this.records = mergeRunIntoRecords(
        this.records,
        this.currentWaveNumber,
        this.stats.score,
        this.stats.enemiesDefeated,
        this.stats.bossesDefeated,
        this.stats.elapsedSeconds,
        this.runId ?? undefined,
        this.stats.goldEarned,
      );
    }
    this.emit({
      type: 'battle_victory',
      waveNumber: this.currentWaveNumber,
      gold: this.gold,
    });
  }

  // ---- Save & Resume ----

  public exportRunSave(): RunSaveSnapshot {
    const player = this.getPrimaryPlayer();
    if (!this.runId) {
      this.runId = createRunId();
    }
    return {
      version: RUN_SAVE_VERSION,
      runId: this.runId,
      savedAt: Date.now(),
      selectedCharacterId: this.selectedCharacterId,
      waveNumber: this.currentWaveNumber,
      gold: Math.round(this.gold),
      xp: Math.round(this.xp),
      xpToNextLevel: Math.round(this.xpToNextLevel),
      level: this.level,
      playerHp: Math.round(player?.hp ?? this.derivedStats.maxHp),
      playerBaseMaxHpBonus: this.playerBaseMaxHpBonus,
      playerBaseDamageBonus: this.playerBaseDamageBonus,
      playerBaseSpeedBonus: this.playerBaseSpeedBonus,
      playerBaseCritBonus: this.playerBaseCritBonus,
      goldCharmStacks: this.goldCharmStacks,
      selectedUpgrades: this.selectedUpgrades.map((u) => ({ ...u })),
      inventory: this.inventory.map((item) => ({ ...item, baseStats: { ...item.baseStats } })),
      equippedIds: { ...this.equippedIds },
      shopRerollCount: this.shopRerollCount,
      stats: { ...this.stats },
      endlessMode: this.endlessMode,
    };
  }

  public loadFromRunSave(save: RunSaveSnapshot): void {
    this.selectedCharacterId = getCharacterById(save.selectedCharacterId).id;
    this.currentWaveNumber = Math.max(1, save.waveNumber);
    this.gold = Math.max(0, save.gold);
    this.xp = Math.max(0, save.xp);
    this.level = Math.max(1, save.level);
    this.xpToNextLevel = Math.max(10, save.xpToNextLevel || getXpRequiredForLevel(this.level));
    this.playerBaseMaxHpBonus = save.playerBaseMaxHpBonus ?? 0;
    this.playerBaseDamageBonus = save.playerBaseDamageBonus ?? 0;
    this.playerBaseSpeedBonus = save.playerBaseSpeedBonus ?? 0;
    this.playerBaseCritBonus = save.playerBaseCritBonus ?? 0;
    this.goldCharmStacks = save.goldCharmStacks ?? 0;
    this.selectedUpgrades = save.selectedUpgrades.map((u) => ({ ...u }));
    this.inventory = save.inventory.map((item) => ({ ...item, baseStats: { ...item.baseStats } }));
    this.equippedIds = { ...save.equippedIds };
    this.shopRerollCount = save.shopRerollCount ?? 0;
    this.stats = { ...this.createInitialStats(), ...save.stats };
    this.waveRewardClaimedForWave = Math.max(0, this.currentWaveNumber - 1);
    this.gameOverRecordedForRun = false;
    this.runId = save.runId ?? createRunId();
    this.pendingLevelUps = 0;
    this.levelUpChoices = [];
    this.rewardOptions = [];

    this.units = [];
    this.projectiles = [];
    this.pendingSpawns = [];
    this.recomputePlayerStats(false);
    const player = this.createPlayerUnit(
      this.selectedCharacterId,
      this.config.playerSpawn.x,
      this.config.playerSpawn.z,
    );
    player.hp = Math.max(1, Math.min(player.maxHp, save.playerHp || player.maxHp));
    this.units.push(player);
    this.beginWave(this.currentWaveNumber);
  }

  // ---- Queries & Snapshots ----

  public selectTarget(unit: SimUnit): SimUnit | null {
    let closest: SimUnit | null = null;
    let closestDistSq = Infinity;
    for (let i = 0; i < this.units.length; i++) {
      const candidate = this.units[i];
      if (candidate.team === unit.team || !this.isUnitAlive(candidate)) continue;
      const dx = candidate.x - unit.x;
      const dz = candidate.z - unit.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < closestDistSq) {
        closestDistSq = dSq;
        closest = candidate;
      }
    }
    return closest;
  }

  private isUnitAlive(unit: SimUnit): boolean {
    return unit.hp > 0 && unit.state !== UnitState.DYING && unit.state !== UnitState.DEAD;
  }

  private findUnitById(id: string | null | undefined): SimUnit | null {
    if (!id) return null;
    for (let i = 0; i < this.units.length; i++) {
      if (this.units[i].id === id) return this.units[i];
    }
    return null;
  }

  public getPrimaryPlayer(): SimUnit | null {
    for (let i = 0; i < this.units.length; i++) {
      if (this.units[i].team === Team.PLAYER) return this.units[i];
    }
    return null;
  }

  private findActiveBoss(): SimUnit | null {
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.team === Team.ENEMY && u.isBoss && this.isUnitAlive(u)) return u;
    }
    return null;
  }

  public hasActiveBoss(): boolean {
    return this.findActiveBoss() !== null || Boolean(this.currentWaveDef?.isBossWave);
  }

  public getCurrentWaveNumber(): number {
    return this.currentWaveNumber;
  }

  public getUnits(): readonly UnitSnapshot[] {
    return this.units;
  }

  public getProjectiles(): readonly ProjectileSnapshot[] {
    return this.projectiles;
  }

  public getSimTime(): number {
    return this.simTime;
  }

  public getActiveSynergies(): readonly ActiveSynergy[] {
    return this.activeSynergies;
  }

  public getDerivedStats(): DerivedPlayerStats {
    return { ...this.derivedStats };
  }

  public getRecords(): PersistentRecords {
    return { ...this.records };
  }

  public getCombatStatusLabel(): CombatStatusLabel {
    if (this.phase === GamePhase.VICTORY) return CombatStatusLabel.VICTORY;
    if (this.phase === GamePhase.DEFEAT) return CombatStatusLabel.DEFEATED;
    if (this.phase === GamePhase.LEVEL_UP_SELECTION) return CombatStatusLabel.LEVEL_UP;
    if (this.phase === GamePhase.EQUIPMENT_SHOP) return CombatStatusLabel.SHOPPING;
    if (this.phase === GamePhase.WAVE_REWARD || this.pendingOutcome === 'reward') {
      return CombatStatusLabel.WAVE_CLEAR;
    }
    if (this.phase === GamePhase.BOSS_BATTLE || this.findActiveBoss()) {
      return CombatStatusLabel.BOSS_FIGHT;
    }
    const player = this.getPrimaryPlayer();
    if (!player) return CombatStatusLabel.READY;
    if (player.state === UnitState.WINDUP || player.state === UnitState.ATTACKING) {
      return CombatStatusLabel.ATTACKING;
    }
    if (player.state === UnitState.MOVING) return CombatStatusLabel.EVADING;
    const aliveEnemies = this.units.some((u) => u.team === Team.ENEMY && this.isUnitAlive(u));
    return aliveEnemies ? CombatStatusLabel.ENGAGING : CombatStatusLabel.READY;
  }

  public getHudSnapshot(arenaError: string | null = null): HudSnapshot {
    const def = getCharacterById(this.selectedCharacterId);
    const player = this.getPrimaryPlayer();
    const aliveEnemies = this.units.filter((u) => u.team === Team.ENEMY && this.isUnitAlive(u));
    const bossUnit = this.findActiveBoss();
    const focusEnemy =
      bossUnit ??
      (player?.targetId ? aliveEnemies.find((e) => e.id === player.targetId) : null) ??
      aliveEnemies.find((e) => e.isBossScaled) ??
      aliveEnemies[0] ??
      null;

    let bossInfo: BossPhaseInfo | null = null;
    if (bossUnit) {
      const bDef = getBossDefinition(bossUnit.definitionId);
      const bPhase = resolveBossPhase(bDef, bossUnit.hp / Math.max(1, bossUnit.maxHp));
      bossInfo = {
        unitId: bossUnit.id,
        name: bossUnit.name,
        title: bDef.title,
        hp: Math.round(bossUnit.hp),
        maxHp: Math.round(bossUnit.maxHp),
        phaseNumber: bPhase.phaseNumber,
        phaseName: bPhase.name,
        activePattern: bossUnit.activePattern,
        introTimer: this.bossIntroTimer,
      };
    }

    return {
      phase: this.phase,
      previousPhase: this.previousPhase,
      selectedCharacterId: this.selectedCharacterId,
      endlessMode: this.endlessMode,
      waveNumber: this.currentWaveNumber,
      totalWaves: this.endlessMode
        ? getNextBossWave(this.currentWaveNumber)
        : (this.customWaves?.length ?? this.currentWaveNumber),
      waveTitle: this.currentWaveDef?.title ?? 'Arena',
      nextBossWave: getNextBossWave(this.currentWaveNumber),
      isBossWave: Boolean(this.currentWaveDef?.isBossWave),
      playerName: player?.name ?? def.name,
      playerElement: def.element,
      playerHp: Math.round(player?.hp ?? 0),
      playerMaxHp: Math.round(player?.maxHp ?? this.derivedStats.maxHp),
      playerDefense: Math.round(this.derivedStats.defense),
      playerAttackDamage: Math.round(this.derivedStats.attackDamage),
      playerCritChance: Math.round(this.derivedStats.critChance * 100),
      playerCritMultiplier: this.derivedStats.critMultiplier,
      playerAttackCooldown: Number(this.derivedStats.attackCooldown.toFixed(2)),
      playerMoveSpeed: Number(this.derivedStats.moveSpeed.toFixed(2)),
      playerHpRegen: this.derivedStats.hpRegen,
      playerDamageReduction: Math.round(this.derivedStats.damageReduction * 100),
      playerGoldBonusPct: Math.round(this.derivedStats.goldBonusPct * 100),
      playerXpBonusPct: Math.round(this.derivedStats.xpBonusPct * 100),
      level: this.level,
      xp: Math.round(this.xp),
      xpToNextLevel: Math.round(this.xpToNextLevel),
      pendingLevelUps: this.pendingLevelUps,
      activeEnemyName: focusEnemy?.name ?? (this.pendingSpawns.length > 0 ? 'Incoming' : 'Cleared'),
      activeEnemyHp: Math.round(focusEnemy?.hp ?? 0),
      activeEnemyMaxHp: Math.round(focusEnemy?.maxHp ?? 1),
      enemiesRemaining: aliveEnemies.length + this.pendingSpawns.length,
      enemiesTotalInWave: this.enemiesTotalInWave,
      gold: Math.round(this.gold),
      lastGoldGain: this.lastGoldGain,
      lastGoldGainSeq: this.lastGoldGainSeq,
      combatStatus: this.getCombatStatusLabel(),
      speedMultiplier: this.speedMultiplier,
      muted: this.muted,
      rewardGoldBonus: this.rewardGoldBonus,
      rewardOptions: this.rewardOptions,
      levelUpChoices: this.levelUpChoices,
      selectedUpgrades: this.selectedUpgrades.map((u) => ({ ...u })),
      equipped: this.getEquippedMap(),
      inventory: this.inventory.map((i) => ({ ...i })),
      activeSynergies: this.activeSynergies.map((s) => ({ ...s })),
      shopOffers: this.shopOffers.map((o) => ({ ...o })),
      shopRerollCost: computeRerollCost(this.shopRerollCount, this.currentWaveNumber),
      boss: bossInfo,
      stats: { ...this.stats, bestWave: Math.max(this.stats.bestWave, this.records.highestWave) },
      records: { ...this.records },
      hasSavedRun: this.hasSavedRunFlag,
      skillName: getSignatureSkill(this.selectedCharacterId).name,
      skillShortLabel: getSignatureSkill(this.selectedCharacterId).shortLabel,
      skillColorHex: getSignatureSkill(this.selectedCharacterId).colorHex,
      skillCooldownRemaining: Number(this.skillCooldownRemaining.toFixed(1)),
      skillCooldownMax: this.getSkillCooldownMax(),
      skillReady: this.skillCooldownRemaining <= 0 && this.skillWindupTimer <= 0,
      skillAutoCast: this.skillAutoCast,
      skillBannerName: this.skillBannerTimer > 0 ? this.skillBannerName : null,
      skillBannerColorHex: getSignatureSkill(this.selectedCharacterId).colorHex,
      arenaError,
    };
  }
}
