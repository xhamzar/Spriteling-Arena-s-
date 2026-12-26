// The richer things a game can hand an effect besides numbers and colours: its own pictures and audio, exact colour
// stops, how the effect is laid over the game's picture, a floor, a clip area, and the steps of a chain of effects.
// Part of the contract: core/types.ts exports every type here, so `import type { Picture } from './types.ts'` works.
import type { Color, EffectDef, PlayOptions, SoundEvent, SoundName, Styling } from './types.ts';

/**
 * A picture of the game's own to draw particles with, in place of a built-in mark: a coin icon, a petal, a rune.
 * The core only passes it on; a renderer makes a texture from `image` once and keeps it.
 */
export interface Picture {
  /** Anything a renderer can make a texture from: an image (an SVG loaded into one too), a canvas, an ImageBitmap. */
  image: unknown;
  /** The part of the image to use, in its own pixels: [x, y, width, height]. Default: all of it. For atlases. */
  region?: readonly [number, number, number, number];
  /** Width over height, when neither `region` nor the image's own width and height can say. Default 1. */
  aspect?: number;
  /** Multiply the picture by the particle's colour, for a white icon that should take the effect's colours. Default false. */
  tint?: boolean;
  /** Keep it upright on screen in place of turning it the way the particle it replaces turns. Default false. */
  upright?: boolean;
  /** Top-left, row-major cells inside region (or the whole image). Applies to marks, not clip masks. */
  grid?: { columns: number; rows: number };
  /** Number of occupied cells, default all. */
  frames?: number;
  /** Default 'life': play once across each particle's life. A number advances on its age in seconds. */
  fps?: number | 'life';
  /** Wrap into frame zero instead of holding the last frame. */
  loop?: boolean;
  /** Offset playback by a stable random cell per particle. */
  randomStart?: boolean;
  /** Decode a simbake sheet (density, heat, overhead light, density) instead of ordinary colour. */
  matter?: boolean;
  /** Matching density bake for a matter picture. Set automatically by loadThemeSheets. */
  volumeSequence?: string;
  /** Optional six-way light panels for matter, in the same grid. Ignored without lights and on Canvas 2D. */
  sixWay?: { image: unknown };
}

/** How what is drawn is laid over the game's picture. Left out, the theme's own mix of plain and added light is used. */
export type Blend = 'normal' | 'add' | 'multiply' | 'screen';

/**
 * A floor for falling particles. `y` is how far it lies from where the effect is, in the game's own units, along
 * the effect's own up axis: negative is below the effect, so a floor 40 units under an explosion is { y: -40 }.
 * A particle that reaches it bounces and slides instead of falling through. It moves with the effect.
 */
export interface Floor {
  /** Its height in the game's units, measured from where the effect is along the effect's up axis: negative is below it. */
  y: number;
  /** Share of its speed a particle keeps on each bounce, 0 to 1. Default 0.45. */
  bounce?: number;
  /** Share of its sideways speed a particle loses on each bounce, 0 to 1. Default 0.35. */
  friction?: number;
}

/**
 * Where an effect may be drawn, in the game's own coordinates (the ones `x`, `y` and `target` use). Give `box` or
 * `circle`; with `mask`, the picture is stretched over `box` and its alpha is what shows. z is not clipped.
 */
export interface Clip {
  /** [x, y, width, height], from the corner with the smaller x and y. */
  box?: readonly [number, number, number, number];
  /** [x, y, radius]. */
  circle?: readonly [number, number, number];
  /** With `box`: a picture stretched over the box, whose alpha is how much is drawn at each point. */
  mask?: Picture;
  /** How far the edge fades, in the game's units. Default 0, a hard cut. */
  soft?: number;
  /** Draw only outside the region. */
  invert?: boolean;
}

/** One stop of an exact colour over life: `at` 0 is the start of a particle's or a layer's life, 1 its end. */
export interface ColorStop {
  /** Where in the life, 0 to 1. */
  at: number;
  /** The exact colour there; between two stops the colours are mixed. */
  color: Color;
}

/** What a sound an effect makes may be swapped for: another built-in sound, none, the game's own audio, or a callback. */
export type SoundSwap = SoundName | false | SoundAsset | ((event: SoundEvent) => void);

/** The game's own audio in place of a built-in sound: a URL the sound host loads once, or a decoded AudioBuffer. */
export interface SoundAsset {
  /** The audio file. Give this or `buffer`; an asset with neither plays nothing. */
  url?: string;
  /** An AudioBuffer (or whatever the game's own `on.sound` understands). */
  buffer?: unknown;
  /** Multiplies the loudness the effect asks for. Default 1. */
  volume?: number;
}

/** One step of `vfx.sequence` or one member of `vfx.compose`: an effect or a game event, with its own options. */
export interface Step extends PlayOptions {
  /** The effect to play, by id or definition. Give this or `event`. */
  effect?: string | EffectDef;
  /** A game event to cue in place of naming an effect. */
  event?: string;
  /**
   * sequence only. When this step starts, counted from the step before it: 'end' (default) when that one has
   * finished, a signal name when that one sends it (such as 'covered'), or a number of seconds after it started
   * (such a step is started at once with that much delay, so a handle reaches it straight away).
   */
  after?: 'end' | number | (string & {});
}

/** A row or stagger of plays under one handle (Styling.repeat). */
export interface Repeat {
  /** Total plays, including the first. Rounded down and held to 1..32. */
  count: number;
  /** Displacement from one copy to the next, in the game's x and y coordinates. Default [0, 0]. */
  offset?: [number, number];
  /** Game seconds between starts, held to 0..60. Default 0 (together). */
  delay?: number;
}

/** A different take on an effect by number (Styling.vary). */
export interface Vary {
  /** Which take: the same number always gives the same one. */
  seed: number;
  /** How far from the effect as declared: 0 not at all, 1 anywhere inside each parameter's range. Default 0.5. */
  amount?: number;
}

/** Several effects under one name (VfxOptions.combos): played, cued and bound to a game event like a single effect. */
export interface Combo {
  /** The effects it is made of (or game events, or other combos by name), each with its own options. */
  steps: readonly Step[];
  /** True plays them one after another, as vfx.sequence does. Default false: all together, as vfx.compose does. */
  chain?: boolean;
  /** One style over every step. What a play of the combo gives is laid over it. */
  style?: Styling;
}
