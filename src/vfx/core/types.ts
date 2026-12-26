// The OpenVFX effect contract. Every effect file, theme, renderer and host is written against these types.
// Rule of the whole library: what is drawn is a pure function of (effect, options, seed, age).
import type { Blend, Clip, ColorStop, Combo, Floor, Picture, Repeat, SoundAsset, SoundSwap, Vary } from './options.ts';
import type { Material } from './materials.ts';
import type { PartRole, Profile } from './context.ts';
// The richer options (a game's own pictures and audio, colour stops, blend, floor, clip, chain steps) live in options.ts.
export type { Blend, Clip, ColorStop, Combo, Floor, Picture, Repeat, SoundAsset, SoundSwap, Step, Vary } from './options.ts';

export type Timing = 'once' | 'loop' | 'sustained' | 'reactive' | 'transition';

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
/** Display colour, each channel 0..1. */
export type Rgb = readonly [number, number, number];
/** A constant, or a function of normalised time u in 0..1. */
export type Curve = number | ((u: number) => number);
/** A constant, or [min, max] picked once per particle. */
export type Range = number | readonly [number, number];

/** Colour roles. Effects name a role; the theme and element decide the colour. */
export type Role = 'core' | 'primary' | 'secondary' | 'accent' | 'dark' | 'light' | 'good' | 'bad' | 'gold' | 'ink';
export const ROLES: readonly Role[] = ['core', 'primary', 'secondary', 'accent', 'dark', 'light', 'good', 'bad', 'gold', 'ink'];
/** One role, a gradient of roles over u, or a function of (u, per-particle random). */
export type Paint = Role | readonly Role[] | ((u: number, rand: number) => Rgb);

/** Shapes the mark shader can draw. */
export type MarkShape = 'disc' | 'glow' | 'ring' | 'square' | 'diamond' | 'streak' | 'star' | 'triangle' | 'smoke' | 'petal' | 'drop' | 'cross';
export const MARK_SHAPES: readonly MarkShape[] = ['disc', 'glow', 'ring', 'square', 'diamond', 'streak', 'star', 'triangle', 'smoke', 'petal', 'drop', 'cross'];
/** Themed sprite names: the theme picks the mark shape, so one effect reads correctly in every art style. */
export type ThemedSprite = 'spark' | 'mote' | 'puff' | 'shard' | 'flare';
export type Sprite = ThemedSprite | MarkShape;
/** Optional matter pictures. Unlike themed sprites, these need no mark in every theme. */
export const MATTER_SLOTS = ['fireball', 'flame', 'rolling-smoke', 'plume', 'ember', 'dust', 'dust-ring', 'shock', 'crown', 'droplets', 'steam', 'wisp', 'energy'] as const;
export type SheetSlot = ThemedSprite | typeof MATTER_SLOTS[number];

/** 'view' faces the camera; 'ground' lies on the floor (a squashed ellipse in 2D hosts). */
export type Space = 'view' | 'ground';

export type SoundName =
  | 'hit' | 'heavy' | 'explosion' | 'zap' | 'thunder' | 'whoosh' | 'slash' | 'shoot' | 'coin' | 'sparkle'
  | 'heal' | 'shield' | 'portal' | 'rain' | 'rise' | 'pop' | 'charge' | 'sweep'
  | 'chime' | 'pickup' | 'shimmer' | 'click' | 'tick' | 'step' | 'boom'
  | 'splash' | 'bubble' | 'drip' | 'water' | 'hum' | 'wind' | 'hiss' | 'fire';
export const SOUND_NAMES: readonly SoundName[] = [
  'hit', 'heavy', 'explosion', 'zap', 'thunder', 'whoosh', 'slash', 'shoot', 'coin', 'sparkle',
  'heal', 'shield', 'portal', 'rain', 'rise', 'pop', 'charge', 'sweep',
  'chime', 'pickup', 'shimmer', 'click', 'tick', 'step', 'boom',
  'splash', 'bubble', 'drip', 'water', 'hum', 'wind', 'hiss', 'fire',
];

// ---------------------------------------------------------------- themes and elements

export interface Theme {
  id: string;
  title: string;
  about: string;
  /** Hex colours, '#rrggbb'. */
  roles: Record<Role, string>;
  /** Roles that change when the game draws over a light background, where pale colours would vanish. */
  onLight?: Partial<Record<Role, string>>;
  sprites: Record<ThemedSprite, MarkShape>;
  /** Optional simbake preset names. Marks above remain the fallback until supplied as Styling.shapes. */
  sheets?: Partial<Record<SheetSlot, string>>;
  /** Canvas light path at mount when the host doesn't specify hdr (0 to 2). */
  hdr?: number;
  /** Edge softness of marks and shapes: 0 is a hard cut, 1 is a soft glow. */
  edge: number;
  /** Ink outline width as a fraction of a mark's radius. 0 is none. */
  outline: number;
  /** How additive "glow" requests are: 0 draws them as flat colour, 1 as pure light. */
  glow: number;
  /** Animation frame rate. 0 is smooth; 12 gives stepped, hand-drawn timing. */
  fps: number;
  /** Art pixel size in screen pixels. 0 is off; 3 gives a chunky pixel look. */
  pixel: number;
  /** Size multiplier for particles: hard-edged styles need bigger marks to read. */
  chunk: number;
  /**
   * How much of a fade becomes shrinking, 0 to 1. Default 0. Flat styles have no see-through paint: a particle, ribbon
   * or shape that fades there shows as a grey ghost, so with 0.7 it mostly shrinks or thins away instead. The core
   * applies it to a particle's fade, a ribbon's alpha, a shape's alpha (ShapeDef.thin), the release and a loop's rise,
   * and draws a sprite's or shape's constant `alpha` solid and smaller; soft `glow` marks and fx.post are left alone.
   */
  solid?: number;
  /** Speed multiplier for motion, and how much overshoot the theme's easing has (0..1). */
  motion: { speed: number; snap: number };
  sound: { pitch: number; bright: number };
  font: { family: string; weight: number; outline: number };
  /** Event bindings this theme changes, on top of the defaults the game passes in. */
  events?: Readonly<Record<string, Binding>>;
  /** OpenGames art style ids this theme suits. */
  styles: readonly string[];
}

export interface Element {
  id: string;
  title: string;
  about: string;
  roles: Partial<Record<Role, string>>;
  /** Roles that change when the game draws over a light background. */
  onLight?: Partial<Record<Role, string>>;
  sprites?: Partial<Record<ThemedSprite, MarkShape>>;
  /** Upward drift added to particles, in units per second squared: fire rises, ice sinks. */
  lift: number;
  /** Position jitter 0..1: lightning crackles. */
  jitter: number;
  sound: { pitch: number };
}

/** A theme with an element applied and colours parsed. Read-only inside effects. */
export interface Look {
  theme: Theme;
  element: Element | null;
  /** What the game draws effects over. Colours are already adjusted for it; read it only for rare special cases. */
  backdrop: 'dark' | 'light';
  rgb: Record<Role, Rgb>;
  sprites: Record<ThemedSprite, MarkShape>;
  edge: number;
  outline: number;
  glow: number;
  chunk: number;
  /** How much of a fade the theme turns into shrinking, 0 to 1 (Theme.solid). */
  solid: number;
  lift: number;
  jitter: number;
  /** Multiplier on the gravity particles fall with (Styling.gravity); 1 unless the game changed it. */
  gravity: number;
  /** A steady push on particles along the effect's x axis, in units per second squared (Styling.wind); 0 unless set. */
  wind: number;
  /** How it is laid over the game's picture when the game said (Styling.blend); absent: the theme's own mix. */
  blend?: Blend;
  /** True when the game recoloured this play, or inside a layer this part: one colour, a list or stops, not exact roles. */
  recoloured?: boolean;
  /** A colour over life the game gave in place of the painted colours (Styling.colors as stops), sorted by `at`. */
  ramp?: readonly { at: number; rgb: Rgb }[];
  /** The game's own pictures for the theme's particle kinds (Styling.shapes). */
  pictures?: Partial<Record<SheetSlot, Picture>>;
  /** Every particle of this part is drawn as this mark or picture (PartStyle.sprite). */
  mark?: MarkShape | Picture;
  /** The floor falling particles bounce on (Styling.floor), resolved. */
  floor?: { y: number; bounce: number; friction: number };
}

// ---------------------------------------------------------------- layer specs

/**
 * How a looping layer ends when the effect is stopped, in place of the default fade. Each curve runs over the
 * release (0 at the stop, 1 at its end) and multiplies the layer's own value, so a layer given only `size` stays
 * solid and shrinks shut. Add `alpha` to fade as well. A curve may pass 1 (swell first, then collapse).
 */
export interface Closing {
  /** Scale of the layer: particle size, a shape's or a text's size, a ribbon's or a trail's width. */
  size?: Curve;
  /** Alpha (for a light, its intensity). Default 1: no fade. */
  alpha?: Curve;
  /** Shape layers: scale the shape's own inputs, by name (a ring's `width`, say). */
  p?: Record<string, Curve>;
}

export interface LayerTiming {
  /** Keep this layer's authored placement, pictures and emission in 3D hosts. */
  depthLayout?: false;
  /** Do not infer a spatial launch or a recorded path. */
  particles3d?: false;
  /** Keep the ordinary drawing instead of inferring a matter sheet or ray marching. */
  volumetric?: false;
  /**
   * This part's name: a short plain word for what the player sees, in lowerCamelCase ('ring', 'sparks', 'flash',
   * 'smokeTrail'). Games restyle or switch off a part by this name (Styling.parts), so every drawn layer has one.
   * Layers that make up one thing together share a name.
   */
  name?: string;
  /** Start, in seconds after the effect starts. Default 0. */
  at?: number;
  /** Length in seconds. Default: to the end of the effect, or one period for looping effects. */
  dur?: number;
  /** Repeat every `dur` seconds. Default: true for loop, sustained and reactive effects. */
  loop?: boolean;
  /** 'stop' starts this layer's clock when the game calls stop(), for endings. Default 'start'. */
  when?: 'start' | 'stop';
  /**
   * How this layer ends when a loop, sustained or reactive effect is stopped. Default: it fades over the release,
   * keeping its size. Flat themes have no fades to hide behind, so give standing parts a `close` there or always.
   * Layers with `when: 'stop'` ignore it.
   */
  close?: Closing;
  space?: Space;
}

export type Origin =
  | { shape: 'point'; at?: Vec2 }
  | { shape: 'disc'; r: number; at?: Vec2 }
  | { shape: 'ring'; r: number; at?: Vec2 }
  /** Part of a circle line, from angle a0 to a1 in radians. */
  | { shape: 'arc'; r: number; a0: number; a1: number; at?: Vec2 }
  | { shape: 'box'; w: number; h: number; at?: Vec2 }
  | { shape: 'line'; from: Vec2; to: Vec2 };

/** One particle, handed to `each`. Change any field; positions are in effect units, y up. */
export interface Particle {
  i: number;
  n: number;
  /** Age over life, 0..1. */
  u: number;
  age: number;
  life: number;
  /** Four random numbers that stay fixed for this particle's whole life. */
  r: readonly [number, number, number, number];
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  size: number;
  /** Length over width. */
  aspect: number;
  rot: number;
  alpha: number;
  rgb: [number, number, number];
  glow: number;
}

/** Volume in local units. A cone starts at its tip and widens along the launch axis. */
export type FieldOrigin3 = (
  | { shape: 'sphere'; r: number }
  | { shape: 'cone'; r: number; h: number }
  | { shape: 'box'; w: number; h: number; d: number }
) & { at?: Vec3 };

/** Instanced, seekable particles. As sprites, but no per-particle callbacks or motion history.
 * Life curves and colour ramps are sampled at 17 evenly spaced ages. Use rate for a continuous stream. */
export interface FieldSpec extends Omit<SpritesSpec, 'each' | 'depthOffset' | 'world' | 'wobble' | 'color' | 'velocityStretch' | 'sheet' | 'flight'> {
  color: Role | readonly Role[];
  /** Curl velocity in effect units/s, eddy scale in effect units, scroll in radians/s. */
  flow?: { strength: number; scale?: number; scroll?: number; z?: number };
  /** Replaces from. A sphere without dir or tilt launches radially, even at r=0. */
  from3d?: FieldOrigin3;
  /** Radians out of the xy plane; dir is the azimuth. */
  tilt?: number;
  /** Acceleration along local z; dragZ defaults to drag. */
  gravityZ?: number;
  dragZ?: number;
  /** Sample a loaded trajectory over life; the analytic launch is the fallback. */
  path?: import('./field-paths.ts').FieldPathName;
  pathScale?: number;
  /** In seamless mode, fill a stream from the previous period. Set false for a baked intro. */
  prewarm?: boolean;
}

export interface SpritesSpec extends LayerTiming {
  /** Spatial counterpart of a planar spray. Keep the ordinary sprite for a flat projection or a sheet. */
  flight?: { from3d: { shape: 'sphere'; at: Vec3; r: number }; tilt?: number; dragZ?: number; flowZ?: number;
    path?: import('./field-paths.ts').FieldPathName; pathScale?: number };
  /** Draw this picture from Styling.shapes when available; the procedural layer is its fallback. */
  sheet?: SheetSlot;
  /** The colour order of this layer. Set automatically by materialPaint or materialShape. */
  material?: Material;
  sprite: Sprite;
  /** Particles per burst. Use `count` or `rate`. */
  count?: number;
  /** Particles per second for a continuous emitter. */
  rate?: number;
  /** Burst emission window in seconds. 0 releases all at once. */
  emit?: number;
  life: Range;
  from?: Origin;
  /** Direction in radians (0 is +x). Omit for outward from the origin shape. */
  dir?: number;
  /** Cone width in radians. Default: full circle when `dir` is omitted, else 0.5. */
  spread?: number;
  speed?: Range;
  /** Units per second squared. A number means straight down. */
  gravity?: number | Vec2;
  /** Speed lost per second, 0 is none, 4 stops quickly. */
  drag?: number;
  size: Range;
  sizeOver?: Curve;
  /** Length over width; with rot 'velocity' this makes streaks. */
  aspect?: Range;
  /**
   * Point along the particle's projected motion and multiply length by 1 + amount × speed, up to max (default 5).
   * Speed is in projected effect units per effect second, before camera or emitter movement. Off in reduced motion.
   * A number is shorthand for { amount }. Set vx/vy in each if it supplies a different path.
   */
  velocityStretch?: number | { amount: number; max?: number };
  rot?: 'velocity' | 'radial' | Range;
  spin?: Range;
  color: Paint;
  alpha?: number;
  alphaOver?: Curve;
  /** 0..1, how much of this layer is light. Scaled by the theme's glow policy. */
  glow?: number;
  wobble?: { amp: number; freq: number };
  /** Turn around the effect centre, radians per second. */
  orbit?: Range;
  /** Pull toward a point over life: 0 stays on its path, 1 is at the point. */
  pull?: { to: Vec2; over: Curve };
  /** Depth spread for 3D hosts. */
  depth?: number;
  /** Add local z after forces and each, only in spatial views. Flat views project this layer onto x/y. */
  depthOffset?: number | ((p: Readonly<Particle>) => number);
  /** Particles stay where they were born when the effect moves. */
  world?: boolean;
  /** Lie in the layer's plane instead of facing the camera. */
  flat?: boolean;
  /** Last word on each particle. Must be pure: same inputs, same result. */
  each?: (p: Particle) => void;
}

export interface RibbonSpec extends LayerTiming {
  /** The colour order of this layer. Set automatically by materialPaint or materialShape. */
  material?: Material;
  /** Point at s (0 tail .. 1 head) for layer time u, in effect units. Optional z is toward the viewer. */
  path: (s: number, u: number) => Vec2 | Vec3;
  head?: Curve;
  tail?: Curve;
  /** Width in units over u. */
  width: Curve;
  /** Width multiplier along s. Default pinches the tail. */
  taper?: (s: number) => number;
  color: Paint;
  alpha?: Curve;
  glow?: number;
  segments?: number;
  world?: boolean;
}

export interface TrailSpec extends LayerTiming {
  /** The colour order of this layer. Set automatically by materialPaint or materialShape. */
  material?: Material;
  /** Seconds of travel the trail keeps. */
  length: number;
  width: Curve;
  color: Paint;
  alpha?: Curve;
  glow?: number;
  segments?: number;
}

/** A fragment-shader shape. `glsl` defines `vec4 shape(vec2 uv)` returning straight-alpha colour; uv is -1..1. */
export interface ShapeDef {
  name: string;
  about: string;
  /** Named numbers, up to 16, read in GLSL as p_<name>. Value is the default. */
  params: Record<string, number>;
  glsl: string;
  /**
   * A warp bends the picture already drawn behind it. `glsl` then defines `vec2 warp(vec2 uv)`, which returns how far
   * to look for each pixel, as a share of the screen's height (0.01 is 1% of the height; the core caps it at 0.25).
   * Warps are drawn with fx.post only, and only by hosts that hand over their picture (VfxOptions.sceneImage).
   */
  warp?: boolean;
  /** Average 2..16 samples from the original pixel to the warp offset. Default 1 (offset only). */
  taps?: number;
  /** Centre the taps about the original pixel, spanning -offset to +offset. */
  symmetric?: boolean;
  /** Multiply the warp offset separately for red, green and blue. Zero stays put; negative reverses. */
  channels?: readonly [number, number, number];
  /** Screen response that always counts against the flash limiter, even if PostSpec.flash is omitted. */
  flash?: boolean;
  /** The parameter that is its thickness, which a flat theme (Theme.solid) thins as the layer fades. Default: the one
   * named `width`, when it has one. With '' or a name it does not have, the whole shape shrinks instead. */
  thin?: string;
}

export interface ShapeSpec extends LayerTiming {
  /** Draw this picture from Styling.shapes when available; the procedural layer is its fallback. */
  sheet?: SheetSlot;
  /** The colour order of this layer. Set automatically by materialPaint or materialShape. */
  material?: Material;
  /** Centre in effect units. Optional z points toward the viewer, or lifts a ground shape. */
  pos?: Vec2 | Vec3 | ((u: number) => Vec2 | Vec3);
  /** Above lite in three.js, face the camera (default for view space), lie on the floor,
   * stand upright, or face a normal in the same local axes as pos. Ground shapes default to floor. */
  facing?: 'camera' | 'floor' | 'upright' | Vec3;
  /** Half-size in units over u, or [halfWidth, halfHeight]. */
  size: Curve | readonly [Curve, Curve];
  rot?: Curve;
  color: Role;
  color2?: Role;
  color3?: Role;
  alpha?: Curve;
  glow?: number;
  p?: Record<string, Curve>;
}

export interface PostSpec extends LayerTiming {
  color?: Role;
  color2?: Role;
  color3?: Role;
  alpha?: Curve;
  p?: Record<string, Curve>;
  /** Centre on the effect instead of the screen. */
  anchored?: boolean;
  /** Counts as a flash for the safety limiter. */
  flash?: boolean;
  /**
   * For warps: what a host without a scene image draws instead. Give a plain shape, or 'none' when the effect's
   * other layers already carry the moment and the warp only adds to them. Every warp must say one or the other.
   */
  fallback?: { shape: ShapeDef; spec: ShapeSpec } | 'none';
}

export interface TextSpec extends LayerTiming {
  /** Default: the `text` play option (fx.label). */
  text?: string;
  /** Centre in effect units. Optional z points toward the viewer, or lifts a ground text. */
  pos?: Vec2 | Vec3 | ((u: number) => Vec2 | Vec3);
  /** Above lite in three.js, face the camera (default for view space), lie on the floor,
   * stand upright, or face a normal in the same local axes as pos. Ground text defaults to floor. */
  facing?: 'camera' | 'floor' | 'upright' | Vec3;
  /** Cap height in units over u. */
  size: Curve;
  color: Role;
  alpha?: Curve;
  rot?: Curve;
}

export interface FeelSpec {
  at?: number;
  when?: 'start' | 'stop';
  /** Camera shake trauma, 0..1. */
  shake?: number;
  /** Freeze frames, in milliseconds. */
  hitstop?: number;
  /** Camera punch-in as a fraction, 0.05 is subtle. */
  zoom?: number;
}

export interface SoundSpec {
  at?: number;
  when?: 'start' | 'stop';
  pitch?: number;
  volume?: number;
  /** For sustained sounds: the host stops it when the effect stops. */
  loop?: boolean;
}

export interface LightSpec extends LayerTiming {
  color: Role;
  /** 1 lights the ground at `radius` about as much as a torch held there; 3 is a blast. Hosts map it to their own units. */
  intensity: Curve;
  /** Reach in units. */
  radius: number;
  pos?: Vec2 | Vec3;
}

export interface Pen {
  mark(m: {
    x: number; y: number; z?: number; size: number; sprite: Sprite; color: Role | Rgb;
    alpha?: number; rot?: number; aspect?: number; glow?: number; rand?: number;
    /** For animated pictures: seconds since birth and lifetime. Defaults to the simulation clock and effect duration. */
    age?: number; life?: number;
  }): void;
}

export interface SimIo {
  /** True only when the resolved style switches this part off, as for Fx.partOff. */
  partOff(name: string): boolean;
  /** Live number set by the game through handle.set(name, value). */
  input(name: string, fallback: number): number;
  /** Aim point in effect units, set by handle.aim. Defaults to the effect centre. */
  target: Vec2;
  intensity: number;
  /** 0..1: the game's particle density, halved in reduced motion. Scale how many particles the sim makes by it. */
  density: number;
  /** Multiply any gravity the sim applies by this (Styling.gravity): 1 unless the game changed it, 0 in a top-down game. */
  gravity: number;
  /** A steady push along the effect's x axis, in units per second squared (Styling.wind): add it to what moves the particles. 0 unless set. */
  wind: number;
  /** The floor the game gave (Styling.floor), in the sim's own units, or null: bounce what falls on it. */
  floor: { y: number; bounce: number; friction: number } | null;
  /**
   * True once the effect has stopped (the game called stop(), or `hold` ran out): stop making new particles and let
   * the old ones finish over the release. In `step` it describes the step's time t; in `draw`, the time drawn.
   */
  stopped: boolean;
  /** Seconds since the stop at that same time; 0 while not stopped. */
  sinceStop: number;
}

/**
 * Escape hatch: stepped at a fixed 1/60 s. A seek replays it from zero (on a backward seek, or when a stop becomes known
 * after steps it should have changed), so a seek gives the same state as stepping. Only one jump of more than ten
 * minutes of sim time starts again from init() ten minutes before the target, so a seek never hangs. Its marks fade
 * with the release; they are not faded in by `attack`.
 */
export interface SimSpec<S> {
  /** This part's name, as on other layers (LayerTiming.name). */
  name?: string;
  at?: number;
  space?: Space;
  /** In 3D above lite, `'upright'` places non-ground marks in world upright axes so they stay anchored to 3D shapes, ribbons and meshes while still facing the camera. */
  facing?: 'camera' | 'upright';
  init(rng: RngLike): S;
  step(state: S, dt: number, t: number, rng: RngLike, io: SimIo): void;
  draw(state: S, pen: Pen, t: number, io: SimIo): void;
}

export interface RngLike {
  next(): number;
  range(min: number, max: number): number;
  int(n: number): number;
  angle(): number;
  sign(): number;
}

// ---------------------------------------------------------------- the effect

export interface ParamSpec {
  default: number;
  min: number;
  max: number;
  about: string;
}

export type { VolumeSpec } from './volume.ts';
export type { MeshSpec } from './mesh.ts';
export type { MeshKind } from './mesh-geometry.ts';
/** What an effect file's `build` receives. K is the effect's own parameter names. */
export interface Fx<K extends string = string> {
  /** True in the calm build. Optional so hand-written builders stay compatible. */
  readonly reduced?: boolean;
  /** Resolved parameters, by the names the effect declared. */
  readonly p: Readonly<Record<K, number>>;
  /** 0.25..3, from the play call. Scale counts and sizes by it where it reads well. */
  readonly intensity: number;
  readonly duration: number;
  /** The `text` play option, such as a damage number. */
  readonly label: string;
  readonly look: Look;
  /**
   * Whether the game recoloured this play, or the named part, as a whole: one colour, a list or colour stops
   * (Styling.colors). Exact roles (`{ gold: '#f00' }`) do not count: they set those roles and nothing else. For an
   * effect that paints with a role of fixed meaning (gold, dark) unless it is recoloured; never guess it from colours.
   * With `own`, only colours given to the named part itself count, whatever the play as a whole was given.
   */
  recoloured(part?: string, own?: boolean): boolean;
  /** The merged off switch, not opacity or timing. False for a part with no style. */
  partOff(name: string): boolean;
  /** Seeded random numbers for choices made once per play. */
  readonly rand: RngLike;
  /** Aim point in effect units, live: follows handle.aim. Null when the game gave none. */
  readonly target: Vec2 | null;
  /** Live number set by the game through handle.set. Read it inside curves and `each`. */
  input(name: string, fallback: number): number;
  sprites(spec: SpritesSpec): void;
  field(spec: FieldSpec): void;
  ribbon(spec: RibbonSpec): void;
  trail(spec: TrailSpec): void;
  shape(def: ShapeDef, spec: ShapeSpec): void;
  mesh(spec: import('./mesh.ts').MeshSpec): void;
  /** Upright matter with a required shape fallback. See docs/VOLUMES.md. */
  volume(spec: import('./volume.ts').VolumeSpec): void;
  post(def: ShapeDef, spec: PostSpec): void;
  text(spec: TextSpec): void;
  feel(spec: FeelSpec): void;
  sound(name: SoundName, spec?: SoundSpec): void;
  light(spec: LightSpec): void;
  sim<S>(spec: SimSpec<S>): void;
  /** Named moment the game can listen for, such as 'covered' in a transition. */
  signal(name: string, at: number): void;
  /** Built-in travel, used when the game does not move the effect itself. Effect units over age. Optional z is toward the viewer in 3D. */
  motion(fn: (age: number) => Vec2 | Vec3): void;
}

export interface EffectDef<K extends string = string> {
  /** '<category>.<name>' in kebab case, for example 'impact.hit-spark'. */
  id: string;
  /** Plain name a player would use: 'Hit spark'. */
  title: string;
  category: string;
  /** One sentence: when a game should use this. */
  use: string;
  /** Search phrases. */
  find: { en: readonly string[]; zh: readonly string[] };
  /** Game events this effect answers by default. */
  events: readonly string[];
  timing: Timing;
  /** Seconds. once and transition: total length. loop, sustained, reactive: one period. */
  duration: number;
  /** Seconds into the effect when its peak visual frame occurs (used for gallery showcases and thumbnails). */
  readonly peakAgeSec?: number;
  /** loop, sustained, reactive: seconds the effect takes to end after stop(). More than 0, at most 10. */
  release?: number;
  /**
   * loop, sustained, reactive: seconds the looping layers (sprites, ribbons, trails, shapes, posts, text, lights) take
   * to fade in. 0 to 10. Default 0.2.
   */
  attack?: number;
  /**
   * Half-size in units of the square that contains the effect at default parameters and intensity 1. Previews, sprite
   * sheets and the bounds check use it. A host that culls should allow extent x scale x intensity.
   */
  extent: number;
  /**
   * The same half-size with its parameters at the values that make it largest (intensity 1). Give it when a parameter
   * grows the effect past `extent` (a radius, a reach, an area); quality checks measure it. Default: `extent`.
   */
  extentMax?: number;
  /** Centre of that square when it is not the origin: [2, 0] for a shot that travels along +x. Default [0, 0]. */
  center?: Vec2;
  /**
   * What each named part is for (core/context.ts PartRole), by part name. Supplied by the registry and installer
   * metadata rather than written in an effect file; a part not listed has no role. Read by options that keep or
   * drop parts by what they are for.
   */
  roles?: Readonly<Record<string, PartRole>>;
  /** Takes on the element (fire, ice, water, shadow and the rest of elements/index.ts) of the game or the play call. */
  elemental?: boolean;
  /** What it uses from the host beyond drawing. */
  needs?: readonly ('scene-image' | 'light' | 'text')[];
  params: Record<K, ParamSpec>;
  /** Catalogue brief this was built from: '<domain>/<idea id>'. */
  source?: string;
  /**
   * The visual kind it draws, one of kinds/<kind>.json ('glow', 'rings', 'spray'...): what a search for that kind of
   * look finds, and which shared parameter names and modes it follows.
   */
  kind?: string;
  /**
   * Its object parts: the named parts that draw the thing the effect happens to (a lantern that glows, a table a
   * crack runs across), never the effect's own moving matter (the glow, the sparks, the smoke). A game that has its
   * own lantern plays it with `objects: false` and gets the effect alone. Each must be a part name of a drawn layer.
   */
  objects?: readonly string[];
  /**
   * Former ids of this effect (after a rename or a corrected category). A play, a binding or a style that names one
   * plays this effect, unless another effect has that id now. Never a live id.
   */
  aliases?: readonly string[];
  /** Former ids that default to a particular named look after a merge. */
  aliasVariants?: Readonly<Record<string, string>>;
  build(fx: Fx<K>): void;
  /**
   * Named ready-made restyles that ship with the effect: 'toxic', 'mini', 'royal'. Each is a Styling with an `about`
   * sentence; a game picks one with `variant`. They cost no code, so every effect ships at least three.
   */
  variants?: Readonly<Record<string, Variant>>;
  /** Optional hand-made reduced-motion version. Default: derived automatically. */
  reduced?(fx: Fx<K>): void;
}

// ---------------------------------------------------------------- playing

/** Every number here that is not finite counts as not given, so nothing that is not finite reaches an effect. */
/** One colour: '#ff2d95', '#f29', 'rgb(255, 45, 149)', or a number as game engines write them, 0xff2d95. */
export type Color = string | number;

/** Colours for an effect or one of its parts: one colour, a list, or roles by name. See `Styling.colors`. */
export type Colors = Color | readonly Color[] | readonly ColorStop[] | Partial<Record<Role, Color>>;
/** A ready-made restyle that ships with an effect, picked by name (Styling.variant). */
export interface Variant extends Styling {
  /** One plain sentence: what this variant looks like and when to pick it. */
  about: string;
}

/** Changes to one named part of an effect (a layer's `name`). */
export interface PartStyle {
  /** Keep this part's authored placement, pictures and emission in 3D hosts. */
  depthLayout?: false;
  /** Do not infer a spatial launch or a recorded path for this part. */
  particles3d?: false;
  /** Disable inferred matter and ray marching for this part. */
  volumetric?: false;
  /** Leave the part out. */
  off?: boolean;
  /** Recolour only this part, as `Styling.colors`. */
  colors?: Colors;
  /** Multiplies the part's own size: a shape's or text's size, each particle's size, a ribbon's or trail's width. */
  size?: number;
  /** Multiplies the part's opacity, 0 to 1. */
  opacity?: number;
  /** Multiplies the part's glow, as `Styling.glow`. */
  glow?: number;
  /** Multiplies how many particles the part draws, as `Styling.density`: 0 for none. */
  density?: number;
  /** Turns the colours of this part alone round the colour wheel, in degrees, as `Styling.hue`. */
  hue?: number;
  /** Multiplies how vivid this part's colours are, as `Styling.saturation`. Held to 0..4. */
  saturation?: number;
  /** Multiplies how light this part's colours are, as `Styling.brightness`. Held to 0..4. */
  brightness?: number;
  /** Starts this part this many seconds of the effect's time later (or earlier, when negative). Held to -10..10. */
  delay?: number;
  /** Plays this part faster or slower than the rest: 2 is twice as fast. Held to 0.1..10. */
  speed?: number;
  /** Moves this part, in units, in the effect's own frame: [along its forward axis, across it]. */
  offset?: readonly [number, number];
  /** Turns this part about its own place, in radians. */
  rotation?: number;
  /** Stretches this part along and across the effect's forward axis, as `Styling.stretch`. */
  stretch?: readonly [number, number];
  /**
   * Draws every particle of this part as this mark, or as a picture of the game's own. A part drawn as shapes takes
   * it too: the mark in place of each shape (where it is, as large as its box), or the picture once for the part.
   */
  sprite?: MarkShape | Picture;
  /** How this part is laid over the game's picture, as `Styling.blend`. */
  blend?: Blend;
}

/**
 * What a game can change about any effect, whatever the effect file declares. Give it for one play (PlayOptions), for
 * an event (Binding), or for every play of an effect in the game (VfxOptions.styles, by effect id, or '*' for all).
 * Where several apply, numbers multiply, and the nearest colours, shapes and parts win: the play, then the binding,
 * then the effect's style, then '*'. Values that are not finite numbers or not colours are ignored.
 */
export interface Styling {
  /** Disable automatic 3D layout, pictures and emission; explicit 3D layers are unaffected. */
  depthLayout?: false;
  /**
   * Recolour the effect. '#ff2d95': the whole effect in that colour, with its lighter and darker companions worked
   * out. ['#ff2d95', '#7a00ff', '#fff36b']: a combination, laid in turn on the colours the effect really paints
   * with (its main, second, highlight and hot-core colours, skipping any it does not use), so each one is seen.
   * { primary: '#ff2d95', core: '#ffffff' }: exact colours for the roles named; the rest stay as the theme has them.
   * Over a light backdrop a colour given any other way that would not read there is drawn deeper, as the themes'
   * `onLight` colours are (same hue, the hot core the darkest); exact roles are always drawn as given.
   */
  colors?: Colors;
  /** Shift every colour round the colour wheel by this many degrees, after `colors`. Default 0. */
  hue?: number;
  /** Multiplies how vivid the colours are: 0 is grey. Held to 0..4. Default 1. */
  saturation?: number;
  /** Multiplies how light the colours are: 0.5 darker, 1.5 lighter. Held to 0..4. Default 1. */
  brightness?: number;
  /** Override the game's backdrop for this play. 'auto' samples the picture where the host can see it. */
  backdrop?: Profile['backdrop'];
  /**
   * One of the effect's named variants, a ready-made restyle such as 'toxic' or 'mini', or several to stack:
   * ['toxic', 'mini', 'slow'] lays each over the one before. Its `info` lists them.
   */
  variant?: string | readonly string[];
  /**
   * A different take on the effect by number: every parameter it declares is moved inside its own range, the same
   * way for the same number, so enemy 7 always bursts like enemy 7. A number, or { seed, amount } with amount from 0
   * (as declared) to 1 (anywhere in each range; default 0.5). Parameters given by name (`params`) still win.
   */
  vary?: number | Vary;
  /** Play it in another art style than the game's: a theme (neon, toon, pixel, or one the game wrote). */
  theme?: Theme;
  /** Edge softness in place of the theme's: 0 is a hard cut, 1 a soft glow. */
  edge?: number;
  /** Ink outline width in place of the theme's, as a fraction of a mark's radius: 0 none, 0.16 a cartoon line. Held to 0..0.5. */
  outline?: number;
  /** Art pixel size in screen pixels in place of the theme's: 0 smooth, 3 chunky pixel art. Held to 0..16. */
  pixel?: number;
  /** Animation frame rate in place of the theme's: 0 smooth, 12 stepped like hand-drawn animation. Held to 0..120. */
  fps?: number;
  /** Size multiplier for small particles in place of the theme's (hard-edged styles need bigger marks). Held to 0.25..4. */
  chunk?: number;
  /** How much of a fade becomes shrinking in place of the theme's, 0 to 1 (Theme.solid). */
  solid?: number;
  /** Font for its text: any of family, weight and outline, in place of the theme's. */
  font?: { family?: string; weight?: number; outline?: number };
  /** Multiplies the effect's size. Default 1. */
  scale?: number;
  /**
   * Stretch it along its own forward axis and across it: [2, 1] is twice as long, [1, 0.5] half as wide. Each is held
   * to 0.1..10. Everything in the effect's plane stretches, as a stretched picture would, and so does the path an
   * effect travels by itself (a stretched projectile flies as far as it is long). On a ground layer seen from the
   * side, particles that face the camera keep their own shape and only their places spread.
   */
  stretch?: readonly [number, number];
  /** Wait this many game seconds (0..60, default 0) before the play appears at `offset` and its `hold` begins. */
  delay?: number;
  /** How strong: more particles, a larger burst, louder. 1 is normal; the product is held to 0.25..3. */
  intensity?: number;
  /** Strength from 0 to 1. Multiplies intensity by 0.25 + 0.75 × level. Never sets reactive inputs. */
  level?: number;
  /** Run a one-shot, transition or loop phase backwards. A stepped simulation or live sustained/reactive play stays forward. */
  reverse?: boolean;
  /** Play 1..32 copies under one handle, together or in a staggered row. A number gives the total count. */
  repeat?: number | Repeat;
  /** Plays faster or slower: 2 is twice as fast, 0.5 slow motion. Held to 0.1..10. Default 1. */
  speed?: number;
  /** Opacity of the whole effect, 0 to 1. Default 1. */
  opacity?: number;
  /** Multiplies the theme's glow: 0 for none, 2 for twice as much. Held to 0..4. Default 1. */
  glow?: number;
  /** Multiplies how many particles are drawn: 0.5 for half, 0 for none. Held to 0..2. Default 1. */
  density?: number;
  /** Multiplies the size of every particle without moving them. Held to 0.1..8. Default 1. */
  particleSize?: number;
  /** Multiplies the gravity its particles fall with: 0 for a top-down game, -1 to fall upward. Held to -4..4. Default 1. */
  gravity?: number;
  /** A steady push on its particles along the effect's own x axis, in units per second squared. Default 0. */
  wind?: number;
  /**
   * Turns the whole effect as it plays, in radians per second of its own time (the same way round as `rotation`;
   * `speed` turns it faster too). The path an effect travels by itself does not turn. Default 0.
   */
  spin?: number;
  /** Multiplies the loudness of its sounds; 0 is silent. Held to 0..4. Default 1. */
  volume?: number;
  /** Multiplies the pitch of its sounds. Held to 0.25..4. Default 1. */
  pitch?: number;
  /**
   * Play something else in place of a sound it makes: another built-in sound, none, the game's own audio, or a
   * callback: { explosion: 'thunder', whoosh: false, hit: { url: '/sfx/clang.ogg' }, coin: (e) => myAudio.play(e) }.
   * A callback is called in place of the host's sound, so it needs no sound host; a loop it starts is still ended
   * through `on.soundStop`.
   */
  sounds?: Partial<Record<SoundName, SoundSwap>>;
  /** Multiplies its camera shake; 0 for none. Held to 0..4. Default 1. */
  shake?: number;
  /** Multiplies its camera zoom punch; 0 for none. Held to 0..4. Default 1. */
  zoom?: number;
  /** Multiplies its hit-stop, the short freeze on impact; 0 for none (a multiplayer game cannot freeze). Held to 0..4. Default 1. */
  hitstop?: number;
  /** Multiplies the opacity of its full-screen flashes, 0 to 1; 0 leaves them out. Default 1. */
  flash?: number;
  /** Caps peak opacity of its full-screen flashes, 0 to 1. Use e.g. 0.35 to keep dark HDR scenes from washing out. Default 1. */
  flashMax?: number;
  /** Play the calm reduced-motion version, even when the game has not asked for reduced motion. */
  reduced?: boolean;
  /** Draw order among effects: a higher number is drawn later, on top. Default 0: the order of play (in 3D, far to near). */
  order?: number;
  /** Multiplies the brightness of its lights; 0 for none. Held to 0..4. Default 1. */
  light?: number;
  /**
   * Mirror the effect. `true`: across its own forward axis, so a slash swings the other way. `'x'`: left to right
   * in its own frame, so its forward points the other way: for an upright effect in a game whose characters face
   * left, where `true` would turn it upside down. The path an effect travels by itself is mirrored with it.
   */
  mirror?: boolean | 'x';
  /**
   * Draw the theme's particle kinds as other marks, or as pictures of the game's own:
   * { spark: 'star', mote: 'diamond', shard: { image: petalImage } }.
   */
  shapes?: Partial<Record<ThemedSprite, MarkShape | Picture> & Record<typeof MATTER_SLOTS[number], Picture>>;
  /**
   * How the effect is laid over the game's picture: 'normal', 'add' (light), 'multiply' (darkens: shadow, ink and
   * void effects over a bright scene) or 'screen' (lightens without burning out). Default: the theme's own mix.
   */
  blend?: Blend;
  /** A floor its falling particles bounce on, a distance below (or above) where the effect is; null for none. */
  floor?: Floor | null;
  /** Draw it only inside (or outside) a box, a circle or a mask, in the game's own coordinates; null for no clip. */
  clip?: Clip | null;
  /** Upward drift of particles in units per second squared, in place of the element's: positive rises, negative falls. */
  lift?: number;
  /** Position jitter of particles, 0 to 1, in place of the element's. */
  jitter?: number;
  /**
   * Change parts by name or by role: { '@cue': { off: true }, ring: { colors: '#ffffff' } }. A name wins over
   * @physical, @light, @cue or @ornament in the same style. A part without a role only responds to its name.
   */
  parts?: Readonly<Record<string, PartStyle>>;
  /**
   * false: leave out the effect's object parts (EffectDef.objects), the thing it happens to, so a game that draws its
   * own lantern or table gets the effect alone. The same as switching each of those parts off; a part named in
   * `parts` with `off: false` is still left out. The nearest style that gives it wins. Default true. An effect that
   * declares no objects draws as it is.
   */
  objects?: boolean;
  /** The effect's own parameters, by name. Each is held to its declared range; a name it does not declare warns once. */
  params?: Record<string, number>;
}

/** The material at a point of contact. */
export type Surface = 'metal' | 'stone' | 'dirt' | 'sand' | 'water' | 'wood' | 'flesh' | 'ice' | 'grass' | 'snow';

export interface PlayOptions extends Styling {
  /** On an impact, play the installed companion for this material at the same point. */
  surface?: Surface;
  /** Outward vector in game coordinates for the surface spray. Defaults to direction, then rotation, then view up. */
  surfaceNormal?: readonly [number, number, number?];
  x?: number;
  y?: number;
  z?: number;
  /**
   * Radians. Directional effects (a slash, a projectile) point along it. 0 points along +x; positive turns toward +y
   * as the host draws it: clockwise on screen where y points down (Canvas 2D, an overlay), counter-clockwise where y
   * points up. 3D hosts turn about the view direction; use `direction` there.
   */
  rotation?: number;
  /** 3D hosts: a world direction to point along, instead of `rotation`. */
  direction?: Vec3;
  /**
   * The same seed draws the same effect. Any finite number: fractions and numbers beyond 32 bits each draw their own
   * picture (an integer that fits in 32 bits is read as its bit pattern, so -1 and 2^32 - 1 are one seed). Default: a
   * new number for every play, drawn from the system's seed.
   */
  seed?: number;
  text?: string;
  /** Aim point in host coordinates. */
  target?: readonly [number, number, number?];
  /** Overrides the system element for this play. */
  element?: Element | null;
  /**
   * After `delay`, start this many effect seconds in with the full `hold` and deliver earlier authored cues on entry.
   * Default 0, at most 600; a negative value waits instead. Use one period to start a loop full.
   */
  offset?: number;
  /**
   * Loop, sustained and reactive effects: start release this many game seconds after `delay`, regardless of `offset`.
   * Exact across updates and seeks. Infinity: until stop(), even for an event cue() would otherwise hold.
   */
  hold?: number;
  /**
   * Called when this play sends a signal: a named moment the game may want to act on, such as 'covered' from a
   * screen transition (the moment to swap what is behind it). The effect's `info` lists its signals.
   */
  onSignal?(name: string): void;
  /**
   * Called once when this play has finished by itself, or after stop() once its release is over. Not called when it is
   * killed, cleared, or ended because its code failed.
   */
  onEnd?(): void;
  /**
   * Live entity position tracked automatically on every update (zero-closure alternative to `follow`).
   * Reads `anchor.x`, `anchor.y` and optional `anchor.z` each update and moves the effect there (as `moveTo`).
   * Also seeds the initial position when `x`, `y` or `z` are omitted.
   */
  anchor?: { readonly x: number; readonly y: number; readonly z?: number } | null;
  /**
   * Called as the clock advances, for an effect that tracks something that moves: return where it is now, as
   * [x, y] or [x, y, z] in the game's coordinates, and the effect moves there (as `moveTo`). Return null to leave
   * it where it is, for example once the thing it followed is gone.
   */
  follow?(): readonly [number, number, number?] | null | undefined;
  /**
   * A style this play shares with others, laid under its own options and over the game's styles and the event's
   * binding: numbers multiply, the play's own colours, shapes and parts win. `vfx.sequence` and `vfx.compose` set it.
   * A shared style may carry a `shared` of its own, which it is laid over in the same way (a combo inside a combo).
   */
  shared?: Styling;
}

export interface Handle {
  readonly id: number;
  readonly alive: boolean;
  /** End gracefully: loops and sustained effects play their release. */
  stop(): void;
  /** Remove at once. */
  kill(): void;
  /** Ignored when x or y is not finite; a z that is not finite is 0. The same for aim. */
  moveTo(x: number, y: number, z?: number): void;
  aim(x: number, y: number, z?: number): void;
  /** Ignored when the value is not finite. */
  set(name: string, value: number): void;
  /**
   * Restyle it while it plays: any of the options every effect takes (colours, hue, intensity, scale, speed,
   * opacity, wind, gravity, parts, params...). Each option given replaces the one this play was started with
   * (`parts` and `params` are merged by name); the rest stay. The effect goes on from the moment it is at, drawn
   * as if it had always had the new style, so ramp forces and sizes a little each frame instead of jumping.
   * `delay`, `repeat`, `seed` and `onEnd` cannot be changed. A seek does not replay earlier changes. A simulated layer keeps
   * what it has done so far unless the change alters how many particles it holds or when it runs; a volume of 0
   * ends its looping sounds.
   */
  style(changes: Styling): void;
}

export interface FeelEvent { shake: number; hitstop: number; zoom: number; x: number; y: number; z: number }
export interface SoundEvent {
  name: SoundName;
  /** Explicit play seed, if supplied. Otherwise the synth varies by handle id. */
  seed?: number;
  /** Resolved effect size and force at the moment the sound fires. */
  scale?: number;
  intensity?: number;
  /** 0.25..4. The effect's pitch times the theme's and the element's. */
  pitch: number;
  volume: number;
  /** The theme's brightness, 0 dull .. 1 bright, for the synth's filter. */
  bright: number;
  loop: boolean;
  /** The playing effect. soundStop(id) ends every looping sound that effect started. */
  id: number;
  /** Where the effect is, in host coordinates, for hosts that pan or attenuate. */
  x: number; y: number; z: number;
  /** The game's own audio to play in place of the built-in sound `name` (Styling.sounds). */
  asset?: SoundAsset;
}
export interface SignalEvent { name: string; effect: string; id: number }

export interface HostCallbacks {
  sound?(e: SoundEvent): void;
  /**
   * End every looping sound effect `id` started. Sent when the effect stops (stop(), hold, kill(), clear()) and again
   * when it ends if a looping sound began after the stop; only when a looping sound was sent since the last one.
   */
  soundStop?(id: number): void;
  feel?(e: FeelEvent): void;
  signal?(e: SignalEvent): void;
  /**
   * Called once per message: an unknown effect, event or option name, an effect that fails to build or throws while
   * playing. Default: console.warn, so a mistake is never silent. Give a function that does nothing to mute them.
   */
  warn?(message: string): void;
}

export interface Binding extends Styling, Pick<PlayOptions, 'surface' | 'surfaceNormal'> {
  effect: string;
  /**
   * For effects that run until stopped: hold for this many game seconds from the delayed start, excluding pre-roll.
   * When no binding applies, cue() holds a loop or sustained effect for its `duration` (see VfxOptions.events).
   */
  hold?: number;
}

/** A scheduled cue. `time` is on the player's clock, `age` is in the effect's own seconds. */
export interface StandardEvent extends SignalEvent { time: number; age: number }

export interface VfxOptions {
  /** Preloaded particle trajectories keyed by name. Only plays naming a set use it. */
  fieldPaths?: import('./field-paths.ts').FieldPaths;
  /** Opt in to start, peak, impact, end and normalized authored cues. Leaves on.signal and onSignal unchanged. */
  onStandard?(event: StandardEvent): void;
  /** Game-wide defaults for the camera, look, detail, backdrop and ambient light. Explicit settings win. */
  profile?: Profile;

  theme: Theme;
  element?: Element | null;
  effects: readonly EffectDef[];
  /**
   * Event name to effect, with the scale and parameters that suit the event. Optional: for an event with no entry
   * here (or whose entry names an effect that is not in `effects`), cue() plays the first effect in `effects`
   * that lists the event in its own `events`. Such a play of a loop or sustained effect stops by itself after one
   * period (its `duration`) unless the cue gives its own `hold`: pass hold: Infinity for a state that runs until stop().
   */
  events?: Readonly<Record<string, Binding>>;
  /**
   * Restyle effects for the whole game without editing them: by effect id, or '*' for every effect.
   * { '*': { glow: 0.6 }, 'explosion.blast': { colors: ['#00ffaa', '#0044ff'], scale: 1.5 } }. See Styling.
   */
  styles?: Readonly<Record<string, Styling>>;
  /**
   * Several effects under one name, played, cued and bound to a game event like a single effect:
   * { 'boss.death': { steps: [{ effect: 'explosion.blast' }, { effect: 'lightning.strike', delay: 0.2 }], style: { scale: 2 } } }.
   * A step may name another combo. See Combo.
   */
  combos?: Readonly<Record<string, Combo>>;
  seed?: number;
  /** Host units per effect unit: about 48 for a pixel-space 2D game, 1 for a 3D game. */
  unit?: number;
  /** True when the host's y axis points down (Canvas, most 2D engines). */
  yDown?: boolean;
  /** 2D only: vertical squash of ground-space layers. 1 is top-down, 0.45 suits a side or three-quarter view. */
  groundSquash?: number;
  /** Default particle gravity multiplier, as Styling.gravity. Default 0 for a top view, 1 otherwise. */
  gravity?: number;
  /** 'light' draws glow as colour. 'auto' measures the scene under each play on supported hosts. Default 'dark'. */
  backdrop?: Profile['backdrop'];
  /** Minimum game-time gap between automatic scene snapshots, in milliseconds. Default 200, held to 100..250. */
  backdropIntervalMs?: number;
  /** 0..1 scales particle counts. Change it while the game runs with vfx.setOptions(). */
  density?: number;
  /**
   * Calm effects for players who ask for less motion: no shake or zoom, hit-stop at most 60 ms, no flash, no scene
   * warp, half the particles. Change it while the game runs with vfx.setOptions().
   */
  reducedMotion?: boolean;
  /**
   * Limit full-screen flashes to three in any second. Default true. Every flash counts: each flash layer of every
   * playing effect, and each period of a looping one; a flash over the limit is not drawn.
   */
  flashSafe?: boolean;
  /** Optional limits shared by this player's effects. Omit a field for no limit. */
  budget?: {
    /** Maximum particle marks submitted in one frame, including custom simulations. */
    particles?: number;
    /** Maximum ray-marched boxes per frame. Overflow still draws the ordinary shape. */
    volumes?: number;
    /** Maximum live plays, including those delayed or in release. */
    effects?: number;
    /** Target update interval in milliseconds. Slow frames turn particle density down automatically. */
    frameMs?: number;
    /** Sum of additive alpha and scene light intensity per frame, before projection. */
    brightness?: number;
    /** Point lights sampled per lit sheet, 0..14. Zero uses ordinary sheet shading. */
    sheetLights?: number;
  };
  /** Optional scene points in host coordinates, after effect lights. Read only by six-way sheets with lights on. */
  sheetLights?: readonly import('./frame.ts').LightItem[];
  /** Set true to let effects light the scene, on a host that can show lights (three.js, OpenGames 3D, Canvas 2D with bridge lights on). Default false: effects' lights are skipped. */
  lights?: boolean;
  /**
   * True when the host hands the renderer its picture (DrawOptions.scene), so warps can run. The Canvas 2D bridge
   * and the OpenGames 2D host do; three.js and sprite sheets do not, and get each warp's fallback instead.
   */
  sceneImage?: boolean;
  on?: HostCallbacks;
}

/** Camera frame for one draw: unit vectors in host space. */
export interface View {
  right: Vec3;
  up: Vec3;
  /** Toward the viewer. */
  normal: Vec3;
  groundX: Vec3;
  groundY: Vec3;
  groundN: Vec3;
}
