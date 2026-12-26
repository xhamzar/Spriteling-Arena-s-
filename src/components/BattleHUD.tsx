import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import type { CharacterCustomization } from '../game/data/customization';
import { GamePhase, type FloatingDamageEvent, type HudSnapshot } from '../game/types';
import { UiIcon, uiPalette } from './Icons';
import { GameIcon, GoldCoinIcon } from './ItemIcons';
import { SIGNATURE_SKILLS } from '../game/data/skillData';
import { PlushPortraitSvg, ShadowlingBlobSvg } from './PlushPortraitSvg';

export interface ImpactFlashState {
  colorHex: string;
  intensity: number;
  seq: number;
}

const SPEEDLINE_ANGLES = Array.from({ length: 20 }, (_, i) => i * 18 + (i % 2 === 0 ? 0 : 4));

function SkillBurstIconSvg({ colorHex, className = 'w-8 h-8' }: { colorHex: string; className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={`${className} shrink-0`} aria-hidden="true">
      <path d="M14 1.5l3.1 8.4L25.5 14l-8.4 3.1L14 26.5l-3.1-9.4L2.5 14l8.4-4.1L14 1.5z"
        fill={colorHex} stroke="#fff8ea" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="14" cy="14" r="3.2" fill="#fffdf5" />
    </svg>
  );
}

interface BattleHUDProps {
  hud: HudSnapshot;
  customization: CharacterCustomization;
  floatingDamages: FloatingDamageEvent[];
  impactFlash: ImpactFlashState | null;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenInventory: () => void;
  onCastSkill: () => void;
  onToggleSkillAuto: () => void;
}

/**
 * Battle HUD (v26): two aligned navy rows on phones, one aligned shell on
 * desktop, round skill button bottom-right. HP is light blue, XP yellow,
 * wave blue; every control is an icon with aria-label + title and a 44px
 * touch target. No grid overlay here so enemies/telegraphs stay clear.
 */
export function BattleHUD({
  hud, customization, floatingDamages, impactFlash,
  onTogglePause, onCycleSpeed, onToggleMute, onOpenSettings, onOpenInventory,
  onCastSkill, onToggleSkillAuto,
}: BattleHUDProps) {
  const playerPct = Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100));
  const xpPct = Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNextLevel)) * 100));
  const enemyPct = Math.max(0, Math.min(100, (hud.activeEnemyHp / Math.max(1, hud.activeEnemyMaxHp)) * 100));
  const bossPct = hud.boss ? Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100)) : 0;

  const [playerGhostPct, setPlayerGhostPct] = useState(playerPct);
  const [enemyGhostPct, setEnemyGhostPct] = useState(enemyPct);
  const [goldPop, setGoldPop] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setPlayerGhostPct(playerPct), 220);
    return () => window.clearTimeout(id);
  }, [playerPct]);

  useEffect(() => {
    const id = window.setTimeout(() => setEnemyGhostPct(enemyPct), 200);
    return () => window.clearTimeout(id);
  }, [enemyPct]);

  useEffect(() => {
    if (hud.lastGoldGainSeq <= 0 || hud.lastGoldGain <= 0) return;
    setGoldPop(`+${hud.lastGoldGain}`);
    const id = window.setTimeout(() => setGoldPop(null), 850);
    return () => window.clearTimeout(id);
  }, [hud.lastGoldGainSeq, hud.lastGoldGain]);

  const lowHp = playerPct <= 30 && hud.playerHp > 0;
  const equippedCount = Object.keys(hud.equipped).length;
  const activeSynergies = hud.activeSynergies.filter((s) => s.activeTierIndex >= 0);
  const skillChargePct = hud.skillCooldownMax > 0
    ? Math.max(0, Math.min(100, (1 - hud.skillCooldownRemaining / hud.skillCooldownMax) * 100))
    : 100;
  const signatureSkillId = SIGNATURE_SKILLS[hud.selectedCharacterId]?.id;
  const showSkillControls =
    hud.phase === GamePhase.BATTLE || hud.phase === GamePhase.BOSS_BATTLE || hud.phase === GamePhase.PAUSED;

  const blur = (fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    fn();
  };

  return (
    <div className="ui-scope" style={uiPalette(hud.selectedCharacterId, customization)}>
      {impactFlash && (
        <div key={impactFlash.seq} aria-hidden="true" data-testid="skill-impact-flash"
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          <div className="absolute inset-0 animate-skill-flash"
            style={{ background: `radial-gradient(circle at 50% 48%, rgba(255,255,255,${Math.min(0.68, impactFlash.intensity * 0.56)}) 0%, ${impactFlash.colorHex}66 36%, transparent 74%)` }} />
          {impactFlash.intensity >= 0.7 && (
            <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 h-full w-full animate-skill-speedlines">
              <g transform="translate(500 500)">
                {SPEEDLINE_ANGLES.map((angle, idx) => {
                  const inner = idx % 2 === 0 ? 255 : 295;
                  const halfW = idx % 2 === 0 ? 11 : 7;
                  return (
                    <polygon key={angle}
                      points={`${inner},${-halfW * 0.15} 720,${-halfW} 720,${halfW} ${inner},${halfW * 0.15}`}
                      transform={`rotate(${angle})`}
                      fill={idx % 3 === 0 ? '#fffdf5' : impactFlash.colorHex}
                      opacity={idx % 2 === 0 ? 0.65 : 0.42} />
                  );
                })}
              </g>
            </svg>
          )}
        </div>
      )}

      {lowHp && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10"
          style={{ boxShadow: 'inset 0 0 90px rgba(217, 45, 58, 0.45)' }} />
      )}

      {hud.boss && hud.boss.introTimer > 0 && (
        <div aria-live="assertive"
          className="pointer-events-none fixed inset-x-0 top-[26%] z-20 flex justify-center px-4">
          <div className="ui-panel px-5 py-2.5 text-center">
            <p className="ui-num text-[11px] uppercase tracking-[0.2em] text-[#b5763a]">
              Wave {hud.waveNumber}
            </p>
            <h2 className="ui-title text-2xl">{hud.boss.name}</h2>
          </div>
        </div>
      )}

      {hud.skillBannerName && (
        <div key={hud.skillBannerName} aria-live="polite" data-testid="skill-banner"
          className="pointer-events-none fixed inset-x-0 bottom-28 sm:bottom-8 z-20 flex justify-center px-4">
          <div className="ui-bar animate-skill-banner flex items-center gap-2 px-4 py-1.5"
            style={{ borderColor: hud.skillBannerColorHex }}>
            {signatureSkillId ? (
              <GameIcon id={signatureSkillId} className="w-8 h-8 rounded-[24%] shrink-0"
                style={{ boxShadow: `0 0 0 2px ${hud.skillBannerColorHex}` }}
                fallback={<SkillBurstIconSvg colorHex={hud.skillBannerColorHex} className="w-6 h-6" />} />
            ) : (
              <SkillBurstIconSvg colorHex={hud.skillBannerColorHex} className="w-6 h-6" />
            )}
            <p className="ui-title text-base sm:text-xl uppercase">{hud.skillBannerName}!</p>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
        {floatingDamages.map((dmg) => (
          <div key={dmg.id} style={{ left: `${dmg.screenX}px`, top: `${dmg.screenY}px` }}
            className={`absolute animate-float-damage font-bold tabular-nums hud-text-shadow ${
              dmg.isHeal ? 'text-[#6bf09a] text-base sm:text-lg'
                : dmg.isPlayerHurt ? 'text-[#ff5c72] text-lg'
                : dmg.isCrit ? 'text-[#ffe066] text-2xl' : 'text-[#fff7eb] text-base'}`}>
            {dmg.isHeal ? `+${dmg.amount}` : dmg.isCrit ? `${dmg.amount}!` : dmg.amount}
          </div>
        ))}
      </div>

      {/* Aligned navy HUD shell */}
      <div className="hud-top">
        <div className="hud-shell">
          <div className="hud-row">
            <div className="ui-bar hud-player">
              <div className="hud-avatar">
                <GameIcon id={`char_${hud.selectedCharacterId}`} className="w-full h-full rounded-full"
                  fallback={<PlushPortraitSvg spritelingId={hud.selectedCharacterId}
                    bodyColor={customization.bodyColor} faceColor={customization.faceColor}
                    costumeColor={customization.costumeColor} eyeColor={customization.eyeColor}
                    costume={customization.costume} expression={customization.expression}
                    className="w-full h-full" />} />
                <span data-testid="player-level-badge" title={`Level ${hud.level}`} className="hud-level">
                  {hud.level}
                </span>
              </div>
              <div className="hud-player-bars">
                <div className="hud-player-meta">
                  <span className="inline-flex items-center gap-1 ui-num text-xs" title="Gold">
                    <GoldCoinIcon className="w-4 h-4" />
                    <span data-testid="gold-text">{hud.gold}</span>
                    {goldPop && <span className="text-[10px] text-[#fde68a]">{goldPop}</span>}
                  </span>
                  <span data-testid="player-hp-text" className="ui-num text-xs" title="HP">
                    {hud.playerHp}/{hud.playerMaxHp}
                  </span>
                </div>
                <div className="ui-track mt-1" role="img" aria-label={`Health ${hud.playerHp} of ${hud.playerMaxHp}`}>
                  <div className="absolute inset-y-0 left-0 bg-[#f59e0b] transition-[width] duration-300"
                    style={{ width: `${Math.max(playerGhostPct, playerPct)}%` }} />
                  <div className="ui-fill relative" style={{
                    width: `${playerPct}%`,
                    background: lowHp ? 'linear-gradient(90deg,#fb7185,#e11d48)' : 'linear-gradient(90deg,#67e8f9,#38bdf8)',
                  }} />
                </div>
                <div className="ui-track mt-1 !h-1.5" title={`XP ${hud.xp}/${hud.xpToNextLevel}`}>
                  <div data-testid="player-xp-bar" className="ui-fill"
                    style={{ width: `${xpPct}%`, background: 'linear-gradient(90deg,#fde68a,#fbbf24)' }} />
                </div>
              </div>
            </div>

            <div className="ui-bar hud-wave" title={hud.isBossWave ? 'Boss wave' : 'Wave'}>
              <UiIcon name={hud.isBossWave ? 'crown' : 'wave'} className="w-5 h-5 shrink-0" />
              <span data-testid="wave-text" className="ui-num text-lg leading-none">{hud.waveNumber}</span>
              <span className="ui-num text-xs text-[#8a6742]">
                / {hud.endlessMode ? hud.nextBossWave : hud.totalWaves}
              </span>
            </div>

            <button type="button" tabIndex={-1} aria-label="Pause game" title="Pause"
              onClick={blur(onTogglePause)} className="ui-btn ui-btn-blue hud-pause">
              <UiIcon name="pause" />
            </button>
          </div>

          <div className="hud-row">
            <div className="ui-bar hud-enemy" title="Enemies left">
              <ShadowlingBlobSvg className="w-5 h-5 shrink-0" />
              <span className="ui-track flex-1">
                <span className="absolute inset-y-0 left-0 bg-[#f0abfc] transition-[width] duration-300"
                  style={{ width: `${Math.max(enemyGhostPct, enemyPct)}%` }} />
                <span className="ui-fill relative block" style={{ width: `${enemyPct}%`, background: 'linear-gradient(90deg,#c084fc,#9333ea)' }} />
              </span>
              <span data-testid="enemy-hp-text" className="ui-num text-sm">{hud.enemiesRemaining}</span>
              {activeSynergies.map((syn) => (
                <span key={syn.id} title={syn.activeLabel} aria-label={syn.activeLabel}
                  className="w-2.5 h-2.5 rounded-full ring-1 ring-white/60 shrink-0"
                  style={{ backgroundColor: syn.colorHex }} />
              ))}
            </div>

            <div className="hud-controls">
              <button type="button" tabIndex={-1} data-testid="hud-bag-button"
                aria-label={`Open gear, ${equippedCount} of 5 equipped`} title="Gear"
                onClick={blur(onOpenInventory)} className="ui-btn relative">
                <UiIcon name="bag" />
                <span className="ui-badge">{equippedCount}</span>
              </button>
              <button type="button" tabIndex={-1}
                aria-label={`Game speed ${hud.speedMultiplier}x, tap to change`} title="Speed"
                onClick={blur(onCycleSpeed)} className="ui-btn ui-num text-[#b5763a]">
                {hud.speedMultiplier}×
              </button>
              <button type="button" tabIndex={-1}
                aria-label={hud.muted ? 'Unmute sound' : 'Mute sound'} title={hud.muted ? 'Unmute' : 'Mute'}
                aria-pressed={hud.muted} onClick={blur(onToggleMute)} className="ui-btn">
                {hud.muted ? (
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 10v4h3.5L13 19V5L7.5 10z" fill="currentColor" stroke="none" />
                    <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 10v4h3.5L13 19V5L7.5 10z" fill="currentColor" stroke="none" />
                    <path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
                  </svg>
                )}
              </button>
              <button type="button" tabIndex={-1} data-testid="hud-settings-button"
                aria-label="Buka pengaturan" title="Pengaturan"
                onClick={blur(onOpenSettings)} className="ui-btn">
                <UiIcon name="gear" />
              </button>
            </div>
          </div>
        </div>

        {hud.boss && (
          <div data-testid="boss-hp-bar" className="ui-bar hud-boss">
            <div className="flex items-center justify-between gap-2">
              <span className="ui-title text-sm truncate inline-flex items-center gap-1.5">
                <UiIcon name="crown" className="w-4 h-4 text-[#b5763a] shrink-0" />
                {hud.boss.name}
              </span>
              <span className="ui-num text-xs shrink-0">{hud.boss.hp}/{hud.boss.maxHp}</span>
            </div>
            <div className="ui-track mt-1 !h-2.5 relative">
              <div className="ui-fill" style={{ width: `${bossPct}%`, background: 'linear-gradient(90deg,#f9a8d4,#ec4899)' }} />
              <div className="absolute inset-y-0 left-[35%] w-0.5 bg-white/60" />
              <div className="absolute inset-y-0 left-[65%] w-0.5 bg-white/60" />
            </div>
          </div>
        )}
      </div>

      {/* Round skill button */}
      {showSkillControls && (
        <div className="hud-skill-dock">
          <button type="button" tabIndex={-1} data-testid="skill-auto-toggle"
            aria-pressed={hud.skillAutoCast}
            aria-label={hud.skillAutoCast ? 'Auto skill on, tap to turn off' : 'Auto skill off, tap to turn on'}
            title="Auto skill" onClick={blur(onToggleSkillAuto)}
            className={`ui-btn !rounded-full relative ${hud.skillAutoCast ? 'ui-btn-green' : ''}`}>
            <UiIcon name="auto" />
            {hud.skillAutoCast && (
              <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-[#5ee06e] ring-2 ring-white/70" aria-hidden="true" />
            )}
          </button>
          <button type="button" tabIndex={-1} data-testid="skill-cast-button"
            disabled={!hud.skillReady}
            aria-label={hud.skillReady ? `Cast ${hud.skillName}` : `${hud.skillName}, ready in ${hud.skillCooldownRemaining.toFixed(1)} seconds`}
            title={hud.skillName} onClick={blur(onCastSkill)}
            style={{ '--skill-glow': `${hud.skillColorHex}aa`, borderColor: hud.skillReady ? '#fde68a' : 'rgba(185,203,230,.55)' } as CSSProperties}
            className={`relative w-[4.5rem] h-[4.5rem] rounded-full cursor-pointer disabled:cursor-default
              grid place-items-center border-[3px] transition-transform active:scale-95
              ${hud.skillReady ? 'animate-skill-ready' : ''}`}
            >
            <span aria-hidden="true" className="absolute inset-0 rounded-full"
              style={{
                background: `conic-gradient(${hud.skillColorHex} ${skillChargePct}%, rgba(10,25,55,.72) ${skillChargePct}%)`,
              }} />
            <span aria-hidden="true" className="absolute inset-[5px] rounded-full bg-[#fff3d6]/95 border border-[#d99a4e]/60 overflow-hidden">
              {signatureSkillId && (
                <GameIcon id={signatureSkillId}
                  className={`absolute inset-0 w-full h-full rounded-full ${hud.skillReady ? '' : 'opacity-55 saturate-50'}`}
                  fallback={(
                    <span className="absolute inset-0 grid place-items-center">
                      <SkillBurstIconSvg colorHex={hud.skillReady ? hud.skillColorHex : '#8898be'} className="w-8 h-8" />
                    </span>
                  )} />
              )}
            </span>
            {!signatureSkillId && (
              <span className="relative flex flex-col items-center leading-none">
                <SkillBurstIconSvg colorHex={hud.skillReady ? hud.skillColorHex : '#8898be'} className="w-8 h-8" />
              </span>
            )}
            {!hud.skillReady && (
              <span className="ui-num absolute inset-x-0 bottom-1.5 text-center text-[12px] leading-none"
                style={{ textShadow: '0 1px 3px rgba(0,0,0,.9), 0 0 6px rgba(0,0,0,.7)' }}>
                {hud.skillCooldownRemaining.toFixed(1)}
              </span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
