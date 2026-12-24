import {
  EquipmentSlot,
  ItemRarity,
  type ElementType,
  type EquipmentItem,
  type EquipmentTemplate,
  type StatModifiers,
} from '../types';
import { ECONOMY_CONFIG } from './economyData';

export const RARITY_ORDER: ItemRarity[] = [
  ItemRarity.COMMON,
  ItemRarity.RARE,
  ItemRarity.EPIC,
  ItemRarity.LEGENDARY,
  ItemRarity.MYTHIC,
];

export const RARITY_COLORS: Record<ItemRarity, string> = {
  [ItemRarity.COMMON]: '#b8c4db',
  [ItemRarity.RARE]: '#5cb3ff',
  [ItemRarity.EPIC]: '#c27bff',
  [ItemRarity.LEGENDARY]: '#ffb845',
  [ItemRarity.MYTHIC]: '#ff5e9a',
};

export const RARITY_STAT_MULTIPLIERS: Record<ItemRarity, number> = {
  [ItemRarity.COMMON]: 1.0,
  [ItemRarity.RARE]: 1.32,
  [ItemRarity.EPIC]: 1.72,
  [ItemRarity.LEGENDARY]: 2.25,
  [ItemRarity.MYTHIC]: 2.9,
};

export const RARITY_WEIGHTS_BY_WAVE = (waveNumber: number): Record<ItemRarity, number> => ({
  [ItemRarity.COMMON]: Math.max(18, 56 - waveNumber * 2.4),
  [ItemRarity.RARE]: 28 + Math.min(12, waveNumber * 0.6),
  [ItemRarity.EPIC]: 11 + Math.min(18, waveNumber * 1.1),
  [ItemRarity.LEGENDARY]: waveNumber >= 3 ? 3 + Math.min(14, (waveNumber - 2) * 0.85) : 1.5,
  [ItemRarity.MYTHIC]: waveNumber >= 6 ? 0.6 + Math.min(6, (waveNumber - 5) * 0.45) : 0.25,
});

export const EQUIPMENT_SLOTS: EquipmentSlot[] = [
  EquipmentSlot.WEAPON,
  EquipmentSlot.ARMOR,
  EquipmentSlot.BOOTS,
  EquipmentSlot.ACCESSORY,
  EquipmentSlot.ARTIFACT,
];

export const EQUIPMENT_TEMPLATES: EquipmentTemplate[] = [
  // WEAPONS
  {
    templateId: 'flame_blade',
    name: 'Flame Blade',
    description: 'Warm ember sword that ignites plush foes on impact.',
    slot: EquipmentSlot.WEAPON,
    element: 'Fire',
    baseRarity: ItemRarity.COMMON,
    baseStats: { attackPower: 10, fireDamagePct: 0.1 },
    passiveName: 'Ember Edge',
    passiveDescription: 'Inflicts 5 Fire burn DPS on targets.',
    passiveModifiers: { burnDps: 5 },
    basePrice: 54,
    iconKey: 'flame_blade',
  },
  {
    templateId: 'bolt_wand',
    name: 'Bolt Wand',
    description: 'Sparking star baton that speeds up orb casts.',
    slot: EquipmentSlot.WEAPON,
    element: 'Lightning',
    baseRarity: ItemRarity.RARE,
    baseStats: { attackPower: 9, lightningAttackSpeedPct: 0.14 },
    passiveName: 'Static Pulse',
    passiveDescription: 'Grants +6% Crit Chance.',
    passiveModifiers: { critChance: 0.06 },
    basePrice: 60,
    iconKey: 'bolt_wand',
  },
  {
    templateId: 'bloom_staff',
    name: 'Bloom Staff',
    description: 'Twig wand tipped with a tiny healing daisy.',
    slot: EquipmentSlot.WEAPON,
    element: 'Nature',
    baseRarity: ItemRarity.COMMON,
    baseStats: { attackPower: 8, natureRegen: 3 },
    passiveName: 'Sprout Blessing',
    passiveDescription: 'Boosts projectile damage by 10%.',
    passiveModifiers: { projectileDamagePct: 0.1 },
    basePrice: 52,
    iconKey: 'bloom_staff',
  },
  {
    templateId: 'frost_scepter',
    name: 'Frost Scepter',
    description: 'Crystal chime wand that leaves frosty sparkles.',
    slot: EquipmentSlot.WEAPON,
    element: 'Ice',
    baseRarity: ItemRarity.RARE,
    baseStats: { attackPower: 10, iceSlowPct: 0.15 },
    passiveName: 'Glacial Touch',
    passiveDescription: 'Chills hit enemies so they move slower.',
    passiveModifiers: { iceSlowPct: 0.08 },
    basePrice: 58,
    iconKey: 'frost_scepter',
  },
  {
    templateId: 'umbra_scythe',
    name: 'Twilight Baton',
    description: 'Velvet moonlit scepter humming with shadow power.',
    slot: EquipmentSlot.WEAPON,
    element: 'Shadow',
    baseRarity: ItemRarity.EPIC,
    baseStats: { attackPower: 13, shadowDamagePct: 0.14 },
    passiveName: 'Eclipse Mark',
    passiveDescription: 'Boosts Crit Damage by +22%.',
    passiveModifiers: { critDamage: 0.22 },
    basePrice: 72,
    iconKey: 'umbra_scythe',
  },

  // ARMOR
  {
    templateId: 'guardian_armor',
    name: 'Guardian Armor',
    description: 'Quilted pastel mail stitched with protective runes.',
    slot: EquipmentSlot.ARMOR,
    element: 'Earth',
    baseRarity: ItemRarity.COMMON,
    baseStats: { maxHp: 38, defense: 26 },
    passiveName: 'Stone Weave',
    passiveDescription: 'Reduces incoming damage by 6%.',
    passiveModifiers: { damageReduction: 0.06 },
    basePrice: 55,
    iconKey: 'guardian_armor',
  },
  {
    templateId: 'tide_cloak',
    name: 'Tide Cloak',
    description: 'Silky rain-cape infused with gentle spring water.',
    slot: EquipmentSlot.ARMOR,
    element: 'Water',
    baseRarity: ItemRarity.RARE,
    baseStats: { maxHp: 30, defense: 18, waterHealOnHit: 2 },
    passiveName: 'Rippling Mend',
    passiveDescription: 'Adds +2 HP regeneration per second.',
    passiveModifiers: { hpRegen: 2 },
    basePrice: 56,
    iconKey: 'tide_cloak',
  },
  {
    templateId: 'hearth_mantle',
    name: 'Hearth Mantle',
    description: 'Cozy scarlet cloak woven near glowing embers.',
    slot: EquipmentSlot.ARMOR,
    element: 'Fire',
    baseRarity: ItemRarity.COMMON,
    baseStats: { maxHp: 32, fireDamagePct: 0.08, defense: 14 },
    passiveName: 'Warm Coat',
    passiveDescription: 'Grants +4 Attack Power.',
    passiveModifiers: { attackPower: 4 },
    basePrice: 50,
    iconKey: 'hearth_mantle',
  },
  {
    templateId: 'glacier_vest',
    name: 'Glacier Vest',
    description: 'Chilly padded vest trimmed with white snowflakes.',
    slot: EquipmentSlot.ARMOR,
    element: 'Ice',
    baseRarity: ItemRarity.RARE,
    baseStats: { maxHp: 34, defense: 24 },
    passiveName: 'Frost Shield',
    passiveDescription: 'Slows attackers via chilling aura.',
    passiveModifiers: { iceSlowPct: 0.1 },
    basePrice: 57,
    iconKey: 'glacier_vest',
  },

  // BOOTS
  {
    templateId: 'swift_boots',
    name: 'Swift Boots',
    description: 'Feather-trimmed plush booties for zippy movement.',
    slot: EquipmentSlot.BOOTS,
    element: 'Wind',
    baseRarity: ItemRarity.COMMON,
    baseStats: { moveSpeedPct: 0.15, windMoveSpeedPct: 0.08 },
    passiveName: 'Breeze Stride',
    passiveDescription: 'Grants +6% Attack Speed.',
    passiveModifiers: { attackSpeedPct: 0.06 },
    basePrice: 48,
    iconKey: 'swift_boots',
  },
  {
    templateId: 'thunder_greaves',
    name: 'Thunder Boots',
    description: 'Zippy yellow slippers crackling with tiny arcs.',
    slot: EquipmentSlot.BOOTS,
    element: 'Lightning',
    baseRarity: ItemRarity.RARE,
    baseStats: { moveSpeedPct: 0.12, lightningAttackSpeedPct: 0.1 },
    passiveName: 'Flash Step',
    passiveDescription: 'Reduces cooldowns by 6%.',
    passiveModifiers: { cooldownReduction: 0.06 },
    basePrice: 56,
    iconKey: 'thunder_greaves',
  },
  {
    templateId: 'moss_treads',
    name: 'Moss Treads',
    description: 'Soft green forest boots that spring on every step.',
    slot: EquipmentSlot.BOOTS,
    element: 'Nature',
    baseRarity: ItemRarity.COMMON,
    baseStats: { moveSpeedPct: 0.09, maxHp: 22, natureRegen: 2.5 },
    passiveName: 'Rooted Calm',
    passiveDescription: 'Adds +10 Earth Defense.',
    passiveModifiers: { earthDefense: 10 },
    basePrice: 50,
    iconKey: 'moss_treads',
  },

  // ACCESSORIES
  {
    templateId: 'critical_ring',
    name: 'Critical Ring',
    description: 'Golden starlight band that magnifies lucky hits.',
    slot: EquipmentSlot.ACCESSORY,
    element: 'Shadow',
    baseRarity: ItemRarity.RARE,
    baseStats: { critChance: 0.1, critDamage: 0.25 },
    passiveName: 'Keen Glint',
    passiveDescription: 'Boosts Shadow damage by 10%.',
    passiveModifiers: { shadowDamagePct: 0.1 },
    basePrice: 60,
    iconKey: 'critical_ring',
  },
  {
    templateId: 'flame_ring',
    name: 'Flame Ring',
    description: 'Tiny ruby ring warm to the touch.',
    slot: EquipmentSlot.ACCESSORY,
    element: 'Fire',
    baseRarity: ItemRarity.COMMON,
    baseStats: { attackPower: 5, fireDamagePct: 0.1 },
    passiveName: 'Cinder Pop',
    passiveDescription: 'Adds +4 burn DPS to attacks.',
    passiveModifiers: { burnDps: 4 },
    basePrice: 50,
    iconKey: 'flame_ring',
  },
  {
    templateId: 'tide_charm',
    name: 'Tide Charm',
    description: 'Pearlescent droplet locket with restorative shimmer.',
    slot: EquipmentSlot.ACCESSORY,
    element: 'Water',
    baseRarity: ItemRarity.COMMON,
    baseStats: { waterHealOnHit: 2.5, goldBonusPct: 0.1 },
    passiveName: 'Spring Tide',
    passiveDescription: 'Adds +12% XP bonus.',
    passiveModifiers: { xpBonusPct: 0.12 },
    basePrice: 52,
    iconKey: 'tide_charm',
  },
  {
    templateId: 'gale_feather',
    name: 'Gale Feather',
    description: 'Silvery breeze plume tucked neatly on a scarf.',
    slot: EquipmentSlot.ACCESSORY,
    element: 'Wind',
    baseRarity: ItemRarity.RARE,
    baseStats: { windMoveSpeedPct: 0.12, cooldownReduction: 0.08 },
    passiveName: 'Tailwind',
    passiveDescription: 'Adds +8% Attack Speed.',
    passiveModifiers: { attackSpeedPct: 0.08 },
    basePrice: 55,
    iconKey: 'gale_feather',
  },
  {
    templateId: 'stone_aegis_charm',
    name: 'Stone Aegis',
    description: 'Polished amber pebble embossed with a shield.',
    slot: EquipmentSlot.ACCESSORY,
    element: 'Earth',
    baseRarity: ItemRarity.COMMON,
    baseStats: { earthDefense: 22, defense: 14 },
    passiveName: 'Steady Paw',
    passiveDescription: 'Reduces damage taken by 5%.',
    passiveModifiers: { damageReduction: 0.05 },
    basePrice: 49,
    iconKey: 'stone_aegis_charm',
  },

  // ARTIFACTS
  {
    templateId: 'phoenix_core',
    name: 'Phoenix Core',
    description: 'Radiant fire heart that bursts with blazing shockwaves.',
    slot: EquipmentSlot.ARTIFACT,
    element: 'Fire',
    baseRarity: ItemRarity.EPIC,
    baseStats: { attackPower: 9, fireDamagePct: 0.14, maxHp: 24 },
    passiveName: 'Inferno Burst',
    passiveDescription: '22% chance on hit for a fiery AoE explosion.',
    passiveModifiers: { aoeExplosionChance: 0.22, aoeExplosionPct: 0.65 },
    basePrice: 82,
    iconKey: 'phoenix_core',
  },
  {
    templateId: 'void_idol',
    name: 'Void Idol',
    description: 'Cute sleepy owl statuette radiating twilight energy.',
    slot: EquipmentSlot.ARTIFACT,
    element: 'Shadow',
    baseRarity: ItemRarity.EPIC,
    baseStats: { shadowDamagePct: 0.16, critChance: 0.08, xpBonusPct: 0.15 },
    passiveName: 'Dusk Fortune',
    passiveDescription: 'Boosts Gold earned by 15%.',
    passiveModifiers: { goldBonusPct: 0.15 },
    basePrice: 78,
    iconKey: 'void_idol',
  },
  {
    templateId: 'crystal_heart',
    name: 'Crystal Heart',
    description: 'Translucent prism pulsing with cool healing waves.',
    slot: EquipmentSlot.ARTIFACT,
    element: 'Ice',
    baseRarity: ItemRarity.RARE,
    baseStats: { maxHp: 40, iceSlowPct: 0.14, hpRegen: 2 },
    passiveName: 'Frostbloom',
    passiveDescription: 'Grants +16 Defense.',
    passiveModifiers: { defense: 16 },
    basePrice: 68,
    iconKey: 'crystal_heart',
  },
  {
    templateId: 'sunburst_bell',
    name: 'Storm Bell',
    description: 'Chime charm that makes lightning orbs crackle twice as bright.',
    slot: EquipmentSlot.ARTIFACT,
    element: 'Lightning',
    baseRarity: ItemRarity.RARE,
    baseStats: { lightningAttackSpeedPct: 0.14, projectileDamagePct: 0.16 },
    passiveName: 'Overcharge',
    passiveDescription: '16% chance on hit for a shockwave burst.',
    passiveModifiers: { aoeExplosionChance: 0.16, aoeExplosionPct: 0.5 },
    basePrice: 74,
    iconKey: 'sunburst_bell',
  },
  {
    templateId: 'meadow_lantern',
    name: 'Meadow Lantern',
    description: 'Warm glass jar holding glowing friendly fireflies.',
    slot: EquipmentSlot.ARTIFACT,
    element: 'Nature',
    baseRarity: ItemRarity.RARE,
    baseStats: { natureRegen: 4, waterHealOnHit: 2, goldBonusPct: 0.12 },
    passiveName: 'Guiding Light',
    passiveDescription: 'Grants +20 Max HP and +10% XP Bonus.',
    passiveModifiers: { maxHp: 20, xpBonusPct: 0.1 },
    basePrice: 66,
    iconKey: 'meadow_lantern',
  },
  {
    templateId: 'tempest_pinwheel',
    name: 'Cloud Pinwheel',
    description: 'Whirling pastel windmill powered by happy breezes.',
    slot: EquipmentSlot.ARTIFACT,
    element: 'Wind',
    baseRarity: ItemRarity.RARE,
    baseStats: { windMoveSpeedPct: 0.14, cooldownReduction: 0.1, critChance: 0.06 },
    passiveName: 'Cyclone Rhythm',
    passiveDescription: 'Grants +10% projectile damage.',
    passiveModifiers: { projectileDamagePct: 0.1 },
    basePrice: 65,
    iconKey: 'tempest_pinwheel',
  },
  {
    templateId: 'earth_totem',
    name: 'Pebble Totem',
    description: 'Smiling stacked stones blessed by the sanctuary.',
    slot: EquipmentSlot.ARTIFACT,
    element: 'Earth',
    baseRarity: ItemRarity.RARE,
    baseStats: { earthDefense: 32, maxHp: 32, damageReduction: 0.07 },
    passiveName: 'Sanctuary Guard',
    passiveDescription: 'Adds +3 HP regeneration per second.',
    passiveModifiers: { hpRegen: 3 },
    basePrice: 67,
    iconKey: 'earth_totem',
  },
];

let nextEquipmentSeq = 1;

export function rollItemRarity(
  waveNumber: number,
  rng: () => number = Math.random,
  minimumRarity?: ItemRarity,
): ItemRarity {
  const weights = RARITY_WEIGHTS_BY_WAVE(waveNumber);
  const minIdx = minimumRarity ? RARITY_ORDER.indexOf(minimumRarity) : 0;
  const eligible = RARITY_ORDER.filter((_, idx) => idx >= minIdx);
  let total = 0;
  for (const r of eligible) total += weights[r];
  let roll = rng() * total;
  for (const r of eligible) {
    roll -= weights[r];
    if (roll <= 0) return r;
  }
  return eligible[0];
}

function scaleStats(base: StatModifiers, multiplier: number): StatModifiers {
  const result: StatModifiers = {};
  const keys = Object.keys(base) as (keyof StatModifiers)[];
  for (const k of keys) {
    const val = base[k];
    if (typeof val !== 'number') continue;
    const scaled = val * multiplier;
    // Preserve readable decimals for percentage stats, round flat stats
    const isFlat =
      k === 'attackPower' || k === 'maxHp' || k === 'defense' || k === 'earthDefense' || k === 'burnDps';
    result[k] = isFlat ? Math.round(scaled) : Number(scaled.toFixed(3));
  }
  return result;
}

export function createEquipmentInstance(
  template: EquipmentTemplate,
  rarity: ItemRarity,
  level = 1,
): EquipmentItem {
  const rarityMul = RARITY_STAT_MULTIPLIERS[rarity];
  const baseStats = scaleStats(template.baseStats, rarityMul);
  const sellValue = Math.round(
    template.basePrice *
      ECONOMY_CONFIG.rarityPriceMultipliers[rarity] *
      ECONOMY_CONFIG.raritySellMultipliers[rarity],
  );
  return {
    id: `item_${template.templateId}_${nextEquipmentSeq++}`,
    templateId: template.templateId,
    name: template.name,
    description: template.description,
    slot: template.slot,
    element: template.element,
    rarity,
    level,
    baseStats,
    passiveName: template.passiveName,
    passiveDescription: template.passiveDescription,
    passiveModifiers: template.passiveModifiers ? { ...template.passiveModifiers } : undefined,
    iconKey: template.iconKey,
    sellValue,
  };
}

export function getScaledEquipmentStats(item: EquipmentItem): StatModifiers {
  const levelMul = 1 + Math.max(0, item.level - 1) * 0.22;
  const scaled = scaleStats(item.baseStats, levelMul);
  if (item.passiveModifiers) {
    const pKeys = Object.keys(item.passiveModifiers) as (keyof StatModifiers)[];
    for (const k of pKeys) {
      const pv = item.passiveModifiers[k];
      if (typeof pv === 'number') {
        scaled[k] = (scaled[k] ?? 0) + pv;
      }
    }
  }
  return scaled;
}

export function generateRandomEquipment(
  waveNumber: number,
  rng: () => number = Math.random,
  minimumRarity?: ItemRarity,
  preferredElement?: ElementType,
): EquipmentItem {
  let pool = EQUIPMENT_TEMPLATES;
  if (preferredElement && rng() < 0.45) {
    const matching = EQUIPMENT_TEMPLATES.filter((t) => t.element === preferredElement);
    if (matching.length > 0) pool = matching;
  }
  const tpl = pool[Math.floor(rng() * pool.length) % pool.length];
  const rolledRarity = rollItemRarity(waveNumber, rng, minimumRarity ?? tpl.baseRarity);
  return createEquipmentInstance(tpl, rolledRarity, 1);
}

export function createStarterEquipmentForElement(element: string): EquipmentItem | null {
  const map: Record<string, string> = {
    Fire: 'flame_blade',
    Water: 'tide_charm',
    Earth: 'guardian_armor',
    Lightning: 'bolt_wand',
    Wind: 'swift_boots',
    Ice: 'frost_scepter',
    Nature: 'bloom_staff',
    Shadow: 'critical_ring',
  };
  const tplId = map[element] ?? 'flame_blade';
  const tpl = EQUIPMENT_TEMPLATES.find((t) => t.templateId === tplId);
  return tpl ? createEquipmentInstance(tpl, ItemRarity.COMMON, 1) : null;
}

export function formatModifierList(mods: StatModifiers): string[] {
  const lines: string[] = [];
  if (mods.attackPower) lines.push(`+${Math.round(mods.attackPower)} ATK`);
  if (mods.attackPowerPct) lines.push(`+${Math.round(mods.attackPowerPct * 100)}% ATK`);
  if (mods.maxHp) lines.push(`+${Math.round(mods.maxHp)} Max HP`);
  if (mods.defense) lines.push(`+${Math.round(mods.defense)} DEF`);
  if (mods.earthDefense) lines.push(`+${Math.round(mods.earthDefense)} Earth DEF`);
  if (mods.critChance) lines.push(`+${Math.round(mods.critChance * 100)}% Crit`);
  if (mods.critDamage) lines.push(`+${Math.round(mods.critDamage * 100)}% Crit DMG`);
  if (mods.attackSpeedPct) lines.push(`+${Math.round(mods.attackSpeedPct * 100)}% ATK SPD`);
  if (mods.lightningAttackSpeedPct)
    lines.push(`+${Math.round(mods.lightningAttackSpeedPct * 100)}% Bolt SPD`);
  if (mods.projectileDamagePct)
    lines.push(`+${Math.round(mods.projectileDamagePct * 100)}% Orb DMG`);
  if (mods.hpRegen) lines.push(`+${Number(mods.hpRegen.toFixed(1))} HP/s`);
  if (mods.natureRegen) lines.push(`+${Number(mods.natureRegen.toFixed(1))} Regen/s`);
  if (mods.damageReduction) lines.push(`+${Math.round(mods.damageReduction * 100)}% Dmg Red.`);
  if (mods.moveSpeedPct) lines.push(`+${Math.round(mods.moveSpeedPct * 100)}% SPD`);
  if (mods.windMoveSpeedPct) lines.push(`+${Math.round(mods.windMoveSpeedPct * 100)}% Wind SPD`);
  if (mods.goldBonusPct) lines.push(`+${Math.round(mods.goldBonusPct * 100)}% Gold`);
  if (mods.xpBonusPct) lines.push(`+${Math.round(mods.xpBonusPct * 100)}% XP`);
  if (mods.cooldownReduction) lines.push(`+${Math.round(mods.cooldownReduction * 100)}% CDR`);
  if (mods.fireDamagePct) lines.push(`+${Math.round(mods.fireDamagePct * 100)}% Fire DMG`);
  if (mods.burnDps) lines.push(`+${Math.round(mods.burnDps)} Burn DPS`);
  if (mods.waterHealOnHit) lines.push(`Heal ${Number(mods.waterHealOnHit.toFixed(1))}/hit`);
  if (mods.iceSlowPct) lines.push(`${Math.round(mods.iceSlowPct * 100)}% Slow`);
  if (mods.shadowDamagePct) lines.push(`+${Math.round(mods.shadowDamagePct * 100)}% Shadow DMG`);
  if (mods.aoeExplosionChance)
    lines.push(`${Math.round(mods.aoeExplosionChance * 100)}% AoE Burst`);
  return lines;
}
