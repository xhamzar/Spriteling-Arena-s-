// The flash limiter: at most three full-screen flashes in any one second (WCAG 2.3.1), whatever the effects ask for.
import type { FlashClock } from './layers.ts';

/** One start of a flash layer, on the system clock. */
export interface FlashStart { at: number; inst: Flasher; layer: number; k: number }

/** A playing effect, as the limiter sees it. */
export interface Flasher {
  readonly id: number;
  /** Played in reduced motion: it shows no flash and is not counted. */
  readonly reduced: boolean;
  readonly flashClocks: readonly FlashClock[];
  /** The decision already made for period `k` of flash layer `layer`, if any. */
  flashDecided(layer: number, k: number): boolean | undefined;
  flashDecide(layer: number, k: number, at: number, on: boolean): void;
  /** The clock went back to t: forget the decisions for flashes that start after it. */
  flashForget(t: number): void;
  /** Each start of its flash layers in (from, to] on the system clock, before the effect ends. */
  flashStarts(from: number, to: number, out: FlashStart[]): void;
}

/**
 * Every flash counts: each flash layer of every play, and each period of a looping one. Flashes are decided in the
 * order they start as the clock passes them (update, setTime, frame), whether or not a frame shows them, so what is
 * let through depends only on what was played and when: a seek decides exactly as stepping did. The clock going back
 * forgets the decisions after the new time; clear() forgets them all. An effect played in reduced motion shows no
 * flash and is not counted.
 */
export class FlashLimiter {
  /** False when the game switched the limiter off (VfxOptions.flashSafe: false). */
  private readonly safe: boolean;
  /** Start times (system clock) of the flashes let through, in order. */
  private readonly flashes: number[] = [];
  /** Every flash that starts up to this time has been decided. */
  private until = Number.NEGATIVE_INFINITY;
  private readonly list: FlashStart[] = [];

  constructor(safe: boolean) {
    this.safe = safe;
  }

  /** Whether period `k` of flash layer `layer` of `inst`, which starts at `at` on the system clock, may draw. */
  on(inst: Flasher, layer: number, k: number, at: number): boolean {
    if (inst.reduced) return false;
    if (!this.safe) return true;
    const known = inst.flashDecided(layer, k);
    if (known !== undefined) return known;
    // Not passed by the clock yet (it starts at the very time the clock stands at): decided now.
    const on = this.allow(at);
    inst.flashDecide(layer, k, at, on);
    return on;
  }

  /** Decide the flashes of `insts` that start in (from, to], in the order they start. */
  private decide(from: number, to: number, insts: readonly Flasher[]): void {
    const list = this.list;
    list.length = 0;
    for (const inst of insts) if (!inst.reduced && inst.flashClocks.length > 0) inst.flashStarts(from, to, list);
    list.sort((a, b) => a.at - b.at || a.inst.id - b.inst.id || a.layer - b.layer || a.k - b.k);
    for (const s of list) if (s.inst.flashDecided(s.layer, s.k) === undefined) s.inst.flashDecide(s.layer, s.k, s.at, this.allow(s.at));
    list.length = 0;
  }

  /** The clock stands at t: decide the flashes it passed (only the last minute of a longer jump), or forget those after t. */
  clock(t: number, insts: readonly Flasher[]): void {
    if (!this.safe || t === this.until) return;
    if (t < this.until) {
      const f = this.flashes;
      while (f.length > 0 && (f[f.length - 1] ?? 0) > t) f.pop();
      for (const inst of insts) inst.flashForget(t);
    } else this.decide(Math.max(this.until, t - 60), t, insts);
    this.until = t;
  }

  /** A play, a stop or a restyle can add flashes that start at or before the time the limiter has reached: decide them now. */
  catchUp(inst: Flasher): void {
    if (inst.reduced || !this.safe || this.until === Number.NEGATIVE_INFINITY) return;
    this.decide(this.until - 60, this.until, [inst]);
  }

  /** Let a flash that starts at `at` through when no one-second window (s - 1, s] holding it would then hold four. */
  private allow(at: number): boolean {
    const f = this.flashes;
    for (let i = -1; i < f.length; i += 1) {
      // The windows to check end at `at` itself or at a later flash less than a second after it.
      const end = i < 0 ? at : (f[i] ?? 0);
      if (end < at || end >= at + 1) continue;
      let n = 0;
      for (const g of f) if (g > end - 1 && g <= end) n += 1;
      if (n >= 3) return false;
    }
    let j = f.length;
    while (j > 0 && (f[j - 1] ?? 0) > at) j -= 1;
    f.splice(j, 0, at);
    // Kept in time order. At most three a second are let through, so this keeps well over a minute of them.
    if (f.length > 256) f.splice(0, f.length - 256);
    return true;
  }

  /** Nothing played before stays: a tool that replays one moment sees the same flash each time. */
  clear(): void {
    this.flashes.length = 0;
    this.until = Number.NEGATIVE_INFINITY;
  }
}
