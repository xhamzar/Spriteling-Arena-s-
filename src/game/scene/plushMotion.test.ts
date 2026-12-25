import assert from 'node:assert/strict';
import test from 'node:test';
import { EnemyArchetype, GamePhase, Team, UnitState, type UnitSnapshot } from '../types';
import {
  BattleMotionDirector,
  FIGHT_STYLES,
  FightStyleDirector,
  fightStyleFor,
  sampleFightMicro,
  sampleFightStance,
  samplePlayerFightPose,
  neutralPose,
  pitchGroundLift,
  sampleSpecial,
  sampleStudioMotion,
  wrapAngle,
  type FightFrame,
  type MotionGeom,
  type SpecialKind,
} from './plushMotion';

const GEOM: MotionGeom = {
  centerY: 0.92, radiusYZ: 1.05, height: 1.95,
  topExtent: 1.03, bottomExtent: 0.92, frontExtent: 0.8, backExtent: 0.88,
};
// Wizard hat (tip 2.69) + backpack (back -1.19): the audit worst case.
const TALL_GEOM: MotionGeom = {
  centerY: 1.0, radiusYZ: 1.77, height: 2.72,
  topExtent: 1.69, bottomExtent: 1.02, frontExtent: 0.85, backExtent: 1.19,
};

function assertNeutral(pose: ReturnType<typeof neutralPose>, label: string): void {
  const n = neutralPose();
  (Object.keys(n) as Array<keyof typeof n>).forEach((k) => {
    const diff = k === 'pitch' || k === 'yaw'
      ? Math.abs(wrapAngle(pose[k] - n[k]))
      : Math.abs(pose[k] - n[k]);
    assert.ok(diff < 0.02, `${label}: ${k}=${pose[k]} should be neutral`);
  });
}

test('every special starts and ends exactly neutral (no drift)', () => {
  const kinds: SpecialKind[] = [
    'roll', 'dashslide', 'spin', 'dizzy', 'cheer', 'stretch', 'bow', 'backflip',
  ];
  for (const kind of kinds) {
    assertNeutral(sampleSpecial(kind, 0, GEOM), `${kind}@0`);
    assertNeutral(sampleSpecial(kind, 1, GEOM), `${kind}@1`);
  }
});

test('roll is one full forward turn, spin one full yaw, backflip one full back turn', () => {
  assert.ok(Math.abs(sampleSpecial('roll', 1, GEOM).pitch - Math.PI * 2) < 1e-6);
  assert.ok(Math.abs(sampleSpecial('spin', 1, GEOM).yaw - Math.PI * 2) < 1e-6);
  assert.ok(Math.abs(sampleSpecial('backflip', 0.85, GEOM).pitch + Math.PI * 2) < 0.05);
  // Mid-roll the body is upside down; mid-dash it never rotates past a lean.
  assert.ok(Math.abs(wrapAngle(sampleSpecial('roll', 0.5, GEOM).pitch)) > 2.6);
  for (let p = 0; p <= 1; p += 0.05) {
    assert.ok(Math.abs(sampleSpecial('dashslide', p, GEOM).pitch) < 0.7);
  }
});

test('roll hugs the ground: lift follows pitch, never hovers or clips', () => {
  for (const geom of [GEOM, TALL_GEOM]) {
    for (let p = 0.05; p <= 0.95; p += 0.025) {
      const pose = sampleSpecial('roll', p, geom);
      const needed = pitchGroundLift(pose.pitch, geom, pose.scaleY, pose.scaleZ);
      // On the ground (within the small safety margin), not floating
      // at the worst-case radius and never below the surface.
      assert.ok(pose.lift >= needed - 0.03, `roll@${p} clips: ${pose.lift} < ${needed}`);
      assert.ok(pose.lift <= needed + 0.03, `roll@${p} floats: ${pose.lift} > ${needed}`);
    }
    // Mid-roll the wizard-hat tip faces down: lift is the tip clearance
    // only, well under the old constant radius hover.
    const rollMid = sampleSpecial('roll', 0.5, geom);
    assert.ok(rollMid.lift < geom.radiusYZ - geom.centerY,
      `roll mid lift ${rollMid.lift} still hovers at radius clearance`);
    // Early roll (still upright) stays planted instead of jumping up.
    assert.ok(sampleSpecial('roll', 0.1, geom).lift < 0.12, 'roll start should stay planted');
  }
});

test('backflip stays airborne and never clips the tallest headwear', () => {
  for (const geom of [GEOM, TALL_GEOM]) {
    const clearance = (geom.topExtent ?? geom.radiusYZ) - geom.centerY;
    const flipMid = sampleSpecial('backflip', 0.5, geom);
    assert.ok(flipMid.lift >= clearance, `flip lift ${flipMid.lift} < ${clearance}`);
    for (let p = 0.2; p <= 0.8; p += 0.025) {
      const pose = sampleSpecial('backflip', p, geom);
      const needed = pitchGroundLift(pose.pitch, geom, pose.scaleY, pose.scaleZ);
      assert.ok(pose.lift >= needed - 0.001, `backflip@${p} clips: ${pose.lift} < ${needed}`);
    }
  }
});

test('roll and backflip lock headwear lag tight mid-turn', () => {
  for (const kind of ['roll', 'backflip'] as const) {
    assert.ok(sampleSpecial(kind, 0.5, TALL_GEOM).lagLock > 0.9, `${kind} lagLock mid`);
    assert.equal(sampleSpecial(kind, 0, TALL_GEOM).lagLock, 0);
    assert.equal(sampleSpecial(kind, 1, TALL_GEOM).lagLock, 0);
  }
  // Other specials keep the soft lag.
  assert.equal(sampleSpecial('spin', 0.5, TALL_GEOM).lagLock, 0);
});

test('studio cycles return to the exact start pose', () => {
  const anims = ['roll', 'spin', 'backflip', 'dashslide', 'wave', 'bow', 'stretch', 'dizzy', 'cheer'] as const;
  for (const anim of anims) {
    const start = sampleStudioMotion(anim, 0, GEOM);
    assert.ok(start, anim);
    // Roll/dash start offset behind centre (centred travel); pose is neutral.
    assertNeutral({ ...start, fwd: 0 }, `${anim} studio@0`);
  }
  // Roll travel is centred: starts behind centre, peaks in front, and
  // returns to the exact start offset (no drift, stays in frame).
  const mid = sampleStudioMotion('roll', 0.7, GEOM);
  const end = sampleStudioMotion('roll', 2.29, GEOM);
  assert.ok(mid && mid.fwd > 0.5);
  assert.ok(end && Math.abs(end.fwd + 0.62) < 0.02);
  // Sit settles and stays seated with legs forward.
  const sit = sampleStudioMotion('sit', 1.5, GEOM);
  assert.ok(sit && sit.lLegX < -1.2 && sit.scaleY < 0.85);
});

function unit(partial: Partial<UnitSnapshot>): UnitSnapshot {
  return {
    id: 'u1', definitionId: 'ignis', name: 'Ignis', team: Team.PLAYER,
    hp: 100, maxHp: 100, defense: 0, attackDamage: 10, attackRange: 2,
    moveSpeed: 3, critChance: 0, x: 0, z: 0, rotationY: 0, radius: 0.6,
    state: UnitState.IDLE, stateTimer: 0, attackCooldownTimer: 0,
    hurtFlashTimer: 0, deathTimer: 0, walkDistance: 0, targetId: null,
    hasAttackToken: false, windupProgress: 0, isBossScaled: false,
    isBoss: false, bossPhase: 0, goldReward: 0, xpReward: 0,
    burnTimer: 0, slowTimer: 0, slamTelegraphTimer: 0, slamRadius: 0,
    ...partial,
  };
}

function runFrames(
  director: BattleMotionDirector,
  units: () => UnitSnapshot[],
  seconds: number,
  phase: GamePhase = GamePhase.BATTLE,
): Array<Map<string, { kind: SpecialKind; started: boolean }>> {
  const out: Array<Map<string, { kind: SpecialKind; started: boolean }>> = [];
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    out.push(director.update(units(), phase, 1 / 60) as never);
  }
  return out;
}

test('director: long reposition rolls, then respects cooldown and 2s gap', () => {
  const director = new BattleMotionDirector();
  let x = 0;
  const enemy = unit({ id: 'e1', team: Team.ENEMY, x: 12, z: 0, state: UnitState.IDLE });
  const frames = runFrames(director, () => {
    x += 3 / 60;
    return [
      unit({ id: 'p1', x, state: UnitState.MOVING, targetId: 'e1', rotationY: Math.PI / 2 }),
      enemy,
    ];
  }, 5);
  // Player specials only; the idle enemy now beats its own stretch.
  const starts = frames
    .flatMap((f) => [...f.entries()])
    .filter(([id, f]) => id === 'p1' && f.started)
    .map(([, f]) => f);
  assert.ok(starts.length >= 1, 'expected at least one roll');
  assert.ok(starts.every((f) => f.kind === 'roll' || f.kind === 'dashslide'));
  // 5s window: roll cooldown 3s + gap 2s caps starts at 2.
  assert.ok(starts.length <= 2, `too many specials: ${starts.length}`);
});

test('director: no roll into a live telegraph or aimed windup', () => {
  const director = new BattleMotionDirector();
  let x = 0;
  const frames = runFrames(director, () => {
    x += 3 / 60;
    return [
      unit({ id: 'p1', x, state: UnitState.MOVING, targetId: 'e1' }),
      unit({
        id: 'e1', team: Team.ENEMY, x: 12, state: UnitState.WINDUP,
        targetId: 'p1', slamTelegraphTimer: 0.5, slamRadius: 3,
      }),
    ];
  }, 2);
  const starts = frames.flatMap((f) => [...f.values()]).filter((f) => f.started);
  assert.equal(starts.length, 0);
});

test('director: hurt cancels a roll into a short blend-out', () => {
  const director = new BattleMotionDirector();
  let x = 0;
  let hurt = false;
  const enemy = unit({ id: 'e1', team: Team.ENEMY, x: 14, state: UnitState.IDLE });
  let sawRoll = false;
  let sawCancel = false;
  for (let i = 0; i < 180; i++) {
    if (i === 30) hurt = true;
    x += 3 / 60;
    const frames = director.update(
      [
        unit({
          id: 'p1', x, targetId: 'e1',
          state: hurt ? UnitState.HURT : UnitState.MOVING,
        }),
        enemy,
      ],
      GamePhase.BATTLE,
      1 / 60,
    );
    const frame = frames.get('p1');
    if (frame?.kind === 'roll' && !frame.cancelFrom) sawRoll = true;
    if (frame?.cancelFrom) sawCancel = true;
    if (hurt && i > 45) {
      assert.ok(!frame || frame.cancelProgress >= 1 || frame.cancelFrom === null || i < 40);
    }
  }
  assert.ok(sawRoll, 'roll should have started');
  assert.ok(sawCancel, 'hurt should cancel into blend-out');
});

test('director: dizzy only after hurt recovery below 25% HP', () => {
  const director = new BattleMotionDirector();
  let state = UnitState.HURT;
  const frames: Array<Map<string, { kind: SpecialKind; started: boolean }>> = [];
  for (let i = 0; i < 120; i++) {
    if (i === 10) state = UnitState.IDLE;
    frames.push(director.update(
      [unit({ id: 'p1', hp: 20, state })],
      GamePhase.BATTLE,
      1 / 60,
    ) as never);
  }
  const starts = frames.flatMap((f) => [...f.values()]).filter((f) => f.started);
  assert.deepEqual(starts.map((f) => f.kind), ['dizzy']);

  const healthy = new BattleMotionDirector();
  let state2 = UnitState.HURT;
  const frames2: Array<Map<string, { kind: SpecialKind; started: boolean }>> = [];
  for (let i = 0; i < 120; i++) {
    if (i === 10) state2 = UnitState.IDLE;
    frames2.push(healthy.update(
      [unit({ id: 'p1', hp: 80, state: state2 })],
      GamePhase.BATTLE,
      1 / 60,
    ) as never);
  }
  assert.equal(frames2.flatMap((f) => [...f.values()]).filter((f) => f.started).length, 0);
});

test('director: wave cleared cheers, level up spins, victory flips then bows', () => {
  const director = new BattleMotionDirector();
  director.onEvent('wave_cleared');
  const cheerFrames = runFrames(director, () => [unit({ id: 'p1' })], 0.2, GamePhase.WAVE_REWARD);
  assert.ok(
    cheerFrames.flatMap((f) => [...f.values()]).some((f) => f.started && f.kind === 'cheer'),
  );

  const director2 = new BattleMotionDirector();
  director2.onEvent('level_up');
  const spinFrames = runFrames(director2, () => [unit({ id: 'p1' })], 0.2, GamePhase.LEVEL_UP_SELECTION);
  assert.ok(
    spinFrames.flatMap((f) => [...f.values()]).some((f) => f.started && f.kind === 'spin'),
  );

  const director3 = new BattleMotionDirector();
  director3.onEvent('battle_victory');
  const victoryFrames = runFrames(director3, () => [unit({ id: 'p1' })], 3.4, GamePhase.VICTORY);
  const kinds = victoryFrames
    .flatMap((f) => [...f.values()])
    .filter((f) => f.started)
    .map((f) => f.kind);
  assert.deepEqual(kinds.slice(0, 2), ['backflip', 'bow']);
});

test('director: at most two specials run at once', () => {
  const director = new BattleMotionDirector();
  const positions = new Map<string, number>();
  let maxConcurrent = 0;
  for (let i = 0; i < 240; i++) {
    const units: UnitSnapshot[] = [];
    for (let n = 0; n < 5; n++) {
      const id = `e${n}`;
      const x = (positions.get(id) ?? n * 2) + 3 / 60;
      positions.set(id, x);
      units.push(unit({
        id, team: Team.ENEMY, x, z: n * 3,
        state: UnitState.MOVING, targetId: 'p1',
      }));
    }
    units.push(unit({ id: 'p1', x: 30, state: UnitState.IDLE }));
    const frames = director.update(units, GamePhase.BATTLE, 1 / 60);
    // A frame at progress 1 is the neutral end pose, not a running special.
    const active = [...frames.values()].filter((f) => !f.cancelFrom && f.progress < 1).length;
    maxConcurrent = Math.max(maxConcurrent, active);
  }
  assert.ok(maxConcurrent <= 2, `concurrent specials: ${maxConcurrent}`);
  assert.ok(maxConcurrent >= 1, 'expected some enemy rolls');
});

test('enemy specials start/end neutral and read differently per archetype', () => {
  const variants: Array<[SpecialKind, EnemyArchetype]> = [
    ['roll', EnemyArchetype.MELEE],
    ['spin', EnemyArchetype.RANGED],
    ['stomp', EnemyArchetype.TANK],
    ['spin', EnemyArchetype.ELITE],
    ['roar', EnemyArchetype.BOSS],
  ];
  for (const [kind, variant] of variants) {
    assertNeutral(sampleSpecial(kind, 0, GEOM, 0, variant), `${kind}/${variant}@0`);
    assertNeutral(sampleSpecial(kind, 1, GEOM, 0, variant), `${kind}/${variant}@1`);
  }
  // Shadowling rolls on the ground; Wisp spins in the air (no pitch);
  // Bramble stomps without rotating; Noble turns upright; King roars.
  assert.ok(Math.abs(sampleSpecial('roll', 1, GEOM, 0, EnemyArchetype.MELEE).pitch - Math.PI * 2) < 1e-6);
  const wisp = sampleSpecial('spin', 0.5, GEOM, 0, EnemyArchetype.RANGED);
  assert.equal(wisp.pitch, 0);
  assert.ok(wisp.lift > 0.3, `wisp spin lift ${wisp.lift}`);
  const noble = sampleSpecial('spin', 0.5, GEOM, 0, EnemyArchetype.ELITE);
  assert.ok(noble.lift < wisp.lift && noble.accessoryFlare > 0.05);
  for (let p = 0; p <= 1; p += 0.05) {
    const stomp = sampleSpecial('stomp', p, GEOM, 0, EnemyArchetype.TANK);
    assert.ok(Math.abs(stomp.pitch) < 0.55 && stomp.yaw === 0, `stomp@${p} rotates`);
    const roar = sampleSpecial('roar', p, GEOM, 0, EnemyArchetype.BOSS);
    assert.ok(Math.abs(roar.pitch) < 0.45 && roar.yaw === 0, `roar@${p} rotates`);
  }
  assert.ok(sampleSpecial('roar', 0.5, GEOM).mouthOpen > 0.8);
  assert.ok(sampleSpecial('stomp', 0.75, GEOM).scaleY < 0.85, 'stomp slam squash');
});

test('director: enemies special by archetype, tank/boss never roll', () => {
  const archetypes = [
    EnemyArchetype.MELEE, EnemyArchetype.RANGED, EnemyArchetype.TANK,
    EnemyArchetype.ELITE, EnemyArchetype.BOSS,
  ];
  const expected: Record<string, SpecialKind> = {
    [EnemyArchetype.MELEE]: 'roll',
    [EnemyArchetype.RANGED]: 'spin',
    [EnemyArchetype.TANK]: 'stomp',
    [EnemyArchetype.ELITE]: 'spin',
    [EnemyArchetype.BOSS]: 'roar',
  };
  for (const archetype of archetypes) {
    const director = new BattleMotionDirector();
    let x = 0;
    const kinds: SpecialKind[] = [];
    for (let i = 0; i < 240; i++) {
      x += 2.6 / 60;
      const frames = director.update(
        [
          unit({
            id: `e-${archetype}`, team: Team.ENEMY, archetype,
            isBoss: archetype === EnemyArchetype.BOSS,
            x, state: UnitState.MOVING, targetId: 'p1', attackRange: 2,
          }),
          unit({ id: 'p1', x: x + 12, state: UnitState.IDLE }),
        ],
        GamePhase.BATTLE,
        1 / 60,
      );
      const frame = frames.get(`e-${archetype}`);
      if (frame?.started) kinds.push(frame.kind);
    }
    assert.ok(kinds.length >= 1, `${archetype}: expected a special`);
    assert.ok(
      kinds.every((k) => k === expected[archetype]),
      `${archetype}: got ${kinds.join(',')}, want ${expected[archetype]}`,
    );
  }
});

test('director: king roars on phase change, idle enemies beat offset', () => {
  const director = new BattleMotionDirector();
  const kinds: SpecialKind[] = [];
  for (let i = 0; i < 180; i++) {
    const frames = director.update(
      [
        unit({
          id: 'king', team: Team.ENEMY, archetype: EnemyArchetype.BOSS,
          isBoss: true, bossPhase: i > 30 ? 1 : 0, state: UnitState.IDLE,
        }),
        unit({ id: 'p1', x: 9, state: UnitState.IDLE }),
      ],
      GamePhase.BOSS_BATTLE,
      1 / 60,
    );
    const frame = frames.get('king');
    if (frame?.started) kinds.push(frame.kind);
  }
  assert.deepEqual(kinds, ['roar']);
});

/* ------------------------------------------------------------------ */
/* Fighting styles: stance + 3-variant combo per character.           */
/* ------------------------------------------------------------------ */


const FIGHT_CHARS = [
  'ignis', 'aqualis', 'terron', 'voltix',
  'zephyra', 'glacius', 'naturia', 'umbra',
] as const;

function fightFrame(partial: Partial<FightFrame>): FightFrame {
  return {
    characterId: 'ignis', comboIndex: 0, variantName: 'ember-punch',
    microKind: null, microProgress: 0, microDir: 1, turnLean: 0,
    hasTarget: true, recoveryProgress: 0,
    muzzle: { side: 0, height: 1.02 },
    ...partial,
  };
}

function poseDistance(
  a: ReturnType<typeof neutralPose>,
  b: ReturnType<typeof neutralPose>,
): number {
  const keys = [
    'pitch', 'tilt', 'lift', 'fwd', 'side', 'scaleX', 'scaleY',
    'lArmX', 'rArmX', 'lArmZ', 'rArmZ', 'lLegX', 'rLegX',
    'lArmLift', 'rArmLift',
  ] as const;
  let d = Math.abs(wrapAngle(a.yaw - b.yaw));
  for (const k of keys) d += Math.abs(a[k] - b[k]);
  return d;
}

test('fighting styles: 8 characters, 3 distinct readable variants each', () => {
  for (const charId of FIGHT_CHARS) {
    const style = FIGHT_STYLES[charId];
    assert.equal(style.variants.length, 3, charId);
    const names = new Set(style.variants.map((x) => x.name));
    assert.equal(names.size, 3, `${charId} variant names`);
    const strikes = style.variants.map((_, combo) => samplePlayerFightPose(
      unit({ definitionId: charId, state: UnitState.ATTACKING, stateTimer: 0.04 }),
      fightFrame({ characterId: charId, comboIndex: combo }),
      2.0,
    ));
    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        assert.ok(
          poseDistance(strikes[i], strikes[j]) > 0.9,
          `${charId} strike ${i} vs ${j} too similar: ${poseDistance(strikes[i], strikes[j])}`,
        );
      }
      // Readable at phone size, never covering enemy/telegraph.
      assert.ok(Math.abs(strikes[i].fwd) <= 0.32, `${charId} fwd ${strikes[i].fwd}`);
      assert.ok(Math.abs(strikes[i].side) <= 0.2, `${charId} side ${strikes[i].side}`);
      assert.ok(strikes[i].lift <= 0.55 && strikes[i].lift >= -0.06, `${charId} lift ${strikes[i].lift}`);
      // Windup anticipation differs from the strike it leads into.
      const windup = samplePlayerFightPose(
        unit({ definitionId: charId, state: UnitState.WINDUP, windupProgress: 1 }),
        fightFrame({ characterId: charId, comboIndex: i }),
        2.0,
      );
      assert.ok(poseDistance(windup, strikes[i]) > 0.7, `${charId} windup ${i} ~= strike`);
    }
    // Muzzle follows the striking paw: heights/sides vary per variant.
    const muzzles = style.variants.map((x) => `${x.muzzle.side}/${x.muzzle.height}`);
    assert.ok(new Set(muzzles).size >= 2, `${charId} muzzle variety`);
    // Recovery ends back at the stance (exact neutral-ish end pose).
    const recovered = samplePlayerFightPose(
      unit({ definitionId: charId, state: UnitState.RECOVERY, stateTimer: 0 }),
      fightFrame({ characterId: charId, comboIndex: 0, recoveryProgress: 1 }),
      2.0,
    );
    const stance = sampleFightStance(style, 2.0, true);
    assert.ok(poseDistance(recovered, stance) < 0.05, `${charId} recovery end drift`);
  }
});

test('fighting styles: stances, locomotion and hurt recoil differ per character', () => {
  const stances = FIGHT_CHARS.map((c) => sampleFightStance(fightStyleFor(c), 1.7, true));
  const moves = FIGHT_CHARS.map((c) => samplePlayerFightPose(
    unit({ definitionId: c, state: UnitState.MOVING, walkDistance: 3.1 }),
    fightFrame({ characterId: c }),
    1.7,
  ));
  const hurts = FIGHT_CHARS.map((c) => samplePlayerFightPose(
    unit({ definitionId: c, state: UnitState.HURT }),
    fightFrame({ characterId: c }),
    1.7,
  ));
  for (const [label, poses] of [['stance', stances], ['move', moves], ['hurt', hurts]] as const) {
    let distinctPairs = 0;
    let pairs = 0;
    for (let i = 0; i < poses.length; i++) {
      for (let j = i + 1; j < poses.length; j++) {
        pairs += 1;
        if (poseDistance(poses[i], poses[j]) > 0.35) distinctPairs += 1;
      }
    }
    assert.ok(distinctPairs >= pairs - 3, `${label}: only ${distinctPairs}/${pairs} distinct`);
  }
});

test('glacius statue stance + naturia dance/bloom read from behind', () => {
  // HP390 ordinary-battle probe (v20): forward paws hid inside the round
  // body when facing away, so both stances must break the silhouette.
  const glacius = sampleFightStance(fightStyleFor('glacius'), 1.7, true);
  assert.ok(glacius.rArmZ > 1.3, `glacius pointing paw out: ${glacius.rArmZ}`);
  assert.ok(glacius.rArmLift > 0.15, 'glacius pointing paw lifted');
  assert.ok(Math.abs(glacius.lArmZ) < glacius.rArmZ - 0.6, 'glacius guard asymmetric');
  assert.ok(fightStyleFor('glacius').bounce < 0.01, 'glacius statue stillness');
  assert.ok(fightStyleFor('glacius').tiltAmp < 0.03, 'glacius statue tilt');

  const naturiaA = sampleFightStance(fightStyleFor('naturia'), 0.4, true);
  const naturiaB = sampleFightStance(fightStyleFor('naturia'), 1.1, true);
  assert.ok(Math.abs(naturiaA.lArmZ) > 0.95 && naturiaA.rArmZ > 0.95, 'naturia arms wide');
  assert.ok(
    Math.abs(naturiaA.side - naturiaB.side) > 0.03 ||
    Math.abs(naturiaA.tilt - naturiaB.tilt) > 0.08,
    'naturia stance sways side to side',
  );

  const strike = (charId: string, combo: number) => samplePlayerFightPose(
    unit({ definitionId: charId, state: UnitState.ATTACKING, stateTimer: 0.04 }),
    fightFrame({ characterId: charId, comboIndex: combo }),
    2.0,
  );
  // Glacius: every combo breaks the back silhouette sideways/up.
  for (let combo = 0; combo < 3; combo++) {
    const s = strike('glacius', combo);
    assert.ok(
      Math.max(Math.abs(s.lArmZ), s.rArmZ) > 1.05,
      `glacius combo ${combo} paw out: ${s.lArmZ}/${s.rArmZ}`,
    );
  }
  assert.ok(strike('glacius', 2).lArmZ < -1.8 && strike('glacius', 2).rArmZ > 1.8,
    'glacius needle fan both paws up-out');
  // Naturia combo 3 bloom: both paws up-out, wider than combo 1/2.
  const bloom = strike('naturia', 2);
  assert.ok(bloom.lArmZ < -1.9 && bloom.rArmZ > 1.9, 'naturia bloom both paws open');
  assert.ok(bloom.lArmLift > 0.4 && bloom.rArmLift > 0.4, 'naturia bloom paws lifted');
  assert.ok(
    Math.abs(bloom.lArmZ) > Math.abs(strike('naturia', 0).lArmZ) &&
    bloom.rArmZ > strike('naturia', 1).rArmZ,
    'naturia bloom wider than combo 1/2',
  );
  assert.ok(strike('naturia', 1).rArmZ > 1.6, 'naturia seed lob one paw up-out');
});

function runAttackCycle(
  director: FightStyleDirector,
  charId: string,
  secondsBetween = 0.4,
): number {
  // windup -> attacking -> recovery -> idle; returns combo used.
  const seq: Array<Partial<UnitSnapshot>> = [
    { state: UnitState.WINDUP, windupProgress: 0.5 },
    { state: UnitState.ATTACKING, stateTimer: 0.04 },
    { state: UnitState.RECOVERY, stateTimer: 0.16 },
    { state: UnitState.RECOVERY, stateTimer: 0.02 },
    { state: UnitState.IDLE },
  ];
  let combo = -1;
  for (const step of seq) {
    const frames = director.update(
      [unit({ id: 'p1', definitionId: charId, targetId: 'e1', ...step })],
      GamePhase.BATTLE,
      1 / 60,
    );
    combo = frames.get('p1')?.comboIndex ?? combo;
  }
  const idleSteps = Math.round(secondsBetween * 60);
  for (let i = 0; i < idleSteps; i++) {
    director.update(
      [unit({ id: 'p1', definitionId: charId, targetId: 'e1', state: UnitState.IDLE })],
      GamePhase.BATTLE,
      1 / 60,
    );
  }
  return combo;
}

test('combo cycles 0-1-2-0 across consecutive attacks', () => {
  const director = new FightStyleDirector();
  const used = [
    runAttackCycle(director, 'ignis'),
    runAttackCycle(director, 'ignis'),
    runAttackCycle(director, 'ignis'),
    runAttackCycle(director, 'ignis'),
  ];
  // Frame after recovery shows the *next* combo; sequence still cycles.
  assert.deepEqual(used, [1, 2, 0, 1]);
  const names = new Set(
    [0, 1, 2].map((combo) => FIGHT_STYLES.ignis.variants[combo].name),
  );
  assert.equal(names.size, 3);
});

test('combo resets after hurt, ultimate cast, and a long pause', () => {
  const hurt = new FightStyleDirector();
  runAttackCycle(hurt, 'voltix');
  runAttackCycle(hurt, 'voltix');
  hurt.update(
    [unit({ id: 'p1', definitionId: 'voltix', state: UnitState.HURT })],
    GamePhase.BATTLE, 1 / 60,
  );
  const afterHurt = hurt.update(
    [unit({ id: 'p1', definitionId: 'voltix', state: UnitState.WINDUP, targetId: 'e1' })],
    GamePhase.BATTLE, 1 / 60,
  );
  assert.equal(afterHurt.get('p1')?.comboIndex, 0);

  const cast = new FightStyleDirector();
  runAttackCycle(cast, 'umbra');
  cast.update(
    [unit({ id: 'p1', definitionId: 'umbra', isCastingSkill: true, skillProgress: 0.2 })],
    GamePhase.BATTLE, 1 / 60,
  );
  const afterCast = cast.update(
    [unit({ id: 'p1', definitionId: 'umbra', state: UnitState.WINDUP, targetId: 'e1' })],
    GamePhase.BATTLE, 1 / 60,
  );
  assert.equal(afterCast.get('p1')?.comboIndex, 0);

  const pause = new FightStyleDirector();
  runAttackCycle(pause, 'zephyra', 3.2); // idle past the combo window
  const afterPause = pause.update(
    [unit({ id: 'p1', definitionId: 'zephyra', state: UnitState.WINDUP, targetId: 'e1' })],
    GamePhase.BATTLE, 1 / 60,
  );
  assert.equal(afterPause.get('p1')?.comboIndex, 0);

  const wave = new FightStyleDirector();
  runAttackCycle(wave, 'terron');
  wave.onEvent('wave_started');
  const afterWave = wave.update(
    [unit({ id: 'p1', definitionId: 'terron', state: UnitState.WINDUP, targetId: 'e1' })],
    GamePhase.BATTLE, 1 / 60,
  );
  assert.equal(afterWave.get('p1')?.comboIndex, 0);
});

test('micro-moves rotate, stay small, end neutral, yield to specials', () => {
  for (const kind of ['sidestep', 'crouch', 'shimmy', 'pawshake'] as const) {
    assertNeutral(sampleFightMicro(kind, 0, 1, 1), `${kind}@0`);
    assertNeutral(sampleFightMicro(kind, 1, 1, 1), `${kind}@1`);
    const mid = sampleFightMicro(kind, 0.5, 1, 1.15);
    assert.ok(Math.abs(mid.side) <= 0.16, `${kind} side ${mid.side}`);
    assert.ok(mid.lift <= 0.16, `${kind} lift ${mid.lift}`);
  }
  const director = new FightStyleDirector();
  const kinds: string[] = [];
  for (let i = 0; i < 60 * 12; i++) {
    const frames = director.update(
      [unit({ id: 'p1', definitionId: 'aqualis', state: UnitState.IDLE, targetId: 'e1' })],
      GamePhase.BATTLE,
      1 / 60,
    );
    const frame = frames.get('p1');
    if (frame?.microKind && frame.microProgress === 0) kinds.push(frame.microKind);
    assert.ok(Math.abs(frame?.turnLean ?? 0) <= 0.2, 'turn lean bounded');
  }
  assert.ok(kinds.length >= 3, `micro starts: ${kinds.join(',')}`);
  assert.ok(new Set(kinds).size >= 3, `micro variety: ${kinds.join(',')}`);
  for (let i = 1; i < kinds.length; i++) {
    assert.notEqual(kinds[i], kinds[i - 1], 'micro never repeats back-to-back');
  }

  // A running battle special suppresses micro starts entirely.
  const suppressed = new FightStyleDirector();
  let started = 0;
  for (let i = 0; i < 60 * 6; i++) {
    const frames = suppressed.update(
      [unit({ id: 'p1', definitionId: 'ignis', state: UnitState.MOVING, targetId: 'e1' })],
      GamePhase.BATTLE,
      1 / 60,
      new Set(['p1']),
    );
    if (frames.get('p1')?.microKind) started += 1;
  }
  assert.equal(started, 0);
});
