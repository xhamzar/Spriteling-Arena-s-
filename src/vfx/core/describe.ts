// What an effect declares, without playing it: its layer kinds, sounds, camera feel and signals. Generated files
// (the registry, the gallery) and quality checks read this instead of parsing effect source. Also here: the shader programs
// a game's effects can need (programsOf), which a host hands its renderer to build before the first play.
import { backdropOf } from './backdrop.ts';
import { effectsById } from './define.ts';
import { spatialField } from './field.ts';
import { programKey } from './glsl.ts';
import type { ProgramBlend, ProgramUse } from './glsl.ts';
import { Builder } from './layers.ts';
import type { LayerUse } from './layers.ts';
import { profileFallback, profileOptions } from './profile.ts';
import { resolveIntensity, resolveLook, resolveParams, resolveStyle } from './resolve.ts';
import { partLook, slotsOf, styledLook, styledTheme } from './style.ts';
import type { PartMods, Style } from './style.ts';
import type {
  EffectDef, Element, Look, PostSpec, RibbonSpec, Role, ShapeDef, ShapeSpec, SimSpec, SoundName, SpritesSpec, Step, Styling, TextSpec,
  Theme, TrailSpec, VfxOptions,
} from './types.ts';

export interface EffectSummary {
  /** Optional shipped picture names in first-use order; absent for ordinary layers. */
  sheetSlots?: NonNullable<LayerUse['sheet']>[];
  fieldPaths?: NonNullable<LayerUse['path']>[];
  layers: LayerUse[];
  /** Layer kinds used, each once, in first-use order. */
  kinds: LayerUse['kind'][];
  /** The effect's named parts, each once, in draw order: what a game restyles or switches off by name (Styling.parts). */
  parts: string[];
  sounds: { name: SoundName; at: number; when: 'start' | 'stop'; loop: boolean }[];
  feel: { at: number; when: 'start' | 'stop'; shake: number; hitstop: number; zoom: number }[];
  signals: { name: string; at: number }[];
  /**
   * Full-screen flash layers. The player's limiter counts each one every time it starts (each period of a looping one).
   * Described with `reduced`: 0, as the player draws no flash in reduced motion.
   */
  flashes: number;
  /**
   * Has a warp that reads the scene image, and whether every such warp has a fallback. Described with `reduced`: 0, as
   * the player draws neither a warp nor its fallback in reduced motion.
   */
  warps: number;
  warpsWithFallback: number;
  /** Travels by itself when the game does not move it. */
  moves: boolean;
  /** Seconds into the effect when its peak visual frame occurs. */
  peakAgeSec: number;
}

/** Smart default peak visual age: authored `def.peakAgeSec`, or `min(0.28, duration * 0.28)`. */
export function peakAgeOf(def: Pick<EffectDef, 'duration' | 'peakAgeSec'>): number {
  return def.peakAgeSec ?? Math.min(0.28, def.duration * 0.28);
}

export interface DescribeOptions {
  backdrop?: Look['backdrop'];
  element?: Element | null;
  reduced?: boolean;
  intensity?: number;
  params?: Record<string, number>;
  text?: string;
  seed?: number;
}

export function describeEffect(def: EffectDef, theme: Theme, o: DescribeOptions = {}): EffectSummary {
  // Parameters, intensity and seed are resolved exactly as a play resolves them.
  const params = resolveParams(def, o.params);
  const reduced = o.reduced === true;
  const b = new Builder({
    def, look: resolveLook(theme, def.elemental ? (o.element ?? null) : null, o.backdrop), params, intensity: resolveIntensity(o.intensity),
    text: o.text ?? '', seed: typeof o.seed === 'number' && Number.isFinite(o.seed) ? o.seed : 1, density: 1, reduced,
    inputs: new Map(), aim: { target: null },
  });
  if (reduced && def.reduced) def.reduced(b);
  else def.build(b);
  // A calm build can suppress its particles with an explicit zero count or rate. Keep the original draw
  // order in the builder (it seeds later layers), but omit those layers from the reduced summary too.
  const layers = reduced ? b.uses.filter((u) => !u.flash && !u.warp && !u.empty) : b.uses;
  const kinds: LayerUse['kind'][] = [];
  for (const use of layers) if (!kinds.includes(use.kind)) kinds.push(use.kind);
  const warps = layers.filter((u) => u.warp);
  const parts: string[] = [];
  for (const use of layers) if (use.name !== undefined && !parts.includes(use.name)) parts.push(use.name);
  const sheetSlots = new Set<NonNullable<LayerUse['sheet']>>();
  for (const layer of layers) if (layer.sheet) sheetSlots.add(layer.sheet);
  const fieldPaths = new Set<NonNullable<LayerUse['path']>>();
  for (const layer of layers) if (layer.path) fieldPaths.add(layer.path);
  return {
    ...(fieldPaths.size ? { fieldPaths: [...fieldPaths] } : {}),
    ...(sheetSlots.size ? { sheetSlots: [...sheetSlots] } : {}),
    layers,
    kinds,
    parts,
    sounds: b.timed.filter((t) => t.kind === 'sound').map((t) => ({ name: t.name as SoundName, at: t.at, when: t.when, loop: t.sound?.loop === true })),
    feel: b.timed.filter((t) => t.kind === 'feel').map((t) => ({ at: t.at, when: t.when, shake: t.feel?.shake ?? 0, hitstop: t.feel?.hitstop ?? 0, zoom: t.feel?.zoom ?? 0 })),
    signals: b.timed.filter((t) => t.kind === 'signal').map((t) => ({ name: t.name ?? '', at: t.at })),
    flashes: reduced ? 0 : b.flashes,
    warps: warps.length,
    warpsWithFallback: warps.filter((u) => u.fallback).length,
    moves: b.motionFn !== null,
    peakAgeSec: peakAgeOf(def),
  };
}

const SLOTS = new WeakMap<EffectDef, WeakMap<Look, readonly Role[] | undefined>>();

/**
 * The roles an effect paints with when a game recolours it, as the slots a list of colours is laid on (recolour):
 * found by building it once, unplayed, with its declared parameters, under the look it is played in marked as
 * recoloured (an effect may paint other roles then: fx.recoloured), and kept. Undefined (the usual order) when it
 * cannot be told: a paint that is code, a sim, or a build that throws.
 */
export function paintSlots(def: EffectDef, look: Look): readonly Role[] | undefined {
  let byLook = SLOTS.get(def);
  if (!byLook) SLOTS.set(def, (byLook = new WeakMap()));
  if (byLook.has(look)) return byLook.get(look);
  let slots: readonly Role[] | undefined;
  try {
    const b = new Builder({ def, look: { ...look, recoloured: true }, params: resolveParams(def), intensity: 1, text: '', seed: 1, density: 1, reduced: false, inputs: new Map(), aim: { target: null } });
    def.build(b);
    slots = slotsOf(b.paints);
  } catch {
    slots = undefined;
  }
  byLook.set(look, slots);
  return slots;
}

// ---------------------------------------------------------------- the shader programs a game's effects can need

/** What a host's warm-up builds besides what it can see the game ask for: the `warm` option of every drawing host. */
export interface WarmOptions {
  /**
   * Blends to build every program for as well. The blends a game names where the host can see them (its `styles`,
   * `events` and `combos`, the theme's own event bindings and each effect's variants) are found without this. Give
   * the ones it asks for only as it plays: a play's own `blend`, or a restyle while it plays.
   */
  blends?: readonly ProgramBlend[];
}

/** The part of a game's options that decides which programs its effects can need. */
export type ProgramSource = Pick<VfxOptions, 'theme' | 'effects'>
  & Partial<Pick<VfxOptions, 'element' | 'styles' | 'events' | 'combos' | 'backdrop' | 'sceneImage' | 'profile' | 'gravity' | 'density'>>;

/** A Builder that also keeps the program each layer it is given is drawn with. Nothing it builds is ever drawn. */
class Probe extends Builder {
  readonly found: ProgramUse[] = [];
  private readonly restyled: Readonly<Record<string, PartMods>> | null;
  private readonly warps: boolean;

  constructor(o: ConstructorParameters<typeof Builder>[0], warps: boolean) {
    super(o);
    this.restyled = o.parts ?? null;
    this.warps = warps;
  }

  /** Note the program of a layer of part `name`, in the blend its part is drawn with (as Builder gives it its look). */
  private note(kind: ProgramUse['kind'], name: string | undefined, shape?: ShapeDef, screen = false, spatial = false): void {
    const part = name !== undefined && this.restyled && Object.hasOwn(this.restyled, name) ? this.restyled[name] : undefined;
    if (part?.off) return;
    const use: ProgramUse = shape ? { kind, shape } : { kind };
    if (screen) use.screen = true;
    if (spatial) use.spatial = true;
    if (kind === 'text') {
      const font = this.look.theme.font;
      use.font = { family: font.family, weight: font.weight, outline: font.outline };
    }
    // A warp redraws the picture under it, so it is never blended.
    const blend = shape?.warp ? undefined : partLook(this.look, part).blend;
    if (blend === 'multiply' || blend === 'screen') use.blend = blend;
    this.found.push(use);
  }

  override field(spec: import('./types.ts').FieldSpec): void { this.note('field', spec.name, undefined, false, spatialField(spec)); super.field(spec); }
  override sprites(spec: SpritesSpec): void { this.note('marks', spec.name); super.sprites(spec); }
  override sim<S>(spec: SimSpec<S>): void { this.note('marks', spec.name); super.sim(spec); }
  override ribbon(spec: RibbonSpec): void { this.note('ribbon', spec.name); super.ribbon(spec); }
  override trail(spec: TrailSpec): void { this.note('ribbon', spec.name); super.trail(spec); }
  override text(spec: TextSpec): void { this.note('text', spec.name); super.text(spec); }
  override shape(def: ShapeDef, spec: ShapeSpec): void { this.note('shape', spec.name, def); super.shape(def, spec); }
  override volume(spec: import('./volume.ts').VolumeSpec): void {
    this.note('shape', spec.name, spec.fallback); super.volume(spec);
  }
  override mesh(spec: import('./mesh.ts').MeshSpec): void {
    this.note('mesh', spec.name);
    if (typeof spec.geometry !== 'string' && spec.fallback && spec.fallback !== 'none') this.note('shape', spec.name, spec.fallback.shape);
    super.mesh(spec);
  }
  override post(def: ShapeDef, spec: PostSpec): void {
    // A warp is drawn where the host hands over its picture; elsewhere what stands in for it is drawn, as a shape.
    if (!def.warp || this.warps) this.note('shape', spec.name, def, true);
    else if (spec.fallback && spec.fallback !== 'none') this.note('shape', spec.name, spec.fallback.shape);
    super.post(def, spec);
  }
}

/** One build of an effect to read programs from: the styles laid over one another, and how else it differs from a plain play. */
interface Trial { styles: readonly (Styling | undefined)[]; reduced?: boolean; bare?: boolean; intensity?: number; params?: 'min' | 'max' }

/** Every parameter an effect declares at the low or the high end of its range. */
function ends(def: EffectDef, end: 'min' | 'max'): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, spec] of Object.entries(def.params)) out[name] = spec[end];
  return out;
}

/** The look a play under style `st` is built with: the game's art style, element and backdrop unless the style has its own. */
function lookUnder(game: ProgramSource, def: EffectDef, st: Style, looks: Map<string, Look>): Look {
  const theme = styledTheme(game.theme, st);
  const backdrop = backdropOf(game, st.backdrop);
  const element = def.elemental ? (game.element ?? null) : null;
  if (theme !== game.theme) return styledLook(resolveLook(theme, element, backdrop), st);
  const key = `${element ? element.id : ''}|${backdrop}`;
  let base = looks.get(key);
  if (!base) {
    base = resolveLook(theme, element, backdrop);
    looks.set(key, base);
  }
  return styledLook(base, st);
}

/** The styles a game is seen to play each effect under, besides its plain play and its variants: by effect id. */
function seenStyles(game: ProgramSource): Map<string, (Styling | undefined)[][]> {
  const ids = new Set(game.effects.map((def) => def.id));
  // Former ids (EffectDef.aliases) play the effect that has them, as the player does.
  const byName = effectsById(game.effects);
  const all = game.styles?.['*'];
  const seen = new Map<string, (Styling | undefined)[][]>();
  const add = (id: string, over: readonly (Styling | undefined)[]): void => {
    if (!ids.has(id)) return;
    const list = seen.get(id) ?? [];
    list.push([all, game.styles?.[id], ...over]);
    seen.set(id, list);
  };
  const binding = (event: string): (Styling & { effect?: unknown }) | undefined => game.theme.events?.[event] ?? game.events?.[event];
  /** A name played as the player plays it: an installed effect, else a combo, whose steps play under its styles. */
  const named = (name: string, over: readonly (Styling | undefined)[], depth: number): void => {
    if (ids.has(name)) {
      add(name, over);
      return;
    }
    const combo = game.combos && Object.hasOwn(game.combos, name) ? game.combos[name] : undefined;
    const former = combo ? undefined : byName.get(name);
    if (former) {
      add(former.id, over);
      return;
    }
    if (!combo || depth >= 8) return;
    const shared = [combo.style, game.styles?.[name], ...over];
    for (const step of combo.steps ?? []) stepped(step, shared, depth + 1);
  };
  const stepped = (step: Step, shared: readonly (Styling | undefined)[], depth: number): void => {
    if (typeof step !== 'object' || step === null) return;
    if (typeof step.effect === 'string') named(step.effect, [...shared, step], depth);
    else if (step.effect) add(step.effect.id, [...shared, step]);
    else if (typeof step.event === 'string') {
      const bound = binding(step.event);
      if (typeof bound?.effect === 'string') named(bound.effect, [bound, ...shared, step], depth);
    }
  };
  for (const bindings of [game.theme.events, game.events]) {
    for (const bound of Object.values(bindings ?? {})) if (typeof bound?.effect === 'string') named(bound.effect, [bound], 0);
  }
  for (const name of Object.keys(game.combos ?? {})) named(name, [], 0);
  return seen;
}

/**
 * The programs one effect can be drawn with in a game, in the order first met: its particles, ribbons, text and
 * shapes, each in the usual mix or the blend it is given. The effect is built, never played or drawn, the way the
 * player builds it under each style the game is seen to play it in (`seen`, from seenStyles) and as each of its
 * variants; and under the plain style also with and without a text and a target, in reduced motion, at the least and
 * the most intensity, and with every parameter at the low and at the high end of its range, since a layer may be
 * declared only in some of these. A build that throws is skipped past: it fails the same way in play, where the
 * player reports it.
 */
function programsUnder(game: ProgramSource, def: EffectDef, seen: readonly (Styling | undefined)[][], looks: Map<string, Look>): ProgramUse[] {
  const plain = [game.styles?.['*'], game.styles?.[def.id]];
  const trials: Trial[] = [
    { styles: plain, bare: true }, { styles: plain }, { styles: plain, reduced: true }, { styles: plain, intensity: 0.25 },
    { styles: plain, intensity: 3 }, { styles: plain, params: 'min' }, { styles: plain, params: 'max' },
  ];
  for (const name of Object.keys(def.variants ?? {})) trials.push({ styles: [...plain, { variant: name }] });
  for (const styles of seen) trials.push({ styles });
  const found: ProgramUse[] = [];
  for (const trial of trials) {
    const st = resolveStyle(def, trial.styles, () => {}, game);
    const reduced = trial.reduced === true || st.reduced;
    const options: ConstructorParameters<typeof Builder>[0] = {
      def, look: lookUnder(game, def, st, looks), params: resolveParams(def, trial.params ? ends(def, trial.params) : st.params),
      intensity: trial.intensity === undefined ? st.intensity : resolveIntensity(trial.intensity), text: trial.bare ? '' : '1', seed: 1,
      density: 1, reduced, inputs: new Map(), aim: { target: trial.bare ? null : [1, 0] }, parts: st.parts, flash: st.flash,
      particleSize: st.particleSize,
    };
    let b = new Probe(options, game.sceneImage === true);
    try {
      if (reduced && def.reduced) def.reduced(b);
      else def.build(b);
      if (st.profileHidden) {
        const fallback = profileFallback(def, st, b.uses, (game.density ?? 1) * st.density, reduced, game.sceneImage === true);
        if (fallback) {
          b = new Probe({ ...options, parts: fallback.parts }, game.sceneImage === true);
          if (reduced && def.reduced) def.reduced(b);
          else def.build(b);
        }
      }
    } catch {
      // What it declared before it threw still counts.
    }
    found.push(...b.found);
  }
  return found;
}

/**
 * Every shader program a game's effects can need, each once, for a renderer to build before the first play
 * (Gl2Renderer.warm, ThreeRenderer.warm). It is made one effect at a time as it is read, so a renderer can spread the
 * work over several moments; `[...programsOf(game)]` gives the whole list, and the same game always gives the same
 * list in the same order.
 *
 * Found without being told: what each effect draws in a plain play and as each of its variants, and under every style
 * the game names where it can be seen: `styles`, `events`, `combos` and the theme's own event bindings, with the
 * blends, art styles, parameters and switched-off parts they ask for. With `sceneImage` the warps are listed, without
 * it the shapes that stand in for them. Not found: what a game asks for only as it plays (a play's own `blend` or
 * `theme`, a restyle). Name those blends in `o.blends` and every program is listed in them too; anything still
 * missing is built the first time it is drawn, as it always was.
 */
export function* programsOf(game: ProgramSource, o: WarmOptions = {}): Generator<ProgramUse, void, undefined> {
  game = profileOptions(game);
  const seen = seenStyles(game);
  const looks = new Map<string, Look>();
  const extra = (['multiply', 'screen'] as const).filter((blend) => o.blends?.includes(blend));
  const listed = new Set<string>();
  for (const def of game.effects) {
    for (const use of programsUnder(game, def, seen.get(def.id) ?? [], looks)) {
      // As it is drawn, and again in each blend asked for by name. A warp is never blended.
      const uses = use.shape?.warp ? [use] : [use, ...extra.filter((blend) => blend !== use.blend).map((blend) => ({ ...use, blend }))];
      for (const u of uses) {
        const key = programKey(u);
        if (listed.has(key)) continue;
        listed.add(key);
        yield u;
      }
    }
  }
}

/** What a drawing host's `warm` option asks its renderer to build: nothing when it is false, else programsOf(game). */
export function warmList(game: ProgramSource, warm: boolean | WarmOptions | undefined): Iterable<ProgramUse> {
  return warm === false ? [] : programsOf(game, typeof warm === 'object' && warm !== null ? warm : {});
}
