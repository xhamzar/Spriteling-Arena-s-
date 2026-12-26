import type { Place } from './frame.ts';
import { hash01 } from './rng.ts';
import type { Curve, Particle, View } from './types.ts';

/** Derivative of noise1's smooth interpolation between its two seeded endpoints. */
export function noiseSlope(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  return 12 * f * (1 - f) * (hash01(i + 1, seed) - hash01(i, seed));
}

/** Arbitrary author curves expose values, not derivatives. Use a fixed interval in normalised life, never frame dt. */
export function pullSlope(curve: Curve, u: number, life: number): number {
  if (typeof curve === 'number') return 0;
  const lo = Math.max(0, u - 0.0001);
  const hi = Math.min(1, u + 0.0001);
  return (curve(hi) - curve(lo)) / ((hi - lo) * life);
}

/** Project velocity, not position: no camera translation or previous-frame state. No per-particle allocation. */
export function stretchMark(p: Particle, pl: Place, view: View, rate: number, amount: number, cap: number, vz = 0): void {
  const x = pl.bxx * p.vx + pl.byx * p.vy + pl.bnx * vz;
  const y = pl.bxy * p.vx + pl.byy * p.vy + pl.bny * vz;
  const z = pl.bxz * p.vx + pl.byz * p.vy + pl.bnz * vz;
  const dx = x * view.right[0] + y * view.right[1] + z * view.right[2];
  const dy = x * view.up[0] + y * view.up[1] + z * view.up[2];
  const speed = Math.hypot(dx, dy) * rate;
  if (!(speed > 1e-8)) return;
  // A flat mark already inherits the velocity basis (including all part transforms). A billboard on
  // the ground instead inherits the camera axes, so only that case needs an explicit change of basis.
  const inPlane = pl.fxx === pl.bxx && pl.fxy === pl.bxy && pl.fxz === pl.bxz &&
    pl.fyx === pl.byx && pl.fyy === pl.byy && pl.fyz === pl.byz;
  p.rot = inPlane ? Math.atan2(p.vy, p.vx) : Math.atan2(dy, dx);
  p.aspect *= Math.min(cap, 1 + amount * speed);
}
