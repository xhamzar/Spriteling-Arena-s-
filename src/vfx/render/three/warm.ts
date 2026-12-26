import type * as T from 'three';
import type { ProgramUse, WarmReport } from '../../core/glsl.ts';
import { programKey } from '../../core/glsl.ts';

/** What a warm-up builds with: the game's own WebGLRenderer, as it will draw the effects. */
export interface WarmOn {
  webgl: T.WebGLRenderer;
  /** The camera the scene is drawn with: three counts the lights this camera sees. */
  camera: T.Camera;
  /**
   * What the game draws its scene into: null for the screen, or a render target (a post-processing composer's, or
   * any other: it is only made current while the programs are set up). Default: what the renderer draws to now.
   */
  target?: T.WebGLRenderTarget | null;
}

/** A warm-up reads its list and makes meshes for at most this many milliseconds at a time. */
const WARM_SLICE = 4;

/** The mesh pools stay in the renderer. Only the driver work outlives a frame. */
interface Meshes {
  group: T.Group;
  hasLights(): boolean;
  prepare(): void;
  add(key: string, use: ProgramUse): boolean;
  queueFirst(key: string): void;
  queueAll(): void;
}

/** Build in the game's own scene and keep materials alive until three has finished checking them. */
export function createWarmup(THREE: Pick<typeof T, 'Group'>, meshes: Meshes) {
  const { group } = meshes;
  const retired: T.ShaderMaterial[] = [];
  const release = (): void => {
    if (building !== 0) return;
    for (const material of retired) material.dispose();
    retired.length = 0;
    if (disposed) {
      for (const entry of watches.values()) entry.remove();
      watches.clear();
    }
  };
  /** For each WebGLRenderer, the ways of drawing that the plan has been built for: see wayOf. */
  const builtFor = new WeakMap<T.WebGLRenderer, Set<string>>();
  // A restored renderer has the same identity but none of its programs. Stop waiting for the old context
  // (compileAsync may never settle), and let the first draw after restoration discover the new one.
  const watches = new Map<T.WebGLRenderer, { pending: Set<() => void>; remove(): void }>();
  const watch = (r: T.WebGLRenderer) => {
    const existing = watches.get(r);
    if (existing) return existing;
    const pending = new Set<() => void>();
    const lost = (): void => {
      builtFor.delete(r);
      for (const cancel of pending) cancel();
    };
    const restored = (): void => {
      builtFor.delete(r);
      if (!disposed) meshes.queueAll();
    };
    const canvas = r.domElement;
    canvas?.addEventListener('webglcontextlost', lost);
    canvas?.addEventListener('webglcontextrestored', restored);
    const entry = { pending, remove() {
      canvas?.removeEventListener('webglcontextlost', lost);
      canvas?.removeEventListener('webglcontextrestored', restored);
    } };
    watches.set(r, entry);
    return entry;
  };
  /** What the last build was done with, for a warm-up that is given no renderer of its own. */
  let last: Required<WarmOn> | null = null;
  /** Builds under way. No first draw is asked for meanwhile: it would wait for the build. */
  let building = 0;
  let disposed = false;
  let scheduled = 0;
  const now = (): number => (typeof performance === 'object' ? performance.now() : Date.now());

  /** three builds a program of its own for each of these: straight to the screen, into a render target, into a headset. */
  const wayOf = (to: T.WebGLRenderTarget | null): string =>
    (to ? ((to as { isXRRenderTarget?: boolean }).isXRRenderTarget === true ? 'xr' : 'target') : 'screen');

  /** Have three build the plan as it draws into `to`. A lost context is not a shader failure. */
  const build = (webgl: T.WebGLRenderer, camera: T.Camera, to: T.WebGLRenderTarget | null): Promise<boolean | 'lost'> => {
    const { pending } = watch(webgl);
    if (webgl.getContext?.().isContextLost()) return Promise.resolve('lost');
    let cancel: () => void;
    const lost = new Promise<'lost'>((resolve) => {
      cancel = () => resolve('lost');
      pending.add(cancel);
    });
    let ways = builtFor.get(webgl);
    if (!ways) {
      ways = new Set();
      builtFor.set(webgl, ways);
    }
    ways.add(wayOf(to));
    last = { webgl, camera, target: to };
    // A mesh the frame is not showing goes back to the blend it was made for.
    meshes.prepare();
    // The scene the effects are in: its lights and fog are part of every program three builds.
    let root: T.Object3D = group;
    while (root.parent) root = root.parent;
    const scene = root !== group && (root as T.Scene).isScene === true ? (root as T.Scene) : null;
    // three counts the lights under what it is handed once more on top of the scene's, and the number of lights is
    // part of a program. So with a light pool the meshes are handed over without the group that holds both.
    let what: T.Object3D = group;
    if (scene && meshes.hasLights()) {
      what = new THREE.Group();
      what.traverseVisible = () => {};
      what.traverse = (visit) => {
        for (const child of group.children) if ((child as T.Mesh).isMesh === true) visit(child);
      };
    }
    let compiling: Promise<unknown>;
    building += 1;
    try {
      const before = webgl.getRenderTarget();
      const face = webgl.getActiveCubeFace();
      const mip = webgl.getActiveMipmapLevel();
      try {
        if (to !== before) webgl.setRenderTarget(to);
        compiling = webgl.compileAsync(what, camera, scene);
      } finally {
        if (webgl.getRenderTarget() !== before) webgl.setRenderTarget(before, face, mip);
      }
    } catch (error) {
      // A lost context, or a renderer that is not three's WebGLRenderer: the programs are built as they are drawn.
      compiling = Promise.reject(error);
    }
    return Promise.race([lost, compiling.then(() => true, (error: unknown) => {
      console.warn(`OpenVFX: three could not build the effects' programs ahead of time: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    })]).finally(() => {
      pending.delete(cancel);
      building -= 1;
      release();
    });
  };

  const seen = (r: T.WebGLRenderer, camera: T.Camera): void => {
    if (disposed) return;
    // Drawn by a renderer, or in a way, that the plan has not been built for: build it, once this render is over.
    const to = r.getRenderTarget();
    if (builtFor.get(r)?.has(wayOf(to))) return;
    const ways = builtFor.get(r) ?? new Set<string>();
    ways.add(wayOf(to));
    builtFor.set(r, ways);
    scheduled += 1;
    setTimeout(() => {
      scheduled -= 1;
      if (disposed) return;
      void build(r, camera, to).then((ok) => {
        if (ok === true && !disposed) meshes.queueAll();
      });
    }, 0);
  };

  const warm = (uses: Iterable<ProgramUse>, on?: WarmOn): Promise<WarmReport> => {
    const started = now();
    const report: WarmReport = { asked: 0, built: 0, failed: [], parallel: false, ms: 0 };
    const list = uses[Symbol.iterator]();
    const asked = new Set<string>();
    /** The programs of this call that this renderer draws. */
    const mine: string[] = [];
    return new Promise((resolve) => {
      const done = (): void => {
        report.ms = now() - started;
        resolve(report);
      };
      const step = (): void => {
        if (disposed) {
          done();
          return;
        }
        // Read the list and make meshes for a few milliseconds at a time: listing what an effect needs builds the effect.
        const until = now() + WARM_SLICE;
        let listed = false;
        while (now() < until) {
          let next: IteratorResult<ProgramUse>;
          try {
            next = list.next();
          } catch (error) {
            console.warn(`OpenVFX: the list of programs to warm up stopped early: ${error instanceof Error ? error.message : String(error)}`);
            next = { done: true, value: undefined };
          }
          if (disposed) {
            done();
            return;
          }
          if (next.done) {
            listed = true;
            break;
          }
          const use = next.value;
          const base = programKey(use);
          const key = use.kind === 'shape' && !use.shape?.warp && use.screen === true ? `${base}|screen` : base;
          if (asked.has(key)) continue;
          asked.add(key);
          report.asked += 1;
          if (meshes.add(key, use)) mine.push(key);
        }
        if (!listed) {
          setTimeout(step, 0);
          return;
        }
        const first = mine[0];
        if (!first) {
          done();
          return;
        }
        const use = on ?? last;
        if (!use) {
          // No renderer to build with yet. Show one mesh: three builds its program as it draws it, and that draw
          // tells this renderer who draws and how, which starts the build of the rest (see seen).
          meshes.queueFirst(first);
          done();
          return;
        }
        report.parallel = (use.webgl.extensions as { has?: (name: string) => boolean } | undefined)?.has?.('KHR_parallel_shader_compile') === true;
        const to = use.target === undefined ? use.webgl.getRenderTarget() : use.target;
        void build(use.webgl, use.camera, to).then((ok) => {
          if (ok === 'lost') report.lost = true;
          else if (ok) {
            report.built = mine.length;
            // The build went through every mesh, so every program asked for so far is due a first draw this way.
            if (!disposed) meshes.queueAll();
          } else {
            for (const key of mine) report.failed.push(key);
          }
          done();
        });
      };
      // Not in the caller's own turn: mounting a host costs nothing, and a scene still being set up gets its lights first.
      setTimeout(step, 0);
    });
  };

  return {
    warm,
    seen,
    get disposed() { return disposed; },
    get busy() { return building + scheduled > 0; },
    get lastWebgl() { return last?.webgl ?? null; },
    dispose(materials: T.ShaderMaterial[]) {
      disposed = true;
      last = null;
      // compileAsync polls the material's current program on a timer. Removing
      // it early leaves that timer reading a property of a deleted program.
      for (const material of materials) retired.push(material);
      release();
    },
  };
}
