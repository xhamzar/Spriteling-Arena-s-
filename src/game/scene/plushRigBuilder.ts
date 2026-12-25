import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getCharacterById, type SpritelingEarStyle } from '../data/characters';
import type {
  CharacterCustomization,
  ExpressionId,
  PlushAnimationState,
} from '../data/customization';
import { EnemyArchetype, UnitState, type UnitSnapshot } from '../types';
import {
  addPoseDelta,
  clamp01,
  hashUnitId,
  DEFAULT_MOTION_GEOM,
  lerpPose,
  neutralPose,
  samplePlayerFightPose,
  sampleSpecial,
  sampleStudioMotion,
  wrapAngle,
  type FightFrame,
  type MotionGeom,
  type MotionPose,
  type SpecialFrame,
} from './plushMotion';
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
  /** Studio motion clock + cross-fade from the previous pose. */
  showcaseAnim: PlushAnimationState | null;
  showcaseStart: number;
  transFrom: MotionPose | null;
  transT: number;
  lastPose: MotionPose;
  /** Damped headwear/accessory lag spring (radians, capped ~10deg). */
  lagX: number;
  lagZ: number;
  lagVX: number;
  lagVZ: number;
  prevPitch: number;
  prevYawTotal: number;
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
  /** Enemy rigs only: archetype + named animated parts + slot anchors. */
  enemyArchetype?: EnemyArchetype;
  enemyParts?: Record<string, THREE.Object3D>;
  slotAnchors?: {
    armX: number; armY: number; armZ: number;
    legX: number; legY: number; legZ: number;
  };
  /** Pivot + clearance radius for rolls/flips, incl. costume/headwear. */
  motionGeom: MotionGeom;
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
    showcaseAnim: null,
    showcaseStart: 0,
    transFrom: null,
    transT: 1,
    lastPose: neutralPose(),
    lagX: 0,
    lagZ: 0,
    lagVX: 0,
    lagVZ: 0,
    prevPitch: 0,
    prevYawTotal: 0,
  };
}

const _geomCorner = new THREE.Vector3();
const _geomMatrix = new THREE.Matrix4();
const _geomInv = new THREE.Matrix4();

/**
 * Measure the rig in body-local space: pivot near the body centre plus the
 * farthest surface distance in the pitch plane, costume/headwear/accessory
 * included. Rolls and flips lift by this radius so nothing clips the floor
 * and the whole outfit rotates as one group.
 */
function computeMotionGeom(bodyGroup: THREE.Group): MotionGeom {
  const savedPos = bodyGroup.position.clone();
  const savedQuat = bodyGroup.quaternion.clone();
  const savedScale = bodyGroup.scale.clone();
  bodyGroup.position.set(0, 0, 0);
  bodyGroup.quaternion.identity();
  bodyGroup.scale.set(1, 1, 1);
  bodyGroup.updateMatrixWorld(true);
  _geomInv.copy(bodyGroup.matrixWorld).invert();

  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const corners: Array<[number, number]> = [];
  const walk = (obj: THREE.Object3D): void => {
    if (!obj.visible) return; // e.g. ears hidden under a hood
    obj.children.forEach(walk);
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    if (!bb) return;
    _geomMatrix.multiplyMatrices(_geomInv, mesh.matrixWorld);
    for (const cx of [bb.min.x, bb.max.x]) {
      for (const cy of [bb.min.y, bb.max.y]) {
        for (const cz of [bb.min.z, bb.max.z]) {
          _geomCorner.set(cx, cy, cz).applyMatrix4(_geomMatrix);
          minY = Math.min(minY, _geomCorner.y);
          maxY = Math.max(maxY, _geomCorner.y);
          minZ = Math.min(minZ, _geomCorner.z);
          maxZ = Math.max(maxZ, _geomCorner.z);
          corners.push([_geomCorner.y, _geomCorner.z]);
        }
      }
    }
  };
  walk(bodyGroup);

  bodyGroup.position.copy(savedPos);
  bodyGroup.quaternion.copy(savedQuat);
  bodyGroup.scale.copy(savedScale);
  bodyGroup.updateMatrixWorld(true);

  if (!Number.isFinite(minY) || corners.length === 0) return { ...DEFAULT_MOTION_GEOM };
  const centerY = Math.min(1.0, Math.max(0.45, (minY + maxY) / 2));
  let radiusYZ = 0.55;
  for (const [y, z] of corners) {
    radiusYZ = Math.max(radiusYZ, Math.hypot(y - centerY, z));
  }
  return {
    centerY,
    radiusYZ,
    height: maxY - minY,
    // Per-direction extents so roll lift follows the pitch (a wizard
    // hat only needs its full clearance while the tip faces down).
    topExtent: Math.max(0.3, maxY - centerY),
    bottomExtent: Math.max(0.3, centerY - minY),
    frontExtent: Math.max(0.3, maxZ),
    backExtent: Math.max(0.3, -minZ),
  };
}

/**
 * Re-pivot a slot whose children were built in body coordinates, so lag
 * rotation swings around the head/torso instead of the floor origin.
 * World placement is unchanged. `lift` is the builder's intended extra
 * height and must be passed explicitly: reading it back from
 * slot.position.y breaks on rebuild, where the slot still carries the
 * previous pivot height and every accessory would jump up by pivotY
 * (v29 fix: glasses floated over the head, satchel strap became a
 * giant ring after the first customization change).
 */
function pivotizeSlot(slot: THREE.Group, pivotY: number, lift = 0): void {
  const inner = new THREE.Group();
  inner.position.y = lift - pivotY;
  while (slot.children.length > 0) inner.add(slot.children[0]);
  slot.add(inner);
  slot.position.set(0, pivotY, 0);
  slot.rotation.set(0, 0, 0);
  slot.scale.set(1, 1, 1);
}

const _qYaw = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qTilt = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _pivotWorld = new THREE.Vector3();

/**
 * Apply a motion pose around the body-centre pivot. Costume, headwear and
 * accessory live inside bodyGroup, so they roll/flip as one group and can
 * never detach; the contact shadow stays at the logical root position.
 * `lift`/`fwd`/`side` are local rig units, scaled by baseScale here.
 */
function applyBodyPose(
  rig: ModularPlushRig,
  yaw: number,
  poseIn: MotionPose,
  baseScale: number,
  dt: number,
): void {
  const s = rig.animState;
  const geom = rig.motionGeom;
  const yawTotal = yaw + poseIn.yaw;

  _qYaw.setFromAxisAngle(_axisY, yawTotal);
  _qPitch.setFromAxisAngle(_axisX, poseIn.pitch);
  _qTilt.setFromAxisAngle(_axisZ, poseIn.tilt);
  const b = rig.bodyGroup;
  b.quaternion.copy(_qYaw).multiply(_qPitch).multiply(_qTilt);
  b.scale.set(
    baseScale * poseIn.scaleX,
    baseScale * poseIn.scaleY,
    baseScale * poseIn.scaleZ,
  );

  // Place the pivot centre, then back out the group origin.
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  const offX = (poseIn.side * cosYaw + poseIn.fwd * sinYaw) * baseScale;
  const offZ = (-poseIn.side * sinYaw + poseIn.fwd * cosYaw) * baseScale;
  _pivotWorld.set(0, geom.centerY * baseScale * poseIn.scaleY, 0).applyQuaternion(b.quaternion);
  b.position.set(
    offX - _pivotWorld.x,
    // Squash keeps the bottom planted; lift raises the squashed centre.
    (geom.centerY * poseIn.scaleY + poseIn.lift) * baseScale - _pivotWorld.y,
    offZ - _pivotWorld.z,
  );

  const anchors = rig.slotAnchors ?? {
    armX: 0.67, armY: 0.74, armZ: 0.07, legX: 0.26, legY: 0.21, legZ: 0.1,
  };
  rig.leftArmSlot.rotation.set(poseIn.lArmX, 0, poseIn.lArmZ);
  rig.rightArmSlot.rotation.set(poseIn.rArmX, 0, poseIn.rArmZ);
  rig.leftArmSlot.position.set(-anchors.armX - poseIn.armOut, anchors.armY + poseIn.lArmLift, anchors.armZ);
  rig.rightArmSlot.position.set(anchors.armX + poseIn.armOut, anchors.armY + poseIn.rArmLift, anchors.armZ);
  rig.leftLegSlot.rotation.set(poseIn.lLegX, 0, poseIn.lLegZ);
  rig.rightLegSlot.rotation.set(poseIn.rLegX, 0, poseIn.rLegZ);
  rig.leftLegSlot.position.set(-anchors.legX, anchors.legY + poseIn.legLift, anchors.legZ + poseIn.legFwd);
  rig.rightLegSlot.position.set(anchors.legX, anchors.legY + poseIn.legLift, anchors.legZ + poseIn.legFwd);
  rig.earsSlot.rotation.x = poseIn.earTilt + s.lagX * 0.4;
  if (rig.tailGroup) rig.tailGroup.rotation.y = poseIn.tailWag;
  rig.mouthSlot.scale.set(
    1 + poseIn.mouthOpen * 0.7,
    1 + poseIn.mouthOpen * 2.2,
    1,
  );

  // Damped headwear/accessory lag: trails pitch/yaw velocity, capped at
  // ~10 degrees, springing back to exact rest so nothing stays askew.
  // Rolls/flips set lagLock: the spring stiffens, its cap shrinks to
  // ~1 degree and the target pins to zero, so a tall wizard hat stays
  // tight on its pivot through the turn instead of swinging loose.
  if (dt > 0.0001) {
    const pitchVel = wrapAngle(poseIn.pitch - s.prevPitch) / dt;
    const yawVel = wrapAngle(yawTotal - s.prevYawTotal) / dt;
    const lock = Math.min(1, Math.max(0, poseIn.lagLock));
    const cap = 0.18 * (1 - 0.88 * lock);
    const targetX = Math.max(-cap, Math.min(cap, -pitchVel * 0.028)) * (1 - lock);
    const targetZ = Math.max(-cap, Math.min(cap, yawVel * 0.02)) * (1 - lock);
    const stiffness = 110 + 280 * lock;
    const damping = 15 + 20 * lock;
    s.lagVX += ((targetX - s.lagX) * stiffness - s.lagVX * damping) * dt;
    s.lagVZ += ((targetZ - s.lagZ) * stiffness - s.lagVZ * damping) * dt;
    s.lagX = Math.max(-cap, Math.min(cap, s.lagX + s.lagVX * dt));
    s.lagZ = Math.max(-cap, Math.min(cap, s.lagZ + s.lagVZ * dt));
  }
  s.prevPitch = poseIn.pitch;
  s.prevYawTotal = yawTotal;
  rig.headwearSlot.rotation.set(s.lagX, 0, s.lagZ);
  rig.headwearSlot.scale.setScalar(1 + poseIn.accessoryFlare * 0.5);
  rig.accessorySlot.rotation.set(s.lagX * 0.6, 0, s.lagZ * 0.6);
  rig.accessorySlot.scale.setScalar(1 + poseIn.accessoryFlare);
  s.lastPose = { ...poseIn };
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
  const rx = 0.46;
  const ry = 0.4;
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
 * Garment fit, shared by every costume shell. The shell is a bean,
 * not a barrel: shoulders tuck in under the hood/helm, the belly
 * swells gently, then the profile curves back in to a rounded hem
 * that follows the plush body narrowing toward the feet. `flare`
 * only fattens the mid-belly (it fades out at both edges, so it can
 * never straighten the wall or widen the hem), `neckDip` drops the
 * front neckline below the face while the sides/back rise into the
 * hood, and `hemCurve` lifts the hem at the sides so the front and
 * back hems arc like a U instead of ending in a flat cut.
 */
interface GarmentFit {
  topY: number;
  hemY: number;
  flare?: number;
  offset?: number;
  neckDip?: number;
  hemCurve?: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function garmentOuterRadius(y: number, fit: GarmentFit): number {
  const bodyR = getBeanRadiusAtY(y);
  const t = Math.max(0, Math.min(1, (fit.topY - y) / Math.max(0.01, fit.topY - fit.hemY)));
  // Belly swell only: zero at the neckline and at the hem.
  const belly = Math.pow(Math.sin(Math.PI * t), 1.15) * (fit.flare ?? 0);
  // Rounded hem roll + shoulder tuck, so neither edge is a hard cut.
  const hemRound = smoothstep(0.8, 1, t) * 0.034;
  const shoulderTuck = (1 - smoothstep(0, 0.2, t)) * 0.02;
  return Math.max(bodyR + 0.018, bodyR + (fit.offset ?? 0.05) + belly - hemRound - shoulderTuck);
}

/** Neckline height at angle theta (0 = front): dipped in front, rising into the hood at the sides/back. */
function garmentTopYAt(theta: number, fit: GarmentFit): number {
  const front = Math.pow((Math.cos(theta) + 1) / 2, 1.6);
  return fit.topY - (fit.neckDip ?? 0.14) * front;
}

/** Hem height at angle theta: lowest at front/back centre, arcing up at the sides. */
function garmentHemYAt(theta: number, fit: GarmentFit): number {
  return fit.hemY + (fit.hemCurve ?? 0.07) * Math.pow(Math.abs(Math.sin(theta)), 1.5);
}

/**
 * Closed plush garment shell hugging the bean body, with visible
 * thickness at the neckline and hem like the costume icons, while
 * its inner wall stays just inside the body surface (no gap, no
 * z-fight). Rows run outer neckline -> hem, then inner hem ->
 * neckline, so the rim faces close both edges. phiStart/phiLength
 * allow split-colour halves (pajamas); theta 0 faces +Z (front),
 * increasing toward +X, matching the old lathe convention.
 */
function makeGarmentGeometry(
  fit: GarmentFit,
  phiStart = 0,
  phiLength = Math.PI * 2,
): THREE.BufferGeometry {
  const fullCircle = phiLength >= Math.PI * 2 - 0.001;
  const segments = fullCircle ? 48 : 26;
  const cols = fullCircle ? segments : segments + 1;
  // Denser rows near the edges so the shoulder and hem roll read round.
  const profileV = [0, 0.07, 0.16, 0.3, 0.46, 0.62, 0.76, 0.87, 0.94, 0.98, 1];
  const rows: Array<{ v: number; inner: boolean }> = [
    ...profileV.map((v) => ({ v, inner: false })),
    ...[...profileV].reverse().map((v) => ({ v, inner: true })),
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  rows.forEach(({ v, inner }, row) => {
    for (let col = 0; col < cols; col++) {
      const theta = phiStart + (col / segments) * phiLength;
      const yTop = garmentTopYAt(theta, fit);
      const yHem = garmentHemYAt(theta, fit);
      const y = yTop + (yHem - yTop) * v;
      const r = Math.max(0.05, garmentOuterRadius(y, fit) - (inner ? 0.07 : 0));
      positions.push(Math.sin(theta) * r, y, Math.cos(theta) * r);
      uvs.push(col / segments, row / (rows.length - 1));
    }
  });

  const indices: number[] = [];
  for (let row = 0; row < rows.length - 1; row++) {
    for (let col = 0; col < segments; col++) {
      const nextCol = fullCircle ? (col + 1) % cols : col + 1;
      const a = row * cols + col;
      const b = row * cols + nextCol;
      const c = (row + 1) * cols + col;
      const d = (row + 1) * cols + nextCol;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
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
      new THREE.Vector3(-0.07, 0.012, 0),
      new THREE.Vector3(0, -0.036, 0.014),
      new THREE.Vector3(0.07, 0.012, 0),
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
      const r = expression === 'surprised' ? 0.078 : expression === 'excited' ? 0.07 : 0.064;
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

/**
 * Signature elemental ears / tufts / tails, matched to the reference
 * strip (public/assets/aistudio/Arena_Spriteling__Kustomisasi_Ignis):
 * Ignis big twin flames + flame tail, Aqualis droplet fin on top,
 * Terron smooth hood (sprout is its default headwear), Voltix zigzag
 * lightning ears, Zephyra twin green leaves, Glacius ice-crystal tuft,
 * Naturia brown antlers, Umbra small dark horns.
 */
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
      emissiveIntensity: 0.5,
      roughness: 0.42,
    });
    const midMat = new THREE.MeshStandardMaterial({
      color: 0xff9420,
      emissive: 0xff6a00,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0xffd666,
      emissive: 0xff9d00,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });

    // Big billowing twin flame ears with a visible yellow core in front.
    [-0.36, 0.36].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const ear = new THREE.Group();
      ear.position.set(x, 1.46, -0.04);
      ear.rotation.z = -sign * 0.18;

      const mainWisp = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.94, 0.3, sign * 0.17, -0.08), outerMat.clone()),
      );
      const sideWisp = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.58, 0.2, sign * 0.19, -0.04), midMat.clone()),
      );
      sideWisp.position.set(sign * 0.15, 0.02, 0.03);
      sideWisp.rotation.z = -sign * 0.42;

      const core = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.62, 0.185, sign * 0.1, -0.03), innerMat.clone()),
      );
      core.position.set(0, 0.05, 0.17);
      ear.add(mainWisp, sideWisp, core);
      earsSlot.add(ear);
      flameParts.push(ear);
    });

    // Fluffy cream tail base with a big sculpted flame tip behind.
    tailGroup = new THREE.Group();
    tailGroup.position.set(-0.16, 0.46, -0.56);
    const plushBase = markOwned(
      new THREE.Mesh(new THREE.SphereGeometry(0.29, 16, 14), makePlushMaterial(bodyColor, textures)),
    );
    plushBase.scale.set(0.95, 0.88, 1.2);
    plushBase.position.set(0, 0.02, -0.1);

    const flameOuter = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.92, 0.33, 0.08, -0.24), outerMat.clone()),
    );
    flameOuter.position.set(0, 0.1, -0.26);
    flameOuter.rotation.x = -0.42;

    const flameSide = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.56, 0.21, -0.16, -0.14), midMat.clone()),
    );
    flameSide.position.set(-0.1, 0.16, -0.24);
    flameSide.rotation.set(-0.38, 0, 0.38);

    const flameInner = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.6, 0.2, 0.05, -0.14), innerMat.clone()),
    );
    flameInner.position.set(0, 0.14, -0.12);
    flameInner.rotation.x = -0.4;

    tailGroup.add(plushBase, flameOuter, flameSide, flameInner);
    backSlot.add(tailGroup);
    flameParts.push(flameOuter, flameInner);

    outerMat.dispose();
    midMat.dispose();
    innerMat.dispose();
  } else if (earStyle === 'drop') {
    // Single droplet fin sprouting from the top of the hood, plus two
    // small flattened side fins (reference strip, not cat ears).
    const dropMat = makePlushMaterial('#7fc4f5', textures);
    const finMat = makePlushMaterial(bodyColor, textures);
    const drop = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.58, 0.21, 0.11, -0.04), dropMat.clone()),
    );
    drop.position.set(0, 1.68, -0.02);
    drop.rotation.z = -0.16;
    const dropCore = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.38, 0.13, 0.07, -0.02), makePlushMaterial('#cdeaff', textures)),
    );
    dropCore.position.set(0.01, 1.72, 0.1);
    dropCore.rotation.z = -0.16;
    earsSlot.add(drop, dropCore);
    [-1, 1].forEach((sign) => {
      const fin = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.3, 0.13, sign * 0.09, -0.03), finMat.clone()),
      );
      fin.position.set(sign * 0.52, 1.34, -0.04);
      fin.rotation.z = -sign * 0.85;
      fin.scale.set(1, 1, 0.45);
      earsSlot.add(fin);
    });
    tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.46, -0.62);
    const tail = markOwned(
      new THREE.Mesh(makeCurvedFlameGeometry(0.5, 0.2, 0.06, -0.2), dropMat.clone()),
    );
    tail.rotation.x = -0.5;
    tail.scale.set(1, 1, 0.55);
    tailGroup.add(tail);
    backSlot.add(tailGroup);
    dropMat.dispose();
    finMat.dispose();
  } else if (earStyle === 'leaf_tuft') {
    // Smooth stone hood, no ears: Terron's sprout is its default
    // headwear, so it stays readable over hooded costumes too.
    tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.42, -0.62);
    const tail = markOwned(
      new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), makePlushMaterial(bodyColor, textures)),
    );
    tail.scale.set(1, 0.85, 1.1);
    tailGroup.add(tail);
    backSlot.add(tailGroup);
  } else if (earStyle === 'lightning') {
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0xffd83e,
      emissive: 0xd99b00,
      emissiveIntensity: 0.32,
      roughness: 0.46,
    });
    const boltCoreMat = new THREE.MeshStandardMaterial({
      color: 0xfff3a0,
      emissive: 0xf5b301,
      emissiveIntensity: 0.4,
      roughness: 0.4,
    });
    // Zigzag lightning-bolt ears, tips kicked outward.
    [-0.38, 0.38].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const ear = new THREE.Group();
      ear.position.set(x, 1.46, -0.02);
      ear.rotation.z = -sign * 0.3;
      ear.scale.x = sign;
      const bolt = markOwned(new THREE.Mesh(makeBoltGeometry(0.82, 0.38), boltMat.clone()));
      const core = markOwned(new THREE.Mesh(makeBoltGeometry(0.6, 0.25), boltCoreMat.clone()));
      core.position.set(0.015, 0.05, 0.055);
      ear.add(bolt, core);
      earsSlot.add(ear);
    });
    tailGroup = new THREE.Group();
    tailGroup.position.set(0.1, 0.52, -0.64);
    const tail = markOwned(new THREE.Mesh(makeBoltGeometry(0.56, 0.26), boltMat.clone()));
    tail.rotation.set(-0.55, 0, 0.5);
    tailGroup.add(tail);
    backSlot.add(tailGroup);
    boltMat.dispose();
    boltCoreMat.dispose();
  } else if (earStyle === 'feather') {
    // Twin green leaves sprouting from the top of the cream hood.
    const leafMat = makePlushMaterial('#4da843', textures);
    const leafLightMat = makePlushMaterial('#6fc45e', textures);
    [-1, 1].forEach((sign) => {
      const leaf = markOwned(
        new THREE.Mesh(makeLeafGeometry(0.74, 0.27, 0.05), (sign < 0 ? leafMat : leafLightMat).clone()),
      );
      leaf.position.set(sign * 0.16, 1.92, -0.02);
      leaf.rotation.set(-0.18, sign * 0.25, -sign * 0.62);
      earsSlot.add(leaf);
    });
    const bud = markOwned(
      new THREE.Mesh(makeLeafGeometry(0.52, 0.19, 0.045), leafLightMat.clone()),
    );
    bud.position.set(0, 1.96, -0.08);
    bud.rotation.set(-0.3, 0, 0.08);
    earsSlot.add(bud);
    leafMat.dispose();
    leafLightMat.dispose();
  } else if (earStyle === 'polar') {
    // Small ice-crystal tuft on top of the hood, no bear ears.
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0x9fd8f7,
      emissive: 0x3d8fd1,
      emissiveIntensity: 0.22,
      roughness: 0.32,
    });
    const snowMat = makePlushMaterial('#f4f9ff', textures);
    const tuft = new THREE.Group();
    tuft.position.set(0, 1.7, -0.02);
    const main = markOwned(new THREE.Mesh(makeCurvedFlameGeometry(0.54, 0.19, 0.06, -0.03), iceMat.clone()));
    const left = markOwned(new THREE.Mesh(makeCurvedFlameGeometry(0.38, 0.14, -0.07, -0.02), iceMat.clone()));
    left.position.set(-0.13, -0.02, 0);
    left.rotation.z = 0.42;
    const right = markOwned(new THREE.Mesh(makeCurvedFlameGeometry(0.4, 0.14, 0.07, -0.02), snowMat.clone()));
    right.position.set(0.13, -0.02, 0.02);
    right.rotation.z = -0.42;
    tuft.add(main, left, right);
    earsSlot.add(tuft);
    tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.44, -0.64);
    const tail = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), snowMat.clone()));
    tailGroup.add(tail);
    backSlot.add(tailGroup);
    iceMat.dispose();
    snowMat.dispose();
  } else if (earStyle === 'antler') {
    const twigMat = makePlushMaterial('#8a5f3a', textures);
    [-0.34, 0.34].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const g = new THREE.Group();
      g.position.set(x, 1.6, -0.02);
      g.rotation.z = -sign * 0.3;
      const main = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.34, 6, 10), twigMat.clone()));
      main.position.y = 0.2;
      const branchLow = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.2, 6, 8), twigMat.clone()));
      branchLow.position.set(sign * 0.11, 0.2, 0);
      branchLow.rotation.z = -sign * 0.85;
      const branchHigh = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.17, 6, 8), twigMat.clone()));
      branchHigh.position.set(sign * 0.09, 0.38, 0);
      branchHigh.rotation.z = -sign * 0.7;
      g.add(main, branchLow, branchHigh);
      earsSlot.add(g);
    });
    twigMat.dispose();
  } else if (earStyle === 'umbra_horn') {
    // Small dark-purple horns, close to the hood colour.
    const hornMat = makePlushMaterial('#6b45a8', textures, 0x3d1a70, 0.18);
    [-0.34, 0.34].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const e = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.47, 0.16, sign * 0.07, -0.04), hornMat.clone()),
      );
      e.position.set(x, 1.62, -0.02);
      e.rotation.z = -sign * 0.3;
      earsSlot.add(e);
    });
    hornMat.dispose();
  }

  return tailGroup;
}

type CostumeMat = THREE.Material;

function addPart(
  group: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: CostumeMat,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Mesh {
  const mesh = markOwned(new THREE.Mesh(geo, mat));
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

/** Front surface z of a fitted garment at (x, y), for trims and motifs. */
function garmentFrontZ(x: number, y: number, fit: GarmentFit): number {
  const r = garmentOuterRadius(y, fit);
  return Math.sqrt(Math.max(0.04, r * r - x * x));
}

/**
 * Soft rolled trim following the garment's own curved neckline or
 * hem (fur trim, gorget, capelet edge). Replaces flat torus collars,
 * whose horizontal band made hood and body read as two stacked pots.
 */
function addGarmentEdgeTube(
  group: THREE.Group,
  fit: GarmentFit,
  edge: 'neck' | 'hem',
  mat: CostumeMat,
  tubeRadius: number,
): void {
  const points: THREE.Vector3[] = [];
  const steps = 36;
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const y = edge === 'neck' ? garmentTopYAt(theta, fit) : garmentHemYAt(theta, fit) + 0.012;
    const r = garmentOuterRadius(y, fit) + 0.004;
    points.push(new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r));
  }
  const curve = new THREE.CatmullRomCurve3(points, true);
  addPart(group, new THREE.TubeGeometry(curve, 72, tubeRadius, 10, true), mat, 0, 0, 0);
}

/** Quilt/seam line wrapped on the shell at profile fraction v (0 neck, 1 hem). */
function addGarmentSeamTube(
  group: THREE.Group,
  fit: GarmentFit,
  v: number,
  mat: CostumeMat,
  tubeRadius: number,
): void {
  const points: THREE.Vector3[] = [];
  const steps = 36;
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const y = garmentTopYAt(theta, fit) + (garmentHemYAt(theta, fit) - garmentTopYAt(theta, fit)) * v;
    const r = garmentOuterRadius(y, fit) + 0.002;
    points.push(new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r));
  }
  const curve = new THREE.CatmullRomCurve3(points, true);
  addPart(group, new THREE.TubeGeometry(curve, 72, tubeRadius, 8, true), mat, 0, 0, 0);
}

/** Flat motif (star / moon / leaf) laid on the garment front, hugging its curve. */
function addFrontDecal(
  group: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: CostumeMat,
  x: number,
  y: number,
  fit: GarmentFit,
  rz = 0,
  scale = 1,
): void {
  const r = garmentOuterRadius(y, fit);
  const z = garmentFrontZ(x, y, fit) + 0.008;
  addPart(group, geo, mat, x, y, z, 0, Math.asin(Math.max(-0.9, Math.min(0.9, x / r))), rz, scale, scale, 1);
}

function makeStarGeometry(radius = 0.09, depth = 0.03): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? radius : radius * 0.46;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function makeMoonGeometry(radius = 0.09, depth = 0.03): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(radius * 0.48, radius * 0.22, radius * 0.78, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function makeLeafGeometry(length = 0.52, width = 0.2, depth = 0.035): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -length / 2);
  shape.quadraticCurveTo(width, -length * 0.08, 0, length / 2);
  shape.quadraticCurveTo(-width, -length * 0.08, 0, -length / 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 14 });
  geo.translate(0, 0, -depth / 2);
  // Curve the panel backward at its edges and tips so it drapes on
  // the round shell instead of hanging like a flat board.
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const bend = Math.pow(x / Math.max(0.01, width), 2) * 0.035 + Math.pow(y / Math.max(0.01, length / 2), 2) * 0.025;
    pos.setZ(i, pos.getZ(i) - bend);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Zigzag lightning bolt, base at origin, tip up (Voltix ears/tail). */
function makeBoltGeometry(height = 0.62, width = 0.3, depth = 0.09): THREE.ExtrudeGeometry {
  const w = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(w * 0.55, height);
  shape.lineTo(-w, height * 0.42);
  shape.lineTo(-w * 0.12, height * 0.42);
  shape.lineTo(-w * 0.62, 0);
  shape.lineTo(w, height * 0.58);
  shape.lineTo(w * 0.1, height * 0.58);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** Small plump heart motif (Aqualis belly), centred at origin. */
function makeHeartGeometry(size = 0.16, depth = 0.035): THREE.ExtrudeGeometry {
  const s = size;
  const shape = new THREE.Shape();
  shape.moveTo(0, -s * 0.85);
  shape.bezierCurveTo(-s * 1.25, -s * 0.05, -s * 0.95, s * 0.95, -s * 0.42, s * 0.95);
  shape.bezierCurveTo(-s * 0.14, s * 0.95, 0, s * 0.72, 0, s * 0.5);
  shape.bezierCurveTo(0, s * 0.72, s * 0.14, s * 0.95, s * 0.42, s * 0.95);
  shape.bezierCurveTo(s * 0.95, s * 0.95, s * 1.25, -s * 0.05, 0, -s * 0.85);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** Flat white snowflake motif for Glacius' scarf front. */
function addSnowflake(group: THREE.Group, mat: CostumeMat, x: number, y: number, z: number): void {
  for (let i = 0; i < 3; i++) {
    addPart(group, new THREE.CapsuleGeometry(0.02, 0.17, 4, 6), mat, x, y, z, 0, 0, (i * Math.PI) / 3, 1, 1, 0.5);
  }
  addPart(group, new THREE.SphereGeometry(0.038, 10, 8), mat, x, y, z + 0.005, 0, 0, 0, 1, 1, 0.5);
}

/**
 * Hood = back/top cap + thick rim ring framing the cream face, as in
 * the icons. The cap hugs the bean head (outer x ±0.76 vs body ±0.68
 * at face height) and the rim's inner edge clears the face cushion
 * (rx 0.46) by a small even margin on both sides.
 */
function addHood(group: THREE.Group, mat: CostumeMat, slim = false): void {
  // Cap sits low and back so its sides dive into the garment's raised
  // shoulders: hood and body share one silhouette, no stacked seam.
  addPart(group, new THREE.SphereGeometry(slim ? 0.76 : 0.79, 26, 20), mat, 0, 1.24, -0.18, 0, 0, 0, 0.99, 0.97, 0.8);
  addPart(
    group,
    new THREE.TorusGeometry(slim ? 0.57 : 0.6, slim ? 0.115 : 0.155, 14, 34),
    mat,
    0,
    1.2,
    slim ? 0.32 : 0.26,
    0,
    0,
    0,
    1,
    1.05,
    1,
  );
}

/** Dashed stitching around the hood rim (visible in every hooded icon). */
function addHoodStitches(group: THREE.Group, mat: CostumeMat): void {
  const dashGeo = new THREE.BoxGeometry(0.06, 0.018, 0.02);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    addPart(
      group,
      dashGeo.clone(),
      mat,
      Math.cos(a) * 0.6,
      1.2 + Math.sin(a) * 0.63,
      0.408,
      0,
      0,
      a + Math.PI / 2,
    );
  }
}

/** Limb slots sleeves/cuffs attach to, so they follow walk/attack arms. */
interface LimbSlots {
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
}

/**
 * Sleeves live in the arm slots (shoulder at ±0.67, 0.74), angled
 * along the arm capsule (26 degrees out from the body), so they
 * follow walk/run/attack/cast swings. The sleeve covers the upper
 * arm only and stops at a cuff on the side of the body; the plush
 * paw itself pokes out past the cuff, instead of fake paws stuck
 * on the belly. `mat`/`cuffMat` may be a [left, right] pair
 * (pajama split).
 */
function addSleeves(
  limbs: LimbSlots,
  mat: CostumeMat | [CostumeMat, CostumeMat],
  cuffMat?: CostumeMat | [CostumeMat, CostumeMat],
  short = false,
): void {
  const pick = (m: CostumeMat | [CostumeMat, CostumeMat], i: number) =>
    Array.isArray(m) ? m[i] : m;
  // Unit direction from shoulder to paw tip, and paw tip distance.
  const dirX = Math.sin(0.46);
  const dirY = -Math.cos(0.46);
  [limbs.leftArm, limbs.rightArm].forEach((slot, i) => {
    const sign = i === 0 ? -1 : 1;
    const centreDist = short ? 0.04 : 0.075;
    addPart(
      slot,
      new THREE.CapsuleGeometry(short ? 0.18 : 0.175, short ? 0.0 : 0.03, 8, 14),
      pick(mat, i),
      sign * dirX * centreDist,
      dirY * centreDist,
      0.015,
      0,
      0,
      sign * 0.46,
    );
    if (cuffMat) {
      const cuffDist = short ? 0.2 : 0.235;
      addPart(
        slot,
        new THREE.TorusGeometry(0.148, 0.042, 10, 20),
        pick(cuffMat, i),
        sign * dirX * cuffDist,
        dirY * cuffDist,
        0.015,
        Math.PI / 2,
        0,
        sign * 0.46,
      );
    }
  });
}

function addGoldClasp(group: THREE.Group, goldMat: CostumeMat, x: number, y: number, z: number): void {
  addPart(group, new THREE.CylinderGeometry(0.105, 0.105, 0.055, 20), goldMat, x, y, z, Math.PI / 2);
  addPart(group, new THREE.TorusGeometry(0.105, 0.024, 8, 22), goldMat, x, y, z + 0.028);
  addPart(group, new THREE.SphereGeometry(0.04, 10, 10), goldMat, x, y, z + 0.045, 0, 0, 0, 1, 1, 0.6);
}

/**
 * Costumes rebuilt to match the Nano Banana costume icons
 * (public/assets/icons/costume_*.webp) as worn on the plush:
 * classic cream tunic + cowl + gold pendant, red fox hood capelet,
 * pink/blue star pajama onesie, purple wizard robe with gold trim
 * (hat stays separate headwear), steel knight helm + red cape,
 * green frog hood poncho, blue fur-trimmed winter parka.
 * 'base' adds no costume layer at all: plain body, face and elemental
 * ears/tail, with headwear/accessory/effect layered separately.
 * Every shell uses the body-hugging GarmentFit above; collars are
 * sized so their outer wall clears the body evenly all round, and
 * front trims sit on the garment surface (garmentFrontZ), tilted to
 * follow its slope instead of floating straight off the chest.
 */
function buildCostume(
  costumeSlot: THREE.Group,
  limbs: LimbSlots,
  costume: CharacterCustomization['costume'],
  costumeColor: string,
  textures: PlushTextureSet,
  bodyColor: string,
  spritelingId: string,
): void {
  clearGroupAndDispose(costumeSlot);
  if (costume === 'base') return;

  const mats: THREE.Material[] = [];
  const plush = (color: string) => {
    const m = makePlushMaterial(color, textures);
    mats.push(m);
    return m;
  };
  const clothMat = plush(costumeColor);
  const creamMat = plush('#f6ead2');
  const whiteMat = plush('#fbf7ee');
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2bc45, roughness: 0.26, metalness: 0.82 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2b2430, roughness: 0.55, metalness: 0.1 });
  mats.push(goldMat, darkMat);

  if (costume === 'classic') {
    // The character's own reference look: hood + body in its fur colour
    // (hood cap and rim framing the cream face), elemental scarf with
    // gold pendant where the reference wears one (Ignis, Terron,
    // Voltix, Glacius with a snowflake, Umbra's dark wrap), and a
    // belly patch for Aqualis (heart motif) and Naturia.
    const furMat = plush(bodyColor);
    const cowlMat = plush(costumeColor);
    const stitchMat = plush('#c9a87c');

    // Hood cap + rim around the face, same fur as the body.
    addHood(costumeSlot, furMat, true);
    // Body shell + short sleeves in fur colour, so the plush reads as
    // one hooded bean body instead of a cream dress on every character.
    const fit: GarmentFit = { topY: 1.0, hemY: 0.2, flare: 0.015, neckDip: 0.14, hemCurve: 0.06 };
    addPart(costumeSlot, makeGarmentGeometry(fit), furMat, 0, 0, 0);
    addSleeves(limbs, furMat, undefined, true);

    const wearsScarf = ['ignis', 'terron', 'voltix', 'glacius', 'umbra'].includes(spritelingId);
    if (wearsScarf) {
      // Rolled scarf: two soft rolls hugging the neckline curve,
      // sized to the shell so they read as a scarf, not a barrel hoop.
      addPart(costumeSlot, new THREE.TorusGeometry(0.665, 0.128, 14, 32), cowlMat, 0, 0.885, 0.01, Math.PI / 2);
      addPart(costumeSlot, new THREE.TorusGeometry(0.685, 0.102, 12, 32), cowlMat, 0, 0.775, 0.01, Math.PI / 2);
      if (spritelingId === 'glacius') {
        // White snowflake pinned on the scarf front, tail tucked left.
        addSnowflake(costumeSlot, whiteMat, 0.3, 0.72, garmentFrontZ(0.3, 0.72, fit) + 0.07);
        addPart(costumeSlot, new THREE.CapsuleGeometry(0.1, 0.24, 8, 12), cowlMat, -0.32, 0.56, garmentFrontZ(-0.32, 0.56, fit) - 0.02, 0.16, 0.35, -0.08, 1, 1, 0.55);
      } else if (spritelingId !== 'umbra') {
        // Hanging scarf tail flat on the chest, fringe + gold pendant
        // resting on the tail instead of floating off it.
        const tailZ = garmentFrontZ(0.3, 0.58, fit) - 0.015;
        addPart(costumeSlot, new THREE.CapsuleGeometry(0.11, 0.28, 8, 12), cowlMat, 0.3, 0.58, tailZ, 0.14, -0.35, 0.08, 1, 1, 0.55);
        for (let i = 0; i < 4; i++) {
          const fx = 0.23 + i * 0.05;
          addPart(costumeSlot, new THREE.BoxGeometry(0.028, 0.09, 0.02), stitchMat, fx, 0.37, garmentFrontZ(fx, 0.37, fit) + 0.01, 0, -0.35, 0);
        }
        addGoldClasp(costumeSlot, goldMat, 0.3, 0.66, tailZ + 0.055);
      }
    }

    if (spritelingId === 'aqualis' || spritelingId === 'naturia') {
      // Soft belly patch flush with the shell front, edges tucked in.
      const bellyMat = plush(spritelingId === 'aqualis' ? '#cdeaff' : '#faf2e1');
      addPart(costumeSlot, new THREE.SphereGeometry(0.42, 20, 16), bellyMat, 0, 0.47, 0.5, 0.1, 0, 0, 0.8, 0.95, 0.62);
      if (spritelingId === 'aqualis') {
        addPart(costumeSlot, makeHeartGeometry(0.15), plush('#8fd0f7'), 0, 0.5, 0.765);
      }
    }

    if (spritelingId === 'terron') {
      // Faint stone patches lying on the shell surface.
      const patchMat = plush('#96795a');
      addPart(costumeSlot, new THREE.SphereGeometry(0.16, 12, 10), patchMat, -0.44, 0.44, garmentFrontZ(-0.44, 0.44, fit) - 0.03, 0, -0.55, 0.3, 1, 0.75, 0.35);
      addPart(costumeSlot, new THREE.SphereGeometry(0.12, 12, 10), patchMat, 0.48, 0.62, garmentFrontZ(0.48, 0.62, fit) - 0.025, 0, 0.6, -0.2, 1, 0.8, 0.35);
    }
  } else if (costume === 'fox_hoodie') {
    // Red fox hood (pointed ears, cream inner, paw motif) + capelet
    // with gold clasp and cream paw tips at the hem.
    const stitchMat = plush('#8f1f1a');
    addHood(costumeSlot, clothMat);
    addHoodStitches(costumeSlot, stitchMat);
    [-1, 1].forEach((sign) => {
      const ear = addPart(
        costumeSlot,
        makeCurvedFlameGeometry(0.56, 0.23, sign * 0.05, -0.03),
        clothMat,
        sign * 0.4,
        1.7,
        0.02,
        0,
        0,
        -sign * 0.22,
        1,
        1,
        0.62,
      );
      ear.castShadow = true;
      addPart(
        costumeSlot,
        makeCurvedFlameGeometry(0.34, 0.13, sign * 0.03, -0.02),
        creamMat,
        sign * 0.42,
        1.74,
        0.13,
        0,
        0,
        -sign * 0.22,
        1,
        1,
        0.5,
      );
    });
    // Cream paw motif sitting on the hood rim itself, not floating
    // in front of the forehead.
    addPart(costumeSlot, new THREE.SphereGeometry(0.075, 12, 10), creamMat, 0, 1.8, 0.43, 0, 0, 0, 1.25, 0.85, 0.4);
    [-0.11, 0, 0.11].forEach((dx, i) => {
      addPart(
        costumeSlot,
        new THREE.SphereGeometry(0.042, 10, 8),
        creamMat,
        dx,
        1.885 - Math.abs(i - 1) * 0.018,
        0.41,
        0,
        0,
        0,
        1,
        1.15,
        0.4,
      );
    });
    // Hoodie body: bean shell rising into the hood at the shoulders,
    // belly swelling then curving in to a rounded hem above the feet.
    const fit: GarmentFit = { topY: 1.03, hemY: 0.3, flare: 0.035, offset: 0.052, neckDip: 0.24, hemCurve: 0.09 };
    addPart(costumeSlot, makeGarmentGeometry(fit), clothMat, 0, 0, 0);
    addGarmentEdgeTube(costumeSlot, fit, 'neck', clothMat, 0.04);
    addGoldClasp(costumeSlot, goldMat, 0, 0.7, garmentFrontZ(0, 0.7, fit) + 0.015);
    // Red sleeves with cream cuffs on the sides; the real paws poke
    // out past the cuffs (no paw decals stuck on the belly).
    addSleeves(limbs, clothMat, creamMat);
  } else if (costume === 'pajamas') {
    // Pastel split onesie: pink left / blue right (costume colour),
    // yellow + white stars, front buttons, hood resting behind the neck.
    const pinkMat = plush('#f2b8d8');
    const lavenderMat = plush('#cdbcf2');
    const starMat = plush('#ffe98a');
    const buttonMat = plush('#fdf6ec');
    // Theta 0 at +Z front, increasing toward +X. Right half 0..PI.
    const fit: GarmentFit = { topY: 0.99, hemY: 0.19, flare: 0.012, offset: 0.048, neckDip: 0.18, hemCurve: 0.05 };
    addPart(costumeSlot, makeGarmentGeometry(fit, 0, Math.PI), clothMat, 0, 0, 0);
    addPart(costumeSlot, makeGarmentGeometry(fit, Math.PI, Math.PI), pinkMat, 0, 0, 0);
    // Hood resting on the back shoulders (visible from side/back,
    // not swallowed by the body) + soft trim on the neckline curve.
    addPart(costumeSlot, new THREE.SphereGeometry(0.4, 18, 14), lavenderMat, 0, 0.92, -0.58, 0.3, 0, 0, 1.08, 0.72, 0.75);
    addGarmentEdgeTube(costumeSlot, fit, 'neck', lavenderMat, 0.045);
    // Sleeves follow the split colours and the arms, with soft cuffs.
    addSleeves(limbs, [pinkMat, clothMat], [pinkMat, clothMat]);
    // Leg cuffs ride in the leg slots, around the top of each foot.
    [limbs.leftLeg, limbs.rightLeg].forEach((slot, i) => {
      addPart(
        slot,
        new THREE.TorusGeometry(0.185, 0.055, 10, 20),
        i === 0 ? pinkMat : clothMat,
        0,
        -0.04,
        0.07,
        Math.PI / 2 - 0.35,
      );
    });
    // Front button placket lying on the shell slope.
    addPart(costumeSlot, new THREE.CapsuleGeometry(0.07, 0.4, 6, 10), pinkMat, 0, 0.58, garmentFrontZ(0, 0.58, fit) - 0.01, 0.14, 0, 0, 1, 1, 0.5);
    [0.78, 0.6, 0.42].forEach((y) => {
      addPart(costumeSlot, new THREE.CylinderGeometry(0.052, 0.052, 0.035, 14), buttonMat, 0, y, garmentFrontZ(0, y, fit) + 0.03, Math.PI / 2);
    });
    // Star print, yellow big + white small, both halves.
    const bigStar = makeStarGeometry(0.105);
    const smallStar = makeStarGeometry(0.055);
    addFrontDecal(costumeSlot, bigStar.clone(), starMat, -0.34, 0.72, fit, 0.2);
    addFrontDecal(costumeSlot, bigStar.clone(), starMat, 0.36, 0.7, fit, -0.15);
    addFrontDecal(costumeSlot, bigStar.clone(), starMat, -0.42, 0.4, fit, -0.1, 0.9);
    addFrontDecal(costumeSlot, bigStar.clone(), starMat, 0.44, 0.38, fit, 0.25, 0.9);
    addFrontDecal(costumeSlot, smallStar.clone(), whiteMat, -0.18, 0.52, fit, 0.3);
    addFrontDecal(costumeSlot, smallStar.clone(), whiteMat, 0.2, 0.54, fit, -0.2);
    addFrontDecal(costumeSlot, smallStar.clone(), whiteMat, -0.5, 0.62, fit, 0.1);
    addFrontDecal(costumeSlot, smallStar.clone(), whiteMat, 0.52, 0.6, fit, -0.3);
    addFrontDecal(costumeSlot, smallStar.clone(), starMat, -0.24, 0.26, fit, 0.15, 0.85);
    addFrontDecal(costumeSlot, smallStar.clone(), starMat, 0.26, 0.27, fit, -0.1, 0.85);
  } else if (costume === 'wizard_robe') {
    // Deep purple robe + capelet collar, gold trim, tassels, moons and
    // stars, bell sleeves with gold cuffs. (Hat is separate headwear.)
    const deepMat = plush('#4a2680');
    const fit: GarmentFit = { topY: 1.0, hemY: 0.17, flare: 0.045, neckDip: 0.14, hemCurve: 0.07 };
    addPart(costumeSlot, makeGarmentGeometry(fit), clothMat, 0, 0, 0);
    // Capelet layered over the robe shoulders, its hem arcing up at
    // the sides with a gold edge following the curve.
    const capeletFit: GarmentFit = { topY: 1.04, hemY: 0.62, flare: 0.04, offset: 0.065, neckDip: 0.24, hemCurve: 0.09 };
    addPart(costumeSlot, makeGarmentGeometry(capeletFit), deepMat, 0, 0, 0);
    addGarmentEdgeTube(costumeSlot, capeletFit, 'hem', goldMat, 0.028);
    // Rolled collar on the neckline curve with gold piping below it.
    addGarmentEdgeTube(costumeSlot, capeletFit, 'neck', clothMat, 0.055);
    addGarmentSeamTube(costumeSlot, capeletFit, 0.22, goldMat, 0.02);
    addGoldClasp(costumeSlot, goldMat, 0, 0.73, garmentFrontZ(0, 0.73, capeletFit) + 0.02);
    // Gold front opening trim lying on the robe slope below the capelet.
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, new THREE.CapsuleGeometry(0.04, 0.44, 6, 10), goldMat, sign * 0.1, 0.48, garmentFrontZ(sign * 0.1, 0.48, fit) - 0.005, 0.16, sign * 0.12, sign * 0.04, 1, 1, 0.55);
    });
    // Tassels hanging from the clasp over the capelet onto the robe.
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, new THREE.CapsuleGeometry(0.024, 0.18, 6, 8), goldMat, sign * 0.26, 0.7, garmentFrontZ(sign * 0.26, 0.7, capeletFit) + 0.01, 0.2, sign * 0.3, sign * 0.06);
      addPart(costumeSlot, new THREE.SphereGeometry(0.055, 10, 10), goldMat, sign * 0.28, 0.56, garmentFrontZ(sign * 0.28, 0.56, fit) + 0.045, 0, 0, 0, 1, 0.8, 1);
      addPart(costumeSlot, new THREE.CylinderGeometry(0.03, 0.065, 0.14, 12), goldMat, sign * 0.28, 0.45, garmentFrontZ(sign * 0.28, 0.45, fit) + 0.035);
    });
    // Bell sleeves in the arm slots, gold cuff at the opening, paw
    // poking out past the cuff on the side of the body.
    [limbs.leftArm, limbs.rightArm].forEach((slot, i) => {
      const sign = i === 0 ? -1 : 1;
      addPart(slot, new THREE.CylinderGeometry(0.155, 0.215, 0.3, 18), clothMat, sign * 0.03, -0.045, 0.015, 0, 0, sign * 0.46);
      addPart(slot, new THREE.TorusGeometry(0.19, 0.034, 10, 22), goldMat, sign * 0.095, -0.19, 0.015, Math.PI / 2, 0, sign * 0.46);
    });
    // Gold trim following the robe's curved hem.
    addGarmentEdgeTube(costumeSlot, fit, 'hem', goldMat, 0.03);
    // Moons and stars print, below the capelet hem so none is buried.
    const moon = makeMoonGeometry(0.1);
    const star = makeStarGeometry(0.075);
    addFrontDecal(costumeSlot, moon.clone(), goldMat, -0.44, 0.5, fit, 0.4);
    addFrontDecal(costumeSlot, moon.clone(), goldMat, 0.44, 0.5, fit, -0.5, 0.9);
    addFrontDecal(costumeSlot, moon.clone(), goldMat, -0.34, 0.29, fit, 0.2, 0.95);
    addFrontDecal(costumeSlot, moon.clone(), goldMat, 0.36, 0.3, fit, -0.3, 0.95);
    addFrontDecal(costumeSlot, star.clone(), goldMat, -0.52, 0.56, fit, 0.2, 0.8);
    addFrontDecal(costumeSlot, star.clone(), goldMat, 0.52, 0.56, fit, -0.15, 0.8);
    addFrontDecal(costumeSlot, star.clone(), goldMat, -0.54, 0.38, fit, 0.1, 0.85);
    addFrontDecal(costumeSlot, star.clone(), goldMat, 0.54, 0.38, fit, -0.2, 0.85);
  } else if (costume === 'knight_armor') {
    // Steel helm (dome, central ridge, slitted visor band, side discs,
    // chin rim), steel pauldrons, red cape with gold clasp.
    // Old saves stored the steel accent as costume colour; the cape is
    // red in the icon, so only honour a deliberately re-picked colour.
    const capeColor = costumeColor.toLowerCase() === '#94a6bd' ? '#c93a3a' : costumeColor;
    const capeMat = plush(capeColor);
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xb9c6d8, roughness: 0.3, metalness: 0.75 });
    const steelLightMat = new THREE.MeshStandardMaterial({ color: 0xd9e4f0, roughness: 0.24, metalness: 0.78 });
    const steelDarkMat = new THREE.MeshStandardMaterial({ color: 0x7e90ab, roughness: 0.38, metalness: 0.7 });
    mats.push(steelMat, steelLightMat, steelDarkMat);

    // Red tunic/cape shell: bean profile swelling at the belly and
    // curving in to a rounded hem, shoulders rising into the helm.
    const fit: GarmentFit = { topY: 1.02, hemY: 0.26, flare: 0.03, offset: 0.052, neckDip: 0.16, hemCurve: 0.08 };
    addPart(costumeSlot, makeGarmentGeometry(fit), capeMat, 0, 0, 0);
    // Single pointed cape tail at the BACK hem only; the front hem
    // stays a clean rounded curve over the feet.
    addPart(costumeSlot, makeLeafGeometry(0.46, 0.24, 0.04), capeMat, 0, 0.34, -garmentFrontZ(0, 0.34, fit) + 0.03, -0.14, Math.PI, Math.PI);
    // Helm dome + rim ring framing the face, same fit as the hoods.
    addPart(costumeSlot, new THREE.SphereGeometry(0.8, 28, 20), steelMat, 0, 1.26, -0.18, 0, 0, 0, 0.99, 0.97, 0.8);
    addPart(costumeSlot, new THREE.TorusGeometry(0.6, 0.15, 14, 34), steelMat, 0, 1.21, 0.27, 0, 0, 0, 1, 1.04, 1);
    // Central ridge fin sunk into the dome top.
    addPart(costumeSlot, new THREE.CapsuleGeometry(0.075, 0.52, 8, 12), steelLightMat, 0, 2.0, -0.08, Math.PI / 2 - 0.18, 0, 0, 0.55, 1, 1);
    // Slitted visor band wrapped on the forehead, slits on its surface.
    const visorMat = steelLightMat.clone();
    visorMat.side = THREE.DoubleSide;
    mats.push(visorMat);
    addPart(
      costumeSlot,
      new THREE.CylinderGeometry(0.67, 0.69, 0.3, 24, 1, true, -0.88, 1.76),
      visorMat,
      0,
      1.52,
      0.02,
    );
    for (let i = 0; i < 7; i++) {
      const x = -0.39 + i * 0.13;
      const z = Math.sqrt(Math.max(0.05, 0.68 * 0.68 - x * x)) + 0.035;
      addPart(costumeSlot, new THREE.BoxGeometry(0.055, 0.17, 0.03), darkMat, x, 1.52, z, 0, Math.asin(x / 0.68), 0);
    }
    addPart(costumeSlot, new THREE.TorusGeometry(0.68, 0.032, 8, 32, Math.PI), steelDarkMat, 0, 1.38, 0.02, Math.PI / 2, 0, Math.PI);
    // Side ear discs seated on the dome + chin rim over the cape.
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, new THREE.CylinderGeometry(0.14, 0.14, 0.09, 18), steelDarkMat, sign * 0.73, 1.23, 0.08, 0, 0, Math.PI / 2);
      addPart(costumeSlot, new THREE.SphereGeometry(0.05, 10, 10), steelLightMat, sign * 0.79, 1.23, 0.08);
    });
    // Steel gorget following the neckline curve into the helm.
    addGarmentEdgeTube(costumeSlot, fit, 'neck', steelMat, 0.05);
    // Pauldrons seated on the shoulders (overlapping the shell, not
    // floating beside it), steel sleeves beneath, paws out the cuffs.
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, new THREE.SphereGeometry(0.245, 18, 14), steelMat, sign * 0.66, 0.88, 0.04, 0, 0, sign * 0.3, 1, 0.8, 1.05);
      addPart(costumeSlot, new THREE.TorusGeometry(0.21, 0.032, 8, 22), steelDarkMat, sign * 0.69, 0.775, 0.04, Math.PI / 2, 0, sign * 0.3);
    });
    addSleeves(limbs, steelMat, steelDarkMat, true);
    addGoldClasp(costumeSlot, goldMat, 0.34, 0.76, garmentFrontZ(0.34, 0.76, fit) + 0.025);
  } else if (costume === 'frog_cape') {
    // Green frog hood (eye bumps with black pupils, nostrils) +
    // leaf-panel poncho tied with a bow at the neck.
    const lightMat = plush('#8fd07a');
    const stitchMat = plush('#3d7a2e');
    addHood(costumeSlot, clothMat);
    addHoodStitches(costumeSlot, stitchMat);
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, new THREE.SphereGeometry(0.2, 16, 14), clothMat, sign * 0.35, 1.83, 0.24);
      addPart(costumeSlot, new THREE.SphereGeometry(0.082, 12, 10), darkMat, sign * 0.35, 1.9, 0.4);
      addPart(costumeSlot, new THREE.SphereGeometry(0.028, 8, 8), whiteMat, sign * 0.38, 1.94, 0.46);
    });
    // Nostrils on the hood rim, not floating before the forehead.
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, new THREE.SphereGeometry(0.022, 8, 8), darkMat, sign * 0.07, 1.8, 0.42, 0, 0, 0, 1, 1, 0.5);
    });
    // Poncho bean shell rising into the hood, rounded hem curving
    // in above the feet instead of a wide flat-cut cone.
    const fit: GarmentFit = { topY: 1.03, hemY: 0.28, flare: 0.04, offset: 0.052, neckDip: 0.22, hemCurve: 0.1 };
    addPart(costumeSlot, makeGarmentGeometry(fit), clothMat, 0, 0, 0);
    addGarmentEdgeTube(costumeSlot, fit, 'neck', clothMat, 0.04);
    // Green sleeves with pale cuffs; paws poke out at the sides.
    addSleeves(limbs, clothMat, lightMat);
    // Small leaf panels curved onto the poncho sides, tips ending
    // above the hem so they never hang like boards over the feet.
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, makeLeafGeometry(0.36, 0.17, 0.035), lightMat, sign * 0.42, 0.55, garmentFrontZ(sign * 0.42, 0.55, fit) + 0.004, 0.18, sign * 0.55, Math.PI + sign * 0.3);
      addPart(costumeSlot, new THREE.CapsuleGeometry(0.013, 0.22, 4, 6), stitchMat, sign * 0.44, 0.55, garmentFrontZ(sign * 0.44, 0.55, fit) + 0.03, 0.18, sign * 0.55, sign * 0.3);
    });
    // Bow tie resting on the poncho neckline.
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, new THREE.SphereGeometry(0.115, 12, 10), lightMat, sign * 0.145, 0.83, garmentFrontZ(sign * 0.145, 0.83, fit) + 0.02, 0, sign * 0.3, sign * 0.5, 1.35, 0.72, 0.55);
      addPart(costumeSlot, new THREE.CapsuleGeometry(0.024, 0.13, 6, 8), stitchMat, sign * 0.06, 0.69, garmentFrontZ(sign * 0.06, 0.69, fit) + 0.025, 0.12, 0, sign * 0.35);
    });
    addPart(costumeSlot, new THREE.SphereGeometry(0.062, 12, 10), stitchMat, 0, 0.83, garmentFrontZ(0, 0.83, fit) + 0.045, 0, 0, 0, 1, 1, 0.7);
  } else if (costume === 'winter_parka') {
    // Blue quilted parka: thick white fur hood trim, fur cuffs and hem,
    // front pockets, zipper, blue mittens.
    const seamMat = plush('#3d7ab8');
    const furMat = whiteMat;
    addHood(costumeSlot, clothMat);
    // White fur trim layered just inside the cloth hood rim.
    addPart(costumeSlot, new THREE.TorusGeometry(0.57, 0.145, 14, 34), furMat, 0, 1.21, 0.4, 0, 0, 0, 1, 1.05, 0.9);
    const fit: GarmentFit = { topY: 1.02, hemY: 0.22, flare: 0.025, offset: 0.058, neckDip: 0.22, hemCurve: 0.07 };
    addPart(costumeSlot, makeGarmentGeometry(fit), clothMat, 0, 0, 0);
    // Fur collar roll on the neckline curve, bridging hood and body.
    addGarmentEdgeTube(costumeSlot, fit, 'neck', furMat, 0.055);
    // Quilted seams wrapped on the shell, arcing with its profile.
    [0.38, 0.58, 0.78].forEach((v) => {
      addGarmentSeamTube(costumeSlot, fit, v, seamMat, 0.018);
    });
    // Fur hem following the shell's rounded hem curve.
    addGarmentEdgeTube(costumeSlot, fit, 'hem', furMat, 0.07);
    // Sleeves with fur cuffs; mittens ride in the arm slots on the paws.
    addSleeves(limbs, clothMat, furMat);
    [limbs.leftArm, limbs.rightArm].forEach((slot, i) => {
      const sign = i === 0 ? -1 : 1;
      addPart(slot, new THREE.SphereGeometry(0.15, 14, 12), clothMat, sign * 0.17, -0.32, 0.02, 0, 0, sign * 0.3, 0.9, 1.05, 0.9);
    });
    // Zipper lying on the shell slope + pull at the top.
    addPart(costumeSlot, new THREE.CapsuleGeometry(0.035, 0.48, 6, 8), seamMat, 0, 0.54, garmentFrontZ(0, 0.54, fit) - 0.005, 0.15, 0, 0, 1, 1, 0.55);
    addPart(costumeSlot, new THREE.BoxGeometry(0.07, 0.11, 0.03), seamMat, 0, 0.72, garmentFrontZ(0, 0.72, fit) + 0.02, 0.15, 0, 0);
    // Front pockets flattened onto the shell, with flap seams.
    [-1, 1].forEach((sign) => {
      addPart(costumeSlot, new THREE.SphereGeometry(0.19, 14, 12), clothMat, sign * 0.37, 0.41, garmentFrontZ(sign * 0.37, 0.41, fit) - 0.075, 0.14, sign * 0.5, 0, 0.95, 0.9, 0.38);
      addPart(costumeSlot, new THREE.CapsuleGeometry(0.032, 0.22, 6, 8), seamMat, sign * 0.37, 0.53, garmentFrontZ(sign * 0.37, 0.53, fit) + 0.015, 0, sign * 0.5, Math.PI / 2);
    });
  }

  // Materials are shared across costume meshes and disposed with them
  // by clearGroupAndDispose on the next rebuild.
  void mats;
}

const HOODED_COSTUMES: ReadonlySet<CharacterCustomization['costume']> = new Set([
  'fox_hoodie',
  'frog_cape',
  'winter_parka',
  'knight_armor',
]);

function buildHeadwear(
  headwearSlot: THREE.Group,
  headwear: CharacterCustomization['headwear'],
  accessoryColor: string,
  textures: PlushTextureSet,
  costume: CharacterCustomization['costume'] = 'classic',
): number {
  clearGroupAndDispose(headwearSlot);
  // Hoods/helm sit higher than the bare head; lift headwear clear of them.
  // Returned for pivotizeSlot instead of parked on slot.position.y, which
  // a later rebuild would misread as a fresh lift.
  const lift = HOODED_COSTUMES.has(costume) || costume === 'classic' ? 0.17 : 0;
  if (headwear === 'none') return lift;

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf6c44a,
    roughness: 0.24,
    metalness: 0.85,
  });

  if (headwear === 'crown') {
    const base = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.27, 0.2, 16), goldMat.clone()));
    base.position.set(0, 1.86, 0.05);
    headwearSlot.add(base);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const tip = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), goldMat.clone()));
      tip.scale.set(0.85, 1.45, 0.85);
      tip.position.set(Math.cos(a) * 0.26, 2.0, 0.05 + Math.sin(a) * 0.26);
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
    [-0.43, 0.43].forEach((x, i) => {
      const sign = i === 0 ? -1 : 1;
      const outer = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.47, 0.23, sign * 0.05, -0.02), earMat.clone()),
      );
      outer.position.set(x, 1.6, 0.06);
      outer.rotation.z = -sign * 0.3;
      const inner = markOwned(
        new THREE.Mesh(makeCurvedFlameGeometry(0.28, 0.13, sign * 0.03, -0.01), innerMat.clone()),
      );
      inner.position.set(x, 1.62, 0.16);
      inner.rotation.z = -sign * 0.26;
      headwearSlot.add(outer, inner);
    });
    earMat.dispose();
    innerMat.dispose();
  } else if (headwear === 'winter_hood') {
    const puffMat = makePlushMaterial('#f7f9fc', textures);
    const puffX = HOODED_COSTUMES.has(costume) || costume === 'classic' ? 0.74 : 0.58;
    [-puffX, puffX].forEach((x) => {
      const puff = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), puffMat.clone()));
      puff.position.set(x, 1.24, 0.12);
      headwearSlot.add(puff);
    });
    puffMat.dispose();
  }

  goldMat.dispose();
  return lift;
}

function buildAccessory(
  accessorySlot: THREE.Group,
  accessory: CharacterCustomization['accessory'],
  accessoryColor: string,
  textures: PlushTextureSet,
  costume: CharacterCustomization['costume'] = 'classic',
): void {
  clearGroupAndDispose(accessorySlot);
  // Children are built in body coordinates; never inherit the previous
  // pivot/lag transform (pivotizeSlot re-applies the pivot afterwards).
  accessorySlot.position.set(0, 0, 0);
  accessorySlot.rotation.set(0, 0, 0);
  accessorySlot.scale.set(1, 1, 1);
  if (accessory === 'none') return;

  const mainMat = makePlushMaterial(accessoryColor, textures);
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf6c44e,
    roughness: 0.24,
    metalness: 0.85,
  });

  if (accessory === 'scarf') {
    // Scarf hugging the bare neck evenly all round (Base only; the
    // lift keeps the math honest if it is ever layered over a shell).
    const lift = costume === 'base' ? 0 : 0.05;
    const wrap = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.66 + lift, 0.14, 14, 32), mainMat.clone()));
    wrap.rotation.x = Math.PI / 2;
    wrap.position.set(0, 0.86, 0.01);
    wrap.castShadow = true;

    const tail = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.24, 8, 12), mainMat.clone()));
    tail.position.set(0.34, 0.62, 0.64 + lift);
    tail.rotation.set(0.16, -0.3, -0.2);
    tail.scale.set(1, 1, 0.6);
    tail.castShadow = true;

    const charm = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.055, 20), goldMat.clone()));
    charm.rotation.x = Math.PI / 2;
    charm.position.set(0, 0.72, 0.74 + lift);

    const charmRim = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 22), goldMat.clone()));
    charmRim.position.set(0, 0.72, 0.77 + lift);

    accessorySlot.add(wrap, tail, charm, charmRim);
  } else if (accessory === 'glasses') {
    // Rims centred exactly on the bead eyes (±0.2, 1.16), a hair in
    // front of the catchlights; temple arms run back along the head
    // sides so the frames read as worn from side/back rotation too,
    // never floating in front of the face.
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3f, roughness: 0.32, metalness: 0.52 });
    [-0.2, 0.2].forEach((x) => {
      const rim = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.022, 10, 24), frameMat.clone()));
      rim.position.set(x, 1.16, 0.75);
      accessorySlot.add(rim);
    });
    const bridge = markOwned(new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.12, 6, 8), frameMat.clone()));
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 1.17, 0.77);
    accessorySlot.add(bridge);
    [-1, 1].forEach((sign) => {
      // Bowed outward so the arm hugs the round head side instead of
      // sinking into it (a straight arm disappears mid-way).
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(sign * 0.34, 1.21, 0.72),
        new THREE.Vector3(sign * 0.73, 1.24, 0.36),
        new THREE.Vector3(sign * 0.66, 1.25, -0.08),
      );
      const temple = markOwned(
        new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.018, 8, false), frameMat.clone()),
      );
      accessorySlot.add(temple);
    });
    frameMat.dispose();
  } else if (accessory === 'headphones') {
    // Band ellipse hugs the head/hood top instead of floating over it;
    // cups sit on the hood sides or the bare head, never detached.
    const hooded = HOODED_COSTUMES.has(costume) || costume === 'classic';
    const cupX = hooded ? 0.8 : 0.7;
    const band = markOwned(
      new THREE.Mesh(new THREE.TorusGeometry(hooded ? 0.76 : 0.66, 0.06, 12, 28, Math.PI), mainMat.clone()),
    );
    band.scale.set(1, hooded ? 0.92 : 0.88, 1);
    band.position.set(0, hooded ? 1.26 : 1.19, 0.02);
    [-cupX, cupX].forEach((x) => {
      const cup = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), mainMat.clone()));
      cup.scale.set(0.68, 1.0, 1.0);
      cup.position.set(x, 1.23, 0.02);
      accessorySlot.add(cup);
    });
    accessorySlot.add(band);
  } else if (accessory === 'backpack') {
    // Sits high on the back so it reads over the tail from behind and
    // in profile, front face pressed into the body/costume shell.
    const pack = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 14), mainMat.clone()));
    pack.scale.set(0.95, 1.05, 0.62);
    pack.position.set(0, 0.82, -0.96);
    pack.castShadow = true;
    const pocket = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), mainMat.clone()));
    pocket.scale.set(1.05, 0.85, 0.5);
    pocket.position.set(0, 0.68, -1.14);
    const buckle = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 14), goldMat.clone()));
    buckle.rotation.x = Math.PI / 2;
    buckle.position.set(0, 0.94, -1.18);
    accessorySlot.add(pack, pocket, buckle);
  } else if (accessory === 'satchel') {
    const strap = markOwned(new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.042, 10, 26), mainMat.clone()));
    strap.rotation.y = Math.PI / 4;
    strap.rotation.x = 0.55;
    strap.position.set(0, 0.78, 0);
    const bag = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), mainMat.clone()));
    bag.scale.set(1.1, 0.95, 0.62);
    bag.position.set(0.82, 0.52, 0.3);
    bag.rotation.y = 0.35;
    const flap = markOwned(new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), mainMat.clone()));
    flap.scale.set(1.12, 0.55, 0.66);
    flap.position.set(0.82, 0.64, 0.32);
    flap.rotation.y = 0.35;
    const clasp = markOwned(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), goldMat.clone()));
    clasp.rotation.set(Math.PI / 2, 0.35, 0);
    clasp.position.set(0.87, 0.58, 0.44);
    accessorySlot.add(strap, bag, flap, clasp);
  } else if (accessory === 'star_badge') {
    // Pinned on the chest surface: bare body on Base, shell otherwise.
    const badge = markOwned(new THREE.Mesh(new THREE.OctahedronGeometry(0.125, 0), goldMat.clone()));
    badge.scale.set(1, 1, 0.45);
    badge.position.set(-0.26, 0.66, costume === 'base' ? 0.71 : 0.76);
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
  leftArmSlot.position.set(-0.67, 0.74, 0.07);
  rightArmSlot.position.set(0.67, 0.74, 0.07);
  leftLegSlot.position.set(-0.26, 0.21, 0.1);
  rightLegSlot.position.set(0.26, 0.21, 0.1);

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
    motionGeom: { ...DEFAULT_MOTION_GEOM },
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
        opacity: 0.72,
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
      lLeg.scale.set(0.98, 0.86, 1.3);
      lLeg.position.set(0, -0.05, 0.05);
      lLeg.castShadow = true;
      leftLegSlot.add(lLeg);

      const rLeg = markOwned(new THREE.Mesh(legGeo.clone(), bodyMat.clone()));
      rLeg.scale.set(0.98, 0.86, 1.3);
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
      // Hooded/helm costumes cover the elemental ears (fox ears, frog
      // eyes and the helm replace them, as in the icons); the tail and
      // face stay. Base shows the plain character with ears and tail.
      // The scarf accessory layers over Base; every costume already
      // wears its own neck piece (or reference look), so a second
      // scarf there would clip, double up, or change the reference.
      earsSlot.visible = !HOODED_COSTUMES.has(cfg.costume);
      buildCostume(
        costumeSlot,
        { leftArm: leftArmSlot, rightArm: rightArmSlot, leftLeg: leftLegSlot, rightLeg: rightLegSlot },
        cfg.costume,
        cfg.costumeColor,
        plushTextures,
        cfg.bodyColor,
        id,
      );
      const headwearLift = buildHeadwear(headwearSlot, cfg.headwear, cfg.accessoryColor, plushTextures, cfg.costume);
      pivotizeSlot(headwearSlot, 1.5, headwearLift);
      const effectiveAccessory =
        cfg.accessory === 'scarf' && cfg.costume !== 'base' ? 'none' : cfg.accessory;
      buildAccessory(accessorySlot, effectiveAccessory, cfg.accessoryColor, plushTextures, cfg.costume);
      pivotizeSlot(accessorySlot, 0.85);
      const fx = buildEffects(effectsSlot, cfg.effect, profile.elementColorHex);
      rig.auraRing = fx.auraRing;
      rig.orbitStars = fx.orbitStars;

      // Roll/flip clearance for this exact look (costume+headwear+accessory).
      rig.motionGeom = computeMotionGeom(bodyGroup);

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

/* ------------------------------------------------------------------ */
/* Enemy plush rigs: five distinct silhouettes, shared merged geometry */
/* ------------------------------------------------------------------ */

/**
 * Modeling split (hamzar: Shadowling/Bramble/King, Piyo: Gloom/Eclipse,
 * integrated here): every enemy is a stitched plush with a role-readable
 * silhouette — slim pouncing triangle, floating teardrop wisp, wide
 * fortress dome, tall caped noble, giant crowned king. Static parts are
 * merged per material role and cached per archetype, so a wave of enemies
 * shares ~14 geometries each instead of building hundreds of meshes.
 * Gameplay radius/hitbox/timing are untouched; only the visual rig and
 * its pose animation change.
 */

type EnemyRole =
  | 'body' | 'dark' | 'cream' | 'accent' | 'extra'
  | 'gold' | 'glow' | 'gem' | 'white' | 'ghost';
type EnemySlot =
  | 'torso' | 'eyes' | 'mouth' | 'armL' | 'armR' | 'legL' | 'legR'
  | 'ears' | 'headwear' | 'accessory' | 'back' | 'tail';

/** [geometry, x,y,z, rotX,rotY,rotZ, scaleX,scaleY,scaleZ] */
type GeoSpec = [
  THREE.BufferGeometry, number, number, number,
  number?, number?, number?, number?, number?, number?,
];

const GEO_SPHERE = new THREE.SphereGeometry(1, 20, 15);
const GEO_CONE = new THREE.ConeGeometry(1, 1, 14);
const GEO_CAPSULE = new THREE.CapsuleGeometry(1, 1, 6, 14);
const GEO_BOX = new THREE.BoxGeometry(1, 1, 1);
const GEO_OCTA = new THREE.OctahedronGeometry(1, 0);

const sph = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0): GeoSpec =>
  [GEO_SPHERE, x, y, z, rx, ry, rz, sx, sy, sz];
const cone = (x: number, y: number, z: number, r: number, h: number, rx = 0, ry = 0, rz = 0, flat = 1): GeoSpec =>
  [GEO_CONE, x, y, z, rx, ry, rz, r, h, r * flat];
const capsule = (x: number, y: number, z: number, r: number, len: number, rx = 0, ry = 0, rz = 0): GeoSpec =>
  [GEO_CAPSULE, x, y, z, rx, ry, rz, r, len / 3, r];
const cyl = (x: number, y: number, z: number, rTop: number, rBottom: number, h: number, rx = 0, ry = 0, rz = 0): GeoSpec =>
  [new THREE.CylinderGeometry(rTop, rBottom, h, 18), x, y, z, rx, ry, rz, 1, 1, 1];
const torus = (x: number, y: number, z: number, r: number, tube: number, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2): GeoSpec =>
  [new THREE.TorusGeometry(r, tube, 10, 30, arc), x, y, z, rx, ry, rz, 1, 1, 1];
const octa = (x: number, y: number, z: number, s: number, sy = s): GeoSpec =>
  [GEO_OCTA, x, y, z, 0, 0, 0, s, sy, s];
const tube = (pts: Array<[number, number, number]>, r: number): GeoSpec => [
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))),
    20, r, 8, false,
  ),
  0, 0, 0, 0, 0, 0, 1, 1, 1,
];
/** Stitch dashes around a belly ellipse, facing +Z. */
function stitches(cx: number, cy: number, cz: number, rx: number, ry: number, n = 12): GeoSpec[] {
  const out: GeoSpec[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([
      GEO_BOX,
      cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, cz - Math.abs(Math.cos(a)) * 0.05,
      0, 0, a + Math.PI / 2, 0.055, 0.016, 0.016,
    ]);
  }
  return out;
}

interface EnemyStructure {
  palette: Record<EnemyRole, string>;
  pattern: 'streak' | 'swirl' | 'bark' | 'stars' | 'ermine';
  anchors: NonNullable<ModularPlushRig['slotAnchors']>;
  slotPos: Partial<Record<EnemySlot, [number, number, number]>>;
  slots: Partial<Record<EnemySlot, Array<[EnemyRole, THREE.BufferGeometry]>>>;
  /** Named animated parts: name -> parent slot + merged role geometries. */
  parts: Record<string, { parent: EnemySlot; pos: [number, number, number]; meshes: Array<[EnemyRole, THREE.BufferGeometry]> }>;
  shadowScale: number;
  shadowOpacity: number;
}

class EnemyCollector {
  private slotSpecs = new Map<EnemySlot, Map<EnemyRole, GeoSpec[]>>();
  private partSpecs = new Map<string, { parent: EnemySlot; pos: [number, number, number]; roles: Map<EnemyRole, GeoSpec[]> }>();

  add(slot: EnemySlot, role: EnemyRole, specs: GeoSpec[]): void {
    let roles = this.slotSpecs.get(slot);
    if (!roles) { roles = new Map(); this.slotSpecs.set(slot, roles); }
    roles.set(role, [...(roles.get(role) ?? []), ...specs]);
  }

  part(name: string, parent: EnemySlot, pos: [number, number, number], role: EnemyRole, specs: GeoSpec[]): void {
    let part = this.partSpecs.get(name);
    if (!part) { part = { parent, pos, roles: new Map() }; this.partSpecs.set(name, part); }
    part.roles.set(role, [...(part.roles.get(role) ?? []), ...specs]);
  }

  build(): Pick<EnemyStructure, 'slots' | 'parts'> {
    const merge = (specs: GeoSpec[]): THREE.BufferGeometry => {
      const geos = specs.map(([geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1]) => {
        // Octahedron is non-indexed; normalize so merges never fail.
        const g = geo.index ? geo.toNonIndexed() : geo.clone();
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
          new THREE.Vector3(sx, sy, sz),
        );
        g.applyMatrix4(m);
        return g;
      });
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) throw new Error('enemy geometry merge failed');
      return merged;
    };
    const slots: EnemyStructure['slots'] = {};
    this.slotSpecs.forEach((roles, slot) => {
      slots[slot] = [...roles.entries()].map(([role, specs]) => [role, merge(specs)]);
    });
    const parts: EnemyStructure['parts'] = {};
    this.partSpecs.forEach((part, name) => {
      parts[name] = {
        parent: part.parent,
        pos: part.pos,
        meshes: [...part.roles.entries()].map(([role, specs]) => [role, merge(specs)]),
      };
    });
    return { slots, parts };
  }
}

/** Shared face: big plush eyes, angled brows, mouth + fangs per character. */
function addEnemyFace(
  c: EnemyCollector,
  opts: {
    eyeY: number; eyeZ: number; eyeX: number; eyeR: number;
    eyeRole: EnemyRole; browTilt: number; browY?: number;
    lidRole?: EnemyRole; pupil?: boolean; catchlight?: boolean; socket?: boolean;
    mouth: GeoSpec[]; mouthRole?: EnemyRole; fangs?: GeoSpec[];
  },
): void {
  const eyes: GeoSpec[] = [];
  const dark: GeoSpec[] = [];
  const white: GeoSpec[] = [];
  for (const s of [-1, 1]) {
    // Dark socket disc behind the eye: at battle distance the eye reads
    // as a bright dot inside a dark ring instead of melting into fur.
    if (opts.socket) {
      dark.push(sph(s * opts.eyeX, opts.eyeY, opts.eyeZ - 0.02, opts.eyeR * 1.34, opts.eyeR * 1.52, opts.eyeR * 0.42));
    }
    eyes.push(sph(s * opts.eyeX, opts.eyeY, opts.eyeZ, opts.eyeR, opts.eyeR * 1.18, opts.eyeR * 0.55));
    if (opts.pupil) {
      dark.push(sph(s * opts.eyeX, opts.eyeY, opts.eyeZ + opts.eyeR * 0.42, opts.eyeR * 0.42, opts.eyeR * 0.55, opts.eyeR * 0.3));
    }
    if (opts.catchlight) {
      white.push(sph(s * opts.eyeX + opts.eyeR * 0.3, opts.eyeY + opts.eyeR * 0.4, opts.eyeZ + opts.eyeR * 0.5, opts.eyeR * 0.26, opts.eyeR * 0.26, opts.eyeR * 0.2));
    }
    // Angled enemy brow, sloping down toward the nose.
    dark.push(capsule(
      s * opts.eyeX, (opts.browY ?? opts.eyeY + opts.eyeR * 1.62), opts.eyeZ + 0.02,
      0.034, 0.19, 0, 0, Math.PI / 2 + s * opts.browTilt,
    ));
  }
  c.add('eyes', opts.eyeRole, eyes);
  if (dark.length) c.add('eyes', 'dark', dark);
  if (white.length) c.add('eyes', 'white', white);
  if (opts.lidRole) {
    c.add('eyes', opts.lidRole, [-1, 1].map((s) =>
      sph(s * opts.eyeX, opts.eyeY + opts.eyeR * 0.62, opts.eyeZ + 0.012, opts.eyeR * 1.08, opts.eyeR * 0.62, opts.eyeR * 0.6)));
  }
  c.add('mouth', opts.mouthRole ?? 'dark', opts.mouth);
  if (opts.fangs?.length) c.add('mouth', 'white', opts.fangs);
}

function buildShadowling(c: EnemyCollector): void {
  // Slim forward-leaning triangle body, cream stitched belly, back spikes.
  c.add('torso', 'body', [sph(0, 0.58, 0, 0.46, 0.56, 0.42, 0.18)]);
  c.add('torso', 'dark', [...stitches(0, 0.42, 0.43, 0.24, 0.29)]);
  // Bright back spikes break the top outline from the high battle camera.
  c.add('torso', 'accent', [
    cone(0, 1.08, -0.28, 0.19, 0.64, -0.55),
    cone(0, 0.84, -0.42, 0.17, 0.56, -0.8),
    cone(0, 0.58, -0.48, 0.15, 0.46, -1.05),
  ]);
  // Oversized cream belly + face mask: the pale front breaks the purple
  // mass in two from any angle the camera can see the face.
  c.add('torso', 'cream', [
    sph(0, 0.42, 0.30, 0.35, 0.41, 0.20, 0.15),
    sph(0, 0.84, 0.27, 0.31, 0.27, 0.15),
  ]);
  addEnemyFace(c, {
    eyeY: 0.87, eyeZ: 0.44, eyeX: 0.185, eyeR: 0.15, eyeRole: 'glow',
    browTilt: -0.55, pupil: true, socket: true,
    mouth: [tube([[-0.14, 0.68, 0.48], [-0.07, 0.61, 0.50], [0, 0.68, 0.51], [0.07, 0.61, 0.50], [0.14, 0.68, 0.48]], 0.026)],
    fangs: [cone(-0.095, 0.56, 0.49, 0.065, 0.28, Math.PI), cone(0.095, 0.56, 0.49, 0.065, 0.28, Math.PI)],
  });
  // Tall upright ears (swept-back ones hid behind the body from above).
  for (const s of [-1, 1]) {
    c.add('ears', 'body', [cone(s * 0.31, 0.36, -0.04, 0.22, 0.96, -0.28, 0, s * -0.32)]);
    c.add('ears', 'accent', [cone(s * 0.29, 0.26, 0.06, 0.14, 0.62, -0.28, 0, s * -0.32, 0.55)]);
  }
  // Long arms, cream paws, three oversized white claws each.
  for (const s of [-1, 1]) {
    const slot = s < 0 ? 'armL' : 'armR';
    c.add(slot, 'body', [capsule(s * 0.12, -0.22, 0.02, 0.145, 0.48, 0, 0, s * 0.28)]);
    c.add(slot, 'cream', [sph(s * 0.23, -0.50, 0.08, 0.23, 0.20, 0.23)]);
    c.add(slot, 'white', [-0.15, 0, 0.15].map((dx) =>
      cone(s * 0.23 + dx, -0.62, 0.28, 0.09, 0.50, 1.85, 0, dx * 2.4)));
    c.add(s < 0 ? 'legL' : 'legR', 'dark', [sph(0, -0.07, 0.09, 0.17, 0.10, 0.27)]);
  }
  // Tail arched up so the arrow tip shows above the back.
  c.add('tail', 'dark', [cone(0, 0.22, -0.22, 0.09, 0.66, -0.72)]);
  c.part('tailTip', 'tail', [0, 0.52, -0.44], 'accent', [
    cone(0, 0, 0, 0.21, 0.48, -0.72, 0, 0, 0.4),
  ]);
}

function buildGloomWisp(c: EnemyCollector): void {
  // Floating teardrop: round head-body, tapering ghost-flame tail, no feet.
  c.add('torso', 'body', [
    sph(0, 0.94, 0, 0.40, 0.47, 0.37),
    sph(0, 0.60, -0.02, 0.30, 0.34, 0.28),
  ]);
  c.add('torso', 'cream', [
    sph(0, 0.72, 0.31, 0.25, 0.31, 0.15),
    sph(0, 1.07, 0.26, 0.28, 0.25, 0.14),
  ]);
  c.add('torso', 'glow', [torus(0, 0.72, 0.45, 0.13, 0.034, 0, 0, 0.6, 4.4)]);
  // Hood with an oversized bright brim ring and glowing tip: from the
  // high battle camera the brim + tip are the silhouette, not the cone.
  c.add('headwear', 'dark', [cone(0, 0.34, -0.18, 0.50, 0.92, -0.32)]);
  c.add('headwear', 'accent', [torus(0, -0.02, -0.01, 0.47, 0.14, 1.28)]);
  c.part('hoodTip', 'headwear', [0, 0.82, -0.36], 'glow', [octa(0, 0, 0, 0.17, 0.26)]);
  addEnemyFace(c, {
    eyeY: 1.10, eyeZ: 0.38, eyeX: 0.17, eyeR: 0.155, eyeRole: 'glow',
    browTilt: -0.4, socket: true,
    mouth: [torus(0, 0.92, 0.43, 0.07, 0.03)],
  });
  // Side fins.
  for (const s of [-1, 1]) {
    c.add('ears', 'accent', [cone(s * 0.56, 0.06, -0.02, 0.27, 0.70, 0, 0, s * -1.05, 0.42)]);
    const slot = s < 0 ? 'armL' : 'armR';
    c.add(slot, 'body', [
      capsule(s * 0.07, -0.13, 0.10, 0.085, 0.26, -0.5, 0, s * 0.45),
      sph(s * 0.01, -0.33, 0.33, 0.095, 0.09, 0.095),
    ]);
  }
  // Energy orb held in front, ringed; grows while casting.
  c.part('orb', 'accessory', [0, 0.66, 0.64], 'glow', [sph(0, 0, 0, 0.34, 0.34, 0.34)]);
  c.part('orb', 'accessory', [0, 0.66, 0.64], 'accent', [
    torus(0, 0, 0, 0.46, 0.055, 1.15, 0, 0.35),
    octa(0.38, 0.18, 0, 0.10, 0.15),
  ]);
  // Wavy translucent flame tail.
  c.add('tail', 'ghost', [
    cone(0, -0.30, -0.04, 0.35, 0.82, Math.PI + 0.18),
    cone(-0.26, -0.20, -0.08, 0.23, 0.62, Math.PI + 0.42, 0, 0.3),
    cone(0.26, -0.20, -0.08, 0.23, 0.62, Math.PI + 0.42, 0, -0.3),
  ]);
}

function buildBramblePuff(c: EnemyCollector): void {
  // Wide low fortress dome, bark-ring belly, thorn shoulders, leaf cap.
  c.add('torso', 'body', [
    sph(0, 0.56, 0, 0.64, 0.52, 0.54),
    sph(0, 0.80, -0.04, 0.52, 0.40, 0.46),
  ]);
  c.add('torso', 'cream', [sph(0, 0.41, 0.43, 0.43, 0.36, 0.20)]);
  c.add('torso', 'extra', [
    torus(0, 0.41, 0.61, 0.10, 0.032, 0, 0, 0.4, 5.2),
    torus(0, 0.41, 0.60, 0.19, 0.032, 0, 0, 2.2, 5.2),
    torus(0, 0.41, 0.58, 0.28, 0.032, 0, 0, 4.0, 5.2),
    sph(-0.63, 0.79, 0, 0.34, 0.30, 0.35),
    sph(0.63, 0.79, 0, 0.34, 0.30, 0.35),
  ]);
  const thorns: GeoSpec[] = [];
  for (const s of [-1, 1]) {
    thorns.push(
      cone(s * 0.68, 1.16, -0.05, 0.16, 0.64, -0.25, 0, s * -0.35),
      cone(s * 0.88, 0.94, 0.10, 0.14, 0.54, 0.2, 0, s * -0.8),
      cone(s * 0.52, 1.18, 0.16, 0.13, 0.52, 0.35, 0, s * -0.15),
      cone(s * 0.63, 1.22, -0.02, 0.15, 0.58, -0.15, 0, s * -0.2),
    );
  }
  thorns.push(
    cone(0, 1.34, -0.28, 0.17, 0.66, -0.5),
    cone(-0.28, 1.24, -0.36, 0.15, 0.58, -0.65, 0, 0.25),
    cone(0.28, 1.24, -0.36, 0.15, 0.58, -0.65, 0, -0.25),
  );
  // Cream thorns: dark ones vanished against the green dome from above.
  c.add('torso', 'cream', thorns);
  addEnemyFace(c, {
    // White eyes with pupils: dark eyes + green lids vanished into the dome.
    eyeY: 0.93, eyeZ: 0.54, eyeX: 0.22, eyeR: 0.14, eyeRole: 'white',
    browTilt: -0.62, pupil: true, socket: true, catchlight: true,
    mouth: [tube([[-0.14, 0.73, 0.62], [0, 0.79, 0.65], [0.14, 0.73, 0.62]], 0.03)],
    fangs: [cone(0.11, 0.84, 0.61, 0.05, 0.20)],
  });
  // Leaf cap sprout.
  c.add('ears', 'accent', [
    cone(0, 0.36, 0, 0.28, 0.82, -0.15, 0, 0, 0.38),
    cone(-0.30, 0.22, -0.03, 0.23, 0.64, -0.1, 0, 0.65, 0.38),
    cone(0.30, 0.22, -0.03, 0.23, 0.64, -0.1, 0, -0.65, 0.38),
  ]);
  c.add('ears', 'extra', [capsule(0, 0.0, 0, 0.035, 0.14)]);
  for (const s of [-1, 1]) {
    const slot = s < 0 ? 'armL' : 'armR';
    c.add(slot, 'body', [capsule(s * 0.14, -0.20, 0, 0.23, 0.46, 0, 0, s * 0.18)]);
    c.add(slot, 'extra', [sph(s * 0.26, -0.50, 0.06, 0.30, 0.27, 0.30)]);
    c.add(slot, 'cream', [-0.16, 0, 0.16].map((dx) =>
      cone(s * 0.26 + dx, -0.68, 0.22, 0.085, 0.34, 2.2, 0, dx * 1.6)));
    c.add(s < 0 ? 'legL' : 'legR', 'extra', [
      cyl(0, -0.05, 0, 0.155, 0.175, 0.30),
      sph(0, -0.15, 0.06, 0.20, 0.095, 0.25),
    ]);
  }
  c.add('tail', 'accent', [cone(0, 0.06, -0.16, 0.13, 0.34, -1.15, 0, 0, 0.4)]);
}

function buildEclipseNoble(c: EnemyCollector): void {
  // Tall slim noble: robe cone, crescent vest, high collar, split cape.
  c.add('torso', 'body', [
    cyl(0, 0.46, 0, 0.25, 0.50, 0.82),
    sph(0, 0.32, 0, 0.42, 0.34, 0.37),
    sph(0, 0.94, 0, 0.345, 0.37, 0.31),
  ]);
  c.add('torso', 'gold', [
    torus(0, 0.09, 0, 0.49, 0.06, Math.PI / 2),
    torus(0, 0.90, 0.36, 0.19, 0.055, 0, 0, 2.35, 4.3),
  ]);
  c.add('torso', 'cream', [sph(0, 0.90, 0.21, 0.31, 0.39, 0.18)]);
  c.add('torso', 'extra', [sph(0, 1.37, 0.02, 0.36, 0.38, 0.34)]);
  // Eclipse mark on the forehead.
  c.add('torso', 'gold', [torus(0, 1.55, 0.26, 0.072, 0.016)]);
  c.add('torso', 'dark', [sph(0, 1.55, 0.265, 0.056, 0.056, 0.03)]);
  addEnemyFace(c, {
    eyeY: 1.40, eyeZ: 0.34, eyeX: 0.155, eyeR: 0.125, eyeRole: 'dark',
    browTilt: -0.28, catchlight: true,
    mouth: [tube([[-0.09, 1.22, 0.37], [0.01, 1.18, 0.39], [0.11, 1.24, 0.37]], 0.026)],
    fangs: [cone(0.075, 1.14, 0.37, 0.04, 0.15, Math.PI)],
  });
  // High collar (animated: flares on windup, folds when hurt).
  c.part('collar', 'back', [0, 1.10, -0.22], 'body', [[new THREE.CylinderGeometry(0.92, 0.44, 0.76, 18), 0, 0.10, 0, -0.34, 0, 0, 1, 1, 0.60]]);
  c.part('collar', 'back', [0, 1.10, -0.22], 'gold', [[new THREE.TorusGeometry(0.91, 0.07, 10, 30), 0, 0.48, -0.13, Math.PI / 2 - 0.34, 0, 0, 1, 0.60, 1]]);
  // Split swallowtail cape with gold edge.
  c.part('cape', 'tail', [0, 0.98, -0.32], 'body', [
    cone(-0.36, -0.46, -0.04, 0.47, 1.24, Math.PI + 0.14, 0, 0.20, 0.30),
    cone(0.36, -0.46, -0.04, 0.47, 1.24, Math.PI + 0.14, 0, -0.20, 0.30),
  ]);
  c.part('cape', 'tail', [0, 0.98, -0.32], 'accent', [
    cone(-0.40, -0.66, -0.08, 0.34, 0.88, Math.PI + 0.14, 0, 0.20, 0.22),
    cone(0.40, -0.66, -0.08, 0.34, 0.88, Math.PI + 0.14, 0, -0.20, 0.22),
  ]);
  for (const s of [-1, 1]) {
    c.add('ears', 'extra', [cone(s * 0.33, 0.12, -0.02, 0.15, 0.64, -0.12, 0, s * -0.22)]);
    const slot = s < 0 ? 'armL' : 'armR';
    c.add(slot, 'body', [capsule(s * 0.07, -0.20, 0.02, 0.09, 0.36, 0, 0, s * 0.22)]);
    c.add(slot, 'cream', [sph(s * 0.14, -0.43, 0.06, 0.10, 0.095, 0.10)]);
    c.add(s < 0 ? 'legL' : 'legR', 'dark', [sph(0, -0.15, 0.09, 0.11, 0.08, 0.21)]);
    c.add(s < 0 ? 'legL' : 'legR', 'gold', [cone(0, -0.16, 0.30, 0.05, 0.14, 1.45)]);
  }
  // Plush rapier in the right paw.
  c.part('weapon', 'armR', [0.15, -0.44, 0.08], 'gold', [
    torus(0, -0.04, 0.02, 0.16, 0.05, 1.1),
    cyl(0, 0.06, -0.03, 0.055, 0.055, 0.22, 0.5),
  ]);
  c.part('weapon', 'armR', [0.15, -0.44, 0.08], 'white', [
    cyl(0, -0.48, 0.16, 0.045, 0.055, 0.95, 0.42),
    cone(0, -1.00, 0.36, 0.085, 0.30, Math.PI - 0.42),
  ]);
  // Small tilted crown + tilted eclipse halo.
  c.part('crown', 'headwear', [0.13, 0.16, 0], 'gold', [
    cyl(0, 0, 0, 0.24, 0.20, 0.19),
    cone(-0.15, 0.20, 0, 0.09, 0.32),
    cone(0.15, 0.20, 0, 0.09, 0.32),
    cone(0, 0.23, -0.14, 0.09, 0.34),
  ]);
  c.part('halo', 'headwear', [0, 0.52, -0.06], 'gold', [torus(0, 0, 0, 0.58, 0.065, 1.18, 0, 0.22)]);
  c.part('halo', 'headwear', [0, 0.52, -0.06], 'dark', [sph(0.08, 0.02, 0.01, 0.27, 0.27, 0.07, 1.18, 0, 0.22)]);
}

function buildKingUmbra(c: EnemyCollector): void {
  // Giant wide king: ermine collar, shadow beard, eclipse belly emblem.
  c.add('torso', 'body', [sph(0, 0.66, 0, 0.66, 0.60, 0.56)]);
  c.add('torso', 'cream', [sph(0, 0.56, 0.43, 0.46, 0.45, 0.20)]);
  c.add('torso', 'dark', [
    sph(0, 0.64, 0.615, 0.165, 0.165, 0.05),
    torus(0, 0.33, 0, 0.57, 0.07, Math.PI / 2),
    ...stitches(0, 0.56, 0.60, 0.40, 0.39, 14),
  ]);
  c.add('torso', 'gold', [torus(0, 0.64, 0.62, 0.205, 0.032)]);
  c.add('torso', 'gem', [
    octa(0, 0.33, 0.60, 0.075, 0.10),
    octa(-0.34, 0.33, 0.48, 0.06, 0.085),
    octa(0.34, 0.33, 0.48, 0.06, 0.085),
  ]);
  // Fur collar with ermine spots.
  c.part('collar', 'torso', [0, 0.94, 0.0], 'cream', [
    [new THREE.TorusGeometry(0.58, 0.27, 14, 30), 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 0.92],
  ]);
  c.part('collar', 'torso', [0, 0.94, 0.0], 'dark', [
    sph(-0.30, 0.10, 0.44, 0.055, 0.075, 0.04),
    sph(0.05, 0.14, 0.50, 0.055, 0.075, 0.04),
    sph(0.38, 0.08, 0.40, 0.055, 0.075, 0.04),
  ]);
  // Shadow beard under the grin.
  c.part('beard', 'torso', [0, 0.76, 0.56], 'dark', [
    cone(0, -0.30, 0.02, 0.45, 0.80, Math.PI - 0.22, 0, 0, 0.55),
    cone(-0.30, -0.17, -0.02, 0.26, 0.60, Math.PI - 0.15, 0, 0.28, 0.5),
    cone(0.30, -0.17, -0.02, 0.26, 0.60, Math.PI - 0.15, 0, -0.28, 0.5),
  ]);
  addEnemyFace(c, {
    eyeY: 1.16, eyeZ: 0.54, eyeX: 0.22, eyeR: 0.145, eyeRole: 'glow',
    browTilt: -0.5, pupil: true, socket: true, browY: 1.34,
    mouth: [tube([[-0.14, 1.01, 0.58], [0, 0.95, 0.61], [0.14, 1.01, 0.58]], 0.021)],
    fangs: [
      cone(-0.10, 0.94, 0.58, 0.034, 0.13, Math.PI),
      cone(0.10, 0.94, 0.58, 0.034, 0.13, Math.PI),
      cone(-0.045, 0.94, 0.59, 0.028, 0.10),
      cone(0.045, 0.94, 0.59, 0.028, 0.10),
    ],
  });
  // Armored shoulders, big arms, blunt claws.
  for (const s of [-1, 1]) {
    c.add('torso', 'extra', [sph(s * 0.62, 0.96, 0, 0.35, 0.31, 0.36)]);
    c.add('torso', 'gold', [torus(s * 0.62, 0.96, 0, 0.34, 0.055, 0, 0, s * 0.5, 3.6)]);
    const slot = s < 0 ? 'armL' : 'armR';
    c.add(slot, 'body', [
      capsule(s * 0.10, -0.24, 0, 0.165, 0.44, 0, 0, s * 0.20),
      sph(s * 0.19, -0.52, 0.06, 0.19, 0.175, 0.20),
    ]);
    c.add(slot, 'gold', [torus(s * 0.155, -0.40, 0.03, 0.155, 0.032, 1.35, 0, s * 0.2)]);
    c.add(slot, 'cream', [-0.11, 0, 0.11].map((dx) =>
      cone(s * 0.19 + dx, -0.66, 0.16, 0.05, 0.17, 2.25, 0, dx * 1.5)));
    c.add(s < 0 ? 'legL' : 'legR', 'dark', [
      cyl(0, -0.09, 0, 0.18, 0.20, 0.34),
      sph(0, -0.22, 0.07, 0.23, 0.105, 0.29),
    ]);
  }
  // Spiked mace-scepter in the right paw.
  c.part('weapon', 'armR', [0.20, -0.54, 0.08], 'gold', [
    cyl(0, -0.20, 0.03, 0.06, 0.07, 0.68, 0.35),
    sph(0, -0.62, 0.16, 0.34, 0.34, 0.34),
    cone(0, -1.00, 0.22, 0.12, 0.34, Math.PI - 0.35),
    cone(-0.33, -0.62, 0.16, 0.11, 0.32, 0, 0, 1.35),
    cone(0.33, -0.62, 0.16, 0.11, 0.32, 0, 0, -1.35),
    cone(0, -0.30, 0.16, 0.11, 0.30),
  ]);
  c.part('weapon', 'armR', [0.20, -0.54, 0.08], 'gem', [octa(0, -0.62, 0.47, 0.15, 0.21)]);
  // Big horned crown with red gem (falls on death).
  const crownSpecs: GeoSpec[] = [cyl(0, 0, 0, 0.44, 0.38, 0.28)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    crownSpecs.push(cone(Math.cos(a) * 0.36, 0.34, Math.sin(a) * 0.36, 0.14, 0.50));
  }
  crownSpecs.push(
    cone(-0.58, 0.16, 0, 0.14, 0.58, 0, 0, 0.85),
    cone(0.58, 0.16, 0, 0.14, 0.58, 0, 0, -0.85),
  );
  c.part('crown', 'headwear', [0, 0.08, 0], 'gold', crownSpecs);
  c.part('crown', 'headwear', [0, 0.08, 0], 'gem', [octa(0, 0.02, 0.46, 0.17, 0.25)]);
  c.part('crown', 'headwear', [0, 0.08, 0], 'dark', [sph(0, 0.10, 0, 0.30, 0.12, 0.30)]);
  // Spiked-ball tail.
  c.add('tail', 'dark', [
    capsule(0, 0.02, -0.22, 0.11, 0.36, 1.25),
    sph(0, 0.10, -0.48, 0.20, 0.20, 0.20),
    cone(0, 0.30, -0.48, 0.06, 0.18),
    cone(-0.20, 0.10, -0.48, 0.055, 0.16, 0, 0, 1.4),
    cone(0.20, 0.10, -0.48, 0.055, 0.16, 0, 0, -1.4),
  ]);
  c.part('tailTip', 'tail', [0, 0.10, -0.70], 'gold', [octa(0, 0, 0, 0.09, 0.13)]);
}

const ENEMY_STRUCTURES = new Map<EnemyArchetype, EnemyStructure>();

/**
 * Visual-only enemy scale. The battle camera sits far out (portrait
 * frustum 23), so at the old 1.1 scale a Shadowling was ~50px tall on a
 * phone and its ears/claws/face vanished into a plain blob, even though
 * the dev lineup (closer, facing camera) looked fine. Enemies now stand
 * clearly larger than the player plush; gameplay radius/hitbox/timing
 * in enemyData are untouched.
 */
export function enemyVisualScale(
  archetype: EnemyArchetype | undefined,
  isBoss: boolean,
  isBossScaled: boolean,
): number {
  if (isBoss || archetype === EnemyArchetype.BOSS) return 2.18;
  if (archetype === EnemyArchetype.ELITE) return 1.62;
  if (archetype === EnemyArchetype.TANK) return 1.56;
  if (isBossScaled) return 1.74;
  if (archetype) return 1.46;
  return 1.0;
}

function getEnemyStructure(archetype: EnemyArchetype): EnemyStructure {
  const cached = ENEMY_STRUCTURES.get(archetype);
  if (cached) return cached;
  const c = new EnemyCollector();
  let structure: EnemyStructure;
  switch (archetype) {
    case EnemyArchetype.RANGED:
      buildGloomWisp(c);
      structure = {
        palette: {
          body: '#6d4fc2', dark: '#33235e', cream: '#d9c8ff', accent: '#2fd4f5',
          extra: '#3a2d57', gold: '#f2c14e', glow: '#7fdcff', gem: '#9be7ff',
          white: '#ffffff', ghost: '#7be0ff',
        },
        pattern: 'swirl',
        anchors: { armX: 0.36, armY: 0.88, armZ: 0.10, legX: 0.16, legY: 0.2, legZ: 0.05 },
        slotPos: { ears: [0, 1.04, 0], headwear: [0, 1.16, 0], tail: [0, 0.50, -0.05] },
        ...c.build(), shadowScale: 0.62, shadowOpacity: 0.26,
      };
      break;
    case EnemyArchetype.TANK:
      buildBramblePuff(c);
      structure = {
        palette: {
          body: '#4da33a', dark: '#2f5226', cream: '#f2e3b3', accent: '#5ee06e',
          extra: '#6b4a2f', gold: '#f2c14e', glow: '#c8f7a8', gem: '#62d672',
          white: '#fffaf0', ghost: '#62d672',
        },
        pattern: 'bark',
        anchors: { armX: 0.58, armY: 0.64, armZ: 0.02, legX: 0.34, legY: 0.20, legZ: 0.06 },
        slotPos: { ears: [0, 1.10, -0.02], tail: [0, 0.42, -0.50] },
        ...c.build(), shadowScale: 1.0, shadowOpacity: 0.4,
      };
      break;
    case EnemyArchetype.ELITE:
      buildEclipseNoble(c);
      structure = {
        palette: {
          body: '#4a3790', dark: '#1d1540', cream: '#f0e8ff', accent: '#ff5ec4',
          extra: '#cfc4e8', gold: '#f2c14e', glow: '#ffe9a8', gem: '#ff78c8',
          white: '#f4f7ff', ghost: '#ff78c8',
        },
        pattern: 'stars',
        anchors: { armX: 0.35, armY: 1.00, armZ: 0.04, legX: 0.16, legY: 0.24, legZ: 0.05 },
        slotPos: { ears: [0, 1.57, 0], headwear: [0, 1.61, 0], back: [0, 0, 0], tail: [0, 0, 0] },
        ...c.build(), shadowScale: 0.72, shadowOpacity: 0.32,
      };
      break;
    case EnemyArchetype.BOSS:
      buildKingUmbra(c);
      structure = {
        palette: {
          body: '#6d3fb0', dark: '#2d1747', cream: '#f8f3eb', accent: '#ff62b0',
          extra: '#38205e', gold: '#f2c14e', glow: '#ffd23e', gem: '#e23a4e',
          white: '#fffaf0', ghost: '#ff62b0',
        },
        pattern: 'ermine',
        anchors: { armX: 0.56, armY: 0.80, armZ: 0.04, legX: 0.38, legY: 0.26, legZ: 0.06 },
        slotPos: { headwear: [0, 1.34, 0], tail: [0, 0.42, -0.52] },
        ...c.build(), shadowScale: 1.05, shadowOpacity: 0.5,
      };
      break;
    default:
      buildShadowling(c);
      structure = {
        palette: {
          body: '#7e40d8', dark: '#2e1b4d', cream: '#f7e8c8', accent: '#ff4fd8',
          extra: '#452a6e', gold: '#f2c14e', glow: '#ffe3ff', gem: '#ff4fd8',
          white: '#fffaf0', ghost: '#b95cff',
        },
        pattern: 'streak',
        anchors: { armX: 0.43, armY: 0.64, armZ: 0.05, legX: 0.18, legY: 0.17, legZ: 0.08 },
        slotPos: { ears: [0, 1.04, 0], tail: [0, 0.44, -0.38] },
        ...c.build(), shadowScale: 0.78, shadowOpacity: 0.36,
      };
      break;
  }
  ENEMY_STRUCTURES.set(archetype, structure);
  return structure;
}

/** Large procedural body pattern, shared per archetype (grayscale-safe). */
const ENEMY_PATTERN_TEXTURES = new Map<string, THREE.CanvasTexture>();
function getEnemyPatternTexture(kind: EnemyStructure['pattern']): THREE.CanvasTexture {
  const cached = ENEMY_PATTERN_TEXTURES.get(kind);
  if (cached) return cached;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(40,30,60,0.15)';
  ctx.fillStyle = 'rgba(40,30,60,0.13)';
  ctx.lineWidth = 17;
  ctx.lineCap = 'round';
  if (kind === 'streak') {
    for (let i = -2; i < 7; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 52, size + 10);
      ctx.lineTo(i * 52 + 90, -10);
      ctx.stroke();
    }
  } else if (kind === 'swirl') {
    for (const [cx, cy] of [[64, 64], [192, 150], [70, 205], [205, 40]] as const) {
      for (let r = 12; r <= 44; r += 16) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, r * 0.12, r * 0.12 + Math.PI * 1.45);
        ctx.stroke();
      }
    }
  } else if (kind === 'bark') {
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      for (let y = 0; y <= size; y += 16) {
        const x = 24 + i * 44 + Math.sin(y * 0.05 + i * 2.1) * 9;
        if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (const [cx, cy] of [[58, 80], [168, 170], [220, 60]] as const) {
      ctx.beginPath(); ctx.ellipse(cx, cy, 17, 24, 0.3, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    // stars / ermine: big four-point stars and dots, readable in grayscale.
    const star = (cx: number, cy: number, r: number): void => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const rad = i % 2 === 0 ? r : r * 0.36;
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    };
    star(58, 62, 30); star(188, 128, 36); star(76, 202, 26); star(216, 222, 24);
    for (const [cx, cy] of [[140, 44], [36, 140], [150, 196]] as const) {
      ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
    }
    if (kind === 'stars') {
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(196, 52, 26, 0.7, 5.4); ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  ENEMY_PATTERN_TEXTURES.set(kind, tex);
  return tex;
}

/**
 * Thick cartoon outline for enemy masses. Battle camera is far out, so
 * without a dark rim each plush melts into one colored blob; the rim
 * keeps ears/claws/collar/crown silhouettes separate from the pale
 * arena floor and from each other in a cluster. Same merged geometry,
 * vertices pushed along normals, back faces only.
 */
let enemyOutlineMat: THREE.MeshBasicMaterial | null = null;
function getEnemyOutlineMaterial(): THREE.MeshBasicMaterial {
  if (enemyOutlineMat) return enemyOutlineMat;
  const mat = new THREE.MeshBasicMaterial({ color: 0x20102e, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n transformed += normalize(normal) * 0.045;',
    );
  };
  mat.customProgramCacheKey = () => 'enemy-outline';
  enemyOutlineMat = mat;
  return mat;
}

export function buildPlushShadowlingRig(
  plushTextures: PlushTextureSet,
  shadowTexture: THREE.CanvasTexture,
  isBossScaled = false,
  archetype: EnemyArchetype = EnemyArchetype.MELEE,
): ModularPlushRig {
  const isBoss = archetype === EnemyArchetype.BOSS;
  const isElite = archetype === EnemyArchetype.ELITE;
  const structure = getEnemyStructure(archetype);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Fresh materials per rig (hurt flash), shared merged geometries.
  const materials = new Map<EnemyRole, THREE.MeshStandardMaterial>();
  const materialFor = (role: EnemyRole): THREE.MeshStandardMaterial => {
    let mat = materials.get(role);
    if (mat) return mat;
    const hex = structure.palette[role];
    if (role === 'gold') {
      mat = new THREE.MeshStandardMaterial({
        color: hex, roughness: 0.26, metalness: 0.82,
        emissive: 0x6b4505, emissiveIntensity: 0.24,
      });
    } else if (role === 'glow' || role === 'gem') {
      mat = new THREE.MeshStandardMaterial({
        color: hex, roughness: 0.2,
        emissive: new THREE.Color(hex), emissiveIntensity: role === 'gem' ? 0.75 : 0.55,
      });
    } else if (role === 'ghost') {
      mat = new THREE.MeshStandardMaterial({
        color: hex, roughness: 0.4, transparent: true, opacity: 0.55,
        emissive: new THREE.Color(hex), emissiveIntensity: 0.35, depthWrite: false,
      });
    } else {
      mat = makePlushMaterial(hex, plushTextures);
      if (role === 'body') {
        mat.map = getEnemyPatternTexture(structure.pattern);
        mat.needsUpdate = true;
        if (archetype === EnemyArchetype.RANGED) mat.transparent = true;
      }
    }
    materials.set(role, mat);
    return mat;
  };

  const slotGroups = {} as Record<EnemySlot, THREE.Group>;
  (Object.keys({
    torso: 1, eyes: 1, mouth: 1, armL: 1, armR: 1, legL: 1, legR: 1,
    ears: 1, headwear: 1, accessory: 1, back: 1, tail: 1,
  }) as EnemySlot[]).forEach((slot) => {
    const group = new THREE.Group();
    const pos = structure.slotPos[slot];
    if (pos) group.position.set(pos[0], pos[1], pos[2]);
    slotGroups[slot] = group;
    bodyGroup.add(group);
  });
  const anchors = structure.anchors;
  slotGroups.armL.position.set(-anchors.armX, anchors.armY, anchors.armZ);
  slotGroups.armR.position.set(anchors.armX, anchors.armY, anchors.armZ);
  slotGroups.legL.position.set(-anchors.legX, anchors.legY, anchors.legZ);
  slotGroups.legR.position.set(anchors.legX, anchors.legY, anchors.legZ);

  const addMeshes = (
    parent: THREE.Group,
    meshes: Array<[EnemyRole, THREE.BufferGeometry]>,
    outline = true,
  ): void => {
    meshes.forEach(([role, geo]) => {
      const mesh = new THREE.Mesh(geo, materialFor(role));
      mesh.userData.ownedGeo = false; // cached/shared per archetype
      mesh.userData.ownedMat = true;
      mesh.castShadow = role !== 'ghost';
      mesh.receiveShadow = true;
      parent.add(mesh);
      // No rim on glow/gem/ghost (they pop on their own) and none on the
      // Gloom's translucent body (the dark shell would show through it).
      const rim = outline && role !== 'ghost' && role !== 'glow' && role !== 'gem'
        && !(archetype === EnemyArchetype.RANGED && role === 'body');
      if (rim) {
        const shell = new THREE.Mesh(geo, getEnemyOutlineMaterial());
        shell.userData.ownedGeo = false;
        shell.userData.ownedMat = false;
        parent.add(shell);
      }
    });
  };
  (Object.entries(structure.slots) as Array<[EnemySlot, Array<[EnemyRole, THREE.BufferGeometry]>]>)
    .forEach(([slot, meshes]) => addMeshes(slotGroups[slot], meshes, slot !== 'eyes' && slot !== 'mouth'));

  const enemyParts: Record<string, THREE.Object3D> = {};
  Object.entries(structure.parts).forEach(([name, part]) => {
    const group = new THREE.Group();
    group.position.set(part.pos[0], part.pos[1], part.pos[2]);
    group.userData.basePos = group.position.clone();
    group.userData.baseRotZ = name === 'crown' && isBoss ? 0.10 : 0;
    group.rotation.z = group.userData.baseRotZ as number;
    addMeshes(group, part.meshes);
    slotGroups[part.parent].add(group);
    enemyParts[name] = group;
  });

  // Soft blush cheeks keep them plush-cute even while menacing.
  const cheekMat = new THREE.MeshBasicMaterial({
    map: plushTextures.cheekBlush, transparent: true, opacity: 0.5, depthWrite: false,
  });
  const cheekY = archetype === EnemyArchetype.ELITE ? 1.22
    : archetype === EnemyArchetype.BOSS ? 1.0
    : archetype === EnemyArchetype.TANK ? 0.74
    : archetype === EnemyArchetype.RANGED ? 0.95 : 0.72;
  const cheekZ = archetype === EnemyArchetype.TANK ? 0.52
    : archetype === EnemyArchetype.BOSS ? 0.52
    : archetype === EnemyArchetype.ELITE ? 0.27 : 0.38;
  const cheekX = archetype === EnemyArchetype.TANK || archetype === EnemyArchetype.BOSS ? 0.34 : 0.27;
  [-cheekX, cheekX].forEach((cx) => {
    const cheek = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.11), cheekMat);
    cheek.userData.ownedGeo = true;
    cheek.userData.ownedMat = false;
    cheek.position.set(cx, cheekY, cheekZ);
    cheek.rotation.y = cx < 0 ? -0.35 : 0.35;
    slotGroups.torso.add(cheek);
  });

  const flameParts: THREE.Object3D[] = [];
  ['tailTip', 'hoodTip'].forEach((name) => {
    if (enemyParts[name]) flameParts.push(enemyParts[name]);
  });

  let orbitStars: THREE.Group | undefined;
  let auraRing: THREE.Mesh | undefined;
  if (isBoss) {
    orbitStars = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const starMat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffc84a : 0xff62b0 });
      const star = markOwned(new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), starMat));
      star.scale.y = 1.5;
      star.position.set(Math.cos(a) * 1.38, 1.55 + (i % 2) * 0.5, Math.sin(a) * 1.38);
      orbitStars.add(star);
    }
    root.add(orbitStars);
  }
  if (isBoss || isElite) {
    const auraMat = new THREE.MeshBasicMaterial({
      color: isBoss ? 0xff5ec0 : 0xffc857,
      transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false,
    });
    auraRing = markOwned(new THREE.Mesh(
      new THREE.RingGeometry(isBoss ? 1.18 : 0.72, isBoss ? 1.42 : 0.88, 36), auraMat,
    ));
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.04;
    root.add(auraRing);
  }

  const rigScale = enemyVisualScale(archetype, isBoss, isBossScaled);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture, transparent: true,
    opacity: structure.shadowOpacity, depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(0.76, 24), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  contactShadow.scale.setScalar(rigScale * structure.shadowScale);
  root.add(contactShadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: isBoss ? 0xff4c98 : isElite ? 0xffc857 : 0xc07dff,
    transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
  });
  const telegraphRing = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.0, 32), ringMat);
  telegraphRing.rotation.x = -Math.PI / 2;
  telegraphRing.position.y = 0.045;
  telegraphRing.visible = false;
  root.add(telegraphRing);

  const bodyMat = materialFor('body');
  return {
    root,
    bodyGroup,
    bodySlot: slotGroups.torso,
    faceSlot: slotGroups.torso,
    eyesSlot: slotGroups.eyes,
    mouthSlot: slotGroups.mouth,
    cheeksSlot: slotGroups.torso,
    leftArmSlot: slotGroups.armL,
    rightArmSlot: slotGroups.armR,
    leftLegSlot: slotGroups.legL,
    rightLegSlot: slotGroups.legR,
    earsSlot: slotGroups.ears,
    headwearSlot: slotGroups.headwear,
    costumeSlot: slotGroups.torso,
    accessorySlot: slotGroups.accessory,
    backSlot: slotGroups.back,
    effectsSlot: slotGroups.accessory,
    contactShadow,
    telegraphRing,
    auraRing,
    orbitStars,
    flashMaterials: [bodyMat],
    baseEmissiveColors: [bodyMat.emissive.clone()],
    baseEmissiveIntensities: [bodyMat.emissiveIntensity],
    flameParts,
    tailGroup: slotGroups.tail,
    animState: makeDefaultAnimState(),
    enemyArchetype: archetype,
    enemyParts,
    slotAnchors: anchors,
    motionGeom: computeMotionGeom(bodyGroup),
    currentExpression: 'angry',
    triggerSwapPop: () => {},
    applyCustomization: () => {},
    dispose: () => {
      bodyGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.userData.ownedGeo) m.geometry.dispose();
        }
      });
      materials.forEach((mat) => mat.dispose());
      cheekMat.dispose();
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
 * Showcase animation updater for all 20 plush animations. The classic ten
 * keep their exponential blend; the new motions (roll/spin/flip/...) are
 * sampled directly by cycle time so full rotations stay crisp, with a
 * 120ms cross-fade from the previous pose on every switch.
 */
export function animatePlushShowcase(
  rig: ModularPlushRig,
  anim: PlushAnimationState,
  time: number,
  dt = 0.016,
  yaw = 0,
): void {
  const s = rig.animState;
  if (s.showcaseAnim !== anim) {
    s.transFrom = { ...s.lastPose };
    s.transT = 0;
    s.showcaseAnim = anim;
    s.showcaseStart = time;
    // Seed the classic blend state from the pose we are leaving.
    s.posY = s.lastPose.lift;
    s.posZ = s.lastPose.fwd;
    s.rotX = wrapAngle(s.lastPose.pitch);
    s.rotZ = s.lastPose.tilt;
    s.scaleX = s.lastPose.scaleX;
    s.scaleY = s.lastPose.scaleY;
    s.scaleZ = s.lastPose.scaleZ;
    s.lArmX = s.lastPose.lArmX;
    s.rArmX = s.lastPose.rArmX;
    s.lArmZ = s.lastPose.lArmZ;
    s.rArmZ = s.lastPose.rArmZ;
    s.lLegX = s.lastPose.lLegX;
    s.rLegX = s.lastPose.rLegX;
    s.earTilt = s.lastPose.earTilt;
    s.tailWag = s.lastPose.tailWag;
  }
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
    default:
      break; // new motions are sampled directly below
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

  const studioPose = sampleStudioMotion(anim, time - s.showcaseStart, rig.motionGeom);
  let finalPose: MotionPose = studioPose ?? {
    ...neutralPose(),
    pitch: s.rotX,
    tilt: s.rotZ,
    lift: s.posY,
    fwd: s.posZ,
    scaleX: s.scaleX,
    scaleY: s.scaleY,
    scaleZ: s.scaleZ,
    lArmX: s.lArmX,
    rArmX: s.rArmX,
    lArmZ: s.lArmZ,
    rArmZ: s.rArmZ,
    lLegX: s.lLegX,
    rLegX: s.rLegX,
    earTilt: s.earTilt,
    tailWag: s.tailWag,
  };
  if (s.transFrom && s.transT < 0.12) {
    s.transT = Math.min(0.12, s.transT + dt);
    const blend = clamp01(s.transT / 0.12);
    finalPose = lerpPose(s.transFrom, finalPose, blend * blend * (3 - 2 * blend));
    if (s.transT >= 0.12) s.transFrom = null;
  }
  finalPose = {
    ...finalPose,
    scaleX: finalPose.scaleX * popMulX,
    scaleY: finalPose.scaleY * popMulY,
    scaleZ: finalPose.scaleZ * popMulX,
  };
  applyBodyPose(rig, yaw, finalPose, 1, dt);

  // Dizzy/stretch squeeze the eyes shut; otherwise natural gentle blink.
  if (anim === 'dizzy') {
    rig.eyesSlot.scale.set(1.15, 0.3, 1);
  } else if (anim === 'stretch') {
    rig.eyesSlot.scale.set(1, 0.25, 1);
  } else if (rig.currentExpression !== 'sleepy') {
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

/* ------------------------------------------------------------------ */
/* Enemy poses: one rhythm per archetype, visual only.                 */
/* Priority stays death > hurt > attack/windup > special > move/idle.  */
/* ------------------------------------------------------------------ */

function enemyStrikeAmount(unit: UnitSnapshot): number {
  if (unit.state === UnitState.ATTACKING) return 1;
  if (unit.state === UnitState.RECOVERY) {
    return Math.min(1, Math.max(0, unit.stateTimer / 0.3));
  }
  return 0;
}

function sampleEnemyPose(
  archetype: EnemyArchetype,
  unit: UnitSnapshot,
  time: number,
): MotionPose {
  const phase = (hashUnitId(unit.id) / 1000) * Math.PI * 2;
  const t = time + phase;
  const p = clamp01(unit.windupProgress);
  const wind = p * p * (3 - 2 * p);
  const s = enemyStrikeAmount(unit);
  const pose = neutralPose();

  if (unit.state === UnitState.HURT) {
    switch (archetype) {
      case EnemyArchetype.RANGED:
        return { ...pose, lift: 0.09, pitch: -0.18, tilt: -0.16, scaleX: 0.84, scaleY: 0.88, scaleZ: 0.84, lArmZ: -0.7, rArmZ: 0.7, earTilt: 0.3 };
      case EnemyArchetype.TANK:
        return { ...pose, pitch: -0.05, tilt: 0.05, scaleX: 1.07, scaleY: 0.93, scaleZ: 1.07, earTilt: 0.18 };
      case EnemyArchetype.ELITE:
        return { ...pose, pitch: 0.24, tilt: 0.1, scaleX: 0.96, scaleY: 0.97, scaleZ: 0.96, lArmZ: -0.8, rArmZ: 0.8, earTilt: 0.22 };
      case EnemyArchetype.BOSS:
        return { ...pose, pitch: -0.09, tilt: 0.06, scaleX: 1.08, scaleY: 0.92, scaleZ: 1.08, lArmZ: -0.45, rArmZ: 0.45, mouthOpen: 0.4 };
      default:
        return { ...pose, pitch: -0.22, tilt: 0.2, scaleX: 1.26, scaleY: 0.72, scaleZ: 1.26, lArmZ: -1.0, rArmZ: 1.0, earTilt: 0.35, tailWag: 0.5 };
    }
  }

  if (unit.state === UnitState.WINDUP) {
    const tremble = Math.sin(time * 42 + phase) * 0.012 * wind;
    switch (archetype) {
      case EnemyArchetype.RANGED: // stretch tall, orb rises and swells
        return { ...pose, lift: 0.17 * wind, pitch: -0.16 * wind, side: tremble, scaleX: 1 - 0.13 * wind, scaleY: 1 + 0.19 * wind, scaleZ: 1 - 0.13 * wind, lArmX: -1.7 * wind, rArmX: -1.7 * wind, lArmZ: -0.35 * wind, rArmZ: 0.35 * wind, earTilt: -0.28 * wind, tailWag: Math.sin(t * 9) * 0.2 * wind };
      case EnemyArchetype.TANK: // press wide, shield arms crossed, thorns up
        return { ...pose, pitch: 0.13 * wind, side: tremble, scaleX: 1 + 0.23 * wind, scaleY: 1 - 0.19 * wind, scaleZ: 1 + 0.14 * wind, lArmX: -1.15 * wind, rArmX: -1.15 * wind, lArmZ: 0.42 * wind, rArmZ: -0.42 * wind, earTilt: -0.22 * wind };
      case EnemyArchetype.ELITE: // collar flares, rapier raised, cape umbrella
        return { ...pose, lift: 0.11 * wind, pitch: -0.13 * wind, scaleX: 1 + 0.05 * wind, scaleY: 1 + 0.07 * wind, scaleZ: 1 + 0.05 * wind, rArmX: -2.45 * wind, rArmLift: 0.26 * wind, lArmZ: -1.05 * wind, lArmLift: 0.14 * wind, earTilt: -0.14 * wind, accessoryFlare: 0.08 * wind };
      case EnemyArchetype.BOSS: // mace overhead two-handed, beard/collar swell
        return { ...pose, pitch: -0.24 * wind, side: tremble * 1.6, scaleX: 1 + 0.09 * wind, scaleY: 1 + 0.08 * wind, scaleZ: 1 + 0.09 * wind, rArmX: -2.6 * wind, rArmLift: 0.3 * wind, lArmX: -2.15 * wind, lArmLift: 0.22 * wind, mouthOpen: wind, accessoryFlare: 0.07 * wind };
      default: // crouch low, claws pulled back, tail arrow up
        return { ...pose, lift: -0.03 * wind, pitch: 0.30 * wind, side: tremble, scaleX: 1 + 0.15 * wind, scaleY: 1 - 0.23 * wind, scaleZ: 1 + 0.17 * wind, lArmX: 0.95 * wind, rArmX: 0.95 * wind, lArmZ: -0.55 * wind, rArmZ: 0.55 * wind, earTilt: -0.32 * wind, tailWag: Math.sin(t * 11) * 0.16 * wind };
    }
  }

  if (unit.state === UnitState.ATTACKING || unit.state === UnitState.RECOVERY) {
    switch (archetype) {
      case EnemyArchetype.RANGED: // throw the orb, recoil backward
        return { ...pose, lift: 0.07 * s, pitch: 0.28 * s, fwd: -0.13 * s, scaleX: 1 - 0.06 * s, scaleY: 1 + 0.08 * s, scaleZ: 1 - 0.06 * s, lArmX: -1.95 * s, rArmX: -1.95 * s, earTilt: 0.24 * s, tailWag: 0.4 * s };
      case EnemyArchetype.TANK: // two-arm ground slam, leaves flop
        return { ...pose, lift: -0.035 * s, pitch: 0.44 * s, fwd: 0.08 * s, scaleX: 1 + 0.19 * s, scaleY: 1 - 0.19 * s, scaleZ: 1 + 0.15 * s, lArmX: -0.45 * s, rArmX: -0.45 * s, lArmZ: -0.3 * s, rArmZ: 0.3 * s, earTilt: 0.38 * s };
      case EnemyArchetype.ELITE: // rapier thrust in a straight line
        return { ...pose, lift: 0.05 * s, pitch: 0.32 * s, fwd: 0.27 * s, scaleX: 0.94 + 0.06 * (1 - s), scaleY: 1 + 0.04 * s, scaleZ: 1 + 0.12 * s, rArmX: -1.58 * s, lArmX: 0.75 * s, lArmZ: -0.5 * s, earTilt: 0.12 * s };
      case EnemyArchetype.BOSS: // mace slam, whole body behind it
        return { ...pose, pitch: 0.40 * s, fwd: 0.10 * s, side: Math.sin(time * 46) * 0.014 * s, scaleX: 1 + 0.13 * s, scaleY: 1 - 0.13 * s, scaleZ: 1 + 0.11 * s, rArmX: -0.72 * s, lArmX: -0.52 * s, mouthOpen: 0.65 * s, earTilt: 0.15 * s };
      default: // pounce with a crossed claw sweep
        return { ...pose, lift: 0.11 * s, pitch: 0.47 * s, fwd: 0.23 * s, scaleX: 0.9 + 0.1 * (1 - s), scaleY: 1 + 0.09 * s, scaleZ: 1 + 0.13 * s, lArmX: -1.85 * s, rArmX: -1.85 * s, lArmZ: 0.72 * s, rArmZ: -0.72 * s, earTilt: -0.2 * s, tailWag: -0.35 * s };
    }
  }

  if (unit.state === UnitState.MOVING) {
    const freq = archetype === EnemyArchetype.MELEE ? 7.2
      : archetype === EnemyArchetype.TANK ? 4.4
      : archetype === EnemyArchetype.BOSS ? 3.7 : 3.3;
    const stride = unit.walkDistance * freq + phase;
    const swing = Math.sin(stride);
    switch (archetype) {
      case EnemyArchetype.RANGED: // glides tilted, fins flap, tail streams
        return { ...pose, lift: 0.11 + Math.sin(t * 3.1) * 0.045, pitch: 0.31, tilt: Math.sin(t * 2.3) * 0.08, scaleY: 1 + Math.sin(t * 3.1) * 0.03, lArmX: 0.55, rArmX: 0.55, lArmZ: -0.4 + Math.sin(t * 6) * 0.18, rArmZ: 0.4 - Math.sin(t * 6) * 0.18, earTilt: Math.sin(t * 6) * 0.16, tailWag: Math.sin(t * 5.2) * 0.42 };
      case EnemyArchetype.TANK: // heavy waddle, stubby stomps
        return { ...pose, lift: Math.abs(Math.sin(stride)) * 0.05, pitch: 0.09, tilt: swing * 0.14, scaleY: 1 - Math.abs(Math.sin(stride)) * 0.04, lLegX: swing * 0.5, rLegX: -swing * 0.5, lArmX: -swing * 0.28, rArmX: swing * 0.28, earTilt: Math.sin(stride * 2) * 0.12, tailWag: swing * 0.18 };
      case EnemyArchetype.ELITE: // smooth glide, cape flowing, tiny steps
        return { ...pose, lift: 0.075 + Math.sin(t * 2.4) * 0.018, pitch: 0.11, tilt: swing * 0.035, lLegX: swing * 0.28, rLegX: -swing * 0.28, lArmX: 0.42, rArmX: 0.42, lArmZ: -0.22, rArmZ: 0.22, earTilt: -0.06, tailWag: Math.sin(t * 2.6) * 0.14 };
      case EnemyArchetype.BOSS: // ponderous steps with a visual thud
        return { ...pose, lift: Math.abs(Math.sin(stride)) * 0.045, pitch: 0.07, tilt: swing * 0.075, side: Math.sin(stride * 2) * 0.013, scaleY: 1 - Math.abs(Math.sin(stride)) * 0.035, lLegX: swing * 0.55, rLegX: -swing * 0.55, lArmX: -swing * 0.38, rArmX: swing * 0.38, tailWag: swing * 0.22 };
      default: // zigzag hops, claws pumping
        return { ...pose, lift: Math.abs(Math.sin(stride)) * 0.15, pitch: 0.24, tilt: swing * 0.07, side: Math.sin(stride * 0.5) * 0.075, scaleY: 1 - Math.abs(Math.cos(stride)) * 0.07, lLegX: swing * 0.75, rLegX: -swing * 0.75, lArmX: -0.5 - swing * 0.55, rArmX: -0.5 + swing * 0.55, earTilt: -0.22, tailWag: Math.sin(t * 8) * 0.3 };
    }
  }

  // IDLE: each enemy breathes at its own tempo (hash-offset per unit).
  switch (archetype) {
    case EnemyArchetype.RANGED:
      return { ...pose, lift: 0.075 + Math.sin(t * 2.2) * 0.05, tilt: Math.sin(t * 1.6) * 0.07, scaleY: 1 + Math.sin(t * 2.2) * 0.035, scaleX: 1 - Math.sin(t * 2.2) * 0.02, lArmZ: -0.25 + Math.sin(t * 3) * 0.12, rArmZ: 0.25 - Math.sin(t * 3) * 0.12, earTilt: Math.sin(t * 4.2) * 0.13, tailWag: Math.sin(t * 3.4) * 0.34 };
    case EnemyArchetype.TANK: {
      const breath = Math.sin(t * 1.45);
      return { ...pose, tilt: Math.sin(t * 0.9) * 0.025, scaleX: 1 + breath * 0.03, scaleY: 1 - breath * 0.025, scaleZ: 1 + breath * 0.03, lArmZ: -0.08 + breath * 0.05, rArmZ: 0.08 - breath * 0.05, earTilt: Math.sin(t * 1.9) * 0.11, tailWag: Math.sin(t * 1.7) * 0.16 };
    }
    case EnemyArchetype.ELITE:
      return { ...pose, lift: 0.045 + Math.sin(t * 1.7) * 0.016, pitch: -0.045, tilt: Math.sin(t * 1.1) * 0.02, lArmZ: -0.18 + Math.sin(t * 1.7) * 0.05, rArmZ: 0.18 - Math.sin(t * 1.7) * 0.05, earTilt: Math.sin(t * 2.1) * 0.05, tailWag: Math.sin(t * 1.3) * 0.1 };
    case EnemyArchetype.BOSS: {
      const breath = Math.sin(t * 1.55);
      return { ...pose, pitch: -0.03, scaleX: 1 + breath * 0.032, scaleY: 1 - breath * 0.026, scaleZ: 1 + breath * 0.032, lArmZ: -0.12 + breath * 0.07, rArmZ: 0.12 - breath * 0.07, tailWag: Math.sin(t * 1.9) * 0.2, mouthOpen: Math.max(0, breath) * 0.12 };
    }
    default: {
      const twitch = Math.pow(Math.max(0, Math.sin(t * 3.1)), 8);
      return { ...pose, lift: Math.abs(Math.sin(t * 2.6)) * 0.035, pitch: 0.07, tilt: Math.sin(t * 1.8) * 0.045, scaleY: 1 + Math.sin(t * 3.4) * 0.025, lArmX: -0.25 + Math.sin(t * 3.4) * 0.14, rArmX: -0.25 - Math.sin(t * 3.4) * 0.14, earTilt: -0.3 * twitch, tailWag: Math.sin(t * 7.2) * 0.38 };
    }
  }
}

function sampleEnemySpawnPose(archetype: EnemyArchetype, t: number): MotionPose {
  const arc = Math.sin(t * Math.PI);
  switch (archetype) {
    case EnemyArchetype.RANGED: // mist condenses into the wisp
      return { ...neutralPose(), lift: 0.32 * (1 - t), scaleX: 0.3 + 0.7 * t, scaleY: 0.3 + 0.7 * t + arc * 0.18, scaleZ: 0.3 + 0.7 * t, tailWag: arc * 0.5 };
    case EnemyArchetype.TANK: // sprouts up from the ground
      return { ...neutralPose(), scaleX: 0.68 + 0.32 * t, scaleY: 0.14 + 0.86 * t, scaleZ: 0.68 + 0.32 * t, earTilt: 0.45 * (1 - t), pitch: 0.14 * (1 - t) };
    case EnemyArchetype.ELITE: // curtain bow, unfolding upright
      return { ...neutralPose(), lift: 0.13 * arc, pitch: 0.88 * (1 - t), scaleX: 0.42 + 0.58 * t, scaleY: 0.75 + 0.25 * t, scaleZ: 0.6 + 0.4 * t, lArmZ: -0.9 * (1 - t), rArmZ: 0.9 * (1 - t) };
    case EnemyArchetype.BOSS: // rises with a roar
      return { ...neutralPose(), pitch: -0.26 * arc, scaleX: 0.52 + 0.48 * t + arc * 0.1, scaleY: 0.52 + 0.48 * t + arc * 0.12, scaleZ: 0.52 + 0.48 * t + arc * 0.1, lArmZ: -1.3 * arc, rArmZ: 1.9 * arc, rArmLift: 0.3 * arc, mouthOpen: arc };
    default: // leaps out of its own shadow puddle
      return { ...neutralPose(), lift: 0.38 * arc, pitch: -0.32 * (1 - t), scaleX: 1.32 - 0.32 * t, scaleY: 0.22 + 0.78 * t + arc * 0.16, scaleZ: 1.32 - 0.32 * t, lArmZ: -0.8 * arc, rArmZ: 0.8 * arc, earTilt: -0.3 * arc };
  }
}

function sampleEnemyDeathPose(archetype: EnemyArchetype, t: number): MotionPose {
  switch (archetype) {
    case EnemyArchetype.RANGED: // dissolves upward into mist
      return { ...neutralPose(), lift: 0.48 * t, pitch: -0.22 * t, tilt: 0.3 * t, scaleX: 1 - 0.78 * t, scaleY: 1 - 0.62 * t, scaleZ: 1 - 0.78 * t, lArmZ: -0.9 * t, rArmZ: 0.9 * t, tailWag: 0.6 * t };
    case EnemyArchetype.TANK: // slumps into a stump, leaves droop
      return { ...neutralPose(), pitch: 0.2 * t, scaleX: 1 + 0.2 * t, scaleY: 1 - 0.45 * t, scaleZ: 1 + 0.16 * t, earTilt: 0.55 * t, lArmX: 0.3 * t, rArmX: 0.3 * t };
    case EnemyArchetype.ELITE: // cape curtain collapses in a bow
      return { ...neutralPose(), lift: 0.06 * Math.sin(t * Math.PI), pitch: 0.98 * t, scaleX: 1 - 0.28 * t, scaleY: 1 - 0.38 * t, scaleZ: 1 - 0.2 * t, lArmZ: -0.7 * t, rArmZ: 0.7 * t, earTilt: 0.3 * t };
    case EnemyArchetype.BOSS: // kneels, crown falls (part animation)
      return { ...neutralPose(), pitch: 0.44 * t, tilt: 0.1 * t, scaleX: 1 + 0.11 * t, scaleY: 1 - 0.24 * t, scaleZ: 1 + 0.09 * t, lArmX: -0.55 * t, rArmX: -0.55 * t, mouthOpen: 0.55 * t };
    default: // melts sideways into a shadow puddle
      return { ...neutralPose(), pitch: 0.16 * t, tilt: 0.34 * t, scaleX: 1 + 0.58 * t, scaleY: Math.max(0.07, 1 - 0.93 * t), scaleZ: 1 + 0.58 * t, lArmZ: -1.1 * t, rArmZ: 1.1 * t, earTilt: 0.4 * t, tailWag: 0.5 * t };
  }
}

/** Orb / halo / crown / collar / cape / beard part animation. */
function animateEnemyParts(
  rig: ModularPlushRig,
  unit: UnitSnapshot,
  time: number,
  special: SpecialFrame | null,
  deathT: number,
  spawnT: number,
): void {
  const parts = rig.enemyParts;
  if (!parts) return;
  const arch = rig.enemyArchetype;
  const wind = unit.state === UnitState.WINDUP ? clamp01(unit.windupProgress) : 0;
  const strike = enemyStrikeAmount(unit);
  const hurt = unit.state === UnitState.HURT;
  const roaring = special?.kind === 'roar' && !special.cancelFrom
    ? Math.sin(clamp01(special.progress) * Math.PI) : 0;
  const spinning = special?.kind === 'spin' && !special.cancelFrom
    ? Math.sin(clamp01(special.progress) * Math.PI) : 0;

  const orb = parts.orb;
  if (orb) {
    const base = orb.userData.basePos as THREE.Vector3;
    let scale = 1 + Math.sin(time * 3.2) * 0.07;
    let dy = Math.sin(time * 2.4) * 0.025;
    let dz = 0;
    if (wind > 0) { scale = 1 + 0.62 * wind; dy += 0.17 * wind; }
    if (strike > 0) { scale = 1 - 0.48 * strike; dz = 0.3 * strike; dy += 0.05 * strike; }
    if (hurt) scale = 0.78 + Math.sin(time * 44) * 0.16;
    if (spinning > 0) { scale = 1 + 0.45 * spinning; dz = 0.12 * spinning; }
    if (deathT > 0) scale = Math.max(0.01, 1 - deathT);
    if (spawnT < 1) scale *= 0.3 + 0.7 * spawnT;
    orb.scale.setScalar(Math.max(0.01, scale));
    orb.position.set(base.x, base.y + dy, base.z + dz);
    orb.rotation.y = time * (1.4 + wind * 5);
  }

  const halo = parts.halo;
  if (halo) {
    halo.rotation.y = time * 1.7 + wind * 5.5 + spinning * 2.5;
    halo.rotation.z = hurt ? 0.38 : deathT * 0.85;
    const hs = 1 + wind * 0.16 - deathT * 0.35;
    halo.scale.setScalar(Math.max(0.05, hs));
  }

  const crown = parts.crown;
  if (crown) {
    const base = crown.userData.basePos as THREE.Vector3;
    const baseRz = crown.userData.baseRotZ as number;
    crown.position.set(
      base.x + deathT * 0.22,
      base.y - deathT * deathT * 0.62 + wind * 0.03,
      base.z + deathT * 0.18,
    );
    crown.rotation.z = baseRz + (hurt ? 0.32 : 0) + deathT * 1.2;
    crown.rotation.x = deathT * 0.55;
    crown.scale.setScalar(1 + wind * 0.07 + roaring * 0.08);
  }

  const collar = parts.collar;
  if (collar) {
    const flare = arch === EnemyArchetype.ELITE
      ? 1 + wind * 0.27 + spinning * 0.2 - (hurt ? 0.16 : 0) - deathT * 0.3
      : 1 + wind * 0.1 + roaring * 0.14 - (hurt ? 0.07 : 0);
    collar.scale.set(flare, 1 + (flare - 1) * 0.6, flare);
  }

  const cape = parts.cape;
  if (cape) {
    cape.rotation.x = -0.08 - wind * 0.55 - spinning * 0.7
      - (unit.state === UnitState.MOVING ? 0.3 : 0) + deathT * 0.5;
    const spread = 1 + wind * 0.38 + spinning * 0.3 - deathT * 0.45;
    cape.scale.set(Math.max(0.2, spread), 1 - deathT * 0.3, 1);
  }

  const beard = parts.beard;
  if (beard) {
    const swell = 1 + wind * 0.28 + roaring * 0.34;
    beard.scale.set(swell, 1 + wind * 0.2 + roaring * 0.26, swell);
  }

  const weapon = parts.weapon;
  if (weapon) {
    weapon.rotation.x = -wind * 0.35 + strike * 0.2;
    weapon.rotation.z = spinning * 0.4;
  }

  if (rig.orbitStars) {
    const os = 1 + wind * 0.12 + roaring * 0.18 - deathT * 0.55;
    rig.orbitStars.scale.setScalar(Math.max(0.05, os));
  }

  // Gloom Wisp body goes translucent when hurt / spawning / dying.
  if (arch === EnemyArchetype.RANGED && rig.flashMaterials[0]) {
    rig.flashMaterials[0].opacity = deathT > 0
      ? Math.max(0.05, 1 - deathT * 0.9)
      : hurt ? 0.68
      : spawnT < 1 ? 0.35 + 0.65 * spawnT
      : 1;
  }
}

export function updatePlushCombatRig(
  rig: ModularPlushRig,
  unit: UnitSnapshot,
  time: number,
  deathDuration: number,
  dt = 0.016,
  special: SpecialFrame | null = null,
  fight: FightFrame | null = null,
): void {
  rig.root.position.set(unit.x, 0, unit.z);

  const baseScale = enemyVisualScale(rig.enemyArchetype, unit.isBoss, unit.isBossScaled);
  const yaw = unit.rotationY;

  if (unit.state === UnitState.DEAD) {
    rig.root.visible = false;
    return;
  }
  rig.root.visible = true;

  if (unit.state === UnitState.SPAWNING) {
    const t = Math.min(1, 1 - unit.stateTimer / (unit.isBoss ? 0.8 : 0.4));
    if (rig.enemyArchetype) {
      applyBodyPose(rig, yaw, sampleEnemySpawnPose(rig.enemyArchetype, t), baseScale, dt);
      animateEnemyParts(rig, unit, time, null, 0, t);
    } else {
      const pop = 0.2 + t * 0.8 + Math.sin(t * Math.PI) * 0.18;
      applyBodyPose(rig, yaw, { ...neutralPose(), scaleX: pop, scaleY: pop, scaleZ: pop }, baseScale, dt);
    }
    rig.contactShadow.scale.setScalar(baseScale * t * (rig.enemyArchetype ? 0.85 : 1));
    return;
  }
  if (unit.state === UnitState.DYING) {
    // Death outranks every special; the fall starts from a clean pose.
    const t = Math.min(1, unit.deathTimer / Math.max(0.05, deathDuration));
    if (rig.enemyArchetype) {
      applyBodyPose(rig, yaw, sampleEnemyDeathPose(rig.enemyArchetype, t), baseScale, dt);
      animateEnemyParts(rig, unit, time, null, t, 1);
      // Shadowling puddle spreads; the others fade with the body.
      const shadowK = rig.enemyArchetype === EnemyArchetype.MELEE
        ? 0.85 + t * 0.5 : Math.max(0.05, 1 - t * 0.85);
      rig.contactShadow.scale.setScalar(baseScale * shadowK);
    } else {
      const shrink = Math.max(0.01, 1 - t * 0.85);
      applyBodyPose(rig, yaw, {
        ...neutralPose(),
        pitch: t * (Math.PI * 0.45),
        lift: (Math.sin(t * Math.PI) * 0.32) / baseScale,
        scaleX: 1 + t * 0.16,
        scaleY: shrink,
        scaleZ: 1 + t * 0.16,
      }, baseScale, dt);
      rig.contactShadow.scale.setScalar(baseScale * (1 - t));
    }
    if (rig.telegraphRing) rig.telegraphRing.visible = false;
    return;
  }
  rig.contactShadow.scale.setScalar(
    baseScale * (rig.enemyArchetype === EnemyArchetype.RANGED ? 0.68
      : rig.enemyArchetype === EnemyArchetype.ELITE ? 0.78
      : rig.enemyArchetype ? 0.92 : 1),
  );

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

  // Base pose per combat state. Enemies sample their archetype rhythm;
  // the player keeps the original values (lift divided by baseScale
  // because applyBodyPose scales it back).
  let poseOut: MotionPose = { ...neutralPose(), tailWag: Math.sin(time * 5.2) * 0.22 };
  if (rig.enemyArchetype && !isCasting) {
    poseOut = sampleEnemyPose(rig.enemyArchetype, unit, time);
  } else if (fight && !isCasting) {
    // Per-character fighting style: stance / locomotion / 3-variant
    // attack combo / hurt recoil. Cast (below) and death/spawn (above)
    // keep priority; battle specials overlay idle/move further down.
    poseOut = samplePlayerFightPose(unit, fight, time);
  } else if (isCasting) {
    // Badass power-up crouch -> heroic upward leap right before detonation!
    if (castP < 0.72) {
      const c = castP / 0.72;
      poseOut = {
        ...poseOut,
        side: (Math.sin(time * 48) * 0.045 * c) / baseScale,
        lift: (c * 0.14) / baseScale,
        pitch: -0.26 * c,
        scaleX: 1 + c * 0.22,
        scaleY: 1 - c * 0.16,
        scaleZ: 1 + c * 0.22,
        lArmX: -2.25 * c, rArmX: -2.25 * c,
        lArmZ: -0.4 * c, rArmZ: 0.4 * c,
      };
    } else {
      const launch = (castP - 0.72) / 0.28;
      poseOut = {
        ...poseOut,
        lift: (0.14 + Math.sin(launch * Math.PI * 0.5) * 1.15) / baseScale,
        pitch: -0.15 + launch * 0.42,
        scaleX: 0.86, scaleY: 1.28, scaleZ: 0.88,
        lArmX: -2.4, rArmX: -2.4,
        lArmZ: -0.55, rArmZ: 0.55,
      };
    }
  } else if (unit.state === UnitState.MOVING) {
    const stride = unit.walkDistance * 5.8;
    const hop = Math.abs(Math.sin(stride));
    poseOut = {
      ...poseOut,
      lift: (hop * 0.16) / baseScale,
      pitch: 0.12,
      lLegX: Math.sin(stride) * 0.55,
      rLegX: -Math.sin(stride) * 0.55,
      lArmX: -Math.sin(stride) * 0.4,
      rArmX: Math.sin(stride) * 0.4,
    };
  } else if (unit.state === UnitState.WINDUP) {
    const p = unit.windupProgress;
    poseOut = {
      ...poseOut,
      lift: (p * 0.14) / baseScale,
      pitch: -0.26 * p,
      scaleX: 1 + p * 0.18,
      scaleY: 1 - p * 0.13,
      scaleZ: 1 + p * 0.18,
      lArmX: -1.45 * p, rArmX: -1.45 * p,
    };
  } else if (unit.state === UnitState.ATTACKING || unit.state === UnitState.RECOVERY) {
    const isStrike = unit.state === UnitState.ATTACKING;
    poseOut = {
      ...poseOut,
      pitch: isStrike ? 0.34 : 0.06,
      scaleX: isStrike ? 0.86 : 1.0,
      scaleY: isStrike ? 1.18 : 1.0,
      scaleZ: isStrike ? 1.12 : 1.0,
    };
  } else if (unit.state === UnitState.HURT) {
    poseOut = { ...poseOut, scaleX: 1.22, scaleY: 0.78, scaleZ: 1.22 };
  } else {
    const breathe = Math.sin(time * 2.6 + unit.x * 0.4);
    poseOut = {
      ...poseOut,
      lift: (Math.abs(breathe) * 0.04) / baseScale,
      scaleX: 1 + breathe * 0.025,
      scaleY: 1 - breathe * 0.02,
      scaleZ: 1 + breathe * 0.025,
    };
  }

  // Visual special overlay. Priority: death > hurt > cast > attack/windup
  // > special > locomotion > idle. An active special replaces the moving
  // hop / idle breathe; an interrupted one blends out over the real pose
  // in ~100ms without delaying it.
  if (special?.cancelFrom) {
    const cancelPose = sampleSpecial(
      special.cancelFrom.kind,
      special.cancelFrom.progress,
      rig.motionGeom,
      special.cancelFrom.yawDelta,
      special.variant,
    );
    const w = 1 - special.cancelProgress;
    poseOut = addPoseDelta(poseOut, cancelPose, w * w);
  } else if (special && !isCasting) {
    const specialPose = sampleSpecial(special.kind, special.progress, rig.motionGeom, special.yawDelta, special.variant);
    if (
      unit.state === UnitState.MOVING ||
      unit.state === UnitState.IDLE
    ) {
      poseOut = specialPose;
    } else if (unit.state === UnitState.RECOVERY) {
      poseOut = addPoseDelta(poseOut, specialPose, 0.35);
    }
    // WINDUP/ATTACKING/HURT: director cancels first, so no overlay here.
  }
  applyBodyPose(rig, yaw, poseOut, baseScale, dt);
  if (rig.enemyArchetype) animateEnemyParts(rig, unit, time, special, 0, 1);
  if (special && !special.cancelFrom && special.kind === 'dizzy') {
    rig.eyesSlot.scale.set(1.15, 0.3, 1);
  } else if (fight && unit.state !== UnitState.HURT) {
    // Gentle battle blink, offset per unit so it never syncs arena-wide.
    const blinkCycle = (time + (hashUnitId(unit.id) % 100) / 40) % 3.4;
    const blinkScaleY = blinkCycle > 3.22
      ? Math.max(0.12, Math.abs(Math.cos(((blinkCycle - 3.22) / 0.18) * Math.PI)))
      : 1;
    rig.eyesSlot.scale.set(1, blinkScaleY, 1);
  } else {
    rig.eyesSlot.scale.set(1, 1, 1);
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
      rig.telegraphRing.scale.setScalar((unit.isBoss ? 1.6 : unit.isBossScaled ? 1.25 : 1.0) * (0.72 + p * 0.42));
    } else {
      rig.telegraphRing.visible = false;
      ringMat.opacity = 0;
    }
  }
}
