import * as THREE from 'three';
import { ultTileUv, type UltVfxStyle, type VfxTextureSet } from './vfxTextures';

export type { UltVfxStyle };

interface ActiveRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  delay: number;
  riseSpeed: number;
  spinSpeed: number;
  fadePow: number;
  maxOpacity: number;
}

interface ActivePillar {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  maxRadius: number;
  height: number;
  maxOpacity: number;
  scrollSpeed: number;
}

interface ActiveShard {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  gravity: number;
  baseScale: number;
}

interface ActiveChargeRune {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  radius: number;
  spinSpeed: number;
  expandFrom: number;
  expandTo: number;
}

interface ActiveFlare {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  age: number;
  duration: number;
  startScale: number;
  peakScale: number;
  spinSpeed: number;
  maxOpacity: number;
}

interface ActiveBolt {
  group: THREE.Group;
  mats: THREE.MeshBasicMaterial[];
  age: number;
  duration: number;
}

/** One self-contained ultimate effect piece with its own animation closure. */
interface UltPiece {
  root: THREE.Object3D;
  age: number;
  duration: number;
  tick: (t: number, dt: number) => void;
}

interface UltMatHandle {
  mat: THREE.MeshBasicMaterial;
  tex: THREE.CanvasTexture;
  u0: number;
  v0: number;
  spanU: number;
  spanV: number;
  repU: number;
  repV: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const seg = (t: number, a: number, b: number) => clamp01((t - a) / Math.max(0.0001, b - a));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIn = (t: number) => t * t * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const backOut = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
const lerp = THREE.MathUtils.lerp;
const fract = (v: number) => v - Math.floor(v);

/**
 * Stylized 3D VFX manager.
 *
 * Ultimates: each of the 8 signature skills has its OWN silhouette, motion
 * direction and ground residue, textured from one shared procedural atlas
 * (see vfxTextures.buildUltAtlasTexture). There is no shared ultimate
 * template anymore: no common crater/rune/sky-pillar/star-flare/shard core.
 *   meteor    diagonal falling magma meteor -> ember ring + lava cracks
 *   vortex    upright waterspout funnel, foam scrolls in then bursts up
 *   quake     5 stone monoliths rise in a wave, hold, slam back down
 *   lightning branched bolt tree, 3 ground forks, fast restrikes
 *   cyclone   tilted wobbling tornado of wind ribbons + orbiting leaves
 *   nova      closed ice dome bud that freezes, holds, bursts sideways
 *   bloom     open giant flower canopy, pollen spirals gently upward
 *   eclipse   black eclipse disc + corona, shadow jaws implode inward
 *
 * Budget per ultimate: <= ~12 meshes, <= ~30 particles, 1 ground decal,
 * no new dynamic lights, total visual 1.6-2.2s including windup.
 * Generic helpers (star flare, rune, shockwave, pillar, shards) remain for
 * non-ultimate moments only: crits, level-ups, boss slams, victories.
 */
export class SkillVfxManager {
  public readonly container = new THREE.Group();

  private readonly tex: VfxTextureSet;
  private readonly planeGeo = new THREE.PlaneGeometry(2, 2);
  private readonly pillarGeo = new THREE.CylinderGeometry(0.36, 0.92, 1, 24, 1, true);
  private readonly coreBeamGeo = new THREE.CylinderGeometry(0.18, 0.36, 1, 16, 1, true);
  private readonly skirtGeo = new THREE.ConeGeometry(1.15, 0.9, 24, 1, true);
  private readonly spikeGeo = new THREE.ConeGeometry(0.24, 1.45, 6);
  private readonly shardGeo = new THREE.OctahedronGeometry(0.25, 0);
  private readonly boltSegGeo = new THREE.BoxGeometry(1, 1, 1);

  // Shared ultimate geometries (reused by every cast, disposed once).
  private readonly discGeo = new THREE.CircleGeometry(1, 40);
  private readonly ringGeo = new THREE.RingGeometry(0.7, 1, 48);
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly coneGeo = new THREE.ConeGeometry(0.5, 1, 10);
  private readonly sphereGeo = new THREE.SphereGeometry(0.5, 16, 12);
  private readonly icoGeo = new THREE.IcosahedronGeometry(0.5, 0);
  private readonly dodecaGeo = new THREE.DodecahedronGeometry(0.5, 0);
  private readonly torusGeo = new THREE.TorusGeometry(1, 0.05, 8, 56);
  private readonly funnelGeo = new THREE.CylinderGeometry(1.3, 0.42, 1, 26, 1, true);
  private readonly domeGeo = new THREE.SphereGeometry(1, 26, 13, 0, Math.PI * 2, 0, Math.PI / 2);
  private readonly sharedGeos = new Set<THREE.BufferGeometry>();

  private rings: ActiveRing[] = [];
  private pillars: ActivePillar[] = [];
  private shards: ActiveShard[] = [];
  private runes: ActiveChargeRune[] = [];
  private flares: ActiveFlare[] = [];
  private bolts: ActiveBolt[] = [];
  private ultPieces: UltPiece[] = [];

  constructor(textures: VfxTextureSet) {
    this.tex = textures;
    [
      this.planeGeo, this.pillarGeo, this.coreBeamGeo, this.skirtGeo, this.spikeGeo,
      this.shardGeo, this.boltSegGeo, this.discGeo, this.ringGeo, this.boxGeo,
      this.coneGeo, this.sphereGeo, this.icoGeo, this.dodecaGeo, this.torusGeo,
      this.funnelGeo, this.domeGeo,
    ].forEach((g) => this.sharedGeos.add(g));
  }

  /* ---------------- generic helpers (non-ultimate) ---------------- */

  /** Crisp 4-point anime star flare (crits, hits, level-ups). Not used by ultimates. */
  public spawnStarFlare(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    peakScale = 2.6,
    duration = 0.28,
    maxOpacity = 0.96,
    useGlow = false,
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: useGlow ? this.tex.glowTexture : this.tex.sparkTexture,
      color: colorHex,
      transparent: true,
      opacity: maxOpacity,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(peakScale * 0.25);
    mat.rotation = Math.random() * Math.PI * 0.5;
    this.container.add(sprite);
    this.flares.push({
      sprite,
      mat,
      age: 0,
      duration,
      startScale: peakScale * 0.28,
      peakScale,
      spinSpeed: (Math.random() > 0.5 ? 1 : -1) * 1.8,
      maxOpacity,
    });
  }

  /** Glowing rotating arcane rune circle (level-up / victory only). */
  public spawnRuneCircle(
    x: number,
    z: number,
    radius: number,
    colorHex: number,
    duration: number,
    spinSpeed = 2.2,
    expandFrom = 0.45,
    expandTo = 1.05,
    y = 0.08,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      map: this.tex.runeTexture,
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.planeGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(radius * expandFrom);
    this.container.add(mesh);
    this.runes.push({ mesh, mat, age: 0, duration, radius, spinSpeed, expandFrom, expandTo });
  }

  /** Simple sky lightning for boss/impact moments (ultimate bolt is bespoke). */
  public spawnLightningBolt(
    x: number,
    z: number,
    primaryHex: number,
    secondaryHex = 0xffffff,
    height = 14,
    duration = 0.34,
  ): void {
    const group = new THREE.Group();
    const mats: THREE.MeshBasicMaterial[] = [];
    const outerMat = new THREE.MeshBasicMaterial({
      color: primaryHex, transparent: true, opacity: 0.92, depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: secondaryHex, transparent: true, opacity: 0.98, depthWrite: false,
    });
    mats.push(outerMat, coreMat);
    const segments = 7;
    let px = x + (Math.random() - 0.5) * 1.6;
    let py = height;
    let pz = z + (Math.random() - 0.5) * 1.6;
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const start = new THREE.Vector3();
    const end = new THREE.Vector3();
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      const nx = i === segments ? x : x + (Math.random() - 0.5) * 2.1 * (1 - t * 0.4);
      const ny = height * (1 - t);
      const nz = i === segments ? z : z + (Math.random() - 0.5) * 2.1 * (1 - t * 0.4);
      start.set(px, py, pz);
      end.set(nx, ny, nz);
      dir.subVectors(end, start);
      const len = dir.length();
      const outer = new THREE.Mesh(this.boltSegGeo, outerMat);
      outer.position.set((px + nx) / 2, (py + ny) / 2, (pz + nz) / 2);
      outer.scale.set(0.32, len + 0.14, 0.32);
      outer.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      group.add(outer);
      const core = new THREE.Mesh(this.boltSegGeo, coreMat);
      core.position.copy(outer.position);
      core.scale.set(0.14, len + 0.14, 0.14);
      core.quaternion.copy(outer.quaternion);
      group.add(core);
      px = nx; py = ny; pz = nz;
    }
    this.container.add(group);
    this.bolts.push({ group, mats, age: 0, duration });
  }

  /** Jagged textured shockwave rings (level-up / victory / impact only). */
  public spawnShockwave(
    x: number,
    z: number,
    maxRadius: number,
    primaryHex: number,
    secondaryHex: number,
    ringCount = 3,
    y = 0.095,
    includeTiltedSpiral = false,
  ): void {
    for (let i = 0; i < ringCount; i++) {
      const isSecondary = i === 1;
      const mat = new THREE.MeshBasicMaterial({
        map: this.tex.shockwaveTexture,
        color: isSecondary ? secondaryHex : primaryHex,
        transparent: true,
        opacity: i === 2 ? 0.85 : 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.planeGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.random() * Math.PI * 2;
      mesh.position.set(x, y + i * 0.055, z);
      mesh.scale.setScalar(0.4);
      mesh.visible = false;
      this.container.add(mesh);
      this.rings.push({
        mesh, mat, age: 0,
        duration: 0.56 + i * 0.16,
        startScale: 0.42 + i * 0.24,
        endScale: maxRadius * (1.02 + i * 0.22),
        delay: i * 0.055,
        riseSpeed: i === 2 ? 1.85 : 0.34,
        spinSpeed: (i % 2 === 0 ? 1 : -1) * 2.8,
        fadePow: 1.5,
        maxOpacity: i === 2 ? 0.85 : 0.95,
      });
    }
    if (includeTiltedSpiral) {
      for (let k = 0; k < 2; k++) {
        const sMat = new THREE.MeshBasicMaterial({
          map: this.tex.shockwaveTexture,
          color: k === 0 ? secondaryHex : primaryHex,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const spiral = new THREE.Mesh(this.planeGeo, sMat);
        spiral.position.set(x, 1.3 + k * 0.8, z);
        spiral.rotation.set(-Math.PI / 2 + (k === 0 ? 0.28 : -0.26), 0, k * 1.4);
        spiral.scale.setScalar(0.6);
        this.container.add(spiral);
        this.rings.push({
          mesh: spiral, mat: sMat, age: 0,
          duration: 0.62 + k * 0.1,
          startScale: 0.6,
          endScale: maxRadius * 0.92,
          delay: k * 0.08,
          riseSpeed: 2.6,
          spinSpeed: (k === 0 ? 1 : -1) * 6.8,
          fadePow: 1.6,
          maxOpacity: 0.78,
        });
      }
    }
  }

  /** Scrolling energy sky pillar (level-up only; ultimates no longer use it). */
  public spawnSkyPillar(
    x: number,
    z: number,
    maxRadius: number,
    primaryHex: number,
    secondaryHex: number,
    height = 14,
    duration = 0.7,
  ): void {
    const skirtMat = new THREE.MeshBasicMaterial({
      map: this.tex.beamTexture, color: primaryHex, transparent: true,
      opacity: 0.66, side: THREE.DoubleSide, depthWrite: false,
    });
    const skirt = new THREE.Mesh(this.skirtGeo, skirtMat);
    skirt.position.set(x, 1.3, z);
    skirt.scale.set(0.45, 2.2, 0.45);
    this.container.add(skirt);
    this.pillars.push({
      mesh: skirt, mat: skirtMat, age: 0, duration: duration * 0.86,
      maxRadius: maxRadius * 1.32, height: 2.6, maxOpacity: 0.66, scrollSpeed: -3.2,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      map: this.tex.beamTexture, color: primaryHex, transparent: true,
      opacity: 0.62, side: THREE.DoubleSide, depthWrite: false,
    });
    const outer = new THREE.Mesh(this.pillarGeo, outerMat);
    outer.position.set(x, height * 0.5, z);
    outer.scale.set(0.32, height, 0.32);
    this.container.add(outer);
    this.pillars.push({
      mesh: outer, mat: outerMat, age: 0, duration,
      maxRadius, height, maxOpacity: 0.62, scrollSpeed: -2.4,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: secondaryHex, transparent: true, opacity: 0.86,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const core = new THREE.Mesh(this.coreBeamGeo, coreMat);
    core.position.set(x, height * 0.5, z);
    core.scale.set(0.42, height, 0.42);
    this.container.add(core);
    this.pillars.push({
      mesh: core, mat: coreMat, age: 0, duration: duration * 0.68,
      maxRadius: maxRadius * 0.54, height, maxOpacity: 0.86, scrollSpeed: 0,
    });
  }

  public spawnRadialShards(
    x: number,
    z: number,
    count: number,
    primaryHex: number,
    secondaryHex: number,
    useSpikes = false,
    speedMin = 4.2,
    speedMax = 9.8,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 1 ? secondaryHex : primaryHex,
        transparent: true,
        opacity: 0.96,
      });
      const mesh = new THREE.Mesh(useSpikes ? this.spikeGeo : this.shardGeo, mat);
      const baseScale = useSpikes ? 0.85 + Math.random() * 0.9 : 0.72 + Math.random() * 1.05;
      mesh.scale.setScalar(baseScale);
      mesh.position.set(
        x + Math.cos(a) * (useSpikes ? 1.25 : 0.4),
        useSpikes ? 0.4 : 0.85,
        z + Math.sin(a) * (useSpikes ? 1.25 : 0.4),
      );
      if (useSpikes) mesh.rotation.set(Math.sin(a) * 0.38, -a, -Math.cos(a) * 0.38);
      this.container.add(mesh);
      this.shards.push({
        mesh, mat, age: 0,
        duration: 0.48 + Math.random() * 0.34,
        vx: Math.cos(a) * spd * (useSpikes ? 0.34 : 1.0),
        vy: useSpikes ? 5.6 + Math.random() * 4.0 : 4.5 + Math.random() * 5.8,
        vz: Math.sin(a) * spd * (useSpikes ? 0.34 : 1.0),
        spinX: (Math.random() - 0.5) * 12,
        spinY: (Math.random() - 0.5) * 12,
        gravity: useSpikes ? 12.5 : 15,
        baseScale,
      });
    }
  }

  /** Medium burst for crits, AoE explosions and boss slams (not ultimates). */
  public spawnImpactCross(
    x: number,
    z: number,
    radius: number,
    colorHex: number,
    secondaryHex = 0xffffff,
    withBolt = false,
  ): void {
    this.spawnStarFlare(x, 1.0, z, secondaryHex, radius * 1.15, 0.24, 0.92, false);
    this.spawnShockwave(x, z, radius, colorHex, secondaryHex, 2, 0.12, false);
    this.spawnRadialShards(x, z, 7, colorHex, secondaryHex, false, 3.4, 7.2);
    if (withBolt) this.spawnLightningBolt(x, z, colorHex, secondaryHex, 12, 0.28);
  }

  /* ---------------- ultimate infrastructure ---------------- */

  /**
   * Material sampling one tile of the shared atlas. The texture handle is
   * cloned per cast (shares the single atlas image/GPU upload); only its
   * UV offset/repeat change. Scrolling stays inside the tile: repeat < 1
   * leaves room to slide the offset without bleeding into neighbour tiles.
   */
  private ultMat(
    style: UltVfxStyle,
    opts: {
      color?: number;
      opacity?: number;
      alphaTest?: number;
      additive?: boolean;
      side?: THREE.Side;
      repU?: number;
      repV?: number;
      offU?: number;
      offV?: number;
      depthWrite?: boolean;
    } = {},
  ): UltMatHandle {
    const tile = ultTileUv(style);
    const spanU = tile.u1 - tile.u0;
    const spanV = tile.v1 - tile.v0;
    const repU = opts.repU ?? 1;
    const repV = opts.repV ?? 1;
    const tex = this.tex.ultAtlasTexture.clone() as THREE.CanvasTexture;
    tex.repeat.set(spanU * repU, spanV * repV);
    tex.offset.set(tile.u0 + spanU * (opts.offU ?? 0), tile.v0 + spanV * (opts.offV ?? 0));
    tex.needsUpdate = true;
    tex.userData.ultClone = true;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: opts.color ?? 0xffffff,
      transparent: true,
      opacity: opts.opacity ?? 1,
      alphaTest: opts.alphaTest ?? 0,
      side: opts.side ?? THREE.DoubleSide,
      depthWrite: opts.depthWrite ?? false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    return { mat, tex, u0: tile.u0, v0: tile.v0, spanU, spanV, repU, repV };
  }

  /** Slide a tile window for UV scrolling; phase wraps inside the tile. */
  private scrollUlt(h: UltMatHandle, phaseU: number, phaseV: number): void {
    h.tex.offset.x = h.u0 + h.spanU * fract(phaseU) * Math.max(0, 1 - h.repU);
    h.tex.offset.y = h.v0 + h.spanV * fract(phaseV) * Math.max(0, 1 - h.repV);
  }

  private addUltPiece(
    root: THREE.Object3D,
    duration: number,
    tick: (t: number, dt: number) => void,
  ): void {
    root.traverse((obj) => {
      obj.frustumCulled = false;
    });
    this.container.add(root);
    this.ultPieces.push({ root, age: 0, duration, tick });
    tick(0, 0);
  }

  private disposeUltPiece(piece: UltPiece): void {
    this.container.remove(piece.root);
    piece.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !this.sharedGeos.has(mesh.geometry)) mesh.geometry.dispose();
      const mat = (mesh as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
      mats.forEach((m) => {
        const map = (m as THREE.MeshBasicMaterial).map;
        if (map && map.userData.ultClone) map.dispose();
        m.dispose();
      });
    });
  }

  private glowSprite(color: number, scale: number, opacity: number): THREE.Sprite {
    const mat = new THREE.SpriteMaterial({
      map: this.tex.glowTexture, color, transparent: true, opacity, depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.setScalar(scale);
    return sprite;
  }

  private starSprite(color: number, scale: number, opacity: number): THREE.Sprite {
    const mat = new THREE.SpriteMaterial({
      map: this.tex.sparkTexture, color, transparent: true, opacity, depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.setScalar(scale);
    return sprite;
  }

  /** Flat ground decal sampling an element tile (the 1 decal per ultimate). */
  private ultDecal(
    style: UltVfxStyle,
    x: number,
    z: number,
    opts: { color?: number; opacity?: number; y?: number; shape?: 'disc' | 'plane' } = {},
  ): { mesh: THREE.Mesh; handle: UltMatHandle } {
    const handle = this.ultMat(style, { color: opts.color, opacity: opts.opacity ?? 0.9 });
    const mesh = new THREE.Mesh(opts.shape === 'plane' ? this.planeGeo : this.discGeo, handle.mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, opts.y ?? 0.05, z);
    return { mesh, handle };
  }

  /** Twisting ribbon strip along a helix (waterspout bands, tornado ribbons). */
  private helixRibbonGeo(
    radiusBottom: number,
    radiusTop: number,
    height: number,
    turns: number,
    width: number,
    phase: number,
  ): THREE.BufferGeometry {
    const steps = 42;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = phase + t * turns * Math.PI * 2;
      const r = lerp(radiusBottom, radiusTop, t);
      const cx = Math.cos(a) * r;
      const cz = Math.sin(a) * r;
      const cy = t * height;
      positions.push(cx, cy - width / 2, cz, cx, cy + width / 2, cz);
      uvs.push(t, 0, t, 1);
      if (i < steps) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  /** Tapered, curled petal: base at origin, tip along +Y, curling toward -Z. */
  private petalGeo(length: number, width: number): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(1, 1, 6, 9);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const v = pos.getY(i) + 0.5;
      const taper = Math.pow(Math.sin(Math.PI * Math.min(1, v * 1.04)), 0.72);
      pos.setX(i, px * width * taper);
      pos.setY(i, v * length);
      pos.setZ(i, Math.sin(v * Math.PI) * 0.34 - v * v * 0.85 + Math.abs(px) * 0.22);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /** Tapered bent tentacle/jaw: thick base at origin, tip along +Y bending +X. */
  private tentacleGeo(length: number, radius: number, bend: number): THREE.BufferGeometry {
    const geo = new THREE.CylinderGeometry(0.03, radius, length, 7, 7);
    geo.translate(0, length / 2, 0);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const v = pos.getY(i) / length;
      pos.setX(i, pos.getX(i) + v * v * bend);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /** Thick jagged bolt between points: textured sheath + bright core. */
  private boltMesh(
    points: THREE.Vector3[],
    sheathMat: THREE.Material,
    coreMat: THREE.Material,
    thickness: number,
  ): THREE.Group {
    const group = new THREE.Group();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
      const sheath = new THREE.Mesh(this.boxGeo, sheathMat);
      sheath.position.copy(a).add(b).multiplyScalar(0.5);
      sheath.scale.set(thickness, len + thickness * 0.6, thickness);
      sheath.quaternion.copy(quat);
      group.add(sheath);
      const core = new THREE.Mesh(this.boxGeo, coreMat);
      core.position.copy(sheath.position);
      core.scale.set(thickness * 0.42, len + thickness * 0.6, thickness * 0.42);
      core.quaternion.copy(quat);
      group.add(core);
    }
    return group;
  }

  private jaggedPath(
    from: THREE.Vector3,
    to: THREE.Vector3,
    segments: number,
    jitter: number,
  ): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = from.clone().lerp(to, t);
      if (i > 0 && i < segments) {
        const fall = Math.sin(t * Math.PI);
        p.x += (Math.random() - 0.5) * jitter * fall;
        p.z += (Math.random() - 0.5) * jitter * fall;
      }
      pts.push(p);
    }
    return pts;
  }

  /* ---------------- ultimate windups (telegraphs) ---------------- */

  /**
   * Per-element windup telegraph during the existing cast windup window.
   * Each one already shows the ultimate's silhouette forming.
   */
  public spawnUltimateWindup(
    x: number,
    z: number,
    radius: number,
    primaryHex: number,
    secondaryHex: number,
    style: UltVfxStyle,
    duration: number,
  ): void {
    switch (style) {
      case 'meteor': return this.windupMeteor(x, z, radius, duration);
      case 'vortex': return this.windupVortex(x, z, radius, duration);
      case 'quake': return this.windupQuake(x, z, radius, duration);
      case 'lightning': return this.windupLightning(x, z, radius, duration);
      case 'cyclone': return this.windupCyclone(x, z, radius, duration);
      case 'nova': return this.windupNova(x, z, radius, duration);
      case 'bloom': return this.windupBloom(x, z, radius, duration);
      case 'eclipse': return this.windupEclipse(x, z, radius, duration);
      default: void primaryHex; void secondaryHex;
    }
  }

  /** Ellipse shadow swelling + diagonal streak + the meteor itself falling in. */
  private windupMeteor(x: number, z: number, radius: number, duration: number): void {
    const root = new THREE.Group();
    // Growing ellipse shadow on the ground
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x1a0505, transparent: true, opacity: 0.2, depthWrite: false,
    });
    const shadow = new THREE.Mesh(this.discGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(x, 0.06, z);
    root.add(shadow);
    // Diagonal warning streak along the fall line
    const streak = this.ultMat('meteor', { additive: true, opacity: 0.5, repV: 0.5 });
    const streakMesh = new THREE.Mesh(this.planeGeo, streak.mat);
    streakMesh.scale.set(0.55, 4.6, 1);
    root.add(streakMesh);
    // Faceted magma meteor + cone tail
    const meteorH = this.ultMat('meteor', { opacity: 1, depthWrite: true });
    const meteor = new THREE.Mesh(this.icoGeo, meteorH.mat);
    meteor.scale.setScalar(2.65);
    const tailH = this.ultMat('meteor', { additive: true, opacity: 0.75, repV: 0.5 });
    const tail = new THREE.Mesh(this.coneGeo, tailH.mat);
    tail.scale.set(2.5, 6.4, 2.5);
    const faller = new THREE.Group();
    faller.add(meteor, tail);
    root.add(faller);
    const start = new THREE.Vector3(x + radius * 0.5, 7.0, z - radius * 0.38);
    const end = new THREE.Vector3(x, 0.9, z);
    const dir = end.clone().sub(start).normalize();
    // Tail points back along the fall direction
    tail.position.copy(dir.clone().multiplyScalar(-3.1));
    tail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
    streakMesh.position.copy(start).lerp(end, 0.42);
    streakMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
    let trailTimer = 0;
    this.addUltPiece(root, duration + 0.05, (t, dt) => {
      const fall = easeIn(clamp01(t * (duration + 0.05) / duration));
      faller.position.copy(start).lerp(end, fall);
      meteor.rotation.x += dt * 7;
      meteor.rotation.y += dt * 5.4;
      // Magma emissive pulse quickens toward impact (color = emissive gain)
      const pulse = 0.82 + 0.5 * fall + Math.sin(t * 40) * 0.12 * fall;
      meteorH.mat.color.setRGB(pulse + 0.35, pulse, pulse * 0.92);
      this.scrollUlt(tailH, 0, t * 2.4);
      this.scrollUlt(streak, 0, t * 1.8);
      streak.mat.opacity = 0.16 + fall * 0.4;
      const sh = lerp(0.7, radius * 0.52, fall);
      shadow.scale.set(sh * 1.25, sh, 1);
      shadowMat.opacity = 0.16 + fall * 0.42;
      trailTimer -= dt;
      if (trailTimer <= 0 && dt > 0 && fall < 0.98) {
        trailTimer = 0.055;
        this.spawnEmberPuff(faller.position.x, faller.position.y, faller.position.z);
      }
    });
  }

  private spawnEmberPuff(x: number, y: number, z: number): void {
    const sprite = this.glowSprite(0xff8a2a, 1.7, 0.7);
    sprite.position.set(x, y, z);
    const mat = sprite.material as THREE.SpriteMaterial;
    this.addUltPiece(sprite, 0.34, (t) => {
      sprite.scale.setScalar(lerp(1.7, 0.5, t));
      mat.opacity = 0.7 * (1 - t);
      sprite.position.y += 0.012;
    });
  }

  /** Three foam bands spiral inward on the ground, droplets start orbiting. */
  private windupVortex(x: number, z: number, radius: number, duration: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const bands: Array<{ mesh: THREE.Mesh; handle: UltMatHandle }> = [];
    for (let i = 0; i < 3; i++) {
      const handle = this.ultMat('vortex', { opacity: 0.9, repU: 0.55, offU: i * 0.16, color: 0x8fc9ff });
      const mesh = new THREE.Mesh(this.ringGeo, handle.mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.07 + i * 0.04;
      root.add(mesh);
      bands.push({ mesh, handle });
    }
    const dropH = this.ultMat('vortex', { opacity: 0.95 });
    const drops: THREE.Mesh[] = [];
    for (let i = 0; i < 9; i++) {
      const drop = new THREE.Mesh(this.sphereGeo, dropH.mat);
      drop.scale.setScalar(0.34);
      root.add(drop);
      drops.push(drop);
    }
    this.addUltPiece(root, duration + 0.04, (t) => {
      bands.forEach(({ mesh, handle }, i) => {
        const shrink = lerp(radius * (1.02 - i * 0.2), radius * (0.34 - i * 0.05), easeInOut(t));
        mesh.scale.setScalar(shrink);
        mesh.rotation.z = t * (5.5 + i * 1.6) + i * 2.1;
        handle.mat.opacity = 0.35 + t * 0.55;
        this.scrollUlt(handle, t * 1.4, 0);
      });
      drops.forEach((drop, i) => {
        const a = (i / drops.length) * Math.PI * 2 + t * (4 + t * 9);
        const r = lerp(radius * 0.92, radius * 0.3, t);
        drop.position.set(Math.cos(a) * r, 0.25 + t * 1.5 + Math.sin(a * 3) * 0.14, Math.sin(a) * r);
      });
    });
  }

  /** Fault crack races across the ground, slabs tilt like dominoes. */
  private windupQuake(x: number, z: number, radius: number, duration: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = 0.5;
    const crack = this.ultDecal('quake', 0, 0, { opacity: 0.95, y: 0.055, shape: 'plane' });
    crack.mesh.scale.set(0.1, 1.15, 1);
    root.add(crack.mesh);
    const slabH = this.ultMat('quake', { opacity: 1, depthWrite: true });
    const slabs: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const slab = new THREE.Mesh(this.boxGeo, slabH.mat);
      slab.scale.set(1.7, 0.34, 1.25);
      slab.position.set(-radius * 0.66 + i * radius * 0.44, 0.1, (i % 2 === 0 ? -1 : 1) * 0.85);
      root.add(slab);
      slabs.push(slab);
    }
    this.addUltPiece(root, duration + 0.04, (t) => {
      crack.mesh.scale.x = lerp(0.1, radius * 1.04, easeOut(t));
      crack.handle.mat.opacity = 0.4 + t * 0.55;
      slabs.forEach((slab, i) => {
        const local = seg(t, i * 0.16, i * 0.16 + 0.5);
        slab.rotation.z = (i % 2 === 0 ? 1 : -1) * easeOut(local) * 0.34;
        slab.position.y = 0.1 + easeOut(local) * 0.3;
      });
    });
  }

  /**
   * Dark storm cloud gathers, thick branch sparks flicker down before the
   * strike. Audit fix: branches thickened (0.13 -> 0.4 sheath, ~0.17 core),
   * cloud darker/denser, dark fork marks + bright sparks on the ground so
   * the telegraph reads in grayscale on a phone. Still the fastest windup.
   */
  private windupLightning(x: number, z: number, radius: number, duration: number): void {
    const root = new THREE.Group();
    const forkTargets = [
      new THREE.Vector3(x, 0.2, z),
      new THREE.Vector3(x + radius * 0.55, 0.2, z + radius * 0.3),
      new THREE.Vector3(x - radius * 0.5, 0.2, z - radius * 0.34),
    ];
    // Dark storm bank overhead: backdrop that makes the white branches pop
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0x252c52, transparent: true, opacity: 0, depthWrite: false,
    });
    const cloud = new THREE.Mesh(this.sphereGeo, cloudMat);
    cloud.scale.set(radius * 1.42, 1.05, radius * 1.0);
    cloud.position.set(x, 7.9, z);
    root.add(cloud);
    // Dark fork landing marks on the pale stone (bright-on-dark contrast pair
    // with the sparks below); these are where the 3 branches will land.
    const markMat = new THREE.MeshBasicMaterial({
      color: 0x100d1c, transparent: true, opacity: 0, depthWrite: false,
    });
    const marks: THREE.Mesh[] = forkTargets.map((target) => {
      const mark = new THREE.Mesh(this.discGeo, markMat);
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(target.x, 0.065, target.z);
      mark.scale.setScalar(0.85);
      root.add(mark);
      return mark;
    });
    // Bright sparks: one over each fork mark, two crawling under the cloud
    const sparks: THREE.Sprite[] = [];
    forkTargets.forEach((target) => {
      const spark = this.starSprite(0xfff6c8, 1.05, 0.95);
      spark.position.set(target.x, 0.55, target.z);
      root.add(spark);
      sparks.push(spark);
    });
    [-0.45, 0.5].forEach((off) => {
      const spark = this.starSprite(0xffe94d, 1.25, 0.95);
      spark.position.set(x + off * radius, 7.0, z - off * radius * 0.4);
      root.add(spark);
      sparks.push(spark);
    });
    const sheathH = this.ultMat('lightning', {
      opacity: 0.95, additive: true, repU: 0.3, color: 0xfff2b0,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 1, depthWrite: false,
    });
    const branches = new THREE.Group();
    root.add(branches);
    let flickerTimer = 0;
    let variant = 0;
    this.addUltPiece(root, duration + 0.03, (t, dt) => {
      cloudMat.opacity = 0.16 + t * 0.44;
      cloud.position.y = lerp(8.8, 7.7, t);
      cloud.scale.x = radius * lerp(0.95, 1.32, t);
      markMat.opacity = 0.14 + t * 0.42;
      marks.forEach((mark, i) => {
        mark.scale.setScalar(lerp(0.42, 0.74, t) * (1 + Math.sin(t * 26 + i * 2.1) * 0.09));
      });
      sparks.forEach((spark, i) => {
        const flicker = Math.sin(t * 95 + i * 2.7) > -0.35 ? 1 : 0.25;
        (spark.material as THREE.SpriteMaterial).opacity = (0.35 + t * 0.6) * flicker;
        spark.scale.setScalar((i < 3 ? 0.85 : 1.05) + t * 0.45);
      });
      flickerTimer -= dt;
      if (flickerTimer <= 0 && dt > 0) {
        flickerTimer = 0.07;
        variant = (variant + 1) % 3;
        // Jump UV window between the 3 painted branch variants
        sheathH.tex.offset.x = sheathH.u0 + sheathH.spanU * (variant / 3 + 0.02);
        branches.clear();
        forkTargets.forEach((target, i) => {
          if (i > 0 && Math.random() < 0.12) return;
          const top = new THREE.Vector3(x + (Math.random() - 0.5) * 1.6, 7.5, z + (Math.random() - 0.5) * 1.6);
          // Reach 72% of the way down (was 55%) so the fork tree reads whole
          const mid = top.clone().lerp(target, 0.72);
          branches.add(this.boltMesh(this.jaggedPath(top, mid, 3, 1.5), sheathH.mat, coreMat, 0.4));
        });
      }
      sheathH.mat.opacity = 0.55 + t * 0.45;
      coreMat.opacity = 0.8 + t * 0.2;
    });
  }

  /** Leaves stream horizontally, a small tilted spiral starts to spin up. */
  private windupCyclone(x: number, z: number, radius: number, duration: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const leafH = this.ultMat('cyclone', { opacity: 1, alphaTest: 0.08 });
    const leaves: THREE.Mesh[] = [];
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(this.planeGeo, leafH.mat);
      leaf.scale.setScalar(0.34);
      root.add(leaf);
      leaves.push(leaf);
    }
    const ribbonH = this.ultMat('cyclone', { opacity: 0.8, alphaTest: 0.05, repV: 0.5 });
    const ribbon = new THREE.Mesh(this.helixRibbonGeo(1.5, 0.7, 2.6, 1.6, 0.62, 0), ribbonH.mat);
    ribbon.rotation.z = 0.3;
    root.add(ribbon);
    this.addUltPiece(root, duration + 0.04, (t, dt) => {
      leaves.forEach((leaf, i) => {
        const a = (i / leaves.length) * Math.PI * 2 + t * (3 + t * 8);
        const r = lerp(radius * 1.05, radius * 0.42, t) + Math.sin(i * 2.7) * 0.3;
        leaf.position.set(Math.cos(a) * r, 0.35 + (i % 3) * 0.5 + t * 1.1, Math.sin(a) * r);
        leaf.rotation.set(dt * 6 + i, a, t * 9 + i * 1.7);
      });
      ribbon.rotation.y = t * 14;
      ribbon.scale.setScalar(lerp(0.5, 1.05, t));
      ribbonH.mat.opacity = t * 0.85;
      this.scrollUlt(ribbonH, 0, t * 2.2);
    });
  }

  /** Frost veins race outward, cold fog pools, crystal buds poke up. */
  private windupNova(x: number, z: number, radius: number, duration: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const frost = this.ultDecal('nova', 0, 0, { opacity: 0.9, y: 0.055 });
    root.add(frost.mesh);
    const budH = this.ultMat('nova', { opacity: 0.96, depthWrite: true });
    const buds: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bud = new THREE.Mesh(this.coneGeo, budH.mat);
      bud.position.set(Math.cos(a) * radius * 0.62, 0, Math.sin(a) * radius * 0.62);
      bud.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4);
      root.add(bud);
      buds.push(bud);
    }
    const fogs: THREE.Sprite[] = [];
    for (let i = 0; i < 3; i++) {
      const fog = this.glowSprite(0xd8f2ff, 3.4, 0.16);
      fog.position.set((i - 1) * radius * 0.4, 0.5, (i % 2 === 0 ? -1 : 1) * radius * 0.3);
      root.add(fog);
      fogs.push(fog);
    }
    this.addUltPiece(root, duration + 0.04, (t) => {
      // Threshold-style growth: frost front advances, not a plain fade
      const front = easeOut(t);
      frost.mesh.scale.setScalar(Math.max(0.05, radius * front));
      frost.handle.mat.opacity = 0.25 + front * 0.7;
      buds.forEach((bud, i) => {
        const local = seg(t, 0.25 + i * 0.07, 0.95);
        bud.scale.set(0.85, Math.max(0.02, easeOut(local) * 1.7), 0.85);
        bud.position.y = bud.scale.y * 0.42;
      });
      fogs.forEach((fog, i) => {
        (fog.material as THREE.SpriteMaterial).opacity = t * 0.2;
        fog.position.x += Math.sin(t * 6 + i * 2) * 0.006;
      });
    });
  }

  /** A seed drops, sprout unfurls, first pollen motes drift up. */
  private windupBloom(x: number, z: number, radius: number, duration: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const seedH = this.ultMat('bloom', { opacity: 1, depthWrite: true });
    const seed = new THREE.Mesh(this.sphereGeo, seedH.mat);
    seed.scale.set(0.55, 0.75, 0.55);
    root.add(seed);
    const stemMat = new THREE.MeshBasicMaterial({ color: 0x2e8f47, transparent: true, opacity: 1 });
    const stem = new THREE.Mesh(this.boxGeo, stemMat);
    stem.scale.set(0.16, 0.02, 0.16);
    root.add(stem);
    const leafH = this.ultMat('bloom', { opacity: 1 });
    const sproutLeaves: THREE.Mesh[] = [];
    for (let i = 0; i < 2; i++) {
      const leaf = new THREE.Mesh(this.petalGeo(1.15, 0.62), leafH.mat);
      leaf.rotation.order = 'YXZ';
      leaf.rotation.y = i * Math.PI + 0.6;
      root.add(leaf);
      sproutLeaves.push(leaf);
    }
    const motes: THREE.Sprite[] = [];
    for (let i = 0; i < 6; i++) {
      const mote = this.starSprite(0xfff2a8, 0.42, 0.85);
      root.add(mote);
      motes.push(mote);
    }
    const ring = this.ultDecal('bloom', 0, 0, { opacity: 0.55, y: 0.05, color: 0x9fe870 });
    root.add(ring.mesh);
    void radius;
    this.addUltPiece(root, duration + 0.04, (t) => {
      const drop = seg(t, 0, 0.42);
      seed.position.y = lerp(6.4, 0.34, easeIn(drop));
      seed.rotation.z = Math.sin(t * 9) * 0.24 * (1 - drop);
      const grow = seg(t, 0.42, 1);
      stem.scale.y = Math.max(0.02, easeOut(grow) * 1.5);
      stem.position.y = stem.scale.y / 2;
      sproutLeaves.forEach((leaf, i) => {
        leaf.position.y = 0.3 + easeOut(grow) * 1.25;
        leaf.rotation.x = lerp(-0.25, -1.05, easeOut(grow)) + (i === 0 ? 0 : 0.14);
        leaf.scale.setScalar(Math.max(0.02, easeOut(grow)));
      });
      motes.forEach((mote, i) => {
        const a = (i / motes.length) * Math.PI * 2 + t * 3.2;
        mote.position.set(Math.cos(a) * 1.1, 0.4 + t * 1.7 + (i % 3) * 0.3, Math.sin(a) * 1.1);
        (mote.material as THREE.SpriteMaterial).opacity = seg(t, 0.35, 0.8) * 0.85;
      });
      ring.mesh.scale.setScalar(lerp(0.4, 2.1, easeOut(t)));
      ring.handle.mat.opacity = 0.55 * (1 - t * 0.4);
    });
  }

  /** Light drains: crescent shadow spreads, eclipse disc forms overhead. */
  private windupEclipse(x: number, z: number, radius: number, duration: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const shadow = this.ultDecal('eclipse', 0, 0, { opacity: 0.8, y: 0.055 });
    root.add(shadow.mesh);
    const discH = this.ultMat('eclipse', { opacity: 0.96 });
    const disc = new THREE.Mesh(this.discGeo, discH.mat);
    disc.position.y = 6.2;
    disc.scale.setScalar(0.6);
    root.add(disc);
    const dimMat = new THREE.MeshBasicMaterial({
      color: 0x120826, transparent: true, opacity: 0, depthWrite: false,
    });
    const dim = new THREE.Mesh(this.discGeo, dimMat);
    dim.rotation.x = -Math.PI / 2;
    dim.position.y = 0.045;
    dim.scale.setScalar(radius * 1.02);
    root.add(dim);
    this.addUltPiece(root, duration + 0.04, (t) => {
      const grow = easeInOut(t);
      shadow.mesh.scale.setScalar(Math.max(0.05, radius * 0.8 * grow));
      shadow.mesh.rotation.z = t * 0.7;
      shadow.handle.mat.opacity = grow * 0.85;
      disc.scale.setScalar(lerp(0.6, 2.55, grow));
      disc.position.y = lerp(7.4, 5.9, grow);
      discH.mat.opacity = grow * 0.97;
      dimMat.opacity = grow * 0.34;
    });
  }

  /* ---------------- ultimate impacts ---------------- */

  /**
   * Ultimate detonation, dispatched per element. Each style builds its own
   * silhouette/motion/residue; nothing here falls back to a shared template.
   * Damage timing is unchanged: this fires exactly when damage lands.
   */
  public triggerUltimateBurst(
    x: number,
    z: number,
    radius: number,
    primaryHex: number,
    secondaryHex: number,
    style: string,
  ): void {
    switch (style as UltVfxStyle) {
      case 'vortex': return this.impactVortex(x, z, radius);
      case 'quake': return this.impactQuake(x, z, radius);
      case 'lightning': return this.impactLightning(x, z, radius);
      case 'cyclone': return this.impactCyclone(x, z, radius);
      case 'nova': return this.impactNova(x, z, radius);
      case 'bloom': return this.impactBloom(x, z, radius);
      case 'eclipse': return this.impactEclipse(x, z, radius, primaryHex);
      case 'meteor':
      default: return this.impactMeteor(x, z, radius, secondaryHex);
    }
  }

  /** Ignis: magma chunks bounce low, ember ring, lava-crack decal cools. */
  private impactMeteor(x: number, z: number, radius: number, secondaryHex: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    // Ember ring racing outward along the ground (not a generic shockwave)
    const ringH = this.ultMat('meteor', { additive: true, opacity: 0.95, repU: 0.5 });
    const ring = new THREE.Mesh(this.ringGeo, ringH.mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.14;
    root.add(ring);
    // Warm local flash, brief and small
    const flash = this.glowSprite(0xffc46b, 4.6, 0.7);
    flash.position.y = 1.1;
    root.add(flash);
    // Faceted magma chunks thrown low, bouncing once
    const chunkH = this.ultMat('meteor', { opacity: 1, depthWrite: true });
    const chunks: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; spin: number }> = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
      const mesh = new THREE.Mesh(this.dodecaGeo, chunkH.mat);
      mesh.scale.setScalar(0.75 + Math.random() * 0.85);
      mesh.position.y = 0.7;
      root.add(mesh);
      const spd = 3.4 + Math.random() * 3.4;
      chunks.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 3.1 + Math.random() * 2.1,
        vz: Math.sin(a) * spd,
        spin: (Math.random() - 0.5) * 11,
      });
    }
    // Rising ember motes
    const embers: THREE.Sprite[] = [];
    for (let i = 0; i < 10; i++) {
      const ember = this.starSprite(i % 2 === 0 ? 0xffa63e : secondaryHex, 0.5, 0.95);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.55;
      ember.position.set(Math.cos(a) * r, 0.4, Math.sin(a) * r);
      root.add(ember);
      embers.push(ember);
    }
    this.addUltPiece(root, 1.35, (t, dt) => {
      const ringT = seg(t, 0, 0.42);
      ring.scale.setScalar(lerp(0.6, radius * 0.8, easeOut(ringT)));
      ringH.mat.opacity = 0.95 * (1 - ringT);
      this.scrollUlt(ringH, t * 1.6, 0);
      (flash.material as THREE.SpriteMaterial).opacity = 0.7 * Math.pow(1 - seg(t, 0, 0.3), 1.6);
      flash.scale.setScalar(lerp(3.2, 5.4, seg(t, 0, 0.3)));
      // Chunk emissive cools from white-hot to dark rock
      const heat = 1.45 - t * 0.85;
      chunkH.mat.color.setRGB(heat, heat * 0.94, heat * 0.9);
      chunks.forEach((c) => {
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.z += c.vz * dt;
        c.mesh.position.y += c.vy * dt;
        c.vy -= 15.5 * dt;
        if (c.mesh.position.y < 0.34 && c.vy < 0) {
          c.mesh.position.y = 0.34;
          c.vy *= -0.34;
          c.vx *= 0.62;
          c.vz *= 0.62;
        }
        c.mesh.rotation.x += c.spin * dt;
        c.mesh.rotation.y += c.spin * 0.7 * dt;
        if (t > 0.78) c.mesh.scale.multiplyScalar(1 - dt * 2.4);
      });
      embers.forEach((ember, i) => {
        ember.position.y += dt * (2.2 + (i % 3) * 0.8);
        ember.position.x += Math.sin(t * 9 + i * 2.4) * dt * 0.7;
        (ember.material as THREE.SpriteMaterial).opacity = 0.95 * (1 - seg(t, 0.45, 1));
      });
    });
    // Lava-crack decal: bright branching cracks cooling to dark over ~2s
    const decal = this.ultDecal('meteor', x, z, { opacity: 0.96, y: 0.05 });
    decal.mesh.rotation.z = Math.random() * Math.PI * 2;
    this.addUltPiece(decal.mesh, 2.0, (t) => {
      decal.mesh.scale.setScalar(radius * lerp(0.34, 0.66, easeOut(seg(t, 0, 0.16))));
      const cool = 1.3 - easeInOut(t) * 0.95;
      decal.handle.mat.color.setRGB(cool, cool * 0.9, cool * 0.86);
      decal.handle.mat.opacity = 0.96 * (1 - seg(t, 0.72, 1));
    });
  }

  /** Aqualis: upright waterspout funnel; foam scrolls in, then bursts upward. */
  private impactVortex(x: number, z: number, radius: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    // Funnel body: wide mouth on top, narrow waist at the ground (upright!)
    const funnelH = this.ultMat('vortex', { opacity: 0.88, repU: 0.6, repV: 0.55, color: 0xa9dcff });
    const funnel = new THREE.Mesh(this.funnelGeo, funnelH.mat);
    funnel.scale.set(0.2, 0.2, 0.2);
    root.add(funnel);
    // Three foam spiral bands wrapping the funnel
    const bands: Array<{ mesh: THREE.Mesh; handle: UltMatHandle }> = [];
    for (let i = 0; i < 3; i++) {
      const handle = this.ultMat('vortex', { opacity: 0.95, repV: 0.5, offV: i * 0.2, color: 0xc4e9ff });
      const mesh = new THREE.Mesh(
        this.helixRibbonGeo(1.15, 2.75, 6.1, 1.35, 0.95, (i / 3) * Math.PI * 2),
        handle.mat,
      );
      root.add(mesh);
      bands.push({ mesh, handle });
    }
    // Orbiting droplets that fling upward at the burst moment
    const dropH = this.ultMat('vortex', { opacity: 0.97 });
    const drops: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const drop = new THREE.Mesh(this.sphereGeo, dropH.mat);
      drop.scale.set(0.4, 0.58, 0.4);
      root.add(drop);
      drops.push(drop);
    }
    // Crown spray sprites at the mouth
    const sprays: THREE.Sprite[] = [];
    for (let i = 0; i < 6; i++) {
      const spray = this.glowSprite(0xcdf2ff, 1.9, 0.5);
      root.add(spray);
      sprays.push(spray);
    }
    const height = 5.6;
    this.addUltPiece(root, 1.7, (t, dt) => {
      const grow = easeOut(seg(t, 0, 0.22));
      const burst = seg(t, 0.58, 0.78);
      const fade = 1 - seg(t, 0.8, 1);
      const widthScale = radius * 0.44 * grow * (1 + burst * 0.24);
      funnel.scale.set(Math.max(0.02, widthScale), Math.max(0.02, height * grow), Math.max(0.02, widthScale));
      funnel.position.y = (height * grow) / 2;
      funnel.rotation.y += dt * (7.5 - burst * 3);
      funnelH.mat.opacity = 0.82 * fade;
      // Texture rhythm: scroll pulls down/in, then reverses fast upward
      const scrollPhase = t < 0.58 ? -t * 2.6 : -0.58 * 2.6 + (t - 0.58) * 7.5;
      this.scrollUlt(funnelH, t * 0.9, scrollPhase);
      bands.forEach(({ mesh, handle }, i) => {
        mesh.scale.set(Math.max(0.02, grow * (radius / 5.7)), Math.max(0.02, grow), Math.max(0.02, grow * (radius / 5.7)));
        mesh.rotation.y += dt * (6.4 + i * 0.9);
        handle.mat.opacity = 0.95 * fade;
        this.scrollUlt(handle, 0, scrollPhase * 1.25 + i * 0.2);
      });
      drops.forEach((drop, i) => {
        const speed = 5 + t * 11;
        const a = (i / drops.length) * Math.PI * 2 + t * speed;
        const orbitR = lerp(radius * 0.34, radius * 0.58, (i % 4) / 3) * grow;
        const baseY = 0.5 + ((i * 0.83) % 1) * height * 0.72 * grow;
        const fling = easeOut(burst);
        drop.position.set(
          Math.cos(a) * orbitR * (1 + fling * 0.5),
          baseY + fling * (3.4 - (i % 3)),
          Math.sin(a) * orbitR * (1 + fling * 0.5),
        );
        drop.visible = t > 0.06;
      });
      dropH.mat.opacity = 0.97 * fade;
      sprays.forEach((spray, i) => {
        const a = (i / sprays.length) * Math.PI * 2 + t * 6;
        spray.position.set(Math.cos(a) * radius * 0.52 * grow, height * grow + burst * 1.6, Math.sin(a) * radius * 0.52 * grow);
        (spray.material as THREE.SpriteMaterial).opacity = (0.24 + burst * 0.5) * fade;
      });
      // Gentle sideways sway, never a shake
      root.position.x = x + Math.sin(t * 7.5) * 0.14 * grow;
    });
    // Foam spiral pool decal, slowly rotating as it settles
    const decal = this.ultDecal('vortex', x, z, { opacity: 0.92, y: 0.05 });
    this.addUltPiece(decal.mesh, 2.0, (t, dt) => {
      decal.mesh.scale.setScalar(radius * lerp(0.26, 0.62, easeOut(seg(t, 0, 0.2))));
      decal.mesh.rotation.z += dt * 0.85;
      decal.handle.mat.opacity = 0.92 * (1 - seg(t, 0.68, 1));
    });
  }

  /** Terron: 5 monoliths rise in a wave, hold, slam down in sequence. */
  private impactQuake(x: number, z: number, radius: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = 0.5;
    const stoneH = this.ultMat('quake', { opacity: 1, depthWrite: true });
    const heights = [3.1, 4.6, 5.4, 4.1, 2.7];
    const monoliths: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const mono = new THREE.Mesh(this.boxGeo, stoneH.mat);
      const w = 1.25 + (i % 2) * 0.35;
      mono.scale.set(w, 0.05, w * 0.92);
      mono.position.set(-radius * 0.62 + i * radius * 0.31, 0, (i % 2 === 0 ? -0.55 : 0.55));
      mono.rotation.y = (i - 2) * 0.09;
      root.add(mono);
      monoliths.push(mono);
    }
    // Dust puffs at each monolith base
    const dusts: THREE.Sprite[] = [];
    for (let i = 0; i < 8; i++) {
      const dust = this.glowSprite(0xc9a06b, 2.1, 0.42);
      dust.position.set(-radius * 0.7 + (i / 7) * radius * 1.4, 0.45, (i % 2 === 0 ? -0.8 : 0.8));
      root.add(dust);
      dusts.push(dust);
    }
    // Rock chips kicked up by the slam
    const chipH = this.ultMat('quake', { opacity: 1, depthWrite: true });
    const chips: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }> = [];
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(this.dodecaGeo, chipH.mat);
      mesh.scale.setScalar(0.42 + Math.random() * 0.4);
      mesh.position.set((Math.random() - 0.5) * radius * 1.3, 0.3, (Math.random() - 0.5) * 1.6);
      mesh.visible = false;
      root.add(mesh);
      chips.push({
        mesh,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 3.6 + Math.random() * 2.6,
        vz: (Math.random() - 0.5) * 3.4,
      });
    }
    this.addUltPiece(root, 1.85, (t, dt) => {
      monoliths.forEach((mono, i) => {
        const rise = backOut(seg(t, i * 0.075, i * 0.075 + 0.3));
        const slam = easeIn(seg(t, 0.62 + i * 0.055, 0.78 + i * 0.055));
        const h = Math.max(0.05, heights[i] * rise * (1 - slam * 0.94));
        mono.scale.y = h;
        mono.position.y = h / 2 - 0.12;
        mono.rotation.z = Math.sin(t * 26 + i * 2) * 0.012 * (1 - slam);
      });
      dusts.forEach((dust, i) => {
        const risePulse = seg(t, 0.05 + i * 0.03, 0.4) * (1 - seg(t, 0.45, 0.7));
        const slamPulse = seg(t, 0.66, 0.82) * (1 - seg(t, 0.85, 1));
        (dust.material as THREE.SpriteMaterial).opacity = 0.42 * Math.max(risePulse, slamPulse);
        dust.scale.setScalar(1.6 + Math.max(risePulse, slamPulse) * 1.7);
        dust.position.y = 0.45 + slamPulse * 0.5;
      });
      if (t > 0.66) {
        chips.forEach((c) => {
          c.mesh.visible = true;
          c.mesh.position.x += c.vx * dt;
          c.mesh.position.z += c.vz * dt;
          c.mesh.position.y += c.vy * dt;
          c.vy -= 13.5 * dt;
          if (c.mesh.position.y < 0.2) c.mesh.position.y = 0.2;
          c.mesh.rotation.x += dt * 7;
        });
      }
    });
    // Straight fault-line decal (elongated, not a crater disc)
    const decal = this.ultDecal('quake', x, z, { opacity: 0.95, y: 0.05, shape: 'plane' });
    decal.mesh.rotation.z = -0.5;
    this.addUltPiece(decal.mesh, 2.0, (t) => {
      decal.mesh.scale.set(radius * 0.8, 0.42, 1);
      decal.handle.mat.opacity = 0.95 * (1 - seg(t, 0.7, 1));
    });
  }

  /** Voltix: branched bolt tree forking to 3 ground points + fast restrikes. */
  private impactLightning(x: number, z: number, radius: number): void {
    const root = new THREE.Group();
    const sheathH = this.ultMat('lightning', { opacity: 1, additive: true, repU: 0.3, color: 0xffdf4d });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 1, depthWrite: false,
    });
    const forkPoints = [
      new THREE.Vector3(x, 0.15, z),
      new THREE.Vector3(x + radius * 0.58, 0.15, z + radius * 0.34),
      new THREE.Vector3(x - radius * 0.54, 0.15, z - radius * 0.4),
    ];
    const strike = new THREE.Group();
    root.add(strike);
    const buildStrike = (thickness: number, jitter: number, offsetX: number, offsetZ: number) => {
      strike.clear();
      const top = new THREE.Vector3(x + offsetX, 11.5, z + offsetZ);
      const junction = new THREE.Vector3(x + offsetX * 0.4, 5.6, z + offsetZ * 0.4);
      strike.add(this.boltMesh(this.jaggedPath(top, junction, 4, jitter), sheathH.mat, coreMat, thickness));
      forkPoints.forEach((target) => {
        const shifted = target.clone();
        shifted.x += offsetX * 0.55;
        shifted.z += offsetZ * 0.55;
        strike.add(this.boltMesh(this.jaggedPath(junction, shifted, 4, jitter * 0.8), sheathH.mat, coreMat, thickness * 0.78));
      });
    };
    buildStrike(0.42, 1.7, 0, 0);
    // Ground spark bursts at the 3 fork landings
    const sparks: THREE.Sprite[] = [];
    forkPoints.forEach((p) => {
      for (let i = 0; i < 3; i++) {
        const spark = this.starSprite(i === 0 ? 0xffffff : 0xffe94d, 1.15, 0.95);
        spark.position.set(p.x + (Math.random() - 0.5) * 0.8, 0.55 + i * 0.3, p.z + (Math.random() - 0.5) * 0.8);
        root.add(spark);
        sparks.push(spark);
      }
    });
    let phase = 0;
    this.addUltPiece(root, 1.05, (t) => {
      // Main strike, then two smaller shifted restrikes; fastest ultimate
      const nextPhase = t < 0.34 ? 0 : t < 0.52 ? 1 : t < 0.68 ? 2 : 3;
      if (nextPhase !== phase) {
        phase = nextPhase;
        if (phase === 1) buildStrike(0.3, 2.1, 0.9, -0.6);
        else if (phase === 2) buildStrike(0.24, 2.4, -0.8, 0.7);
        // Jump to another painted branch variant each restrike
        sheathH.tex.offset.x = sheathH.u0 + sheathH.spanU * ((phase % 3) / 3 + 0.02);
      }
      const envelope =
        phase === 0 ? 1 - seg(t, 0.2, 0.34)
        : phase === 1 ? 0.85 * (1 - seg(t, 0.42, 0.52))
        : phase === 2 ? 0.7 * (1 - seg(t, 0.58, 0.68))
        : 0;
      const flicker = Math.sin(t * 190) > -0.55 ? 1 : 0.35;
      sheathH.mat.opacity = envelope * flicker;
      coreMat.opacity = envelope * flicker;
      strike.visible = envelope > 0.01;
      sparks.forEach((spark, i) => {
        (spark.material as THREE.SpriteMaterial).opacity = 0.95 * envelope * (i % 2 === 0 ? 1 : flicker);
        spark.scale.setScalar(0.8 + envelope * 0.7);
      });
    });
    // Three forked scorch marks where the branches landed
    forkPoints.forEach((p, i) => {
      const decal = this.ultDecal('lightning', p.x, p.z, {
        opacity: 0.78, y: 0.05 + i * 0.004, shape: 'plane', color: 0x453322,
      });
      decal.mesh.rotation.z = i * 2.2 + 0.6;
      this.addUltPiece(decal.mesh, 1.7, (t) => {
        decal.mesh.scale.setScalar(1.12);
        decal.handle.mat.opacity = 0.78 * (1 - seg(t, 0.62, 1));
      });
    });
  }

  /** Zephyra: tilted wobbling tornado (never upright like Aqualis), leaves orbit. */
  private impactCyclone(x: number, z: number, radius: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const spinner = new THREE.Group();
    spinner.rotation.z = 0.34; // strong permanent tilt = top silhouette
    spinner.rotation.x = -0.12;
    root.add(spinner);
    const ribbons: Array<{ mesh: THREE.Mesh; handle: UltMatHandle }> = [];
    for (let i = 0; i < 4; i++) {
      const handle = this.ultMat('cyclone', { opacity: 0.92, alphaTest: 0.05, repV: 0.5, offV: i * 0.16 });
      const mesh = new THREE.Mesh(
        this.helixRibbonGeo(1.55, 0.62, 6.6, 1.9, 1.4, (i / 4) * Math.PI * 2),
        handle.mat,
      );
      spinner.add(mesh);
      ribbons.push({ mesh, handle });
    }
    // Translucent streaked core so the tilted body reads as one silhouette
    const coreH = this.ultMat('cyclone', { opacity: 0.34, alphaTest: 0.03, repV: 0.5, color: 0xbff5da });
    const core = new THREE.Mesh(this.funnelGeo, coreH.mat);
    core.scale.set(1.5, 6.6, 1.5);
    core.position.y = 3.3;
    spinner.add(core);
    // Leaves orbiting at mixed heights on the tilted axis
    const leafH = this.ultMat('cyclone', { opacity: 1, alphaTest: 0.08 });
    const leaves: THREE.Mesh[] = [];
    for (let i = 0; i < 11; i++) {
      const leaf = new THREE.Mesh(this.planeGeo, leafH.mat);
      leaf.scale.setScalar(0.34 + (i % 3) * 0.07);
      spinner.add(leaf);
      leaves.push(leaf);
    }
    this.addUltPiece(root, 1.8, (t, dt) => {
      const grow = easeOut(seg(t, 0, 0.2));
      const dissipate = seg(t, 0.74, 1);
      const width = grow * (radius / 4.6) * (1 - dissipate * 0.45);
      spinner.scale.set(Math.max(0.02, width), Math.max(0.02, grow * (1 + dissipate * 0.35)), Math.max(0.02, width));
      // S-curve wobble of the body while the base stays on the damage zone
      spinner.rotation.z = 0.34 + Math.sin(t * 9.5) * 0.13;
      spinner.rotation.x = -0.12 + Math.cos(t * 7.8) * 0.1;
      spinner.position.x = Math.sin(t * 9.5) * 0.34 * grow;
      ribbons.forEach(({ mesh, handle }, i) => {
        mesh.rotation.y += dt * (10.5 - dissipate * 4);
        handle.mat.opacity = 0.92 * (1 - dissipate);
        // Scroll speed follows the wobble rhythm
        this.scrollUlt(handle, 0, t * 3.1 + Math.sin(t * 9.5) * 0.14 + i * 0.16);
      });
      leaves.forEach((leaf, i) => {
        const hFrac = ((i * 0.37) % 1) * 0.92 + 0.06;
        const a = (i / leaves.length) * Math.PI * 2 + t * (9 + hFrac * 5);
        const r = lerp(1.75, 0.85, hFrac) * (1 + dissipate * 0.7);
        leaf.position.set(Math.cos(a) * r, hFrac * 6.4 + dissipate * 1.8, Math.sin(a) * r);
        leaf.rotation.set(t * 11 + i * 2.1, a, t * 8 + i);
      });
      leafH.mat.opacity = 1 - dissipate;
      core.rotation.y += dt * 8.5;
      coreH.mat.opacity = 0.34 * grow * (1 - dissipate);
      this.scrollUlt(coreH, 0, t * 2.6);
    });
    // Spiral scratch decal + fallen leaves settling on the stone. Audit fix:
    // alpha 0.42 -> 0.85 and tint near-white mint -> deep green, so the
    // streaks read dark against the pale dais in grayscale (still a soft
    // spiral scratch, never a shockwave ring; Aqualis stays a foam pool).
    const residueRoot = new THREE.Group();
    residueRoot.position.set(x, 0, z);
    const decal = this.ultDecal('cyclone', 0, 0, { opacity: 0.85, y: 0.05, color: 0x2fae7a });
    residueRoot.add(decal.mesh);
    const fallenH = this.ultMat('cyclone', { opacity: 1, alphaTest: 0.08, color: 0xb9ffd9 });
    const fallen: Array<{ mesh: THREE.Mesh; angle: number; dist: number; spin: number }> = [];
    for (let i = 0; i < 8; i++) {
      const leaf = new THREE.Mesh(this.planeGeo, fallenH.mat);
      leaf.rotation.order = 'YXZ'; // yaw around Y, then lay flat around X
      leaf.scale.setScalar(0.38 + (i % 3) * 0.07);
      residueRoot.add(leaf);
      fallen.push({
        mesh: leaf,
        angle: (i / 8) * Math.PI * 2 + 0.35,
        dist: radius * (0.24 + (i % 4) * 0.11),
        spin: (i % 2 === 0 ? 1 : -1) * (1.6 + (i % 3) * 0.5),
      });
    }
    this.addUltPiece(residueRoot, 2.05, (t, dt) => {
      decal.mesh.scale.setScalar(radius * lerp(0.3, 0.68, easeOut(seg(t, 0, 0.25))));
      decal.mesh.rotation.z += dt * 1.4;
      decal.handle.mat.opacity = 0.85 * (1 - seg(t, 0.82, 1));
      // Leaves flutter down along the spiral, then rest flat on the ground
      const settle = easeOut(seg(t, 0.05, 0.55));
      fallen.forEach((leaf, i) => {
        const a = leaf.angle + (1 - settle) * 2.6 + t * 0.35;
        const d = leaf.dist * lerp(0.45, 1, settle);
        leaf.mesh.position.set(
          Math.cos(a) * d,
          lerp(2.3 + (i % 3) * 0.55, 0.09, settle) + Math.sin(t * 13 + i * 2.2) * 0.1 * (1 - settle),
          Math.sin(a) * d,
        );
        leaf.mesh.rotation.set(
          lerp(-0.4, -Math.PI / 2 + 0.14, settle) + Math.sin(t * 9 + i) * 0.35 * (1 - settle),
          leaf.angle + t * leaf.spin * (1 - settle * 0.85),
          Math.sin(t * 7 + i * 1.8) * 0.3 * (1 - settle),
        );
      });
      fallenH.mat.opacity = 1 - seg(t, 0.84, 1);
    });
  }

  /** Glacius: closed ice dome bud freezes shut, holds, bursts sideways. */
  private impactNova(x: number, z: number, radius: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    // Closed dome (contrast: Naturia is an open canopy)
    const domeH = this.ultMat('nova', { opacity: 0.88 });
    const dome = new THREE.Mesh(this.domeGeo, domeH.mat);
    root.add(dome);
    // Large crystal shards forming the bud, then flying out horizontally
    const shardH = this.ultMat('nova', { opacity: 0.97, depthWrite: true });
    const shards: Array<{ mesh: THREE.Mesh; angle: number; dist: number }> = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const mesh = new THREE.Mesh(this.coneGeo, shardH.mat);
      mesh.scale.set(0.95, 2.7, 0.5);
      root.add(mesh);
      shards.push({ mesh, angle: a, dist: radius * 0.48 });
    }
    const fogs: THREE.Sprite[] = [];
    for (let i = 0; i < 4; i++) {
      const fog = this.glowSprite(0xe2f4ff, 3.6, 0.2);
      const a = (i / 4) * Math.PI * 2 + 0.4;
      fog.position.set(Math.cos(a) * radius * 0.5, 0.55, Math.sin(a) * radius * 0.5);
      root.add(fog);
      fogs.push(fog);
    }
    const domeR = radius * 0.53;
    this.addUltPiece(root, 1.85, (t) => {
      const freeze = easeOut(seg(t, 0, 0.34));
      const burst = easeOut(seg(t, 0.62, 0.82));
      const fade = 1 - seg(t, 0.84, 1);
      const domeScale = domeR * freeze * (1 + burst * 0.5);
      dome.scale.set(Math.max(0.02, domeScale), Math.max(0.02, domeScale * 0.92), Math.max(0.02, domeScale));
      domeH.mat.opacity = 0.88 * freeze * (1 - burst) * fade + 0.0;
      dome.visible = burst < 0.98;
      shards.forEach(({ mesh, angle, dist }, i) => {
        const lean = lerp(0.62, 0.16, freeze) + burst * 1.5;
        const d = dist * freeze + burst * radius * 0.62;
        mesh.position.set(
          Math.cos(angle) * d,
          lerp(0.2, 1.55, freeze) + burst * 0.7 - burst * burst * 1.15,
          Math.sin(angle) * d,
        );
        mesh.rotation.set(Math.sin(angle) * lean, -angle, -Math.cos(angle) * lean);
        const s = freeze * (1 - seg(t, 0.86, 1) * 0.8);
        mesh.scale.set(0.95 * s, 2.7 * s, 0.5 * s);
        mesh.visible = freeze > 0.03;
        void i;
      });
      shardH.mat.opacity = 0.97 * fade;
      fogs.forEach((fog, i) => {
        (fog.material as THREE.SpriteMaterial).opacity = 0.2 * freeze * fade + burst * 0.14 * fade;
        fog.scale.setScalar(3.2 + burst * 2.4 + i * 0.3);
      });
    });
    // Polygonal frost decal with crystal teeth at the rim, melting away
    const decalRoot = new THREE.Group();
    decalRoot.position.set(x, 0, z);
    const frost = this.ultDecal('nova', 0, 0, { opacity: 0.94, y: 0.05 });
    decalRoot.add(frost.mesh);
    const toothH = this.ultMat('nova', { opacity: 0.95, depthWrite: true });
    const teeth: THREE.Mesh[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      const tooth = new THREE.Mesh(this.coneGeo, toothH.mat);
      tooth.position.set(Math.cos(a) * radius * 0.86, 0.3, Math.sin(a) * radius * 0.86);
      tooth.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      decalRoot.add(tooth);
      teeth.push(tooth);
    }
    this.addUltPiece(decalRoot, 2.0, (t) => {
      const spread = easeOut(seg(t, 0, 0.3));
      const melt = seg(t, 0.66, 1);
      frost.mesh.scale.setScalar(Math.max(0.05, radius * 0.8 * spread * (1 - melt * 0.35)));
      frost.handle.mat.opacity = 0.94 * (1 - melt);
      teeth.forEach((tooth, i) => {
        const s = spread * (1 - melt) * (0.8 + (i % 3) * 0.22);
        tooth.scale.set(0.55 * s, 1.25 * s, 0.55 * s);
        tooth.position.y = 0.55 * s;
      });
      toothH.mat.opacity = 0.95 * (1 - melt);
    });
  }

  /** Naturia: giant open flower canopy, pollen spirals up, petals breathe. */
  private impactBloom(x: number, z: number, radius: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const stemMat = new THREE.MeshBasicMaterial({ color: 0x2e8f47, transparent: true, opacity: 1 });
    const stem = new THREE.Mesh(this.boxGeo, stemMat);
    stem.scale.set(0.34, 0.02, 0.34);
    root.add(stem);
    // Open petal canopy (contrast: Glacius dome stays closed)
    const petalH = this.ultMat('bloom', { opacity: 1, alphaTest: 0.04 });
    const petals: Array<{ pivot: THREE.Group; phase: number }> = [];
    for (let i = 0; i < 8; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.order = 'YXZ';
      pivot.rotation.y = (i / 8) * Math.PI * 2;
      const petal = new THREE.Mesh(this.petalGeo(radius * (i % 2 === 0 ? 0.58 : 0.48), radius * 0.32), petalH.mat);
      pivot.add(petal);
      root.add(pivot);
      petals.push({ pivot, phase: i * 0.8 });
    }
    const heartH = this.ultMat('bloom', { opacity: 1, depthWrite: true, color: 0xffe9a8 });
    const heart = new THREE.Mesh(this.sphereGeo, heartH.mat);
    heart.scale.setScalar(1.15);
    root.add(heart);
    const glow = this.glowSprite(0xfff0b0, 5.2, 0.4);
    root.add(glow);
    // Curved vines hugging the stem
    const vineH = this.ultMat('bloom', { opacity: 0.95, color: 0x7ddc6a });
    const vines: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const vine = new THREE.Mesh(this.tentacleGeo(2.6, 0.14, 0.85), vineH.mat);
      vine.rotation.y = (i / 3) * Math.PI * 2;
      vine.position.y = 0.1;
      root.add(vine);
      vines.push(vine);
    }
    // Pollen stars spiralling gently upward (never exploding outward)
    const pollen: THREE.Sprite[] = [];
    for (let i = 0; i < 14; i++) {
      const mote = this.starSprite(i % 3 === 0 ? 0xffffff : 0xffe875, 0.55, 0.95);
      root.add(mote);
      pollen.push(mote);
    }
    const flowerY = 2.55;
    this.addUltPiece(root, 2.0, (t) => {
      const bloom = easeOut(seg(t, 0, 0.46));
      const settle = seg(t, 0.82, 1);
      stem.scale.y = Math.max(0.02, flowerY * bloom);
      stem.position.y = stem.scale.y / 2;
      stemMat.opacity = 1 - settle * 0.7;
      petals.forEach(({ pivot, phase }) => {
        pivot.position.y = flowerY * bloom;
        // Slow breathing pulse while open; slowest, softest ultimate
        const breathe = Math.sin(t * 6.2 + phase) * 0.055 * bloom;
        pivot.rotation.x = lerp(-0.12, -0.82, bloom) + breathe + settle * 0.34;
        pivot.scale.setScalar(Math.max(0.02, bloom * (1 - settle * 0.25)));
      });
      // Petal gradient breathes via a gentle color pulse (UV stays put)
      const pulse = 0.94 + Math.sin(t * 6.2) * 0.1;
      petalH.mat.color.setRGB(pulse, pulse, pulse * 0.97);
      petalH.mat.opacity = 1 - settle * 0.55;
      heart.position.y = flowerY * bloom + 0.18;
      heart.scale.setScalar(Math.max(0.02, 1.15 * bloom * (1 + Math.sin(t * 6.2) * 0.06)));
      heartH.mat.opacity = 1 - settle * 0.6;
      glow.position.y = flowerY * bloom + 0.4;
      (glow.material as THREE.SpriteMaterial).opacity = 0.4 * bloom * (1 - settle);
      vines.forEach((vine, i) => {
        vine.scale.setScalar(Math.max(0.02, bloom));
        vine.rotation.z = Math.sin(t * 3.4 + i * 2.1) * 0.07;
      });
      vineH.mat.opacity = 0.95 * (1 - settle * 0.7);
      pollen.forEach((mote, i) => {
        const a = (i / pollen.length) * Math.PI * 2 + t * 2.6;
        const r = 0.7 + ((i * 0.61) % 1) * radius * 0.42;
        mote.position.set(
          Math.cos(a) * r,
          0.5 + seg(t, 0.12, 1) * (3.6 + (i % 4) * 0.55),
          Math.sin(a) * r,
        );
        (mote.material as THREE.SpriteMaterial).opacity =
          0.95 * seg(t, 0.1, 0.3) * (1 - seg(t, 0.8, 1));
      });
    });
    // Grass-and-flowers patch decal left behind
    const decal = this.ultDecal('bloom', x, z, { opacity: 0.72, y: 0.05, color: 0xb8f090 });
    decal.mesh.rotation.z = Math.random() * Math.PI * 2;
    this.addUltPiece(decal.mesh, 2.0, (t) => {
      decal.mesh.scale.setScalar(radius * lerp(0.22, 0.5, easeOut(seg(t, 0, 0.3))));
      decal.handle.mat.opacity = 0.72 * (1 - seg(t, 0.7, 1));
    });
  }

  /** Umbra: eclipse disc + corona, shadow jaws implode, stars sucked inward. */
  private impactEclipse(x: number, z: number, radius: number, primaryHex: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    // Black eclipse disc with bright corona rim, tilted toward the camera
    const discH = this.ultMat('eclipse', { opacity: 0.98 });
    const disc = new THREE.Mesh(this.discGeo, discH.mat);
    disc.position.y = 5.4;
    disc.rotation.x = -0.52;
    root.add(disc);
    const coronaH = this.ultMat('eclipse', { opacity: 0.9, additive: true, repU: 0.5 });
    const corona = new THREE.Mesh(this.torusGeo, coronaH.mat);
    corona.position.y = 5.4;
    corona.rotation.x = Math.PI / 2 - 0.52;
    root.add(corona);
    // Six shadow jaws/tentacles closing inward = the implosion impact
    const jawH = this.ultMat('eclipse', { opacity: 0.94, repV: 0.55 });
    const jaws: Array<{ pivot: THREE.Group; mesh: THREE.Mesh }> = [];
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / 6) * Math.PI * 2;
      pivot.position.y = 0.25;
      const mesh = new THREE.Mesh(this.tentacleGeo(radius * 0.92, 0.52, 1.15), jawH.mat);
      mesh.position.x = radius * 0.78;
      pivot.add(mesh);
      root.add(pivot);
      jaws.push({ pivot, mesh });
    }
    // Stars pulled toward the centre
    const stars: THREE.Sprite[] = [];
    for (let i = 0; i < 14; i++) {
      const star = this.starSprite(i % 3 === 0 ? 0xffb8e8 : 0xe6dcff, 0.5, 0.95);
      root.add(star);
      stars.push(star);
    }
    const dimMat = new THREE.MeshBasicMaterial({
      color: 0x120826, transparent: true, opacity: 0, depthWrite: false,
    });
    const dim = new THREE.Mesh(this.discGeo, dimMat);
    dim.rotation.x = -Math.PI / 2;
    dim.position.y = 0.045;
    dim.scale.setScalar(radius * 1.05);
    root.add(dim);
    void primaryHex;
    this.addUltPiece(root, 1.9, (t, dt) => {
      const form = easeOut(seg(t, 0, 0.24));
      const implode = easeIn(seg(t, 0.4, 0.62));
      const release = seg(t, 0.78, 1);
      const discScale = lerp(1.4, 2.95, form) * (1 - implode * 0.22) * (1 - release * 0.5);
      disc.scale.setScalar(Math.max(0.02, discScale));
      disc.position.y = lerp(6.3, 5.35, form) - implode * 0.5;
      disc.rotation.z += dt * 0.16; // corona texture turns very slowly
      discH.mat.opacity = 0.98 * form * (1 - release);
      corona.scale.setScalar(Math.max(0.02, discScale * 0.82));
      corona.position.y = disc.position.y;
      corona.rotation.z += dt * 0.22;
      coronaH.mat.opacity = (0.55 + implode * 0.45) * form * (1 - release);
      this.scrollUlt(coronaH, t * 0.24, 0);
      jaws.forEach(({ mesh }, i) => {
        // Jaws rear up, then snap shut toward the centre
        const rear = easeOut(seg(t, 0.05 + i * 0.03, 0.4));
        mesh.rotation.z = lerp(0.55, -0.28, rear) + implode * 1.05 - release * 0.5;
        mesh.scale.setScalar(Math.max(0.02, rear * (1 - release * 0.6)));
        mesh.position.x = radius * lerp(0.92, 0.78, rear) * (1 - implode * 0.42);
      });
      jawH.mat.opacity = 0.94 * (1 - release);
      this.scrollUlt(jawH, 0, t * 0.8);
      stars.forEach((star, i) => {
        const a = (i / stars.length) * Math.PI * 2 + t * (1.6 + implode * 6);
        const r = radius * lerp(1.05, 0.12, easeIn(seg(t, 0.15, 0.66))) + release * radius * 0.5;
        star.position.set(
          Math.cos(a) * r,
          lerp(0.7 + (i % 4) * 0.8, 4.6, seg(t, 0.15, 0.66)) - release * 2.2,
          Math.sin(a) * r,
        );
        (star.material as THREE.SpriteMaterial).opacity =
          0.95 * seg(t, 0.05, 0.2) * (1 - seg(t, 0.86, 1)) * (0.55 + 0.45 * Math.sin(t * 22 + i * 2.6));
      });
      // Exposure dip instead of a flash
      dimMat.opacity = 0.26 * form * (1 - release) + implode * 0.1;
    });
    // Crescent shadow residue that shrinks away (no crater, no scorch)
    const decal = this.ultDecal('eclipse', x, z, { opacity: 0.8, y: 0.055 });
    this.addUltPiece(decal.mesh, 1.9, (t, dt) => {
      const shrink = seg(t, 0.35, 1);
      decal.mesh.scale.setScalar(Math.max(0.05, radius * 0.5 * (1 - shrink * 0.85)));
      decal.mesh.rotation.z += dt * 0.5;
      decal.handle.mat.opacity = 0.8 * (1 - seg(t, 0.72, 1));
    });
  }

  /* ---------------- update / dispose ---------------- */

  public update(dt: number): void {
    // Ultimate pieces (bespoke per-element animation closures)
    for (let i = this.ultPieces.length - 1; i >= 0; i--) {
      const piece = this.ultPieces[i];
      piece.age += dt;
      const t = Math.min(1, piece.age / Math.max(0.01, piece.duration));
      piece.tick(t, dt);
      if (t >= 1) {
        this.disposeUltPiece(piece);
        this.ultPieces.splice(i, 1);
      }
    }

    // Magic charge runes (level-up / victory)
    for (let i = this.runes.length - 1; i >= 0; i--) {
      const r = this.runes[i];
      r.age += dt;
      const t = Math.min(1, r.age / Math.max(0.01, r.duration));
      if (t >= 1) {
        this.container.remove(r.mesh);
        r.mat.dispose();
        this.runes.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(r.radius * lerp(r.expandFrom, r.expandTo, ease));
      r.mesh.rotation.z += dt * r.spinSpeed;
      r.mat.opacity = t < 0.7 ? 0.52 + Math.sin(t * Math.PI * 5) * 0.25 + 0.18 : ((1 - t) / 0.3) * 0.85;
    }

    // Star flares
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.age += dt;
      const t = Math.min(1, f.age / Math.max(0.01, f.duration));
      if (t >= 1) {
        this.container.remove(f.sprite);
        f.mat.dispose();
        this.flares.splice(i, 1);
        continue;
      }
      const pop = t < 0.25 ? t / 0.25 : 1;
      const s = lerp(f.startScale, f.peakScale, pop) * (1 - t * 0.22);
      f.sprite.scale.setScalar(Math.max(0.05, s));
      f.mat.rotation += f.spinSpeed * dt;
      f.mat.opacity = f.maxOpacity * Math.pow(1 - t, 1.45);
    }

    // Generic lightning bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      const t = Math.min(1, b.age / Math.max(0.01, b.duration));
      if (t >= 1) {
        this.container.remove(b.group);
        b.mats.forEach((m) => m.dispose());
        this.bolts.splice(i, 1);
        continue;
      }
      const flicker = Math.sin(t * Math.PI * 10) > -0.3 ? 1 : 0.4;
      const alpha = (1 - t) * flicker;
      b.mats[0].opacity = alpha * 0.9;
      b.mats[1].opacity = alpha;
    }

    // Shockwave rings (non-ultimate)
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      r.mesh.visible = true;
      r.age += dt;
      const t = Math.min(1, r.age / Math.max(0.01, r.duration));
      if (t >= 1) {
        this.container.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const easeOutRing = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(lerp(r.startScale, r.endScale, easeOutRing));
      r.mesh.position.y += r.riseSpeed * dt;
      r.mesh.rotation.z += r.spinSpeed * dt;
      r.mat.opacity = Math.pow(1 - t, r.fadePow) * r.maxOpacity;
    }

    // Sky pillars (level-up)
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      p.age += dt;
      const t = Math.min(1, p.age / Math.max(0.01, p.duration));
      if (t >= 1) {
        this.container.remove(p.mesh);
        p.mat.dispose();
        this.pillars.splice(i, 1);
        continue;
      }
      const pop = t < 0.14 ? t / 0.14 : 1 - (t - 0.14) / 0.86;
      const widthScale = p.maxRadius * (t < 0.16 ? 0.35 + (t / 0.16) * 0.85 : 1.2 * (1 - t * 0.48));
      p.mesh.scale.set(Math.max(0.05, widthScale), p.height, Math.max(0.05, widthScale));
      p.mesh.rotation.y += dt * 4.2;
      if (p.scrollSpeed !== 0 && p.mat.map) p.mat.map.offset.y += p.scrollSpeed * dt;
      p.mat.opacity = Math.max(0, pop * p.maxOpacity);
    }

    // Radial shards (impact bursts)
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.age += dt;
      const t = Math.min(1, s.age / Math.max(0.01, s.duration));
      if (t >= 1) {
        this.container.remove(s.mesh);
        s.mat.dispose();
        this.shards.splice(i, 1);
        continue;
      }
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.vy -= s.gravity * dt;
      if (s.mesh.position.y < 0.1) {
        s.mesh.position.y = 0.1;
        s.vy *= -0.25;
      }
      s.mesh.rotation.x += s.spinX * dt;
      s.mesh.rotation.y += s.spinY * dt;
      const shrink = 1 - Math.pow(t, 2);
      s.mesh.scale.setScalar(Math.max(0.05, s.baseScale * shrink));
      s.mat.opacity = Math.max(0, (1 - t) * 0.96);
    }
  }

  public dispose(): void {
    this.ultPieces.forEach((piece) => this.disposeUltPiece(piece));
    this.ultPieces = [];
    this.rings.forEach((r) => r.mat.dispose());
    this.pillars.forEach((p) => p.mat.dispose());
    this.shards.forEach((s) => s.mat.dispose());
    this.runes.forEach((r) => r.mat.dispose());
    this.flares.forEach((f) => f.mat.dispose());
    this.bolts.forEach((b) => b.mats.forEach((m) => m.dispose()));
    this.container.clear();
    this.sharedGeos.forEach((g) => g.dispose());
  }
}
