import { paintTime } from './clock.ts';
import { FrameFeedback } from '../../core/budget.ts';
import type { VfxOptions } from '../../core/types.ts';
import type { ProgramUse } from '../../core/glsl.ts';

export type Quality = 'auto' | 'lite' | 'balanced' | 'high' | 'best';
export type QualityLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type Governor = 'auto' | boolean | QualityLevel;
export interface QualityOptions {
  quality?: Quality;
  /** Measure live frames, disable sampling, or pin a level from 0 to 10. */
  governor?: Governor;
  sharedGovernor?: boolean;
  sixWay?: boolean;
  particles3d?: boolean;
  paths?: boolean | string;
}
export interface WorldOptions {
  groundContact?: boolean;
  groundPlane?: import('../../core/ground.ts').GroundPlane;
  decals?: boolean;
  contactShadows?: boolean;
  heatHaze?: boolean;
}
const levels = [
  // steps, resolution divisor, boxes, directional lights, field fraction
  [14, 4, 0, 0, .25], [14, 4, 0, 0, .5], [14, 4, 0, 0, .75], [14, 4, 0, 0, 1],
  [14, 4, 0, 2, 1], [14, 4, 0, 4, 1], [14, 4, 0, 8, 1], [14, 4, 1, 8, 1],
  [20, 3, 3, 8, 1], [28, 2, 3, 8, 1], [40, 1, 16, 14, 1],
] as const;

function start(profile: VfxOptions['profile']): QualityLevel {
  if (profile?.quality) return profile.quality === 'low' ? 4 : profile.quality === 'mid' ? 8 : 9;
  if (typeof navigator !== 'undefined') {
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if ((memory && memory <= 2) || navigator.hardwareConcurrency <= 2) return 4;
    if ((memory && memory <= 4) || navigator.hardwareConcurrency <= 6 || navigator.maxTouchPoints > 0) return 8;
  }
  return 9;
}

/** One measurement per paint even when many contexts render in the same animation callback. */
function meter(target: number) {
  const feedback = new FrameFeedback(target);
  let last: number | undefined;
  let level: QualityLevel = 3;
  let boxes = 0, lights = 0, busy = false;
  return {
    get level() { return level; },
    tick(now: number, shared: boolean, ceiling: number) {
      if (shared && last === now) return;
      boxes = lights = 0; busy = false;
      const dt = last === undefined ? 0 : now - last;
      last = now;
      if (dt > 0 && dt < 250) level = (level + feedback.step(dt / 1000, level > 0, level < ceiling)) as QualityLevel;
    },
    grant(count: number, lamps: number) { return [Math.max(0, count - boxes), Math.max(0, lamps - lights)] as const; },
    spend(count: number, lamps: number) { boxes += count; lights += lamps; },
    upload() { if (busy) return false; busy = true; return true; },
  };
}
let page: ReturnType<typeof meter> | undefined;

/** Measure whole-game render intervals, not the simulation dt (which may be fixed). */
export function hostQuality(options: Pick<VfxOptions, 'profile' | 'budget' | 'lights'> & QualityOptions & WorldOptions,
  clock = () => performance.now()) {
  const pin = options.governor;
  const shared = options.sharedGovernor !== false && typeof requestAnimationFrame === 'function' && pin !== false && typeof pin !== 'number';
  const ms = options.budget?.frameMs;
  const target = ms && ms > 0 ? ms : 20;
  const control = shared ? page ??= meter(target) : meter(target);
  let preset = options.quality ?? 'auto', small = false, first = true, cold = true, busy = false;
  const device = start(options.profile);
  const limit = (): QualityLevel => preset === 'lite' ? 3 : preset === 'balanced' ? 5 : preset === 'high' ? 9
    : preset === 'best' ? 10 : small ? 3 : device;
  const adaptive = () => pin === true || pin === 'auto' || (pin === undefined && preset === 'auto');
  const current = (): QualityLevel => typeof pin === 'number' && levels[pin] ? pin : adaptive()
    ? Math.min(limit(), first ? 3 : control.level) as QualityLevel : limit();
  const world = () => preset !== 'lite' && current() >= 4;
  return {
    get world() { return world(); },
    get groundContact() { return world() && options.groundContact !== false && options.particles3d !== false; },
    get decals() { return world() && options.decals !== false; },
    get contactShadows() { return world() && (options.contactShadows ?? current() >= 5); },
    get heatHaze() { return world() && current() >= 8 && options.heatHaze !== false; },
    get preset() { return preset; },
    set preset(value: Quality) { preset = value; first = cold = true; },
    get level() { return current(); },
    get adaptive() { return adaptive(); },
    get initial() { return first; },
    get limits() { return levels[current()]; },
    get spatial() { return options.particles3d ?? current() >= 4; },
    get paths() { return options.paths ?? current() >= 4; },
    get sixWay() { return options.sixWay ?? (current() === 10 || (current() >= 4 && !!options.lights)); },
    get lights() { return options.budget?.sheetLights ?? (levels[current()][3] || 4); },
    sample(shortSide = Infinity) {
      small = shortSide < 200;
      first = cold; cold = false; busy = first;
      if (adaptive()) control.tick(shared ? paintTime() ?? clock() : clock(), shared, preset === 'best' ? 10 : 9);
    },
    grant(count: number, lamps: number) {
      return shared && adaptive() ? control.grant(count, lamps) : [count, lamps] as const;
    },
    spend(count: number, lamps: number) { if (shared && adaptive()) control.spend(count, lamps); },
    upload() {
      if (busy || (adaptive() && !control.upload())) return false;
      busy = true; return true;
    },
  };
}

/** Disconnected render targets and offscreen canvases are also used for deliberate captures. */
export function visibility(canvas?: HTMLCanvasElement | OffscreenCanvas) {
  let shown = true;
  const observer = canvas && 'isConnected' in canvas && canvas.isConnected && typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => { shown = entries[entries.length - 1]?.isIntersecting ?? true; }) : undefined;
  if (observer && canvas && 'isConnected' in canvas) {
    const r = canvas.getBoundingClientRect();
    shown = r.bottom > 0 && r.right > 0 && r.left < innerWidth && r.top < innerHeight && r.width > 0 && r.height > 0;
    observer.observe(canvas);
  }
  return { get visible() { return shown && (typeof document === 'undefined' || !document.hidden); }, dispose: () => observer?.disconnect() };
}

export function* flatWarm(programs: Iterable<ProgramUse>) {
  for (const use of programs) yield use.spatial ? { ...use, spatial: false } : use;
}
