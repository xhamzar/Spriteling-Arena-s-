// The game's context, described once, and what each effect's parts are for. Effects adapt to the context without
// being edited (core options, theme and parts), search ranks by it, and the grades say how well each effect works in
// it. Types only: the player, search, renderers and tools that read them each say what they do with them.

/** How the game shows its world: from the side (a platformer), from above (top-down), at an angle, or in 3D. */
export type ViewKind = 'side' | 'top' | 'iso' | '3d';
/** The look a game wants: a game's own readable style, or as a photograph would show it. */
export type LookKind = 'game' | 'real';
/** How big effects appear on the game's screen, smallest to largest. */
export type SizeClass = 'tiny' | 'small' | 'normal' | 'large' | 'huge';
/** How much drawing the game can afford. */
export type Quality = 'low' | 'mid' | 'high';

/**
 * The game's context, given once to createVfx (VfxOptions.profile) and to search (find). Every field is optional;
 * a field left out keeps today's behaviour.
 */
export interface Profile {
  /** Default 'side'. */
  view?: ViewKind;
  /** Default 'game'. */
  look?: LookKind;
  /** Ask to hide gameplay cues where other parts can carry the effect. Default false. */
  hideCues?: boolean;
  /** A class, or a positive finite number of on-screen pixels per effect unit. Default 'normal'. */
  size?: SizeClass | number;
  /**
   * The most of the screen one effect may take: its scale x extent x unit (with the camera's zoom) against the
   * screen's shorter side, more than 0 and at most 1. A larger play is scaled down to it; beams and trails still reach
   * their target. Screen-wide effects are never capped, and nothing is while the host cannot tell the screen's size
   * (Vfx.measureScreen); plays made before it can are capped when it does. Default: no cap.
   */
  maxCover?: number;
  /** What effects play over. 'auto' measures it where the host can see the scene. Default: the player's backdrop. */
  backdrop?: 'dark' | 'light' | 'auto';
  /** The scene's ambient light, '#rrggbb'. Default: none. */
  ambient?: string;
  /** Default 'high'. */
  quality?: Quality;
}

/**
 * What a part of an effect is for. physical: the event itself (a bolt, a fireball, smoke, debris). light: the light it
 * gives off (glows, light parts). cue: there for a player to read the game (warning circles, ground rings, outlines,
 * star bursts on impact). ornament: decoration of a style (runes, sparkle stars, glyphs, icons).
 */
export type PartRole = 'physical' | 'light' | 'cue' | 'ornament';
export const PART_ROLES: readonly PartRole[] = ['physical', 'light', 'cue', 'ornament'];

/** A grade, as the tags records grade themes: y it works as it is, c it works with options, n it does not. */
export type Fit = 'y' | 'c' | 'n';

/** How well one effect works in each context, measured on renders: registry/fit/<id>.json. */
export interface ContextFit {
  view?: Partial<Record<ViewKind, Fit>>;
  look?: Partial<Record<LookKind, Fit>>;
  backdrop?: Partial<Record<'dark' | 'light', Fit>>;
  size?: Partial<Record<'tiny' | 'huge', Fit>>;
  speed?: Partial<Record<'slow' | 'fast', Fit>>;
}
