import { bump, clamp01, defineEffect, ease, fall, keys, lerp, ramp } from '../../core/index.ts';
import { burst, disc, glow, ring } from '../../shapes/basic.ts';

export default defineEffect({
  id: 'projectile.bolt',
  title: 'Energy bolt',
  category: 'projectile',
  use: 'A fire-and-forget shot: give it a start and a target and it flies there with a trail, then bursts and sends the "hit" signal as it lands, the moment to apply damage. No per-frame code needed.',
  find: {
    en: ['projectile', 'bolt', 'bullet with trail', 'magic missile', 'fireball', 'shot', 'energy ball'],
    zh: ['弹道', '能量弹', '魔法飞弹', '火球', '子弹拖尾'],
  },
  events: ['attack.shoot', 'spell.cast', 'projectile.fire'],
  timing: 'once',
  duration: 1,
  extent: 3.9,
  // At reach 30 the preview flight spans 30 units.
  extentMax: 16.8,
  elemental: true,
  params: {
    flight: { default: 0.42, min: 0.1, max: 0.7, about: 'Seconds the bolt takes to reach the target.' },
    size: { default: 0.26, min: 0.1, max: 0.8, about: 'Radius of the bolt head in units.' },
    reach: { default: 4.8, min: 1, max: 30, about: 'Distance flown along its direction when no target is given.' },
    arc: { default: 0, min: -3, max: 3, about: 'How far the flight bows sideways at its middle, in units: 0 flies straight, 3 is a high lob to its left (up, flying right), -3 the same to its right.' },
    trail: { default: 0.2, min: 0.05, max: 0.5, about: 'Length of the trail, as the seconds of flight it keeps.' },
    embers: { default: 60, min: 0, max: 150, about: 'Embers shed per second of flight; a few more linger where it lands. 0 for none.' },
    sparks: { default: 10, min: 0, max: 30, about: 'How many sparks fly off where it lands; 0 for none.' },
    impact: { default: 1, min: 0.4, max: 2.5, about: 'Size of the burst and ring where it lands, and how far its sparks fly, against the head.' },
  },
  variants: {
    fireball: {
      about: 'A big fireball: a larger orange head, a long ember-heavy trail and a wide burst.',
      colors: ['#ff8a1f', '#ff3d14', '#ffe066'], params: { size: 0.4, trail: 0.35, embers: 120, impact: 1.4 },
    },
    needle: {
      about: 'A fast thin needle: a small head on a long trail that lands with a small, sharp hit.',
      params: { size: 0.16, flight: 0.22, trail: 0.4, embers: 30, sparks: 8, impact: 0.9 },
    },
    lob: {
      about: 'A lobbed shot that arcs high and comes down slowly onto its target.',
      params: { arc: 2, flight: 0.65, trail: 0.3 },
    },
    venom: {
      about: 'A poison spit: a green blob trailing a thick spray of droplets, with no burst flash.',
      colors: ['#8dff3a', '#2f9f2a', '#e6ff9a'], params: { embers: 150, sparks: 16 }, parts: { burst: { off: true } },
    },
  },
  build(fx) {
    const flight = fx.p.flight;
    const size = fx.p.size;
    const start = -fx.p.reach / 2;
    // With a target the bolt flies to it; without one it flies `reach` units across its own centre, for previews.
    const goal = (): readonly [number, number] => fx.target ?? [fx.p.reach / 2, 0];
    const origin = (): number => (fx.target ? 0 : start);
    // The bow is a parabola across the flight: none at either end, `arc` units at the middle.
    const bow = fx.p.arc * 4;
    fx.motion((age) => {
      const k = ease.in(Math.min(1, age / flight)) * 0.35 + Math.min(1, age / flight) * 0.65;
      const g = goal();
      return [lerp(origin(), g[0], k), lerp(0, g[1], k) + bow * k * (1 - k)];
    });
    const flying = { at: 0, dur: flight };

    // Launch pop at the start point.
    fx.sprites({ name: 'launch', sprite: 'glow', count: 1, life: 0.14, size: size * 3, sizeOver: ramp(0.5, 1, ease.out), color: 'primary', alphaOver: fall(0), world: true });

    // Trail, shed embers, then the head.
    fx.trail({ ...flying, name: 'trail', dur: flight + 0.18, length: fx.p.trail, width: size * 1.7, color: ['secondary', 'primary', 'core'], alpha: fall(0.7), glow: 0.9 });
    fx.sprites({
      ...flying, name: 'embers', sprite: 'mote', rate: fx.p.embers * fx.intensity, life: [0.15, 0.35], from: { shape: 'disc', r: size * 0.5 },
      speed: [0.2, 1], size: [0.06, 0.11], sizeOver: fall(0), color: ['primary', 'secondary'], glow: 1, world: true,
    });
    // The head is the bolt itself, so it rides the flight path exactly: shapes, which the game's wind and lift do not
    // push (they blow the embers and sparks about). Flat themes draw small things chunkier, as they do particles.
    const chunky = (r: number): number => r * (1 + (fx.look.chunk - 1) * clamp01((0.8 - r) / 0.5));
    fx.shape(glow, { ...flying, name: 'head', size: chunky(size * 2.6), color: 'secondary', color2: 'primary', alpha: 0.75, glow: 1, p: { power: 2.5 } });
    // The disc's quad is a little larger than the disc, so its soft edge never meets the quad's border. A hole of 0
    // still puts an edge at the very centre (a dark dot, inked in toon); a negative one leaves the disc solid.
    const core = chunky(size) / 0.8;
    fx.shape(disc, {
      ...flying, name: 'head', size: (u) => core * (1 + 0.12 * Math.sin(u * 40)), color: 'core', color2: 'core', glow: 0.8,
      p: { radius: 0.8, hole: -1, bloom: 0 },
    });

    // Arrival: a small burst where it lands.
    const land = { at: flight };
    // Held to 1 unit, so a big head and a big impact together do not throw a ring across the whole screen.
    const big = Math.min(1, size * fx.p.impact);
    fx.shape(burst, { ...land, name: 'burst', dur: 0.16, size: ramp(big * 2, big * 5, ease.outExpo), rot: fx.rand.angle(), color: 'primary', color2: 'core', alpha: fall(0.4), glow: 0.9, p: { spikes: 6, sharp: 2 } });
    fx.shape(ring, { ...land, name: 'ring', dur: 0.28, size: big * 6, color: 'secondary', color2: 'primary', alpha: fall(0.2), glow: 0.8, p: { radius: ramp(0.15, 0.9, ease.outCubic), width: ramp(0.16, 0.02) } });
    // Sparks fly out fast past the burst to about the ring, and stop there: big enough to count at game size.
    fx.sprites({ ...land, name: 'sparks', sprite: 'spark', count: fx.p.sparks * fx.intensity, life: [0.2, 0.4], speed: [4 * fx.p.impact, 10 * fx.p.impact], drag: 7, size: [0.06, 0.1], aspect: [3, 5], sizeOver: fall(0.3), color: ['core', 'primary', 'secondary'], glow: 1 });
    fx.sprites({ ...land, name: 'embers', sprite: 'mote', count: 5 * (fx.p.embers / 60), life: [0.3, 0.5], speed: [0.5, 2], drag: 3, size: [0.05, 0.1], sizeOver: bump(0.2), color: 'primary', glow: 1 });

    // The light rides with the head, flares with the burst and dies out with it.
    const lit = flight + 0.25;
    fx.light({ name: 'light', dur: lit, color: 'primary', intensity: keys([0, 1], [flight / lit, 1], [(flight + 0.03) / lit, 1.6], [1, 0]), radius: 2.5 });
    fx.sound('shoot');
    fx.sound('hit', { at: flight, volume: 0.7 });
    fx.feel({ at: flight, shake: 0.1 });
    // The moment it lands, for the game to apply the hit.
    fx.signal('hit', flight);
  },
});
