import { solidBuffers, type SolidSpec } from './mesh-solids.ts';

// Unit meshes, Z up. Unindexed triangles carry a smooth normal for the rim; the material
// reconstructs each actual facet normal from the world-space derivatives.
export type MeshKind = 'shards' | 'chunks' | 'dome' | 'ring3' | 'cracks' | 'column' | 'spikes';
export const MESH_VERTICES: Record<MeshKind, number> = {
  shards: 24, chunks: 72, dome: 1056, ring3: 1152, cracks: 96, column: 192, spikes: 42,
};
type V = [number, number, number];
const polar = (i: number, n: number, r: number, z: number): V => [Math.cos(i * 2 * Math.PI / n) * r, Math.sin(i * 2 * Math.PI / n) * r, z];
const cache = new Map<MeshKind, Float32Array>();

/** Position and normal (six floats). Shared immutable buffer per kind, independent of play and seed. */
export function meshGeometry(kind: MeshKind | SolidSpec, flat = false): Float32Array {
  if (typeof kind !== 'string') return solidBuffers(kind)[flat ? 'flat' : 'solid'];
  const old = cache.get(kind);
  if (old) return old;
  const out: number[] = [];
  const vertex = (p: V, normal: V = p): void => {
    const d = Math.hypot(...normal) || 1;
    out.push(...p, normal[0] / d, normal[1] / d, normal[2] / d);
  };
  const tri = (a: V, b: V, c: V, n?: V): void => { vertex(a, n); vertex(b, n); vertex(c, n); };
  const quad = (a: V, b: V, c: V, d: V, n?: V): void => { tri(a, b, c, n); tri(a, c, d, n); };
  if (kind === 'shards' || kind === 'chunks') {
    const thin = kind === 'shards';
    const n = thin ? 4 : 6;
    const waist = (i: number, top: boolean): V => {
      if (thin) return polar(i, n, (i % 2 ? 0.26 : 0.63) * (i % n === 2 ? 0.68 : 1), -0.22);
      return polar(i + (top ? 0.44 : 0), n, 0.82 + 0.12 * Math.sin(i % n * 8), top ? 0.39 : -0.44);
    };
    for (let i = 0; i < n; i++) {
      const a = waist(i, false), b = waist(i + 1, false), c = waist(i + 1, true), d = waist(i, true);
      tri([0.19, 0.08, 1], d, c);
      tri([-0.13, 0, thin ? -0.65 : -0.9], b, a);
      if (!thin) quad(a, b, c, d);
    }
  } else if (kind === 'dome') {
    const point = (i: number, j: number): V => polar(i, 32, Math.cos(j * Math.PI / 12), Math.sin(j * Math.PI / 12));
    for (let i = 0; i < 32; i++) {
      for (let j = 0; j < 5; j++) quad(point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1));
      tri(point(i, 5), point(i + 1, 5), [0, 0, 1]);
    }
  } else if (kind === 'ring3') {
    const tube = (i: number, j: number): void => {
      const a = j * Math.PI / 3;
      vertex(polar(i, 32, 0.92 + 0.08 * Math.cos(a), 0.08 * Math.sin(a)), polar(i, 32, Math.cos(a), Math.sin(a)));
    };
    for (let i = 0; i < 32; i++) for (let j = 0; j < 6; j++) {
      tube(i, j); tube(i + 1, j); tube(i + 1, j + 1);
      tube(i, j); tube(i + 1, j + 1); tube(i, j + 1);
    }
  } else if (kind === 'cracks') {
    // Joined ridges, tapering into the floor. Two shorter forks split away at elbows.
    const ridge = (points: V[]): void => {
      let last: [V, V, V] | undefined;
      for (const [x, y, w] of points) {
        const row: [V, V, V] = [[x, y - w, 0.002], [x, y, w + 0.002], [x, y + w, 0.002]];
        if (last) for (const k of [0, 1] as const) {
          const l = k === 0 ? 1 : 2;
          quad(last[k], row[k], row[l], last[l], [0, k ? 1 : -1, 1]);
        }
        last = row;
      }
    };
    ridge([[0,0,0.036],[0.25,0.04,0.03],[0.39,-0.06,0.026],[0.71,0.02,0.014],[1,-0.14,0.001]]);
    ridge([[0.25,0.04,0.016],[0.37,0.18,0.01],[0.59,0.22,0.001]]);
    ridge([[0.39,-0.06,0.013],[0.54,-0.16,0.008],[0.6,-0.31,0.001]]);
  } else {
    const cone = kind === 'spikes';
    const n = cone ? 7 : 16;
    for (let i = 0; i < n; i++) {
      const a = polar(i, n, 0.22, 0), b = polar(i + 1, n, 0.22, 0);
      tri([0, 0, 0], b, a, [0, 0, -1]);
      if (cone) tri(a, b, [0, 0, 1]);
      else {
        const c = polar(i + 1, n, 0.22, 1), d = polar(i, n, 0.22, 1);
        vertex(a); vertex(b); vertex(c, b); vertex(a); vertex(c, b); vertex(d, a);
        tri([0, 0, 1], d, c, [0, 0, 1]);
      }
    }
  }
  const data = new Float32Array(out);
  cache.set(kind, data);
  return data;
}
