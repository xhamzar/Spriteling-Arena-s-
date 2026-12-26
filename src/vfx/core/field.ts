// The field vertex shader and the Canvas fallback read the same small array of vec4s. No particle storage.
import { impactFor, localFloor } from './ground.ts';
import { FIELD_PATH_NAMES } from './field-paths.ts';
import type { ParticleSlots } from './budget.ts';
import { at, maxOf, pick, TAU } from './curve.ts';
import type { FieldItem, Place } from './frame.ts';
import type { Run } from './layers.ts';
import { hash } from './rng.ts';
import type { Curve, FieldSpec, Look, Picture } from './types.ts';

export const FIELD_FLOATS = 4 * (23 + 17 * 2);
export const FIELD_ALPHA = 12 * 4;
export const FIELD_ADD = FIELD_ALPHA + 1;
export const FIELD_PEAK = 80;

/** Select a distinct vertex program; old packets and their shader need no path uniforms. */
export function spatialField(s: FieldSpec): boolean {
  return !!s.from3d || !!s.path || s.tilt !== undefined || s.gravityZ !== undefined || s.dragZ !== undefined || s.flow?.z !== undefined;
}

interface Settings {
  index: number; look: Look; top: boolean; vertical: boolean; ax: number; ay: number; drag: number;
  paint(u: number, rand: number, out: [number, number, number]): void;
  alphaOver: Curve; period: number; emit: number; turns: number;
  shape: number; soft: number; param: number; add: number; outline: number; solid: number;
  level: { a: number; size: number }; rotMode: NonNullable<FieldSpec['rot']>; picAspect: number;
  floor: Look['floor'] | null;
}

export function fieldPacket(s: FieldSpec, k: Settings) {
  const v = new Float32Array(FIELD_FLOATS);
  const f: NonNullable<FieldSpec['from']> = s.from ?? { shape: 'point' };
  const o = f.shape === 'line' ? f.from : f.at ?? [0, 0] as const;
  const w = f.shape === 'box' ? f.w : f.shape === 'line' ? f.to[0] - o[0] : 'r' in f ? f.r : 0;
  const h = f.shape === 'box' ? f.h : f.shape === 'line' ? f.to[1] - o[1] : 0;
  const rot = typeof k.rotMode === 'string' ? 0 : k.rotMode;
  const aspect = k.picAspect || s.aspect;
  const radialLift = k.top && (k.vertical || s.dir === undefined) ? k.look.lift : 0;
  v.set([
    0, 0, Number.isFinite(k.period) ? k.period : 0, k.emit, // 0 clock
    0, 0, 0, 0, // 1 seed halves, seamless turns, upright override
    ...o, w, h, // 2 origin and extent
    ['point', 'disc', 'ring', 'arc', 'box', 'line'].indexOf(f.shape), f.shape === 'arc' ? f.a0 : 0, f.shape === 'arc' ? f.a1 : TAU, radialLift,
    pick(s.life, 0), pick(s.life, 1), pick(s.speed, 0), pick(s.speed, 1), // 4
    k.vertical ? 0 : s.dir ?? 0, k.vertical ? TAU : s.spread ?? (s.dir === undefined ? 0 : 0.5), s.dir === undefined ? 1 : 0, k.drag,
    k.ax, k.ay, s.depth ?? 0, k.floor?.y ?? 0, // 6 contact is a slide, not a simulated collision
    s.flow?.strength ?? 0, 1 / Math.max(0.001, s.flow?.scale ?? 1), s.flow?.scroll ?? 1, k.floor ? 1 : 0,
    pick(s.orbit, 0), pick(s.orbit, 1), ...(s.pull?.to ?? [0, 0]), // 8
    pick(s.size, 0), pick(s.size, 1), pick(aspect, 0, 1), pick(aspect, 1, 1),
    pick(rot, 0), pick(rot, 1), pick(s.spin, 0), pick(s.spin, 1), // 10
    k.shape, k.soft, k.param, k.outline,
    0, k.add, k.solid, k.look.chunk, // 12 alpha, light share, theme
    0, 0, k.rotMode === 'velocity' ? 1 : k.rotMode === 'radial' ? 2 : 0, 0, // 13 fade, size, turn, upright
  ]);
  // Vec4s 20.zw, 21, 22 and the spare w lanes of the basis are reserved for 3D.
  const spatial = spatialField(s);
  const impact = spatial && impactFor(s, s);
  if (spatial) {
    const a = s.from3d;
    if (a) {
      const [x, y, z] = a.at ?? [0, 0, 0];
      v.set([x, y, a.shape === 'box' ? a.w : a.r, a.shape === 'sphere' ? 0 : a.h], 8);
      v[12] = a.shape === 'sphere' ? 6 : a.shape === 'cone' ? 7 : 8;
      v[82] = z; v[83] = a.shape === 'box' ? a.d : 0;
    }
    v.set([s.tilt ?? 0, (s.gravityZ ?? 0) * k.look.gravity, Math.max(0, s.dragZ ?? k.drag), s.flow?.z ?? 0], 84);
    v[88] = s.pathScale ?? 1;
    v[89] = s.tilt !== undefined ? 1 : 0;
    // Nonzero selects the spatial program. Distinguish identically sized path sets in frame digests.
    v[90] = s.path ? FIELD_PATH_NAMES.indexOf(s.path) + 2 : 1;
  }
  const rgb: [number, number, number] = [0, 0, 0];
  const last = Math.min(maxOf(s.life), k.period);
  return (run: Run, p: Place, slots: ParticleSlots, time: number, stop: number, fade: number,
    size: number, opacity: number, upright: number | null, picture: Picture | null, world = false) => {
    const count = Math.min(slots.limit, slots.count);
    if (!count || !(size > 0 && opacity > 0 && fade > 0) || time >= Math.min(stop, k.period === Infinity ? k.emit : Infinity) + last) return;
    // Between the bursts of a repeating field nothing is alive: submit nothing, so nothing is counted or drawn.
    if (Number.isFinite(k.period) && k.emit + last < k.period && time % k.period > k.emit + last) return;
    const seed = hash(run.seed, k.index);
    // Reduce steady seamless clocks before converting to float. Opposite ends of a sheet
    // then use identical sub-frame times even if a long-running layer has a short period.
    if (run.seamless && Number.isFinite(k.period) && time <= stop) {
      const loop = k.period * k.turns;
      if (time >= loop + (s.prewarm === false ? k.period : 0)) time = time % loop + (s.prewarm === false ? loop : 0);
    }
    v[0] = time; v[1] = Math.min(time, stop);
    v.set([seed & 65535, seed >>> 16, run.seamless ? k.turns : 0, upright === null ? 0 : 1], 4);
    v[FIELD_ADD] = k.add;
    v[FIELD_ALPHA] = opacity * (s.alpha ?? 1) * k.level.a;
    v[52] = fade; v[53] = size * k.level.size; v[55] = upright ?? 0;
    v.set([p.ox, p.oy, p.oz, p.s, p.bxx, p.bxy, p.bxz, 0, p.byx, p.byy, p.byz, 0,
      p.bnx, p.bny, p.bnz, 0, p.fxx, p.fxy, p.fxz, 0, p.fyx, p.fyy, p.fyz, 0], 56);
    const path = !run.frame.deferSpatial && !run.frame.skipPaths && s.path ? run.fieldPaths?.[s.path] : undefined;
    if (spatial) {
      const flat = run.frame.flatParticles && !path && !(s.path && run.frame.lazyPaths);
      v[90] = run.frame.deferSpatial || flat ? 0 : s.path && !run.frame.skipPaths ? FIELD_PATH_NAMES.indexOf(s.path) + 2 : 1;
      v[63] = path?.particles ?? 0; v[67] = path?.takes ?? 0;
      v[71] = k.look.wind; v[75] = k.look.lift; v[79] = k.look.gravity;
      v[91] = !world && run.view.normal[2] === 1 ? 1 : 0;
    }
    // Sample live curves once per layer, never per particle. Keep a conservative brightness bound.
    let peak = 0;
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      k.paint(u, 0, rgb);
      const a = at(k.alphaOver, u);
      peak = Math.max(peak, a * fade);
      v.set([...rgb, a, at(s.sizeOver, u), at(s.pull?.over, u, 0), 0, 0], 92 + 8 * i);
    }
    v[81] = s.prewarm === false ? 1 : 0;
    v[FIELD_PEAK] = k.solid > 0 ? Math.max(1, peak) : peak;
    const item = run.frame.stamp<FieldItem>({ kind: 'field', count, data: v, lying: p.lying, floor: p.floor });
    if (impact && world && run.frame.contact) {
      item.contact = [localFloor(run.frame.contact, p, run.ox, run.oy, run.oz), impact.bounce, impact.friction, impact.limit];
    }
    if (path) item.path = path;
    if (picture) item.tex = picture;
    run.frame.items.push(item);
  };
}
