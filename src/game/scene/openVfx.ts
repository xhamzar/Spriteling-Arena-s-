// v33: type-only three import. The THREE namespace is passed in by the
// renderer so this lazy chunk stays self-contained (no import back into
// the main bundle, which the artifact shell loads as a classic script).
import type * as THREE from 'three';
import { mountThree, type ThreeHost } from '../../vfx/hosts/three.ts';
import { storybook } from '../../vfx/themes/storybook.ts';
import { EFFECTS } from '../../vfx/effects/index.ts';
import type { GameSettings } from '../settings';

/**
 * OpenVFX layer (v31, visual only — no gameplay numbers live here).
 *
 * Four human-reviewed ("approved") OpenVFX effects, copied in as local
 * zlib-licensed source under src/vfx/ (see src/vfx/NOTICE.md) and mounted
 * on the game's own Three.js scene/camera. Nothing is fetched from
 * openvfx.ai while the game runs.
 *
 *   Ignis basic    projectile.bolt, variant fireball — replaces the old
 *                  Fire projectile rig (muzzle/impact pops stay).
 *   Aqualis basic  projectile.bubble-shot, variant soap — replaces the
 *                  old Water projectile rig (muzzle/impact pops stay).
 *   Terron ult     earth.fissure — ground crack layered under the
 *                  existing quake burst.
 *   Glacius ult    ice.frost-spread — ground frost layered under the
 *                  existing nova burst.
 *
 * Storybook theme over the bright arena: backdrop 'light', maxCover 0.35,
 * intensity/glow 0.85, brightness 1.1. Effect sound/feel/flash are muted
 * (shake 0, zoom 0, hitstop 0, flash 0, volume 0) so the game's own
 * audio, camera shake setting, and impact flash stay in charge.
 * Particle counts are capped per play and by a shared budget; ray-marched
 * volumes and effect point lights are off for phone GPUs (the game
 * already has one impact light). If mounting fails, `failed` is set and
 * the renderer falls back to the original projectile rigs.
 */

export type OpenVfxKind = 'bolt' | 'bubble' | 'fissure' | 'frost';

const MAX_BASIC_PLAYS = 6;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export class OpenVfxLayer {
  public failed = false;
  /** Total plays started; mirrored to the canvas dataset for probes. */
  public playCount = 0;
  private host: ThreeHost | null = null;
  private settings: GameSettings;
  private readonly basicHandles: Array<{ alive: boolean; kill(): void }> = [];

  constructor(
    three: typeof THREE,
    scene: THREE.Scene,
    camera: THREE.OrthographicCamera,
    renderer: THREE.WebGLRenderer,
    settings: GameSettings,
    softwareGl: boolean,
  ) {
    this.settings = settings;
    try {
      this.host = mountThree(three, {
        scene,
        camera,
        webgl: renderer,
        theme: storybook,
        effects: EFFECTS,
        profile: {
          maxCover: 0.35,
          backdrop: 'light',
          quality: settings.graphicsQuality === 'low' ? 'low'
            : settings.graphicsQuality === 'medium' ? 'mid' : 'high',
        },
        styles: {
          '*': {
            brightness: 1.1,
            glow: 1.0,
            intensity: 0.85,
            shake: 0,
            zoom: 0,
            hitstop: 0,
            flash: 0,
            volume: 0,
          },
        },
        quality: softwareGl || settings.graphicsQuality === 'low' ? 'lite'
          : settings.graphicsQuality === 'medium' ? 'balanced' : 'high',
        lights: false,
        volumes: false,
        toneMapped: true,
        density: this.densityFor(settings),
        reducedMotion: this.reducedFor(settings),
        budget: { particles: 900, effects: 24, volumes: 0 },
        on: {
          // The game's own SoundEngine/camera own sound and feel.
          sound: () => {},
          feel: () => {},
          warn: (message: string) => console.warn('[Spriteling Arena] OpenVFX:', message),
        },
      });
    } catch (err) {
      this.failed = true;
      this.host = null;
      console.warn('[Spriteling Arena] OpenVFX mount failed, keeping original VFX:', err);
    }
  }

  private densityFor(settings: GameSettings): number {
    return settings.graphicsQuality === 'low' ? 0.45
      : settings.graphicsQuality === 'medium' ? 0.7 : 1;
  }

  private reducedFor(settings: GameSettings): boolean {
    return prefersReducedMotion() || settings.cameraShake === 'off';
  }

  /** Particle-count scale for per-play param caps. */
  private get particleScale(): number {
    return this.densityFor(this.settings);
  }

  public applySettings(settings: GameSettings): void {
    this.settings = settings;
    if (!this.host) return;
    this.host.quality = settings.graphicsQuality === 'low' ? 'lite'
      : settings.graphicsQuality === 'medium' ? 'balanced' : 'high';
    this.host.vfx.setOptions({
      density: this.densityFor(settings),
      reducedMotion: this.reducedFor(settings),
    });
  }

  private play(
    id: string,
    options: Record<string, unknown>,
    basic = false,
  ): void {
    if (!this.host || this.failed) return;
    try {
      if (basic) {
        // Cap concurrent basic-attack plays; oldest is cut first.
        for (let i = this.basicHandles.length - 1; i >= 0; i--) {
          if (!this.basicHandles[i].alive) this.basicHandles.splice(i, 1);
        }
        while (this.basicHandles.length >= MAX_BASIC_PLAYS) {
          this.basicHandles.shift()?.kill();
        }
      }
      const handle = this.host.vfx.play(id, options as never);
      this.playCount += 1;
      if (basic) this.basicHandles.push(handle);
    } catch (err) {
      console.warn('[Spriteling Arena] OpenVFX play failed:', id, err);
    }
  }

  /**
   * Ignis basic attack: fireball bolt from (x, z) toward the estimated
   * target point. Flight time matches the simulated projectile speed
   * (11.5 u/s) so the visual lands when the hit does.
   */
  public playIgnisBasic(
    x: number, z: number, dirX: number, dirZ: number,
    targetDist: number, crit: boolean,
  ): void {
    const dist = clamp(targetDist, 1.6, 9);
    const scale = this.particleScale;
    this.play('projectile.bolt', {
      x, y: 1.02, z,
      direction: [dirX, 0, dirZ],
      target: [x + dirX * dist, 1.02, z + dirZ * dist],
      variant: 'fireball',
      scale: crit ? 1.4 : 1.15,
      params: {
        flight: clamp(dist / 11.5, 0.16, 0.65),
        size: crit ? 0.44 : 0.4,
        trail: 0.3,
        embers: Math.round(36 * scale),
        sparks: Math.round(8 * scale),
        impact: 1.1,
      },
    }, true);
  }

  /**
   * Aqualis basic attack: soap bubble drifting to the estimated target.
   * The effect's own speed caps at 7 u/s, so playback speed 1.55 brings
   * the arrival in line with the simulated projectile (11 u/s).
   */
  public playAqualisBasic(
    x: number, z: number, dirX: number, dirZ: number,
    targetDist: number, crit: boolean,
  ): void {
    const dist = clamp(targetDist, 1.6, 9);
    const scale = this.particleScale;
    this.play('projectile.bubble-shot', {
      x, y: 1.02, z,
      direction: [dirX, 0, dirZ],
      target: [x + dirX * dist, 1.02, z + dirZ * dist],
      variant: 'soap',
      // v33: deep saturated azure/violet/pink — the pastel set sank into
      // the cream clay-cookie floor at phone widths.
      colors: ['#0087d9', '#4b21c9', '#e83e9e'],
      speed: 1.55,
      scale: crit ? 1.3 : 1.12,
      params: {
        size: crit ? 0.84 : 0.72,
        speed: 7,
        wobble: 1.4,
        trail: Math.round(6 * scale),
        droplets: Math.round(18 * scale),
        mist: Math.round(6 * scale),
        popSpread: 1.25,
      },
    }, true);
  }

  /** Terron ultimate: fissure tearing across the ground from the cast point. */
  public playTerronUltimate(
    x: number, z: number, dirX: number, dirZ: number, radius: number,
  ): void {
    const scale = this.particleScale;
    const len = Math.hypot(dirX, dirZ) || 1;
    this.play('earth.fissure', {
      // Start a little behind the cast point so the crack crosses it.
      x: x - (dirX / len) * radius * 0.55,
      // Just above the arena's floor decals (lanes/star sit at y~0.03).
      y: 0.06,
      z: z - (dirZ / len) * radius * 0.55,
      direction: [dirX / len, 0, dirZ / len],
      colors: ['#54340f', '#241203', '#ffb84d', '#fff3d6'],
      scale: 1.3,
      params: {
        length: clamp(radius * 1.7, 5, 8),
        width: 1.15,
        glow: 1.0,
        jagged: 1.1,
        tearTime: 0.32,
        dust: Math.round(20 * scale),
        chunks: Math.round(18 * scale),
        embers: Math.round(10 * scale),
      },
    });
  }

  /** Glacius ultimate: frost creeping over the ground from the cast point. */
  public playGlaciusUltimate(x: number, z: number, radius: number): void {
    const scale = this.particleScale;
    this.play('ice.frost-spread', {
      x, y: 0.06, z,
      scale: 1.2,
      colors: ['#2fa8e8', '#0f4d8a', '#eafcff'],
      params: {
        radius: clamp(radius, 2.8, 5),
        branches: 11,
        twigs: 1.1,
        sheen: 1.35,
        crystals: Math.round(18 * scale),
        crystalSize: 1.35,
        mist: Math.round(14 * scale),
        spreadTime: 0.7,
      },
    });
  }

  /** Dev probe: play one effect at a fixed readable spot. */
  public probePlay(kind: OpenVfxKind, x: number, z: number): void {
    // Screen-right in iso view is world (+x, -z).
    const dirX = Math.SQRT1_2;
    const dirZ = -Math.SQRT1_2;
    switch (kind) {
      case 'bolt':
        this.playIgnisBasic(x, z, dirX, dirZ, 5.2, false);
        break;
      case 'bubble':
        this.playAqualisBasic(x, z, dirX, dirZ, 5.2, false);
        break;
      case 'fissure':
        this.playTerronUltimate(x + dirX * 1.5, z + dirZ * 1.5, dirX, dirZ, 5.2);
        break;
      case 'frost':
        this.playGlaciusUltimate(x + dirX * 1.5, z + dirZ * 1.5, 5.3);
        break;
    }
  }

  public update(dt: number): void {
    if (!this.host || this.failed || dt <= 0) return;
    try {
      this.host.update(dt);
    } catch (err) {
      this.failed = true;
      console.warn('[Spriteling Arena] OpenVFX update failed, disabling layer:', err);
    }
  }

  public setPaused(paused: boolean): void {
    if (this.host) this.host.paused = paused;
  }

  /**
   * Drop only basic-attack plays (wave change, victory/defeat): stale
   * projectile flights end, while an ultimate's ground layer (fissure /
   * frost) is left to finish on its own clock instead of being cut.
   */
  public clearBasics(): void {
    for (const handle of this.basicHandles) {
      try {
        if (handle.alive) handle.kill();
      } catch {
        // Best-effort; the host budget reaps dead plays anyway.
      }
    }
    this.basicHandles.length = 0;
  }

  /** Drop every live play (character switch, restart, back to menu). */
  public clear(): void {
    this.basicHandles.length = 0;
    try {
      this.host?.vfx.clear();
    } catch {
      // Clearing is best-effort; dispose() still tears the host down.
    }
  }

  public dispose(): void {
    this.basicHandles.length = 0;
    try {
      this.host?.dispose();
    } catch {
      // Renderer teardown continues regardless.
    }
    this.host = null;
  }
}
