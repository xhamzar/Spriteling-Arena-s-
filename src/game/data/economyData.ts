import { ItemRarity, type SpecialShopItem } from '../types';

export interface EconomyConfig {
  enemyGoldBase: number;
  eliteGoldMultiplier: number;
  bossGoldBase: number;
  waveGoldBonusBase: number;
  waveGoldBonusPerWave: number;
  bossWaveGoldBonus: number;
  shopEquipmentOfferCount: number;
  shopSpecialOfferCount: number;
  shopRerollBaseCost: number;
  shopRerollIncrement: number;
  upgradeCostBase: number;
  upgradeCostGrowth: number;
  maxEquipmentLevel: number;
  rarityPriceMultipliers: Record<ItemRarity, number>;
  raritySellMultipliers: Record<ItemRarity, number>;
  rarityUpgradeCostMultipliers: Record<ItemRarity, number>;
}

export const ECONOMY_CONFIG: EconomyConfig = {
  enemyGoldBase: 18,
  eliteGoldMultiplier: 2.6,
  bossGoldBase: 260,
  waveGoldBonusBase: 28,
  waveGoldBonusPerWave: 12,
  bossWaveGoldBonus: 180,
  shopEquipmentOfferCount: 3,
  shopSpecialOfferCount: 2,
  shopRerollBaseCost: 22,
  shopRerollIncrement: 14,
  upgradeCostBase: 36,
  upgradeCostGrowth: 1.48,
  maxEquipmentLevel: 10,
  rarityPriceMultipliers: {
    [ItemRarity.COMMON]: 1.0,
    [ItemRarity.RARE]: 1.45,
    [ItemRarity.EPIC]: 2.05,
    [ItemRarity.LEGENDARY]: 2.95,
    [ItemRarity.MYTHIC]: 4.1,
  },
  raritySellMultipliers: {
    [ItemRarity.COMMON]: 0.45,
    [ItemRarity.RARE]: 0.5,
    [ItemRarity.EPIC]: 0.52,
    [ItemRarity.LEGENDARY]: 0.56,
    [ItemRarity.MYTHIC]: 0.62,
  },
  rarityUpgradeCostMultipliers: {
    [ItemRarity.COMMON]: 1.0,
    [ItemRarity.RARE]: 1.25,
    [ItemRarity.EPIC]: 1.55,
    [ItemRarity.LEGENDARY]: 1.95,
    [ItemRarity.MYTHIC]: 2.4,
  },
};

export const SPECIAL_SHOP_ITEMS: SpecialShopItem[] = [
  {
    id: 'berry_nectar',
    name: 'Berry Nectar',
    description: 'Warm forest tonic that mends plush stuffing immediately.',
    effectLabel: 'Restore 45% HP',
    cost: 35,
    kind: 'heal_pct',
    value: 0.45,
  },
  {
    id: 'heart_marshmallow',
    name: 'Heart Marshmallow',
    description: 'Fluffy enchanted treat that permanently boosts vitality.',
    effectLabel: '+28 Max HP & Heal',
    cost: 68,
    kind: 'max_hp_potion',
    value: 28,
  },
  {
    id: 'starlight_tome',
    name: 'Starlight Tome',
    description: 'Pages filled with tiny glowing runes for rapid growth.',
    effectLabel: '+85 XP',
    cost: 62,
    kind: 'xp_tome',
    value: 85,
  },
  {
    id: 'golden_acorn',
    name: 'Golden Acorn',
    description: 'A lucky charm that draws extra coins from every foe.',
    effectLabel: '+12% Gold Bonus',
    cost: 84,
    kind: 'gold_charm',
    value: 0.12,
  },
  {
    id: 'ember_tonic',
    name: 'Ember Tonic',
    description: 'Sparkling spice brew that sharpens your next battles.',
    effectLabel: '+5 Attack',
    cost: 76,
    kind: 'attack_elixir',
    value: 5,
  },
];

export function computeWaveGoldBonus(waveNumber: number, isBossWave: boolean): number {
  const base =
    ECONOMY_CONFIG.waveGoldBonusBase + (waveNumber - 1) * ECONOMY_CONFIG.waveGoldBonusPerWave;
  return Math.round(isBossWave ? base + ECONOMY_CONFIG.bossWaveGoldBonus : base);
}

export function computeRerollCost(rerollCount: number, waveNumber: number): number {
  return Math.round(
    ECONOMY_CONFIG.shopRerollBaseCost +
      rerollCount * ECONOMY_CONFIG.shopRerollIncrement +
      Math.max(0, waveNumber - 1) * 4,
  );
}

export function computeEquipmentUpgradeCost(level: number, rarity: ItemRarity): number {
  const rarityMul = ECONOMY_CONFIG.rarityUpgradeCostMultipliers[rarity];
  return Math.round(
    ECONOMY_CONFIG.upgradeCostBase *
      Math.pow(ECONOMY_CONFIG.upgradeCostGrowth, Math.max(0, level - 1)) *
      rarityMul,
  );
}

export function computeEquipmentPrice(basePrice: number, rarity: ItemRarity, waveNumber: number): number {
  const waveScale = 1 + Math.max(0, waveNumber - 1) * 0.06;
  return Math.round(basePrice * ECONOMY_CONFIG.rarityPriceMultipliers[rarity] * waveScale);
}

export function computeGoldReward(
  baseGold: number,
  goldScale: number,
  goldBonusPct: number,
): number {
  return Math.max(1, Math.round(baseGold * goldScale * (1 + goldBonusPct)));
}
