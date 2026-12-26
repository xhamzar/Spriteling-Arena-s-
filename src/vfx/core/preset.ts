// One game-wide look, in words. Take the installed lists from the game: core need not import every theme and element.
import { styleFromWords, THEME_ALIASES } from './find.ts';
import { elementFrom, mixThemes, themeFrom } from './mix.ts';
import { isElement } from './resolve.ts';
import { mergeStyles } from './style.ts';
import type { Element, PlayOptions, Styling, Theme } from './types.ts';

export interface PresetLibrary { themes?: readonly Theme[]; elements?: readonly Element[] }
export interface Preset<T = string> {
  /** Spread into createVfx or a host, alongside effects. */
  options: { theme: Theme; element?: Element; styles: { '*': Styling } };
  /** Direction is a play option, not a Styling field. Spread before a play's own options if wanted. */
  play: Pick<PlayOptions, 'rotation'>;
  /** Parse again with the same installed lists to recover options and play. */
  text: string;
  /** Unrecognised tokens in input order, or the non-string input itself, without coercion. */
  unknown: (string | T)[];
  /** Recognised tokens displaced in full by other choices, including excess colours. */
  ignored: string[];
  clamped: { key: string; from: number; to: number }[];
}

// Canonical order and spelling. Read the bounds from the same merger the player uses, not a second range table.
const NUMBERS = [
  'scale', 'intensity', 'level', 'speed', 'opacity', 'glow', 'density', 'particleSize', 'hue', 'saturation', 'brightness',
  'edge', 'outline', 'pixel', 'fps', 'chunk', 'solid', 'gravity', 'wind', 'spin', 'lift', 'jitter', 'light', 'flash',
  'volume', 'pitch', 'shake', 'zoom', 'hitstop', 'delay', 'order', 'vary',
] as const satisfies readonly (keyof Styling)[];
type Numeric = typeof NUMBERS[number];
const VOLUME: Readonly<Record<string, number>> = { silent: 0, quiet: 0.5, loud: 2 };
const ID = /^[a-z0-9][a-z0-9._-]*$/i;
const HEX = /^#[0-9a-f]{6}$/;
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/;
function number(text: string): number | undefined {
  const n = DECIMAL.test(text) ? Number(text) : NaN;
  return Number.isFinite(n) ? n || 0 : undefined; // -0 and 0 have one spelling and one value.
}

function bounded(key: Numeric, n: number): number {
  // level is folded into intensity by the merger; vary is a seed read before merging.
  if (key === 'level') return Math.max(0, Math.min(1, n));
  if (key === 'vary') return n;
  return mergeStyles([{ [key]: n }])[key] ?? n;
}

/** Words, #rrggbb, key=value, a~b@t and theme-seed=n / element-seed=n. See docs/INTEGRATIONS.md. */
export function preset<T>(input: T, library: PresetLibrary = {}): Preset<T> {
  try {
    const themes = Array.isArray(library?.themes) ? library.themes.filter((t: Theme) =>
      typeof t?.id === 'string' && ID.test(t.id) && mergeStyles([{ theme: t }]).theme) : [];
    const elements = Array.isArray(library?.elements) ? library.elements.filter((e: Element) =>
      typeof e?.id === 'string' && ID.test(e.id) && isElement(e)) : [];
    return parse(input, themes, elements);
  } catch {
    // Don't retry a failed parse or coerce the input, even for a catalogue with a throwing getter.
    return { ...parse('', [], []), unknown: [input] };
  }
}

function parse<T>(input: T, themes: readonly Theme[], elements: readonly Element[]): Preset<T> {
  const themeIds = themes.map((t) => t.id.toLowerCase());
  const elementIds = elements.map((e) => e.id.toLowerCase());
  const read = (word: string) => styleFromWords([word], { elemental: true, variants: [] }, themeIds, elementIds);
  // A custom id can also mean a colour, a manner or the name of another kind. Don't introduce a second meaning on replay.
  function named(kind: 'theme' | 'element', id: string): string {
    const style = read(id);
    return style[kind] === id && Object.keys(style).length === 1 && !Object.hasOwn(VOLUME, id) ? id : `${kind}=${id}`;
  }

  const unknown: Preset<T>['unknown'] = [];
  const clamped: Preset['clamped'] = [];
  const known: string[] = [];
  // Keep the source of each final field: e.g. 'soft intense' still uses the edge from 'soft'.
  const source = new Map<string, number>();
  const values: Partial<Record<Numeric, number>> = {};
  const colors: string[] = [];
  const play: Preset['play'] = {};
  let theme: Theme | undefined;
  let element: Element | undefined;
  let art = ''; let material = ''; let width = ''; let direction = '';
  let stretch: Styling['stretch'];
  function held(key: string, from: number, to: number): number {
    if (from !== to) clamped.push({ key, from, to });
    return to;
  }
  function set(key: Numeric, n: number): void {
    values[key] = held(key, n, bounded(key, n));
    source.set(key, known.length);
  }
  function color(hex: string): void {
    if (colors.length === 4 || colors.includes(hex)) return;
    colors.push(hex);
    source.set(hex, known.length);
  }
  function chooseTheme(name: string, value: Theme): void {
    if (theme) return;
    theme = value; art = name; source.set('theme', known.length);
  }
  function chooseElement(name: string, value: Element): void {
    if (element) return;
    element = value; material = name; source.set('element', known.length);
  }
  function token(word: string): boolean {
    if (HEX.test(word)) { color(word); return true; }
    const eq = word.indexOf('=');
    if (eq !== -1) {
      const key = word.slice(0, eq).replace(/^--(?=mix$|theme-seed$|element-seed$)/, '');
      const value = word.slice(eq + 1);
      if (key === 'theme' || key === 'element') {
        const t = themes[themeIds.indexOf(value)]; const e = elements[elementIds.indexOf(value)];
        if (key === 'theme' && t) chooseTheme(named(key, value), t);
        else if (key === 'element' && e) chooseElement(named(key, value), e);
        else return false;
        return true;
      }
      if (key === 'mix') return mix(value);
      const n = number(value);
      if (n === undefined) return false;
      if (key === 'theme-seed') {
        if (!theme) chooseTheme(`theme-seed=${n}`, themeFrom(n, themes));
      } else if (key === 'element-seed') {
        if (!element) chooseElement(`element-seed=${n}`, elementFrom(n));
      } else {
        const option = NUMBERS.find((k) => k.toLowerCase() === key);
        if (!option) return false;
        set(option, n);
      }
      return true;
    }
    if (word.includes('~')) return mix(word);
    if (Object.hasOwn(VOLUME, word)) { set('volume', VOLUME[word]!); return true; }
    const style = read(word);
    if (Object.keys(style).length === 0) return false;
    if (typeof style.theme === 'string') chooseTheme(named('theme', style.theme), themes[themeIds.indexOf(style.theme)]!);
    if (typeof style.element === 'string') chooseElement(named('element', style.element), elements[elementIds.indexOf(style.element)]!);
    if (Array.isArray(style.colors)) for (const hex of style.colors) color(hex);
    if (Array.isArray(style.stretch)) {
      stretch = [style.stretch[0], style.stretch[1]]; width = word; source.set('stretch', known.length);
    }
    if (typeof style.rotation === 'number') {
      play.rotation = style.rotation; direction = word; source.set('rotation', known.length);
    }
    for (const key of NUMBERS) {
      const n = style[key];
      if (typeof n === 'number') set(key, n);
    }
    return true;
  }
  function mix(value: string): boolean {
    const parts = /^([^~@]+)~([^~@]+)@([^~@]+)$/.exec(value);
    if (!parts) return false;
    const a = THEME_ALIASES[parts[1]!] ?? parts[1]!; const b = THEME_ALIASES[parts[2]!] ?? parts[2]!;
    const first = themes[themeIds.indexOf(a)]; const second = themes[themeIds.indexOf(b)];
    const n = number(parts[3]!);
    if (!first || !second || n === undefined) return false;
    const t = held('mix', n, Math.min(1, Math.max(0, n)));
    if (!theme) chooseTheme(`${a}~${b}@${t}`, mixThemes(first, second, t));
    return true;
  }

  if (typeof input !== 'string') unknown.push(input);
  const tokens = typeof input === 'string' ? input.split(/[\s,]+/).filter(Boolean) : [];
  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i]!; const word = raw.toLowerCase(); const next = tokens[i + 1];
    if (next && /^--(mix|theme-seed|element-seed)$/.test(word) && token(`${word}=${next.toLowerCase()}`)) {
      known.push(`${raw} ${next}`); i++;
    } else if (token(word)) known.push(raw);
    else unknown.push(raw);
  }
  if (!theme) {
    theme = themes[0] ?? themeFrom(0, []);
    art = themeIds[0] ? named('theme', themeIds[0]) : 'theme-seed=0';
  }
  const text = [art, material, ...colors, width, direction].filter(Boolean);
  const style: Styling = {};
  if (colors.length) style.colors = colors;
  if (stretch) style.stretch = stretch;
  for (const key of NUMBERS) {
    const value = values[key];
    if (value !== undefined) { style[key] = value; text.push(`${key}=${value}`); }
  }
  const used = new Set(source.values());
  const ignored = known.filter((_, i) => !used.has(i));
  return {
    options: { theme, ...(element && { element }), styles: { '*': style } }, play,
    text: text.join(' '), unknown, ignored, clamped,
  };
}
