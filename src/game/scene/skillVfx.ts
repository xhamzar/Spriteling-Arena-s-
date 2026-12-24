import * as THREE from 'three';
import type { VfxTextureSet } from './vfxTextures';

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

interface ActiveMeteor {
  mesh: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  shellMat: THREE.MeshBasicMaterial;
  haloMat: THREE.SpriteMaterial;
  age: number;
  duration: number;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  primaryHex: number;
  secondaryHex: number;
  trailTimer: number;
}

interface ActiveTrailPuff {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  riseSpeed: number;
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

/**
 * Multi-layered stylized 3D VFX manager using shared procedural textures:
 * - Arcane magic rune circles & target reticles
 * - Animated upward-scrolling energy sky pillars + base flare skirts
 * - Jagged textured shockwave rings & tilted spiral vortex rings
 * - Cracked scorch crater decals that linger & fade
 * - Falling meteors with glowing coma halo & billowing fire trail
 * - 3D jagged zig-zag sky lightning bolts
 * - Crisp 4-point anime star flare bursts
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
  private readonly meteorGeo = new THREE.IcosahedronGeometry(0.88, 1);
  private readonly boltSegGeo = new THREE.BoxGeometry(1, 1, 1);

  private rings: ActiveRing[] = [];
  private pillars: ActivePillar[] = [];
  private shards: ActiveShard[] = [];
  private runes: ActiveChargeRune[] = [];
  private meteors: ActiveMeteor[] = [];
  private trails: ActiveTrailPuff[] = [];
  private flares: ActiveFlare[] = [];
  private bolts: ActiveBolt[] = [];

  constructor(textures: VfxTextureSet) {
    this.tex = textures;
  }

  /** Spawns a crisp 4-point anime star flare burst (used for crits, hits, detonations, level-ups). */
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

  /** Spawns a glowing rotating arcane rune circle on the ground. */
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
    this.runes.push({
      mesh,
      mat,
      age: 0,
      duration,
      radius,
      spinSpeed,
      expandFrom,
      expandTo,
    });
  }

  /** Spawns a cracked scorch impact crater decal that lingers briefly beneath a blast. */
  public spawnCraterDecal(
    x: number,
    z: number,
    radius: number,
    duration = 1.9,
    maxOpacity = 0.72,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      map: this.tex.craterTexture,
      color: 0xffffff,
      transparent: true,
      opacity: maxOpacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.planeGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.position.set(x, 0.045, z);
    mesh.scale.setScalar(radius * 0.45);
    this.container.add(mesh);
    this.rings.push({
      mesh,
      mat,
      age: 0,
      duration,
      startScale: radius * 0.45,
      endScale: radius * 1.12,
      delay: 0,
      riseSpeed: 0,
      spinSpeed: 0,
      fadePow: 2.2,
      maxOpacity,
    });
  }

  /** Spawns jagged 3D sky-to-ground lightning bolts with glowing white core and colored outer sheath. */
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
      color: primaryHex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: secondaryHex,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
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
      const midX = (px + nx) * 0.5;
      const midY = (py + ny) * 0.5;
      const midZ = (pz + nz) * 0.5;

      const outer = new THREE.Mesh(this.boltSegGeo, outerMat);
      outer.position.set(midX, midY, midZ);
      outer.scale.set(0.32, len + 0.14, 0.32);
      outer.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      group.add(outer);

      const core = new THREE.Mesh(this.boltSegGeo, coreMat);
      core.position.set(midX, midY, midZ);
      core.scale.set(0.14, len + 0.14, 0.14);
      core.quaternion.copy(outer.quaternion);
      group.add(core);

      px = nx;
      py = ny;
      pz = nz;
    }

    this.container.add(group);
    this.bolts.push({ group, mats, age: 0, duration });
  }

  /** Windup target reticle, dual arcane rune circles, and optional falling meteor comet. */
  public spawnChargeRune(
    x: number,
    z: number,
    radius: number,
    primaryHex: number,
    secondaryHex: number,
    duration: number,
    includeMeteor = false,
  ): void {
    // Primary rotating arcane rune circle
    this.spawnRuneCircle(x, z, radius * 0.92, primaryHex, duration + 0.12, 2.8, 0.36, 1.0, 0.085);
    // Secondary crisp dark-accent outer framing ring for strong contrast on pastel ground
    this.spawnRuneCircle(x, z, radius * 1.04, 0x241022, duration + 0.12, -1.6, 0.98, 0.88, 0.06);
    // Bright glow core pulse at ground zero
    this.spawnStarFlare(x, 0.45, z, secondaryHex, radius * 0.9, duration, 0.65, true);

    if (includeMeteor) {
      const group = new THREE.Group();
      const mMat = new THREE.MeshBasicMaterial({
        color: primaryHex,
        transparent: true,
        opacity: 0.98,
      });
      const meteor = new THREE.Mesh(this.meteorGeo, mMat);
      group.add(meteor);

      // Glowing magma wireframe energy crust
      const shellMat = new THREE.MeshBasicMaterial({
        color: secondaryHex,
        transparent: true,
        opacity: 0.94,
        wireframe: true,
      });
      const shell = new THREE.Mesh(this.meteorGeo, shellMat);
      shell.scale.setScalar(1.22);
      group.add(shell);

      // Soft bright coma halo sprite wrapping the meteor
      const haloMat = new THREE.SpriteMaterial({
        map: this.tex.glowTexture,
        color: secondaryHex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(4.4);
      group.add(halo);

      const startX = x + 3.8;
      const startY = 13.5;
      const startZ = z - 3.0;
      group.position.set(startX, startY, startZ);
      this.container.add(group);

      this.meteors.push({
        mesh: group,
        mat: mMat,
        shellMat,
        haloMat,
        age: 0,
        duration,
        startX,
        startY,
        startZ,
        targetX: x,
        targetZ: z,
        primaryHex,
        secondaryHex,
        trailTimer: 0,
      });
    }
  }

  /** Multi-ring jagged textured shockwave expansion. */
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
        mesh,
        mat,
        age: 0,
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
          mesh: spiral,
          mat: sMat,
          age: 0,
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

  /** Animated upward-scrolling 3-layer energy sky pillar with ground blast skirt! */
  public spawnSkyPillar(
    x: number,
    z: number,
    maxRadius: number,
    primaryHex: number,
    secondaryHex: number,
    height = 14,
    duration = 0.7,
  ): void {
    // 1. Dark silhouette blast skirt flaring right off the stone floor
    const skirtMat = new THREE.MeshBasicMaterial({
      map: this.tex.beamTexture,
      color: primaryHex,
      transparent: true,
      opacity: 0.66,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const skirt = new THREE.Mesh(this.skirtGeo, skirtMat);
    skirt.position.set(x, 1.3, z);
    skirt.scale.set(0.45, 2.2, 0.45);
    this.container.add(skirt);
    this.pillars.push({
      mesh: skirt,
      mat: skirtMat,
      age: 0,
      duration: duration * 0.86,
      maxRadius: maxRadius * 1.32,
      height: 2.6,
      maxOpacity: 0.66,
      scrollSpeed: -3.2,
    });

    // 2. Outer plasma sheath with animated scrolling energy streaks
    const outerMat = new THREE.MeshBasicMaterial({
      map: this.tex.beamTexture,
      color: primaryHex,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(this.pillarGeo, outerMat);
    outer.position.set(x, height * 0.5, z);
    outer.scale.set(0.32, height, 0.32);
    this.container.add(outer);
    this.pillars.push({
      mesh: outer,
      mat: outerMat,
      age: 0,
      duration,
      maxRadius,
      height,
      maxOpacity: 0.62,
      scrollSpeed: -2.4,
    });

    // 3. Intense white-gold inner core beam
    const coreMat = new THREE.MeshBasicMaterial({
      color: secondaryHex,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.coreBeamGeo, coreMat);
    core.position.set(x, height * 0.5, z);
    core.scale.set(0.42, height, 0.42);
    this.container.add(core);
    this.pillars.push({
      mesh: core,
      mat: coreMat,
      age: 0,
      duration: duration * 0.68,
      maxRadius: maxRadius * 0.54,
      height,
      maxOpacity: 0.86,
      scrollSpeed: 0,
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
      const isAlt = i % 2 === 1;
      const mat = new THREE.MeshBasicMaterial({
        color: isAlt ? secondaryHex : primaryHex,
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
      if (useSpikes) {
        mesh.rotation.set(Math.sin(a) * 0.38, -a, -Math.cos(a) * 0.38);
      }
      this.container.add(mesh);

      this.shards.push({
        mesh,
        mat,
        age: 0,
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

  /** Full elemental Ultimate detonation package tailored by vfxStyle! */
  public triggerUltimateBurst(
    x: number,
    z: number,
    radius: number,
    primaryHex: number,
    secondaryHex: number,
    style: string,
  ): void {
    const spikeStyle = style === 'quake' || style === 'nova' || style === 'bloom';
    const spiralStyle =
      style === 'vortex' || style === 'cyclone' || style === 'bloom' || style === 'meteor' || style === 'eclipse';

    // Ground-zero cracked scorch decal
    this.spawnCraterDecal(x, z, radius * 0.96, 2.2, style === 'bloom' ? 0.32 : 0.72);
    // Crisp glowing ground star flare + secondary ambient bloom halo
    this.spawnStarFlare(x, 1.4, z, 0xffffff, radius * 1.45, 0.34, 0.98, false);
    this.spawnStarFlare(x, 1.1, z, primaryHex, radius * 2.05, 0.48, 0.62, true);
    // Residual glowing arcane rune imprinted under blast
    this.spawnRuneCircle(x, z, radius * 0.95, secondaryHex, 0.85, -3.5, 0.72, 1.12, 0.11);

    // Scrolling sky energy beam + ground blast skirt
    this.spawnSkyPillar(
      x,
      z,
      style === 'lightning' ? radius * 0.48 : radius * 0.66,
      primaryHex,
      secondaryHex,
      style === 'lightning' ? 18 : 14,
      style === 'lightning' ? 0.52 : 0.74,
    );

    // Jagged multi-ring shockwaves + tilted rising vortex spirals
    this.spawnShockwave(x, z, radius, primaryHex, secondaryHex, 3, 0.11, spiralStyle);

    // Elemental sky lightning bolts for storm / eclipse / meteor impacts!
    if (style === 'lightning' || style === 'eclipse') {
      this.spawnLightningBolt(x, z, primaryHex, 0xffffff, 15, 0.4);
      this.spawnLightningBolt(x + 1.4, z - 0.9, secondaryHex, 0xffffff, 13, 0.34);
      this.spawnLightningBolt(x - 1.3, z + 1.0, primaryHex, 0xffffff, 12, 0.32);
    } else if (style === 'meteor') {
      this.spawnLightningBolt(x + 0.9, z - 0.7, secondaryHex, 0xffffff, 10, 0.28);
    }

    // Erupting spikes or flying elemental crystal shards
    this.spawnRadialShards(
      x,
      z,
      16,
      primaryHex,
      secondaryHex,
      spikeStyle,
      4.8,
      11.5,
    );
  }

  /** Punchy medium burst for Crits, AoE explosions, Boss Spawns, and Boss Slams. */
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
    if (withBolt) {
      this.spawnLightningBolt(x, z, colorHex, secondaryHex, 12, 0.28);
    }
  }

  private spawnTrailPuff(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    startScale: number,
    duration = 0.32,
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: this.tex.glowTexture,
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(startScale);
    this.container.add(sprite);
    this.trails.push({
      sprite,
      mat,
      age: 0,
      duration,
      startScale,
      endScale: startScale * 0.2,
      riseSpeed: 1.4,
    });
  }

  public update(dt: number): void {
    // Magic Charge Runes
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
      r.mesh.scale.setScalar(r.radius * THREE.MathUtils.lerp(r.expandFrom, r.expandTo, ease));
      r.mesh.rotation.z += dt * r.spinSpeed;
      r.mat.opacity = t < 0.7 ? 0.52 + Math.sin(t * Math.PI * 5) * 0.25 + 0.18 : (1 - t) / 0.3 * 0.85;
    }

    // Falling Meteors + live billowing fire trail
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.age += dt;
      const t = Math.min(1, m.age / Math.max(0.01, m.duration));
      if (t >= 1) {
        this.container.remove(m.mesh);
        m.mat.dispose();
        m.shellMat.dispose();
        m.haloMat.dispose();
        this.meteors.splice(i, 1);
        continue;
      }
      const fall = t * t * t;
      const mx = THREE.MathUtils.lerp(m.startX, m.targetX, fall);
      const my = THREE.MathUtils.lerp(m.startY, 0.75, fall);
      const mz = THREE.MathUtils.lerp(m.startZ, m.targetZ, fall);
      m.mesh.position.set(mx, my, mz);
      m.mesh.rotation.x += dt * 10;
      m.mesh.rotation.y += dt * 8;
      m.mesh.scale.setScalar(0.7 + fall * 0.92);

      m.trailTimer -= dt;
      if (m.trailTimer <= 0) {
        m.trailTimer = 0.026;
        this.spawnTrailPuff(
          mx + (Math.random() - 0.5) * 0.4,
          my + (Math.random() - 0.5) * 0.4,
          mz + (Math.random() - 0.5) * 0.4,
          Math.random() > 0.45 ? m.primaryHex : m.secondaryHex,
          1.8 + fall * 1.1,
          0.34,
        );
      }
    }

    // Fire / Energy Trail Puffs
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const tr = this.trails[i];
      tr.age += dt;
      const t = Math.min(1, tr.age / Math.max(0.01, tr.duration));
      if (t >= 1) {
        this.container.remove(tr.sprite);
        tr.mat.dispose();
        this.trails.splice(i, 1);
        continue;
      }
      tr.sprite.position.y += tr.riseSpeed * dt;
      tr.sprite.scale.setScalar(THREE.MathUtils.lerp(tr.startScale, tr.endScale, t));
      tr.mat.opacity = (1 - t) * 0.85;
    }

    // Star Flares & Bloom Flashes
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
      const s = THREE.MathUtils.lerp(f.startScale, f.peakScale, pop) * (1 - t * 0.22);
      f.sprite.scale.setScalar(Math.max(0.05, s));
      f.mat.rotation += f.spinSpeed * dt;
      f.mat.opacity = f.maxOpacity * Math.pow(1 - t, 1.45);
    }

    // Jagged Lightning Bolts (quick crackling flicker)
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

    // Textured Shockwave Rings, Spirals & Crater Decals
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
      const easeOut = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, easeOut));
      r.mesh.position.y += r.riseSpeed * dt;
      r.mesh.rotation.z += r.spinSpeed * dt;
      r.mat.opacity = Math.pow(1 - t, r.fadePow) * r.maxOpacity;
    }

    // Scrolling Energy Sky Pillars & Ground Blast Skirts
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
      if (p.scrollSpeed !== 0 && p.mat.map) {
        p.mat.map.offset.y += p.scrollSpeed * dt;
      }
      p.mat.opacity = Math.max(0, pop * p.maxOpacity);
    }

    // Radial Shards & Spikes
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
    this.rings.forEach((r) => r.mat.dispose());
    this.pillars.forEach((p) => p.mat.dispose());
    this.shards.forEach((s) => s.mat.dispose());
    this.runes.forEach((r) => r.mat.dispose());
    this.meteors.forEach((m) => {
      m.mat.dispose();
      m.shellMat.dispose();
      m.haloMat.dispose();
    });
    this.trails.forEach((tr) => tr.mat.dispose());
    this.flares.forEach((f) => f.mat.dispose());
    this.bolts.forEach((b) => b.mats.forEach((m) => m.dispose()));
    this.container.clear();
    this.planeGeo.dispose();
    this.pillarGeo.dispose();
    this.coreBeamGeo.dispose();
    this.skirtGeo.dispose();
    this.spikeGeo.dispose();
    this.shardGeo.dispose();
    this.meteorGeo.dispose();
    this.boltSegGeo.dispose();
  }
}
