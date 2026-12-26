// Styling: what a game changes about an effect without editing it (Styling in types.ts). This file merges the styles
// that apply to one play (the whole game's, the effect's, named variants, the event binding's and the play's own) and
// turns them into the numbers, the theme and the look the player and the layers read. Every effect gets all of it;
// effect files do nothing.
import { MARK_SHAPES, SOUND_NAMES } from './types.ts';
import type {
  Blend, Clip, Colors, Look, MarkShape, PartStyle, Picture, Repeat, Rgb, Role, SoundName, SoundSwap, Styling, Theme, SheetSlot, ThemedSprite,
} from './types.ts';

/** One part's changes, merged. */
export interface PartMods {
  depthLayout?: false;
  particles3d?: false;
  volumetric?: false;
  off: boolean;
  size: number;
  opacity: number;
  glow: number;
  density: number;
  hue: number;
  saturation: number;
  brightness: number;
  /** Seconds of the effect's time the part starts later, and how much faster it plays. */
  delay: number;
  speed: number;
  /** Moved, turned and stretched in the effect's own frame. */
  dx: number; dy: number; rot: number; sx: number; sy: number;
  sprite: MarkShape | Picture | null;
  blend: Blend | null;
  /** Outermost first: each later entry is applied over the earlier ones. */
  colors: readonly Colors[];
}

/** The styles that apply to one play, merged. */
export interface Style {
  depthLayout?: false;
  scale: number;
  intensity: number;
  speed: number;
  reverse?: boolean;
  repeat?: Required<Repeat>;
  opacity: number;
  glow: number;
  density: number;
  particleSize: number;
  gravity: number;
  wind: number;
  spin: number;
  volume: number;
  pitch: number;
  shake: number;
  zoom: number;
  hitstop: number;
  light: number;
  flash: number;
  flashMax: number;
  hue: number;
  saturation: number;
  brightness: number;
  order: number;
  /** false, true (across the forward axis) or 'x' (left to right in its own frame). */
  mirror: boolean | 'x';
  reduced: boolean;
  /** Along the effect's forward axis and across it; null when not stretched. */
  stretch: readonly [number, number] | null;
  /** Seconds on the game's clock before the play starts. */
  delay: number;
  sounds: Partial<Record<SoundName, SoundSwap>> | null;
  colors: readonly Colors[];
  shapes: Partial<Record<ThemedSprite, MarkShape>> | null;
  /** The game's own pictures for the theme's particle kinds (the entries of Styling.shapes that are pictures). */
  pictures: Partial<Record<SheetSlot, Picture>> | null;
  lift: number | null;
  jitter: number | null;
  backdrop: NonNullable<Styling['backdrop']> | null;
  theme: Theme | null;
  edge: number | null;
  outline: number | null;
  pixel: number | null;
  fps: number | null;
  chunk: number | null;
  solid: number | null;
  font: { family?: string; weight?: number; outline?: number } | null;
  blend: Blend | null;
  /** In the game's units from the effect's origin, along the effect's own up axis. */
  floor: { y: number; bounce: number; friction: number } | null;
  clip: Clip | null;
  parts: Readonly<Record<string, PartMods>> | null;
  /** Part switches supplied only by the profile, eligible for the empty-build fallback. */
  profileHidden?: Styling['parts'];
  params: Readonly<Record<string, number>> | undefined;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const hold = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const BLENDS: readonly string[] = ['normal', 'add', 'multiply', 'screen'];
const isBlend = (v: unknown): v is Blend => typeof v === 'string' && BLENDS.includes(v);
/** A picture of the game's own: an object that holds an image. */
export const isPicture = (v: unknown): v is Picture => typeof v === 'object' && v !== null && 'image' in v && (v as Picture).image != null;
const isMark = (v: unknown): v is MarkShape => typeof v === 'string' && (MARK_SHAPES as readonly string[]).includes(v);
const pair = (v: unknown): v is readonly [number, number] => Array.isArray(v) && num(v[0]) && num(v[1]);

/** Game seconds. Apply before adding delays too, so a negative step cannot cancel a sequence's lead. */
export const playDelay = (v: unknown): number => num(v) ? hold(v, 0, 60) : 0;

/** A repeat is a placement instruction, not a multiplier. A nearer count of one cancels an outer repeat. */
export function repeatOf(list: readonly (Styling | undefined)[]): Required<Repeat> | undefined {
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i]?.repeat;
    const count = typeof r === 'number' ? r : r?.count;
    if (!num(count)) continue;
    const { offset, delay } = typeof r === 'object' && r ? r : {} as Partial<Repeat>;
    return {
      count: hold(Math.floor(count), 1, 32),
      offset: pair(offset) ? [offset[0], offset[1]] : [0, 0],
      delay: playDelay(delay),
    };
  }
  return undefined;
}

/** The style of a play nothing was changed for. */
export const PLAIN: Style = {
  scale: 1, intensity: 1, speed: 1, opacity: 1, glow: 1, density: 1, particleSize: 1, gravity: 1, wind: 0, spin: 0,
  volume: 1, pitch: 1, shake: 1, zoom: 1, hitstop: 1, light: 1, flash: 1, flashMax: 1, hue: 0, saturation: 1, brightness: 1, order: 0,
  mirror: false, reduced: false, stretch: null, delay: 0, sounds: null, colors: [], shapes: null, pictures: null, lift: null, jitter: null,
  backdrop: null, theme: null, edge: null, outline: null, pixel: null, fps: null, chunk: null, solid: null, font: null,
  blend: null, floor: null, clip: null, parts: null, params: undefined,
};

/** The variants a style names (Styling.variant: one name or several), in the order they are laid over one another. */
export function variantNames(s: Styling | undefined): readonly string[] {
  const v: unknown = s?.variant;
  if (typeof v === 'string') return v === '' ? [] : [v];
  return Array.isArray(v) ? v.filter((name): name is string => typeof name === 'string' && name !== '') : [];
}

/** Where in `list` (outermost first) the nearest style that names a variant is (Styling.variant), or -1. */
export function variantAt(list: readonly (Styling | undefined)[]): number {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (variantNames(list[i]).length > 0) return i;
  }
  return -1;
}

type Part = { -readonly [K in keyof PartMods]: K extends 'colors' ? Colors[] : PartMods[K] };
const newPart = (): Part => ({
  off: false, size: 1, opacity: 1, glow: 1, density: 1, hue: 0, saturation: 1, brightness: 1, delay: 0, speed: 1,
  dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, sprite: null, blend: null, colors: [],
});

/**
 * Merge styles given outermost first (the game's '*', the effect's, its variants, the binding's, the play's).
 * Numbers that multiply are multiplied and then held to their ranges; everything else stacks so the nearest wins; a
 * value that is not a finite number, or not of the right kind, counts as not given.
 */
export function mergeStyles(list: readonly (Styling | undefined)[]): Style {
  let depthLayout: false | undefined;
  let level: number | undefined;
  let scale = 1; let intensity = 1; let speed = 1; let opacity = 1; let glow = 1; let density = 1; let particleSize = 1;
  let gravity = 1; let volume = 1; let pitch = 1; let shake = 1; let zoom = 1; let hitstop = 1; let light = 1; let flash = 1; let flashMax = 1;
  let saturation = 1; let brightness = 1;
  let hue = 0; let wind = 0; let spin = 0; let order = 0; let delay = 0;
  let mirror: boolean | 'x' = false; let reduced = false; let reverse = false;
  let lift: number | null = null; let jitter: number | null = null;
  let edge: number | null = null; let outline: number | null = null; let pixel: number | null = null;
  let fps: number | null = null; let chunk: number | null = null; let solid: number | null = null;
  let backdrop: Style['backdrop'] = null;
  let theme: Theme | null = null;
  let font: { family?: string; weight?: number; outline?: number } | null = null;
  let blend: Blend | null = null;
  let floor: { y: number; bounce: number; friction: number } | null = null;
  let clip: Clip | null = null;
  let colors: Colors[] | null = null;
  let shapes: Partial<Record<ThemedSprite, MarkShape>> | null = null;
  let pictures: Partial<Record<SheetSlot, Picture>> | null = null;
  let stretch: [number, number] | null = null;
  let sounds: Partial<Record<SoundName, SoundSwap>> | null = null;
  let parts: Record<string, Part> | null = null;
  let params: Record<string, number> | undefined;
  for (const s of list) {
    if (!s) continue;
    if (s.depthLayout === false) depthLayout = false;
    if (num(s.scale) && s.scale > 0) scale *= s.scale;
    if (num(s.intensity)) intensity *= Math.max(0, s.intensity);
    if (num(s.level)) level = hold(s.level, 0, 1);
    if (num(s.speed)) speed *= Math.max(0, s.speed);
    if (num(s.opacity)) opacity *= Math.max(0, s.opacity);
    if (num(s.glow)) glow *= Math.max(0, s.glow);
    if (num(s.density)) density *= Math.max(0, s.density);
    if (num(s.particleSize)) particleSize *= Math.max(0, s.particleSize);
    if (num(s.gravity)) gravity *= s.gravity;
    if (num(s.volume)) volume *= Math.max(0, s.volume);
    if (num(s.pitch)) pitch *= Math.max(0, s.pitch);
    if (num(s.shake)) shake *= Math.max(0, s.shake);
    if (num(s.zoom)) zoom *= Math.max(0, s.zoom);
    if (num(s.hitstop)) hitstop *= Math.max(0, s.hitstop);
    if (num(s.light)) light *= Math.max(0, s.light);
    if (num(s.flash)) flash *= Math.max(0, s.flash);
    if (num(s.flashMax)) flashMax = hold(s.flashMax, 0, 1);
    if (num(s.saturation)) saturation *= Math.max(0, s.saturation);
    if (num(s.brightness)) brightness *= Math.max(0, s.brightness);
    if (num(s.hue)) hue += s.hue;
    if (num(s.wind)) wind = s.wind;
    if (num(s.spin)) spin = s.spin;
    if (num(s.order)) order = s.order;
    if (num(s.delay)) delay = playDelay(s.delay);
    if (typeof s.reverse === 'boolean') reverse = s.reverse;
    if (typeof s.mirror === 'boolean' || s.mirror === 'x') mirror = s.mirror;
    if (typeof s.reduced === 'boolean') reduced = s.reduced;
    if (num(s.lift)) lift = s.lift;
    if (num(s.jitter)) jitter = hold(s.jitter, 0, 1);
    if (num(s.edge)) edge = hold(s.edge, 0, 1);
    if (num(s.outline)) outline = hold(s.outline, 0, 0.5);
    if (num(s.pixel)) pixel = hold(s.pixel, 0, 16);
    if (num(s.fps)) fps = hold(s.fps, 0, 120);
    if (num(s.chunk)) chunk = hold(s.chunk, 0.25, 4);
    if (num(s.solid)) solid = hold(s.solid, 0, 1);
    if (s.backdrop === 'dark' || s.backdrop === 'light' || s.backdrop === 'auto') backdrop = s.backdrop;
    if (isTheme(s.theme)) theme = s.theme;
    if (isBlend(s.blend)) blend = s.blend;
    if (s.floor === null) floor = null;
    else if (s.floor && typeof s.floor === 'object' && num(s.floor.y)) {
      floor = { y: s.floor.y, bounce: hold(num(s.floor.bounce) ? s.floor.bounce : 0.45, 0, 1), friction: hold(num(s.floor.friction) ? s.floor.friction : 0.35, 0, 1) };
    }
    if (s.clip === null) clip = null;
    else if (isClip(s.clip)) clip = s.clip;
    if (s.font && typeof s.font === 'object') {
      const f: { family?: string; weight?: number; outline?: number } = { ...(font ?? {}) };
      if (typeof s.font.family === 'string' && s.font.family !== '') f.family = s.font.family;
      if (num(s.font.weight)) f.weight = hold(s.font.weight, 100, 900);
      if (num(s.font.outline)) f.outline = hold(s.font.outline, 0, 1);
      font = f;
    }
    if (isColors(s.colors)) (colors ??= []).push(s.colors);
    if (s.shapes && typeof s.shapes === 'object') {
      // A kind is drawn as a mark or as a picture: the nearest of either wins and clears the other.
      for (const kind of Object.keys(s.shapes) as SheetSlot[]) {
        const to: unknown = s.shapes[kind];
        if (isPicture(to)) { (pictures ??= {})[kind] = to; if (shapes) delete shapes[kind as ThemedSprite]; }
        else if (isMark(to)) { (shapes ??= {})[kind as ThemedSprite] = to; if (pictures) delete pictures[kind]; }
      }
    }
    if (s.params && typeof s.params === 'object') {
      for (const [k, v] of Object.entries(s.params)) {
        if (num(v)) (params ??= {})[k] = v;
      }
    }
    if (pair(s.stretch) && s.stretch[0] > 0 && s.stretch[1] > 0) {
      stretch = [hold((stretch?.[0] ?? 1) * s.stretch[0], 0.1, 10), hold((stretch?.[1] ?? 1) * s.stretch[1], 0.1, 10)];
    }
    if (s.sounds && typeof s.sounds === 'object') {
      for (const from of Object.keys(s.sounds) as SoundName[]) {
        const to = s.sounds[from];
        if (!SOUND_NAMES.includes(from)) continue;
        const named = typeof to === 'string' && SOUND_NAMES.includes(to);
        const asset = typeof to === 'object' && to !== null && (typeof to.url === 'string' || to.buffer != null);
        if (to === false || named || asset || typeof to === 'function') (sounds ??= {})[from] = to;
      }
    }
    if (s.parts && typeof s.parts === 'object') {
      parts ??= {};
      for (const name of Object.keys(s.parts)) {
        const from: PartStyle | undefined = s.parts[name];
        if (!from || typeof from !== 'object') continue;
        const to = (parts[name] ??= newPart());
        if (from.depthLayout === false) to.depthLayout = false;
        if (from.particles3d === false) to.particles3d = false;
        if (from.volumetric === false) to.volumetric = false;
        if (typeof from.off === 'boolean') to.off = from.off;
        if (num(from.size)) to.size *= Math.max(0, from.size);
        if (num(from.opacity)) to.opacity *= Math.max(0, from.opacity);
        if (num(from.glow)) to.glow *= Math.max(0, from.glow);
        if (num(from.density)) to.density *= Math.max(0, from.density);
        if (num(from.hue)) to.hue += from.hue;
        if (num(from.saturation)) to.saturation *= Math.max(0, from.saturation);
        if (num(from.brightness)) to.brightness *= Math.max(0, from.brightness);
        if (num(from.delay)) to.delay += from.delay;
        if (num(from.speed)) to.speed *= Math.max(0, from.speed);
        if (pair(from.offset)) { to.dx += from.offset[0]; to.dy += from.offset[1]; }
        if (num(from.rotation)) to.rot += from.rotation;
        if (pair(from.stretch) && from.stretch[0] > 0 && from.stretch[1] > 0) { to.sx *= from.stretch[0]; to.sy *= from.stretch[1]; }
        if (isMark(from.sprite) || isPicture(from.sprite)) to.sprite = from.sprite;
        if (isBlend(from.blend)) to.blend = from.blend;
        if (isColors(from.colors)) to.colors.push(from.colors);
      }
    }
  }
  if (parts) {
    for (const name of Object.keys(parts)) {
      const p = parts[name];
      if (!p) continue;
      p.size = hold(p.size, 0, 8); p.opacity = hold(p.opacity, 0, 1); p.glow = hold(p.glow, 0, 4); p.density = hold(p.density, 0, 2);
      p.saturation = hold(p.saturation, 0, 4); p.brightness = hold(p.brightness, 0, 4);
      p.delay = hold(p.delay, -10, 10); p.speed = hold(p.speed, 0.1, 10); p.sx = hold(p.sx, 0.1, 10); p.sy = hold(p.sy, 0.1, 10);
    }
  }
  if (level !== undefined) intensity *= 0.25 + 0.75 * level;
  const repeat = repeatOf(list);
  return {
    ...(reverse && { reverse }), ...(repeat && { repeat }),
    // A scale of 0 or less would turn the effect inside out or to nothing: it counts as not given, as before.
    scale: scale > 0 ? scale : 1,
    intensity: hold(intensity, 0.25, 3), speed: hold(speed, 0.1, 10), opacity: hold(opacity, 0, 1),
    glow: hold(glow, 0, 4), density: hold(density, 0, 2), particleSize: hold(particleSize, 0.1, 8), gravity: hold(gravity, -4, 4),
    wind: hold(wind, -200, 200), spin: hold(spin, -60, 60),
    volume: hold(volume, 0, 4), pitch: hold(pitch, 0.25, 4), shake: hold(shake, 0, 4), zoom: hold(zoom, 0, 4), hitstop: hold(hitstop, 0, 4),
    light: hold(light, 0, 4), flash: hold(flash, 0, 1), flashMax: hold(flashMax, 0, 1), hue, saturation: hold(saturation, 0, 4), brightness: hold(brightness, 0, 4), order,
    mirror, reduced, stretch: stretch && (stretch[0] !== 1 || stretch[1] !== 1) ? stretch : null,
    delay, sounds, colors: colors ?? [], shapes, pictures, lift, jitter, backdrop, theme, edge, outline, pixel, fps, chunk, solid, font,
    blend, floor, clip, parts, params, ...(depthLayout === false ? { depthLayout } : {}),
  };
}

function isColors(c: unknown): c is Colors {
  return typeof c === 'string' || typeof c === 'number' || Array.isArray(c) || (typeof c === 'object' && c !== null);
}

/** A clip that names a usable region: a box with a size, or a circle with a radius. */
function isClip(c: unknown): c is Clip {
  if (typeof c !== 'object' || c === null) return false;
  const k = c as Clip;
  const box = Array.isArray(k.box) && k.box.length >= 4 && k.box.every(num) && (k.box[2] ?? 0) > 0 && (k.box[3] ?? 0) > 0;
  const circle = Array.isArray(k.circle) && k.circle.length >= 3 && k.circle.every(num) && (k.circle[2] ?? 0) > 0;
  return box || circle;
}

/** Enough of a theme to draw with: a game may pass one it wrote, so the fields the core reads are checked. */
function isTheme(t: unknown): t is Theme {
  if (typeof t !== 'object' || t === null) return false;
  const th = t as Partial<Theme>;
  return typeof th.roles === 'object' && th.roles !== null && typeof th.sprites === 'object' && th.sprites !== null &&
    num(th.edge) && num(th.outline) && num(th.glow) && num(th.fps) && num(th.pixel) && num(th.chunk) &&
    typeof th.sound === 'object' && th.sound !== null && typeof th.font === 'object' && th.font !== null;
}

/**
 * A colour to channels in 0..1, or null when it is not one. Read: '#rgb', '#rrggbb' (the # may be left out),
 * 'rgb(255, 45, 149)', and a whole number from 0 to 0xffffff, the way game engines write colours.
 */
export function parseColor(value: unknown): Rgb | null {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffff) return null;
    return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (m && m[1]) {
    const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
    const n = Number.parseInt(h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const f = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i.exec(text);
  if (f) {
    const r = Number(f[1]); const g = Number(f[2]); const b = Number(f[3]);
    if (r <= 255 && g <= 255 && b <= 255) return [r / 255, g / 255, b / 255];
  }
  return null;
}

function toHsl(c: Rgb): [number, number, number] {
  const max = Math.max(c[0], c[1], c[2]);
  const min = Math.min(c[0], c[1], c[2]);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
  return [h / 6, Math.min(1, s), l];
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const k = (n: number): number => (n + ((h % 1) + 1) * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)];
}

const toward = (c: Rgb, target: number, t: number): Rgb => [c[0] + (target - c[0]) * t, c[1] + (target - c[1]) * t, c[2] + (target - c[2]) * t];

/** The second colour worked out from the main one: a neighbouring hue, a little deeper or lighter. */
function companion(main: Rgb, turn: number, lighten: number): Rgb {
  const [h, s, l] = toHsl(main);
  // A grey has no hue to turn: its companion is a lighter or darker grey.
  return fromHsl(h + turn, s, hold(l + lighten, 0.08, 0.94));
}

/** The roles an effect paints with. `dark`, `light` and `ink` are the theme's smoke, paper and outline: left alone. */
const MAIN_ROLES: readonly Role[] = ['primary', 'good', 'bad', 'gold'];
/** What a list of colours is laid on when nothing says which roles are painted. */
const LIST_SLOTS: readonly Role[] = ['primary', 'secondary', 'accent', 'core'];

/**
 * The roles a list of colours is laid on, from the roles that are painted: the main colour first when a main role is
 * painted, then secondary, accent and core, each only when painted. Undefined (the usual order) when it cannot be
 * told: nothing recolourable is painted, or `painted` is null because a paint is code.
 */
export function slotsOf(painted: ReadonlySet<Role> | null): readonly Role[] | undefined {
  if (!painted) return undefined;
  const slots: Role[] = MAIN_ROLES.some((r) => painted.has(r)) ? ['primary'] : [];
  for (const r of ['secondary', 'accent', 'core'] as const) if (painted.has(r)) slots.push(r);
  return slots.length > 0 ? slots : undefined;
}

/** An exact colour over life: stops sorted by `at` (0 the start of a particle's or a layer's life, 1 its end). */
export type Ramp = readonly { at: number; rgb: Rgb }[];

/** Colour stops ([{ at, color }, ...]) as a ramp, or null when `colors` is not a list of stops. */
export function rampOf(colors: unknown): Ramp | null {
  if (!Array.isArray(colors) || colors.length === 0) return null;
  const out: { at: number; rgb: Rgb }[] = [];
  for (const stop of colors as readonly unknown[]) {
    if (typeof stop !== 'object' || stop === null || !('color' in stop)) return null;
    const s = stop as { at?: unknown; color?: unknown };
    const rgb = parseColor(s.color);
    if (rgb && num(s.at)) out.push({ at: hold(s.at, 0, 1), rgb });
  }
  return out.length > 0 ? out.sort((a, b) => a.at - b.at) : null;
}

/** The colour of a ramp at `u`, written to `out`. */
export function rampAt(ramp: Ramp, u: number, out: [number, number, number]): void {
  const first = ramp[0];
  const last = ramp[ramp.length - 1];
  if (!first || !last) return;
  if (u <= first.at) { out[0] = first.rgb[0]; out[1] = first.rgb[1]; out[2] = first.rgb[2]; return; }
  if (u >= last.at) { out[0] = last.rgb[0]; out[1] = last.rgb[1]; out[2] = last.rgb[2]; return; }
  let i = 1;
  while (i < ramp.length - 1 && (ramp[i]?.at ?? 1) < u) i += 1;
  const a = ramp[i - 1] ?? first;
  const b = ramp[i] ?? last;
  const t = b.at > a.at ? (u - a.at) / (b.at - a.at) : 0;
  out[0] = a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t; out[1] = a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t; out[2] = a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t;
}

const rampRgb = (ramp: Ramp, u: number): Rgb => { const out: [number, number, number] = [0, 0, 0]; rampAt(ramp, u, out); return out; };

// ---------------------------------------------------------------- colour over a light backdrop
// Colours are measured and deepened as lightness, chroma and hue in OKLab: equal steps there look equal, and a colour
// made deeper keeps the hue it looks to have. One rule (lightOf) gives a colour's light-backdrop version, for the
// colours a game gives (recolour) and for the styles and elements core/mix.ts makes.

/** Lightness 0..1, chroma 0..~0.37, hue in degrees. */
export type Lch = readonly [number, number, number];

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toScreen = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

export function lchOf(c: Rgb): Lch {
  const r = toLinear(c[0]); const g = toLinear(c[1]); const b = toLinear(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const h = (Math.atan2(B, A) * 180) / Math.PI;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), h < 0 ? h + 360 : h];
}

/** Linear-light channels; they fall outside 0..1 where the screen cannot show the colour. */
function linearOf(L: number, C: number, h: number): [number, number, number] {
  const A = C * Math.cos((h * Math.PI) / 180);
  const B = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const shown = (c: readonly number[]): boolean => c.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** The most chroma a hue can have at a lightness and still be shown on screen. */
export function maxChroma(L: number, h: number): number {
  let lo = 0;
  let hi = 0.4;
  for (let i = 0; i < 14; i += 1) {
    const mid = (lo + hi) / 2;
    if (shown(linearOf(L, mid, h))) lo = mid; else hi = mid;
  }
  return lo;
}

/** A colour from lightness, chroma and hue, its chroma cut back to what the screen can show. */
export function rgbOf(c: Lch): Rgb {
  const L = hold(c[0], 0, 1);
  let C = Math.max(0, c[1]);
  if (!shown(linearOf(L, C, c[2]))) C = maxChroma(L, c[2]);
  const lin = linearOf(L, C, c[2]);
  return [toScreen(hold(lin[0], 0, 1)), toScreen(hold(lin[1], 0, 1)), toScreen(hold(lin[2], 0, 1))];
}

// What effects are drawn over: the standard dark and light backgrounds.
const NIGHT: Rgb = [17 / 255, 19 / 255, 27 / 255];
const PAPER: Rgb = [233 / 255, 236 / 255, 239 / 255];
const luminance = (c: Rgb): number => 0.2126 * toLinear(c[0]) + 0.7152 * toLinear(c[1]) + 0.0722 * toLinear(c[2]);
const contrast = (a: Rgb, b: Rgb): number => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
/** The largest channel difference in 0..255: counted as visible when it is over 24. */
const gap = (a: Rgb, b: Rgb): number => Math.max(...a.map((v, i) => Math.abs(Math.round(v * 255) - Math.round((b[i] ?? 0) * 255))));

/** The colour made lighter (over the dark) or darker (over paper), hue kept, until it stands out by `need` and is seen. */
export function standOut(c: Lch, over: 'dark' | 'light', need: number): Lch {
  const bg = over === 'dark' ? NIGHT : PAPER;
  let L = c[0];
  for (let i = 0; i < 100; i += 1) {
    const rgb = rgbOf([L, c[1], c[2]]);
    if (contrast(rgb, bg) >= need && gap(rgb, bg) >= 32) break;
    L = hold(L + (over === 'dark' ? 0.01 : -0.01), 0, 1);
  }
  return [L, c[1], c[2]];
}

/** Roles redrawn for a light backdrop: the most lightness each may keep, and the contrast it must have over paper. */
const ON_LIGHT: Partial<Record<Role, readonly [number, number]>> = {
  core: [0.48, 4], primary: [0.66, 2.3], secondary: [0.56, 2.8], accent: [0.64, 2.3], light: [0.62, 2.2],
  good: [0.62, 2.4], bad: [0.6, 2.6], gold: [0.72, 1.9],
};
export const LIGHT_ROLES = Object.keys(ON_LIGHT) as Role[];
/**
 * How much a colour must stand out from a light backdrop to be kept as given (contrast ratio): what the rule below
 * gives the least, a yellow's (a deep yellow is olive, so a yellow stops at this), so its own colours always pass.
 */
const READS = 1.9;
/**
 * How a theme draws, for what reads over a light backdrop: `soft` edges and glow fade into it; `flat` hard-edged
 * colour (an edge of 0.2 or less) carries a clear colour however light; `inked` adds an ink outline (0.08 or wider)
 * round every mark, which carries any colour but a near-white. The built-in themes' own light colours agree: neon
 * deepens every role, pixel only its near-whites and its pale gold, toon only its near-whites.
 */
export type Drawn = 'soft' | 'flat' | 'inked';
export const drawnOf = (look: { edge: number; outline: number }): Drawn => (look.outline >= 0.08 ? 'inked' : look.edge <= 0.2 ? 'flat' : 'soft');
/** How far a colour is from the light backdrop in OKLab, where 0.1 is a clear step. */
function apart(c: Rgb): number {
  const a = lchOf(c);
  const b = lchOf(PAPER);
  const x = (k: Lch, f: (r: number) => number): number => k[1] * f((k[2] * Math.PI) / 180);
  return Math.hypot(a[0] - b[0], x(a, Math.cos) - x(b, Math.cos), x(a, Math.sin) - x(b, Math.sin));
}
/** Whether a colour reads over a light backdrop as it is, drawn as `drawn` says: it stands out by READS, or it is far enough from the backdrop for a flat or inked mark. */
export const readsOnLight = (c: Rgb, drawn: Drawn = 'soft'): boolean =>
  (contrast(c, PAPER) >= READS && gap(c, PAPER) >= 32) || (drawn !== 'soft' && apart(c) >= (drawn === 'inked' ? 0.07 : 0.16));

/** Hues that turn olive when made dark (ambers, yellows, limes), and the wider band that turns brown or olive (from orange). */
export const olive = (h: number): boolean => { const d = ((h % 360) + 360) % 360; return d > 62 && d < 135; };
export const browns = (h: number): boolean => { const d = ((h % 360) + 360) % 360; return d > 38 && d < 135; };

/** Chroma under which a colour is a white, a grey or a black: it has no hue, whatever angle the arithmetic leaves it. */
const GREY = 0.012;

/**
 * A colour made deep and vivid enough to read over paper, no lighter than `most`. A yellow cannot be deep without
 * turning olive: it turns amber and stays lighter. A grey stays a grey; a near-white keeps its tint, moderately vivid.
 */
function deepen(c: Lch, most: number, need: number): Lch {
  if (c[1] < GREY) return standOut([Math.min(c[0], most), c[1], c[2]], 'light', need);
  const yellow = olive(c[2]);
  const h = !yellow ? c[2] : c[2] < 105 ? c[2] - 0.6 * (c[2] - 70) : c[2] + 0.7 * (148 - c[2]);
  const L = Math.min(c[0], yellow && h < 105 ? Math.max(most, 0.72) : most);
  return standOut([L, Math.max(c[1], 0.85 * Math.min(1, c[1] / 0.03) * maxChroma(L, h)), h], 'light', yellow && h < 105 ? Math.min(need, 1.9) : need);
}

/**
 * The light-backdrop version of a role's colour, as the themes' own `onLight` colours are drawn: as ink on paper, deep
 * and vivid, each role no lighter than its share, a yellow turned amber rather than olive, and the hot core the darkest
 * (deeper than the main colour, `main`). A near-white core or highlight carries little hue: it takes the main colour's,
 * deepened; a yellow, amber or orange main gives a red-orange core (as fire has), a lime a green one, as effects blend
 * the core into the main colour. In a theme drawn `flat` or `inked` (drawnOf) the colours themselves carry the shapes,
 * as pixel's and toon's own light colours show: there a core only needs to read (READS), so it stays a colour, not a
 * dark brown. A white or grey main colour has no hue to lend: its core and highlight stay greys.
 */
export function lightOf(role: Role, c: Lch, main: Lch | null, drawn: Drawn = 'soft'): Lch {
  const hued = main && main[1] >= GREY ? main : null;
  const deepHue: Lch | null = !hued ? null : !browns(hued[2]) ? hued : [hued[0], Math.max(hued[1], 0.12), (((hued[2] % 360) + 360) % 360) < 105 ? 36 : 150];
  const pale = (role === 'core' || role === 'light') && c[1] < 0.07 && deepHue && deepHue[1] > c[1];
  const [most, need] = role === 'core' && drawn !== 'soft' ? [0.72, READS] : ON_LIGHT[role] ?? [0.6, 2.4];
  return deepen(pale ? [c[0], deepHue[1], deepHue[2]] : c, role === 'core' && main ? Math.min(most, main[0] - 0.08) : most, need);
}

/** A colour a game gave, over a light backdrop: as given when it reads there, else its light-backdrop version. */
const onPaper = (role: Role, c: Rgb, main: Rgb, drawn: Drawn): Rgb => (readsOnLight(c, drawn) ? c : rgbOf(lightOf(role, lchOf(c), lchOf(main), drawn)));

/** Colour stops over a light backdrop: each as given when it reads, else deepened (the first, the hot start, the most). */
export function rampOnLight(ramp: Ramp, drawn: Drawn = 'soft'): Ramp {
  const main = rampRgb(ramp, 0.5);
  return ramp.map((s, i) => ({ at: s.at, rgb: onPaper(i === 0 ? 'core' : 'primary', s.rgb, main, drawn) }));
}

/**
 * A colour table with `colors` applied. One colour or a list recolours the whole effect: the main colour takes the
 * place of whichever main role the effect paints with (primary, good, bad, gold), the second and highlight colours
 * are worked out when not given, and the hot core is the main colour pulled most of the way to white. A list of
 * stops gives the roles the gradient's own colours (its start is the hot core, its middle the main colour, its end
 * the second colour), so shapes and anything else painted by role follow it too. An object sets exactly the roles
 * it names, exactly. `onLight`: the effect is drawn over a light background, where a pale colour would vanish: each
 * colour of one colour, a list or stops that does not read there is drawn as its light-backdrop version (lightOf), so
 * the hot core worked out from a colour is that colour made deep, as the themes' own light-background colours are.
 * `drawn`: how the theme draws (drawnOf): over flat or inked marks a clear colour reads however light (readsOnLight).
 * `slots`: the roles the effect (or the layer) really paints, in the order a list is laid on them (slotsOf), so no
 * colour of a list lands on a role nothing draws. Left out: the main colour, then secondary, accent and core.
 */
export function recolour(rgb: Readonly<Record<Role, Rgb>>, colors: Colors, onLight = false, slots: readonly Role[] = LIST_SLOTS, drawn: Drawn = 'soft'): Record<Role, Rgb> {
  const out = { ...rgb };
  const given = rampOf(colors);
  const ramp = given && onLight ? rampOnLight(given, drawn) : given;
  if (ramp) {
    const main = rampRgb(ramp, 0.5);
    for (const role of MAIN_ROLES) out[role] = main;
    out.core = rampRgb(ramp, 0);
    out.accent = rampRgb(ramp, 0.25);
    out.secondary = rampRgb(ramp, 1);
    return out;
  }
  if (typeof colors === 'string' || typeof colors === 'number' || Array.isArray(colors)) {
    const list: readonly unknown[] = Array.isArray(colors) ? colors : [colors];
    const main = parseColor(list[0]);
    if (!main) return out;
    for (const role of MAIN_ROLES) out[role] = main;
    out.secondary = companion(main, -30 / 360, -0.08);
    out.accent = companion(main, 30 / 360, 0.1);
    out.core = toward(main, 1, 0.78);
    // The list's colours in turn, each on the next role that is painted; the main roles already have the first.
    const listed = new Set<Role>();
    slots.forEach((role, i) => {
      const c = MAIN_ROLES.includes(role) ? null : parseColor(list[i]);
      if (c) { out[role] = c; listed.add(role); }
    });
    if (onLight) {
      // The main roles share one colour (effects tell a whole recolour by it), so it is worked out once, as the main.
      const deep = onPaper('primary', main, main, drawn);
      for (const role of MAIN_ROLES) out[role] = deep;
      // A white or a grey has no colour to work the others out from: the faint tints worked out for it over the dark
      // would be deepened into colours nobody asked for, so over paper they are greys too. A listed colour is kept.
      const grey = lchOf(main)[1] < GREY;
      for (const role of ['secondary', 'accent', 'core'] as const) {
        const c = grey && !listed.has(role) ? rgbOf([lchOf(out[role])[0], 0, 0]) : out[role];
        out[role] = onPaper(role, c, main, drawn);
      }
    }
    return out;
  }
  const named = colors as Partial<Record<Role, unknown>>;
  for (const role of Object.keys(named) as Role[]) {
    if (!Object.hasOwn(rgb, role)) continue;
    const c = parseColor(named[role]);
    if (c) out[role] = c;
  }
  return out;
}

/** One colour turned round the colour wheel, made more or less vivid, lighter or darker. */
function tone(c: Rgb, hue: number, saturation: number, brightness: number): Rgb {
  const [h, s, l] = toHsl(c);
  return fromHsl(h + hue / 360, hold(s * saturation, 0, 1), hold(l * brightness, 0, 1));
}

/** Every colour but the outline ink, toned. */
function toned(rgb: Readonly<Record<Role, Rgb>>, hue: number, saturation: number, brightness: number): Record<Role, Rgb> {
  const out = { ...rgb };
  for (const role of Object.keys(rgb) as Role[]) if (role !== 'ink') out[role] = tone(rgb[role], hue, saturation, brightness);
  return out;
}

/** Material shading must not undo an exact role or turn a dimmed layer back on. Keep this information
 * with the resolved palette, without adding anything to a game's Look or changing ordinary paints. */
interface PaletteStyle { exact: ReadonlySet<Role>; brightness: number }
const paletteStyles = new WeakMap<Look['rgb'], PaletteStyle>();
export const paletteStyle = (look: Look): PaletteStyle | undefined => paletteStyles.get(look.rgb);

/**
 * The colours and the colour over life after a list of recolours (outermost first) and a tone. A whole recolour
 * that is not a list of stops takes the place of an earlier ramp; one that only names roles leaves it. `paper`: pale
 * colours are drawn as their light-backdrop versions (recolour); by default when the look is for a light backdrop.
 */
function painted(base: Look, list: readonly Colors[], hue: number, saturation: number, brightness: number, slots?: readonly Role[], paper = base.backdrop === 'light'): { rgb: Record<Role, Rgb>; ramp: Ramp | undefined } {
  let rgb: Record<Role, Rgb> = base.rgb;
  let ramp: Ramp | undefined = base.ramp;
  const drawn = drawnOf(base);
  const inherited = paletteStyle(base);
  let exact = inherited?.exact;
  let gain = inherited?.brightness ?? 1;
  for (const c of list) {
    const before = rgb;
    rgb = recolour(rgb, c, paper, slots, drawn);
    if (typeof c === 'object' && !Array.isArray(c)) {
      const keys = Object.keys(c) as Role[];
      exact = new Set([...(exact ?? []), ...keys.filter(key => rgb[key] !== before[key])]);
    } else if (rgb.primary !== before.primary) {
      gain = 1;
      if (exact) exact = new Set([...exact].filter(key => rgb[key] === before[key]));
    }
    const r = rampOf(c);
    if (r) ramp = paper ? rampOnLight(r, drawn) : r;
    else if ((typeof c !== 'object' || Array.isArray(c)) && rgb.primary !== before.primary) ramp = undefined;
  }
  if (hue !== 0 || saturation !== 1 || brightness !== 1) {
    rgb = toned(rgb, hue, saturation, brightness);
    if (ramp) ramp = ramp.map((s) => ({ at: s.at, rgb: tone(s.rgb, hue, saturation, brightness) }));
  }
  if (rgb !== base.rgb && (exact?.size || gain * brightness !== 1)) {
    paletteStyles.set(rgb, { exact: exact ?? new Set<Role>(), brightness: gain * brightness });
  }
  return { rgb, ramp };
}

/**
 * The theme a play draws in: the game's, or the one the style names, with the style's own edge, outline, pixel size,
 * frame rate, chunk, solid and font in place of the theme's. The same object comes back when nothing was changed.
 */
export function styledTheme(game: Theme, st: Style): Theme {
  const t = st.theme ?? game;
  if (st.edge === null && st.outline === null && st.pixel === null && st.fps === null && st.chunk === null && st.solid === null && !st.font) return t;
  return {
    ...t, edge: st.edge ?? t.edge, outline: st.outline ?? t.outline, pixel: st.pixel ?? t.pixel, fps: st.fps ?? t.fps,
    chunk: st.chunk ?? t.chunk, solid: st.solid ?? t.solid, font: st.font ? { ...t.font, ...st.font } : t.font,
  };
}

/**
 * Whether colours a game gave recolour the whole thing: one colour, a list or colour stops. Exact roles do not:
 * `{ gold: '#f00' }` sets that role and leaves the effect to paint with the roles it always paints with.
 */
export const wholeRecolour = (list: readonly Colors[] | undefined): boolean =>
  list !== undefined && list.some((c) => typeof c !== 'object' || Array.isArray(c));

/**
 * The look a play draws with: the theme's (and element's) look with the style's colours, glow, shapes, pictures,
 * blend and forces. `floor` is the style's floor already brought into the effect's own units, or null. `paper`: as
 * for painted; a whole-screen cover (a transition) can pass false, as it covers the picture, not the backdrop.
 */
export function styledLook(base: Look, st: Style, floor: { y: number; bounce: number; friction: number } | null = null, slots?: readonly Role[], paper = base.backdrop === 'light'): Look {
  const tones = st.hue !== 0 || st.saturation !== 1 || st.brightness !== 1;
  if (st.colors.length === 0 && !tones && st.glow === 1 && !st.shapes && !st.pictures && st.lift === null && st.jitter === null &&
    st.gravity === 1 && st.wind === 0 && !st.blend && !floor) return base;
  const { rgb, ramp } = painted(base, st.colors, st.hue, st.saturation, st.brightness, slots, paper);
  const look: Look = {
    // Glow is the share of a mark drawn as added light, so it tops out at 1.
    ...base, rgb, glow: Math.min(1, base.glow * st.glow),
    sprites: st.shapes ? { ...base.sprites, ...st.shapes } : base.sprites,
    lift: st.lift ?? base.lift, jitter: st.jitter ?? base.jitter, gravity: base.gravity * st.gravity, wind: base.wind + st.wind,
  };
  // Left out when not given, so a look nothing was asked of carries no extra fields.
  if (ramp) look.ramp = ramp; else delete look.ramp;
  if (wholeRecolour(st.colors)) look.recoloured = true;
  if (st.blend) look.blend = st.blend;
  if (st.pictures) look.pictures = { ...(base.pictures ?? {}), ...st.pictures };
  if (floor) look.floor = floor;
  return look;
}

/** The look one named part draws with: the play's look with the part's own colours, tone, glow, blend and mark. */
export function partLook(look: Look, part: PartMods | undefined, slots?: readonly Role[], paper = look.backdrop === 'light'): Look {
  if (!part) return look;
  const tones = part.hue !== 0 || part.saturation !== 1 || part.brightness !== 1;
  if (part.colors.length === 0 && !tones && part.glow === 1 && !part.blend && !part.sprite) return look;
  const { rgb, ramp } = painted(look, part.colors, part.hue, part.saturation, part.brightness, slots, paper);
  const out: Look = { ...look, rgb, glow: Math.min(1, look.glow * part.glow) };
  if (ramp) out.ramp = ramp; else delete out.ramp;
  if (wholeRecolour(part.colors)) out.recoloured = true;
  if (part.blend) out.blend = part.blend;
  if (part.sprite) out.mark = part.sprite;
  return out;
}
