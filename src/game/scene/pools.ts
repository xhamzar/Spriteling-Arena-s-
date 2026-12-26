import * as THREE from 'three';
import type { ProjectileSnapshot } from '../types';
import {
  animateBasicAttackRig,
  buildBasicAttackRig,
  type BasicAttackRig,
  type BasicAttackStyle,
} from './basicAttackVfx';

interface PooledProjectile {
  group: THREE.Group;
  halo: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  /** Lazily built per-style rigs, cached per slot (a battle uses ~2). */
  rigs: Map<BasicAttackStyle, BasicAttackRig>;
  current: BasicAttackRig | null;
  active: boolean;
}

/**
 * Pre-allocated pool for basic-attack projectiles. Each slot lazily builds
 * the per-element silhouette rig it needs (see basicAttackVfx) and reuses
 * it; only the active style is visible. Visual size is deliberately chunky
 * (~1 world unit + trail) so the element reads at phone-battle zoom, while
 * the simulation hitbox stays exactly as authored.
 */
export class ProjectilePool {
  public readonly container = new THREE.Group();
  private readonly items: PooledProjectile[] = [];
  /**
   * Styles whose rig is hidden because another layer draws the projectile
   * body (v31: OpenVFX fireball/soap bubble for Fire/Water). The slot
   * still tracks the simulated projectile; only the visual is replaced.
   */
  public readonly suppressedStyles = new Set<BasicAttackStyle>();

  constructor(capacity = 20, glowTexture?: THREE.Texture) {
    for (let i = 0; i < capacity; i++) {
      const group = new THREE.Group();
      const haloMat = new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xff8c2b,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(1.5);
      halo.visible = Boolean(glowTexture);
      group.add(halo);
      group.visible = false;
      this.container.add(group);
      this.items.push({
        group, halo, haloMat,
        rigs: new Map(), current: null, active: false,
      });
    }
  }

  public sync(projectiles: readonly ProjectileSnapshot[], time: number): void {
    const count = Math.min(projectiles.length, this.items.length);
    for (let i = 0; i < this.items.length; i++) {
      const slot = this.items[i];
      if (i >= count) {
        if (slot.active) {
          slot.active = false;
          slot.group.visible = false;
        }
        continue;
      }
      const p = projectiles[i];
      const style: BasicAttackStyle = p.sourceElement ?? 'Enemy';
      if (!slot.current || slot.current.style !== style) {
        if (slot.current) slot.current.group.visible = false;
        let rig = slot.rigs.get(style);
        if (!rig) {
          rig = buildBasicAttackRig(style);
          slot.rigs.set(style, rig);
          slot.group.add(rig.group);
        }
        rig.group.visible = true;
        slot.current = rig;
      }
      slot.active = true;
      slot.group.visible = !this.suppressedStyles.has(style);
      slot.group.position.set(p.x, p.y, p.z);
      slot.group.rotation.y = Math.atan2(p.vx, p.vz);
      slot.haloMat.color.setHex(p.emissiveColor);
      // Crit shots are visibly bigger; normal shots stay chunky-readable.
      const s = p.isCrit ? 1.32 : 1.02;
      slot.group.scale.setScalar(s);
      slot.halo.scale.setScalar(p.isCrit ? 2.0 : 1.5);
      // Pin the ground glow to the floor regardless of flight height/scale.
      slot.current.ground.position.y = -(p.y - 0.07) / s;
      animateBasicAttackRig(slot.current, time, i * 1.37);
    }
  }

  public dispose(): void {
    for (const slot of this.items) slot.haloMat.dispose();
  }
}

interface ParticleState {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  baseScale: number;
}

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

/** Fixed-capacity InstancedMesh particle ring buffer with directional stretch & pop curve. */
export class ParticlePool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private readonly particles: ParticleState[] = [];
  private readonly geometry = new THREE.OctahedronGeometry(0.16, 0);
  private readonly material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
  });
  private cursor = 0;

  constructor(capacity = 180) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < capacity; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        baseScale: 0,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      _tmpColor.setHex(0xffaa33);
      this.mesh.setColorAt(i, _tmpColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed = 4.2,
    scale = 1.0,
    gravity = 9.0,
  ): void {
    _tmpColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      const p = this.particles[idx];
      this.cursor = (this.cursor + 1) % this.capacity;

      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.42 + Math.random() * 0.78);
      p.active = true;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.36;
      p.x = x + (Math.random() - 0.5) * 0.26;
      p.y = y + (Math.random() - 0.5) * 0.2;
      p.z = z + (Math.random() - 0.5) * 0.26;
      p.vx = Math.cos(angle) * spd;
      p.vy = 1.6 + Math.random() * (speed * 0.88);
      p.vz = Math.sin(angle) * spd;
      p.gravity = gravity;
      p.baseScale = scale * (0.65 + Math.random() * 0.78);

      this.mesh.setColorAt(idx, _tmpColor);
    }
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public update(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.08, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const t = p.life / p.maxLife;
      // Snappy pop-in then crisp taper out
      const pop = t < 0.16 ? 0.65 + (t / 0.16) * 0.45 : 1.1 * (1 - Math.pow((t - 0.16) / 0.84, 1.8));
      const s = Math.max(0.02, p.baseScale * pop);
      const speedMag = Math.min(1.85, 1 + Math.hypot(p.vx, p.vy, p.vz) * 0.08);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(t * 6.5 + i, t * 4.2, 0);
      _dummy.scale.set(s * 0.82, s * speedMag, s * 0.82);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.particles[i].active = false;
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
