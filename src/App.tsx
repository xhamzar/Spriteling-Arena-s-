import { useCallback, useEffect, useRef, useState } from 'react';
import { BattleHUD, type ImpactFlashState } from './components/BattleHUD';
import { CustomizationStudio } from './components/CustomizationStudio';
import { EquipmentInventoryModal } from './components/EquipmentInventoryModal';
import { LevelUpModal } from './components/LevelUpModal';
import { MainMenu } from './components/MainMenu';
import { SettingsSheet } from './components/SettingsSheet';
import { ShopModal } from './components/ShopModal';
import { StatusModals } from './components/StatusModals';
import { SoundEngine } from './game/audio';
import { CombatEngine } from './game/combatEngine';
import { getDefaultCustomization } from './game/data/characters';
import {
  loadSavedCustomizations,
  saveCustomizations,
  type CharacterCustomization,
  type PlushAnimationState,
} from './game/data/customization';
import {
  clearPersistentRecords,
  clearRunSnapshot,
  loadPersistentRecords,
  loadRunSnapshot,
  savePersistentRecords,
  saveRunSnapshot,
} from './game/saveSystem';
import { getSignatureSkill } from './game/data/skillData';
import {
  loadSettings,
  sanitizeSettings,
  saveSettings,
  type GameSettings,
} from './game/settings';
import { GameRenderer } from './game/scene/gameRenderer';
import type { SpecialKind } from './game/scene/plushMotion';
import {
  GamePhase,
  type EquipmentSlot,
  type FloatingDamageEvent,
  type HudSnapshot,
} from './game/types';

function toBodyDatasetState(phase: GamePhase): string {
  if (phase === GamePhase.VICTORY || phase === GamePhase.DEFEAT) return 'gameover';
  return phase;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CombatEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const wasBattleBeforeInvRef = useRef(false);

  const [customizationsByChar, setCustomizationsByChar] = useState<
    Record<string, CharacterCustomization>
  >(() => loadSavedCustomizations());

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsResumeRef = useRef(false);
  const [previewAnimation, setPreviewAnimation] = useState<PlushAnimationState>('idle');
  const [previewMode, setPreviewMode] = useState<'studio' | 'ingame'>('studio');
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [savedRunWave, setSavedRunWave] = useState<number | null>(() => loadRunSnapshot()?.waveNumber ?? null);

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const tempEngine = new CombatEngine();
    tempEngine.setSpeedMultiplier(settings.battleSpeed);
    tempEngine.setMuted(settings.muted);
    tempEngine.setRecords(loadPersistentRecords());
    const saved = loadRunSnapshot();
    tempEngine.setHasSavedRun(Boolean(saved));
    return tempEngine.getHudSnapshot();
  });
  const [floatingDamages, setFloatingDamages] = useState<FloatingDamageEvent[]>([]);
  const [impactFlash, setImpactFlash] = useState<ImpactFlashState | null>(null);
  const impactSeqRef = useRef(0);
  const impactTimerRef = useRef<number | null>(null);

  const activeCustomization =
    customizationsByChar[hud.selectedCharacterId] ??
    getDefaultCustomization(hud.selectedCharacterId);

  const persistCurrentRun = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const snap = engine.exportRunSave();
    if (saveRunSnapshot(snap)) {
      engine.setHasSavedRun(true);
      setSavedRunWave(snap.waveNumber);
    } else {
      engine.setHasSavedRun(false);
      setSavedRunWave(null);
    }
  }, []);

  // Persist records + clear the run save once per finished run. hud.records
  // is a fresh object on every snapshot, so keying on phase alone (with a
  // ref guard) avoids re-saving on every HUD tick of the end screen.
  const persistedOutcomeRef = useRef<string | null>(null);
  useEffect(() => {
    document.body.dataset.state = toBodyDatasetState(hud.phase);
    // Background music follows the screen: menu track on the menu,
    // studio, and end screens; battle track in battle and its
    // between-wave modals. Paused battle keeps the battle track at a
    // low bed. Playback itself waits for the first user gesture.
    const sound = soundRef.current;
    if (sound) {
      const battleMusic =
        hud.phase === GamePhase.BATTLE ||
        hud.phase === GamePhase.BOSS_BATTLE ||
        hud.phase === GamePhase.PAUSED ||
        hud.phase === GamePhase.LEVEL_UP_SELECTION ||
        hud.phase === GamePhase.WAVE_REWARD ||
        hud.phase === GamePhase.EQUIPMENT_SHOP;
      sound.setMusicTrack(battleMusic ? 'battle' : 'menu');
      sound.setMusicPaused(hud.phase === GamePhase.PAUSED);
      if (hud.phase === GamePhase.CHARACTER_SELECT) {
        // Battle is one tap away from the studio: warm its track now
        // so the transition crossfades instantly.
        sound.prefetchBattleMusic();
      }
    }
    if (hud.phase === GamePhase.DEFEAT || hud.phase === GamePhase.VICTORY) {
      const outcomeKey = `${hud.phase}:${hud.records.lastRecordedRunId ?? hud.records.totalRuns}`;
      if (persistedOutcomeRef.current !== outcomeKey) {
        persistedOutcomeRef.current = outcomeKey;
        savePersistentRecords(hud.records);
        clearRunSnapshot();
        setSavedRunWave(null);
        engineRef.current?.setHasSavedRun(false);
      }
    } else if (hud.phase === GamePhase.BATTLE || hud.phase === GamePhase.BOSS_BATTLE) {
      persistedOutcomeRef.current = null;
    }
  }, [hud.phase, hud.records]);

  // Mount Three.js renderer ONCE
  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const engine = new CombatEngine();
    engine.setSpeedMultiplier(settings.battleSpeed);
    engine.setMuted(settings.muted);
    engine.setRecords(loadPersistentRecords());
    const savedRun = loadRunSnapshot();
    engine.setHasSavedRun(Boolean(savedRun));

    const sound = new SoundEngine(settings);
    // Probe hook: lets headless checks verify sample loading and the
    // SFX channel gain (mute/slider) without being able to hear audio.
    (window as unknown as { __spritelingArenaSound?: SoundEngine }).__spritelingArenaSound = sound;
    // Music/SFX start on the first touch or key press anywhere, not
    // just on buttons; unlock() is idempotent and button handlers
    // keep calling it too. Nothing sounds before that first gesture.
    const unlockOnFirstGesture = () => sound.unlock();
    window.addEventListener('pointerdown', unlockOnFirstGesture, { once: true });
    window.addEventListener('keydown', unlockOnFirstGesture, { once: true });

    engineRef.current = engine;
    soundRef.current = sound;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewRun(params.get('char') || 'ignis');
      const waveParam = Number(params.get('wave'));
      if (Number.isFinite(waveParam) && waveParam >= 2) {
        engine.startWaveForTesting(Math.floor(waveParam));
      }
      if (params.get('levelup') === '1') {
        engine.grantXp(200);
      }
      if (params.get('shop') === '1') {
        engine.addGold(240, undefined, undefined, false);
        engine.openEquipmentShop();
      }
    }
    if (engine.isBattlePhase()) {
      sound.setMusicTrack('battle');
    }

    const renderer = new GameRenderer(mountEl, engine, sound, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onFloatingDamage: (evt) => {
        setFloatingDamages((prev) => [...prev.slice(-11), evt]);
        window.setTimeout(() => {
          setFloatingDamages((prev) => prev.filter((item) => item.id !== evt.id));
        }, 900);
      },
      onImpactFlash: (colorHex, intensity) => {
        impactSeqRef.current += 1;
        const seq = impactSeqRef.current;
        setImpactFlash({ colorHex, intensity, seq });
        if (impactTimerRef.current !== null) {
          window.clearTimeout(impactTimerRef.current);
        }
        impactTimerRef.current = window.setTimeout(() => {
          setImpactFlash((curr) => (curr && curr.seq === seq ? null : curr));
        }, 480);
      },
    }, settings);
    rendererRef.current = renderer;

    const savedLook = loadSavedCustomizations();
    const initialChar = engine.getHudSnapshot().selectedCharacterId;
    renderer.setCustomization(
      initialChar,
      savedLook[initialChar] ?? getDefaultCustomization(initialChar),
    );

    // Dev probe: ?studio=1&char=ignis&costume=base&headwear=wizard_hat
    //   &accessory=backpack&anim=roll&animt=0.35  (frozen studio frame)
    if (params.get('studio') === '1') {
      const charId = params.get('char') || initialChar;
      engine.selectCharacter(charId);
      const look = {
        ...(savedLook[charId] ?? getDefaultCustomization(charId)),
      } as ReturnType<typeof getDefaultCustomization>;
      const costume = params.get('costume');
      const headwear = params.get('headwear');
      const accessory = params.get('accessory');
      if (costume) look.costume = costume as typeof look.costume;
      if (headwear) look.headwear = headwear as typeof look.headwear;
      if (accessory) look.accessory = accessory as typeof look.accessory;
      setCustomizationsByChar((prev) => ({ ...prev, [charId]: look }));
      renderer.setCustomization(charId, look);
      engine.openCharacterSelect();
      const anim = params.get('anim') as PlushAnimationState | null;
      if (anim) {
        setPreviewAnimation(anim);
        if (params.has('animt')) {
          renderer.probeStudioAnim(anim, Number(params.get('animt')) || 0);
        } else {
          renderer.setPreviewAnimation(anim);
        }
      }
      renderer.syncNow();
    }

    // Dev probe: ?end=defeat&endt=1.1&char=ignis&costume=fox_hoodie
    //   &headwear=crown&accessory=glasses  (Game Over panel, frozen
    //   end-stage frame at endt seconds; end=victory for the cheer)
    if (params.get('end') === 'defeat' || params.get('end') === 'victory') {
      const charId = params.get('char') || initialChar;
      engine.startNewRun(charId);
      const look = {
        ...(savedLook[charId] ?? getDefaultCustomization(charId)),
      } as ReturnType<typeof getDefaultCustomization>;
      const costume = params.get('costume');
      const headwear = params.get('headwear');
      const accessory = params.get('accessory');
      if (costume) look.costume = costume as typeof look.costume;
      if (headwear) look.headwear = headwear as typeof look.headwear;
      if (accessory) look.accessory = accessory as typeof look.accessory;
      setCustomizationsByChar((prev) => ({ ...prev, [charId]: look }));
      renderer.setCustomization(charId, look);
      engine.probeEndPhase(params.get('end') === 'victory');
      renderer.syncNow();
    }

    // Dev probe: ?autostart=1&enemies=1&estate=windup&eprog=0.7&gray=1
    //   (five-enemy lineup frozen in one state, optional grayscale)
    if (params.get('enemies') === '1') {
      if (params.get('gray') === '1') {
        document.body.style.filter = 'grayscale(1)';
      }
      renderer.probeEnemyLineup(
        params.get('estate') || 'idle',
        Number(params.get('eprog') ?? 0.5),
      );
    }

    // Dev probe: ?autostart=1&simstep=6  (advance the sim, then freeze)
    //            ?autostart=1&special=roll&specialt=0.5  (forced special)
    if (params.get('autostart') === '1' && params.has('simstep')) {
      const steps = Math.round(Math.max(0, Number(params.get('simstep')) || 0) * 60);
      for (let i = 0; i < steps; i++) engine.fixedStep(1 / 60);
      renderer.advanceVfxForProbe(0, true);
      renderer.syncNow();
    }
    // Dev probe: ?autostart=1&char=ignis&fightstep=6&fightcombo=0
    //   (interleaved sim+render steps so the attack combo cycles
    //   naturally, then freeze that ordinary-battle frame)
    if (params.get('autostart') === '1' && params.has('fightstep')) {
      if (params.has('fightcombo')) {
        renderer.forceFightComboForProbe(Number(params.get('fightcombo')) || 0);
      }
      const steps = Math.round(Math.max(0, Number(params.get('fightstep')) || 0) * 60);
      for (let i = 0; i < steps; i++) {
        engine.fixedStep(1 / 60);
        renderer.syncNow();
      }
      renderer.advanceVfxForProbe(0, true);
      renderer.syncNow();
    }
    if (params.get('autostart') === '1' && params.get('special')) {
      for (let i = 0; i < 30; i++) engine.fixedStep(1 / 60);
      renderer.syncNow();
      renderer.forceSpecialForProbe(
        params.get('special') as SpecialKind,
        Number(params.get('specialt')) || 0,
      );
    }

    // Dev probe: ?autostart=1&char=ignis&ovfx=bolt&ovfxt=0.25
    //   (one OpenVFX effect in front of the player, frozen at ovfxt s;
    //   ovfx = bolt | bubble | fissure | frost)
    if (params.get('autostart') === '1' && params.has('ovfx')) {
      for (let i = 0; i < 30; i++) engine.fixedStep(1 / 60);
      renderer.syncNow();
      renderer.probeOpenVfx(
        params.get('ovfx') as 'bolt' | 'bubble' | 'fissure' | 'frost',
        Number(params.get('ovfxt')) || 0.25,
      );
    }

    if (params.get('autostart') === '1' && params.get('skill') === '1') {
      // Advance briefly so wave 10 Boss spawns before triggering the signature Ultimate
      for (let i = 0; i < 42; i++) engine.fixedStep(1 / 60);
      engine.triggerPlayerSkill(true);
      const vfxStep = Number(params.get('vfxstep'));
      if (Number.isFinite(vfxStep) && params.has('vfxstep')) {
        // Dev probe: vfxstep = seconds from windup start; freeze that frame
        // so each ultimate can be screenshotted at windup/impact/residue.
        const windup = getSignatureSkill(params.get('char') || 'ignis').windupDuration;
        // Interleave engine + VFX steps so impact pieces age from detonation,
        // not from windup start. Engine stops shortly after impact settles.
        const totalSteps = Math.round(Math.max(0, vfxStep) * 60);
        const engineCap = Math.round((windup + 0.35) * 60);
        for (let i = 0; i < totalSteps; i++) {
          if (i < engineCap) engine.fixedStep(1 / 60);
          renderer.advanceVfxForProbe(1 / 60, i === totalSteps - 1);
        }
      } else if (params.get('burst') === '1') {
        for (let i = 0; i < 28; i++) engine.fixedStep(1 / 60);
      }
      renderer.syncNow();
    }

    return () => {
      window.removeEventListener('pointerdown', unlockOnFirstGesture);
      window.removeEventListener('keydown', unlockOnFirstGesture);
      if (impactTimerRef.current !== null) {
        window.clearTimeout(impactTimerRef.current);
        impactTimerRef.current = null;
      }
      renderer.dispose();
      sound.dispose();
      rendererRef.current = null;
      engineRef.current = null;
      soundRef.current = null;
    };
  }, []);

  const unlockAndClick = useCallback(() => {
    soundRef.current?.unlock();
    soundRef.current?.playUiClick();
  }, []);

  const applySettings = useCallback((nextSettings: GameSettings) => {
    const clean = sanitizeSettings(nextSettings);
    setSettings(clean);
    saveSettings(clean);
    engineRef.current?.setSpeedMultiplier(clean.battleSpeed);
    engineRef.current?.setMuted(clean.muted);
    soundRef.current?.setSettings(clean);
    rendererRef.current?.applySettings(clean);
    if (!clean.damageNumbers) setFloatingDamages([]);
    rendererRef.current?.syncNow();
    return clean;
  }, []);

  const handleChangeSettings = useCallback(
    (patch: Partial<GameSettings>) => {
      soundRef.current?.unlock();
      const next = applySettings({ ...settings, ...patch });
      if (patch.vibration === true && !settings.vibration) {
        try {
          navigator.vibrate?.(18);
        } catch {
          // Unsupported browsers simply do not vibrate.
        }
      }
      if ((patch.muted === false && settings.muted) || (patch.sfxEnabled === true && !settings.sfxEnabled)) {
        soundRef.current?.playUiClick();
      }
      return next;
    },
    [applySettings, settings],
  );

  const handleOpenSettings = useCallback(() => {
    soundRef.current?.unlock();
    soundRef.current?.playUiClick();
    const engine = engineRef.current;
    if (engine?.isBattlePhase()) {
      engine.pause();
      settingsResumeRef.current = true;
    } else {
      settingsResumeRef.current = false;
    }
    setSettingsOpen(true);
    rendererRef.current?.setSettingsOpen(true);
    rendererRef.current?.syncNow();
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
    rendererRef.current?.setSettingsOpen(false);
    if (settingsResumeRef.current && engineRef.current?.getPhase() === GamePhase.PAUSED) {
      engineRef.current.resume();
    }
    settingsResumeRef.current = false;
    rendererRef.current?.syncNow();
    soundRef.current?.unlock();
    soundRef.current?.playUiClick();
  }, []);

  const handleResetRecords = useCallback((): boolean => {
    if (!clearPersistentRecords()) return false;
    engineRef.current?.resetRecords();
    rendererRef.current?.syncNow();
    return true;
  }, []);

  const handleDeleteSavedRun = useCallback((): boolean => {
    if (!clearRunSnapshot()) return false;
    setSavedRunWave(null);
    engineRef.current?.setHasSavedRun(false);
    rendererRef.current?.syncNow();
    return true;
  }, []);

  const handleOpenCustomization = useCallback(() => {
    unlockAndClick();
    setInventoryOpen(false);
    setPreviewMode('studio');
    rendererRef.current?.setPreviewMode('studio');
    rendererRef.current?.resetPreviewCamera();
    engineRef.current?.openCharacterSelect();
    rendererRef.current?.syncNow();
  }, [unlockAndClick]);

  const handleStartBattle = useCallback(() => {
    unlockAndClick();
    setInventoryOpen(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setFloatingDamages([]);
    const charId = engineRef.current?.getHudSnapshot().selectedCharacterId ?? 'ignis';
    const look = customizationsByChar[charId] ?? getDefaultCustomization(charId);
    rendererRef.current?.setCustomization(charId, look);
    engineRef.current?.startNewRun(charId);
    persistCurrentRun();
    rendererRef.current?.syncNow();
  }, [unlockAndClick, customizationsByChar, persistCurrentRun]);

  const handleContinueSavedRun = useCallback(() => {
    unlockAndClick();
    const saved = loadRunSnapshot();
    if (!saved || !engineRef.current) return;
    setInventoryOpen(false);
    setFloatingDamages([]);
    const look =
      customizationsByChar[saved.selectedCharacterId] ??
      getDefaultCustomization(saved.selectedCharacterId);
    rendererRef.current?.setCustomization(saved.selectedCharacterId, look);
    engineRef.current.loadFromRunSave(saved);
    rendererRef.current?.syncNow();
  }, [unlockAndClick, customizationsByChar]);

  const handleSelectCharacter = useCallback(
    (id: string) => {
      unlockAndClick();
      const look = customizationsByChar[id] ?? getDefaultCustomization(id);
      engineRef.current?.selectCharacter(id);
      rendererRef.current?.setCustomization(id, look);
      rendererRef.current?.syncNow();
    },
    [unlockAndClick, customizationsByChar],
  );

  const handleChangeCustomization = useCallback(
    (next: CharacterCustomization) => {
      const charId = hud.selectedCharacterId;
      setCustomizationsByChar((prev) => ({ ...prev, [charId]: next }));
      rendererRef.current?.setCustomization(charId, next);
    },
    [hud.selectedCharacterId],
  );

  const handleApplyCustomization = useCallback(() => {
    unlockAndClick();
    saveCustomizations(customizationsByChar);
  }, [unlockAndClick, customizationsByChar]);

  const handleResetLook = useCallback(() => {
    unlockAndClick();
    const charId = hud.selectedCharacterId;
    const defaults = getDefaultCustomization(charId);
    setCustomizationsByChar((prev) => ({ ...prev, [charId]: defaults }));
    rendererRef.current?.setCustomization(charId, defaults);
  }, [unlockAndClick, hud.selectedCharacterId]);

  const handleChangeAnimation = useCallback(
    (anim: PlushAnimationState) => {
      unlockAndClick();
      setPreviewAnimation(anim);
      rendererRef.current?.setPreviewAnimation(anim);
    },
    [unlockAndClick],
  );

  const handleChangePreviewMode = useCallback(
    (mode: 'studio' | 'ingame') => {
      unlockAndClick();
      setPreviewMode(mode);
      rendererRef.current?.setPreviewMode(mode);
    },
    [unlockAndClick],
  );

  const handleRotateLeft = useCallback(() => {
    rendererRef.current?.rotatePreviewBy(-0.55);
  }, []);

  const handleRotateRight = useCallback(() => {
    rendererRef.current?.rotatePreviewBy(0.55);
  }, []);

  const handleResetView = useCallback(() => {
    unlockAndClick();
    rendererRef.current?.resetPreviewCamera();
  }, [unlockAndClick]);

  const handleTogglePause = useCallback(() => {
    unlockAndClick();
    if (inventoryOpen) {
      setInventoryOpen(false);
    }
    engineRef.current?.togglePause();
    rendererRef.current?.syncNow();
  }, [unlockAndClick, inventoryOpen]);

  const handleCycleSpeed = useCallback(() => {
    unlockAndClick();
    const nextSpeed = engineRef.current?.cycleSpeed() ?? (settings.battleSpeed === 1 ? 2 : 1);
    applySettings({ ...settings, battleSpeed: nextSpeed });
  }, [applySettings, settings, unlockAndClick]);

  const handleToggleMute = useCallback(() => {
    soundRef.current?.unlock();
    const nextMuted = !settings.muted;
    applySettings({ ...settings, muted: nextMuted });
    if (!nextMuted) soundRef.current?.playUiClick();
  }, [applySettings, settings]);

  const handleCastSkill = useCallback(() => {
    soundRef.current?.unlock();
    if (engineRef.current?.triggerPlayerSkill(false)) {
      soundRef.current?.playUiClick();
      rendererRef.current?.syncNow();
    }
  }, []);

  const handleToggleSkillAuto = useCallback(() => {
    unlockAndClick();
    engineRef.current?.toggleSkillAutoCast();
    rendererRef.current?.syncNow();
  }, [unlockAndClick]);

  const handleChooseReward = useCallback(
    (rewardId: string, openShop: boolean) => {
      unlockAndClick();
      engineRef.current?.applyRewardAndAdvance(rewardId, openShop);
      persistCurrentRun();
      rendererRef.current?.syncNow();
    },
    [unlockAndClick, persistCurrentRun],
  );

  const handleSelectUpgrade = useCallback(
    (upgradeId: string) => {
      unlockAndClick();
      engineRef.current?.selectUpgrade(upgradeId);
      persistCurrentRun();
      rendererRef.current?.syncNow();
    },
    [unlockAndClick, persistCurrentRun],
  );

  const handleBuyOffer = useCallback(
    (offerId: string) => {
      soundRef.current?.unlock();
      const bought = engineRef.current?.buyShopOffer(offerId) ?? false;
      if (bought) {
        soundRef.current?.playCoin();
      } else {
        soundRef.current?.playUiClick();
      }
      persistCurrentRun();
      rendererRef.current?.syncNow();
    },
    [persistCurrentRun],
  );

  const handleRerollShop = useCallback(() => {
    soundRef.current?.unlock();
    const rerolled = engineRef.current?.rerollShop() ?? false;
    if (rerolled) {
      soundRef.current?.playCoin();
    } else {
      soundRef.current?.playUiClick();
    }
    rendererRef.current?.syncNow();
  }, []);

  const handleShopNextWave = useCallback(() => {
    unlockAndClick();
    engineRef.current?.advanceToNextWave();
    persistCurrentRun();
    rendererRef.current?.syncNow();
  }, [unlockAndClick, persistCurrentRun]);

  const handleOpenInventory = useCallback(() => {
    unlockAndClick();
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.isBattlePhase()) {
      wasBattleBeforeInvRef.current = true;
      engine.pause();
    } else {
      wasBattleBeforeInvRef.current = false;
    }
    setInventoryOpen(true);
    rendererRef.current?.syncNow();
  }, [unlockAndClick]);

  const handleCloseInventory = useCallback(() => {
    unlockAndClick();
    setInventoryOpen(false);
    if (wasBattleBeforeInvRef.current) {
      wasBattleBeforeInvRef.current = false;
      engineRef.current?.resume();
    }
    rendererRef.current?.syncNow();
  }, [unlockAndClick]);

  const handleEquipItem = useCallback(
    (itemId: string) => {
      unlockAndClick();
      engineRef.current?.equipItem(itemId);
      persistCurrentRun();
      rendererRef.current?.syncNow();
    },
    [unlockAndClick, persistCurrentRun],
  );

  const handleUnequipSlot = useCallback(
    (slot: EquipmentSlot) => {
      unlockAndClick();
      engineRef.current?.unequipSlot(slot);
      persistCurrentRun();
      rendererRef.current?.syncNow();
    },
    [unlockAndClick, persistCurrentRun],
  );

  const handleUpgradeItem = useCallback(
    (itemId: string) => {
      unlockAndClick();
      engineRef.current?.upgradeEquipment(itemId);
      persistCurrentRun();
      rendererRef.current?.syncNow();
    },
    [unlockAndClick, persistCurrentRun],
  );

  const handleSellItem = useCallback(
    (itemId: string) => {
      unlockAndClick();
      engineRef.current?.sellEquipment(itemId);
      persistCurrentRun();
      rendererRef.current?.syncNow();
    },
    [unlockAndClick, persistCurrentRun],
  );

  const handleReturnToMenu = useCallback(() => {
    unlockAndClick();
    setInventoryOpen(false);
    setFloatingDamages([]);
    engineRef.current?.returnToMenu();
    rendererRef.current?.syncNow();
  }, [unlockAndClick]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      const engine = engineRef.current;
      if (!engine) return;
      const phase = engine.getPhase();

      if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
        return;
      }

      if (phase === GamePhase.MAIN_MENU && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleOpenCustomization();
        return;
      }

      if (
        (phase === GamePhase.VICTORY || phase === GamePhase.DEFEAT) &&
        (e.key === 'Enter' || e.key === ' ')
      ) {
        e.preventDefault();
        handleStartBattle();
        return;
      }

      if (
        (engine.isBattlePhase() || phase === GamePhase.PAUSED) &&
        (e.key === 'p' || e.key === 'P' || e.key === 'Escape')
      ) {
        e.preventDefault();
        if (inventoryOpen) {
          handleCloseInventory();
        } else {
          handleTogglePause();
        }
        return;
      }

      if ((e.key === 'i' || e.key === 'I') && (engine.isBattlePhase() || phase === GamePhase.EQUIPMENT_SHOP)) {
        e.preventDefault();
        if (inventoryOpen) {
          handleCloseInventory();
        } else {
          handleOpenInventory();
        }
        return;
      }

      if (engine.isBattlePhase() && (e.key === 'q' || e.key === 'Q')) {
        e.preventDefault();
        handleCastSkill();
        return;
      }

      if (engine.isBattlePhase() && (e.key === '1' || e.key === '2')) {
        handleChangeSettings({ battleSpeed: Number(e.key) as 1 | 2 });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleOpenCustomization,
    handleStartBattle,
    handleToggleMute,
    handleTogglePause,
    handleOpenInventory,
    handleCloseInventory,
    handleCastSkill,
    handleChangeSettings,
    inventoryOpen,
    settingsOpen,
  ]);

  const showBattleHud =
    hud.phase === GamePhase.BATTLE ||
    hud.phase === GamePhase.BOSS_BATTLE ||
    hud.phase === GamePhase.PAUSED ||
    hud.phase === GamePhase.LEVEL_UP_SELECTION ||
    hud.phase === GamePhase.WAVE_REWARD ||
    hud.phase === GamePhase.EQUIPMENT_SHOP;

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#8fd0f5]">
      {/* Isolated WebGL canvas mount container */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="Spriteling Arena 3D battleground"
      />

      {hud.arenaError && (
        <div
          role="alert"
          className="ui-scope ui-overlay z-40 text-center"
        >
          <div className="ui-panel ui-dialog max-w-sm">
            <h2 className="ui-title text-xl">Display Interrupted</h2>
            <p className="mt-2 text-sm text-[#8a6742]">{hud.arenaError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ui-btn ui-btn-primary mt-4 px-5"
            >
              Reload Arena
            </button>
          </div>
        </div>
      )}

      {hud.phase === GamePhase.MAIN_MENU && (
        <MainMenu
          bestWave={hud.records.highestWave}
          hasSavedRun={Boolean(savedRunWave)}
          savedWave={savedRunWave ?? 1}
          onPlay={handleOpenCustomization}
          onQuickStart={handleStartBattle}
          onContinueRun={handleContinueSavedRun}
          selectedCharacterId={hud.selectedCharacterId}
          customization={activeCustomization}
          records={hud.records}
          muted={settings.muted}
          onToggleMute={handleToggleMute}
          onOpenSettings={handleOpenSettings}
          playerHp={hud.playerHp}
          playerMaxHp={hud.playerMaxHp}
        />
      )}

      {hud.phase === GamePhase.CHARACTER_SELECT && (
        <CustomizationStudio
          selectedCharacterId={hud.selectedCharacterId}
          customization={activeCustomization}
          previewAnimation={previewAnimation}
          previewMode={previewMode}
          onSelectCharacter={handleSelectCharacter}
          onChangeCustomization={handleChangeCustomization}
          onApply={handleApplyCustomization}
          onResetLook={handleResetLook}
          onChangeAnimation={handleChangeAnimation}
          onChangePreviewMode={handleChangePreviewMode}
          onRotateLeft={handleRotateLeft}
          onRotateRight={handleRotateRight}
          onResetView={handleResetView}
          onStartBattle={handleStartBattle}
          onBack={handleReturnToMenu}
        />
      )}

      {showBattleHud && (
        <BattleHUD
          hud={hud}
          customization={activeCustomization}
          floatingDamages={settings.damageNumbers ? floatingDamages : []}
          impactFlash={impactFlash}
          onTogglePause={handleTogglePause}
          onCycleSpeed={handleCycleSpeed}
          onToggleMute={handleToggleMute}
          onOpenSettings={handleOpenSettings}
          onOpenInventory={handleOpenInventory}
          onCastSkill={handleCastSkill}
          onToggleSkillAuto={handleToggleSkillAuto}
        />
      )}

      {hud.phase === GamePhase.LEVEL_UP_SELECTION && (
        <LevelUpModal
          level={hud.level}
          pendingCount={hud.pendingLevelUps}
          choices={hud.levelUpChoices}
          appliedUpgrades={hud.selectedUpgrades}
          onSelect={handleSelectUpgrade}
          characterId={hud.selectedCharacterId}
        />
      )}

      {hud.phase === GamePhase.EQUIPMENT_SHOP && !inventoryOpen && (
        <ShopModal
          hud={hud}
          onBuyOffer={handleBuyOffer}
          onReroll={handleRerollShop}
          onOpenInventory={handleOpenInventory}
          onNextWave={handleShopNextWave}
        />
      )}

      {inventoryOpen && (
        <EquipmentInventoryModal
          hud={hud}
          onEquip={handleEquipItem}
          onUnequip={handleUnequipSlot}
          onUpgrade={handleUpgradeItem}
          onSell={handleSellItem}
          onClose={handleCloseInventory}
        />
      )}

      {!inventoryOpen && (
        <StatusModals
          hud={hud}
          customization={activeCustomization}
          onResume={handleTogglePause}
          onRestart={handleStartBattle}
          onMainMenu={handleReturnToMenu}
          onOpenSettings={handleOpenSettings}
          onChooseReward={handleChooseReward}
        />
      )}

      {settingsOpen && (
        <SettingsSheet
          settings={settings}
          selectedCharacterId={hud.selectedCharacterId}
          customization={activeCustomization}
          hasSavedRun={Boolean(savedRunWave)}
          onChange={handleChangeSettings}
          onClose={handleCloseSettings}
          onResetRecords={handleResetRecords}
          onDeleteSave={handleDeleteSavedRun}
        />
      )}
    </main>
  );
}
