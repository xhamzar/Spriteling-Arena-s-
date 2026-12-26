import type { Place } from './frame.ts';
import type { FieldSpec, SpritesSpec, Vec3 } from './types.ts';

export interface GroundPlane {
  /** World Y at X=Z=0. Omit for a parallel plane through each play's origin. */
  height?: number;
  normal?: Vec3;
}
export interface GroundContact { normal: Vec3; distance?: number }
export function groundPlane(plane?: GroundPlane): GroundContact {
  const [x, y, z] = plane?.normal ?? [0, 1, 0];
  const length = Math.hypot(x, y, z);
  const normal: Vec3 = y > 0 && Number.isFinite(length) ? [x / length, y / length, z / length] : [0, 1, 0];
  const height = plane?.height;
  return { normal, distance: height !== undefined && Number.isFinite(height) ? height * normal[1] : undefined };
}
export function elevation(n: Vec3, x: number, y: number, z: number) {
  return n[0] * x + n[1] * y + n[2] * z;
}
export function localFloor(plane: GroundContact, p: Place, x: number, y: number, z: number) {
  const n = plane.normal;
  return ((plane.distance ?? elevation(n, x, y, z)) - elevation(n, p.ox, p.oy, p.oz)) / Math.max(1e-8, p.s);
}

// A negative limit retires a particle after its last hop. Zero splats at first contact.
export const impacts = {
  sparks: { bounce: .53, friction: .29, limit: -2 },
  embers: { bounce: .24, friction: .56, limit: -1 },
  debris: { bounce: .44, friction: .42, limit: 3 },
  drops: { bounce: 0, friction: 1, limit: 0 },
};
export type Impact = typeof impacts.debris;
export function impactFor(s: SpritesSpec, field?: FieldSpec): Impact | undefined {
  const path = field?.path ?? s.flight?.path;
  if (path === 'vortex') return;
  if (path === 'fountain' || s.sprite === 'drop' || s.material === 'water') return impacts.drops;
  if (path === 'debris' || s.sprite === 'shard' || s.material === 'earth' || s.name === 'debris') return impacts.debris;
  if (path === 'sparks' || s.sprite === 'spark' || s.sprite === 'streak') return impacts.sparks;
  if (s.sheet === 'ember' || s.material === 'embers' || s.name === 'embers') return impacts.embers;
}
