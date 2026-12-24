export interface BossPhaseDefinition {
  phaseNumber: number;
  hpThreshold: number; // Triggers when hp/maxHp <= threshold
  name: string;
  attackCooldownMultiplier: number;
  moveSpeedMultiplier: number;
  volleyCount: number;
  summonCount: number;
  slamDamageMultiplier: number;
  slamRadius: number;
}

export interface BossDefinition {
  id: string;
  name: string;
  title: string;
  introDuration: number;
  phases: BossPhaseDefinition[];
}

export const BOSS_DEFINITIONS: Record<string, BossDefinition> = {
  king_umbra_puff: {
    id: 'king_umbra_puff',
    name: 'King Umbra Puff',
    title: 'Sovereign of Dusk',
    introDuration: 2.0,
    phases: [
      {
        phaseNumber: 1,
        hpThreshold: 1.0,
        name: 'Royal Awakening',
        attackCooldownMultiplier: 1.0,
        moveSpeedMultiplier: 1.0,
        volleyCount: 5,
        summonCount: 1,
        slamDamageMultiplier: 1.35,
        slamRadius: 3.1,
      },
      {
        phaseNumber: 2,
        hpThreshold: 0.65,
        name: 'Starlight Tantrum',
        attackCooldownMultiplier: 0.84,
        moveSpeedMultiplier: 1.16,
        volleyCount: 8,
        summonCount: 2,
        slamDamageMultiplier: 1.55,
        slamRadius: 3.6,
      },
      {
        phaseNumber: 3,
        hpThreshold: 0.35,
        name: 'Twilight Supernova',
        attackCooldownMultiplier: 0.68,
        moveSpeedMultiplier: 1.28,
        volleyCount: 10,
        summonCount: 2,
        slamDamageMultiplier: 1.75,
        slamRadius: 4.1,
      },
    ],
  },
};

export function getBossDefinition(id: string): BossDefinition {
  return BOSS_DEFINITIONS[id] ?? BOSS_DEFINITIONS.king_umbra_puff;
}

export function resolveBossPhase(
  def: BossDefinition,
  hpRatio: number,
): BossPhaseDefinition {
  let chosen = def.phases[0];
  for (const p of def.phases) {
    if (hpRatio <= p.hpThreshold) {
      chosen = p;
    }
  }
  return chosen;
}
