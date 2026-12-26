// Defaults for a game, not another layer of multipliers. Resolve the camera and particle budget once, and the
// named parts at play time: a game may pass a definition directly, install it later, or restyle a running play.
import type { Profile, SizeClass } from './context.ts';
import type { LayerUse } from './layers.ts';
import type { Style } from './style.ts';
import type { EffectDef, PartStyle, Styling, VfxOptions } from './types.ts';

const sizes: readonly SizeClass[] = ['tiny', 'small', 'normal', 'large', 'huge'];
function validSize(size: Profile['size']): size is SizeClass | number {
  return typeof size === 'number' ? Number.isFinite(size) && size > 0 : size !== undefined && sizes.includes(size);
}

/** On-screen pixels per effect unit, independent of the host's world units and the scale of a particular play. */
export function sizeClass(size: Profile['size']): SizeClass {
  if (!validSize(size)) return 'normal';
  if (typeof size !== 'number') return size;
  return size < 12 ? 'tiny' : size < 32 ? 'small' : size < 80 ? 'normal' : size < 160 ? 'large' : 'huge';
}

/** Never override an explicit renderer budget. */
export function volumeLimit(profile: Profile | undefined, requested?: number): number {
  return requested ?? (profile?.quality === 'low' ? 0 : profile?.quality === 'mid' ? 2 : 3);
}

/** Fill only missing player options. Keep the caller's profile intact, including 'auto' for a host that can sample. */
export function profileOptions(options: VfxOptions): VfxOptions {
  if (options.profile === undefined) return options;
  if (!options.profile || typeof options.profile !== 'object' || Array.isArray(options.profile)) return { ...options, profile: undefined };
  const profile = { ...options.profile };
  if (profile.view !== undefined && !['side', 'top', 'iso', '3d'].includes(profile.view)) delete profile.view;
  if (profile.look !== undefined && !['game', 'real'].includes(profile.look)) delete profile.look;
  if (profile.size !== undefined && !validSize(profile.size)) delete profile.size;
  if (profile.maxCover !== undefined && !(typeof profile.maxCover === 'number' && profile.maxCover > 0 && profile.maxCover <= 1)) delete profile.maxCover;
  if (profile.quality !== undefined && !['low', 'mid', 'high'].includes(profile.quality)) delete profile.quality;
  if (profile.backdrop !== undefined && !['auto', 'dark', 'light'].includes(profile.backdrop)) delete profile.backdrop;
  if (profile.hideCues !== undefined && typeof profile.hideCues !== 'boolean') delete profile.hideCues;
  if (profile.ambient !== undefined && (typeof profile.ambient !== 'string' || !/^#[0-9a-f]{6}$/i.test(profile.ambient))) delete profile.ambient;
  const game = { ...options, profile };
  if (profile.view === 'iso') game.groundSquash ??= 0.5;
  if (profile.view === 'top') {
    game.groundSquash ??= 1;
    if (!Number.isFinite(game.gravity)) game.gravity = 0;
  }
  if (profile.backdrop === 'dark' || profile.backdrop === 'light') game.backdrop ??= profile.backdrop;
  if (!Number.isFinite(game.density) && (profile.size !== undefined || profile.quality !== undefined)) {
    const size = sizeClass(profile.size);
    const detail = size === 'tiny' ? 0.5 : size === 'small' ? 0.75 : 1;
    const quality = profile.quality === 'low' ? 0.5 : profile.quality === 'mid' ? 0.75 : 1;
    game.density = detail * quality;
  }
  return game;
}

/**
 * Whether an effect is meant to fill the screen, so profile.maxCover leaves it alone. The registry's placement rule
 * ('screen': only full-screen layers; 'screen + camera-facing': such a layer on a kind that acts on the screen), and
 * the categories and kinds that dress the whole view even where they are drawn in world units (rain, an aurora).
 */
export function screenWide(def: EffectDef, uses: readonly LayerUse[]): boolean {
  if (['screen', 'transition', 'weather'].includes(def.category) || ['transition', 'wash', 'sky'].includes(def.kind ?? '')) return true;
  const drawn = uses.filter((use) => use.kind !== 'light' && !use.empty);
  const posts = drawn.filter((use) => use.kind === 'post').length;
  return posts > 0 && (posts === drawn.length || def.kind === 'jolt' || def.kind === 'hud');
}

/** Report rejected input once, at player creation. Shader warm-up can resolve options without warning again. */
export function warnProfile(given: Profile, resolved: Profile | undefined, warn: (message: string) => void): void {
  if (!resolved) {
    warn('OpenVFX: profile must be an object. Using the defaults.');
    return;
  }
  for (const [field, value] of Object.entries(given)) {
    if (value === undefined || Object.hasOwn(resolved, field)) continue;
    const shown = value !== null && typeof value === 'object' ? 'an object' : String(value);
    warn(`OpenVFX: invalid profile.${field} value "${shown}". Using the default.`);
  }
}

/** Lay part switches under the game's styles. Gravity and saturation multiply in mergeStyles: even an explicit 1
 * must replace, not multiply, a profile default. Check the expanded stack so a named variant counts too. */
export function profileStyle(game: VfxOptions, def: EffectDef, styles: readonly (Styling | undefined)[]): Styling | undefined {
  const profile = game.profile;
  const gravity = game.gravity;
  let defaults: Styling | undefined;
  if (Number.isFinite(gravity) && !styles.some(s => Number.isFinite(s?.gravity))) defaults = { gravity };
  if (!profile || !def.roles) return defaults;
  const hideOrnaments = profile.look === 'real' || sizeClass(profile.size) === 'tiny';
  if (!hideOrnaments && !profile.hideCues) return defaults;
  const roles = Object.entries(def.roles);
  if (!roles.length) return defaults;
  if (profile.look === 'real' && !styles.some(s => Number.isFinite(s?.saturation))) (defaults ??= {}).saturation = 0.85;

  const parts: Record<string, PartStyle> = Object.create(null);
  for (const [name, role] of roles) {
    if (!(role === 'ornament' && hideOrnaments || role === 'cue' && profile.hideCues)) continue;
    // A game switch (including a variant or objects: false) is never ours to undo.
    if (styles.some(s => typeof s?.parts?.[name]?.off === 'boolean')) continue;
    parts[name] = { off: true };
    (defaults ??= {}).parts = parts;
  }
  return defaults;
}

/** Some parts in a role map may not exist in this build. If only hidden layers can draw, rebuild with the
 * cues restored, or the ornaments if there are no cues. Tied parts may be different phases of one signal. */
export function profileFallback(def: EffectDef, st: Style, uses: readonly LayerUse[], density: number, reduced: boolean, sceneImage: boolean): Style | undefined {
  if (!st.profileHidden || !st.parts) return;
  const restore: string[] = [];
  let cue = false;
  for (const use of uses) {
    if (use.kind === 'light' || use.empty || (use.flash && !st.flash) || (reduced && (use.flash || use.warp))) continue;
    if (use.warp && !sceneImage && !use.fallbackShape) continue;
    const name = use.name;
    const part = name === undefined ? undefined : st.parts[name];
    if (part?.opacity === 0 || part?.size === 0) continue;
    if ((use.kind === 'sprites' || use.kind === 'field' || use.kind === 'sim' || use.kind === 'mesh') && (!density || part?.density === 0)) continue;
    if (!part?.off || name === undefined) return;
    if (!Object.hasOwn(st.profileHidden, name)) continue;
    if (def.roles?.[name] === 'cue') cue = true;
    restore.push(name);
  }
  if (!restore.length) return;
  const parts = { ...st.parts };
  for (const name of restore) {
    if (!cue || def.roles?.[name] === 'cue') parts[name] = { ...parts[name]!, off: false };
  }
  return { ...st, parts, profileHidden: undefined };
}
