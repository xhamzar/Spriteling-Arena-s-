import { bump, defineEffect, ease, fade, keys } from '../../core/index.ts';
import type { Fx, Rgb, Role, SpritesSpec } from '../../core/index.ts';
import { glow } from '../../shapes/basic.ts';
import { groundFissure } from '../../shapes/fissure.ts';

type Params = 'length' | 'width' | 'glow' | 'jagged' | 'tearTime' | 'dust' | 'chunks' | 'embers';

const UP = Math.PI / 2;
const DOWN = -Math.PI / 2;
const DURATION = 1.8;
const CRACK_DUR = 1.7;
const lum = (c: Rgb): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Both full and reduced-motion versions share one builder; `calm` eases the opening and calms the flying debris. */
function make(fx: Fx<Params>, calm: boolean): void {
  const L = fx.p.length;
  const k = Math.sqrt(fx.intensity);
  const W = fx.p.width * (0.75 + 0.25 * k);
  const glowAmt = fx.p.glow;
  const tear = fx.p.tearTime;
  const soft = fx.look.edge > 0.2;
  // On light backgrounds some themes turn core into deep ink; keep the hot seam brighter than primary.
  const hot: Role = lum(fx.look.rgb.core) > lum(fx.look.rgb.primary) ? 'core' : 'primary';

  // Quad dimensions for the ground fissure: half-width 0.62 * L places x = 0 at uv.x = -0.806 and x = L at +0.806.
  const quadW = L * 0.62;
  const quadH = Math.max(1.25, W * 2.25);
  const uvHalfW = Math.min(0.28, (W * 0.52) / quadH);
  // Bold lifted rocky lips that read clearly as parted earth in toon and solid pixels in pixel art.
  const uvRim = (fx.look.theme.pixel > 0 ? 0.19 : 0.16) * Math.sqrt(fx.look.chunk);

  // Normalised tear end inside the crack layer.
  const tearU = Math.min(0.42, tear / CRACK_DUR);
  const holdEndU = Math.max(tearU + 0.2, 0.56);

  // ---- 1. Soft upward glow pool spilling out of the open seam (soft themes only).
  if (soft) {
    fx.shape(glow, {
      name: 'glow',
      space: 'ground',
      at: 0.03,
      dur: 1.48,
      pos: (u) => {
        const reach = ease.out(Math.min(1, (u * 1.48) / Math.max(0.08, tear)));
        return [L * 0.5 * reach, 0];
      },
      size: [
        (u) => {
          const reach = ease.out(Math.min(1, (u * 1.48) / Math.max(0.08, tear)));
          return L * 0.56 * Math.max(0.2, reach);
        },
        Math.max(1.0, W * 1.85),
      ],
      color: 'primary',
      color2: fx.recoloured('glow') ? 'accent' : hot,
      glow: 0.88,
      alpha: (u) => Math.min(0.85, 0.48 * glowAmt) * keys([0, 0], [0.16, 1], [0.5, 0.72], [1, 0])(u),
      p: { radius: 0.95, power: 1.9 },
    });
  }

  // ---- 2. The jagged ground split: races along +x, edges lift apart, inner glow shines up, then cools & settles shut.
  fx.shape(groundFissure, {
    name: 'crack',
    space: 'ground',
    at: 0,
    dur: CRACK_DUR,
    pos: [L * 0.5, 0],
    size: [quadW, quadH],
    color: 'primary',
    color2: fx.recoloured('crack') ? 'accent' : hot,
    color3: 'secondary',
    glow: soft ? Math.min(0.85, 0.45 * glowAmt) : 0.1,
    alpha: soft ? keys([0, 0.55], [0.05, 1], [0.88, 1], [1, 0]) : 1,
    p: {
      // Quadratic ease-out keeps the tearing tip visibly racing across the ground over the full tear window.
      head: (u) => (u < tearU ? 0.12 + 0.88 * ease.out(u / Math.max(0.01, tearU)) : 1),
      open: keys([0, 0.45], [Math.min(0.18, tearU * 0.72), 1], [holdEndU, 0.96], [0.87, 0.16], [0.92, 0], [1, 0]),
      width: uvHalfW,
      rim: uvRim,
      jagged: fx.p.jagged,
      glow: (u) => {
        const pulse = calm ? 0 : 0.12 * Math.sin(u * 18);
        const env = keys([0, 0.5], [tearU, 1.05], [holdEndU * 0.9, 0.88], [0.84, 0.12], [0.96, 0], [1, 0])(u);
        return Math.max(0, glowAmt * (env + pulse * env));
      },
    },
  });

  // A short run of emitters opens with the seam. Once a chip has
  // broken free only its flight and the game's forces move it.
  const tearAlong = (spec: SpritesSpec, count: number, height: number): void => {
    const total = Math.max(1, Math.round(count));
    const steps = Math.min(10, total);
    for (let i = 0; i < steps; i += 1) {
      const start = 0.05 + 0.88 * ease.out(i / steps);
      const end = 0.05 + 0.88 * ease.out((i + 1) / steps);
      fx.sprites({
        ...spec, at: 0.01 + tear * i / steps, emit: tear / steps,
        count: (Math.round(total * (i + 1) / steps) - Math.round(total * i / steps)) * fx.intensity,
        from: { shape: 'box', w: 0.12 + (end - start) * L, h: W * 0.72, at: [(start + end) * 0.5 * L, height] },
      });
    }
  };

  // ---- 3. Dust pouring out of the tearing seam as the split races along +x.
  if (fx.p.dust > 0) {
    tearAlong({
      name: 'dust',
      sprite: 'puff',
      life: [0.55, 0.98],
      dir: UP,
      spread: 2.0,
      speed: calm ? [0.5, 1.1] : [1.05, 2.35],
      gravity: -0.5,
      drag: 1.6,
      size: [0.15, 0.31],
      sizeOver: keys([0, 0.3], [0.2, 1], [0.74, 1.12], [0.96, 0], [1, 0]),
      alphaOver: fade(0.08, 0.48),
      rot: [-3.14, 3.14],
      spin: calm ? [-0.4, 0.4] : [-1.8, 1.8],
      // Catches a brief flash of chasm colour as it erupts, then billows into dusty dark smoke.
      color: fx.recoloured('dust') ? ['primary', 'accent', 'secondary'] : ['primary', 'dark', 'dark'],
      glow: 0.04,
    }, fx.p.dust, 0.04);
  }

  // ---- 4. Rock chunks: erupt high above the dust off the tearing lips and tumble back into the chasm under gravity.
  if (fx.p.chunks > 0) {
    tearAlong({
      name: 'chunks',
      sprite: 'shard',
      life: [0.48, 0.8],
      dir: UP,
      spread: 1.15,
      speed: calm ? [1.6, 2.8] : [3.2, 5.8],
      gravity: 13.5,
      drag: 0.25,
      size: [0.1, 0.185],
      aspect: [1.1, 1.5],
      rot: [-3.14, 3.14],
      spin: calm ? [-2, 2] : [-9, 9],
      sizeOver: keys([0, 0.55], [0.1, 1], [0.78, 0.88], [0.96, 0], [1, 0]),
      alphaOver: fade(0.04, 0.25),
      color: ['primary', 'secondary', fx.recoloured('chunks') ? 'accent' : 'dark'],
      glow: 0.18,
    }, fx.p.chunks * 0.65, 0.08);

    // Rim chunks breaking loose from the lifted lips and tumbling down into the open split.
    fx.sprites({
      name: 'chunks',
      at: Math.min(0.6, tear * 0.9),
      sprite: 'shard',
      count: Math.max(1, Math.round(fx.p.chunks * 0.35)) * fx.intensity,
      emit: 0.52,
      life: [0.34, 0.56],
      from: { shape: 'box', w: L * 0.82, h: W * 0.7, at: [L * 0.48, 0.22] },
      dir: DOWN,
      spread: 0.85,
      speed: [0.4, 1.2],
      gravity: 10,
      drag: 0.2,
      size: [0.085, 0.15],
      aspect: [1.05, 1.45],
      rot: [-3.14, 3.14],
      spin: calm ? [-1.5, 1.5] : [-7, 7],
      sizeOver: keys([0, 0.65], [0.16, 1], [0.72, 0.68], [0.95, 0], [1, 0]),
      alphaOver: fade(0.08, 0.3),
      color: ['secondary', fx.recoloured('chunks') ? 'accent' : 'dark'],
      glow: 0.06,
    });
  }

  // ---- 5. Rising glow motes / embers lifting out of the glowing chasm while it shines.
  if (fx.p.embers > 0) {
    fx.sprites({
      name: 'embers',
      at: 0.06,
      sprite: 'mote',
      count: fx.p.embers * fx.intensity,
      emit: 0.78,
      life: [0.46, 0.76],
      from: { shape: 'box', w: L * 0.86, h: W * 0.45, at: [L * 0.48, 0.02] },
      dir: UP,
      spread: 0.5,
      speed: calm ? [0.6, 1.15] : [1.05, 2.05],
      gravity: -2.35,
      drag: 0.45,
      wobble: calm ? undefined : { amp: 0.15, freq: 2.2 },
      size: [0.075, 0.135],
      sizeOver: bump(0.25),
      alphaOver: fade(0.08, 0.36),
      color: [hot, 'primary', 'secondary'],
      glow: Math.min(1, 0.6 + 0.35 * glowAmt),
    });
  }

  // ---- 6. Ground light, seismic camera shake and cracking earth sounds.
  fx.light({
    name: 'light',
    at: 0.02,
    dur: 1.52,
    pos: [L * 0.5, 0.15],
    color: 'primary',
    intensity: (u) => Math.min(2.2, 1.15 * glowAmt) * keys([0, 0], [0.16, 1], [0.55, 0.75], [1, 0])(u),
    radius: Math.max(3.2, L * 0.85),
  });

  fx.feel({ at: 0, shake: 0.32, hitstop: 40, zoom: 0.03 });
  fx.feel({ at: Math.min(0.45, tear * 0.75), shake: 0.16 });
  fx.sound('heavy', { at: 0, volume: 0.85, pitch: 0.68 });
  fx.sound('explosion', { at: 0.12, volume: 0.55, pitch: 0.54 });
}

export default defineEffect({
  id: 'earth.fissure',
  title: 'Fissure',
  category: 'earth',
  use: 'A jagged crack tears across the ground along +x from a spell or heavy slam, shining from within while dust and rock chunks erupt before the edges settle.',
  find: {
    en: ['fissure', 'ground crack', 'earth split', 'quake line', 'chasm', 'rift', 'lava crack', 'seismic tear'],
    zh: ['地裂', '裂缝', '裂隙', '大地撕裂', '地震裂谷', '岩浆裂缝'],
  },
  events: ['spell.cast', 'attack.heavy'],
  timing: 'once',
  duration: DURATION,
  extent: 3.2,
  center: [2.5, 0],
  // At max length 8 the ground fissure quad extends to x = 8.96 (6.46 from center [2.5, 0]).
  extentMax: 6.5,
  elemental: true,
  params: {
    length: { default: 5, min: 2.5, max: 8, about: 'How far the jagged crack races along +x, in units.' },
    width: { default: 0.55, min: 0.25, max: 1.15, about: 'How wide the split opens across the ground, in units.' },
    glow: { default: 1, min: 0.15, max: 1.8, about: 'Strength of the light shining up from inside the fissure.' },
    jagged: { default: 1, min: 0.2, max: 1.8, about: 'How sharply the split zigs and zags along its length: 0.2 nearly straight, 1.8 heavily fractured.' },
    tearTime: { default: 0.3, min: 0.12, max: 0.65, about: 'Seconds the crack takes to tear from the origin to full length.' },
    dust: { default: 24, min: 0, max: 52, about: 'How many dust puffs pour out of the seam as it opens, 0 for none.' },
    chunks: { default: 22, min: 0, max: 48, about: 'How many rock chunks erupt from the edges and tumble back into the split, 0 for none.' },
    embers: { default: 18, min: 0, max: 42, about: 'How many glowing motes rise out of the open chasm, 0 for none.' },
  },
  source: 'elemental-magic/quake-hand-opens',
  variants: {
    lava: {
      about: 'A molten magma split: blazing orange-red lava glowing wide inside dark volcanic lips with heavy rising embers.',
      colors: ['#ff5a1f', '#5c1408', '#ffd24a', '#fff2b0'],
      params: { width: 0.8, glow: 1.6, embers: 36, dust: 16 },
    },
    void: {
      about: 'A dark dimensional rift: a jagged deep-violet tear with eerie light and no earthen dust.',
      colors: ['#7c3aff', '#1b0838', '#d6b8ff'],
      params: { jagged: 1.65, glow: 1.2, chunks: 10, embers: 28 },
      parts: { dust: { off: true } },
    },
    glacial: {
      about: 'An icy crevasse: a crisp pale-blue split racing fast across the ground with angular frost shards and diamond motes.',
      colors: ['#6be3ff', '#16528a', '#e8fbff'],
      shapes: { mote: 'diamond' },
      params: { tearTime: 0.16, width: 0.45, jagged: 1.4, chunks: 32 },
    },
    trench: {
      about: 'A massive earthquake chasm: long, wide and slow-tearing, throwing up thick dust clouds and heavy boulders.',
      params: { length: 7.5, width: 1.05, tearTime: 0.55, dust: 44, chunks: 42 },
      shake: 2,
    },
    hairline: {
      about: 'A dry tectonic fracture: a narrow, dim ground crack with almost no inner glow and scattered pebbles.',
      params: { length: 3.5, width: 0.3, glow: 0.2, dust: 14, chunks: 14, embers: 0 },
      parts: { glow: { off: true } },
    },
  },
  build(fx) {
    make(fx, false);
  },
  reduced(fx) {
    make(fx, true);
  },
});
