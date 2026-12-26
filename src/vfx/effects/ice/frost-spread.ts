import { bump, defineEffect, ease, fade, keys, TAU } from '../../core/index.ts';
import type { Fx, Role } from '../../core/index.ts';
import { frostWeb } from '../../shapes/frost-spread.ts';

type Params = 'radius' | 'branches' | 'twigs' | 'sheen' | 'crystals' | 'crystalSize' | 'mist' | 'spreadTime';

const UP = Math.PI / 2;
const DURATION = 2.5;
const MELT_END = 2.34;

/** Both versions share one builder; `calm` is the reduced-motion one: steady creep without crackle flash or shake. */
function make(fx: Fx<Params>, calm: boolean): void {
  const R = fx.p.radius;
  const n = fx.intensity;
  const k = Math.sqrt(fx.intensity);
  const spreadTime = fx.p.spreadTime;
  const meltStart = Math.max(spreadTime + 0.35, 1.45);
  const soft = fx.look.edge > 0.2;
  const flat = fx.look.solid > 0;
  const chunk = fx.look.chunk;
  const phase = fx.rand.next();
  // Leave a small margin around the jagged frost perimeter (reaches ~0.92 in uv) so soft halos never clip the quad.
  const quad = R / 0.9;
  const branches = Math.round(fx.p.branches);

  const spreadCurve = (u: number): number => {
    const t = u * MELT_END;
    if (t >= spreadTime) return 1;
    const x = t / Math.max(0.05, spreadTime);
    return 0.35 * x + 0.65 * ease.out(x);
  };
  const meltCurve = (u: number): number => {
    const t = u * MELT_END;
    if (t <= meltStart) return 0;
    const x = Math.min(1, (t - meltStart) / Math.max(0.15, MELT_END - meltStart));
    return 0.45 * x + 0.55 * ease.inOut(x);
  };
  const crackleCurve = (u: number): number => {
    if (calm) return 0;
    const t = u * MELT_END;
    if (t >= spreadTime + 0.12) return 0;
    return t < spreadTime ? 0.55 + 0.45 * Math.sin((t / Math.max(0.05, spreadTime)) * Math.PI) : 1 - (t - spreadTime) / 0.12;
  };
  // Drop the quad to zero size once the melt finishes so flat themes never keep a stray quad on the final frame.
  const webSize = (u: number): number => (u >= 0.99 ? 0 : quad);

  // ---- 1. Pale frost sheen filling in behind the spreading lines, holding, then melting from the edges inward.
  fx.shape(frostWeb, {
    name: 'sheen',
    space: 'ground',
    at: 0,
    dur: MELT_END,
    size: webSize,
    color: fx.recoloured('sheen') ? 'secondary' : 'primary',
    color2: fx.recoloured('sheen') ? 'primary' : 'core',
    color3: 'secondary',
    glow: soft ? 0.38 : 0,
    alpha: 1,
    p: {
      mode: 0,
      spread: spreadCurve,
      melt: meltCurve,
      branches,
      twigs: fx.p.twigs,
      weight: fx.p.sheen,
      phase,
      solid: flat ? 1 : 0,
      crackle: 0,
    },
  });

  // ---- 2. Crackling pattern of thin branching window-frost ice lines creeping outward over the floor.
  fx.shape(frostWeb, {
    name: 'veins',
    space: 'ground',
    at: 0,
    dur: MELT_END,
    size: webSize,
    color: 'primary',
    color2: fx.recoloured('veins') ? 'accent' : 'core',
    color3: 'secondary',
    glow: soft ? 0.88 : 0.12,
    alpha: 1,
    p: {
      mode: 1,
      spread: spreadCurve,
      melt: meltCurve,
      branches,
      twigs: fx.p.twigs,
      weight: Math.sqrt(chunk),
      phase,
      solid: flat ? 1 : 0,
      crackle: crackleCurve,
    },
  });

  // ---- 3. Small angular ice crystals standing up from the frosted floor surface.
  // Tapered facets rooted in the same ground plane as their veins. Only loose mist and motes drift.
  if (fx.p.crystals > 0) {
    const count = Math.max(1, Math.round(fx.p.crystals * n));
    const scale = fx.p.crystalSize * Math.sqrt(R * chunk / 3);
    const facet: readonly Role[] = fx.recoloured('crystals') ? ['secondary', 'primary', 'accent'] : ['primary', 'core', 'accent'];
    for (let i = 0; i < count; i += 1) {
      const ang = fx.rand.angle();
      const r = Math.sqrt(fx.rand.next()) * R * 0.64;
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      const lean = fx.rand.range(-0.28, 0.28);
      const h = scale * fx.rand.range(0.26, 0.52);
      const w = scale * fx.rand.range(0.105, 0.18);
      const dist = r / (0.77 * R);
      const born = 0.06 + spreadTime * dist * 0.9;
      const gone = meltStart + (MELT_END - meltStart) * (1 - dist * 0.91);
      const dur = gone - born;
      const growth = (u: number): number => {
        const rise = Math.min(1, u * dur / 0.15);
        const melt = Math.max(0, 1 - (1 - u) * dur / 0.3);
        return (calm ? ease.out(rise) : ease.outBack(rise)) * (1 - ease.in(melt));
      };
      fx.ribbon({
        name: 'crystals', space: 'ground', at: born, dur, segments: 4,
        path: (s, u) => {
          const height = h * s * growth(u);
          return [x + height * lean, y + height];
        },
        width: (u) => w * growth(u), taper: keys([0, 0.45], [0.25, 1], [0.75, 0.52], [1, 0]),
        color: facet, alpha: (u) => u >= 1 || u <= 0 ? 0 : 1, glow: soft ? 0.85 : 0.14,
      });
    }
  }

  // ---- 4. Light cold mist and frosty motes hanging low over the frozen ground.
  if (fx.p.mist > 0) {
    const mistCount = fx.p.mist;
    // Soft themes get delicate translucent ground mist wisps drifting gently upward off the already-frozen ice.
    if (soft) {
      fx.sprites({
        name: 'mist',
        space: 'ground',
        at: 0.26,
        sprite: 'puff',
        count: mistCount * 0.5 * n,
        emit: 0.85,
        life: [0.78, 1.2],
        from: { shape: 'disc', r: R * 0.66 },
        dir: UP,
        spread: 1.4,
        speed: [0.14, 0.38],
        gravity: -0.45,
        drag: 1.3,
        size: [0.5 * Math.sqrt(R / 3), 0.85 * Math.sqrt(R / 3)],
        sizeOver: keys([0, 0.35], [0.28, 1], [0.8, 1.18], [1, 0.15]),
        rot: [0, TAU],
        spin: [-0.35, 0.35],
        wobble: { amp: 0.11, freq: 1.1 },
        color: ['core', 'primary', 'secondary'],
        alpha: 0.32,
        alphaOver: fade(0.2, 0.45),
        glow: 0.55,
      });
    }
    // Fine cold frost motes rising gently off the frozen ground in every theme.
    fx.sprites({
      name: 'mist',
      space: 'ground',
      at: 0.24,
      sprite: 'mote',
      count: mistCount * n,
      emit: 0.88,
      life: [0.72, 1.18],
      from: { shape: 'disc', r: R * 0.7 },
      dir: UP,
      spread: 1.2,
      speed: [0.2, 0.55],
      gravity: -0.6,
      drag: 1.15,
      size: [0.075 * Math.sqrt(R / 3), 0.13 * Math.sqrt(R / 3)],
      sizeOver: keys([0, 0.25], [0.18, 1], [0.78, 0.85], [1, 0]),
      alphaOver: fade(0.14, 0.4),
      wobble: { amp: 0.09, freq: 1.6 },
      color: ['core', 'primary', 'secondary'],
      glow: soft ? 1 : 0.3,
    });
  }

  // ---- 5. Crisp crackling glints popping along the spreading frost front and sparkling across the ice.
  fx.sprites({
    name: 'glints',
    space: 'ground',
    at: 0.04,
    sprite: 'flare',
    count: Math.round(10 + branches * 1.4) * k,
    emit: spreadTime * 1.05,
    life: [0.18, 0.38],
    from: { shape: 'disc', r: R * 0.86 },
    speed: [0.08, 0.32],
    gravity: -0.25,
    drag: 2.5,
    size: [0.08 * Math.sqrt(R / 3), 0.15 * Math.sqrt(R / 3)],
    sizeOver: bump(0.28),
    alphaOver: fade(0.1, 0.45),
    spin: calm ? 0 : [-2.5, 2.5],
    color: ['core', 'primary', 'accent'],
    glow: soft ? 1 : 0.35,
  });

  // ---- 6. Cold ground light, subtle feel and crackling ice sound.
  fx.light({
    name: 'light',
    at: 0,
    dur: MELT_END,
    color: 'primary',
    intensity: (u) => {
      const s = spreadCurve(u);
      const m = meltCurve(u);
      return (0.35 + 0.95 * s) * (1 - m);
    },
    radius: R * 1.7 + 1,
  });
  if (!calm) fx.feel({ at: 0.02, shake: 0.06 });
  fx.sound('charge', { at: 0, pitch: 1.55, volume: 0.42 });
  fx.sound('sparkle', { at: 0.06, pitch: 1.65, volume: 0.52 });
  fx.sound('sparkle', { at: Math.min(1.2, spreadTime * 0.65), pitch: 1.4, volume: 0.38 });
  fx.sound('whoosh', { at: meltStart + 0.1, pitch: 1.35, volume: 0.25 });
}

export default defineEffect({
  id: 'ice.frost-spread',
  title: 'Frost spread',
  category: 'ice',
  use: 'Frost creeps outward across the floor from a cold spell or chill source, holds, then melts back from the edges inward. Place it on the ground.',
  find: {
    en: ['frost spread', 'ice spread', 'creeping frost', 'ground frost', 'frozen floor', 'rime', 'ice patch', 'frost spell'],
    zh: ['冰霜蔓延', '寒霜扩散', '地面结冰', '冰纹', '霜冻地面', '寒冰法术'],
  },
  events: ['spell.cast'],
  timing: 'once',
  duration: DURATION,
  extent: 3.4,
  // At radius 5 with crystalSize 2 and mist rising gently at the rim, reaches ~5.9 units.
  extentMax: 6.1,
  elemental: true,
  params: {
    radius: { default: 3, min: 1.2, max: 5, about: 'Outer radius the frost creeps out to on the ground, in units; 3 is a broad frozen patch.' },
    branches: { default: 8, min: 4, max: 14, about: 'Density of main radial ice veins creeping out from the centre; rounded to a whole number.' },
    twigs: { default: 1, min: 0.3, max: 2, about: 'Density of the fern-like side frost branches sprouting off each main vein.' },
    sheen: { default: 1, min: 0.2, max: 1.8, about: 'Strength of the pale frosted ice sheen filling in behind the spreading lines.' },
    crystals: { default: 14, min: 0, max: 32, about: 'Number of small ice crystals standing up from the frozen surface, 0 for none.' },
    crystalSize: { default: 1, min: 0.5, max: 2, about: 'Height and thickness of the upright ice crystals standing on the frost.' },
    mist: { default: 18, min: 0, max: 40, about: 'Amount of light cold mist and rising frost motes hanging low over the floor, 0 for none.' },
    spreadTime: { default: 0.8, min: 0.25, max: 1.3, about: 'Seconds the frost takes to creep outward to full radius before holding and melting.' },
  },
  variants: {
    glacier: {
      about: 'Deep arctic glacier frost: heavy cobalt-cyan sheen, tall jagged ice spires and thick low-lying cold mist.',
      colors: ['#56dcff', '#1b5fd6', '#e8fcff'],
      params: { radius: 3.6, branches: 11, twigs: 1.6, sheen: 1.5, crystals: 26, crystalSize: 1.65, mist: 32 },
    },
    hoarfrost: {
      about: 'Delicate white window-frost lace: many fine feathery branches with a whisper-thin sheen and no standing crystals.',
      colors: ['#d8f5ff', '#7aa9cc', '#ffffff'],
      params: { branches: 12, twigs: 1.9, sheen: 0.45, crystals: 0, mist: 12 },
      parts: { crystals: { off: true } },
    },
    blight: {
      about: 'Cursed toxic rime: creeping sickly-green veins and tall jagged shards spreading quickly across the ground.',
      colors: ['#7cff52', '#1d7a36', '#e9ffd6'],
      params: { branches: 6, twigs: 1.3, spreadTime: 0.45, crystals: 22, crystalSize: 1.4, mist: 24 },
      pitch: 0.8,
    },
    arcane: {
      about: 'Crystalline violet rune-frost: geometric six-vein arcane crystal tendrils with bright glints and no mist.',
      colors: ['#b86bff', '#4a20a8', '#f0dcff'],
      params: { branches: 6, twigs: 0.6, sheen: 1.1, crystals: 16, mist: 0 },
      parts: { mist: { off: true } },
    },
    patch: {
      about: 'A small compact frost patch under a single target: tight radius, quick creep and a handful of tiny crystals.',
      params: { radius: 1.4, branches: 6, spreadTime: 0.4, crystals: 8, crystalSize: 0.75, mist: 8 },
      volume: 0.7,
    },
  },
  build(fx) {
    make(fx, false);
  },
  reduced(fx) {
    make(fx, true);
  },
});
