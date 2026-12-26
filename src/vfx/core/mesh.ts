import { at, clamp01, TAU } from './curve.ts';
import type { ShapeItem, Standing, Styled } from './frame.ts';
import type { Run } from './layers.ts';
import { MESH_VERTICES, meshGeometry } from './mesh-geometry.ts';
import type { SolidSpec } from './mesh-solids.ts';
import type { MeshKind } from './mesh-geometry.ts';
import { addOf, bounced, FLIGHT, placed } from './part.ts';
import type { Mods } from './part.ts';
import { hash01 } from './rng.ts';
import type { Curve, LayerTiming, Look, PostSpec, Rgb, Role, Vec3 } from './types.ts';

/** Ground-local axes (default): right, away, height. With `space: 'view'`: right, up, toward viewer. Sizes are radii (height for pillars and spikes). */
export interface MeshSpec extends LayerTiming {
  name: string;
  geometry: MeshKind | SolidSpec;
  size: Curve;
  count?: number;
  pos?: Vec3 | ((u: number) => Vec3);
  /** Relative spread of size, launch and rotation, 0..1. */
  variation?: number;
  /** Radial starting distance. */
  radius?: Curve;
  /** Outward and upward speed in units/s, downward acceleration in units/s². */
  speed?: number;
  lift?: number;
  gravity?: number;
  drag?: number;
  /** Radians and radians/s. */
  tilt?: Curve;
  rot?: Curve;
  spin?: number;
  color?: Role;
  color2?: Role;
  color3?: Role;
  alpha?: Curve;
  /** Threshold over scrolling object-space noise, 0 intact, 1 gone. */
  erode?: Curve;
  rim?: number;
  emissive?: number;
  fallback: NonNullable<PostSpec['fallback']>;
}

export interface MeshItem extends Styled, Standing {
  kind: 'mesh';
  geometry: MeshKind | SolidSpec;
  count: number;
  /** The host requested a camera-facing outline, still charged at the full solid's cost. */
  silhouette?: boolean;
  vertices: number;
  /** Three basis columns, each padded with one component of the translation. */
  instances: Float32Array;
  colors: [Rgb, Rgb, Rgb];
  alpha: number;
  add: number;
  rim: number;
  erode: number;
  age: number;
  seed: number;
  firstLight: number;
  lightCount: number;
  fallback?: ShapeItem;
}

export function meshBatch(spec: MeshSpec, look: Look, m: Mods, density: number) {
  const kind = spec.geometry;
  const vertices = typeof kind === 'string' ? MESH_VERTICES[kind] : meshGeometry(kind).length / 6;
  const flying = kind === 'shards' || kind === 'chunks';
  const amount = (spec.count ?? 1) * density * m.density;
  const count = amount > 0 ? Math.min(4096, Math.max(1, Math.round(amount))) : 0;
  const instances = new Float32Array(count * 12);
  const colors: MeshItem['colors'] = [look.rgb[spec.color ?? 'primary'], look.rgb[spec.color2 ?? 'secondary'], look.rgb[spec.color3 ?? 'accent']];
  const add = addOf(look, clamp01(spec.emissive ?? 0.25) * look.glow);
  const variation = clamp01(spec.variation ?? (flying || count > 1 ? 0.36 : 0));
  const ground = spec.space !== 'view';
  return (run: Run, u: number, age: number, seed: number, size: number, alpha: number): MeshItem | undefined => {
    const erode = clamp01(at(spec.erode, u, 0));
    if (!count || !(size > 0) || !(alpha > 0.003) || erode >= 1) return;
    const [ox, oy, oz] = typeof spec.pos === 'function' ? spec.pos(u) : (spec.pos ?? [0, 0, 0]);
    // Flat hosts: elevate ground meshes 30 degrees. Keep view meshes un-squashed and upright in 3D.
    const flat = run.view.groundN[2] === 1 && run.view.normal[2] === 1;
    const pl = placed(run, ground, true, m, !ground && !flat);
    const silhouette = typeof kind !== 'string' && (flat || !!run.frame.flatSolids);
    const sign = run.view.up[1];
    const x: Vec3 = ground && flat ? [pl.bxx, pl.bxy * 0.5, -pl.bxy * sign * Math.sqrt(0.75)] : [pl.bxx, pl.bxy, pl.bxz];
    const y: Vec3 = ground && flat ? [pl.byx, pl.byy * 0.5, -pl.byy * sign * Math.sqrt(0.75)] : [pl.byx, pl.byy, pl.byz];
    const z: Vec3 = ground && flat ? [0, sign * Math.sqrt(0.75), 0.5] : [pl.bnx, pl.bny, pl.bnz];
    const sx = Math.hypot(pl.bxx, pl.bxy, pl.bxz);
    const gyLen = ground ? (Math.hypot(run.view.groundY[0], run.view.groundY[1], run.view.groundY[2]) || 1) : 1;
    const sy = Math.hypot(pl.byx, pl.byy, pl.byz) / gyLen;
    const radius = at(spec.radius, u, kind === 'spikes' && count > 1 ? size : 0);
    const turn = at(spec.rot, u, 0) + TAU * hash01(seed, 9) * variation;
    const tilt = at(spec.tilt, u, 0);
    const speed = spec.speed ?? (flying ? 1 : 0);
    const lift = spec.lift ?? (flying ? 1.5 : 0);
    const gravity = -(spec.gravity ?? (flying ? 4 : 0)) * look.gravity;
    const wind = flying || speed || lift || gravity ? look.wind : 0;
    const drag = Math.max(0, spec.drag ?? 0);
    const travel = drag > 0.0001 ? (1 - Math.exp(-drag * age)) / drag : age;
    const accel = drag > 0.0001 ? (age - travel) / drag : age * age * 0.5;
    for (let i = 0; i < count; i++) {
      const jitter = (n: number): number => variation * (hash01(seed, i, n) * 2 - 1);
      const theta = turn + TAU * (i + jitter(0) * 0.48) / count;
      const dx = Math.cos(theta), dy = Math.sin(theta);
      const r = radius * (1 + jitter(1) * 0.5);
      const v = speed * (1 + jitter(2)), vz = lift * (1 + jitter(3));
      let px = ox + dx * (r + travel * v) + wind * accel;
      let py = oy + dy * (r + travel * v);
      let pz = oz + vz * travel + gravity * accel;
      if (look.floor && (vz || gravity || flying)) {
        bounced(ox + dx * r, oz, v * dx, vz, wind, gravity, drag, age, look.floor);
        px = FLIGHT.x; pz = FLIGHT.y;
        bounced(oy + dy * r, oz, v * dy, vz, 0, gravity, drag, age, look.floor);
        py = FLIGHT.x;
      }
      const spin = (spec.spin ?? (flying ? 6 : 0)) * age * (1 + jitter(4));
      const a = theta + spin * 0.63, b = tilt + spin + (flying ? TAU * jitter(5) : 0);
      const c = Math.cos(a), s = Math.sin(a), t = Math.cos(b), h = Math.sin(b);
      const scale = size * pl.s * (1 + 0.8 * jitter(6));
      const aspect = 1 + jitter(7) * 0.5;
      const offset = i * 12;
      for (const k of [0, 1, 2] as const) {
        if (silhouette) {
          // Keep the anchor and tilt, preserve part/play stretch, and never turn the cutout edge-on.
          const right = run.view.right[k] * sx, up = run.view.up[k] * sy * (flat && ground ? Math.sqrt(0.75) : 1);
          instances[offset + k] = scale * (right * t - up * h);
          instances[offset + 4 + k] = -scale * run.view.normal[k];
          instances[offset + 8 + k] = scale * (right * h + up * t);
        } else {
          const right = x[k] * c + y[k] * s;
          instances[offset + k] = scale * (right * t - z[k] * h);
          instances[offset + 4 + k] = scale * (y[k] * c - x[k] * s) * aspect;
          instances[offset + 8 + k] = scale * (right * h + z[k] * t);
        }
        instances[offset + 4 * k + 3] = (k === 0 ? pl.ox : k === 1 ? pl.oy : pl.oz) + pl.s * (x[k] * px + y[k] * py + z[k] * pz);
      }
    }
    const item = run.frame.stamp<MeshItem>({ kind: 'mesh', geometry: kind, count, vertices: count * vertices, instances,
      firstLight: 0, lightCount: 0, colors, alpha, add, rim: spec.rim ?? 0.45, erode, age, seed: hash01(seed, 13) });
    if (silhouette) item.silhouette = true;
    return item;
  };
}
