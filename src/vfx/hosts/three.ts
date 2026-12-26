// Host for a three.js game: effects become meshes in the game's own scene, so its objects hide them, they sort with
// its transparent objects and go through its post-processing. Positions are three's world space: y is height.
//
//   import * as THREE from 'three';
//   import { mountThree } from './vfx/hosts/three.ts';
//   import { neon } from './vfx/themes/neon.ts';
//   import { BINDINGS } from './vfx/events/bindings.ts';
//   import { EFFECTS } from './vfx/effects/index.ts';
//
//   const host = mountThree(THREE, { scene, camera, webgl: renderer, theme: neon, effects: EFFECTS, events: BINDINGS });
//   const fx = host.vfx;                                // the player: fx.cue, fx.play
//   fx.cue('hit.heavy', { x: 0, y: 1.2, z: 0 });        // at the point of contact
//   fx.cue('explode.large', { x: 4, y: 0, z: -2 });     // an effect with ground rings goes at floor height
//   const shield = fx.cue('shield.on', { object: hero });   // follows the character
//   // each frame, after moving the camera and before renderer.render(scene, camera):
//   host.update(dt);
//
// Effects face the camera as it stands when update runs, so move the camera first; if it moves again before the
// render, call host.sync(). One effect unit is one world unit unless you pass `unit`. `direction` (a world vector)
// aims an effect; `rotation` turns it about the view direction. Pass `lights: true` to let effects light the scene
// with a small fixed pool of point lights. `fx.sequence(steps, shared)` and `fx.compose(steps, shared)` play chains
// and groups of effects under one shared style.
//
// `object` follows the box centre (base for ground layers and feet-up dissolves). Fit the visible body to the
// starting box when known; otherwise the full effect spans 2.5 times the larger of its width and height.
// Use { target: hero, anchor: 'top', fit: 1.2 } to change the anchor or fit. Hidden or detached targets stop tracking.
// Only death and destruction default to material colours. Override with `tint`; colors, element or theme win.
// Except on Lite, camera-facing layers depth-test at least a box radius nearer when depth bias is enabled.
// Add hide: true or hide: 'gone' to hide the target immediately or on a signal. Only the game shows it again.
// With webgl, hide: { on: 'gone', wipe: 'up' } clips the mesh from its feet to its head until the signal.
// Use 'down' for the opposite direction. Without webgl the target simply hides on the signal.
//
// What `follow()` returns is a world point, [x, y, z]. A `clip` box or circle is in world x and y and the whole depth
// (z is never clipped). A `floor` lies along the effect's own up: for layers that face the camera that is the
// camera's up, so under a tilted camera { y: -1 } is one unit below the effect on screen, not one unit lower in the
// world.
//
// Depth: effects never write depth and are hidden by whatever stands in front of them. Two corrections are on by
// default (option `depthBias`): a camera-facing layer is tested a little nearer than its flat plane, so a shield
// shows in front of the character it surrounds; and an effect that has ground layers is not cut in half by the
// floor it stands on. So place a ground effect exactly at floor height: no lifting it to avoid flicker.
//
// Tone mapping: through a post-processing composer, the composer's output pass tone-maps effects with the scene. A
// game that draws straight to the screen with renderer.toneMapping set tone-maps its own materials there, but not the
// effects, unless you pass `toneMapped: true`: then effects are tone mapped once on either path. Overlapping light
// still adds up differently on the two paths, as three's own additive materials do: on screen each layer is tone
// mapped and then added, in a composer the layers are added and the sum is tone mapped.
//
// Shaders: given the game's renderer (`webgl`), the host builds the effects' shaders as it is mounted, so a first
// play does not stutter: `await host.warmed` to be sure they are ready. A game that draws through a composer also
// passes `warmTarget` (docs/WARM-UP.md).
import type * as T from 'three';
import { warmList } from '../core/describe.ts';
import type { WarmOptions } from '../core/describe.ts';
import { projectedPlayer } from '../core/player.ts';
import { flatWarm, hostQuality, visibility, type Quality, type QualityLevel, type QualityOptions, type WorldOptions } from './lib/quality.ts';
import { groundPlane } from '../core/ground.ts';
import { liveAssets, livePath, matterPicture } from './lib/live-assets.ts';
import { installedPaths } from './lib/path-data.ts';
import { billow } from '../shapes/matter.ts';
import type { Reach } from '../core/reach.ts';
import { warmAdded } from './lib/warm.ts';
import { objectDepth, withObjects, type ThreePlayer } from './lib/three-object.ts';
export type { ThreeObjectOptions, ThreePlayOptions, ThreePlayer } from './lib/three-object.ts';
export { loadThemeSheets } from './lib/theme-sheets.ts';
import type { Vec3, VfxOptions, View } from '../core/types.ts';
import { worldProjection } from '../render/three/world.ts';
import { createThreeRenderer } from '../render/three/renderer.ts';
import type { RenderSize, ThreeLib, ThreeRenderer, ThreeRendererOptions, WarmReport } from '../render/three/renderer.ts';

/**
 * VfxOptions plus the renderer's options (render/three/renderer.ts). World y is up; `sceneColor` selects
 * warps instead of their fallbacks for both the player and the shader warm-up.
 */
export interface ThreeHostOptions extends QualityOptions, WorldOptions, Omit<VfxOptions, 'yDown' | 'sceneImage'>, Omit<ThreeRendererOptions, 'lights' | 'brightestLights' | 'copyHeat'> {
  /** Where the effects group is added: usually the scene itself. */
  scene: T.Object3D;
  /** The camera the scene is drawn with. Effects face it. Change it later with `host.camera = other`. */
  camera: T.Camera;
  /** The drawing target in device pixels. Default: read at draw time from the WebGLRenderer drawing the effects. */
  size?: () => RenderSize;
  /**
   * Where layers in ground space lie. 'floor' (default) is three's floor, the XZ plane: right for a 3D game.
   * 'screen' is the plane the camera looks at: use it for a 2D game drawn with three.js, where the camera looks
   * straight at the XY plane and the floor would be seen edge-on, so every ground ring would vanish. With
   * 'screen', `groundSquash` (1 = top-down, about 0.45 = side view) flattens ground layers as in the 2D hosts.
   */
  ground?: 'floor' | 'screen';
  /** Folder of installed base sheets and six-way panels, or false to keep procedural drawings. */
  matterSheets?: string | false;
  /**
   * The game's own WebGLRenderer. With it the effects' shaders are built as the host is mounted, and `host.warmed`
   * resolves when they are ready. Without it they are built behind the first frame the game renders, one of them in
   * that frame.
   */
  webgl?: T.WebGLRenderer;
  /**
   * What the game draws its scene into, when that is not the screen: a post-processing composer's render target (any
   * render target will do). three builds different shaders for the two. Used only with `webgl`; without it the host
   * finds out from the first frame.
   */
  warmTarget?: T.WebGLRenderTarget | null;
  /**
   * Build the effects' shaders ahead of their first play (docs/WARM-UP.md). Default true: every shader the installed
   * effects need as this game is seen to play them. `{ blends: ['multiply', 'screen'] }` also builds them for those
   * blends, for a game that asks for a blend only as it plays an effect. false builds each at its first draw.
   */
  warm?: boolean | WarmOptions;
}

export interface ThreeHost {
  quality: Quality;
  readonly qualityLevel: QualityLevel;
  paused: boolean;
  /** The player: play, cue, sequence, compose and the rest, in world units. */
  vfx: ThreePlayer;
  renderer: ThreeRenderer;
  camera: T.Camera;
  /** Advance the clock by `dt` seconds (sounds, feel and signals fire here) and sync the meshes to the camera. */
  update(dt: number): void;
  /** Jump to time `t` without firing sounds or feel, and sync. For tools and previews. */
  seek(t: number): void;
  /** Sync the meshes to the current time and camera without advancing, for example after the camera moved. */
  sync(): void;
  /**
   * Resolves when the warm-up started at mount is over: with `webgl`, when every shader is built (`built` says how
   * many); without it, at once and with `built` 0, because only the game's first frame can start the work. Never rejects.
   */
  warmed: Promise<WarmReport>;
  /**
   * Build the shaders again with this renderer: after the scene's lights or fog changed in kind or number (three
   * builds every material again for those), or for a render target the game has started to draw into.
   */
  warm(webgl: T.WebGLRenderer, target?: T.WebGLRenderTarget | null, camera?: T.Camera): Promise<WarmReport>;
  dispose(): void;
}

type Vec3Mut = [number, number, number];
/** A View whose vectors can be rewritten in place, so a host can rebuild it every frame without allocating. */
export interface ViewBuffer { right: Vec3Mut; up: Vec3Mut; normal: Vec3Mut; groundX: Vec3Mut; groundY: Vec3Mut; groundN: Vec3Mut }

const unit = (out: Vec3Mut, x: number, y: number, z: number): void => {
  const len = Math.hypot(x, y, z) || 1;
  out[0] = x / len; out[1] = y / len; out[2] = z / len;
};

/**
 * The camera frame of a three.js camera: right and up from its world matrix, normal toward the viewer (three
 * cameras look down their local -Z). The ground is three's floor (x = +X, y = -Z, normal = +Y), or with
 * `ground` 'screen' the plane the camera looks at, flattened by `squash`.
 */
export function viewFromCamera(camera: T.Camera, out?: ViewBuffer, ground: 'floor' | 'screen' = 'floor', squash = 1): View {
  camera.updateWorldMatrix(true, false);
  const e = camera.matrixWorld.elements;
  const v: ViewBuffer = out
    ?? { right: [1, 0, 0], up: [0, 1, 0], normal: [0, 0, 1], groundX: [1, 0, 0], groundY: [0, 0, -1], groundN: [0, 1, 0] };
  unit(v.right, e[0], e[1], e[2]);
  unit(v.up, e[4], e[5], e[6]);
  unit(v.normal, e[8], e[9], e[10]);
  const set = (a: Vec3Mut, b: Vec3): void => {
    a[0] = b[0]; a[1] = b[1]; a[2] = b[2];
  };
  if (ground === 'screen') {
    set(v.groundX, v.right);
    v.groundY[0] = v.up[0] * squash; v.groundY[1] = v.up[1] * squash; v.groundY[2] = v.up[2] * squash;
    set(v.groundN, v.normal);
  } else {
    set(v.groundX, [1, 0, 0]);
    set(v.groundY, [0, 0, -1]);
    set(v.groundN, [0, 1, 0]);
  }
  return v;
}

export function mountThree(THREE: ThreeLib, options: ThreeHostOptions): ThreeHost {
  const {
    scene, camera, size, ground, renderOrder, depthTest, depthBias, maxLights, lightScale, toneMapped,
    volumes, softParticles, sceneColor, emissiveGain, webgl, warmTarget, warm, ...vfxOptions
  } = options;
  const plane = groundPlane(options.groundPlane);
  const quality = hostQuality(options), visible = visibility(webgl?.domElement);
  const reach: Reach = {
    fallback: billow,
    picture: name => options.matterSheets === false ? undefined : matterPicture(name, options.matterSheets),
    // Both inferred flights and fields use this lookup. Explicit paths can point outside the install.
    path: name => options.paths != null || installedPaths.includes(name) ? livePath(name, quality.paths) : undefined,
  };
  const capable = !!(THREE.WebGLRenderTarget && THREE.Data3DTexture && THREE.Scene && THREE.RedFormat && THREE.RepeatWrapping)
    && webgl?.capabilities?.isWebGL2 !== false;
  const forced = volumes === true || typeof volumes === 'object';
  const copyHeat = !!THREE.FramebufferTexture && !sceneColor && options.heatHaze !== false && ground !== 'screen';
  const surface = ground === 'screen' ? undefined : worldProjection(THREE, scene, plane, quality, !!sceneColor || copyHeat);
  const depthEnabled = depthTest !== false && depthBias !== 0;
  const depth = objectDepth();
  const renderer = createThreeRenderer(THREE, {
    copyHeat, brightestLights: () => ground !== 'screen' && quality.world,
    renderOrder, depthTest, depthBias, maxLights, lightScale, toneMapped, lights: options.lights === true,
    volumes, softParticles, sceneColor, emissiveGain, progressive: { webgl, admit: quality.upload },
  }, depthEnabled ? depth.pulls : undefined);
  const assets = liveAssets(() => renderer.warm([{ kind: 'field', spatial: true }],
    webgl ? { webgl, camera: host.camera, target: warmTarget } : undefined), reach.path);
  const game = { ...vfxOptions, sceneImage: !!sceneColor, lights: options.lights || options.sixWay === true || options.quality === 'best',
    budget: { ...options.budget, volumes: Math.min(16, options.budget?.volumes ?? 16), frameMs: undefined } };
  // Effects added later (vfx.add) are warmed as they are added, with the renderer handed over at mount if any.
  const vfx = warmAdded(projectedPlayer({ unit: 1, ...game, yDown: false }, surface?.projection),
    (added) => renderer.warm(flatWarm(warmList({ ...game, effects: added }, warm)), webgl ? { webgl, camera: host.camera, target: warmTarget } : undefined));
  // profile.maxCover: how many world units span the screen's shorter side at a point, from the camera's own
  // projection, so it holds for perspective and orthographic cameras and follows their zoom.
  vfx.measureScreen?.((x, y, z) => {
    const cam = host.camera;
    cam.updateMatrixWorld();
    const v = cam.matrixWorldInverse.elements;
    const p = cam.projectionMatrix.elements;
    const at = (row: number): number => v[row]! * x + v[row + 4]! * y + v[row + 8]! * z + v[row + 12]!;
    const w = p[3]! * at(0) + p[7]! * at(1) + p[11]! * at(2) + p[15]!;
    return 2 * w / Math.max(Math.abs(p[0]!), Math.abs(p[5]!));
  });
  const squash = vfx.options.groundSquash ?? 1;
  scene.add(renderer.object);
  const view: ViewBuffer = { right: [1, 0, 0], up: [0, 1, 0], normal: [0, 0, 1], groundX: [1, 0, 0], groundY: [0, 0, -1], groundN: [0, 1, 0] };
  const programs = (how: boolean | WarmOptions | undefined): ReturnType<typeof warmList> => warmList(game, how);
  const warmed = renderer.warm(flatWarm(programs(warm)), webgl ? { webgl, camera, target: warmTarget } : undefined);
  let paused = false;
  const host: ThreeHost = {
    vfx: withObjects(THREE, vfx, depth, webgl, () => host.camera), renderer, camera, warmed,
    get paused() { return paused; },
    set paused(value) { paused = value; renderer.object.visible = !value && visible.visible; },
    get quality() { return quality.preset; },
    set quality(value) {
      quality.preset = value;
      vfx.options.lights = options.lights || options.sixWay === true || value === 'best';
    },
    get qualityLevel() { return quality.level; },
    // Asked for by name, so it is done even where the warm-up at mount was switched off.
    warm: (gl, target, cam) => renderer.warm(programs(warm === false ? true : warm), { webgl: gl, camera: cam ?? host.camera, target }),
    update(dt) {
      renderer.object.visible = !host.paused && visible.visible;
      if (!renderer.object.visible) return;
      vfx.update(dt);
      host.sync();
    },
    seek(t) {
      vfx.setTime(t);
      host.sync();
    },
    sync() {
      renderer.object.visible = !host.paused && visible.visible;
      if (!renderer.object.visible) return;
      const canvas = webgl?.domElement;
      const short = canvas ? Math.min(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height) : Infinity;
      quality.sample(short);
      const [steps, divisor, boxes, , fieldScale] = quality.limits;
      const count = forced ? options.budget?.volumes ?? 3 : quality.preset === 'auto' && options.profile?.quality === 'mid' ? Math.min(2, boxes) : boxes;
      const [remaining, lamps] = quality.grant(quality.adaptive ? 3 : count, quality.lights);
      const volumeCap = Math.min(remaining, count);
      const enabled = !quality.initial && capable && volumes !== false && (forced || options.profile?.quality !== 'low' || quality.preset !== 'auto');
      // Local shadow rays use the effect's lights even if no scene PointLights were requested.
      vfx.options.lights = options.lights || options.sixWay === true || quality.preset === 'best'
        || (options.lights !== false && enabled && volumeCap > 0);
      viewFromCamera(host.camera, view, ground, squash);
      const world = ground !== 'screen' && quality.world;
      if (world && options.groundPlane?.normal) {
        const [x, y, z] = plane.normal;
        unit(view.groundN, x, y, z);
        unit(view.groundX, y, -x, 0);
        unit(view.groundY, z*x, z*y, -x*x-y*y);
      }
      const paths = !!THREE.DataTexture && quality.paths;
      const layout = ground !== 'screen' && quality.preset !== 'lite' && quality.level >= 4 && !quality.initial;
      const projection = surface?.begin();
      const frame = vfx.frame(view, false, {
        reach: layout ? reach : undefined,
        projection: depth.begin(projection, depthEnabled && quality.preset !== 'lite') ?? projection,
        contact: world && quality.groundContact ? plane : undefined,
        volumes: enabled && remaining > 0 && (volumeCap > 0 || (quality.adaptive && short >= 200)),
        volumeCeiling: remaining, volumeCap, volumeQuality: [steps, divisor], fieldScale, flatParticles: quality.initial || !quality.spatial,
        flatSolids: quality.preset === 'lite',
        spatialRibbons: quality.preset !== 'lite',
        deferSpatial: assets.pending && (quality.spatial || !!paths), lazyPaths: !!paths, skipPaths: !paths, sheetLightLimit: lamps });
      const used = assets.prepare(frame, quality.sixWay || (layout && options.sixWay !== false && options.lights !== false), paths, quality.upload);
      let drawn = 0;
      for (const item of frame.items) if (item.kind === 'volume') {
        drawn++;
        // The march reads its paint from the shape. Never change the layer's reusable fallback.
        if (quality.preset !== 'lite' && item.smokePaint) {
          const pull = depth.pulls.get(item.fallback);
          item.fallback = { ...item.fallback, c: item.smokePaint };
          if (pull !== undefined) depth.pulls.set(item.fallback, pull);
        }
      }
      quality.spend(drawn, used);
      if (projection) surface?.finish(frame);
      renderer.update(frame, host.camera, size?.());
    },
    dispose() {
      visible.dispose();
      vfx.clear();
      renderer.dispose();
    },
  };
  return host;
}
