import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  type GameSettings,
} from './settings';

/**
 * Sound engine: gentle procedural music loop plus sampled sound effects
 * (static MP3s under assets/sfx/, generated with ElevenLabs — no API call
 * or key at runtime). Music and effects have separate gain channels; the
 * master mute in GameSettings silences both, the SFX switch/volume only
 * affects effects. Every sample plays through the SFX channel gain, so the
 * settings slider/mute govern samples and synth alike. The old synth
 * voices remain only as a fallback while a sample is still loading (or if
 * it fails), never layered on top of the sample for the same event.
 * Audio starts only after unlock() from a user gesture.
 */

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

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private settings: GameSettings;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private nextMusicTime = 0;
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
    // already use the real sound once unlock() decodes them.
    if (typeof document !== 'undefined') {
      this.fetchSfxData();
    }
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

  private isMusicAudible(): boolean {
    return !this.settings.muted && this.settings.musicVolume > 0;
  }

  private applyChannelGains(immediate = false): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const musicLevel = this.settings.muted ? 0 : this.settings.musicVolume * 0.16;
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
    if (!this.ctx || !this.musicGain || !this.isMusicAudible()) return;
    if (this.musicTimer !== null) return;
    this.nextMusicTime = Math.max(this.nextMusicTime, this.ctx.currentTime + 0.06);
    this.scheduleMusic();
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 110);
  }

  private stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.nextMusicTime = 0;
  }

  private scheduleMusic(): void {
    if (!this.ctx || !this.musicGain || !this.isMusicAudible()) return;
    if (this.ctx.state !== 'running') return;
    if (this.nextMusicTime < this.ctx.currentTime) {
      this.nextMusicTime = this.ctx.currentTime + 0.06;
    }

    const chords = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 329.63], // G6
    ];
    const pattern = [0, 1, 2, 3, 2, 1, 2, 3];
    const stepDuration = 0.46;

    while (this.nextMusicTime < this.ctx.currentTime + 0.22) {
      const chord = chords[Math.floor(this.musicStep / pattern.length) % chords.length];
      const noteIndex = pattern[this.musicStep % pattern.length];
      this.playMusicNote(chord[noteIndex], this.nextMusicTime, 0.5, 0.3);
      if (this.musicStep % pattern.length === 0) {
        this.playMusicNote(chord[0] / 2, this.nextMusicTime, 1.7, 0.2);
      }
      this.musicStep += 1;
      this.nextMusicTime += stepDuration;
    }
  }

  private playMusicNote(
    frequency: number,
    startTime: number,
    duration: number,
    peak: number,
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peak, startTime + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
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
    if (this.playSample('level_up', { volume: 0.95, throttleMs: 250, maxVoices: 1 }) === 'unavailable') {
      this.playWaveClear();
    }
  }

  public playVictory(): void {
    this.duckBasics(500);
    if (this.playSample('victory', { volume: 1, throttleMs: 300, maxVoices: 1 }) === 'unavailable') {
      this.playWaveClear();
    }
  }

  public playBossRoar(): void {
    this.duckBasics(500);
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
    this.stopMusic();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.musicGain = null;
      this.sfxGain = null;
    }
  }
}
