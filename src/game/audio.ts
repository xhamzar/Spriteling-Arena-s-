import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  type GameSettings,
} from './settings';

/**
 * Procedural Web Audio API synthesizer — zero external audio assets.
 * Music and sound effects have separate gain channels. The master mute in
 * GameSettings silences both; the SFX switch/volume only affects effects.
 * The gentle music loop starts only after unlock() from a user gesture.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private settings: GameSettings;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private nextMusicTime = 0;

  constructor(settings: GameSettings = DEFAULT_SETTINGS) {
    this.settings = sanitizeSettings(settings);
  }

  public unlock(): void {
    if (this.ctx) {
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

  public playUiClick(): void {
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
