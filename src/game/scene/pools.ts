import * as THREE from 'three';
import type { ProjectileSnapshot } from '../types';

interface PooledProjectile {
  group: THREE.Group;
  core: THREE.Mesh;
  tail: THREE.Mesh;
  halo: THREE.Sprite;
  coreMat: THREE.MeshStandardMaterial;
  tailMat: THREE.MeshBasicMaterial;
  haloMat: THREE.SpriteMaterial;
  active: boolean;
}

/** Pre-allocated object pool for elemental projectiles with per-slot colors & glowing halos. */
export class ProjectilePool {
  public readonly container = new THREE.Group();
  private readonly items: PooledProjectile[] = [];
  private readonly coreGeo = new THREE.SphereGeometry(0.24, 12, 9);
  private readonly tailGeo = new THREE.ConeGeometry(0.22, 0.9, 8);

  constructor(capacity = 20, glowTexture?: THREE.Texture) {
    for (let i = 0; i < capacity; i++) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xfff5d6,
        emissive: 0xff4500,
        emissiveIntensity: 1.35,
        roughness: 0.14,
        metalness: 0.0,
      });
      const tailMat = new THREE.MeshBasicMaterial({
        color: 0xff6b14,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      const haloMat = new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xff8c2b,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });

      const core = new THREE.Mesh(this.coreGeo, coreMat);
      const tail = new THREE.Mesh(this.tailGeo, tailMat);
      tail.rotation.x = -Math.PI / 2;
      tail.position.z = -0.4;

      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(1.18);
      halo.visible = Boolean(glowTexture);

      group.add(core, tail, halo);
      group.visible = false;
      this.container.add(group);
      this.items.push({ group, core, tail, halo, coreMat, tailMat, haloMat, active: false });
    }
  }

  public sync(projectiles: readonly ProjectileSnapshot[], time: number): void {
    const count = Math.min(projectiles.length, this.items.length);
    for (let i = 0; i < this.items.length; i++) {
      const slot = this.items[i];
      if (i < count) {
        const p = projectiles[i];
        slot.active = true;
        slot.group.visible = true;
        slot.group.position.set(p.x, p.y, p.z);
        slot.group.rotation.y = Math.atan2(p.vx, p.vz);
        slot.coreMat.emissive.setHex(p.emissiveColor);
        slot.tailMat.color.setHex(p.color);
        slot.haloMat.color.setHex(p.emissiveColor);
        const s = p.isCrit ? 1.56 : 1.08;
        const pulse = 1 + Math.sin(time * 26 + i * 1.9) * 0.12;
        slot.group.scale.set(s * pulse, s * pulse, s * 1.08);
        slot.halo.scale.setScalar((p.isCrit ? 1.55 : 1.18) * pulse);
      } else if (slot.active) {
        slot.active = false;
        slot.group.visible = false;
      }
    }
  }

  public dispose(): void {
    this.coreGeo.dispose();
    this.tailGeo.dispose();
    for (const slot of this.items) {
      slot.coreMat.dispose();
      slot.tailMat.dispose();
      slot.haloMat.dispose();
    }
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
