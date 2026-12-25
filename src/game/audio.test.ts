import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS } from './settings';

/**
 * Sampled audio layer: ElevenLabs MP3s under assets/sfx/ must play
 * through their channel gains (music slider / SFX slider / one master
 * mute), basic attacks must throttle instead of stacking, a missing
 * sample must fall back to the synth voice rather than silence or a
 * doubled sound, and the menu/battle music loops (v25) must crossfade
 * without doubling, duck under big effects, sit low while paused, and
 * load lazily (menu up front, battle on demand).
 */
test('sampled sfx + music loops: preload, gains, throttle, ducking, mute', async () => {
  const sources: Array<{
    buffer: unknown;
    playbackRate: { value: number };
    loop: boolean;
    started: boolean;
    stoppedAt: number | null;
  }> = [];
  const gains: Array<{ gain: { value: number } }> = [];
  let oscillators = 0;
  const fetched: string[] = [];

  class FakeParam {
    value = 0;
    setValueAtTime(value: number) { this.value = value; }
    setTargetAtTime(value: number) { this.value = value; }
    exponentialRampToValueAtTime(value: number) { this.value = value; }
    linearRampToValueAtTime(value: number) { this.value = value; }
    cancelScheduledValues() {}
  }
  class FakeGain {
    gain = new FakeParam();
    connect() {}
    disconnect() {}
    constructor() { gains.push(this); }
  }
  class FakeOscillator {
    type = 'sine';
    frequency = new FakeParam();
    connect() {}
    start() { oscillators += 1; }
    stop() {}
  }
  class FakeBufferSource {
    buffer: unknown = null;
    playbackRate = { value: 1 };
    loop = false;
    onended: (() => void) | null = null;
    started = false;
    stoppedAt: number | null = null;
    connect() {}
    disconnect() {}
    start() { this.started = true; }
    stop(when = 0) { this.stoppedAt = when; }
    constructor() { sources.push(this); }
  }
  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    createGain() { return new FakeGain(); }
    createOscillator() { return new FakeOscillator(); }
    createBufferSource() { return new FakeBufferSource(); }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: new FakeParam(), connect() {} };
    }
    async decodeAudioData(data: ArrayBuffer) {
      return { byteLength: data.byteLength };
    }
    async resume() {}
    async close() {}
  }

  const globalRecord = globalThis as unknown as Record<string, unknown>;
  const previous = {
    window: globalRecord.window,
    document: globalRecord.document,
    fetch: globalRecord.fetch,
  };
  globalRecord.window = {
    AudioContext: FakeAudioContext,
    setInterval: () => 1,
    clearInterval: () => {},
  };
  globalRecord.document = {};
  globalRecord.fetch = async (url: string) => {
    fetched.push(url);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  };

  try {
    const { SoundEngine } = await import('./audio');
    const sound = new SoundEngine({ ...DEFAULT_SETTINGS, sfxVolume: 0.85 });

    // Menu music bytes warm up front; battle stays lazy.
    assert.equal(fetched.length, 24, '23 sfx + menu music fetched once');
    assert.ok(fetched.includes('assets/sfx/music_menu.mp3'));
    assert.ok(!fetched.includes('assets/sfx/music_battle.mp3'), 'battle music lazy');
    assert.equal(sound.currentMusicTrack(), null, 'no music before first gesture');

    sound.unlock();
    await sound.preloadSfx();
    await sound.preloadMusic('menu');

    assert.ok(fetched.every((url) => url.startsWith('assets/sfx/') && url.endsWith('.mp3')));
    assert.equal(sound.loadedSfxCount(), 23, 'all samples decoded');
    assert.equal(sound.sfxChannelGain(), 0.85, 'sfx channel follows slider');
    assert.ok(Math.abs(sound.musicChannelGain() - 0.4675) < 0.0001, 'music channel follows slider');

    // Menu loop is sounding, sampled (no synth music oscillators).
    assert.equal(sound.currentMusicTrack(), 'menu');
    assert.equal(sources.length, 1, 'menu music source started');
    assert.equal(sources[0].loop, true, 'menu music loops');
    assert.equal(oscillators, 0, 'no synth music');

    // UI click uses the sample, not the synth (no double sound).
    sound.playUiClick();
    assert.equal(sources.length, 2, 'ui click sample started');
    assert.equal(oscillators, 0, 'no synth layered under the sample');

    // Basic attacks throttle: a burst collapses to one voice.
    for (let i = 0; i < 10; i += 1) sound.playBasicAttack('Fire');
    assert.equal(sources.length, 3, 'basic burst throttled to one start');

    // Hurt ducks basics and dips the music so it is never covered.
    sound.playHit(false, true);
    assert.equal(sources.length, 4, 'hurt sample started');
    assert.equal(sound.musicDuckFactor(), 0.42, 'music ducks under hurt');
    sound.playBasicAttack('Water');
    assert.equal(sources.length, 4, 'basic ducked right after hurt');

    // Ultimate is its own bigger sample.
    sound.playUltimate('Shadow');
    assert.equal(sources.length, 5, 'ultimate sample started');

    // SFX slider must not move the music channel.
    sound.setSettings({ ...DEFAULT_SETTINGS, sfxVolume: 0.3 });
    assert.ok(Math.abs(sound.musicChannelGain() - 0.4675) < 0.0001, 'sfx slider leaves music gain alone');
    assert.equal(sound.sfxChannelGain(), 0.3, 'sfx gain follows its slider');

    // Battle track loads on demand and crossfades: menu source is
    // faded out (stop scheduled), battle loops, never both full.
    sound.setMusicTrack('battle');
    await sound.preloadMusic('battle');
    assert.ok(fetched.includes('assets/sfx/music_battle.mp3'), 'battle fetched on demand');
    assert.equal(sound.currentMusicTrack(), 'battle');
    assert.equal(sources.length, 6, 'battle music source started');
    assert.equal(sources[5].loop, true, 'battle music loops');
    assert.ok(sources[0].stoppedAt !== null, 'menu music faded out');

    // Paused battle: music drops to a low bed, resumes after.
    sound.setMusicPaused(true);
    assert.equal(sound.musicDuckFactor(), 0.22, 'music low while paused');
    sound.setMusicPaused(false);
    assert.equal(sound.musicDuckFactor(), 0.42, 'back to duck level after pause');

    // Music slider must not move the SFX channel; master mute
    // silences both and stops the music source.
    sound.setSettings({ ...DEFAULT_SETTINGS, musicVolume: 0.1, sfxVolume: 0.5 });
    assert.ok(Math.abs(sound.musicChannelGain() - 0.085) < 0.0001, 'music gain follows its slider');
    assert.equal(sound.sfxChannelGain(), 0.5, 'music slider leaves sfx gain alone');
    sound.setSettings({ ...DEFAULT_SETTINGS, muted: true, sfxVolume: 0.5 });
    assert.equal(sound.musicChannelGain(), 0, 'master mute zeroes music channel');
    assert.equal(sound.sfxChannelGain(), 0, 'master mute zeroes sfx channel');
    assert.equal(sound.currentMusicTrack(), null, 'mute stops music');
    sound.playCoin();
    sound.playLevelUp();
    assert.equal(sources.length, 6, 'muted: no sample starts');

    // Unmute restarts the desired (battle) track.
    sound.setSettings({ ...DEFAULT_SETTINGS });
    assert.equal(sound.currentMusicTrack(), 'battle', 'unmute restarts desired track');
    assert.equal(sources.length, 7, 'battle music restarted');

    sound.dispose();
  } finally {
    globalRecord.window = previous.window;
    globalRecord.document = previous.document;
    globalRecord.fetch = previous.fetch;
  }
});
