import type { PlushAnimationState } from '../data/customization';
import {
  EnemyArchetype,
  GamePhase,
  Team,
  UnitState,
  type UnitSnapshot,
} from '../types';

/**
 * Procedural plush motion: studio preview poses + battle visual specials.
 *
 * Everything here is transform-only and visual. The battle director only
 * reads unit snapshots; it never touches gameplay state, hitboxes, timing,
 * or final positions. A special pose is sampled by progress (0..1) and is
 * exactly neutral at both ends (pitch/yaw may end at a full turn), so a
 * finished or cancelled special leaves no drift behind.
 *
 * Priority (enforced by the director + combat rig):
 * death > hurt > ultimate cast > attack/windup > special > locomotion > idle.
 * Specials never queue: a hurt/death/windup interrupt cancels the active
 * special into a ~100ms blend-out instead of delaying the real action.
 */

export interface MotionGeom {
  /** Pivot height inside the rig (body centre), local units. */
  centerY: number;
  /** Farthest surface distance from the pivot in the pitch (Y/Z) plane,
   *  including costume/headwear/accessory, so rolls never clip the floor. */
  radiusYZ: number;
  height: number;
  /** Surface extents from the pivot per direction (costume/headwear/
   *  accessory included). A tall wizard hat makes topExtent much larger
   *  than the rest, so roll lift must follow the pitch angle instead of
   *  hovering at the worst-case radius for the whole turn. */
  topExtent?: number;
  bottomExtent?: number;
  frontExtent?: number;
  backExtent?: number;
}

export const DEFAULT_MOTION_GEOM: MotionGeom = {
  centerY: 0.92, radiusYZ: 1.02, height: 1.9,
  topExtent: 0.98, bottomExtent: 0.92, frontExtent: 0.8, backExtent: 0.88,
};

export interface MotionPose {
  /** Facing-space pitch; + leans/rolls forward, full turns allowed. */
  pitch: number;
  /** Extra yaw on top of facing; full turns allowed. */
  yaw: number;
  /** Facing-space side tilt. */
  tilt: number;
  /** Pivot-centre lift above its rest height, local units. */
  lift: number;
  /** Facing-space travel offsets, local units. */
  fwd: number;
  side: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  lArmX: number;
  rArmX: number;
  lArmZ: number;
  rArmZ: number;
  lLegX: number;
  rLegX: number;
  lLegZ: number;
  rLegZ: number;
  earTilt: number;
  tailWag: number;
  /** Arm-slot offsets so short plush paws can actually rise above the body. */
  lArmLift: number;
  rArmLift: number;
  armOut: number;
  /** Leg-slot offsets so seated feet stretch out in front of the body. */
  legFwd: number;
  legLift: number;
  /** 0..1 yawn/stretch mouth opening. */
  mouthOpen: number;
  /** 0..0.1 accessory/headwear flare while spinning. */
  accessoryFlare: number;
  /** 0..1 headwear/accessory lag lock: rolls/flips pin the hat tight to
   *  its pivot instead of letting the lag spring swing a tall hat loose. */
  lagLock: number;
}

export function neutralPose(): MotionPose {
  return {
    pitch: 0, yaw: 0, tilt: 0, lift: 0, fwd: 0, side: 0,
    scaleX: 1, scaleY: 1, scaleZ: 1,
    lArmX: 0, rArmX: 0, lArmZ: 0, rArmZ: 0,
    lLegX: 0, rLegX: 0, lLegZ: 0, rLegZ: 0,
    earTilt: 0, tailWag: 0, mouthOpen: 0, accessoryFlare: 0, lagLock: 0,
    lArmLift: 0, rArmLift: 0, armOut: 0, legFwd: 0, legLift: 0,
  };
}

function pose(partial: Partial<MotionPose>): MotionPose {
  return { ...neutralPose(), ...partial };
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOutQuad = (t: number): number =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
/** 0 at both ends, 1 through the middle. */
const envelope = (p: number, rise: number, fall: number): number =>
  smoothstep(0, rise, p) * (1 - smoothstep(fall, 1, p));
/** Wrap an angle to [-PI, PI] for shortest-path blending. */
export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export function lerpPose(a: MotionPose, b: MotionPose, t: number): MotionPose {
  const out = neutralPose();
  (Object.keys(out) as Array<keyof MotionPose>).forEach((k) => {
    if (k === 'pitch' || k === 'yaw') {
      out[k] = a[k] + wrapAngle(b[k] - a[k]) * t;
    } else {
      out[k] = lerp(a[k], b[k], t);
    }
  });
  return out;
}

/** base + (delta - neutral) * weight, for cancel blend-outs over a live pose. */
export function addPoseDelta(base: MotionPose, delta: MotionPose, weight: number): MotionPose {
  const out = { ...base };
  (Object.keys(out) as Array<keyof MotionPose>).forEach((k) => {
    if (k === 'scaleX' || k === 'scaleY' || k === 'scaleZ') {
      out[k] = base[k] * lerp(1, delta[k], weight);
    } else if (k === 'pitch' || k === 'yaw') {
      out[k] = base[k] + wrapAngle(delta[k]) * weight;
    } else {
      out[k] = base[k] + delta[k] * weight;
    }
  });
  return out;
}

/** Lift needed so the whole rig (costume included) clears the floor mid-roll. */
function rollClearance(geom: MotionGeom): number {
  return Math.max(0.05, geom.radiusYZ - geom.centerY + 0.03);
}

/**
 * Lift that keeps the rig's lowest surface exactly on the floor at a
 * given pitch, so a roll hugs the ground through the whole turn instead
 * of hovering at the tallest-headwear radius. The downward extent is a
 * superellipse support function over the per-direction extents (top =
 * wizard-hat tip, back = backpack, …): exact on the axes, slightly
 * fuller than an ellipse on the diagonals where feet/brim corners pass,
 * plus a hair of margin so nothing ever clips.
 */
export function pitchGroundLift(
  pitch: number,
  geom: MotionGeom,
  scaleY = 1,
  scaleZ = 1,
): number {
  const cos = Math.cos(pitch);
  const sin = Math.sin(pitch);
  const vertical = (cos >= 0
    ? geom.bottomExtent ?? geom.radiusYZ
    : geom.topExtent ?? geom.radiusYZ) * scaleY;
  const horizontal = (sin >= 0
    ? geom.frontExtent ?? geom.radiusYZ
    : geom.backExtent ?? geom.radiusYZ) * scaleZ;
  const m = 1.55;
  const extent = Math.pow(
    Math.pow(vertical * Math.abs(cos), m) + Math.pow(horizontal * Math.abs(sin), m),
    1 / m,
  );
  return extent - geom.centerY * scaleY + 0.02;
}

/* ------------------------------------------------------------------ */
/* Pose samplers by progress. Each is neutral at p=0 and p=1.          */
/* ------------------------------------------------------------------ */

/** One full ball roll. dir=+1 forward, -1 backward (studio return leg). */
export function rollPose(p: number, geom: MotionGeom, dir: 1 | -1 = 1): MotionPose {
  const rotP = clamp01((p - 0.08) / 0.84);
  const crouch = envelope(p, 0.1, 0.3) + envelope(p, 0.82, 0.97) * 0.9;
  const tuck = envelope(p, 0.06, 0.9);
  const ball = Math.sin(rotP * Math.PI);
  const pitch = dir * Math.PI * 2 * easeInOutQuad(rotP);
  const scaleY = 1 - crouch * 0.16 - ball * 0.04;
  const scaleZ = 1 + crouch * 0.1 + ball * 0.03;
  return pose({
    pitch,
    // Ground-hugging lift: rises only as far as the surface currently
    // facing down needs (hat tip / backpack), never a constant hover.
    // The envelope trims the tiny rest offset so both ends stay neutral.
    lift: pitchGroundLift(pitch, geom, scaleY, scaleZ) * envelope(p, 0.03, 0.95),
    scaleX: 1 + crouch * 0.1 + ball * 0.03,
    scaleY,
    scaleZ,
    lArmX: -1.25 * tuck, rArmX: -1.25 * tuck,
    lArmZ: -0.3 * tuck, rArmZ: 0.3 * tuck,
    lLegX: 0.85 * tuck, rLegX: 0.85 * tuck,
    earTilt: -0.12 * tuck,
    tailWag: Math.sin(p * Math.PI * 4) * 0.18 * tuck,
    // Tall headwear stays pinned to its pivot for the whole turn.
    lagLock: envelope(p, 0.05, 0.92),
  });
}

export function spinPose(p: number): MotionPose {
  const a = Math.sin(clamp01(p) * Math.PI);
  return pose({
    yaw: Math.PI * 2 * easeInOutQuad(clamp01(p)),
    lift: 0.22 * a,
    scaleX: 1 + a * 0.05, scaleY: 1 + a * 0.05, scaleZ: 1 + a * 0.05,
    lArmZ: -1.55 * a, rArmZ: 1.55 * a,
    lArmLift: 0.22 * a, rArmLift: 0.22 * a, armOut: 0.14 * a,
    lLegX: 0.35 * a, rLegX: -0.35 * a,
    earTilt: -0.16 * a,
    tailWag: a * 0.4,
    accessoryFlare: 0.1 * a,
  });
}

export function backflipPose(p: number, geom: MotionGeom): MotionPose {
  const crouch = envelope(p, 0.12, 0.3);
  const land = envelope(p, 0.84, 0.97);
  const rotP = clamp01((p - 0.18) / 0.62);
  const air = Math.sin(clamp01((p - 0.14) / 0.78) * Math.PI);
  const tuck = envelope(p, 0.2, 0.78);
  const pitch = -Math.PI * 2 * easeOutCubic(rotP) + crouch * 0.22;
  const scaleY = 1 - crouch * 0.18 - land * 0.15 + air * 0.05;
  const scaleZ = 1 + crouch * 0.11 + land * 0.1;
  // Airborne arc, but never below the ground-contact lift for the
  // current pitch while rotating (tallest headwear + backpack included).
  const airGate = smoothstep(0.14, 0.2, p) * (1 - smoothstep(0.78, 0.88, p));
  const lift = Math.max(
    (rollClearance(geom) + 0.55) * air,
    pitchGroundLift(pitch, geom, scaleY, scaleZ) * airGate,
  );
  return pose({
    // Rotation finishes (p=0.8) while the arc is still high, then it drops.
    pitch,
    lift,
    fwd: -0.32 * Math.sin(clamp01((p - 0.14) / 0.78) * Math.PI),
    scaleX: 1 + crouch * 0.11 + land * 0.1,
    scaleY,
    scaleZ,
    lArmZ: -2.2 * tuck, rArmZ: 2.2 * tuck,
    lArmLift: 0.34 * tuck, rArmLift: 0.34 * tuck, armOut: 0.1 * tuck,
    legFwd: 0.18 * tuck,
    lArmX: 0.5 * crouch, rArmX: 0.5 * crouch,
    lLegX: -0.95 * tuck, rLegX: -0.95 * tuck,
    earTilt: -0.2 * air,
    tailWag: Math.sin(p * Math.PI * 3) * 0.25 * air,
    lagLock: envelope(p, 0.14, 0.86),
  });
}

/** Combined dash into a low slide; never a full rotation (reads vs roll). */
export function dashSlidePose(p: number): MotionPose {
  const a = smoothstep(0, 0.22, p) * (1 - smoothstep(0.68, 1, p));
  return pose({
    pitch: 0.5 * a,
    tilt: 0.07 * a,
    lift: -0.05 * a,
    scaleX: 1 + a * 0.09,
    scaleY: 1 - a * 0.26,
    scaleZ: 1 + a * 0.16,
    lArmX: 0.95 * a, rArmX: 0.95 * a,
    lArmZ: -0.35 * a, rArmZ: 0.35 * a,
    lLegX: -1.05 * a, rLegX: 0.8 * a,
    earTilt: -0.22 * a,
    tailWag: a * 0.3,
  });
}

export function wavePose(p: number): MotionPose {
  const a = envelope(p, 0.16, 0.84);
  return pose({
    tilt: 0.14 * a,
    lift: 0.05 * Math.sin(p * Math.PI * 2) * a,
    scaleY: 1 + a * 0.03,
    rArmZ: 2.35 * a + Math.sin(p * Math.PI * 5) * 0.42 * a,
    rArmX: -0.15 * a,
    rArmLift: 0.58 * a, armOut: 0.16 * a,
    lArmZ: -0.28 * a,
    earTilt: 0.1 * a,
    tailWag: Math.sin(p * Math.PI * 4) * 0.22 * a,
  });
}

/** Deep polite bow: pitch + arms swept back. Distinct from cast crouch
 *  (squash + arms overhead) and from hurt (backward tilt + squish). */
export function bowPose(p: number, geom: MotionGeom): MotionPose {
  const a = smoothstep(0, 0.35, p) * (1 - smoothstep(0.65, 1, p));
  return pose({
    pitch: 0.92 * a,
    lift: rollClearance(geom) * 0.5 * a,
    scaleY: 1 - a * 0.05,
    scaleX: 1 + a * 0.03, scaleZ: 1 + a * 0.03,
    lArmX: 0.85 * a, rArmX: 0.85 * a,
    lArmZ: -0.3 * a, rArmZ: 0.3 * a,
    earTilt: 0.22 * a,
    tailWag: Math.sin(p * Math.PI * 2) * 0.12 * a,
  });
}

/** Seated loop, legs stretched forward (selonjor). Settles in, then stays. */
export function sitPose(p: number, _geom: MotionGeom): MotionPose {
  const a = smoothstep(0, 0.14, p);
  const breath = Math.sin(p * Math.PI * 6) * 0.018 * a;
  const wiggle = Math.sin(p * Math.PI * 8) * 0.09 * a;
  return pose({
    pitch: -0.1 * a,
    fwd: -0.38 * a,
    tilt: Math.sin(p * Math.PI * 4) * 0.045 * a,
    lift: -0.04 * a + breath,
    scaleX: 1 + a * 0.1 + breath,
    scaleY: 1 - a * 0.19 - breath,
    scaleZ: 1 + a * 0.08,
    lLegX: -1.38 * a + wiggle, rLegX: -1.38 * a - wiggle,
    lLegZ: -0.4 * a, rLegZ: 0.4 * a,
    legFwd: 0.58 * a, legLift: -0.09 * a,
    lArmX: 0.3 * a, rArmX: 0.3 * a,
    lArmZ: -0.55 * a, rArmZ: 0.55 * a,
    earTilt: 0.08 * a,
    tailWag: Math.sin(p * Math.PI * 6) * 0.28 * a,
  });
}

export function stretchPose(p: number, _geom: MotionGeom): MotionPose {
  const a = Math.pow(Math.sin(clamp01(p) * Math.PI), 0.75);
  return pose({
    pitch: -0.2 * a,
    tilt: Math.sin(p * Math.PI * 2) * 0.07 * a,
    lift: 0.02 * a,
    scaleX: 1 - a * 0.07,
    scaleY: 1 + a * 0.16,
    scaleZ: 1 - a * 0.07,
    lArmZ: -2.7 * a, rArmZ: 2.7 * a,
    lArmLift: 0.42 * a, rArmLift: 0.42 * a, armOut: 0.12 * a,
    lLegX: 0.18 * a, rLegX: -0.18 * a,
    earTilt: -0.26 * a,
    tailWag: Math.sin(p * Math.PI * 3) * 0.15 * a,
    mouthOpen: a,
  });
}

export function dizzyPose(p: number): MotionPose {
  const a = envelope(p, 0.14, 0.82);
  return pose({
    pitch: 0.1 * a + Math.sin(p * Math.PI * 4) * 0.06 * a,
    yaw: Math.sin(p * Math.PI * 2.5) * 0.45 * a,
    tilt: Math.sin(p * Math.PI * 5) * 0.3 * a,
    lift: 0,
    side: Math.sin(p * Math.PI * 3) * 0.08 * a,
    scaleX: 1 + a * 0.05, scaleY: 1 - a * 0.08, scaleZ: 1 + a * 0.05,
    lArmZ: -0.85 * a + Math.sin(p * Math.PI * 6) * 0.2 * a,
    rArmZ: 0.85 * a - Math.sin(p * Math.PI * 6) * 0.2 * a,
    lLegX: 0.32 * a, rLegX: -0.26 * a,
    earTilt: 0.18 * a,
    tailWag: Math.sin(p * Math.PI * 7) * 0.2 * a,
  });
}

/** Two big hops, paws up the whole time. Distinct from jump (arms out,
 *  single arc) and victory (continuous small hops, arms waving). */
export function cheerPose(p: number): MotionPose {
  const a = smoothstep(0, 0.12, p) * (1 - smoothstep(0.88, 1, p));
  const hop = Math.abs(Math.sin(p * Math.PI * 2));
  const squash = Math.cos(p * Math.PI * 4);
  return pose({
    pitch: -0.08 * a,
    tilt: Math.sin(p * Math.PI * 4) * 0.06 * a,
    lift: 0.44 * hop * a,
    scaleX: 1 + squash * 0.07 * a,
    scaleY: 1 - squash * 0.11 * a,
    scaleZ: 1 + squash * 0.07 * a,
    lArmZ: -2.5 * a + Math.sin(p * Math.PI * 8) * 0.16 * a,
    rArmZ: 2.5 * a - Math.sin(p * Math.PI * 8) * 0.16 * a,
    lArmLift: 0.4 * a, rArmLift: 0.4 * a, armOut: 0.12 * a,
    legFwd: 0.16 * hop * a,
    lLegX: -0.4 * hop * a, rLegX: -0.4 * hop * a,
    earTilt: -0.14 * a,
    tailWag: Math.sin(p * Math.PI * 8) * 0.3 * a,
  });
}

export function dancePose(p: number): MotionPose {
  const beat = p * Math.PI * 4;
  return pose({
    yaw: Math.sin(p * Math.PI * 2) * 0.32,
    tilt: Math.sin(p * Math.PI * 2) * 0.22,
    lift: Math.abs(Math.sin(beat)) * 0.17,
    scaleY: 1 + Math.sin(beat) * 0.05,
    scaleX: 1 - Math.sin(beat) * 0.03, scaleZ: 1 - Math.sin(beat) * 0.03,
    lArmZ: -0.7 + Math.sin(beat) * 0.85,
    rArmZ: 0.7 - Math.sin(beat) * 0.85,
    lLegX: Math.sin(beat) * 0.4, rLegX: -Math.sin(beat) * 0.4,
    tailWag: Math.sin(beat) * 0.32,
  });
}

/* ------------------------------------------------------------------ */
/* Studio preview cycles (motion + a short rest, looping).             */
/* ------------------------------------------------------------------ */

function restPose(t: number, cycleT: number, restDur: number): MotionPose {
  const a = envelope(cycleT / Math.max(0.01, restDur), 0.25, 0.75);
  const breath = Math.sin(t * 2.4) * a;
  return pose({
    scaleX: 1 + breath * 0.028,
    scaleY: 1 - breath * 0.024,
    scaleZ: 1 + breath * 0.028,
    tilt: Math.sin(t * 1.35) * 0.032 * a,
    lArmZ: breath * 0.07, rArmZ: -breath * 0.07,
    earTilt: Math.sin(t * 2.1) * 0.04 * a,
    tailWag: Math.sin(t * 3.4) * 0.14 * a,
  });
}

export const NEW_STUDIO_ANIMS: ReadonlySet<PlushAnimationState> = new Set([
  'roll', 'spin', 'backflip', 'dashslide', 'wave', 'bow', 'sit', 'stretch', 'dizzy', 'cheer',
]);

/**
 * Looping studio pose for the new animations, or null for the classic ten
 * (which keep their blended showcase path). `t` is seconds since the
 * animation was selected, so every cycle starts exactly at neutral.
 */
export function sampleStudioMotion(
  anim: PlushAnimationState,
  t: number,
  geom: MotionGeom,
): MotionPose | null {
  switch (anim) {
    case 'roll': {
      // Roll forward one full turn (0.7s), rest, roll back, rest: the
      // preview always ends exactly where it started, no drift/snap.
      const cycle = 2.3;
      const ct = ((t % cycle) + cycle) % cycle;
      // Travel is centred on the stage so the plush never rolls behind
      // the studio panel on a portrait phone.
      const half = 0.62;
      if (ct < 0.7) {
        const p = ct / 0.7;
        const out = rollPose(p, geom, 1);
        out.fwd = -half + half * 2 * easeInOutQuad(clamp01((p - 0.08) / 0.84));
        return out;
      }
      if (ct < 1.0) {
        const out = restPose(t, ct - 0.7, 0.3);
        out.fwd = half;
        return out;
      }
      if (ct < 1.7) {
        const p = (ct - 1.0) / 0.7;
        const out = rollPose(p, geom, -1);
        out.fwd = half - half * 2 * easeInOutQuad(clamp01((p - 0.08) / 0.84));
        return out;
      }
      const out = restPose(t, ct - 1.7, 0.6);
      out.fwd = -half;
      return out;
    }
    case 'spin': {
      const cycle = 1.05;
      const ct = ((t % cycle) + cycle) % cycle;
      return ct < 0.6 ? spinPose(ct / 0.6) : restPose(t, ct - 0.6, 0.45);
    }
    case 'backflip': {
      const cycle = 1.35;
      const ct = ((t % cycle) + cycle) % cycle;
      return ct < 0.8 ? backflipPose(ct / 0.8, geom) : restPose(t, ct - 0.8, 0.55);
    }
    case 'dashslide': {
      const cycle = 1.7;
      const ct = ((t % cycle) + cycle) % cycle;
      const half = 0.48;
      if (ct < 0.4) {
        const p = ct / 0.4;
        const out = dashSlidePose(p * 0.72);
        out.fwd = -half + half * 2 * easeOutCubic(p);
        return out;
      }
      if (ct < 0.65) {
        // Held slide, easing upright at the stop point.
        const p = (ct - 0.4) / 0.25;
        const out = dashSlidePose(0.72 + p * 0.28);
        out.fwd = half;
        return out;
      }
      if (ct < 1.1) {
        // Little hop back to the start mark.
        const p = (ct - 0.65) / 0.45;
        const a = Math.sin(p * Math.PI);
        return pose({
          pitch: -0.14 * a,
          lift: 0.5 * a,
          fwd: half - half * 2 * easeInOutQuad(p),
          scaleY: 1 + a * 0.08 - envelope(p, 0.85, 0.99) * 0.12,
          scaleX: 1 - a * 0.04, scaleZ: 1 - a * 0.04,
          lArmZ: -1.6 * a, rArmZ: 1.6 * a,
          lLegX: -0.5 * a, rLegX: -0.5 * a,
          tailWag: Math.sin(p * Math.PI * 3) * 0.25,
        });
      }
      const out = restPose(t, ct - 1.1, 0.6);
      out.fwd = -half;
      return out;
    }
    case 'wave': {
      const cycle = 1.35;
      const ct = ((t % cycle) + cycle) % cycle;
      return ct < 1.0 ? wavePose(ct) : restPose(t, ct - 1.0, 0.35);
    }
    case 'bow': {
      const cycle = 1.4;
      const ct = ((t % cycle) + cycle) % cycle;
      return ct < 1.0 ? bowPose(ct, geom) : restPose(t, ct - 1.0, 0.4);
    }
    case 'sit': {
      const cycle = 3.0;
      const ct = ((t % cycle) + cycle) % cycle;
      return sitPose(ct / cycle, geom);
    }
    case 'stretch': {
      const cycle = 1.7;
      const ct = ((t % cycle) + cycle) % cycle;
      return ct < 1.2 ? stretchPose(ct / 1.2, geom) : restPose(t, ct - 1.2, 0.5);
    }
    case 'dizzy': {
      const cycle = 2.0;
      const ct = ((t % cycle) + cycle) % cycle;
      return ct < 1.5 ? dizzyPose(ct / 1.5) : restPose(t, ct - 1.5, 0.5);
    }
    case 'cheer': {
      const cycle = 1.45;
      const ct = ((t % cycle) + cycle) % cycle;
      return ct < 1.0 ? cheerPose(ct) : restPose(t, ct - 1.0, 0.45);
    }
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Battle specials: visual-only director.                              */
/* ------------------------------------------------------------------ */

export type SpecialKind =
  | 'roll' | 'dashslide' | 'spin' | 'dizzy' | 'cheer'
  | 'stretch' | 'bow' | 'backflip' | 'dance'
  // Enemy-only specials: Bramble ground stomp, King roar. The other
  // enemies reuse roll/spin with an archetype variant pose below.
  | 'stomp' | 'roar';

export const SPECIAL_DURATIONS: Record<SpecialKind, number> = {
  roll: 0.62,
  dashslide: 0.4,
  spin: 0.5,
  dizzy: 0.8,
  cheer: 0.9,
  stretch: 0.8,
  bow: 1.0,
  backflip: 0.8,
  dance: 2.4,
  stomp: 0.85,
  roar: 1.05,
};

/** Bramble stomp: press wide, hop a hair, slam both shield arms down. */
export function stompPose(p: number): MotionPose {
  const crouch = envelope(p, 0.22, 0.42);
  const hop = Math.sin(clamp01((p - 0.34) / 0.3) * Math.PI);
  const slam = envelope(p, 0.62, 0.86);
  return pose({
    pitch: 0.16 * crouch + 0.3 * slam,
    lift: 0.2 * Math.max(0, hop) - 0.03 * slam,
    scaleX: 1 + crouch * 0.14 + slam * 0.18,
    scaleY: 1 - crouch * 0.16 - slam * 0.2,
    scaleZ: 1 + crouch * 0.1 + slam * 0.14,
    lArmX: -2.0 * crouch + 0.75 * slam,
    rArmX: -2.0 * crouch + 0.75 * slam,
    lArmZ: -0.5 * crouch - 0.25 * slam,
    rArmZ: 0.5 * crouch + 0.25 * slam,
    lArmLift: 0.2 * crouch, rArmLift: 0.2 * crouch,
    lLegX: 0.4 * crouch, rLegX: 0.4 * crouch,
    earTilt: -0.24 * crouch + 0.3 * slam,
    tailWag: Math.sin(p * Math.PI * 3) * 0.2,
  });
}

/** King roar: rears back, mace arm up, beard/collar flare, mouth open. */
export function roarPose(p: number): MotionPose {
  const a = envelope(p, 0.28, 0.78);
  const shake = Math.sin(p * Math.PI * 14) * 0.016 * a;
  return pose({
    pitch: -0.3 * a,
    tilt: shake,
    side: shake * 1.6,
    lift: 0.05 * a,
    scaleX: 1 + a * 0.09, scaleY: 1 + a * 0.1, scaleZ: 1 + a * 0.09,
    lArmZ: -1.15 * a, rArmZ: 2.45 * a,
    lArmX: 0.35 * a, rArmX: -0.3 * a,
    lArmLift: 0.16 * a, rArmLift: 0.34 * a, armOut: 0.1 * a,
    earTilt: -0.18 * a,
    tailWag: Math.sin(p * Math.PI * 4) * 0.3 * a,
    mouthOpen: a,
    accessoryFlare: 0.09 * a,
  });
}

export function sampleSpecial(
  kind: SpecialKind,
  p: number,
  geom: MotionGeom,
  yawDelta = 0,
  variant?: EnemyArchetype,
): MotionPose {
  const cp = clamp01(p);
  switch (kind) {
    case 'roll': {
      const out = rollPose(cp, geom, 1);
      out.yaw += yawDelta * Math.pow(Math.sin(cp * Math.PI), 0.7);
      if (variant === EnemyArchetype.MELEE) {
        // Shadowling pounce-roll: claws raked forward, tail arrow up.
        const a = Math.sin(cp * Math.PI);
        out.lArmX -= 0.55 * a; out.rArmX -= 0.55 * a;
        out.lArmZ -= 0.35 * a; out.rArmZ += 0.35 * a;
        out.earTilt -= 0.16 * a;
        out.lift += 0.06 * a;
      }
      return out;
    }
    case 'dashslide': {
      const out = dashSlidePose(cp);
      out.yaw += yawDelta * Math.pow(Math.sin(cp * Math.PI), 0.7);
      return out;
    }
    case 'spin': {
      if (variant === EnemyArchetype.RANGED) {
        // Gloom Wisp air spin: floats high, never touches the ground,
        // arms trail like fins, orb carried wide (accessory flare).
        const a = Math.sin(cp * Math.PI);
        return pose({
          yaw: Math.PI * 2 * easeInOutQuad(cp),
          lift: 0.34 * a,
          tilt: 0.14 * a,
          scaleX: 1 - a * 0.05, scaleY: 1 + a * 0.12, scaleZ: 1 - a * 0.05,
          lArmZ: -0.9 * a, rArmZ: 0.9 * a,
          earTilt: -0.2 * a,
          tailWag: a * 0.55,
          accessoryFlare: 0.1 * a,
        });
      }
      if (variant === EnemyArchetype.ELITE) {
        // Eclipse Noble cape turn: upright, graceful, cape flares wide.
        const a = Math.sin(cp * Math.PI);
        return pose({
          yaw: Math.PI * 2 * easeInOutQuad(cp),
          lift: 0.13 * a,
          pitch: -0.06 * a,
          scaleX: 1 + a * 0.04, scaleY: 1 + a * 0.04, scaleZ: 1 + a * 0.04,
          lArmZ: -1.7 * a, rArmZ: 1.7 * a,
          lArmLift: 0.24 * a, rArmLift: 0.24 * a, armOut: 0.16 * a,
          earTilt: -0.08 * a,
          tailWag: a * 0.3,
          accessoryFlare: 0.1 * a,
        });
      }
      return spinPose(cp);
    }
    case 'dizzy': return dizzyPose(cp);
    case 'cheer': return cheerPose(cp);
    case 'stretch': return stretchPose(cp, geom);
    case 'bow': return bowPose(cp, geom);
    case 'backflip': return backflipPose(cp, geom);
    case 'dance': return dancePose(cp);
    case 'stomp': return stompPose(cp);
    case 'roar': return roarPose(cp);
  }
}

export interface SpecialFrame {
  kind: SpecialKind;
  progress: number;
  yawDelta: number;
  /** Enemy archetype, so roll/spin sample their character variant. */
  variant?: EnemyArchetype;
  /** True only on the frame the special starts (particle cue). */
  started: boolean;
  /** When cancelling, the frozen pose to blend out from + blend progress. */
  cancelFrom: { kind: SpecialKind; progress: number; yawDelta: number } | null;
  cancelProgress: number;
}

interface UnitTrack {
  prevState: UnitState;
  prevX: number;
  prevZ: number;
  active: { kind: SpecialKind; t: number; dur: number; yawDelta: number } | null;
  cancelFrom: { kind: SpecialKind; progress: number; yawDelta: number } | null;
  cancelT: number;
  lastSpecialStartAt: number;
  rollReadyAt: number;
  dizzyReadyAt: number;
  dashEngagementTargetId: string | null;
  idleNoEnemySince: number | null;
  stretchedThisIdle: boolean;
  victoryStep: number;
  victoryNextAt: number;
  /** Next time an enemy may show its idle character special. */
  nextIdleSpecialAt: number;
  /** King roar cooldown (phase roar + idle roar share it). */
  roarReadyAt: number;
  prevBossPhase: number;
}

/** Stable 0..n hash of a unit id: idle phase offsets without Math.random. */
export function hashUnitId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 1000;
}

const CANCEL_BLEND_SECONDS = 0.1;
const MIN_SPECIAL_GAP = 2.0; // at most one special per character per 2s
const ROLL_COOLDOWN = 3.0;
const DIZZY_COOLDOWN = 6.0;
const MAX_CONCURRENT_SPECIALS = 2;

export class BattleMotionDirector {
  private tracks = new Map<string, UnitTrack>();
  private clock = 0;
  private pendingCheerUntil = -1;
  private pendingSpinUntil = -1;
  private victoryAt = -1;

  /** Feed combat events; only the visual-celebration ones matter here. */
  public onEvent(type: string): void {
    if (type === 'wave_cleared') this.pendingCheerUntil = this.clock + 1.4;
    else if (type === 'level_up') this.pendingSpinUntil = this.clock + 1.6;
    else if (type === 'battle_victory') this.victoryAt = this.clock;
    else if (type === 'battle_defeat' || type === 'wave_started') {
      this.pendingCheerUntil = -1;
      this.pendingSpinUntil = -1;
      if (type === 'wave_started') this.victoryAt = -1;
    }
  }

  /** Dev probe: force a special on a unit at a given progress. */
  public force(unitId: string, kind: SpecialKind, progress: number): void {
    const track = this.trackFor(unitId, 0, 0);
    const dur = SPECIAL_DURATIONS[kind];
    track.active = { kind, t: clamp01(progress) * dur, dur, yawDelta: 0 };
    track.cancelFrom = null;
    track.lastSpecialStartAt = this.clock;
  }

  private trackFor(id: string, x: number, z: number): UnitTrack {
    let track = this.tracks.get(id);
    if (!track) {
      track = {
        prevState: UnitState.IDLE,
        prevX: x, prevZ: z,
        active: null,
        cancelFrom: null,
        cancelT: 0,
        lastSpecialStartAt: -Infinity,
        rollReadyAt: 0,
        dizzyReadyAt: 0,
        dashEngagementTargetId: null,
        idleNoEnemySince: null,
        stretchedThisIdle: false,
        victoryStep: 0,
        victoryNextAt: 0,
        // Deterministic per-unit offset so a pack never specials in sync.
        nextIdleSpecialAt: this.clock + 2.5 + (hashUnitId(id) % 40) / 10,
        roarReadyAt: 0,
        prevBossPhase: 0,
      };
      this.tracks.set(id, track);
    }
    return track;
  }

  /**
   * Advance one frame. `dt` should already be scaled to simulation time
   * during battle (so 2x/3x speed keeps specials in sync) and real time
   * during reward/victory phases (so celebrations still play).
   */
  public update(
    units: readonly UnitSnapshot[],
    phase: GamePhase,
    dt: number,
  ): Map<string, SpecialFrame> {
    const frames = new Map<string, SpecialFrame>();
    if (phase === GamePhase.MAIN_MENU || phase === GamePhase.CHARACTER_SELECT) {
      this.tracks.clear();
      return frames;
    }
    this.clock += Math.max(0, dt);
    const now = this.clock;

    const byId = new Map<string, UnitSnapshot>();
    units.forEach((u) => byId.set(u.id, u));
    for (const id of [...this.tracks.keys()]) {
      if (!byId.has(id)) this.tracks.delete(id);
    }

    const enemiesAlive = units.some(
      (u) => u.team === Team.ENEMY && u.state !== UnitState.DEAD && u.state !== UnitState.DYING,
    );
    // A live telegraph must never read as something the roll dodged.
    const slamTelegraphActive = units.some(
      (u) => u.team === Team.ENEMY && u.slamTelegraphTimer > 0,
    );

    let activeCount = 0;
    this.tracks.forEach((t) => { if (t.active) activeCount += 1; });

    for (const unit of units) {
      const track = this.trackFor(unit.id, unit.x, unit.z);
      const vx = dt > 0.0001 ? (unit.x - track.prevX) / dt : 0;
      const vz = dt > 0.0001 ? (unit.z - track.prevZ) / dt : 0;
      const speed = Math.hypot(vx, vz);
      const isPlayer = unit.team === Team.PLAYER;
      const isHero = isPlayer || unit.isBoss;
      const interrupted =
        unit.state === UnitState.HURT ||
        unit.state === UnitState.DYING ||
        unit.state === UnitState.DEAD ||
        unit.state === UnitState.WINDUP ||
        unit.state === UnitState.ATTACKING ||
        Boolean(unit.isCastingSkill);

      // Hurt/death/windup/cast cancel instantly into a short blend-out;
      // the real action is never delayed by a visual special.
      if (track.active && interrupted) {
        track.cancelFrom = {
          kind: track.active.kind,
          progress: clamp01(track.active.t / track.active.dur),
          yawDelta: track.active.yawDelta,
        };
        track.cancelT = 0;
        track.active = null;
        activeCount = Math.max(0, activeCount - 1);
      }

      let started = false;
      const gapOk = now - track.lastSpecialStartAt >= MIN_SPECIAL_GAP;
      const capOk = activeCount < MAX_CONCURRENT_SPECIALS;
      const calm = !interrupted && unit.state !== UnitState.SPAWNING;

      const start = (kind: SpecialKind, dur: number, yawDelta = 0): void => {
        track.active = { kind, t: 0, dur, yawDelta };
        track.cancelFrom = null;
        track.lastSpecialStartAt = now;
        activeCount += 1;
        started = true;
        if (kind === 'roll') track.rollReadyAt = now + ROLL_COOLDOWN;
        if (kind === 'dizzy') track.dizzyReadyAt = now + DIZZY_COOLDOWN;
        if (kind === 'roar') track.roarReadyAt = now + 7;
      };

      if (!track.active && calm && capOk) {
        const target = unit.targetId ? byId.get(unit.targetId) : undefined;
        const distToTarget = target
          ? Math.hypot(target.x - unit.x, target.z - unit.z)
          : Infinity;
        const moveYaw = speed > 0.3 ? Math.atan2(vx, vz) : unit.rotationY;
        const yawDelta = wrapAngle(moveYaw - unit.rotationY);
        const windupAimedAtMe = units.some(
          (u) => u.team !== unit.team && u.state === UnitState.WINDUP && u.targetId === unit.id,
        );

        if (
          unit.isBoss &&
          unit.bossPhase > track.prevBossPhase &&
          now >= track.roarReadyAt &&
          gapOk
        ) {
          // King roars on phase change; he never rolls or goes dizzy.
          start('roar', SPECIAL_DURATIONS.roar);
        } else if (isPlayer && phase === GamePhase.VICTORY && this.victoryAt >= 0) {
          // Victory: backflip, then bow, then dance. Never in normal battle.
          if (now >= track.victoryNextAt) {
            const seq: SpecialKind[] = ['backflip', 'bow', 'dance'];
            const kind = seq[Math.min(track.victoryStep, seq.length - 1)];
            start(kind, SPECIAL_DURATIONS[kind]);
            track.victoryStep += 1;
            track.victoryNextAt = now + SPECIAL_DURATIONS[kind] + 0.15;
          }
        } else if (
          isHero &&
          unit.hp > 0 &&
          unit.hp / Math.max(1, unit.maxHp) < 0.25 &&
          track.prevState === UnitState.HURT &&
          unit.state !== UnitState.HURT &&
          now >= track.dizzyReadyAt &&
          gapOk
        ) {
          // Dizzy only right after hurt recovery at low HP; never replaces
          // death. The King answers with a roar instead.
          if (unit.isBoss) {
            if (now >= track.roarReadyAt) start('roar', SPECIAL_DURATIONS.roar);
          } else {
            start('dizzy', SPECIAL_DURATIONS.dizzy);
          }
        } else if (
          isPlayer &&
          now <= this.pendingCheerUntil &&
          (unit.state === UnitState.IDLE || unit.state === UnitState.MOVING) &&
          gapOk
        ) {
          this.pendingCheerUntil = -1;
          start('cheer', SPECIAL_DURATIONS.cheer);
        } else if (
          isPlayer &&
          now <= this.pendingSpinUntil &&
          unit.state !== UnitState.RECOVERY &&
          gapOk
        ) {
          // Level-up spin. The ultimate cast itself keeps its crouch-leap;
          // spin never overlaps the impact (cast cancels specials anyway).
          this.pendingSpinUntil = -1;
          start('spin', SPECIAL_DURATIONS.spin);
        } else if (
          isPlayer &&
          unit.state === UnitState.MOVING &&
          target &&
          speed > 0.6 &&
          distToTarget > unit.attackRange + 0.5 &&
          distToTarget < unit.attackRange + 2.8 &&
          track.dashEngagementTargetId !== unit.targetId &&
          !windupAimedAtMe &&
          !slamTelegraphActive &&
          gapOk
        ) {
          // Dash-slide closes the last stretch before windup, once per
          // engagement; it ends at attack range because windup cancels it.
          track.dashEngagementTargetId = unit.targetId;
          start('dashslide', SPECIAL_DURATIONS.dashslide, yawDelta);
        } else if (
          unit.state === UnitState.MOVING &&
          speed > 0.8 &&
          now >= track.rollReadyAt &&
          gapOk &&
          !windupAimedAtMe &&
          !slamTelegraphActive &&
          (distToTarget - unit.attackRange > 4.2 || (!enemiesAlive && isPlayer))
        ) {
          // Long reposition / between-wave travel: the character special
          // replaces the hop for this segment and still ends exactly at
          // the destination. Shadowling pounce-rolls, Wisp/Eclipse spin
          // (air / cape turn), Bramble stomps, King roars — no tank/boss
          // ground roll.
          const dur = Math.min(0.7, Math.max(0.55, 2.4 / speed));
          if (unit.team === Team.ENEMY && unit.archetype === EnemyArchetype.TANK) {
            start('stomp', SPECIAL_DURATIONS.stomp);
          } else if (unit.team === Team.ENEMY && unit.archetype === EnemyArchetype.BOSS) {
            if (now >= track.roarReadyAt) start('roar', SPECIAL_DURATIONS.roar);
          } else if (
            unit.team === Team.ENEMY &&
            (unit.archetype === EnemyArchetype.RANGED ||
              unit.archetype === EnemyArchetype.ELITE)
          ) {
            start('spin', 0.62);
          } else {
            start('roll', dur, yawDelta);
          }
        } else if (
          unit.team === Team.ENEMY &&
          unit.state === UnitState.IDLE &&
          now >= track.nextIdleSpecialAt &&
          gapOk &&
          !windupAimedAtMe &&
          !slamTelegraphActive
        ) {
          // Idle character beat, offset per unit: claw stretch, air spin,
          // stomp, cape turn, roar. Capped at 2 specials arena-wide.
          track.nextIdleSpecialAt = now + 6 + (hashUnitId(unit.id) % 50) / 10;
          switch (unit.archetype) {
            case EnemyArchetype.RANGED:
            case EnemyArchetype.ELITE:
              start('spin', 0.62);
              break;
            case EnemyArchetype.TANK:
              start('stomp', SPECIAL_DURATIONS.stomp);
              break;
            case EnemyArchetype.BOSS:
              if (now >= track.roarReadyAt) start('roar', SPECIAL_DURATIONS.roar);
              break;
            default:
              start('stretch', SPECIAL_DURATIONS.stretch);
              break;
          }
        } else if (
          isPlayer &&
          unit.state === UnitState.IDLE &&
          !enemiesAlive &&
          track.idleNoEnemySince !== null &&
          now - track.idleNoEnemySince > 3 &&
          !track.stretchedThisIdle &&
          gapOk
        ) {
          track.stretchedThisIdle = true;
          start('stretch', SPECIAL_DURATIONS.stretch);
        }
      }

      // Idle-between-waves bookkeeping for stretch.
      if (isPlayer && unit.state === UnitState.IDLE && !enemiesAlive) {
        if (track.idleNoEnemySince === null) {
          track.idleNoEnemySince = now;
          track.stretchedThisIdle = false;
        }
      } else {
        track.idleNoEnemySince = null;
      }
      // A finished engagement (windup/attack) re-arms the dash-slide.
      if (unit.state === UnitState.WINDUP || unit.state === UnitState.ATTACKING) {
        track.dashEngagementTargetId = null;
      }
      if (!unit.targetId) track.dashEngagementTargetId = null;

      if (track.active) {
        track.active.t += Math.max(0, dt);
        const progress = clamp01(track.active.t / track.active.dur);
        frames.set(unit.id, {
          kind: track.active.kind,
          progress,
          yawDelta: track.active.yawDelta,
          variant: unit.archetype,
          started,
          cancelFrom: null,
          cancelProgress: 0,
        });
        if (progress >= 1) {
          track.active = null;
          activeCount = Math.max(0, activeCount - 1);
        }
      } else if (track.cancelFrom) {
        track.cancelT += Math.max(0, dt);
        const cancelProgress = clamp01(track.cancelT / CANCEL_BLEND_SECONDS);
        frames.set(unit.id, {
          kind: track.cancelFrom.kind,
          progress: track.cancelFrom.progress,
          yawDelta: track.cancelFrom.yawDelta,
          variant: unit.archetype,
          started: false,
          cancelFrom: track.cancelFrom,
          cancelProgress,
        });
        if (cancelProgress >= 1) track.cancelFrom = null;
      }

      track.prevState = unit.state;
      track.prevX = unit.x;
      track.prevZ = unit.z;
      track.prevBossPhase = Math.max(track.prevBossPhase, unit.bossPhase);
    }

    return frames;
  }
}

/* ------------------------------------------------------------------ */
/* Player fighting styles: per-character stance, locomotion, hurt     */
/* recoil and a 3-variant basic-attack combo that cycles so repeated  */
/* attacks never look identical. Visual only: poses are sampled from  */
/* the existing combat states (windup/attack/recovery timing is the   */
/* engine's, untouched) and every offset stays small enough to read   */
/* at phone size without covering enemies or telegraphs.              */
/* Priority: death > hurt > ultimate cast > attack combo > special >  */
/* micro-move > locomotion > stance.                                  */
/* ------------------------------------------------------------------ */

export type FightCharacterId =
  | 'ignis' | 'aqualis' | 'terron' | 'voltix'
  | 'zephyra' | 'glacius' | 'naturia' | 'umbra';

export interface FightMuzzle {
  /** Side offset from the projectile spawn, + = character's right paw. */
  side: number;
  /** World height of the muzzle pop, aligned with the striking paw. */
  height: number;
}

export interface FightVariant {
  name: string;
  /** Anticipation pose reached at the end of the existing windup. */
  windup: Partial<MotionPose>;
  /** Strike pose shown while the projectile leaves. */
  strike: Partial<MotionPose>;
  muzzle: FightMuzzle;
  /** Extra backward recoil drift through recovery, local units. */
  recoil: number;
}

interface FightStyle {
  /** Stance bounce tempo (rad/s-ish) and height. */
  tempo: number;
  bounce: number;
  basePitch: number;
  baseTilt?: number;
  baseLift: number;
  tiltAmp: number;
  yawAmp: number;
  guardArmX: number;
  guardArmZ: number;
  /** Asymmetric guard: right paw held out sideways (Glacius pointing paw,
   *  readable from behind where a forward paw hides inside the body). */
  guardArmZRight?: number;
  guardLiftRight?: number;
  guardArmXRight?: number;
  guardArmOut?: number;
  /** Sideways stance sway amplitude (Naturia dance). */
  swaySide?: number;
  armWave: number;
  stagger: number;
  legSpread: number;
  squash: number;
  tremble: number;
  microAmp: number;
  microInterval: number;
  moveFreq: number;
  moveHop: number;
  moveLean: number;
  moveTilt: number;
  armSwing: number;
  armMode: 'pump' | 'glide' | 'waddle' | 'skate' | 'flutter' | 'prowl' | 'sway' | 'march';
  hurt: Partial<MotionPose>;
  variants: [FightVariant, FightVariant, FightVariant];
}

const v = (
  name: string,
  windup: Partial<MotionPose>,
  strike: Partial<MotionPose>,
  muzzle: FightMuzzle,
  recoil = 0.08,
): FightVariant => ({ name, windup, strike, muzzle, recoil });

export const FIGHT_STYLES: Record<FightCharacterId, FightStyle> = {
  ignis: {
    tempo: 7.4, bounce: 0.055, basePitch: 0.24, baseTilt: 0.05, baseLift: 0, tiltAmp: 0.05, yawAmp: 0.06,
    guardArmX: -0.85, guardArmZ: 0.42, armWave: 0.16, stagger: 0.22, legSpread: 0.14,
    squash: 0.035, tremble: 0.01, microAmp: 1, microInterval: 1.9,
    moveFreq: 6.4, moveHop: 0.15, moveLean: 0.2, moveTilt: 0.06, armSwing: 0.55, armMode: 'pump',
    hurt: { pitch: -0.3, tilt: 0.14, scaleX: 1.2, scaleY: 0.8, scaleZ: 1.2, lArmZ: -1.05, rArmZ: 1.05, earTilt: 0.34, tailWag: 0.5 },
    variants: [
      v('ember-punch',
        { pitch: -0.14, yaw: -0.34, tilt: -0.08, scaleX: 1.1, scaleY: 0.9, scaleZ: 1.1, rArmX: 0.85, rArmZ: 0.5, lArmX: -1.15, lLegX: -0.3, rLegX: 0.34, earTilt: -0.18 },
        { pitch: 0.42, yaw: 0.3, tilt: 0.1, fwd: 0.24, scaleX: 0.88, scaleY: 1.14, scaleZ: 1.16, rArmX: -1.62, rArmLift: 0.14, lArmX: 0.75, lArmZ: -0.55, lLegX: 0.42, rLegX: -0.48, earTilt: 0.16, tailWag: -0.4, mouthOpen: 0.35 },
        { side: 0.38, height: 1.08 }, 0.1),
      v('magma-uppercut',
        { pitch: 0.28, yaw: -0.35, lift: -0.02, scaleX: 1.16, scaleY: 0.82, scaleZ: 1.16, lArmX: 0.9, lArmZ: -0.45, rArmX: -1.05, lLegX: 0.3, rLegX: 0.3, earTilt: -0.2 },
        { pitch: -0.24, yaw: 0.35, lift: 0.4, fwd: 0.12, scaleX: 0.9, scaleY: 1.22, scaleZ: 0.94, lArmX: -2.75, lArmLift: 0.46, lArmZ: -0.2, rArmZ: 1.2, lLegX: -0.65, rLegX: -0.65, legFwd: 0.15, earTilt: -0.26, mouthOpen: 0.5 },
        { side: -0.36, height: 1.62 }, 0.1),
      v('jump-flame-spray',
        { pitch: 0.16, yaw: -1.15, tilt: 0.16, lift: 0.04, scaleY: 0.92, scaleX: 1.08, scaleZ: 1.08, lArmZ: -1.25, rArmZ: 0.35, rLegX: 0.55, lagLock: 0.55, accessoryFlare: 0.05 },
        { pitch: 0.22, yaw: Math.PI * 2 - 0.55, tilt: -0.2, lift: 0.34, fwd: 0.1, scaleX: 0.94, scaleY: 1.1, scaleZ: 0.96, lArmZ: -1.65, rArmZ: 1.65, lArmLift: 0.2, rArmLift: 0.2, armOut: 0.12, rLegX: -1.35, legFwd: 0.2, lLegX: 0.35, earTilt: -0.2, tailWag: 0.55, lagLock: 0.9, accessoryFlare: 0.09 },
        { side: -0.22, height: 0.82 }, 0.06),
    ],
  },
  aqualis: {
    tempo: 4.6, bounce: 0.04, basePitch: 0.1, baseTilt: 0.13, baseLift: 0.02, tiltAmp: 0.13, yawAmp: 0.1,
    guardArmX: -0.55, guardArmZ: 0.72, armWave: 0.3, stagger: 0.12, legSpread: 0.1,
    squash: 0.045, tremble: 0.004, microAmp: 0.9, microInterval: 2.2,
    moveFreq: 5.2, moveHop: 0.11, moveLean: 0.13, moveTilt: 0.12, armSwing: 0.4, armMode: 'sway',
    hurt: { pitch: -0.16, tilt: -0.22, lift: 0.07, scaleX: 1.3, scaleY: 0.72, scaleZ: 1.3, lArmZ: -0.9, rArmZ: 0.9, earTilt: 0.4 },
    variants: [
      v('palm-push',
        { pitch: -0.1, yaw: 0.22, scaleX: 1.08, scaleY: 0.93, scaleZ: 1.08, lArmX: 0.55, rArmX: 0.55, lArmZ: -0.35, rArmZ: 0.35, earTilt: 0.12 },
        { pitch: 0.3, fwd: 0.2, scaleX: 0.92, scaleY: 1.08, scaleZ: 1.14, lArmX: -1.5, rArmX: -1.5, lArmZ: -0.18, rArmZ: 0.18, lLegX: 0.3, rLegX: -0.36, tailWag: 0.3 },
        { side: 0, height: 1.02 }, 0.12),
      v('half-turn-splash-sweep',
        { yaw: -0.9, tilt: -0.14, lift: 0.06, scaleY: 0.94, lArmZ: -1.4, rArmZ: 0.5, lagLock: 0.5, accessoryFlare: 0.05 },
        { yaw: 2.85, tilt: 0.2, lift: 0.18, scaleX: 0.95, scaleY: 1.12, scaleZ: 0.95, lArmZ: -1.8, rArmZ: 1.8, lArmLift: 0.26, rArmLift: 0.26, armOut: 0.14, lLegX: -0.45, rLegX: 0.4, earTilt: -0.16, tailWag: 0.5, lagLock: 0.9, accessoryFlare: 0.1 },
        { side: 0.3, height: 1.24 }, 0.05),
      v('hop-droplet-toss',
        { pitch: 0.18, lift: -0.02, scaleX: 1.16, scaleY: 0.82, scaleZ: 1.16, lArmX: 0.7, rArmX: -1.9, rArmLift: 0.3, lLegX: 0.25, rLegX: 0.25 },
        { pitch: -0.22, lift: 0.42, fwd: 0.08, scaleX: 0.9, scaleY: 1.2, scaleZ: 0.9, lArmX: -2.55, lArmLift: 0.4, lArmZ: -0.35, rArmX: -2.7, rArmLift: 0.44, rArmZ: 0.25, lLegX: -0.6, rLegX: -0.6, legFwd: 0.14, earTilt: -0.22, mouthOpen: 0.3 },
        { side: 0.34, height: 1.5 }, 0.07),
    ],
  },
  terron: {
    tempo: 2.8, bounce: 0.018, basePitch: 0.16, baseLift: -0.02, tiltAmp: 0.035, yawAmp: 0.03,
    guardArmX: -0.7, guardArmZ: 0.55, armWave: 0.07, stagger: 0.3, legSpread: 0.24,
    squash: 0.03, tremble: 0.016, microAmp: 0.55, microInterval: 2.6,
    moveFreq: 4.2, moveHop: 0.06, moveLean: 0.16, moveTilt: 0.15, armSwing: 0.3, armMode: 'waddle',
    hurt: { pitch: -0.06, tilt: 0.05, scaleX: 1.1, scaleY: 0.92, scaleZ: 1.1, lArmZ: -0.35, rArmZ: 0.35, earTilt: 0.2 },
    variants: [
      v('overhead-slam',
        { pitch: -0.24, lift: 0.1, scaleX: 1.16, scaleY: 0.88, scaleZ: 1.16, lArmX: -2.65, rArmX: -2.65, lArmLift: 0.38, rArmLift: 0.38, lArmZ: -0.42, rArmZ: 0.42, earTilt: -0.2 },
        { pitch: 0.58, lift: -0.04, fwd: 0.16, scaleX: 1.28, scaleY: 0.72, scaleZ: 1.24, lArmX: -0.35, rArmX: -0.35, lArmZ: -0.6, rArmZ: 0.6, lLegX: 0.2, rLegX: 0.2, earTilt: 0.46, mouthOpen: 0.4 },
        { side: 0, height: 0.68 }, 0.06),
      v('side-slam',
        { pitch: 0.05, yaw: 0.5, side: -0.1, scaleX: 1.12, scaleY: 0.9, scaleZ: 1.12, rArmX: 0.65, lArmX: -0.9, lLegX: -0.35, rLegX: 0.4 },
        { pitch: 0.4, yaw: -0.42, tilt: 0.18, fwd: 0.28, side: 0.08, scaleX: 0.94, scaleY: 1.06, scaleZ: 1.2, rArmX: -1.25, rArmZ: 0.3, lArmX: 0.7, lLegX: 0.45, rLegX: -0.55, earTilt: 0.18 },
        { side: 0.34, height: 1.1 }, 0.12),
      v('jump-stomp',
        { pitch: -0.14, lift: 0.34, scaleX: 1.1, scaleY: 0.92, scaleZ: 1.08, rLegX: -0.95, legFwd: 0.16, lArmZ: -0.95, rArmZ: 0.95, earTilt: -0.14 },
        { pitch: 0.34, lift: -0.03, fwd: 0.1, scaleX: 1.3, scaleY: 0.7, scaleZ: 1.26, rLegX: -0.25, lArmX: -0.5, rArmX: -0.5, lArmZ: -0.45, rArmZ: 0.45, earTilt: 0.4, tailWag: 0.25 },
        { side: 0, height: 0.55 }, 0.04),
    ],
  },
  voltix: {
    tempo: 10.5, bounce: 0.045, basePitch: 0.12, baseLift: 0.015, tiltAmp: 0.07, yawAmp: 0.09,
    guardArmX: -1.05, guardArmZ: 0.3, armWave: 0.22, stagger: 0.26, legSpread: 0.12,
    squash: 0.028, tremble: 0.014, microAmp: 1.15, microInterval: 1.7,
    moveFreq: 7.6, moveHop: 0.17, moveLean: 0.26, moveTilt: 0.09, armSwing: 0.7, armMode: 'pump',
    hurt: { pitch: -0.24, tilt: -0.18, lift: 0.1, scaleX: 0.86, scaleY: 1.16, scaleZ: 0.86, lArmZ: -1.3, rArmZ: 1.3, earTilt: -0.3, tailWag: 0.6 },
    variants: [
      v('right-jab',
        { pitch: -0.08, yaw: 0.3, scaleY: 0.94, scaleX: 1.06, scaleZ: 1.06, lArmX: 0.8, rArmX: -1.2, lLegX: 0.32, rLegX: -0.3 },
        { pitch: 0.36, yaw: -0.34, fwd: 0.26, scaleX: 0.88, scaleY: 1.12, scaleZ: 1.18, lArmX: -1.7, lArmLift: 0.12, rArmX: 0.8, rArmZ: 0.55, lLegX: -0.55, rLegX: 0.48, earTilt: 0.14 },
        { side: -0.38, height: 1.1 }, 0.09),
      v('left-jab',
        { pitch: -0.06, yaw: -0.32, tilt: 0.1, lift: 0.04, scaleY: 0.93, scaleX: 1.07, scaleZ: 1.07, rArmX: 0.85, lArmX: -1.25, rLegX: 0.34, lLegX: -0.28 },
        { pitch: 0.38, yaw: 0.36, tilt: -0.12, lift: 0.14, fwd: 0.27, scaleX: 0.88, scaleY: 1.14, scaleZ: 1.18, rArmX: -1.72, rArmLift: 0.14, lArmX: 0.85, lArmZ: -0.55, rLegX: -0.58, lLegX: 0.5, earTilt: 0.14, tailWag: 0.45 },
        { side: 0.38, height: 1.12 }, 0.09),
      v('spin-stop-bolt',
        { yaw: 1.05, pitch: -0.12, lift: 0.05, scaleY: 0.93, rArmX: -2.3, rArmLift: 0.3, lArmZ: -1.2, lagLock: 0.55, accessoryFlare: 0.05 },
        { yaw: -(Math.PI * 2 - 0.6), pitch: 0.28, tilt: -0.14, lift: 0.3, fwd: 0.12, scaleX: 0.92, scaleY: 1.14, scaleZ: 0.94, rArmX: -1.75, rArmLift: 0.18, lArmZ: -1.7, lArmLift: 0.2, armOut: 0.1, lLegX: -0.65, rLegX: 0.45, earTilt: -0.18, lagLock: 0.9, accessoryFlare: 0.09 },
        { side: -0.3, height: 1.36 }, 0.06),
    ],
  },
  zephyra: {
    tempo: 6.4, bounce: 0.065, basePitch: 0.14, baseLift: 0.08, tiltAmp: 0.11, yawAmp: 0.14,
    guardArmX: -0.35, guardArmZ: 0.95, armWave: 0.34, stagger: 0.1, legSpread: 0.08,
    squash: 0.024, tremble: 0.003, microAmp: 1.1, microInterval: 1.5,
    moveFreq: 5.6, moveHop: 0.14, moveLean: 0.18, moveTilt: 0.1, armSwing: 0.35, armMode: 'flutter',
    hurt: { pitch: -0.2, tilt: 0.26, lift: 0.16, scaleX: 0.9, scaleY: 1.12, scaleZ: 0.9, lArmZ: -1.5, rArmZ: 1.5, earTilt: 0.3, tailWag: 0.45 },
    variants: [
      v('jump-sickle-right',
        { pitch: 0.26, yaw: -0.4, lift: -0.02, scaleX: 1.13, scaleY: 0.85, scaleZ: 1.13, rArmX: 0.85, rArmZ: 0.6, lArmZ: -1.1, lLegX: 0.3, rLegX: 0.3, lagLock: 0.4 },
        { pitch: 0.2, yaw: 0.55, tilt: -0.18, lift: 0.36, fwd: 0.14, scaleX: 0.92, scaleY: 1.15, scaleZ: 0.96, rArmX: -1.6, rArmZ: -0.7, rArmLift: 0.18, lArmZ: -1.5, lArmLift: 0.2, armOut: 0.1, rLegX: -0.8, legFwd: 0.16, lLegX: 0.42, earTilt: -0.16, lagLock: 0.85, accessoryFlare: 0.08 },
        { side: 0.4, height: 1.24 }, 0.06),
      v('land-spin-sickle-left',
        { yaw: 0.95, tilt: 0.14, lift: 0.08, scaleY: 0.95, lArmZ: -1.5, lArmLift: 0.24, rArmZ: 0.55, lagLock: 0.55, accessoryFlare: 0.05 },
        { yaw: -(Math.PI * 2 - 0.6), tilt: -0.14, lift: 0.1, scaleX: 1.06, scaleY: 0.92, scaleZ: 1.06, lArmX: -1.55, lArmZ: 0.75, rArmZ: 1.45, rArmLift: 0.2, armOut: 0.12, lLegX: -0.5, rLegX: 0.45, earTilt: 0.12, tailWag: -0.5, lagLock: 0.9, accessoryFlare: 0.09 },
        { side: -0.4, height: 1.08 }, 0.07),
      v('tornado-360',
        { yaw: -1.25, tilt: 0.12, lift: 0.1, scaleY: 0.95, lArmZ: -0.6, rArmZ: 1.5, rArmLift: 0.24, lagLock: 0.55, accessoryFlare: 0.06 },
        { yaw: Math.PI * 2 - 0.45, tilt: -0.16, lift: 0.48, scaleX: 0.92, scaleY: 1.16, scaleZ: 0.92, lArmZ: -1.9, rArmZ: 1.9, lArmLift: 0.3, rArmLift: 0.3, armOut: 0.16, lLegX: -0.75, legFwd: 0.16, rLegX: 0.3, earTilt: -0.14, tailWag: 0.5, lagLock: 0.9, accessoryFlare: 0.1 },
        { side: 0, height: 1.48 }, 0.04),
    ],
  },
  glacius: {
    // Ice statue: near-zero bounce/tilt, one paw held out pointing.
    tempo: 2.6, bounce: 0.005, basePitch: 0.03, baseLift: 0.01, tiltAmp: 0.018, yawAmp: 0.018,
    guardArmX: -1.15, guardArmZ: 0.5, guardArmZRight: 1.45, guardLiftRight: 0.3,
    guardArmXRight: -0.1, guardArmOut: 0.26,
    armWave: 0.015, stagger: 0.18, legSpread: 0.16,
    squash: 0.012, tremble: 0.005, microAmp: 0.6, microInterval: 2.8,
    moveFreq: 4.8, moveHop: 0.05, moveLean: 0.2, moveTilt: 0.13, armSwing: 0.28, armMode: 'skate',
    hurt: { pitch: -0.12, yaw: 0.3, tilt: -0.42, scaleX: 0.94, scaleY: 1.04, scaleZ: 0.94, lArmZ: -1.15, rArmZ: 1.15, lArmLift: 0.16, rArmLift: 0.16, armOut: 0.26, earTilt: 0.26 },
    variants: [
      v('crystal-thrust',
        { pitch: -0.16, yaw: -0.28, scaleX: 1.07, scaleY: 0.94, scaleZ: 1.07, rArmX: 0.7, rArmZ: 0.9, lArmX: -1.3, lArmLift: 0.14, lArmZ: -0.7, armOut: 0.1, rLegX: 0.38 },
        { pitch: 0.38, yaw: 0.45, fwd: 0.27, scaleX: 0.9, scaleY: 1.1, scaleZ: 1.2, rArmX: -1.68, rArmZ: 1.15, rArmLift: 0.22, lArmX: 0.8, lArmZ: -0.85, armOut: 0.3, lLegX: 0.48, rLegX: -0.58, earTilt: 0.12 },
        { side: 0.37, height: 1.16 }, 0.1),
      v('diagonal-ice-sweep',
        { pitch: 0.14, tilt: 0.26, side: 0.12, scaleX: 1.1, scaleY: 0.9, scaleZ: 1.1, lArmZ: -1.4, lArmLift: 0.18, rArmZ: 0.5, armOut: 0.12, lLegX: 0.55, rLegX: -0.4 },
        { pitch: 0.34, tilt: -0.38, side: -0.18, lift: 0.08, fwd: 0.2, scaleX: 0.92, scaleY: 1.06, scaleZ: 1.14, lArmZ: -0.5, rArmZ: 1.75, rArmLift: 0.3, armOut: 0.28, lLegX: -0.85, rLegX: 0.75, legFwd: 0.14, tailWag: 0.35 },
        { side: -0.32, height: 0.86 }, 0.09),
      v('triple-needle-fan',
        { pitch: -0.2, lift: 0.04, scaleX: 1.12, scaleY: 0.9, scaleZ: 1.12, lArmX: -2.35, rArmX: -2.35, lArmLift: 0.36, rArmLift: 0.36, lArmZ: -1.25, rArmZ: 1.25, armOut: 0.16 },
        { pitch: 0.3, yaw: 0.55, lift: 0.26, fwd: 0.1, scaleX: 0.94, scaleY: 1.14, scaleZ: 1.04, lArmX: -1.35, rArmX: -1.35, lArmZ: -2.05, rArmZ: 2.05, lArmLift: 0.42, rArmLift: 0.42, armOut: 0.34, lLegX: -0.4, rLegX: -0.4, earTilt: -0.12, accessoryFlare: 0.06 },
        { side: 0, height: 1.42 }, 0.08),
    ],
  },
  naturia: {
    // Gentle dance: wide side sway, arms flowing out where the camera sees.
    tempo: 4.9, bounce: 0.042, basePitch: 0.06, baseLift: 0.02, tiltAmp: 0.2, yawAmp: 0.08,
    guardArmX: -0.5, guardArmZ: 1.08, guardArmOut: 0.22, swaySide: 0.07, armWave: 0.36, stagger: 0.14, legSpread: 0.12,
    squash: 0.04, tremble: 0.004, microAmp: 0.95, microInterval: 1.8,
    moveFreq: 5.4, moveHop: 0.12, moveLean: 0.14, moveTilt: 0.11, armSwing: 0.42, armMode: 'sway',
    hurt: { pitch: -0.18, tilt: 0.28, lift: 0.1, scaleX: 1.22, scaleY: 0.8, scaleZ: 1.22, lArmZ: -1.5, rArmZ: 1.5, lArmLift: 0.2, rArmLift: 0.2, armOut: 0.28, earTilt: 0.42, tailWag: 0.55 },
    variants: [
      v('half-turn-petal',
        { yaw: 0.95, tilt: -0.12, lift: 0.05, scaleY: 0.94, rArmZ: 1.45, rArmLift: 0.22, lArmZ: -0.55, armOut: 0.12, lagLock: 0.5, accessoryFlare: 0.05 },
        { yaw: -2.8, tilt: 0.18, lift: 0.2, scaleX: 0.94, scaleY: 1.13, scaleZ: 0.94, lArmZ: -1.85, rArmZ: 1.85, lArmLift: 0.3, rArmLift: 0.3, armOut: 0.3, lLegX: 0.42, rLegX: -0.5, earTilt: -0.15, tailWag: 0.48, lagLock: 0.9, accessoryFlare: 0.1 },
        { side: 0.32, height: 1.3 }, 0.05),
      v('bow-rise-seed-lob',
        { pitch: 0.52, scaleX: 1.12, scaleY: 0.88, scaleZ: 1.12, lArmX: 0.75, lArmZ: -0.85, rArmX: -2.05, rArmLift: 0.38, rArmZ: 1.1, armOut: 0.12, lLegX: 0.28, rLegX: 0.28 },
        { pitch: -0.28, tilt: -0.14, lift: 0.38, fwd: 0.06, scaleX: 0.9, scaleY: 1.19, scaleZ: 0.9, lArmZ: -1.35, lArmLift: 0.14, rArmX: -2.8, rArmLift: 0.5, rArmZ: 1.9, armOut: 0.28, lLegX: -0.62, rLegX: -0.62, legFwd: 0.15, earTilt: -0.2, mouthOpen: 0.28 },
        { side: 0.35, height: 1.55 }, 0.07),
      v('bloom-open',
        { pitch: 0.34, lift: -0.01, scaleX: 1.14, scaleY: 0.86, scaleZ: 1.14, lArmX: 0.7, rArmX: 0.7, lArmZ: -0.65, rArmZ: 0.65, armOut: 0.1, earTilt: 0.18 },
        // Small bloom: both paws open up-and-out like petals, clearly
        // wider/taller than combo 1 (turn) and combo 2 (one paw up).
        { pitch: -0.26, lift: 0.34, fwd: 0.08, scaleX: 0.94, scaleY: 1.16, scaleZ: 0.96, lArmX: -2.5, rArmX: -2.5, lArmLift: 0.48, rArmLift: 0.48, lArmZ: -2.2, rArmZ: 2.2, armOut: 0.36, lLegX: -0.55, rLegX: -0.55, legFwd: 0.13, earTilt: -0.2, mouthOpen: 0.3, accessoryFlare: 0.07 },
        { side: 0, height: 1.5 }, 0.06),
    ],
  },
  umbra: {
    tempo: 4.2, bounce: 0.03, basePitch: 0.18, baseTilt: 0.21, baseLift: 0, tiltAmp: 0.06, yawAmp: 0.12,
    guardArmX: -1.15, guardArmZ: 0.48, armWave: 0.12, stagger: 0.28, legSpread: 0.18,
    squash: 0.032, tremble: 0.006, microAmp: 0.85, microInterval: 2.0,
    moveFreq: 5.8, moveHop: 0.09, moveLean: 0.3, moveTilt: 0.07, armSwing: 0.38, armMode: 'prowl',
    hurt: { pitch: 0.16, tilt: -0.24, lift: -0.02, scaleX: 1.26, scaleY: 0.7, scaleZ: 1.26, lArmZ: -0.8, rArmZ: 0.8, earTilt: 0.38 },
    variants: [
      v('right-claw-swipe',
        { pitch: 0.08, yaw: 0.55, scaleX: 1.1, scaleY: 0.9, scaleZ: 1.1, lArmX: -2.15, lArmLift: 0.3, lArmZ: -0.7, rArmX: 0.6, earTilt: -0.2 },
        { pitch: 0.44, yaw: -0.62, tilt: -0.16, fwd: 0.22, scaleX: 0.9, scaleY: 1.1, scaleZ: 1.16, lArmX: -1.45, lArmZ: 0.85, rArmX: 0.85, rArmZ: 0.65, lLegX: -0.55, rLegX: 0.5, earTilt: 0.14, tailWag: -0.5 },
        { side: -0.42, height: 1.12 }, 0.1),
      v('left-claw-swipe',
        { pitch: 0.08, yaw: -0.55, scaleX: 1.1, scaleY: 0.9, scaleZ: 1.1, rArmX: -2.15, rArmLift: 0.3, rArmZ: 0.7, lArmX: 0.6, earTilt: -0.2 },
        { pitch: 0.44, yaw: 0.62, tilt: 0.16, lift: 0.12, fwd: 0.22, scaleX: 0.9, scaleY: 1.1, scaleZ: 1.16, rArmX: -1.45, rArmZ: -0.85, lArmX: 0.85, lArmZ: -0.65, rLegX: -0.55, lLegX: 0.5, earTilt: 0.14, tailWag: 0.5 },
        { side: 0.42, height: 1.12 }, 0.1),
      v('shadow-back-jump',
        { pitch: 0.3, lift: -0.03, scaleX: 1.18, scaleY: 0.8, scaleZ: 1.18, lArmX: 0.85, rArmX: 0.85, lArmZ: -0.4, rArmZ: 0.4, earTilt: -0.26 },
        { pitch: -0.18, yaw: 0.4, tilt: 0.22, lift: 0.34, fwd: -0.16, side: 0.1, scaleX: 0.88, scaleY: 1.2, scaleZ: 0.88, lArmZ: -1.6, rArmX: -1.9, rArmLift: 0.24, lLegX: -0.7, rLegX: 0.55, legFwd: 0.12, tailWag: 0.55, accessoryFlare: 0.07 },
        { side: 0.4, height: 1.22 }, 0.06),
    ],
  },
};

export function fightStyleFor(definitionId: string): FightStyle {
  return FIGHT_STYLES[definitionId as FightCharacterId] ?? FIGHT_STYLES.ignis;
}

export type FightMicroKind = 'sidestep' | 'crouch' | 'shimmy' | 'pawshake';
const FIGHT_MICRO_KINDS: FightMicroKind[] = ['sidestep', 'crouch', 'shimmy', 'pawshake'];
const FIGHT_MICRO_SECONDS = 0.34;
/** Combo resets when the next windup starts this long after recovery. */
export const FIGHT_COMBO_WINDOW_SECONDS = 2.0;

export interface FightFrame {
  characterId: string;
  comboIndex: number;
  variantName: string;
  microKind: FightMicroKind | null;
  microProgress: number;
  microDir: 1 | -1;
  /** Sideways lean from turning, radians, bounded. */
  turnLean: number;
  hasTarget: boolean;
  recoveryProgress: number;
  muzzle: FightMuzzle;
}

interface FightTrack {
  characterId: string;
  combo: number;
  prevState: UnitState;
  prevCasting: boolean;
  lastAttackEndAt: number;
  lastAttackTargetId: string | null;
  recoveryDur: number;
  microIndex: number;
  microStartAt: number;
  nextMicroAt: number;
  prevYaw: number;
  turnLean: number;
  lastFrame: FightFrame | null;
}

/**
 * Tracks the combo sequence + combat micro-moves per player unit.
 * Combo advances after each completed recovery and resets on hurt,
 * ultimate cast, death, wave change, or a long pause between attacks.
 */
export class FightStyleDirector {
  private tracks = new Map<string, FightTrack>();
  private clock = 0;

  public onEvent(type: string): void {
    if (
      type === 'wave_started' || type === 'battle_victory' ||
      type === 'battle_defeat' || type === 'skill_windup'
    ) {
      this.tracks.forEach((t) => {
        t.combo = 0;
        t.microStartAt = -Infinity;
      });
    }
  }

  /** Dev probe: set the combo index the next attack will use. */
  public forceCombo(unitId: string, combo: number): void {
    const track = this.trackFor(unitId, 'ignis', 0);
    track.combo = ((Math.floor(combo) % 3) + 3) % 3;
    track.lastAttackEndAt = this.clock;
  }

  public frameFor(unitId: string): FightFrame | null {
    return this.tracks.get(unitId)?.lastFrame ?? null;
  }

  private trackFor(id: string, characterId: string, yaw: number): FightTrack {
    let track = this.tracks.get(id);
    if (!track) {
      track = {
        characterId,
        combo: 0,
        prevState: UnitState.IDLE,
        prevCasting: false,
        lastAttackEndAt: -Infinity,
        lastAttackTargetId: null,
        recoveryDur: 0.16,
        microIndex: hashUnitId(id) % 4,
        microStartAt: -Infinity,
        nextMicroAt: this.clock + 1.1 + (hashUnitId(id) % 90) / 100,
        prevYaw: yaw,
        turnLean: 0,
        lastFrame: null,
      };
      this.tracks.set(id, track);
    }
    return track;
  }

  public update(
    units: readonly UnitSnapshot[],
    phase: GamePhase,
    dt: number,
    specialActiveIds: ReadonlySet<string> = new Set(),
  ): Map<string, FightFrame> {
    const frames = new Map<string, FightFrame>();
    if (phase === GamePhase.MAIN_MENU || phase === GamePhase.CHARACTER_SELECT) {
      this.tracks.clear();
      return frames;
    }
    this.clock += Math.max(0, dt);
    const now = this.clock;
    const inBattle = phase === GamePhase.BATTLE || phase === GamePhase.BOSS_BATTLE;
    const aliveIds = new Set(units.map((u) => u.id));
    for (const id of [...this.tracks.keys()]) {
      if (!aliveIds.has(id)) this.tracks.delete(id);
    }

    for (const unit of units) {
      if (unit.team !== Team.PLAYER) continue;
      const track = this.trackFor(unit.id, unit.definitionId, unit.rotationY);
      if (track.characterId !== unit.definitionId) {
        track.characterId = unit.definitionId;
        track.combo = 0;
        track.microStartAt = -Infinity;
      }
      const style = fightStyleFor(unit.definitionId);
      const casting = Boolean(unit.isCastingSkill);
      const entered = (s: UnitState): boolean =>
        unit.state === s && track.prevState !== s;

      // Interruptions reset the combo; a completed recovery advances it.
      if (
        entered(UnitState.HURT) || entered(UnitState.DYING) ||
        entered(UnitState.DEAD) || (casting && !track.prevCasting)
      ) {
        track.combo = 0;
        track.microStartAt = -Infinity;
      }
      if (track.prevState === UnitState.RECOVERY && unit.state !== UnitState.RECOVERY) {
        if (unit.state !== UnitState.HURT && unit.state !== UnitState.DYING) {
          track.combo = (track.combo + 1) % 3;
          track.lastAttackEndAt = now;
        }
      }
      if (entered(UnitState.WINDUP)) {
        if (
          now - track.lastAttackEndAt > FIGHT_COMBO_WINDOW_SECONDS ||
          (track.lastAttackTargetId !== null &&
            unit.targetId !== track.lastAttackTargetId)
        ) {
          track.combo = 0;
        }
        track.lastAttackTargetId = unit.targetId;
        track.microStartAt = -Infinity;
      }
      if (entered(UnitState.RECOVERY)) {
        track.recoveryDur = Math.max(0.05, unit.stateTimer);
      }

      // Turn lean: damped, bounded, decays while attacking.
      if (dt > 0.0001) {
        const yawVel = Math.max(-6, Math.min(6, wrapAngle(unit.rotationY - track.prevYaw) / dt));
        const attacking =
          unit.state === UnitState.WINDUP || unit.state === UnitState.ATTACKING;
        const target = attacking
          ? 0
          : Math.max(-0.2, Math.min(0.2, -yawVel * 0.045));
        track.turnLean += (target - track.turnLean) * Math.min(1, dt * 10);
      }
      track.prevYaw = unit.rotationY;

      // Combat micro-moves between attacks: small, rotating, never while
      // a battle special owns the pose or an attack is in flight.
      const microAge = now - track.microStartAt;
      let microKind: FightMicroKind | null = null;
      let microProgress = 0;
      if (microAge >= 0 && microAge < FIGHT_MICRO_SECONDS) {
        microKind = FIGHT_MICRO_KINDS[track.microIndex % FIGHT_MICRO_KINDS.length];
        microProgress = microAge / FIGHT_MICRO_SECONDS;
      } else if (
        inBattle && !casting && !specialActiveIds.has(unit.id) &&
        (unit.state === UnitState.IDLE || unit.state === UnitState.MOVING) &&
        (unit.targetId !== null || unit.state === UnitState.MOVING) &&
        now >= track.nextMicroAt
      ) {
        track.microIndex += 1;
        track.microStartAt = now;
        track.nextMicroAt =
          now + style.microInterval + (hashUnitId(unit.id) % 60) / 100;
        microKind = FIGHT_MICRO_KINDS[track.microIndex % FIGHT_MICRO_KINDS.length];
        microProgress = 0;
      }
      if (unit.state !== UnitState.IDLE && unit.state !== UnitState.MOVING) {
        microKind = null;
      }

      const variant = style.variants[track.combo];
      const frame: FightFrame = {
        characterId: unit.definitionId,
        comboIndex: track.combo,
        variantName: variant.name,
        microKind,
        microProgress,
        microDir: track.microIndex % 2 === 0 ? 1 : -1,
        turnLean: track.turnLean,
        hasTarget: unit.targetId !== null,
        recoveryProgress: unit.state === UnitState.RECOVERY
          ? clamp01(1 - unit.stateTimer / track.recoveryDur)
          : 0,
        muzzle: variant.muzzle,
      };
      track.lastFrame = frame;
      frames.set(unit.id, frame);
      track.prevState = unit.state;
      track.prevCasting = casting;
    }
    return frames;
  }
}

/** Per-character combat stance: guard arms + bounce at its own tempo. */
export function sampleFightStance(
  style: FightStyle,
  time: number,
  hasTarget: boolean,
): MotionPose {
  const amp = hasTarget ? 1 : 0.55;
  const beat = Math.sin(time * style.tempo);
  const beat2 = Math.sin(time * style.tempo * 0.5 + 1.3);
  return pose({
    pitch: style.basePitch + beat * 0.03 * amp,
    yaw: beat2 * style.yawAmp * amp,
    tilt: (style.baseTilt ?? 0) + beat2 * style.tiltAmp * amp,
    lift: style.baseLift + Math.abs(beat) * style.bounce * amp,
    side: beat2 * (style.swaySide ?? 0) * amp,
    scaleX: 1 + beat * style.squash * amp,
    scaleY: 1 - beat * style.squash * amp,
    scaleZ: 1 + beat * style.squash * amp,
    lArmX: style.guardArmX + beat * style.armWave * amp,
    rArmX: (style.guardArmXRight ?? style.guardArmX) - beat * style.armWave * amp,
    lArmZ: -style.guardArmZ - Math.max(0, beat) * 0.12 * amp,
    rArmZ: (style.guardArmZRight ?? style.guardArmZ) + Math.max(0, -beat) * 0.12 * amp,
    rArmLift: style.guardLiftRight ?? 0,
    armOut: style.guardArmOut ?? (0.05 + Math.max(style.guardArmZ, style.guardArmZRight ?? 0) * 0.05),
    lLegX: -style.stagger,
    rLegX: style.stagger,
    lLegZ: -style.legSpread,
    rLegZ: style.legSpread,
    earTilt: beat * 0.08 * amp,
    tailWag: Math.sin(time * style.tempo * 0.8) * 0.3 * amp,
  });
}

function sampleFightMove(style: FightStyle, unit: UnitSnapshot, time: number): MotionPose {
  const stride = unit.walkDistance * style.moveFreq;
  const swing = Math.sin(stride);
  const hop = Math.abs(Math.sin(stride));
  const out = pose({
    pitch: style.moveLean,
    tilt: swing * style.moveTilt,
    lift: style.baseLift * 0.6 + hop * style.moveHop,
    scaleX: 1 + (1 - hop) * style.squash * 1.4,
    scaleY: 1 - (1 - hop) * style.squash * 1.6 + hop * 0.02,
    scaleZ: 1 + (1 - hop) * style.squash * 1.4,
    lLegX: swing * 0.6,
    rLegX: -swing * 0.6,
    lLegZ: -style.legSpread * 0.7,
    rLegZ: style.legSpread * 0.7,
    earTilt: -0.1 - hop * 0.08,
    tailWag: Math.sin(time * 6.2) * 0.32,
  });
  switch (style.armMode) {
    case 'pump': // Ignis/Voltix: fists pumping against the stride
      out.lArmX = style.guardArmX * 0.7 - swing * style.armSwing;
      out.rArmX = style.guardArmX * 0.7 + swing * style.armSwing;
      out.lArmZ = -0.35; out.rArmZ = 0.35;
      break;
    case 'sway': // Aqualis/Naturia: arms flowing side to side
      out.lArmX = -0.45 + swing * style.armSwing * 0.6;
      out.rArmX = -0.45 - swing * style.armSwing * 0.6;
      out.lArmZ = -0.85 + swing * 0.3;
      out.rArmZ = 0.85 + swing * 0.3;
      out.side = Math.sin(stride * 0.5) * 0.05;
      break;
    case 'waddle': // Terron: heavy side-to-side rock, arms low
      out.lArmX = -swing * style.armSwing;
      out.rArmX = swing * style.armSwing;
      out.lArmZ = -0.5; out.rArmZ = 0.5;
      out.side = swing * 0.045;
      break;
    case 'flutter': // Zephyra: arms trailing like wings, gliding hops
      out.lArmX = 0.55 + Math.sin(time * 7.5) * 0.22;
      out.rArmX = 0.55 - Math.sin(time * 7.5) * 0.22;
      out.lArmZ = -1.05; out.rArmZ = 1.05;
      out.lift += 0.05;
      out.yaw = Math.sin(stride * 0.5) * 0.09;
      break;
    case 'skate': // Glacius: long glide, pointing paw out, legs scissoring wide
      out.lArmX = -0.9 - swing * style.armSwing;
      out.rArmX = 0.65 + swing * style.armSwing;
      out.lArmZ = -0.4; out.rArmZ = 1.2; out.rArmLift = 0.18; out.armOut = 0.1;
      out.lLegX = swing * 0.85;
      out.rLegX = -swing * 0.85;
      out.side = Math.sin(stride * 0.5) * 0.07;
      break;
    case 'prowl': // Umbra: low creep, claws forward, zigzag sway
      out.lArmX = -1.05 - swing * style.armSwing * 0.7;
      out.rArmX = -1.05 + swing * style.armSwing * 0.7;
      out.lArmZ = -0.45; out.rArmZ = 0.45;
      out.side = Math.sin(stride * 0.5) * 0.08;
      out.yaw = Math.sin(stride * 0.5) * 0.12;
      break;
    default:
      out.lArmX = -swing * style.armSwing;
      out.rArmX = swing * style.armSwing;
  }
  return out;
}

/** Small between-attack beats; neutral at both ends, character-scaled. */
export function sampleFightMicro(
  kind: FightMicroKind,
  p: number,
  dir: 1 | -1,
  amp: number,
): MotionPose {
  const a = Math.sin(clamp01(p) * Math.PI);
  switch (kind) {
    case 'sidestep': { // hop sideways and land with a squash
      const land = envelope(p, 0.72, 0.96);
      return pose({
        side: dir * 0.13 * amp * Math.sin(clamp01(p) * Math.PI * 0.5) * (1 - smoothstep(0.8, 1, p)),
        lift: 0.13 * amp * a,
        tilt: dir * 0.16 * amp * a,
        scaleX: 1 + land * 0.09 * amp,
        scaleY: 1 - land * 0.11 * amp,
        scaleZ: 1 + land * 0.09 * amp,
        lArmZ: -0.75 * amp * a, rArmZ: 0.75 * amp * a,
        lLegX: -0.4 * a, rLegX: 0.35 * a,
        earTilt: -0.12 * a,
      });
    }
    case 'crouch': // anticipation dip, paws pulled back
      return pose({
        pitch: 0.2 * amp * a,
        lift: -0.015 * a,
        scaleX: 1 + 0.13 * amp * a,
        scaleY: 1 - 0.16 * amp * a,
        scaleZ: 1 + 0.13 * amp * a,
        lArmX: 0.65 * amp * a, rArmX: 0.65 * amp * a,
        lLegX: 0.3 * a, rLegX: 0.3 * a,
        earTilt: -0.18 * a,
      });
    case 'shimmy': // shoulder wiggle, guard stays up
      return pose({
        yaw: Math.sin(p * Math.PI * 4) * 0.22 * amp * a,
        tilt: Math.sin(p * Math.PI * 4 + 0.8) * 0.13 * amp * a,
        lift: 0.035 * amp * Math.abs(Math.sin(p * Math.PI * 4)) * a,
        lArmX: -0.35 * amp * a + Math.sin(p * Math.PI * 4) * 0.3 * amp * a,
        rArmX: -0.35 * amp * a - Math.sin(p * Math.PI * 4) * 0.3 * amp * a,
        tailWag: Math.sin(p * Math.PI * 6) * 0.4 * amp * a,
      });
    case 'pawshake': { // one paw up, shaking off, little hop
      const paw = dir > 0
        ? { rArmZ: 2.15 * amp * a, rArmLift: 0.42 * amp * a, rArmX: Math.sin(p * Math.PI * 7) * 0.35 * amp * a }
        : { lArmZ: -2.15 * amp * a, lArmLift: 0.42 * amp * a, lArmX: Math.sin(p * Math.PI * 7) * 0.35 * amp * a };
      return pose({
        tilt: -dir * 0.12 * amp * a,
        lift: 0.07 * amp * a,
        scaleY: 1 + 0.05 * amp * a,
        armOut: 0.08 * amp * a,
        earTilt: 0.14 * a,
        tailWag: Math.sin(p * Math.PI * 5) * 0.35 * amp * a,
        ...paw,
      });
    }
  }
}

/**
 * Base combat pose for the player. The caller keeps priority:
 * death/spawn/cast and battle specials are handled outside this.
 */
export function samplePlayerFightPose(
  unit: UnitSnapshot,
  frame: FightFrame,
  time: number,
): MotionPose {
  const style = fightStyleFor(frame.characterId);
  const variant = style.variants[frame.comboIndex % 3];
  const stance = sampleFightStance(style, time, frame.hasTarget);
  let out: MotionPose;

  if (unit.state === UnitState.HURT) {
    out = pose({ tailWag: Math.sin(time * 9) * 0.3, ...style.hurt });
  } else if (unit.state === UnitState.WINDUP) {
    const p = smoothstep(0, 1, clamp01(unit.windupProgress));
    out = lerpPose(stance, pose(variant.windup), p);
    out.side += Math.sin(time * 42) * style.tremble * p;
    out.tailWag += Math.sin(time * 8) * 0.18 * p;
  } else if (unit.state === UnitState.ATTACKING) {
    // The projectile leaves immediately, so the strike reads at once and
    // settles through the short attacking window.
    const strikeProgress = clamp01(1 - unit.stateTimer / 0.08);
    const k = easeOutCubic(Math.min(1, 0.4 + strikeProgress * 1.5));
    out = lerpPose(pose(variant.windup), pose(variant.strike), k);
  } else if (unit.state === UnitState.RECOVERY) {
    const rp = clamp01(frame.recoveryProgress);
    out = lerpPose(pose(variant.strike), stance, easeInOutQuad(rp));
    // Recoil drift + landing squash for airborne strikes.
    out.fwd -= variant.recoil * Math.sin(rp * Math.PI * 0.5) * (1 - rp);
    const strikeLift = variant.strike.lift ?? 0;
    if (strikeLift > 0.12) {
      const land = smoothstep(0.3, 0.55, rp) * (1 - smoothstep(0.8, 1, rp));
      const squash = land * Math.min(0.16, strikeLift * 0.34);
      out.scaleY -= squash;
      out.scaleX += squash * 0.85;
      out.scaleZ += squash * 0.85;
    }
  } else if (unit.state === UnitState.MOVING) {
    out = sampleFightMove(style, unit, time);
  } else {
    out = stance;
  }

  // Silhouette help at phone size: paws read from behind too.
  if (
    unit.state === UnitState.WINDUP || unit.state === UnitState.ATTACKING ||
    unit.state === UnitState.RECOVERY
  ) {
    out.armOut += 0.07;
  }
  if (
    frame.microKind &&
    (unit.state === UnitState.IDLE || unit.state === UnitState.MOVING)
  ) {
    out = addPoseDelta(
      out,
      sampleFightMicro(frame.microKind, frame.microProgress, frame.microDir, style.microAmp),
      1,
    );
  }
  if (unit.state !== UnitState.HURT && unit.state !== UnitState.ATTACKING) {
    out.tilt += frame.turnLean;
  }
  return out;
}
