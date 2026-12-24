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
 * Builds a soft pastel floating-island sanctuary matching the plush mascot aesthetic:
 * warm cream carved stone dais, lush meadow grass rim, tiny wildflower clusters,
 * rounded puff-canopy trees, drifting sky islands, and fluffy clouds.
 */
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

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Soft pastel materials (zero harsh dark brown boxes)
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.floorAlbedo,
      bumpMap: textures.floorBump,
      bumpScale: 0.045,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const creamStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d0c2,
      roughness: 0.86,
      metalness: 0.02,
    }),
  );

  const cliffStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xaab2ba,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
    }),
  );

  const mossyRockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb7bfba,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );

  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.grassAlbedo,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );

  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xead296,
      roughness: 0.34,
      metalness: 0.68,
    }),
  );

  const crystalGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffc864,
      emissiveIntensity: 0.72,
      roughness: 0.28,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const lanternFlameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffa838,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.0,
    }),
  );

  const cloudMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf9fbff,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.9,
    }),
  );

  // 1. Main Carved Cream Limestone Dais (surface at y = 0)
  const daisGeo = trackGeo(new THREE.CylinderGeometry(playableRadius + 0.55, playableRadius + 0.85, 1.05, 56));
  const dais = new THREE.Mesh(daisGeo, [creamStoneMat, floorMat, cliffStoneMat]);
  dais.position.y = -0.525;
  dais.receiveShadow = true;
  root.add(dais);

  // Delicate warm gold rim ring around playable arena
  const edgeRingGeo = trackGeo(new THREE.TorusGeometry(playableRadius + 0.05, 0.07, 10, 64));
  const edgeRing = new THREE.Mesh(edgeRingGeo, goldTrimMat);
  edgeRing.rotation.x = Math.PI / 2;
  edgeRing.position.y = 0.025;
  edgeRing.receiveShadow = true;
  root.add(edgeRing);

  // Inner soft glowing halo ring (grounds the plush mascot showcase nicely!)
  const innerRingGeo = trackGeo(new THREE.RingGeometry(1.95, 2.09, 56));
  const innerRing = new THREE.Mesh(innerRingGeo, crystalGlowMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.022;
  root.add(innerRing);

  // 2. Lush Floating Sanctuary Meadow Terrace & Sculpted Sky-Cliff Underside
  const terraceGeo = trackGeo(new THREE.CylinderGeometry(playableRadius + 4.8, playableRadius + 5.6, 1.6, 40));
  const terrace = new THREE.Mesh(terraceGeo, [cliffStoneMat, grassMat, cliffStoneMat]);
  terrace.position.y = -1.15;
  terrace.receiveShadow = true;
  root.add(terrace);

  // Rounded mossy lip ring softening the grass-to-cliff transition
  const rimTorusGeo = trackGeo(new THREE.TorusGeometry(playableRadius + 4.75, 0.42, 10, 48));
  const rimTorus = new THREE.Mesh(rimTorusGeo, grassMat);
  rimTorus.rotation.x = Math.PI / 2;
  rimTorus.position.y = -0.46;
  rimTorus.scale.set(1, 1, 0.55);
  rimTorus.receiveShadow = true;
  root.add(rimTorus);

  const cliffGeo = trackGeo(new THREE.ConeGeometry(playableRadius + 5.5, 11.2, 20));
  const cliff = new THREE.Mesh(cliffGeo, cliffStoneMat);
  cliff.rotation.x = Math.PI;
  cliff.position.y = -7.5;
  root.add(cliff);

  // 3. Smooth Rounded Pastel Stepping Curb Stones around perimeter (replaces brown boxes!)
  const pebbleCount = 26;
  const pebbleGeo = trackGeo(new THREE.SphereGeometry(0.68, 12, 10));
  const pebbleInst = new THREE.InstancedMesh(pebbleGeo, creamStoneMat, pebbleCount);
  pebbleInst.castShadow = true;
  pebbleInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  for (let i = 0; i < pebbleCount; i++) {
    const angle = (i / pebbleCount) * Math.PI * 2;
    const dist = playableRadius + 0.88 + (i % 3) * 0.08;
    const w = 1.15 + (i % 3) * 0.22;
    const h = 0.26 + (i % 2) * 0.09;
    const d = 0.62 + (i % 3) * 0.1;
    dummy.position.set(Math.cos(angle) * dist, -0.02 + h * 0.35, Math.sin(angle) * dist);
    dummy.rotation.set(0, -angle + Math.PI / 2, (i % 2 === 0 ? 0.03 : -0.03));
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    pebbleInst.setMatrixAt(i, dummy.matrix);

    const stoneColors = [0xe8e1d5, 0xd8d4c9, 0xcad6c3, 0xe2dcd2];
    colorTmp.setHex(stoneColors[i % stoneColors.length]);
    pebbleInst.setColorAt(i, colorTmp);
  }
  pebbleInst.instanceMatrix.needsUpdate = true;
  if (pebbleInst.instanceColor) pebbleInst.instanceColor.needsUpdate = true;
  pebbleInst.computeBoundingSphere();
  root.add(pebbleInst);

  // 4. Four Soft Rounded Sanctuary Lantern Pillars (airy & cute, low in front)
  const baseGeo = trackGeo(new THREE.CylinderGeometry(0.56, 0.72, 0.38, 16));
  const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 1.9, 16));
  const capGeo = trackGeo(new THREE.CylinderGeometry(0.54, 0.36, 0.28, 16));
  const orbGeo = trackGeo(new THREE.SphereGeometry(0.28, 14, 12));

  const lanternAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  const lanternRadius = playableRadius + 1.48;

  lanternAngles.forEach((angle, idx) => {
    const group = new THREE.Group();
    const isBack = Math.sin(angle) < 0;
    const hScale = isBack ? 1.1 : 0.68;

    const base = new THREE.Mesh(baseGeo, creamStoneMat);
    base.position.y = 0.19;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const shaft = new THREE.Mesh(shaftGeo, creamStoneMat);
    shaft.scale.y = hScale;
    shaft.position.y = 0.34 + 0.95 * hScale;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    const topY = 0.34 + 1.9 * hScale;
    const cap = new THREE.Mesh(capGeo, creamStoneMat);
    cap.position.y = topY + 0.12;
    cap.castShadow = true;
    group.add(cap);

    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.38, 0.04, 8, 18)), goldTrimMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = topY - 0.1;
    group.add(ring);

    const orb = new THREE.Mesh(orbGeo, lanternFlameMat);
    orb.position.y = topY + 0.48;
    orb.userData.phase = idx * 1.7;
    group.add(orb);
    brazierFlames.push(orb);

    group.position.set(Math.cos(angle) * lanternRadius, -0.34, Math.sin(angle) * lanternRadius);
    root.add(group);
  });

  // 5. Rounded Pastel Garden Archway Landmark behind the arena
  const archGroup = new THREE.Group();
  const archTorus = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(3.2, 0.44, 12, 32, Math.PI)),
    creamStoneMat,
  );
  archTorus.position.set(0, 1.35, 0);
  archTorus.castShadow = true;
  archTorus.receiveShadow = true;

  const leftBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.56, 0.68, 1.7, 16)), creamStoneMat);
  leftBase.position.set(-3.2, 0.72, 0);
  leftBase.castShadow = true;
  const rightBase = leftBase.clone();
  rightBase.position.x = 3.2;

  const archCrest = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.52, 0)), crystalGlowMat);
  archCrest.position.set(0, 4.95, 0);
  const archCrestRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.76, 0.055, 8, 24)), goldTrimMat);
  archCrestRing.position.set(0, 4.95, 0);

  archGroup.add(archTorus, leftBase, rightBase, archCrest, archCrestRing);
  archGroup.position.set(0, -0.36, -(playableRadius + 1.8));
  root.add(archGroup);

  // 6. Cute Puff-Canopy Pastel Fantasy Trees (soft rounded spheres instead of dark cones)
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xa48062, roughness: 0.9, metalness: 0.0 }),
  );
  const canopyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.0 }),
  );

  const treeSpots: Array<{ x: number; z: number; s: number }> = [
    { x: -10.8, z: -4.8, s: 1.05 },
    { x: -9.4, z: -7.8, s: 1.24 },
    { x: -6.2, z: -10.0, s: 0.96 },
    { x: 6.4, z: -9.8, s: 1.16 },
    { x: 9.8, z: -7.4, s: 1.2 },
    { x: 11.2, z: -3.8, s: 0.96 },
    { x: -11.4, z: 1.2, s: 0.88 },
    { x: 11.6, z: 2.0, s: 0.88 },
  ];

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 1.55, 10));
  const puffGeo = trackGeo(new THREE.IcosahedronGeometry(1.05, 2));
  const subPuffGeo = trackGeo(new THREE.IcosahedronGeometry(0.76, 2));

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const puffInst = new THREE.InstancedMesh(puffGeo, canopyMat, treeSpots.length);
  const sub1Inst = new THREE.InstancedMesh(subPuffGeo, canopyMat, treeSpots.length);
  const sub2Inst = new THREE.InstancedMesh(subPuffGeo, canopyMat, treeSpots.length);
  puffInst.castShadow = true;
  sub1Inst.castShadow = true;
  sub2Inst.castShadow = true;

  const pastelGreens = [0x82cc7e, 0x96d687, 0x73bf8c, 0xa2dc92];
  treeSpots.forEach((spot, i) => {
    const s = spot.s;
    dummy.rotation.set(0, i * 1.1, 0);
    dummy.scale.set(s, s, s);

    dummy.position.set(spot.x, -0.35 + 0.72 * s, spot.z);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(spot.x, -0.35 + 2.15 * s, spot.z);
    dummy.scale.set(s * 1.08, s * 0.92, s * 1.08);
    dummy.updateMatrix();
    puffInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(spot.x - 0.62 * s, -0.35 + 1.82 * s, spot.z + 0.35 * s);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    sub1Inst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(spot.x + 0.6 * s, -0.35 + 1.92 * s, spot.z - 0.25 * s);
    dummy.scale.setScalar(s * 0.94);
    dummy.updateMatrix();
    sub2Inst.setMatrixAt(i, dummy.matrix);

    colorTmp.setHex(pastelGreens[i % pastelGreens.length]);
    puffInst.setColorAt(i, colorTmp);
    colorTmp.offsetHSL(0.015, 0.02, 0.05);
    sub1Inst.setColorAt(i, colorTmp);
    colorTmp.offsetHSL(-0.01, 0.02, 0.04);
    sub2Inst.setColorAt(i, colorTmp);
  });

  [trunkInst, puffInst, sub1Inst, sub2Inst].forEach((im) => {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    root.add(im);
  });

  // 7. Tiny Pastel Wildflower Clusters & Rounded Meadow Bushes around dais
  const flowerCount = 52;
  const flowerGeo = trackGeo(new THREE.SphereGeometry(0.14, 8, 8));
  const flowerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.0 }),
  );
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  const flowerPalette = [0xffb7cf, 0xfff5c4, 0xffffff, 0xcbe4ff, 0xffe0b2];

  for (let i = 0; i < flowerCount; i++) {
    const a = (i / flowerCount) * Math.PI * 2 + (i % 5) * 0.07;
    const r = playableRadius + 1.6 + ((i * 1.9) % 2.9);
    const s = 0.8 + (i % 4) * 0.2;
    dummy.position.set(Math.cos(a) * r, -0.3 + 0.08 * s, Math.sin(a) * r);
    dummy.scale.set(s * 1.1, s * 0.7, s * 1.1);
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);

    colorTmp.setHex(flowerPalette[i % flowerPalette.length]);
    flowerInst.setColorAt(i, colorTmp);
  }
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  flowerInst.computeBoundingSphere();
  root.add(flowerInst);

  // Soft rounded mossy garden stones
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.68, 1));
  const rockSpots = [
    { x: -10.2, z: -1.8, s: 0.95 },
    { x: -8.6, z: -6.0, s: 0.82 },
    { x: -4.2, z: -10.4, s: 1.0 },
    { x: 4.5, z: -10.2, s: 0.92 },
    { x: 9.2, z: -5.4, s: 0.94 },
    { x: 10.6, z: -1.2, s: 0.78 },
    { x: -9.6, z: 4.8, s: 0.8 },
    { x: 9.6, z: 5.2, s: 0.85 },
  ];
  const rockInst = new THREE.InstancedMesh(rockGeo, mossyRockMat, rockSpots.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockSpots.forEach((sp, i) => {
    dummy.position.set(sp.x, -0.34 + sp.s * 0.28, sp.z);
    dummy.rotation.set(i * 0.5, i * 1.4, i * 0.3);
    dummy.scale.set(sp.s * 1.18, sp.s * 0.62, sp.s);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  root.add(rockInst);

  // 8. Distant Floating Mini-Islands bobbing gently in the pastel sky
  const islandSpecs = [
    { x: -18, y: 3.4, z: -18, s: 1.25, phase: 0.4 },
    { x: 19, y: 4.6, z: -20, s: 1.4, phase: 2.1 },
    { x: -24, y: 0.8, z: -6, s: 0.95, phase: 4.2 },
    { x: 24, y: 1.4, z: -10, s: 1.05, phase: 1.5 },
  ];
  const islTopGeo = trackGeo(new THREE.CylinderGeometry(2.6, 2.2, 0.75, 16));
  const islBotGeo = trackGeo(new THREE.ConeGeometry(2.2, 3.6, 12));
  const islTreeGeo = trackGeo(new THREE.IcosahedronGeometry(0.95, 1));

  islandSpecs.forEach((spec) => {
    const g = new THREE.Group();
    const top = new THREE.Mesh(islTopGeo, grassMat);
    const bot = new THREE.Mesh(islBotGeo, cliffStoneMat);
    bot.rotation.x = Math.PI;
    bot.position.y = -2.1;
    const tree = new THREE.Mesh(islTreeGeo, canopyMat);
    tree.position.set(0.5, 1.0, -0.3);
    tree.scale.setScalar(1.1);
    const bush = new THREE.Mesh(islTreeGeo, canopyMat);
    bush.position.set(-0.7, 0.7, 0.5);
    bush.scale.setScalar(0.65);

    g.add(top, bot, tree, bush);
    g.position.set(spec.x, spec.y, spec.z);
    g.scale.setScalar(spec.s);
    root.add(g);
    floatIslands.push({ group: g, baseY: spec.y, phase: spec.phase });
  });

  // 9. Soft Puffy Low-Poly Clouds drifting smoothly across the horizon
  const cloudPuffGeo = trackGeo(new THREE.SphereGeometry(1.0, 12, 10));
  const cloudSpecs = [
    { x: -16, y: 9.5, z: -26, s: 1.7, speed: 0.25, phase: 0 },
    { x: 12, y: 10.8, z: -28, s: 2.0, speed: 0.18, phase: 2.2 },
    { x: -2, y: 7.4, z: -32, s: 1.5, speed: 0.22, phase: 4.1 },
    { x: 24, y: 6.2, z: -22, s: 1.35, speed: 0.16, phase: 1.1 },
    { x: -26, y: 5.5, z: -18, s: 1.4, speed: 0.2, phase: 3.3 },
  ];

  cloudSpecs.forEach((spec) => {
    const cg = new THREE.Group();
    const p1 = new THREE.Mesh(cloudPuffGeo, cloudMat);
    p1.scale.set(1.5, 0.85, 1.0);
    const p2 = new THREE.Mesh(cloudPuffGeo, cloudMat);
    p2.position.set(-1.1, -0.15, 0.1);
    p2.scale.set(1.05, 0.7, 0.9);
    const p3 = new THREE.Mesh(cloudPuffGeo, cloudMat);
    p3.position.set(1.15, -0.12, -0.05);
    p3.scale.set(1.1, 0.72, 0.9);
    cg.add(p1, p2, p3);
    cg.position.set(spec.x, spec.y, spec.z);
    cg.scale.setScalar(spec.s);
    root.add(cg);
    clouds.push({ group: cg, baseX: spec.x, speed: spec.speed, phase: spec.phase });
  });

  // 10. Gentle Floating Sunlit Sparkle Motes
  const moteCount = 40;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const angle = (i / moteCount) * Math.PI * 2 * 3;
    const rad = 1.6 + ((i * 7.3) % (playableRadius + 2.4));
    motePositions[i * 3] = Math.cos(angle) * rad;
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

  // Sky dome behind everything
  const skyGeo = trackGeo(new THREE.SphereGeometry(78, 22, 16));
  const skyMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.skyGradient,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  root.add(skyDome);

  const update = (time: number): void => {
    for (let i = 0; i < brazierFlames.length; i++) {
      const f = brazierFlames[i];
      const phase = f.userData.phase as number;
      const pulse = 0.94 + Math.sin(time * 3.8 + phase) * 0.08;
      f.scale.setScalar(pulse);
    }

    archCrest.rotation.y = time * 0.65;
    archCrest.position.y = 4.95 + Math.sin(time * 1.6) * 0.14;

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
