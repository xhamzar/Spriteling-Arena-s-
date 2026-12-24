import {
  ItemRarity,
  type AppliedUpgrade,
  type StatModifiers,
  type UpgradeDefinition,
} from '../types';

export const UPGRADE_CATALOG: UpgradeDefinition[] = [
  // OFFENSIVE
  {
    id: 'atk_power',
    name: 'Power Paws',
    category: 'offensive',
    rarity: ItemRarity.COMMON,
    effectLabel: '+6 Attack',
    description: 'Boosts base attack power for every hit.',
    maxStacks: 8,
    modifiers: { attackPower: 6 },
  },
  {
    id: 'atk_surge',
    name: 'Starforged Strike',
    category: 'offensive',
    rarity: ItemRarity.EPIC,
    effectLabel: '+18% Attack',
    description: 'Amplifies total attack power significantly.',
    maxStacks: 3,
    modifiers: { attackPowerPct: 0.18 },
  },
  {
    id: 'crit_chance',
    name: 'Lucky Whiskers',
    category: 'offensive',
    rarity: ItemRarity.RARE,
    effectLabel: '+8% Crit Chance',
    description: 'Lands sparkling critical hits more often.',
    maxStacks: 6,
    modifiers: { critChance: 0.08 },
  },
  {
    id: 'crit_damage',
    name: 'Supernova Crit',
    category: 'offensive',
    rarity: ItemRarity.RARE,
    effectLabel: '+30% Crit Damage',
    description: 'Makes critical strikes hit much harder.',
    maxStacks: 5,
    modifiers: { critDamage: 0.3 },
  },
  {
    id: 'attack_speed',
    name: 'Zippy Casting',
    category: 'offensive',
    rarity: ItemRarity.COMMON,
    effectLabel: '+14% Attack Speed',
    description: 'Shortens recovery between plush attacks.',
    maxStacks: 6,
    modifiers: { attackSpeedPct: 0.14 },
  },
  {
    id: 'projectile_damage',
    name: 'Comet Orbs',
    category: 'offensive',
    rarity: ItemRarity.RARE,
    effectLabel: '+20% Orb Damage',
    description: 'Enchants ranged projectiles with extra punch.',
    maxStacks: 5,
    modifiers: { projectileDamagePct: 0.2 },
  },

  // DEFENSIVE
  {
    id: 'max_hp',
    name: 'Extra Fluff',
    category: 'defensive',
    rarity: ItemRarity.COMMON,
    effectLabel: '+35 Max HP',
    description: 'Increases maximum HP and heals the difference.',
    maxStacks: 8,
    modifiers: { maxHp: 35 },
  },
  {
    id: 'defense_up',
    name: 'Quilted Guard',
    category: 'defensive',
    rarity: ItemRarity.COMMON,
    effectLabel: '+22 Defense',
    description: 'Softens incoming strikes with thick stitching.',
    maxStacks: 6,
    modifiers: { defense: 22 },
  },
  {
    id: 'hp_regen',
    name: 'Cozy Heartbeat',
    category: 'defensive',
    rarity: ItemRarity.RARE,
    effectLabel: '+4 HP / sec',
    description: 'Gently restores health continuously in combat.',
    maxStacks: 5,
    modifiers: { hpRegen: 4 },
  },
  {
    id: 'damage_reduction',
    name: 'Velvet Ward',
    category: 'defensive',
    rarity: ItemRarity.EPIC,
    effectLabel: '+9% Dmg Reduction',
    description: 'Reduces all damage taken by a flat percentage.',
    maxStacks: 4,
    modifiers: { damageReduction: 0.09 },
  },

  // UTILITY
  {
    id: 'move_speed',
    name: 'Bouncy Steps',
    category: 'utility',
    rarity: ItemRarity.COMMON,
    effectLabel: '+12% Move Speed',
    description: 'Helps your Spriteling reposition effortlessly.',
    maxStacks: 5,
    modifiers: { moveSpeedPct: 0.12 },
  },
  {
    id: 'gold_bonus',
    name: 'Treasure Nose',
    category: 'utility',
    rarity: ItemRarity.RARE,
    effectLabel: '+20% Gold Bonus',
    description: 'Earns extra Gold from defeated foes and waves.',
    maxStacks: 5,
    modifiers: { goldBonusPct: 0.2 },
  },
  {
    id: 'xp_bonus',
    name: 'Curious Mind',
    category: 'utility',
    rarity: ItemRarity.RARE,
    effectLabel: '+22% XP Bonus',
    description: 'Levels up faster during survival waves.',
    maxStacks: 5,
    modifiers: { xpBonusPct: 0.22 },
  },
  {
    id: 'cooldown_reduction',
    name: 'Nimble Rhythm',
    category: 'utility',
    rarity: ItemRarity.EPIC,
    effectLabel: '+10% Cooldown Red.',
    description: 'Lowers ability and attack cooldowns together.',
    maxStacks: 4,
    modifiers: { cooldownReduction: 0.1 },
  },

  // ELEMENTAL (all 8 elements)
  {
    id: 'elem_fire',
    name: 'Ember Spark',
    category: 'elemental',
    rarity: ItemRarity.RARE,
    element: 'Fire',
    effectLabel: '+16% Fire & Burn',
    description: 'Adds fiery bonus damage and ignites foes for DoT.',
    maxStacks: 4,
    modifiers: { fireDamagePct: 0.16, burnDps: 5 },
  },
  {
    id: 'elem_water',
    name: 'Dewdrop Grace',
    category: 'elemental',
    rarity: ItemRarity.RARE,
    element: 'Water',
    effectLabel: 'Heal 3 HP on Hit',
    description: 'Soothing tide droplets mend HP each time you hit.',
    maxStacks: 4,
    modifiers: { waterHealOnHit: 3 },
  },
  {
    id: 'elem_earth',
    name: 'Pebble Bastion',
    category: 'elemental',
    rarity: ItemRarity.COMMON,
    element: 'Earth',
    effectLabel: '+30 Earth Defense',
    description: 'Grounding stone armor boosts your defense strongly.',
    maxStacks: 5,
    modifiers: { earthDefense: 30, maxHp: 15 },
  },
  {
    id: 'elem_lightning',
    name: 'Spark Surge',
    category: 'elemental',
    rarity: ItemRarity.EPIC,
    element: 'Lightning',
    effectLabel: '+18% Bolt Speed',
    description: 'Crackling lightning supercharges attack speed.',
    maxStacks: 4,
    modifiers: { lightningAttackSpeedPct: 0.18 },
  },
  {
    id: 'elem_wind',
    name: 'Gale Zephyr',
    category: 'elemental',
    rarity: ItemRarity.COMMON,
    element: 'Wind',
    effectLabel: '+15% Wind Speed',
    description: 'Tailwinds boost both movement and attack tempo.',
    maxStacks: 4,
    modifiers: { windMoveSpeedPct: 0.15, attackSpeedPct: 0.06 },
  },
  {
    id: 'elem_ice',
    name: 'Frostbite Chill',
    category: 'elemental',
    rarity: ItemRarity.RARE,
    element: 'Ice',
    effectLabel: '18% Enemy Slow',
    description: 'Chills targets so they march noticeably slower.',
    maxStacks: 3,
    modifiers: { iceSlowPct: 0.18 },
  },
  {
    id: 'elem_nature',
    name: 'Meadow Bloom',
    category: 'elemental',
    rarity: ItemRarity.RARE,
    element: 'Nature',
    effectLabel: '+5 Nature Regen',
    description: 'Sweet blossoms restore vitality throughout combat.',
    maxStacks: 4,
    modifiers: { natureRegen: 5 },
  },
  {
    id: 'elem_shadow',
    name: 'Twilight Edge',
    category: 'elemental',
    rarity: ItemRarity.LEGENDARY,
    element: 'Shadow',
    effectLabel: '+22% Shadow Dmg',
    description: 'Channels twilight energy for heavy burst damage.',
    maxStacks: 3,
    modifiers: { shadowDamagePct: 0.22, critChance: 0.05 },
  },
];

export const UPGRADE_REGISTRY: Record<string, UpgradeDefinition> = Object.fromEntries(
  UPGRADE_CATALOG.map((u) => [u.id, u]),
);

const RARITY_WEIGHTS: Record<ItemRarity, number> = {
  [ItemRarity.COMMON]: 48,
  [ItemRarity.RARE]: 30,
  [ItemRarity.EPIC]: 15,
  [ItemRarity.LEGENDARY]: 6,
  [ItemRarity.MYTHIC]: 1,
};

export function getUpgradeById(id: string): UpgradeDefinition | undefined {
  return UPGRADE_REGISTRY[id];
}

export function getUpgradeStacks(applied: AppliedUpgrade[], id: string): number {
  return applied.find((entry) => entry.upgradeId === id)?.stacks ?? 0;
}

/** Roll 3 distinct eligible upgrades using rarity weights, respecting max stack caps. */
export function rollLevelUpChoices(
  applied: AppliedUpgrade[],
  rng: () => number = Math.random,
  count = 3,
): UpgradeDefinition[] {
  const pool = UPGRADE_CATALOG.filter((u) => getUpgradeStacks(applied, u.id) < u.maxStacks);
  const available = pool.length > 0 ? [...pool] : [...UPGRADE_CATALOG];
  const chosen: UpgradeDefinition[] = [];

  while (chosen.length < count && available.length > 0) {
    let totalWeight = 0;
    for (const u of available) {
      totalWeight += RARITY_WEIGHTS[u.rarity] ?? 10;
    }
    let roll = rng() * totalWeight;
    let pickIndex = 0;
    for (let i = 0; i < available.length; i++) {
      roll -= RARITY_WEIGHTS[available[i].rarity] ?? 10;
      if (roll <= 0) {
        pickIndex = i;
        break;
      }
    }
    chosen.push(available[pickIndex]);
    available.splice(pickIndex, 1);
  }

  return chosen;
}

export function mergeModifiers(target: StatModifiers, add: StatModifiers, scale = 1): void {
  const keys = Object.keys(add) as (keyof StatModifiers)[];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = add[key];
    if (typeof value === 'number') {
      target[key] = (target[key] ?? 0) + value * scale;
    }
  }
}
