import type * as T from 'three';
import { reducedLights, type Frame, type VolumeItem } from '../../core/frame.ts';
import type { ThreeLib, ThreeRendererOptions } from './renderer.ts';
import { MARK_FLOATS, pictureUv } from '../../core/glsl.ts';
import { NO_PANEL, SHEET_FLOATS, sheetUniforms } from '../../core/sheet-uniforms.ts';
import { VOLUME_SHEETS } from '../../core/volume.ts';
import type { Picture } from '../../core/types.ts';
import { volumeCache } from './volume-cache.ts';
import { vertex, march, composite } from './volume-shader.ts';

export type VolumeLib = Pick<typeof T, 'WebGLRenderTarget' | 'Data3DTexture' | 'RedFormat' | 'RepeatWrapping' | 'Scene'> & Partial<Pick<typeof T, 'RGFormat'>>;

/** No GPU objects until the first admitted layer. A partial three namespace can always draw its fallback. */
export function volumePass(lib: ThreeLib, group: T.Group, options: ThreeRendererOptions, gain: number,
  pictureTexture: (pic: Picture) => { texture: T.Texture; size: readonly [number, number] } | null) {
  if (!lib.WebGLRenderTarget || !lib.Data3DTexture || !lib.Scene || !lib.RedFormat || !lib.RepeatWrapping) return null;
  const three = lib as ThreeLib & VolumeLib;
  const sequences = volumeCache(three, typeof options.volumes === 'object' ? options.volumes : {
    sequences: Object.fromEntries(VOLUME_SHEETS.map(name => [name, `./vfx/sheets/volumes/${name}.json`])),
  });
  // Pack three offset copies for a single trilinear displacement lookup. Red
  // retains the original sequence used by explicitly authored volumes.
  const bytes = new Uint8Array(4 * 32 ** 3);
  let seed = 197;
  for (let i = 0; i < bytes.length; i += 4) bytes[i] = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24;
  for (let i = 0; i < 32 ** 3; i++) {
    const x = i & 31, y = i >> 5 & 31, z = i >> 10;
    const at = (d: number) => 4 * (((z+d & 31) * 32 + (y+d & 31)) * 32 + (x+d & 31));
    bytes[4*i+1] = bytes[at(11)]!;
    bytes[4*i+2] = bytes[at(-7)]!;
  }
  const grain = new three.Data3DTexture(bytes, 32, 32, 32);
  grain.minFilter = grain.magFilter = three.LinearFilter;
  grain.wrapS = grain.wrapT = grain.wrapR = three.RepeatWrapping;
  grain.needsUpdate = true;
  const target = new three.WebGLRenderTarget(1, 1, { depthBuffer: false, generateMipmaps: false });
  const scene = new three.Scene();
  const geo = new three.BufferGeometry();
  geo.setAttribute('position', new three.BufferAttribute(new Float32Array([0,0,0, 1,0,0, 1,1,0, 0,0,0, 1,1,0, 0,1,0]), 3));
  const depth = options.depthTest !== false && options.softParticles?.depth;
  const defines = depth ? { WITH_DEPTH: 1 } : {};
  const vp = new three.Vector4(), corner = new three.Vector4(), bounds = new three.Vector4();
  const box = new three.Matrix4(), inverse = new three.Matrix4(), clip = new three.Matrix4(), toBox = new three.Matrix4();
  const common = { bounds: { value: bounds }, boxToClip: { value: clip }, clipToBox: { value: toBox }, sceneZ: { value: depth || null } };
  const lights = new Float32Array(32), recipe = new three.Vector4();
  const density = { automatic: { value: false }, baked: { value: grain }, sampleFrames: { value: new three.Vector4() } };
  const sheet = { uTex: { value: null as T.Texture | null }, uSixWay: { value: null as T.Texture | null },
    uSheet: { value: new Float32Array(SHEET_FLOATS) }, uTexUv: { value: new Float32Array(4) },
    markCenter: { value: new three.Vector3() }, markU: { value: new three.Vector3() }, markV: { value: new three.Vector3() },
    sideView: { value: 0 }, cursor: { value: 0 }, tint: { value: new three.Vector3() } };
  const uniforms = { ...common, ...density, marchSteps: { value: 28 }, boxToWorld: { value: box }, worldToBox: { value: inverse },
    grain: { value: grain }, paint: { value: new Float32Array(12) }, lights: { value: lights },
    recipe: { value: recipe }, clockSeed: { value: new three.Vector4() } };
  const pass = new three.ShaderMaterial({ glslVersion: three.GLSL3, uniforms, defines, vertexShader: vertex,
    fragmentShader: march, depthWrite: false, depthTest: false, toneMapped: false });
  const quad = new three.Mesh(geo, pass);
  quad.frustumCulled = false;
  scene.add(quad);
  const opacity = new three.Vector3();
  const display = new three.ShaderMaterial({ name: 'OpenVFX volume', glslVersion: three.GLSL3, defines,
    uniforms: { ...common, ...density, ...sheet, boxToWorld: uniforms.boxToWorld, worldToBox: uniforms.worldToBox, image: { value: target.texture }, opacityAddGain: { value: opacity } },
    vertexShader: vertex, fragmentShader: composite, depthTest: options.depthTest !== false, depthWrite: false,
    transparent: true, premultipliedAlpha: true, toneMapped: options.toneMapped === true });

  function before(r: T.WebGLRenderer, camera: T.Camera, item: VolumeItem, frame: Frame) {
    r.getCurrentViewport(vp);
    const [steps, divisor] = frame.volumeQuality ?? [28, 2];
    density.automatic.value = !!item.sheet;
    uniforms.marchSteps.value = steps;
    target.setSize(Math.max(1, Math.ceil(vp.z / divisor)), Math.max(1, Math.ceil(vp.w / divisor)));
    box.fromArray(item.box);
    inverse.copy(box).invert();
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(box);
    toBox.copy(clip).invert();
    // Restrict both passes to the box; near-plane crossings conservatively cover the viewport.
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, 1).applyMatrix4(clip);
      if (corner.w <= 0) { x0 = y0 = 0; x1 = y1 = 1; break; }
      const x = .5 + .5 * corner.x / corner.w, y = .5 + .5 * corner.y / corner.w;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    bounds.set(Math.max(0, x0 - 2 / target.width), Math.max(0, y0 - 2 / target.height),
      Math.min(1, x1 + 2 / target.width), Math.min(1, y1 + 2 / target.height));
    const s = item.fallback;
    const sequence = item.sequence && sequences?.get(item.sequence);
    const sample = uniforms.sampleFrames.value;
    let phase = s.t[1];
    if (item.sheet?.tex) {
      const eye = camera.matrixWorld.elements;
      if (camera.projectionMatrix.elements[15] === 0) corner.set(eye[12], eye[13], eye[14], 1);
      else corner.set(eye[8], eye[9], eye[10], 0);
      corner.applyMatrix4(inverse);
      sheet.sideView.value = Math.hypot(corner.x, corner.y) / Math.max(.001, Math.hypot(corner.x, corner.y, corner.z));
      const pic = item.sheet.tex, texture = pictureTexture(pic);
      if (!texture) return;
      const m = frame.marks, offset = item.sheet.first * MARK_FLOATS;
      sheet.markCenter.value.fromArray(s.pos);
      sheet.markU.value.fromArray(s.u);
      sheet.markV.value.fromArray(s.v);
      sheet.uTex.value = texture.texture;
      pictureUv(pic, texture.size, sheet.uTexUv.value);
      const u = sheet.uSheet.value;
      const panel = sheetUniforms(u, pic, frame.lights, frame);
      sheet.uSixWay.value = panel ? pictureTexture(panel)?.texture ?? null : null;
      if (sheet.uSixWay.value) u[3] = 2;
      else if (panel) sheetUniforms(u, pic, frame.lights, NO_PANEL);
      sheet.cursor.value = m[offset + 7]!;
      phase = sheet.cursor.value / Math.max(1, u[2]! > 0 ? u[2]! : -u[2]! - 1);
      if (m[offset + 11]! > .5) sheet.tint.value.fromArray(m, offset + 12);
      else sheet.tint.value.set(1, 1, 1);
      opacity.set(m[offset + 15]!, m[offset + 16]!, gain);
    } else opacity.set(s.t[3], s.add, gain);
    if (sequence) {
      const p = Number.isFinite(phase)
        ? (sequence.loop ? ((phase % 1) + 1) % 1 : Math.min(1, Math.max(0, phase)))
        : 0;
      const cursor = p * (sequence.loop ? sequence.frames : sequence.frames - 1);
      const max = sequence.frames - 1;
      const i = sequence.loop ? Math.floor(cursor) % sequence.frames : Math.min(max, Math.floor(cursor));
      const next = sequence.loop ? (i + 1) % sequence.frames : Math.min(max, i + 1);
      sample.set(i, next, cursor - Math.floor(cursor), Math.ceil(sequence.frames / 16));
      uniforms.baked.value = sequence.texture;
    } else {
      sample.set(0, 0, 0, 0);
      uniforms.baked.value = grain;
    }
    uniforms.paint.value.set(item.smokePaint ?? s.c);
    uniforms.clockSeed.value.fromArray(s.t);
    recipe.set(item.density, item.turbulence, item.flow, s.add);
    lights.fill(0);
    let packed = 0;
    for (let i = 0; i < frame.lights.length && packed < 4; i++) {
      const l = frame.lights[i]!;
      if (reducedLights.has(l) || !(l.radius > 0 && l.intensity > 0)) continue;
      lights.set([l.x, l.y, l.z, l.radius, l.r * l.intensity, l.g * l.intensity, l.b * l.intensity, 0], packed * 8);
      packed++;
    }
    // A nested render just before this layer preserves transparent ordering and reuses one target for every box.
    const prior = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const clear = r.autoClear, xr = r.xr.enabled;
    try {
      r.xr.enabled = false; r.autoClear = false;
      r.setRenderTarget(target);
      pass.uniformsNeedUpdate = true;
      r.render(scene, camera);
    } finally {
      r.setRenderTarget(prior, face, mip);
      r.autoClear = clear; r.xr.enabled = xr;
    }
    display.uniformsNeedUpdate = true;
  }

  function slot() {
    const mesh = new three.Mesh(geo, display);
    mesh.userData.isVfx = true;
    mesh.raycast = () => {};
    mesh.frustumCulled = false;
    group.add(mesh);
    const s = { mesh, item: null as VolumeItem | null, frame: null as Frame | null };
    mesh.onBeforeRender = (r, _scene, camera, _geo, material) => {
      if (s.item && s.frame && material === display) before(r, camera, s.item, s.frame);
    };
    return s;
  }
  const slots: ReturnType<typeof slot>[] = [];
  let used = 0;
  // Compile the march and composite separately. Until each is ready, keep drawing the ordinary layer.
  let stage = 0, pending = false, retired = false, released = false, gen = 0;
  function release() {
    if (released) return;
    released = true;
    pass.dispose(); display.dispose(); target.dispose(); grain.dispose(); geo.dispose();
  }
  let unwatch: (() => void) | undefined;
  let watchedCanvas: EventTarget | undefined;
  function onContextChange() {
    gen++;
    pending = false;
    stage = 0;
    if (retired) {
      unwatch?.();
      release();
    }
  }
  function watch(gl: T.WebGLRenderer | undefined) {
    const canvas = gl?.domElement;
    if (!canvas || canvas === watchedCanvas || typeof canvas.addEventListener !== 'function') return;
    unwatch?.();
    watchedCanvas = canvas;
    canvas.addEventListener('webglcontextlost', onContextChange);
    canvas.addEventListener('webglcontextrestored', onContextChange);
    unwatch = () => {
      canvas.removeEventListener('webglcontextlost', onContextChange);
      canvas.removeEventListener('webglcontextrestored', onContextChange);
      watchedCanvas = undefined;
      unwatch = undefined;
    };
  }
  watch(options.progressive?.webgl);
  const uploaded = new WeakSet<object>();
  function ready(camera: T.Camera) {
    const schedule = options.progressive;
    if (!schedule) return true;
    const gl = schedule.webgl;
    watch(gl);
    if (gl?.getContext?.()?.isContextLost()) return false;
    if (stage === 2) return true;
    if (pending || !schedule.admit()) return false;
    if (!gl?.compileAsync) { stage = 2; return false; }
    const object = stage === 0 ? scene : new three.Mesh(geo, display);
    const token = ++gen;
    pending = true;
    const previous = gl.getRenderTarget(), face = gl.getActiveCubeFace(), mip = gl.getActiveMipmapLevel();
    try {
      if (stage === 0) gl.setRenderTarget(target);
      void gl.compileAsync(object, camera).then(
        () => { if (token === gen) stage++; },
        () => { if (token === gen) stage = -1; },
      ).finally(() => {
        if (token !== gen) return;
        pending = false;
        if (retired) {
          unwatch?.();
          release();
        }
      });
    } catch {
      if (token === gen) { pending = false; stage = -1; }
    } finally {
      if (gl.getRenderTarget() !== previous) gl.setRenderTarget(previous, face, mip);
    }
    return false;
  }
  return {
    reset() {
      for (const s of slots) { s.mesh.visible = false; s.item = null; s.frame = null; }
      used = 0;
    },
    draw(frame: Frame, item: VolumeItem, camera: T.Camera) {
      const data = item.sequence ? sequences.get(item.sequence) : undefined;
      if (stage < 0 || !ready(camera) || (item.sequence && !data)) return null;
      if (data && !uploaded.has(data)) {
        if (options.progressive && !options.progressive.admit()) return null;
        uploaded.add(data);
      }
      if (item.sheet?.tex && !pictureTexture(item.sheet.tex)) return null;
      const s = slots[used] ??= slot();
      used++;
      s.item = item; s.frame = frame;
      return s.mesh;
    },
    dispose() {
      if (retired) return;
      for (const s of slots) group.remove(s.mesh);
      sequences?.dispose();
      retired = true;
      if (!pending) {
        unwatch?.();
        release();
      }
    },
  };
}
