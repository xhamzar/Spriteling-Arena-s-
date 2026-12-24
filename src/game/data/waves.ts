import type { RewardOption, WaveDefinition } from '../types';

export const WAVE_DEFINITIONS: WaveDefinition[] = [
  {
    waveNumber: 1,
    title: 'First Spark',
    goldBonus: 30,
    spawns: [
      {
        enemyId: 'shadowling',
        count: 1,
        delay: 0.35,
        spawnPositions: [{ x: 0, z: -5.4 }],
        hpScale: 1.0,
        damageScale: 1.0,
        speedScale: 1.0,
        goldScale: 1.0,
      },
    ],
  },
  {
    waveNumber: 2,
    title: 'Twin Umbra',
    goldBonus: 45,
    spawns: [
      {
        enemyId: 'shadowling',
        count: 2,
        delay: 0.4,
        spawnPositions: [
          { x: -4.2, z: -4.8 },
          { x: 4.2, z: -4.8 },
        ],
        hpScale: 1.12,
        damageScale: 1.08,
        speedScale: 1.06,
        goldScale: 1.1,
      },
    ],
  },
  {
    waveNumber: 3,
    title: 'Dusk Circle',
    goldBonus: 60,
    spawns: [
      {
        enemyId: 'shadowling',
        count: 2,
        delay: 0.35,
        spawnPositions: [
          { x: -5.2, z: -3.5 },
          { x: 5.2, z: -3.5 },
        ],
        hpScale: 1.25,
        damageScale: 1.15,
        speedScale: 1.1,
        goldScale: 1.2,
      },
      {
        enemyId: 'shadowling',
        count: 1,
        delay: 2.2,
        spawnPositions: [{ x: 0, z: -6.2 }],
        hpScale: 1.35,
        damageScale: 1.18,
        speedScale: 1.14,
        goldScale: 1.25,
      },
    ],
  },
  {
    waveNumber: 4,
    title: 'Rising Gloom',
    goldBonus: 80,
    spawns: [
      {
        enemyId: 'shadowling',
        count: 2,
        delay: 0.35,
        spawnPositions: [
          { x: -5.8, z: -2.0 },
          { x: 5.8, z: -2.0 },
        ],
        hpScale: 1.4,
        damageScale: 1.24,
        speedScale: 1.16,
        goldScale: 1.3,
      },
      {
        enemyId: 'shadowling',
        count: 2,
        delay: 2.6,
        spawnPositions: [
          { x: -3.4, z: -6.0 },
          { x: 3.4, z: -6.0 },
        ],
        hpScale: 1.48,
        damageScale: 1.28,
        speedScale: 1.18,
        goldScale: 1.35,
      },
    ],
  },
  {
    waveNumber: 5,
    title: 'Eclipse Vanguard',
    goldBonus: 120,
    spawns: [
      {
        enemyId: 'shadowling',
        count: 1,
        delay: 0.3,
        spawnPositions: [{ x: 0, z: -5.8 }],
        hpScale: 2.05,
        damageScale: 1.42,
        speedScale: 1.22,
        goldScale: 2.2,
      },
      {
        enemyId: 'shadowling',
        count: 2,
        delay: 1.8,
        spawnPositions: [
          { x: -5.4, z: -4.2 },
          { x: 5.4, z: -4.2 },
        ],
        hpScale: 1.45,
        damageScale: 1.25,
        speedScale: 1.16,
        goldScale: 1.35,
      },
    ],
  },
];

export const REWARD_POOL: RewardOption[] = [
  {
    id: 'ember_mend',
    name: 'Ember Mend',
    effectLabel: 'Restore 45 HP',
    description: 'Recovers vitality for the next wave.',
    kind: 'heal',
    value: 45,
  },
  {
    id: 'searing_core',
    name: 'Searing Core',
    effectLabel: '+6 Attack',
    description: 'Ignis firebolts burn hotter.',
    kind: 'damage',
    value: 6,
  },
  {
    id: 'quick_flare',
    name: 'Quick Flare',
    effectLabel: '+14% Attack Speed',
    description: 'Shorter cooldown between casts.',
    kind: 'speed',
    value: 0.14,
  },
  {
    id: 'sunlit_spark',
    name: 'Sunlit Spark',
    effectLabel: '+10% Crit Chance',
    description: 'Higher chance of critical firebolts.',
    kind: 'crit',
    value: 0.1,
  },
  {
    id: 'obsidian_shell',
    name: 'Volcanic Shell',
    effectLabel: '+30 Max HP & Heal 30',
    description: 'Expands Ignis vitality pool.',
    kind: 'maxHp',
    value: 30,
  },
];

export function pickRewardOptions(waveNumber: number): RewardOption[] {
  // Deterministic rotating set of 3 distinct boons for clean progression
  const start = (waveNumber - 1) % REWARD_POOL.length;
  return [
    REWARD_POOL[start % REWARD_POOL.length],
    REWARD_POOL[(start + 1) % REWARD_POOL.length],
    REWARD_POOL[(start + 2) % REWARD_POOL.length],
  ];
}
