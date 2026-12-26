// Convert a three.js object into ordinary player options. The host uses the game's THREE, never a second copy.
import type * as T from 'three';
import { compose, Group, Groups, sequence } from '../../core/compose.ts';
import { effectsById } from '../../core/define.ts';
import { describeEffect } from '../../core/describe.ts';
import type { DrawItem } from '../../core/frame.ts';
import type { projectedPlayer, Projection } from '../../core/player.ts';
import { resolveParams, resolveStyle, sharedChain } from '../../core/resolve.ts';
import type { Binding, EffectDef, Handle, PlayOptions, Step } from '../../core/types.ts';

export interface ThreeObjectOptions {
  target: T.Object3D;
  /** Default: bottom centre for ground layers and feet-up dissolves, box centre otherwise. */
  anchor?: 'center' | 'base' | 'top';
  /** Multiplies the starting box coverage, before the play's scale. */
  fit?: number;
  /** Use material colours by default for death and destruction only. Explicit play palettes still win. */
  tint?: boolean;
  /** Hide immediately, on a signal, or wipe towards that signal. Only the game shows the object again. */
  hide?: boolean | string | { on: string; wipe: 'up' | 'down' };
}

export interface ThreePlayOptions extends PlayOptions {
  /** Place, follow, fit and colour this play from a mesh or group instead of supplying a point. */
  object?: T.Object3D | ThreeObjectOptions;
}

type Player = ReturnType<typeof projectedPlayer>;
export interface ThreePlayer extends Player {
  play(effect: string | EffectDef, options?: ThreePlayOptions): Handle;
  cue(event: string, options?: ThreePlayOptions): Handle;
  compose(steps: readonly Step[], shared?: ThreePlayOptions): Handle;
  sequence(steps: readonly Step[], shared?: ThreePlayOptions): Handle;
}

type BoundsLib = Pick<typeof T, 'Vector3'> & Partial<Pick<typeof T, 'Box3' | 'Plane'>>;
type ClippingRenderer = Pick<T.WebGLRenderer, 'localClippingEnabled'>;

// More than one host can draw into the same renderer.
const clipping = new WeakMap<ClippingRenderer, { count: number; previous: boolean }>();

function isAncestor(ancestor: T.Object3D, node: T.Object3D): boolean {
  for (let cur: T.Object3D | null = node; cur; cur = cur.parent) if (cur === ancestor) return true;
  return false;
}

function overlaps(a: T.Object3D, b: T.Object3D): boolean {
  return isAncestor(a, b) || isAncestor(b, a);
}

function clipMeshes(target: T.Object3D, plane: T.Plane, webgl: ClippingRenderer, owner: () => void,
  activeMeshes: Map<T.Mesh, () => void>) {
  const originals = new Map<T.Mesh, T.Mesh['material']>();
  const copies = new Map<T.Material, T.Material>();
  function clipped(material: T.Material): T.Material {
    let copy = copies.get(material);
    if (!copy) {
      copy = material.clone();
      copy.clippingPlanes = [...(copy.clippingPlanes ?? []), plane];
      copies.set(material, copy);
    }
    return copy;
  }
  target.traverse(child => {
    const mesh = child as T.Mesh;
    if (!mesh.isMesh) return;
    const { material } = mesh;
    originals.set(mesh, material);
    activeMeshes.set(mesh, owner);
    mesh.material = Array.isArray(material) ? material.map(clipped) : clipped(material);
  });
  const state = clipping.get(webgl) ?? { count: 0, previous: webgl.localClippingEnabled };
  clipping.set(webgl, state);
  state.count++;
  webgl.localClippingEnabled = true;
  return () => {
    for (const [mesh, original] of originals) {
      mesh.material = original;
      if (activeMeshes.get(mesh) === owner) activeMeshes.delete(mesh);
    }
    if (--state.count === 0) {
      webgl.localClippingEnabled = state.previous;
      clipping.delete(webgl);
    }
    for (const copy of copies.values()) copy.dispose();
  };
}

function palette(target: T.Object3D): string[] {
  const colors = new Set<string>();
  target.traverse(child => {
    const mesh = child as T.Mesh;
    if (!mesh.isMesh || colors.size >= 3) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const { color, emissive } = m as T.MeshStandardMaterial;
      if (color?.isColor) colors.add('#' + color.getHexString());
      if (emissive?.isColor && emissive.getHex() !== 0) colors.add('#' + emissive.getHexString());
      if (colors.size >= 3) break;
    }
  });
  return [...colors].slice(0, 3);
}

type Span = number | { width: number; height: number } | { diameter: number };

type Bounds = { radius: number; toCenter: number; height: number };

/** Projected plays are the handles returned by the player. Keep depth metadata out of core frames. */
export function objectDepth() {
  const live = new Map<Handle, Bounds>(), pulls = new Map<DrawItem, number>();
  const syncs = new Set<() => void>();
  return {
    live, pulls, syncs,
    begin(base: Projection | undefined, enabled: boolean): Projection | undefined {
      for (const fn of syncs) fn();
      pulls.clear();
      for (const [h, b] of live) {
        if (!h.alive) { live.delete(h); continue; }
        if (h instanceof Group) {
          for (const m of (h as unknown as { members?: readonly Handle[] }).members ?? []) {
            if (m.alive && !live.has(m)) live.set(m, b);
          }
        }
      }
      if (!enabled || !live.size) return base;
      let start = 0, marks = 0, verts = 0;
      return {
        clear() { base?.clear(); }, retire(play, now) { base?.retire?.(play, now); },
        layer(play, use, i, first) { base?.layer(play, use, i, first); },
        draw(play) {
          base?.draw(play);
          const { items, markCount, vertCount } = play.frame;
          const p = play as typeof play & Handle & { row?: Handle };
          const bounds = live.get(p) ?? (p.row ? live.get(p.row) : undefined);
          // A base anchor can put the billboard farther away than the centre of the box.
          const pull = bounds ? bounds.radius + Math.max(0, bounds.toCenter * play.view.normal[1]) : 0;
          // The core can append marks or ribbon vertices to the preceding play's last batch.
          // Split only where the depth changes, in either direction, before another play can append.
          const last = items[start - 1];
          if (last && (last.kind === 'marks' || last.kind === 'ribbon') && (pulls.get(last) ?? 0) !== pull) {
            const first = last.kind === 'marks' ? marks : verts;
            const count = last.first + last.count - first;
            if (count > 0) {
              last.count -= count;
              items.splice(start, 0, { ...last, first, count });
            }
          }
          if (pull > 0) for (let i = start; i < items.length; ++i) {
            const item = items[i]!;
            if (item.kind === 'ribbon' || (!item.lying && !(item.kind === 'shape' && item.screen))) pulls.set(item, pull);
          }
          start = items.length; marks = markCount; verts = vertCount;
        },
      };
    },
  };
}

/** Visible body dimensions in world units at scale 1. A single span fits the larger side. */
export function objectOptions(THREE: BoundsLib, options: ThreePlayOptions, span: Span, grounded = false,
  tint = false, bounds?: Bounds, wipeCamera?: T.Camera): PlayOptions {
  if (!options.object) return options;
  if (!THREE.Box3) throw new TypeError('OpenVFX: object needs THREE.Box3. Pass the full three.js namespace to mountThree.');
  const { object, ...o } = options;
  const spec: ThreeObjectOptions = 'isObject3D' in object ? { target: object } : object;
  const { target, anchor = grounded ? 'base' : 'center', fit = 1, hide } = spec;
  const box = new THREE.Box3(), point = new THREE.Vector3();
  target.updateWorldMatrix(true, false);
  box.setFromObject(target);
  const size = box.getSize(point);
  if (bounds) { bounds.radius = size.length() / 2; bounds.height = size.y; }
  // Cover both axes without stretching the artwork. A sphere must also enclose the box corners.
  const coverage = typeof span === 'number' ? Math.max(size.x, size.y) / span
    : 'diameter' in span ? size.length() / span.diameter
    : Math.max(size.x / span.width, size.y / span.height);
  if (coverage > 0 && Number.isFinite(coverage)) o.scale = coverage * fit * (o.scale ?? 1);
  // A rising billboard starts at the near face, not halfway through the box. Fit its vertical
  // travel to the projected height of that face without narrowing the seam on a wide target.
  let dx = 0, dz = 0;
  if (wipeCamera && anchor === 'base' && typeof span === 'object' && 'height' in span && coverage > 0) {
    wipeCamera.updateWorldMatrix(true, false);
    const e = wipeCamera.matrixWorld.elements;
    const x = e[8], z = e[10];
    const distance = Math.min(x ? size.x / Math.abs(x) : Infinity, z ? size.z / Math.abs(z) : Infinity) / 2;
    if (Number.isFinite(distance)) { dx = x * distance; dz = z * distance; }
    const sy = Math.abs(e[5]) * size.y / (span.height * coverage);
    if (sy > 0) o.stretch = [o.stretch?.[0] ?? 1, (o.stretch?.[1] ?? 1) * sy];
  }
  const edge = () => anchor === 'base' ? box.min.y : anchor === 'top' ? box.max.y : point.y;
  if (box.isEmpty()) point.setFromMatrixPosition(target.matrixWorld);
  else box.getCenter(point);
  o.x = point.x + dx; o.y = box.isEmpty() ? point.y : edge(); o.z = point.z + dz;
  // A single mesh already has local bounds. Transform those eight corners, not its vertices. For a group,
  // follow its measured centre and retain the starting height rather than walking all the children again.
  const mesh = target as T.Mesh;
  const local = mesh.isMesh && !target.children.length && !('boundingBox' in mesh) ? mesh.geometry.boundingBox : null;
  const dy = o.y - point.y;
  if (bounds) bounds.toCenter = -dy;
  const center = target.worldToLocal(point.clone());
  let root = target;
  while (root.parent) root = root.parent;
  o.follow = () => {
    for (let node: T.Object3D | null = target; node; node = node.parent) {
      if (!node.visible || (!node.parent && node !== root)) return null;
    }
    if (local && !local.isEmpty()) {
      target.updateWorldMatrix(true, false);
      box.copy(local).applyMatrix4(target.matrixWorld).getCenter(point);
      return [point.x + dx, edge(), point.z + dz];
    }
    target.localToWorld(point.copy(center));
    return [point.x + dx, point.y + dy, point.z + dz];
  };
  if ((spec.tint ?? tint) && o.colors === undefined && o.element === undefined && o.theme === undefined
    && !sharedChain(o.shared).some(s => s.colors !== undefined || s.theme !== undefined)) {
    const colors = palette(target);
    if (colors.length) o.colors = colors;
  }
  if (typeof hide === 'string') o.onSignal = name => {
    if (name === hide) target.visible = false;
    options.onSignal?.(name);
  };
  return o;
}

/** Keep the core player's own fast paths unless the caller supplied an object. */
export function withObjects(THREE: BoundsLib, player: Player, depth?: ReturnType<typeof objectDepth>,
  webgl?: ClippingRenderer, camera?: () => T.Camera): ThreePlayer {
  const { play, cue, compose: together, sequence: chain, clear } = player;
  const wipes = new Map<T.Object3D, () => void>();
  const activeMeshes = new Map<T.Mesh, () => void>();
  let warned = false;

  function wipe(target: T.Object3D, hide: { on: string; wipe: 'up' | 'down' }, at: number | undefined,
    style: { speed: number; delay: number }, bounds: Bounds, opts: PlayOptions, run: (options: PlayOptions) => Handle): Handle {
    const { follow, onSignal, onEnd } = opts;
    let move: ((y: number) => void) | undefined, restore: (() => void) | undefined, syncWipe: (() => void) | undefined;
    let lastY = opts.y!;
    function finish() {
      if (wipes.get(target) !== finish) return;
      wipes.delete(target);
      if (syncWipe) { depth?.syncs.delete(syncWipe); syncWipe = undefined; }
      move = undefined;
      h.stop = stop;
      h.kill = kill;
      restore?.();
      restore = undefined;
    }
    opts.onSignal = name => {
      if (name === hide.on && wipes.get(target) === finish) {
        target.visible = false;
        finish();
      }
      onSignal?.(name);
    };
    opts.onEnd = () => { finish(); onEnd?.(); };
    opts.follow = () => {
      const point = follow?.();
      if (point) move?.(point[1]);
      return point;
    };
    const h = run(opts);
    if (!h.alive) return h;
    // A replacement starts from the original materials. Cancel any overlapping parent/child or
    // mesh wipes first so a later restore can never put back a disposed material.
    for (const [other, cancel] of [...wipes]) {
      if (overlaps(other, target)) cancel();
    }
    target.traverse(child => {
      const mesh = child as T.Mesh;
      if (mesh.isMesh) activeMeshes.get(mesh)?.();
    });
    wipes.set(target, finish);
    // Even a one-shot can be stopped by the caller; core lets it run on and kill skips onEnd.
    const { stop, kill } = h;
    h.stop = () => { finish(); stop.call(h); };
    h.kill = () => { finish(); kill.call(h); };
    if (!webgl || !THREE.Plane) {
      if (!warned) {
        warned = true;
        const message = 'OpenVFX: an object wipe needs webgl and THREE.Plane. Hiding on the signal instead.';
        const { on } = player.options;
        if (on?.warn) on.warn(message); else console.warn(message);
      }
    } else if (at !== undefined && at > 0 && Number.isFinite(at) && bounds.height > 0) {
      const sign = hide.wipe === 'up' ? 1 : -1;
      const plane = new THREE.Plane(new THREE.Vector3(0, sign, 0));
      // follow runs after the player clock advances but before rawAge is updated. Use the same
      // clock as the projected play, including delays, offsets and restyles. Groups have no clock.
      const clock = 'start' in h && 'speed' in h && typeof h.start === 'number' && typeof h.speed === 'number'
        ? h as Handle & { start: number; speed: number }
        : { start: player.time + style.delay - (opts.offset ?? 0) / style.speed, speed: style.speed };
      move = y => {
        lastY = y;
        const progress = Math.max(0, Math.min(1, (player.time - clock.start) * clock.speed / at));
        plane.constant = -sign * (y + bounds.toCenter) + bounds.height * (0.5 - progress);
      };
      move(opts.y!);
      if (depth) {
        syncWipe = () => {
          const point = follow?.();
          move?.(point ? point[1] : lastY);
        };
        depth.syncs.add(syncWipe);
      }
      restore = clipMeshes(target, plane, webgl, finish, activeMeshes);
    }
    return h;
  }
  const vfx: ThreePlayer = player;
  const groups = new Groups();
  let installed: readonly EffectDef[] | undefined, ids: Map<string, EffectDef>;
  function named(id: string): EffectDef | undefined {
    if (installed !== player.options.effects) {
      installed = player.options.effects;
      ids = effectsById(installed);
    }
    return ids.get(id);
  }
  function start(effect: string | EffectDef | undefined, o: ThreePlayOptions, run: (options: PlayOptions) => Handle, binding?: Binding): Handle {
    const object = o.object!;
    const spec = 'isObject3D' in object ? undefined : object;
    const game = player.options;
    const def = typeof effect === 'string' ? named(effect) : effect;
    // A named combo has no extent of its own. Fit each member as it starts, just like compose and sequence.
    if (typeof effect === 'string' && effect !== def?.id && game.combos && Object.hasOwn(game.combos, effect)) {
      const combo = game.combos[effect];
      if (combo) return groups.play(stepsFor(object), effect, combo, game.styles?.[effect], o, binding,
        message => game.on?.warn ? game.on.warn(message) : console.warn(message)) ?? new Group();
    }
    if (!def) return run(o);
    const style = resolveStyle(def, [game.styles?.['*'], game.styles?.[def.id], binding, ...sharedChain(o.shared), o], () => {}, game);
    const params = resolveParams(def, style.params);
    const { layers, signals } = describeEffect(def, style.theme ?? game.theme, {
      element: o.element, params, intensity: style.intensity, text: o.text, seed: o.seed,
      reduced: game.reducedMotion || o.reduced,
    });
    const unit = game.unit ?? 1;
    // Extent includes stray particles. Without a body measure, let that full span reach 2.5 box sides
    // so the central artwork surrounds the mesh instead of being depth-tested inside it.
    let span: Span = 2 * def.extent * unit / 2.5;
    let ground = layers.some(layer => layer.ground);
    // Match the shape too: width, blockSize and radius can describe unrelated details in other effects.
    const { width, height, blockSize, radius } = params;
    if (width && height && layers.some(layer => layer.shape === 'dissolve-edge')) {
      span = { width: width * unit, height: height * unit };
      ground = true; // The seam rises from the feet even without a separate floor layer.
    } else if (blockSize && layers.some(layer => layer.shape === 'ice-block')) {
      span = blockSize * unit;
    } else if (radius && layers.some(layer => layer.shape === 'shield-bubble')) {
      span = { diameter: 2 * radius * unit };
    }
    const tint = def.category === 'death' || def.category === 'destruction';
    const bounds = { radius: 0, toCenter: 0, height: 0 };
    const hide = spec?.hide;
    const sweep = hide && typeof hide === 'object' ? hide : undefined;
    const at = sweep && signals.find(s => s.name === sweep.on)?.at;
    const fitCamera = webgl && THREE.Plane && sweep?.wipe === 'up' && at && at > 0 ? camera?.() : undefined;
    const opts = objectOptions(THREE, o, span, ground, tint, bounds, fitCamera);
    const h = spec && sweep ? wipe(spec.target, sweep, at, style, bounds, opts, run) : run(opts);
    if (h.alive && bounds.radius > 0) depth?.live.set(h, bounds);
    if (h.alive && spec?.hide === true) spec.target.visible = false;
    return h;
  }
  vfx.play = (effect, o) => !o?.object ? play(effect, o)
    : start(effect, o, opts => play(effect, opts));
  vfx.cue = (event, o) => {
    if (!o?.object) return cue(event, o);
    const game = player.options;
    const binding = game.theme.events?.[event] ?? game.events?.[event];
    const bound = binding && player.has(binding.effect) ? binding : undefined;
    return start(bound?.effect ?? game.effects.find(d => d.events.includes(event)), o, opts => cue(event, opts), bound);
  };
  // Use the same group machinery, but route each step through the host when it actually starts.
  const stepsFor = (object: ThreePlayOptions['object']) => ({
    play: (effect: string | EffectDef, o?: PlayOptions) => vfx.play(effect, { ...o, object }),
    cue: (event: string, o?: PlayOptions) => vfx.cue(event, { ...o, object }),
  });
  vfx.compose = (steps, o) => o?.object ? groups.keep(compose(stepsFor(o.object), steps, o)) : together(steps, o);
  vfx.sequence = (steps, o) => o?.object ? groups.keep(sequence(stepsFor(o.object), steps, o)) : chain(steps, o);
  vfx.clear = () => {
    for (const finish of [...wipes.values()]) finish();
    groups.end(); depth?.live.clear(); depth?.pulls.clear(); depth?.syncs.clear(); clear();
  };
  return vfx;
}
