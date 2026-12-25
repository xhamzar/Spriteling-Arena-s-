import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  type GameSettings,
} from './settings';

/**
 * Sound engine: sampled background-music loops (menu + battle, 30s
 * ElevenLabs Sound Effects tracks) plus sampled sound effects — all
 * static MP3s under assets/sfx/, no API call or key at runtime. Music
 * and effects have separate gain channels; the master mute in
 * GameSettings silences both, the SFX switch/volume only affects
 * effects, and the music slider only affects music. Track changes
 * crossfade (never two tracks at full level, never a hard cut), the
 * music ducks briefly under hurt/level-up/ultimate/victory moments and
 * sits low while the battle is paused, so effects stay on top. The old
 * synth voices remain only as an SFX fallback while a sample is still
 * loading (or if it fails), never layered on top of the sample for the
 * same event. Audio starts only after unlock() from a user gesture.
 */

export type MusicTrack = 'menu' | 'battle';

/**
 * Per-track trim before the music channel gain. Measured loudness of
 * the shipped files differs a lot (menu mean ≈ -35 dBFS, battle mean
 * ≈ -20 dBFS), so the quiet menu track is boosted and the hot battle
 * track pulled down: at the default slider both sit around -35 dBFS
 * mean, under the SFX peaks. Do not "normalize" these to 1.
 */
const MUSIC_TRACKS: Record<MusicTrack, { trim: number }> = {
  menu: { trim: 1.9 },
  battle: { trim: 0.38 },
};

/** Music channel gain at slider 1 (slider value × this). */
const MUSIC_CHANNEL_SCALE = 0.85;
/** Crossfade length for menu ↔ battle changes. */
const MUSIC_CROSSFADE_SECONDS = 1.4;
/** Fade-in when music starts from silence. */
const MUSIC_FADE_IN_SECONDS = 1.0;
/** Music level factor while the battle is paused. */
const MUSIC_PAUSED_FACTOR = 0.22;
/** Music level factor during a duck (hurt/level-up/ultimate/...). */
const MUSIC_DUCK_FACTOR = 0.42;

export type SfxName =
  | 'ui_click'
  | 'coin'
  | 'level_up'
  | 'hurt'
  | 'victory'
  | 'defeat'
  | 'boss_roar'
  | 'basic_fire'
  | 'basic_water'
  | 'basic_earth'
  | 'basic_lightning'
  | 'basic_wind'
  | 'basic_ice'
  | 'basic_nature'
  | 'basic_shadow'
  | 'ult_fire'
  | 'ult_water'
  | 'ult_earth'
  | 'ult_lightning'
  | 'ult_wind'
  | 'ult_ice'
  | 'ult_nature'
  | 'ult_shadow';

const SFX_NAMES: SfxName[] = [
  'ui_click', 'coin', 'level_up', 'hurt', 'victory', 'defeat', 'boss_roar',
  'basic_fire', 'basic_water', 'basic_earth', 'basic_lightning',
  'basic_wind', 'basic_ice', 'basic_nature', 'basic_shadow',
  'ult_fire', 'ult_water', 'ult_earth', 'ult_lightning',
  'ult_wind', 'ult_ice', 'ult_nature', 'ult_shadow',
];

const ELEMENT_SUFFIXES = new Set([
  'fire', 'water', 'earth', 'lightning', 'wind', 'ice', 'nature', 'shadow',
]);

function elementSuffix(element: string | undefined): string {
  const suffix = (element ?? '').toLowerCase();
  return ELEMENT_SUFFIXES.has(suffix) ? suffix : 'fire';
}

interface SampleOptions {
  /** Per-sound level before the SFX channel gain (samples are quiet). */
  volume: number;
  /** Minimum gap between starts in the same throttle group. */
  throttleMs?: number;
  /** Max simultaneous voices in the group. */
  maxVoices?: number;
  /** Throttle/voice group; defaults to the sample name. */
  group?: string;
  playbackRate?: number;
}

interface PlayingMusic {
  track: MusicTrack;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  /** Pause/duck factor between the track gains and the music channel. */
  private musicDuckGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private settings: GameSettings;
  /** Track the game wants for the current screen. */
  private desiredMusicTrack: MusicTrack = 'menu';
  /** Track actually sounding (may be the other one while loading). */
  private currentMusic: PlayingMusic | null = null;
  /** Outgoing sources still fading out after a crossfade/stop. */
  private fadingMusic = new Set<PlayingMusic>();
  private musicData = new Map<MusicTrack, Promise<ArrayBuffer | null>>();
  private musicBuffers = new Map<MusicTrack, AudioBuffer>();
  private musicLoads = new Map<MusicTrack, Promise<void>>();
  private musicPaused = false;
  private musicDuckUntil = 0;
  private musicDuckTimer: ReturnType<typeof setTimeout> | null = null;
  private musicPrefetchTimer: ReturnType<typeof setTimeout> | number | null = null;
  private sfxData = new Map<SfxName, Promise<ArrayBuffer | null>>();
  private sfxBuffers = new Map<SfxName, AudioBuffer>();
  private sfxDecodeStarted = false;
  private lastSampleAt = new Map<string, number>();
  private activeVoices = new Map<string, number>();
  /** Basic attacks pause briefly so hurt/level-up/ult moments stay clear. */
  private basicDuckUntil = 0;

  private duckBasics(ms = 280): void {
    this.basicDuckUntil = Math.max(this.basicDuckUntil, performance.now() + ms);
  }

  constructor(settings: GameSettings = DEFAULT_SETTINGS) {
    this.settings = sanitizeSettings(settings);
    // Warm the sample bytes early (browser only) so the first click can
    // already use the real sound once unlock() decodes them. The menu
    // track is fetched up front too (it is the first music heard); the
    // battle track stays lazy until the studio/battle or an idle
    // prefetch after unlock, so first load is not heavier than needed.
    if (typeof document !== 'undefined') {
      this.fetchSfxData();
      this.fetchMusicData('menu');
    }
  }

  private fetchMusicData(track: MusicTrack): Promise<ArrayBuffer | null> {
    const existing = this.musicData.get(track);
    if (existing) return existing;
    if (typeof document === 'undefined' || typeof fetch !== 'function') {
      return Promise.resolve(null);
    }
    const request = fetch(`assets/sfx/music_${track}.mp3`)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
    this.musicData.set(track, request);
    return request;
  }

  /**
   * Fetch + decode a music track in the background. Safe to call
   * repeatedly; resolves when the track is ready (or has failed, in
   * which case a later call retries). Never throws.
   */
  public preloadMusic(track: MusicTrack): Promise<void> {
    if (this.musicBuffers.has(track)) return Promise.resolve();
    const existing = this.musicLoads.get(track);
    if (existing) return existing;
    const job = (async () => {
      const data = await this.fetchMusicData(track);
      if (!data || !this.ctx || typeof this.ctx.decodeAudioData !== 'function') {
        // No context yet (pre-unlock) or fetch failed: allow a retry
        // once unlock() creates the context.
        this.musicLoads.delete(track);
        if (!data) this.musicData.delete(track);
        return;
      }
      try {
        const buffer = await this.ctx.decodeAudioData(data.slice(0));
        this.musicBuffers.set(track, buffer);
      } catch {
        // Corrupt/unsupported track: stay silent, allow a later retry.
        this.musicData.delete(track);
      }
      this.musicLoads.delete(track);
      this.maybeStartMusic();
    })();
    this.musicLoads.set(track, job);
    return job;
  }

  /** Fetch + decode the battle track ahead of time (studio/idle). */
  public prefetchBattleMusic(): void {
    void this.preloadMusic('battle');
  }

  private scheduleBattlePrefetch(): void {
    if (this.musicPrefetchTimer !== null || this.musicBuffers.has('battle')) return;
    const run = () => {
      this.musicPrefetchTimer = null;
      this.prefetchBattleMusic();
    };
    const idle = typeof window !== 'undefined'
      ? (window as unknown as {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        }).requestIdleCallback
      : undefined;
    // Idle prefetch a few seconds after unlock: the menu is already
    // playing by then, and Quick Battle transitions stay instant.
    this.musicPrefetchTimer = idle
      ? idle(run, { timeout: 4000 })
      : setTimeout(run, 3000);
  }

  private fetchSfxData(): void {
    if (typeof fetch !== 'function') return;
    for (const name of SFX_NAMES) {
      if (this.sfxData.has(name)) continue;
      const request = fetch(`assets/sfx/${name}.mp3`)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
      this.sfxData.set(name, request);
    }
  }

  /** Fetch + decode every sample. Safe to call repeatedly. */
  public preloadSfx(): Promise<void> {
    this.fetchSfxData();
    if (!this.ctx || typeof this.ctx.decodeAudioData !== 'function') {
      return Promise.resolve();
    }
    const ctx = this.ctx;
    const jobs = SFX_NAMES.filter((name) => !this.sfxBuffers.has(name)).map(
      async (name) => {
        const data = await this.sfxData.get(name);
        if (!data) return;
        try {
          const buffer = await ctx.decodeAudioData(data.slice(0));
          this.sfxBuffers.set(name, buffer);
        } catch {
          // Corrupt/unsupported sample: synth fallback covers the event.
        }
      },
    );
    return Promise.all(jobs).then(() => undefined);
  }

  /** How many samples are decoded and ready (probe/diagnostics). */
  public loadedSfxCount(): number {
    return this.sfxBuffers.size;
  }

  /** Current SFX channel gain after mute/switch/volume (probe). */
  public sfxChannelGain(): number {
    return this.sfxGain?.gain.value ?? 0;
  }

  /** Current music channel gain after mute/slider (probe). */
  public musicChannelGain(): number {
    return this.musicGain?.gain.value ?? 0;
  }

  /** Current pause/duck factor applied to the music (probe). */
  public musicDuckFactor(): number {
    return this.musicDuckGain?.gain.value ?? 1;
  }

  /** Track the game wants for the current screen (probe). */
  public desiredMusic(): MusicTrack {
    return this.desiredMusicTrack;
  }

  /** Track actually sounding right now, if any (probe). */
  public currentMusicTrack(): MusicTrack | null {
    return this.currentMusic?.track ?? null;
  }

  /** Whether a music track is decoded and ready (probe). */
  public musicLoaded(track: MusicTrack): boolean {
    return this.musicBuffers.has(track);
  }

  public unlock(): void {
    if (this.ctx) {
      if (!this.sfxDecodeStarted) {
        this.sfxDecodeStarted = true;
        void this.preloadSfx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => this.startMusic()).catch(() => {});
      } else {
        this.startMusic();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicDuckGain = this.ctx.createGain();
        this.musicDuckGain.gain.setValueAtTime(
          this.musicPaused ? MUSIC_PAUSED_FACTOR : 1,
          this.ctx.currentTime,
        );
        this.musicDuckGain.connect(this.musicGain);
        this.musicGain.connect(this.ctx.destination);
        this.sfxGain.connect(this.ctx.destination);
        this.applyChannelGains(true);
        this.sfxDecodeStarted = true;
        void this.preloadSfx();
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().then(() => this.startMusic()).catch(() => {});
        } else {
          this.startMusic();
        }
      }
    } catch {
      this.ctx = null;
      this.musicGain = null;
      this.musicDuckGain = null;
      this.sfxGain = null;
    }
  }

  public setSettings(settings: GameSettings): void {
    this.settings = sanitizeSettings(settings);
    this.applyChannelGains();
    if (this.isMusicAudible()) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  public getSettings(): GameSettings {
    return { ...this.settings };
  }

  public setMuted(muted: boolean): void {
    this.setSettings({ ...this.settings, muted });
  }

  public isMuted(): boolean {
    return this.settings.muted;
  }

  /**
   * Point the music at a screen's track: menu/studio/end screens use
   * 'menu', battle and its between-wave modals use 'battle'. Safe to
   * call before unlock() (playback waits for the first gesture) and
   * repeatedly with the same track (no restart). While the wanted
   * track is still loading, whatever is playing keeps playing and
   * crossfades over when it is ready — never a silent gap, never two
   * tracks at full level.
   */
  public setMusicTrack(track: MusicTrack): void {
    if (this.desiredMusicTrack === track && this.currentMusic?.track === track) {
      return;
    }
    this.desiredMusicTrack = track;
    void this.preloadMusic(track);
    this.maybeStartMusic();
  }

  /**
   * Battle paused (pause modal, settings, inventory): the music keeps
   * its place but drops to a low bed until play resumes.
   */
  public setMusicPaused(paused: boolean): void {
    if (this.musicPaused === paused) return;
    this.musicPaused = paused;
    this.applyDuckGain(paused ? 0.1 : 0.15);
  }

  public isMusicPaused(): boolean {
    return this.musicPaused;
  }

  /** Briefly dip the music under an important effect. */
  private duckMusic(ms: number): void {
    this.musicDuckUntil = Math.max(this.musicDuckUntil, performance.now() + ms);
    this.applyDuckGain(0.025);
    if (this.musicDuckTimer !== null) clearTimeout(this.musicDuckTimer);
    this.musicDuckTimer = setTimeout(() => {
      this.musicDuckTimer = null;
      this.applyDuckGain(0.18);
    }, ms + 30);
  }

  private applyDuckGain(timeConstant: number): void {
    if (!this.ctx || !this.musicDuckGain) return;
    const ducking = performance.now() < this.musicDuckUntil;
    const target = this.musicPaused
      ? MUSIC_PAUSED_FACTOR
      : ducking
        ? MUSIC_DUCK_FACTOR
        : 1;
    this.musicDuckGain.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
  }

  private isMusicAudible(): boolean {
    return !this.settings.muted && this.settings.musicVolume > 0;
  }

  private applyChannelGains(immediate = false): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const musicLevel = this.settings.muted
      ? 0
      : this.settings.musicVolume * MUSIC_CHANNEL_SCALE;
    const sfxLevel =
      this.settings.muted || !this.settings.sfxEnabled ? 0 : this.settings.sfxVolume;
    if (immediate) {
      this.musicGain.gain.setValueAtTime(musicLevel, now);
      this.sfxGain.gain.setValueAtTime(sfxLevel, now);
    } else {
      this.musicGain.gain.setTargetAtTime(musicLevel, now, 0.03);
      this.sfxGain.gain.setTargetAtTime(sfxLevel, now, 0.015);
    }
  }

  private startMusic(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    void this.preloadMusic(this.desiredMusicTrack);
    // The menu track doubles as the interim bed while the battle
    // track loads, so decode it too when battle is wanted first.
    if (this.desiredMusicTrack === 'battle') void this.preloadMusic('menu');
    this.scheduleBattlePrefetch();
    this.maybeStartMusic();
  }

  /**
   * Start/crossfade to the desired track if it is ready. If it is
   * still loading and nothing is playing yet, start the other track
   * as an interim bed instead of leaving silence.
   */
  private maybeStartMusic(): void {
    if (!this.ctx || !this.musicDuckGain || !this.isMusicAudible()) return;
    if (this.ctx.state !== 'running') return;
    if (this.currentMusic?.track === this.desiredMusicTrack) return;
    if (this.musicBuffers.has(this.desiredMusicTrack)) {
      this.playMusicTrack(this.desiredMusicTrack);
      return;
    }
    const other: MusicTrack = this.desiredMusicTrack === 'menu' ? 'battle' : 'menu';
    if (!this.currentMusic && this.musicBuffers.has(other)) {
      this.playMusicTrack(other);
    }
  }

  private playMusicTrack(track: MusicTrack): void {
    if (!this.ctx || !this.musicDuckGain) return;
    const buffer = this.musicBuffers.get(track);
    if (!buffer) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = this.ctx.createGain();
    const fade = this.currentMusic ? MUSIC_CROSSFADE_SECONDS : MUSIC_FADE_IN_SECONDS;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(MUSIC_TRACKS[track].trim, now + fade);
    source.connect(gain);
    gain.connect(this.musicDuckGain);
    source.start(now);

    const outgoing = this.currentMusic;
    this.currentMusic = { track, source, gain };
    if (outgoing) this.fadeOutMusic(outgoing, MUSIC_CROSSFADE_SECONDS);
  }

  private fadeOutMusic(playing: PlayingMusic, seconds: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.fadingMusic.add(playing);
    try {
      playing.gain.gain.cancelScheduledValues(now);
      playing.gain.gain.setValueAtTime(playing.gain.gain.value, now);
      playing.gain.gain.setTargetAtTime(0, now, Math.max(0.03, seconds / 4));
      playing.source.stop(now + seconds + 0.1);
    } catch {
      // Already stopped; nothing to fade.
    }
    playing.source.onended = () => {
      this.fadingMusic.delete(playing);
      try {
        playing.source.disconnect();
        playing.gain.disconnect();
      } catch {
        // Already disconnected.
      }
    };
  }

  private stopMusic(): void {
    const current = this.currentMusic;
    this.currentMusic = null;
    if (current) this.fadeOutMusic(current, 0.35);
  }

  private getReadyContext(): AudioContext | null {
    if (
      this.settings.muted ||
      !this.settings.sfxEnabled ||
      this.settings.sfxVolume <= 0 ||
      !this.ctx ||
      !this.sfxGain ||
      this.ctx.state !== 'running'
    ) {
      return null;
    }
    return this.ctx;
  }

  private jitter(base: number, amount = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * amount);
  }

  /**
   * Play a decoded sample through the SFX channel. Returns false when the
   * sample is not ready yet (caller falls back to synth) or when the
   * throttle/voice cap drops it (caller stays silent — no synth either,
   * so busy moments never stack sounds). Distinguish via `dropped`.
   */
  private playSample(
    name: SfxName,
    options: SampleOptions,
  ): 'played' | 'dropped' | 'unavailable' {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxGain) return 'unavailable';
    const buffer = this.sfxBuffers.get(name);
    if (!buffer) {
      void this.preloadSfx();
      return 'unavailable';
    }
    const group = options.group ?? name;
    const nowMs = performance.now();
    const throttleMs = options.throttleMs ?? 0;
    if (throttleMs > 0 && nowMs - (this.lastSampleAt.get(group) ?? -Infinity) < throttleMs) {
      return 'dropped';
    }
    const voices = this.activeVoices.get(group) ?? 0;
    if (voices >= (options.maxVoices ?? 2)) return 'dropped';

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = options.playbackRate ?? 1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(options.volume, ctx.currentTime);
    source.connect(gain);
    gain.connect(this.sfxGain);
    this.lastSampleAt.set(group, nowMs);
    this.activeVoices.set(group, voices + 1);
    source.onended = () => {
      this.activeVoices.set(group, Math.max(0, (this.activeVoices.get(group) ?? 1) - 1));
    };
    source.start(ctx.currentTime);
    return 'played';
  }

  public playUiClick(): void {
    if (this.playSample('ui_click', { volume: 0.9, throttleMs: 40, maxVoices: 3 }) !== 'unavailable') {
      return;
    }
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.055);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.sfxGain as GainNode);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** Shop purchase / reroll coin. Falls back to the UI click synth. */
  public playCoin(): void {
    if (this.playSample('coin', { volume: 0.8, throttleMs: 60, maxVoices: 3 }) === 'unavailable') {
      this.playUiClick();
    }
  }

  public playLevelUp(): void {
    this.duckBasics(400);
    this.duckMusic(900);
    if (this.playSample('level_up', { volume: 0.95, throttleMs: 250, maxVoices: 1 }) === 'unavailable') {
      this.playWaveClear();
    }
  }

  public playVictory(): void {
    this.duckBasics(500);
    this.duckMusic(1400);
    if (this.playSample('victory', { volume: 1, throttleMs: 300, maxVoices: 1 }) === 'unavailable') {
      this.playWaveClear();
    }
  }

  public playBossRoar(): void {
    this.duckBasics(500);
    this.duckMusic(900);
    if (this.playSample('boss_roar', { volume: 0.85, throttleMs: 400, maxVoices: 1 }) === 'unavailable') {
      this.playEnemyWindup();
    }
  }

  /**
   * Player basic attack, per element. Quiet, throttled, voice-capped so
   * fast attack speed never turns into a wall of sound. Enemy projectiles
   * keep the soft synth cast instead.
   */
  public playBasicAttack(element: string | undefined, isCrit = false): void {
    if (performance.now() < this.basicDuckUntil) return;
    const name = `basic_${elementSuffix(element)}` as SfxName;
    const result = this.playSample(name, {
      volume: isCrit ? 0.5 : 0.38,
      throttleMs: 90,
      maxVoices: 3,
      group: 'basic',
      playbackRate: isCrit ? 1.06 : 1,
    });
    if (result === 'unavailable') {
      this.playFireCast(isCrit);
    }
  }

  /** Player ultimate, per element. Replaces the old synth hit+cast combo. */
  public playUltimate(element: string | undefined): void {
    this.duckBasics(450);
    this.duckMusic(800);
    const name = `ult_${elementSuffix(element)}` as SfxName;
    if (this.playSample(name, { volume: 0.8, throttleMs: 300, maxVoices: 2, group: 'ult' }) === 'unavailable') {
      this.playHit(true, false);
      this.playFireCast(true);
    }
  }

  public playFireCast(isCrit = false): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this.jitter(isCrit ? 480 : 340), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(110), now + 0.14);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.14);

    gain.gain.setValueAtTime(isCrit ? 0.11 : 0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain as GainNode);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playHit(isCrit = false, isPlayerHurt = false): void {
    if (isPlayerHurt) {
      this.duckBasics();
      this.duckMusic(400);
      const result = this.playSample('hurt', { volume: 0.8, throttleMs: 200, maxVoices: 2 });
      if (result !== 'unavailable') return;
    }
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isPlayerHurt ? 'square' : 'triangle';
    const base = isPlayerHurt ? 160 : isCrit ? 620 : 280;
    osc.frequency.setValueAtTime(this.jitter(base), now);
    osc.frequency.exponentialRampToValueAtTime(isPlayerHurt ? 65 : 95, now + 0.13);

    gain.gain.setValueAtTime(isCrit ? 0.14 : isPlayerHurt ? 0.12 : 0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.sfxGain as GainNode);
    osc.start(now);
    osc.stop(now + 0.15);

    if (isCrit) {
      const chime = ctx.createOscillator();
      const chimeGain = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(this.jitter(880, 0.04), now);
      chime.frequency.exponentialRampToValueAtTime(1320, now + 0.12);
      chimeGain.gain.setValueAtTime(0.075, now);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      chime.connect(chimeGain);
      chimeGain.connect(this.sfxGain as GainNode);
      chime.start(now);
      chime.stop(now + 0.17);
    }
  }

  public playEnemyWindup(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(220), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(420), now + 0.22);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.sfxGain as GainNode);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playEnemyDefeated(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this.jitter(240), now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.28);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.28);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain as GainNode);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playWaveClear(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(this.sfxGain as GainNode);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playDefeat(): void {
    this.duckMusic(1400);
    if (this.playSample('defeat', { volume: 0.75, throttleMs: 300, maxVoices: 1 }) !== 'unavailable') {
      return;
    }
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [293.66, 261.63, 220, 174.61];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.14;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(this.sfxGain as GainNode);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  public dispose(): void {
    if (this.musicDuckTimer !== null) {
      clearTimeout(this.musicDuckTimer);
      this.musicDuckTimer = null;
    }
    if (this.musicPrefetchTimer !== null) {
      clearTimeout(this.musicPrefetchTimer as ReturnType<typeof setTimeout>);
      const cancelIdle = typeof window !== 'undefined'
        ? (window as unknown as {
            cancelIdleCallback?: (id: number) => void;
          }).cancelIdleCallback
        : undefined;
      cancelIdle?.(this.musicPrefetchTimer as number);
      this.musicPrefetchTimer = null;
    }
    this.stopMusic();
    for (const playing of this.fadingMusic) {
      try {
        playing.source.stop();
      } catch {
        // Already stopped.
      }
    }
    this.fadingMusic.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.musicGain = null;
      this.musicDuckGain = null;
      this.sfxGain = null;
    }
  }
}
