import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from '../audio';
import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  type GameSettings,
} from '../settings';
import { CombatEngine } from '../combatEngine';
import { getCharacterById, getDefaultCustomization } from '../data/characters';
import type { CharacterCustomization, PlushAnimationState } from '../data/customization';
import {
  EnemyArchetype,
  GamePhase,
  Team,
  UnitState,
  type CombatEvent,
  type FloatingDamageEvent,
  type HudSnapshot,
  type UnitSnapshot,
} from '../types';
import { buildFantasyArena, type ArenaSceneObjects } from './arenaBuilder';
import {
  animatePlushShowcase,
  buildModularPlushRig,
  buildPlushShadowlingRig,
  updatePlushCombatRig,
  type ModularPlushRig,
} from './plushRigBuilder';
import {
  BattleMotionDirector,
  FightStyleDirector,
  type SpecialFrame,
  type SpecialKind,
} from './plushMotion';
import { createPlushTextures, type PlushTextureSet } from './plushTextures';
import { BasicAttackFx } from './basicAttackVfx';
// v33: type-only import — the OpenVFX layer (~477KB) is lazy-loaded as its
// own chunk when battle starts, so the menu does not pay for it up front.
import type { OpenVfxLayer, OpenVfxKind } from './openVfx';
import { ParticlePool, ProjectilePool } from './pools';
import { SkillVfxManager } from './skillVfx';
import { createArenaTextures, type ArenaTextureSet } from './textures';
import { createVfxTextures, type VfxTextureSet } from './vfxTextures';

export interface GameRendererCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFloatingDamage: (event: FloatingDamageEvent) => void;
  onImpactFlash?: (colorHex: string, intensity: number) => void;
}

const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameRenderer {
  public readonly engine: CombatEngine;
  public readonly sound: SoundEngine;
  private readonly mountEl: HTMLElement;
  private readonly callbacks: GameRendererCallbacks;
  private readonly isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.OrthographicCamera;
  private textures!: ArenaTextureSet;
  private plushTextures!: PlushTextureSet;
  private vfxTextures!: VfxTextureSet;
  private arena!: ArenaSceneObjects;
  private projectilePool!: ProjectilePool;
  private particlePool!: ParticlePool;
  private skillVfx!: SkillVfxManager;
  private basicAttackFx!: BasicAttackFx;
  /** v31 OpenVFX layer (4 approved effects); null until lazy-loaded. */
  private openVfx: OpenVfxLayer | null = null;
  /** v33 lazy-load state: idle -> loading -> on | off (fallback rigs). */
  private openVfxState: 'idle' | 'loading' | 'on' | 'off' = 'idle';
  private openVfxLoad: Promise<void> | null = null;
  /** v33 explicit cleanup tracking (wave change / victory / defeat). */
  private prevPhaseForVfx: GamePhase | null = null;
  private prevWaveForVfx = -1;
  private pendingVfxClearAt = 0;
  private unitRigs = new Map<string, ModularPlushRig>();
  private keyLight!: THREE.DirectionalLight;
  private impactLight!: THREE.PointLight;
  private impactLightIntensity = 0;
  private skyMoodTimer = 0;
  private readonly baseSkyColor = new THREE.Color(0x8fd0f5);
  private readonly dimSkyColor = new THREE.Color(0x526498);

  // Interactive plush studio state (drag-to-rotate, zoom, animation preview)
  private activeCustomization: CharacterCustomization = getDefaultCustomization('ignis');
  private activeSpritelingId = 'ignis';
  private previewAnimation: PlushAnimationState = 'idle';
  private previewRotationY = 0.25;
  private previewZoom = 1.0;
  private isDragging = false;
  private dragLastX = 0;
  private dragVelocity = 0;
  private effectParticleTimer = 0;
  private glaciusBreathTimer = 0;
  private previewMode: 'studio' | 'ingame' = 'studio';
  /** Battle visual specials (roll/dash/spin/dizzy/cheer/...), visual only. */
  private readonly motionDirector = new BattleMotionDirector();
  /** Per-character fighting styles: stance + 3-variant attack combo. */
  private readonly fightDirector = new FightStyleDirector();
  private prevSimTime: number | null = null;
  private prevSpecialProgress = new Map<string, number>();
  /** Dev probe: freeze the studio preview at an exact animation time. */
  private previewTimeOverride: number | null = null;
  /** Dev probe: frozen five-enemy lineup (model/motion inspection). */
  private probeLineup: Array<{
    rig: ModularPlushRig;
    unit: UnitSnapshot;
    special: SpecialFrame | null;
  }> | null = null;
  private studioAnimElapsed = 0;
  private studioCuesFired = new Set<string>();

  private frameId = 0;
  private disposed = false;
  private probeFrozen = false;
  private lastTimestamp = 0;
  private hudThrottleTimer = 0;
  private lastPhase: GamePhase | null = null;
  private lastPlayerHp = -1;
  private lastGold = -1;
  private lastWave = -1;
  private lastEnemyCount = -1;
  private lastEnemyHp = -1;
  private lastEnemyName = '';
  private lastCombatStatus = '';
  private lastLevel = -1;
  private lastXp = -1;
  private lastBossHp = -1;
  private lastBossPhase = -1;
  private lastGoldSeq = -1;
  private lastEqCount = -1;
  private lastInvCount = -1;
  private lastSkillCd = -1;
  private lastSkillReady = false;
  private lastSkillBanner = '';
  private lastSkillAuto = true;
  private floatSeq = 1;
  private trauma = 0;
  // Dynamic forward/backward camera push-pull rig
  private cameraZoomOffset = 0;
  private cameraZoomTarget = 0;
  private cameraZoomHoldTimer = 0;
  private cameraFocusX = 0;
  private cameraFocusZ = 0;
  private cameraFocusWeight = 0;
  private cameraRoll = 0;
  private arenaError: string | null = null;
  private contextLost = false;
  private unsubscribeEngine: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private settings: GameSettings;
  private settingsOpen = false;

  constructor(
    mountEl: HTMLElement,
    engine: CombatEngine,
    sound: SoundEngine,
    callbacks: GameRendererCallbacks,
    settings: GameSettings = DEFAULT_SETTINGS,
  ) {
    this.mountEl = mountEl;
    this.engine = engine;
    this.sound = sound;
    this.callbacks = callbacks;
    this.settings = sanitizeSettings(settings);
    this.isSoftwareGl = detectSoftwareWebGL();

    this.initScene();
  }

  private initScene(): void {
    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.86;
      renderer.setPixelRatio(this.getPixelRatio());
      renderer.shadowMap.enabled = !this.isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const width = Math.max(1, this.mountEl.clientWidth || window.innerWidth);
      const height = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
      renderer.setSize(width, height);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.setAttribute('data-testid', 'arena-canvas');

      renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
      renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);
      renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
      renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
      window.addEventListener('pointermove', this.handlePointerMove);
      window.addEventListener('pointerup', this.handlePointerUp);

      this.mountEl.appendChild(renderer.domElement);
      this.renderer = renderer;

      // Soft airy pastel fantasy sky atmosphere
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x8fd0f5);
      scene.fog = new THREE.Fog(0xdbeaf9, 32, 82);
      this.scene = scene;

      // Studio PMREM reflections for glossy bead eyes & gold medallions
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.42;
      pmrem.dispose();

      // Isometric Orthographic Camera
      this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 140);
      this.updateCameraFrustum(width, height);
      this.camera.position.set(16, 16, 16);
      this.camera.lookAt(0, 0.85, 0);
      _camTarget.set(0, 0.85, 0);

      // Gentle Sunlit Toy Studio Lighting Rig (warm key + soft pastel sky/meadow bounce + cool rim)
      const hemi = new THREE.HemisphereLight(0xf2f8ff, 0x99bd8f, 0.78);
      hemi.position.set(0, 30, 0);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff5e0, 1.38);
      keyLight.position.set(10, 19, 13);
      keyLight.castShadow = !this.isSoftwareGl && this.settings.graphicsQuality !== 'low';
      keyLight.shadow.mapSize.set(
        this.settings.graphicsQuality === 'medium' ? 512 : 1024,
        this.settings.graphicsQuality === 'medium' ? 512 : 1024,
      );
      const d = 14;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 52;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);
      this.keyLight = keyLight;

      const rimLight = new THREE.DirectionalLight(0xb8d9ff, 0.58);
      rimLight.position.set(-14, 11, -12);
      scene.add(rimLight);

      const impactLight = new THREE.PointLight(0xff7b29, 0, 22, 1.4);
      impactLight.position.set(0, 2.5, 0);
      scene.add(impactLight);
      this.impactLight = impactLight;

      // Procedural Textures, Arena & Pools
      this.textures = createArenaTextures(renderer.capabilities.getMaxAnisotropy());
      this.plushTextures = createPlushTextures();
      this.vfxTextures = createVfxTextures();
      this.arena = buildFantasyArena(this.engine.config.playableRadius, this.textures);
      scene.add(this.arena.root);

      this.projectilePool = new ProjectilePool(24, this.vfxTextures.glowTexture);
      scene.add(this.projectilePool.container);

      this.particlePool = new ParticlePool(180);
      scene.add(this.particlePool.mesh);

      this.skillVfx = new SkillVfxManager(this.vfxTextures);
      scene.add(this.skillVfx.container);

      this.basicAttackFx = new BasicAttackFx();
      scene.add(this.basicAttackFx.container);

      // v33: OpenVFX is NOT mounted here. Its chunk lazy-loads when battle
      // starts (ensureOpenVfx); until then — and forever if the chunk or
      // mount fails — the original pooled Fire/Water rigs draw as before.
      renderer.domElement.dataset.openVfx = 'off';
      renderer.domElement.dataset.openVfxPlays = '0';

      this.unsubscribeEngine = this.engine.onEvent(this.handleCombatEvent);
      this.applyGraphicsQuality();

      if (!this.isSoftwareGl) {
        renderer.compile(scene, this.camera);
      }

      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.mountEl);
      window.addEventListener('resize', this.handleResize);

      this.syncUnitRigs();
      this.pushHudSnapshot(true);

      this.lastTimestamp = performance.now();
      this.scheduleNextFrame();
    } catch (err) {
      this.arenaError =
        err instanceof Error ? err.message : 'WebGL renderer could not be initialized.';
      this.callbacks.onHudUpdate(this.engine.getHudSnapshot(this.arenaError));
    }
  }

  public applySettings(settings: GameSettings): void {
    this.settings = sanitizeSettings(settings);
    if (this.settings.cameraShake === 'off') {
      this.trauma = 0;
      this.cameraRoll = 0;
    }
    this.openVfx?.applySettings(this.settings);
    this.applyGraphicsQuality();
  }

  public setSettingsOpen(open: boolean): void {
    this.settingsOpen = open;
    this.updateSettingsDataset();
  }

  private getPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const cap =
      this.settings.graphicsQuality === 'low'
        ? 1
        : this.settings.graphicsQuality === 'medium'
          ? 1.5
          : 2;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  private getParticleScale(): number {
    return this.settings.graphicsQuality === 'low'
      ? 0.35
      : this.settings.graphicsQuality === 'medium'
        ? 0.65
        : 1;
  }

  private applyGraphicsQuality(): void {
    if (!this.renderer) return;
    const width = Math.max(1, this.mountEl.clientWidth || window.innerWidth);
    const height = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(this.getPixelRatio());
    this.renderer.setSize(width, height);
    this.updateCameraFrustum(width, height);

    if (this.keyLight) {
      const quality = this.settings.graphicsQuality;
      this.keyLight.castShadow = !this.isSoftwareGl && quality !== 'low';
      const shadowSize = quality === 'medium' ? 512 : 1024;
      if (this.keyLight.shadow.mapSize.x !== shadowSize) {
        this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    if (this.arena?.floatingMotes) {
      const quality = this.settings.graphicsQuality;
      this.arena.floatingMotes.visible = quality !== 'low';
      this.arena.floatingMotes.geometry.setDrawRange(
        0,
        quality === 'low' ? 0 : quality === 'medium' ? 24 : 40,
      );
    }
    this.updateSettingsDataset();
  }

  private updateSettingsDataset(): void {
    const canvas = this.renderer?.domElement;
    if (!canvas) return;
    canvas.dataset.graphicsQuality = this.settings.graphicsQuality;
    canvas.dataset.pixelRatio = String(this.renderer?.getPixelRatio() ?? this.getPixelRatio());
    canvas.dataset.shadows =
      this.keyLight?.castShadow && !this.isSoftwareGl ? 'on' : 'off';
    canvas.dataset.particleScale = String(this.getParticleScale());
    canvas.dataset.cameraShake = this.settings.cameraShake;
    canvas.dataset.damageNumbers = this.settings.damageNumbers ? 'on' : 'off';
    canvas.dataset.vibration = this.settings.vibration ? 'on' : 'off';
    canvas.dataset.settingsOpen = this.settingsOpen ? 'true' : 'false';
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed = 4.2,
    scale = 1,
    gravity = 9,
  ): void {
    if (!this.particlePool) return;
    const scaledCount = Math.max(1, Math.round(count * this.getParticleScale()));
    this.particlePool.spawnBurst(x, y, z, scaledCount, colorHex, speed, scale, gravity);
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.settings.vibration) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Vibration is best-effort; unsupported browsers simply stay silent.
    }
  }

  public setCustomization(spritelingId: string, customization: CharacterCustomization): void {
    if (spritelingId !== this.activeSpritelingId) {
      // No leftover OpenVFX plays from the previous character.
      this.openVfx?.clear();
    }
    this.activeSpritelingId = spritelingId;
    this.activeCustomization = { ...customization };
    // Apply immediately to any active player rig(s) in scene
    for (const unit of this.engine.getUnits()) {
      if (unit.team === Team.PLAYER) {
        const rig = this.unitRigs.get(unit.id);
        if (rig) {
          rig.applyCustomization(spritelingId, this.activeCustomization);
          rig.triggerSwapPop();
        }
      }
    }
  }

  public setPreviewAnimation(anim: PlushAnimationState): void {
    this.previewAnimation = anim;
    this.previewTimeOverride = null;
    this.studioAnimElapsed = 0;
    this.studioCuesFired.clear();
  }

  /** Dev probe: show one studio animation frozen at `seconds` into its cycle. */
  public probeStudioAnim(anim: PlushAnimationState, seconds: number): void {
    this.previewAnimation = anim;
    this.previewTimeOverride = 100 + Math.max(0, seconds);
    this.probeFrozen = true;
    this.syncNow(); // make sure the player rig exists before pinning its clock
    // Reset the rig's motion clock so the cycle starts exactly at neutral.
    this.unitRigs.forEach((rig) => {
      rig.animState.showcaseAnim = anim;
      rig.animState.transFrom = null;
      rig.animState.showcaseStart = 100;
    });
    this.syncNow();
  }

  /** Dev probe: force a battle special on the player at a given progress. */
  public forceSpecialForProbe(kind: SpecialKind, progress: number): void {
    const player = this.engine.getPrimaryPlayer();
    if (player) this.motionDirector.force(player.id, kind, progress);
    this.probeFrozen = true;
    this.syncNow();
  }

  /** Dev probe: set the fighting-style combo index the next attack uses. */
  public forceFightComboForProbe(combo: number): void {
    const player = this.engine.getPrimaryPlayer();
    if (player) this.fightDirector.forceCombo(player.id, combo);
  }

  /**
   * Dev probe: all five enemies side by side facing the camera, frozen
   * in one combat state (idle/moving/windup/attack/hurt/dying/spawning/
   * special) at a given progress, for model + motion inspection.
   */
  public probeEnemyLineup(stateName: string, progress: number): void {
    const archetypes = [
      EnemyArchetype.MELEE, EnemyArchetype.RANGED, EnemyArchetype.TANK,
      EnemyArchetype.ELITE, EnemyArchetype.BOSS,
    ];
    const stateMap: Record<string, UnitState> = {
      idle: UnitState.IDLE, moving: UnitState.MOVING, windup: UnitState.WINDUP,
      attack: UnitState.ATTACKING, recovery: UnitState.RECOVERY,
      hurt: UnitState.HURT, dying: UnitState.DYING, spawning: UnitState.SPAWNING,
      special: UnitState.IDLE,
    };
    const state = stateMap[stateName] ?? UnitState.IDLE;
    const p = Math.min(1, Math.max(0, progress));
    const specialKinds: Record<string, SpecialKind> = {
      [EnemyArchetype.MELEE]: 'roll', [EnemyArchetype.RANGED]: 'spin',
      [EnemyArchetype.TANK]: 'stomp', [EnemyArchetype.ELITE]: 'spin',
      [EnemyArchetype.BOSS]: 'roar',
    };
    this.probeLineup = archetypes.map((archetype, i) => {
      const rig = buildPlushShadowlingRig(
        this.plushTextures, this.textures.contactShadow, false, archetype,
      );
      this.scene.add(rig.root);
      const d = (i - 2) * 1.9;
      const unit: UnitSnapshot = {
        id: `probe-enemy-${archetype}`, definitionId: archetype, name: archetype,
        team: Team.ENEMY, archetype, hp: 100, maxHp: 100, defense: 0,
        attackDamage: 10, attackRange: 2, moveSpeed: 2, critChance: 0,
        x: d * Math.SQRT1_2, z: -d * Math.SQRT1_2 + (i % 2) * 0.3,
        rotationY: Math.PI / 4, radius: 0.6, state,
        stateTimer: state === UnitState.SPAWNING
          ? (1 - p) * (archetype === EnemyArchetype.BOSS ? 0.8 : 0.4)
          : state === UnitState.RECOVERY ? (1 - p) * 0.3 : 0.2,
        attackCooldownTimer: 0, hurtFlashTimer: state === UnitState.HURT ? 0.05 : 0,
        deathTimer: state === UnitState.DYING ? p * 0.6 : 0,
        walkDistance: 2.2 + p * 2.4, targetId: null, hasAttackToken: false,
        windupProgress: state === UnitState.WINDUP ? p : 0,
        isBossScaled: false, isBoss: archetype === EnemyArchetype.BOSS,
        bossPhase: 0, goldReward: 0, xpReward: 0, burnTimer: 0, slowTimer: 0,
        slamTelegraphTimer: 0, slamRadius: 0,
      };
      const special: SpecialFrame | null = stateName === 'special'
        ? {
            kind: specialKinds[archetype], progress: p, yawDelta: 0,
            variant: archetype, started: false, cancelFrom: null, cancelProgress: 0,
          }
        : null;
      return { rig, unit, special };
    });
    this.probeFrozen = true;
    this.syncNow();
  }

  public setPreviewMode(mode: 'studio' | 'ingame'): void {
    this.previewMode = mode;
  }

  public rotatePreviewBy(deltaRad: number): void {
    this.previewRotationY += deltaRad;
  }

  public resetPreviewCamera(): void {
    this.previewRotationY = 0.25;
    this.previewZoom = 1.0;
    this.dragVelocity = 0;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.engine.getPhase() !== GamePhase.CHARACTER_SELECT) return;
    this.isDragging = true;
    this.dragLastX = e.clientX;
    this.dragVelocity = 0;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.dragLastX;
    this.dragLastX = e.clientX;
    this.previewRotationY += dx * 0.012;
    this.dragVelocity = dx * 0.01;
  };

  private handlePointerUp = (): void => {
    this.isDragging = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.engine.getPhase() !== GamePhase.CHARACTER_SELECT) return;
    e.preventDefault();
    this.previewZoom = THREE.MathUtils.clamp(this.previewZoom + e.deltaY * 0.0012, 0.72, 1.38);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.arenaError = 'Graphics context was temporarily interrupted.';
    this.pushHudSnapshot(true);
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.arenaError = null;
    this.pushHudSnapshot(true);
  };

  private getFrustumSize(width: number, height: number): number {
    const aspect = width / Math.max(1, height);
    if (this.probeLineup) return aspect < 0.72 ? 22.5 : aspect < 1.0 ? 17.5 : 13.5;
    const phase = this.engine.getPhase();
    if (phase === GamePhase.CHARACTER_SELECT) {
      let base = this.previewMode === 'ingame' ? 14.2 : aspect < 0.85 ? 8.1 : 4.65;
      // Sit portrait: zoom out a touch so the stretched-out feet and a
      // tall hat both stay in frame above the bottom panel.
      if (this.previewMode === 'studio' && this.previewAnimation === 'sit' && width < 1024) {
        base *= 1.1;
      }
      return base * this.previewZoom;
    }
    if (phase === GamePhase.MAIN_MENU) {
      return (aspect < 0.8 ? 10.6 : 8.8) + (this.settingsOpen ? (this.mountEl.clientHeight <= 700 ? 2.8 : 1.6) : 0);
    }
    const base = aspect < 0.72 ? 23.0 : aspect < 1.0 ? 19.6 : 16.4;
    // Dynamic forward/backward camera punch clamped safely
    return Math.max(9.5, base + this.cameraZoomOffset);
  }

  private updateCameraFrustum(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    const frustumSize = this.getFrustumSize(width, height);
    this.camera.left = (-frustumSize * aspect) / 2;
    this.camera.right = (frustumSize * aspect) / 2;
    this.camera.top = frustumSize / 2;
    this.camera.bottom = -frustumSize / 2;
    this.camera.updateProjectionMatrix();
  }

  private handleResize = (): void => {
    if (!this.renderer || this.disposed) return;
    const width = Math.max(1, this.mountEl.clientWidth || window.innerWidth);
    const height = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.getPixelRatio());
    this.updateCameraFrustum(width, height);
    if (this.scene && this.camera && !this.contextLost) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private handleCombatEvent = (event: CombatEvent): void => {
    this.motionDirector.onEvent(event.type);
    this.fightDirector.onEvent(event.type);
    const x = event.x ?? 0;
    const z = event.z ?? 0;
    const playerProfile = getCharacterById(this.activeSpritelingId);
    const elemHex = new THREE.Color(playerProfile.elementColorHex).getHex();

    switch (event.type) {
      case 'unit_spawned':
        this.spawnParticles(x, 0.5, z, 14, 0xb784ff, 3.4, 1.05, 5.0);
        break;
      case 'unit_attack_windup':
        if (event.team === Team.ENEMY) {
          this.sound.playEnemyWindup();
        }
        break;
      case 'projectile_fired': {
        if (event.team === Team.PLAYER) {
          this.sound.playBasicAttack(event.element ?? playerProfile.element, Boolean(event.isCrit));
        } else {
          this.sound.playFireCast(Boolean(event.isCrit));
        }
        const style = event.element ?? 'Enemy';
        const paw = event.team === Team.PLAYER && event.sourceId
          ? this.fightDirector.frameFor(event.sourceId)?.muzzle ?? null
          : null;
        this.basicAttackFx.spawnMuzzle(
          x, z, event.dirX ?? 0, event.dirZ ?? 1, style, Boolean(event.isCrit), paw,
        );
        if (event.isCrit) {
          this.skillVfx.spawnStarFlare(x, 1.05, z, elemHex, 1.35, 0.16, 0.85, false);
        }
        // v31: OpenVFX draws the Fire/Water projectile body (the pooled
        // rig for those styles is suppressed); muzzle/impact stay.
        if (this.openVfx && event.team === Team.PLAYER
          && (event.element === 'Fire' || event.element === 'Water')) {
          const dirX = event.dirX ?? 0;
          const dirZ = event.dirZ ?? 1;
          const dist = this.estimateShotDistance(x, z, dirX, dirZ);
          if (event.element === 'Fire') {
            this.openVfx.playIgnisBasic(x, z, dirX, dirZ, dist, Boolean(event.isCrit));
          } else {
            this.openVfx.playAqualisBasic(x, z, dirX, dirZ, dist, Boolean(event.isCrit));
          }
          this.syncOpenVfxDataset();
        }
        break;
      }
      case 'damage_dealt': {
        const isPlayerHurt = event.team === Team.PLAYER;
        const isCrit = Boolean(event.isCrit);
        this.sound.playHit(isCrit, isPlayerHurt);
        if (isPlayerHurt) this.vibrate(18);
        if (!event.isDoT) {
          this.basicAttackFx.spawnImpact(
            x, z, event.element ?? 'Enemy', isCrit,
          );
        }
        this.spawnParticles(
          x,
          0.95,
          z,
          isCrit ? 18 : isPlayerHurt ? 12 : 9,
          isPlayerHurt ? 0xff6b8b : isCrit ? 0xffe066 : elemHex,
          isCrit ? 5.6 : 4.0,
          isCrit ? 1.22 : 0.88,
          9.5,
        );
        if (isCrit || isPlayerHurt) {
          this.trauma = Math.min(1, this.trauma + (isCrit ? 0.44 : 0.34));
          if (isCrit) {
            this.cameraZoomTarget = -1.6;
            this.cameraZoomHoldTimer = 0.14;
            this.cameraRoll = (Math.random() > 0.5 ? 1 : -1) * 0.016;
            this.skillVfx.spawnImpactCross(x, z, 2.4, 0xffe066, elemHex, false);
            this.triggerImpactLight(x, z, 0xffe066, 9.5);
          }
        }
        this.emitFloatingNumber(x, 2.15, z, event.amount ?? 0, isCrit, isPlayerHurt, false);
        break;
      }
      case 'unit_died':
        if (event.team === Team.ENEMY) {
          this.sound.playEnemyDefeated();
          this.spawnParticles(x, 0.85, z, 26, 0xb784ff, 5.4, 1.25, 6.5);
          this.skillVfx.spawnStarFlare(x, 0.9, z, 0xd8aaff, 2.2, 0.24, 0.85, false);
          this.trauma = Math.min(1, this.trauma + 0.28);
        } else {
          this.spawnParticles(x, 0.9, z, 30, elemHex, 5.8, 1.3, 6.0);
          this.trauma = 0.9;
          this.vibrate([55, 35, 55]);
        }
        break;
      case 'heal_applied':
        if (event.amount && event.amount > 0) {
          this.spawnParticles(x, 0.9, z, 12, 0x66db6e, 2.6, 0.82, -2.2);
          this.skillVfx.spawnStarFlare(x, 1.2, z, 0x7ef58a, 1.5, 0.26, 0.65, true);
          this.emitFloatingNumber(x, 2.15, z, event.amount, false, false, true);
        }
        break;
      case 'aoe_explosion':
        this.skillVfx.spawnImpactCross(x, z, event.radius ?? 2.8, 0xff7b29, 0xffe066, false);
        this.spawnParticles(x, 0.7, z, 24, 0xff7b29, 5.8, 1.24, 2.5);
        this.triggerImpactLight(x, z, 0xff7b29, 13);
        this.trauma = Math.min(1, this.trauma + 0.36);
        this.cameraZoomTarget = -1.9;
        this.cameraZoomHoldTimer = 0.16;
        this.cameraRoll = (Math.random() > 0.5 ? 1 : -1) * 0.02;
        break;
      case 'skill_windup': {
        this.sound.playEnemyWindup();
        const primary = event.primaryColor ?? elemHex;
        const secondary = event.secondaryColor ?? 0xffffff;
        const dur = event.duration ?? 0.42;
        const style = (event.vfxStyle ?? 'meteor') as
          | 'meteor' | 'vortex' | 'quake' | 'lightning'
          | 'cyclone' | 'nova' | 'bloom' | 'eclipse';
        const player = this.engine.getPrimaryPlayer();
        // Per-element telegraph: the ultimate's own silhouette forming
        this.skillVfx.spawnUltimateWindup(x, z, event.radius ?? 4.8, primary, secondary, style, dur);
        if (player) {
          this.skillVfx.spawnStarFlare(player.x, 1.0, player.z, primary, 2.0, dur + 0.1, 0.55, true);
          if (style !== 'eclipse' && style !== 'bloom') {
            this.triggerImpactLight(player.x, player.z, primary, 6);
          }
        }
        // Only Umbra drains the light; other ultimates keep the arena bright
        if (style === 'eclipse') {
          this.skyMoodTimer = Math.max(this.skyMoodTimer, dur + 1.15);
        }
        // Gentle camera push-in while charging (player stays readable)
        this.cameraZoomTarget = -2.1;
        this.cameraZoomHoldTimer = dur + 0.08;
        this.cameraFocusX = player ? player.x * 0.45 + x * 0.55 : x;
        this.cameraFocusZ = player ? player.z * 0.45 + z * 0.55 : z;
        this.cameraFocusWeight = 0.7;
        this.trauma = Math.min(1, this.trauma + 0.1);
        break;
      }
      case 'skill_cast': {
        const primary = event.primaryColor ?? elemHex;
        const secondary = event.secondaryColor ?? 0xffffff;
        const radius = event.radius ?? 4.8;
        const style = event.vfxStyle ?? 'meteor';
        this.sound.playUltimate(playerProfile.element);
        this.vibrate(16);
        this.skillVfx.triggerUltimateBurst(x, z, radius, primary, secondary, style);
        // v31: OpenVFX ground layer under the existing ultimate burst —
        // fissure for Terron (quake), frost spread for Glacius (nova).
        if (this.openVfx && style === 'quake' && playerProfile.element === 'Earth') {
          const player = this.engine.getPrimaryPlayer();
          const dirX = player ? x - player.x : 0.707;
          const dirZ = player ? z - player.z : -0.707;
          this.openVfx.playTerronUltimate(
            x, z,
            Math.hypot(dirX, dirZ) > 0.4 ? dirX : 0.707,
            Math.hypot(dirX, dirZ) > 0.4 ? dirZ : -0.707,
            radius,
          );
          this.syncOpenVfxDataset();
        } else if (this.openVfx && style === 'nova' && playerProfile.element === 'Ice') {
          this.openVfx.playGlaciusUltimate(x, z, radius);
          this.syncOpenVfxDataset();
        }
        // Particle budget per ultimate stays <= ~30 total (pool + sprites).
        // Motion language differs: embers/chips burst, droplets fling up,
        // pollen drifts up slowly, stars get sucked inward (handled in VFX).
        const particlePlan: Record<string, { n: number; speed: number; scale: number; gravity: number }> = {
          meteor: { n: 20, speed: 6.4, scale: 1.25, gravity: 6.5 },
          vortex: { n: 16, speed: 4.6, scale: 1.05, gravity: 3.2 },
          quake: { n: 18, speed: 5.2, scale: 1.2, gravity: 9.5 },
          lightning: { n: 14, speed: 6.8, scale: 0.95, gravity: 7.5 },
          cyclone: { n: 14, speed: 4.2, scale: 1.0, gravity: 1.6 },
          nova: { n: 14, speed: 4.8, scale: 1.05, gravity: 5.5 },
          bloom: { n: 12, speed: 2.2, scale: 0.95, gravity: -2.4 },
          eclipse: { n: 8, speed: 2.6, scale: 0.95, gravity: -1.2 },
        };
        const plan = particlePlan[style] ?? particlePlan.meteor;
        this.spawnParticles(x, 1.0, z, plan.n, primary, plan.speed, plan.scale, plan.gravity);
        this.spawnParticles(x, 1.3, z, Math.round(plan.n * 0.45), secondary, plan.speed * 0.72, plan.scale * 0.85, plan.gravity);
        // Reuse the single existing impact light; Umbra dims instead
        if (style === 'eclipse') {
          this.skyMoodTimer = Math.max(this.skyMoodTimer, 1.05);
        } else if (style !== 'bloom') {
          this.triggerImpactLight(x, z, primary, style === 'lightning' ? 15 : 11);
        } else {
          this.triggerImpactLight(x, z, 0xffe9a8, 5);
        }
        this.cameraZoomTarget = 1.5;
        this.cameraZoomHoldTimer = 0.3;
        this.cameraFocusX = x * 0.82;
        this.cameraFocusZ = z * 0.82;
        this.cameraFocusWeight = 0.72;
        // One small shake kick, direction/magnitude per element (<= ~3px).
        // Bloom/eclipse/vortex/cyclone sway or stay still instead.
        const shakePlan: Record<string, number> = {
          meteor: 0.34, quake: 0.36, lightning: 0.3, nova: 0.14,
          vortex: 0.08, cyclone: 0.08, bloom: 0.0, eclipse: 0.0,
        };
        this.trauma = Math.max(this.trauma, shakePlan[style] ?? 0.2);
        this.cameraRoll = style === 'meteor' ? -0.014 : style === 'quake' ? 0.01 : 0;
        // Screen flash only for Ignis/Voltix/Glacius, capped ~0.18 opacity
        if (style === 'meteor' || style === 'lightning' || style === 'nova') {
          const flashColor = style === 'nova' ? '#dff4ff' : `#${new THREE.Color(primary).getHexString()}`;
          this.callbacks.onImpactFlash?.(flashColor, style === 'lightning' ? 0.32 : 0.29);
        }
        break;
      }
      case 'level_up': {
        this.sound.playLevelUp();
        this.vibrate([18, 35, 18]);
        const px = this.engine.getPrimaryPlayer()?.x ?? 0;
        const pz = this.engine.getPrimaryPlayer()?.z ?? 0;
        this.skillVfx.spawnRuneCircle(px, pz, 3.6, 0xffdf5c, 1.0, 2.8, 0.45, 1.08, 0.1);
        this.skillVfx.spawnSkyPillar(px, pz, 1.8, 0xffdf5c, 0xffffff, 11, 0.55);
        this.skillVfx.spawnStarFlare(px, 1.5, pz, 0xfff5a8, 3.4, 0.42, 0.9, false);
        this.skillVfx.spawnShockwave(px, pz, 3.8, 0xffdf5c, 0xffffff, 2, 0.14, true);
        this.spawnParticles(px, 1.2, pz, 30, 0xffdf5c, 5.2, 1.15, -1.8);
        this.triggerImpactLight(px, pz, 0xffdf5c, 16);
        break;
      }
      case 'boss_spawned':
        this.sound.playBossRoar();
        this.vibrate([30, 35, 30]);
        this.skillVfx.triggerUltimateBurst(x, z, 4.4, 0xff5eb4, 0xffca4a, 'eclipse');
        this.spawnParticles(x, 1.3, z, 20, 0xff5eb4, 5.4, 1.25, 3.0);
        this.triggerImpactLight(x, z, 0xff5eb4, 22);
        this.skyMoodTimer = Math.max(this.skyMoodTimer, 0.85);
        this.cameraZoomTarget = -2.8;
        this.cameraZoomHoldTimer = 0.65;
        this.cameraFocusX = x * 0.72;
        this.cameraFocusZ = z * 0.72;
        this.cameraFocusWeight = 0.68;
        this.trauma = 0.3;
        break;
      case 'boss_phase_changed':
        this.sound.playEnemyWindup();
        this.skillVfx.triggerUltimateBurst(x, z, 4.8, 0xffca4a, 0xff4c98, 'eclipse');
        this.spawnParticles(x, 1.4, z, 20, 0xffca4a, 5.6, 1.25, 2.0);
        this.triggerImpactLight(x, z, 0xffca4a, 22);
        this.skyMoodTimer = Math.max(this.skyMoodTimer, 0.68);
        this.cameraZoomTarget = 2.2;
        this.cameraZoomHoldTimer = 0.35;
        this.cameraRoll = (Math.random() > 0.5 ? 1 : -1) * 0.03;
        this.trauma = 0.32;
        break;
      case 'boss_slam':
        this.sound.playHit(true, false);
        this.vibrate([35, 30, 35]);
        this.skillVfx.triggerUltimateBurst(x, z, event.radius ?? 3.8, 0xff4c98, 0xffca4a, 'quake');
        this.spawnParticles(x, 0.35, z, 20, 0xff4c98, 5.8, 1.2, 3.5);
        this.triggerImpactLight(x, z, 0xff4c98, 20);
        this.cameraZoomTarget = 2.4;
        this.cameraZoomHoldTimer = 0.3;
        this.cameraRoll = (Math.random() > 0.5 ? 1 : -1) * 0.032;
        this.trauma = 0.36;
        this.callbacks.onImpactFlash?.('#ff4c98', 0.29);
        break;
      case 'reward_applied':
        this.sound.playUiClick();
        if (event.amount && event.amount > 0) {
          this.spawnParticles(x, 1.0, z, 16, 0x66db6e, 3.8, 1.05, -2.5);
          this.skillVfx.spawnStarFlare(x, 1.4, z, 0x7ef58a, 2.0, 0.3, 0.8, false);
          this.emitFloatingNumber(x, 2.2, z, event.amount, false, false, true);
        }
        break;
      case 'wave_cleared':
      case 'battle_victory':
        if (event.type === 'battle_victory') {
          this.sound.playVictory();
        } else {
          this.sound.playWaveClear();
        }
        if (event.type === 'battle_victory') this.vibrate([25, 45, 25, 45, 55]);
        this.skillVfx.spawnStarFlare(0, 2.0, 0, 0x8ef09c, 4.2, 0.45, 0.9, false);
        this.skillVfx.spawnShockwave(0, 0, 5.2, 0x66db6e, 0xffdf5c, 2, 0.14, true);
        this.spawnParticles(0, 1.5, 0, 36, 0x66db6e, 6.2, 1.25, 4.5);
        this.triggerImpactLight(0, 0, 0x66db6e, 14);
        break;
      case 'battle_defeat':
        this.sound.playDefeat();
        this.vibrate([65, 40, 65]);
        break;
    }
  };

  /**
   * Visual-only estimate of where a basic shot lands: the nearest living
   * enemy roughly along the shot direction. Falls back to a mid-range
   * distance so the OpenVFX flight still reads when nothing is in line.
   */
  private estimateShotDistance(x: number, z: number, dirX: number, dirZ: number): number {
    let best = 5.2;
    let bestProj = Number.POSITIVE_INFINITY;
    for (const unit of this.engine.getUnits()) {
      if (unit.team !== Team.ENEMY) continue;
      if (unit.state === UnitState.DYING || unit.state === UnitState.DEAD) continue;
      const dx = unit.x - x;
      const dz = unit.z - z;
      const proj = dx * dirX + dz * dirZ;
      if (proj < 0.8 || proj > 10) continue;
      const perp = Math.abs(dx * dirZ - dz * dirX);
      if (perp > 1.4) continue;
      if (proj < bestProj) {
        bestProj = proj;
        best = proj;
      }
    }
    return best;
  }

  /**
   * v33: lazy-load the OpenVFX chunk (local file only, never openvfx.ai)
   * and mount the layer on this scene/camera. Fire/Water pooled rigs are
   * suppressed only after a successful mount, so a slow or failed chunk
   * simply leaves the original rigs drawing — no invisible projectiles.
   */
  private ensureOpenVfx(): Promise<void> {
    if (this.openVfxState === 'on' || this.openVfxState === 'off') {
      return Promise.resolve();
    }
    if (this.openVfxLoad) return this.openVfxLoad;
    if (!this.renderer) return Promise.resolve();
    this.openVfxState = 'loading';
    this.syncOpenVfxDataset();
    this.openVfxLoad = import('./openVfx')
      .then(({ OpenVfxLayer }) => {
        if (this.disposed || !this.renderer) return;
        const layer = new OpenVfxLayer(
          THREE, this.scene, this.camera, this.renderer, this.settings, this.isSoftwareGl,
        );
        if (layer.failed) {
          layer.dispose();
          this.openVfxState = 'off';
          return;
        }
        this.openVfx = layer;
        this.openVfxState = 'on';
        this.projectilePool.suppressedStyles.add('Fire');
        this.projectilePool.suppressedStyles.add('Water');
        layer.applySettings(this.settings);
      })
      .catch((err: unknown) => {
        // Chunk failed (offline cache miss, stale deploy): keep rigs.
        this.openVfxState = 'off';
        console.warn('[Spriteling Arena] OpenVFX chunk failed, keeping original VFX:', err);
      })
      .finally(() => {
        this.openVfxLoad = null;
        this.syncOpenVfxDataset();
      });
    return this.openVfxLoad;
  }

  private syncOpenVfxDataset(): void {
    const canvas = this.renderer?.domElement;
    if (!canvas) return;
    canvas.dataset.openVfx = this.openVfx && !this.openVfx.failed
      ? 'on'
      : this.openVfxState === 'loading' ? 'loading' : 'off';
    canvas.dataset.openVfxPlays = String(this.openVfx?.playCount ?? 0);
  }

  /** Dev probe: play one OpenVFX effect in front of the player, frozen. */
  public probeOpenVfx(kind: OpenVfxKind, seconds: number): void {
    const run = (): void => {
      const player = this.engine.getPrimaryPlayer();
      const x = player ? player.x : 0;
      const z = player ? player.z : 0;
      this.openVfx?.probePlay(kind, x, z);
      this.syncOpenVfxDataset();
      this.advanceVfxForProbe(seconds, true);
      this.syncNow();
    };
    // v33: layer is lazy now; wait for its chunk before playing the probe.
    if (this.openVfx) run();
    else void this.ensureOpenVfx().then(run);
  }

  private triggerImpactLight(x: number, z: number, colorHex: number, intensity: number): void {
    if (!this.impactLight) return;
    this.impactLight.position.set(x, 2.6, z);
    this.impactLight.color.setHex(colorHex);
    const qualityScale =
      this.settings.graphicsQuality === 'low'
        ? 0.5
        : this.settings.graphicsQuality === 'medium'
          ? 0.78
          : 1;
    this.impactLightIntensity = Math.max(
      this.impactLightIntensity,
      intensity * qualityScale,
    );
    this.impactLight.intensity = this.impactLightIntensity;
  }

  private emitFloatingNumber(
    x: number,
    y: number,
    z: number,
    amount: number,
    isCrit: boolean,
    isPlayerHurt: boolean,
    isHeal: boolean,
  ): void {
    if (!this.settings.damageNumbers) return;
    const width = this.mountEl.clientWidth || window.innerWidth;
    const height = this.mountEl.clientHeight || window.innerHeight;
    _projVec.set(x, y, z).project(this.camera);
    if (_projVec.z < -1 || _projVec.z > 1) return;

    const screenX = (_projVec.x * 0.5 + 0.5) * width + (Math.random() - 0.5) * 18;
    const screenY = (-_projVec.y * 0.5 + 0.5) * height;

    this.callbacks.onFloatingDamage({
      id: this.floatSeq++,
      screenX,
      screenY,
      amount: Math.round(amount),
      isCrit,
      isPlayerHurt,
      isHeal,
    });
  }

  private syncUnitRigs(dt = 0.016): void {
    if (this.probeLineup) {
      this.unitRigs.forEach((rig) => { rig.root.visible = false; });
      this.probeLineup.forEach(({ rig, unit, special }) => {
        updatePlushCombatRig(rig, unit, 2.35, 0.6, dt, special);
      });
      return;
    }
    const units = this.engine.getUnits();
    const activeIds = new Set<string>();
    const time = this.engine.getSimTime();
    const phase = this.engine.getPhase();

    // Specials run on simulation time in battle (2x/3x stay in sync) and
    // on real time in reward/victory phases so celebrations still play.
    const simDelta = this.prevSimTime === null
      ? dt
      : Math.min(0.1, Math.max(0, time - this.prevSimTime));
    this.prevSimTime = time;
    const inBattle = phase === GamePhase.BATTLE || phase === GamePhase.BOSS_BATTLE;
    const specialFrames = this.motionDirector.update(
      units,
      phase,
      inBattle ? simDelta : dt,
    );
    this.spawnSpecialCues(units, specialFrames);
    const specialActiveIds = new Set<string>();
    specialFrames.forEach((frame, id) => {
      if (!frame.cancelFrom) specialActiveIds.add(id);
    });
    const fightFrames = this.fightDirector.update(
      units,
      phase,
      inBattle ? simDelta : dt,
      specialActiveIds,
    );

    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      activeIds.add(unit.id);

      let rig = this.unitRigs.get(unit.id);
      if (!rig) {
        rig =
          unit.team === Team.PLAYER
            ? buildModularPlushRig(
                this.activeSpritelingId,
                this.activeCustomization,
                this.plushTextures,
                this.textures.contactShadow,
              )
            : buildPlushShadowlingRig(
                this.plushTextures,
                this.textures.contactShadow,
                unit.isBossScaled,
                unit.archetype,
              );
        this.unitRigs.set(unit.id, rig);
        this.scene.add(rig.root);
      }

      if (phase === GamePhase.CHARACTER_SELECT && unit.team === Team.PLAYER) {
        rig.root.position.set(0, 0, 0);
        rig.root.visible = true;
        const frozen = this.previewTimeOverride !== null;
        animatePlushShowcase(
          rig,
          this.previewAnimation,
          frozen ? (this.previewTimeOverride as number) : time,
          frozen ? 0 : dt,
          this.previewRotationY,
        );
        if (!frozen) this.updateStudioMotionCues(dt);
      } else {
        updatePlushCombatRig(
          rig,
          unit,
          time,
          this.engine.config.deathTransitionDuration,
          dt,
          specialFrames.get(unit.id) ?? null,
          fightFrames.get(unit.id) ?? null,
        );
      }
    }

    for (const [id, rig] of this.unitRigs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.unitRigs.delete(id);
      }
    }
  }


  /** Dust/star cues for battle specials, at most 6 sprites per special. */
  private spawnSpecialCues(
    units: readonly { id: string; x: number; z: number; isBoss: boolean }[],
    frames: Map<string, SpecialFrame>,
  ): void {
    if (!this.particlePool) return;
    const byId = new Map(units.map((u) => [u.id, u]));
    frames.forEach((frame, unitId) => {
      const unit = byId.get(unitId);
      if (!unit || frame.cancelFrom) return;
      const scale = unit.isBoss ? 2.18 : 1;
      const prev = this.prevSpecialProgress.get(unitId) ?? 0;
      if (frame.started) {
        if (frame.kind === 'roll' || frame.kind === 'dashslide') {
          this.spawnParticles(unit.x, 0.22, unit.z, 6, 0xd8c9a8, 2.2, 0.8, 3.5);
        } else if (frame.kind === 'dizzy') {
          this.spawnParticles(unit.x, 1.95 * scale, unit.z, 6, 0xffd23e, 1.6, 0.75, -1.2);
        } else if (frame.kind === 'stomp') {
          this.spawnParticles(unit.x, 0.2, unit.z, 8, 0x9a7b4f, 2.6, 0.85, 3.2);
        } else if (frame.kind === 'roar') {
          this.spawnParticles(unit.x, 2.6 * scale, unit.z, 8, 0xffc84a, 3.0, 0.9, 1.2);
        } else if (frame.kind === 'cheer' || frame.kind === 'spin') {
          const col = frame.variant === EnemyArchetype.RANGED
            ? 0x7be0ff
            : frame.variant === EnemyArchetype.ELITE
              ? 0xffc857
              : new THREE.Color(
                  getCharacterById(this.activeSpritelingId).elementColorHex,
                ).getHex();
          this.spawnParticles(unit.x, 1.5 * scale, unit.z, 6, col, 2.6, 0.8, 2.0);
        }
      }
      // Landing dust when a flip/roll completes its rotation.
      if (frame.kind === 'stomp' && prev < 0.66 && frame.progress >= 0.66) {
        this.spawnParticles(unit.x, 0.18, unit.z, 8, 0xd8c9a8, 3.0, 0.8, 3.5);
      }
      if (
        (frame.kind === 'backflip' || frame.kind === 'roll') &&
        prev < 0.88 &&
        frame.progress >= 0.88
      ) {
        this.spawnParticles(unit.x, 0.18, unit.z, 5, 0xd8c9a8, 2.0, 0.75, 3.5);
      }
      this.prevSpecialProgress.set(unitId, frame.progress);
    });
    for (const id of [...this.prevSpecialProgress.keys()]) {
      if (!frames.has(id)) this.prevSpecialProgress.delete(id);
    }
  }

  /** Matching dust/star cues for the studio preview cycles. */
  private updateStudioMotionCues(dt: number): void {
    if (!this.particlePool) return;
    this.studioAnimElapsed += dt;
    const anim = this.previewAnimation;
    const cycles: Partial<Record<PlushAnimationState, number>> = {
      roll: 2.3, spin: 1.05, backflip: 1.35, dashslide: 1.7,
      dizzy: 2.0, cheer: 1.45,
    };
    const cycle = cycles[anim];
    if (!cycle) return;
    const ct = this.studioAnimElapsed % cycle;
    const lap = Math.floor(this.studioAnimElapsed / cycle);
    const fire = (at: number, fn: () => void): void => {
      const key = `${anim}:${lap}:${at}`;
      if (ct >= at && !this.studioCuesFired.has(key)) {
        this.studioCuesFired.add(key);
        fn();
      }
    };
    const fwdX = Math.sin(this.previewRotationY);
    const fwdZ = Math.cos(this.previewRotationY);
    if (anim === 'roll') {
      fire(0.08, () => this.spawnParticles(0, 0.2, 0, 5, 0xd8c9a8, 2.0, 0.75, 3.5));
      fire(0.72, () => this.spawnParticles(fwdX * 1.55, 0.18, fwdZ * 1.55, 5, 0xd8c9a8, 2.0, 0.75, 3.5));
      fire(1.72, () => this.spawnParticles(0, 0.18, 0, 5, 0xd8c9a8, 2.0, 0.75, 3.5));
    } else if (anim === 'dashslide') {
      fire(0.03, () => this.spawnParticles(0, 0.2, 0, 6, 0xd8c9a8, 2.4, 0.8, 3.5));
    } else if (anim === 'dizzy') {
      fire(0.05, () => this.spawnParticles(0, 2.0, 0, 6, 0xffd23e, 1.6, 0.75, -1.2));
    } else if (anim === 'cheer' || anim === 'spin') {
      const col = new THREE.Color(
        getCharacterById(this.activeSpritelingId).elementColorHex,
      ).getHex();
      fire(0.05, () => this.spawnParticles(0, 1.6, 0, 6, col, 2.6, 0.8, 2.0));
    } else if (anim === 'backflip') {
      fire(0.68, () => this.spawnParticles(0, 0.18, 0, 5, 0xd8c9a8, 2.0, 0.75, 3.5));
    }
    if (this.studioCuesFired.size > 64) this.studioCuesFired.clear();
  }

  private updateCamera(dt: number, time: number): void {
    const width = Math.max(1, this.mountEl.clientWidth || window.innerWidth);
    const height = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    const phase = this.engine.getPhase();

    // Decay dynamic push-pull zoom rig back to neutral framing
    if (this.cameraZoomHoldTimer > 0) {
      this.cameraZoomHoldTimer = Math.max(0, this.cameraZoomHoldTimer - dt);
    } else {
      this.cameraZoomTarget = THREE.MathUtils.damp(this.cameraZoomTarget, 0, 5.5, dt);
      this.cameraFocusWeight = THREE.MathUtils.damp(this.cameraFocusWeight, 0, 4.8, dt);
    }
    this.cameraZoomOffset = THREE.MathUtils.damp(
      this.cameraZoomOffset,
      this.cameraZoomTarget,
      this.cameraZoomTarget < this.cameraZoomOffset ? 13.5 : 8.5,
      dt,
    );
    this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, 0, 9.5, dt);

    const targetFrustum = this.getFrustumSize(width, height);
    const currentFrustum = this.camera.top - this.camera.bottom;
    if (Math.abs(targetFrustum - currentFrustum) > 0.015) {
      const next = THREE.MathUtils.damp(currentFrustum, targetFrustum, 10.5, dt);
      const aspect = width / height;
      this.camera.left = (-next * aspect) / 2;
      this.camera.right = (next * aspect) / 2;
      this.camera.top = next / 2;
      this.camera.bottom = -next / 2;
      this.camera.updateProjectionMatrix();
    }

    if (this.probeLineup) {
      _desiredCamPos.set(14, 14, 14);
      _desiredLook.set(0, 1.05, 0);
    } else if (phase === GamePhase.MAIN_MENU) {
      const orbitAngle = Math.sin(time * 0.22) * 0.3 + Math.PI * 0.25;
      // Phone menu (v22): the ring/HP stack sits above screen centre, more
      // so on short webviews, so lift the plush into the ring instead of
      // letting the HP bar cover its face. Menu camera only; desktop and
      // gameplay framing unchanged.
      const lift =
        (width <= 600
          ? THREE.MathUtils.clamp(1.05 - (height - 640) * (0.7 / 204), 0.3, 1.05)
          : 0) + (this.settingsOpen ? (height <= 700 ? 2.35 : 0.85) : 0);
      _desiredCamPos.set(Math.sin(orbitAngle) * 14, 8.6 - lift, Math.cos(orbitAngle) * 14);
      _desiredLook.set(0, 0.95 - lift, -0.2);
    } else if (phase === GamePhase.CHARACTER_SELECT) {
      if (this.previewMode === 'ingame') {
        _desiredCamPos.set(14.5, 14.5, 14.5);
        _desiredLook.set(1.2, 0.7, 0);
      } else {
        const desktopOffset = width >= 960 ? 1.75 : 0;
        let yOffset = width >= 960 ? 0.92 : -0.78;
        // Sit/roll with the panel below (portrait): raise the preview
        // in frame (look lower) so the selonjor feet / ground contact
        // clear the animation bar + panel instead of hiding behind
        // them. Camera damping glides between framings on anim change.
        if (this.previewAnimation === 'sit' && width < 1024) yOffset -= 0.95;
        else if (this.previewAnimation === 'roll' && width < 1024) yOffset -= 0.6;
        _desiredCamPos.set(desktopOffset + 2.6, yOffset + (width >= 960 ? 2.8 : 2.1), 12.2);
        _desiredLook.set(desktopOffset, yOffset, 0);
      }
      if (!this.isDragging) {
        this.previewRotationY += this.dragVelocity;
        this.dragVelocity *= Math.exp(-6 * dt);
      }
    } else {
      const player = this.engine.getPrimaryPlayer();
      const aliveEnemies = this.engine
        .getUnits()
        .filter((u) => u.team === Team.ENEMY && u.state !== UnitState.DEAD && u.state !== UnitState.DYING);

      let targetX = player ? player.x * 0.42 : 0;
      let targetZ = player ? player.z * 0.42 : 0;
      if (player && aliveEnemies.length > 0) {
        let ex = 0;
        let ez = 0;
        for (let i = 0; i < aliveEnemies.length; i++) {
          ex += aliveEnemies[i].x;
          ez += aliveEnemies[i].z;
        }
        ex /= aliveEnemies.length;
        ez /= aliveEnemies.length;
        targetX = (player.x * 0.55 + ex * 0.45) * 0.36;
        targetZ = (player.z * 0.55 + ez * 0.45) * 0.36;
      }

      // Blend smoothly toward skill focus target during windup/detonation!
      targetX = THREE.MathUtils.lerp(targetX, this.cameraFocusX, this.cameraFocusWeight);
      targetZ = THREE.MathUtils.lerp(targetZ, this.cameraFocusZ, this.cameraFocusWeight);

      const settingsLift = this.settingsOpen ? 0.75 : 0;
      _desiredLook.set(targetX, 0.75 - settingsLift, targetZ - 0.3);
      _desiredCamPos.set(targetX + 15.0, 15.8 - settingsLift, targetZ + 16.0);
    }

    const dampSpeed = phase === GamePhase.CHARACTER_SELECT ? 10.5 : 8.2;
    const alpha = 1 - Math.exp(-dampSpeed * dt);
    this.camera.position.lerp(_desiredCamPos, alpha);
    _camTarget.lerp(_desiredLook, alpha);

    const shakeFactor =
      this.settings.cameraShake === 'off'
        ? 0
        : this.settings.cameraShake === 'reduced'
          ? 0.35
          : 1;
    let shakeX = 0;
    let shakeY = 0;
    if (shakeFactor === 0) {
      this.trauma = 0;
      this.cameraRoll = 0;
    } else if (this.trauma > 0.001) {
      const mag = this.trauma * this.trauma * 0.62 * shakeFactor;
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag;
      this.trauma = Math.max(0, this.trauma - dt * 2.25);
    }

    this.camera.lookAt(_camTarget.x + shakeX, _camTarget.y + shakeY, _camTarget.z);
    if (Math.abs(this.cameraRoll * shakeFactor) > 0.0005) {
      this.camera.rotateZ(this.cameraRoll * shakeFactor);
    }
    this.keyLight.target.position.set(_camTarget.x, 0, _camTarget.z);
    this.keyLight.target.updateMatrixWorld();
  }

  /** Glacius mist breath: small cyan puff beside the head, visible from
   *  behind (white-on-pale-arena would vanish). Visual only. */
  private updateGlaciusBreath(dt: number): void {
    if (this.activeSpritelingId !== 'glacius' || !this.particlePool) return;
    const phase = this.engine.getPhase();
    if (phase !== GamePhase.BATTLE && phase !== GamePhase.BOSS_BATTLE) return;
    this.glaciusBreathTimer += dt;
    if (this.glaciusBreathTimer < 0.9) return;
    this.glaciusBreathTimer = 0;
    const player = this.engine.getPrimaryPlayer();
    if (!player || player.state === UnitState.DEAD || player.state === UnitState.DYING) return;
    const fwdX = Math.sin(player.rotationY);
    const fwdZ = Math.cos(player.rotationY);
    const rightX = Math.cos(player.rotationY);
    const rightZ = -Math.sin(player.rotationY);
    this.spawnParticles(
      player.x + fwdX * 0.55 + rightX * 0.48,
      1.05,
      player.z + fwdZ * 0.55 + rightZ * 0.48,
      5,
      0x63c7e8,
      0.7,
      1.35,
      -0.6,
    );
  }

  private updateCustomEffectParticles(dt: number): void {
    const fx = this.activeCustomization.effect;
    if (fx !== 'floating_particles' && fx !== 'walking_trail' && fx !== 'victory_confetti') return;

    this.effectParticleTimer += dt;
    if (this.effectParticleTimer < 0.28) return;
    this.effectParticleTimer = 0;

    const player = this.engine.getPrimaryPlayer();
    if (!player || player.state === UnitState.DEAD) return;
    if (fx === 'walking_trail' && player.state !== UnitState.MOVING && this.engine.getPhase() !== GamePhase.CHARACTER_SELECT) {
      return;
    }

    const profile = getCharacterById(this.activeSpritelingId);
    const col =
      fx === 'victory_confetti'
        ? [0x66db6e, 0xffd15c, 0xff8ab8, 0x66b8ff][Math.floor(Math.random() * 4)]
        : new THREE.Color(profile.elementColorHex).getHex();

    const angle = Math.random() * Math.PI * 2;
    const rad = fx === 'walking_trail' ? 0.55 + Math.random() * 0.4 : 1.02 + Math.random() * 0.35;
    this.spawnParticles(
      player.x + Math.cos(angle) * rad,
      fx === 'walking_trail' ? 0.22 : 0.95 + Math.random() * 0.45,
      player.z + Math.sin(angle) * rad,
      fx === 'victory_confetti' ? 3 : 2,
      col,
      fx === 'walking_trail' ? 1.0 : 1.5,
      0.52,
      fx === 'victory_confetti' ? 2.4 : -0.5,
    );
  }

  private pushHudSnapshot(force = false): void {
    const snap = this.engine.getHudSnapshot(this.arenaError);
    const bossHp = snap.boss?.hp ?? -1;
    const bossPhase = snap.boss?.phaseNumber ?? -1;
    const eqCount = Object.keys(snap.equipped).length;
    const invCount = snap.inventory.length;
    const skillBanner = snap.skillBannerName ?? '';
    const changed =
      force ||
      snap.phase !== this.lastPhase ||
      snap.playerHp !== this.lastPlayerHp ||
      snap.gold !== this.lastGold ||
      snap.waveNumber !== this.lastWave ||
      snap.enemiesRemaining !== this.lastEnemyCount ||
      snap.activeEnemyHp !== this.lastEnemyHp ||
      snap.activeEnemyName !== this.lastEnemyName ||
      snap.combatStatus !== this.lastCombatStatus ||
      snap.level !== this.lastLevel ||
      snap.xp !== this.lastXp ||
      bossHp !== this.lastBossHp ||
      bossPhase !== this.lastBossPhase ||
      snap.lastGoldGainSeq !== this.lastGoldSeq ||
      eqCount !== this.lastEqCount ||
      invCount !== this.lastInvCount ||
      snap.skillCooldownRemaining !== this.lastSkillCd ||
      snap.skillReady !== this.lastSkillReady ||
      skillBanner !== this.lastSkillBanner ||
      snap.skillAutoCast !== this.lastSkillAuto;

    if (changed) {
      this.lastPhase = snap.phase;
      this.lastPlayerHp = snap.playerHp;
      this.lastGold = snap.gold;
      this.lastWave = snap.waveNumber;
      this.lastEnemyCount = snap.enemiesRemaining;
      this.lastEnemyHp = snap.activeEnemyHp;
      this.lastEnemyName = snap.activeEnemyName;
      this.lastCombatStatus = snap.combatStatus;
      this.lastLevel = snap.level;
      this.lastXp = snap.xp;
      this.lastBossHp = bossHp;
      this.lastBossPhase = bossPhase;
      this.lastGoldSeq = snap.lastGoldGainSeq;
      this.lastEqCount = eqCount;
      this.lastInvCount = invCount;
      this.lastSkillCd = snap.skillCooldownRemaining;
      this.lastSkillReady = snap.skillReady;
      this.lastSkillBanner = skillBanner;
      this.lastSkillAuto = snap.skillAutoCast;
      this.callbacks.onHudUpdate(snap);
    }
  }

  /** Dev probe: advance VFX/particles deterministically, then hold the frame. */
  public advanceVfxForProbe(seconds: number, freeze = true): void {
    const steps = Math.max(0, Math.round(seconds * 60));
    for (let i = 0; i < steps; i++) {
      this.skillVfx?.update(1 / 60);
      this.basicAttackFx?.update(1 / 60);
      this.particlePool?.update(1 / 60);
      this.openVfx?.update(1 / 60);
    }
    this.syncOpenVfxDataset();
    if (freeze) this.probeFrozen = true;
    this.syncNow();
  }

  public syncNow(): void {
    this.syncUnitRigs();
    this.projectilePool.sync(this.engine.getProjectiles(), this.engine.getSimTime());
    this.pushHudSnapshot(true);
  }

  private afterDraw(cb: () => void): void {
    if (!this.renderer || this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.min((now - this.lastTimestamp) / 1000, 0.05);
    this.lastTimestamp = now;

    if (!this.contextLost && this.renderer) {
      if (!this.probeFrozen) this.engine.update(rawDt);
      const time = this.engine.getSimTime();

      this.arena.update(time);
      this.syncUnitRigs(rawDt);
      this.updateCustomEffectParticles(rawDt);
      if (!this.probeFrozen) this.updateGlaciusBreath(rawDt);
      this.projectilePool.sync(this.engine.getProjectiles(), time);
      if (!this.probeFrozen) {
        this.particlePool.update(rawDt);
        this.skillVfx.update(rawDt);
        this.basicAttackFx.update(rawDt);
        // OpenVFX clock follows battle speed so flights stay synced with
        // the simulated projectiles; it freezes while the game is paused.
        const phase = this.engine.getPhase();
        this.openVfx?.setPaused(phase === GamePhase.PAUSED);
        if (phase !== GamePhase.PAUSED) {
          this.openVfx?.update(rawDt * this.settings.battleSpeed);
        }
        if (phase !== this.lastPhase
          && (phase === GamePhase.MAIN_MENU || phase === GamePhase.CHARACTER_SELECT)) {
          // Restart / back to menu: no leftover plays.
          this.openVfx?.clear();
          this.pendingVfxClearAt = 0;
        }
        // v33: battle start pulls in the OpenVFX chunk (once); the pooled
        // rigs cover the first shots until it lands.
        if ((phase === GamePhase.BATTLE || phase === GamePhase.BOSS_BATTLE)
          && this.openVfxState === 'idle') {
          void this.ensureOpenVfx();
        }
        // v33 explicit cleanup: wave change drops stale basic-attack
        // plays; victory/defeat drops basics now and everything else
        // after a short grace so a finishing pop/frost is not cut dead.
        const waveNow = this.engine.getCurrentWaveNumber();
        if (this.prevWaveForVfx >= 0 && waveNow !== this.prevWaveForVfx
          && (phase === GamePhase.BATTLE || phase === GamePhase.BOSS_BATTLE)) {
          this.openVfx?.clearBasics();
        }
        this.prevWaveForVfx = waveNow;
        if (phase !== this.prevPhaseForVfx
          && (phase === GamePhase.VICTORY || phase === GamePhase.DEFEAT)) {
          this.openVfx?.clearBasics();
          this.pendingVfxClearAt = now + 1200;
        }
        this.prevPhaseForVfx = phase;
        if (this.pendingVfxClearAt > 0 && now >= this.pendingVfxClearAt) {
          this.pendingVfxClearAt = 0;
          this.openVfx?.clear();
        }
        if (this.openVfx?.failed && this.projectilePool.suppressedStyles.size > 0) {
          // Layer died mid-run: bring the original rigs back.
          this.projectilePool.suppressedStyles.clear();
          this.syncOpenVfxDataset();
        }
      }
      this.updateCamera(rawDt, time);

      // Decay dynamic impact light & subtle dramatic sky dim for Ultimate/Boss moments
      if (this.impactLight && this.impactLightIntensity > 0.05) {
        this.impactLightIntensity = THREE.MathUtils.damp(this.impactLightIntensity, 0, 7.5, rawDt);
        this.impactLight.intensity = this.impactLightIntensity;
      } else if (this.impactLight) {
        this.impactLight.intensity = 0;
        this.impactLightIntensity = 0;
      }
      if (this.skyMoodTimer > 0) {
        this.skyMoodTimer = Math.max(0, this.skyMoodTimer - rawDt);
      }
      if (this.scene.background instanceof THREE.Color) {
        const targetBg = this.skyMoodTimer > 0 ? this.dimSkyColor : this.baseSkyColor;
        this.scene.background.lerp(targetBg, 1 - Math.exp(-8 * rawDt));
      }

      this.renderer.render(this.scene, this.camera);

      this.hudThrottleTimer += rawDt;
      if (this.hudThrottleTimer >= 0.1) {
        this.hudThrottleTimer = 0;
        this.pushHudSnapshot(false);
      } else {
        this.pushHudSnapshot(false);
      }
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.resizeObserver?.disconnect();
    this.unsubscribeEngine?.();

    this.unitRigs.forEach((rig) => {
      this.scene?.remove(rig.root);
      rig.dispose();
    });
    this.unitRigs.clear();

    this.pendingVfxClearAt = 0;
    this.openVfx?.dispose();
    this.openVfx = null;
    this.projectilePool?.dispose();
    this.particlePool?.dispose();
    this.skillVfx?.dispose();
    this.basicAttackFx?.dispose();
    this.arena?.dispose();
    this.vfxTextures?.dispose();
    this.plushTextures?.dispose();
    this.textures?.dispose();

    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
      this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.mountEl) {
        this.mountEl.removeChild(this.renderer.domElement);
      }
      this.renderer = null;
    }
  }
}
