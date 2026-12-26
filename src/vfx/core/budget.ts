// Per-player limits. The player keeps its clocks, draw order and handles; only the number of marks an emitter
// may draw changes. In particular, a quality change never rebuilds an effect or replays a running simulation.
import { MAX_SHEET_LIGHTS } from './flipbook-glsl.ts';
import { maxOf } from './curve.ts';
import { FIELD_ADD, FIELD_ALPHA, FIELD_PEAK } from './field.ts';
import type { Frame, MeshItem, ShapeItem } from './frame.ts';
import { MARK_FLOATS, RIBBON_FLOATS } from './glsl.ts';
import { hash } from './rng.ts';
import type { EffectDef, Handle, SpritesSpec, VfxOptions } from './types.ts';

/** One emitter's normal and current capacity. A custom simulation has no declared count. */
export class ParticleSlots {
  readonly count: number;
  limit: number;
  candidates: number;
  level = 1;
  /** A GPU draw submits even the not-yet-born instances, unlike a CPU mark run. */
  instanced = false;
  schedule?: { period: number; emit: number; window: number; life: number; rate: number };

  readonly at: number;
  readonly onStop: boolean;
  /** Last visible age of a finite shape replacement, relative to the same origin as at. */
  until = Infinity;

  constructor(count: number, at = 0, onStop = false) {
    this.at = at;
    this.onStop = onStop;
    this.count = this.candidates = this.limit = count;
  }

  reset(level: number): void {
    this.level = level;
    this.candidates = this.limit = this.count ? Math.max(1, Math.round(this.count * level)) : 0;
  }

  /** Estimate active birth cells, not the whole burst. Life is bounded by one period, so at most two
   * emission windows overlap. Do not evaluate user curves or callbacks a second time to predict clipping. */
  demand(play: Play): number {
    if (!this.schedule) return this.candidates;
    const { period, emit, window, life, rate } = this.schedule;
    const start = this.at + (this.onStop ? play.stopAge : 0);
    const time = (play.age - start) * rate;
    const end = Math.min(time, window, this.onStop || play.reversed ? Infinity : (play.stopAge - start) * rate);
    const begin = time - life;
    if (end <= begin) return 0;
    const last = period === Infinity ? 0 : Math.floor(time / period) * period;
    let cells = 0;
    for (let cycle = 0; cycle < 2; cycle++) {
      const at = cycle === 0 ? last : last - period;
      if (at < 0 && !play.seamless || at + emit <= begin || at === -Infinity) break;
      if (at > end) continue;
      if (emit <= 0) return this.candidates;
      const lo = Math.max(0, Math.floor((begin - at) * this.count / emit));
      const hi = Math.min(this.count, 1 + Math.floor((end - at) * this.count / emit));
      cells += Math.max(0, hi - lo);
    }
    return this.instanced && cells > 0 ? this.candidates : Math.min(this.candidates, cells);
  }

  private order?: number[];
  private swaps?: Map<number, number>;

  /** A lazy seeded shuffle. Take the same prefix at every age and limit, with no collisions or count-sized
   * allocation for a large burst. At full density keep the original draw order, including for alpha blending. */
  index(rank: number, seed: number, layer: number): number {
    if (this.limit >= this.count) return rank;
    const order = this.order ??= [];
    if (rank < order.length) return order[rank]!;
    const swaps = this.swaps ??= new Map();
    const pick = rank + hash(seed, layer, rank, 0x51ed) % (this.count - rank);
    const i = swaps.get(pick) ?? pick;
    swaps.set(pick, swaps.get(rank) ?? rank);
    swaps.delete(rank);
    order.push(i);
    return i;
  }
}

/** The full emission schedule is independent of the number of slots available this frame. */
export function spriteSchedule(spec: SpritesSpec, density: number, clock: { at: number; stop: boolean; loop: boolean; dur: number }, mods: { delay: number; rate: number }) {
  const byRate = spec.rate !== undefined;
  const period = byRate ? maxOf(spec.life) : clock.loop ? clock.dur : Infinity;
  const wanted = byRate ? (spec.rate ?? 0) * period : (spec.count ?? 1);
  const count = wanted > 0 && density > 0 ? Math.max(1, Math.round(wanted * density)) : 0;
  const particles = new ParticleSlots(count, clock.at + mods.delay, clock.stop);
  const emit = byRate ? period : Math.min(spec.emit ?? 0, period);
  const window = !clock.loop && byRate ? clock.dur : Infinity;
  particles.schedule = { period, emit, window, life: Math.min(period, maxOf(spec.life)), rate: mods.rate };
  return { particles, period, emit, window };
}

interface Play {
  readonly alive: boolean;
  readonly age: number;
  readonly stopAge: number;
  readonly reversed?: boolean;
  readonly cyclic: boolean;
  readonly seamless: boolean;
  readonly def: EffectDef;
  kill(): void;
  evict?(): void;
  readonly layers: readonly { particles?: ParticleSlots }[];
}

const limit = (n?: number): number => typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : Infinity;

/** Shared hysteresis for update-driven particle budgets and host frame intervals. */
export class FrameFeedback {
  private average = 0;
  private streak = 0;
  private trial = 0;
  private trialCost = 0;
  private recovery = 45;
  private readonly target: number;
  constructor(target: number) { this.target = target; }
  /** update() receives seconds. Bound the effect of long pauses and never use wall time in a replay. */
  step(dt: number, canDrop: boolean, canRaise: boolean): number {
    if (this.target === Infinity || !(dt > 0) || !Number.isFinite(dt)) return 0;
    const ratio = Math.min(2, dt * 1000 / this.target);
    this.average += (ratio - this.average) * (this.average === 0 ? 1 : 0.125);
    if (this.average > 1.05) this.streak = Math.max(0, this.streak) + 1;
    else if (this.average < 0.9) this.streak = Math.min(0, this.streak) - 1;
    else this.streak = 0;
    // A raise is a trial: if it quickly forces a drop, the low cost at the old level was not spare
    // capacity. Back off retries until the load really drops, or the higher level proves sustainable.
    if (this.trial > 0 && --this.trial === 0) this.recovery = 45;
    if (this.average < this.trialCost * 0.85) this.recovery = 45;
    if (canDrop && this.streak >= 6) {
      this.recovery = this.trial > 0 ? Math.min(2880, this.recovery * 4) : 45;
      this.trial = 0;
      this.streak = 0;
      return -1;
    } else if (canRaise && this.streak <= -this.recovery) {
      this.trialCost = this.average;
      this.trial = 45;
      this.streak = 0;
      return 1;
    }
    return 0;
  }
}

export class Budget {
  readonly effects: number;
  readonly volumes?: number;
  readonly particles: number;
  private readonly brightness: number;
  readonly sheetLights: number;
  private readonly target: number;
  private readonly feedback: FrameFeedback;
  private fieldScale = 1;
  level = 1;
  private readonly hits: ParticleSlots[] = [];
  private readonly background: ParticleSlots[] = [];

  constructor(options: NonNullable<VfxOptions['budget']>) {
    this.effects = Math.floor(limit(options.effects));
    const volumes = limit(options.volumes);
    if (volumes !== Infinity) this.volumes = Math.floor(volumes);
    this.particles = Math.floor(limit(options.particles));
    this.brightness = limit(options.brightness);
    this.sheetLights = Math.min(MAX_SHEET_LIGHTS, Math.floor(limit(options.sheetLights)));
    this.target = limit(options.frameMs) || Infinity;
    this.feedback = new FrameFeedback(this.target);
  }

  private building = 0;

  /** Reserve before a build can re-enter play. Only a successful short one-shot can replace an existing play. */
  admit(plays: readonly Play[], def: EffectDef | undefined, build: () => Handle): Handle | undefined {
    const free = this.effects - this.building;
    let victim: Play | undefined;
    if (plays.length >= free && this.active(plays) >= free) {
      if (this.building || !def || def.timing !== 'once' || def.category === 'ambient' || def.duration > 1) return;
      for (const play of plays) {
        if (!play.alive) continue;
        if (play.cyclic || play.def.category === 'ambient') { victim = play; break; }
        if (play.def.timing === 'once' && play.def.duration > 1) victim ??= play;
      }
      if (!victim) return;
    }
    this.building++;
    try {
      const handle = build();
      if (handle.alive && victim && this.active(plays) > this.effects) {
        if (victim.evict) victim.evict();
        else victim.kill();
      }
      return handle;
    } finally {
      this.building--;
    }
  }

  active(plays: readonly Play[]): number {
    if (this.effects === Infinity) return plays.length;
    let live = 0;
    for (const play of plays) if (play.alive) live++;
    return live;
  }

  step(dt: number): void {
    this.level += this.feedback.step(dt, this.level > .25, this.level < 1) * .25;
  }

  /** A draw callback may restyle a later play after prepare. Keep its reservations until the next split. */
  replace(previous: Play['layers'], layers: Play['layers']): void {
    if (this.particles === Infinity && this.target === Infinity && this.fieldScale === 1) return;
    for (let i = 0; i < layers.length; i++) {
      const p = layers[i]?.particles;
      if (!p) continue;
      p.reset(p.instanced ? this.level * this.fieldScale : this.level);
      if (this.particles !== Infinity) p.limit = Math.min(p.limit, previous[i]?.particles?.limit ?? 0);
    }
  }

  /** Split the available slots before drawing, independently of camera depth, art style and layer batching. */
  prepare(plays: readonly Play[], fields = 1): void {
    if (this.particles === Infinity && this.target === Infinity && fields === 1 && this.fieldScale === 1) return;
    this.fieldScale = fields;
    const { hits, background, level } = this;
    // Scale the ceiling too. If demand is far above the hard limit, scaling demand alone would save no work.
    const capacity = this.particles === 0 ? 0 : Math.max(1, Math.floor(this.particles * level));
    let known = 0, sims = 0, active = 0;
    for (const play of plays) {
      for (const layer of play.layers) {
        const p = layer.particles;
        if (!p || !p.count) continue;
        p.reset(p.instanced ? level * fields : level);
        const age = play.age - (p.onStop ? play.stopAge : 0);
        if (age + 1e-9 < p.at || age > p.until) { p.limit = 0; continue; }
        if (p.count === Infinity) sims++;
        else known += p.limit;
        active++;
      }
    }
    if (capacity === Infinity || (!sims && known <= capacity)) return;
    // Unknown sim demand alone must not shuffle a partially emitted layer that fits in full.
    const contested = known + sims * Math.max(1, Math.floor(capacity / active)) > capacity;
    known = 0;
    for (const play of plays) {
      const group = play.cyclic || play.def.category === 'ambient' ? background : hits;
      for (const layer of play.layers) {
        const p = layer.particles;
        if (!p?.limit) continue;
        if (contested) p.limit = p.demand(play);
        if (!p.limit) continue;
        if (p.count !== Infinity) known += p.limit;
        group.push(p);
      }
    }
    // Reserve a fair share for opaque sims, or all the spare room if that is more. The pen enforces the limit
    // even for a sim that ignores density. No guesses based on a previous draw: a second camera gets the same marks.
    const emitters = hits.length + background.length;
    if (sims) {
      const share = Math.max(1, Math.floor(capacity / emitters), Math.floor((capacity - known) / sims));
      for (const group of [hits, background]) {
        for (const p of group) if (p.count === Infinity) p.limit = share;
      }
      known += share * sims;
    }
    if (known > capacity) {
      // Keep a mark in each layer if possible. Spend the rest on hits first, proportionally within each tier.
      const floor = capacity >= emitters ? 1 : 0;
      let left = capacity - emitters * floor;
      left = this.divide(hits, left, floor);
      this.divide(background, left, floor);
    }
    hits.length = background.length = 0;
  }

  private divide(group: ParticleSlots[], left: number, floor: number): number {
    let demand = 0;
    for (const p of group) demand += p.limit - floor;
    if (left >= demand) return left - demand;
    // Round cumulative shares, not each emitter's independently. Remainders go to later emitters first.
    let sum = 0;
    let spent = 0;
    for (const p of group) {
      sum += p.limit - floor;
      const next = Math.floor(sum * left / demand);
      p.limit = floor + next - spent;
      spent = next;
    }
    return 0;
  }

  /** Measure only submitted light, before projection. All renderers consume the same attenuated frame. */
  finish(frame: Frame): Frame {
    if (this.brightness === Infinity) return frame;
    const { marks, verts, lights, items } = frame;
    let total = 0;
    for (const light of lights) total += light.intensity;
    for (const item of items) {
      if (item.kind === 'field') total += item.count * item.data[FIELD_PEAK]! * item.data[FIELD_ALPHA]! * item.data[FIELD_ADD]!;
      if (item.kind === 'mesh') {
        // A host draws the mesh or its stand-in, never both: count the brighter of the two.
        const solid = item.add > 0 ? item.count * item.alpha * item.add : 0;
        const flat = item.fallback && item.fallback.add > 0 ? item.fallback.t[3] * item.fallback.add : 0;
        total += Math.max(solid, flat);
      }
      if (item.kind === 'volume' && !item.sheet && item.fallback.add > 0) total += item.fallback.t[3] * item.fallback.add;
      if (item.kind === 'shape' && item.add > 0) total += item.t[3] * item.add;
    }
    for (let i = 0; i < frame.markCount * MARK_FLOATS; i += MARK_FLOATS) {
      if (marks[i + 16]! > 0) total += marks[i + 15]! * marks[i + 16]!;
    }
    // Ribbon strips are emitted as four triangles (12 vertices) per segment, all at the same alpha and add.
    for (let i = 0; i < frame.vertCount * RIBBON_FLOATS; i += 12 * RIBBON_FLOATS) {
      if (verts[i + 3]! > 0) total += verts[i + 11]! * verts[i + 3]!;
    }
    // Not `total <= brightness`: a NaN from an effect's own curve must leave the frame alone, not spread to every item.
    if (!(total > this.brightness)) return frame;
    const gain = this.brightness / total;
    // The usual blend splits alpha between ordinary coverage and added light. Fade the coverage
    // more slowly, but recombine so alpha * add still falls by exactly the requested gain.
    const coverage = Math.sqrt(gain);
    const scale = (add: number) => add >= 1 ? gain : add * gain + (1 - add) * coverage;
    const fade = (data: Float32Array, alpha: number, share: number) => {
      const add = data[share]!;
      if (!(add > 0)) return;
      const factor = scale(add);
      data[alpha] = data[alpha]! * factor;
      data[share] = factor > 0 ? add * gain / factor : 0;
    };
    for (const light of lights) light.intensity *= gain;
    for (const item of items) if (item.kind === 'field') fade(item.data, FIELD_ALPHA, FIELD_ADD);
    const dim = (item: ShapeItem | MeshItem): void => {
      if (!(item.add > 0)) return;
      const factor = scale(item.add);
      if (item.kind === 'mesh') item.alpha *= factor;
      else item.t[3] *= factor;
      item.add = factor > 0 ? item.add * gain / factor : 0;
    };
    for (const item of items) {
      if (item.kind === 'volume' && !item.sheet) dim(item.fallback);
      if (item.kind === 'shape') dim(item);
      else if (item.kind === 'mesh') {
        dim(item);
        if (item.fallback) dim(item.fallback);
      }
    }
    for (let i = 0; i < frame.markCount * MARK_FLOATS; i += MARK_FLOATS) fade(marks, i + 15, i + 16);
    for (let i = 0; i < frame.vertCount * RIBBON_FLOATS; i += RIBBON_FLOATS) fade(verts, i + 11, i + 3);
    return frame;
  }
}
