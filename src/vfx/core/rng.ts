// Seeded random numbers. Integer maths only, so every engine gives the same stream.
import type { RngLike } from './types.ts';

const BITS = new DataView(new ArrayBuffer(8));

/**
 * A number as the 32-bit integer the generators start from. An integer that fits in 32 bits, signed or unsigned, is
 * read exactly as it always was (`x | 0`), so every integer seed keeps its stream; -1 and 2^32 - 1 are one bit
 * pattern and so one stream. Any other finite number (a fraction, or an integer beyond 32 bits) is mixed from all 64
 * bits of its value, so 0.25 and 0.75, or 1 and 2^32 + 1, start different streams. A number that is not finite is 0.
 */
function bits32(x: number): number {
  if ((x | 0) === x || x >>> 0 === x) return x | 0;
  if (!Number.isFinite(x)) return 0;
  BITS.setFloat64(0, x);
  let h = BITS.getUint32(0) ^ 0x6a09e667;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = (h ^ (h >>> 16) ^ BITS.getUint32(4)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/** Mix up to four numbers into one unsigned 32-bit hash. Integers are read as 32-bit values (see bits32). */
export function hash(a: number, b = 0, c = 0, d = 0): number {
  let h = 0x9e3779b9 ^ Math.imul(bits32(a), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) ^ Math.imul(bits32(b), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39) ^ Math.imul(bits32(c), 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) ^ Math.imul(bits32(d), 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Hash to a float in [0, 1). */
export function hash01(a: number, b = 0, c = 0, d = 0): number {
  return hash(a, b, c, d) / 4294967296;
}

export class Rng implements RngLike {
  private s = 1;

  constructor(seed = 1) {
    this.reset(seed);
  }

  reset(seed: number): this {
    this.s = bits32(seed) || 0x6d2b79f5;
    return this;
  }

  /** Float in [0, 1). */
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  angle(): number {
    return this.next() * 6.283185307179586;
  }

  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }
}

/** Smooth value noise in 1D, range -1..1, for wobble and jitter. */
export function noise1(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash01(i, seed) * 2 - 1;
  const b = hash01(i + 1, seed) * 2 - 1;
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}
