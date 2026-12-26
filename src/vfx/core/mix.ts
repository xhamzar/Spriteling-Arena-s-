// Endless art styles and elements. Pure functions that build new themes and elements: a mix of two, one with some
// things changed, one made from a colour, and an endless family of each where a number picks the member. The same
// input always gives the same output: no state, no clock, no Math.random (seeded choices come from hash01). Every
// result is a complete Theme or Element, so it goes wherever a hand-written one goes: createVfx({ theme, element }),
// Styling.theme for one play, PlayOptions.element.
import { hash, hash01 } from './rng.ts';
import { LIGHT_ROLES, browns, lchOf, lightOf, maxChroma, olive, parseColor, rampAt, rampOf, rgbOf, standOut } from './style.ts';
import type { Lch } from './style.ts';
import { MARK_SHAPES, ROLES } from './types.ts';
import { MATTER_SLOTS } from './types.ts';
import type { EffectDef, Element, MarkShape, Rgb, Role, Styling, Theme, ThemedSprite } from './types.ts';

// ---------------------------------------------------------------- numbers

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** A number held to a range, or the fallback when it is not a finite number. */
const held = (v: unknown, lo: number, hi: number, fallback: number): number => (num(v) ? clamp(v, lo, hi) : fallback);
/** A number from lo to hi for a seeded r in 0..1. */
const span = (r: number, lo: number, hi: number): number => lo + (hi - lo) * r;
/** One item of a non-empty list for a seeded r in 0..1. */
const choose = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))] as T;
/** Seeded numbers in 0..1: the same seed, salt and slot always give the same number. */
const dice = (seed: number, salt: number) => (slot: number): number => hash01(seed, salt, slot);
const isMark = (v: unknown): v is MarkShape => typeof v === 'string' && (MARK_SHAPES as readonly string[]).includes(v);
const KINDS: readonly ThemedSprite[] = ['spark', 'mote', 'puff', 'shard', 'flare'];
const THIN: readonly MarkShape[] = ['star', 'cross', 'ring'];
/** A seed as the generators read it: any finite number, else 0. */
const seedOf = (seed: unknown): number => (num(seed) ? seed : 0);

// ---------------------------------------------------------------- colour
// Colours are mixed and turned as lightness, chroma and hue in OKLab (Lch, from core/style.ts): equal steps there look
// equal, a hue turn keeps how light a colour looks, and a mix goes round the colour wheel instead of through grey.

const hexOf = (c: Rgb): string => `#${c.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
const hexLch = (c: Lch): string => hexOf(rgbOf(c));
/** A colour as lightness, chroma and hue, or null when it does not parse. */
const readLch = (v: unknown): Lch | null => { const rgb = parseColor(v); return rgb ? lchOf(rgb) : null; };
/** A theme colour as written ('#rrggbb'), or null when it does not parse. */
function hexText(v: unknown): string | null {
  if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const rgb = parseColor(v);
  return rgb ? hexOf(rgb) : null;
}

/**
 * A colour as how vivid it is for its hue: [hue, lightness from the hue's most vivid point (-1 black, 0 there, 1 white),
 * share of the most chroma the screen shows there]. A vivid blue and a vivid yellow are alike here, though far apart in
 * lightness, so turning a colour in these terms keeps it vivid: no olive yellows, no pastel blues.
 */
type Vividness = readonly [number, number, number];
function vividness(c: Lch): Vividness {
  const top = cusp(c[2]);
  const l = c[0] >= top ? (c[0] - top) / Math.max(1e-3, 1 - top) : (c[0] - top) / Math.max(1e-3, top);
  return [c[2], clamp(l, -1, 1), clamp(c[1] / Math.max(1e-3, maxChroma(c[0], c[2])), 0, 1)];
}
function fromVividness(v: Vividness): Lch {
  const top = cusp(v[0]);
  const L = v[1] >= 0 ? top + v[1] * (1 - top) : top + v[1] * top;
  return [L, v[2] * maxChroma(L, v[0]), v[0]];
}

/** How a role's colour is mixed: the smoke and the outline ink are meant to be dark (see mixColour). */
const jobOf = (role: Role): 'body' | 'shade' | 'ink' => (role === 'ink' ? 'ink' : role === 'dark' ? 'shade' : 'body');

/** The signed turn from one hue to another, the short way round: -180..180 degrees. */
const turnOf = (from: number, to: number): number => ((((to - from) % 360) + 540) % 360) - 180;
/** A hue turned toward another by at most `most` degrees, the short way round. */
const turnToward = (h: number, to: number, most: number): number => { const d = turnOf(h, to); return h + Math.sign(d) * Math.min(Math.abs(d), most); };

/** A theme's or an element's colours. */
type Palette = { roles: Partial<Record<Role, string>>; onLight?: Partial<Record<Role, string>> };
/** The hue of a colour, or null for a grey, which has none. */
const hueOf = (v: string | undefined): number | null => { const c = readLch(v); return c && c[1] >= 0.025 ? c[2] : null; };

/**
 * How far each colour of a mix turns round the wheel. The main colour turns the short way and the others as it does,
 * plus the change in where they sit from it, so the palette turns as one and keeps its shape (fire and ice do not
 * become a green with a magenta); good, bad and gold, and a colour that changes sides, turn the short way. A colour
 * over paper turns as its colour does, plus the change in where it sits from that.
 */
function turnsOf(A: Palette, B: Palette): { dark: Partial<Record<Role, number>>; paper: Partial<Record<Role, number>> } {
  const dark: Partial<Record<Role, number>> = {};
  const paper: Partial<Record<Role, number>> = {};
  const pa = hueOf(A.roles.primary) ?? 0;
  const pb = hueOf(B.roles.primary) ?? 180;
  for (const role of ROLES) {
    const a = hueOf(A.roles[role]);
    const b = hueOf(B.roles[role]);
    if (a === null || b === null) continue;
    const moved = turnOf(turnOf(pa, a), turnOf(pb, b));
    const turn = (dark[role] = role !== 'good' && role !== 'bad' && role !== 'gold' && Math.abs(moved) < 150 ? turnOf(pa, pb) + moved : turnOf(a, b));
    const la = hueOf(lightRole(A, role));
    const lb = hueOf(lightRole(B, role));
    const shift = la === null || lb === null ? 180 : turnOf(turnOf(a, la), turnOf(b, lb));
    if (Math.abs(shift) < 150) paper[role] = turn + shift;
  }
  return { dark, paper };
}

/**
 * Two colours mixed: lightness in a straight line (a deep colour stays the deeper one), hue round the wheel (by `turn`
 * degrees when given, see turnsOf), never through grey, as vivid for the new hue as the two were for theirs. A dark
 * orange or yellow would be brown or olive: it turns toward a red or a green, the further the darker (`paper`: over a
 * light backdrop, a little darker is allowed). The smoke (`shade`) and the ink keep their hue. Two colours each seen
 * on their backdrop can mix to one that is not (a deep blue and a deep olive smoke to a dull teal): the mix is lifted,
 * or deepened, until it is; not the ink.
 */
function mixColour(a: string, b: string, t: number, mode: 'body' | 'paper' | 'shade' | 'ink', turn?: number, near?: string): string {
  let A = readLch(a) ?? [0.5, 0, 0];
  let B = readLch(b) ?? [0.5, 0, 0];
  // A grey has no hue of its own: it takes the other's.
  if (A[1] < 0.025) A = [A[0], A[1], B[2]];
  if (B[1] < 0.025) B = [B[0], B[1], A[2]];
  let h = (((A[2] + (turn ?? turnOf(A[2], B[2])) * t) % 360) + 360) % 360;
  const L = lerp(A[0], B[0], t);
  const rel = lerp(vividness(A)[2], vividness(B)[2], t);
  if ((mode === 'body' || mode === 'paper') && rel > 0.3 && browns(h)) {
    // How much darker than a clean orange or yellow it is: that share of the way to a red or a green.
    const short = clamp((cusp(h) - (mode === 'paper' ? 0.12 : 0.08) - L) / 0.18, 0, 1);
    // A colour over paper turns the way its colour over the dark did (`near`).
    const to = cleanHue(hueOf(near) ?? h);
    h = turnToward(h, to, short * Math.abs(turnOf(h, to)));
  }
  const mixed: Lch = [L, rel * maxChroma(L, h), h];
  return hexLch(mode === 'ink' ? mixed : mode === 'paper' ? standOut(mixed, 'light', 1) : standOut(mixed, 'dark', 1));
}

/** The colour with its chroma kept: where the screen cannot show it (a dark yellow, a pale blue), it moves toward the hue's most vivid lightness. */
function vivid(c: Lch): Lch {
  let L = c[0];
  const top = cusp(c[2]);
  for (let i = 0; i < 60 && maxChroma(L, c[2]) < c[1] * 0.8 && Math.abs(L - top) > 0.012; i += 1) L += Math.sign(top - L) * 0.01;
  return [L, c[1], c[2]];
}

/** How much each role must stand out from the dark backdrop when it is worked out here (contrast ratio). */
const ON_DARK: Record<Role, number> = { core: 8, primary: 3.5, secondary: 2.4, accent: 3.5, dark: 1.15, light: 8, good: 3, bad: 2.6, gold: 3.5, ink: 1 };
/** The roles a list of colours sets, in its order: main, second, highlight, hot core (as Styling.colors). */
const KEY_ROLES = ['primary', 'secondary', 'accent', 'core'] as const;

/** The nearest hue that stays clean when dark (a red or a green), and a hue for a dark colour: itself unless it browns. */
const cleanHue = (h: number): number => (Math.abs(turnOf(h, 30)) <= Math.abs(turnOf(h, 150)) ? 30 : 150);
const clean = (h: number): number => (browns(h) ? cleanHue(h) : h);

/** The lightness at which a hue can be most vivid. */
function cusp(h: number): number {
  let best = 0.6;
  let most = 0;
  for (let L = 0.3; L <= 0.985; L += 0.025) {
    const c = maxChroma(L, h);
    if (c > most) { most = c; best = L; }
  }
  return best;
}

/** A vivid colour of a hue: lightness `k` of the way from its most vivid point to `toward`, held to lo..hi, `f` of the most chroma. */
function tint(h: number, k: number, toward: number, lo: number, hi: number, f: number): Lch {
  const L = clamp(lerp(cusp(h), toward, k), lo, hi);
  return [L, maxChroma(L, h) * f, h];
}

/** The roles for a light backdrop, worked out from the roles by the core's rule (lightOf in core/style.ts). */
function onLightOf(roles: Partial<Record<Role, string>>): Partial<Record<Role, string>> {
  const out: Partial<Record<Role, string>> = {};
  const main = readLch(roles.primary);
  for (const role of LIGHT_ROLES) {
    const c = readLch(roles[role]);
    if (c) out[role] = hexLch(lightOf(role, c, main));
  }
  return out;
}

const HUE_NAMES: readonly (readonly [number, string])[] = [
  [8, 'rose'], [29, 'red'], [53, 'orange'], [78, 'amber'], [105, 'yellow'], [128, 'lime'], [145, 'green'], [162, 'mint'],
  [180, 'teal'], [200, 'cyan'], [232, 'azure'], [264, 'blue'], [290, 'violet'], [310, 'purple'], [328, 'magenta'], [348, 'pink'],
];
/** A plain word for a colour. */
function colourName(c: Lch | null): string {
  if (!c) return 'grey';
  if (c[1] < 0.035) return c[0] > 0.85 ? 'white' : c[0] > 0.5 ? 'silver' : 'grey';
  let best = 'red';
  let near = 360;
  for (const [h, name] of HUE_NAMES) {
    const d = Math.abs((((c[2] - h) % 360) + 540) % 360 - 180);
    if (d < near) { near = d; best = name; }
  }
  return best;
}
const nameOf = (hex: string | undefined): string => colourName(readLch(hex));
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** A short readable tag for a number in an id: 40, 0.25, -3. */
const tag = (n: number): string => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4))));

// ---------------------------------------------------------------- themes

/** What a theme falls back to where the one given is missing something or is not a theme at all. */
const PLAIN: Theme = {
  id: 'plain', title: 'Plain', about: 'Soft light on dark with smooth motion: the fallback when no usable style was given.',
  roles: { core: '#fff8ec', primary: '#5cc8ff', secondary: '#8a6bff', accent: '#ff6fb5', dark: '#1f2a48', light: '#f0f8ff', good: '#4fe08a', bad: '#ff5468', gold: '#ffcf4d', ink: '#0d1226' },
  onLight: { core: '#1d3f8f', primary: '#1191c9', secondary: '#5b3fe0', accent: '#c8237f', light: '#3f7fb0', good: '#11914a', bad: '#d42438', gold: '#c98a00' },
  sprites: { spark: 'streak', mote: 'glow', puff: 'smoke', shard: 'diamond', flare: 'star' },
  edge: 0.85, outline: 0, glow: 0.75, fps: 0, pixel: 0, chunk: 1, motion: { speed: 1, snap: 0.25 }, sound: { pitch: 1, bright: 0.85 },
  font: { family: '"Segoe UI", "Microsoft YaHei", system-ui, sans-serif', weight: 800, outline: 0.1 }, styles: [],
};

function copySheets(sheets: Theme['sheets']): Theme['sheets'] {
  if (!sheets || typeof sheets !== 'object') return undefined;
  const result: NonNullable<Theme['sheets']> = {};
  for (const kind of [...KINDS, ...MATTER_SLOTS]) {
    const name = sheets[kind];
    if (typeof name === 'string' && /^[a-z][a-z0-9-]*$/.test(name)) result[kind] = name;
  }
  return result;
}

/** A usable theme: each field of the one given where it is valid, the fallback's where not. A valid theme comes back equal. */
function themeOk(t: unknown): Theme {
  const x = (typeof t === 'object' && t !== null ? t : PLAIN) as Partial<Theme>;
  const text = (v: unknown, fallback: string): string => (typeof v === 'string' && v !== '' ? v : fallback);
  const roles = {} as Record<Role, string>;
  for (const role of ROLES) roles[role] = hexText(x.roles?.[role]) ?? PLAIN.roles[role];
  const out: Theme = {
    id: text(x.id, PLAIN.id), title: text(x.title, PLAIN.title), about: text(x.about, PLAIN.about), roles,
    sprites: { ...PLAIN.sprites, ...spritesOf(x.sprites) },
    edge: held(x.edge, 0, 1, PLAIN.edge), outline: held(x.outline, 0, 0.5, 0), glow: held(x.glow, 0, 1, PLAIN.glow),
    fps: held(x.fps, 0, 120, 0), pixel: held(x.pixel, 0, 16, 0), chunk: held(x.chunk, 0.25, 4, 1),
    motion: { speed: held(x.motion?.speed, 0.1, 10, 1), snap: held(x.motion?.snap, 0, 1, PLAIN.motion.snap) },
    sound: { pitch: held(x.sound?.pitch, 0.25, 4, 1), bright: held(x.sound?.bright, 0, 2, PLAIN.sound.bright) },
    font: { family: text(x.font?.family, PLAIN.font.family), weight: held(x.font?.weight, 100, 900, 800), outline: held(x.font?.outline, 0, 1, 0.1) },
    styles: Array.isArray(x.styles) ? x.styles.filter((v): v is string => typeof v === 'string') : [],
  };
  if (x.onLight && typeof x.onLight === 'object') {
    const on: Partial<Record<Role, string>> = {};
    for (const role of ROLES) { const c = hexText(x.onLight[role]); if (c) on[role] = c; }
    out.onLight = on;
  }
  if (x.sheets) out.sheets = copySheets(x.sheets);
  if (num(x.hdr)) out.hdr = clamp(x.hdr, 0, 2);
  if (x.solid !== undefined) out.solid = held(x.solid, 0, 1, 0);
  if (x.events && typeof x.events === 'object') out.events = x.events;
  return out;
}

/** The colour a role is drawn in over a light backdrop. */
const lightRole = (t: Palette, role: Role): string | undefined => t.onLight?.[role] ?? t.roles[role];

/** Effects read a style as soft on an edge over this, and as flat on any `solid` over 0: a style is one or the other. */
const SOFT = 0.2;

/** Two themes' fields that have no in-between (frame rate, pixel size): either one when one is off, else the rounded mix. */
const stepped = (a: number, b: number, t: number): number => (a === 0 || b === 0 ? (t < 0.5 ? a : b) : Math.round(lerp(a, b, t)));

/** The `solid` of a mix: that of the end as soft as the mix is there, stepping where the edge crosses SOFT; mixed between ends alike. */
function solidAt(A: Theme, B: Theme, u: number): number {
  if ((A.edge > SOFT) === (B.edge > SOFT)) return lerp(A.solid ?? 0, B.solid ?? 0, u);
  return ((A.edge > SOFT) === (lerp(A.edge, B.edge, u) > SOFT) ? A.solid : B.solid) ?? 0;
}

/** Any style between two: t 0 is `a`, 1 is `b`. Default 0.5. */
export function mixThemes(a: Theme, b: Theme, t = 0.5): Theme {
  const A = themeOk(a);
  const B = themeOk(b);
  const u = num(t) ? clamp(t, 0, 1) : 0.5;
  const pct = Math.round(u * 100);
  const id = `${A.id}~${B.id}-${pct}`;
  const title = pct <= 35 ? `${A.title}, a little ${B.title}` : pct >= 65 ? `${B.title}, a little ${A.title}` : `${A.title} and ${B.title}`;
  const about = `A style ${pct}% of the way from ${A.title} to ${B.title}.`;
  if (u === 0 || u === 1) return { ...themeOk(u === 0 ? A : B), id, title, about };
  const near = u < 0.5 ? A : B;
  const roles = {} as Record<Role, string>;
  const turns = turnsOf(A, B);
  for (const role of ROLES) roles[role] = mixColour(A.roles[role], B.roles[role], u, jobOf(role), turns.dark[role]);
  const onLight: Partial<Record<Role, string>> = {};
  for (const role of ROLES) {
    if (A.onLight?.[role] === undefined && B.onLight?.[role] === undefined) continue;
    onLight[role] = mixColour(lightRole(A, role) ?? roles[role], lightRole(B, role) ?? roles[role], u, 'paper', turns.paper[role], roles[role]);
  }
  const out: Theme = {
    id, title, about, roles, onLight, sprites: { ...near.sprites },
    edge: lerp(A.edge, B.edge, u), outline: lerp(A.outline, B.outline, u), glow: lerp(A.glow, B.glow, u),
    fps: stepped(A.fps, B.fps, u), pixel: stepped(A.pixel, B.pixel, u), chunk: lerp(A.chunk, B.chunk, u),
    solid: solidAt(A, B, u),
    motion: { speed: lerp(A.motion.speed, B.motion.speed, u), snap: lerp(A.motion.snap, B.motion.snap, u) },
    sound: { pitch: lerp(A.sound.pitch, B.sound.pitch, u), bright: lerp(A.sound.bright, B.sound.bright, u) },
    font: { ...near.font },
    styles: [...near.styles],
  };
  if (near.sheets) out.sheets = near.sheets;
  if (near.hdr !== undefined) out.hdr = near.hdr;
  if (near.events) out.events = near.events;
  return out;
}

/** A theme made from another with some things changed. */
export interface ThemeChanges {
  id?: string; title?: string; about?: string;
  /** One colour, a list of colours, or exact roles: the palette is rebuilt around them (same meanings as Styling.colors). */
  colors?: Styling['colors'];
  /** Turn the palette's hue (degrees), and scale its saturation and brightness. */
  hue?: number; saturation?: number; brightness?: number;
  edge?: number; outline?: number; glow?: number; fps?: number; pixel?: number; chunk?: number; solid?: number;
  sprites?: Partial<Theme['sprites']>;
  /** Replace all sheet choices; {} clears them. */
  sheets?: Theme['sheets']; hdr?: number;
  motion?: Partial<Theme['motion']>; sound?: Partial<Theme['sound']>; font?: Partial<Theme['font']>;
}

/**
 * The palette rebuilt around `colors`, read as Styling.colors reads them: one colour or a list sets the main, second,
 * highlight and hot core colours (the ones not given are worked out); colour stops give the core, highlight, main and
 * second colours from their start, quarter, middle and end; an object sets exactly the roles it names. Unlike a
 * recolour of one effect, good, bad and gold keep their meaning unless named, and the smoke and ink take the new hue.
 */
function recoloured(roles: Record<Role, string>, colors: unknown): { roles: Record<Role, string>; exact: Set<Role> } {
  const out = { ...roles };
  const exact = new Set<Role>();
  const ramp = rampOf(colors);
  let keys: (Lch | null)[] = [];
  if (ramp) {
    const at = (u: number): Lch => { const c: [number, number, number] = [0, 0, 0]; rampAt(ramp, u, c); return lchOf(c); };
    keys = [at(0.5), at(1), at(0.25), at(0)];
  } else if (typeof colors === 'string' || typeof colors === 'number' || Array.isArray(colors)) {
    const list: readonly unknown[] = Array.isArray(colors) ? colors : [colors];
    keys = [0, 1, 2, 3].map((i) => readLch(list[i]));
  } else if (typeof colors === 'object' && colors !== null) {
    for (const role of ROLES) {
      const c = hexText((colors as Partial<Record<Role, unknown>>)[role]);
      if (c) { out[role] = c; exact.add(role); }
    }
    return { roles: out, exact };
  }
  const main = keys[0];
  if (!main) return { roles: out, exact };
  const worked: Lch[] = [main, vivid([main[0] - 0.1, main[1], main[2] - 30]), vivid([main[0] + 0.06, main[1], main[2] + 30]), [0.965, Math.min(0.05, main[1] * 0.3), main[2]]];
  KEY_ROLES.forEach((role, i) => {
    const c = keys[i];
    out[role] = hexLch(c ?? (worked[i] as Lch));
    if (c) exact.add(role);
  });
  for (const role of ['dark', 'ink', 'light'] as const) {
    const c = readLch(out[role]);
    if (c && main[1] > 0.03) out[role] = hexLch([c[0], c[1], main[2]]);
  }
  return { roles: out, exact };
}

/** Every role turned round the colour wheel and toned. Good, bad and gold keep their hue (their meaning); the ink only turns. */
function toned(roles: Record<Role, string>, hue: number, saturation: number, brightness: number): Record<Role, string> {
  const out = { ...roles };
  for (const role of ROLES) {
    const c = readLch(roles[role]);
    if (!c) continue;
    if (role === 'ink') { if (hue !== 0) out.ink = hexLch([c[0], c[1], clean(c[2] + hue)]); continue; }
    let next: Lch = c;
    if (hue !== 0 && role !== 'good' && role !== 'bad' && role !== 'gold') {
      if (role === 'primary' || role === 'secondary' || role === 'accent') {
        // A body colour keeps how vivid it is for its hue; one that lands on a yellow is never darker than the yellow
        // is at its most vivid, which would be olive.
        const v = vividness(c);
        next = fromVividness([c[2] + hue, olive(c[2] + hue) ? Math.max(0, v[1]) : v[1], v[2]]);
      } else next = [c[0], c[1], role === 'dark' ? clean(c[2] + hue) : c[2] + hue];
    }
    out[role] = hexLch([clamp(next[0] * brightness, 0, 1), next[1] * saturation, next[2]]);
  }
  return out;
}

/** Roles worked out here, made to stand out from the dark backdrop as ON_DARK asks. */
function guarded(roles: Record<Role, string>, only: Iterable<Role>): Record<Role, string> {
  const out = { ...roles };
  for (const role of only) {
    const c = readLch(out[role]);
    if (c && role !== 'ink') out[role] = hexLch(standOut(c, 'dark', ON_DARK[role]));
  }
  return out;
}

/** A theme made from another with some things changed. */
export function makeTheme(base: Theme, changes: ThemeChanges): Theme {
  const b = themeOk(base);
  const c: ThemeChanges = typeof changes === 'object' && changes !== null ? changes : {};
  let roles = { ...b.roles };
  let exact = new Set<Role>();
  const hue = num(c.hue) ? c.hue : 0;
  const saturation = held(c.saturation, 0, 4, 1);
  const brightness = held(c.brightness, 0, 4, 1);
  const recolours = c.colors !== undefined;
  if (recolours) ({ roles, exact } = recoloured(roles, c.colors));
  const tones = hue !== 0 || saturation !== 1 || brightness !== 1;
  if (tones) roles = toned(roles, hue, saturation, brightness);
  const changed = ROLES.filter((role) => roles[role] !== b.roles[role] && !(exact.has(role) && !tones));
  roles = guarded(roles, changed);
  // Over a light backdrop: the base's own colours where its roles were kept, worked out afresh where they changed.
  const derived = onLightOf(roles);
  const onLight: Partial<Record<Role, string>> = { ...(b.onLight ?? {}) };
  for (const role of ROLES) if (roles[role] !== b.roles[role]) { if (derived[role]) onLight[role] = derived[role]; else delete onLight[role]; }
  const sprites = { ...b.sprites, ...(spritesOf(c.sprites) ?? {}) };
  const fam = typeof c.font?.family === 'string' && c.font.family !== '' ? c.font.family : b.font.family;
  const colourChange = recolours || hue !== 0;
  const word = nameOf(roles.primary);
  // The id names what was changed: the same changes, the same id.
  let h = 0;
  for (const ch of JSON.stringify([c.colors, c.hue, c.saturation, c.brightness, c.edge, c.outline, c.glow, c.fps, c.pixel, c.chunk, c.solid, c.sprites, c.motion, c.sound, c.font, ...(c.sheets !== undefined || c.hdr !== undefined ? [c.sheets, c.hdr] : [])]) ?? '') h = hash(h, ch.charCodeAt(0));
  const out: Theme = {
    id: typeof c.id === 'string' && c.id !== '' ? c.id : `${b.id}-${colourChange ? word : 'made'}-${(h & 0xffff).toString(16).padStart(4, '0')}`,
    title: typeof c.title === 'string' && c.title !== '' ? c.title : colourChange ? `${b.title} in ${word}` : `${b.title}, changed`,
    about: typeof c.about === 'string' && c.about !== '' ? c.about : `${b.title} with ${colourChange ? `a ${word} palette` : 'its settings changed'}. ${b.about}`,
    roles, onLight, sprites,
    edge: held(c.edge, 0, 1, b.edge), outline: held(c.outline, 0, 0.5, b.outline), glow: held(c.glow, 0, 1, b.glow),
    fps: held(c.fps, 0, 120, b.fps), pixel: held(c.pixel, 0, 16, b.pixel), chunk: held(c.chunk, 0.25, 4, b.chunk),
    solid: held(c.solid, 0, 1, b.solid ?? 0),
    motion: { speed: held(c.motion?.speed, 0.1, 10, b.motion.speed), snap: held(c.motion?.snap, 0, 1, b.motion.snap) },
    sound: { pitch: held(c.sound?.pitch, 0.25, 4, b.sound.pitch), bright: held(c.sound?.bright, 0, 2, b.sound.bright) },
    font: { family: fam, weight: held(c.font?.weight, 100, 900, b.font.weight), outline: held(c.font?.outline, 0, 1, b.font.outline) },
    styles: [...b.styles],
  };
  if (c.sheets ?? b.sheets) out.sheets = copySheets(c.sheets ?? b.sheets);
  if (num(c.hdr) || b.hdr !== undefined) out.hdr = held(c.hdr, 0, 2, b.hdr ?? 0);
  if (b.events) out.events = b.events;
  return out;
}

/** A kind of art style the endless family draws from: ranges that work together, seen to read in contact sheets. */
interface Family {
  name: string; share: number; word: string; noun: string; about: string;
  edge: readonly [number, number]; outline: readonly [number, number]; glow: readonly [number, number];
  fps: readonly number[]; pixel: readonly number[]; chunk: readonly [number, number]; solid: readonly [number, number];
  snap: readonly [number, number]; bright: readonly [number, number]; weight: number;
  sprites: Readonly<Record<ThemedSprite, readonly MarkShape[]>>;
}

const FAMILIES: readonly Family[] = [
  {
    name: 'soft', share: 0.24, word: 'Soft', noun: 'glow', about: 'soft edges and strong glow', snap: [0.1, 0.35], bright: [0.6, 0.95], weight: 800,
    edge: [0.65, 1], outline: [0, 0], glow: [0.55, 0.9], fps: [0, 0, 0, 0, 24, 30], pixel: [0], chunk: [0.9, 1.25], solid: [0, 0],
    sprites: { spark: ['streak', 'streak', 'star', 'diamond'], mote: ['glow', 'glow', 'disc', 'star'], puff: ['smoke', 'glow'], shard: ['diamond', 'streak', 'triangle'], flare: ['star', 'glow', 'cross'] },
  },
  {
    name: 'sharp', share: 0.12, word: 'Sharp', noun: 'light', about: 'crisp edges and bright light', snap: [0.2, 0.5], bright: [0.8, 1.1], weight: 800,
    edge: [0.25, 0.45], outline: [0, 0], glow: [0.5, 0.85], fps: [0, 0, 0, 20], pixel: [0], chunk: [1, 1.35], solid: [0, 0],
    sprites: { spark: ['streak', 'diamond', 'triangle'], mote: ['disc', 'diamond', 'ring'], puff: ['smoke', 'disc'], shard: ['diamond', 'triangle'], flare: ['star', 'cross', 'diamond'] },
  },
  {
    name: 'ink', share: 0.22, word: 'Inked', noun: 'cartoon', about: 'flat colour with an ink outline', snap: [0.6, 0.9], bright: [0.9, 1.15], weight: 900,
    edge: [0, 0.06], outline: [0.09, 0.18], glow: [0, 0.2], fps: [0, 10, 12, 12, 15, 15], pixel: [0], chunk: [1.4, 2], solid: [0.55, 0.85],
    sprites: { spark: ['triangle', 'diamond', 'drop', 'streak'], mote: ['disc', 'disc', 'petal', 'diamond'], puff: ['smoke', 'disc'], shard: ['triangle', 'diamond'], flare: ['star', 'cross'] },
  },
  {
    name: 'flat', share: 0.13, word: 'Flat', noun: 'paper', about: 'flat colour with hard edges and no outline', snap: [0.4, 0.8], bright: [0.8, 1.1], weight: 800,
    edge: [0, 0.12], outline: [0, 0], glow: [0.05, 0.3], fps: [0, 0, 8, 12, 15], pixel: [0], chunk: [1.2, 1.7], solid: [0.5, 0.85],
    sprites: { spark: ['triangle', 'diamond', 'streak', 'drop'], mote: ['disc', 'petal', 'diamond', 'square'], puff: ['disc', 'smoke'], shard: ['triangle', 'diamond', 'square'], flare: ['star', 'cross', 'diamond'] },
  },
  {
    name: 'paint', share: 0.11, word: 'Painted', noun: 'storybook', about: 'soft edges with a thin outline', snap: [0.3, 0.7], bright: [0.7, 1], weight: 800,
    edge: [0.25, 0.5], outline: [0.05, 0.12], glow: [0.15, 0.4], fps: [0, 0, 12, 15], pixel: [0], chunk: [1.1, 1.5], solid: [0, 0],
    sprites: { spark: ['streak', 'drop', 'petal', 'triangle'], mote: ['disc', 'petal', 'glow'], puff: ['smoke'], shard: ['triangle', 'petal', 'diamond'], flare: ['star', 'cross'] },
  },
  {
    name: 'pixel', share: 0.18, word: 'Chunky', noun: 'pixels', about: 'snapped pixels and dithered fades', snap: [0.4, 0.7], bright: [1.05, 1.3], weight: 900,
    edge: [0, 0], outline: [0, 0], glow: [0.05, 0.3], fps: [0, 8, 10, 12, 12, 15], pixel: [2, 3, 3, 4], chunk: [1.3, 2], solid: [0.75, 0.95],
    sprites: { spark: ['square', 'square', 'cross', 'diamond'], mote: ['square', 'disc', 'diamond'], puff: ['disc', 'square'], shard: ['square', 'triangle', 'diamond'], flare: ['cross', 'star', 'square'] },
  },
];

/**
 * Ways to place the second and highlight colours round the wheel from the main one: degrees, as ranges, the highlight
 * on the other side when `flip`. The second stays a neighbour, as in every built-in palette: effects blend the main
 * colour into it, and a blend of two far hues is a grey. The highlight is free to contrast.
 */
const SCHEMES: readonly { second: readonly [number, number]; accent: readonly [number, number]; flip: boolean }[] = [
  { second: [25, 45], accent: [25, 50], flip: true },
  { second: [25, 45], accent: [25, 50], flip: true },
  { second: [15, 35], accent: [165, 195], flip: false },
  { second: [30, 50], accent: [110, 130], flip: true },
  { second: [30, 50], accent: [145, 165], flip: true },
  { second: [4, 12], accent: [6, 16], flip: true },
];

/**
 * A fresh palette for the dark backdrop: a main hue anywhere, its companions placed by a scheme, each role kept to its
 * job (the second the deep one, never on a hue that goes olive when dark). Only a style with little glow may get a pale
 * `soft` palette: pale colours added up as light turn white.
 */
function freshRoles(r: (slot: number) => number, glow: number): Record<Role, string> {
  const h = r(20) * 360;
  const scheme = choose(SCHEMES, r(21));
  const side = r(22) < 0.5 ? -1 : 1;
  // The second colour never on a hue that goes brown when dark: the other side of the main colour, else a clean hue.
  const off = span(r(23), scheme.second[0], scheme.second[1]);
  let hs = browns(h + side * off) && !browns(h - side * off) ? h - side * off : h + side * off;
  if (browns(hs)) hs = cleanHue(h);
  const ha = h + (scheme.flip ? -side : side) * span(r(24), scheme.accent[0], scheme.accent[1]);
  const mood = r(25);
  const soft = mood < 0.15 && glow < 0.5;
  const deep = mood > 0.85;
  const f = soft ? span(r(28), 0.5, 0.68) : span(r(28), 0.82, 1);
  const primary = tint(h, span(r(26), 0.15, 0.55), soft ? 0.9 : deep ? 0.62 : 0.82, 0.64, 0.9, f);
  // Warm hues go brown when dark: the deep colour stays close to where its hue is most vivid.
  const secondary = tint(hs, span(r(27), 0.2, 0.6), 0.6, Math.max(0.5, cusp(hs) - 0.1), 0.85, f);
  const accent = tint(ha, span(r(30), 0.25, 0.7), soft ? 0.93 : 0.86, 0.66, 0.93, f * span(r(31), 0.85, 1));
  // Smoke mostly of the deep colour's hue (as fire's), sometimes of the main colour's opposite, sometimes grey.
  const way = r(33);
  const shade = way < 0.6 || browns(h + 180) ? hs : h + 180;
  const quiet = way > 0.85 ? 0.012 : span(r(36), 0.03, 0.08);
  return {
    core: hexLch([span(r(32), 0.955, 0.985), span(r(34), 0.015, 0.05), r(35) < 0.7 ? h : ha]),
    primary: hexLch(primary), secondary: hexLch(secondary), accent: hexLch(accent),
    dark: hexLch([span(r(37), 0.31, 0.4), quiet, shade]),
    light: hexLch([span(r(38), 0.955, 0.99), span(r(39), 0.005, 0.025), h]),
    good: hexLch(tint(span(r(40), 140, 158), span(r(41), 0.1, 0.4), 0.78, 0.74, 0.88, span(r(42), 0.8, 0.95))),
    bad: hexLch(tint(span(r(43), 18, 32), span(r(44), 0.1, 0.5), 0.7, 0.6, 0.7, span(r(45), 0.85, 1))),
    gold: hexLch(tint(span(r(46), 80, 95), span(r(47), 0.1, 0.5), 0.84, 0.82, 0.9, span(r(48), 0.85, 1))),
    ink: hexLch([span(r(49), 0.17, 0.25), span(r(50), 0.02, 0.05), hs]),
  };
}

/**
 * A palette held to what effects ask of it: the second colour, which smoke and covers are tinted toward, never on a hue
 * that goes brown when dark; the ink of its hue, so a tint between them stays clean; the smoke never brown or olive.
 */
function settled(roles: Record<Role, string>): Record<Role, string> {
  const out = { ...roles };
  const s = readLch(out.secondary);
  let deep = s;
  if (s && s[1] > 0.04 && browns(s[2])) {
    const vs = vividness(s);
    deep = fromVividness([cleanHue(readLch(out.primary)?.[2] ?? s[2]), vs[1], vs[2]]);
    out.secondary = hexLch(deep);
  }
  const ink = readLch(out.ink);
  if (deep && ink && deep[1] > 0.04) out.ink = hexLch([ink[0], ink[1], deep[2]]);
  const dark = readLch(out.dark);
  if (dark && dark[1] > 0.02 && browns(dark[2])) out.dark = hexLch([dark[0], dark[1], deep && deep[1] > 0.04 ? deep[2] : cleanHue(dark[2])]);
  return out;
}

/** How far a theme's way of drawing is from another's, for picking the base a generated style is closest to. */
const drawDistance = (a: Theme, b: Theme): number => Math.abs(a.edge - b.edge) + 3 * Math.abs(a.outline - b.outline) +
  Math.abs(a.glow - b.glow) + ((a.pixel > 0) !== (b.pixel > 0) ? 1 : 0) + ((a.fps > 0) !== (b.fps > 0) ? 0.3 : 0);

/** Style number `seed` of an endless family built from the themes given. Same seed, same theme. */
export function themeFrom(seed: number, bases: readonly Theme[]): Theme {
  const s = seedOf(seed);
  const list = (Array.isArray(bases) ? bases : []).filter((t) => typeof t === 'object' && t !== null).map(themeOk);
  if (list.length === 0) list.push(themeOk(PLAIN));
  const r = dice(s, 0x5e7a);
  const one = choose(list, r(1));
  const other = list.length > 1 ? choose(list.filter((t) => t !== one), r(2)) : one;
  const mixed = other === one ? one : mixThemes(one, other, r(3));
  // Most styles draw in a family of their own; some keep the way the bases draw and only take a new palette.
  let shares = 0;
  for (const f of FAMILIES) shares += f.share;
  let pick = r(4) * shares;
  const fam = FAMILIES.find((f) => (pick -= f.share) < 0) ?? (FAMILIES[0] as Family);
  const own = r(5) < 0.82;
  const t: Theme = { ...mixed };
  if (own) {
    t.edge = span(r(6), fam.edge[0], fam.edge[1]);
    t.outline = span(r(7), fam.outline[0], fam.outline[1]);
    t.glow = span(r(8), fam.glow[0], fam.glow[1]);
    t.fps = choose(fam.fps, r(9));
    t.pixel = choose(fam.pixel, r(10));
    t.chunk = span(r(11), fam.chunk[0], fam.chunk[1]);
    t.solid = span(r(12), fam.solid[0], fam.solid[1]);
    t.motion = { speed: span(r(13), 0.85, 1.2), snap: span(r(14), fam.snap[0], fam.snap[1]) };
    t.sound = { pitch: span(r(15), 0.85, 1.35), bright: span(r(16), fam.bright[0], fam.bright[1]) };
    const sprites = { ...mixed.sprites };
    const fresh = r(17) < 0.65;
    for (const [i, kind] of KINDS.entries()) {
      if (fresh) sprites[kind] = choose(fam.sprites[kind], r(50 + i));
      // A soft glow mark ignores the edge: in a hard-edged style it would read as another style's particle. A thin mark
      // (a star, a cross, a ring) under an ink outline is all outline when small: an inked style keeps them for flares.
      if (t.edge < 0.2 && sprites[kind] === 'glow') sprites[kind] = 'disc';
      if (t.outline > 0.05 && kind !== 'flare' && THIN.includes(sprites[kind])) sprites[kind] = kind === 'mote' ? 'disc' : 'triangle';
    }
    t.sprites = sprites;
  }
  // Art pixels with soft edges read as a blur: a pixel style is hard-edged. And effects tell a soft style from a flat
  // one as the built-in themes do (edge over 0.2 is soft, solid over 0 is flat): a style is one or the other.
  if (t.pixel > 0) t.edge = Math.min(t.edge, 0.1);
  t.solid = t.edge > SOFT ? 0 : Math.max(t.solid ?? 0, t.pixel > 0 ? 0.6 : 0.5);
  // The palette: mostly a fresh one; sometimes a base's own palette turned round the wheel.
  let roles: Record<Role, string>;
  if (r(18) < 0.75) roles = freshRoles(r, t.glow);
  else roles = makeTheme(mixed, { hue: span(r(19), 30, 330), saturation: span(r(60), 0.9, 1.3) }).roles;
  roles = settled(roles);
  roles = guarded(roles, ROLES);
  const nearest = [...list].sort((x, y) => drawDistance(t, x) - drawDistance(t, y))[0] ?? one;
  const fontNear = t.pixel > 0 ? (list.find((x) => x.pixel > 0) ?? nearest) : nearest;
  const word = own ? fam.word : 'Mixed';
  const noun = own ? fam.noun : 'style';
  const names = [nameOf(roles.primary), nameOf(roles.secondary), nameOf(roles.accent)].filter((n, i, all) => all.indexOf(n) === i);
  const out: Theme = {
    id: `style-${tag(s)}`,
    title: `${word} ${nameOf(roles.primary)} ${noun}`,
    about: `Generated style ${tag(s)}, from ${list.map((x) => x.title).join(' and ')}: ${own ? fam.about : 'drawn as they draw'}, ` +
      `${t.fps > 0 ? `${t.fps} pictures a second` : 'smooth motion'}, in ${names.join(', ')}.`,
    roles, onLight: onLightOf(roles), sprites: t.sprites,
    edge: t.edge, outline: t.outline, glow: t.glow, fps: t.fps, pixel: t.pixel, chunk: t.chunk, solid: t.solid ?? 0,
    motion: t.motion, sound: t.sound,
    font: { ...fontNear.font, weight: own ? fam.weight : fontNear.font.weight, outline: t.outline > 0.05 ? Math.max(0.18, fontNear.font.outline) : fontNear.font.outline },
    styles: [...nearest.styles],
  };
  if (t.sheets) out.sheets = t.sheets;
  if (t.hdr !== undefined) out.hdr = t.hdr;
  if (nearest.events) out.events = nearest.events;
  return out;
}

// ---------------------------------------------------------------- elements

/** An element from one colour or a few. */
export interface ElementSpec {
  id?: string; title?: string; about?: string;
  color?: string; colors?: readonly string[];
  lift?: number; jitter?: number; pitch?: number;
  sprites?: Element['sprites'];
}

/**
 * An element from one colour or a few. `colors` is read as Styling.colors reads a list: main, second, highlight and hot
 * core; `color`, when given, is the main colour. What is not given is worked out the way fire, ice and lightning are
 * built: the second colour deeper (warm colours toward red, cool ones toward blue), the highlight lighter, a pale hot
 * core and a dark smoke of the same hue. A colour that does not parse counts as not given; with none at all the
 * element is a pale silver.
 */
export function makeElement(spec: ElementSpec): Element {
  const s: ElementSpec = typeof spec === 'object' && spec !== null ? spec : {};
  const keys = (Array.isArray(s.colors) ? s.colors : []).slice(0, 4).map(readLch);
  const own = readLch(s.color);
  if (own) keys[0] = own;
  const main = keys[0] ?? keys.find((c) => c !== null) ?? ([0.86, 0.02, 250] as Lch);
  const deep = main[2] >= 120 && main[2] < 300 ? 264 : 29;
  const bright = main[2] >= 140 && main[2] < 300 ? 200 : 100;
  const worked: Lch[] = [main, vivid([main[0] - 0.14, main[1] * 1.1, turnToward(main[2], deep, 24)]),
    vivid([main[0] + 0.08, main[1], turnToward(main[2], bright, 28)]), [0.965, Math.min(0.06, main[1] * 0.4), main[2]]];
  const roles: Partial<Record<Role, string>> = {};
  KEY_ROLES.forEach((role, i) => {
    // A colour given is kept, unless it would not be seen on the dark backdrop at all.
    const c = i === 0 ? main : keys[i];
    roles[role] = hexLch(c ? standOut(c, 'dark', 1) : standOut(worked[i] as Lch, 'dark', ON_DARK[role]));
  });
  // The smoke: the main hue, deepened. A hue that goes brown or olive when dark turns red or green instead, as fire's does.
  roles.dark = hexLch(standOut([0.33, Math.min(0.08, main[1] * 0.5), browns(main[2]) ? cleanHue(main[2]) : main[2]], 'dark', ON_DARK.dark));
  const word = colourName(main);
  const lift = held(s.lift, -4, 4, 0);
  const jitter = held(s.jitter, 0, 1, 0);
  const out: Element = {
    id: typeof s.id === 'string' && s.id !== '' ? s.id : `element-${(roles.primary ?? '#000000').slice(1)}`,
    title: typeof s.title === 'string' && s.title !== '' ? s.title : capital(word),
    about: typeof s.about === 'string' && s.about !== '' ? s.about
      : `${capital(word)} to ${nameOf(roles.secondary)}${jitter >= 0.35 ? '; everything crackles' : ''}${lift > 0.3 ? '; it drifts upward' : lift < -0.3 ? '; it sinks' : ''}.`,
    roles,
    onLight: onLightOf(roles),
    lift, jitter,
    sound: { pitch: held(s.pitch, 0.25, 4, 1) },
  };
  const sprites = spritesOf(s.sprites);
  if (sprites && Object.keys(sprites).length > 0) out.sprites = sprites;
  return out;
}

/** The valid entries of a partial sprite table, or null when it is not one. */
function spritesOf(v: unknown): Partial<Record<ThemedSprite, MarkShape>> | null {
  if (typeof v !== 'object' || v === null) return null;
  const out: Partial<Record<ThemedSprite, MarkShape>> = {};
  for (const kind of KINDS) {
    const mark: unknown = (v as Partial<Record<ThemedSprite, unknown>>)[kind];
    if (isMark(mark)) out[kind] = mark;
  }
  return out;
}

/** A usable element: each field of the one given where valid. */
function elementOk(e: unknown): Element {
  if (typeof e !== 'object' || e === null) return makeElement({});
  const x = e as Partial<Element>;
  const roles: Partial<Record<Role, string>> = {};
  const onLight: Partial<Record<Role, string>> = {};
  for (const role of ROLES) {
    const c = hexText(x.roles?.[role]); if (c) roles[role] = c;
    const l = hexText(x.onLight?.[role]); if (l) onLight[role] = l;
  }
  const out: Element = {
    id: typeof x.id === 'string' && x.id !== '' ? x.id : 'element', title: typeof x.title === 'string' && x.title !== '' ? x.title : 'Element',
    about: typeof x.about === 'string' ? x.about : '', roles, lift: held(x.lift, -4, 4, 0), jitter: held(x.jitter, 0, 1, 0),
    sound: { pitch: held(x.sound?.pitch, 0.25, 4, 1) },
  };
  if (x.onLight) out.onLight = onLight;
  const sprites = spritesOf(x.sprites);
  if (sprites) out.sprites = sprites;
  return out;
}

/** Any element between two (fire and ice at 0.5, and so on). */
export function mixElements(a: Element, b: Element, t = 0.5): Element {
  const A = elementOk(a);
  const B = elementOk(b);
  const u = num(t) ? clamp(t, 0, 1) : 0.5;
  const pct = Math.round(u * 100);
  const id = `${A.id}~${B.id}-${pct}`;
  const title = pct <= 35 ? `${A.title} touched with ${B.title}` : pct >= 65 ? `${B.title} touched with ${A.title}` : `${A.title} and ${B.title}`;
  const about = `An element ${pct}% of the way from ${A.title} to ${B.title}.`;
  if (u === 0 || u === 1) return { ...elementOk(u === 0 ? A : B), id, title, about };
  const near = u < 0.5 ? A : B;
  const roles: Partial<Record<Role, string>> = {};
  const onLight: Partial<Record<Role, string>> = {};
  const turns = turnsOf(A, B);
  for (const role of ROLES) {
    const ra = A.roles[role];
    const rb = B.roles[role];
    // A role only one of them sets has no in-between: the nearer one decides.
    if (ra && rb) roles[role] = mixColour(ra, rb, u, jobOf(role), turns.dark[role]);
    else if (near.roles[role]) roles[role] = near.roles[role];
    const la = A.onLight?.[role] ?? ra;
    const lb = B.onLight?.[role] ?? rb;
    if ((A.onLight?.[role] || B.onLight?.[role]) && la && lb) onLight[role] = mixColour(la, lb, u, 'paper', turns.paper[role], roles[role]);
    else if (near.onLight?.[role]) onLight[role] = near.onLight[role];
  }
  const out: Element = {
    id, title, about, roles, onLight, lift: lerp(A.lift, B.lift, u), jitter: lerp(A.jitter, B.jitter, u),
    sound: { pitch: lerp(A.sound.pitch, B.sound.pitch, u) },
  };
  if (near.sprites) out.sprites = { ...near.sprites };
  return out;
}

const ELEMENT_SPRITES: Readonly<Record<'spark' | 'shard' | 'mote', readonly MarkShape[]>> = {
  spark: ['diamond', 'streak', 'star', 'triangle', 'petal', 'drop', 'cross'],
  shard: ['diamond', 'triangle', 'petal', 'drop'],
  mote: ['star', 'diamond', 'petal', 'ring', 'cross'],
};

/** Element number `seed` of an endless family. Same seed, same element. */
export function elementFrom(seed: number): Element {
  const s = seedOf(seed);
  const r = dice(s, 0xe1e7);
  const ghost = r(2) < 0.1;
  // A pale element of a warm yellow or a lime looks dingy, as old paper: those take a clean hue nearby.
  const h = ghost && browns(r(1) * 360) ? cleanHue(r(1) * 360) : r(1) * 360;
  const main = tint(h, span(r(3), 0.15, 0.55), 0.82, 0.66, 0.9, ghost ? span(r(4), 0.15, 0.3) : span(r(4), 0.8, 1));
  // The highlight: mostly a lighter neighbour, sometimes a contrasting edge as lightning's yellow.
  const accent = r(5) < 0.3 ? hexLch(vivid([span(r(6), 0.82, 0.92), span(r(7), 0.12, 0.18), h + span(r(8), 150, 210)])) : undefined;
  const fall = r(9);
  const lift = fall < 0.3 ? span(r(10), -1.4, -0.3) : fall < 0.6 ? span(r(10), -0.2, 0.3) : span(r(10), 0.5, 2.2);
  const shake = r(11);
  const jitter = shake < 0.6 ? 0 : shake < 0.85 ? span(r(12), 0.05, 0.2) : span(r(12), 0.4, 0.8);
  const sprites: Partial<Record<ThemedSprite, MarkShape>> = {};
  if (r(13) < 0.35) {
    sprites.spark = choose(ELEMENT_SPRITES.spark, r(14));
    if (r(15) < 0.6) sprites.shard = choose(ELEMENT_SPRITES.shard, r(16));
    if (r(17) < 0.3) sprites.mote = choose(ELEMENT_SPRITES.mote, r(18));
  }
  const base = makeElement({ colors: accent ? [hexLch(main), '', accent] : [hexLch(main)], lift, jitter, pitch: span(r(19), 0.75, 1.45), sprites });
  const word = colourName(main);
  const how = jitter >= 0.35 ? 'Crackling' : lift >= 0.5 ? 'Rising' : lift <= -0.3 ? 'Sinking' : 'Drifting';
  return {
    ...base,
    id: `element-${tag(s)}`,
    title: `${how} ${ghost ? `pale ${word}` : word}`,
    about: `Generated element ${tag(s)}: ${word} to ${nameOf(base.roles.secondary)}${accent ? ` with a ${nameOf(accent)} edge` : ''}; ` +
      `${jitter >= 0.35 ? 'it crackles' : jitter > 0 ? 'it shimmers' : 'it holds steady'} and ${lift >= 0.5 ? 'rises' : lift <= -0.3 ? 'sinks' : 'drifts'}.`,
  };
}

// ---------------------------------------------------------------- the whole library

/** What a game has installed. */
export interface Library { effects: readonly EffectDef[]; themes: readonly Theme[]; elements: readonly Element[] }
/** One look out of everything the library can make. */
export interface Permutation { seed: number; effect: EffectDef; theme: Theme; element: Element | null; style: Styling }

/** Played when a library has no effects: it draws nothing. */
const NOTHING: EffectDef = {
  id: 'none.nothing', title: 'Nothing', category: 'none', use: 'Draws nothing: the library given had no effects.',
  find: { en: [], zh: [] }, events: [], timing: 'once', duration: 0.1, extent: 1, params: {}, build: () => undefined,
};

/** Look number `seed` of the whole library: an effect, a style, an element (only for an effect that is `elemental`) and a take on the effect. */
export function permute(lib: Library, seed: number): Permutation {
  const s = seedOf(seed);
  const r = dice(s, 0x9e70);
  const okList = <T>(v: unknown): T[] => (Array.isArray(v) ? v.filter((x): x is T => typeof x === 'object' && x !== null) : []);
  const effects = okList<EffectDef>(lib?.effects).filter((e) => typeof e.build === 'function' && typeof e.params === 'object' && e.params !== null);
  const themes = okList<Theme>(lib?.themes);
  const elements = okList<Element>(lib?.elements);
  const effect = effects.length > 0 ? choose(effects, r(1)) : NOTHING;
  /** Two different items of a list (the same one twice only when the list has no other). */
  const two = <T>(list: readonly T[], k: number): [T, T] => {
    const first = choose(list, r(k));
    const rest = list.filter((x) => x !== first);
    return [first, rest.length > 0 ? choose(rest, r(k + 1)) : first];
  };
  // A fifth of the looks use one of the game's own styles (the very object, so a host can tell it is the game's), a
  // fifth a mix of two, the rest a generated style.
  const way = r(3);
  let theme: Theme;
  if (themes.length > 0 && way < 0.2) theme = choose(themes, r(4));
  else if (themes.length > 1 && way < 0.4) theme = mixThemes(...two(themes, 5), Math.round(span(r(7), 0.15, 0.85) * 20) / 20);
  else theme = themeFrom(s, themes);
  // An elemental effect: a quarter of the looks plain, then the game's own elements, mixes of two, generated ones.
  let element: Element | null = null;
  if (effect.elemental === true) {
    const e = r(8);
    if (e < 0.25) element = null;
    else if (e < 0.55 && elements.length > 0) element = choose(elements, r(9));
    else if (e < 0.75 && elements.length > 1) element = mixElements(...two(elements, 10), Math.round(span(r(12), 0.2, 0.8) * 20) / 20);
    else element = elementFrom(s);
  }
  const names = Object.keys(effect.variants ?? {});
  const count = Math.min(names.length, r(13) < 0.35 ? 0 : r(13) < 0.8 ? 1 : 2);
  const variant: string[] = [];
  for (let k = 0; variant.length < count && k < 8; k += 1) {
    const name = choose(names, r(14 + k));
    if (!variant.includes(name)) variant.push(name);
  }
  const style: Styling = { vary: { seed: s, amount: Math.round(span(r(30), 0.25, 0.9) * 100) / 100 } };
  if (variant.length > 0) style.variant = variant;
  return { seed: s, effect, theme, element, style };
}
