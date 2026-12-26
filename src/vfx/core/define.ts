// defineEffect and defineShape check a definition once, at import, so a broken effect fails loudly in the
// factory tools and never inside a running game.
import type { EffectDef, ShapeDef, Timing } from './types.ts';
import { roleData } from './role-data.ts';
import { kindData } from './kind-data.ts';

/** The effect categories. An effect id starts with one of these. */
export const CATEGORIES = [
  'impact', 'explosion', 'slash', 'projectile', 'muzzle', 'beam', 'pickup', 'reward', 'heal', 'buff', 'debuff',
  'shield', 'aura', 'spawn', 'death', 'portal', 'teleport', 'summon', 'charge', 'dash', 'jump', 'footstep',
  'trail', 'fire', 'smoke', 'water', 'ice', 'lightning', 'wind', 'earth', 'poison', 'holy', 'shadow', 'arcane',
  'nature', 'weather', 'ambient', 'light', 'screen', 'transition', 'ui', 'text', 'status', 'celebration',
  'vehicle', 'destruction', 'liquid', 'energy', 'tech', 'cosmic', 'signature',
] as const;

const TIMINGS: readonly Timing[] = ['once', 'loop', 'sustained', 'reactive', 'transition'];
/** The longest `release` and `attack`, in seconds. The player holds a definition that skipped this check to it too. */
export const MAX_FADE = 10;
const ID = /^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$/;

export function effectProblems(def: EffectDef): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, message: string): void => {
    if (!ok) problems.push(message);
  };
  need(ID.test(def.id), 'id must look like "category.kebab-name"');
  need(def.id.split('.')[0] === def.category, 'id must start with its category');
  need((CATEGORIES as readonly string[]).includes(def.category), `category "${def.category}" is not in CATEGORIES`);
  need(def.title.length >= 3 && def.title.length <= 40, 'title must be 3 to 40 characters');
  need(def.use.length >= 30 && def.use.length <= 240, '"use" must be one sentence of 30 to 240 characters');
  need(def.find.en.length >= 3, 'find.en needs at least three search phrases');
  need(def.find.zh.length >= 2, 'find.zh needs at least two search phrases');
  need(TIMINGS.includes(def.timing), 'timing is not one of the five modes');
  need(def.duration > 0 && def.duration <= 30, 'duration must be between 0 and 30 seconds');
  need(def.peakAgeSec === undefined || (typeof def.peakAgeSec === 'number' && Number.isFinite(def.peakAgeSec) && def.peakAgeSec >= 0 && def.peakAgeSec <= def.duration), 'peakAgeSec must be between 0 and duration');
  need(def.extent > 0 && def.extent <= 40, 'extent must be between 0 and 40 units');
  need(def.extentMax === undefined || (def.extentMax >= def.extent && def.extentMax <= 40), 'extentMax must be at least extent and at most 40 units');
  const cyclic = def.timing === 'loop' || def.timing === 'sustained' || def.timing === 'reactive';
  need(!cyclic || (def.release !== undefined && def.release > 0), 'loop, sustained and reactive effects need a release time');
  need(def.release === undefined || (def.release > 0 && def.release <= MAX_FADE), `release must be more than 0 and at most ${MAX_FADE} seconds`);
  need(def.attack === undefined || (def.attack >= 0 && def.attack <= MAX_FADE), `attack must be between 0 and ${MAX_FADE} seconds`);
  const variants = Object.keys(def.variants ?? {});
  need(variants.length <= 12, 'at most 12 variants');
  for (const name of variants) {
    const v = def.variants?.[name];
    need(/^[a-z][a-zA-Z0-9]*$/.test(name), `variant "${name}" must be camelCase`);
    need(typeof v?.about === 'string' && v.about.length >= 8, `variant "${name}" needs an "about" sentence`);
    need(v?.variant === undefined, `variant "${name}" cannot name another variant`);
  }
  // The keyword fields (all optional): a kind name, object part names, former ids.
  need(def.kind === undefined || (typeof def.kind === 'string' && /^[a-z][a-z0-9]*$/.test(def.kind)), 'kind must be a kind id such as "glow" (kinds/<kind>.json)');
  const objects: unknown = def.objects;
  need(objects === undefined || (Array.isArray(objects) && objects.every((n) => typeof n === 'string' && /^[a-z][a-zA-Z0-9]*$/.test(n)) && new Set(objects).size === objects.length),
    'objects must be a list of distinct part names');
  const aliases: unknown = def.aliases;
  need(aliases === undefined || (Array.isArray(aliases) && aliases.every((a) => typeof a === 'string' && ID.test(a) && a !== def.id) && new Set(aliases).size === aliases.length),
    'aliases must be distinct former ids like "category.kebab-name", other than the id');
  if (def.aliasVariants !== undefined) need(!!def.aliasVariants && typeof def.aliasVariants === 'object' && !Array.isArray(def.aliasVariants)
    && Object.entries(def.aliasVariants).every(([id, name]) => Array.isArray(aliases) && aliases.includes(id) && variants.includes(name)),
    'aliasVariants must map former ids to declared variants');
  const names = Object.keys(def.params);
  // Every effect is fully customisable, so it declares many parameters; the cap only keeps `info` readable.
  need(names.length <= 24, 'at most 24 parameters');
  for (const name of names) {
    const p = def.params[name];
    if (!p) continue;
    need(/^[a-z][a-zA-Z0-9]*$/.test(name), `parameter "${name}" must be camelCase`);
    need(p.min < p.max && p.default >= p.min && p.default <= p.max, `parameter "${name}" needs min < max and a default in range`);
    need(p.about.length >= 8, `parameter "${name}" needs a description`);
  }
  return problems;
}

// An index can load after an individual module. Key late assignments by definition, not id: a custom
// effect with the same id must not inherit data from an unrelated index.
const registered = new WeakMap<EffectDef, NonNullable<EffectDef['roles']>>();

const tagged = new WeakMap<EffectDef, string>();

/** Only reach uses the bridge. Keep def.kind itself authored, including when tools inspect a loaded index. */
export function reachKind(def: EffectDef): string | undefined {
  return def.kind ?? tagged.get(def) ?? kindData[def.id];
}

/** Attach registry metadata without replacing a frozen module export. Explicit author fields take precedence. */
export function withRoles(def: EffectDef, roles: EffectDef['roles'], kind?: string): EffectDef {
  if (roles) registered.set(def, Object.freeze(roles));
  const entry = !roles || def.roles ? def : Object.freeze({ ...def, roles }); // a definition that skipped defineEffect
  if (kind && !def.kind) tagged.set(entry, kind);
  return entry;
}

/** Declare an effect. Parameter names are inferred, so `fx.p.<name>` is typed inside build. */
export function defineEffect<K extends string>(def: EffectDef<K>): EffectDef {
  const plain = def as unknown as EffectDef;
  const problems = effectProblems(plain);
  if (problems.length > 0) throw new Error(`Effect "${def.id}": ${problems.join('; ')}`);
  if (Object.isExtensible(plain) && !Object.hasOwn(plain, 'roles')) {
    // Non-enumerable so serialising an effect or copying its own options stays unchanged.
    Object.defineProperty(plain, 'roles', { get: () => registered.get(plain) ?? roleData[plain.id] });
  }
  return Object.freeze(plain);
}

/**
 * Effects by id, and by each former id (EffectDef.aliases) that no effect has as its own id: what a play, a binding
 * or a style that names an effect finds. Of two effects with one id the last given wins, as a later copy replaces an
 * earlier one; of two claiming one former id, the first.
 */
export function effectsById(defs: readonly EffectDef[]): Map<string, EffectDef> {
  const byId = new Map<string, EffectDef>();
  for (const def of defs) byId.set(def.id, def);
  const live = new Set(byId.keys());
  for (const def of defs) {
    for (const alias of Array.isArray(def.aliases) ? def.aliases : []) {
      if (typeof alias === 'string' && !live.has(alias) && !byId.has(alias)) byId.set(alias, def);
    }
  }
  return byId;
}

export function defineShape(def: ShapeDef): ShapeDef {
  if (!/^[a-z][a-z0-9-]*$/.test(def.name)) throw new Error(`Shape "${def.name}": name must be kebab case`);
  if (Object.keys(def.params).length > 16) throw new Error(`Shape "${def.name}": at most 16 parameters`);
  if (!def.glsl.includes(def.warp ? 'vec2 warp(' : 'vec4 shape(')) {
    throw new Error(`Shape "${def.name}": glsl must define ${def.warp ? 'vec2 warp(vec2 uv)' : 'vec4 shape(vec2 uv)'}`);
  }
  return Object.freeze(def);
}
