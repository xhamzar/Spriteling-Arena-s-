// A surface adds one installed effect. Keep ids here, not imports: a game can ship just the materials it uses.
import { Group } from './compose.ts';
import { sharedChain } from './resolve.ts';
import type { EffectDef, Handle, PlayOptions, Styling, Surface, Vec3 } from './types.ts';

interface Reaction {
  effect: string;
  style: Styling;
}

// Turn the authored spray into local +x before the player projects its direction into the current camera.
// This leaves a splash's ground rings on the ground, even as the droplets follow the normal.
const off = { off: true };
const up = { rotation: -Math.PI / 2 };
const chips = { scorch: off, flash: off, light: off };
// Flatten the heel puff along the contact plane, leaving the grains room to fan out sideways.
const powder: Styling['parts'] = {
  scuff: off,
  puff: { rotation: -2.6, offset: [-0.17, 0], size: 1.5 },
  specks: { rotation: -2.88, size: 1.2 }, wisps: { rotation: -2.48, size: 1.25 },
};

export const SURFACES: Readonly<Record<Surface, Reaction>> = {
  metal: {
    effect: 'impact.bullet-ricochet',
    style: {
      scale: 0.72, intensity: 1, colors: ['#ffd25d', '#ff9138', '#fff8d4'],
      params: { bounceAngle: 0, fanWidth: 1.15, sparks: 13, dots: 0, dust: 0 },
      parts: { tracer: off, flash: off, light: off },
    },
  },
  stone: { effect: 'impact.surface-hit', style: { variant: 'concrete', scale: 0.65, intensity: 0.7, parts: chips } },
  dirt: { effect: 'impact.surface-hit', style: { variant: 'dirt', scale: 0.7, intensity: 0.85, parts: chips } },
  sand: {
    effect: 'footstep.dust',
    style: {
      variant: 'sand', scale: 1.45, intensity: 1.15, stretch: [0.72, 2.05],
      params: { kickBack: 0.74, lift: 0.55, specks: 10, billow: 1.1 }, parts: powder,
    },
  },
  water: {
    effect: 'footstep.splash',
    style: {
      scale: 1.15, intensity: 1, colors: ['#44bcfc', '#186eb1', '#e6fcff'], params: { droplets: 10 },
      parts: { crown: up, droplets: up, spray: up, light: up },
    },
  },
  wood: { effect: 'impact.surface-hit', style: { variant: 'wood', scale: 0.78, intensity: 0.85, parts: chips } },
  flesh: {
    effect: 'footstep.splash',
    style: {
      scale: 1.32, intensity: 1, colors: ['#e64354', '#aa233c', '#ff897a'], glow: 0,
      params: { droplets: 14, dropSize: 1.65, height: 1.3, spread: 1.9 },
      parts: { droplets: up, crown: off, ripple: off, innerRipple: off, spray: off, light: off },
    },
  },
  ice: {
    effect: 'ice.hockey-stop-ice-spray',
    style: {
      scale: 0.75, intensity: 0.95, colors: ['#88eaff', '#3d99d9', '#ffffff'], params: { sprayCount: 34, frostGlitter: 0 },
      parts: {
        tracks: off, skidWave: off, sheet: off, light: off, snowCloud: { opacity: 0.18, rotation: -0.46 },
        shards: { sprite: 'triangle', size: 1.9, rotation: -0.52 },
      },
    },
  },
  grass: {
    effect: 'nature.leaf-dust-puff',
    style: {
      scale: 0.85, intensity: 1, colors: ['#8ebd3e', '#438132', '#d4ed75'], params: { crumbCount: 18, leafSize: 0.6 },
      parts: { leaf: off, dustPuff: off, dustRing: off, crumbs: { ...up, sprite: 'petal', size: 1.7 }, motes: up },
    },
  },
  snow: {
    effect: 'footstep.dust',
    style: {
      variant: 'snow', scale: 1.45, intensity: 1.15, stretch: [0.78, 2.1],
      params: { kickBack: 0.68, lift: 0.55, wisps: 10, billow: 1.55 }, parts: powder,
    },
  },
};

// Match the definition, not the id or the name a game happens to give its binding. A hit marker, damage
// number or camera flash may also answer a hit event but has no point of contact in the world.
const contact = /^(?:(?:hit|impact|footstep|land|bullet|explode)(?:\.|$)|shield\.hit$|barrel\.explode$)/;
export function reactionFor(def: EffectDef, surface: Surface, warn: (message: string) => void): Reaction | undefined {
  if (typeof surface !== 'string' || !Object.hasOwn(SURFACES, surface)) {
    const name = typeof surface === 'string' ? JSON.stringify(surface) : typeof surface;
    warn(`OpenVFX: unknown surface ${name}. Played without a material reaction.`);
    return;
  }
  if (['screen', 'ui', 'text', 'transition'].includes(def.category)) return;
  if (['impact', 'explosion', 'footstep'].includes(def.category)
    || def.events.some((name) => name !== 'hit.miss' && contact.test(name))) return SURFACES[surface];
}

function vector(v: PlayOptions['surfaceNormal']): Vec3 | undefined {
  if (!v) return;
  const z = v[2] ?? 0;
  if (Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(z) && (v[0] || v[1] || z)) return [v[0], v[1], z];
}

// Share the contact's size, clock, visibility and requested colours, not its variant, parameters or target.
const inherited = [
  'scale', 'intensity', 'delay', 'speed', 'density', 'opacity', 'reduced', 'clip', 'order', 'theme', 'backdrop', 'gravity', 'wind', 'colors',
] as const;
function carry(s: Styling): Styling {
  const out: Record<string, unknown> = {};
  for (const key of inherited) if (Object.hasOwn(s, key)) out[key] = s[key];
  return out;
}

class Contact extends Group {
  override style(changes: Styling): void {
    if (!changes || typeof changes !== 'object') return;
    this.members[0]?.style(changes);
    this.members[1]?.style(carry(changes));
  }
}

/** Start the main play first. Its ordinary options and binding stay intact; the companion never requests a surface. */
export function playOnSurface(
  o: PlayOptions, own: Styling | undefined, extra: Styling | undefined, yDown: boolean,
  main: (options: PlayOptions) => Handle, startCompanion: (options: PlayOptions, contactId: number) => Handle,
): Handle {
  let left = 2;
  const end = (): void => { if (--left === 0 && typeof o.onEnd === 'function') o.onEnd(); };
  // The player tracks live instances in play order. Sample once, even if the game advances a path on each call.
  let read = typeof o.follow === 'function' ? o.follow : undefined;
  let at: ReturnType<NonNullable<PlayOptions['follow']>>;
  const sample = () => {
    at = undefined;
    try { return at = read?.call(o); }
    catch (error) { read = undefined; throw error; }
  };
  const first = main({ ...o, onEnd: end, follow: read && sample });
  if (!first.alive) return first;
  // A style addressed to the main effect alone should not replace the companion's palette.
  let shared: PlayOptions = { volume: 0, shake: 0, zoom: 0, hitstop: 0 };
  if (own) shared = { ...carry(own), colors: undefined, shared };
  for (const s of [extra, ...sharedChain(o.shared)]) if (s) shared = { ...carry(s), shared };
  const direction = vector(o.surfaceNormal) ?? vector(o.direction);
  const second = startCompanion({
    ...carry(o), shared, x: o.x, y: o.y, z: o.z, seed: o.seed, offset: o.offset, element: null,
    follow: read && (() => first.alive ? at : sample()),
    direction, rotation: Number.isFinite(o.rotation) ? o.rotation : (yDown ? -1 : 1) * Math.PI / 2, onEnd: end,
  }, first.id);
  if (!second.alive) { left -= 1; return first; }
  return new Contact([first, second]);
}
