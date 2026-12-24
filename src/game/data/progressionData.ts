import type { WaveDefinition, WaveSpawnEntry } from '../types';
import { computeWaveGoldBonus } from './economyData';

export interface ProgressionConfig {
  baseXpToLevel: number;
  xpLinearStep: number;
  xpExponent: number;
  bossEveryNWaves: number;
  maxActiveEnemies: number;
  enemyHpScalePerWave: number;
  enemyHpQuadratic: number;
  enemyDamageScalePerWave: number;
  enemySpeedScalePerWave: number;
  enemySpeedCap: number;
  baseEnemyCount: number;
  maxWaveEnemyCount: number;
  baseEliteChance: number;
  eliteChancePerWave: number;
  maxEliteChance: number;
}

export const PROGRESSION_CONFIG: ProgressionConfig = {
  baseXpToLevel: 70,
  xpLinearStep: 28,
  xpExponent: 1.18,
  bossEveryNWaves: 10,
  maxActiveEnemies: 10,
  enemyHpScalePerWave: 0.16,
  enemyHpQuadratic: 0.0085,
  enemyDamageScalePerWave: 0.095,
  enemySpeedScalePerWave: 0.025,
  enemySpeedCap: 1.48,
  baseEnemyCount: 2,
  maxWaveEnemyCount: 14,
  baseEliteChance: 0.08,
  eliteChancePerWave: 0.028,
  maxEliteChance: 0.45,
};

export function getXpRequiredForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return Math.round(
    PROGRESSION_CONFIG.baseXpToLevel +
      (safeLevel - 1) * PROGRESSION_CONFIG.xpLinearStep * Math.pow(safeLevel, 0.25) +
      Math.pow(safeLevel - 1, PROGRESSION_CONFIG.xpExponent) * 14,
  );
}

export function getWaveScaling(waveNumber: number): {
  hpScale: number;
  damageScale: number;
  speedScale: number;
  goldScale: number;
  xpScale: number;
  eliteChance: number;
  totalEnemies: number;
  isBossWave: boolean;
} {
  const w = Math.max(1, waveNumber);
  const delta = w - 1;
  const isBossWave = w % PROGRESSION_CONFIG.bossEveryNWaves === 0;
  const hpScale = Number(
    (
      1 +
      delta * PROGRESSION_CONFIG.enemyHpScalePerWave +
      delta * delta * PROGRESSION_CONFIG.enemyHpQuadratic
    ).toFixed(3),
  );
  const damageScale = Number((1 + delta * PROGRESSION_CONFIG.enemyDamageScalePerWave).toFixed(3));
  const speedScale = Number(
    Math.min(
      PROGRESSION_CONFIG.enemySpeedCap,
      1 + delta * PROGRESSION_CONFIG.enemySpeedScalePerWave,
    ).toFixed(3),
  );
  const goldScale = Number((1 + delta * 0.11).toFixed(3));
  const xpScale = Number((1 + delta * 0.09).toFixed(3));
  const eliteChance =
    w < 3
      ? 0
      : Math.min(
          PROGRESSION_CONFIG.maxEliteChance,
          PROGRESSION_CONFIG.baseEliteChance + (w - 3) * PROGRESSION_CONFIG.eliteChancePerWave,
        );
  const totalEnemies = Math.min(
    PROGRESSION_CONFIG.maxWaveEnemyCount,
    PROGRESSION_CONFIG.baseEnemyCount + Math.floor(w * 0.85),
  );

  return {
    hpScale,
    damageScale,
    speedScale,
    goldScale,
    xpScale,
    eliteChance,
    totalEnemies,
    isBossWave,
  };
}

export function getNextBossWave(currentWave: number): number {
  const step = PROGRESSION_CONFIG.bossEveryNWaves;
  const mod = currentWave % step;
  return mod === 0 ? currentWave : currentWave + (step - mod);
}

const WAVE_TITLES = [
  'First Spark',
  'Twin Umbra',
  'Dusk Circle',
  'Rising Gloom',
  'Eclipse Vanguard',
  'Lantern Mist',
  'Bramble Hollow',
  'Velvet Dusk',
  'Starfall Eve',
  'Royal Nightmare',
];

function ringPositions(count: number, radius: number, offsetAngle = 0): { x: number; z: number }[] {
  const list: { x: number; z: number }[] = [];
  for (let i = 0; i < count; i++) {
    // Keep spawns mainly across the northern/side arc opposite the player
    const spread = Math.PI * 1.15;
    const base = -Math.PI * 0.5 + offsetAngle;
    const angle =
      count === 1 ? base : base - spread / 2 + (spread * i) / Math.max(1, count - 1);
    list.push({
      x: Number((Math.cos(angle) * radius).toFixed(2)),
      z: Number((Math.sin(angle) * radius).toFixed(2)),
    });
  }
  return list;
}

export function generateEndlessWave(
  waveNumber: number,
  rng: () => number = Math.random,
): WaveDefinition {
  const scale = getWaveScaling(waveNumber);
  const spawns: WaveSpawnEntry[] = [];

  if (scale.isBossWave) {
    const bossTier = Math.max(1, Math.floor(waveNumber / PROGRESSION_CONFIG.bossEveryNWaves));
    spawns.push({
      enemyId: 'king_umbra_puff',
      count: 1,
      delay: 0.45,
      spawnPositions: [{ x: 0, z: -5.4 }],
      hpScale: 1 + (bossTier - 1) * 0.85,
      damageScale: 1 + (bossTier - 1) * 0.42,
      speedScale: Math.min(1.3, 1 + (bossTier - 1) * 0.08),
      goldScale: 1 + (bossTier - 1) * 0.65,
      xpScale: 1 + (bossTier - 1) * 0.55,
      isBoss: true,
    });
    // Escort minions
    spawns.push({
      enemyId: 'gloom_caster',
      count: Math.min(3, 1 + bossTier),
      delay: 2.2,
      spawnPositions: ringPositions(Math.min(3, 1 + bossTier), 6.2, 0),
      hpScale: scale.hpScale * 0.85,
      damageScale: scale.damageScale * 0.85,
      speedScale: scale.speedScale,
      goldScale: scale.goldScale,
      xpScale: scale.xpScale,
    });

    return {
      waveNumber,
      title: bossTier === 1 ? 'King Umbra Puff' : `King Umbra Mk.${bossTier}`,
      goldBonus: computeWaveGoldBonus(waveNumber, true),
      isBossWave: true,
      spawns,
    };
  }

  // Hand-tuned ramp for waves 1-3 so players immediately see variety without unfairness
  if (waveNumber === 1) {
    spawns.push({
      enemyId: 'shadowling',
      count: 2,
      delay: 0.35,
      spawnPositions: [
        { x: -2.4, z: -5.1 },
        { x: 2.4, z: -5.1 },
      ],
      hpScale: scale.hpScale,
      damageScale: scale.damageScale,
      speedScale: scale.speedScale,
      goldScale: scale.goldScale,
      xpScale: scale.xpScale,
    });
  } else if (waveNumber === 2) {
    spawns.push(
      {
        enemyId: 'shadowling',
        count: 2,
        delay: 0.35,
        spawnPositions: ringPositions(2, 5.4, 0),
        hpScale: scale.hpScale,
        damageScale: scale.damageScale,
        speedScale: scale.speedScale,
        goldScale: scale.goldScale,
        xpScale: scale.xpScale,
      },
      {
        enemyId: 'gloom_caster',
        count: 1,
        delay: 1.5,
        spawnPositions: [{ x: 0, z: -6.2 }],
        hpScale: scale.hpScale,
        damageScale: scale.damageScale,
        speedScale: scale.speedScale,
        goldScale: scale.goldScale,
        xpScale: scale.xpScale,
      },
    );
  } else {
    let remaining = scale.totalEnemies;
    const meleeCount = Math.max(1, Math.round(remaining * 0.44));
    remaining -= meleeCount;

    const rangedCount =
      waveNumber >= 2 && remaining > 0 ? Math.max(1, Math.round(remaining * 0.42)) : 0;
    remaining -= rangedCount;

    const tankCount =
      waveNumber >= 3 && remaining > 0 ? Math.max(1, Math.round(remaining * 0.55)) : 0;
    remaining -= tankCount;

    let eliteCount = remaining;
    if (waveNumber >= 4 && eliteCount === 0 && rng() < scale.eliteChance) {
      eliteCount = 1;
    }

    spawns.push({
      enemyId: 'shadowling',
      count: meleeCount,
      delay: 0.35,
      spawnPositions: ringPositions(meleeCount, 5.8, -0.15),
      hpScale: scale.hpScale,
      damageScale: scale.damageScale,
      speedScale: scale.speedScale,
      goldScale: scale.goldScale,
      xpScale: scale.xpScale,
    });

    if (rangedCount > 0) {
      spawns.push({
        enemyId: 'gloom_caster',
        count: rangedCount,
        delay: 1.4,
        spawnPositions: ringPositions(rangedCount, 6.8, 0.15),
        hpScale: scale.hpScale,
        damageScale: scale.damageScale,
        speedScale: scale.speedScale,
        goldScale: scale.goldScale,
        xpScale: scale.xpScale,
      });
    }

    if (tankCount > 0) {
      spawns.push({
        enemyId: 'moss_golem_plush',
        count: tankCount,
        delay: 1.9,
        spawnPositions: ringPositions(tankCount, 5.2, 0),
        hpScale: scale.hpScale,
        damageScale: scale.damageScale,
        speedScale: scale.speedScale,
        goldScale: scale.goldScale,
        xpScale: scale.xpScale,
      });
    }

    if (eliteCount > 0) {
      spawns.push({
        enemyId: 'eclipse_elite',
        count: eliteCount,
        delay: 2.6,
        spawnPositions: ringPositions(eliteCount, 5.9, 0.25),
        hpScale: scale.hpScale,
        damageScale: scale.damageScale,
        speedScale: scale.speedScale,
        goldScale: scale.goldScale,
        xpScale: scale.xpScale,
      });
    }
  }

  const title = WAVE_TITLES[(waveNumber - 1) % WAVE_TITLES.length];
  return {
    waveNumber,
    title,
    goldBonus: computeWaveGoldBonus(waveNumber, false),
    isBossWave: false,
    spawns,
  };
}
