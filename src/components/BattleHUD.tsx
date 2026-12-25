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
 * Minimal icon HUD: slim top bar + round skill button, character palette.
 * Only HP / wave / gold / level numbers show; controls are icons with
 * aria-label + title and 44px touch targets.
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
            <p className="ui-num text-[11px] uppercase tracking-[0.2em] text-[#ffd23e]">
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

      {/* Slim top bar */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 px-2 pt-2 sm:px-4 sm:pt-3">
        <div className="mx-auto flex max-w-[1280px] items-center gap-1.5 sm:gap-2">
          {/* Player */}
          <div className="ui-bar pointer-events-auto flex items-center gap-2 pl-1.5 pr-3 py-1.5 min-w-0">
            <div className="relative shrink-0">
              <GameIcon id={`char_${hud.selectedCharacterId}`} className="w-9 h-9 rounded-full"
                fallback={<PlushPortraitSvg spritelingId={hud.selectedCharacterId}
                  bodyColor={customization.bodyColor} faceColor={customization.faceColor}
                  costumeColor={customization.costumeColor} eyeColor={customization.eyeColor}
                  costume={customization.costume} expression={customization.expression}
                  className="w-9 h-9" />} />
              <span data-testid="player-level-badge" title={`Level ${hud.level}`}
                className="absolute -bottom-1 -right-2 rounded-full bg-[#ffd23e] px-1 text-[9px] font-extrabold leading-tight text-[#5c2e00] tabular-nums shadow">
                {hud.level}
              </span>
            </div>
            <div className="w-[92px] sm:w-[150px]">
              <div className="flex items-center justify-between gap-1 leading-none">
                <span className="inline-flex items-center gap-1 ui-num text-[11px]" title="Gold">
                  <GoldCoinIcon className="w-4 h-4" />
                  <span data-testid="gold-text">{hud.gold}</span>
                  {goldPop && <span className="text-[10px] text-[#fff29c]">{goldPop}</span>}
                </span>
                <span data-testid="player-hp-text" className="ui-num text-[11px]" title="HP">
                  {hud.playerHp}/{hud.playerMaxHp}
                </span>
              </div>
              <div className="ui-track mt-1" role="img" aria-label={`Health ${hud.playerHp} of ${hud.playerMaxHp}`}>
                <div className="absolute inset-y-0 left-0 bg-[#f6b33c] transition-[width] duration-300"
                  style={{ width: `${Math.max(playerGhostPct, playerPct)}%` }} />
                <div className="ui-fill relative" style={{
                  width: `${playerPct}%`,
                  background: lowHp ? '#e53945' : 'linear-gradient(180deg,#8ff0a8,#35b558)',
                }} />
              </div>
              <div className="mt-1 h-1 rounded-full overflow-hidden bg-black/35" title={`XP ${hud.xp}/${hud.xpToNextLevel}`}>
                <div data-testid="player-xp-bar" className="h-full bg-[#5cb8ff] transition-[width] duration-150"
                  style={{ width: `${xpPct}%` }} />
              </div>
            </div>
          </div>

          {/* Wave (desktop center) */}
          <div className="ui-bar pointer-events-auto hidden sm:flex items-center gap-2.5 px-3.5 py-2 mx-auto">
            <span className="inline-flex items-center gap-1.5" title={hud.isBossWave ? 'Boss wave' : 'Wave'}>
              <UiIcon name={hud.isBossWave ? 'crown' : 'wave'} className="w-5 h-5 text-[#ffd23e]" />
              <span data-testid="wave-text" className="ui-num text-lg leading-none">{hud.waveNumber}</span>
              <span className="ui-num text-xs opacity-75">{hud.endlessMode ? `/ ${hud.nextBossWave}` : `/ ${hud.totalWaves}`}</span>
            </span>
            <span className="flex items-center gap-1.5 w-[130px]" title="Enemies left">
              <ShadowlingBlobSvg className="w-5 h-5 shrink-0" />
              <span className="ui-track flex-1">
                <span className="absolute inset-y-0 left-0 bg-[#f09eff] transition-[width] duration-300"
                  style={{ width: `${Math.max(enemyGhostPct, enemyPct)}%` }} />
                <span className="ui-fill relative block" style={{ width: `${enemyPct}%`, background: '#9b4dff' }} />
              </span>
              <span data-testid="enemy-hp-text" className="ui-num text-xs">{hud.enemiesRemaining}</span>
            </span>
          </div>

          {/* Controls */}
          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0 ml-auto sm:ml-0">
            <button type="button" tabIndex={-1} data-testid="hud-bag-button"
              aria-label={`Open gear, ${equippedCount} of 5 equipped`} title="Gear"
              onClick={blur(onOpenInventory)} className="ui-btn relative">
              <UiIcon name="bag" />
              <span className="ui-badge">{equippedCount}</span>
            </button>
            <button type="button" tabIndex={-1}
              aria-label={`Game speed ${hud.speedMultiplier}x, tap to change`} title="Speed"
              onClick={blur(onCycleSpeed)} className="ui-btn ui-num text-[#ffd23e]">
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
              onClick={blur(onOpenSettings)} className="ui-btn hud-settings-desktop">
              <UiIcon name="gear" />
            </button>
            <button type="button" tabIndex={-1} aria-label="Pause game" title="Pause"
              onClick={blur(onTogglePause)} className="ui-btn">
              <UiIcon name="pause" />
            </button>
          </div>
        </div>

        {/* Mobile wave row */}
        <div className="mt-1.5 flex items-center sm:hidden">
          <div className="ui-bar pointer-events-auto flex items-center gap-2 px-3 py-1.5">
            <span className="inline-flex items-center gap-1" title="Wave">
              <UiIcon name={hud.isBossWave ? 'crown' : 'wave'} className="w-4 h-4 text-[#ffd23e]" />
              <span className="ui-num text-sm leading-none">{hud.waveNumber}</span>
            </span>
            <ShadowlingBlobSvg className="w-4 h-4 shrink-0" />
            <span className="ui-track w-20">
              <span className="ui-fill block" style={{ width: `${enemyPct}%`, background: '#9b4dff' }} />
            </span>
            <span className="ui-num text-xs" title="Enemies left">{hud.enemiesRemaining}</span>
            {activeSynergies.map((syn) => (
              <span key={syn.id} title={syn.activeLabel} aria-label={syn.activeLabel}
                className="w-2.5 h-2.5 rounded-full ring-1 ring-white/60"
                style={{ backgroundColor: syn.colorHex }} />
            ))}
          </div>
          <button type="button" tabIndex={-1} data-testid="hud-settings-button-mobile"
            aria-label="Buka pengaturan" title="Pengaturan"
            onClick={blur(onOpenSettings)} className="ui-btn pointer-events-auto ml-auto">
            <UiIcon name="gear" />
          </button>
        </div>

        {activeSynergies.length > 0 && (
          <div className="mt-1.5 hidden sm:flex justify-center gap-1.5">
            {activeSynergies.map((syn) => (
              <span key={syn.id} title={syn.activeLabel}
                className="ui-chip !py-0.5 text-[11px]" style={{ color: syn.colorHex }}>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: syn.colorHex }} />
                {syn.count}
              </span>
            ))}
          </div>
        )}

        {hud.boss && (
          <div data-testid="boss-hp-bar" className="ui-bar pointer-events-auto mx-auto mt-2 max-w-[520px] px-4 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="ui-title text-sm truncate inline-flex items-center gap-1.5">
                <UiIcon name="crown" className="w-4 h-4 text-[#ffd23e] shrink-0" />
                {hud.boss.name}
              </span>
              <span className="ui-num text-xs shrink-0">{hud.boss.hp}/{hud.boss.maxHp}</span>
            </div>
            <div className="ui-track mt-1 !h-2.5 relative">
              <div className="ui-fill" style={{ width: `${bossPct}%`, background: 'linear-gradient(180deg,#ff8ac4,#ff4c98)' }} />
              <div className="absolute inset-y-0 left-[35%] w-0.5 bg-white/60" />
              <div className="absolute inset-y-0 left-[65%] w-0.5 bg-white/60" />
            </div>
          </div>
        )}
      </div>

      {/* Round skill button */}
      {showSkillControls && (
        <div className="pointer-events-auto fixed bottom-4 right-3 sm:bottom-5 sm:right-5 z-20 flex items-end gap-2 pb-[max(env(safe-area-inset-bottom),var(--bottom-padding,0px))]">
          <button type="button" tabIndex={-1} data-testid="skill-auto-toggle"
            aria-pressed={hud.skillAutoCast}
            aria-label={hud.skillAutoCast ? 'Auto skill on, tap to turn off' : 'Auto skill off, tap to turn on'}
            title="Auto skill" onClick={blur(onToggleSkillAuto)}
            className={`ui-btn !rounded-full relative ${hud.skillAutoCast ? 'ui-btn-accent' : 'opacity-90'}`}>
            <UiIcon name="auto" />
            {hud.skillAutoCast && (
              <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-[#5ee06e] ring-2 ring-white/70" aria-hidden="true" />
            )}
          </button>
          <button type="button" tabIndex={-1} data-testid="skill-cast-button"
            disabled={!hud.skillReady}
            aria-label={hud.skillReady ? `Cast ${hud.skillName}` : `${hud.skillName}, ready in ${hud.skillCooldownRemaining.toFixed(1)} seconds`}
            title={hud.skillName} onClick={blur(onCastSkill)}
            style={{ '--skill-glow': `${hud.skillColorHex}aa`, borderColor: hud.skillReady ? '#fff3c4' : 'rgba(255,255,255,.45)' } as CSSProperties}
            className={`relative w-[4.5rem] h-[4.5rem] rounded-full cursor-pointer disabled:cursor-default
              grid place-items-center border-[3px] transition-transform active:scale-95
              ${hud.skillReady ? 'animate-skill-ready' : ''}`}
            >
            <span aria-hidden="true" className="absolute inset-0 rounded-full"
              style={{
                background: `conic-gradient(${hud.skillColorHex} ${skillChargePct}%, rgba(10,25,55,.72) ${skillChargePct}%)`,
              }} />
            <span aria-hidden="true" className="absolute inset-[5px] rounded-full bg-[#10294f]/92 border border-white/25 overflow-hidden">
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
