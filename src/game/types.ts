export enum GamePhase {
  MAIN_MENU = 'title',
  CHARACTER_SELECT = 'select',
  BATTLE = 'playing',
  BOSS_BATTLE = 'boss_battle',
  PAUSED = 'paused',
  LEVEL_UP_SELECTION = 'level_up',
  WAVE_REWARD = 'reward',
  EQUIPMENT_SHOP = 'shop',
  VICTORY = 'victory',
  DEFEAT = 'defeat',
}

export enum Team {
  PLAYER = 'player',
  ENEMY = 'enemy',
}

export enum UnitState {
  SPAWNING = 'spawning',
  IDLE = 'idle',
  MOVING = 'moving',
  WINDUP = 'windup',
  ATTACKING = 'attacking',
  RECOVERY = 'recovery',
  HURT = 'hurt',
  DYING = 'dying',
  DEAD = 'dead',
}

export enum AttackType {
  RANGED = 'ranged',
  MELEE = 'melee',
}

export enum EnemyArchetype {
  MELEE = 'melee',
  RANGED = 'ranged',
  TANK = 'tank',
  ELITE = 'elite',
  BOSS = 'boss',
}

export enum EquipmentSlot {
  WEAPON = 'weapon',
  ARMOR = 'armor',
  BOOTS = 'boots',
  ACCESSORY = 'accessory',
  ARTIFACT = 'artifact',
}

export enum ItemRarity {
  COMMON = 'Common',
  RARE = 'Rare',
  EPIC = 'Epic',
  LEGENDARY = 'Legendary',
  MYTHIC = 'Mythic',
}

export type ElementType =
  | 'Fire'
  | 'Water'
  | 'Earth'
  | 'Lightning'
  | 'Wind'
  | 'Ice'
  | 'Nature'
  | 'Shadow';

export type UpgradeCategory = 'offensive' | 'defensive' | 'utility' | 'elemental';

export enum CombatStatusLabel {
  READY = 'Ready',
  ENGAGING = 'Engaging',
  ATTACKING = 'Casting',
  EVADING = 'Advancing',
  BOSS_FIGHT = 'Boss Fight',
  LEVEL_UP = 'Level Up',
  WAVE_CLEAR = 'Wave Cleared',
  SHOPPING = 'Shop',
  DEFEATED = 'Defeated',
  VICTORY = 'Champion',
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface ProjectileConfig {
  speed: number;
  radius: number;
  color: number;
  emissiveColor: number;
  maxDistance: number;
}

export interface CharacterDefinition {
  id: string;
  name: string;
  title: string;
  element: string;
  description: string;
  maxHp: number;
  attackDamage: number;
  attackRange: number;
  attackCooldown: number;
  windupDuration: number;
  recoveryDuration: number;
  moveSpeed: number;
  critChance: number;
  critMultiplier: number;
  radius: number;
  attackType: AttackType;
  primaryColor: number;
  accentColor: number;
  projectile?: ProjectileConfig;
}

export interface EnemyDefinition {
  id: string;
  name: string;
  title: string;
  archetype: EnemyArchetype;
  maxHp: number;
  attackDamage: number;
  defense: number;
  attackRange: number;
  preferredRange?: number;
  attackCooldown: number;
  windupDuration: number;
  recoveryDuration: number;
  moveSpeed: number;
  critChance: number;
  critMultiplier: number;
  radius: number;
  goldReward: number;
  xpReward: number;
  attackType: AttackType;
  primaryColor: number;
  accentColor: number;
  projectile?: ProjectileConfig;
  specialCooldown?: number;
}

export interface WaveSpawnEntry {
  enemyId: string;
  count: number;
  delay: number;
  spawnPositions: Vec2[];
  hpScale: number;
  damageScale: number;
  speedScale: number;
  goldScale: number;
  xpScale?: number;
  isBoss?: boolean;
}

export interface WaveDefinition {
  waveNumber: number;
  title: string;
  goldBonus: number;
  isBossWave?: boolean;
  spawns: WaveSpawnEntry[];
}

export interface RewardOption {
  id: string;
  name: string;
  effectLabel: string;
  description: string;
  kind: 'heal' | 'damage' | 'speed' | 'crit' | 'maxHp';
  value: number;
}

export interface StatModifiers {
  attackPower?: number;
  attackPowerPct?: number;
  critChance?: number;
  critDamage?: number;
  attackSpeedPct?: number;
  projectileDamagePct?: number;
  maxHp?: number;
  maxHpPct?: number;
  defense?: number;
  hpRegen?: number;
  damageReduction?: number;
  moveSpeedPct?: number;
  goldBonusPct?: number;
  xpBonusPct?: number;
  cooldownReduction?: number;
  fireDamagePct?: number;
  waterHealOnHit?: number;
  earthDefense?: number;
  lightningAttackSpeedPct?: number;
  windMoveSpeedPct?: number;
  iceSlowPct?: number;
  natureRegen?: number;
  shadowDamagePct?: number;
  burnDps?: number;
  aoeExplosionChance?: number;
  aoeExplosionPct?: number;
}

export interface UpgradeDefinition {
  id: string;
  name: string;
  category: UpgradeCategory;
  rarity: ItemRarity;
  element?: ElementType;
  effectLabel: string;
  description: string;
  maxStacks: number;
  modifiers: StatModifiers;
}

export interface AppliedUpgrade {
  upgradeId: string;
  stacks: number;
}

export interface EquipmentTemplate {
  templateId: string;
  name: string;
  description: string;
  slot: EquipmentSlot;
  element: ElementType;
  baseRarity: ItemRarity;
  baseStats: StatModifiers;
  passiveName: string;
  passiveDescription: string;
  passiveModifiers?: StatModifiers;
  basePrice: number;
  iconKey: string;
}

export interface EquipmentItem {
  id: string;
  templateId: string;
  name: string;
  description: string;
  slot: EquipmentSlot;
  element: ElementType;
  rarity: ItemRarity;
  level: number;
  baseStats: StatModifiers;
  passiveName: string;
  passiveDescription: string;
  passiveModifiers?: StatModifiers;
  iconKey: string;
  sellValue: number;
}

export interface SynergyTier {
  requiredCount: number;
  label: string;
  description: string;
  modifiers: StatModifiers;
}

export interface SynergyDefinition {
  id: string;
  name: string;
  element: ElementType;
  colorHex: string;
  description: string;
  tiers: SynergyTier[];
}

export interface ActiveSynergy {
  id: string;
  name: string;
  element: ElementType;
  colorHex: string;
  count: number;
  activeTierIndex: number; // -1 if none active, 0 for first tier, etc.
  nextRequired: number | null;
  activeLabel: string;
  activeDescription: string;
  modifiers: StatModifiers;
}

export interface SpecialShopItem {
  id: string;
  name: string;
  description: string;
  effectLabel: string;
  cost: number;
  kind: 'heal_pct' | 'max_hp_potion' | 'xp_tome' | 'gold_charm' | 'attack_elixir';
  value: number;
}

export interface ShopOffer {
  id: string;
  kind: 'equipment' | 'special';
  cost: number;
  purchased: boolean;
  item?: EquipmentItem;
  special?: SpecialShopItem;
}

export interface BossPhaseInfo {
  unitId: string;
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  phaseNumber: number; // 1, 2, or 3
  phaseName: string;
  activePattern: string;
  introTimer: number;
}

export interface UnitSnapshot {
  id: string;
  definitionId: string;
  name: string;
  team: Team;
  archetype?: EnemyArchetype;
  hp: number;
  maxHp: number;
  defense: number;
  attackDamage: number;
  attackRange: number;
  moveSpeed: number;
  critChance: number;
  x: number;
  z: number;
  rotationY: number;
  radius: number;
  state: UnitState;
  stateTimer: number;
  attackCooldownTimer: number;
  hurtFlashTimer: number;
  deathTimer: number;
  walkDistance: number;
  targetId: string | null;
  hasAttackToken: boolean;
  windupProgress: number;
  isBossScaled: boolean;
  isBoss: boolean;
  bossPhase: number;
  goldReward: number;
  xpReward: number;
  burnTimer: number;
  slowTimer: number;
  slamTelegraphTimer: number;
  slamRadius: number;
  isCastingSkill?: boolean;
  skillProgress?: number;
}

export interface ProjectileSnapshot {
  id: string;
  sourceId: string;
  team: Team;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  isCrit: boolean;
  distanceTraveled: number;
  maxDistance: number;
  color: number;
  emissiveColor: number;
  active: boolean;
  aoeRadius?: number;
  sourceElement?: ElementType;
}

export type CombatEventType =
  | 'unit_spawned'
  | 'unit_attack_windup'
  | 'projectile_fired'
  | 'damage_dealt'
  | 'unit_died'
  | 'wave_started'
  | 'wave_cleared'
  | 'gold_earned'
  | 'xp_gained'
  | 'level_up'
  | 'upgrade_selected'
  | 'equipment_changed'
  | 'item_purchased'
  | 'aoe_explosion'
  | 'skill_windup'
  | 'skill_cast'
  | 'boss_spawned'
  | 'boss_phase_changed'
  | 'boss_slam'
  | 'heal_applied'
  | 'reward_applied'
  | 'battle_victory'
  | 'battle_defeat';

export interface CombatEvent {
  type: CombatEventType;
  timestamp: number;
  sourceId?: string;
  targetId?: string;
  team?: Team;
  x?: number;
  z?: number;
  amount?: number;
  radius?: number;
  isCrit?: boolean;
  isDoT?: boolean;
  waveNumber?: number;
  level?: number;
  gold?: number;
  xp?: number;
  unitName?: string;
  rewardId?: string;
  itemName?: string;
  phaseNumber?: number;
  phaseName?: string;
  skillName?: string;
  vfxStyle?: string;
  /** Attacking element for basic-attack VFX (visual only). */
  element?: ElementType;
  /** Normalized attack direction for muzzle VFX (visual only). */
  dirX?: number;
  dirZ?: number;
  primaryColor?: number;
  secondaryColor?: number;
  duration?: number;
}

export interface RunStats {
  wavesCleared: number;
  totalWaves: number;
  enemiesDefeated: number;
  elitesDefeated: number;
  bossesDefeated: number;
  damageDealt: number;
  damageTaken: number;
  criticalHits: number;
  goldEarned: number;
  goldSpent: number;
  xpEarned: number;
  levelReached: number;
  score: number;
  elapsedSeconds: number;
  bestWave: number;
}

export interface PersistentRecords {
  version: number;
  highestWave: number;
  bestScore: number;
  totalEnemiesDefeated: number;
  totalBossesDefeated: number;
  bestSurvivalSeconds: number;
  totalRuns: number;
  /** Lifetime coins earned across finished runs (v30; absent in older saves). */
  totalGoldEarned?: number;
  /** Id of the last run already merged in, so one run is never counted twice. */
  lastRecordedRunId?: string;
}

export interface RunSaveSnapshot {
  version: number;
  /** Stable id for this run; survives Continue so records merge only once. */
  runId?: string;
  savedAt: number;
  selectedCharacterId: string;
  waveNumber: number;
  gold: number;
  xp: number;
  xpToNextLevel: number;
  level: number;
  playerHp: number;
  playerBaseMaxHpBonus: number;
  playerBaseDamageBonus: number;
  playerBaseSpeedBonus: number;
  playerBaseCritBonus: number;
  goldCharmStacks: number;
  selectedUpgrades: AppliedUpgrade[];
  inventory: EquipmentItem[];
  equippedIds: Partial<Record<EquipmentSlot, string>>;
  shopRerollCount: number;
  stats: RunStats;
  endlessMode: boolean;
}

export interface FloatingDamageEvent {
  id: number;
  screenX: number;
  screenY: number;
  amount: number;
  isCrit: boolean;
  isPlayerHurt: boolean;
  isHeal: boolean;
  label?: string;
}

export interface DerivedPlayerStats {
  maxHp: number;
  attackDamage: number;
  defense: number;
  attackCooldown: number;
  moveSpeed: number;
  critChance: number;
  critMultiplier: number;
  hpRegen: number;
  damageReduction: number;
  goldBonusPct: number;
  xpBonusPct: number;
  cooldownReduction: number;
  projectileDamagePct: number;
  burnDps: number;
  waterHealOnHit: number;
  iceSlowPct: number;
  aoeExplosionChance: number;
  aoeExplosionPct: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  previousPhase: GamePhase | null;
  selectedCharacterId: string;
  endlessMode: boolean;
  waveNumber: number;
  totalWaves: number;
  waveTitle: string;
  nextBossWave: number;
  isBossWave: boolean;
  playerName: string;
  playerElement: string;
  playerHp: number;
  playerMaxHp: number;
  playerDefense: number;
  playerAttackDamage: number;
  playerCritChance: number;
  playerCritMultiplier: number;
  playerAttackCooldown: number;
  playerMoveSpeed: number;
  playerHpRegen: number;
  playerDamageReduction: number;
  playerGoldBonusPct: number;
  playerXpBonusPct: number;
  level: number;
  xp: number;
  xpToNextLevel: number;
  pendingLevelUps: number;
  activeEnemyName: string;
  activeEnemyHp: number;
  activeEnemyMaxHp: number;
  enemiesRemaining: number;
  enemiesTotalInWave: number;
  gold: number;
  lastGoldGain: number;
  lastGoldGainSeq: number;
  combatStatus: CombatStatusLabel;
  speedMultiplier: 1 | 2;
  muted: boolean;
  rewardGoldBonus: number;
  rewardOptions: RewardOption[];
  levelUpChoices: UpgradeDefinition[];
  selectedUpgrades: AppliedUpgrade[];
  equipped: Partial<Record<EquipmentSlot, EquipmentItem>>;
  inventory: EquipmentItem[];
  activeSynergies: ActiveSynergy[];
  shopOffers: ShopOffer[];
  shopRerollCost: number;
  boss: BossPhaseInfo | null;
  stats: RunStats;
  records: PersistentRecords;
  hasSavedRun: boolean;
  skillName: string;
  skillShortLabel: string;
  skillColorHex: string;
  skillCooldownRemaining: number;
  skillCooldownMax: number;
  skillReady: boolean;
  skillAutoCast: boolean;
  skillBannerName: string | null;
  skillBannerColorHex: string;
  arenaError: string | null;
}

export interface ArenaConfig {
  playableRadius: number;
  playerSpawn: Vec2;
  fixedTimestep: number;
  maxSubSteps: number;
  maxAttackTokens: number;
  maxActiveEnemies: number;
  hitstopHeavyDuration: number;
  hitstopCritDuration: number;
  deathTransitionDuration: number;
}

export const ARENA_CONFIG: ArenaConfig = {
  playableRadius: 8.6,
  playerSpawn: { x: 0, z: 3.4 },
  fixedTimestep: 1 / 60,
  maxSubSteps: 4,
  maxAttackTokens: 3,
  maxActiveEnemies: 10,
  hitstopHeavyDuration: 0.045,
  hitstopCritDuration: 0.055,
  deathTransitionDuration: 0.48,
};
