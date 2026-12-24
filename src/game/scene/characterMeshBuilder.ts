import * as THREE from 'three';
import { UnitState, type UnitSnapshot } from '../types';

export interface CharacterVisualRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  crest: THREE.Object3D;
  tailOrShard: THREE.Object3D;
  contactShadow: THREE.Mesh;
  telegraphRing?: THREE.Mesh;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseEmissiveColors: THREE.Color[];
  baseEmissiveIntensities: number[];
  dispose: () => void;
}

/** Shared geometry cache to minimize draw overhead and GPU allocations. */
export class SharedUnitGeometries {
  public readonly sphere = new THREE.SphereGeometry(0.5, 14, 12);
  public readonly lowSphere = new THREE.SphereGeometry(0.5, 10, 8);
  public readonly box = new THREE.BoxGeometry(1, 1, 1);
  public readonly cone = new THREE.ConeGeometry(0.5, 1, 7);
  public readonly cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  public readonly octa = new THREE.OctahedronGeometry(0.5, 0);
  public readonly ring = new THREE.RingGeometry(0.75, 1.0, 28);
  public readonly shadowDisc = new THREE.CircleGeometry(0.78, 24);

  public dispose(): void {
    this.sphere.dispose();
    this.lowSphere.dispose();
    this.box.dispose();
    this.cone.dispose();
    this.cylinder.dispose();
    this.octa.dispose();
    this.ring.dispose();
    this.shadowDisc.dispose();
  }
}

/**
 * Builds Ignis — a 10+ part stylized 3D elemental flame Spriteling with bottom-center pivot.
 */
export function buildIgnisRig(
  geos: SharedUnitGeometries,
  shadowTexture: THREE.CanvasTexture,
): CharacterVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const mats: THREE.MeshStandardMaterial[] = [];
  const trackMat = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    mats.push(m);
    return m;
  };

  // Distinct PBR roughness/metalness contrast across adjacent parts
  const emberBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf25210,
      emissive: 0xc22b00,
      emissiveIntensity: 0.32,
      roughness: 0.56,
      metalness: 0.08,
    }),
  );
  const carapaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x322625,
      roughness: 0.85,
      metalness: 0.18,
      flatShading: true,
    }),
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0aa34,
      roughness: 0.28,
      metalness: 0.82,
    }),
  );
  const flameCrownMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffa61a,
      emissive: 0xff5500,
      emissiveIntensity: 0.85,
      roughness: 0.22,
      metalness: 0.0,
    }),
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5c2,
      emissive: 0xffca40,
      emissiveIntensity: 1.0,
      roughness: 0.1,
    }),
  );

  // 1. Primary torso / volcanic core
  const torso = new THREE.Mesh(geos.sphere, emberBodyMat);
  torso.scale.set(0.92, 0.98, 0.86);
  torso.position.y = 0.78;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // 2. Obsidian shoulder armor collar
  const collar = new THREE.Mesh(geos.cylinder, carapaceMat);
  collar.scale.set(0.96, 0.22, 0.88);
  collar.position.y = 1.12;
  collar.castShadow = true;
  bodyGroup.add(collar);

  // 3. Chest gold emblem core
  const chestCore = new THREE.Mesh(geos.octa, goldTrimMat);
  chestCore.scale.set(0.36, 0.42, 0.2);
  chestCore.position.set(0, 0.86, 0.41);
  bodyGroup.add(chestCore);

  // 4. Head sphere
  const head = new THREE.Mesh(geos.sphere, emberBodyMat);
  head.scale.set(0.76, 0.72, 0.74);
  head.position.set(0, 1.48, 0.02);
  head.castShadow = true;
  bodyGroup.add(head);

  // 5. Horned brow visor
  const brow = new THREE.Mesh(geos.box, carapaceMat);
  brow.scale.set(0.64, 0.16, 0.48);
  brow.position.set(0, 1.62, 0.16);
  brow.castShadow = true;
  bodyGroup.add(brow);

  // 6. Glowing expressive eyes
  const leftEye = new THREE.Mesh(geos.lowSphere, eyeMat);
  leftEye.scale.set(0.18, 0.21, 0.12);
  leftEye.position.set(-0.15, 1.49, 0.34);
  const rightEye = leftEye.clone();
  rightEye.position.x = 0.15;
  bodyGroup.add(leftEye, rightEye);

  // 7. Animated multi-layered flame crown crest
  const crest = new THREE.Group();
  crest.position.set(0, 1.82, -0.04);
  const mainFlame = new THREE.Mesh(geos.cone, flameCrownMat);
  mainFlame.scale.set(0.55, 0.68, 0.46);
  mainFlame.position.y = 0.28;
  const hornL = new THREE.Mesh(geos.cone, goldTrimMat);
  hornL.scale.set(0.18, 0.42, 0.18);
  hornL.position.set(-0.3, 0.05, 0.08);
  hornL.rotation.z = 0.55;
  const hornR = hornL.clone();
  hornR.position.x = 0.3;
  hornR.rotation.z = -0.55;
  crest.add(mainFlame, hornL, hornR);
  bodyGroup.add(crest);

  // 8. Articulated left & right arms with magma gauntlets
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.56, 1.0, 0);
  const lGauntlet = new THREE.Mesh(geos.sphere, carapaceMat);
  lGauntlet.scale.set(0.4, 0.54, 0.4);
  lGauntlet.position.y = -0.22;
  lGauntlet.castShadow = true;
  const lGlow = new THREE.Mesh(geos.lowSphere, flameCrownMat);
  lGlow.scale.set(0.28, 0.28, 0.28);
  lGlow.position.set(0, -0.44, 0.08);
  leftArm.add(lGauntlet, lGlow);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.56, 1.0, 0);
  const rGauntlet = new THREE.Mesh(geos.sphere, carapaceMat);
  rGauntlet.scale.set(0.4, 0.54, 0.4);
  rGauntlet.position.y = -0.22;
  rGauntlet.castShadow = true;
  const rGlow = new THREE.Mesh(geos.lowSphere, flameCrownMat);
  rGlow.scale.set(0.28, 0.28, 0.28);
  rGlow.position.set(0, -0.44, 0.08);
  rightArm.add(rGauntlet, rGlow);
  bodyGroup.add(rightArm);

  // 9. Stubby elemental boots
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.22, 0.35, 0);
  const lBoot = new THREE.Mesh(geos.box, carapaceMat);
  lBoot.scale.set(0.28, 0.35, 0.36);
  lBoot.position.set(0, -0.17, 0.04);
  lBoot.castShadow = true;
  leftLeg.add(lBoot);
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.22, 0.35, 0);
  const rBoot = new THREE.Mesh(geos.box, carapaceMat);
  rBoot.scale.set(0.28, 0.35, 0.36);
  rBoot.position.set(0, -0.17, 0.04);
  rBoot.castShadow = true;
  rightLeg.add(rBoot);
  bodyGroup.add(rightLeg);

  // 10. Buoyant trailing flame tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.65, -0.44);
  const tailOrb = new THREE.Mesh(geos.cone, flameCrownMat);
  tailOrb.scale.set(0.32, 0.62, 0.32);
  tailOrb.rotation.x = -Math.PI * 0.42;
  tailOrb.position.set(0, 0.08, -0.22);
  tail.add(tailOrb);
  bodyGroup.add(tail);

  // Contact shadow disc
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(geos.shadowDisc, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.018;
  root.add(contactShadow);

  const baseEmissiveColors = mats.map((m) => m.emissive.clone());
  const baseEmissiveIntensities = mats.map((m) => m.emissiveIntensity);

  return {
    root,
    bodyGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    crest,
    tailOrShard: tail,
    contactShadow,
    flashMaterials: mats,
    baseEmissiveColors,
    baseEmissiveIntensities,
    dispose: () => {
      mats.forEach((m) => m.dispose());
      shadowMat.dispose();
    },
  };
}

/**
 * Builds Shadowling — a 10+ part stylized 3D umbral stalker with windup ground telegraph ring.
 */
export function buildShadowlingRig(
  geos: SharedUnitGeometries,
  shadowTexture: THREE.CanvasTexture,
  isBossScaled = false,
): CharacterVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const mats: THREE.MeshStandardMaterial[] = [];
  const trackMat = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    mats.push(m);
    return m;
  };

  const cloakMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isBossScaled ? 0x261238 : 0x342048,
      roughness: 0.88,
      metalness: 0.08,
      flatShading: true,
    }),
  );
  const obsidianMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1324,
      roughness: 0.36,
      metalness: 0.68,
      flatShading: true,
    }),
  );
  const voidGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isBossScaled ? 0xff4fa3 : 0xc26eff,
      emissive: isBossScaled ? 0xe6197f : 0x8b2dff,
      emissiveIntensity: isBossScaled ? 1.55 : 1.25,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );

  // 1. Hunched lower shadow cloak skirt
  const skirt = new THREE.Mesh(geos.cone, cloakMat);
  skirt.scale.set(1.05, 1.15, 1.0);
  skirt.position.y = 0.56;
  skirt.castShadow = true;
  bodyGroup.add(skirt);

  // 2. Angular obsidian upper torso
  const torso = new THREE.Mesh(geos.box, obsidianMat);
  torso.scale.set(0.76, 0.72, 0.56);
  torso.position.set(0, 1.02, 0.04);
  torso.rotation.x = 0.14;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // 3. Hooded shadow cowl
  const hood = new THREE.Mesh(geos.cone, cloakMat);
  hood.scale.set(0.84, 0.82, 0.88);
  hood.position.set(0, 1.62, 0.08);
  hood.rotation.x = 0.22;
  hood.castShadow = true;
  bodyGroup.add(hood);

  // 4. Inner shadow face plate
  const face = new THREE.Mesh(geos.box, obsidianMat);
  face.scale.set(0.46, 0.44, 0.38);
  face.position.set(0, 1.44, 0.22);
  bodyGroup.add(face);

  // 5. Piercing glowing eyes
  const eyeL = new THREE.Mesh(geos.box, voidGlowMat);
  eyeL.scale.set(0.14, 0.07, 0.08);
  eyeL.position.set(-0.12, 1.46, 0.41);
  eyeL.rotation.z = -0.22;
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.12;
  eyeR.rotation.z = 0.22;
  bodyGroup.add(eyeL, eyeR);

  // 6. Jagged dorsal spines
  const spineGroup = new THREE.Group();
  const spine1 = new THREE.Mesh(geos.cone, voidGlowMat);
  spine1.scale.set(0.16, 0.58, 0.16);
  spine1.position.set(0, 1.38, -0.32);
  spine1.rotation.x = -0.58;
  const spine2 = new THREE.Mesh(geos.cone, obsidianMat);
  spine2.scale.set(0.18, 0.46, 0.18);
  spine2.position.set(-0.22, 1.24, -0.28);
  spine2.rotation.set(-0.5, 0, 0.35);
  const spine3 = spine2.clone();
  spine3.position.x = 0.22;
  spine3.rotation.z = -0.35;
  spineGroup.add(spine1, spine2, spine3);
  bodyGroup.add(spineGroup);

  // 7. Floating umbral shard crown (boss gets larger crown!)
  const crest = new THREE.Group();
  crest.position.set(0, isBossScaled ? 2.22 : 2.02, 0);
  const shard = new THREE.Mesh(geos.octa, voidGlowMat);
  shard.scale.set(isBossScaled ? 0.38 : 0.24, isBossScaled ? 0.62 : 0.42, isBossScaled ? 0.38 : 0.24);
  crest.add(shard);
  bodyGroup.add(crest);

  // 8. Clawed asymmetric arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.52, 1.15, 0.08);
  const lUpper = new THREE.Mesh(geos.box, obsidianMat);
  lUpper.scale.set(0.24, 0.66, 0.26);
  lUpper.position.y = -0.28;
  lUpper.castShadow = true;
  const lClaw = new THREE.Mesh(geos.cone, voidGlowMat);
  lClaw.scale.set(0.22, 0.42, 0.22);
  lClaw.position.set(0, -0.68, 0.06);
  lClaw.rotation.x = Math.PI;
  leftArm.add(lUpper, lClaw);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.52, 1.15, 0.08);
  const rUpper = new THREE.Mesh(geos.box, obsidianMat);
  rUpper.scale.set(0.26, 0.72, 0.26);
  rUpper.position.y = -0.32;
  rUpper.castShadow = true;
  const rClaw = new THREE.Mesh(geos.cone, voidGlowMat);
  rClaw.scale.set(0.24, 0.48, 0.24);
  rClaw.position.set(0, -0.74, 0.08);
  rClaw.rotation.x = Math.PI;
  rightArm.add(rUpper, rClaw);
  bodyGroup.add(rightArm);

  // 9. Lower shadow wisps (pseudo-legs for glide bobbing)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.24, 0.26, 0);
  const lWisp = new THREE.Mesh(geos.cone, cloakMat);
  lWisp.scale.set(0.28, 0.44, 0.28);
  lWisp.rotation.x = Math.PI;
  leftLeg.add(lWisp);
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.24, 0.26, 0);
  const rWisp = new THREE.Mesh(geos.cone, cloakMat);
  rWisp.scale.set(0.28, 0.44, 0.28);
  rWisp.rotation.x = Math.PI;
  rightLeg.add(rWisp);
  bodyGroup.add(rightLeg);

  // Contact shadow disc
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(geos.shadowDisc, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.018;
  contactShadow.scale.setScalar(isBossScaled ? 1.32 : 1.0);
  root.add(contactShadow);

  // Ground telegraph ring (visible during windup before melee strike!)
  const ringMat = new THREE.MeshBasicMaterial({
    color: isBossScaled ? 0xff4fa3 : 0xc26eff,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const telegraphRing = new THREE.Mesh(geos.ring, ringMat);
  telegraphRing.rotation.x = -Math.PI / 2;
  telegraphRing.position.y = 0.032;
  telegraphRing.visible = false;
  root.add(telegraphRing);

  if (isBossScaled) {
    bodyGroup.scale.setScalar(1.3);
  }

  const baseEmissiveColors = mats.map((m) => m.emissive.clone());
  const baseEmissiveIntensities = mats.map((m) => m.emissiveIntensity);

  return {
    root,
    bodyGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    crest,
    tailOrShard: spineGroup,
    contactShadow,
    telegraphRing,
    flashMaterials: mats,
    baseEmissiveColors,
    baseEmissiveIntensities,
    dispose: () => {
      mats.forEach((m) => m.dispose());
      shadowMat.dispose();
      ringMat.dispose();
    },
  };
}

const WHITE_COLOR = new THREE.Color(0xffffff);

/** Updates procedural animations for either Ignis or Shadowling based on UnitSnapshot. */
export function updateCharacterRig(
  rig: CharacterVisualRig,
  unit: UnitSnapshot,
  time: number,
  deathDuration: number,
): void {
  rig.root.position.set(unit.x, 0, unit.z);
  rig.bodyGroup.rotation.y = unit.rotationY;

  const baseScale = unit.isBossScaled ? 1.3 : 1.0;

  // Spawning emergence pop-in
  if (unit.state === UnitState.SPAWNING) {
    const t = Math.min(1, 1 - unit.stateTimer / 0.4);
    const elastic = 0.25 + t * 0.75 + Math.sin(t * Math.PI) * 0.14;
    rig.bodyGroup.scale.setScalar(baseScale * elastic);
    rig.bodyGroup.position.y = (1 - t) * -0.4;
    rig.contactShadow.scale.setScalar((unit.isBossScaled ? 1.3 : 1.0) * t);
  } else if (unit.state === UnitState.DYING) {
    const t = Math.min(1, unit.deathTimer / Math.max(0.05, deathDuration));
    rig.bodyGroup.rotation.x = t * (Math.PI * 0.52);
    rig.bodyGroup.position.y = Math.sin(t * Math.PI) * 0.35 - t * 0.22;
    const shrink = Math.max(0.01, 1 - t * 0.75);
    rig.bodyGroup.scale.set(baseScale * (1 + t * 0.15), baseScale * shrink, baseScale * (1 + t * 0.15));
    rig.contactShadow.scale.setScalar((unit.isBossScaled ? 1.3 : 1.0) * (1 - t));
    if (rig.telegraphRing) rig.telegraphRing.visible = false;
    return;
  } else if (unit.state === UnitState.DEAD) {
    rig.root.visible = false;
    return;
  } else {
    rig.root.visible = true;
    rig.bodyGroup.rotation.x = 0;
    rig.bodyGroup.scale.setScalar(baseScale);
    rig.contactShadow.scale.setScalar(unit.isBossScaled ? 1.3 : 1.0);
  }

  // Hit flash (emissive white/bright pulse on hurt)
  const isFlashing = unit.hurtFlashTimer > 0;
  for (let i = 0; i < rig.flashMaterials.length; i++) {
    const mat = rig.flashMaterials[i];
    if (isFlashing) {
      mat.emissive.copy(WHITE_COLOR);
      mat.emissiveIntensity = 1.4;
    } else {
      mat.emissive.copy(rig.baseEmissiveColors[i]);
      mat.emissiveIntensity = rig.baseEmissiveIntensities[i];
    }
  }

  // Crest / crown ambient motion
  rig.crest.rotation.y = Math.sin(time * 3.1) * 0.18;
  rig.crest.scale.setScalar(0.95 + Math.sin(time * 8.2) * 0.08);

  if (unit.state === UnitState.MOVING) {
    const stride = unit.walkDistance * 5.2;
    const bob = Math.abs(Math.sin(stride)) * 0.12;
    rig.bodyGroup.position.y = bob;
    rig.bodyGroup.rotation.x = 0.16;
    rig.leftLeg.rotation.x = Math.sin(stride) * 0.55;
    rig.rightLeg.rotation.x = -Math.sin(stride) * 0.55;
    rig.leftArm.rotation.x = -Math.sin(stride) * 0.45;
    rig.rightArm.rotation.x = Math.sin(stride) * 0.45;
    rig.tailOrShard.rotation.x = 0.15 + Math.sin(stride * 2) * 0.12;
  } else if (unit.state === UnitState.WINDUP) {
    const p = unit.windupProgress;
    // Lean back & raise arms for crystal-clear telegraph
    rig.bodyGroup.position.y = p * 0.12;
    rig.bodyGroup.rotation.x = -0.28 * p;
    rig.leftArm.rotation.x = -1.65 * p;
    rig.rightArm.rotation.x = -1.65 * p;
    rig.leftLeg.rotation.x = 0;
    rig.rightLeg.rotation.x = 0;
    rig.bodyGroup.scale.set(
      baseScale * (1 + p * 0.12),
      baseScale * (1 - p * 0.09),
      baseScale * (1 + p * 0.12),
    );
  } else if (unit.state === UnitState.ATTACKING || unit.state === UnitState.RECOVERY) {
    const isStrike = unit.state === UnitState.ATTACKING;
    rig.bodyGroup.rotation.x = isStrike ? 0.34 : 0.08;
    rig.bodyGroup.position.y = isStrike ? 0.06 : 0;
    rig.leftArm.rotation.x = isStrike ? -0.95 : -0.2;
    rig.rightArm.rotation.x = isStrike ? -0.95 : -0.2;
    if (isStrike) {
      rig.bodyGroup.scale.set(baseScale * 0.9, baseScale * 1.12, baseScale * 1.1);
    }
  } else if (unit.state === UnitState.HURT) {
    rig.bodyGroup.rotation.x = -0.25;
    rig.bodyGroup.scale.set(baseScale * 1.16, baseScale * 0.84, baseScale * 1.16);
    rig.bodyGroup.position.y = 0.04;
  } else {
    // Idle breathing / float
    const breathe = Math.sin(time * 2.8 + (unit.x * 0.5));
    rig.bodyGroup.position.y = 0.04 + breathe * 0.055;
    rig.leftArm.rotation.x = breathe * 0.08;
    rig.rightArm.rotation.x = -breathe * 0.08;
    rig.leftLeg.rotation.x = 0;
    rig.rightLeg.rotation.x = 0;
    rig.tailOrShard.rotation.y = Math.sin(time * 4.2) * 0.18;
  }

  // Update ground telegraph ring on enemies during windup
  if (rig.telegraphRing) {
    const ringMat = rig.telegraphRing.material as THREE.MeshBasicMaterial;
    if (unit.state === UnitState.WINDUP) {
      rig.telegraphRing.visible = true;
      const p = unit.windupProgress;
      const scale = (unit.isBossScaled ? 1.8 : 1.4) * (0.7 + p * 0.55);
      rig.telegraphRing.scale.setScalar(scale);
      ringMat.opacity = 0.25 + p * 0.55;
    } else {
      rig.telegraphRing.visible = false;
      ringMat.opacity = 0;
    }
  }
}
