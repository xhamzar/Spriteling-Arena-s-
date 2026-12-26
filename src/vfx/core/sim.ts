// The sim layer: the escape hatch for effects that need real stepped particles. It runs at a fixed step and is
// replayed from zero on a seek, so stepping and seeking still draw the same picture.
import { sheetOf, sheetTime } from './flipbook.ts';
import type { Sheet } from './flipbook.ts';
import { ParticleSlots } from './budget.ts';
import { clamp01 } from './curve.ts';
import type { Place } from './frame.ts';
import type { Layer, Run } from './layers.ts';
import { addOf, floorView, markShape, pictureMark, pictureOf, placed, spatialDepth, SPRITE_SHAPES, uprightRot } from './part.ts';
import type { Mods } from './part.ts';
import { hash, hash01, Rng } from './rng.ts';
import type { Look, Pen, Picture, SimIo, SimSpec, Vec2 } from './types.ts';

const SIM_STEP = 1 / 60;
/**
 * A seek replays a sim from zero, step for step as stepping ran it, so the two agree. Only a single jump of more than
 * ten minutes of sim time starts again from init() ten minutes before the target, so a seek never hangs.
 */
const SIM_MAX_STEPS = 36000;

// A stepped theme can draw past the time of a subsequent stop. Replaying those steps with the latest aim
// would move every particle emitted before the turn. Store changes only, in the sim's own step numbers.
interface Controls {
  from: number;
  target: Vec2;
  inputs: ReadonlyMap<string, number>;
}
const DEFAULT_CONTROLS: Controls = { from: 0, target: [0, 0], inputs: new Map() };

function remember(mem: SimMem, from: number, run: Run): void {
  const last = mem.controls?.at(-1) ?? DEFAULT_CONTROLS;
  const [x, y] = run.target ?? DEFAULT_CONTROLS.target;
  const sameAim = last.target[0] === x && last.target[1] === y;
  let sameInputs = last.inputs.size === run.inputs.size;
  if (sameInputs) {
    for (const [key, value] of run.inputs) {
      if (last.inputs.get(key) !== value) { sameInputs = false; break; }
    }
  }
  if (sameAim && sameInputs) return;
  const controls = mem.controls ??= [];
  // At most one change per step. Trim in batches so continuous aim updates have bounded cost.
  if (controls.length >= SIM_MAX_STEPS + 512) controls.splice(0, 512);
  controls.push({ from, target: sameAim ? last.target : [x, y], inputs: sameInputs ? last.inputs : new Map(run.inputs) });
}

/**
 * What a sim has worked out so far. It is kept apart from the layer so a play restyled while it runs
 * (handle.style) can hand it to the rebuilt layer, and the sim goes on from where it is under the new forces.
 */
export interface SimMem {
  state: unknown;
  steps: number;
  seed: number;
  /** The stop age the steps run so far were told about. */
  stopSeen: number;
  /** Its random numbers, which go on from where the steps so far left them. */
  rng: Rng;
  controls?: Controls[];
}

/**
 * The release of one mark: REL.a multiplies its alpha and REL.s its size. A flat theme (Theme.solid) turns most of
 * the fade into a smaller mark, as it does for particles (core/layers.ts); a soft glow keeps fading.
 */
const REL = { a: 1, s: 1 };
function release(env: number, solid: number): void {
  const flat = solid > 0 && env > 0.003 && env < 1;
  REL.a = flat ? env ** (1 - solid) : env;
  REL.s = flat ? env ** (solid * 0.5) : 1;
}

export function simLayer<S>(spec: SimSpec<S>, look: Look, index: number, density: number, mods: Mods,
  duration = 1, partOff: SimIo['partOff'] = () => false): Layer {
  const start = spec.at ?? 0;
  const ground = spec.space === 'ground';
  const mem: SimMem = { state: null, steps: 0, seed: -1, stopSeen: Infinity, rng: new Rng(1) };
  let current: Run | null = null;
  let replay: Controls | null = null;
  let place: Place | null = null;
  let depth = false;
  const io: SimIo = {
    partOff,
    input: (name, fallback) => (replay ?? current)?.inputs.get(name) ?? fallback,
    get target(): Vec2 { return (replay ?? current)?.target ?? [0, 0]; },
    get intensity(): number { return current?.intensity ?? 1; },
    density,
    gravity: look.gravity,
    wind: look.wind,
    floor: look.floor ?? null,
    stopped: false,
    sinceStop: 0,
  };
  // A sim can size private state once from io.density. Keep that contract unchanged and thin its output instead.
  const particles = new ParticleSlots(Infinity, start + mods.delay);
  let first = 0;
  let ordinal = 0;
  let fraction = 0;
  const sheets = new Map<Picture, Sheet>();
  let elapsed = 0;
  const pen: Pen = {
    mark(m) {
      if (!current || !place) return;
      const frame = current.frame;
      const rank = ordinal++; // Count before thinning so a budget change cannot shift the surviving marks' cells.
      if (frame.markCount - first >= particles.limit) return;
      if (particles.level < 1) {
        fraction += particles.level;
        if (fraction < 1) return;
        fraction -= 1;
      }
      const z = depth ? (m.z ?? 0) : 0;
      const pic = pictureOf(m.sprite, look);
      if (pic) {
        // One of the game's own pictures in place of the mark: drawn plain unless the game asked for added light.
        // The colour is sent as ever; a renderer multiplies the picture by it only when the picture asks (tint).
        const sheet = sheets.get(pic) ?? sheetOf(pic, look);
        if (sheet && !sheets.has(pic)) sheets.set(pic, sheet);
        const as = pictureMark(pic, sheet);
        const age = m.age ?? elapsed;
        const random = m.rand ?? (sheet?.randomStart ? hash01(current.seed, index, rank) : 0);
        const edge = sheet ? sheetTime(sheet, age, clamp01(age / (m.life || duration)), random) : look.edge;
        const tint = typeof m.color === 'string' ? look.rgb[m.color] : m.color;
        const before = frame.tex;
        frame.tex = sheet ?? pic;
        release(current.env, look.solid);
        frame.mark(place, m.x, m.y, z, m.size * look.chunk * mods.size * REL.s, as.aspect,
          pic.upright === true ? uprightRot(place, current.view) : (m.rot ?? 0), as.shape, tint[0], tint[1], tint[2],
          (m.alpha ?? 1) * REL.a * current.opacity * mods.opacity, edge, as.param, addOf(look, 0), 0, m.rand ?? 0, 0);
        frame.tex = before;
        return;
      }
      const name = markShape(m.sprite, look);
      const glow = name === 'glow';
      const rgb = typeof m.color === 'string' ? look.rgb[m.color] : m.color;
      const add = addOf(look, clamp01(m.glow ?? (glow ? 1 : 0.5)) * look.glow);
      release(current.env, glow ? 0 : look.solid);
      frame.mark(place, m.x, m.y, z, m.size * look.chunk * mods.size * REL.s, m.aspect ?? 1, m.rot ?? 0, SPRITE_SHAPES.get(name) ?? 0,
        rgb[0], rgb[1], rgb[2], (m.alpha ?? 1) * REL.a * current.opacity * mods.opacity, glow ? 1 : look.edge, 0.35, add,
        look.outline > 0 && add < 0.5 && !glow ? look.outline : 0, m.rand ?? 0, 0);
    },
  };
  return {
    mem, particles,
    draw(run) {
      // The part's own clock (PartStyle.delay, speed): later by its delay, faster by its rate.
      let lt = (run.age - start - mods.delay) * mods.rate;
      if (lt < 0 && lt > -1e-9) lt = 0;
      if (!(lt >= 0)) return;
      const want = Math.floor(lt / SIM_STEP + 1e-6);
      // A huge absolute seek can exceed even the integer precision of the fixed-step counter.
      if (!Number.isSafeInteger(want)) return;
      const rng = mem.rng;
      current = run;
      // A step at sim time t is told the effect has stopped when t is at or after the stop. Steps already run before
      // a stop became known (a seek back, stop(), a seek forward) were told otherwise: then the sim runs again from zero.
      const stopAt = (run.stopAge - start - mods.delay) * mods.rate;
      const restop = run.stopAge !== mem.stopSeen && (mem.steps - 1) * SIM_STEP >= (Math.min(run.stopAge, mem.stopSeen) - start - mods.delay) * mods.rate;
      mem.stopSeen = run.stopAge;
      const previous = mem.seed === run.seed ? mem.steps : 0;
      if (mem.seed !== run.seed) delete mem.controls;
      // A backward seek discards the future. The next new steps use the game's live controls.
      if (mem.controls && want < previous) {
        while ((mem.controls.at(-1)?.from ?? -1) >= want) mem.controls.pop();
      }
      if (mem.state === null || want < mem.steps || mem.seed !== run.seed || restop) {
        mem.seed = run.seed;
        rng.reset(hash(run.seed, index, 0x51));
        mem.state = spec.init(rng);
        mem.steps = 0;
      }
      if (want - mem.steps > SIM_MAX_STEPS) {
        rng.reset(hash(run.seed, index, 0x51));
        mem.state = spec.init(rng);
        mem.steps = want - SIM_MAX_STEPS;
      }
      const firstNew = Math.max(previous, mem.steps);
      if (want > firstNew && (mem.controls || run.target || run.inputs.size)) remember(mem, firstNew, run);
      const state = mem.state as S;
      let change = 0;
      replay = mem.steps < previous ? DEFAULT_CONTROLS : null;
      let next = replay ? mem.controls?.[0] : undefined;
      while (mem.steps < want) {
        if (replay) {
          if (mem.steps >= previous) replay = null;
          else while (next && next.from <= mem.steps) {
            replay = next;
            next = mem.controls?.[++change];
          }
        }
        const t = mem.steps * SIM_STEP;
        io.stopped = t >= stopAt;
        io.sinceStop = io.stopped ? t - stopAt : 0;
        spec.step(state, SIM_STEP, t, rng, io);
        mem.steps += 1;
      }
      replay = null;
      io.stopped = lt >= stopAt;
      io.sinceStop = io.stopped ? lt - stopAt : 0;
      depth = spatialDepth(run);
      const upright = !ground && spec.facing === 'upright' && depth && floorView(run.view);
      place = placed(run, ground, false, mods, upright);
      first = run.frame.markCount;
      ordinal = 0;
      fraction = 1 - particles.level;
      elapsed = lt;
      spec.draw(state, pen, lt, io);
      current = null;
    },
  };
}
