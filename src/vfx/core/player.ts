// The player: start effects by id or by game event, advance or seek the clock, and get a frame of draw data.
import { AutoBackdrop, automatic, backdropOf } from './backdrop.ts';
import type { BackdropProbe } from './backdrop.ts';
import { Budget } from './budget.ts';
import { claimSurface, compose, Groups, sequence } from './compose.ts';
import { clamp01, ease } from './curve.ts';
import { effectsById, MAX_FADE } from './define.ts';
import { paintSlots } from './describe.ts';
import { StandardBatch } from './events-standard.ts';
import { FlashLimiter } from './flash.ts';
import type { FlashStart } from './flash.ts';
import { Frame, Place } from './frame.ts';
import type { Art, ClipArea } from './frame.ts';
import type { FlashClock, Layer, LayerUse, Run, Timed } from './layers.ts';
import { Builder } from './layers.ts';
import { floorView } from './part.ts';
import { profileFallback, profileOptions, screenWide, volumeLimit, warnProfile } from './profile.ts';
import { checkParams, clipArea, dot, finite, floorIn, isElement, keepsSims, needsBuild, notElement, resolveLook, resolveParams, resolveStyle, restyled, sharedChain, view2d, withVariants } from './resolve.ts';
import { hash } from './rng.ts';
import { playOnSurface, reactionFor } from './surface.ts';
import { repeatOf, styledLook, styledTheme } from './style.ts';
import type { Style } from './style.ts';
import type {
  Combo, EffectDef, Element, Handle, Look, PlayOptions, SoundEvent, SoundName, Step, Styling, Vec2, Vec3, VfxOptions, View,
} from './types.ts';

export { resolveIntensity, resolveLook, resolveParams, view2d } from './resolve.ts';

const NO_HANDLE: Handle = { id: 0, alive: false, stop() {}, kill() {}, moveTo() {}, aim() {}, set() {}, style() {} };
const PATH_CAP = 512;
// A fresh simulation can replay ten minutes. An unbounded initial age can also make an effect's
// own emission loop replay every birth since zero, or make the clock too large for ++ to advance.
const MAX_PREROLL = 600;
// Bound a single clock jump even for sub-millisecond layers. Any unvisited period that is
// actually drawn still has to pass FlashLimiter.on; it is never implicitly approved.
const FLASH_BACKLOG = 4096;
/**
 * The styles one play was given, outermost first: the game's for every effect and for this one, the event binding's,
 * the one it shares with a group (PlayOptions.shared), and its own options, which handle.style() changes.
 */
/** The styles a play is drawn with, outermost first; the last is the play's own options. */
type Pieces = (Styling | undefined)[];
/** Optional host projections. A retired play leaves no live handle or simulation in the player. */
export interface ProjectedPlay extends Run {
  uses: readonly LayerUse[];
  endAge: number;
  speed: number;
  clip: ClipArea | null;
  art: Art | null;
}
export interface Projection {
  retire?(play: ProjectedPlay, now: number): void;
  clear(): void;
  layer(play: ProjectedPlay, use: LayerUse, items: number, marks: number): void;
  draw(play: ProjectedPlay): void;
}
type Copy = { row: Handle; lag: number };
/** An effect built under one style: what a restyle replaces in one go. */
interface Built {
  uses: readonly LayerUse[];
  liveStrength: Builder['strength'] | null;
  look: Look; reduced: boolean; art: Art | null; layers: Layer[]; timed: Timed[];
  motion: ((age: number) => Vec2 | Vec3) | null; grounded: boolean; flashClocks: readonly FlashClock[];
  /** Meant to fill the screen: profile.maxCover does not apply. */
  wide: boolean;
}

/** The length, in the game's units, of the screen's shorter side where an effect stands; 0 or NaN: not known. */
export type ScreenMeasure = (x: number, y: number, z: number) => number;

class Inst implements Run, Handle {
  /** The governor changes box admission only for plays not yet drawn. */
  volumeCap?: number;
  get depthLayout() { return this.st.depthLayout; }
  get fieldPaths(): VfxOptions['fieldPaths'] { return this.sys.options.fieldPaths; }
  readonly id: number;
  readonly def: EffectDef;
  look!: Look;
  readonly seed: number;
  readonly soundSeed?: number;
  intensity = 1;
  private liveStrength: Builder['strength'] | null = null;
  uses: readonly LayerUse[] = [];
  get endAge() { return this.cyclic ? this.stopAge + this.release : this.def.duration; }
  get speed() { return this.rate; }
  layers: Layer[] = [];
  timed: Timed[] = [];
  private authored: Timed[] = [];
  /** Only reversed plays need a second view of the clock. The player and StandardBatch keep elapsed rawAge. */
  picture?: Inst;
  reversed?: boolean;
  private cycle = 0;
  readonly inputs = new Map<string, number>();
  readonly aimState: { target: [number, number] | null } = { target: null };
  /** Game time at effect age zero, used to schedule events and flashes. */
  get start(): number { return this.visibleAt - this.offset / this.rate; }
  /** A pre-rolled play stays hidden until this game time, then enters at `offset`. */
  visibleAt: number;
  readonly offset: number;
  readonly cyclic: boolean;
  hold: number;
  /** The definition's release and attack, held to finite seconds (a definition that skipped defineEffect may not be). */
  private readonly release: number;
  private readonly attack: number;
  /** A looping sound has been sent since the last soundStop. */
  private loopsOn = false;
  flashClocks: readonly FlashClock[] = [];
  /** The limiter's decision for each start of a flash layer ("layer:period"), with when it starts. */
  private readonly flashSeen = new Map<string, { at: number; on: boolean }>();
  readonly onSignal: ((name: string) => void) | null;
  alive = true;
  age = 0;
  rawAge = 0;
  prevAge = -1;
  stopAge = Infinity;
  /** stopAge was set automatically by `hold` rather than an explicit stop() call. */
  private heldStop = false;
  /** stop() was called and the events timed to it have not been sent yet. */
  stopFresh = false;
  env = 1;
  end = 0;
  opacity = 1;
  lightGain = 1;
  flashMax = 1;
  /** The play's style: what the game changed about it (Styling), merged. */
  st: Style;
  /** Effect seconds per game second (Styling.speed). */
  private rate: number;
  /** Radians per effect second the whole effect turns (Styling.spin), signed for the host's y axis. */
  private turn = 0;
  /** Draw order among effects (Styling.order). */
  order = 0;
  /** Its art style when that is not the frame's (a theme, pixel size, edge, outline or ink of its own), else null. */
  art: Art | null = null;
  /** Where it may be drawn (Styling.clip), or null for everywhere. */
  clip: ClipArea | null = null;
  readonly onEnd: (() => void) | null;
  row?: Handle;
  completed = false;
  /** Where the thing it follows is now (PlayOptions.follow), asked as the clock advances. */
  private follow: (() => readonly [number, number, number?] | null | undefined) | null;
  /** Zero-closure position object tracked each update (PlayOptions.anchor). */
  private anchor: { readonly x: number; readonly y: number; readonly z?: number } | null;
  rise = 1;
  seamless = false;
  /** Distance toward the viewer, set each frame; farther effects are drawn first. */
  depth = 0;
  reduced = false;
  get lights(): boolean { return this.sys.options.lights === true; }
  sceneImage: boolean;
  frame: Frame;
  view: View;
  ox = 0; oy = 0; oz = 0; s = 1;
  private readonly sys: System;
  private readonly rotation: number;
  private readonly direction: Vec3 | null;
  private motion: ((age: number) => Vec2 | Vec3) | null = null;
  private readonly pt: number[] = [];
  private readonly px: number[] = [];
  private readonly py: number[] = [];
  private readonly pz: number[] = [];
  private aimHost: [number, number, number] | null = null;
  private readonly placeView = new Place();
  private readonly placeGround = new Place();
  private readonly placeUpright = new Place();
  private grounded = false;
  private readonly pieces: Pieces;
  /** What it was played with that a restyle builds with again: its element and text, the game's reduced motion and density then. */
  private readonly element: Element | null | undefined;
  private readonly text: string;
  private readonly calm: boolean;
  private readonly grain: number;

  constructor(sys: System, id: number, def: EffectDef, o: PlayOptions, seed: number, pieces: Pieces, st: Style) {
    this.sys = sys;
    this.id = id;
    this.def = def;
    this.seed = seed;
    // Unseeded sounds retain their original variation by handle id.
    if (Number.isFinite(o.seed)) this.soundSeed = seed;
    this.pieces = pieces;
    this.st = st;
    this.element = o.element == null || isElement(o.element) ? o.element : undefined;
    if (this.element !== o.element) sys.warn(notElement(o.element, `the play of "${def.id}"`, "with the game's element"));
    this.text = o.text ?? '';
    this.calm = sys.reduced;
    this.grain = sys.density;
    this.rate = st.speed;
    this.onEnd = typeof o.onEnd === 'function' ? o.onEnd.bind(o) : null;
    this.follow = typeof o.follow === 'function' ? o.follow.bind(o) : null;
    this.anchor = o.anchor && typeof o.anchor === 'object' ? o.anchor : null;
    // Negative offsets wait instead. A positive pre-roll advances only the effect clock, not the game's hold.
    const offset = o.offset ?? 0;
    this.offset = Math.max(0, offset);
    this.visibleAt = sys.time + st.delay - Math.min(0, offset) / this.rate;
    this.cyclic = def.timing === 'loop' || def.timing === 'sustained' || def.timing === 'reactive';
    this.hold = this.offset + (o.hold ?? Infinity) * this.rate;
    const release = def.release ?? 0.3;
    this.release = Number.isFinite(release) ? Math.min(release, MAX_FADE) : 0.3;
    const attack = def.attack ?? 0.2;
    this.attack = Number.isFinite(attack) ? Math.min(attack, MAX_FADE) : 0.2;
    this.onSignal = o.onSignal ?? null;
    this.sceneImage = sys.options.sceneImage === true;
    this.frame = sys.frameData;
    this.view = sys.view;
    this.rotation = (sys.options.yDown ? -1 : 1) * (o.rotation ?? 0);
    this.direction = o.direction ?? null;
    this.pt.push(0); this.px.push(o.x ?? 0); this.py.push(o.y ?? 0); this.pz.push(o.z ?? 0);
    if (o.target) this.aimHost = [o.target[0], o.target[1], o.target[2] ?? 0];
    this.dress(st);
    this.refreshAim();
    let built = this.assemble(st);
    const fitted = this.fit(st, built.wide, this.px[0]!, this.py[0]!, this.pz[0]!);
    if (fitted !== st) {
      this.dress(fitted);
      this.refreshAim();
      built = this.assemble(fitted);
    }
    this.adopt(built);
  }

  /** profile.maxCover: the same style, scaled down where it would take more of the screen than the game allows. */
  private fit(st: Style, wide: boolean, x: number, y: number, z: number): Style {
    const max = this.sys.options.profile?.maxCover;
    if (max === undefined || wide) return st;
    const short = this.sys.screen?.(x, y, z) ?? 0;
    const size = Math.abs(this.def.extent * this.sys.unit * st.scale) * Math.max(Math.abs(st.stretch?.[0] ?? 1), Math.abs(st.stretch?.[1] ?? 1));
    return short > 0 && size > max * short ? { ...st, scale: st.scale * (max * short) / size } : st;
  }

  /** Take up what a style says that is read as the effect is drawn: no layer has to be built again for these. */
  private dress(st: Style): void {
    this.auto = automatic(this.sys.options, st.backdrop) ? this.auto ?? new AutoBackdrop() : undefined;
    this.st = st;
    this.intensity = st.intensity;
    this.opacity = st.opacity;
    this.lightGain = st.light;
    this.flashMax = st.flashMax;
    this.order = st.order;
    this.turn = (this.sys.options.yDown ? -1 : 1) * st.spin;
    this.s = this.sys.unit * st.scale;
    this.clip = clipArea(st);
  }

  /** Build the effect's layers under a style. The play itself is not touched until adopt() takes the result. */
  private assemble(st: Style): Built {
    const sys = this.sys;
    const def = this.def;
    const look = sys.lookFor(def, st, this.element, this.auto?.choice);
    const game = sys.options.theme;
    const ink = look.rgb.ink;
    const gameInk = sys.plainLook.rgb.ink;
    const art = look.theme.pixel !== game.pixel || look.edge !== game.edge || look.outline !== game.outline
      || ink[0] !== gameInk[0] || ink[1] !== gameInk[1] || ink[2] !== gameInk[2]
      ? { pixel: look.theme.pixel, edge: look.edge, outline: look.outline, ink: [ink[0], ink[1], ink[2]] as const } : null;
    const reduced = this.calm || st.reduced;
    const b = new Builder({
      def, look, params: resolveParams(def, st.params), intensity: st.intensity, text: this.text, seed: this.seed,
      density: this.grain * st.density, reduced, inputs: this.inputs, aim: this.aimState, parts: st.parts, flash: st.flash, flashMax: st.flashMax,
      particleSize: st.particleSize, top: sys.options.profile?.view === 'top',
    });
    if (reduced && def.reduced) def.reduced(b);
    else def.build(b);
    if (st.profileHidden) {
      const fallback = profileFallback(def, st, b.uses, this.grain * st.density, reduced, this.sceneImage);
      if (fallback) return this.assemble(fallback);
    }
    return {
      // A build that read intensity may have baked it into sizes or counts. Otherwise only live reads need updating.
      liveStrength: b.strength.read ? null : b.strength,
      look, reduced, art, uses: sys.projection ? b.uses : [], layers: b.layers, timed: b.timed, motion: b.motionFn,
      grounded: b.uses.some((u) => u.ground === true), flashClocks: b.flashClocks, wide: screenWide(def, b.uses),
    };
  }

  private adopt(b: Built): void {
    this.look = b.look; this.reduced = b.reduced; this.art = b.art; this.liveStrength = b.liveStrength;
    this.uses = b.uses;
    this.wide = b.wide;
    this.layers = b.layers; this.authored = b.timed; this.motion = b.motion; this.grounded = b.grounded; this.flashClocks = b.flashClocks;
    this.directionOfTime();
  }

  private directionOfTime(): void {
    const { timing, duration, id } = this.def;
    let reverse = this.st.reverse === true;
    if (reverse) {
      const reason = this.layers.some(layer => layer.mem) ? 'a stepped simulation' :
        timing === 'sustained' || timing === 'reactive' ? `${timing} timing` : null;
      if (reason) {
        this.sys.warn(`OpenVFX: reverse is ignored for "${id}" because it uses ${reason}. Played forward.`);
        reverse = false;
      }
    }
    // Inherit the live Run (including its placement, inputs and layers); shadow only the layer clocks. The
    // host and events still see the real play. A loop's start and stop cues belong to its live envelope.
    if (!reverse) this.picture = undefined;
    else if (!this.picture) {
      const picture = Object.create(this) as Inst;
      picture.reversed = true;
      picture.originAt = (age, out) => this.originAt(age, out);
      picture.flashOn = (layer, k, age) => this.flashOn(layer, k, age);
      for (const axis of ['ox', 'oy', 'oz'] as const) {
        Object.defineProperty(picture, axis, {
          enumerable: true,
          configurable: true,
          get: () => this[axis],
          set: (v: number) => { this[axis] = v; },
        });
      }
      this.picture = picture;
    }
    this.timed = !reverse || this.cyclic ? this.authored : this.authored.map(t =>
      t.when === 'stop' ? t : { ...t, at: Math.max(0, duration - t.at) }).sort((a, b) => a.at - b.at);
  }

  /**
   * Restyle the play while it runs (Handle.style). The effect goes on from the moment it is at, drawn as if it had
   * always had the new style: nothing here depends on the past but a sim, which goes on from where it is.
   */
  style(changes: Styling): void {
    if (!this.alive || typeof changes !== 'object' || changes === null) return;
    const sys = this.sys;
    const last = this.pieces.length - 1;
    const own = this.pieces[last] as Styling;
    const keys = Object.keys(changes) as (keyof Styling)[];
    // The same values it already has (a game that sets its style every frame): nothing to do.
    if (keys.every((k) => k !== 'parts' && k !== 'params' && Object.is(own[k], changes[k]))) return;
    const warn = (message: string): void => sys.warn(message);
    const next = restyled(own, changes);
    const asked = resolveStyle(this.def, [...this.pieces.slice(0, last), next], warn, sys.options);
    const st = this.fit(asked, this.wide, this.ox, this.oy, this.oz);
    checkParams(this.def, [changes], warn);
    let built: Built | null = null;
    const resize = 'level' in changes && !this.liveStrength && st.intensity !== this.intensity;
    if (resize || needsBuild(changes, st.floor !== null || this.st.floor !== null)) {
      const prevAim = this.aimState.target ? [this.aimState.target[0], this.aimState.target[1]] as [number, number] : null;
      this.refreshAim(st);
      try {
        built = this.assemble(st);
      } catch (error) {
        this.aimState.target = prevAim;
        sys.warn(`OpenVFX: effect "${this.def.id}" could not be restyled and plays on as it was: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
    }
    this.pieces[last] = next;
    if (st.speed !== this.rate) {
      // It goes on from the age it has reached; what is left of a `hold`, given in the game's seconds, keeps its length.
      const elapsed = Math.max(0, (sys.time - this.visibleAt) * this.rate);
      const age = this.offset + elapsed;
      if (elapsed > 0) this.visibleAt = sys.time - elapsed / st.speed;
      if (this.hold !== Infinity) this.hold = age + ((this.hold - age) / this.rate) * st.speed;
      this.rate = st.speed;
    }
    const redirect = st.reverse !== this.st.reverse;
    this.dress(st);
    this.refreshAim();
    if (built) this.replace(built, keepsSims(changes));
    else if (redirect) {
      this.directionOfTime();
      if (this.flashClocks.length) sys.limiter.catchUp(this);
    }
    if (this.liveStrength) this.liveStrength.value = st.intensity;
    // Silenced: a looping sound it has started is ended.
    if (st.volume <= 0) this.endLoops();
  }

  /** A play made before the host could tell the screen's size is capped as soon as it can. */
  refit(): void {
    const st = this.fit(this.st, this.wide, this.ox, this.oy, this.oz);
    if (st === this.st) return;
    this.dress(st);
    this.refreshAim();
    this.replace(this.assemble(st), true);
  }

  private replace(built: Built, keep: boolean): void {
    if (keep) {
      for (let i = 0; i < built.layers.length; i += 1) {
        const from = this.layers[i]?.mem;
        const to = built.layers[i]?.mem;
        if (from && to) Object.assign(to, from);
      }
    }
    this.sys.budget?.replace(this.layers, built.layers);
    this.adopt(built);
    if (this.flashClocks.length > 0) this.sys.limiter.catchUp(this);
  }

  // Keep the measurement separate from the style: restyling colours must not pin an automatic play to one look.
  private auto?: AutoBackdrop;
  /** Built.wide of the layers in play. */
  private wide = false;

  needsBackdrop(now: number): boolean {
    return this.auto !== undefined && this.alive && now >= this.visibleAt && this.auto.due(now, this.cyclic);
  }

  measure(probe: BackdropProbe): void {
    const auto = this.auto;
    if (!auto || !auto.due(this.sys.time, this.cyclic)) return;
    const half = Math.abs(this.def.extent * this.s);
    const stretch = this.st.stretch;
    try {
      auto.sample(this.sys.time, probe(this.ox, this.oy, half * (stretch?.[0] ?? 1), half * (stretch?.[1] ?? 1)));
      if ((auto.choice ?? this.sys.look.backdrop) !== this.look.backdrop) this.replace(this.assemble(this.st), true);
    } catch (error) {
      auto.sample(this.sys.time, null);
      this.sys.warn(`OpenVFX: could not adapt "${this.def.id}" to its backdrop: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Move to where the thing it follows is now (PlayOptions.follow or PlayOptions.anchor). A throwing reader is dropped with a warning. */
  track(): void {
    if (!this.alive) return;
    if (this.follow) {
      try {
        const at = this.follow();
        if (at) this.moveTo(at[0], at[1], at[2]);
      } catch (error) {
        this.follow = null;
        this.sys.warn(`OpenVFX: the follow callback of "${this.def.id}" threw and is not called again: ${error instanceof Error ? error.message : String(error)}`);
      }
      return;
    }
    if (this.anchor) {
      try {
        const ax = this.anchor.x;
        const ay = this.anchor.y;
        const az = this.anchor.z;
        if (Number.isFinite(ax) && Number.isFinite(ay)) this.moveTo(ax, ay, az);
      } catch (error) {
        this.anchor = null;
        this.sys.warn(`OpenVFX: the anchor of "${this.def.id}" threw and is not read again: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  /** The effect's rotation on screen. `spin`: with the turn Styling.spin has added by now (the path it moves along does not turn). */
  private viewRot(spin = true): number {
    const d = this.direction;
    return (d ? Math.atan2(dot(this.view.up, d[0], d[1], d[2]), dot(this.view.right, d[0], d[1], d[2])) : this.rotation) + (spin ? this.turn * this.age : 0);
  }

  private groundRot(): number {
    const d = this.direction;
    return (d ? Math.atan2(dot(this.view.groundY, d[0], d[1], d[2]), dot(this.view.groundX, d[0], d[1], d[2])) : this.rotation) + this.turn * this.age;
  }

  private uprightRot(): number {
    const d = this.direction;
    return (d ? Math.atan2(dot(this.view.groundN, d[0], d[1], d[2]), dot(this.view.groundX, d[0], d[1], d[2])) : this.rotation) + this.turn * this.age;
  }

  place(ground: boolean, flat: boolean, upright = false): Place {
    const pl = upright
      ? this.placeUpright.set(this.view, false, flat, this.uprightRot(), this.ox, this.oy, this.oz, this.s, true)
      : ground
        ? this.placeGround.set(this.view, true, flat, this.groundRot(), this.ox, this.oy, this.oz, this.s)
        : this.placeView.set(this.view, false, flat, this.viewRot(), this.ox, this.oy, this.oz, this.s);
    const stretch = this.st.stretch;
    if (stretch) {
      // Stretched along its own axes, as a stretched picture would be: marks that lie in the effect's plane stretch
      // with it (so a streak still points the way it travels); marks that face the camera keep their own shape.
      const same = pl.fxx === pl.bxx && pl.fxy === pl.bxy && pl.fxz === pl.bxz && pl.fyx === pl.byx && pl.fyy === pl.byy && pl.fyz === pl.byz;
      const sx = stretch[0]; const sy = stretch[1];
      pl.bxx *= sx; pl.bxy *= sx; pl.bxz *= sx; pl.byx *= sy; pl.byy *= sy; pl.byz *= sy;
      if (same) { pl.fxx = pl.bxx; pl.fxy = pl.bxy; pl.fxz = pl.bxz; pl.fyx = pl.byx; pl.fyy = pl.byy; pl.fyz = pl.byz; }
    }
    if (this.st.mirror === true) {
      // Mirrored across its forward axis: its own "left" points the other way. Marks that lie in the effect's plane
      // turn with it; marks that face the camera keep the camera's axes.
      const same = pl.fyx === pl.byx && pl.fyy === pl.byy && pl.fyz === pl.byz;
      pl.byx = -pl.byx; pl.byy = -pl.byy; pl.byz = -pl.byz;
      if (same) { pl.fyx = pl.byx; pl.fyy = pl.byy; pl.fyz = pl.byz; }
    } else if (this.st.mirror === 'x') {
      // Mirrored left to right in its own frame: its forward points the other way, its up stays up.
      const same = pl.fxx === pl.bxx && pl.fxy === pl.bxy && pl.fxz === pl.bxz;
      pl.bxx = -pl.bxx; pl.bxy = -pl.bxy; pl.bxz = -pl.bxz;
      if (same) { pl.fxx = pl.bxx; pl.fxy = pl.bxy; pl.fxz = pl.bxz; }
    }
    // An effect with ground layers stands on a floor through its origin: hosts with a depth buffer use the height.
    pl.floor = this.grounded ? dot(this.view.groundN, this.ox, this.oy, this.oz) : null;
    return pl;
  }

  private anchorAt(age: number, out: [number, number, number]): void {
    // The game's anchor history is never played backwards. A trail still looks back from today's anchor,
    // while authored travel below follows the sampled picture (including the trail's own past samples).
    const anchor = this.picture ? this.rawAge - (this.picture.rawAge - age) : age;
    const n = this.pt.length;
    let i = n - 1;
    while (i > 0 && (this.pt[i] ?? 0) > anchor) i -= 1;
    const j = Math.min(n - 1, i + 1);
    const t0 = this.pt[i] ?? 0;
    const t1 = this.pt[j] ?? t0;
    const f = t1 > t0 ? clamp01((anchor - t0) / (t1 - t0)) : 0;
    out[0] = (this.px[i] ?? 0) + ((this.px[j] ?? 0) - (this.px[i] ?? 0)) * f;
    out[1] = (this.py[i] ?? 0) + ((this.py[j] ?? 0) - (this.py[i] ?? 0)) * f;
    out[2] = (this.pz[i] ?? 0) + ((this.pz[j] ?? 0) - (this.pz[i] ?? 0)) * f;
  }

  originAt(age: number, out: [number, number, number]): void {
    this.anchorAt(age, out);
    if (this.motion) {
      const path = this.motion(Math.max(0, age));
      // The path it travels is part of the effect: stretched and mirrored with it (Styling.stretch, mirror).
      const stretch = this.st.stretch;
      const mirror = this.st.mirror;
      const m0 = path[0] * (stretch?.[0] ?? 1) * (mirror === 'x' ? -1 : 1);
      const m1 = path[1] * (stretch?.[1] ?? 1) * (mirror === true ? -1 : 1);
      if (path.length === 3 && floorView(this.view) && !this.frame.flatParticles) {
        const gx = this.view.groundX, gy = this.view.groundN, gn = this.view.groundY;
        const rot = this.direction
          ? Math.atan2(dot(gy, this.direction[0], this.direction[1], this.direction[2]), dot(gx, this.direction[0], this.direction[1], this.direction[2]))
          : this.rotation;
        const c = Math.cos(rot) * this.s;
        const sn = Math.sin(rot) * this.s;
        const lx = m0 * c - m1 * sn;
        const ly = m0 * sn + m1 * c;
        const lz = path[2] * this.s;
        out[0] += gx[0] * lx + gy[0] * ly - gn[0] * lz;
        out[1] += gx[1] * lx + gy[1] * ly - gn[1] * lz;
        out[2] += gx[2] * lx + gy[2] * ly - gn[2] * lz;
      } else {
        const rot = this.viewRot(false);
        const c = Math.cos(rot) * this.s;
        const sn = Math.sin(rot) * this.s;
        const r = this.view.right;
        const u = this.view.up;
        const lx = m0 * c - m1 * sn;
        const ly = m0 * sn + m1 * c;
        out[0] += r[0] * lx + u[0] * ly; out[1] += r[1] * lx + u[1] * ly; out[2] += r[2] * lx + u[2] * ly;
      }
    }
  }

  private refreshAim(st: Style = this.st): void {
    const a = this.aimHost;
    if (!a) {
      this.aimState.target = null;
      return;
    }
    const prevSt = this.st;
    const prevS = this.s;
    const prevTurn = this.turn;
    if (st !== this.st) {
      this.st = st;
      this.s = this.sys.unit * st.scale;
      this.turn = (this.sys.options.yDown ? -1 : 1) * st.spin;
    }
    const pl = this.place(false, false);
    if (st !== prevSt) {
      this.st = prevSt;
      this.s = prevS;
      this.turn = prevTurn;
    }
    const anchor: [number, number, number] = [0, 0, 0];
    this.anchorAt(this.picture?.rawAge ?? this.rawAge, anchor);
    const dx = a[0] - anchor[0];
    const dy = a[1] - anchor[1];
    const dz = a[2] - anchor[2];
    const t = this.aimState.target ?? [0, 0];
    // The axes are stretched by Styling.stretch, so each coordinate is divided by its axis length squared.
    const sx = st.stretch?.[0] ?? 1;
    const sy = st.stretch?.[1] ?? 1;
    const s = this.sys.unit * st.scale;
    t[0] = (pl.bxx * dx + pl.bxy * dy + pl.bxz * dz) / (s * sx * sx);
    t[1] = (pl.byx * dx + pl.byy * dy + pl.byz * dz) / (s * sy * sy);
    this.aimState.target = t;
  }

  get target(): [number, number] | null { return this.aimState.target; }

  /** Keep the usual negative age during the wait; pre-roll begins on the first visible frame. */
  private ageAt(now: number): number {
    const elapsed = (now - this.visibleAt) * this.rate;
    return elapsed < 0 ? elapsed : this.offset + elapsed;
  }

  /** Set the clocks for system time `now`. */
  tick(now: number, view: View): void {
    this.view = view;
    this.rawAge = this.ageAt(now);
    // `hold` stops the effect at exactly that age, however the clock got there: stepped in any step size, or seeked.
    if (this.rawAge >= this.hold) this.halt(this.hold, false, true);
    else if (this.heldStop) {
      this.stopAge = Infinity;
      this.heldStop = false;
    }
    const fps = this.look.theme.fps;
    // Stepped themes hold each drawing for 1/fps. The held moment is the middle of the step, not its start, so the
    // first drawing of an effect already shows something on the frame the game asked for it.
    this.age = fps > 0 ? (Math.floor(this.rawAge * fps + 1e-6) + 0.5) / fps : this.rawAge;
    const attack = this.cyclic ? this.attack : 0;
    this.rise = attack > 0 ? ease.smooth(clamp01(this.age / attack)) : 1;
    const release = Math.max(1e-3, this.release);
    this.end = this.stopAge === Infinity ? 0 : clamp01((this.age - this.stopAge) / release);
    this.env = 1 - ease.smooth(this.end);
    if (this.picture) {
      const d = this.def.duration;
      const elapsed = Math.max(0, this.rawAge);
      this.cycle = this.cyclic ? Math.floor(elapsed / d) : 0;
      const rawSample = Math.max(0, d - (elapsed - this.cycle * d));
      const sample = this.cyclic && rawSample >= d ? d * (1 - 1e-9) : rawSample;
      this.picture.rawAge = sample;
      const forward = this.age;
      this.age = fps > 0 ? (Math.max(1, Math.ceil(rawSample * fps - 1e-6)) - 0.5) / fps : sample;
      // Stop layers still measure the time since the stop, not the distance to the start of a backwards cycle.
      this.picture.stopAge = forward >= this.stopAge ? this.age - (forward - this.stopAge) : Infinity;
    }
    const o: [number, number, number] = [0, 0, 0];
    this.originAt(this.picture?.rawAge ?? this.rawAge, o);
    this.ox = o[0]; this.oy = o[1]; this.oz = o[2];
    this.refreshAim();
  }

  /** A staggered row can outlive this copy. A seek back into its lifetime can draw it again. */
  beforeEnd(t: number): boolean {
    return this.ageAt(t) < (this.cyclic ? this.stopAge + this.release : this.def.duration);
  }

  get ended(): boolean {
    if (!this.alive) return true;
    if (this.cyclic) return this.rawAge >= this.stopAge + this.release;
    return this.rawAge >= this.def.duration;
  }

  /** Start the release at `age`. `fresh`: the game called stop(), and events timed to the stop are still to come. */
  private halt(age: number, fresh: boolean, fromHold = false): void {
    if (!this.cyclic || this.stopAge !== Infinity || !this.alive) return;
    this.stopAge = Math.max(0, age);
    this.stopFresh = fresh;
    this.heldStop = fromHold;
    this.endLoops();
    // A flash timed to the stop itself may start at the moment the limiter has already reached.
    if (this.flashClocks.length > 0) this.sys.limiter.catchUp(this);
  }

  /** Send soundStop when a looping sound has been sent since the last one. */
  endLoops(): void {
    if (!this.loopsOn) return;
    this.loopsOn = false;
    this.sys.options.on?.soundStop?.(this.id);
  }

  /** A looping sound of this effect was sent to the host. */
  loopStarted(): void {
    this.loopsOn = true;
  }

  /** Whether the flash limiter lets period `k` of flash layer `layer` (starting at `age`) draw. See FlashLimiter. */
  flashOn(layer: number, k: number, age: number): boolean {
    if (this.picture) {
      const f = this.flashClocks.find(c => c.layer === layer);
      if (f?.stop) age = this.stopAge + f.at + k * f.dur;
      else if (f) {
        // At a seam (or the middle of a held drawing) phase() can already be in the next period. It is
        // outside the sampled interval: don't spend a second flash allowance for this pass.
        if (age >= this.def.duration) return false;
        age = this.cycle * this.def.duration + Math.max(0, this.def.duration - age - f.dur);
        k = this.reverseKey(f, this.cycle, k);
      }
    }
    return this.sys.limiter.on(this, layer, k, Math.max(this.visibleAt, this.start + age / this.rate));
  }

  // Negative keys distinguish reversed appearances from forward ones after a live restyle.
  private reverseKey(f: FlashClock, cycle: number, k: number): number {
    return -1 - k - cycle * (f.loop ? 1 + Math.ceil((this.def.duration - f.at) / f.dur) : 1);
  }

  private reverseFlashes(f: FlashClock, from: number, to: number, end: number, out: FlashStart[]): void {
    const d = this.def.duration;
    if (!(d > 0 && f.dur > 0 && f.at < d)) return;
    const lo = (Math.max(from, this.visibleAt) - this.start) * this.rate;
    const hi = Math.min(end, (to - this.start) * this.rate);
    const last = this.cyclic ? Math.floor(hi / d) : 0;
    let remaining = FLASH_BACKLOG;
    for (let i = Math.max(0, Math.floor(lo / d), last - FLASH_BACKLOG + 1); i <= last && i <= Number.MAX_SAFE_INTEGER; i++) {
      // The end of the forward flash interval is its entrance in reverse. Clip at the period boundary.
      const base = i * d;
      const first = f.loop ? Math.max(0, Math.floor((d - f.at - (hi - base)) / f.dur) - 1) : 0;
      for (let k = first; k <= Number.MAX_SAFE_INTEGER; k++) {
        if (remaining-- <= 0) return;
        const start = f.at + k * f.dur;
        if (start >= d) break;
        const age = base + Math.max(0, d - start - f.dur);
        const ageEnd = Math.min(end, base + Math.min(d, d - start));
        const at = this.start + age / this.rate;
        if (this.start + ageEnd / this.rate <= this.visibleAt) break;
        const clamped = Math.max(at, this.visibleAt);
        if (clamped <= from) break;
        if (start + f.dur >= 0 && age < end && clamped <= to) out.push({ at: clamped, inst: this, layer: f.layer, k: this.reverseKey(f, i, k) });
        if (!f.loop) break;
      }
    }
  }

  flashDecided(layer: number, k: number): boolean | undefined {
    return this.flashSeen.get(`${layer}:${k}`)?.on;
  }

  flashDecide(layer: number, k: number, at: number, on: boolean): void {
    this.flashSeen.set(`${layer}:${k}`, { at, on });
  }

  /** The clock went back to t: forget the decisions for flashes that start after it. */
  flashForget(t: number): void {
    for (const [key, v] of this.flashSeen) if (v.at > t) this.flashSeen.delete(key);
  }

  /**
   * Each start of its flash layers in (from, to] on the system clock, before the effect ends. The age is worked out
   * exactly as the post layer works it out, so the two meet on the same number.
   */
  flashStarts(from: number, to: number, out: FlashStart[]): void {
    if (!this.alive || to < this.visibleAt) return;
    const end = this.cyclic ? this.stopAge + this.release : this.def.duration;
    for (const f of this.flashClocks) {
      if (this.picture && !f.stop) {
        this.reverseFlashes(f, from, to, end, out);
        continue;
      }
      const base = (f.stop ? this.stopAge : 0) + f.at;
      if (!(base < Infinity)) continue;
      const last = Math.floor((Math.min(end, (to - this.start) * this.rate) - base) / f.dur);
      const first = f.loop ? Math.max(0, Math.floor(((Math.max(from, this.visibleAt) - this.start) * this.rate - base) / f.dur) - 1, last - FLASH_BACKLOG + 1) : 0;
      for (let k = first; k <= Number.MAX_SAFE_INTEGER && k - first <= FLASH_BACKLOG; k++) {
        const age = base + k * f.dur;
        const at = this.start + age / this.rate;
        if (!(age < end) || at > to) break;
        if (this.start + Math.min(end, age + f.dur) / this.rate <= this.visibleAt) {
          if (!f.loop) break;
          continue;
        }
        const clamped = Math.max(at, this.visibleAt);
        if (clamped > from && clamped <= to) out.push({ at: clamped, inst: this, layer: f.layer, k });
        if (!f.loop) break;
      }
    }
  }

  stop(): void {
    this.halt(Math.max(this.offset, this.ageAt(this.sys.time)), true);
  }

  kill(): void {
    // Also at the natural end: a looping sound that began during the release is stopped here.
    if (this.alive) this.endLoops();
    this.alive = false;
  }

  /** Ended by the budget to make room for another play. Unlike kill(), onEnd is still called in the next update. */
  evicted = false;
  evict(): void {
    if (this.alive) this.evicted = true;
    this.kill();
  }

  moveTo(x: number, y: number, z = 0): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    z = finite(z, 0);
    const t = this.ageAt(this.sys.time);
    while (this.pt.length > 1 && (this.pt[this.pt.length - 1] ?? 0) > t) {
      this.pt.pop(); this.px.pop(); this.py.pop(); this.pz.pop();
    }
    const last = this.pt.length - 1;
    if ((this.pt[last] ?? 0) >= t) {
      this.px[last] = x; this.py[last] = y; this.pz[last] = z;
      return;
    }
    this.pt.push(t); this.px.push(x); this.py.push(y); this.pz.push(z);
    if (this.pt.length > PATH_CAP) {
      this.pt.shift(); this.px.shift(); this.py.shift(); this.pz.shift();
    }
  }

  aim(x: number, y: number, z = 0): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.aimHost = [x, y, finite(z, 0)];
  }

  set(name: string, value: number): void {
    if (Number.isFinite(value)) this.inputs.set(name, value);
  }
}

class System {
  time = 0;
  projection?: Projection;
  readonly frameData = new Frame();
  readonly budget?: Budget;
  readonly effects = new Map<string, EffectDef>();
  /** Effects by their former ids (EffectDef.aliases) that no given effect has as its own id. */
  readonly aliases = new Map<string, EffectDef>();
  /** For each game event, the first given effect that lists it: what cue() plays when no binding applies. */
  private readonly answers = new Map<string, EffectDef>();
  readonly insts: Inst[] = [];
  /** Earlier copies remain seekable only while their row lives. They spend no active slot between seeks. */
  private readonly finishedCopies: Inst[] = [];
  readonly warned = new Set<string>();
  view: View;
  unit: number;
  density: number;
  reduced: boolean;
  look: Look;
  plainLook: Look;
  /** The options given to createVfx, or after setOptions() a copy with its changes (the caller's object is kept as it was). */
  options: VfxOptions;
  private counter = 0;
  /** Set by a host that knows the screen (Vfx.measureScreen), for profile.maxCover. */
  screen: ScreenMeasure | null = null;
  /** The chains, groups and combos this player started: clear() ends those still waiting for a step. */
  readonly groups = new Groups();
  readonly limiter: FlashLimiter;
  private standard: StandardBatch | null = null;
  private readonly order: Inst[] = [];

  constructor(options: VfxOptions, givenProfile?: VfxOptions['profile']) {
    this.options = options;
    if (options.budget) {
      this.budget = new Budget(options.budget);
      this.frameData.markLimit = this.budget.particles;
    }
    if (options.lights && options.sheetLights) this.frameData.sheetLights = options.sheetLights;
    if (givenProfile !== undefined) warnProfile(givenProfile, options.profile, message => this.warn(message));
    if (options.profile?.ambient) this.frameData.ambient = options.profile.ambient;
    for (const def of options.effects) {
      this.effects.set(def.id, def);
      for (const event of def.events) if (!this.answers.has(event)) this.answers.set(event, def);
    }
    for (const [name, def] of effectsById(options.effects)) if (name !== def.id) this.aliases.set(name, def);
    this.view = view2d(options.yDown === true, options.groundSquash ?? 1);
    this.unit = options.unit ?? 1;
    this.density = clamp01(finite(options.density, 1));
    this.reduced = options.reducedMotion === true;
    const element = options.element == null || isElement(options.element) ? options.element ?? null : null;
    if (element !== (options.element ?? null)) this.warn(notElement(options.element, 'createVfx', 'with no element'));
    const backdrop = backdropOf(options);
    this.look = resolveLook(options.theme, element, backdrop);
    this.plainLook = resolveLook(options.theme, null, backdrop);
    this.limiter = new FlashLimiter(options.flashSafe !== false);
  }

  /**
   * Install effects after the player was made: from then on they play by id, answer the game events no installed
   * effect answered before them and can be named in a combo, as if they had been given to createVfx. An id already
   * installed keeps its first definition (the same definition again is ignored; a different one warns once).
   * Returns the definitions that were new, which a host warms. `options.effects` then lists them too.
   */
  add(defs: EffectDef | readonly EffectDef[]): EffectDef[] {
    const list = Array.isArray(defs) ? defs : [defs];
    const added: EffectDef[] = [];
    for (const def of list as readonly EffectDef[]) {
      if (!def || typeof def.id !== 'string' || !Array.isArray(def.events)) {
        this.warn(`OpenVFX: add() was given something that is not an effect definition: ${String((def as { id?: unknown } | undefined)?.id ?? def)}.`);
        continue;
      }
      const had = this.effects.get(def.id);
      if (had) {
        if (had !== def) this.warn(`OpenVFX: the effect "${def.id}" is already installed; add() keeps the first definition.`);
        continue;
      }
      this.effects.set(def.id, def);
      this.aliases.delete(def.id);
      for (const event of def.events) if (!this.answers.has(event)) this.answers.set(event, def);
      // Former ids of a late effect resolve too; an installed id or an earlier former id keeps its meaning.
      for (const former of def.aliases ?? []) if (!this.effects.has(former) && !this.aliases.has(former)) this.aliases.set(former, def);
      added.push(def);
    }
    if (added.length > 0) this.options = { ...this.options, effects: [...this.options.effects, ...added] };
    return added;
  }

  /** The look an effect is drawn with under a style: the game's art style and backdrop unless the style asks for its own. */
  lookFor(def: EffectDef, st: Style, own: Element | null | undefined, measured?: Look['backdrop']): Look {
    const element = own === undefined ? this.look.element : own;
    const theme = styledTheme(this.options.theme, st);
    const backdrop = backdropOf(this.options, st.backdrop, measured);
    const games = theme === this.options.theme && backdrop === this.look.backdrop;
    const used = def.elemental && element ? element : null;
    const base = games && !used ? this.plainLook : games && used === this.look.element ? this.look : resolveLook(theme, used, backdrop);
    // A list of colours is laid on the roles this effect really paints (found once per effect and look). Over a light
    // backdrop pale colours are drawn deeper so they read, except in a transition: its cover replaces the picture, so
    // a white cover stays white.
    return styledLook(base, st, floorIn(st, this.unit * st.scale), st.colors.length > 0 ? paintSlots(def, base) : undefined, backdrop === 'light' && def.timing !== 'transition');
  }

  /**
   * Reduced motion and density for the effects played from now on; effects already playing keep what they were built
   * with. A value left out, or not a boolean or a finite number, keeps the current setting.
   */
  setOptions(o: { reducedMotion?: boolean; density?: number }): void {
    const reduced = typeof o.reducedMotion === 'boolean' ? o.reducedMotion : this.reduced;
    const density = typeof o.density === 'number' && Number.isFinite(o.density) ? clamp01(o.density) : this.density;
    if (reduced === this.reduced && density === this.density) return;
    this.reduced = reduced;
    this.density = density;
    this.options = { ...this.options, reducedMotion: reduced, density };
  }

  warn(message: string): void {
    if (this.warned.has(message)) return;
    this.warned.add(message);
    if (this.options.on?.warn) this.options.on.warn(message);
    else console.warn(message);
  }

  /** The effect a name plays: the effect with that id, else the one that had it as its id before (EffectDef.aliases). */
  named(name: string): EffectDef | undefined {
    return this.effects.get(name) ?? this.aliases.get(name);
  }

  /** The game's style for an effect (VfxOptions.styles), by its id or, when none is given for that, a former id. */
  styleOf(def: EffectDef, former?: string): Styling | undefined {
    const styles = this.options.styles;
    if (!styles) return undefined;
    if (former && Object.hasOwn(styles, former)) return styles[former];
    if (Object.hasOwn(styles, def.id)) return styles[def.id];
    const old = (def.aliases ?? []).find((a) => !def.aliasVariants?.[a] && Object.hasOwn(styles, a) && this.aliases.get(a) === def);
    return old === undefined ? undefined : styles[old];
  }

  /** A combo of that name (VfxOptions.combos), unless an effect has the name. */
  comboOf(name: string): Combo | undefined {
    const combos = this.options.combos;
    return combos && !this.effects.has(name) && Object.hasOwn(combos, name) ? combos[name] : undefined;
  }

  play(effect: string | EffectDef, o: PlayOptions = {}, extra?: PlayOptions): Handle {
    if (extra?.surface !== undefined || extra?.surfaceNormal !== undefined) {
      o = { ...o, surface: o.surface ?? extra.surface, surfaceNormal: o.surfaceNormal ?? extra.surfaceNormal };
    }
    const combo = typeof effect === 'string' ? this.comboOf(effect) : undefined;
    if (combo) {
      const styles = this.options.styles;
      const name = effect as string;
      return this.groups.play(this, name, combo, styles && Object.hasOwn(styles, name) ? styles[name] : undefined, o, extra, (m) => this.warn(m)) ?? NO_HANDLE;
    }
    const def = typeof effect === 'string' ? this.named(effect) : effect;
    if (!def) {
      this.warn(`OpenVFX: effect "${String(effect)}" is not in the effects given to createVfx. Add it with the fetch tool: vfx.mjs add ${String(effect)}`);
      return NO_HANDLE;
    }
    const former = typeof effect === 'string' && effect !== def.id && def.aliasVariants?.[effect] ? effect : undefined;
    // Expand once, at the leaf, so a repeat inherited from a combo cannot multiply at each nested group.
    const own = this.styleOf(def, former);
    const star = this.options.styles?.['*'];
    if (o.repeat !== undefined || extra?.repeat !== undefined || own?.repeat !== undefined || star?.repeat !== undefined
      || o.shared || former || o.variant || own?.variant || extra?.variant || star?.variant) {
      const styles: Pieces = [star, own, extra, ...sharedChain(o.shared), o];
      if (former) styles.unshift({ variant: def.aliasVariants?.[former] });
      const repeat = repeatOf(withVariants(def, styles));
      if (repeat && repeat.count > 1) {
        const seed = finite(o.seed, hash(this.options.seed ?? 1, this.counter + 1));
        return this.groups.repeat(o, repeat, seed, (copy, lag) => this.placed(def, copy, extra, former, lag));
      }
    }
    return this.placed(def, o, extra, former, undefined);
  }

  private placed(def: EffectDef, o: PlayOptions, extra: PlayOptions | undefined, former: string | undefined, placement: Copy | undefined): Handle {
    if (o.surface !== undefined) {
      const reaction = reactionFor(def, o.surface, (m) => this.warn(m));
      if (reaction && claimSurface(o)) {
        const companion = this.named(reaction.effect);
        if (def.id === reaction.effect || companion?.id === def.id) return this.single(def, o, extra, placement, undefined, former);
        if (companion) {
          // Keep the companion next to the contact in draw and flash order, but out of the game's id/seed stream.
          const startCompanion = (options: PlayOptions, contactId: number) =>
            this.single(companion, options, undefined, placement, { defaults: reaction.style, id: contactId + 0.5 },
              companion.aliasVariants?.[reaction.effect] ? reaction.effect : undefined);
          return playOnSurface(o, this.styleOf(def, former), extra, this.options.yDown === true,
            (options) => this.single(def, options, extra, placement, undefined, former), startCompanion);
        }
        this.warn(`OpenVFX: surface "${o.surface}" needs "${reaction.effect}". Played without it.`);
      }
    }
    return this.single(def, o, extra, placement, undefined, former);
  }

  // Every start, a surface's companion included, is admitted by the player's budget when it has one.
  private single(def: EffectDef, o: PlayOptions, extra: PlayOptions | undefined, placement: Copy | undefined, companion?: { defaults: Styling; id: number }, former?: string): Handle {
    if (!this.budget || this.budget.effects === Infinity) return this.start(def, o, extra, placement, companion, former);
    return this.budget.admit(this.insts, companion ? undefined : def, () => this.start(def, o, extra, placement, companion, former)) ?? NO_HANDLE;
  }

  private start(def: EffectDef, o: PlayOptions, extra: PlayOptions | undefined, placement: Copy | undefined, companion?: { defaults: Styling; id: number }, former?: string): Handle {
    if (!companion) this.counter += 1;
    try {
      // What the game changed about this play: its own options over the style it shares with a group, over the event
      // binding's, over the game's style for this effect, over its style for every effect.
      const styles = this.options.styles;
      const star = styles?.['*'];
      const own = this.styleOf(def, former);
      const shared = sharedChain(o.shared);
      const warn = (message: string): void => this.warn(message);
      const pieces: Pieces = [star, own, extra, ...shared, o];
      if (companion) pieces.unshift(companion.defaults);
      // A former id supplies a default, below even the game's shared parameter overrides.
      if (former) pieces.unshift({ variant: def.aliasVariants?.[former] });
      const st = resolveStyle(def, pieces, warn, this.options);
      // The game's style for every effect ('*') and a style shared by a group are meant for effects that differ, so
      // their parameter names are not checked.
      checkParams(def, [own, extra, o], warn, extra);
      // Nothing that is not a finite number reaches an effect: such a seed, position, rotation, scale or offset counts
      // as not given, and a hold that is not a number (NaN) too. A hold of Infinity means "until stopped".
      const id = companion?.id ?? this.counter;
      const seed = typeof o.seed === 'number' && Number.isFinite(o.seed) ? o.seed : hash(this.options.seed ?? 1, id);
      const held = (h: number | undefined): number | undefined => (typeof h === 'number' && !Number.isNaN(h) ? Math.max(0, h) : undefined);
      const target = o.target && Number.isFinite(o.target[0]) && Number.isFinite(o.target[1]) ? o.target : undefined;
      const anchorObj = o.anchor && typeof o.anchor === 'object' ? o.anchor : null;
      const options: PlayOptions = {
        ...o,
        x: finite(o.x, anchorObj ? finite(anchorObj.x, 0) : 0),
        y: finite(o.y, anchorObj ? finite(anchorObj.y, 0) : 0),
        z: finite(o.z, anchorObj ? finite(anchorObj.z, 0) : 0),
        rotation: finite(o.rotation, 0),
        direction: o.direction && o.direction.every((v) => Number.isFinite(v)) ? o.direction : undefined,
        target: target ? [target[0], target[1], finite(target[2], 0)] : undefined,
        offset: Math.min(MAX_PREROLL, finite(o.offset, 0)), hold: held(o.hold) ?? held(extra?.hold),
      };
      pieces[pieces.length - 1] = options;
      const inst = new Inst(this, id, def, options, seed, pieces, st);
      if (placement) {
        inst.visibleAt += placement.lag;
        inst.row = placement.row;
      }
      this.insts.push(inst);
      if (inst.flashClocks.length > 0) this.limiter.catchUp(inst);
      return inst;
    } catch (error) {
      this.warn(`OpenVFX: effect "${def.id}" failed to build: ${error instanceof Error ? error.message : String(error)}`);
      return NO_HANDLE;
    }
  }

  cue(event: string, o: PlayOptions = {}): Handle {
    const binding = this.options.theme.events?.[event] ?? this.options.events?.[event];
    if (binding && (this.named(binding.effect) || this.comboOf(binding.effect))) return this.play(binding.effect, o, binding);
    // No binding, or it names an effect this game did not install: any installed effect that says it answers
    // the event will do. A game that copies in only a few effects still gets every event they cover.
    const answer = this.answers.get(event);
    // Played for an event with no binding to say how long, a loop or sustained effect stops by itself after one
    // period (its duration) unless the call gives its own `hold`; pass hold: Infinity to keep it until stop().
    const runs = answer?.timing === 'loop' || answer?.timing === 'sustained';
    if (answer) return this.play(answer, o, runs ? { hold: answer.duration } : undefined);
    this.warn(`OpenVFX: no installed effect answers the event "${event}".`);
    return NO_HANDLE;
  }

  private fire(inst: Inst, from: number, to: number): void {
    const on = this.options.on;
    // A game usually calls stop() between two updates, at exactly the age the last update ended on. Events timed to
    // the stop itself (a closing sound at 0 s after stop) then sit on the window's open end, so the first window
    // after a stop takes that end in. Snapshot stopAge so a callback calling stop() leaves stop-timed cues for one
    // clean pass instead of firing them both now and again on the next update.
    const fresh = inst.stopFresh;
    inst.stopFresh = false;
    const stopAge = inst.stopAge;
    for (const t of inst.timed) {
      if (!inst.alive) break;
      const stopTimed = t.when === 'stop';
      const when = stopTimed ? stopAge + t.at : t.at;
      if (!((when > from || (fresh && stopTimed && when === from)) && when <= to)) continue;
      const st = inst.st;
      if (t.kind === 'feel' && t.feel && on?.feel) {
        // Styling.shake, zoom and hitstop each scale their own part; with all three at 0 the play asks the camera for nothing.
        if (st.shake <= 0 && st.zoom <= 0 && st.hitstop <= 0) continue;
        const k = Math.min(1.5, inst.intensity);
        try {
          on.feel({ shake: (t.feel.shake ?? 0) * k * st.shake, hitstop: (t.feel.hitstop ?? 0) * st.hitstop, zoom: (t.feel.zoom ?? 0) * k * st.zoom, x: inst.ox, y: inst.oy, z: inst.oz });
        } catch (error) {
          this.warn(`OpenVFX: the feel callback of "${inst.def.id}" threw: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else if (t.kind === 'sound' && t.sound && t.name) {
        // Styling.volume at 0: silent, so nothing is sent (and no looping sound is left to stop).
        if (st.volume <= 0) continue;
        // Styling.sounds: another built-in sound in its place, none, the game's own audio, or the game's own code.
        const swap = st.sounds?.[t.name as SoundName];
        if (swap === false || (typeof swap !== 'function' && !on?.sound)) continue;
        const theme = inst.look.theme;
        const event: SoundEvent = {
          name: typeof swap === 'string' ? swap : (t.name as SoundName),
          pitch: Math.min(4, Math.max(0.25, (t.sound.pitch ?? 1) * theme.sound.pitch * (inst.look.element?.sound?.pitch ?? 1) * st.pitch)),
          volume: Math.min(1, (t.sound.volume ?? 1) * (0.6 + 0.4 * inst.intensity) * st.volume), bright: theme.sound.bright, loop: t.sound.loop === true,
          scale: st.scale, intensity: inst.intensity,
          id: inst.id, x: inst.ox, y: inst.oy, z: inst.oz,
        };
        if (inst.soundSeed !== undefined) event.seed = inst.soundSeed;
        if (typeof swap === 'function') {
          try {
            swap(event);
          } catch (error) {
            this.warn(`OpenVFX: the sound callback for "${t.name}" of "${inst.def.id}" threw: ${error instanceof Error ? error.message : String(error)}`);
          }
        } else {
          if (typeof swap === 'object') {
            event.asset = swap;
            event.volume = Math.min(1, event.volume * Math.max(0, finite(swap.volume, 1)));
          }
          try {
            on?.sound?.(event);
          } catch (error) {
            this.warn(`OpenVFX: the sound callback for "${t.name}" of "${inst.def.id}" threw: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        // The game's own loop is told to end the same way as a built-in one: on.soundStop(id).
        if (t.sound.loop === true) inst.loopStarted();
      } else if (t.kind === 'signal' && t.name) {
        if (inst.onSignal) {
          try {
            inst.onSignal(t.name);
          } catch (error) {
            this.warn(`OpenVFX: the onSignal callback of "${inst.def.id}" threw: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        if (on?.signal && inst.alive) {
          try {
            on.signal({ name: t.name, effect: inst.def.id, id: inst.id });
          } catch (error) {
            this.warn(`OpenVFX: the signal callback of "${inst.def.id}" threw: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
    }
  }

  update(dt: number): void {
    if (!(dt > 0) || dt === Number.POSITIVE_INFINITY) return;
    this.budget?.step(dt);
    this.time += dt;
    // Effects that follow something move to where it is now (PlayOptions.follow).
    for (const inst of this.insts.slice()) inst.track();
    // Every clock first (a hold may stop an effect), then the flash limiter over the step, then the events.
    const snap = this.insts.slice();
    const ticked = new Array<boolean>(snap.length);
    for (let i = snap.length - 1; i >= 0; i -= 1) {
      const inst = snap[i];
      ticked[i] = inst ? this.tick(inst, this.time) : false;
    }
    this.limiter.clock(this.time, this.insts);
    // Lend the buffer to this update until delivery finishes. A callback may start a nested update.
    const standard = this.options.onStandard ? this.standard ?? new StandardBatch(createVfx) : null;
    if (standard) this.standard = null;
    let ended: { id: string; done: () => void }[] | null = null;
    for (let i = snap.length - 1; i >= 0; i -= 1) {
      const inst = snap[i];
      if (!inst) continue;
      if (ticked[i] === true) {
        // Standard events infer pre-roll from the start of the first update window, after any delay.
        if (standard && inst.alive) standard.collect(inst, Math.max(this.time - dt, inst.visibleAt), inst.stopFresh);
        // A killed play is silent from the kill on: a looping sound started now would never be told to stop.
        if (inst.alive) this.fire(inst, inst.prevAge, inst.rawAge);
        if (inst.alive && inst.stopFresh && inst.ended) {
          if (standard) standard.collect(inst, Math.max(this.time - dt, inst.visibleAt), true);
          this.fire(inst, inst.rawAge, inst.rawAge);
        }
        inst.prevAge = inst.rawAge;
      }
      if (inst.ended) {
        // Finished by itself (or its release ran out after a stop): the game is told. Killed or broken plays are not,
        // except one the budget ended to make room: the game did not end it, and a chain waiting for it must go on.
        const done = !inst.completed && (inst.alive || inst.evicted) ? inst.onEnd : null;
        if (inst.alive && inst.row) {
          inst.completed = true;
          this.finishedCopies.push(inst);
        }
        if (inst.alive) {
          this.projection?.retire?.(inst, this.time);
          inst.kill();
        }
        const at = this.insts.indexOf(inst);
        if (at >= 0) this.insts.splice(at, 1);
        if (done) {
          inst.completed = true;
          (ended ??= []).push({ id: inst.def.id, done });
        }
      }
    }
    for (let i = this.finishedCopies.length - 1; i >= 0; i--) {
      if (!this.finishedCopies[i]?.row?.alive) this.finishedCopies.splice(i, 1);
    }
    // After the loop: a callback may play or kill other effects.
    if (standard && this.options.onStandard) {
      standard.send(this.options.onStandard, this);
      this.standard = standard;
    }
    if (ended) {
      for (const e of ended) {
        try {
          e.done();
        } catch (error) {
          this.warn(`OpenVFX: the onEnd callback of "${e.id}" threw: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
  }

  setTime(t: number): void {
    if (!Number.isFinite(t)) return;
    if (t < this.time && this.finishedCopies.length) {
      for (let i = this.finishedCopies.length - 1; i >= 0; i--) {
        const copy = this.finishedCopies[i]!;
        copy.flashForget(t);
        if (!copy.row?.alive || !copy.beforeEnd(t)) continue;
        // A later play may have filled its slot. Seeking must not evict it or exceed the budget.
        if (this.budget && this.budget.active(this.insts) >= this.budget.effects) continue;
        this.finishedCopies.splice(i, 1);
        copy.alive = true;
        const next = this.insts.findIndex(p => p.id > copy.id);
        if (next < 0) this.insts.push(copy);
        else this.insts.splice(next, 0, copy);
      }
    }
    this.time = t;
    // Events up to the new time count as passed, not fired. An effect seeked to its very start (age 0) has passed
    // nothing yet: its first events fire in the next update, exactly as after play() or cue().
    for (const inst of this.insts) if (this.tick(inst, t)) inst.prevAge = inst.rawAge === 0 ? -1 : inst.rawAge;
    this.limiter.clock(t, this.insts);
  }

  /** Set one effect's clocks. An effect whose own code throws (its motion) is ended with a warning instead. */
  private tick(inst: Inst, now: number): boolean {
    try {
      inst.tick(now, this.view);
      return true;
    } catch (error) {
      this.broke(inst, error);
      return false;
    }
  }

  /** End an effect whose own code threw, and say so once through the warn callback. */
  private broke(inst: Inst, error: unknown): void {
    this.warn(`OpenVFX: effect "${inst.def.id}" failed while playing and was ended: ${error instanceof Error ? error.message : String(error)}`);
    inst.kill();
  }

  frame(view?: View, seamless = false, options?: FrameOptions): Frame {
    const probe = options?.probe;
    if (view) this.view = view;
    const f = this.frameData;
    f.begin();
    if (this.options.lights && this.options.sheetLights) f.sheetLights = this.options.sheetLights;
    else if (f.sheetLights) delete f.sheetLights;
    const lamps = Math.min(this.budget?.sheetLights ?? 14, options?.sheetLightLimit ?? (this.options.budget?.sheetLights === undefined ? 4 : 14));
    if (lamps !== 4) f.sheetLightLimit = lamps;
    else if (f.sheetLightLimit !== undefined) delete f.sheetLightLimit;
    if (options?.volumes) {
      const cap = volumeLimit(this.options.profile, this.budget?.volumes);
      f.volumeSlots = Math.min(options.volumeCeiling ?? Infinity, Math.floor(cap * (this.budget?.level ?? 1)));
      if (options.volumeQuality) f.volumeQuality = options.volumeQuality;
    }
    if (options?.contact) f.contact = options.contact;
    if (options?.deferSpatial) f.deferSpatial = true;
    if (options?.reach) f.reach = options.reach;
    if (options?.lazyPaths) f.lazyPaths = true;
    if (options?.skipPaths) f.skipPaths = true;
    if (options?.flatParticles) f.flatParticles = true;
    if (options?.flatSolids) f.flatSolids = true;
    if (options?.spatialRibbons !== undefined) f.spatialRibbons = options.spatialRibbons;
    const maxVolumes = f.volumeSlots ?? 0;
    const gn = this.view.groundN;
    f.ground[0] = gn[0]; f.ground[1] = gn[1]; f.ground[2] = gn[2];
    const theme = this.options.theme;
    f.style[0] = theme.pixel; f.style[1] = theme.edge; f.style[2] = theme.outline; f.style[3] = 0;
    const ink = this.plainLook.rgb.ink;
    f.ink[0] = ink[0]; f.ink[1] = ink[1]; f.ink[2] = ink[2];
    const order = this.order;
    order.length = 0;
    let flat = true;
    for (const inst of this.insts) {
      if (!inst.alive || !this.tick(inst, this.time)) continue;
      if (inst.rawAge < 0) continue;
      if (inst.ended) { options?.projection?.draw(inst); continue; }
      if (inst.picture && !inst.cyclic && inst.rawAge === 0) continue;
      if (probe) inst.measure(probe);
      inst.seamless = seamless;
      const n = this.view.normal;
      inst.depth = n[0] * inst.ox + n[1] * inst.oy + n[2] * inst.oz;
      if (order.length > 0 && (inst.depth !== (order[0]?.depth ?? 0) || inst.order !== (order[0]?.order ?? 0))) flat = false;
      order.push(inst);
    }
    if (this.budget) {
      const draws = order.some(inst => inst.picture) ? order.map(inst => inst.picture ?? inst) : order;
      this.budget.prepare(draws, options?.fieldScale);
    }
    // Before any update or setTime the flash limiter has not reached the clock yet.
    this.limiter.clock(this.time, this.insts);
    // Effects are drawn far to near along the view direction, so a nearer effect is never hidden behind a farther
    // one that started later. In a flat 2D host every depth is equal and the order stays the order of play.
    // A game's own `order` comes first: a higher number is drawn later, on top.
    if (!flat) order.sort((a, b) => a.order - b.order || a.depth - b.depth || a.id - b.id);
    for (const inst of order) {
      f.art = inst.art;
      f.clip = inst.clip;
      const marks = f.markCount;
      const verts = f.vertCount;
      const items = f.items.length;
      const volumeSlots = f.volumeSlots;
      const lights = f.lights.length;
      const last = f.items[items - 1];
      const lastCount = last && (last.kind === 'marks' || last.kind === 'ribbon') ? last.count : 0;
      try {
        if (volumeSlots !== undefined && options?.volumeCap !== undefined) {
          const cap = inst.volumeCap = Math.max(inst.volumeCap ?? 0, options.volumeCap);
          f.volumeSlots = Math.max(0, Math.min(maxVolumes, cap) - (maxVolumes - volumeSlots));
        }
        const offered = f.volumeSlots ?? 0;
        if (offered) f.volumeStart = items;
        const run = inst.picture ?? inst;
        const projection = options?.projection;
        if (!projection) for (const layer of inst.layers) layer.draw(run);
        else {
          for (const [i, layer] of inst.layers.entries()) {
            const start = f.items.length, first = f.markCount, vertex = f.vertCount;
            layer.draw(run);
            const use = inst.uses[i];
            if (use && (f.items.length > start || f.markCount > first || f.vertCount > vertex)) projection.layer(inst, use, start, first);
          }
          projection.draw(inst);
        }
        if (offered) delete f.volumeStart;
        if (volumeSlots !== undefined) f.volumeSlots = volumeSlots - (offered - (f.volumeSlots ?? 0));
        // Shapes and text of a play drawn in its own art style or clipped carry that; marks and ribbons took it as
        // they were added. A shape or text is one object for the life of its layer, so a clip taken away is taken off.
        for (let i = items; i < f.items.length; i += 1) {
          const item = f.items[i];
          if (!item) continue;
          if (item.kind === 'mesh') { item.firstLight = lights; item.lightCount = f.lights.length - lights; }
          if (inst.art) item.art = inst.art;
          if (inst.clip) item.clip = inst.clip;
          else if (item.clip) delete item.clip;
        }
      } catch (error) {
        // One broken effect must not blank the others: take back what it drew in this frame, end it, warn once.
        f.blend = null; f.tex = null;
        f.markCount = marks; f.vertCount = verts; f.items.length = items; f.lights.length = lights;
        if (volumeSlots !== undefined) { f.volumeSlots = volumeSlots; delete f.volumeStart; }
        if (last && (last.kind === 'marks' || last.kind === 'ribbon')) last.count = lastCount;
        this.broke(inst, error);
      }
    }
    f.art = null;
    f.clip = null;
    // A warp redraws the game's picture, which holds no effects: drawn in its turn it would wipe out every effect
    // layer under it. So warps go first, and everything else is drawn over the bent picture.
    if (this.options.sceneImage) {
      let front = 0;
      for (let i = 0; i < f.items.length; i += 1) {
        const item = f.items[i];
        if (!item || item.kind !== 'shape' || item.def.warp !== true) continue;
        if (i !== front) {
          f.items.splice(i, 1);
          f.items.splice(front, 0, item);
        }
        front += 1;
      }
    }
    if (f.reach) delete f.reach;
    if (f.flatSolids) delete f.flatSolids;
    if (f.spatialRibbons !== undefined) delete f.spatialRibbons;
    return this.budget?.finish(f) ?? f;
  }

  clear(): void {
    this.projection?.clear();
    this.groups.end();
    for (const inst of this.insts) inst.kill();
    this.insts.length = 0;
    this.finishedCopies.length = 0;
    this.limiter.clear();
  }
}

export interface FrameOptions {
  /** The 3D host's optional layer policy and lazy local asset sources. */
  reach?: import('./reach.ts').Reach;
  projection?: Projection;
  contact?: import('./ground.ts').GroundContact;
  /** Request optional ray-march packets instead of plain shapes. */
  volumes?: boolean;
  /** Host rendering limits. They do not affect clocks, seeds or effect builds. */
  fieldScale?: number;
  flatParticles?: boolean;
  /** Draw authored solids as camera-facing silhouettes. Named meshes keep their usual path. */
  flatSolids?: boolean;
  /** Override view-based ribbon and shape placement, e.g. to project authored depth at lite quality. */
  spatialRibbons?: boolean;
  skipPaths?: boolean;
  lazyPaths?: boolean;
  deferSpatial?: boolean;
  volumeCap?: number;
  volumeCeiling?: number;
  volumeQuality?: readonly [number, number];
  sheetLightLimit?: number;
  /** Brightness of the scene behind an automatic play, in host coordinates. */
  probe?: BackdropProbe;
}

export interface Vfx {
  /** Start an effect by id (or by its definition). Never throws: unknown ids and broken effects warn once. */
  play(effect: string | EffectDef, options?: PlayOptions): Handle;
  /**
   * Start whatever the theme binds to a game event such as 'hit.heavy'. Never throws. With no binding, a loop or
   * sustained effect that answers the event is held for its duration (VfxOptions.events).
   */
  cue(event: string, options?: PlayOptions): Handle;
  /**
   * Advance the clock. Sounds, camera feel and signals fire here, and only here. The first update reaching the
   * delayed start delivers authored cues through the entry age (`offset`, default 0), including earlier ones.
   */
  update(dt: number): void;
  /**
   * Jump to a time without firing sounds or feel: events before it are skipped, but those at the start of an effect
   * the jump lands exactly on still fire in the next update(). A play's `hold` applies here too.
   */
  setTime(t: number): void;
  /**
   * Build the draw data for the current time. Pass the camera frame in 3D hosts. An effect whose code throws (a curve,
   * `each`, a sim, its motion) is ended and reported once through `on.warn`; the others are drawn as usual.
   */
  frame(view?: View, seamless?: boolean, options?: FrameOptions): Frame;
  /** A host with a picture can supply a brightness probe to frame() when an automatic play needs it. */
  readonly needsBackdrop?: boolean;
  /** End everything at once, with no release: every effect playing, and every chain, group and combo still to come. */
  clear(): void;
  /**
   * Play effects one after another as one chain under a shared style: a charge, then the blast, then the burning it
   * leaves. Each step names an effect (or a game event) with its own options; it starts when the step before has
   * finished, or as its `after` says. One handle restyles, moves and stops the chain. Optional here only so a
   * wrapper written before it still fits this type: `sequence(vfx, steps, shared)` from core/compose.ts works with any.
   */
  sequence?(steps: readonly Step[], shared?: Styling & PlayOptions): Handle;
  /** Play several effects at once as one, each laid over a shared style. One handle restyles, moves and stops them all. */
  compose?(steps: readonly Step[], shared?: Styling & PlayOptions): Handle;
  /**
   * Change reduced motion or density while the game runs, for example when the player changes a setting. It applies
   * to the effects played after the call; effects already playing keep what they were built with. A value left out
   * (or not a boolean or a finite number) keeps its setting. `options` then holds the new values. A player from
   * createVfx always has it; it is optional only so a wrapper written before it (withCamera in hosts/overlay.ts) still
   * fits this type: call it as `vfx.setOptions?.(...)` through a wrapper.
   */
  setOptions?(options: { reducedMotion?: boolean; density?: number }): void;
  /**
   * For hosts: how to read the screen's shorter side, in the game's units, at a position, camera zoom included.
   * profile.maxCover applies from then on, to the plays already running too; a custom host that never calls this has
   * no cap.
   */
  measureScreen?(read: ScreenMeasure | null): void;
  /** Whether an effect or a combo of that name can be played. */
  has(effect: string): boolean;
  /**
   * Install effects after the player was made, for example one a page loaded on demand: from then on they play by
   * id, are cued by the game events they list (where no installed effect answered first) and can be steps of a combo.
   * An id already installed keeps its first definition. Returns the definitions that were new; the hosts build their
   * shaders as they are added. Optional here only so a wrapper written before it still fits this type.
   */
  add?(effects: EffectDef | readonly EffectDef[]): EffectDef[];
  readonly time: number;
  readonly active: number;
  /** Automatic particle density multiplier, 0.25..1. Always 1 without frameMs. Optional on older wrappers. */
  readonly budgetLevel?: number;
  readonly look: Look;
  /** The options in effect: those given to createVfx, with the changes setOptions() made. */
  readonly options: VfxOptions;
}

/** A player with setOptions, sequence and compose. createVfx gives one that has add as well. */
export type VfxPlayer = Vfx & Required<Pick<Vfx, 'setOptions' | 'sequence' | 'compose'>>;

export function createVfx(options: VfxOptions): VfxPlayer & Required<Pick<Vfx, 'add'>> {
  return projectedPlayer(options);
}

/** Internal host entry point. Ordinary players keep neither layer descriptions nor retired plays. */
export function projectedPlayer(options: VfxOptions, projection?: Projection): VfxPlayer & Required<Pick<Vfx, 'add'>> {
  // JavaScript callers do not get the TypeScript check on the two required options.
  if (options?.theme?.roles == null) throw new TypeError('OpenVFX createVfx needs a theme object. With script tags use theme: OpenVFX.neon.');
  if (options.effects == null) throw new TypeError('OpenVFX createVfx needs an effects list. With script tags use effects: OpenVFX.EFFECTS.');
  const game = profileOptions(options);
  const sys = new System(game, options.profile);
  sys.projection = projection;
  const plays = { play: (effect: string | EffectDef, o?: PlayOptions) => sys.play(effect, o), cue: (event: string, o?: PlayOptions) => sys.cue(event, o) };
  return {
    play: (effect, o) => sys.play(effect, o),
    cue: (event, o) => sys.cue(event, o),
    update: (dt) => sys.update(dt),
    setTime: (t) => sys.setTime(t),
    frame: (view, seamless, opts) => sys.frame(view, seamless, opts),
    get needsBackdrop() { return sys.insts.some((inst) => inst.needsBackdrop(sys.time)); },
    clear: () => sys.clear(),
    sequence: (steps, shared) => sys.groups.keep(sequence(plays, steps, shared)),
    compose: (steps, shared) => sys.groups.keep(compose(plays, steps, shared)),
    setOptions: (o) => sys.setOptions(o),
    measureScreen: (read) => {
      const first = sys.screen === null;
      sys.screen = read;
      if (first && read) for (const inst of sys.insts) if (inst.alive) inst.refit();
    },
    has: (effect) => sys.named(effect) !== undefined || sys.comboOf(effect) !== undefined,
    add: (defs) => sys.add(defs),
    get time() { return sys.time; },
    get active() {
      let n = 0;
      for (const inst of sys.insts) if (inst.alive) n += 1;
      return n;
    },
    get budgetLevel() { return sys.budget?.level ?? 1; },
    get look() { return sys.look; },
    get options() { return sys.options; },
  };
}
