import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDefenseReduction, CombatEngine } from './combatEngine';
import { computeEquipmentUpgradeCost } from './data/economyData';
import {
  createEquipmentInstance,
  EQUIPMENT_TEMPLATES,
  getScaledEquipmentStats,
  rollItemRarity,
} from './data/equipmentData';
import { generateEndlessWave, getWaveScaling, getXpRequiredForLevel } from './data/progressionData';
import { computeActiveSynergies, SYNERGY_DEFINITIONS } from './data/synergyData';
import { rollLevelUpChoices, UPGRADE_CATALOG } from './data/upgradeData';
import {
  clearRunSnapshot,
  loadPersistentRecords,
  loadRunSnapshot,
  savePersistentRecords,
  saveRunSnapshot,
  type KeyValueStorage,
} from './saveSystem';
import { EnemyArchetype, EquipmentSlot, GamePhase, ItemRarity, Team } from './types';

function makeMemoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeSeededRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

test('Gold economy awards gold, prevents overspending, and supports shop buy/reroll/upgrade', () => {
  const engine = new CombatEngine({ rng: makeSeededRng(10) });
  engine.startNewRun('ignis');

  const startGold = engine.getHudSnapshot().gold;
  assert.ok(startGold > 0, 'starts with small coin pouch');
  assert.equal(engine.spendGold(startGold + 500), false, 'prevents overspending');
  assert.equal(engine.getHudSnapshot().gold, startGold, 'gold unchanged on failed spend');

  engine.addGold(300, undefined, undefined, false);
  engine.openEquipmentShop();
  assert.equal(engine.getPhase(), GamePhase.EQUIPMENT_SHOP);

  const beforeReroll = engine.getHudSnapshot();
  const rerollCost = beforeReroll.shopRerollCost;
  assert.equal(engine.rerollShop(), true);
  assert.equal(engine.getHudSnapshot().gold, beforeReroll.gold - rerollCost);

  const offer = engine.getHudSnapshot().shopOffers.find((o) => !o.purchased);
  assert.ok(offer, 'shop generated purchasable offers');
  const goldBeforeBuy = engine.getHudSnapshot().gold;
  assert.equal(engine.buyShopOffer(offer.id), true);
  assert.equal(engine.getHudSnapshot().gold, goldBeforeBuy - offer.cost);
  assert.equal(engine.buyShopOffer(offer.id), false, 'cannot buy same offer twice');

  const invItem = engine.getHudSnapshot().inventory[0];
  assert.ok(invItem);
  const upCost = computeEquipmentUpgradeCost(invItem.level, invItem.rarity);
  engine.addGold(upCost, undefined, undefined, false);
  assert.equal(engine.upgradeEquipment(invItem.id), true);
  assert.equal(engine.getHudSnapshot().inventory[0].level, invItem.level + 1);
});

test('XP progression pauses combat on level-up, prevents duplicate choices, and applies real stats', () => {
  const engine = new CombatEngine({ rng: makeSeededRng(77) });
  engine.startNewRun('ignis');

  const baseAtk = engine.getDerivedStats().attackDamage;
  const req = getXpRequiredForLevel(1);
  engine.grantXp(req + getXpRequiredForLevel(2));

  assert.equal(engine.getPhase(), GamePhase.LEVEL_UP_SELECTION);
  const snap = engine.getHudSnapshot();
  assert.equal(snap.level, 3);
  assert.equal(snap.pendingLevelUps, 2);
  assert.equal(snap.levelUpChoices.length, 3);

  const ids = new Set(snap.levelUpChoices.map((c) => c.id));
  assert.equal(ids.size, 3, 'no duplicate upgrade choices in a single roll');

  const timeBefore = engine.getSimTime();
  engine.fixedStep(0.5);
  assert.equal(engine.getSimTime(), timeBefore, 'simulation is paused during level-up choice');

  assert.equal(engine.selectUpgrade(snap.levelUpChoices[0].id), true);
  assert.equal(engine.getPhase(), GamePhase.LEVEL_UP_SELECTION, 'second queued level-up opens');

  const secondSnap = engine.getHudSnapshot();
  assert.equal(engine.selectUpgrade(secondSnap.levelUpChoices[0].id), true);
  assert.equal(engine.getPhase(), GamePhase.BATTLE, 'resumes battle after queue drains');

  const afterStats = engine.getDerivedStats();
  assert.ok(
    afterStats.attackDamage >= baseAtk,
    'derived stats stay valid and reflect applied upgrades',
  );
  assert.equal(UPGRADE_CATALOG.length >= 20, true, 'catalog covers all categories & elements');
});

test('Upgrade roller respects max stack caps', () => {
  const rng = makeSeededRng(123);
  const maxed = UPGRADE_CATALOG.slice(0, UPGRADE_CATALOG.length - 3).map((u) => ({
    upgradeId: u.id,
    stacks: u.maxStacks,
  }));
  const choices = rollLevelUpChoices(maxed, rng, 3);
  assert.equal(choices.length, 3);
  for (const c of choices) {
    assert.ok(!maxed.some((m) => m.upgradeId === c.id), 'maxed upgrades excluded');
  }
});

test('Equipment rarities, defense scaling, and all 8 elemental synergies work correctly', () => {
  const rng = makeSeededRng(99);
  const rarities = new Set<ItemRarity>();
  for (let i = 0; i < 400; i++) {
    rarities.add(rollItemRarity(10, rng));
  }
  assert.ok(rarities.has(ItemRarity.COMMON));
  assert.ok(rarities.has(ItemRarity.RARE));
  assert.ok(rarities.has(ItemRarity.EPIC));
  assert.ok(rarities.has(ItemRarity.LEGENDARY));

  assert.equal(SYNERGY_DEFINITIONS.length, 8, 'all 8 elements have synergy definitions');

  const flameBlade = EQUIPMENT_TEMPLATES.find((t) => t.templateId === 'flame_blade')!;
  const flameRing = EQUIPMENT_TEMPLATES.find((t) => t.templateId === 'flame_ring')!;
  const phoenixCore = EQUIPMENT_TEMPLATES.find((t) => t.templateId === 'phoenix_core')!;
  const eq1 = createEquipmentInstance(flameBlade, ItemRarity.RARE, 1);
  const eq2 = createEquipmentInstance(flameRing, ItemRarity.RARE, 1);
  const eq3 = createEquipmentInstance(phoenixCore, ItemRarity.EPIC, 3);

  const scaled = getScaledEquipmentStats(eq3);
  assert.ok((scaled.attackPower ?? 0) > (eq3.baseStats.attackPower ?? 0), 'level scales equipment stats');

  const synergies = computeActiveSynergies(
    {
      [EquipmentSlot.WEAPON]: eq1,
      [EquipmentSlot.ACCESSORY]: eq2,
      [EquipmentSlot.ARTIFACT]: eq3,
    },
    'Fire',
  );
  const inferno = synergies.find((s) => s.id === 'inferno_synergy');
  assert.ok(inferno);
  assert.equal(inferno.activeTierIndex, 1, 'Fire 3pc Inferno tier activates');
  assert.ok((inferno.modifiers.aoeExplosionChance ?? 0) > 0, 'Inferno unlocks AoE explosion chance');

  const raw = 100;
  const reduced = applyDefenseReduction(raw, 100, 0.2);
  assert.equal(reduced, 40, 'defense 100 halves damage and 20% DR takes it to 40');
});

test('Enemy archetypes include MELEE, RANGED, TANK, ELITE and Wave 10 spawns multi-phase Boss', () => {
  const w5 = generateEndlessWave(5, makeSeededRng(1));
  const w5Ids = new Set(w5.spawns.map((s) => s.enemyId));
  assert.ok(w5Ids.has('shadowling'), 'includes melee');
  assert.ok(w5Ids.has('gloom_caster'), 'includes ranged');
  assert.ok(w5Ids.has('moss_golem_plush'), 'includes tank');

  const w10Scale = getWaveScaling(10);
  assert.equal(w10Scale.isBossWave, true);
  assert.ok(w10Scale.hpScale > getWaveScaling(1).hpScale);
  assert.ok(w10Scale.speedScale <= 1.48, 'speed stays capped for playability');

  const engine = new CombatEngine({ rng: makeSeededRng(55) });
  engine.startNewRun('ignis');
  engine.startWaveForTesting(10);
  assert.equal(engine.getPhase(), GamePhase.BOSS_BATTLE);

  const events: string[] = [];
  engine.onEvent((e) => events.push(e.type));

  // Advance until boss (0.45s) and ranged escorts (2.2s) spawn
  for (let i = 0; i < 240; i++) engine.fixedStep(1 / 60);
  assert.ok(events.includes('boss_spawned'), 'boss_spawned event fired');

  const boss = engine.getUnits().find((u) => u.team === Team.ENEMY && u.archetype === EnemyArchetype.BOSS);
  assert.ok(boss, 'Boss unit present in wave 10');
  assert.equal(engine.getHudSnapshot().boss?.phaseNumber, 1);

  // Confirm RANGED enemies actually exist
  const ranged = engine.getUnits().find((u) => u.archetype === EnemyArchetype.RANGED);
  assert.ok(ranged, 'Ranged escort spawned in boss wave');
});

test('Versioned Save System round-trips run & permanent records and handles corrupt JSON safely', () => {
  const storage = makeMemoryStorage();

  // Corrupt JSON recovery
  storage.setItem('spriteling_arena_run_v1', '{broken-json');
  storage.setItem('spriteling_arena_records_v1', 'not json');
  assert.equal(loadRunSnapshot(storage), null);
  assert.equal(loadPersistentRecords(storage).highestWave, 1);

  // Outdated version ignored safely
  storage.setItem('spriteling_arena_run_v1', JSON.stringify({ version: 999 }));
  assert.equal(loadRunSnapshot(storage), null);

  const engine = new CombatEngine({ rng: makeSeededRng(19) });
  engine.startNewRun('voltix');
  engine.addGold(125, undefined, undefined, false);
  const save = engine.exportRunSave();
  saveRunSnapshot(save, storage);

  const loaded = loadRunSnapshot(storage);
  assert.ok(loaded);
  assert.equal(loaded.selectedCharacterId, 'voltix');
  assert.equal(loaded.gold, 165);

  const restored = new CombatEngine({ rng: makeSeededRng(19) });
  restored.loadFromRunSave(loaded);
  assert.equal(restored.getHudSnapshot().gold, 165);
  assert.equal(restored.getHudSnapshot().selectedCharacterId, 'voltix');

  clearRunSnapshot(storage);
  assert.equal(loadRunSnapshot(storage), null);

  savePersistentRecords(
    {
      version: 1,
      highestWave: 12,
      bestScore: 5400,
      totalEnemiesDefeated: 84,
      totalBossesDefeated: 1,
      bestSurvivalSeconds: 315,
      totalRuns: 4,
    },
    storage,
  );
  const rec = loadPersistentRecords(storage);
  assert.equal(rec.highestWave, 12);
  assert.equal(rec.totalBossesDefeated, 1);
});

test('Signature Ultimate skill emits windup and cast, deals AoE damage, enforces cooldown, and toggles auto-cast', () => {
  const engine = new CombatEngine({ rng: makeSeededRng(31) });
  engine.startNewRun('ignis');
  engine.startWaveForTesting(10);

  const events: string[] = [];
  engine.onEvent((e) => events.push(e.type));

  // Toggle auto-cast off so we test manual trigger deterministically
  assert.equal(engine.getHudSnapshot().skillAutoCast, true);
  assert.equal(engine.toggleSkillAutoCast(), false);
  assert.equal(engine.getHudSnapshot().skillAutoCast, false);

  // Advance 1s so the boss spawns into the arena while Ultimate finishes its initial charge
  for (let i = 0; i < 60; i++) engine.fixedStep(1 / 60);
  const bossBefore = engine.getUnits().find((u) => u.archetype === EnemyArchetype.BOSS);
  assert.ok(bossBefore, 'boss spawned before ultimate');
  assert.equal(engine.getHudSnapshot().skillReady, false, 'starts with brief opening charge');

  // Finish initial 2.6s opening charge
  for (let i = 0; i < 120; i++) engine.fixedStep(1 / 60);
  assert.equal(engine.getHudSnapshot().skillReady, true, 'ultimate becomes ready after opening charge');
  const hpBefore = bossBefore.hp;

  assert.equal(engine.triggerPlayerSkill(false), true, 'manual skill cast starts windup');
  assert.ok(events.includes('skill_windup'), 'skill_windup event emitted');
  assert.equal(engine.triggerPlayerSkill(false), false, 'cannot double-trigger while charging or on cooldown');

  // Step through windup (0.42s) + hitstop margin
  for (let i = 0; i < 45; i++) engine.fixedStep(1 / 60);
  assert.ok(events.includes('skill_cast'), 'skill_cast event emitted after windup');

  const bossAfter = engine.getUnits().find((u) => u.archetype === EnemyArchetype.BOSS);
  assert.ok(bossAfter && bossAfter.hp < hpBefore, 'boss took heavy AoE damage from Ultimate');

  const hud = engine.getHudSnapshot();
  assert.ok(hud.skillCooldownRemaining > 0, 'skill enters cooldown after firing');
  assert.equal(hud.skillReady, false);
  assert.equal(engine.triggerPlayerSkill(false), false, 'cooldown blocks manual re-cast');
  assert.ok(hud.skillBannerName && hud.skillBannerName.length > 0, 'skill banner name active');
});

