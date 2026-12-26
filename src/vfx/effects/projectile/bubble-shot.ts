import { defineEffect, ease, fall, keys, lerp, ramp, TAU } from '../../core/index.ts';
import type { Fx, Role } from '../../core/index.ts';
import { ring } from '../../shapes/basic.ts';
import { wobbleBubble } from '../../shapes/bubble-shot.ts';
import { solidRing } from '../../shapes/solid.ts';

type Params = 'size' | 'speed' | 'wobble' | 'range' | 'trail' | 'droplets' | 'mist' | 'popSpread';

const DURATION = 1.35;

/** Shared builder for full and reduced-motion versions. */
function make(fx: Fx<Params>, calm: boolean): void {
  const size = fx.p.size * Math.sqrt(fx.intensity);
  const range = fx.p.range;
  const wobble = fx.p.wobble * (calm ? 0.25 : 1);
  const spread = fx.p.popSpread;
  const flat = fx.look.solid > 0;
  const pix = fx.look.theme.pixel > 0;

  // Target handling: with a game target it drifts from origin to target; in previews it drifts across the centre.
  const goal = (): readonly [number, number] => fx.target ?? [range * 0.5, 0];
  const startX = fx.target ? 0 : -range * 0.5;
  const targetPoint = goal();
  const dist = Math.max(0.4, Math.hypot(targetPoint[0] - startX, targetPoint[1]));
  // Gentle flight time driven by speed, capped so the pop always finishes cleanly inside DURATION.
  const flight = Math.min(0.92, Math.max(0.32, dist / fx.p.speed));

  // Self-moving float along +x with a gentle non-negative vertical bob (y >= 0 so floors never clip the flight).
  const bobAmp = Math.min(0.42, 0.22 * wobble);
  fx.motion((age) => {
    const k = Math.min(1, age / flight);
    const move = 0.22 * ease.inOut(k) + 0.78 * k;
    const bob = 0.5 * (1 - Math.cos(k * TAU * 1.5)) * bobAmp * Math.sin(k * Math.PI);
    const g = goal();
    return [lerp(startX, g[0], move), lerp(0, g[1], move) + bob];
  });

  const bubbleSeed = fx.rand.next();
  const quadR = size * 1.44;
  const baseRadiusUv = 0.7;

  // 1. The main clear round wobbling bubble: inflates softly on launch, wobbles & squashes in flight, swells and snaps on pop.
  const popSnap = 0.04;
  const bubbleDur = flight + popSnap;
  const launchFrac = Math.min(0.18, 0.09 / bubbleDur);
  const snapStart = flight / bubbleDur;
  const bubbleRadius = (u: number): number => {
    if (u < launchFrac) return baseRadiusUv * (0.3 + 0.7 * ease.outBack(u / launchFrac));
    if (u < snapStart) return baseRadiusUv;
    const pu = (u - snapStart) / Math.max(0.01, 1 - snapStart);
    if (flat) return pu < 0.5 ? baseRadiusUv * (1 + 0.14 * pu) : 0;
    return baseRadiusUv * (1 + 0.18 * ease.out(pu));
  };
  const bubbleAlpha = flat
    ? 1
    : (u: number): number => (u < snapStart ? 1 : Math.max(0, 1 - (u - snapStart) / Math.max(0.01, 1 - snapStart)));

  const smallBoost = Math.max(0, 0.62 - size);
  fx.shape(wobbleBubble, {
    name: 'bubble',
    dur: bubbleDur,
    size: quadR,
    color: 'primary',
    color2: 'core',
    color3: 'secondary',
    alpha: bubbleAlpha,
    glow: flat ? 0 : 0.82,
    p: {
      radius: bubbleRadius,
      // v33: thicker rim so the bubble outline reads on the cream clay floor.
      rim: flat ? Math.min(0.24, 0.16 + smallBoost * 0.22) : Math.min(0.2, 0.152 + smallBoost * 0.12),
      wobble,
      freq: calm ? 1 : Math.max(2, Math.round(flight * 3.5)),
      // v33: stronger interior film opacity (was 0.34, sank into cream).
      tint: 0.62,
      solid: flat ? 1 : 0,
      seed: bubbleSeed,
    },
  });

  // 2. Two or three tiny bubbles trailing behind the main bubble in world space, drifting gently upward.
  if (fx.p.trail >= 1) {
    const emitDur = Math.max(0.08, flight - 0.09);
    const trailRate = (fx.p.trail / Math.max(0.25, emitDur)) * fx.intensity;
    const trailShrink = pix ? keys([0, 0.75], [0.18, 1], [0.76, 0.85], [1, 0]) : keys([0, 0.45], [0.18, 1], [0.74, 0.9], [1, 0]);

    // Tiny hollow bubble outlines.
    fx.sprites({
      name: 'trailBubbles',
      sprite: 'ring',
      at: 0.03,
      dur: emitDur,
      rate: trailRate,
      life: [0.3, 0.44],
      from: { shape: 'disc', r: size * 0.42, at: [-size * 0.72, 0] },
      dir: Math.PI,
      spread: 0.9,
      speed: [0.22, 0.75],
      drag: 2.2,
      gravity: -1.1,
      wobble: { amp: 0.07 * Math.max(0.3, wobble), freq: 3.4 },
      size: [Math.max(0.14, size * 0.3), Math.max(0.19, size * 0.46)],
      sizeOver: trailShrink,
      alphaOver: flat ? undefined : fall(0.55),
      color: ['primary', 'accent'] as readonly Role[],
      glow: flat ? 0 : 0.95,
      world: true,
    });
    // Tiny specular bubble glints inside the trail (also ensures Styling.shapes.mote reaches trailBubbles).
    fx.sprites({
      name: 'trailBubbles',
      sprite: 'mote',
      at: 0.03,
      dur: emitDur,
      rate: trailRate * 0.75,
      life: [0.26, 0.38],
      from: { shape: 'disc', r: size * 0.38, at: [-size * 0.62, size * 0.08] },
      dir: Math.PI,
      spread: 0.85,
      speed: [0.2, 0.65],
      drag: 2.2,
      gravity: -1.1,
      size: [0.055, 0.085],
      sizeOver: trailShrink,
      alphaOver: flat ? undefined : fall(0.5),
      color: ['primary', 'secondary', 'core'] as readonly Role[],
      glow: flat ? 0 : 0.95,
      world: true,
    });
  }

  // 3. Pop rim snap: on arrival, the bubble's rim snaps outward into a crisp ring that breaks away.
  const pop = { at: flight };
  const popRadius = size * (1.6 + 0.62 * spread);
  if (flat) {
    fx.shape(solidRing, {
      ...pop,
      name: 'popRing',
      dur: 0.24,
      size: popRadius,
      color: 'accent',
      color2: 'core',
      glow: 0,
      p: {
        radius: ramp(0.45, 0.92, ease.outCubic),
        width: ramp(0.24, 0),
      },
    });
  } else {
    fx.shape(ring, {
      ...pop,
      name: 'popRing',
      dur: 0.24,
      size: popRadius,
      // v33: pop ring stays opaque longer and thicker on the cream floor,
      // in deep primary/secondary (accent/core washed out to pale lavender).
      color: 'primary',
      color2: 'secondary',
      alpha: fall(0.55, ease.out),
      glow: 0.95,
      p: {
        radius: ramp(0.45, 0.92, ease.outCubic),
        width: ramp(0.3, 0.04, ease.out),
        bloom: 0.9,
      },
    });
  }

  // 4. Ring of droplets snapping outward from the bubble's rim and arcing downward under real gravity.
  const dropCount = Math.round(fx.p.droplets * fx.intensity);
  const streakCount = Math.ceil(dropCount * 0.55);
  const beadCount = Math.max(2, Math.floor(dropCount * 0.45));
  const dropSpeed = (3.8 + 2.8 * spread) * (calm ? 0.62 : 1);
  const dropShrink = pix ? keys([0, 0.95], [0.68, 0.9], [1, 0]) : fall(0.38);

  fx.sprites({
    ...pop,
    name: 'droplets',
    sprite: 'spark',
    count: streakCount,
    life: [0.22, 0.36],
    from: { shape: 'ring', r: size * 1.02 },
    spread: 0.2,
    speed: [dropSpeed * 0.65, dropSpeed],
    drag: 2.3,
    gravity: calm ? 5 : 9.2,
    size: [0.09, 0.14],
    aspect: pix ? [1.25, 1.85] : [1.8, 3.0],
    rot: 'velocity',
    sizeOver: dropShrink,
    alphaOver: pix ? undefined : fall(0.5),
    color: ['primary', 'accent'] as readonly Role[],
    glow: flat ? 0 : 0.95,
  });

  fx.sprites({
    ...pop,
    name: 'droplets',
    sprite: 'mote',
    count: beadCount,
    life: [0.24, 0.38],
    from: { shape: 'ring', r: size * 0.98 },
    spread: 0.28,
    speed: [dropSpeed * 0.52, dropSpeed * 0.88],
    drag: 2.2,
    gravity: calm ? 5.5 : 10.0,
    size: [0.095, 0.145],
    sizeOver: dropShrink,
    alphaOver: pix ? undefined : fall(0.52),
    color: ['primary', 'secondary', 'accent'] as readonly Role[],
    glow: flat ? 0 : 0.82,
  });

  // 5. A delicate splash of mist blooming outward along the popped rim and drifting upward.
  if (fx.p.mist >= 1) {
    const mistScale = Math.max(0.7, size / 0.62) / (flat ? fx.look.chunk : Math.sqrt(fx.look.chunk));
    const mistCount = Math.round(fx.p.mist * fx.intensity);
    fx.sprites({
      ...pop,
      name: 'mist',
      sprite: 'puff',
      at: flight + 0.01,
      count: mistCount,
      emit: 0.035,
      life: [0.22, 0.36],
      from: { shape: 'ring', r: size * 0.72 },
      spread: 0.65,
      speed: [1.1 * spread, 2.4 * spread],
      drag: 3.6,
      gravity: -1.6,
      size: flat ? [0.16 * mistScale, 0.24 * mistScale] : [0.28 * mistScale, 0.44 * mistScale],
      sizeOver: flat ? keys([0, 0.65], [0.25, 1], [0.68, 0.65], [1, 0]) : ramp(0.55, 1.25, ease.outCubic),
      rot: [0, TAU],
      alpha: flat ? 1 : 0.62,
      alphaOver: flat ? undefined : keys([0, 0.3], [0.2, 1], [1, 0]),
      color: ['primary', 'secondary', 'accent'] as readonly Role[],
      glow: flat ? 0 : 0.42,
    });
  }

  // 6. Soft light drifting with the bubble and giving a quick gentle flash on pop.
  const litDur = flight + 0.26;
  fx.light({
    name: 'light',
    dur: litDur,
    color: 'accent',
    intensity: keys([0, 0.45], [flight / litDur, 0.75], [Math.min(0.95, (flight + 0.03) / litDur), 1.4], [1, 0]),
    radius: Math.max(2.4, size * 4.8),
  });

  // Gentle airy launch puff and crisp bubble pop audio + light pop feel.
  fx.feel({ at: flight, shake: calm ? 0 : 0.06, zoom: calm ? 0 : 0.01 });
  fx.sound('whoosh', { at: 0, volume: 0.35, pitch: 1.45 });
  fx.sound('pop', { at: flight, volume: 0.82, pitch: 1.15 });
  fx.sound('sparkle', { at: flight + 0.02, volume: 0.32, pitch: 1.35 });
  fx.signal('hit', flight);
}

export default defineEffect({
  id: 'projectile.bubble-shot',
  title: 'Bubble shot',
  category: 'projectile',
  kind: 'bubbles',
  objects: [],
  use: 'A slow, wobbly bubble floats toward a target and pops into droplets and mist on arrival. Give it a start and optional target.',
  find: {
    en: ['bubble shot', 'bubble projectile', 'water bubble', 'soap bubble', 'floating orb', 'bubble spell', 'water shot', 'pop bubble'],
    zh: ['泡泡弹', '水泡弹', '泡泡射击', '气泡飞弹', '水泡魔法', '泡泡破裂'],
  },
  events: ['projectile.fire', 'spell.cast'],
  timing: 'once',
  duration: DURATION,
  extent: 2.9,
  // At range 5.4, size 0.96 and popSpread 1.8 the pop droplets reach about 5.7 units.
  extentMax: 6.4,
  elemental: true,
  params: {
    size: { default: 0.62, min: 0.28, max: 0.96, about: 'Radius of the floating bubble in units.' },
    speed: { default: 3.8, min: 2.8, max: 7.0, about: 'Drift speed along the flight path in units per second; slower floats gently, faster pops sooner.' },
    wobble: { default: 1, min: 0, max: 1.6, about: 'How strongly the bubble outline wobbles, squashes and bobs in flight; 0 holds a steady round sphere.' },
    range: { default: 3.1, min: 1.8, max: 5.4, about: 'Distance drifted along +x when no target is given, in units.' },
    trail: { default: 4, min: 0, max: 12, about: 'Number of tiny bubbles trailing behind the main bubble during flight; 0 for none.' },
    droplets: { default: 18, min: 4, max: 36, about: 'Number of droplets the rim snaps into when the bubble pops.' },
    mist: { default: 7, min: 0, max: 18, about: 'Number of soft mist puffs released in the splash when the bubble pops; 0 for none.' },
    popSpread: { default: 1, min: 0.5, max: 1.8, about: 'How wide and fast the pop ring, droplets and mist splash outward.' },
  },
  variants: {
    soap: {
      about: 'An iridescent soap bubble: large, slow and extra wobbly with pastel cyan-violet-pink sheen.',
      colors: ['#7cf7ff', '#a87dff', '#ff82e6'],
      params: { size: 0.78, speed: 3.0, wobble: 1.5, trail: 7, mist: 5 },
    },
    acid: {
      about: 'A caustic acid bubble: toxic green orb trailing droplets that bursts into a wide corrosive splash.',
      colors: ['#8dff3a', '#2b7a1f', '#eaff80'],
      params: { droplets: 30, popSpread: 1.5, mist: 14, wobble: 1.3 },
    },
    tiny: {
      about: 'A quick tiny bubble pellet: small, brisk and steady with minimal trail and a crisp little pop.',
      colors: ['#00c8e8', '#1b499e', '#ff5e8a'],
      params: { size: 0.38, speed: 5.2, range: 3.4, wobble: 0.35, trail: 3, droplets: 12, mist: 3 },
    },
    frost: {
      about: 'A chilled ice bubble: crisp icy blue sphere with almost no wobble that snaps into sharp droplets without mist.',
      colors: ['#b5f0ff', '#3a78c9', '#ffffff'],
      params: { wobble: 0.15, droplets: 26, mist: 0 },
      parts: { mist: { off: true } },
    },
    giant: {
      about: 'A huge dreamy bubble: oversized wobbling sphere floating lazily with many trailing bubbles and a big splash.',
      params: { size: 0.92, speed: 2.9, wobble: 1.35, trail: 10, droplets: 32, mist: 14, popSpread: 1.4 },
    },
  },
  build(fx) {
    make(fx, false);
  },
  reduced(fx) {
    make(fx, true);
  },
});
