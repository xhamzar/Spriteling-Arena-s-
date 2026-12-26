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
 * v28 map tidy-up: the battle map is an elongated octagon with clear straight
 * edges instead of the old all-circular blob arena. Square checker tiles,
 * straight spawn lanes, an 8-point star emblem, square-beam fencing with
 * triangle flags, boxy corner props and stepped clouds. Visual only — the
 * logical playable radius / spawn / collision are untouched; the octagon's
 * inradius still covers the full playable circle.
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
  let crest: THREE.Mesh | null = null;
  let crestBaseY = 0;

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
      bumpScale: 0.04,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const creamStoneMat = std(0xd8d0c2, 0.86);
  const cliffStoneMat = std(0x9fb0bd, 0.92, { flatShading: true });
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.grassAlbedo, roughness: 0.9 }),
  );
  const grassEdgeMat = std(0x6fae62, 0.9, { flatShading: true });
  const navyMat = std(0xb5763a, 0.72); // v30 cookie-crust border
  const navyDarkMat = std(0x8a5527, 0.78);
  const goldTrimMat = std(0xe8c96a, 0.36, { metalness: 0.55 });
  const laneMat = std(0xe9dcb4, 0.88, {
    emissive: 0xd9a83c,
    emissiveIntensity: 0.07,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const diagLaneMat = std(0xcfe0bd, 0.88, {
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const emblemMat = std(0xeec95e, 0.42, {
    metalness: 0.35,
    emissive: 0xc98f1d,
    emissiveIntensity: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const lanternGlowMat = std(0xffe49c, 0.25, { emissive: 0xffa838, emissiveIntensity: 0.95 });
  const cloudMat = std(0xf9fbff, 0.95, { transparent: true, opacity: 0.92, flatShading: true });
  const trunkMat = std(0x9a7a56, 0.9, { flatShading: true });
  const crateMat = std(0xc9a06b, 0.88, { flatShading: true });
  const crateTrimMat = std(0x8a6a42, 0.9, { flatShading: true });
  const rockMat = std(0xaeb9b4, 0.92, { flatShading: true });
  const flagGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.8, side: THREE.DoubleSide }),
  );
  const flagNavyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2b5ea7, roughness: 0.8, side: THREE.DoubleSide }),
  );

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
  const daisIn = playableRadius + 0.6;
  const daisR = daisIn / IN;
  const dais = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(daisR, daisR * 1.045, 1.05, 8, 1, false, OCT_START)),
    [creamStoneMat, floorMat, cliffStoneMat],
  );
  dais.scale.x = STRETCH_X;
  dais.position.y = -0.525;
  dais.receiveShadow = true;
  root.add(dais);

  // Navy plinth step under the dais — a second, wider octagon tier.
  const plinthR = (daisIn + 0.85) / IN;
  const plinth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(plinthR, plinthR * 1.03, 0.5, 8, 1, false, OCT_START)),
    [navyDarkMat, navyMat, navyDarkMat],
  );
  plinth.scale.x = STRETCH_X;
  plinth.position.y = -1.02;
  plinth.receiveShadow = true;
  root.add(plinth);

  /* ---------- 2. Straight spawn lanes + diagonal guides ---------- */
  const laneLen = daisIn - 1.7;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const dirX = Math.sin(a);
    const dirZ = Math.cos(a);
    const stretch = Math.abs(dirX) > 0.5 ? STRETCH_X : 1;
    const len = laneLen * stretch;
    const lane = box(0.46, 0.025, len, laneMat, dirX * (1.7 + len / 2) * stretch, 0.013, dirZ * (1.7 + len / 2));
    lane.castShadow = false;
    lane.rotation.y = a;
    root.add(lane);
    // Chevron arrows pointing toward the centre along each lane.
    for (let c = 0; c < 2; c++) {
      const dist = 3.6 + c * 2.6;
      const chev = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.2, 0.42, 4)), emblemMat);
      chev.scale.set(1, 1, 0.16);
      chev.rotation.set(-Math.PI / 2, 0, 0);
      const holder = new THREE.Group();
      chev.position.set(0, 0.03, dist * stretch);
      holder.add(chev);
      holder.rotation.y = a;
      root.add(holder);
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * Math.PI * 2;
    const len = (daisIn - 2.2) * 1.05;
    const lane = box(0.4, 0.02, len, diagLaneMat, Math.sin(a) * (2.0 + len / 2) * 1.05, 0.01, Math.cos(a) * (2.0 + len / 2));
    lane.castShadow = false;
    lane.rotation.y = a;
    root.add(lane);
  }

  /* ---------- 3. Centre emblem: 8-point star in an octagon ring ---------- */
  const starShape = new THREE.Shape();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 === 0 ? 1.72 : 0.86;
    const t = (i / 16) * Math.PI * 2 + Math.PI / 16;
    const x = Math.cos(t) * r;
    const y = Math.sin(t) * r;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const star = new THREE.Mesh(trackGeo(new THREE.ShapeGeometry(starShape)), emblemMat);
  star.rotation.x = -Math.PI / 2;
  star.position.y = 0.028;
  root.add(star);

  const emblemRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(1.98, 2.16, 8, 1, Math.PI / 8)),
    navyMat,
  );
  emblemRing.rotation.x = -Math.PI / 2;
  emblemRing.position.y = 0.024;
  root.add(emblemRing);

  const emblemCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 8, 1, false, OCT_START)),
    navyMat,
  );
  emblemCore.position.y = 0.03;
  root.add(emblemCore);

  /* ---------- 4. Square-beam fence on all 8 sides + corner posts/flags ---------- */
  const fenceVerts = octVertices((playableRadius + 0.42) / IN);
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(0.78, -0.2);
  flagShape.lineTo(0, -0.42);
  flagShape.closePath();
  const flagGeo = trackGeo(new THREE.ShapeGeometry(flagShape));

  fenceVerts.forEach((v, i) => {
    const next = fenceVerts[(i + 1) % 8];
    const midZ = (v.z + next.z) / 2;
    const isFront = midZ > playableRadius * 0.55;
    // Low straight beam; front side lowest so edge enemies stay visible.
    root.add(beamBetween(v, next, isFront ? 0.2 : 0.3, 0.24, navyMat, 0));
    root.add(beamBetween(v, next, 0.07, 0.3, goldTrimMat, isFront ? 0.2 : 0.3));
  });

  fenceVerts.forEach((v, i) => {
    const isFront = v.z > playableRadius * 0.4;
    const postH = isFront ? 0.62 : 1.05;
    root.add(box(0.34, postH, 0.34, navyMat, v.x, postH / 2, v.z, Math.PI / 4));
    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.34, 0.34, 4)), goldTrimMat);
    cap.position.set(v.x, postH + 0.17, v.z);
    cap.rotation.y = Math.PI / 4;
    cap.castShadow = true;
    root.add(cap);
    if (!isFront) {
      // Triangle pennant on back/side posts, pointing outward.
      const flag = new THREE.Mesh(flagGeo, i % 2 === 0 ? flagGoldMat : flagNavyMat);
      flag.position.set(v.x, postH + 0.28, v.z);
      flag.rotation.y = -Math.atan2(v.z, v.x);
      root.add(flag);
    }
  });

  /* ---------- 5. Spawn pads: glowing square frames at 4 gates ---------- */
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const stretch = Math.abs(Math.sin(a)) > 0.5 ? STRETCH_X : 1;
    const dist = (playableRadius - 1.05) * stretch;
    const px = Math.sin(a) * dist;
    const pz = Math.cos(a) * (playableRadius - 1.05);
    const padMat = std(0xffd76a, 0.4, {
      emissive: 0xffb52e,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    spawnPadMats.push(padMat);
    const s = 0.85;
    const t = 0.16;
    const pad = new THREE.Group();
    const mk = (w: number, d: number, x: number, z: number) => {
      const m = box(w, 0.035, d, padMat, x, 0.035, z);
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

  /* ---------- 6. Angular spawn gates (E/W + low front posts) ---------- */
  const makeGate = (angle: number, postH: number, withLintel: boolean) => {
    const g = new THREE.Group();
    const gap = 1.35;
    [-gap, gap].forEach((off) => {
      g.add(box(0.44, postH, 0.44, creamStoneMat, off, postH / 2, 0));
      g.add(box(0.62, 0.22, 0.62, navyMat, off, postH + 0.11, 0));
      const tip = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.36, 0.5, 4)), goldTrimMat);
      tip.position.set(off, postH + 0.47, 0);
      tip.rotation.y = Math.PI / 4;
      tip.castShadow = true;
      g.add(tip);
    });
    if (withLintel) {
      g.add(box(gap * 2 + 0.7, 0.34, 0.5, navyMat, 0, postH + 0.05, 0));
      const ped = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.62, 0.62, 4)), emblemMat);
      ped.scale.set(1.6, 1, 0.55);
      ped.position.set(0, postH + 0.55, 0);
      ped.rotation.y = Math.PI / 4;
      ped.castShadow = true;
      g.add(ped);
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
  makeGate(Math.PI / 2, 1.9, true); // east
  makeGate(-Math.PI / 2, 1.9, true); // west
  makeGate(0, 0.85, false); // front: low posts only, never covers the fight

  /* ---------- 7. Grand rectangular back gate (landmark) ---------- */
  const backGate = new THREE.Group();
  [-3.1, 3.1].forEach((off) => {
    backGate.add(box(0.95, 3.6, 0.95, creamStoneMat, off, 1.8, 0));
    backGate.add(box(1.25, 0.34, 1.25, navyMat, off, 3.77, 0));
    const tip = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.62, 0.95, 4)), goldTrimMat);
    tip.position.set(off, 4.42, 0);
    tip.rotation.y = Math.PI / 4;
    tip.castShadow = true;
    backGate.add(tip);
    // Triangle banner hanging on each pillar face.
    const banner = new THREE.Mesh(flagGeo, off < 0 ? flagNavyMat : flagGoldMat);
    banner.scale.set(1.15, 2.6, 1);
    banner.position.set(off - 0.45, 3.35, 0.5);
    backGate.add(banner);
  });
  backGate.add(box(7.6, 0.62, 1.05, navyMat, 0, 3.95, 0));
  backGate.add(box(7.6, 0.16, 1.15, goldTrimMat, 0, 4.34, 0));
  crest = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.58, 0)), emblemMat);
  crestBaseY = 5.05;
  crest.position.set(0, crestBaseY, 0);
  crest.castShadow = true;
  backGate.add(crest);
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

  // Square stepping blocks ringing the dais on the terrace.
  const stepCount = 32;
  const stepInst = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(1.05, 0.22, 0.72)),
    creamStoneMat,
    stepCount,
  );
  stepInst.castShadow = true;
  stepInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  const stepVerts = octVertices((daisIn + 1.55) / IN);
  for (let i = 0; i < stepCount; i++) {
    const edge = Math.floor(i / 4);
    const f = (i % 4) / 4 + 0.125;
    const a = stepVerts[edge];
    const b = stepVerts[(edge + 1) % 8];
    dummy.position.set(a.x + (b.x - a.x) * f, -0.26, a.z + (b.z - a.z) * f);
    dummy.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    stepInst.setMatrixAt(i, dummy.matrix);
    colorTmp.setHex([0xf7e3c2, 0xf3d9b8, 0xcfe0ee, 0xf9ecd4][i % 4]);
    stepInst.setColorAt(i, colorTmp);
  }
  stepInst.instanceMatrix.needsUpdate = true;
  if (stepInst.instanceColor) stepInst.instanceColor.needsUpdate = true;
  stepInst.computeBoundingSphere();
  root.add(stepInst);

  /* ---------- 9. Square lantern pillars at the diagonal corners ---------- */
  const lanternAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  lanternAngles.forEach((angle, idx) => {
    const g = new THREE.Group();
    const isBack = Math.cos(angle) < 0;
    const postH = isBack ? 1.85 : 1.05;
    g.add(box(0.72, 0.3, 0.72, navyMat, 0, 0.15, 0, Math.PI / 4));
    g.add(box(0.34, postH, 0.34, creamStoneMat, 0, 0.3 + postH / 2, 0));
    const lampY = 0.3 + postH + 0.34;
    g.add(box(0.66, 0.12, 0.66, navyMat, 0, lampY - 0.36, 0));
    const glowCube = box(0.46, 0.52, 0.46, lanternGlowMat, 0, lampY, 0);
    glowCube.castShadow = false;
    glowCube.userData.phase = idx * 1.7;
    g.add(glowCube);
    brazierFlames.push(glowCube);
    // Four thin corner struts frame the glowing cube.
    [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].forEach(([ox, oz]) => {
      g.add(box(0.09, 0.66, 0.09, navyDarkMat, ox, lampY, oz));
    });
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.62, 0.52, 4)), navyMat);
    roof.position.y = lampY + 0.56;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);
    const dist = playableRadius + 2.35;
    g.position.set(Math.sin(angle) * dist * STRETCH_X, -0.34, Math.cos(angle) * dist);
    root.add(g);
  });

  /* ---------- 10. Boxy corner props: cube trees, crates, angular rocks ---------- */
  const canopyMats = [0x7cc47a, 0x8fd184, 0x6db583, 0x9ad98e].map((c) =>
    std(c, 0.88, { flatShading: true }),
  );
  const treeSpots: Array<{ x: number; z: number; s: number }> = [
    { x: -12.4, z: -5.2, s: 1.05 },
    { x: -10.6, z: -8.6, s: 1.25 },
    { x: -6.8, z: -11.0, s: 0.95 },
    { x: 7.0, z: -10.8, s: 1.15 },
    { x: 11.0, z: -8.0, s: 1.2 },
    { x: 12.8, z: -4.0, s: 0.95 },
    { x: -13.0, z: 1.4, s: 0.85 },
    { x: 13.2, z: 2.2, s: 0.85 },
  ];
  treeSpots.forEach((spot, i) => {
    const g = new THREE.Group();
    const s = spot.s;
    g.add(box(0.42 * s, 1.5 * s, 0.42 * s, trunkMat, 0, 0.75 * s, 0, i * 0.4));
    const mat = canopyMats[i % canopyMats.length];
    g.add(box(1.9 * s, 1.5 * s, 1.9 * s, mat, 0, 2.15 * s, 0, i * 0.7));
    g.add(box(1.35 * s, 1.1 * s, 1.35 * s, mat, 0.35 * s, 3.15 * s, -0.2 * s, i * 0.7 + Math.PI / 4));
    g.add(box(0.85 * s, 0.8 * s, 0.85 * s, canopyMats[(i + 1) % canopyMats.length], -0.75 * s, 2.7 * s, 0.55 * s, i * 0.5));
    g.position.set(spot.x, -0.35, spot.z);
    root.add(g);
  });

  // Crates stacked at outer corners.
  const crateSpots = [
    { x: -11.6, z: 4.6, r: 0.4 },
    { x: 11.8, z: 5.0, r: -0.3 },
    { x: -9.2, z: -10.6, r: 0.9 },
    { x: 9.6, z: -10.4, r: 0.2 },
  ];
  crateSpots.forEach((spot) => {
    const g = new THREE.Group();
    const crate = (size: number, x: number, y: number, z: number, r: number) => {
      const c = new THREE.Group();
      c.add(box(size, size, size, crateMat, 0, 0, 0));
      c.add(box(size * 1.04, size * 0.16, size * 1.04, crateTrimMat, 0, size * 0.42, 0));
      c.add(box(size * 1.04, size * 0.16, size * 1.04, crateTrimMat, 0, -size * 0.42, 0));
      c.position.set(x, y, z);
      c.rotation.y = r;
      g.add(c);
    };
    crate(1.05, 0, 0.53, 0, spot.r);
    crate(0.78, 0.95, 0.39, 0.35, spot.r + 0.5);
    crate(0.66, 0.1, 1.38, -0.05, spot.r + Math.PI / 5);
    g.position.set(spot.x, -0.35, spot.z);
    root.add(g);
  });

  // Faceted rocks (detail-0 dodecahedra, flat shaded — no smooth blobs).
  const rockSpots = [
    { x: -11.8, z: -1.6, s: 0.95 },
    { x: -9.8, z: -6.6, s: 0.8 },
    { x: -4.6, z: -11.4, s: 1.0 },
    { x: 5.0, z: -11.2, s: 0.9 },
    { x: 10.4, z: -5.8, s: 0.92 },
    { x: 12.2, z: -1.0, s: 0.75 },
    { x: -11.0, z: 6.4, s: 0.78 },
    { x: 11.2, z: 6.8, s: 0.82 },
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

  // Diamond flower gems scattered along the terrace edges (not a circle).
  const flowerCount = 48;
  const flowerInst = new THREE.InstancedMesh(
    trackGeo(new THREE.OctahedronGeometry(0.16, 0)),
    std(0xffffff, 0.7, { flatShading: true }),
    flowerCount,
  );
  const flowerPalette = [0xffb7cf, 0xfff0b0, 0xffffff, 0xbcd9ff, 0xffd9a8];
  const flowerVerts = octVertices((playableRadius + 3.1) / IN);
  for (let i = 0; i < flowerCount; i++) {
    const edge = Math.floor(i / 6);
    const f = ((i % 6) + 0.5) / 6 + ((i * 7) % 3 - 1) * 0.03;
    const a = flowerVerts[edge];
    const b = flowerVerts[(edge + 1) % 8];
    const jitter = ((i * 13) % 5 - 2) * 0.22;
    dummy.position.set(
      a.x + (b.x - a.x) * f + jitter * 0.4,
      -0.22,
      a.z + (b.z - a.z) * f + jitter,
    );
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.set(1, 1.5, 1);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
    colorTmp.setHex(flowerPalette[i % flowerPalette.length]);
    flowerInst.setColorAt(i, colorTmp);
  }
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  flowerInst.computeBoundingSphere();
  root.add(flowerInst);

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
    g.add(box(0.34, 1.1, 0.34, trunkMat, 0.55, 0.9, -0.3));
    g.add(box(1.55, 1.3, 1.55, canopyMats[i % canopyMats.length], 0.55, 2.0, -0.3, i * 0.6));
    g.add(box(0.95, 0.85, 0.95, canopyMats[(i + 2) % canopyMats.length], -0.85, 0.8, 0.55, i * 0.9 + 0.4));
    g.position.set(spec.x, spec.y, spec.z);
    g.scale.setScalar(spec.s);
    root.add(g);
    floatIslands.push({ group: g, baseY: spec.y, phase: spec.phase });
  });

  /* ---------- 12. Stepped boxy clouds ---------- */
  const cloudSpecs = [
    { x: -16, y: 9.5, z: -27, s: 1.7, speed: 0.25, phase: 0 },
    { x: 12, y: 10.8, z: -29, s: 2.0, speed: 0.18, phase: 2.2 },
    { x: -2, y: 7.6, z: -33, s: 1.5, speed: 0.22, phase: 4.1 },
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
    puff(1.3, 0.7, 1.3, -1.75, 0.4, -0.05);
    cg.position.set(spec.x, spec.y, spec.z);
    cg.scale.setScalar(spec.s);
    root.add(cg);
    clouds.push({ group: cg, baseX: spec.x, speed: spec.speed, phase: spec.phase });
  });

  /* ---------- 13. Sparkle motes + sky ---------- */
  const moteCount = 40;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const angle = (i / moteCount) * Math.PI * 2 * 3;
    const rad = 1.6 + ((i * 7.3) % (playableRadius + 2.4));
    motePositions[i * 3] = Math.cos(angle) * rad * STRETCH_X;
    motePositions[i * 3 + 1] = 0.5 + ((i * 1.9) % 4.8);
    motePositions[i * 3 + 2] = Math.sin(angle) * rad;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xfff0b8,
      size: 0.17,
      transparent: true,
      opacity: 0.76,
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
      const pulse = 0.94 + Math.sin(time * 3.8 + phase) * 0.08;
      f.scale.setScalar(pulse);
    }
    // Spawn pads breathe so the entry direction reads at a glance.
    spawnPadMats.forEach((m, i) => {
      m.emissiveIntensity = 0.45 + Math.sin(time * 2.6 + i * 1.57) * 0.3;
    });
    if (crest) {
      crest.rotation.y = time * 0.65;
      crest.position.y = crestBaseY + Math.sin(time * 1.6) * 0.14;
    }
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
      if (arr[idx] > 5.6) arr[idx] = 0.45;
    }
    attr.needsUpdate = true;
  };

  const dispose = (): void => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { root, brazierFlames, floatingMotes, update, dispose };
}
