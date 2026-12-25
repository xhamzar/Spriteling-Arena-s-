import * as THREE from 'three';
import type { ElementType } from '../types';

/**
 * Basic-attack VFX language (visual only — no gameplay numbers live here).
 *
 * Every character's basic attack gets its own coarse silhouette so it reads
 * at ordinary phone-battle size (~37px per world unit at 390px wide), where
 * the old shared "colored ball + cone" turned into a plain blob:
 *   Fire      magma fireball, flame tongues, ember streak trail
 *   Water     big droplet with foam ring + bubble satellites, splash ring
 *   Earth     faceted cracked rock chunk, moss cap, dust trail
 *   Lightning flat lightning-arrow bolt with a small fork, jagged trail
 *   Wind      spinning wind sickle (double crescent) + orbiting leaves
 *   Ice       sharp elongated crystal shard + side spikes, shatter bits
 *   Nature    seed core wrapped in petals + leaf wings, pollen trail
 *   Shadow    dark crescent sickle with a bright rim, shrinking shadow
 *   Enemy     spiky void orb (hostile shots stay unmistakably hostile)
 *
 * Shared readability recipe, much smaller/shorter than the ultimates:
 * chunky silhouette (~1 world unit), dark outline shell, near-white hot
 * core, tapered streak trail, ground glow disc, and muzzle/impact bursts
 * capped at 8 shards so an enemy or telegraph is never covered.
 */

export type BasicAttackStyle = ElementType | 'Enemy';

interface Palette {
  core: number;
  bright: number;
  deep: number;
  accent: number;
}

export const BASIC_ATTACK_PALETTES: Record<BasicAttackStyle, Palette> = {
  Fire: { core: 0xff7a1a, bright: 0xffe9a3, deep: 0x6e1a00, accent: 0xff3d00 },
  Water: { core: 0x2fa8ff, bright: 0xeafcff, deep: 0x0a3d7a, accent: 0x8ff0ff },
  Earth: { core: 0xb07a45, bright: 0xf0d49a, deep: 0x452a12, accent: 0x6fc257 },
  Lightning: { core: 0xffd23e, bright: 0xfffbe0, deep: 0x7a4d00, accent: 0x4dc3ff },
  Wind: { core: 0x17b98a, bright: 0xeafff5, deep: 0x0a4f43, accent: 0x63e6b8 },
  Ice: { core: 0x9fdcff, bright: 0xffffff, deep: 0x1d5f9e, accent: 0x5cb3f5 },
  Nature: { core: 0x6fc257, bright: 0xfff3a3, deep: 0x224d18, accent: 0xff9ecf },
  Shadow: { core: 0x8b4fe0, bright: 0xf0e2ff, deep: 0x1e0f3d, accent: 0xffd23e },
  Enemy: { core: 0xd13d96, bright: 0xffe0f2, deep: 0x33082b, accent: 0xb95cff },
};

/* ------------------------------------------------------------------ */
/* Shared geometry / material caches (built once, disposed once).     */
/* ------------------------------------------------------------------ */

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

const sphere = () => geo('sphere', () => new THREE.SphereGeometry(0.5, 18, 13));
const ico = () => geo('ico', () => new THREE.IcosahedronGeometry(0.5, 0));
const dodeca = () => geo('dodeca', () => new THREE.DodecahedronGeometry(0.5, 0));
const octa = () => geo('octa', () => new THREE.OctahedronGeometry(0.5, 0));
const cone = () => geo('cone', () => new THREE.ConeGeometry(0.5, 1, 10));
const box = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
const torusArc = (arc: number) =>
  geo(`torus-${arc.toFixed(2)}`, () => new THREE.TorusGeometry(0.42, 0.13, 8, 22, arc));
const ringFlat = () => geo('ring', () => new THREE.RingGeometry(0.72, 1, 36));
const discFlat = () => geo('disc', () => new THREE.CircleGeometry(1, 28));

/** Flat lightning-bolt silhouette, tip toward +Z once rotated. */
function boltGeo(): THREE.BufferGeometry {
  return geo('bolt', () => {
    const s = new THREE.Shape();
    // Chunky bolt in XY: head at top-right, tail at bottom-left.
    const pts: Array<[number, number]> = [
      [0.16, 0.62], [-0.3, 0.02], [-0.02, 0.02], [-0.2, -0.62],
      [0.34, -0.06], [0.04, -0.06],
    ];
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  });
}

const matCache = new Map<string, THREE.Material>();
function basicMat(color: number, opacity = 1, additive = false): THREE.MeshBasicMaterial {
  const key = `${color}|${opacity}|${additive ? 1 : 0}`;
  let m = matCache.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1 || additive,
      opacity,
      depthWrite: !additive && opacity >= 0.98,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    matCache.set(key, m);
  }
  return m;
}

function outlineMat(deep: number): THREE.MeshBasicMaterial {
  const key = `outline|${deep}`;
  let m = matCache.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: deep, side: THREE.BackSide });
    matCache.set(key, m);
  }
  return m;
}

/** Tapered streak texture for trails: bright head (right) fading to tail. */
let trailTexture: THREE.CanvasTexture | null = null;
function getTrailTexture(): THREE.CanvasTexture {
  if (trailTexture) return trailTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);
  // Three coarse streaks (center thick, two thinner) so the trail keeps a
  // readable texture instead of one smooth smear.
  const streaks: Array<[number, number, number]> = [
    [64, 30, 0.95],
    [34, 13, 0.65],
    [94, 13, 0.65],
  ];
  for (const [cy, halfH, alpha] of streaks) {
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.45, `rgba(255,255,255,${alpha * 0.45})`);
    g.addColorStop(0.82, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.quadraticCurveTo(150, cy - halfH, 256, cy);
    ctx.quadraticCurveTo(150, cy + halfH, 0, cy);
    ctx.closePath();
    ctx.fill();
  }
  trailTexture = new THREE.CanvasTexture(canvas);
  trailTexture.colorSpace = THREE.SRGBColorSpace;
  return trailTexture;
}

function trailMat(color: number, opacity: number): THREE.MeshBasicMaterial {
  const key = `trail|${color}|${opacity}`;
  let m = matCache.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      map: getTrailTexture(),
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    matCache.set(key, m);
  }
  return m;
}

/* ------------------------------------------------------------------ */
/* Projectile rigs. Forward is +Z (pool rotates group by atan2(vx,vz))*/
/* ------------------------------------------------------------------ */

export interface BasicAttackRig {
  group: THREE.Group;
  /** Parts that roll around the flight axis (sickles, petals, bolt). */
  spinner: THREE.Group;
  /** Small satellites orbiting the core. */
  orbiters: THREE.Object3D[];
  /** Ground glow disc; pool pins it to the floor. */
  ground: THREE.Mesh;
  style: BasicAttackStyle;
}

function mesh(
  g: THREE.BufferGeometry,
  m: THREE.Material,
  x = 0, y = 0, z = 0,
  sx = 1, sy = 1, sz = 1,
): THREE.Mesh {
  const mm = new THREE.Mesh(g, m);
  mm.position.set(x, y, z);
  mm.scale.set(sx, sy, sz);
  return mm;
}

/** Dark shell slightly larger than the part it wraps = chunky outline. */
function outlined(
  parent: THREE.Object3D,
  g: THREE.BufferGeometry,
  color: number,
  deep: number,
  x: number, y: number, z: number,
  sx: number, sy: number, sz: number,
  opacity = 1,
): THREE.Mesh {
  const shell = mesh(g, outlineMat(deep), x, y, z, sx * 1.16, sy * 1.16, sz * 1.1);
  const body = mesh(g, basicMat(color, opacity), x, y, z, sx, sy, sz);
  parent.add(shell, body);
  return body;
}

export function buildBasicAttackRig(style: BasicAttackStyle): BasicAttackRig {
  const pal = BASIC_ATTACK_PALETTES[style];
  const group = new THREE.Group();
  const spinner = new THREE.Group();
  const orbiters: THREE.Object3D[] = [];
  group.add(spinner);

  // --- Trail: crossed tapered streak planes behind the core (-Z). ---
  const trailLen = style === 'Earth' || style === 'Shadow' ? 1.7 : 2.05;
  const trailW = style === 'Earth' ? 1.15 : 0.95;
  const trailGeo = geo('trailPlane', () => new THREE.PlaneGeometry(1, 1));
  for (const vertical of [false, true]) {
    const t = new THREE.Mesh(trailGeo, trailMat(pal.core, vertical ? 0.6 : 0.9));
    // Plane local X = length; rotate so +X (bright head) faces +Z (forward).
    t.rotation.y = -Math.PI / 2;
    if (vertical) t.rotation.x = Math.PI / 2;
    t.scale.set(trailLen, trailW, 1);
    t.position.z = -trailLen / 2 + 0.18;
    t.renderOrder = 2;
    group.add(t);
  }
  // Bright inner streak so the trail still reads over bright arena tiles.
  const inner = new THREE.Mesh(trailGeo, trailMat(pal.bright, 0.55));
  inner.rotation.y = -Math.PI / 2;
  inner.scale.set(trailLen * 0.82, trailW * 0.42, 1);
  inner.position.z = -trailLen * 0.41 + 0.18;
  inner.renderOrder = 3;
  group.add(inner);

  // --- Ground glow disc (tracking aid at iso angle). ---
  const ground = mesh(discFlat(), basicMat(pal.core, 0.22, true), 0, -0.95, 0, 0.62, 0.62, 0.62);
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = 1;
  group.add(ground);

  const addOrbiter = (m: THREE.Object3D, r: number, phase: number, z: number) => {
    m.position.set(Math.cos(phase) * r, Math.sin(phase) * r, z);
    m.userData.orbitR = r;
    m.userData.orbitPhase = phase;
    m.userData.orbitZ = z;
    orbiters.push(m);
    group.add(m);
  };

  switch (style) {
    case 'Fire': {
      // Magma ball: dark crust chunks over a hot core, flame tongues back.
      outlined(spinner, ico(), pal.accent, pal.deep, 0, 0, 0.05, 0.92, 0.92, 1.05);
      outlined(spinner, sphere(), pal.core, pal.deep, 0, 0, 0.22, 0.72, 0.72, 0.72);
      spinner.add(mesh(sphere(), basicMat(pal.bright), 0, 0.24, 0.3, 0.44, 0.44, 0.44));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        const tongue = mesh(cone(), basicMat(i === 0 ? pal.bright : pal.core),
          Math.cos(a) * 0.3, Math.sin(a) * 0.3, -0.42, 0.42, 0.95, 0.42);
        tongue.rotation.x = -Math.PI / 2 + Math.sin(a) * 0.35;
        tongue.rotation.z = Math.cos(a) * 0.35;
        spinner.add(tongue);
      }
      for (let i = 0; i < 3; i++) {
        addOrbiter(mesh(octa(), basicMat(i === 1 ? pal.bright : pal.core), 0, 0, 0, 0.2, 0.3, 0.2),
          0.52, i * 2.1, -0.25 - i * 0.22);
      }
      break;
    }
    case 'Water': {
      // Big droplet: round head, tapered tail, foam ring, bubbles.
      outlined(spinner, sphere(), pal.core, pal.deep, 0, 0, 0.18, 0.88, 0.88, 0.95, 0.96);
      const tail = mesh(cone(), basicMat(pal.core, 0.9), 0, 0, -0.45, 0.62, 0.95, 0.62);
      tail.rotation.x = -Math.PI / 2;
      spinner.add(tail);
      spinner.add(mesh(sphere(), basicMat(pal.bright), -0.16, 0.2, 0.52, 0.34, 0.34, 0.3));
      const foam = mesh(torusArc(Math.PI * 2), basicMat(0xffffff), 0, 0, 0.3, 1.05, 1.05, 0.7);
      spinner.add(foam);
      for (let i = 0; i < 3; i++) {
        addOrbiter(mesh(sphere(), basicMat(i === 0 ? 0xffffff : pal.accent, 0.95), 0, 0, 0,
          0.26 - i * 0.04, 0.26 - i * 0.04, 0.26 - i * 0.04), 0.55, i * 2.1 + 0.6, -0.15 - i * 0.25);
      }
      break;
    }
    case 'Earth': {
      // Faceted rock chunk with glowing cracks (bright inlay shards) + moss.
      outlined(spinner, dodeca(), pal.core, pal.deep, 0, 0, 0.05, 1.0, 0.95, 1.05);
      outlined(spinner, dodeca(), 0x8a5c33, pal.deep, 0.3, -0.28, 0.32, 0.55, 0.5, 0.55);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.2 + 0.4;
        const crack = mesh(box(), basicMat(pal.bright),
          Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.42, 0.09, 0.42, 0.09);
        crack.rotation.z = a + 0.7;
        spinner.add(crack);
      }
      const moss = mesh(sphere(), basicMat(pal.accent), -0.08, 0.42, 0.05, 0.62, 0.34, 0.62);
      spinner.add(moss);
      for (let i = 0; i < 3; i++) {
        addOrbiter(mesh(dodeca(), basicMat(i === 1 ? pal.accent : 0x8a5c33), 0, 0, 0, 0.3, 0.3, 0.3),
          0.58, i * 2.1, -0.3 - i * 0.2);
      }
      break;
    }
    case 'Lightning': {
      // Upright bolt silhouette (crossed pair so it never goes edge-on),
      // tip up like a MOBA lightning arrow, small blue fork trailing.
      for (const yaw of [0, Math.PI / 2]) {
        const holder = new THREE.Group();
        holder.rotation.y = yaw;
        const shell = mesh(boltGeo(), basicMat(pal.deep), 0, 0, 0, 1.72, 1.72, 1);
        const boltF = mesh(boltGeo(), basicMat(pal.core), 0, 0, 0.045, 1.52, 1.52, 1);
        const boltB = mesh(boltGeo(), basicMat(pal.core), 0, 0, -0.045, 1.52, 1.52, 1);
        const coreF = mesh(boltGeo(), basicMat(pal.bright), 0, 0.02, 0.09, 0.9, 0.9, 1);
        const coreB = mesh(boltGeo(), basicMat(pal.bright), 0, 0.02, -0.09, 0.9, 0.9, 1);
        holder.add(shell, boltF, boltB, coreF, coreB);
        spinner.add(holder);
      }
      const fork = mesh(boltGeo(), basicMat(pal.accent), 0.36, -0.34, -0.55, 0.66, 0.66, 1);
      fork.rotation.z = 0.45;
      spinner.add(fork);
      for (let i = 0; i < 3; i++) {
        addOrbiter(mesh(octa(), basicMat(i === 1 ? pal.accent : pal.bright), 0, 0, 0, 0.16, 0.34, 0.16),
          0.52, i * 2.1 + 1, -0.2 - i * 0.25);
      }
      break;
    }
    case 'Wind': {
      // Double crescent sickle spinning around the flight axis + leaves.
      for (const flip of [0, Math.PI]) {
        const sickle = mesh(torusArc(Math.PI * 1.25), basicMat(pal.core), 0, 0, 0.02, 1.38, 1.38, 1.2);
        sickle.rotation.z = flip + 0.6;
        const rim = mesh(torusArc(Math.PI * 1.25), basicMat(pal.bright), 0, 0, 0.1, 1.2, 1.2, 0.7);
        rim.rotation.z = flip + 0.6;
        spinner.add(sickle, rim);
      }
      spinner.add(mesh(sphere(), basicMat(pal.bright), 0, 0, 0.18, 0.4, 0.4, 0.4));
      for (let i = 0; i < 3; i++) {
        const leaf = mesh(cone(), basicMat(i === 1 ? 0x4ba836 : pal.accent), 0, 0, 0, 0.3, 0.55, 0.1);
        leaf.rotation.x = Math.PI / 2;
        addOrbiter(leaf, 0.62, i * 2.1, -0.25 - i * 0.22);
      }
      break;
    }
    case 'Ice': {
      // Sharp crystal shard: long octahedron, side spikes, white tip.
      outlined(spinner, octa(), pal.core, pal.deep, 0, 0, 0.1, 0.9, 0.9, 1.7, 0.97);
      spinner.add(mesh(octa(), basicMat(pal.bright), 0, 0.16, 0.5, 0.42, 0.42, 0.95));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        const spike = mesh(cone(), basicMat(pal.accent),
          Math.cos(a) * 0.36, Math.sin(a) * 0.36, -0.28, 0.3, 0.8, 0.3);
        spike.rotation.x = -Math.PI / 2 + Math.sin(a) * 0.5;
        spike.rotation.z = Math.cos(a) * 0.5;
        spinner.add(spike);
      }
      for (let i = 0; i < 3; i++) {
        addOrbiter(mesh(octa(), basicMat(i === 1 ? pal.bright : pal.accent), 0, 0, 0, 0.18, 0.3, 0.18),
          0.52, i * 2.1 + 0.3, -0.2 - i * 0.25);
      }
      break;
    }
    case 'Nature': {
      // Seed core in a petal cup, leaf wings sweeping back, pollen.
      outlined(spinner, sphere(), 0x8d6442, pal.deep, 0, 0, 0.22, 0.62, 0.62, 0.78);
      spinner.add(mesh(sphere(), basicMat(pal.bright), 0, 0.26, 0.42, 0.36, 0.36, 0.32));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const petal = mesh(sphere(), basicMat(i % 2 ? pal.accent : 0xffc2dd),
          Math.cos(a) * 0.42, Math.sin(a) * 0.42, -0.02, 0.42, 0.42, 0.16);
        petal.rotation.z = a;
        spinner.add(petal);
      }
      for (const side of [-1, 1]) {
        const wing = mesh(cone(), basicMat(pal.core), side * 0.48, 0.12, -0.42, 0.34, 0.95, 0.1);
        wing.rotation.x = -Math.PI / 2;
        wing.rotation.z = side * 0.55;
        spinner.add(wing);
      }
      for (let i = 0; i < 3; i++) {
        addOrbiter(mesh(sphere(), basicMat(i === 1 ? pal.accent : pal.bright), 0, 0, 0, 0.2, 0.2, 0.2),
          0.56, i * 2.1 + 0.8, -0.25 - i * 0.22);
      }
      break;
    }
    case 'Shadow': {
      // Dark crescent sickle, bright cutting rim, gold star core.
      const sickle = mesh(torusArc(Math.PI * 1.35), basicMat(pal.deep), 0, 0, 0, 1.3, 1.3, 1.25);
      sickle.rotation.z = 0.7;
      const body = mesh(torusArc(Math.PI * 1.35), basicMat(pal.core), 0, 0, 0.07, 1.18, 1.18, 1.05);
      body.rotation.z = 0.7;
      const rim = mesh(torusArc(Math.PI * 1.35), basicMat(pal.bright), 0, 0, 0.15, 1.04, 1.04, 0.65);
      rim.rotation.z = 0.7;
      spinner.add(sickle, body, rim);
      const star = mesh(octa(), basicMat(pal.accent), 0, 0, 0.22, 0.34, 0.52, 0.34);
      spinner.add(star);
      for (let i = 0; i < 3; i++) {
        addOrbiter(mesh(octa(), basicMat(i === 1 ? pal.accent : pal.bright), 0, 0, 0, 0.16, 0.3, 0.16),
          0.6, i * 2.1 + 0.2, -0.25 - i * 0.22);
      }
      break;
    }
    default: {
      // Enemy void orb: dark spiky ball, hostile pink ring.
      outlined(spinner, ico(), pal.deep, 0x14031a, 0, 0, 0.05, 0.95, 0.95, 0.95);
      spinner.add(mesh(sphere(), basicMat(pal.core), 0, 0, 0.3, 0.5, 0.5, 0.5));
      spinner.add(mesh(sphere(), basicMat(pal.bright), 0, 0, 0.5, 0.26, 0.26, 0.26));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = mesh(cone(), basicMat(pal.accent),
          Math.cos(a) * 0.44, Math.sin(a) * 0.44, -0.12, 0.28, 0.7, 0.28);
        spike.rotation.x = -Math.PI / 2 + Math.sin(a) * 0.6;
        spike.rotation.z = Math.cos(a) * 0.6;
        spinner.add(spike);
      }
      const ring = mesh(torusArc(Math.PI * 2), basicMat(pal.core), 0, 0, 0.05, 1.15, 1.15, 0.6);
      ring.rotation.x = 0.5;
      spinner.add(ring);
      break;
    }
  }

  return { group, spinner, orbiters, ground, style };
}

/** Per-style flight animation; `t` is sim time, `seed` desyncs slots. */
export function animateBasicAttackRig(rig: BasicAttackRig, t: number, seed: number): void {
  const spinSpeed: Record<BasicAttackStyle, number> = {
    Fire: 3.2, Water: 1.6, Earth: 2.4, Lightning: 0, Wind: 11,
    Ice: 4.2, Nature: 6.5, Shadow: 7.5, Enemy: 3.6,
  };
  rig.spinner.rotation.z = rig.style === 'Lightning'
    ? Math.sin(t * 42 + seed) * 0.09
    : t * spinSpeed[rig.style] + seed;
  if (rig.style === 'Earth' || rig.style === 'Enemy') {
    rig.spinner.rotation.x = Math.sin(t * 5 + seed) * 0.35;
  } else {
    rig.spinner.rotation.x = 0;
  }
  const flicker = rig.style === 'Fire' || rig.style === 'Lightning'
    ? 1 + Math.sin(t * 34 + seed * 3) * 0.09
    : 1 + Math.sin(t * 16 + seed * 3) * 0.04;
  rig.spinner.scale.setScalar(flicker);
  for (let i = 0; i < rig.orbiters.length; i++) {
    const o = rig.orbiters[i];
    const r = o.userData.orbitR as number;
    const phase = (o.userData.orbitPhase as number) + t * 9 + seed;
    o.position.set(Math.cos(phase) * r, Math.sin(phase) * r, o.userData.orbitZ as number);
    o.rotation.z = phase;
  }
}

/* ------------------------------------------------------------------ */
/* Muzzle + impact bursts. Hard cap: 8 shards per burst.              */
/* ------------------------------------------------------------------ */

interface BurstShard {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  vx: number; vy: number; vz: number;
  gravity: number;
  baseScale: number;
  spin: number;
}

interface BurstRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  flat: boolean;
}

function shardGeometry(style: BasicAttackStyle): THREE.BufferGeometry {
  switch (style) {
    case 'Water': case 'Nature': return sphere();
    case 'Earth': return dodeca();
    case 'Wind': case 'Shadow': return cone();
    default: return octa();
  }
}

export class BasicAttackFx {
  public readonly container = new THREE.Group();
  private readonly shards: BurstShard[] = [];
  private readonly rings: BurstRing[] = [];
  private shardCursor = 0;
  private ringCursor = 0;

  constructor() {
    for (let i = 0; i < 96; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
      });
      const m = new THREE.Mesh(octa(), mat);
      m.visible = false;
      m.renderOrder = 4;
      this.container.add(m);
      this.shards.push({
        mesh: m, mat, age: 1, duration: 1, vx: 0, vy: 0, vz: 0,
        gravity: 0, baseScale: 1, spin: 0,
      });
    }
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0,
        depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const m = new THREE.Mesh(ringFlat(), mat);
      m.visible = false;
      m.renderOrder = 4;
      this.container.add(m);
      this.rings.push({
        mesh: m, mat, age: 1, duration: 1, startScale: 0.3, endScale: 1, flat: true,
      });
    }
  }

  /** Short directional pop at the muzzle when a basic attack fires. */
  public spawnMuzzle(
    x: number, z: number, dirX: number, dirZ: number,
    style: BasicAttackStyle, crit: boolean,
    // Visual-only alignment with the striking paw of the current
    // fighting-style variant; projectile origin/hitbox are untouched.
    paw: { side: number; height: number } | null = null,
  ): void {
    const side = paw?.side ?? 0;
    const height = paw?.height ?? 1.02;
    // Right-hand vector for the attack direction.
    const mx = x + dirZ * side;
    const mz = z - dirX * side;
    const pal = BASIC_ATTACK_PALETTES[style];
    const ring = this.nextRing();
    ring.age = 0;
    ring.duration = 0.2;
    ring.flat = false;
    ring.startScale = crit ? 0.55 : 0.42;
    ring.endScale = crit ? 1.25 : 0.95;
    ring.mat.color.setHex(pal.bright);
    ring.mesh.position.set(mx + dirX * 0.25, height, mz + dirZ * 0.25);
    ring.mesh.rotation.set(0, Math.atan2(dirX, dirZ), 0);
    ring.mesh.visible = true;

    const count = crit ? 8 : 6;
    for (let i = 0; i < count; i++) {
      const spread = (i / Math.max(1, count - 1) - 0.5) * 1.15;
      const cos = Math.cos(spread);
      const sin = Math.sin(spread);
      const vx = (dirX * cos - dirZ * sin) * (3.4 + (i % 3) * 0.9);
      const vz = (dirX * sin + dirZ * cos) * (3.4 + (i % 3) * 0.9);
      this.spawnShard(style, mx, height, mz, vx, 0.7 + (i % 2) * 0.9, vz,
        i % 3 === 0 ? pal.bright : pal.core, crit ? 0.34 : 0.27, 0.26, 3.5);
    }
  }

  /** Element-shaped impact pop; never more than 8 shards. */
  public spawnImpact(
    x: number, z: number, style: BasicAttackStyle, crit: boolean,
  ): void {
    const pal = BASIC_ATTACK_PALETTES[style];
    const ring = this.nextRing();
    ring.age = 0;
    ring.duration = crit ? 0.34 : 0.27;
    ring.flat = true;
    ring.startScale = 0.35;
    ring.endScale = crit ? 1.55 : 1.15;
    // Shadow implodes: ring shrinks inward instead of expanding.
    if (style === 'Shadow') {
      ring.startScale = crit ? 1.5 : 1.15;
      ring.endScale = 0.3;
    }
    ring.mat.color.setHex(style === 'Water' ? 0xffffff : pal.core);
    ring.mesh.position.set(x, 0.14, z);
    ring.mesh.rotation.set(-Math.PI / 2, 0, 0);
    ring.mesh.visible = true;

    const count = crit ? 8 : 7;
    const gravity = style === 'Nature' || style === 'Shadow' || style === 'Wind' ? -1.6 : 7.5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (i % 2) * 0.35;
      const speed = 2.4 + (i % 3) * 0.85;
      const inward = style === 'Shadow' ? -0.55 : 1;
      this.spawnShard(
        style,
        x + Math.cos(a) * (style === 'Shadow' ? 0.85 : 0.12),
        0.95,
        z + Math.sin(a) * (style === 'Shadow' ? 0.85 : 0.12),
        Math.cos(a) * speed * inward,
        style === 'Water' ? 3.1 : 2.0 + (i % 2) * 1.1,
        Math.sin(a) * speed * inward,
        i % 3 === 0 ? pal.bright : i % 3 === 1 ? pal.core : pal.accent,
        crit ? 0.4 : 0.32,
        crit ? 0.4 : 0.33,
        gravity,
      );
    }
  }

  private nextRing(): BurstRing {
    const ring = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    return ring;
  }

  private spawnShard(
    style: BasicAttackStyle,
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    color: number, scale: number, duration: number, gravity: number,
  ): void {
    const s = this.shards[this.shardCursor];
    this.shardCursor = (this.shardCursor + 1) % this.shards.length;
    s.mesh.geometry = shardGeometry(style);
    // Leaves/petals read flat; droplets stay round; shards stay pointy.
    const flat = style === 'Wind' || style === 'Nature';
    s.mesh.scale.set(scale, scale * (flat ? 1.7 : 1.25), scale * (flat ? 0.35 : 1));
    s.baseScale = scale;
    s.mesh.position.set(x, y, z);
    s.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    s.mat.color.setHex(color);
    s.mat.opacity = 1;
    s.age = 0;
    s.duration = duration;
    s.vx = vx; s.vy = vy; s.vz = vz;
    s.gravity = gravity;
    s.spin = 7 + Math.random() * 7;
    s.mesh.visible = true;
  }

  public update(dt: number): void {
    for (const s of this.shards) {
      if (!s.mesh.visible) continue;
      s.age += dt;
      if (s.age >= s.duration) {
        s.mesh.visible = false;
        continue;
      }
      s.vy -= s.gravity * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(0.1, s.mesh.position.y + s.vy * dt);
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.spin * dt;
      s.mesh.rotation.z += s.spin * 0.7 * dt;
      const t = s.age / s.duration;
      const pop = t < 0.25 ? 0.7 + (t / 0.25) * 0.5 : 1.2 * (1 - (t - 0.25) / 0.75);
      const k = Math.max(0.02, pop);
      s.mesh.scale.set(
        s.baseScale * k,
        s.baseScale * k * 1.35,
        s.baseScale * k,
      );
      s.mat.opacity = 1 - t * t;
    }
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      if (r.age >= r.duration) {
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.duration;
      const ease = 1 - Math.pow(1 - t, 3);
      const s = r.startScale + (r.endScale - r.startScale) * ease;
      r.mesh.scale.set(s, s, s);
      r.mat.opacity = 0.9 * (1 - t);
    }
  }

  public dispose(): void {
    for (const s of this.shards) s.mat.dispose();
    for (const r of this.rings) r.mat.dispose();
    for (const g of geoCache.values()) g.dispose();
    geoCache.clear();
    for (const m of matCache.values()) m.dispose();
    matCache.clear();
    trailTexture?.dispose();
    trailTexture = null;
  }
}
