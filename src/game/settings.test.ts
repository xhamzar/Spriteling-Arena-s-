import assert from 'node:assert/strict';
import test from 'node:test';
import { CombatEngine } from './combatEngine';
import {
  clearPersistentRecords,
  clearRunSnapshot,
  createDefaultRecords,
  loadPersistentRecords,
  loadRunSnapshot,
  RECORDS_SAVE_KEY,
  RUN_SAVE_KEY,
  savePersistentRecords,
  saveRunSnapshot,
} from './saveSystem';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  SETTINGS_SAVE_KEY,
  type GameSettings,
} from './settings';

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

test('settings sanitize, persist, and reload as one complete object', () => {
  const storage = new MemoryStorage();
  const chosen: GameSettings = {
    muted: true,
    musicVolume: 0.25,
    sfxEnabled: false,
    sfxVolume: 0.4,
    vibration: false,
    graphicsQuality: 'low',
    battleSpeed: 2,
    damageNumbers: false,
    cameraShake: 'reduced',
  };

  assert.equal(saveSettings(chosen, storage), true);
  assert.deepEqual(loadSettings(storage), chosen);
  assert.ok(storage.getItem(SETTINGS_SAVE_KEY));

  assert.deepEqual(
    sanitizeSettings({
      musicVolume: 4,
      sfxVolume: -2,
      graphicsQuality: 'ultra',
      battleSpeed: 3,
      cameraShake: 'wild',
    }),
    {
      ...DEFAULT_SETTINGS,
      musicVolume: 1,
      sfxVolume: 0,
    },
  );

  storage.setItem(SETTINGS_SAVE_KEY, 'not json');
  assert.deepEqual(loadSettings(storage), DEFAULT_SETTINGS);
});

test('battle speed has one 1x/2x cycle for HUD and settings', () => {
  const engine = new CombatEngine();
  assert.equal(engine.getHudSnapshot().speedMultiplier, 1);
  assert.equal(engine.cycleSpeed(), 2);
  assert.equal(engine.getHudSnapshot().speedMultiplier, 2);
  assert.equal(engine.cycleSpeed(), 1);
  engine.setSpeedMultiplier(2);
  assert.equal(engine.getHudSnapshot().speedMultiplier, 2);
});

test('resetting records and deleting Continue save stay separate', () => {
  const storage = new MemoryStorage();
  const records = {
    ...createDefaultRecords(),
    highestWave: 17,
    bestScore: 9000,
    totalRuns: 4,
  };
  assert.equal(savePersistentRecords(records, storage), true);

  const engine = new CombatEngine();
  engine.setRecords(records);
  const run = engine.exportRunSave();
  assert.equal(saveRunSnapshot(run, storage), true);
  assert.ok(storage.getItem(RECORDS_SAVE_KEY));
  assert.ok(storage.getItem(RUN_SAVE_KEY));

  assert.equal(clearPersistentRecords(storage), true);
  assert.deepEqual(loadPersistentRecords(storage), createDefaultRecords());
  assert.ok(loadRunSnapshot(storage), 'Continue save must survive a records reset');

  assert.equal(savePersistentRecords(records, storage), true);
  assert.equal(clearRunSnapshot(storage), true);
  assert.equal(loadRunSnapshot(storage), null);
  assert.equal(loadPersistentRecords(storage).highestWave, 17);
});

test('music and SFX use separate gain channels under one master mute', async () => {
  const { SoundEngine } = await import('./audio');
  const gains: Array<{ gain: { value: number } }> = [];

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
  }
  class FakeOscillator {
    type = 'sine';
    frequency = new FakeParam();
    connect() {}
    start() {}
    stop() {}
  }
  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    createGain() {
      const gain = new FakeGain();
      gains.push(gain);
      return gain;
    }
    createOscillator() { return new FakeOscillator(); }
    async resume() {}
    async close() {}
  }

  const globalRecord = globalThis as unknown as Record<string, unknown>;
  const previousWindow = globalRecord.window;
  globalRecord.window = {
    AudioContext: FakeAudioContext,
    setInterval: () => 1,
    clearInterval: () => {},
  };
  try {
    const sound = new SoundEngine({
      ...DEFAULT_SETTINGS,
      musicVolume: 0.55,
      sfxVolume: 0.85,
    });
    sound.unlock();
    assert.ok(gains.length >= 2, "music and sfx channel gains created");
    assert.ok(Math.abs(gains[0].gain.value - 0.4675) < 0.0001, 'music gain');
    assert.equal(gains[1].gain.value, 0.85, 'sfx gain');

    sound.setSettings({
      ...DEFAULT_SETTINGS,
      musicVolume: 0.25,
      sfxEnabled: false,
      sfxVolume: 0.4,
    });
    assert.ok(Math.abs(gains[0].gain.value - 0.2125) < 0.0001, 'music-only change');
    assert.equal(gains[1].gain.value, 0, 'sfx switch silences only effects');

    sound.setSettings({ ...DEFAULT_SETTINGS, muted: true });
    assert.equal(gains[0].gain.value, 0, 'master mute silences music');
    assert.equal(gains[1].gain.value, 0, 'master mute silences effects');
    sound.dispose();
  } finally {
    if (previousWindow === undefined) delete globalRecord.window;
    else globalRecord.window = previousWindow;
  }
});
