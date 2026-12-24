import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDamage, clampToArena, CombatEngine } from './combatEngine';
import { WAVE_DEFINITIONS } from './data/waves';
import { GamePhase, Team } from './types';

function stepSeconds(engine: CombatEngine, seconds: number): void {
  const step = 1 / 60;
  const ticks = Math.ceil(seconds / step);
  for (let i = 0; i < ticks; i++) {
    engine.fixedStep(step);
  }
}

test('clampToArena prevents units from leaving playable radius', () => {
  const result = clampToArena(12, 0, 0.6, 8.6);
  assert.ok(Math.abs(result.x - 8.0) < 0.001);
  assert.equal(result.z, 0);

  const inside = clampToArena(2, -3, 0.6, 8.6);
  assert.equal(inside.x, 2);
  assert.equal(inside.z, -3);
});

test('calculateDamage applies critical multiplier accurately', () => {
  const normal = calculateDamage(20, 0.25, 1.75, 0.5);
  assert.equal(normal.isCrit, false);
  assert.equal(normal.amount, 20);

  const crit = calculateDamage(20, 0.25, 1.75, 0.1);
  assert.equal(crit.isCrit, true);
  assert.equal(crit.amount, 35);
});

test('Ignis fires projectiles, damages Shadowling, clears Wave 1, and awards gold', () => {
  const events: string[] = [];
  const engine = new CombatEngine({ rng: () => 0.99 });
  engine.onEvent((e) => events.push(e.type));

  engine.startNewRun('ignis');
  assert.equal(engine.getPhase(), GamePhase.BATTLE);
  assert.equal(engine.getHudSnapshot().waveNumber, 1);

  stepSeconds(engine, 14);

  assert.ok(events.includes('unit_spawned'), 'Enemy should spawn');
  assert.ok(events.includes('projectile_fired'), 'Ignis should fire projectile');
  assert.ok(events.includes('damage_dealt'), 'Projectile should collide and deal damage');
  assert.ok(events.includes('wave_cleared'), 'Wave 1 should clear');
  assert.equal(engine.getPhase(), GamePhase.WAVE_REWARD);

  const hud = engine.getHudSnapshot();
  assert.ok(hud.gold > 0, 'Gold should increase after defeating Shadowling and wave bonus');
  assert.equal(hud.rewardOptions.length, 3, 'Should present 3 reward options');
});

test('Full 5-wave run reaches Victory screen with valid stats and handles level-up', () => {
  const engine = new CombatEngine({
    rng: () => 0.05,
    waves: WAVE_DEFINITIONS,
    endlessMode: false,
  });
  engine.startNewRun('ignis');

  let wavesAdvanced = 0;
  for (let i = 0; i < 90 * 60; i++) {
    engine.fixedStep(1 / 60);
    if (engine.getPhase() === GamePhase.LEVEL_UP_SELECTION) {
      const choices = engine.getHudSnapshot().levelUpChoices;
      engine.selectUpgrade(choices[0].id);
    }
    if (engine.getPhase() === GamePhase.WAVE_REWARD) {
      const opts = engine.getHudSnapshot().rewardOptions;
      const healOrDmg = opts.find((o) => o.kind === 'heal') ?? opts[0];
      engine.applyRewardAndAdvance(healOrDmg.id);
      wavesAdvanced += 1;
    }
    if (engine.getPhase() === GamePhase.VICTORY) break;
  }

  assert.equal(wavesAdvanced, 4, 'Should transition through 4 wave rewards before wave 5');
  assert.equal(engine.getPhase(), GamePhase.VICTORY);
  const hud = engine.getHudSnapshot();
  assert.equal(hud.stats.wavesCleared, 5);
  assert.ok(hud.stats.enemiesDefeated >= 13);
  assert.ok(hud.stats.criticalHits > 0);
  assert.ok(hud.gold > 0);
});

test('Defeat condition triggers cleanly when player HP reaches zero', () => {
  const events: string[] = [];
  const engine = new CombatEngine({
    rng: () => 0.99,
    waves: [
      {
        waveNumber: 1,
        title: 'Lethal Test',
        goldBonus: 10,
        spawns: [
          {
            enemyId: 'shadowling',
            count: 2,
            delay: 0.05,
            spawnPositions: [
              { x: 0, z: 1.5 },
              { x: 0.6, z: 1.5 },
            ],
            hpScale: 50,
            damageScale: 10,
            speedScale: 2,
            goldScale: 1,
          },
        ],
      },
    ],
  });
  engine.onEvent((e) => events.push(e.type));
  engine.startNewRun('ignis');

  stepSeconds(engine, 6);

  assert.equal(engine.getPhase(), GamePhase.DEFEAT);
  assert.ok(events.includes('battle_defeat'));
  const player = engine.getUnits().find((u) => u.team === Team.PLAYER);
  assert.equal(player?.hp, 0);
});

test('Pause and resume freeze simulation properly', () => {
  const engine = new CombatEngine({ rng: () => 0.5 });
  engine.startNewRun('ignis');
  stepSeconds(engine, 0.5);
  const timeBefore = engine.getSimTime();

  engine.pause();
  assert.equal(engine.getPhase(), GamePhase.PAUSED);
  stepSeconds(engine, 2);
  assert.equal(engine.getSimTime(), timeBefore);

  engine.resume();
  assert.equal(engine.getPhase(), GamePhase.BATTLE);
  stepSeconds(engine, 0.5);
  assert.ok(engine.getSimTime() > timeBefore);
});
