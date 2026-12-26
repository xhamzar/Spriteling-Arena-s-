// What a play's style does to one layer besides recolouring it: its part's size, opacity, density, timing and
// place (Styling.parts), the game's own pictures in place of marks, how the layer is laid over the game's picture,
// and the floor its particles bounce on, and how a flat theme thins a shape. The layers call these; effect files never do.
import { at } from './curve.ts';
import type { Sheet } from './flipbook.ts';
import { PICTURE_MARK } from './frame.ts';
import type { Frame, Place } from './frame.ts';
import type { Layer, Run } from './layers.ts';
import type { PartMods } from './style.ts';
import { MARK_SHAPES } from './types.ts';
import type { Curve, Look, MarkShape, Picture, ShapeDef, Sprite, ThemedSprite, View } from './types.ts';

export function floorView(view: View): boolean {
  return view.groundN[0] !== view.normal[0] || view.groundN[1] !== view.normal[1]
    || view.groundN[2] !== view.normal[2] || view.groundY[2] === -1;
}

/** Map the floor's X, -Z, Y basis to right, height, depth without turning the billboard. */
export function uprightBasis(pl: Place): void {
  const { byx, byy, byz } = pl;
  pl.byx = pl.bnx; pl.byy = pl.bny; pl.byz = pl.bnz;
  pl.bnx = -byx; pl.bny = -byy; pl.bnz = -byz;
}

export function spatialDepth({ frame, view }: { frame: Frame; view: View }): boolean {
  return frame.spatialRibbons ?? (!frame.flatParticles && floorView(view));
}

/** What a play's style does to one layer: its part's multipliers, its own clock and its own place. */
export interface Mods {
  size: number;
  opacity: number;
  density: number;
  /** The part starts this many seconds of the effect's time later, and plays this many times faster (PartStyle.delay, speed). */
  delay: number;
  rate: number;
  /** Moved, turned and stretched in the effect's own frame (PartStyle.offset, rotation, stretch); null when it is not. */
  tf: { dx: number; dy: number; rot: number; sx: number; sy: number } | null;
}
export const NO_MODS: Mods = { size: 1, opacity: 1, density: 1, delay: 0, rate: 1, tf: null };

export function modsOf(p: PartMods): Mods {
  const moved = p.dx !== 0 || p.dy !== 0 || p.rot !== 0 || p.sx !== 1 || p.sy !== 1;
  return {
    size: p.size, opacity: p.opacity, density: p.density, delay: p.delay, rate: p.speed,
    tf: moved ? { dx: p.dx, dy: p.dy, rot: p.rot, sx: p.sx, sy: p.sy } : null,
  };
}

/** Where a layer is placed: the play's place, moved, turned and stretched as its part asks. */
export function placed(run: Run, ground: boolean, flat: boolean, m: Mods, upright = false): Place {
  const pl = run.place(ground, flat, upright);
  const t = m.tf;
  return t ? pl.shift(t.dx, t.dy, t.rot, t.sx, t.sy) : pl;
}

export const SPRITE_SHAPES = new Map<string, number>(MARK_SHAPES.map((name, i) => [name, i]));

/** The mark a sprite is drawn as: its part's own when the game gave one (PartStyle.sprite), else the theme's for a themed kind. */
export function markShape(sprite: Sprite, look: Look): MarkShape {
  if (typeof look.mark === 'string') return look.mark;
  return sprite === 'spark' || sprite === 'mote' || sprite === 'puff' || sprite === 'shard' || sprite === 'flare'
    ? look.sprites[sprite]
    : sprite;
}

/** The game's own picture a sprite is drawn from, or null: its part's (PartStyle.sprite), else the one given for its kind (Styling.shapes). */
export function pictureOf(sprite: Sprite, look: Look): Picture | null {
  if (look.mark !== undefined) return typeof look.mark === 'string' ? null : look.mark;
  const pics = look.pictures;
  return pics && Object.hasOwn(pics, sprite) ? (pics[sprite as ThemedSprite] ?? null) : null;
}

const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Width over height of a picture: its region's, else the image's own, else the `aspect` it was given, else 1. */
export function pictureAspect(p: Picture): number {
  const r = p.region;
  if (r && positive(r[2]) && positive(r[3])) return r[2] / r[3];
  const im = (typeof p.image === 'object' && p.image !== null ? p.image : {}) as { naturalWidth?: unknown; naturalHeight?: unknown; width?: unknown; height?: unknown };
  const w = positive(im.naturalWidth) ? im.naturalWidth : im.width;
  const h = positive(im.naturalHeight) ? im.naturalHeight : im.height;
  if (positive(w) && positive(h)) return w / h;
  return positive(p.aspect) ? p.aspect : 1;
}

/** The shape number, the fourth mark input and the width over height a picture mark is drawn with. */
export function pictureMark(pic: Picture, sheet?: Sheet | null): { shape: number; param: number; aspect: number } {
  return { shape: PICTURE_MARK, param: pic.tint === true ? 1 : 0, aspect: sheet ? pictureAspect(pic) * sheet.rows / sheet.columns : pictureAspect(pic) };
}

/** The turn that stands a mark placed at `pl` upright on screen (Picture.upright). */
export function uprightRot(pl: Place, view: View): number {
  const r = view.right;
  const u = view.up;
  const xa = pl.fxx * r[0] + pl.fxy * r[1] + pl.fxz * r[2];
  const xb = pl.fxx * u[0] + pl.fxy * u[1] + pl.fxz * u[2];
  const ya = pl.fyx * r[0] + pl.fyy * r[1] + pl.fyz * r[2];
  const yb = pl.fyx * u[0] + pl.fyy * u[1] + pl.fyz * u[2];
  const turn = Math.atan2(xb, xa);
  // A mirrored place turns the other way round.
  return xa * yb - xb * ya < 0 ? turn : -turn;
}

/**
 * The share of a layer drawn as added light: the game's own when it said how the effect is laid over its picture
 * (Styling.blend: all of it for 'add', none of it otherwise), else the layer's.
 */
export const addOf = (look: Look, own: number): number => (look.blend === undefined ? own : look.blend === 'add' ? 1 : 0);

/**
 * A layer whose look multiplies or screens: the frame is told while it draws, so its marks and ribbon pieces carry
 * the blend and never join a run drawn another way, and its shapes and text are given it afterwards.
 */
export function dressed(layer: Layer, look: Look): Layer {
  const blend = look.blend === 'multiply' || look.blend === 'screen' ? look.blend : null;
  if (!blend) return layer;
  const out: Layer = {
    draw(run) {
      const f = run.frame;
      const before = f.blend;
      const from = f.items.length;
      f.blend = blend;
      try {
        layer.draw(run);
      } finally {
        f.blend = before;
      }
      for (let i = from; i < f.items.length; i += 1) {
        const item = f.items[i];
        if (item && (item.kind === 'shape' || item.kind === 'text')) item.blend = blend;
      }
    },
  };
  if (layer.mem) out.mem = layer.mem;
  if (layer.particles) out.particles = layer.particles;
  return out;
}

// ---------------------------------------------------------------- flat themes

/** Points an alpha curve is read at, from u = 0 to 1, to find its peak. */
const PEAK_STEPS = 128;

/** Multipliers on a layer's alpha, its size (by area) and its thickness. */
export interface Flat { a: number; size: number; thin: number }

/** A line's constant level from which a flat theme draws it solid at its full thickness (see flatLevel). */
export const LINE_SOLID = 0.5;

/**
 * A constant see-through level (0 to 1) in a flat theme. Unlike a fade, which passes, it would stand as a ghost or a
 * checker for the layer's whole life, so the layer is drawn solid (alpha x 1 / level). A particle, or a shape with no
 * thickness input, keeps its visual weight by its area: size x sqrt(level). A `line` (a shape with a thickness input)
 * is often near the thinnest that can be drawn, so from LINE_SOLID up it keeps its thickness, and below it its
 * thickness is level / LINE_SOLID.
 */
export function flatLevel(level: number, line: boolean): Flat {
  const l = Math.min(1, level);
  if (!(l > 0.003 && l < 1)) return { a: 1, size: 1, thin: 1 };
  return line ? { a: 1 / l, size: 1, thin: Math.min(1, l / LINE_SOLID) } : { a: 1 / l, size: Math.sqrt(l), thin: 1 };
}

/**
 * How a flat theme (Theme.solid) draws a shape layer, found once when the layer is built.
 * `slot`: the place among the shape's inputs, in the order they are filled, of the one that is its thickness: the one
 * it names (ShapeDef.thin), else the one called `width`. A fade thins that input, so a ring stays where it is and gets
 * thinner. -1 when it has none: then the whole shape shrinks.
 * `peak`: the highest its own alpha curve goes, at most 1. That is its level (flatLevel); how far below it the alpha is
 * at a moment is its fade (flatFade).
 */
export function flatShape(shape: ShapeDef, alpha: Curve | undefined): Flat & { slot: number; peak: number } {
  const name = shape.thin ?? 'width';
  const slot = name === '' ? -1 : Object.keys(shape.params).indexOf(name);
  let peak = at(alpha, 0, 1);
  if (typeof alpha === 'function') for (let i = 1; i <= PEAK_STEPS; i += 1) peak = Math.max(peak, alpha(i / PEAK_STEPS));
  peak = peak > 0 ? Math.min(1, peak) : 1;
  const thick = slot >= 0 && slot < 16 ? slot : -1;
  return { slot: thick, peak, ...flatLevel(peak, thick >= 0) };
}

/** A thinning shape is gone once its fade has thinned it under this share: thinner, it breaks into dots or ink. */
export const THIN_GONE = 0.5;

/** What a flat theme does to a shape at one moment, as `flatFade` leaves it. */
export const FLAT: Flat = { a: 1, thin: 1, size: 1 };

/**
 * A shape's level (from flatShape) and its fade `fade` (0 to 1) in a theme with `solid` (Theme.solid) above 0. The
 * share `solid` of the fade becomes thinning (or shrinking by area, when the shape has no thickness input), the rest
 * stays alpha, so its visual weight is kept, as for particles. A shape the fade has thinned under THIN_GONE is not
 * drawn: `a` is 0.
 */
export function flatFade(f: Flat & { slot: number }, solid: number, fade: number): void {
  FLAT.a = f.a; FLAT.thin = f.thin; FLAT.size = f.size;
  if (!(fade > 0.003 && fade < 1)) return;
  FLAT.a *= fade ** -solid;
  if (f.slot < 0) FLAT.size *= fade ** (solid * 0.5);
  else if (fade ** solid < THIN_GONE) FLAT.a = 0;
  else FLAT.thin *= fade ** solid;
}

// ---------------------------------------------------------------- the floor

/** Where a particle is and how fast it moves, as `bounced` leaves them. */
export const FLIGHT = { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, landed: false, since: 0 };

/** Free flight for `t` seconds from (x0, y0) at (vx, vy) under (gx, gy) with drag: the same sums the sprite layer does. */
function fly(x0: number, y0: number, vx: number, vy: number, gx: number, gy: number, drag: number, t: number): void {
  let d = t;
  let g = 0.5 * t * t;
  let decay = 1;
  if (drag > 1e-4) {
    decay = Math.exp(-drag * t);
    d = (1 - decay) / drag;
    g = (t - d) / drag;
  }
  FLIGHT.x = x0 + vx * d + gx * g;
  FLIGHT.y = y0 + vy * d + gy * g;
  FLIGHT.vx = vx * decay + gx * (drag > 1e-4 ? d : t);
  FLIGHT.vy = vy * decay + gy * (drag > 1e-4 ? d : t);
}

function height(y0: number, vy: number, gy: number, drag: number, t: number): number {
  if (drag > 1e-4) {
    const d = (1 - Math.exp(-drag * t)) / drag;
    return y0 + vy * d + (gy * (t - d)) / drag;
  }
  return y0 + vy * t + gy * 0.5 * t * t;
}

/** When, within `span` seconds, a particle that starts at or above the floor first goes under it; -1 when it does not. */
function landing(y0: number, vy: number, gy: number, drag: number, span: number, floor: number, spatial = false): number {
  let hi = span;
  if (spatial && drag <= 1e-4) {
    const h = y0 - floor, det = vy*vy - 2*gy*h;
    if (det < 0 || (vy >= 0 && gy >= 0)) return -1;
    const speed = Math.sqrt(det);
    const hit = vy < 0 ? 2*h/(speed-vy) : (vy+speed)/-gy;
    return hit <= span ? hit : -1;
  }
  if (height(y0, vy, gy, drag, span) >= floor) {
    // Still above at the end. Pulled down, or not pulled at all, it never dipped under on the way. Pushed up while
    // moving down it may have dipped and come back: look at its lowest point.
    if (!(gy > 0 && vy < 0)) return -1;
    const low = drag > 1e-4 ? Math.log(1 - (vy * drag) / gy) / drag : -vy / gy;
    if (!(low > 0 && low < span) || height(y0, vy, gy, drag, low) >= floor) return -1;
    hi = low;
  } else if (spatial) {
    // The same bracket at every age leaves a settled chip exactly stationary.
    if (gy > 0 && vy < 0) hi = Math.log(1 - vy*drag/gy) / drag;
    else {
      hi = .125;
      while (hi < span && height(y0, vy, gy, drag, hi) >= floor) hi *= 2;
    }
  }
  let lo = 0;
  for (let i = 0; i < 32; i += 1) {
    const mid = (lo + hi) / 2;
    if (height(y0, vy, gy, drag, mid) >= floor) lo = mid;
    else hi = mid;
  }
  return hi;
}

const MAX_BOUNCES = 6;

/**
 * A particle's flight with a floor under it (Styling.floor), into FLIGHT: on reaching the floor it keeps `bounce`
 * of its speed upward and loses `friction` of its speed sideways, and after a few bounces, or once a bounce would
 * be too small to see, it lies where it landed. A pure function of the age, like the flight itself: nothing is
 * stepped, so seeking still works. A particle that starts under the floor is left to fly as if there were none.
 */
export function bounced(
  x0: number, y0: number, vx: number, vy: number, gx: number, gy: number, drag: number, age: number,
  floor: { y: number; bounce: number; friction: number; limit?: number },
  z = 0, vz = 0, dragZ = drag,
): void {
  FLIGHT.landed = false; FLIGHT.since = 0;
  let rest = age;
  for (let n = 0; ; n += 1) {
    const hit = y0 >= floor.y ? landing(y0, vy, gy, drag, rest, floor.y, floor.limit !== undefined) : -1;
    if (floor.limit !== undefined) {
      const t = hit < 0 ? rest : hit;
      const decay = dragZ > 1e-4 ? Math.exp(-dragZ * t) : 1;
      z += vz * (dragZ > 1e-4 ? (1 - decay) / dragZ : t);
      FLIGHT.z = z; FLIGHT.vz = vz * decay;
      vz = FLIGHT.vz * (1 - floor.friction);
    }
    if (hit < 0) {
      fly(x0, y0, vx, vy, gx, gy, drag, rest);
      return;
    }
    fly(x0, y0, vx, vy, gx, gy, drag, hit);
    x0 = FLIGHT.x;
    y0 = floor.y;
    vx = FLIGHT.vx * (1 - floor.friction);
    vy = Math.max(0, -FLIGHT.vy) * floor.bounce;
    rest -= hit;
    // Pulled down, a bounce that would rise less than a five-hundredth of a unit is not one: it has landed.
    if (n >= Math.abs(floor.limit ?? MAX_BOUNCES) || (gy < 0 && vy * vy < 0.004 * -gy)) {
      FLIGHT.landed = true; FLIGHT.since = rest; FLIGHT.vz = 0;
      FLIGHT.x = x0; FLIGHT.y = y0; FLIGHT.vx = 0; FLIGHT.vy = 0;
      return;
    }
  }
}
