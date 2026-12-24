import type {
  ActiveSynergy,
  ElementType,
  EquipmentItem,
  EquipmentSlot,
  StatModifiers,
  SynergyDefinition,
} from '../types';
import { mergeModifiers } from './upgradeData';

export const SYNERGY_DEFINITIONS: SynergyDefinition[] = [
  {
    id: 'inferno_synergy',
    name: 'Inferno',
    element: 'Fire',
    colorHex: '#ff6a2b',
    description: 'Ignites enemies with burning embers and explosive shockwaves.',
    tiers: [
      {
        requiredCount: 2,
        label: 'Blaze (2)',
        description: '+15% Fire DMG & +6 Burn DPS',
        modifiers: { fireDamagePct: 0.15, burnDps: 6 },
      },
      {
        requiredCount: 3,
        label: 'Inferno (3)',
        description: '+30% Fire DMG, Burn & 30% AoE Burst',
        modifiers: {
          fireDamagePct: 0.3,
          burnDps: 14,
          aoeExplosionChance: 0.3,
          aoeExplosionPct: 0.75,
        },
      },
    ],
  },
  {
    id: 'tide_synergy',
    name: 'Tidepool',
    element: 'Water',
    colorHex: '#4da3ff',
    description: 'Restores health steadily on every cast and enhances survivability.',
    tiers: [
      {
        requiredCount: 2,
        label: 'Cascade (2)',
        description: 'Heal +3 HP/hit & +2 HP/s',
        modifiers: { waterHealOnHit: 3, hpRegen: 2 },
      },
      {
        requiredCount: 3,
        label: 'Oceanic (3)',
        description: 'Heal +6 HP/hit, +15% Max HP & +5 HP/s',
        modifiers: { waterHealOnHit: 6, maxHpPct: 0.15, hpRegen: 5 },
      },
    ],
  },
  {
    id: 'bastion_synergy',
    name: 'Bastion',
    element: 'Earth',
    colorHex: '#b08b63',
    description: 'Fortifies plush defenses to shrug off heavy blows.',
    tiers: [
      {
        requiredCount: 2,
        label: 'Granite (2)',
        description: '+40 Defense & +8% Dmg Reduction',
        modifiers: { earthDefense: 40, damageReduction: 0.08 },
      },
      {
        requiredCount: 3,
        label: 'Monolith (3)',
        description: '+85 Defense, +18% Max HP & +16% Dmg Red.',
        modifiers: { earthDefense: 85, maxHpPct: 0.18, damageReduction: 0.16 },
      },
    ],
  },
  {
    id: 'tempest_synergy',
    name: 'Tempest',
    element: 'Lightning',
    colorHex: '#f5c542',
    description: 'Overcharges attack speed and crackling critical power.',
    tiers: [
      {
        requiredCount: 2,
        label: 'Arc (2)',
        description: '+18% Bolt Speed & +8% Crit',
        modifiers: { lightningAttackSpeedPct: 0.18, critChance: 0.08 },
      },
      {
        requiredCount: 3,
        label: 'Thunderlord (3)',
        description: '+32% Bolt Speed, +15% Crit & Shock AoE',
        modifiers: {
          lightningAttackSpeedPct: 0.32,
          critChance: 0.15,
          aoeExplosionChance: 0.25,
          aoeExplosionPct: 0.6,
        },
      },
    ],
  },
  {
    id: 'zephyr_synergy',
    name: 'Cyclone',
    element: 'Wind',
    colorHex: '#7ad4b6',
    description: 'Hones breezy agility, movement speed, and fast cooldowns.',
    tiers: [
      {
        requiredCount: 2,
        label: 'Breeze (2)',
        description: '+18% Move Speed & +10% CDR',
        modifiers: { windMoveSpeedPct: 0.18, cooldownReduction: 0.1 },
      },
      {
        requiredCount: 3,
        label: 'Hurricane (3)',
        description: '+32% Move Speed, +20% CDR & +15% ATK SPD',
        modifiers: { windMoveSpeedPct: 0.32, cooldownReduction: 0.2, attackSpeedPct: 0.15 },
      },
    ],
  },
  {
    id: 'frost_synergy',
    name: 'Permafrost',
    element: 'Ice',
    colorHex: '#92cef7',
    description: 'Slows advancing Shadowlings and shields against rushdowns.',
    tiers: [
      {
        requiredCount: 2,
        label: 'Chill (2)',
        description: '+20% Slow & +24 Defense',
        modifiers: { iceSlowPct: 0.2, defense: 24 },
      },
      {
        requiredCount: 3,
        label: 'Glacier (3)',
        description: '+36% Slow, +12% Dmg Red. & +20% Crit DMG',
        modifiers: { iceSlowPct: 0.36, damageReduction: 0.12, critDamage: 0.2 },
      },
    ],
  },
  {
    id: 'verdant_synergy',
    name: 'Verdant',
    element: 'Nature',
    colorHex: '#6fc257',
    description: 'Blooms continuous regeneration and generous bonus growth.',
    tiers: [
      {
        requiredCount: 2,
        label: 'Sprout (2)',
        description: '+6 Regen/s & +18% XP Bonus',
        modifiers: { natureRegen: 6, xpBonusPct: 0.18 },
      },
      {
        requiredCount: 3,
        label: 'Sanctuary (3)',
        description: '+12 Regen/s, +30% XP & +25% Gold',
        modifiers: { natureRegen: 12, xpBonusPct: 0.3, goldBonusPct: 0.25 },
      },
    ],
  },
  {
    id: 'eclipse_synergy',
    name: 'Eclipse',
    element: 'Shadow',
    colorHex: '#b773ff',
    description: 'Sharpens lethal critical blows and boosts twilight damage.',
    tiers: [
      {
        requiredCount: 2,
        label: 'Umbra (2)',
        description: '+18% Shadow DMG & +25% Crit DMG',
        modifiers: { shadowDamagePct: 0.18, critDamage: 0.25 },
      },
      {
        requiredCount: 3,
        label: 'Abyssal (3)',
        description: '+36% Shadow DMG, +12% Crit & +50% Crit DMG',
        modifiers: { shadowDamagePct: 0.36, critChance: 0.12, critDamage: 0.5 },
      },
    ],
  },
];

export const ELEMENT_COLORS: Record<ElementType, string> = {
  Fire: '#ff6a2b',
  Water: '#4da3ff',
  Earth: '#b08b63',
  Lightning: '#f5c542',
  Wind: '#7ad4b6',
  Ice: '#92cef7',
  Nature: '#6fc257',
  Shadow: '#b773ff',
};

/**
 * Pure data-driven synergy evaluator. Counts matching equipped items plus
 * the active Spriteling's native element (+1 synergy point).
 */
export function computeActiveSynergies(
  equipped: Partial<Record<EquipmentSlot, EquipmentItem>>,
  heroElement?: string,
): ActiveSynergy[] {
  const counts: Record<string, number> = {};
  if (heroElement) {
    counts[heroElement] = (counts[heroElement] ?? 0) + 1;
  }
  for (const item of Object.values(equipped)) {
    if (!item) continue;
    counts[item.element] = (counts[item.element] ?? 0) + 1;
  }

  const results: ActiveSynergy[] = [];
  for (const def of SYNERGY_DEFINITIONS) {
    const count = counts[def.element] ?? 0;
    if (count === 0) continue;

    let activeTierIndex = -1;
    for (let i = 0; i < def.tiers.length; i++) {
      if (count >= def.tiers[i].requiredCount) {
        activeTierIndex = i;
      }
    }

    const activeTier = activeTierIndex >= 0 ? def.tiers[activeTierIndex] : null;
    const nextTier =
      activeTierIndex + 1 < def.tiers.length ? def.tiers[activeTierIndex + 1] : null;

    results.push({
      id: def.id,
      name: def.name,
      element: def.element,
      colorHex: def.colorHex,
      count,
      activeTierIndex,
      nextRequired: nextTier?.requiredCount ?? null,
      activeLabel: activeTier?.label ?? `${def.name} (${count}/${def.tiers[0].requiredCount})`,
      activeDescription: activeTier?.description ?? def.tiers[0].description,
      modifiers: activeTier ? { ...activeTier.modifiers } : {},
    });
  }

  return results.sort((a, b) => {
    const aActive = a.activeTierIndex >= 0 ? 1 : 0;
    const bActive = b.activeTierIndex >= 0 ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return b.count - a.count;
  });
}

export function sumSynergyModifiers(synergies: ActiveSynergy[]): StatModifiers {
  const combined: StatModifiers = {};
  for (const syn of synergies) {
    if (syn.activeTierIndex >= 0) {
      mergeModifiers(combined, syn.modifiers);
    }
  }
  return combined;
}
