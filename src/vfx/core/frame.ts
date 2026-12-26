// One frame of drawing, as plain data. The core fills it; a renderer only has to put it on screen.
import { MARK_FLOATS, RIBBON_FLOATS } from './glsl.ts';
import type { Picture, ShapeDef, View } from './types.ts';

/**
 * What a host with a depth buffer needs to know about an item. 2D hosts ignore both.
 * `lying`: it lies flat on the ground instead of facing the camera.
 * `floor`: its effect stands on a floor (it has ground layers); this is that floor's height along the frame's
 * ground normal. Null or absent when the effect floats.
 */
export interface Standing { lying?: boolean; floor?: number | null }
/**
 * The art style one play is drawn in, when it differs from the frame's (Styling.theme, pixel, edge, outline, or an ink
 * colour of its own): art pixel size in screen pixels, edge softness, outline width and the ink colour. An item that
 * carries one is drawn with these in place of Frame.style and Frame.ink; an item without is drawn with the frame's.
 */
export interface Art { pixel: number; edge: number; outline: number; ink: readonly [number, number, number] }
/**
 * Where a play may be drawn (Styling.clip), ready for a renderer: a box or a circle in host x and y, as centre and
 * half sizes (a circle's radius is hx). A fragment at host position p is kept when it is inside (outside when
 * `invert`), fading over `soft` host units; with `mask`, the picture stretched over the box multiplies alpha.
 */
export interface ClipArea { circle: boolean; cx: number; cy: number; hx: number; hy: number; soft: number; invert: boolean; mask?: Picture }
/**
 * What a renderer needs besides the frame's own style to draw one item. All are absent on an ordinary item.
 * `blend`: laid over the picture by multiplying or screening instead of the usual plain-and-added mix.
 * `tex`: a marks item whose marks with shape PICTURE_MARK are drawn from this picture (float 11 of such a mark is
 * 1 when the picture is multiplied by the mark's colour, 0 when it keeps its own colours).
 * `clip`: drawn only inside this area.
 */
export interface Styled { art?: Art; blend?: 'multiply' | 'screen'; tex?: Picture; clip?: ClipArea }
/** The shape number (float 3) of a mark drawn from its item's `tex` picture: one past the built-in marks. */
export const PICTURE_MARK = 12;
export interface MarksItem extends Standing, Styled { kind: 'marks'; first: number; count: number }
export interface RibbonItem extends Styled { kind: 'ribbon'; first: number; count: number }
export interface ShapeItem extends Standing, Styled {
  kind: 'shape';
  def: ShapeDef;
  /** Host-generated heat may borrow a display copy without enabling authored scene-image layers. */
  heat?: boolean;
  /** Covers the whole screen. `pos` is then the effect's origin in host space, and u and v are not used. */
  screen: boolean;
  /** Screen shapes centred on the effect: its host position, for the renderer to project. */
  anchor: [number, number, number] | null;
  pos: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  /** 16 parameter values. */
  p: Float32Array;
  /** Three colours, rgb each, padded to 12. */
  c: Float32Array;
  /** seconds, u, seed, alpha. */
  t: [number, number, number, number];
  add: number;
  aspect: number;
  /** Screen shapes: the host length of one effect unit, which the renderer projects at `pos` into what GLSL reads as UNIT. */
  unit?: number;
}
export interface TextItem extends Standing, Styled {
  kind: 'text';
  text: string;
  family: string;
  weight: number;
  outline: number;
  pos: [number, number, number];
  /** Unit right and up, scaled to the cap height. The renderer widens `u` by the text's own aspect. */
  u: [number, number, number];
  v: [number, number, number];
  rgba: [number, number, number, number];
}
/** A draw-sized packet, independent of particle count. See field.ts for the uniform layout. */
export interface FieldItem extends Standing, Styled { kind: 'field'; count: number; contact?: readonly number[]; data: Float32Array; path?: import('./field-paths.ts').FieldPath }
export type { MeshItem } from './mesh.ts';
export type { VolumeItem } from './volume.ts';
export type DrawItem = import('./volume.ts').VolumeItem | import('./mesh.ts').MeshItem | MarksItem | RibbonItem | ShapeItem | TextItem | FieldItem;
export interface LightItem { x: number; y: number; z: number; r: number; g: number; b: number; intensity: number; radius: number }

/** Per-play motion preference for hosts that need it. Keep the shared and baked light records plain. */
export const reducedLights = new WeakSet<LightItem>();

/** Where an effect layer sits in the host: origin, scale, the plane positions map onto and the plane marks face. */
export class Place {
  ox = 0; oy = 0; oz = 0; s = 1;
  bxx = 1; bxy = 0; bxz = 0; byx = 0; byy = 1; byz = 0; bnx = 0; bny = 0; bnz = 1;
  fxx = 1; fxy = 0; fxz = 0; fyx = 0; fyy = 1; fyz = 0;
  /** Marks and shapes placed here lie flat on the ground. */
  lying = false;
  /** Height of the floor the effect stands on, along the ground normal; null when it has no ground layers. */
  floor: number | null = null;

  /** Positions on `view`, ground, or upright world plane, turned by `rot`; marks face the camera unless `flat`. */
  set(view: View, ground: boolean, flat: boolean, rot: number, ox: number, oy: number, oz: number, s: number, upright = false): this {
    const ax = ground || upright ? view.groundX : view.right;
    const ay = upright ? view.groundN : ground ? view.groundY : view.up;
    const an = upright ? [-view.groundY[0], -view.groundY[1], -view.groundY[2]] as const : ground ? view.groundN : view.normal;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    this.ox = ox; this.oy = oy; this.oz = oz; this.s = s;
    this.bxx = ax[0] * c + ay[0] * sn; this.bxy = ax[1] * c + ay[1] * sn; this.bxz = ax[2] * c + ay[2] * sn;
    this.byx = ay[0] * c - ax[0] * sn; this.byy = ay[1] * c - ax[1] * sn; this.byz = ay[2] * c - ax[2] * sn;
    this.bnx = an[0]; this.bny = an[1]; this.bnz = an[2];
    this.lying = ground && flat && !upright;
    if (flat || (!ground && !upright)) {
      this.fxx = this.bxx; this.fxy = this.bxy; this.fxz = this.bxz;
      this.fyx = this.byx; this.fyy = this.byy; this.fyz = this.byz;
    } else {
      this.fxx = view.right[0]; this.fxy = view.right[1]; this.fxz = view.right[2];
      this.fyx = view.up[0]; this.fyy = view.up[1]; this.fyz = view.up[2];
    }
    return this;
  }

  /**
   * Move, turn and stretch what is placed here, in its own frame: one part of an effect, when the game asked
   * (PartStyle.offset, rotation, stretch). Marks that lie in the plane turn and stretch with it; marks that face
   * the camera keep their own shape and only their places change.
   */
  shift(dx: number, dy: number, rot: number, sx: number, sy: number): this {
    const same = this.fxx === this.bxx && this.fxy === this.bxy && this.fxz === this.bxz && this.fyx === this.byx && this.fyy === this.byy && this.fyz === this.byz;
    this.ox += this.s * (this.bxx * dx + this.byx * dy);
    this.oy += this.s * (this.bxy * dx + this.byy * dy);
    this.oz += this.s * (this.bxz * dx + this.byz * dy);
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const xx = (this.bxx * c + this.byx * sn) * sx; const xy = (this.bxy * c + this.byy * sn) * sx; const xz = (this.bxz * c + this.byz * sn) * sx;
    const yx = (this.byx * c - this.bxx * sn) * sy; const yy = (this.byy * c - this.bxy * sn) * sy; const yz = (this.byz * c - this.bxz * sn) * sy;
    this.bxx = xx; this.bxy = xy; this.bxz = xz; this.byx = yx; this.byy = yy; this.byz = yz;
    if (same) {
      this.fxx = xx; this.fxy = xy; this.fxz = xz; this.fyx = yx; this.fyy = yy; this.fyz = yz;
    }
    return this;
  }
}

export class Frame {
  /** Optional scene light from the game's profile, '#rrggbb', for renderers that model ambient lighting. */
  declare ambient?: string;
  /** Transient policy during construction only. Removed before the frame leaves the player. */
  declare reach?: import('./reach.ts').Reach;
  /** Remaining ray-march slots, only present when requested by a volume renderer. */
  declare volumeSlots?: number;
  declare volumeStart?: number;
  declare volumeQuality?: readonly [number, number];
  declare flatParticles?: boolean;
  declare flatSolids?: boolean;
  /** Three.js can place authored paths and shapes in space even while particle assets are warming up. */
  declare spatialRibbons?: boolean;
  declare skipPaths?: boolean;
  declare lazyPaths?: boolean;
  declare deferSpatial?: boolean;
  declare needsSpatial?: boolean;
  marks = new Float32Array(MARK_FLOATS * 1024);
  markCount = 0;
  /** Final ceiling even if a callback replaces an emitter after the frame was budgeted. */
  markLimit = Infinity;
  verts = new Float32Array(RIBBON_FLOATS * 1024);
  vertCount = 0;
  items: DrawItem[] = [];
  lights: LightItem[] = [];
  /** Scene light references are not effect emissions; do not feed them back into the host's light pool. */
  declare sheetLights?: readonly LightItem[];
  declare sheetLightLimit?: number;
  declare contact?: import('./ground.ts').GroundContact;
  /** Art pixel size, edge softness, outline width, and the ink colour, for the shaders' style uniforms. */
  style: [number, number, number, number] = [0, 1, 0, 0];
  ink: [number, number, number] = [0, 0, 0];
  /**
   * The art style of the play being drawn, when it is not the frame's. The player sets it before each play's layers;
   * marks and ribbon pieces added while it is set carry it, and never join a run drawn in another style.
   */
  art: Art | null = null;
  /** As `art`, for what is being drawn now: its blend, the picture its marks are drawn from, and its clip area. */
  blend: 'multiply' | 'screen' | null = null;
  tex: Picture | null = null;
  clip: ClipArea | null = null;
  /** The ground's normal in host space, for hosts with a depth buffer (see Standing). */
  ground: [number, number, number] = [0, 0, 1];

  begin(): void {
    if (this.reach) delete this.reach;
    if (this.volumeSlots !== undefined) delete this.volumeSlots;
    if (this.volumeQuality) delete this.volumeQuality;
    if (this.contact) delete this.contact;
    if (this.deferSpatial) delete this.deferSpatial;
    if (this.needsSpatial) delete this.needsSpatial;
    if (this.lazyPaths) delete this.lazyPaths;
    if (this.skipPaths) delete this.skipPaths;
    if (this.flatParticles) delete this.flatParticles;
    if (this.flatSolids) delete this.flatSolids;
    if (this.spatialRibbons !== undefined) delete this.spatialRibbons;
    this.markCount = 0;
    this.vertCount = 0;
    this.items.length = 0;
    this.lights.length = 0;
    this.art = null;
    this.blend = null;
    this.tex = null;
    this.clip = null;
  }

  /** Whether `last` was drawn in the state set now (art, blend, picture, clip), so more can join its run. */
  private same(last: Styled): boolean {
    return (last.art ?? null) === this.art && (last.blend ?? null) === this.blend && (last.tex ?? null) === this.tex && (last.clip ?? null) === this.clip;
  }

  /** Give a new item the state set now. Ordinary items get no extra fields at all. */
  stamp<T extends Styled>(item: T): T {
    if (this.art) item.art = this.art;
    if (this.blend) item.blend = this.blend;
    if (this.tex) item.tex = this.tex;
    if (this.clip) item.clip = this.clip;
    return item;
  }

  /** Add one mark. Positions and size are in effect units; (wx, wy, wz) is an extra shift in host units. */
  mark(
    pl: Place, x: number, y: number, z: number, size: number, aspect: number, rot: number, shape: number,
    r: number, g: number, b: number, a: number, soft: number, param: number, add: number, outline: number,
    rand: number, u: number, wx = 0, wy = 0, wz = 0,
  ): void {
    // Written as "not above", so a NaN alpha or size (a curve that divided by zero) is skipped too.
    if (!(a > 0.003) || !(size > 0) || this.markCount >= this.markLimit) return;
    if ((this.markCount + 1) * MARK_FLOATS > this.marks.length) {
      const next = new Float32Array(this.marks.length * 2);
      next.set(this.marks);
      this.marks = next;
    }
    const m = this.marks;
    const o = this.markCount * MARK_FLOATS;
    const s = pl.s;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const hl = size * aspect * s;
    const hw = size * s;
    m[o] = pl.ox + wx + s * (pl.bxx * x + pl.byx * y + pl.bnx * z);
    m[o + 1] = pl.oy + wy + s * (pl.bxy * x + pl.byy * y + pl.bny * z);
    m[o + 2] = pl.oz + wz + s * (pl.bxz * x + pl.byz * y + pl.bnz * z);
    m[o + 3] = shape;
    m[o + 4] = (pl.fxx * c + pl.fyx * sn) * hl;
    m[o + 5] = (pl.fxy * c + pl.fyy * sn) * hl;
    m[o + 6] = (pl.fxz * c + pl.fyz * sn) * hl;
    m[o + 7] = soft;
    m[o + 8] = (pl.fyx * c - pl.fxx * sn) * hw;
    m[o + 9] = (pl.fyy * c - pl.fxy * sn) * hw;
    m[o + 10] = (pl.fyz * c - pl.fxz * sn) * hw;
    m[o + 11] = param;
    m[o + 12] = r; m[o + 13] = g; m[o + 14] = b; m[o + 15] = a;
    m[o + 16] = add; m[o + 17] = outline; m[o + 18] = rand; m[o + 19] = u;
    const last = this.items[this.items.length - 1];
    if (last && last.kind === 'marks' && last.first + last.count === this.markCount && last.lying === pl.lying && last.floor === pl.floor && this.same(last)) last.count += 1;
    else this.items.push(this.stamp<MarksItem>({ kind: 'marks', first: this.markCount, count: 1, lying: pl.lying, floor: pl.floor }));
    this.markCount += 1;
  }

  /** Add one ribbon vertex in host space. `side` is -1 or 1 across the width. */
  vert(x: number, y: number, z: number, add: number, s: number, side: number, soft: number, r: number, g: number, b: number, a: number): void {
    if ((this.vertCount + 1) * RIBBON_FLOATS > this.verts.length) {
      const next = new Float32Array(this.verts.length * 2);
      next.set(this.verts);
      this.verts = next;
    }
    const m = this.verts;
    const o = this.vertCount * RIBBON_FLOATS;
    m[o] = x; m[o + 1] = y; m[o + 2] = z; m[o + 3] = add;
    m[o + 4] = s; m[o + 5] = side; m[o + 6] = soft; m[o + 7] = 0;
    m[o + 8] = r; m[o + 9] = g; m[o + 10] = b; m[o + 11] = a;
    const last = this.items[this.items.length - 1];
    if (last && last.kind === 'ribbon' && last.first + last.count === this.vertCount && this.same(last)) last.count += 1;
    else this.items.push(this.stamp<RibbonItem>({ kind: 'ribbon', first: this.vertCount, count: 1 }));
    this.vertCount += 1;
  }
}
