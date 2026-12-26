// three.js renderer: puts a core Frame into a three.js scene as ordinary meshes, so effects depth-test, sort and
// post-process with the game's own objects. It draws exactly what the plain WebGL2 renderer draws, from the same
// shader sources. The game passes its own THREE namespace in: this file never imports three at run time, because
// a second copy of three in one page breaks three's instanceof checks.
// three builds a material's shader program the first time it draws with it, which holds that frame up; warm() has
// the game's own WebGLRenderer build the programs the effects can need ahead of their first play, and update() then
// gives each its first, empty draw inside the game's own render (docs/WARM-UP.md).
import type * as T from 'three';
import { screenCopy } from './screen-copy.ts';
import { volumePass, type VolumeLib } from './volume.ts';
import { solidGeometry } from './mesh.ts';
import { meshFragment, meshUniforms, meshVertex } from '../../core/glsl-mesh.ts';
import type { MeshItem } from '../../core/frame.ts';
import type { Art, VolumeItem, DrawItem, FieldItem, Frame, LightItem, MarksItem, RibbonItem, ShapeItem, TextItem } from '../../core/frame.ts';
import {
  MARK_FLOATS, RIBBON_FLOATS, blendDefine, clipUniforms, fieldVertex, marksFragment, marksVertex, pictureSize, pictureUv, quadVertex,
  ribbonFragment, ribbonVertex, screenToPlane, shapeFragment, shapeKey, textFragment, warpFragment,
} from '../../core/glsl.ts';
import type { ProgramBlend, ProgramUse, WarmReport } from '../../core/glsl.ts';
import type { FieldPath } from '../../core/field-paths.ts';
import { FIELD_FLOATS } from '../../core/field.ts';
import { createWarmup } from './warm.ts';
import type { WarmOn } from './warm.ts';
import { NO_PANEL, SHEET_FLOATS, sheetUniforms } from '../../core/sheet-uniforms.ts';
import type { Picture } from '../../core/types.ts';

export type { WarmOn } from './warm.ts';
export type { WarmReport } from '../../core/glsl.ts';

/** The parts of the three.js namespace the renderer uses. Pass `import * as THREE from 'three'`. */
export type ThreeLib = Pick<typeof T,
  | 'BufferAttribute' | 'BufferGeometry' | 'CanvasTexture' | 'Group' | 'InstancedBufferGeometry'
  | 'InstancedInterleavedBuffer' | 'InterleavedBuffer' | 'InterleavedBufferAttribute' | 'Mesh' | 'PointLight'
  | 'ShaderMaterial' | 'Sphere' | 'Vector2' | 'Vector3' | 'Vector4'
  | 'GLSL3' | 'CustomBlending' | 'AddEquation' | 'OneFactor' | 'OneMinusSrcAlphaFactor' | 'DoubleSide'
  | 'LinearFilter' | 'DynamicDrawUsage' | 'SRGBColorSpace' | 'Texture' | 'Matrix4' | 'DstColorFactor' | 'ZeroFactor'
  | 'OneMinusDstColorFactor'> & Partial<VolumeLib & Pick<typeof T, 'DataTexture' | 'FramebufferTexture'>>;

export interface ThreeRendererOptions {
  /** Automatic ray marching unless disabled. Direct players also request frame(..., false, { volumes: true }). */
  volumes?: boolean | 'auto' | import('./volume-cache.ts').VolumeOptions;
  /** Host scheduler for progressive volume warm-up; direct renderers may supply their own. */
  progressive?: { webgl?: T.WebGLRenderer; admit(): boolean };
  /** renderOrder of the first draw item; item i of a frame gets base + i, which keeps the painter's order. Default 0. */
  renderOrder?: number;
  /** Test effects against the scene's depth, so scene objects in front hide them. Default true. Screen overlays never test. */
  depthTest?: boolean;
  /** Drive a pool of THREE.PointLight from the effects' lights. Default false: frame lights are ignored. */
  lights?: boolean;
  /** Size of the light pool. It stays fixed so the game's lit materials are not recompiled as lights come and go. Default 2. */
  maxLights?: number;
  /** PointLight intensity (candela) = effect light intensity x radius squared x lightScale. Default 0.25. */
  lightScale?: number;
  /**
   * How camera-facing layers are tested against the scene's depth. Each is tested as if it were this many times its
   * own half-size nearer the camera, so a shield shows in front of the character it surrounds; and where an effect
   * with ground layers dips below its own floor, it is tested as if painted on that floor, so the floor does not cut
   * it in half. Objects in front of an effect still hide it. Default 1. 0 turns both off and leaves depth to three:
   * use 0 with a logarithmic or reversed depth buffer, which these corrections do not support.
   */
  depthBias?: number;
  /**
   * Let three's tone mapping (renderer.toneMapping) reach the effects, as it reaches the game's own materials. It
   * matters only where three draws straight to the screen: into a render target, such as a post-processing
   * composer's, three tone-maps no material, and the composer's output pass tone-maps effects and scene together
   * whatever this says. Set it when the game draws straight to the screen with tone mapping on, so effects are tone
   * mapped once on that path too. Default false: effect colours reach the screen as authored, as in the WebGL2 renderer.
   */
  toneMapped?: boolean;
  /**
   * Fade world layers into the scene over `distance` world units. Pass a depth texture rendered with the same
   * camera into a separate target. Reads near and far from the drawing camera; standard perspective or orthographic
   * depth only. Screen and ground layers do not fade. Default off; a distance of 0 also turns it off.
   */
  softParticles?: { depth: T.DepthTexture; distance: number };
  /**
   * The game's colour texture before effects, drawn into a separate target. With it, warps bend that picture;
   * without it the player draws their fallbacks. With a player of your own also set `sceneImage: true`.
   */
  sceneColor?: T.Texture;
  /** The host may copy the default framebuffer for heat only; authored warps still require sceneColor. */
  copyHeat?: boolean;
  brightestLights?: () => boolean;
  /**
   * Multiply the light share of each layer in linear light, before tone mapping. Use more than 1 with a floating
   * point render target to feed the game's bloom pass. Default 1. Does not change opacity or the point lights.
   */
  emissiveGain?: number;
}

/** The target being drawn to, in device pixels. */
export interface RenderSize {
  width: number;
  height: number;
  /** Device pixels per CSS pixel, so the pixel theme stays chunky on dense screens. Default 1. */
  pixelRatio?: number;
}

export interface ThreeRenderer {
  /** Add this to the scene and leave it at the identity: frame positions are already in world space. */
  readonly object: T.Group;
  /**
   * Sync the group to a frame. `camera` places effect-anchored screen overlays. Without `size`, the pixel size
   * and the screen aspect are read at draw time from the WebGLRenderer actually drawing (render targets included).
   */
  update(frame: Frame, camera: T.Camera, size?: RenderSize): void;
  /** Meshes shown by the last update for the frame's own items (a warmed program's first, empty draw is not counted). */
  readonly drawn: number;
  /** The light pool (empty unless `lights` is set). */
  readonly lights: readonly T.PointLight[];
  /**
   * Build shader programs before anything is drawn with them, so the first play of an effect does not hold a frame
   * up. `programs` is `programsOf(options)` from core/describe.ts. One hidden mesh is made for each program, and three
   * builds them for the scene they are in (its lights and fog are part of a program), off the page's thread where the
   * browser has KHR_parallel_shader_compile. Warps are built only with `sceneColor`.
   *
   * With `on`, the game's own WebGLRenderer and camera, the programs are built at once and the promise resolves when
   * they are. Without it nothing can be built yet, and the promise resolves once the meshes are made, with `built` 0:
   * the first frame the game then renders builds one program as it draws, and the rest are built behind it.
   *
   * A driver leaves part of its work to a program's first draw. So after a build, each update() shows one warmed
   * mesh that has not drawn yet, shrunk to a point: three draws it with the game's scene, and it touches no pixel.
   * `unprimed` counts those still to come.
   *
   * three builds one program for drawing straight to the screen and another for drawing into a render target. The
   * renderer notices which way its meshes are drawn and builds for a way it has not built for; give `on.target` to
   * have that done ahead too. Call warm again after the scene's lights or fog changed in kind or number: three
   * builds every material again for those. Never rejects.
   */
  warm(programs: Iterable<ProgramUse>, on?: WarmOn): Promise<WarmReport>;
  /**
   * Compile all planned effect shader programs now for `camera` (using `webgl`, or the last WebGLRenderer seen).
   * Safe to call before gameplay begins so first-play shader compilation never hitches mid-combat. Never rejects.
   */
  prewarm(camera: T.Camera, webgl?: T.WebGLRenderer, target?: T.WebGLRenderTarget | null): Promise<WarmReport>;
  /**
   * Warmed programs that have not had their first draw yet: 0 when the warm-up has nothing left to do. Each update()
   * gives one of them its first draw.
   */
  readonly unprimed: number;
  dispose(): void;
}

const TEXT_PX = 64;
const TEXT_CACHE = 96;
/** Pictures kept as textures at once; the one drawn longest ago goes first. */
const PICTURE_CACHE = 64;

type Uniforms = Record<string, T.IUniform>;
type V4 = { value: T.Vector4 };
type V3 = { value: T.Vector3 };

type V2 = { value: T.Vector2 };

/**
 * One mesh's art style: its own uStyle and uInk, set from its item's art style (item.art) or else the frame's. Each
 * mesh has its own material already, so three uploads these with the rest of that material's uniforms.
 */
interface Look {
  style: V4; ink: V4;
  /** Art pixel size in CSS pixels; scaled by the drawing renderer's pixel ratio unless update() was given a size. */
  pixel: number;
}

/**
 * One mesh's blend and clip area. `blend` is the define its material is built with (see BLEND in core/glsl.ts), and
 * its blend factors follow it; the clip uniforms hold its item's clip area (see vfxClip), all zero without one.
 */
interface Extras {
  blend: string | null;
  clipA: V4; clipB: V4; clipUv: V4;
  clipM: { value: Float32Array };
  mask: { value: T.Texture | null };
}

/** A picture of the game's own made into a texture, and the size of its image then. */
interface PictureTexture { texture: T.Texture; size: readonly [number, number]; used: number }

/** A program a warm-up was asked for: the mesh that was made for it, in the blend it was asked in. */
interface Ghost {
  key: string;
  use: ProgramUse;
  slot: Slot<T.BufferGeometry> | QuadSlot;
  /** The pool the slot is in, so that a slot the frame itself is using is left alone. */
  pool: Pool<Slot<T.BufferGeometry> | QuadSlot>;
  index: number;
}

interface Slot<G extends T.BufferGeometry> {
  mesh: T.Mesh<G, T.ShaderMaterial>;
  floor: V4; pull: V2; look: Look; x: Extras;
  /** Picture marks: the item's picture and its region (unused by ribbons). */
  tex: { value: T.Texture | null }; texUv: V4;
  /** Instance or vertex capacity of the geometry's buffer. */
  cap: number;
  data: Float32Array;
  buffer: T.InterleavedBuffer | null;
}

interface QuadSlot {
  mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  screen: boolean;
  pos: V4; u: V3; v: V3;
  floor: V4; pull: V2; look: Look; x: Extras;
  p: V4[]; c: V4[]; t: V4; q: V4;
  tex: { value: T.Texture | null };
  tint: V4;
}

class Pool<S> {
  readonly list: S[] = [];
  used = 0;
  private readonly make: () => S;
  constructor(make: () => S) {
    this.make = make;
  }
  next(): S {
    let s = this.list[this.used];
    if (!s) {
      s = this.make();
      this.list.push(s);
    }
    this.used += 1;
    return s;
  }
}

export function createThreeRenderer(THREE: ThreeLib, options: ThreeRendererOptions = {},
  objectPulls?: ReadonlyMap<DrawItem, number>): ThreeRenderer {
  const group = new THREE.Group();
  group.name = 'OpenVFX';
  group.userData.isVfx = true;
  const depthTest = options.depthTest !== false;
  const baseOrder = options.renderOrder ?? 0;
  const lightScale = options.lightScale ?? 0.25;
  const depthBias = depthTest ? Math.max(0, options.depthBias ?? 1) : 0;
  /** The shaders write their own depth. Off with depthBias 0, which leaves three's own depth untouched. */
  const deep = depthBias > 0;
  const distance = options.softParticles?.distance ?? 0;
  const soft = Number.isFinite(distance) && distance > 0 ? options.softParticles : undefined;
  const gain = Number.isFinite(options.emissiveGain) ? Math.max(0, options.emissiveGain ?? 1) : 1;
  let volumes: ReturnType<typeof volumePass> | undefined;
  const sceneColor = options.sceneColor;
  const copy = !sceneColor && options.copyHeat ? screenCopy(THREE) : undefined;
  // Borrow the game's textures. three owns their GL handles and restores them with the game's render targets.
  const sceneDepth = { value: soft?.depth ?? null };
  const sceneImage = { value: sceneColor ?? null };
  const groundN = new THREE.Vector3(0, 1, 0);

  let fixedSize: RenderSize | null = null;
  const viewport = new THREE.Vector4();
  const anchor = new THREE.Vector3();
  const big = new THREE.Sphere(new THREE.Vector3(), 1e9);

  const src = {
    marksVs: marksVertex('three', deep), marksFs: marksFragment('three', deep),
    ribbonVs: ribbonVertex('three', deep), ribbonFs: ribbonFragment('three', deep),
    quadVs: quadVertex('three', deep), textFs: textFragment('three', deep),
  };

  const material = (vertexShader: string, fragmentShader: string, uniforms: Uniforms, test: boolean): T.ShaderMaterial => {
    // Extend only three's depth correction. Keep ordinary draws on the same depth math and
    // never move the actual vertices (or the pixels sampled from the scene).
    if (objectPulls && deep && test && uniforms.uPull) {
      uniforms.uObjectPull = { value: 0 };
      fragmentShader = 'uniform highp float uObjectPull;\n' + fragmentShader.replace(
        'float pull = vfxOwn.x;', 'float pull = max(vfxOwn.x, uObjectPull);');
    }
    const m = new THREE.ShaderMaterial({
      name: 'OpenVFX', glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms,
      // Premultiplied "over" with a light share, exactly as gl2: (ONE, ONE_MINUS_SRC_ALPHA) for colour and alpha.
      transparent: true, blending: THREE.CustomBlending, premultipliedAlpha: true,
      blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      // A warp redraws linear scene colour, so it follows the scene's output pass, not the effect palette.
      depthWrite: false, depthTest: test, toneMapped: !!uniforms.uScene || options.toneMapped === true,
      // Without the shaders' own depth corrections, at least nudge every effect toward the camera as decals are, so a
      // layer lying on the game's floor does not flicker against it.
      polygonOffset: test && !deep, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      // Quads and ribbon triangles come in either winding. forceSinglePass stops three drawing a transparent
      // double-sided mesh as two passes (back faces, then front), which would reorder its triangles.
      side: THREE.DoubleSide, forceSinglePass: true,
    });
    if (uniforms.uScene) {
      uniforms.uContactViewport = { value: viewport };
    } else {
      if (soft) {
        m.defines.VFX_SOFT = '';
        uniforms.uContactViewport = { value: viewport };
        uniforms.uSceneDepth = sceneDepth;
        uniforms.uSoft = { value: new THREE.Vector3() };
      }
      if (gain !== 1) {
        m.defines.VFX_EMISSIVE = '';
        uniforms.uEmissiveGain = { value: gain };
      }
    }
    m.userData.isVfx = true;
    return m;
  };

  /** Pixel size and screen aspect from the renderer drawing this mesh, unless update() was given a size. */
  const live = (r: T.WebGLRenderer, look: Look, q: V4 | null): void => {
    if (!fixedSize || soft || sceneColor || copy) r.getCurrentViewport(viewport);
    if (fixedSize) return;
    look.style.value.x = look.pixel * r.getPixelRatio();
    look.style.value.w = viewport.w;
    if (q) q.value.y = viewport.z / Math.max(1, viewport.w);
  };

  const newLook = (): Look => ({ style: { value: new THREE.Vector4(0, 1, 0, 0) }, ink: { value: new THREE.Vector4(0, 0, 0, 1) }, pixel: 0 });

  /** Give a mesh its item's own art style when it has one (a play drawn in another style), else the frame's. */
  const paint = (look: Look, frame: Frame, art: Art | undefined): void => {
    look.pixel = art ? art.pixel : frame.style[0];
    look.style.value.set(look.pixel * (fixedSize?.pixelRatio ?? 1), art ? art.edge : frame.style[1], art ? art.outline : frame.style[2], fixedSize?.height ?? look.style.value.w);
    const ink = art ? art.ink : frame.ink;
    look.ink.value.set(ink[0], ink[1], ink[2], 1);
  };

  const newExtras = (): Extras => ({
    blend: null,
    clipA: { value: new THREE.Vector4() }, clipB: { value: new THREE.Vector4() }, clipUv: { value: new THREE.Vector4() },
    clipM: { value: new Float32Array(9) }, mask: { value: null },
  });
  const clipSet = (x: Extras): Uniforms => ({ uClipA: x.clipA, uClipB: x.clipB, uClipUv: x.clipUv, uClipM: x.clipM, uClipMask: x.mask });

  // Pictures of the game's own (picture marks and clip masks): one texture per image object, made the first time the
  // image can be drawn and kept, exactly as the gl2 renderer uploads it. An image still loading draws nothing until it
  // has loaded. A canvas the game draws on again is not uploaded again: to show new content, hand over another image.
  let updateGen = 0;
  const evictUnused = <K, V extends { texture: T.Texture; used: number }>(cache: Map<K, V>, limit: number): void => {
    for (const [key, entry] of cache) {
      if (cache.size <= limit || entry.used === updateGen) break;
      entry.texture.dispose();
      cache.delete(key);
    }
  };
  const pictures = new Map<object, PictureTexture>();
  const pictureTexture = (picture: Picture): PictureTexture | null => {
    const image = picture.image;
    if (typeof image !== 'object' || image === null) return null;
    const hit = pictures.get(image);
    if (hit) {
      hit.used = updateGen;
      pictures.delete(image);
      pictures.set(image, hit);
      return hit;
    }
    const size = pictureSize(image);
    if (!size) return null;
    // A picture three cannot upload (another origin without CORS) is reported by three once and then draws nothing.
    const texture = new THREE.Texture(image as TexImageSource);
    // Premultiplied, its colours as they are (no colour space), top row first, no mipmaps: as gl2 uploads it.
    texture.flipY = false;
    texture.premultiplyAlpha = true;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.userData.isVfx = true;
    texture.needsUpdate = true;
    const made = { texture, size, used: updateGen };
    pictures.set(image, made);
    if (pictures.size > PICTURE_CACHE) evictUnused(pictures, PICTURE_CACHE);
    return made;
  };
  /** False while a picture the item needs (its marks' picture or its clip's mask) is still loading: it is not drawn. */
  const ready = (item: DrawItem): boolean =>
    (!item.clip?.mask || pictureTexture(item.clip.mask) !== null)
    && ((item.kind !== 'marks' && item.kind !== 'field') || !item.tex || pictureTexture(item.tex) !== null);

  /** The camera's view-projection, made when the first item with a clip area needs it in each update. */
  const viewProj = new THREE.Matrix4();
  let viewProjFor: T.Camera | null = null;
  const clipValues = new Float32Array(12);
  const uvValues = new Float32Array(4);

  /** Give a mesh's material a blend: its define and its factors. */
  const blended = (m: T.ShaderMaterial, x: Extras, blend: ProgramBlend | undefined): void => {
    const d = blendDefine(blend);
    if (d === x.blend) return;
    if (x.blend !== null) delete m.defines[x.blend];
    if (d !== null) m.defines[d] = '';
    m.blendSrc = d === 'VFX_MULTIPLY' ? THREE.DstColorFactor : d === 'VFX_SCREEN' ? THREE.OneMinusDstColorFactor : THREE.OneFactor;
    m.blendDst = d === 'VFX_MULTIPLY' ? THREE.ZeroFactor : d === 'VFX_SCREEN' ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
    // Another define is another program; three keeps each one it builds, so items swapping slots cost no recompile.
    m.needsUpdate = true;
    x.blend = d;
  };

  /** Give a mesh its item's blend (define and factors) and clip area (uniforms and mask). */
  const dress = (m: T.ShaderMaterial, x: Extras, item: DrawItem, camera: T.Camera, pullOverride?: number): void => {
    const warp = item.kind === 'shape' && item.def.warp;
    blended(m, x, warp ? undefined : item.blend);
    const pull = m.uniforms.uObjectPull;
    if (pull) pull.value = pullOverride ?? objectPulls?.get(item) ?? 0;
    if (soft && m.uniforms.uSoft) {
      const flat = item.kind !== 'ribbon' && (item.lying || (item.kind === 'shape' && item.screen));
      // Soft contact normally samples the unshifted plane, which would erase the object play again.
      m.uniforms.uSoft.value.z = flat || pull?.value > 0 ? 0 : distance;
    }
    const clip = item.clip;
    const mask = clip?.mask ? pictureTexture(clip.mask) : null;
    if (clip && viewProjFor !== camera) {
      camera.updateWorldMatrix(true, false);
      viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      viewProjFor = camera;
    }
    clipUniforms(clip, mask ? mask.size : null, viewProj.elements, clipValues);
    x.clipA.value.fromArray(clipValues, 0);
    x.clipB.value.fromArray(clipValues, 4);
    x.clipUv.value.fromArray(clipValues, 8);
    x.mask.value = mask ? mask.texture : null;
    if (clip && item.kind === 'shape' && item.screen) screenToPlane(viewProj.elements, item.pos[2], x.clipM.value);
  };

  const mesh = <G extends T.BufferGeometry>(geometry: G, mat: T.ShaderMaterial, look: Look, q: V4 | null): T.Mesh<G, T.ShaderMaterial> => {
    geometry.boundingSphere = big;
    geometry.userData.isVfx = true;
    const m = new THREE.Mesh(geometry, mat);
    m.name = 'OpenVFX';
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.visible = false;
    m.userData.isVfx = true;
    // Effects never block a game's picking.
    m.raycast = () => {};
    m.onBeforeRender = (r, _scene, camera, _geometry, drawnWith) => {
      live(r, look, q);
      if (copy && mat.uniforms.uScene && drawnWith === mat) {
        const strength: T.Vector4 = mat.uniforms.uT!.value;
        sceneImage.value = mat.userData.heat > 0 ? copy.read(r, viewport) : null;
        strength.w = sceneImage.value ? mat.userData.heat : 0;
      }
      if (soft && mat.uniforms.uSoft) {
        const lens = camera as T.PerspectiveCamera | T.OrthographicCamera;
        const distances: T.Vector3 = mat.uniforms.uSoft.value;
        distances.x = lens.near;
        distances.y = lens.far;
      }
      // A pass that swaps every material for its own (scene.overrideMaterial) draws with none of these programs.
      if (drawnWith === mat) seen(r, camera, mat);
    };
    group.add(m);
    return m;
  };

  /** Six placeholder vertices: the vertex shaders build their corners from gl_VertexID. */
  const placeholder = (): T.BufferAttribute => new THREE.BufferAttribute(new Float32Array(18), 3);

  // ---------------------------------------------------------------- marks: instanced quads

  const marksGeometry = (cap: number): { geometry: T.InstancedBufferGeometry; data: Float32Array; buffer: T.InterleavedBuffer } => {
    const geometry = new THREE.InstancedBufferGeometry();
    const data = new Float32Array(cap * MARK_FLOATS);
    const buffer = new THREE.InstancedInterleavedBuffer(data, MARK_FLOATS, 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 5; i += 1) geometry.setAttribute(`a${i}`, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
    geometry.setAttribute('position', placeholder());
    geometry.instanceCount = 0;
    return { geometry, data, buffer };
  };

  const paths = new Map<FieldPath, T.DataTexture>();
  const pathTexture = (path: FieldPath): T.DataTexture => {
    let texture = paths.get(path);
    if (!texture) {
      if (!THREE.DataTexture) throw new Error('OpenVFX: field paths need THREE.DataTexture');
      texture = new THREE.DataTexture(path.bytes, path.samples, path.particles * path.takes);
      texture.needsUpdate = true;
      paths.set(path, texture);
    }
    return texture;
  };
  const markPool = (field: boolean, spatial = false) => new Pool<Slot<T.InstancedBufferGeometry>>(() => {
    // gl_InstanceID indexes fields; no instance attributes or dynamic vertex buffers.
    const g = field ? { geometry: new THREE.InstancedBufferGeometry(), data: new Float32Array(FIELD_FLOATS), buffer: null } : marksGeometry(64);
    if (field) g.geometry.setAttribute('position', placeholder());
    const floor: V4 = { value: new THREE.Vector4() };
    const pull: V2 = { value: new THREE.Vector2() };
    const look = newLook();
    const x = newExtras();
    const tex = { value: null };
    const texUv: V4 = { value: new THREE.Vector4() };
    const uniforms = { uStyle: look.style, uInk: look.ink, uFloor: floor, uPull: pull, uTex: tex, uTexUv: texUv, uSixWay: { value: null }, uSheet: { value: new Float32Array(SHEET_FLOATS) }, ...clipSet(x) };
    const mat = field ? material(fieldVertex('three', deep, spatial), src.marksFs, { ...uniforms, uField: { value: g.data }, ...(spatial ? { uPath: { value: null }, uImpact: { value: new THREE.Vector4(0, 0, 0, 0) } } : {}) }, depthTest)
      : material(src.marksVs, src.marksFs, uniforms, depthTest);
    return { mesh: mesh(g.geometry, mat, look, null), cap: 64, data: g.data, buffer: g.buffer, floor, pull, look, x, tex, texUv };
  });

  const marks = markPool(false), fields = markPool(true), spatialFields = markPool(true, true);

  /** Set an item's depth uniforms: see PULL in core/glsl.ts. */
  const stand = (floor: V4, pull: V2, item: MarksItem | FieldItem | ShapeItem | TextItem | null): void => {
    if (!item) {
      floor.value.set(groundN.x, groundN.y, groundN.z, 0);
      pull.value.set(0, 0);
      return;
    }
    const on = item.lying !== true && !(item.kind === 'shape' && item.screen);
    floor.value.set(groundN.x, groundN.y, groundN.z, item.floor ?? 0);
    pull.value.set(on ? depthBias : 0, on && item.floor !== null && item.floor !== undefined ? 1 : 0);
  };

  const drawMarks = (frame: Frame, item: MarksItem | FieldItem, camera: T.Camera, pullOverride?: number): T.Object3D => {
    const { count } = item;
    const s = (item.kind === 'field' ? (item.data[90] ? spatialFields : fields) : marks).next();
    stand(s.floor, s.pull, item);
    paint(s.look, frame, item.art);
    dress(s.mesh.material, s.x, item, camera, pullOverride);
    const picture = item.tex ? pictureTexture(item.tex) : null;
    s.tex.value = picture ? picture.texture : null;
    const uniforms = s.mesh.material.uniforms;
    uniforms.uSixWay!.value = null;
    if (item.tex && picture) {
      pictureUv(item.tex, picture.size, uvValues);
      s.texUv.value.fromArray(uvValues);
      const sheet = uniforms.uSheet!.value as Float32Array;
      const panel = sheetUniforms(sheet, item.tex, frame.lights, frame);
      if (panel) {
        const six = pictureTexture(panel);
        if (six) { uniforms.uSixWay!.value = six.texture; sheet[3] = 2; }
        else sheetUniforms(sheet, item.tex, frame.lights, NO_PANEL);
      }
    }
    if (item.kind === 'field') {
      if (item.data[90]) {
        s.mesh.material.uniforms.uPath!.value = item.path ? pathTexture(item.path) : null;
        const impact: T.Vector4 = s.mesh.material.uniforms.uImpact!.value;
        if (item.contact) impact.fromArray(item.contact);
        else impact.set(0, 0, 0, 0);
      }
      s.data.set(item.data);
      s.mesh.geometry.instanceCount = count;
      return s.mesh;
    }
    const { first } = item;
    if (count > s.cap) {
      let cap = s.cap;
      while (cap < count) cap *= 2;
      const old = s.mesh.geometry;
      const g = marksGeometry(cap);
      g.geometry.boundingSphere = big;
      g.geometry.userData.isVfx = true;
      s.mesh.geometry = g.geometry;
      old.dispose();
      s.cap = cap; s.data = g.data; s.buffer = g.buffer;
    }
    const n = count * MARK_FLOATS;
    s.data.set(frame.marks.subarray(first * MARK_FLOATS, first * MARK_FLOATS + n));
    if (s.buffer) {
      s.buffer.clearUpdateRanges();
      s.buffer.addUpdateRange(0, n);
      s.buffer.needsUpdate = true;
    }
    s.mesh.geometry.instanceCount = count;
    return s.mesh;
  };

  // ---------------------------------------------------------------- ribbons: plain triangles

  const ribbonGeometry = (cap: number): { geometry: T.BufferGeometry; data: Float32Array; buffer: T.InterleavedBuffer } => {
    const geometry = new THREE.BufferGeometry();
    const data = new Float32Array(cap * RIBBON_FLOATS);
    const buffer = new THREE.InterleavedBuffer(data, RIBBON_FLOATS);
    buffer.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 3; i += 1) geometry.setAttribute(`b${i}`, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
    // three takes the vertex count from `position`, so the placeholder is as long as the buffer. It stays zero (and is
    // uploaded once): a game pass that swaps in scene.overrideMaterial then sees only degenerate triangles.
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    return { geometry, data, buffer };
  };

  const solids = new Pool<Slot<T.InstancedBufferGeometry>>(() => {
    const g = solidGeometry(THREE, 'shards', 16);
    const look = newLook(), x = newExtras();
    const uniforms = { uStyle: look.style, uInk: look.ink, uMesh: { value: new Float32Array(48) }, ...clipSet(x) };
    const mat = material(meshVertex('three'), meshFragment('three'), uniforms, depthTest);
    mat.polygonOffset = false;
    return { mesh: mesh(g.geometry, mat, look, null), cap: g.cap, data: g.data, buffer: g.buffer, look, x,
      floor: { value: new THREE.Vector4() }, pull: { value: new THREE.Vector2() }, tex: { value: null }, texUv: { value: new THREE.Vector4() } };
  });
  const drawSolid = (frame: Frame, item: MeshItem, camera: T.Camera): T.Object3D => {
    const s = solids.next();
    const old = s.mesh.geometry;
    if (old.userData.meshKind !== item.geometry || old.userData.silhouette !== item.silhouette || s.cap < item.count) {
      const g = solidGeometry(THREE, item.geometry, Math.max(s.cap, item.count), item.silhouette);
      g.geometry.boundingSphere = big;
      g.geometry.userData.isVfx = true;
      s.mesh.geometry = g.geometry;
      s.cap = g.cap; s.data = g.data; s.buffer = g.buffer;
      old.dispose();
    }
    paint(s.look, frame, item.art);
    dress(s.mesh.material, s.x, item, camera);
    meshUniforms(frame, item, s.mesh.material.uniforms.uMesh!.value);
    s.data.set(item.instances);
    if (s.buffer) {
      s.buffer.clearUpdateRanges();
      s.buffer.addUpdateRange(0, item.instances.length);
      s.buffer.needsUpdate = true;
    }
    s.mesh.geometry.instanceCount = item.count;
    return s.mesh;
  };

  const ribbons = new Pool<Slot<T.BufferGeometry>>(() => {
    const g = ribbonGeometry(256);
    const floor: V4 = { value: new THREE.Vector4() };
    const pull: V2 = { value: new THREE.Vector2() };
    const look = newLook();
    const x = newExtras();
    const uniforms = { uStyle: look.style, uInk: look.ink, uFloor: floor, uPull: pull, ...clipSet(x) };
    const mat = material(src.ribbonVs, src.ribbonFs, uniforms, depthTest);
    const tex = { value: null };
    const texUv: V4 = { value: new THREE.Vector4() };
    return { mesh: mesh(g.geometry, mat, look, null), cap: 256, data: g.data, buffer: g.buffer, floor, pull, look, x, tex, texUv };
  });

  const drawRibbon = (frame: Frame, item: RibbonItem, camera: T.Camera): T.Object3D => {
    const { first, count } = item;
    const s = ribbons.next();
    stand(s.floor, s.pull, null);
    paint(s.look, frame, item.art);
    dress(s.mesh.material, s.x, item, camera);
    if (count > s.cap) {
      let cap = s.cap;
      while (cap < count) cap *= 2;
      const old = s.mesh.geometry;
      const g = ribbonGeometry(cap);
      g.geometry.boundingSphere = big;
      g.geometry.userData.isVfx = true;
      s.mesh.geometry = g.geometry;
      old.dispose();
      s.cap = cap; s.data = g.data; s.buffer = g.buffer;
    }
    const n = count * RIBBON_FLOATS;
    s.data.set(frame.verts.subarray(first * RIBBON_FLOATS, first * RIBBON_FLOATS + n));
    if (s.buffer) {
      s.buffer.clearUpdateRanges();
      s.buffer.addUpdateRange(0, n);
      s.buffer.needsUpdate = true;
    }
    s.mesh.geometry.setDrawRange(0, count);
    return s.mesh;
  };

  // ---------------------------------------------------------------- shapes and text: one quad each

  const quadSlot = (fragmentShader: string, screen: boolean, text: boolean, warp = false): QuadSlot => {
    const v4 = (): V4 => ({ value: new THREE.Vector4() });
    const slot: Omit<QuadSlot, 'mesh'> = {
      screen,
      pos: v4(), u: { value: new THREE.Vector3() }, v: { value: new THREE.Vector3() },
      floor: v4(), pull: { value: new THREE.Vector2() }, look: newLook(), x: newExtras(),
      p: [v4(), v4(), v4(), v4()], c: [v4(), v4(), v4()], t: v4(), q: v4(),
      tex: { value: null }, tint: v4(),
    };
    const uniforms: Uniforms = text
      ? { uStyle: slot.look.style, uPos: slot.pos, uU: slot.u, uV: slot.v, uFloor: slot.floor, uPull: slot.pull, uTex: slot.tex, uTint: slot.tint, uInk: slot.look.ink }
      : {
          uStyle: slot.look.style, uInk: slot.look.ink, uPos: slot.pos, uU: slot.u, uV: slot.v, uFloor: slot.floor, uPull: slot.pull, uT: slot.t, uQ: slot.q,
          uP0: slot.p[0] as V4, uP1: slot.p[1] as V4, uP2: slot.p[2] as V4, uP3: slot.p[3] as V4,
          uC0: slot.c[0] as V4, uC1: slot.c[1] as V4, uC2: slot.c[2] as V4,
        };
    Object.assign(uniforms, clipSet(slot.x));
    if (warp) uniforms.uScene = sceneImage;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', placeholder());
    const mat = material(src.quadVs, fragmentShader, uniforms, depthTest && !screen);
    return { ...slot, mesh: mesh(geometry, mat, slot.look, screen ? slot.q : null) };
  };

  const shapes = new Map<string, Pool<QuadSlot>>();
  /** The meshes of one shape, apart for those that cover the screen: they are never tested against the scene's depth. */
  const shapePool = (def: ShapeItem['def'], screen: boolean): Pool<QuadSlot> => {
    const key = `${shapeKey(def)}|${screen ? 'screen' : 'world'}`;
    let pool = shapes.get(key);
    if (!pool) {
      const fs = def.warp ? warpFragment(def, 'three', !!copy) : shapeFragment('three', def, deep);
      pool = new Pool(() => quadSlot(fs, screen, false, def.warp));
      shapes.set(key, pool);
    }
    return pool;
  };
  const drawShape = (frame: Frame, item: ShapeItem, camera: T.Camera, pullOverride?: number): T.Object3D | null => {
    if (item.def.warp && !sceneColor && !(copy && item.heat)) return null;
    if (item.heat) {
      camera.updateWorldMatrix(true, false);
      anchor.fromArray(item.pos).applyMatrix4(camera.matrixWorldInverse);
      if (anchor.z >= 0) return null;
    }
    const s = shapePool(item.def, item.screen).next();
    stand(s.floor, s.pull, item);
    paint(s.look, frame, item.art);
    dress(s.mesh.material, s.x, item, camera, pullOverride);
    let ax = 0;
    let ay = 0;
    let unit = 0;
    if (item.screen) {
      s.pos.value.set(0, 0, 0, 1);
      s.u.value.set(1, 0, 0);
      s.v.value.set(0, 1, 0);
      // One effect unit at the effect's origin, measured in half screen heights: what GLSL reads as UNIT.
      camera.updateWorldMatrix(true, false);
      anchor.set(item.pos[0], item.pos[1], item.pos[2]).applyMatrix4(camera.matrixWorldInverse);
      const e = camera.projectionMatrix.elements;
      unit = ((item.unit ?? 0) * Math.abs(e[5] ?? 1)) / (Math.abs((e[11] ?? 0) * anchor.z + (e[15] ?? 1)) || 1);
      if (item.anchor) {
        anchor.set(item.anchor[0], item.anchor[1], item.anchor[2]).project(camera);
        ax = anchor.x;
        ay = anchor.y;
      }
    } else {
      s.pos.value.set(item.pos[0], item.pos[1], item.pos[2], 0);
      s.u.value.set(item.u[0], item.u[1], item.u[2]);
      s.v.value.set(item.v[0], item.v[1], item.v[2]);
    }
    for (let i = 0; i < 4; i += 1) s.p[i]?.value.fromArray(item.p, i * 4);
    for (let i = 0; i < 3; i += 1) s.c[i]?.value.fromArray(item.c, i * 4);
    if (item.screen && s.c[2]) s.c[2].value.w = unit;
    if (copy && item.def.warp) s.mesh.material.userData.heat = item.t[3];
    s.t.value.set(item.t[0], item.t[1], item.t[2], item.t[3]);
    const aspect = item.screen ? (fixedSize ? fixedSize.width / Math.max(1, fixedSize.height) : s.q.value.y || 1) : item.aspect;
    s.q.value.set(item.add, aspect, ax, ay);
    return s.mesh;
  };

  const texts = new Map<string, { texture: T.CanvasTexture; aspect: number; used: number }>();
  const textTexture = (item: TextItem): { texture: T.CanvasTexture; aspect: number } | null => {
    const key = `${item.family}|${item.weight}|${item.outline}|${item.text}`;
    const hit = texts.get(key);
    if (hit) {
      hit.used = updateGen;
      texts.delete(key);
      texts.set(key, hit);
      return hit;
    }
    // The same drawing as the gl2 renderer's textTexture: white fill, black outline, read as tint and ink.
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const font = `${item.weight} ${TEXT_PX}px ${item.family}`;
    ctx.font = font;
    const pad = Math.ceil(TEXT_PX * (0.2 + item.outline));
    canvas.width = Math.max(4, Math.ceil(ctx.measureText(item.text).width) + pad * 2);
    canvas.height = Math.ceil(TEXT_PX * 1.3) + pad * 2;
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    if (item.outline > 0) {
      ctx.lineWidth = TEXT_PX * item.outline * 2;
      ctx.strokeStyle = '#000';
      ctx.strokeText(item.text, canvas.width / 2, canvas.height / 2);
    }
    ctx.fillStyle = '#fff';
    ctx.fillText(item.text, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    // Sampled as data (masks), exactly as uploaded: no flip, no colour decode, no mipmaps.
    texture.flipY = false;
    texture.premultiplyAlpha = false;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.userData.isVfx = true;
    const made = { texture, aspect: canvas.width / canvas.height, used: updateGen };
    texts.set(key, made);
    if (texts.size > TEXT_CACHE) evictUnused(texts, TEXT_CACHE);
    return made;
  };

  const textPool = new Pool<QuadSlot>(() => quadSlot(src.textFs, false, true));
  const drawText = (frame: Frame, item: TextItem, camera: T.Camera): T.Object3D | null => {
    const tex = textTexture(item);
    if (!tex) return null;
    const s = textPool.next();
    stand(s.floor, s.pull, item);
    paint(s.look, frame, item.art);
    dress(s.mesh.material, s.x, item, camera);
    const k = tex.aspect * 1.3;
    s.tex.value = tex.texture;
    s.pos.value.set(item.pos[0], item.pos[1], item.pos[2], 0);
    s.u.value.set(item.u[0] * k, item.u[1] * k, item.u[2] * k);
    s.v.value.set(item.v[0] * 1.3, item.v[1] * 1.3, item.v[2] * 1.3);
    s.tint.value.set(item.rgba[0], item.rgba[1], item.rgba[2], item.rgba[3]);
    return s.mesh;
  };

  // ---------------------------------------------------------------- lights

  const lights: T.PointLight[] = [];
  if (options.lights) {
    for (let i = 0; i < Math.max(0, options.maxLights ?? 2); i += 1) {
      const light = new THREE.PointLight(0xffffff, 0, 0, 2);
      light.name = 'OpenVFX light';
      light.userData.isVfx = true;
      group.add(light);
      lights.push(light);
    }
  }

  const syncLights = (list: readonly LightItem[]): void => {
    if (lights.length && list.length > lights.length && options.brightestLights?.()) {
      const power = (l: LightItem) => l.intensity * l.radius * l.radius;
      // Never reorder the frame array: mesh and sheet lighting still index it in draw order.
      list = [...list].sort((a, b) => power(b) - power(a));
    }
    lights.forEach((light, i) => {
      const l = list[i];
      if (!l) {
        light.intensity = 0;
        return;
      }
      light.color.setRGB(l.r, l.g, l.b, THREE.SRGBColorSpace);
      light.intensity = l.intensity * l.radius * l.radius * lightScale;
      light.distance = l.radius;
      light.position.set(l.x, l.y, l.z);
    });
  };

  // ---------------------------------------------------------------- frame sync

  const pools = (): Pool<QuadSlot | Slot<T.BufferGeometry>>[] => [marks, fields, spatialFields, ribbons, solids, textPool, ...shapes.values()];
  let drawn = 0;

  // ---------------------------------------------------------------- warm-up

  /** Every program a warm-up was asked for, by key, with the mesh that was made for it. */
  const plan = new Map<string, Ghost>();
  /** Those waiting for their first draw, oldest first. */
  const ghosts = new Map<T.ShaderMaterial, Ghost>();
  /** The one shown by the last update, until three has drawn it. */
  let shown: Ghost | null = null;
  const queue = (list: Iterable<Ghost>): void => {
    for (const g of list) if (g !== shown) ghosts.set(g.slot.mesh.material, g);
  };

  /** Called as three is about to draw one of the meshes with its own material. */
  const seen = (r: T.WebGLRenderer, camera: T.Camera, mat: T.ShaderMaterial): void => {
    // A warmed program has now had its first draw: as the mesh shown for that, or in a real frame.
    if (shown && shown.slot.mesh.material === mat) shown = null;
    else if (ghosts.size > 0) {
      const waiting = ghosts.get(mat);
      if (waiting && waiting.slot.x.blend === blendDefine(waiting.use.blend)) ghosts.delete(mat);
    }
    if (plan.size === 0) return;
    programs.seen(r, camera);
  };

  /** The mesh a program is warmed with: one of its pool, in its blend. Null for a warp without a picture. */
  const warmSlot = (use: ProgramUse): { slot: Slot<T.BufferGeometry> | QuadSlot; pool: Pool<Slot<T.BufferGeometry> | QuadSlot>; index: number } | null => {
    if (use.kind === 'shape' && (!use.shape || (use.shape.warp && !sceneColor))) return null;
    const pool: Pool<Slot<T.BufferGeometry> | QuadSlot> = use.kind === 'marks' ? marks : use.kind === 'field' ? (use.spatial ? spatialFields : fields) : use.kind === 'ribbon' ? ribbons
      : use.kind === 'mesh' ? solids : use.kind === 'text' ? textPool : shapePool(use.shape as ShapeItem['def'], use.screen === true);
    // One mesh for each blend of a pool. A material keeps every program it has drawn with, so each of these keeps
    // its program alive for as long as the renderer lives, whatever blend a frame gives the mesh later.
    const index = use.blend === 'multiply' ? 1 : use.blend === 'screen' ? 2 : 0;
    const used = pool.used;
    pool.used = pool.list.length;
    while (pool.list.length <= index) pool.next();
    pool.used = used;
    const slot = pool.list[index];
    return slot ? { slot, pool, index } : null;
  };

  const programs = createWarmup(THREE, {
    group,
    hasLights: () => lights.length > 0,
    prepare() {
      for (const g of plan.values()) if (g.index >= g.pool.used) blended(g.slot.mesh.material, g.slot.x, g.use.blend);
    },
    add(key, use) {
      if (plan.has(key)) return true;
      if (use.shape?.warp) use = { kind: 'shape', shape: use.shape, screen: true };
      const made = warmSlot(use);
      if (!made) return false;
      plan.set(key, { key, use, ...made });
      return true;
    },
    queueFirst(key) {
      const first = plan.get(key);
      if (first && !shown && ghosts.size === 0) queue([first]);
    },
    queueAll: () => queue(plan.values()),
  });

  /**
   * Show one warmed mesh that has not drawn yet, shrunk to a point, so that three draws with its program in this
   * frame's render: the driver then does what it leaves for a program's first draw, and no pixel is touched. A mesh
   * the frame itself is using is left for a later frame.
   */
  const haunt = (): void => {
    if (programs.busy) return;
    // The last one was shown and never drawn (nothing was rendered since): show it again.
    let g = shown;
    if (!g) {
      for (const waiting of ghosts.values()) {
        if (waiting.index >= waiting.pool.used) {
          g = waiting;
          break;
        }
      }
    }
    if (!g || g.index < g.pool.used) return;
    if (g !== shown) {
      ghosts.delete(g.slot.mesh.material);
      shown = g;
    }
    const s = g.slot;
    blended(s.mesh.material, s.x, g.use.blend);
    s.x.clipB.value.set(0, 0, 0, 0);
    s.x.mask.value = null;
    if ('data' in s) {
      // Marks, fields, meshes and ribbons: one instance or one triangle of zeros, which has no size.
      const n = g.use.kind === 'field' ? FIELD_FLOATS : g.use.kind === 'mesh' ? 12 : g.use.kind === 'marks' ? MARK_FLOATS : 3 * RIBBON_FLOATS;
      s.data.fill(0, 0, n);
      if (s.buffer) {
        s.buffer.clearUpdateRanges();
        s.buffer.addUpdateRange(0, n);
        s.buffer.needsUpdate = true;
      }
      s.tex.value = null;
      if (g.use.kind === 'marks' || g.use.kind === 'field' || g.use.kind === 'mesh') (s.mesh.geometry as T.InstancedBufferGeometry).instanceCount = 1;
      else s.mesh.geometry.setDrawRange(0, 3);
    } else {
      // A quad with no width and no height.
      s.pos.value.set(0, 0, 0, 0);
      s.u.value.set(0, 0, 0);
      s.v.value.set(0, 0, 0);
      // The first text a page draws also pays for the browser's first copy of a canvas into a texture: make one now.
      if (g.use.kind === 'text' && g.use.font && typeof document === 'object') {
        const tex = textTexture({ kind: 'text', text: '0', ...g.use.font, pos: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], rgba: [1, 1, 1, 1] });
        s.tex.value = tex ? tex.texture : null;
      }
    }
    s.mesh.renderOrder = baseOrder;
    s.mesh.visible = true;
  };

  const drawVolume = (frame: Frame, item: VolumeItem, camera: T.Camera): T.Object3D | null => {
    const pull = objectPulls?.get(item);
    const flat = () => item.sheet ? drawMarks(frame, item.sheet, camera, pull) : drawShape(frame, item.fallback, camera, pull);
    if (options.volumes === false) return flat();
    const pass = volumes ??= volumePass(THREE, group, options, gain, pictureTexture);
    return pass?.draw(frame, item, camera) ?? flat();
  };

  const update = (frame: Frame, camera: T.Camera, size?: RenderSize): void => {
    if (programs.disposed) return;
    updateGen += 1;
    volumes?.reset();
    fixedSize = size ?? null;
    groundN.set(frame.ground[0], frame.ground[1], frame.ground[2]);
    for (const p of pools()) p.used = 0;
    drawn = 0;
    viewProjFor = null;
    frame.items.forEach((item, i) => {
      if (!ready(item)) return;
      const obj = item.kind === 'marks' || item.kind === 'field' ? drawMarks(frame, item, camera)
        : item.kind === 'ribbon' ? drawRibbon(frame, item, camera)
        : item.kind === 'mesh' ? drawSolid(frame, item, camera)
        : item.kind === 'volume' ? drawVolume(frame, item, camera)
        : item.kind === 'shape' ? drawShape(frame, item, camera)
        : drawText(frame, item, camera);
      if (!obj) return;
      obj.renderOrder = baseOrder + i;
      obj.visible = true;
      drawn += 1;
    });
    for (const p of pools()) {
      for (let i = p.used; i < p.list.length; i += 1) {
        const s = p.list[i];
        if (s) s.mesh.visible = false;
      }
    }
    if (shown || ghosts.size > 0) haunt();
    if (pictures.size > PICTURE_CACHE) evictUnused(pictures, PICTURE_CACHE);
    if (texts.size > TEXT_CACHE) evictUnused(texts, TEXT_CACHE);
    if (options.lights) syncLights(frame.lights);
  };

  return {
    object: group,
    update,
    get drawn() { return drawn; },
    lights,
    warm: programs.warm,
    prewarm(camera, webgl, target) {
      if (programs.disposed || plan.size === 0) {
        return Promise.resolve({ asked: 0, built: 0, failed: [], parallel: false, ms: 0 });
      }
      const gl = webgl ?? programs.lastWebgl;
      const uses = Array.from(plan.values(), (g) => g.use);
      return programs.warm(uses, gl ? { webgl: gl, camera, target } : undefined);
    },
    // While a build is under way, every program of the plan is still to come.
    get unprimed() { return programs.busy ? plan.size : ghosts.size + (shown ? 1 : 0); },
    dispose() {
      if (programs.disposed) return;
      drawn = 0;
      plan.clear();
      ghosts.clear();
      shown = null;
      const materials: T.ShaderMaterial[] = [];
      for (const p of pools()) {
        for (const s of p.list) {
          s.mesh.geometry.dispose();
          materials.push(s.mesh.material);
          group.remove(s.mesh);
        }
        p.list.length = 0;
        p.used = 0;
      }
      volumes?.dispose();
      sceneDepth.value = null;
      copy?.dispose();
      sceneImage.value = null;
      programs.dispose(materials);
      shapes.clear();
      for (const t of texts.values()) t.texture.dispose();
      texts.clear();
      for (const texture of paths.values()) texture.dispose();
      paths.clear();
      for (const t of pictures.values()) t.texture.dispose();
      pictures.clear();
      for (const light of lights) {
        group.remove(light);
        light.dispose();
      }
      lights.length = 0;
      group.removeFromParent();
    },
  };
}
