import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS } from './settings';

/**
 * Sampled SFX layer (v24): ElevenLabs MP3s under assets/sfx/ must play
 * through the SFX channel gain (slider + master mute), basic attacks must
 * throttle instead of stacking, and a missing sample must fall back to
 * the synth voice rather than silence or a doubled sound.
 */
test('sampled sfx: preload, channel gain, throttle, ducking, mute', async () => {
  const sources: Array<{ buffer: unknown; playbackRate: { value: number }; started: boolean }> = [];
  const gains: Array<{ gain: { value: number } }> = [];
  let oscillators = 0;
  const fetched: string[] = [];

  class FakeParam {
    value = 0;
    setValueAtTime(value: number) { this.value = value; }
    setTargetAtTime(value: number) { this.value = value; }
    exponentialRampToValueAtTime(value: number) { this.value = value; }
    linearRampToValueAtTime(value: number) { this.value = value; }
  }
  class FakeGain {
    gain = new FakeParam();
    connect() {}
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
    onended: (() => void) | null = null;
    started = false;
    connect() {}
    start() { this.started = true; }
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
    sound.unlock();
    await sound.preloadSfx();

    assert.equal(fetched.length, 23, 'all 23 samples fetched once');
    assert.ok(fetched.every((url) => url.startsWith('assets/sfx/') && url.endsWith('.mp3')));
    assert.equal(sound.loadedSfxCount(), 23, 'all samples decoded');
    assert.equal(sound.sfxChannelGain(), 0.85, 'sfx channel follows slider');

    // UI click uses the sample, not the synth (no double sound). Music
    // notes already scheduled by unlock() are not counted here.
    const musicOscillators = oscillators;
    sound.playUiClick();
    assert.equal(sources.length, 1, 'ui click sample started');
    assert.equal(oscillators, musicOscillators, 'no synth layered under the sample');

    // Basic attacks throttle: a burst collapses to one voice.
    for (let i = 0; i < 10; i += 1) sound.playBasicAttack('Fire');
    assert.equal(sources.length, 2, 'basic burst throttled to one start');

    // Hurt ducks basics so it is never covered by attack noise.
    sound.playHit(false, true);
    assert.equal(sources.length, 3, 'hurt sample started');
    sound.playBasicAttack('Water');
    assert.equal(sources.length, 3, 'basic ducked right after hurt');

    // Ultimate is its own bigger sample.
    sound.playUltimate('Shadow');
    assert.equal(sources.length, 4, 'ultimate sample started');

    // Music slider must not move the SFX channel; master mute silences it.
    sound.setSettings({ ...DEFAULT_SETTINGS, musicVolume: 0.1, sfxVolume: 0.5 });
    assert.equal(sound.sfxChannelGain(), 0.5, 'music slider leaves sfx gain alone');
    sound.setSettings({ ...DEFAULT_SETTINGS, muted: true, sfxVolume: 0.5 });
    assert.equal(sound.sfxChannelGain(), 0, 'master mute zeroes sfx channel');
    sound.playCoin();
    sound.playLevelUp();
    assert.equal(sources.length, 4, 'muted: no sample starts');

    sound.dispose();
  } finally {
    globalRecord.window = previous.window;
    globalRecord.document = previous.document;
    globalRecord.fetch = previous.fetch;
  }
});
