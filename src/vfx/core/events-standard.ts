// Scheduled game cues, separate from an effect's own signals (which can also drive a sequence).
import { MAX_FADE } from './define.ts';
import { FIELD_ALPHA, FIELD_PEAK } from './field.ts';
import type { Frame } from './frame.ts';
import { MARK_FLOATS, RIBBON_FLOATS } from './glsl.ts';
import type { Run, Timed } from './layers.ts';
import type { createVfx } from './player.ts';
import type { Style } from './style.ts';
import type { EffectDef, StandardEvent, Theme } from './types.ts';

// Audited authored names. In particular, 'end' in a bouncing projectile ends its travel, not the play.
const names = {
  hit: 'impact', impact: 'impact', land: 'impact', landed: 'impact', strike: 'impact', bounce: 'impact',
  bite: 'impact', break: 'impact', crash: 'impact', detonate: 'impact', plunge: 'impact', splash: 'impact', pop: 'impact',
  arrive: 'arrive', arrived: 'arrive', appeared: 'reveal', emerge: 'reveal', reveal: 'reveal',
  gone: 'vanish', vanish: 'vanish', snap: 'snap', snapped: 'snap', catch: 'lit', lit: 'lit', end: 'travel-end',
  apart: 'apart', apex: 'apex', beat: 'beat', begin: 'begin', caught: 'caught', checked: 'checked', chord: 'chord',
  cleared: 'cleared', coiled: 'coiled', collect: 'collect', covered: 'covered', crest: 'crest', dark: 'dark',
  dried: 'dried', drop: 'drop', erupt: 'erupt', full: 'full', go: 'go', latch: 'latch', launch: 'launch',
  locked: 'locked', open: 'open', peak: 'peak', pulse: 'pulse', release: 'release', resume: 'resume', return: 'return',
  revived: 'revived', settled: 'settled', shrunk: 'shrunk', stacked: 'stacked', swap: 'swap', tick: 'tick', tied: 'tied',
  tuck: 'tuck', zero: 'zero',
} as const;

interface Play extends Run {
  id: number; start: number; prevAge: number; cyclic: boolean; st: Style; timed: Timed[];
}
interface Cue { name: string; at: number; stop: boolean }
interface Schedule { timed: Timed[]; cues: Cue[]; peak: number }
const schedules = new WeakMap<Play, Schedule>();
const referencePeaks = new WeakMap<EffectDef, WeakMap<Theme, number>>();
const reversedReferencePeaks = new WeakMap<EffectDef, WeakMap<Theme, number>>();

const contacts = new Set(['hit.light', 'hit.heavy', 'hit.crit', 'hit.blocked', 'bullet.impact', 'shield.hit', 'land', 'land.heavy']);

/** A hit marked by the author wins over hit-pause, then impact sounds and finally an impact's camera cue. */
function cuesOf(play: Play): Cue[] {
  const cues: Cue[] = [];
  for (const t of play.timed) {
    if (t.kind !== 'signal' || !t.name || !Object.hasOwn(names, t.name)) continue;
    const name = names[t.name as keyof typeof names];
    if (!cues.some(c => c.name === name && c.at === t.at && c.stop === (t.when === 'stop'))) {
      cues.push({ name, at: t.at, stop: t.when === 'stop' });
    }
  }
  // A hit sample alone may be a drum or a button click. Require a second indication of contact.
  const contact = play.def.category === 'impact' || play.def.events.some(name => contacts.has(name));
  for (const stop of [false, true]) {
    if (cues.some(c => c.name === 'impact' && c.stop === stop)) continue;
    const timed = play.timed.filter(t => (t.when === 'stop') === stop);
    let hits = timed.filter(t => (t.feel?.hitstop ?? 0) > 0);
    if (!hits.length && contact) hits = timed.filter(t => t.kind === 'sound' && !t.sound?.loop && (t.name === 'hit' || t.name === 'heavy'));
    if (!hits.length && play.def.category === 'impact') hits = timed.filter(t => t.kind === 'feel');
    for (const at of new Set(hits.map(t => t.at))) cues.push({ name: 'impact', at, stop });
  }
  return cues;
}

/** Approximate coverage in the reference camera. Marks and shapes store half axes; ribbons are triangles. */
function drawnArea(frame: Frame): number {
  const { marks: m, verts: v } = frame;
  let area = 0;
  for (let i = 0, o = 0; i < frame.markCount; i++, o += MARK_FLOATS) {
    const w = Math.hypot(m[o + 4]!, m[o + 5]!, m[o + 6]!);
    const h = Math.hypot(m[o + 8]!, m[o + 9]!, m[o + 10]!);
    area += 4 * w * h * m[o + 15]!;
  }
  for (let i = 0, a = 0; i + 2 < frame.vertCount; i += 3, a += 3 * RIBBON_FLOATS) {
    const b = a + RIBBON_FLOATS; const c = b + RIBBON_FLOATS;
    const cross = (v[b]! - v[a]!) * (v[c + 1]! - v[a + 1]!) - (v[c]! - v[a]!) * (v[b + 1]! - v[a + 1]!);
    area += Math.abs(cross) * 0.5 * v[a + 11]!;
  }
  for (const item of frame.items) {
    if (item.kind === 'shape' && !item.screen) area += 4 * Math.hypot(...item.u) * Math.hypot(...item.v) * item.t[3];
    else if (item.kind === 'field') {
      // An upper bound from the packet: every particle at its mean size and the layer's peak opacity.
      const d = item.data;
      const half = 0.5 * (d[36]! + d[37]!) * d[53]! * d[59]!;
      area += item.count * 4 * half * half * d[FIELD_PEAK]! * d[FIELD_ALPHA]!;
    } else if (item.kind === 'mesh') {
      const m = item.instances;
      for (let i = 0, o = 0; i < item.count; i++, o += 12) {
        area += 4 * Math.hypot(m[o]!, m[o + 1]!, m[o + 2]!) * Math.hypot(m[o + 4]!, m[o + 5]!, m[o + 6]!) * item.alpha;
      }
    }
  }
  return area;
}

function lightSum(frame: Frame): number {
  let sum = 0;
  for (const light of frame.lights) sum += light.intensity;
  return sum;
}

/** Sample a separate play: never step a live sim, spend the game's flash allowance or send its callbacks. */
function referencePeak(play: Play, makePlayer: typeof createVfx): number | undefined {
  const { def, look, st } = play;
  const probe = makePlayer({ theme: look.theme, effects: [], lights: true, reducedMotion: play.reduced, on: { warn() {} } });
  probe.play(def, { seed: 1, params: st.params, intensity: st.intensity, ...(st.reverse ? { reverse: true } : {}) });
  const count = 32; const step = def.duration / count;
  let best = 0; let low = Infinity; let peak = 0;
  let light = 0; let dim = Infinity; let lit = 0; let litArea = 0;
  let overlay = 0; let overlayAt = 0;
  for (let i = 0; i < count; i++) {
    const age = i * step;
    probe.setTime(age);
    const frame = probe.frame();
    const area = drawnArea(frame);
    if (area > best) { best = area; peak = age; }
    low = Math.min(low, area);
    const sum = lightSum(frame);
    if (sum > light) { light = sum; lit = age; litArea = area; }
    dim = Math.min(dim, sum);
    // Screen layers have no local area. Use their opacity (or text coverage) only for overlay-only effects.
    let other = 0;
    for (const item of frame.items) {
      if (item.kind === 'shape' && item.screen) other += item.t[3];
      if (item.kind === 'text') other += Math.hypot(...item.u) * Math.hypot(...item.v) * item.rgba[3];
    }
    if (other > overlay) { overlay = other; overlayAt = age; }
  }
  // A light can locate the instant of a hit within a broad visual crest. Never prefer an unrelated flash.
  if (light > dim && (best === 0 || play.cyclic || Math.abs(lit - peak) <= 2 * step)) {
    const centre = lit;
    for (let i = -7; i <= 7; i++) {
      const age = centre + i * step / 8;
      if (i === 0 || age < 0 || age >= def.duration) continue;
      probe.setTime(age);
      const frame = probe.frame(); const sum = lightSum(frame);
      if (sum > light) { light = sum; lit = age; litArea = drawnArea(frame); }
    }
    if (litArea >= 0.9 * best) return lit;
  }
  if (best > low) return peak;
  return best === 0 && overlay > 0 ? overlayAt : undefined;
}

function peakOf(play: Play, makePlayer: typeof createVfx): number {
  const { def, st } = play;
  const reversed = st.reverse === true;
  const fallback = def.duration * (reversed ? 0.7 : 0.3);
  // A customized build can change the timing itself, e.g. a projectile's flight parameter.
  const cacheable = !st.params && st.intensity === 1 && !play.reduced;
  const table = reversed ? reversedReferencePeaks : referencePeaks;
  let themes = table.get(def);
  const cached = cacheable ? themes?.get(play.look.theme) : undefined;
  if (cached !== undefined) return cached;
  try {
    const result = referencePeak(play, makePlayer) ?? fallback;
    if (cacheable) {
      if (!themes) table.set(def, themes = new WeakMap());
      themes.set(play.look.theme, result);
    }
    return result;
  } catch {
    // An optional probe must not break a play, even for a faulty custom curve.
    return fallback;
  }
}

const byTime = (a: StandardEvent, b: StandardEvent) => a.time - b.time || a.id - b.id;

/** Collect in the player's normal (previous age, current age] window; send only after the player has stepped. */
export class StandardBatch {
  private readonly events: StandardEvent[] = [];
  private readonly makePlayer: typeof createVfx;

  constructor(makePlayer: typeof createVfx) { this.makePlayer = makePlayer; }

  private add(play: Play, from: number, end: number, name: string, age: number, includeFrom = false): void {
    if ((age > from || (includeFrom && age === from)) && age <= play.rawAge && age >= 0 && age <= end) {
      this.events.push({ name, age, time: play.start + age / play.st.speed, effect: play.def.id, id: play.id });
    }
  }

  collect(play: Play, previousTime: number, fresh: boolean): void {
    const { def, start, prevAge, rawAge: to, cyclic, stopAge, timed } = play;
    if (to < 0 || !Number.isFinite(to)) return;
    const release = Number.isFinite(def.release) ? Math.min(MAX_FADE, def.release!) : 0.3;
    const end = cyclic ? stopAge + release : def.duration;
    // A positive play offset starts on the first visible frame, not at a negative game time. No backlog of peaks.
    const offset = prevAge < 0 && previousTime > start + 1e-9 ? (previousTime - start) * play.st.speed : 0;
    const from = offset > 0 ? offset : prevAge;
    this.add(play, from, end, 'start', offset, offset > 0);
    let plan = schedules.get(play);
    if (!plan || plan.timed !== timed) {
      const cues = cuesOf(play);
      // A restyle can change future hits, but must not reschedule an already promised peak.
      const peak = plan?.peak ?? cues.find(c => c.name === 'peak' && !c.stop)?.at ?? peakOf(play, this.makePlayer);
      plan = { timed, cues, peak };
      schedules.set(play, plan);
    }
    for (let i = 0; i < plan.cues.length; i++) {
      const c = plan.cues[i]!;
      if (c.name !== 'peak') this.add(play, from, end, c.name, c.at + (c.stop ? stopAge : 0), fresh && c.stop);
    }
    const { peak } = plan;
    if (!cyclic) this.add(play, from, end, 'peak', peak);
    else if (def.duration > 0) {
      // Don't replay periods skipped by setTime. A stop cuts the repeating section off before release.
      if (stopAge <= peak) this.add(play, from, end, 'peak', stopAge, fresh && stopAge < peak);
      // Bound the backlog even for a pathological update or sub-microsecond custom period.
      const last = Math.floor((Math.min(to, stopAge) - peak) / def.duration);
      const first = Math.max(0, Math.floor((from - peak) / def.duration), last - 4095);
      for (let k = first; k <= Number.MAX_SAFE_INTEGER; k++) {
        const age = peak + k * def.duration;
        if (!(age <= to && age < stopAge)) break;
        this.add(play, from, end, 'peak', age);
      }
    }
    this.add(play, from, end, 'end', end);
  }

  send(callback: (e: StandardEvent) => void, host: { warn(message: string): void }): void {
    if (this.events.length > 1) this.events.sort(byTime);
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i]!;
      try {
        callback(e);
      } catch (error) {
        host.warn(`OpenVFX: the onStandard callback of "${e.effect}" threw: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    this.events.length = 0;
  }
}
