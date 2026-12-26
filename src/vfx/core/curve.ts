// Curves: small pure functions of u in 0..1. Effects build motion from these instead of hand-rolled maths.
import type { Curve, Range, Rgb } from './types.ts';

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const TAU = 6.283185307179586;

export type Ease = (u: number) => number;

export const ease = {
  linear: (u: number): number => u,
  in: (u: number): number => u * u,
  out: (u: number): number => 1 - (1 - u) * (1 - u),
  inOut: (u: number): number => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)),
  inCubic: (u: number): number => u * u * u,
  outCubic: (u: number): number => 1 - (1 - u) ** 3,
  outQuint: (u: number): number => 1 - (1 - u) ** 5,
  outExpo: (u: number): number => (u >= 1 ? 1 : 1 - 2 ** (-10 * u)),
  /** Overshoots then settles. */
  outBack: (u: number): number => 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2,
  outElastic: (u: number): number =>
    u <= 0 ? 0 : u >= 1 ? 1 : 2 ** (-10 * u) * Math.sin((u * 10 - 0.75) * (TAU / 3)) + 1,
  smooth: (u: number): number => u * u * (3 - 2 * u),
} as const;

/** Read a curve at u. */
export function at(c: Curve | undefined, u: number, fallback = 1): number {
  if (c === undefined) return fallback;
  return typeof c === 'number' ? c : c(clamp01(u));
}

/** Pick from a range with a 0..1 random number. */
export function pick(r: Range | undefined, t: number, fallback = 0): number {
  if (r === undefined) return fallback;
  return typeof r === 'number' ? r : r[0] + (r[1] - r[0]) * t;
}

export function maxOf(r: Range): number {
  return typeof r === 'number' ? r : Math.max(r[0], r[1]);
}

/** From a to b, shaped by an ease. */
export function ramp(a: number, b: number, e: Ease = ease.linear): Ease {
  return (u) => a + (b - a) * e(u);
}

/** Straight lines through [u, value] points. */
export function keys(...points: readonly (readonly [number, number])[]): Ease {
  return (u) => {
    const first = points[0];
    if (!first) return 0;
    if (u <= first[0]) return first[1];
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      if (a && b && u <= b[0]) return lerp(a[1], b[1], (u - a[0]) / Math.max(1e-6, b[0] - a[0]));
    }
    const last = points[points.length - 1];
    return last ? last[1] : 0;
  };
}

/** Rise over the first `up` of the time, hold, fall over the last `down`. */
export function fade(up = 0.1, down = 0.3): Ease {
  return (u) => Math.min(up <= 0 ? 1 : clamp01(u / up), down <= 0 ? 1 : clamp01((1 - u) / down));
}

/** A single bump that peaks at `peak` and is zero at both ends. A peak of 0 or 1 is still 0 at u = 0 and u = 1. */
export function bump(peak = 0.5): Ease {
  return (u) => {
    if (u < peak) return peak > 0 ? ease.out(u / peak) : 0;
    if (peak >= 1 || (u <= 0 && peak <= 0)) return 0;
    return ease.out((1 - u) / (1 - peak));
  };
}

/** 1 until `from`, then falls to 0. */
export function fall(from = 0, e: Ease = ease.linear): Ease {
  return (u) => (u <= from ? 1 : 1 - e((u - from) / (1 - from)));
}

/** Repeating 0..1..0 pulse, `n` times across the span. */
export function pulse(n = 1): Ease {
  return (u) => 0.5 - 0.5 * Math.cos(u * n * TAU);
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** '#rrggbb' to channels in 0..1. */
export function hex(value: string): Rgb {
  const n = Number.parseInt(value.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
