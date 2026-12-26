import * as THREE from 'three';
import type { ArenaTextureSet } from './textures';

export interface ArenaSceneObjects {
  root: THREE.Group;
  brazierFlames: THREE.Mesh[];
  floatingMotes: THREE.Points;
  update: (time: number) => void;
  dispose: () => void;
}

/**
 * v32 map tidy-up (clay-cookie / storybook, matching the v30 UI): the battle
 * map stays an elongated octagon with clear straight edges, but everything on
 * it is calmer — extra-large low-contrast cream tiles, a clean centre with
 * only a small cookie-stamp medallion, narrow cardinal spawn lanes (no
 * diagonal guides, no chevrons), a crust-coloured fence with cream stitch
 * dashes just inside it, quiet square spawn pads, flat-capped geometric
 * gates and a sparse, symmetric ring of edge props that never reads as an
 * enemy, projectile or pickup. Visual only — the logical playable radius /
 * spawn / collision / camera are untouched; the octagon's inradius still
 * covers the full playable circle.
 */
const OCT_START = -Math.PI / 8; // flat faces toward cardinal directions
const STRETCH_X = 1.13; // elongated silhouette, not a circle
const IN = Math.cos(Math.PI / 8); // inradius / circumradius

export function buildFantasyArena(
  playableRadius: number,
  textures: ArenaTextureSet,
): ArenaSceneObjects {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const brazierFlames: THREE.Mesh[] = [];
  const clouds: Array<{ group: THREE.Group; baseX: number; speed: number; phase: number }> = [];
  const floatIslands: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  const spawnPadMats: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const std = (color: number, roughness = 0.88, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02, ...extra }));

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.floorAlbedo,
      bumpMap: textures.floorBump,
      bumpScale: 0.015,
      roughness: 0.92,
      metalness: 0,
    }),
  );
  // Clay-cookie palette: warm cream, baked crust, cocoa, soft icing.
  const creamStoneMat = std(0xe8d9bd, 0.88);
  const cliffStoneMat = std(0xb39a7d, 0.92, { flatShading: true });
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.grassAlbedo, roughness: 0.92 }),
  );
  const grassEdgeMat = std(0x6da55e, 0.9, { flatShading: true });
  const crustMat = std(0xb5763a, 0.78); // baked cookie crust: fence, gates, dais side
  const crustLightMat = std(0xc98d4f, 0.8);
  const cocoaMat = std(0x7c4c22, 0.82);
  const icingMat = std(0xf7e3b0, 0.62); // matte icing trim, never metallic gold
  const stitchMat = std(0xfff3d6, 0.85, {
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const laneMat = std(0xe2d5ae, 0.9, {
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const stampMat = std(0xd9a95c, 0.72, {
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const padFillMat = std(0xbfe3c0, 0.9, {
    transparent: true,
    opacity: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const lanternGlowMat = std(0xffedb8, 0.4, { emissive: 0xffb85c, emissiveIntensity: 0.5 });
  const cloudMat = std(0xf9fbff, 0.95, { transparent: true, opacity: 0.88, flatShading: true });
  const trunkMat = std(0x9a7a56, 0.9, { flatShading: true });
  const crateMat = std(0xc9a06b, 0.88, { flatShading: true });
  const crateTrimMat = std(0x8a6a42, 0.9, { flatShading: true });
  const rockMat = std(0xb8ab98, 0.92, { flatShading: true });

  const box = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rotY = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // Octagon vertices (flat faces cardinal), elongated on X.
  const octVertices = (circumR: number): Array<{ x: number; z: number }> => {
    const pts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 8; i++) {
      const t = OCT_START + (i / 8) * Math.PI * 2;
      pts.push({ x: Math.sin(t) * circumR * STRETCH_X, z: Math.cos(t) * circumR });
    }
    return pts;
  };

  /** Straight beam between two ground points. */
  const beamBetween = (
    a: { x: number; z: number },
    b: { x: number; z: number },
    height: number,
    thickness: number,
    mat: THREE.Material,
    yBase: number,
  ): THREE.Mesh => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const m = box(len + thickness * 0.6, height, thickness, mat, (a.x + b.x) / 2, yBase + height / 2, (a.z + b.z) / 2);
    m.rotation.y = -Math.atan2(dz, dx);
    return m;
  };

  /* ---------- 1. Elongated octagon dais (top surface y = 0) ---------- */
  // The dais side is the cookie crust: one firm baked edge that makes the
  // playable boundary read instantly against the quiet floor and lawn.
  const daisIn = playableRadius + 0.6;
  const daisR = daisIn / IN;
  const dais = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(daisR, daisR * 1.045, 1.05, 8, 1, false, OCT_START)),
    [crustMat, floorMat, cocoaMat],
  );
  dais.scale.x = STRETCH_X;
  dais.position.y = -0.525;
  dais.receiveShadow = true;
  root.add(dais);

  // Wider, darker plinth step under the dais — a second octagon tier.
  const plinthR = (daisIn + 0.85) / IN;
  const plinth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(plinthR, plinthR * 1.03, 0.5, 8, 1, false, OCT_START)),
    [cocoaMat, crustLightMat, cocoaMat],
  );
  plinth.scale.x = STRETCH_X;
  plinth.position.y = -1.02;
  plinth.receiveShadow = true;
  root.add(plinth);

  /* ---------- 2. Narrow cardinal spawn lanes ---------- */
  // Only the four real entry directions get a lane, and each lane stops well
  // short of the centre. No diagonal guides and no chevron arrows — those
  // read as projectiles once the fight gets busy.
  const laneStart = 2.35;
  const laneLen = daisIn - 0.55 - laneStart;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const dirX = Math.sin(a);
    const dirZ = Math.cos(a);
    const stretch = Math.abs(dirX) > 0.5 ? STRETCH_X : 1;
    const len = laneLen * stretch;
    const mid = (laneStart + laneLen / 2) * stretch;
    const lane = box(0.36, 0.02, len, laneMat, dirX * mid, 0.011, dirZ * (laneStart + laneLen / 2));
    lane.castShadow = false;
    lane.rotation.y = a;
    root.add(lane);
  }

  /* ---------- 3. Centre: one small cookie-stamp medallion ---------- */
  // A flat icing octagon with a crust rim and a tiny matte star stamp. It
  // marks the middle without competing with the player standing on it.
  const medallion = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.28, 1.28, 0.03, 8, 1, false, OCT_START)),
    [crustMat, icingMat, crustMat],
  );
  medallion.position.y = 0.015;
  medallion.receiveShadow = true;
  root.add(medallion);

  const starShape = new THREE.Shape();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 === 0 ? 0.62 : 0.34;
    const t = (i / 16) * Math.PI * 2 + Math.PI / 16;
    const x = Math.cos(t) * r;
    const y = Math.sin(t) * r;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const star = new THREE.Mesh(trackGeo(new THREE.ShapeGeometry(starShape)), stampMat);
  star.rotation.x = -Math.PI / 2;
  star.position.y = 0.034;
  root.add(star);

  /* ---------- 4. Crust fence on all 8 sides + stitch dashes ---------- */
  const fenceVerts = octVertices((playableRadius + 0.42) / IN);

  fenceVerts.forEach((v, i) => {
    const next = fenceVerts[(i + 1) % 8];
    const midZ = (v.z + next.z) / 2;
    const isFront = midZ > playableRadius * 0.55;
    // Low straight crust beam with a thin icing line on top; the front side
    // stays lowest so edge enemies are never hidden behind it.
    root.add(beamBetween(v, next, isFront ? 0.18 : 0.28, 0.26, crustMat, 0));
    root.add(beamBetween(v, next, 0.05, 0.32, icingMat, isFront ? 0.18 : 0.28));
  });

  fenceVerts.forEach((v) => {
    const isFront = v.z > playableRadius * 0.4;
    const postH = isFront ? 0.55 : 0.95;
    // Square posts with flat icing caps — no cones, no pennant flags.
    root.add(box(0.36, postH, 0.36, crustMat, v.x, postH / 2, v.z));
    root.add(box(0.5, 0.1, 0.5, icingMat, v.x, postH + 0.05, v.z));
  });

  // Cream stitch dashes just inside the fence, like the stitched seam on the
  // v30 cookie buttons. One instanced mesh; dashes pause where a spawn lane
  // crosses so entries stay unambiguous.
  const stitchVerts = octVertices((playableRadius - 0.28) / IN);
  const stitchSpots: Array<{ x: number; z: number; rotY: number }> = [];
  stitchVerts.forEach((v, i) => {
    const next = stitchVerts[(i + 1) % 8];
    const dx = next.x - v.x;
    const dz = next.z - v.z;
    const edgeLen = Math.hypot(dx, dz);
    const count = Math.max(3, Math.round(edgeLen / 1.05));
    const midX = (v.x + next.x) / 2;
    const midZ = (v.z + next.z) / 2;
    const isCardinal = Math.abs(midX) < 0.01 || Math.abs(midZ) < 0.01;
    for (let sIdx = 0; sIdx < count; sIdx++) {
      const f = (sIdx + 0.5) / count;
      const x = v.x + dx * f;
      const z = v.z + dz * f;
      if (isCardinal && Math.hypot(x - midX, z - midZ) < 0.62) continue;
      stitchSpots.push({ x, z, rotY: -Math.atan2(dz, dx) });
    }
  });
  const stitchInst = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.03, 0.1)),
    stitchMat,
    stitchSpots.length,
  );
  stitchInst.receiveShadow = true;
  {
    const dummy = new THREE.Object3D();
    stitchSpots.forEach((spot, i) => {
      dummy.position.set(spot.x, 0.016, spot.z);
      dummy.rotation.set(0, spot.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      stitchInst.setMatrixAt(i, dummy.matrix);
    });
  }
  stitchInst.instanceMatrix.needsUpdate = true;
  stitchInst.computeBoundingSphere();
  root.add(stitchInst);

  /* ---------- 5. Spawn pads: quiet square frames at the 4 gates ---------- */
  // A thin crust frame over a soft mint fill: clearly an entry point, but
  // matte enough that it never competes with enemies or pickups on top.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const stretch = Math.abs(Math.sin(a)) > 0.5 ? STRETCH_X : 1;
    const dist = (playableRadius - 1.05) * stretch;
    const px = Math.sin(a) * dist;
    const pz = Math.cos(a) * (playableRadius - 1.05);
    const padMat = std(0xc98d4f, 0.7, {
      emissive: 0xb5763a,
      emissiveIntensity: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    spawnPadMats.push(padMat);
    const s = 0.72;
    const t = 0.12;
    const pad = new THREE.Group();
    const fill = box(s * 2 - t, 0.02, s * 2 - t, padFillMat, 0, 0.02, 0);
    fill.castShadow = false;
    pad.add(fill);
    const mk = (w: number, d: number, x: number, z: number) => {
      const m = box(w, 0.03, d, padMat, x, 0.03, z);
      m.castShadow = false;
      pad.add(m);
    };
    mk(s * 2, t, 0, -s);
    mk(s * 2, t, 0, s);
    mk(t, s * 2, -s, 0);
    mk(t, s * 2, s, 0);
    pad.position.set(px, 0, pz);
    root.add(pad);
  }

  /* ---------- 6. Flat-capped spawn gates (E/W + low front posts) ---------- */
  const makeGate = (angle: number, postH: number, withLintel: boolean) => {
    const g = new THREE.Group();
    const gap = 1.35;
    [-gap, gap].forEach((off) => {
      g.add(box(0.44, postH, 0.44, creamStoneMat, off, postH / 2, 0));
      g.add(box(0.62, 0.18, 0.62, crustMat, off, postH + 0.09, 0));
      g.add(box(0.5, 0.08, 0.5, icingMat, off, postH + 0.22, 0));
    });
    if (withLintel) {
      g.add(box(gap * 2 + 0.7, 0.32, 0.5, crustMat, 0, postH + 0.02, 0));
      g.add(box(gap * 2 + 0.7, 0.08, 0.56, icingMat, 0, postH + 0.22, 0));
      // One small flat icing plaque on the lintel face, facing the arena.
      g.add(box(0.42, 0.42, 0.06, icingMat, 0, postH + 0.02, -0.28));
    }
    const stretch = Math.abs(Math.sin(angle)) > 0.5 ? STRETCH_X : 1;
    g.position.set(
      Math.sin(angle) * (playableRadius + 1.55) * stretch,
      -0.34,
      Math.cos(angle) * (playableRadius + 1.55),
    );
    g.rotation.y = angle;
    root.add(g);
  };
  makeGate(Math.PI / 2, 1.75, true); // east
  makeGate(-Math.PI / 2, 1.75, true); // west
  makeGate(0, 0.8, false); // front: low posts only, never covers the fight

  /* ---------- 7. Rectangular back gate (quiet landmark) ---------- */
  // Lower and plainer than before: two cream pillars, one crust lintel with
  // an icing line and a single flat stamp plaque. No banners and no floating
  // crest — nothing up here should read as a pickup.
  const backGate = new THREE.Group();
  [-2.9, 2.9].forEach((off) => {
    backGate.add(box(0.9, 3.1, 0.9, creamStoneMat, off, 1.55, 0));
    backGate.add(box(1.18, 0.26, 1.18, crustMat, off, 3.23, 0));
    backGate.add(box(0.98, 0.1, 0.98, icingMat, off, 3.41, 0));
    // A short crust foot ties each pillar to the terrace.
    backGate.add(box(1.14, 0.3, 1.14, crustLightMat, off, 0.15, 0));
  });
  backGate.add(box(6.9, 0.55, 1.0, crustMat, 0, 3.32, 0));
  backGate.add(box(6.9, 0.12, 1.1, icingMat, 0, 3.66, 0));
  const plaque = box(0.62, 0.62, 0.08, stampMat, 0, 3.32, 0.54);
  plaque.rotation.z = Math.PI / 4;
  backGate.add(plaque);
  backGate.position.set(0, -0.36, -(playableRadius + 2.1));
  root.add(backGate);

  /* ---------- 8. Octagon grass terrace + faceted cliff ---------- */
  const terraceIn = playableRadius + 4.7;
  const terraceR = terraceIn / IN;
  const terrace = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(terraceR, terraceR * 1.05, 1.6, 8, 1, false, OCT_START)),
    [cliffStoneMat, grassMat, cliffStoneMat],
  );
  terrace.scale.x = STRETCH_X;
  terrace.position.y = -1.15;
  terrace.receiveShadow = true;
  root.add(terrace);

  const terraceVerts = octVertices(terraceR * 0.985);
  terraceVerts.forEach((v, i) => {
    const next = terraceVerts[(i + 1) % 8];
    root.add(beamBetween(v, next, 0.34, 0.55, grassEdgeMat, -0.62));
  });

  const cliff = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(terraceR * 1.02, 11.2, 8, 1, false, OCT_START)),
    cliffStoneMat,
  );
  cliff.rotation.x = Math.PI;
  cliff.scale.x = STRETCH_X;
  cliff.position.y = -7.5;
  root.add(cliff);

  // Two aligned stepping slabs per terrace edge, in two warm cream tones.
  const stepCount = 16;
  const stepInst = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(1.3, 0.18, 0.72)),
    creamStoneMat,
    stepCount,
  );
  stepInst.castShadow = true;
  stepInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  const stepVerts = octVertices((daisIn + 1.55) / IN);
  for (let i = 0; i < stepCount; i++) {
    const edge = Math.floor(i / 2);
    const f = (i % 2) / 2 + 0.25;
    const a = stepVerts[edge];
    const b = stepVerts[(edge + 1) % 8];
    dummy.position.set(a.x + (b.x - a.x) * f, -0.27, a.z + (b.z - a.z) * f);
    dummy.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    stepInst.setMatrixAt(i, dummy.matrix);
    colorTmp.setHex(i % 2 === 0 ? 0xf3e2c0 : 0xe9d5ae);
    stepInst.setColorAt(i, colorTmp);
  }
  stepInst.instanceMatrix.needsUpdate = true;
  if (stepInst.instanceColor) stepInst.instanceColor.needsUpdate = true;
  stepInst.computeBoundingSphere();
  root.add(stepInst);

  /* ---------- 9. Square lantern pillars at the diagonal corners ---------- */
  // Plain stacked slabs with a soft warm core — a lamp post silhouette, not
  // a glowing orb that could be mistaken for a projectile.
  const lanternAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  lanternAngles.forEach((angle, idx) => {
    const g = new THREE.Group();
    const isBack = Math.cos(angle) < 0;
    const postH = isBack ? 1.55 : 0.9;
    g.add(box(0.7, 0.26, 0.7, crustMat, 0, 0.13, 0));
    g.add(box(0.32, postH, 0.32, creamStoneMat, 0, 0.26 + postH / 2, 0));
    const lampY = 0.26 + postH + 0.3;
    g.add(box(0.62, 0.1, 0.62, crustMat, 0, lampY - 0.3, 0));
    const glowCube = box(0.4, 0.46, 0.4, lanternGlowMat, 0, lampY, 0);
    glowCube.castShadow = false;
    glowCube.userData.phase = idx * 1.7;
    g.add(glowCube);
    brazierFlames.push(glowCube);
    g.add(box(0.68, 0.12, 0.68, crustMat, 0, lampY + 0.3, 0));
    g.add(box(0.44, 0.1, 0.44, icingMat, 0, lampY + 0.41, 0));
    const dist = playableRadius + 2.35;
    g.position.set(Math.sin(angle) * dist * STRETCH_X, -0.34, Math.cos(angle) * dist);
    root.add(g);
  });

  /* ---------- 10. Sparse symmetric edge props ---------- */
  // Everything sits outside the fence in mirrored pairs, in muted clay tones,
  // so the rim reads as scenery — never as extra enemies or drops.
  const canopyMats = [0x7fb877, 0x8fc484, 0x74ad7c].map((c) =>
    std(c, 0.88, { flatShading: true }),
  );
  const treeSpots: Array<{ x: number; z: number; s: number }> = [
    { x: -11.4, z: -7.6, s: 1.15 },
    { x: 11.4, z: -7.6, s: 1.15 },
    { x: -7.2, z: -11.2, s: 0.95 },
    { x: 7.2, z: -11.2, s: 0.95 },
    { x: -13.1, z: -1.2, s: 0.85 },
    { x: 13.1, z: -1.2, s: 0.85 },
  ];
  treeSpots.forEach((spot, i) => {
    const g = new THREE.Group();
    const s = spot.s;
    const rot = (i % 2 === 0 ? 1 : -1) * Math.PI / 8;
    g.add(box(0.42 * s, 1.4 * s, 0.42 * s, trunkMat, 0, 0.7 * s, 0));
    const mat = canopyMats[i % canopyMats.length];
    g.add(box(1.85 * s, 1.45 * s, 1.85 * s, mat, 0, 2.05 * s, 0, rot));
    g.add(box(1.25 * s, 1.0 * s, 1.25 * s, canopyMats[(i + 1) % canopyMats.length], 0, 3.05 * s, 0, rot + Math.PI / 4));
    g.position.set(spot.x, -0.35, spot.z);
    root.add(g);
  });

  // Two crate stacks at the back corners only, squared to the terrace.
  const crateSpots = [
    { x: -9.6, z: -10.4 },
    { x: 9.6, z: -10.4 },
  ];
  crateSpots.forEach((spot) => {
    const g = new THREE.Group();
    const crate = (size: number, x: number, y: number, z: number) => {
      const c = new THREE.Group();
      c.add(box(size, size, size, crateMat, 0, 0, 0));
      c.add(box(size * 1.04, size * 0.16, size * 1.04, crateTrimMat, 0, size * 0.42, 0));
      c.add(box(size * 1.04, size * 0.16, size * 1.04, crateTrimMat, 0, -size * 0.42, 0));
      c.position.set(x, y, z);
      g.add(c);
    };
    crate(1.0, 0, 0.5, 0);
    crate(0.72, 0.08, 1.36, -0.04);
    g.position.set(spot.x, -0.35, spot.z);
    root.add(g);
  });

  // Faceted rocks (detail-0 dodecahedra, flat shaded — no smooth blobs),
  // mirrored left/right and kept low.
  const rockSpots = [
    { x: -10.6, z: -4.6, s: 0.85 },
    { x: 10.6, z: -4.6, s: 0.85 },
    { x: -4.8, z: -11.6, s: 0.9 },
    { x: 4.8, z: -11.6, s: 0.9 },
    { x: -11.6, z: 3.4, s: 0.7 },
    { x: 11.6, z: 3.4, s: 0.7 },
  ];
  const rockInst = new THREE.InstancedMesh(trackGeo(new THREE.DodecahedronGeometry(0.68, 0)), rockMat, rockSpots.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockSpots.forEach((sp, i) => {
    dummy.position.set(sp.x, -0.34 + sp.s * 0.3, sp.z);
    dummy.rotation.set(i * 0.5, i * 1.4, i * 0.3);
    dummy.scale.set(sp.s * 1.2, sp.s * 0.68, sp.s);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  root.add(rockInst);

  /* ---------- 11. Floating octagon mini-islands ---------- */
  const islandSpecs = [
    { x: -19, y: 3.4, z: -19, s: 1.25, phase: 0.4 },
    { x: 20, y: 4.6, z: -21, s: 1.4, phase: 2.1 },
    { x: -25, y: 0.8, z: -7, s: 0.95, phase: 4.2 },
    { x: 25, y: 1.4, z: -11, s: 1.05, phase: 1.5 },
  ];
  islandSpecs.forEach((spec, i) => {
    const g = new THREE.Group();
    const top = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(2.7, 2.35, 0.75, 8, 1, false, OCT_START)),
      grassMat,
    );
    top.scale.x = STRETCH_X;
    const bot = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(2.35, 3.6, 8, 1, false, OCT_START)),
      cliffStoneMat,
    );
    bot.rotation.x = Math.PI;
    bot.scale.x = STRETCH_X;
    bot.position.y = -2.1;
    g.add(top, bot);
    g.add(box(0.34, 1.1, 0.34, trunkMat, 0.4, 0.9, -0.25));
    g.add(box(1.5, 1.25, 1.5, canopyMats[i % canopyMats.length], 0.4, 2.0, -0.25, Math.PI / 8));
    g.position.set(spec.x, spec.y, spec.z);
    g.scale.setScalar(spec.s);
    root.add(g);
    floatIslands.push({ group: g, baseY: spec.y, phase: spec.phase });
  });

  /* ---------- 12. Stepped boxy clouds ---------- */
  const cloudSpecs = [
    { x: -16, y: 9.5, z: -27, s: 1.7, speed: 0.25, phase: 0 },
    { x: 12, y: 10.8, z: -29, s: 2.0, speed: 0.18, phase: 2.2 },
    { x: 25, y: 6.2, z: -23, s: 1.35, speed: 0.16, phase: 1.1 },
    { x: -27, y: 5.5, z: -19, s: 1.4, speed: 0.2, phase: 3.3 },
  ];
  cloudSpecs.forEach((spec) => {
    const cg = new THREE.Group();
    const puff = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = box(w, h, d, cloudMat, x, y, z);
      m.castShadow = false;
      m.receiveShadow = false;
      cg.add(m);
    };
    puff(3.4, 1.0, 1.9, 0, 0, 0);
    puff(2.2, 0.9, 1.6, -0.5, 0.75, 0.1);
    puff(1.5, 0.8, 1.4, 1.35, 0.55, -0.1);
    cg.position.set(spec.x, spec.y, spec.z);
    cg.scale.setScalar(spec.s);
    root.add(cg);
    clouds.push({ group: cg, baseX: spec.x, speed: spec.speed, phase: spec.phase });
  });

  /* ---------- 13. Faint sparkle motes + sky ---------- */
  // Count stays 40 (the renderer's quality draw-ranges assume it), but the
  // motes are smaller, fainter and float higher so they never read as drops.
  const moteCount = 40;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const angle = (i / moteCount) * Math.PI * 2 * 3;
    const rad = 2.4 + ((i * 7.3) % (playableRadius + 2.4));
    motePositions[i * 3] = Math.cos(angle) * rad * STRETCH_X;
    motePositions[i * 3 + 1] = 1.4 + ((i * 1.9) % 4.2);
    motePositions[i * 3 + 2] = Math.sin(angle) * rad;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xfff0b8,
      size: 0.1,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const floatingMotes = new THREE.Points(moteGeo, moteMat);
  root.add(floatingMotes);

  const skyDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(78, 22, 16)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.skyGradient,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    ),
  );
  root.add(skyDome);

  const update = (time: number): void => {
    for (let i = 0; i < brazierFlames.length; i++) {
      const f = brazierFlames[i];
      const phase = f.userData.phase as number;
      const pulse = 0.97 + Math.sin(time * 3.8 + phase) * 0.03;
      f.scale.setScalar(pulse);
    }
    // Spawn pads breathe very gently so the entry direction reads at a
    // glance without flashing under the fight.
    spawnPadMats.forEach((m, i) => {
      m.emissiveIntensity = 0.12 + Math.sin(time * 2.6 + i * 1.57) * 0.05;
    });
    for (let i = 0; i < floatIslands.length; i++) {
      const fi = floatIslands[i];
      fi.group.position.y = fi.baseY + Math.sin(time * 0.55 + fi.phase) * 0.28;
    }
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.group.position.x = c.baseX + Math.sin(time * 0.08 * c.speed + c.phase) * 3.2;
    }
    const attr = moteGeo.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      const idx = i * 3 + 1;
      arr[idx] += 0.006;
      if (arr[idx] > 5.8) arr[idx] = 1.35;
    }
    attr.needsUpdate = true;
  };

  const dispose = (): void => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { root, brazierFlames, floatingMotes, update, dispose };
}
