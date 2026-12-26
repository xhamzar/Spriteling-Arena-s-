import type { Vec2, Vec3 } from './types.ts';

/** Local coordinates are right, away, up. Treat these descriptors and their arrays as immutable. */
export type SolidSpec =
  | { kind: 'lathe'; profile: readonly Vec2[]; segments?: number }
  | { kind: 'extrude'; outline: readonly Vec2[]; depth: number; bevel?: number }
  | { kind: 'custom'; positions: readonly number[]; indices: readonly number[]; normals?: readonly number[] };

type Buffers = { solid: Float32Array; flat: Float32Array };
const cache = new WeakMap<SolidSpec, Buffers>();
const limit = 6000;
const finite = (n: number) => Number.isFinite(Math.fround(n));
function need(ok: boolean, reason: string): void {
  if (!ok) throw new RangeError(`Mesh: ${reason}`);
}
function unit(x: number, y: number, z: number): Vec3 {
  const d = Math.hypot(x, y, z);
  need(d > 0 && Number.isFinite(d), 'zero normal or degenerate triangle');
  return [x / d, y / d, z / d];
}
function face(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
  const u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2];
  return unit(y*w - z*v, z*u - x*w, x*v - y*u);
}
function triangle(out: number[], a: Vec3, b: Vec3, c: Vec3, n = face(a, b, c)): void {
  out.push(...a, ...n, ...b, ...n, ...c, ...n);
}
function quad(out: number[], a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
  const n = face(a, b, c);
  triangle(out, a, b, c, n); triangle(out, a, c, d, n);
}
const front = ([x, z]: Vec2, y = 0): Vec3 => [x, y, z];
const cross = (a: Vec2, b: Vec2, c: Vec2) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
const same = (a: Vec2, b: Vec2) => a[0] === b[0] && a[1] === b[1];

function lathe({ profile, segments: n = 24 }: Extract<SolidSpec, { kind: 'lathe' }>, solid: number[], flat: number[]) {
  need(Number.isInteger(n) && n >= 3 && n <= 256, 'lathe needs 3 to 256 segments');
  need(profile.length >= 2 && profile.length <= 128, 'lathe needs 2 to 128 points');
  const last = profile.length - 1;
  const tangents: Vec3[] = [];
  for (const [j, p] of profile.entries()) {
    const [r, z] = p;
    need(finite(r) && finite(z) && r >= 0 && (r > 0 || !j || j === last), 'invalid lathe radius or height');
    if (!j) continue;
    const [prev, h] = profile[j - 1]!;
    need(z >= h && (r || prev) > 0, 'lathe heights must run bottom to top');
    tangents.push(unit(z - h, 0, prev - r));
    if (z > h) {
      if (prev) triangle(flat, [-prev,0,h], [prev,0,h], [r,0,z]);
      if (r) triangle(flat, [-prev,0,h], [r,0,z], [-r,0,z]);
    }
  }
  need(flat.length > 0 && 2*n*(last + 1 - Number(!profile[0]![0]) - Number(!profile[last]![0])) <= limit, 'lathe needs height and at most 6000 triangles including caps');
  // Average adjacent unit slopes, not edge lengths. Share ring samples across the seam.
  const rings = profile.map(([r, z], j) => {
    const a = tangents[Math.max(0, j-1)]!, b = tangents[Math.min(last-1, j)]!;
    const normal = r ? unit(a[0]+b[0], 0, a[2]+b[2]) : unit(0, 0, j ? 1 : -1);
    return Array.from({ length: n }, (_, i) => {
      const t = i * 2 * Math.PI / n, x = Math.cos(t), y = Math.sin(t);
      return [r*x, r*y, z, x*normal[0], y*normal[0], normal[2]] as const;
    });
  });
  for (let i = 0; i < n; i++) {
    const k = (i+1) % n;
    for (let j = 0; j < last; j++) {
      const a = rings[j]!, b = rings[j+1]!;
      if (profile[j]![0]) solid.push(...a[i]!, ...a[k]!, ...b[k]!);
      if (profile[j+1]![0]) solid.push(...a[i]!, ...b[k]!, ...b[i]!);
    }
    for (const j of [0, last]) {
      const [r, z] = profile[j]!;
      if (!r) continue;
      const a = rings[j]![j ? i : k]!, b = rings[j]![j ? k : i]!;
      triangle(solid, [0,0,z], [a[0],a[1],z], [b[0],b[1],z], [0,0,j ? 1 : -1]);
    }
  }
}

// Simple polygons only. Check non-adjacent edges, including touches and collinear overlaps.
function simple(p: Vec2[]): void {
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i+1)%p.length]!;
    need(!same(a, b), 'repeated outline vertex');
    for (let j = i+2; j < p.length; j++) {
      if (!i && j === p.length-1) continue;
      const c = p[j]!, d = p[(j+1)%p.length]!;
      if (cross(a,b,c)*cross(a,b,d) > 0 || cross(c,d,a)*cross(c,d,b) > 0) continue;
      need(([0,1] as const).some(k => Math.max(a[k],b[k]) < Math.min(c[k],d[k]) || Math.max(c[k],d[k]) < Math.min(a[k],b[k])), 'outline or bevel intersects itself');
    }
  }
}

/** Clip ears in counterclockwise order, keeping concavities out of the cap. */
function cap(p: Vec2[], emit: (a: Vec2, b: Vec2, c: Vec2) => void): void {
  const ring = p.slice();
  while (ring.length > 2) {
    const n = ring.length;
    const ear = ring.findIndex((b, i) => {
      const a = ring[(i+n-1)%n]!, c = ring[(i+1)%n]!;
      if (cross(a,b,c) <= 0 || ring.some(q => q !== a && q !== b && q !== c && cross(a,b,q) >= 0 && cross(b,c,q) >= 0 && cross(c,a,q) >= 0)) return false;
      emit(a,b,c);
      return true;
    });
    need(ear !== -1, 'invalid outline or bevel');
    ring.splice(ear, 1);
  }
}
function extrude({ outline, depth, bevel = 0 }: Extract<SolidSpec, { kind: 'extrude' }>, solid: number[], flat: number[]) {
  need(outline.length >= 3 && outline.length <= 257 && outline.every(([x,y]) => finite(x) && finite(y)), 'invalid outline (3 to 256 points)');
  need(finite(depth) && depth > 0 && finite(bevel) && bevel >= 0 && bevel < depth/2, 'bevel must be nonnegative and less than half the positive depth');
  const p = outline.slice();
  if (same(p[0]!, p[p.length-1]!)) p.pop();
  const n = p.length;
  need(n >= 3 && n <= 256, 'outline needs 3 to 256 points');
  simple(p);
  if (p.reduce((sum, a, i) => sum + cross(p[0]!, a, p[(i+1)%n]!), 0) < 0) p.reverse();
  cap(p, (a,b,c) => triangle(flat, front(a), front(b), front(c)));
  const h = depth / 2, edge = h - bevel;
  const normals = p.map(([x,z], i) => {
    const b = p[(i+1)%n]!;
    return unit(z - b[1], b[0] - x, 0);
  });
  // Intersect adjacent inward offset lines. Reject collapsed edges instead of folding the bevel.
  const inset = !bevel ? p : p.map(([x,z], i): Vec2 => {
    const a = normals[(i+n-1)%n]!, b = normals[i]!;
    const d = bevel / (1 + a[0]*b[0] + a[1]*b[1]);
    return [x + d*(a[0]+b[0]), z + d*(a[1]+b[1])];
  });
  if (bevel) simple(inset);
  for (let i = 0; i < n; i++) {
    const j = (i+1)%n, a = p[i]!, b = p[j]!, c = inset[i]!, d = inset[j]!;
    quad(solid, front(a,edge), front(b,edge), front(b,-edge), front(a,-edge));
    if (bevel) {
      need((d[0]-c[0])*(b[0]-a[0]) + (d[1]-c[1])*(b[1]-a[1]) > 0, 'bevel collapses outline edge');
      quad(solid, front(a,-edge), front(b,-edge), front(d,-h), front(c,-h));
      quad(solid, front(c,h), front(d,h), front(b,edge), front(a,edge));
    }
  }
  cap(inset, (a,b,c) => {
    triangle(solid, front(a,-h), front(b,-h), front(c,-h));
    triangle(solid, front(c,h), front(b,h), front(a,h));
  });
}

// A conservative silhouette of the referenced vertices; try another plane for an edge-on model.
function hull(points: Vec2[]): Vec2[] {
  points.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  const unique = points.filter((p, i) => !i || !same(p, points[i-1]!));
  if (unique.length < 3) return [];
  function half(list: Vec2[]) {
    const stack: Vec2[] = [];
    for (const p of list) {
      while (stack.length >= 2 && cross(stack[stack.length-2]!,stack[stack.length-1]!,p) <= 0) stack.pop();
      stack.push(p);
    }
    stack.pop();
    return stack;
  }
  return half(unique).concat(half(unique.slice().reverse()));
}
function custom({ positions, indices, normals }: Extract<SolidSpec, { kind: 'custom' }>, solid: number[], flat: number[]) {
  need(indices.length > 0 && indices.length <= limit*3 && indices.length % 3 === 0, 'custom needs 1 to 6000 indexed triangles');
  need(positions.length <= limit*9 && positions.length % 3 === 0 && positions.every(finite), 'invalid custom positions (at most 18000 XYZ triples)');
  need(!normals || (normals.length === positions.length && normals.every(finite)), 'custom normals must match positions');
  const points = new Map<number, Vec3>();
  function point(i: number): Vec3 {
    need(Number.isInteger(i) && i >= 0 && i*3 < positions.length, 'custom vertex index out of bounds');
    const p = points.get(i) ?? [positions[i*3]!, positions[i*3+1]!, positions[i*3+2]!] as const;
    points.set(i, p);
    return p;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = point(indices[i]!), b = point(indices[i+1]!), c = point(indices[i+2]!);
    const f = face(a,b,c);
    if (!normals) triangle(solid, a,b,c,f);
    else for (let j = i; j < i+3; j++) {
      const k = indices[j]!, t = 3*k;
      solid.push(...points.get(k)!, ...unit(normals[t]!, normals[t+1]!, normals[t+2]!));
    }
  }
  for (const [x,y] of [[0,2],[0,1],[1,2]] as const) {
    const p = hull(Array.from(points.values(), (v): Vec2 => [v[x], v[y]]));
    for (let i = 2; i < p.length; i++) {
      if (cross(p[0]!, p[i-1]!, p[i]!) > 0) triangle(flat, front(p[0]!), front(p[i-1]!), front(p[i]!), [0, -1, 0]);
    }
    if (flat.length) break;
  }
}

/** Compile once per descriptor, not per frame. Weak keys let discarded effects release their buffers. */
export function solidBuffers(spec: SolidSpec): Buffers {
  const found = cache.get(spec);
  if (found) return found;
  const solid: number[] = [], flat: number[] = [];
  if (spec.kind === 'lathe') lathe(spec, solid, flat);
  else if (spec.kind === 'extrude') extrude(spec, solid, flat);
  else custom(spec, solid, flat);
  const data = { solid: new Float32Array(solid), flat: new Float32Array(flat) };
  need(data.solid.every(Number.isFinite) && data.flat.every(Number.isFinite), 'coordinates exceed float range');
  cache.set(spec, data);
  return data;
}
