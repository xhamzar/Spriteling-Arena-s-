import * as THREE from 'three';
import { getCharacterById, type SpritelingEarStyle } from '../data/characters';
import type {
  CharacterCustomization,
  ExpressionId,
  PlushAnimationState,
} from '../data/customization';
import { EnemyArchetype, UnitState, type UnitSnapshot } from '../types';
import type { PlushTextureSet } from './plushTextures';

export interface AnimBlendState {
  posY: number;
  posZ: number;
  rotX: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  lArmX: number;
  rArmX: number;
  lArmZ: number;
  rArmZ: number;
  lLegX: number;
  rLegX: number;
  earTilt: number;
  tailWag: number;
  popTimer: number;
}

export interface ModularPlushRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  bodySlot: THREE.Group;
  faceSlot: THREE.Group;
  eyesSlot: THREE.Group;
  mouthSlot: THREE.Group;
  cheeksSlot: THREE.Group;
  leftArmSlot: THREE.Group;
  rightArmSlot: THREE.Group;
  leftLegSlot: THREE.Group;
  rightLegSlot: THREE.Group;
  earsSlot: THREE.Group;
  headwearSlot: THREE.Group;
  costumeSlot: THREE.Group;
  accessorySlot: THREE.Group;
  backSlot: THREE.Group;
  effectsSlot: THREE.Group;
  contactShadow: THREE.Mesh;
  telegraphRing?: THREE.Mesh;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseEmissiveColors: THREE.Color[];
  baseEmissiveIntensities: number[];
  orbitStars?: THREE.Group;
  auraRing?: THREE.Mesh;
  flameParts: THREE.Object3D[];
  tailGroup?: THREE.Group;
  animState: AnimBlendState;
  currentExpression: ExpressionId;
  triggerSwapPop: () => void;
  applyCustomization: (spritelingId: string, config: CharacterCustomization) => void;
  dispose: () => void;
}

function makeDefaultAnimState(): AnimBlendState {
  return {
    posY: 0,
    posZ: 0,
    rotX: 0,
    rotZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    lArmX: 0,
    rArmX: 0,
    lArmZ: 0,
    rArmZ: 0,
    lLegX: 0,
    rLegX: 0,
    earTilt: 0,
    tailWag: 0,
    popTimer: 0,
  };
}

function makePlushMaterial(
  colorHex: string | number,
  textures: PlushTextureSet,
  emissive = 0x000000,
  emissiveIntensity = 0,
): THREE.MeshPhysicalMaterial {
  const base = new THREE.Color(colorHex);
  return new THREE.MeshPhysicalMaterial({
    color: base,
    bumpMap: textures.fleeceBump,
    bumpScale: 0.038,
    roughnessMap: textures.fleeceRoughness,
    roughness: 0.94,
    metalness: 0.0,
    sheen: 0.54,
    sheenRoughness: 0.88,
    sheenColor: base.clone().lerp(new THREE.Color(0xfffaf2), 0.18),
    emissive,
    emissiveIntensity,
  });
}

// Plumper, softer collectible-plush pear/bean silhouette
const BEAN_PROFILE: Array<[number, number]> = [
  [0.12, 0.0],
  [0.14, 0.28],
  [0.2, 0.48],
  [0.32, 0.61],
  [0.5, 0.69],
  [0.7, 0.72],
  [0.92, 0.71],
  [1.12, 0.68],
  [1.3, 0.64],
  [1.46, 0.57],
  [1.59, 0.47],
  [1.69, 0.34],
  [1.75, 0.19],
  [1.78, 0.0],
];

function getBeanRadiusAtY(y: number): number {
  if (y <= BEAN_PROFILE[0][0]) return BEAN_PROFILE[0][1];
  for (let i = 1; i < BEAN_PROFILE.length; i++) {
    const [y1, r1] = BEAN_PROFILE[i];
    if (y <= y1) {
      const [y0, r0] = BEAN_PROFILE[i - 1];
      const t = (y - y0) / (y1 - y0);
      return r0 + (r1 - r0) * t;
    }
  }
  return 0;
}

function makeSmoothBeanGeometry(): THREE.LatheGeometry {
  const pts = BEAN_PROFILE.map(([y, r]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 38);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a soft organic oval cream face cushion whose back smoothly hugs
 * the exact rounded bean body contour, eliminating clipping at every angle.
 */
function makeConformingFaceGeometry(): THREE.BufferGeometry {
  const cy = 1.16;
  const rx = 0.445;
  const ry = 0.345;
  const geo = new THREE.SphereGeometry(1, 32, 22, 0, Math.PI * 2, 0, Math.PI);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    const x = ux * rx;
    const y = cy + uy * ry;
    const bodyR = getBeanRadiusAtY(y);
    const bodyZ = Math.sqrt(Math.max(0.04, bodyR * bodyR - x * x));

    const radialSq = Math.min(1, ux * ux + uy * uy);
    if (uz >= 0) {
      const dome = Math.sqrt(Math.max(0, 1 - radialSq));
      const z = bodyZ - 0.01 + 0.056 * dome;
      pos.setXYZ(i, x, y, z);
    } else {
      pos.setXYZ(i, x * 0.96, y, bodyZ - 0.06);
    }
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted soft flame / teardrop wisp (replaces sharp ConeGeometry spikes!)
 * Creates a rounded billowing base that tapers gently into a curved tip.
 */
function makeCurvedFlameGeometry(
  height: number,
  radius: number,
  bendX = 0.14,
  bendZ = -0.06,
): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius * 0.68, height * 0.08),
    new THREE.Vector2(radius * 1.0, height * 0.24),
    new THREE.Vector2(radius * 0.92, height * 0.42),
    new THREE.Vector2(radius * 0.66, height * 0.64),
    new THREE.Vector2(radius * 0.34, height * 0.84),
    new THREE.Vector2(radius * 0.1, height * 0.96),
    new THREE.Vector2(0.0, height),
  ];
  const geo = new THREE.LatheGeometry(profile, 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const t = Math.max(0, Math.min(1, py / Math.max(0.01, height)));
    const curve = t * t;
    pos.setXYZ(i, px + bendX * curve, py, pz + bendZ * curve);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted bell-curve plush capelet / poncho that flows naturally over rounded shoulders.
 */
function makeSoftCapeletGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.58, 0.9),
    new THREE.Vector2(0.74, 0.83),
    new THREE.Vector2(0.83, 0.71),
    new THREE.Vector2(0.86, 0.56),
    new THREE.Vector2(0.87, 0.44),
    new THREE.Vector2(0.81, 0.4),
    new THREE.Vector2(0.75, 0.44),
    new THREE.Vector2(0.71, 0.68),
    new THREE.Vector2(0.56, 0.86),
  ];
  const geo = new THREE.LatheGeometry(pts, 34);
  geo.computeVertexNormals();
  return geo;
}

function clearGroupAndDispose(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    child.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.userData.ownedGeo) {
          mesh.geometry.dispose();
        }
        if (mesh.userData.ownedMat) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      }
    });
    group.remove(child);
  }
}

function markOwned<T extends THREE.Mesh>(mesh: T, ownedGeo = true, ownedMat = true): T {
  mesh.userData.ownedGeo = ownedGeo;
  mesh.userData.ownedMat = ownedMat;
  return mesh;
}

function addSmileMouth(
  group: THREE.Group,
  expression: ExpressionId,
  color = 0x261d24,
): void {
  const mat = new THREE.MeshBasicMaterial({ color });
  let curve: THREE.Curve<THREE.Vector3>;
  if (expression === 'happy') {
    curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.088, 0.014, 0),
      new THREE.Vector3(0, -0.044, 0.016),
      new THREE.Vector3(0.088, 0.014, 0),
    );
  } else if (expression === 'excited') {
    curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.115, 0.022, 0),
      new THREE.Vector3(0, -0.072, 0.022),
      new THREE.Vector3(0.115, 0.022, 0),
    );
  } else if (expression === 'surprised') {
    const ringGeo = new THREE.TorusGeometry(0.042, 0.013, 10, 18);
    const mesh = markOwned(new THREE.Mesh(ringGeo, mat));
    mesh.position.set(0, -0.01, 0.01);
    group.add(mesh);
    return;
  } else if (expression === 'sad') {
    curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.075, -0.025, 0),
      new THREE.Vector3(0, 0.022, 0.012),
      new THREE.Vector3(0.075, -0.025, 0),
    );
  } else if (expression === 'angry') {
    curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.075, -0.01, 0),
      new THREE.Vector3(0, 0.016, 0.01),
      new THREE.Vector3(0.075, -0.01, 0),
    );
  } else {
    curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.055, 0.004, 0),
      new THREE.Vector3(0, -0.018, 0.01),
      new THREE.Vector3(0.055, 0.004, 0),
    );
  }
  const geo = new THREE.TubeGeometry(curve, 16, 0.014, 8, false);
  const mesh = markOwned(new THREE.Mesh(geo, mat));
  group.add(mesh);
}

function buildEyesForExpression(
  eyesSlot: THREE.Group,
  eyeColor: string,
  expression: ExpressionId,
): void {
  clearGroupAndDispose(eyesSlot);
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(eyeColor),
    roughness: 0.06,
    metalness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const browMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(eyeColor) });

  const xPositions = [-0.2, 0.2];
  xPositions.forEach((ex, idx) => {
    const sign = idx === 0 ? -1 : 1;
    if (expression === 'sleepy') {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-0.065, 0.01, 0),
        new THREE.Vector3(0, -0.028, 0.01),
        new THREE.Vector3(0.065, 0.01, 0),
      );
      const lid = markOwned(
        new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0165, 8, false), eyeMat.clone()),
      );
      lid.position.set(ex, 0.01, 0.012);
      eyesSlot.add(lid);
    } else {
      const r = expression === 'surprised' ? 0.088 : expression === 'excited' ? 0.079 : 0.074;
      const eye = markOwned(new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), eyeMat.clone()));
      eye.scale.set(0.95, expression === 'excited' ? 1.12 : 1.06, 0.62);
      eye.position.set(ex, 0, 0);
      eyesSlot.add(eye);

      // Primary large glossy catchlight + tiny secondary sparkle dot
      const dot1 = markOwned(new THREE.Mesh(new THREE.SphereGeometry(r * 0.31, 10, 10), catchMat.clone()));
      dot1.position.set(ex + 0.023, r * 0.33, r * 0.56);
      const dot2 = markOwned(new THREE.Mesh(new THREE.SphereGeometry(r * 0.14, 8, 8), catchMat.clone()));
      dot2.position.set(ex - 0.022, -r * 0.22, r * 0.56);
      eyesSlot.add(dot1, dot2);

      if (expression === 'angry') {
        const brow = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.085, 6, 8), browMat.clone()));
        brow.position.set(ex, 0.105, 0.028);
        brow.rotation.z = Math.PI / 2 + sign * -0.34;
        eyesSlot.add(brow);
      } else if (expression === 'sad') {
        const brow = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.08, 6, 8), browMat.clone()));
        brow.position.set(ex, 0.108, 0.028);
        brow.rotation.z = Math.PI / 2 + sign * 0.32;
        eyesSlot.add(brow);
      }
    }
  });

  eyeMat.dispose();
  catchMat.dispose();
  browMat.dispose();
}

function buildElementEarsAndTail(
  earsSlot: THREE.Group,
  backSlot: THREE.Group,
  earStyle: SpritelingEarStyle,
  bodyColor: string,
  accentColor: string,
  textures: PlushTextureSet,
  flameParts: THREE.Object3D[],
): THREE.Group | undefined {
  clearGroupAndDispose(earsSlot);
  clearGroupAndDispose(backSlot);
  let tailGroup: THREE.Group | undefined;

  if (earStyle === 'flame') {
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0xff6b24,
      emissive: 0xff4500,
      emissiveIntensity: 0.58,
      roughness: 0.42,
    });
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0xffd666,
      emissive: 0xff9d00,
      emissiveIntensity: 0.72,
      roughness: 0.35,
    });

    // Sculpted soft curved flame ears (zero harsh cones!)
    [-0.36, 0.36].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const ear = new THREE.Group();
      ear.position.set(x, 1.56, -0.02);
      ear.rotation.z = -sign * 0.24;

      const mainWisp = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.62, 0.22, sign * 0.12, -0.06), outerMat.clone()),
      );
      const sideWisp = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.36, 0.14, sign * 0.14, -0.02), outerMat.clone()),
      );
      sideWisp.position.set(sign * 0.12, 0.04, 0.02);
      sideWisp.rotation.z = -sign * 0.36;

      const core = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.38, 0.13, sign * 0.07, -0.03), innerMat.clone()),
      );
      core.position.set(0, 0.04, 0.08);
      ear.add(mainWisp, sideWisp, core);
      earsSlot.add(ear);
      flameParts.push(ear);
    });

    // Soft fluffy plush tail with sculpted curling flame tip
    tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.5, -0.58);
    const plushBase = markOwned(
      new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), makePlushMaterial(bodyColor, textures)),
    );
    plushBase.scale.set(0.92, 0.88, 1.18);
    plushBase.position.set(0, 0.04, -0.08);

    const flameOuter = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.76, 0.28, 0.1, -0.2), outerMat.clone()),
    );
    flameOuter.position.set(0, 0.14, -0.22);
    flameOuter.rotation.x = -0.38;

    const flameSide = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.46, 0.18, -0.14, -0.12), outerMat.clone()),
    );
    flameSide.position.set(-0.08, 0.18, -0.2);
    flameSide.rotation.set(-0.34, 0, 0.35);

    const flameInner = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.5, 0.17, 0.06, -0.12), innerMat.clone()),
    );
    flameInner.position.set(0, 0.16, -0.14);
    flameInner.rotation.x = -0.36;

    tailGroup.add(plushBase, flameOuter, flameSide, flameInner);
    backSlot.add(tailGroup);
    flameParts.push(flameOuter, flameInner);

    outerMat.dispose();
    innerMat.dispose();
  } else if (earStyle === 'drop') {
    const earMat = makePlushMaterial(bodyColor, textures);
    [-0.4, 0.4].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const ear = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.4, 0.17, sign * 0.08, -0.04), earMat.clone()),
      );
      ear.position.set(x, 1.56, 0.0);
      ear.rotation.z = -sign * 0.48;
      earsSlot.add(ear);
    });
    tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.48, -0.62);
    const tail = markOwned(
      new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), makePlushMaterial('#4fa4f0', textures)),
    );
    tail.scale.set(0.88, 0.85, 1.38);
    tailGroup.add(tail);
    backSlot.add(tailGroup);
    earMat.dispose();
  } else if (earStyle === 'lightning') {
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0xffe054,
      emissive: 0xd99b00,
      emissiveIntensity: 0.35,
      roughness: 0.46,
    });
    [-0.36, 0.36].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const ear = new THREE.Group();
      ear.position.set(x, 1.56, -0.02);
      ear.rotation.z = -sign * 0.4;
      const e1 = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.54, 0.16, sign * 0.16, -0.02), boltMat.clone()),
      );
      ear.add(e1);
      earsSlot.add(ear);
    });
    tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.6, -0.66);
    const tail = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.54, 0.14, 0.18, -0.18), boltMat.clone()),
    );
    tail.rotation.set(-0.45, 0, 0.25);
    tailGroup.add(tail);
    backSlot.add(tailGroup);
    boltMat.dispose();
  } else if (earStyle === 'feather') {
    const mat = makePlushMaterial(bodyColor, textures);
    const leafMat = makePlushMaterial('#7fd48b', textures);
    [-0.4, 0.4].forEach((x, i) => {
      const e = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), mat.clone()));
      e.scale.set(0.95, 1.28, 0.7);
      e.position.set(x, 1.58, 0);
      e.rotation.z = i === 0 ? 0.38 : -0.38;
      earsSlot.add(e);
    });
    const plume = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.46, 0.14, 0.14, -0.06), leafMat.clone()),
    );
    plume.position.set(0.06, 1.72, -0.04);
    plume.rotation.z = -0.3;
    earsSlot.add(plume);
    mat.dispose();
    leafMat.dispose();
  } else if (earStyle === 'polar') {
    const mat = makePlushMaterial(bodyColor, textures);
    [-0.42, 0.42].forEach((x) => {
      const e = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), mat.clone()));
      e.scale.set(1, 0.96, 0.78);
      e.position.set(x, 1.6, -0.02);
      earsSlot.add(e);
    });
    tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.46, -0.64);
    const tail = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), mat.clone()));
    tailGroup.add(tail);
    backSlot.add(tailGroup);
    mat.dispose();
  } else if (earStyle === 'antler') {
    const twigMat = makePlushMaterial('#916641', textures);
    const blossomMat = new THREE.MeshStandardMaterial({ color: 0xffd75e, roughness: 0.55 });
    [-0.36, 0.36].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const g = new THREE.Group();
      g.position.set(x, 1.58, 0);
      g.rotation.z = -sign * 0.25;
      const main = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.32, 6, 8), twigMat.clone()));
      main.position.y = 0.18;
      const branch = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.18, 6, 8), twigMat.clone()));
      branch.position.set(sign * 0.1, 0.22, 0);
      branch.rotation.z = -sign * 0.78;
      const bud = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), blossomMat.clone()));
      bud.position.set(sign * 0.19, 0.32, 0);
      g.add(main, branch, bud);
      earsSlot.add(g);
    });
    twigMat.dispose();
    blossomMat.dispose();
  } else if (earStyle === 'umbra_horn') {
    const hornMat = makePlushMaterial(accentColor, textures, 0x6224b8, 0.24);
    [-0.38, 0.38].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const e = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.46, 0.17, sign * 0.1, -0.05), hornMat.clone()),
      );
      e.position.set(x, 1.56, -0.02);
      e.rotation.z = -sign * 0.28;
      earsSlot.add(e);
    });
    hornMat.dispose();
  } else {
    const mat = makePlushMaterial(bodyColor, textures);
    [-0.4, 0.4].forEach((x) => {
      const e = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), mat.clone()));
      e.position.set(x, 1.56, -0.02);
      earsSlot.add(e);
    });
    mat.dispose();
  }

  return tailGroup;
}

function buildCostume(
  costumeSlot: THREE.Group,
  costume: CharacterCustomization['costume'],
  costumeColor: string,
  textures: PlushTextureSet,
): void {
  clearGroupAndDispose(costumeSlot);
  if (costume === 'classic') return;

  const clothMat = makePlushMaterial(costumeColor, textures);
  const trimMat = makePlushMaterial('#f8f1e4', textures);
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf4c44e,
    roughness: 0.24,
    metalness: 0.85,
  });

  if (costume === 'fox_hoodie' || costume === 'winter_parka' || costume === 'frog_cape') {
    // Sculpted flowing plush bell-capelet (replaces rigid flat cylinder!)
    const cape = markOwned(new THREE.Mesh(makeSoftCapeletGeometry(), clothMat.clone()));
    cape.castShadow = true;
    cape.receiveShadow = true;
    costumeSlot.add(cape);

    // Soft puffy collar cowl
    const cowl = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.57, 0.135, 14, 30), clothMat.clone()));
    cowl.rotation.x = Math.PI / 2;
    cowl.position.set(0, 0.85, 0.04);
    costumeSlot.add(cowl);

    // Plush rounded hood rim framing the cream oval face
    const hoodRing = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.155, 14, 32), clothMat.clone()));
    hoodRing.position.set(0, 1.18, 0.2);
    hoodRing.scale.set(1.04, 0.96, 1.0);
    costumeSlot.add(hoodRing);

    if (costume === 'winter_parka') {
      const furTrim = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.092, 12, 28), trimMat.clone()));
      furTrim.position.set(0, 1.18, 0.29);
      furTrim.scale.set(1.03, 0.95, 0.88);
      costumeSlot.add(furTrim);
    }

    if (costume === 'fox_hoodie') {
      // Soft rounded plush fox hood ears with cream inner fuzz
      [-0.38, 0.38].forEach((x, i) => {
        const sign = i === 0 ? -1 : 1;
        const ear = markOwned(
          new THREE.Mesh(makeCurvedFlameGeometry(0.48, 0.22, sign * 0.06, -0.04), clothMat.clone()),
        );
        ear.position.set(x, 1.56, 0.08);
        ear.rotation.z = -sign * 0.26;
        const inner = markOwned(
          new THREE.Mesh(makeCurvedFlameGeometry(0.28, 0.12, sign * 0.03, -0.02), trimMat.clone()),
        );
        inner.position.set(x + sign * 0.02, 1.6, 0.18);
        inner.rotation.z = -sign * 0.26;
        costumeSlot.add(ear, inner);
      });
    } else if (costume === 'frog_cape') {
      [-0.32, 0.32].forEach((x) => {
        const bulge = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), clothMat.clone()));
        bulge.position.set(x, 1.67, 0.12);
        costumeSlot.add(bulge);
      });
    }

    // Detailed beveled gold clasp medallion
    const clasp = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.055, 18), goldMat.clone()));
    clasp.rotation.x = Math.PI / 2;
    clasp.position.set(0, 0.72, 0.83);
    const claspRim = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 20), goldMat.clone()));
    claspRim.position.set(0, 0.72, 0.85);
    costumeSlot.add(clasp, claspRim);
  } else if (costume === 'wizard_robe') {
    const mantle = markOwned(new THREE.Mesh(makeSoftCapeletGeometry(), clothMat.clone()));
    mantle.scale.set(1.06, 1.12, 1.06);
    mantle.position.y = -0.08;
    mantle.castShadow = true;
    costumeSlot.add(mantle);

    const brim = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.82, 0.07, 26), clothMat.clone()));
    brim.position.set(0, 1.65, -0.02);
    brim.rotation.x = -0.14;
    const cone = markOwned(new THREE.Mesh(makeCurvedFlameGeometry(0.84, 0.44, 0.16, -0.18), clothMat.clone()));
    cone.position.set(0, 1.65, -0.04);
    const band = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.052, 10, 24), goldMat.clone()));
    band.rotation.x = Math.PI / 2 - 0.14;
    band.position.set(0, 1.72, -0.03);
    costumeSlot.add(brim, cone, band);
  } else if (costume === 'knight_armor') {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xb4c2d4,
      roughness: 0.32,
      metalness: 0.72,
    });
    const helm = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.14, 14, 28), steelMat));
    helm.position.set(0, 1.18, 0.18);
    const chestPlate = markOwned(new THREE.Mesh(makeSoftCapeletGeometry(), steelMat.clone()));
    chestPlate.scale.set(0.98, 0.9, 0.98);
    chestPlate.position.y = 0.04;
    const cape = markOwned(new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.68, 0.12), clothMat.clone()));
    cape.position.set(0, 0.56, -0.64);
    cape.rotation.x = 0.25;
    costumeSlot.add(helm, chestPlate, cape);
  } else if (costume === 'pajamas') {
    const onesie = markOwned(new THREE.Mesh(makeSoftCapeletGeometry(), clothMat.clone()));
    onesie.scale.set(0.95, 0.92, 0.95);
    onesie.position.y = 0.0;
    const collar = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.095, 12, 26), trimMat.clone()));
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.85;
    costumeSlot.add(onesie, collar);
  }

  clothMat.dispose();
  trimMat.dispose();
  goldMat.dispose();
}

function buildHeadwear(
  headwearSlot: THREE.Group,
  headwear: CharacterCustomization['headwear'],
  accessoryColor: string,
  textures: PlushTextureSet,
): void {
  clearGroupAndDispose(headwearSlot);
  if (headwear === 'none') return;

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf6c44a,
    roughness: 0.24,
    metalness: 0.85,
  });

  if (headwear === 'crown') {
    const base = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.18, 16), goldMat.clone()));
    base.position.set(0, 1.84, 0.05);
    headwearSlot.add(base);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const tip = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), goldMat.clone()));
      tip.scale.set(0.85, 1.45, 0.85);
      tip.position.set(Math.cos(a) * 0.23, 1.97, 0.05 + Math.sin(a) * 0.23);
      headwearSlot.add(tip);
    }
  } else if (headwear === 'wizard_hat') {
    const hatMat = makePlushMaterial(accessoryColor, textures);
    const brim = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.72, 0.07, 24), hatMat.clone()));
    brim.position.set(0, 1.72, -0.02);
    const cone = markOwned(new THREE.Mesh(makeCurvedFlameGeometry(0.8, 0.42, 0.12, -0.15), hatMat.clone()));
    cone.position.set(0, 1.72, -0.05);
    headwearSlot.add(brim, cone);
    hatMat.dispose();
  } else if (headwear === 'leaf_sprout') {
    const leafMat = makePlushMaterial('#62c454', textures);
    const stem = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.18, 6, 8), leafMat.clone()));
    stem.position.set(0, 1.85, 0.02);
    const l1 = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), leafMat.clone()));
    l1.scale.set(1.28, 0.42, 0.72);
    l1.position.set(-0.16, 1.96, 0.02);
    l1.rotation.z = 0.4;
    const l2 = l1.clone();
    l2.position.x = 0.16;
    l2.rotation.z = -0.4;
    headwearSlot.add(stem, l1, l2);
    leafMat.dispose();
  } else if (headwear === 'star_halo') {
    const halo = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.048, 12, 30), goldMat.clone()));
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 2.12, 0);
    headwearSlot.add(halo);
  } else if (headwear === 'cat_ears') {
    const earMat = makePlushMaterial(accessoryColor, textures);
    const innerMat = makePlushMaterial('#ffb5c8', textures);
    [-0.36, 0.36].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const outer = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.4, 0.2, sign * 0.05, -0.02), earMat.clone()),
      );
      outer.position.set(x, 1.62, 0.06);
      outer.rotation.z = -sign * 0.26;
      const inner = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.24, 0.11, sign * 0.03, -0.01), innerMat.clone()),
      );
      inner.position.set(x, 1.64, 0.15);
      inner.rotation.z = -sign * 0.26;
      headwearSlot.add(outer, inner);
    });
    earMat.dispose();
    innerMat.dispose();
  } else if (headwear === 'winter_hood') {
    const puffMat = makePlushMaterial('#f7f9fc', textures);
    [-0.58, 0.58].forEach((x) => {
      const puff = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), puffMat.clone()));
      puff.position.set(x, 1.24, 0.12);
      headwearSlot.add(puff);
    });
    puffMat.dispose();
  }

  goldMat.dispose();
}

function buildAccessory(
  accessorySlot: THREE.Group,
  accessory: CharacterCustomization['accessory'],
  accessoryColor: string,
  textures: PlushTextureSet,
): void {
  clearGroupAndDispose(accessorySlot);
  if (accessory === 'none') return;

  const mainMat = makePlushMaterial(accessoryColor, textures);
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf6c44e,
    roughness: 0.24,
    metalness: 0.85,
  });

  if (accessory === 'scarf') {
    // Soft plush scarf with subtle front drape, hanging tail, and gold medallion
    const wrap = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.145, 14, 32), mainMat.clone()));
    wrap.rotation.x = Math.PI / 2;
    wrap.scale.set(1.04, 1.0, 0.88);
    wrap.position.set(0, 0.8, 0.04);
    wrap.castShadow = true;

    const tail = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.24, 8, 12), mainMat.clone()));
    tail.position.set(0.36, 0.62, 0.62);
    tail.rotation.set(0.2, 0, -0.32);
    tail.castShadow = true;

    const charm = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.055, 20), goldMat.clone()));
    charm.rotation.x = Math.PI / 2;
    charm.position.set(0, 0.72, 0.74);

    const charmRim = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 22), goldMat.clone()));
    charmRim.position.set(0, 0.72, 0.76);

    accessorySlot.add(wrap, tail, charm, charmRim);
  } else if (accessory === 'glasses') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3f, roughness: 0.32, metalness: 0.52 });
    [-0.2, 0.2].forEach((x) => {
      const rim = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.022, 10, 24), frameMat.clone()));
      rim.position.set(x, 1.16, 0.735);
      accessorySlot.add(rim);
    });
    const bridge = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.12, 6, 8), frameMat.clone()));
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 1.17, 0.755);
    accessorySlot.add(bridge);
    frameMat.dispose();
  } else if (accessory === 'headphones') {
    const band = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.71, 0.065, 12, 28, Math.PI), mainMat.clone()));
    band.position.set(0, 1.24, 0.02);
    [-0.71, 0.71].forEach((x) => {
      const cup = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), mainMat.clone()));
      cup.scale.set(0.68, 1.0, 1.0);
      cup.position.set(x, 1.22, 0.02);
      accessorySlot.add(cup);
    });
    accessorySlot.add(band);
  } else if (accessory === 'backpack') {
    const pack = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 14), mainMat.clone()));
    pack.scale.set(0.95, 1.02, 0.65);
    pack.position.set(0, 0.74, -0.7);
    pack.castShadow = true;
    const buckle = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 14), goldMat.clone()));
    buckle.rotation.x = Math.PI / 2;
    buckle.position.set(0, 0.74, -0.92);
    accessorySlot.add(pack, buckle);
  } else if (accessory === 'satchel') {
    const strap = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.042, 10, 26), mainMat.clone()));
    strap.rotation.y = Math.PI / 4;
    strap.rotation.x = 0.55;
    strap.position.set(0, 0.78, 0);
    const bag = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), mainMat.clone()));
    bag.scale.set(1.05, 0.9, 0.68);
    bag.position.set(0.62, 0.52, 0.25);
    accessorySlot.add(strap, bag);
  } else if (accessory === 'star_badge') {
    const badge = markOwned(new THREE.Mesh(new THREE.OctahedronGeometry(0.125, 0), goldMat.clone()));
    badge.scale.set(1, 1, 0.45);
    badge.position.set(-0.24, 0.68, 0.7);
    accessorySlot.add(badge);
  }

  mainMat.dispose();
  goldMat.dispose();
}

function buildEffects(
  effectsSlot: THREE.Group,
  effect: CharacterCustomization['effect'],
  elementColorHex: string,
): { auraRing?: THREE.Mesh; orbitStars?: THREE.Group } {
  clearGroupAndDispose(effectsSlot);
  if (effect === 'none') return {};

  const color = new THREE.Color(elementColorHex);

  if (effect === 'elemental_aura' || effect === 'walking_trail') {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = markOwned(new THREE.Mesh(new THREE.RingGeometry(0.84, 1.06, 36), mat));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    effectsSlot.add(ring);
    return { auraRing: ring };
  }

  if (effect === 'idle_sparkles' || effect === 'floating_particles' || effect === 'victory_confetti') {
    const stars = new THREE.Group();
    const count = effect === 'victory_confetti' ? 8 : 5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const starColor =
        effect === 'victory_confetti'
          ? [0x5cd66e, 0xffd15c, 0xff8ab8, 0x72c2ff][i % 4]
          : elementColorHex;
      const mat = new THREE.MeshBasicMaterial({ color: starColor });
      const star = markOwned(new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), mat));
      star.position.set(Math.cos(a) * 1.02, 0.92 + (i % 3) * 0.34, Math.sin(a) * 1.02);
      stars.add(star);
    }
    effectsSlot.add(stars);
    return { orbitStars: stars };
  }

  return {};
}

export function buildModularPlushRig(
  spritelingId: string,
  customization: CharacterCustomization,
  plushTextures: PlushTextureSet,
  shadowTexture: THREE.CanvasTexture,
): ModularPlushRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodySlot = new THREE.Group();
  const faceSlot = new THREE.Group();
  const eyesSlot = new THREE.Group();
  const mouthSlot = new THREE.Group();
  const cheeksSlot = new THREE.Group();
  const leftArmSlot = new THREE.Group();
  const rightArmSlot = new THREE.Group();
  const leftLegSlot = new THREE.Group();
  const rightLegSlot = new THREE.Group();
  const earsSlot = new THREE.Group();
  const headwearSlot = new THREE.Group();
  const costumeSlot = new THREE.Group();
  const accessorySlot = new THREE.Group();
  const backSlot = new THREE.Group();
  const effectsSlot = new THREE.Group();

  // Exact surface coordinates aligned to plump bean + conforming face cushion
  eyesSlot.position.set(0, 1.16, 0.692);
  mouthSlot.position.set(0, 1.055, 0.742);
  cheeksSlot.position.set(0, 1.07, 0.652);
  leftArmSlot.position.set(-0.62, 0.74, 0.04);
  rightArmSlot.position.set(0.62, 0.74, 0.04);
  leftLegSlot.position.set(-0.24, 0.21, 0.04);
  rightLegSlot.position.set(0.24, 0.21, 0.04);

  bodyGroup.add(
    bodySlot,
    faceSlot,
    eyesSlot,
    mouthSlot,
    cheeksSlot,
    leftArmSlot,
    rightArmSlot,
    leftLegSlot,
    rightLegSlot,
    earsSlot,
    headwearSlot,
    costumeSlot,
    accessorySlot,
    backSlot,
  );
  root.add(effectsSlot);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(0.88, 28), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  const flameParts: THREE.Object3D[] = [];
  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissiveColors: THREE.Color[] = [];
  const baseEmissiveIntensities: number[] = [];

  const rig: ModularPlushRig = {
    root,
    bodyGroup,
    bodySlot,
    faceSlot,
    eyesSlot,
    mouthSlot,
    cheeksSlot,
    leftArmSlot,
    rightArmSlot,
    leftLegSlot,
    rightLegSlot,
    earsSlot,
    headwearSlot,
    costumeSlot,
    accessorySlot,
    backSlot,
    effectsSlot,
    contactShadow,
    flashMaterials,
    baseEmissiveColors,
    baseEmissiveIntensities,
    flameParts,
    animState: makeDefaultAnimState(),
    currentExpression: customization.expression,
    triggerSwapPop: () => {
      rig.animState.popTimer = 0.28;
    },
    applyCustomization: (id: string, cfg: CharacterCustomization) => {
      const profile = getCharacterById(id);
      rig.currentExpression = cfg.expression;
      flameParts.length = 0;

      // 1. Plumper Organic Bean Body
      clearGroupAndDispose(bodySlot);
      const bodyMat = makePlushMaterial(cfg.bodyColor, plushTextures);
      const bodyMesh = markOwned(new THREE.Mesh(makeSmoothBeanGeometry(), bodyMat));
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodySlot.add(bodyMesh);

      // 2. Soft Conforming Cream Face Cushion
      clearGroupAndDispose(faceSlot);
      const faceMat = makePlushMaterial(cfg.faceColor, plushTextures);
      const faceMesh = markOwned(new THREE.Mesh(makeConformingFaceGeometry(), faceMat));
      faceSlot.add(faceMesh);

      // 3. Rosy Blush Cheeks
      clearGroupAndDispose(cheeksSlot);
      const cheekMat = new THREE.MeshBasicMaterial({
        map: plushTextures.cheekBlush,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      });
      [-0.295, 0.295].forEach((cx) => {
        const cheek = markOwned(new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.165), cheekMat.clone()));
        cheek.position.set(cx, 0, 0.012);
        cheek.rotation.y = cx < 0 ? -0.45 : 0.45;
        cheeksSlot.add(cheek);
      });
      cheekMat.dispose();

      // 4. Glossy Bead Eyes & Tiny Smile
      buildEyesForExpression(eyesSlot, cfg.eyeColor, cfg.expression);
      clearGroupAndDispose(mouthSlot);
      addSmileMouth(mouthSlot, cfg.expression, new THREE.Color(cfg.eyeColor).getHex());

      // 5. Short Stubby Rounded Plush Arms & Feet (tucked seamlessly into body)
      clearGroupAndDispose(leftArmSlot);
      clearGroupAndDispose(rightArmSlot);
      clearGroupAndDispose(leftLegSlot);
      clearGroupAndDispose(rightLegSlot);

      const armGeo = new THREE.CapsuleGeometry(0.145, 0.18, 10, 14);
      const lArm = markOwned(new THREE.Mesh(armGeo, bodyMat.clone()));
      lArm.position.set(-0.04, -0.08, 0.02);
      lArm.rotation.z = -0.46;
      lArm.castShadow = true;
      leftArmSlot.add(lArm);

      const rArm = markOwned(new THREE.Mesh(armGeo.clone(), bodyMat.clone()));
      rArm.position.set(0.04, -0.08, 0.02);
      rArm.rotation.z = 0.46;
      rArm.castShadow = true;
      rightArmSlot.add(rArm);

      const legGeo = new THREE.SphereGeometry(0.215, 16, 12);
      const lLeg = markOwned(new THREE.Mesh(legGeo, bodyMat.clone()));
      lLeg.scale.set(0.96, 0.88, 1.18);
      lLeg.position.set(0, -0.05, 0.05);
      lLeg.castShadow = true;
      leftLegSlot.add(lLeg);

      const rLeg = markOwned(new THREE.Mesh(legGeo.clone(), bodyMat.clone()));
      rLeg.scale.set(0.96, 0.88, 1.18);
      rLeg.position.set(0, -0.05, 0.05);
      rLeg.castShadow = true;
      rightLegSlot.add(rLeg);

      // 6. Signature Sculpted Elemental Ears & Fluffy Tail
      rig.tailGroup = buildElementEarsAndTail(
        earsSlot,
        backSlot,
        profile.earStyle,
        cfg.bodyColor,
        profile.elementColorHex,
        plushTextures,
        flameParts,
      );

      // 7. Costume, Headwear, Accessory & Special Effects
      buildCostume(costumeSlot, cfg.costume, cfg.costumeColor, plushTextures);
      buildHeadwear(headwearSlot, cfg.headwear, cfg.accessoryColor, plushTextures);
      const effectiveAccessory =
        cfg.accessory === 'scarf' &&
        (cfg.costume === 'fox_hoodie' ||
          cfg.costume === 'winter_parka' ||
          cfg.costume === 'frog_cape' ||
          cfg.costume === 'wizard_robe' ||
          cfg.costume === 'knight_armor')
          ? 'none'
          : cfg.accessory;
      buildAccessory(accessorySlot, effectiveAccessory, cfg.accessoryColor, plushTextures);
      const fx = buildEffects(effectsSlot, cfg.effect, profile.elementColorHex);
      rig.auraRing = fx.auraRing;
      rig.orbitStars = fx.orbitStars;

      // Refresh hurt-flash material list
      flashMaterials.length = 0;
      baseEmissiveColors.length = 0;
      baseEmissiveIntensities.length = 0;
      bodyGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          if (mat instanceof THREE.MeshStandardMaterial) {
            flashMaterials.push(mat);
            baseEmissiveColors.push(mat.emissive.clone());
            baseEmissiveIntensities.push(mat.emissiveIntensity);
          }
        }
      });
    },
    dispose: () => {
      [
        bodySlot,
        faceSlot,
        eyesSlot,
        mouthSlot,
        cheeksSlot,
        leftArmSlot,
        rightArmSlot,
        leftLegSlot,
        rightLegSlot,
        earsSlot,
        headwearSlot,
        costumeSlot,
        accessorySlot,
        backSlot,
        effectsSlot,
      ].forEach(clearGroupAndDispose);
      contactShadow.geometry.dispose();
      shadowMat.dispose();
    },
  };

  rig.applyCustomization(spritelingId, customization);
  return rig;
}

let sharedEnemyBlobGeo: THREE.SphereGeometry | null = null;
function getSharedEnemyBlobGeo(): THREE.SphereGeometry {
  if (!sharedEnemyBlobGeo) {
    sharedEnemyBlobGeo = new THREE.SphereGeometry(0.64, 20, 16);
  }
  return sharedEnemyBlobGeo;
}

export function buildPlushShadowlingRig(
  plushTextures: PlushTextureSet,
  shadowTexture: THREE.CanvasTexture,
  isBossScaled = false,
  archetype: EnemyArchetype = EnemyArchetype.MELEE,
): ModularPlushRig {
  const isBoss = archetype === EnemyArchetype.BOSS;
  const isElite = archetype === EnemyArchetype.ELITE;
  const isTank = archetype === EnemyArchetype.TANK;
  const isRanged = archetype === EnemyArchetype.RANGED;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyHex = isBoss
    ? '#422066'
    : isElite
      ? '#5b2478'
      : isTank
        ? '#3f5a6e'
        : isRanged
          ? '#7553b8'
          : isBossScaled
            ? '#6d35ad'
            : '#965de8';

  const bodyMat = makePlushMaterial(bodyHex, plushTextures);
  bodyMat.userData = { shared: false };
  const blobMesh = new THREE.Mesh(getSharedEnemyBlobGeo(), bodyMat);
  blobMesh.userData.ownedGeo = false; // shared across enemies for mobile perf
  blobMesh.userData.ownedMat = true;
  if (isTank) {
    blobMesh.scale.set(1.22, 0.96, 1.12);
    blobMesh.position.y = 0.56;
  } else if (isRanged) {
    blobMesh.scale.set(0.92, 1.06, 0.92);
    blobMesh.position.y = 0.62;
  } else if (isBoss) {
    blobMesh.scale.set(1.18, 1.08, 1.1);
    blobMesh.position.y = 0.66;
  } else {
    blobMesh.scale.set(1.08, 0.88, 1.0);
    blobMesh.position.y = 0.52;
  }
  blobMesh.castShadow = true;
  blobMesh.receiveShadow = true;
  bodyGroup.add(blobMesh);

  const eyesSlot = new THREE.Group();
  eyesSlot.position.set(0, isBoss ? 0.72 : isRanged ? 0.68 : 0.58, isTank ? 0.66 : isBoss ? 0.64 : 0.58);
  buildEyesForExpression(eyesSlot, isBoss || isElite ? '#ffdf6b' : '#1e132b', isBoss || isElite ? 'angry' : 'happy');
  bodyGroup.add(eyesSlot);

  const mouthSlot = new THREE.Group();
  mouthSlot.position.set(0, isBoss ? 0.56 : isRanged ? 0.56 : 0.48, isTank ? 0.68 : isBoss ? 0.66 : 0.6);
  addSmileMouth(mouthSlot, isBoss || isElite ? 'angry' : 'happy', isBoss ? 0xffc84a : 0x1e132b);
  bodyGroup.add(mouthSlot);

  const cheekMat = new THREE.MeshBasicMaterial({
    map: plushTextures.cheekBlush,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  [-0.29, 0.29].forEach((cx) => {
    const c = markOwned(new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.12), cheekMat.clone()));
    c.position.set(cx, isBoss ? 0.62 : isRanged ? 0.59 : 0.51, isTank ? 0.65 : isBoss ? 0.63 : 0.58);
    c.rotation.y = cx < 0 ? -0.3 : 0.3;
    bodyGroup.add(c);
  });
  cheekMat.dispose();

  const flameParts: THREE.Object3D[] = [];
  let orbitStars: THREE.Group | undefined;
  let auraRing: THREE.Mesh | undefined;

  if (isRanged) {
    // Cute pastel hood & floating star orb
    const hoodMat = makePlushMaterial('#4d3580', plushTextures);
    const hood = markOwned(new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.68, 12), hoodMat));
    hood.position.set(0, 1.38, -0.05);
    hood.rotation.x = -0.18;
    bodyGroup.add(hood);

    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x8be9ff,
      emissive: 0x3ec8ff,
      emissiveIntensity: 0.85,
      roughness: 0.18,
    });
    const orb = markOwned(new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), orbMat));
    orb.position.set(0.66, 0.92, 0.25);
    bodyGroup.add(orb);
    flameParts.push(orb);
  } else if (isTank) {
    // Soft plush shoulder cushions + leafy sprout on top
    const padMat = makePlushMaterial('#5da86b', plushTextures);
    [-0.64, 0.64].forEach((sx) => {
      const pad = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), padMat.clone()));
      pad.position.set(sx, 0.68, 0);
      pad.scale.set(0.85, 0.72, 1.05);
      bodyGroup.add(pad);
    });
    const cap = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), padMat.clone()));
    cap.scale.set(1.2, 0.42, 1.1);
    cap.position.set(0, 1.16, 0);
    bodyGroup.add(cap);
    padMat.dispose();
  } else if (isElite) {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5c244,
      roughness: 0.24,
      metalness: 0.85,
      emissive: 0x704a08,
      emissiveIntensity: 0.22,
    });
    const crown = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.18, 10), goldMat));
    crown.position.set(0, 1.14, 0);
    bodyGroup.add(crown);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    auraRing = markOwned(new THREE.Mesh(new THREE.RingGeometry(0.76, 0.92, 28), haloMat));
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.04;
    root.add(auraRing);
  } else if (isBoss) {
    // Plush Royal Ermine Collar
    const trimMat = makePlushMaterial('#f8f3eb', plushTextures);
    const collar = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.13, 12, 24), trimMat));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.36, 0.02);
    bodyGroup.add(collar);

    // Royal golden crown with glowing gem
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffca4a,
      roughness: 0.22,
      metalness: 0.88,
      emissive: 0x6b4505,
      emissiveIntensity: 0.3,
    });
    const baseBand = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.22, 16), goldMat));
    baseBand.position.set(0, 1.38, 0);
    bodyGroup.add(baseBand);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = markOwned(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 8), goldMat.clone()));
      spike.position.set(Math.cos(a) * 0.33, 1.62, Math.sin(a) * 0.33);
      bodyGroup.add(spike);
    }
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xff4c98,
      emissive: 0xff1e78,
      emissiveIntensity: 0.95,
      roughness: 0.14,
    });
    const gem = markOwned(new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), gemMat));
    gem.position.set(0, 1.44, 0.38);
    bodyGroup.add(gem);
    flameParts.push(gem);

    // Orbiting dusk star runes
    orbitStars = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const starMat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffc84a : 0xff62b0 });
      const star = markOwned(new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), starMat));
      star.position.set(Math.cos(a) * 1.45, 1.05 + (i % 2) * 0.42, Math.sin(a) * 1.45);
      orbitStars.add(star);
    }
    root.add(orbitStars);

    // Boss phase aura ring
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xff5ec0,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    auraRing = markOwned(new THREE.Mesh(new THREE.RingGeometry(1.15, 1.38, 36), auraMat));
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.04;
    root.add(auraRing);
  }

  const rigScale = isBoss ? 1.82 : isElite ? 1.24 : isTank ? 1.18 : 1.0;

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: isBoss ? 0.5 : 0.38,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(0.76, 24), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  contactShadow.scale.setScalar(rigScale);
  root.add(contactShadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: isBoss ? 0xff4c98 : isElite ? 0xffc857 : 0xc07dff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const telegraphRing = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.0, 32), ringMat);
  telegraphRing.rotation.x = -Math.PI / 2;
  telegraphRing.position.y = 0.045;
  telegraphRing.visible = false;
  root.add(telegraphRing);

  const emptyGroup = () => new THREE.Group();
  const flashMaterials: THREE.MeshStandardMaterial[] = [bodyMat];
  const baseEmissiveColors = [bodyMat.emissive.clone()];
  const baseEmissiveIntensities = [bodyMat.emissiveIntensity];

  return {
    root,
    bodyGroup,
    bodySlot: bodyGroup,
    faceSlot: emptyGroup(),
    eyesSlot,
    mouthSlot,
    cheeksSlot: emptyGroup(),
    leftArmSlot: emptyGroup(),
    rightArmSlot: emptyGroup(),
    leftLegSlot: emptyGroup(),
    rightLegSlot: emptyGroup(),
    earsSlot: emptyGroup(),
    headwearSlot: emptyGroup(),
    costumeSlot: emptyGroup(),
    accessorySlot: emptyGroup(),
    backSlot: emptyGroup(),
    effectsSlot: emptyGroup(),
    contactShadow,
    telegraphRing,
    auraRing,
    orbitStars,
    flashMaterials,
    baseEmissiveColors,
    baseEmissiveIntensities,
    flameParts,
    animState: makeDefaultAnimState(),
    currentExpression: isBoss || isElite ? 'angry' : 'happy',
    triggerSwapPop: () => {},
    applyCustomization: () => {},
    dispose: () => {
      bodyGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.userData.ownedGeo) m.geometry.dispose();
          if (m.userData.ownedMat) {
            const arr = Array.isArray(m.material) ? m.material : [m.material];
            arr.forEach((mat) => mat.dispose());
          }
        }
      });
      if (orbitStars) clearGroupAndDispose(orbitStars);
      if (auraRing) {
        auraRing.geometry.dispose();
        (auraRing.material as THREE.Material).dispose();
      }
      contactShadow.geometry.dispose();
      shadowMat.dispose();
      telegraphRing.geometry.dispose();
      ringMat.dispose();
    },
  };
}

/**
 * Smoothly blended showcase animation updater for all 10 plush animations,
 * complete with natural blinking, ear sway, tail wag, and elastic outfit-swap pop.
 */
export function animatePlushShowcase(
  rig: ModularPlushRig,
  anim: PlushAnimationState,
  time: number,
  dt = 0.016,
): void {
  const s = rig.animState;
  let posY = 0;
  let posZ = 0;
  let rotX = 0;
  let rotZ = 0;
  let scaleX = 1;
  let scaleY = 1;
  let scaleZ = 1;
  let lArmX = 0;
  let rArmX = 0;
  let lArmZ = 0;
  let rArmZ = 0;
  let lLegX = 0;
  let rLegX = 0;
  let earTilt = Math.sin(time * 2.1) * 0.04;
  let tailWag = Math.sin(time * 3.4) * 0.14;

  // Soft flame flicker & orbital charm motion
  rig.flameParts.forEach((fp, i) => {
    const f = 0.94 + Math.sin(time * 7.5 + i * 2.1) * 0.07;
    fp.scale.set(1, f, 1);
  });
  if (rig.orbitStars) rig.orbitStars.rotation.y = time * 1.1;
  if (rig.auraRing) rig.auraRing.scale.setScalar(0.96 + Math.sin(time * 3.0) * 0.055);

  switch (anim) {
    case 'idle': {
      const breath = Math.sin(time * 2.4);
      const sway = Math.sin(time * 1.35);
      scaleX = 1 + breath * 0.028;
      scaleY = 1 - breath * 0.024;
      scaleZ = 1 + breath * 0.028;
      rotZ = sway * 0.032;
      lArmZ = breath * 0.07;
      rArmZ = -breath * 0.07;
      break;
    }
    case 'bounce': {
      const raw = Math.sin(time * 5.0);
      const hop = Math.abs(raw);
      posY = hop * 0.28;
      scaleX = 1.09 - hop * 0.13;
      scaleY = 0.89 + hop * 0.18;
      scaleZ = 1.09 - hop * 0.13;
      lArmZ = -hop * 0.28;
      rArmZ = hop * 0.28;
      tailWag = Math.sin(time * 7.0) * 0.24;
      break;
    }
    case 'walk': {
      const w = time * 6.0;
      posY = Math.abs(Math.sin(w)) * 0.12;
      rotZ = Math.sin(w) * 0.095;
      lLegX = Math.sin(w) * 0.48;
      rLegX = -Math.sin(w) * 0.48;
      lArmX = -Math.sin(w) * 0.34;
      rArmX = Math.sin(w) * 0.34;
      tailWag = Math.sin(w) * 0.22;
      break;
    }
    case 'run': {
      const r = time * 10.6;
      posY = Math.abs(Math.sin(r)) * 0.22;
      rotX = 0.2;
      rotZ = Math.sin(r) * 0.07;
      lLegX = Math.sin(r) * 0.72;
      rLegX = -Math.sin(r) * 0.72;
      lArmX = -Math.sin(r) * 0.65;
      rArmX = Math.sin(r) * 0.65;
      tailWag = Math.sin(r) * 0.34;
      earTilt = -0.14;
      break;
    }
    case 'jump': {
      const cyc = (time * 1.25) % 1;
      if (cyc < 0.18) {
        // Soft anticipation crouch
        const p = cyc / 0.18;
        scaleY = 1 - p * 0.18;
        scaleX = 1 + p * 0.12;
        scaleZ = 1 + p * 0.12;
      } else if (cyc < 0.82) {
        const air = (cyc - 0.18) / 0.64;
        posY = Math.sin(air * Math.PI) * 0.92;
        const stretch = Math.sin(air * Math.PI) * 0.12;
        scaleY = 1 + stretch;
        scaleX = 1 - stretch * 0.5;
        scaleZ = 1 - stretch * 0.5;
        lArmZ = -0.78;
        rArmZ = 0.78;
      } else {
        // Soft landing squish
        const land = 1 - (cyc - 0.82) / 0.18;
        scaleY = 1 - land * 0.15;
        scaleX = 1 + land * 0.1;
        scaleZ = 1 + land * 0.1;
      }
      break;
    }
    case 'attack': {
      const cyc = (time * 1.75) % 1;
      if (cyc < 0.36) {
        const p = cyc / 0.36;
        rotX = -0.22 * p;
        scaleX = 1 + p * 0.1;
        scaleY = 1 - p * 0.08;
        scaleZ = 1 + p * 0.1;
      } else if (cyc < 0.58) {
        rotX = 0.3;
        posZ = 0.2;
        lArmX = -1.05;
        rArmX = -1.05;
      }
      break;
    }
    case 'hurt': {
      rotX = -0.18;
      rotZ = Math.sin(time * 16) * 0.1;
      scaleX = 1.12;
      scaleY = 0.88;
      scaleZ = 1.12;
      break;
    }
    case 'sleep': {
      const br = Math.sin(time * 1.6);
      posY = -0.05;
      rotX = 0.14;
      scaleX = 1.06 + br * 0.03;
      scaleY = 0.9 - br * 0.03;
      scaleZ = 1.06 + br * 0.03;
      tailWag = Math.sin(time * 1.0) * 0.05;
      break;
    }
    case 'dance': {
      const beat = time * 6.2;
      posY = Math.abs(Math.sin(beat)) * 0.18;
      rotZ = Math.sin(beat * 0.5) * 0.2;
      lArmZ = -0.58 + Math.sin(beat) * 0.48;
      rArmZ = 0.58 - Math.sin(beat) * 0.48;
      tailWag = Math.sin(beat) * 0.3;
      break;
    }
    case 'victory': {
      const hop = Math.abs(Math.sin(time * 5.6));
      posY = hop * 0.36;
      scaleX = 1.06 - hop * 0.09;
      scaleY = 0.94 + hop * 0.13;
      scaleZ = 1.06 - hop * 0.09;
      lArmZ = -0.92 + Math.sin(time * 11) * 0.2;
      rArmZ = 0.92 - Math.sin(time * 11) * 0.2;
      tailWag = Math.sin(time * 9) * 0.35;
      break;
    }
  }

  // Smooth exponential cross-fade between animation states
  const k = 1 - Math.exp(-10.5 * Math.min(0.05, Math.max(0.008, dt)));
  s.posY += (posY - s.posY) * k;
  s.posZ += (posZ - s.posZ) * k;
  s.rotX += (rotX - s.rotX) * k;
  s.rotZ += (rotZ - s.rotZ) * k;
  s.scaleX += (scaleX - s.scaleX) * k;
  s.scaleY += (scaleY - s.scaleY) * k;
  s.scaleZ += (scaleZ - s.scaleZ) * k;
  s.lArmX += (lArmX - s.lArmX) * k;
  s.rArmX += (rArmX - s.rArmX) * k;
  s.lArmZ += (lArmZ - s.lArmZ) * k;
  s.rArmZ += (rArmZ - s.rArmZ) * k;
  s.lLegX += (lLegX - s.lLegX) * k;
  s.rLegX += (rLegX - s.rLegX) * k;
  s.earTilt += (earTilt - s.earTilt) * k;
  s.tailWag += (tailWag - s.tailWag) * k;

  // Elastic outfit-swap pop spring!
  let popMulX = 1;
  let popMulY = 1;
  if (s.popTimer > 0) {
    s.popTimer = Math.max(0, s.popTimer - dt);
    const p = s.popTimer / 0.28;
    const bounce = Math.sin(p * Math.PI * 2.2) * p * 0.14;
    popMulX = 1 - bounce * 0.7;
    popMulY = 1 + bounce;
  }

  const b = rig.bodyGroup;
  b.position.set(0, s.posY, s.posZ);
  b.rotation.set(s.rotX, b.rotation.y, s.rotZ);
  b.scale.set(s.scaleX * popMulX, s.scaleY * popMulY, s.scaleZ * popMulX);

  rig.leftArmSlot.rotation.set(s.lArmX, 0, s.lArmZ);
  rig.rightArmSlot.rotation.set(s.rArmX, 0, s.rArmZ);
  rig.leftLegSlot.rotation.set(s.lLegX, 0, 0);
  rig.rightLegSlot.rotation.set(s.rLegX, 0, 0);
  rig.earsSlot.rotation.x = s.earTilt;
  if (rig.tailGroup) {
    rig.tailGroup.rotation.y = s.tailWag;
  }

  // Natural gentle eye blink (~every 3.4s, skipped when sleepy)
  if (rig.currentExpression !== 'sleepy') {
    const blinkCycle = time % 3.4;
    let blinkScaleY = 1;
    if (blinkCycle > 3.22) {
      const t = (blinkCycle - 3.22) / 0.18;
      blinkScaleY = Math.max(0.12, Math.abs(Math.cos(t * Math.PI)));
    }
    rig.eyesSlot.scale.set(1, blinkScaleY, 1);
  } else {
    rig.eyesSlot.scale.set(1, 1, 1);
  }
}

const WHITE_COLOR = new THREE.Color(0xffffff);
const BURN_COLOR = new THREE.Color(0xff6b21);
const SLOW_COLOR = new THREE.Color(0x66ccff);
const CAST_GLOW_COLOR = new THREE.Color(0xff8424);

export function updatePlushCombatRig(
  rig: ModularPlushRig,
  unit: UnitSnapshot,
  time: number,
  deathDuration: number,
): void {
  rig.root.position.set(unit.x, 0, unit.z);
  rig.bodyGroup.rotation.y = unit.rotationY;

  const baseScale = unit.isBoss
    ? 1.82
    : unit.archetype === EnemyArchetype.ELITE
      ? 1.24
      : unit.archetype === EnemyArchetype.TANK
        ? 1.18
        : unit.isBossScaled
          ? 1.28
          : 1.0;

  if (unit.state === UnitState.SPAWNING) {
    const t = Math.min(1, 1 - unit.stateTimer / (unit.isBoss ? 0.8 : 0.4));
    const pop = 0.2 + t * 0.8 + Math.sin(t * Math.PI) * 0.18;
    rig.bodyGroup.scale.setScalar(baseScale * pop);
    rig.contactShadow.scale.setScalar(baseScale * t);
  } else if (unit.state === UnitState.DYING) {
    const t = Math.min(1, unit.deathTimer / Math.max(0.05, deathDuration));
    rig.bodyGroup.rotation.x = t * (Math.PI * 0.45);
    rig.bodyGroup.position.y = Math.sin(t * Math.PI) * 0.32;
    const shrink = Math.max(0.01, 1 - t * 0.85);
    rig.bodyGroup.scale.set(baseScale * (1 + t * 0.16), baseScale * shrink, baseScale * (1 + t * 0.16));
    rig.contactShadow.scale.setScalar(baseScale * (1 - t));
    if (rig.telegraphRing) rig.telegraphRing.visible = false;
    return;
  } else if (unit.state === UnitState.DEAD) {
    rig.root.visible = false;
    return;
  } else {
    rig.root.visible = true;
    rig.bodyGroup.rotation.x = 0;
    rig.bodyGroup.scale.setScalar(baseScale);
    rig.contactShadow.scale.setScalar(baseScale);
  }

  const isFlashing = unit.hurtFlashTimer > 0;
  const isBurning = unit.burnTimer > 0;
  const isSlowed = unit.slowTimer > 0;
  const isCasting = Boolean(unit.isCastingSkill);
  const castP = unit.skillProgress ?? 0;
  for (let i = 0; i < rig.flashMaterials.length; i++) {
    const mat = rig.flashMaterials[i];
    if (isFlashing) {
      mat.emissive.copy(WHITE_COLOR);
      mat.emissiveIntensity = 0.95;
    } else if (isCasting) {
      mat.emissive.copy(CAST_GLOW_COLOR);
      mat.emissiveIntensity = 0.16 + castP * 0.34 + Math.sin(time * 26) * 0.08;
    } else if (isBurning) {
      mat.emissive.copy(BURN_COLOR);
      mat.emissiveIntensity = 0.28 + Math.sin(time * 12) * 0.12;
    } else if (isSlowed) {
      mat.emissive.copy(SLOW_COLOR);
      mat.emissiveIntensity = 0.26;
    } else {
      mat.emissive.copy(rig.baseEmissiveColors[i]);
      mat.emissiveIntensity = rig.baseEmissiveIntensities[i];
    }
  }

  rig.flameParts.forEach((fp, i) => {
    fp.scale.set(1, 0.94 + Math.sin(time * 8 + i * 2) * 0.08, 1);
  });
  if (rig.orbitStars) rig.orbitStars.rotation.y = time * (unit.isBoss ? 1.0 + unit.bossPhase * 0.35 : 1.1);
  if (rig.auraRing) rig.auraRing.scale.setScalar(0.96 + Math.sin(time * 3.0) * 0.06);
  if (rig.tailGroup) rig.tailGroup.rotation.y = Math.sin(time * 5.2) * 0.22;

  if (isCasting) {
    // Badass power-up crouch → heroic upward leap right before detonation!
    if (castP < 0.72) {
      const c = castP / 0.72;
      const tremor = Math.sin(time * 48) * 0.045 * c;
      rig.bodyGroup.position.x = tremor;
      rig.bodyGroup.position.y = c * 0.14;
      rig.bodyGroup.rotation.x = -0.26 * c;
      rig.bodyGroup.scale.set(
        baseScale * (1 + c * 0.22),
        baseScale * (1 - c * 0.16),
        baseScale * (1 + c * 0.22),
      );
      rig.leftArmSlot.rotation.set(-2.25 * c, 0, -0.4 * c);
      rig.rightArmSlot.rotation.set(-2.25 * c, 0, 0.4 * c);
    } else {
      const launch = (castP - 0.72) / 0.28;
      rig.bodyGroup.position.x = 0;
      rig.bodyGroup.position.y = 0.14 + Math.sin(launch * Math.PI * 0.5) * 1.15;
      rig.bodyGroup.rotation.x = -0.15 + launch * 0.42;
      rig.bodyGroup.scale.set(
        baseScale * (0.86),
        baseScale * (1.28),
        baseScale * (0.88),
      );
      rig.leftArmSlot.rotation.set(-2.4, 0, -0.55);
      rig.rightArmSlot.rotation.set(-2.4, 0, 0.55);
    }
  } else if (unit.state === UnitState.MOVING) {
    rig.bodyGroup.position.x = 0;
    const stride = unit.walkDistance * 5.8;
    const hop = Math.abs(Math.sin(stride));
    rig.bodyGroup.position.y = hop * 0.16;
    rig.bodyGroup.rotation.x = 0.12;
    rig.leftLegSlot.rotation.x = Math.sin(stride) * 0.55;
    rig.rightLegSlot.rotation.x = -Math.sin(stride) * 0.55;
    rig.leftArmSlot.rotation.x = -Math.sin(stride) * 0.4;
    rig.rightArmSlot.rotation.x = Math.sin(stride) * 0.4;
  } else if (unit.state === UnitState.WINDUP) {
    rig.bodyGroup.position.x = 0;
    const p = unit.windupProgress;
    rig.bodyGroup.position.y = p * 0.14;
    rig.bodyGroup.rotation.x = -0.26 * p;
    rig.bodyGroup.scale.set(
      baseScale * (1 + p * 0.18),
      baseScale * (1 - p * 0.13),
      baseScale * (1 + p * 0.18),
    );
    rig.leftArmSlot.rotation.x = -1.45 * p;
    rig.rightArmSlot.rotation.x = -1.45 * p;
  } else if (unit.state === UnitState.ATTACKING || unit.state === UnitState.RECOVERY) {
    rig.bodyGroup.position.x = 0;
    const isStrike = unit.state === UnitState.ATTACKING;
    rig.bodyGroup.rotation.x = isStrike ? 0.34 : 0.06;
    rig.bodyGroup.scale.set(
      baseScale * (isStrike ? 0.86 : 1.0),
      baseScale * (isStrike ? 1.18 : 1.0),
      baseScale * (isStrike ? 1.12 : 1.0),
    );
  } else if (unit.state === UnitState.HURT) {
    rig.bodyGroup.position.x = 0;
    rig.bodyGroup.scale.set(baseScale * 1.22, baseScale * 0.78, baseScale * 1.22);
  } else {
    rig.bodyGroup.position.x = 0;
    const breathe = Math.sin(time * 2.6 + unit.x * 0.4);
    rig.bodyGroup.position.y = Math.abs(breathe) * 0.04;
    rig.bodyGroup.scale.set(
      baseScale * (1 + breathe * 0.025),
      baseScale * (1 - breathe * 0.02),
      baseScale * (1 + breathe * 0.025),
    );
  }

  if (rig.telegraphRing) {
    const ringMat = rig.telegraphRing.material as THREE.MeshBasicMaterial;
    if (unit.slamTelegraphTimer > 0 && unit.slamRadius > 0) {
      rig.telegraphRing.visible = true;
      ringMat.color.setHex(0xff3878);
      ringMat.opacity = 0.48 + Math.sin(time * 18) * 0.22;
      rig.telegraphRing.scale.setScalar(unit.slamRadius);
    } else if (unit.state === UnitState.WINDUP) {
      rig.telegraphRing.visible = true;
      ringMat.color.setHex(unit.isBoss ? 0xff5eb4 : 0xc07dff);
      const p = unit.windupProgress;
      ringMat.opacity = 0.25 + p * 0.55;
      rig.telegraphRing.scale.setScalar((unit.isBoss ? 2.1 : unit.isBossScaled ? 1.65 : 1.32) * (0.7 + p * 0.45));
    } else {
      rig.telegraphRing.visible = false;
      ringMat.opacity = 0;
    }
  }
}
