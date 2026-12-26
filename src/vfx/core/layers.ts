// Turns the layer specs an effect declares into small draw functions. Everything here is a pure function of the
// run's age and seed, which is what makes effects seekable, testable and bakeable.
import { automaticLayer, ribbonDepth, weatherSpots, type Plan } from './reach.ts';
import { pathDepth } from './field-paths.ts';
import { sheetOf, sheetTime } from './flipbook.ts';
import { ParticleSlots, spriteSchedule } from './budget.ts';
import { at, clamp01, fall, lerp, maxOf, pick, TAU } from './curve.ts';
import type { Place, ShapeItem, TextItem } from './frame.ts';
import { Frame, reducedLights } from './frame.ts';
import { addOf, bounced, dressed, FLAT, flatFade, flatLevel, flatShape, FLIGHT, floorView, markShape, modsOf, NO_MODS, pictureMark, pictureOf, placed, spatialDepth, SPRITE_SHAPES, uprightRot } from './part.ts';
import type { Mods } from './part.ts';
import { hash, hash01, noise1, Rng } from './rng.ts';
import { impactFor, localFloor } from './ground.ts';
import { fieldPacket, spatialField } from './field.ts';
import type { FieldSpec } from './types.ts';
import { materialLook } from './materials.ts';
import type { Material } from './materials.ts';
import { matterVolume, volumeLayer, type VolumeSpec } from './volume.ts';
import { meshBatch } from './mesh.ts';
import type { MeshSpec } from './mesh.ts';
import { simLayer } from './sim.ts';
import type { SimMem } from './sim.ts';
import { partLook, rampAt, slotsOf, wholeRecolour } from './style.ts';
import type { PartMods } from './style.ts';
import type {
  Curve, EffectDef, FeelSpec, Fx, LayerTiming, LightSpec, Look, MarkShape, Paint, Particle, PostSpec, Rgb,
  RibbonSpec, RngLike, Role, ShapeDef, ShapeSpec, SimSpec, SoundName, SoundSpec, SpritesSpec,
  TextSpec, TrailSpec, Vec2, Vec3, View,
} from './types.ts';

export { markShape } from './part.ts';
export type { Mods } from './part.ts';

/** The live state of one playing effect, as its layers see it. */
export interface Run {
  readonly depthLayout?: false;
  readonly fieldPaths?: import('./field-paths.ts').FieldPaths;
  def: EffectDef;
  look: Look;
  seed: number;
  intensity: number;
  age: number;
  /** Age at which stop() was called, or Infinity. */
  stopAge: number;
  /** True when sampling a play backwards (`reverse: true`). */
  readonly reversed?: boolean;
  /** Release fade: 1 until stop(), then falls to 0 over the release. */
  env: number;
  /** Release progress: 0 until stop(), then 0 to 1 over the release in a straight line. What `close` curves read. */
  end: number;
  /** Opacity of the whole play, 0 to 1 (Styling.opacity). */
  opacity: number;
  /** Multiplies the play's lights (Styling.light). */
  lightGain: number;
  /** Caps peak opacity of full-screen flashes (Styling.flashMax). */
  flashMax?: number;
  /** Attack fade of looping layers: 0 to 1 over the attack. */
  rise: number;
  /** Repeat every cycle exactly, for sprite sheets of loops. */
  seamless: boolean;
  /** Age on the game's clock. A stepped theme holds `age` for a whole step; this is where the effect itself is now. */
  rawAge: number;
  reduced: boolean;
  lights: boolean;
  sceneImage: boolean;
  frame: Frame;
  view: View;
  ox: number; oy: number; oz: number; s: number;
  inputs: Map<string, number>;
  target: [number, number] | null;
  place(ground: boolean, flat: boolean, upright?: boolean): Place;
  /** Host-space origin of the effect at an earlier age. */
  originAt(age: number, out: [number, number, number]): void;
  /** Whether the flash limiter lets period `k` of flash layer `layer`, which starts at `age`, draw. */
  flashOn(layer: number, k: number, age: number): boolean;
}

export interface Layer {
  /** Automatic layout can pass its sampled shape position through to the selected drawing. */
  draw(run: Run, pos?: Vec2 | Vec3): void;
  shapePos?(run: Run): Vec2 | Vec3 | undefined;
  /** The last shape draw placed its centre in space; a volume must not project it again. */
  spatialPos?: boolean;
  /** A sim layer's state so far, which a play restyled while it runs hands to the layer built in its place. */
  mem?: SimMem;
  /** Only layers that can submit particle marks take a share of a particle budget. */
  particles?: ParticleSlots;
}
/** One declared layer, as the registry and quality checks see it. */
export interface LayerUse {
  from3d?: FieldSpec['from3d'];
  path?: FieldSpec['path'];
  sheet?: ShapeSpec['sheet'];
  /** Opt-in colour law and the actual painted roles, in axis order, for description and quality checks. */
  material?: Material;
  materialRoles?: readonly Role[];
  materialColors?: readonly Rgb[];
  kind: 'sprites' | 'field' | 'ribbon' | 'trail' | 'shape' | 'post' | 'text' | 'light' | 'sim' | 'mesh' | 'volume';
  sequence?: string;
  geometry?: MeshSpec['geometry'];
  /** The part this layer belongs to (LayerTiming.name), when it has one. */
  name?: string;
  at: number;
  when: 'start' | 'stop';
  /** Lies on the floor (space: 'ground'). */
  ground?: boolean;
  /** An explicit zero count or rate leaves the layer in the draw order but emits no particles. */
  empty?: boolean;
  shape?: string;
  flash?: boolean;
  warp?: boolean;
  fallback?: boolean;
  /** An explicit 'none' declares a fallback policy but supplies no visible shape. */
  fallbackShape?: boolean;
  /** A shape's or post's parameters as the effect gave them (ShapeSpec.p), for checks that read a shape's settings. */
  p?: ShapeSpec['p'];
}
export interface Timed { at: number; when: 'start' | 'stop'; kind: 'feel' | 'sound' | 'signal'; feel?: FeelSpec; sound?: SoundSpec; name?: string }
/** A flash layer's clock: it flashes at `at` (after the stop when `stop`), and again every `dur` when `loop`. */
export interface FlashClock { layer: number; at: number; dur: number; loop: boolean; stop: boolean }

const ARROW_SHAPES = new Set<MarkShape>(['streak', 'drop', 'triangle', 'petal']);
/** The roles a recolour reaches. Smoke, paper and ink (dark, light, ink) are the theme's own and keep their colours. */
const PAINTED = new Set<Role>(['core', 'primary', 'secondary', 'accent', 'good', 'bad', 'gold']);

type PaintFn = (u: number, rand: number, out: [number, number, number]) => void;

function compilePaint(paint: Paint, look: Look): PaintFn {
  if (typeof paint === 'function') {
    return (u, rand, out) => {
      const c = paint(u, rand);
      out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
    };
  }
  // The game's own colour over life (Styling.colors as stops) takes the place of any paint a recolour reaches.
  const ramp = look.ramp;
  if (ramp && (typeof paint === 'string' ? PAINTED.has(paint) : paint.some((role) => PAINTED.has(role)))) {
    return (u, _r, out) => rampAt(ramp, clamp01(u), out);
  }
  if (typeof paint === 'string') {
    const c = look.rgb[paint];
    return (_u, _r, out) => {
      out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
    };
  }
  const stops: Rgb[] = paint.map((role) => look.rgb[role]);
  return (u, _r, out) => {
    const x = clamp01(u) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const a = stops[Math.max(0, i)] ?? [1, 1, 1];
    const b = stops[i + 1] ?? a;
    const t = x - i;
    out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t);
  };
}

interface Clock { at: number; dur: number; loop: boolean; stop: boolean; ground: boolean }

function clockOf(spec: LayerTiming, def: EffectDef): Clock {
  const cyclic = def.timing === 'loop' || def.timing === 'sustained' || def.timing === 'reactive';
  const start = spec.at ?? 0;
  const stop = spec.when === 'stop';
  const loop = spec.loop ?? (cyclic && !stop);
  const dur = spec.dur ?? (loop ? def.duration : stop ? (def.release ?? def.duration) - start : def.duration - start);
  return { at: start, dur: Math.max(1e-4, dur), loop, stop, ground: spec.space === 'ground' };
}

/**
 * Layer time in seconds, or -1 when the layer is not showing. Sets PHASE.u and PHASE.k. A part runs on its own
 * clock when the game asked (PartStyle.delay, speed): later by its delay, faster by its rate.
 */
const PHASE = { u: 0, k: 0 };
/** A time difference this small is rounding, not time: 0.15 - 0.1 is a hair under 0.05 in floating point. */
const TICK = 1e-9;
function phase(c: Clock, run: Run, m: Mods): number {
  let lt = (run.age - (c.stop ? run.stopAge : 0) - c.at - m.delay) * m.rate;
  // A layer asked for exactly at its start or its end is showing, whichever way the subtraction rounded: a delayed
  // part or play then draws the frames of an undelayed one, only later.
  if (lt < 0 && lt > -TICK) lt = 0;
  if (!(lt >= 0)) return -1;
  if (c.loop) {
    PHASE.k = Math.floor(lt / c.dur);
    PHASE.u = lt / c.dur - PHASE.k;
    return lt;
  }
  if (lt > c.dur) {
    if (lt - c.dur > TICK) return -1;
    lt = c.dur;
  }
  PHASE.k = 0;
  PHASE.u = lt / c.dur;
  return lt;
}

/**
 * What stopping does to a layer at this moment: END.a multiplies its alpha and END.s its size. Without `close` that is
 * the release fade; with it, the layer's own curves over the release take the fade's place.
 */
const END = { a: 1, s: 1, o: 1 };

/**
 * How many times a repeating layer runs in one period of its effect, when that is a whole number (else 1). In
 * seamless mode, which draws a loop for a sprite sheet, each run then takes its turn: the picture repeats with the
 * effect's period, not with the layer's own shorter one, so a stream of short-lived particles is not the same few
 * frames over and over inside the loop.
 */
function turnsOf(def: EffectDef, period: number, rate: number): number {
  if (!(period > 0) || period === Infinity) return 1;
  const raw = (def.duration * rate) / period;
  const whole = Math.round(raw);
  return whole >= 1 && Math.abs(raw - whole) <= 1e-6 ? whole : 1;
}
/** Which of its `turns` a run takes in seamless mode: 0, 1, ... and round again, for runs before the start too. */
const turnOf = (k: number, turns: number): number => ((k % turns) + turns) % turns;

/** A layer of a part the game switched off. It keeps its place, so the layers after it draw exactly as before. */
const OFF: Layer = { draw() {} };

/**
 * Also sets END.o, the opacity the game asked for (the play's and the part's). It is applied last, after a flat theme
 * has turned fades into shrinking, so a game's opacity is never mistaken for a fade.
 */
function ending(spec: LayerTiming, c: Clock, run: Run, m: Mods): void {
  END.s = m.size;
  END.o = run.opacity * m.opacity;
  if (c.stop) { END.a = 1; return; }
  const close = spec.close;
  if (!close || run.end <= 0) { END.a = run.env; return; }
  END.a = Math.max(0, at(close.alpha, run.end, 1));
  END.s *= Math.max(0, at(close.size, run.end, 1));
}

const RNG = new Rng(1);
const RGB: [number, number, number] = [1, 1, 1];
const ORIGIN: [number, number, number] = [0, 0, 0];
const PARTICLE: Particle = {
  i: 0, n: 0, u: 0, age: 0, life: 1, r: [0, 0, 0, 0], x: 0, y: 0, z: 0, vx: 0, vy: 0,
  size: 1, aspect: 1, rot: 0, alpha: 1, rgb: [1, 1, 1], glow: 0,
};

import { noiseSlope, pullSlope, stretchMark } from './velocity-stretch.ts';

function spritesLayer(spec: SpritesSpec, def: EffectDef, look: Look, index: number, density: number, m: Mods, top: boolean, field?: FieldSpec, inferred = false, paintLook = look, spread?: Plan['spread']): Layer {
  const stretch = spec.velocityStretch;
  const amount = typeof stretch === 'number' ? stretch : stretch?.amount ?? 0;
  const cap = typeof stretch === 'object' ? stretch.max ?? 5 : 5;
  const clock = clockOf(spec, def);
  // One of the game's own pictures in place of the mark, when it gave one (Styling.shapes, PartStyle.sprite). It turns
  // the way the mark it replaces turns.
  const given = (spec.sheet && look.mark === undefined ? look.pictures?.[spec.sheet] : undefined)
    ?? pictureOf(spec.sprite, look);
  // A field has no frame cursor per particle, so a sheet of frames would be drawn whole on each: it keeps its mark.
  const pic = field && sheetOf(given, look) ? null : given;
  const sheet = sheetOf(pic, look);
  const picMark = pic ? pictureMark(pic, sheet) : null;
  const shapeName = markShape(spec.sprite, look);
  const shape = picMark ? picMark.shape : (SPRITE_SHAPES.get(shapeName) ?? 0);
  const isGlow = !pic && shapeName === 'glow';
  const paint = compilePaint(spec.color, paintLook);
  const { particles, period, emit, window } = spriteSchedule(spec, density, clock, m);
  const turns = clock.loop ? turnsOf(def, period, m.rate) : 1;
  const jitter = look.jitter;
  const from = spec.from ?? { shape: 'point' as const };
  // The game's gravity multiplier and wind (Styling.gravity, wind) act on every particle layer, in the effect's own axes.
  const ax = (typeof spec.gravity === 'number' ? 0 : (spec.gravity?.[0] ?? 0)) * look.gravity + look.wind;
  const ay = (typeof spec.gravity === 'number' ? -spec.gravity : (spec.gravity?.[1] ?? 0)) * look.gravity + (top ? 0 : look.lift);
  // A near-vertical throw in the upright plane comes toward or away from a top camera. Fan it out in
  // azimuth instead. Directions on the ground and forward (+x) shots already have a bearing on the map.
  const vertical = top && !clock.ground && spec.dir !== undefined && Math.abs(Math.sin(spec.dir)) > Math.SQRT1_2;
  const drag = Math.max(0, spec.drag ?? 0);
  const alphaOver: Curve = spec.alphaOver ?? fall(0.6);
  // A themed spark points along its motion in every theme, and so does a shard the theme draws as a block. A block
  // has a direction to show only when it is stretched: a square one stays square to the pixel grid.
  const arrow = ARROW_SHAPES.has(shapeName);
  const rotMode = spec.rot ?? (arrow || spec.sprite === 'spark' || (spec.sprite === 'shard' && shapeName === 'square') ? 'velocity' : 0);
  // A picture is drawn plain unless the game asked for added light, and has no edge to outline.
  const add = addOf(look, pic ? 0 : clamp01(spec.glow ?? (isGlow ? 1 : 0.5)) * look.glow);
  const soft = isGlow ? 1 : look.edge;
  const outline = !pic && look.outline > 0 && add < 0.5 && !isGlow ? look.outline : 0;
  const param = picMark ? picMark.param : 0.35;
  const picAspect = picMark ? picMark.aspect : 1;
  // A floor to bounce on (Styling.floor), for particles that fly freely in the effect's upright plane.
  const floor = clock.ground || spec.orbit !== undefined || spec.pull ? null : (look.floor ?? null);
  const blent = look.blend !== undefined;
  const own = m.delay !== 0 || m.rate !== 1;
  const baseAlpha = spec.alpha ?? 1;
  // Flat themes turn most of a fade into shrinking (Theme.solid), and all of a constant `alpha` below 1 (flatLevel).
  // Soft glows keep fading: they have no edge to ghost.
  const solid = isGlow ? 0 : look.solid;
  const level = flatLevel(solid > 0 ? baseAlpha : 1, false);
  if (field) particles.instanced = true;
  const flight = spec.flight;
  const offset = spec.depthOffset;
  // A contact plane is not an emitter. Without real depth, every impact of a weather curtain would land on the
  // line where the camera-facing layer meets the ground. Other effects fall from a point and keep their impacts.
  const weather = spread === 'weather';
  const flatCurtain = def.category === 'weather' && !spread && !spec.depth;
  const response = !field && !clock.ground && !spec.orbit && !spec.pull && !weather
    && (flight || (ay < 0 && !flatCurtain)) && impactFor(spec);
  const spatial = !!flight || (field && spatialField(field));
  // Recorded rebounds are instanced. Stretched streaks and animated pictures need the sprite cursor.
  const track: FieldSpec | undefined = !inferred && flight?.path && offset === undefined && !sheet && !spec.each && !stretch && typeof spec.color !== 'function'
    ? { ...spec, ...flight, color: spec.color } : undefined;
  const source = field ?? track;
  const packet = source && fieldPacket(source, { index, look, top, vertical, ax, ay, drag, paint, alphaOver,
    period, emit, turns, shape, soft, param, add, outline, solid, level, rotMode, picAspect: pic ? picAspect : 0,
    floor: clock.ground ? null : look.floor });
  const p = PARTICLE;
  const pr = p.r as [number, number, number, number];

  return {
    particles,
    draw(run) {
      const n = particles.count;
      const base = (clock.stop ? run.stopAge : 0) + clock.at;
      // The part's own clock (PartStyle.delay, speed): later by its delay, faster by its rate.
      let lt = (run.age - base - m.delay) * m.rate;
      if (lt < 0 && lt > -TICK) lt = 0;
      if (!(lt >= 0)) return;
      const stopLt = Math.min(window, clock.stop || run.reversed ? Infinity : (run.stopAge - base - m.delay) * m.rate);
      ending(spec, clock, run, m);
      const endA = END.a;
      const endS = END.s;
      const endO = END.o;
      // A floor-based 3D view keeps the cloud fixed as the camera orbits. In a screen
      // view the normal is the depth axis, as for ordinary sprites.
      const pending = run.frame.deferSpatial && spatial && (field || track) && particles.limit > 0
        && lt < Math.min(stopLt, period === Infinity ? emit : Infinity) + maxOf(spec.life);
      if (pending) run.frame.needsSpatial = true;
      const contact = response && run.frame.contact;
      const world = (spatial || !!contact) && !pending && !run.frame.flatParticles && !clock.ground && floorView(run.view);
      const frame = run.frame;
      const depth = offset !== undefined && (frame.spatialRibbons ?? (!frame.flatParticles && floorView(run.view)));
      const uprightDepth = depth && !clock.ground && floorView(run.view);
      const anchored = spread && spread !== 'cloud';
      const uprightWorld = !clock.ground && floorView(run.view) && (Boolean(anchored) || uprightDepth || (world && !inferred));
      const pl = placed(run, clock.ground, spec.flat === true, m, uprightWorld);
      // A weather curtain owns its splash layer. End streaks at the floor
      // rather than bouncing them as sparks or emitting a second splash.
      const rainFloor = weather && !floor && frame.contact
        ? localFloor(frame.contact, pl, run.ox, run.oy, run.oz) : undefined;
      const upright = pic?.upright === true ? uprightRot(pl, run.view) : null;
      if (packet && (!track || (!pending && !run.frame.skipPaths && (world || run.frame.lazyPaths || (track.path && run.fieldPaths?.[track.path]))))) {
        packet(run, pl, particles, lt, stopLt, endA * (clock.loop ? run.rise : 1), endS, endO, upright, pic, world);
        return;
      }
      // Inferred sprites keep their authored screen path, so they never take the ground response.
      const surface = world && contact && response && !inferred ? { ...response, y: localFloor(contact, pl, run.ox, run.oy, run.oz) } : null;
      if ((world && flight && inferred) || (spread === 'cloud' && !surface)) {
        // Point and disc centres can be attached to a billboard. Only displace its depth along world Z.
        pl.bnx = -run.view.groundY[0]; pl.bny = -run.view.groundY[1]; pl.bnz = -run.view.groundY[2];
      }
      const path = inferred && world && flight?.path && !frame.skipPaths
        ? run.fieldPaths?.[flight.path] ?? frame.reach?.path(flight.path) : undefined;
      const stretching = amount > 0 && cap > 1 && Number.isFinite(cap) && !run.reduced && !pic;
      const texBefore = frame.tex;
      if (pic) frame.tex = sheet ?? pic;
      const finite = period !== Infinity;
      const until = frame.markCount + particles.limit;
      for (let rank = 0; rank < particles.candidates && frame.markCount < until; rank++) {
        const i = particles.index(rank, run.seed, index);
        const bi = emit > 0 ? (emit * (i + hash01(run.seed, index, i, 7919))) / n : 0;
        let k = 0;
        let age = lt - bi;
        if (finite) {
          k = Math.floor(age / period);
          age -= k * period;
          if (k * period + bi > stopLt) {
            k -= 1;
            age += period;
          }
          if (k * period + bi > stopLt) continue;
          if (k < 0 && !run.seamless) continue;
        } else if (age < 0 || bi > stopLt) continue;
        RNG.reset(hash(run.seed, index, i, !finite ? 0 : run.seamless ? turnOf(k, turns) : k));
        pr[0] = RNG.next(); pr[1] = RNG.next(); pr[2] = RNG.next(); pr[3] = RNG.next();
        const life = Math.min(pick(spec.life, RNG.next(), 1), period);
        if (age >= life) continue;
        const u = age / life;

        let x0 = 0;
        let y0 = 0;
        let outward = RNG.next() * TAU;
        const ra = RNG.next();
        const rb = RNG.next();
        if (from.shape === 'disc' || from.shape === 'ring') {
          const ang = ra * TAU;
          const rad = from.shape === 'ring' ? from.r : from.r * Math.sqrt(rb);
          x0 = Math.cos(ang) * rad + (from.at?.[0] ?? 0);
          y0 = Math.sin(ang) * rad + (from.at?.[1] ?? 0);
          outward = ang;
        } else if (from.shape === 'arc') {
          const ang = lerp(from.a0, from.a1, ra);
          x0 = Math.cos(ang) * from.r + (from.at?.[0] ?? 0);
          y0 = Math.sin(ang) * from.r + (from.at?.[1] ?? 0);
          outward = ang;
        } else if (from.shape === 'box') {
          x0 = (ra - 0.5) * from.w + (from.at?.[0] ?? 0);
          y0 = (rb - 0.5) * from.h + (from.at?.[1] ?? 0);
        } else if (from.shape === 'line') {
          x0 = lerp(from.from[0], from.to[0], ra);
          y0 = lerp(from.from[1], from.to[1], ra);
        } else {
          x0 = from.at?.[0] ?? 0;
          y0 = from.at?.[1] ?? 0;
        }
        const cone = RNG.next() - 0.5;
        // Reuse the seeded cone sample, so seeks, loops and every other particle property keep their streams.
        const theta = vertical ? cone * TAU : spec.dir === undefined ? outward + cone * (spec.spread ?? 0) : spec.dir + cone * (spec.spread ?? 0.5);
        let gx = ax;
        let gy = ay;
        if (top && look.lift !== 0 && (vertical || spec.dir === undefined)) {
          // Buoyancy spreads even a stationary puff. Keep wind and any explicit gravity in their own axes.
          const bearing = vertical ? theta : outward;
          gx += Math.cos(bearing) * look.lift;
          gy += Math.sin(bearing) * look.lift;
        }
        const speed = pick(spec.speed, RNG.next(), 0);
        let z = 0, vz = 0, plane = speed, launchZ = 0, startZ = 0;
        if (world && flight) {
          const height = 2 * (inferred ? pr[3] : ra) - 1, rad = flight.from3d.r * Math.cbrt(rb);
          const radius = rad * Math.sqrt(1 - height * height);
          if (!inferred) {
            x0 = flight.from3d.at[0] + Math.cos(outward) * radius;
            y0 = flight.from3d.at[1] + Math.sin(outward) * radius;
          }
          const tilt = (flight.tilt ?? 0) + Math.asin(2 * pr[3] - 1) * .74;
          const dragZ = flight.dragZ ?? drag, launch = Math.sin(tilt) * speed;
          const decayZ = Math.exp(-dragZ * age);
          startZ = flight.from3d.at[2] + height * rad; launchZ = launch;
          z = startZ + launch * (dragZ > 1e-4 ? (1 - decayZ) / dragZ : age);
          vz = launch * decayZ;
          if (flight.flowZ) z += flight.flowZ * age * Math.sin(6 * pr[1] + age);
          if (inferred) {
            // Preserve the authored front trajectory, including the radius and bearing of a disc.
            z = height * rad * .4 + (path ? pathDepth(path, hash(run.seed, index), i, u) * (flight.pathScale ?? 1) : z * .3);
            vz *= .3;
          } else plane *= Math.cos(tilt);
        }
        const vx = Math.cos(theta) * plane;
        const vy = Math.sin(theta) * plane;
        let d = age;
        let g = 0.5 * age * age;
        let decay = 1;
        if (drag > 1e-4) {
          decay = Math.exp(-drag * age);
          d = (1 - decay) / drag;
          g = (age - d) / drag;
        }
        if (spread === 'cloud') {
          // Keep impact births on their exact arc or line. Only a shallow velocity leaves the edge.
          const edge = from.shape === 'arc' || from.shape === 'line';
          const width = from.shape === 'box' ? from.w * .16 : from.shape === 'disc' || from.shape === 'ring' ? from.r * .35 : 0;
          const h = 2 * pr[3] - 1;
          startZ = h * Math.min(width, def.extent * .16);
          launchZ = h * Math.min(Math.abs(speed) * .24, def.extent * .14 / life) * (edge ? .5 : 1);
          z = startZ + launchZ * d;
        } else if (spread === 'burst') {
          const r = from.shape === 'disc' || from.shape === 'ring' ? from.r : 0;
          const h = 2 * pr[3] - 1;
          startZ = h * r * .65;
          launchZ = h * speed * (spec.dir === undefined ? .68 : .22);
          z = startZ + launchZ * d;
        }
        let x = x0 + vx * d + gx * g;
        let y = y0 + vy * d + gy * g;
        let vxNow = vx * decay + gx * (drag > 1e-4 ? d : age);
        let vyNow = vy * decay + gy * (drag > 1e-4 ? d : age);
        let splat = 0;
        if (surface && !floor) {
          bounced(x0, Math.max(surface.y, y0), vx, vy, gx, gy, drag, age, surface, startZ, launchZ, flight?.dragZ);
          if (FLIGHT.landed && surface.limit < 0) continue;
          if (FLIGHT.landed && surface.limit === 0) {
            splat = Math.min(1, FLIGHT.since / .09);
            if (splat === 1) continue;
          }
          x = FLIGHT.x; y = FLIGHT.y; vxNow = FLIGHT.vx; vyNow = FLIGHT.vy;
          z = FLIGHT.z; vz = FLIGHT.vz;
          if (flight?.flowZ && !FLIGHT.landed) z += flight.flowZ * age * Math.sin(6 * pr[1] + age);
        } else if (floor) {
          bounced(x0, y0, vx, vy, gx, gy, drag, age, floor);
          x = FLIGHT.x; y = FLIGHT.y; vxNow = FLIGHT.vx; vyNow = FLIGHT.vy;
        }
        if (spec.wobble) {
          const w = age * spec.wobble.freq;
          x += spec.wobble.amp * noise1(w + pr[0] * 97, 11);
          y += spec.wobble.amp * noise1(w + pr[1] * 97, 23);
          if (stretching) {
            const scale = spec.wobble.amp * spec.wobble.freq;
            vxNow += scale * noiseSlope(w + pr[0] * 97, 11);
            vyNow += scale * noiseSlope(w + pr[1] * 97, 23);
          }
        }
        const omega = spec.orbit === undefined ? 0 : pick(spec.orbit, RNG.next(), 0);
        const orbit = omega * age;
        if (orbit !== 0) {
          const c = Math.cos(orbit);
          const s = Math.sin(orbit);
          const tx = x * c - y * s;
          y = x * s + y * c;
          x = tx;
          const tvx = vxNow * c - vyNow * s;
          vyNow = vxNow * s + vyNow * c;
          vxNow = tvx;
        }
        if (stretching && omega !== 0) {
          vxNow -= omega * y;
          vyNow += omega * x;
        }
        if (spec.pull) {
          const t = at(spec.pull.over, u, 0);
          if (stretching) {
            const slope = pullSlope(spec.pull.over, u, life);
            vxNow = (1 - t) * vxNow + (spec.pull.to[0] - x) * slope;
            vyNow = (1 - t) * vyNow + (spec.pull.to[1] - y) * slope;
          }
          x = lerp(x, spec.pull.to[0], t);
          y = lerp(y, spec.pull.to[1], t);
        }
        if (jitter > 0) {
          // The element's crackle: each particle jumps a little, 24 times a second.
          const beat = Math.floor(run.age * 24 + 1e-6);
          x += (hash01(run.seed, index + 4096, i, beat) - 0.5) * 0.24 * jitter;
          y += (hash01(run.seed, index + 8192, i, beat) - 0.5) * 0.24 * jitter;
        }
        // The theme's size boost is for small marks, which vanish in hard-edged styles; big puffs keep their size.
        const size0 = pick(spec.size, RNG.next(), 1);
        const size = size0 * at(spec.sizeOver, u, 1) * (1 + (look.chunk - 1) * clamp01((0.8 - size0) / 0.5));
        const aspect = pick(spec.aspect, RNG.next(), 1);
        const spin = spec.spin === undefined ? 0 : pick(spec.spin, RNG.next(), 0) * age;
        const rot = rotMode === 'velocity' ? (arrow || spec.rot !== undefined || aspect >= 1.25 ? Math.atan2(vyNow, vxNow) : 0)
          : rotMode === 'radial' ? Math.atan2(y, x)
          : pick(rotMode, RNG.next(), 0) + spin;
        paint(u, pr[2], RGB);
        p.i = i; p.n = n; p.u = u; p.age = age; p.life = life;
        p.x = x; p.y = y; p.z = spec.depth ? (pr[3] - 0.5) * spec.depth : z;
        p.vx = vxNow; p.vy = vyNow; p.size = size; p.aspect = aspect; p.rot = rot;
        const lifeFade = at(alphaOver, u, 1);
        p.alpha = baseAlpha * lifeFade;
        p.rgb[0] = RGB[0]; p.rgb[1] = RGB[1]; p.rgb[2] = RGB[2];
        p.glow = add;
        if (spec.each) spec.each(p);
        if (weather && rainFloor !== undefined && from.shape === 'box') {
          if (spec.name === 'splashes') p.y += rainFloor - (from.at?.[1] ?? 0) + from.h / 2;
          else if (p.y < rainFloor) continue;
        }
        if (spread && !p.z) {
          // Use the same birth samples on every seek, without consuming any of the author's random stream.
          const h = 2 * pr[3] - 1;
          if (spread === 'column' && from.shape === 'box') {
            // The chord of a circular footprint at the particle's authored x.
            p.z = from.w * Math.sqrt(ra * (1 - ra)) * h;
          } else if (spread === 'shell') {
            // Tilt each orbit around a diameter. Keep every glint on the same sphere as the shaded rim.
            const tilt = h * 1.25;
            p.z = p.y * Math.sin(tilt);
            p.y *= Math.cos(tilt);
          }
        }
        if (splat) { p.rot = 0; p.size *= .48; p.aspect = 3 + splat * 4; p.alpha *= 1 - splat; }
        if (stretching && !splat) stretchMark(p, pl, run.view, m.rate, amount, cap, vz);
        // An alpha `each` lowered (the soft edge of an area, a flicker) is a fade like the fade over life.
        const eachFade = spec.each && p.alpha < baseAlpha * lifeFade ? Math.max(0, p.alpha) / (baseAlpha * lifeFade) : 1;
        // What the game asked for stands whatever `each` wrote: its blend, and its floor under a particle that started above it.
        if (blent) p.glow = add;
        if (floor && y0 >= floor.y && p.y < floor.y) p.y = floor.y;
        let wx = 0;
        let wy = 0;
        let wz = 0;
        if (spec.world) {
          // The moment this particle was let go, on the effect's clock.
          run.originAt(own ? base + m.delay + ((finite ? k * period : 0) + bi) / m.rate : base + (finite ? k * period : 0) + bi, ORIGIN);
          wx = ORIGIN[0] - run.ox; wy = ORIGIN[1] - run.oy; wz = ORIGIN[2] - run.oz;
        }
        if (surface && contact) {
          const n = contact.normal;
          p.y = Math.max(p.y, surface.y - (wx*n[0] + wy*n[1] + wz*n[2]) / Math.max(1e-8, pl.s));
        }
        // A flat host scales local z into pixels but clips outside [-1, 1]. Project only opted-in
        // sprites here: existing depth/each layers keep their original mark coordinates.
        if (offset !== undefined) p.z = depth ? p.z + (typeof offset === 'function' ? offset(p) : offset) : 0;
        let alpha = p.alpha * endA * (clock.loop ? run.rise : 1);
        let sized = p.size * endS;
        if (solid > 0) {
          // The fade over life and the effect's release keep their visual weight (area x alpha) but most of it
          // becomes a smaller mark instead of a fainter one.
          sized *= level.size;
          alpha *= level.a;
          const fade = clamp01(lifeFade * eachFade * endA * (clock.loop ? run.rise : 1));
          if (fade > 0.003 && fade < 1) {
            sized *= fade ** (solid * 0.5);
            alpha *= fade ** -solid;
          }
        }
        // A picture keeps its own proportions: the stretch of the mark it stands in for is not laid on it.
        frame.mark(pl, p.x, p.y, p.z, sized, pic ? picAspect : p.aspect, upright ?? p.rot, shape, p.rgb[0], p.rgb[1], p.rgb[2],
          alpha * endO, sheet ? sheetTime(sheet, age, u, pr[2]) : soft, param, p.glow, outline, pr[2], u, wx, wy, wz);
      }
      if (pic) frame.tex = texBefore;
    },
  };
}

const PX: number[] = [];
const PY: number[] = [];
const PZ: number[] = [];
// Reused only in depth-enabled views: a later sample can supply the first z of a mixed path.
const ribbonLocal: number[] = [];

/** Lay a strip along the host-space points in PX/PY/PZ. */
function strip(
  frame: Frame, count: number, nx: number, ny: number, nz: number, width: (q: number) => number,
  paint: PaintFn, paintAt: (q: number) => number, alpha: number, add: number, soft: number,
): void {
  let lx = 0, ly = 0, lz = 0, lr = 0, lg = 0, lb = 0, rx = 0, ry = 0, rz = 0, lq = 0;
  for (let j = 0; j < count; j += 1) {
    const a = Math.max(0, j - 1);
    const b = Math.min(count - 1, j + 1);
    const tx = (PX[b] ?? 0) - (PX[a] ?? 0);
    const ty = (PY[b] ?? 0) - (PY[a] ?? 0);
    const tz = (PZ[b] ?? 0) - (PZ[a] ?? 0);
    let sx = ny * tz - nz * ty;
    let sy = nz * tx - nx * tz;
    let sz = nx * ty - ny * tx;
    const len = Math.hypot(sx, sy, sz) || 1;
    const q = count > 1 ? j / (count - 1) : 0;
    const w = width(q) / len;
    sx *= w; sy *= w; sz *= w;
    const cx = PX[j] ?? 0;
    const cy = PY[j] ?? 0;
    const cz = PZ[j] ?? 0;
    paint(paintAt(q), 0, RGB);
    if (j > 0) {
      // Each quad is four triangles around its centre. The split is symmetric, so a host whose y axis points the
      // other way (where left and right swap) draws exactly the same pixels, and a tapering strip shades evenly.
      const nlx = cx - sx, nly = cy - sy, nlz = cz - sz, nrx = cx + sx, nry = cy + sy, nrz = cz + sz;
      const mx = (lx + rx + nlx + nrx) / 4, my = (ly + ry + nly + nry) / 4, mz = (lz + rz + nlz + nrz) / 4;
      const mq = (lq + q) / 2, mr = (lr + RGB[0]) / 2, mg = (lg + RGB[1]) / 2, mb = (lb + RGB[2]) / 2;
      frame.vert(lx, ly, lz, add, lq, -1, soft, lr, lg, lb, alpha);
      frame.vert(rx, ry, rz, add, lq, 1, soft, lr, lg, lb, alpha);
      frame.vert(mx, my, mz, add, mq, 0, soft, mr, mg, mb, alpha);
      frame.vert(rx, ry, rz, add, lq, 1, soft, lr, lg, lb, alpha);
      frame.vert(nrx, nry, nrz, add, q, 1, soft, RGB[0], RGB[1], RGB[2], alpha);
      frame.vert(mx, my, mz, add, mq, 0, soft, mr, mg, mb, alpha);
      frame.vert(nrx, nry, nrz, add, q, 1, soft, RGB[0], RGB[1], RGB[2], alpha);
      frame.vert(nlx, nly, nlz, add, q, -1, soft, RGB[0], RGB[1], RGB[2], alpha);
      frame.vert(mx, my, mz, add, mq, 0, soft, mr, mg, mb, alpha);
      frame.vert(nlx, nly, nlz, add, q, -1, soft, RGB[0], RGB[1], RGB[2], alpha);
      frame.vert(lx, ly, lz, add, lq, -1, soft, lr, lg, lb, alpha);
      frame.vert(mx, my, mz, add, mq, 0, soft, mr, mg, mb, alpha);
    }
    lx = cx - sx; ly = cy - sy; lz = cz - sz; rx = cx + sx; ry = cy + sy; rz = cz + sz;
    lr = RGB[0]; lg = RGB[1]; lb = RGB[2]; lq = q;
  }
}

function ribbonLayer(spec: RibbonSpec, def: EffectDef, look: Look, m: Mods, part?: PartMods): Layer {
  let bow: boolean | undefined;
  const clock = clockOf(spec, def);
  const paint = compilePaint(spec.color, look);
  const segments = Math.max(2, spec.segments ?? 24);
  const add = addOf(look, clamp01(spec.glow ?? 0.5) * look.glow);
  const taper = spec.taper ?? ((q: number): number => Math.sin(Math.PI * q) ** 0.6);
  return {
    draw(run) {
      if (phase(clock, run, m) < 0) return;
      const u = PHASE.u;
      const head = clamp01(at(spec.head, u, 1));
      const tail = clamp01(at(spec.tail, u, 0));
      ending(spec, clock, run, m);
      const endS = END.s;
      const endO = END.o;
      let alpha = at(spec.alpha, u, 1) * END.a * (clock.loop ? run.rise : 1);
      if (head - tail < 1e-4 || alpha * endO <= 0.003) return;
      // Flat themes: a fading ribbon thins instead of turning into a ghost (Theme.solid).
      let thin = 1;
      if (look.solid > 0 && alpha < 1) {
        thin = alpha ** look.solid;
        alpha **= 1 - look.solid;
      }
      const pl = placed(run, clock.ground, true, m);
      const { frame, view } = run;
      const depth = spatialDepth(run);
      let authored = false;
      for (let j = 0; j <= segments; j += 1) {
        const pt = spec.path(lerp(tail, head, j / segments), u);
        if (pt.length === 3) authored = true;
        if (depth) {
          ribbonLocal[3 * j] = pt[0]; ribbonLocal[3 * j + 1] = pt[1]; ribbonLocal[3 * j + 2] = pt[2] ?? 0;
          if (authored) continue;
        }
        // Keep the planar transform for pairs and for the x/y projection of spatial paths.
        PX[j] = pl.ox + pl.s * (pl.bxx * pt[0] + pl.byx * pt[1]);
        PY[j] = pl.oy + pl.s * (pl.bxy * pt[0] + pl.byy * pt[1]);
        PZ[j] = pl.oz + pl.s * (pl.bxz * pt[0] + pl.byz * pt[1]);
      }
      if (authored && depth) {
        // Use the same basis for the whole strip, including pairs (z = 0). Only the centreline
        // uses particle axes; the width still faces the camera or lies on the ground.
        const world = !clock.ground && floorView(view);
        const pos = world ? placed(run, false, false, m, true) : pl;
        for (let j = 0; j <= segments; j += 1) {
          const x = ribbonLocal[3 * j]!, y = ribbonLocal[3 * j + 1]!, z = ribbonLocal[3 * j + 2]!;
          PX[j] = pos.ox + pos.s * (pos.bxx * x + pos.byx * y + pos.bnx * z);
          PY[j] = pos.oy + pos.s * (pos.bxy * x + pos.byy * y + pos.bny * z);
          PZ[j] = pos.oz + pos.s * (pos.bxz * x + pos.byz * y + pos.bnz * z);
        }
      }
      if (!authored && frame.reach && run.depthLayout !== false && !run.reduced && !frame.clip && !frame.blend
        && (bow ??= ribbonDepth(def, spec, look, part))) {
        // Anchor the visible ends, even while the stroke is being written or erased. A shared
        // profile keeps coincident passes together regardless of their width or tessellation.
        const span = Math.hypot(PX[segments]! - PX[0]!, PY[segments]! - PY[0]!, PZ[segments]! - PZ[0]!);
        const bend = Math.min(span * .085, pl.s * def.extent * .12);
        const axis = run.view.groundY;
        if (bend > 0) {
          for (let j = 1; j < segments; j++) {
            const t = j / segments, z = 4 * bend * t * (1-t);
            PX[j] = PX[j]! - z * axis[0]; PY[j] = PY[j]! - z * axis[1]; PZ[j] = PZ[j]! - z * axis[2];
          }
          frame.reach.used?.('layout');
        }
      }
      const half = at(spec.width, u, 0.1) * 0.5 * pl.s * thin * endS;
      strip(run.frame, segments + 1, pl.bnx, pl.bny, pl.bnz, (q) => half * taper(q), paint,
        (q) => lerp(tail, head, q), alpha * endO, add, look.edge);
    },
  };
}

function trailLayer(spec: TrailSpec, def: EffectDef, look: Look, m: Mods): Layer {
  const clock = clockOf(spec, def);
  const paint = compilePaint(spec.color, look);
  const segments = Math.max(2, spec.segments ?? 20);
  const add = addOf(look, clamp01(spec.glow ?? 0.6) * look.glow);
  return {
    draw(run) {
      if (phase(clock, run, m) < 0) return;
      const u = PHASE.u;
      ending(spec, clock, run, m);
      const endS = END.s;
      const endO = END.o;
      let alpha = at(spec.alpha, u, 1) * END.a * (clock.loop ? run.rise : 1);
      if (alpha * END.o <= 0.003) return;
      let thin = 1;
      if (look.solid > 0 && alpha < 1) {
        thin = alpha ** look.solid;
        alpha **= 1 - look.solid;
      }
      const pl = placed(run, clock.ground, true, m);
      // The head is where the effect is now (run.ox), which follows the game's clock even in a stepped theme.
      const end = run.reversed ? run.rawAge : Math.min(run.rawAge, run.stopAge);
      for (let j = 0; j <= segments; j += 1) {
        run.originAt(Math.max(0, end - spec.length * (1 - j / segments)), ORIGIN);
        PX[j] = ORIGIN[0]; PY[j] = ORIGIN[1]; PZ[j] = ORIGIN[2];
      }
      if (m.tf) {
        // A part the game moved (PartStyle.offset) trails from where it is drawn.
        const mx = pl.ox - run.ox; const my = pl.oy - run.oy; const mz = pl.oz - run.oz;
        for (let j = 0; j <= segments; j += 1) { PX[j] = (PX[j] ?? 0) + mx; PY[j] = (PY[j] ?? 0) + my; PZ[j] = (PZ[j] ?? 0) + mz; }
      }
      const half = at(spec.width, u, 0.1) * 0.5 * pl.s * thin * endS;
      strip(run.frame, segments + 1, pl.bnx, pl.bny, pl.bnz, (q) => half * q ** 0.7, paint, (q) => q, alpha * endO, add, look.edge);
    },
  };
}

function shapeItem(def: ShapeDef): ShapeItem {
  return {
    kind: 'shape', def, screen: false, anchor: null, pos: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0],
    p: new Float32Array(16), c: new Float32Array(12), t: [0, 0, 0, 1], add: 0, aspect: 1, unit: 0,
  };
}

/** `thin` multiplies input number `thinSlot`: a flat theme thinning a fading shape (see shapeLayer). */
function fillShape(item: ShapeItem, shape: ShapeDef, spec: { color?: Role; color2?: Role; color3?: Role; p?: Record<string, Curve> }, look: Look, u: number, playSeed: number, hw: number, hh: number, closing?: Record<string, Curve>, end = 0, thinSlot = -1, thin = 1): void {
  let slot = 0;
  for (const name in shape.params) {
    if (slot >= 16) break;
    const v = at(spec.p?.[name], u, shape.params[name] ?? 0);
    // `close.p` scales a shape's inputs over the release.
    const w = closing ? v * at(closing[name], end, 1) : v;
    item.p[slot] = slot === thinSlot ? w * thin : w;
    slot += 1;
  }
  const c0 = look.rgb[spec.color ?? 'primary'];
  const c1 = look.rgb[spec.color2 ?? spec.color ?? 'primary'];
  const c2 = look.rgb[spec.color3 ?? spec.color2 ?? spec.color ?? 'primary'];
  item.c.set(c0, 0); item.c.set(c1, 4); item.c.set(c2, 8);
  // The spare fourth numbers carry what GLSL reads as PLAY and SIZE.
  item.c[3] = playSeed; item.c[7] = hw; item.c[11] = hh;
}

/** Keep the centre's axes (b) independent of the quad's axes (f), as Frame.mark does. */
function orientedPlace(run: Run, spec: { space?: LayerTiming['space']; facing?: ShapeSpec['facing'] }, m: Mods, pos: Vec2 | Vec3, out?: Layer): Place {
  const ground = spec.space === 'ground';
  const spatial = (pos.length === 3 || spec.facing !== undefined) && spatialDepth(run);
  if (out) out.spatialPos = spatial && pos.length === 3;
  if (!spatial) return placed(run, ground, true, m);

  const world = pos.length === 3 && !ground && floorView(run.view);
  const pl = placed(run, ground, true, m, world);
  const facing = spec.facing ?? (ground ? 'floor' : 'camera');
  const onFloor = facing !== 'camera';
  // The player keeps separate view, floor and upright places. Take the artwork's transform from
  // the matching plane when the centre and the face use different planes.
  const face = onFloor === ground && !world ? pl : placed(run, onFloor, true, m);
  pl.lying = face.lying;
  pl.fxx = face.bxx; pl.fxy = face.bxy; pl.fxz = face.bxz;
  pl.fyx = face.byx; pl.fyy = face.byy; pl.fyz = face.byz;
  if (facing !== 'camera' && facing !== 'floor') {
    // Turn the floor's right axis about its normal, then tilt the second axis up.
    // A vertical normal keeps the floor's original right axis, including at either pole.
    const x = facing === 'upright' ? 0 : facing[0];
    const y = facing === 'upright' ? 0 : ground ? facing[2] : facing[1];
    const z = facing === 'upright' ? 1 : ground ? -facing[1] : facing[2];
    const h = Math.hypot(x, z), length = Math.hypot(h, y);
    const c = h ? z / h : 1, s = h ? x / h : 0;
    const tilt = length ? y / length : 0, rise = length ? h / length : 1;
    const sx = Math.hypot(face.bxx, face.bxy, face.bxz), sy = Math.hypot(face.byx, face.byy, face.byz);
    const across = s * sx / (sy || 1), along = s * sy / (sx || 1);
    pl.fxx = c * face.bxx + across * face.byx;
    pl.fxy = c * face.bxy + across * face.byy;
    pl.fxz = c * face.bxz + across * face.byz;
    pl.fyx = tilt * (c * face.byx - along * face.bxx) + rise * sy * face.bnx;
    pl.fyy = tilt * (c * face.byy - along * face.bxy) + rise * sy * face.bny;
    pl.fyz = tilt * (c * face.byz - along * face.bxz) + rise * sy * face.bnz;
    pl.lying = h === 0 && length > 0;
  }
  return pl;
}

function shapePlace(run: Run, spec: ShapeSpec, m: Mods, pos: Vec2 | Vec3, layer: Layer): Place {
  return orientedPlace(run, spec, m, pos, layer);
}

function shapeLayer(shape: ShapeDef, spec: ShapeSpec, def: EffectDef, look: Look, index: number, m: Mods, matter?: VolumeSpec, foreshortened = false): Layer {
  const clock = clockOf(spec, def);
  const turns = clock.loop ? turnsOf(def, clock.dur, m.rate) : 1;
  const item = shapeItem(shape);
  const add = addOf(look, clamp01(spec.glow ?? 0.5) * look.glow);
  const sizeX: Curve = typeof spec.size === 'object' ? spec.size[0] : spec.size;
  const sizeY: Curve = typeof spec.size === 'object' ? spec.size[1] : spec.size;
  // Flat themes (Theme.solid) draw a shape's see-through level (its alpha curve's peak) and most of its fade (how far
  // below that peak it is, times the release and a loop's rise) as the shape getting thinner, or smaller when it has
  // no thickness input, keeping its visual weight as a particle does (flatLevel, flatFade).
  const solid = look.solid;
  const flat = solid > 0 ? flatShape(shape, spec.alpha) : null;
  // The game's own mark or picture in place of this part (PartStyle.sprite): drawn where the shape is, as large as
  // the shape's box and turned the same way, in the shape's first colour. A picture keeps its own proportions.
  const override = typeof look.mark === 'object' ? look.mark : null;
  // A plain picture for a sprite kind must not also replace procedural shapes.
  const sheet = sheetOf(look.mark === undefined && spec.sheet ? look.pictures?.[spec.sheet] ?? null : override, look);
  const pic = override ?? sheet;
  const stand = pic ? pictureMark(pic, sheet) : typeof look.mark === 'string' ? { shape: SPRITE_SHAPES.get(look.mark) ?? 0, param: 0.35, aspect: 1 } : null;
  const soft = look.mark === 'glow';
  const standAdd = pic ? addOf(look, 0) : add;
  const particles = stand ? new ParticleSlots(1, clock.at + m.delay, clock.stop) : undefined;
  if (particles && !clock.loop) particles.until = particles.at + (clock.dur + TICK) / m.rate;
  const centre = (u: number): Vec2 | Vec3 => typeof spec.pos === 'function' ? spec.pos(u) : (spec.pos ?? [0, 0]);
  const layer: Layer = {
    particles,
    shapePos: spec.pos ? run => phase(clock, run, m) < 0 ? undefined : centre(PHASE.u) : undefined,
    draw(run, sampled) {
      const lt = phase(clock, run, m);
      if (lt < 0) return;
      const u = PHASE.u;
      ending(spec, clock, run, m);
      const own = at(spec.alpha, u, 1);
      const fade = END.a * (clock.loop ? run.rise : 1);
      if (stand) {
        if (particles?.limit === 0) return;
        // It fades as a particle does: fainter in a soft theme, smaller in a flat one.
        let a = own * fade;
        let k = END.s;
        if (solid > 0 && !soft && a > 0.003 && a < 1) { k *= a ** (solid * 0.5); a **= 1 - solid; }
        const w = at(sizeX, u, 1) * k;
        const h = at(sizeY, u, 1) * k;
        if (a * END.o <= 0.003 || w <= 0 || h <= 0) return;
        const pos = sampled ?? centre(u);
        const pl = shapePlace(run, spec, m, pos, layer);
        const c0 = look.rgb[spec.color ?? 'primary'];
        const frame = run.frame;
        const texBefore = frame.tex;
        if (pic) frame.tex = sheet ?? pic;
        frame.mark(pl, pos[0], pos[1], layer.spatialPos ? pos[2]! : 0, pic ? Math.min(h, w / stand.aspect) : h, pic ? stand.aspect : w / h,
          pic?.upright === true ? uprightRot(pl, run.view) : at(spec.rot, u, 0), stand.shape, c0[0], c0[1], c0[2], a * END.o,
          sheet ? sheetTime(sheet, u * clock.dur, u, hash01(run.seed, index)) : soft ? 1 : look.edge, stand.param, standAdd, !pic && !soft && look.outline > 0 && standAdd < 0.5 ? look.outline : 0, 0.5, u);
        if (pic) frame.tex = texBefore;
        if (matter && sheet && frame.volumeSlots !== undefined) {
          fillShape(item, shape, spec, look, u, hash01(run.seed, 0x91a7), w, h);
          item.t[0] = lt; item.t[1] = u; item.t[2] = hash01(run.seed, index, PHASE.k); item.t[3] = a * END.o;
          item.add = add;
        }
        return;
      }
      if (flat) flatFade(flat, solid, clamp01((own / flat.peak) * fade));
      const alpha = own * fade * (flat ? FLAT.a : 1);
      const hw = at(sizeX, u, 1) * END.s * (flat ? FLAT.size : 1);
      let hh = at(sizeY, u, 1) * END.s * (flat ? FLAT.size : 1);
      if (alpha * END.o <= 0.003 || hw <= 0 || hh <= 0) return;
      // Let the floor supply perspective while retaining some of the artist's ellipse.
      if (foreshortened && hh < hw) hh = Math.sqrt(hw * hh);
      const pos = sampled ?? centre(u);
      const pl = shapePlace(run, spec, m, pos, layer);
      const rot = at(spec.rot, u, 0);
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      if (layer.spatialPos) {
        item.pos[0] = pl.ox + pl.s * (pl.bxx * pos[0] + pl.byx * pos[1] + pl.bnx * pos[2]!);
        item.pos[1] = pl.oy + pl.s * (pl.bxy * pos[0] + pl.byy * pos[1] + pl.bny * pos[2]!);
        item.pos[2] = pl.oz + pl.s * (pl.bxz * pos[0] + pl.byz * pos[1] + pl.bnz * pos[2]!);
      } else {
        item.pos[0] = pl.ox + pl.s * (pl.bxx * pos[0] + pl.byx * pos[1]);
        item.pos[1] = pl.oy + pl.s * (pl.bxy * pos[0] + pl.byy * pos[1]);
        item.pos[2] = pl.oz + pl.s * (pl.bxz * pos[0] + pl.byz * pos[1]);
      }
      const a = hw * pl.s;
      const b = hh * pl.s;
      item.u[0] = (pl.fxx * c + pl.fyx * s) * a; item.u[1] = (pl.fxy * c + pl.fyy * s) * a; item.u[2] = (pl.fxz * c + pl.fyz * s) * a;
      item.v[0] = (pl.fyx * c - pl.fxx * s) * b; item.v[1] = (pl.fyy * c - pl.fxy * s) * b; item.v[2] = (pl.fyz * c - pl.fxz * s) * b;
      item.lying = pl.lying; item.floor = pl.floor;
      fillShape(item, shape, spec, look, u, hash01(run.seed, 0x91a7), hw, hh, clock.stop || run.end <= 0 ? undefined : spec.close?.p, run.end, flat ? flat.slot : -1, FLAT.thin);
      item.t[0] = lt; item.t[1] = u; item.t[2] = hash01(run.seed, index, run.seamless ? turnOf(PHASE.k, turns) : PHASE.k); item.t[3] = alpha * END.o;
      item.add = add;
      item.aspect = hw / hh;
      run.frame.items.push(item);
    },
  };
  return matter ? volumeLayer(matter, layer, item) : layer;
}

function postLayer(shape: ShapeDef, spec: PostSpec, def: EffectDef, look: Look, index: number, m: Mods): Layer {
  const clock = clockOf(spec, def);
  const item = shapeItem(shape);
  item.screen = true;
  const fallback = spec.fallback && spec.fallback !== 'none' ? shapeLayer(spec.fallback.shape, spec.fallback.spec, def, look, index, m) : null;
  // When its flashes start, as the flash limiter counts them (Builder.post gives it the same two numbers).
  const flashAt = clock.at + m.delay;
  const flashDur = clock.dur / m.rate;
  return {
    particles: fallback?.particles,
    draw(run) {
      if (shape.warp && (!run.sceneImage || run.reduced)) {
        if (fallback && !run.reduced) fallback.draw(run);
        return;
      }
      if (spec.flash && run.reduced) return;
      const lt = phase(clock, run, m);
      if (lt < 0) return;
      const u = PHASE.u;
      ending(spec, clock, run, m);
      const alpha = at(spec.alpha, u, 1) * END.a * (clock.loop ? run.rise : 1);
      const outAlpha = spec.flash ? Math.min(alpha * END.o, run.flashMax ?? 1) : alpha * END.o;
      if (outAlpha <= 0.003) return;
      if (spec.flash && !run.flashOn(index, PHASE.k, (clock.stop ? run.stopAge : 0) + flashAt + PHASE.k * flashDur)) return;
      item.anchor = spec.anchored ? [run.ox, run.oy, run.oz] : null;
      item.pos[0] = run.ox; item.pos[1] = run.oy; item.pos[2] = run.oz;
      // A part's size (PartStyle.size) reaches a full-screen shape through its unit, which is what GLSL reads as UNIT.
      item.unit = run.s * m.size;
      fillShape(item, shape, spec, look, u, hash01(run.seed, 0x91a7), 0, 0);
      item.t[0] = lt; item.t[1] = u; item.t[2] = hash01(run.seed, index); item.t[3] = outAlpha;
      item.add = 0;
      run.frame.items.push(item);
    },
  };
}

function textLayer(spec: TextSpec, def: EffectDef, look: Look, fallbackText: string, m: Mods): Layer {
  const clock = clockOf(spec, def);
  const font = look.theme.font;
  const item: TextItem = {
    kind: 'text', text: spec.text ?? fallbackText, family: font.family, weight: font.weight, outline: font.outline,
    pos: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], rgba: [1, 1, 1, 1],
  };
  const rgb = look.rgb[spec.color];
  return {
    draw(run) {
      if (phase(clock, run, m) < 0 || item.text === '') return;
      const u = PHASE.u;
      ending(spec, clock, run, m);
      const alpha = at(spec.alpha, u, 1) * END.a * (clock.loop ? run.rise : 1);
      const size = at(spec.size, u, 0.5) * END.s;
      if (alpha * END.o <= 0.003 || size <= 0) return;
      const pos = typeof spec.pos === 'function' ? spec.pos(u) : (spec.pos ?? [0, 0]);
      const baseRot = at(spec.rot, u, 0);
      const k = size * 0.5;
      const spatial = (pos.length === 3 || spec.facing !== undefined) && spatialDepth(run);
      if (spatial) {
        const pl = orientedPlace(run, spec, m, pos);
        const c = Math.cos(baseRot);
        const s = Math.sin(baseRot);
        const z = pos.length === 3 ? pos[2]! : 0;
        item.pos[0] = pl.ox + pl.s * (pl.bxx * pos[0] + pl.byx * pos[1] + pl.bnx * z);
        item.pos[1] = pl.oy + pl.s * (pl.bxy * pos[0] + pl.byy * pos[1] + pl.bny * z);
        item.pos[2] = pl.oz + pl.s * (pl.bxz * pos[0] + pl.byz * pos[1] + pl.bnz * z);
        const ks = k * pl.s;
        item.u[0] = (pl.fxx * c + pl.fyx * s) * ks; item.u[1] = (pl.fxy * c + pl.fyy * s) * ks; item.u[2] = (pl.fxz * c + pl.fyz * s) * ks;
        item.v[0] = (pl.fyx * c - pl.fxx * s) * ks; item.v[1] = (pl.fyy * c - pl.fxy * s) * ks; item.v[2] = (pl.fyz * c - pl.fxz * s) * ks;
        item.lying = pl.lying;
        item.rgba[0] = rgb[0]; item.rgba[1] = rgb[1]; item.rgba[2] = rgb[2]; item.rgba[3] = alpha * END.o;
        item.floor = pl.floor;
      } else {
        // A part the game turned or stretched (PartStyle.rotation, stretch) turns and stretches its text too.
        const rot = m.tf ? baseRot + m.tf.rot : baseRot;
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const ku = m.tf ? k * m.tf.sx : k;
        const kv = m.tf ? k * m.tf.sy : k;
        const pl = placed(run, false, false, m);
        const su = ku * pl.s, sv = kv * pl.s;
        // Text keeps the host's own upright, whatever way the effect is turned.
        const rx = run.view.right; const up = run.view.up;
        item.pos[0] = pl.ox + pl.s * (rx[0] * pos[0] + up[0] * pos[1]);
        item.pos[1] = pl.oy + pl.s * (rx[1] * pos[0] + up[1] * pos[1]);
        item.pos[2] = pl.oz + pl.s * (rx[2] * pos[0] + up[2] * pos[1]);
        item.u[0] = (rx[0] * c + up[0] * s) * su; item.u[1] = (rx[1] * c + up[1] * s) * su; item.u[2] = (rx[2] * c + up[2] * s) * su;
        item.v[0] = (up[0] * c - rx[0] * s) * sv; item.v[1] = (up[1] * c - rx[1] * s) * sv; item.v[2] = (up[2] * c - rx[2] * s) * sv;
        item.lying = false;
        item.rgba[0] = rgb[0]; item.rgba[1] = rgb[1]; item.rgba[2] = rgb[2]; item.rgba[3] = alpha * END.o;
        item.floor = pl.floor;
      }
      run.frame.items.push(item);
    },
  };
}

function lightLayer(spec: LightSpec, def: EffectDef, look: Look, m: Mods): Layer {
  const clock = clockOf(spec, def);
  const rgb = look.rgb[spec.color];
  return {
    draw(run) {
      if (!run.lights || phase(clock, run, m) < 0) return;
      ending(spec, clock, run, m);
      const intensity = at(spec.intensity, PHASE.u, 1) * END.a * (clock.loop ? run.rise : 1) * END.o * run.lightGain;
      if (intensity <= 0.003) return;
      const spatial = spec.pos?.length === 3 && spatialDepth(run);
      const world = spatial && !clock.ground && floorView(run.view);
      const pl = placed(run, clock.ground, false, m, world);
      const x = spec.pos?.[0] ?? 0;
      const y = spec.pos?.[1] ?? 0;
      const z = spatial ? (spec.pos?.[2] ?? 0) : 0;
      const light = {
        x: pl.ox + pl.s * (pl.bxx * x + pl.byx * y + pl.bnx * z),
        y: pl.oy + pl.s * (pl.bxy * x + pl.byy * y + pl.bny * z),
        z: pl.oz + pl.s * (pl.bxz * x + pl.byz * y + pl.bnz * z),
        r: rgb[0], g: rgb[1], b: rgb[2], intensity, radius: spec.radius * pl.s,
      };
      if (run.reduced) reducedLights.add(light);
      run.frame.lights.push(light);
    },
  };
}

/** Collects what an effect's `build` declares. One per play. */
export class Builder implements Fx {
  readonly layers: Layer[] = [];
  readonly timed: Timed[] = [];
  motionFn: ((age: number) => Vec2 | Vec3) | null = null;
  flashes = 0;
  readonly flashClocks: FlashClock[] = [];
  loopSounds = 0;
  /** What was declared, in order: the layer kinds and the shapes they draw. For the registry and quality checks. */
  readonly uses: LayerUse[] = [];
  /** The colour roles its layers paint with; null once a paint is code or a layer is a sim, whose roles cannot be told. */
  paints: Set<Role> | null = new Set();
  readonly p: Readonly<Record<string, number>>;
  readonly strength: { value: number; read: boolean };
  get intensity(): number { this.strength.read = true; return this.strength.value; }
  readonly duration: number;
  readonly label: string;
  readonly look: Look;
  readonly rand: RngLike;
  private readonly def: EffectDef;
  private readonly density: number;
  private readonly top: boolean;
  readonly reduced: boolean;
  private readonly inputs: Map<string, number>;
  private readonly aim: { target: [number, number] | null };
  private readonly parts: Readonly<Record<string, PartMods>> | null;
  /** Opacity of full-screen flashes (Styling.flash); at 0 they are left out. */
  private readonly flash: number;
  /** Peak opacity cap of full-screen flashes (Styling.flashMax); at 0 they are left out. */
  private readonly flashMax: number;
  /** Size of every particle (Styling.particleSize). */
  private readonly particleSize: number;
  /** Parts whose shapes a game's picture already stands in for. */
  private readonly pictured = new Set<string>();

  constructor(o: {
    def: EffectDef; look: Look; params: Record<string, number>; intensity: number; text: string; seed: number;
    density: number; reduced: boolean; inputs: Map<string, number>; aim: { target: [number, number] | null };
    /** The game's changes to named parts (Styling.parts), merged. */
    parts?: Readonly<Record<string, PartMods>> | null;
    flash?: number; flashMax?: number; particleSize?: number; top?: boolean;
  }) {
    this.def = o.def;
    this.look = o.look;
    this.p = o.params;
    this.strength = { value: o.intensity, read: false };
    this.duration = o.def.duration;
    this.label = o.text;
    this.rand = new Rng(hash(o.seed, 0xb11d));
    this.density = o.density * (o.reduced ? 0.5 : 1);
    this.reduced = o.reduced;
    this.inputs = o.inputs;
    this.aim = o.aim;
    this.parts = o.parts ?? null;
    this.flash = o.flash ?? 1;
    this.flashMax = o.flashMax ?? 1;
    this.particleSize = o.particleSize ?? 1;
    this.top = o.top === true;
  }

  /** A particle layer's changes: its part's, with the play's particle size. */
  private grains(mods: Mods): Mods {
    return this.particleSize === 1 ? mods : { ...mods, size: mods.size * this.particleSize };
  }

  private partMods(name: string | undefined): PartMods | undefined {
    return name !== undefined && this.parts && Object.hasOwn(this.parts, name) ? this.parts[name] : undefined;
  }

  partOff(name: string): boolean {
    return this.partMods(name)?.off === true;
  }

  /** How the game restyled the part a layer belongs to: its look and multipliers, or null when it is switched off. */
  private part(name: string | undefined, ...paints: (Paint | undefined)[]): { look: Look; mods: Mods } | null {
    // The roles this layer paints with: noted for the whole effect, and what a list of colours given to its part is laid on.
    let own: Set<Role> | null = new Set();
    for (const paint of paints) {
      if (typeof paint === 'function') own = this.paints = null;
      else for (const r of typeof paint === 'string' ? [paint] : paint ?? []) { own?.add(r); this.paints?.add(r); }
    }
    const p = this.partMods(name);
    if (!p) return { look: this.look, mods: NO_MODS };
    if (p.off) return null;
    return { look: partLook(this.look, p, slotsOf(own), this.look.backdrop === 'light' && this.def.timing !== 'transition'), mods: modsOf(p) };
  }

  /** Called just after recording a paint or matter layer. The game's own part colours have priority. */
  private paintedPart(spec: SpritesSpec | FieldSpec | RibbonSpec | TrailSpec | ShapeSpec) {
    const paint = spec.color;
    const ramp = Array.isArray(paint) ? paint as readonly Role[] & { material?: Material; start?: string } : undefined;
    const material = spec.material ?? ramp?.material;
    const highlight = !!material && paint === 'core' && 'color2' in spec && spec.color2 === 'primary' && spec.color3 === 'secondary';
    const part = 'color2' in spec || 'color3' in spec
      ? this.part(spec.name, paint, spec.color2, spec.color3, highlight ? 'accent' : undefined) : this.part(spec.name, paint);
    if (!material) return part;
    const use = this.uses[this.uses.length - 1]!;
    use.material = material;
    const roles = ramp ? [...ramp] : typeof paint === 'string' ? [paint] : [];
    if ('color2' in spec && spec.color2) roles.push(spec.color2);
    if ('color3' in spec && spec.color3) roles.push(spec.color3);
    use.materialRoles = ramp?.start === 'head' ? roles.reverse() : roles;
    if (part) {
      part.look = materialLook(part.look, material, highlight);
      use.materialColors = roles.map(role => part.look.rgb[role]);
    }
    return part;
  }

  get target(): Vec2 | null { return this.aim.target; }
  input(name: string, fallback: number): number { return this.inputs.get(name) ?? fallback; }
  recoloured(part?: string, own = false): boolean {
    return (!own && this.look.recoloured === true) || (part !== undefined && wholeRecolour(this.parts?.[part]?.colors));
  }

  field(spec: FieldSpec): void {
    const use: LayerUse = { kind: 'field', name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', ground: spec.space === 'ground' };
    if (spec.from3d) use.from3d = spec.from3d;
    if (spec.path) use.path = spec.path;
    if ((spec.rate ?? spec.count) === 0) use.empty = true;
    this.uses.push(use);
    const part = this.paintedPart(spec);
    if (!part) { this.layers.push(OFF); return; }
    const i = this.layers.length, { look, mods } = part;
    const make = (s: FieldSpec) => spritesLayer(s, this.def, look, i, this.density * mods.density, this.grains(mods), this.top, s);
    const flat = make(spec);
    this.layers.push(dressed(spatialField(spec) ? flat : automaticLayer(flat, this.def, spec, look,
      this.parts?.[spec.name ?? ''], i, rule => make({ ...spec, ...rule.launch })), look));
  }
  sprites(spec: SpritesSpec): void {
    const use: LayerUse = { kind: 'sprites', ...(spec.sheet ? { sheet: spec.sheet } : {}), name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', ground: spec.space === 'ground' };
    if (spec.flight) use.from3d = spec.flight.from3d;
    if (spec.flight?.path) use.path = spec.flight.path;
    if ((spec.rate ?? spec.count) === 0) use.empty = true;
    this.uses.push(use);
    const part = this.paintedPart(spec);
    if (!part) { this.layers.push(OFF); return; }
    const i = this.layers.length, { look, mods } = part;
    const make = (s: SpritesSpec, l: Look, inferred = false, paintLook = l, spread?: Plan['spread']) => spritesLayer(s, this.def, l, i,
      this.density * mods.density, this.grains(mods), this.top, undefined, inferred, paintLook, spread);
    this.layers.push(dressed(automaticLayer(make(spec, look), this.def, spec, look, this.parts?.[spec.name ?? ''], i,
      (rule, pic) => {
        if (!pic) {
          // Wind widens the spawn box upwind, not the footprint of the shower.
          const depth = rule.spread === 'weather' && spec.from?.shape === 'box' ? this.p.area || spec.from.w : spec.depth;
          return make({ ...spec, depth, flight: rule.launch }, look, !rule.spread, look, rule.spread);
        }
        // The particle already has its exact colour (including live gradients). Tint a neutral simulation with it.
        const white = [1, 1, 1] as const;
        return make(spec, { ...look, mark: { ...pic, tint: true },
          rgb: { ...look.rgb, secondary: white, primary: white, accent: white, core: white } }, false, look);
      }, undefined, shapeItem), look));
  }
  ribbon(spec: RibbonSpec): void {
    this.uses.push({ kind: 'ribbon', name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', ground: spec.space === 'ground' });
    const part = this.paintedPart(spec);
    this.layers.push(part ? dressed(ribbonLayer(spec, this.def, part.look, part.mods, this.parts?.[spec.name ?? '']), part.look) : OFF);
  }
  trail(spec: TrailSpec): void {
    this.uses.push({ kind: 'trail', name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', ground: spec.space === 'ground' });
    const part = this.paintedPart(spec);
    this.layers.push(part ? dressed(trailLayer(spec, this.def, part.look, part.mods), part.look) : OFF);
  }
  shape(def: ShapeDef, spec: ShapeSpec): void {
    // A warp on fx.shape would be drawn by some hosts and silently skipped by the rest, with nothing in its place.
    if (def.flash) throw new Error(`Flash "${def.name}" must use fx.post so the flash limiter can count it`);
    if (def.warp) throw new Error(`shape "${def.name}" is a warp: draw it with fx.post(shape, { anchored: true, fallback }), not fx.shape`);
    this.uses.push({ kind: 'shape', ...(spec.sheet ? { sheet: spec.sheet } : {}), name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', ground: spec.space === 'ground', shape: def.name, ...(spec.p ? { p: spec.p } : {}) });
    const part = this.paintedPart(spec);
    // A picture stands in for a part once, where its first shape is: the part's other shapes are left out.
    const again = part !== null && typeof part.look.mark === 'object' && spec.name !== undefined && this.pictured.has(spec.name);
    if (part && typeof part.look.mark === 'object' && spec.name !== undefined) this.pictured.add(spec.name);
    const matter = part && part.look.mark === undefined && (!spec.name || this.parts?.[spec.name]?.volumetric !== false)
      ? matterVolume(spec, def, spec.sheet ? part.look.pictures?.[spec.sheet] : undefined) : undefined;
    if (!part || again) { this.layers.push(OFF); return; }
    const i = this.layers.length, { look, mods } = part;
    const flat = shapeLayer(def, spec, this.def, look, i, mods, matter);
    this.layers.push(dressed(automaticLayer(flat, this.def, spec, look, this.parts?.[spec.name ?? ''], i,
      (rule, pic) => {
        if (!pic || !rule.sheet) return shapeLayer(def, { ...spec, space: 'ground' }, this.def, look, i, mods, undefined, rule.foreshortened);
        const hot = look.rgb[spec.color], body = look.rgb[spec.color2 ?? spec.color];
        const rgb = { ...look.rgb, core: hot, accent: hot, primary: body, secondary: look.rgb[spec.color3 ?? spec.color2 ?? spec.color] };
        return shapeLayer(def, { ...spec, sheet: rule.sheet }, this.def,
          { ...look, rgb, pictures: { ...look.pictures, [rule.sheet]: pic } }, i, mods, matterVolume(spec, def, pic));
      }, def), look));
  }
  volume(spec: VolumeSpec): void {
    const { fallback, sequence, material } = spec;
    if (!fallback?.name || fallback.flash || fallback.warp) throw new Error('A volume needs an ordinary fallback shape');
    this.uses.push({ kind: 'volume', name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start',
      fallback: true, fallbackShape: true, shape: fallback.name, sequence, p: spec.p });
    const flat: ShapeSpec = { ...spec, material, color: spec.color ?? 'core', color2: spec.color2 ?? 'primary',
      color3: spec.color3 ?? 'secondary', glow: spec.glow ?? (material === 'fire' ? 0.65 : 0) };
    const part = this.paintedPart(flat);
    if (!part) { this.layers.push(OFF); return; }
    const layer = shapeLayer(fallback, flat, this.def, part.look, this.layers.length, part.mods);
    this.layers.push(dressed(spec.volumetric === false || this.parts?.[spec.name]?.volumetric === false ? layer : volumeLayer(spec, layer), part.look));
  }
  mesh(spec: MeshSpec): void {
    this.uses.push({ kind: 'mesh', name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', ground: spec.space !== 'view',
      geometry: spec.geometry, fallback: spec.fallback !== undefined, empty: spec.count === 0 });
    if (spec.fallback && spec.fallback !== 'none' && (spec.fallback.shape.flash || spec.fallback.shape.warp)) {
      throw new Error(`mesh "${spec.name}": its fallback "${spec.fallback.shape.name}" is a flash or a warp. A fallback is an ordinary shape`);
    }
    const part = this.part(spec.name, spec.color ?? 'primary', spec.color2 ?? 'secondary', spec.color3 ?? 'accent');
    if (!part) { this.layers.push(OFF); return; }
    const { look, mods } = part;
    const index = this.layers.length;
    const clock = clockOf(spec, this.def);
    const turns = turnsOf(this.def, clock.dur, mods.rate);
    const batch = meshBatch(spec, look, mods, this.density);
    const fallback = spec.fallback && spec.fallback !== 'none'
      ? shapeLayer(spec.fallback.shape, spec.fallback.spec, this.def, look.mark ? { ...look, mark: undefined } : look, index, mods) : null;
    this.layers.push(dressed({ draw(run) {
      if (phase(clock, run, mods) < 0) return;
      ending(spec, clock, run, mods);
      const u = PHASE.u;
      const seed = hash(run.seed, index, run.seamless ? turnOf(PHASE.k, turns) : PHASE.k);
      let a = at(spec.alpha, u) * END.a * (clock.loop ? run.rise : 1);
      let s = at(spec.size, u) * END.s;
      if (look.solid > 0 && a > 0.003 && a < 1) { s *= a ** (look.solid * 0.5); a **= 1 - look.solid; }
      const item = batch(run, u, u * clock.dur, seed, s, a * END.o);
      if (!item) return;
      if (fallback) {
        const before = run.frame.items.length;
        fallback.draw(run);
        const shape = run.frame.items.length > before ? run.frame.items.pop() : null;
        if (shape?.kind === 'shape') item.fallback = shape;
      }
      run.frame.items.push(item);
    } }, look));
  }
  post(def: ShapeDef, spec: PostSpec): void {
    if (spec.fallback && spec.fallback !== 'none' && spec.fallback.shape.flash) throw new Error('A flash cannot be a warp fallback');
    if (def.flash) spec = { ...spec, flash: true };
    // Styling.flash dims every full-screen flash, and at 0 (or flashMax: 0) leaves them out like a part switched off.
    const dim = spec.flash ? (this.flashMax > 0 ? this.flash : 0) : 1;
    const named = dim > 0 ? this.part(spec.name, spec.color ?? 'primary', spec.color2, spec.color3) : null;
    const part = named && dim < 1 ? { look: named.look, mods: { ...named.mods, opacity: named.mods.opacity * dim } } : named;
    // A flash the game switched off is not drawn, so the flash limiter must not count it either.
    if (spec.flash && part) {
      this.flashes += 1;
      const c = clockOf(spec, this.def);
      // A part on its own clock (PartStyle.delay, speed) flashes when that clock says.
      this.flashClocks.push({ layer: this.layers.length, at: c.at + part.mods.delay, dur: c.dur / part.mods.rate, loop: c.loop, stop: c.stop });
    }
    this.uses.push({
      kind: 'post', name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', shape: def.name, flash: spec.flash === true,
      warp: def.warp === true, fallback: spec.fallback !== undefined, ...(spec.p ? { p: spec.p } : {}),
      ...(spec.fallback && spec.fallback !== 'none' ? { fallbackShape: true } : {}),
    });
    this.layers.push(part ? dressed(postLayer(def, spec, this.def, part.look, this.layers.length, part.mods), part.look) : OFF);
  }
  text(spec: TextSpec): void {
    this.uses.push({ kind: 'text', name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', ground: spec.space === 'ground' });
    const part = this.part(spec.name, spec.color);
    this.layers.push(part ? dressed(textLayer(spec, this.def, part.look, this.label, part.mods), part.look) : OFF);
  }
  light(spec: LightSpec): void {
    this.uses.push({ kind: 'light', name: spec.name, at: spec.at ?? 0, when: spec.when ?? 'start', ground: spec.space === 'ground' });
    const part = this.part(spec.name, spec.color);
    this.layers.push(part ? lightLayer(spec, this.def, part.look, part.mods) : OFF);
  }
  sim<S>(spec: SimSpec<S>): void {
    this.uses.push({ kind: 'sim', name: spec.name, at: spec.at ?? 0, when: 'start', ground: spec.space === 'ground' });
    this.paints = null;
    const part = this.part(spec.name);
    if (!part) { this.layers.push(OFF); return; }
    const make = (s: SimSpec<S>) => simLayer(s, part.look, this.layers.length, this.density * part.mods.density,
      this.grains(part.mods), this.duration, name => this.partOff(name));
    const layer = this.def.category === 'weather' && spec.name === 'splashes' && spec.space !== 'ground'
      ? weatherSpots(spec, make, this.p.area ?? 0, part.look, this.partMods(spec.name)) : make(spec);
    this.layers.push(dressed(layer, part.look));
  }

  feel(spec: FeelSpec): void {
    const calm: FeelSpec = this.reduced ? { ...spec, shake: 0, zoom: 0, hitstop: Math.min(spec.hitstop ?? 0, 60) } : spec;
    this.timed.push({ at: spec.at ?? 0, when: spec.when ?? 'start', kind: 'feel', feel: calm });
  }

  sound(name: SoundName, spec: SoundSpec = {}): void {
    if (spec.loop) this.loopSounds += 1;
    this.timed.push({ at: spec.at ?? 0, when: spec.when ?? 'start', kind: 'sound', sound: spec, name });
  }

  signal(name: string, at: number): void {
    this.timed.push({ at, when: 'start', kind: 'signal', name });
  }

  motion(fn: (age: number) => Vec2 | Vec3): void {
    this.motionFn = fn;
  }
}
