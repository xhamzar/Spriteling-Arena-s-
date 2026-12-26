// Automatic 3D is a frame choice. Never change the declaration, play clock, or allocation of particle slots.
import { maxOf } from './curve.ts';
import { reachKind } from './define.ts';
import type { FieldPath, FieldPathName } from './field-paths.ts';
import type { MarksItem, ShapeItem } from './frame.ts';
import { MARK_FLOATS } from './glsl.ts';
import { localFloor } from './ground.ts';
import type { Layer, Run } from './layers.ts';
import { markShape, pictureOf } from './part.ts';
import { hash01 } from './rng.ts';
import type { PartMods } from './style.ts';
import type { EffectDef, Look, Picture, RibbonSpec, ShapeDef, ShapeSpec, SimSpec, SpritesSpec } from './types.ts';
import { matterVolume, volumeLayer, type VOLUME_SHEETS } from './volume.ts';

export type Sequence = typeof VOLUME_SHEETS[number];
export interface Reach {
  fallback: ShapeDef;
  picture(name: Sequence): Picture | undefined;
  path(name: FieldPathName): FieldPath | undefined;
  /** Optional inspection hook. Called only when a matching layer submitted a draw. */
  used?(feature: 'layout' | 'flight' | 'sheet'): void;
}

type Drawing = ShapeSpec | SpritesSpec;
type Role = 'ground' | 'back' | 'rise' | 'front' | 'centre' | 'cluster';
export interface Plan {
  role: Role;
  sheet?: Sequence;
  launch?: NonNullable<SpritesSpec['flight']>;
  spread?: 'column' | 'shell' | 'burst' | 'cloud' | 'weather';
  /** An authored ellipse already includes a front-view perspective squash. */
  foreshortened?: boolean;
}

// Match complete words (including camel-case boundaries), not fragments such as "star" in "start".
const matter: readonly [RegExp, RegExp, Sequence][] = [
  [/^(flame|vapour|spray|glow)$/, /\bfire ?balls?\b/, 'fireball'],
  [/^(flame|vapour|glow)$/, /\b(embers?|cinders?)\b/, 'ember'],
  [/^(flame|vapour|glow)$/, /\b(fire|flames?|flames? tips?|blaze)\b/, 'flame'],
  [/^(fog|vapour|spray|drops|liquid|flame)$/, /\b(steam|vapou?r)\b/, 'steam'],
  [/^(fog|vapour|spray|drops|liquid)$/, /\b(mist|fog|wisps?|haze)\b/, 'wisp'],
  [/^(vapour|spray|debris|grains|vortex)$/, /\b(dust|powder|chalk)\b/, 'dust'],
  [/^(vapour|fog|flame|spray|debris)$/, /\bplumes?\b/, 'plume'],
  [/^(vapour|fog|flame|spray|debris)$/, /\b(smoke|billows?|clouds?)\b/, 'rolling-smoke'],
  [/^(vapour|fog)$/, /\bpuffs?\b/, 'puff'],
];
const sprays: readonly [RegExp, RegExp, FieldPathName | undefined][] = [
  [/^vortex$/, /\b(debris|motes?|sparks?|leaves|petals?|grit)\b/, 'vortex'],
  [/^(spray|debris|grains)$/, /\b(chips?|debris|fragments?|shards?|splinters?|grit|rocks?)\b/, 'debris'],
  [/^(spray|drops|liquid|bubbles)$/, /\b(fountain|jets?|splash|spray)\b/, 'fountain'],
  [/^(spray|debris|flame|motes|vapour|glow|trail)$/, /\b(sparks?|embers?|cinders?)\b/, 'sparks'],
  [/^(spray|drops|liquid|bubbles)$/, /\b(drops?|droplets?|beads?|drips?|bubbles?|confetti)\b/, undefined],
];
const graphic = /\b(rings?|bolts?|glyphs?|text|letters?|hud|icons?|runes?|lines?|outlines?|edges?|contours?|frames?|borders?)\b/;
const front = /\b(sparks?|embers?|cinders?|debris|chips?|shards?|splinters?|droplets?|drops?|spray|glints?|motes?|confetti|flecks?)\b/;
const back = /\b(halo|aura|glow|backdrop|backlight|bloom|radiance|wash|afterglow|haze|penumbra)\b/;
const smoke = /\b(smoke|steam|vapou?r|clouds?|billows?|plumes?|mist|dust|wisps?|puffs?)\b/;

// Keep individual specks close to the drawing that shed them. A named group of moving
// shapes can have a wider spread; never split the passes of a full-frame shader this way.
const loose = /\b(dust|powder|pollen|spores|grit|grains|silt|flakes|lint|crumbs|chips|shards|debris|splinters|flecks|specks|seeds|petals|embers|cinders|confetti|sparks|motes|fireflies|particles|glints|sparkles|twinkles|droplets|bubbles|drips|drops|spray|spatter|fizz|snow|rain|feathers)$/;
const flocks = /\b(birds|bats|gnats|flies|midges|bugs|moths|fish|crows|bees|doves|scouts|leaders|followers|outriders|stragglers|swarm|flock|shoal)$/;
const clouds = /^(motes|glints|flock|orbit|bubbles|drops|vapour|fog|grains|debris|spray|flame|vortex)$/;
function scatter(kind: string, name: string, s: SpritesSpec) {
  if (s.pull || s.each || s.velocityStretch || s.from?.shape === 'arc' || s.from?.shape === 'line'
    || (s.count ?? Infinity) <= 1 || /\b(frame|rim|edge|tip|outline|border|seam|ring|contact|surface)\b/.test(name)) return false;
  if (!loose.test(name) && !(kind === 'flock' && flocks.test(name))
    && !(clouds.test(kind) && /\b(stars|pearls|beads|crystals|leaves|puffs|wisps|tufts|fluff|kernels|sand|chaff|mist|haze|billows|plumes|clouds)$/.test(name))) return false;
  const from = s.from;
  return maxOf(s.speed ?? 0) > 0 || !!(from && (from.shape === 'box' ? from.w > 0 : 'r' in from && from.r > 0));
}

// Never promote a field to a CPU emitter.
function spreadFor(def: EffectDef, kind: string, name: string, s: SpritesSpec): Plan['spread'] {
  const from = s.from;
  if (s.pull || s.velocityStretch) return;
  if (from?.shape === 'line' || from?.shape === 'arc') {
    // A directed impact can shed particles from its edge, but a repeating tracer belongs on it.
    if (kind === 'rings' && def.category === 'impact' && def.timing === 'once' && !s.loop && s.rate === undefined
      && (s.count ?? 0) > 1 && Number.isFinite(s.count) && Number.isFinite(s.emit ?? 0) && Number.isFinite(s.dir)
      && !s.each && s.orbit === undefined && maxOf(s.speed ?? 0) > 0
      && (typeof s.gravity === 'number' ? s.gravity > 0 : (s.gravity?.[1] ?? 0) < 0)
      && ((from.shape === 'arc' && name === 'droplets' && s.sprite === 'drop')
        || (from.shape === 'line' && name === 'sparks' && s.sprite === 'spark'))) return 'cloud';
    return;
  }
  // Weather curtains often use `each` to clip the edges. Keep that clipping and
  // give each streak a fixed depth instead of launching it towards the camera.
  if (def.category === 'weather' && from?.shape === 'box' && from.w > 0 && !s.orbit
    && /\b(rain|drops|snow|streaks|splashes)$/.test(name) && (s.sprite === 'streak' || s.sprite === 'drop' || name === 'splashes')) return 'weather';
  if (from?.shape === 'box' && from.w > 0 && !s.each && !s.orbit
    && /^(glow|rim|vortex|motes)$/.test(kind) && /^(heal|buff|status|holy|portal|summon|aura)$/.test(def.category)
    && /^(motes?|crosses|sparks?|embers?|particles?|glints?)$/.test(name)) return 'column';
  if (from?.shape === 'ring' && !from.at && !s.each && def.category === 'shield'
    && /^(twinkles|sparks|shards|glints|motes)$/.test(name)) return 'shell';
  if (def.category === 'explosion' && /^(fire ?balls?|debris|smoke|embers?|sparks?|shards?)$/.test(name)
    && maxOf(s.speed ?? 0) > 0 && !from?.at && from?.shape !== 'box') return 'burst';
}

// Only standalone contact primitives go on the floor. A shadow can also be projected onto a
// wall or a prop: keep the projection parallel to its receiver, just behind the caster.
function surfaceRole(def: EffectDef, kind: string, name: string, shape: ShapeDef, spec: ShapeSpec): Role | undefined {
  if (kind === 'sky') return;
  const primitive = /^(disc|ring|solid-ring|shockfront|glow)$/.test(shape.name);
  if (primitive && /^(ground (ring|disc|shadow)|shock ?wave( disc)?|scorch( mark)?|shadow|contact shadow|cast shadow)$/.test(name)) return 'ground';
  if (primitive && /^(creep|growth|peel|liquid|shadow|rings|debris|vapour|spray|flame)$/.test(kind)
    && /^(puddle|ground (glow|pool|pulse)|floor (glow|ring|shadow)|foot shadow|scorch (ring|disc)|burn mark|crater|ground contact)$/.test(name)) return 'ground';
  if (kind === 'creep' && ((name === 'pits' && shape.name === 'pitting') || (name === 'splash' && shape.name === 'ring'))) return 'ground';
  if (kind === 'growth' && primitive && name === 'roots' && def.category === 'nature') return 'ground';
  if (kind === 'rings' && def.category === 'jump' && name === 'ring' && (primitive || /^(stomp|air)-ring$/.test(shape.name))) return 'ground';
  if (spec.p?.pass !== undefined || spec.p?.layer !== undefined || spec.p?.part !== undefined || spec.p?.mode !== undefined) return;
  if (/^(shadow|sweep|deform|peel|figure|debris|growth|liquid|glow|lightcast)$/.test(kind)
    && /^(shadow|shadows|penumbra|cast shadow|foot shadows|main shadow|second shadow)$/.test(name)) return 'back';
  if (/^(glow|rim|lightcast|lamprow|glints|rings|sweep|orbit|bubbles|flock|figure|shadow|echo)$/.test(kind)
    && /^(halo|halos|aura|backlight|backdrop|afterglow|bloom|radiance|spill|back glow|haze|glare|lamplight|backwash)$/.test(name)) return 'back';
  if (/^(fog|vapour)$/.test(kind) && !/^(billow|smoke-bank|fireball|flame|licking-fire)$/.test(shape.name)) {
    if (/^(near|front|crossing|low) (mist|fog|bank|veil)$/.test(name)) return 'front';
    if (/^((far|back|high|sea|valley) )?(mist|fog|haze|veil|bank|fog bank|fog veil)$/.test(name)) return 'back';
  }
}

export function infer(def: EffectDef, spec: Drawing, look: Look, part?: PartMods, shape?: ShapeDef, field = false): Plan | undefined {
  const kind = reachKind(def) ?? '';
  if ((!kind && def.category !== 'shield' && def.category !== 'explosion' && def.category !== 'weather') || !spec.name || spec.depthLayout === false || part?.depthLayout === false || spec.space === 'ground' || spec.sheet
    || look.theme.pixel || look.solid || look.outline || look.mark !== undefined || look.blend === 'multiply' || look.blend === 'screen'
    || /^(hud|glyph|transition|wash|jolt|trace|pathpulse|shimmer)$/.test(kind) || /^(ui|text|screen|transition)$/.test(def.category)) return;
  if (shape && 'facing' in spec && spec.facing !== undefined) return;
  const name = spec.name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  const s = 'sprite' in spec ? spec : undefined;
  if (s && (s.flight || s.flat || s.world || s.depth || s.depthOffset !== undefined || pictureOf(s.sprite, look))) return;
  if (kind !== 'sky' && s && !field && s.particles3d !== false && part?.particles3d !== false) {
    const spread = spreadFor(def, kind, name, s);
    if (spread) return { role: 'centre', spread };
  }
  if (!kind) return;
  if (shape && !('sprite' in spec)) {
    const role = surfaceRole(def, kind, name, shape, spec);
    if (role === 'ground' && (name === 'roots' || (name === 'ring' && def.category === 'jump'))) return { role, foreshortened: true };
    if (role) return { role };
  }
  // Ring-bound flecks must follow the pulse. Free ejecta, unlike its artwork, can leave the plane.
  const canScatter = kind !== 'sky' && s && !field && s.particles3d !== false && part?.particles3d !== false
    && !graphic.test(name) && scatter(kind, name, s);
  if (kind === 'rings') {
    if (!canScatter || !s || s.orbit || s.from?.shape === 'ring') return;
    if (maxOf(s.speed ?? 0) > 0) {
      if (/\b(dust|sparks|chips|crumbs|confetti|debris|splinters|shards|grit|spray|droplets|bubbles|motes)$/.test(name)) return { role: 'centre', spread: 'cloud' };
      if (/\b(embers|cinders)$/.test(name) && (!s.from || s.from.shape === 'disc' || s.from.shape === 'point')
        && (typeof s.gravity === 'number' ? s.gravity < 0 : (s.gravity?.[1] ?? 0) > 0)) return { role: 'centre', spread: 'cloud' };
    } else if (def.timing === 'sustained' && s.loop !== false && s.when !== 'stop' && (s.rate ?? 0) > 0
      && name === 'motes' && s.sprite === 'mote' && s.from?.shape === 'disc' && s.from.r > 0
      && (typeof s.speed === 'number' ? s.speed === 0 : !s.speed || (s.speed[0] === 0 && s.speed[1] === 0))) {
      // A stationary cloud keeps its seeded depth until release, with no additional velocity.
      return { role: 'centre', spread: 'cloud' };
    }
    return;
  }
  if (graphic.test(name)) return;
  const mark = s && markShape(s.sprite, look);
  const soft = shape ? /^(billow|smoke-bank|fireball|flame|licking-fire)$/.test(shape.name)
    : mark === 'smoke' || (mark === 'glow' && /\bember glow\b/.test(name));
  // A falling puff is often a solid object (snow, hail or a projectile), not an upright plume.
  if (soft && s && (typeof s.gravity === 'number' ? s.gravity > 0 : (s.gravity?.[1] ?? 0) < 0)) return;
  // A travelling billow can be a coil drawn into a target, not a rising column. Replacing
  // its animated lighting with a smoke volume loses the bright body of the cloud.
  if (kind === 'vapour' && shape?.name === 'billow' && 'pos' in spec && typeof spec.pos === 'function') return;
  // Tagged sprays can be directional impacts. Keep their dust attached to the spray.
  if (!def.kind && kind === 'spray' && soft && /\bdust\b/.test(name)) return;
  if (soft && spec.volumetric !== false && part?.volumetric !== false && !s?.each && !s?.velocityStretch) {
    const sheet = matter.find(([k, words]) => k.test(kind) && words.test(name))?.[2];
    if (sheet) return { sheet, role: /^(fireball|flame|ember)$/.test(sheet) ? 'centre' : 'rise' };
  }
  if (s && !s.each && !s.pull && s.particles3d !== false && part?.particles3d !== false
    && (!s.from || s.from.shape === 'point' || s.from.shape === 'disc') && !/^(ring|square|cross|star|smoke)$/.test(mark!)) {
    const row = sprays.find(([k, words]) => k.test(kind) && words.test(name));
    if (row && (maxOf(s.speed ?? 0) > 0 || s.orbit !== undefined)) {
      const [x, y] = s.from?.at ?? [0, 0];
      const path = s.orbit !== undefined && row[2] !== 'vortex' ? undefined : row[2];
      return { role: 'front', launch: { from3d: { shape: 'sphere', at: [x, y, 0], r: s.from?.shape === 'disc' ? s.from.r : 0 },
        path, pathScale: Math.min(def.extent * .18, maxOf(s.speed ?? 1) * maxOf(s.life) * .25) } };
    }
  }
  if (canScatter) return { role: 'centre', spread: 'cloud' };
  if (shape && 'pos' in spec && spec.pos && spec.p?.pass === undefined && spec.p?.layer === undefined
    && ((kind === 'flock' && flocks.test(name))
      || (/^(glow|glints|motes|orbit|bubbles|drops|vapour|fog|grains|debris|spray)$/.test(kind)
        && /\b(bubbles|pearls|wisps|clouds|glints|sparkles|fireflies|flakes|spores|petals|drops|droplets|specks|moths|stars|lights|embers|motes|grains|chips|shards)$/.test(name)))) return { role: 'cluster' };
  if (soft && smoke.test(name)) return { role: 'rise' };
  if (back.test(name) && (shape?.name === 'glow' || mark === 'glow' || mark === 'smoke')) return { role: 'back' };
  if (s && front.test(name) && mark !== 'smoke' && mark !== 'ring' && !s.pull) return { role: 'front' };
}

// The splash simulation draws fixed spots. Map its marks before projection,
// using x rather than their changing draw order so they stay put as others fade.
export function weatherSpots<S>(spec: SimSpec<S>, make: (s: SimSpec<S>) => Layer, width: number, look: Look, part?: PartMods): Layer {
  if (!(width > 0) || part?.depthLayout === false || part?.particles3d === false || look.theme.pixel || look.solid || look.outline || look.mark !== undefined) return make(spec);
  let active: Run | undefined, floor: number | undefined;
  const layer = make({ ...spec, draw(state, pen, t, io) {
    if (!active) return spec.draw(state, pen, t, io);
    const seed = active.seed;
    spec.draw(state, { mark(m) {
      pen.mark({ ...m, y: (hash01(seed, m.x) - .5) * width, z: floor ?? m.y });
    } }, t, io);
  } });
  return { ...layer, draw(run) {
    const f = run.frame;
    if (!f.reach || f.flatParticles || run.depthLayout === false || run.reduced || f.clip || f.blend) return layer.draw(run);
    const p = run.place(true, true), first = f.markCount;
    floor = !look.floor && f.contact ? localFloor(f.contact, p, run.ox, run.oy, run.oz) : undefined;
    active = run;
    try { layer.draw(Object.create(run, { place: { value: () => p } })); } finally { active = undefined; }
    if (f.markCount > first) f.reach.used?.('layout');
  } };
}

// Bow flexible paths only. The core and its trim share the same profile; world trails already
// have the game's position history, and contour lines must stay registered to their artwork.
export function ribbonDepth(def: EffectDef, spec: RibbonSpec, look: Look, part?: PartMods): boolean {
  if (!spec.name || spec.space === 'ground' || spec.world || spec.depthLayout === false || part?.depthLayout === false
    || look.theme.pixel || look.solid || look.outline || look.mark !== undefined || look.blend === 'multiply' || look.blend === 'screen'
    || /^(ui|text|screen|transition)$/.test(def.category)) return false;
  const kind = reachKind(def), name = spec.name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  if (kind === 'cord') return /\b(cords?|leads?|threads?|strings?|cables?|ropes?|tethers?|straps?|loops?|twine|braids?|strands?|fibres?|fibers?|yarn|filaments?|leash|bindings?|whipping)$/.test(name);
  if (kind === 'strips') return /\b(strips?|ribbons?|streamers?|tails?|threads?|tendrils?|cloth|hems?|scarves|flags?|pennants?|gusts?|wisps?|airflow|wind|breeze|trails?|silk|lining|folds|pleats)$/.test(name);
  if (kind === 'trail') return /\b(trails?|ribbons?|wakes?|streaks?|slipstream|filaments?|threads?|strands?|corona|vortex|tails?)$/.test(name);
  return /^(sweep|vortex|orbit|wave|peel|flame|vapour|fog|flock)$/.test(kind ?? '')
    && /\b(trails?|ribbons?|streamers?|wisps?|swoosh|slipstream|tendrils?|gusts?|whirls?|spirals?|vortex|plumes?)$/.test(name);
}

// Keep the reference plane fixed as the camera turns. The normal of a billboard would give no parallax.
function layout(run: Run, plan: Plan, extent: number, order: number, draw: () => void) {
  const { ox, oy, oz, view, frame } = run;
  const before = frame.items.length, marks = frame.markCount;
  const offset = Math.min(3, extent) * run.s * (1 + .025 * Math.min(6, order));
  const z = offset * (plan.role === 'cluster' ? (hash01(run.seed, order, 734) - .5) * .34
    : plan.role === 'front' ? .046 : plan.role === 'back' ? -.065 : plan.role === 'rise' ? -.05 : 0);
  const y = plan.role === 'rise' ? offset * .012 : 0;
  run.ox += y * view.groundN[0] - z * view.groundY[0];
  run.oy += y * view.groundN[1] - z * view.groundY[1];
  run.oz += y * view.groundN[2] - z * view.groundY[2];
  try { draw(); } finally { run.ox = ox; run.oy = oy; run.oz = oz; }
  if (frame.items.length > before || frame.markCount > marks) {
    if (plan.role !== 'centre') frame.reach?.used?.('layout');
    if ((plan.launch || plan.spread) && !frame.flatParticles) frame.reach?.used?.('flight');
  }
}

/** One independent box per emitter, not one per particle. Split the mark run in place, without
 * reordering translucent marks or taking a second share of the particle budget. */
function puffVolume(spec: SpritesSpec, picture: Picture, fallback: ShapeItem) {
  const matter = matterVolume({ name: spec.name, color: 'primary', size: 1, material: spec.material }, fallback.def, picture);
  if (!matter) return;
  let selected: MarksItem;
  const promote = volumeLayer(matter, { spatialPos: true, draw(run) { run.frame.items.push(selected); } }, fallback);
  return (run: Run, first: number) => {
    const f = run.frame, batch = f.items[first];
    if (batch?.kind !== 'marks' || !batch.tex?.matter || f.volumeStart === undefined || f.volumeSlots === undefined) return;
    let pick = batch.first, area = 0;
    for (let j = batch.first; j < batch.first + batch.count; j++) {
      const o = j * MARK_FLOATS;
      const size = Math.hypot(f.marks[o+4]!, f.marks[o+5]!, f.marks[o+6]!) * Math.hypot(f.marks[o+8]!, f.marks[o+9]!, f.marks[o+10]!);
      if (size > area) { area = size; pick = j; }
    }
    f.items.pop();
    if (pick > batch.first) f.items.push({ ...batch, count: pick - batch.first });
    selected = { ...batch, first: pick, count: 1 };
    const o = pick * MARK_FLOATS;
    fallback.t[1] = f.marks[o+19]!; fallback.t[2] = f.marks[o+18]!; fallback.t[3] = f.marks[o+15]!;
    promote.draw(run);
    if (f.items.at(-1) === selected) {
      f.items.length = first;
      f.items.push(batch);
      return;
    }
    const rest = batch.first + batch.count - pick - 1;
    if (rest) f.items.push({ ...batch, first: pick + 1, count: rest });
  };
}

/** Compile an alternate only on demand. The original layer remains the budget owner. */
export function automaticLayer(flat: Layer, def: EffectDef, spec: Drawing, look: Look, part: PartMods | undefined,
  order: number, make: (plan: Plan, picture?: Picture) => Layer, shape?: ShapeDef, fallback?: (shape: ShapeDef) => ShapeItem): Layer {
  let plan: Plan | undefined | null, alt: Layer | undefined, source: Picture | undefined;
  let promote: ReturnType<typeof puffVolume>;
  return { particles: flat.particles, draw(run) {
    const f = run.frame, reach = f.reach;
    if (!reach || run.depthLayout === false || run.reduced || f.clip || f.blend) return flat.draw(run);
    if (plan === undefined) plan = infer(def, spec, look, part, shape, !shape && !fallback) ?? null;
    if (!plan) return flat.draw(run);
    // Authored centres take precedence over inferred shifts and ground placement. A moving
    // centre may switch between pairs and triples, so use this frame's sample just once.
    const pos = flat.shapePos?.(run);
    if (pos?.length === 3) return flat.draw(run, pos);
    const rule = plan;
    layout(run, rule, def.extent, order, () => {
      const pic = (shape || fallback) && rule.sheet ? (look.pictures?.[rule.sheet] ?? reach.picture(rule.sheet)) : undefined;
      const picture = pic?.matter && pic.volumeSequence === rule.sheet ? pic : undefined;
      const flight = (rule.launch || rule.spread) && !f.flatParticles;
      if (!picture && !flight && rule.role !== 'ground') return flat.draw(run, pos);
      if (!alt || source !== picture) {
        source = picture;
        alt = make(rule, picture);
        promote = picture && fallback && 'sprite' in spec ? puffVolume(spec, picture, fallback(reach.fallback)) : undefined;
      }
      if (alt.particles && flat.particles) {
        alt.particles.limit = flat.particles.limit;
        alt.particles.candidates = flat.particles.candidates;
        alt.particles.level = flat.particles.level;
      }
      const first = f.items.length;
      alt.draw(run, pos);
      if (picture && f.items.length > first) {
        reach.used?.('sheet');
        promote?.(run, first);
      }
    });
  } };
}
