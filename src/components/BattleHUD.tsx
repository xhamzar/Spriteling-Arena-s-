import { useEffect, useState, type CSSProperties } from 'react';
import type { CharacterCustomization } from '../game/data/customization';
import { GamePhase, type FloatingDamageEvent, type HudSnapshot } from '../game/types';
import {
  CoinIconSvg,
  PauseIconSvg,
  VolumeOffIconSvg,
  VolumeOnIconSvg,
} from './Icons';
import { BagIconSvg } from './ItemIcons';
import { PlushPortraitSvg, ShadowlingBlobSvg } from './PlushPortraitSvg';

export interface ImpactFlashState {
  colorHex: string;
  intensity: number;
  seq: number;
}

const SPEEDLINE_ANGLES = Array.from({ length: 20 }, (_, i) => i * 18 + (i % 2 === 0 ? 0 : 4));

function SkillBurstIconSvg({ colorHex }: { colorHex: string }) {
  return (
    <svg viewBox="0 0 28 28" className="w-6 h-6 shrink-0" aria-hidden="true">
      <path
        d="M14 1.5l3.1 8.4L25.5 14l-8.4 3.1L14 26.5l-3.1-9.4L2.5 14l8.4-4.1L14 1.5z"
        fill={colorHex}
        stroke="#fff8ea"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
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
  onOpenInventory: () => void;
  onCastSkill: () => void;
  onToggleSkillAuto: () => void;
}

export function BattleHUD({
  hud,
  customization,
  floatingDamages,
  impactFlash,
  onTogglePause,
  onCycleSpeed,
  onToggleMute,
  onOpenInventory,
  onCastSkill,
  onToggleSkillAuto,
}: BattleHUDProps) {
  const playerPct = Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100));
  const xpPct = Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNextLevel)) * 100));
  const enemyPct = Math.max(
    0,
    Math.min(100, (hud.activeEnemyHp / Math.max(1, hud.activeEnemyMaxHp)) * 100),
  );
  const bossPct = hud.boss
    ? Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))
    : 0;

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
  const skillChargePct =
    hud.skillCooldownMax > 0
      ? Math.max(0, Math.min(100, (1 - hud.skillCooldownRemaining / hud.skillCooldownMax) * 100))
      : 100;
  const showSkillControls =
    hud.phase === GamePhase.BATTLE ||
    hud.phase === GamePhase.BOSS_BATTLE ||
    hud.phase === GamePhase.PAUSED;

  return (
    <>
      {/* Screen Impact Flash & Anime Radial Speedlines (no backdrop-filter) */}
      {impactFlash && (
        <div
          key={impactFlash.seq}
          aria-hidden="true"
          data-testid="skill-impact-flash"
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
        >
          <div
            className="absolute inset-0 animate-skill-flash"
            style={{
              background: `radial-gradient(circle at 50% 48%, rgba(255,255,255,${Math.min(0.68, impactFlash.intensity * 0.56)}) 0%, ${impactFlash.colorHex}66 36%, transparent 74%)`,
            }}
          />
          {impactFlash.intensity >= 0.7 && (
            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 h-full w-full animate-skill-speedlines"
            >
              <g transform="translate(500 500)">
                {SPEEDLINE_ANGLES.map((angle, idx) => {
                  const inner = idx % 2 === 0 ? 255 : 295;
                  const halfW = idx % 2 === 0 ? 11 : 7;
                  return (
                    <polygon
                      key={angle}
                      points={`${inner},${-halfW * 0.15} 720,${-halfW} 720,${halfW} ${inner},${halfW * 0.15}`}
                      transform={`rotate(${angle})`}
                      fill={idx % 3 === 0 ? '#fffdf5' : impactFlash.colorHex}
                      opacity={idx % 2 === 0 ? 0.65 : 0.42}
                    />
                  );
                })}
              </g>
            </svg>
          )}
        </div>
      )}

      {/* Subtle critical low-HP peripheral vignette */}
      {lowHp && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10"
          style={{ boxShadow: 'inset 0 0 90px rgba(217, 45, 58, 0.45)' }}
        />
      )}

      {/* Boss Intro Banner */}
      {hud.boss && hud.boss.introTimer > 0 && (
        <div
          aria-live="assertive"
          className="pointer-events-none fixed inset-x-0 top-[26%] z-20 flex flex-col items-center px-4 text-center"
        >
          <div className="rounded-2xl bg-[#1a132c]/92 border-2 border-[#ff5eb4] px-6 py-3 shadow-[0_10px_30px_rgba(20,5,30,0.6)]">
            <p className="text-[11px] uppercase tracking-[0.25em] font-bold text-[#ffca4a]">
              Wave {hud.waveNumber} Boss
            </p>
            <h2 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-[#fff7eb]">
              {hud.boss.name}
            </h2>
            <p className="text-xs text-[#f2c4e2]">{hud.boss.title}</p>
          </div>
        </div>
      )}

      {/* Dramatic Signature Skill Callout Banner (lower-center clear of Boss HUD & 3D impact) */}
      {hud.skillBannerName && (
        <div
          key={hud.skillBannerName}
          aria-live="polite"
          data-testid="skill-banner"
          className="pointer-events-none fixed inset-x-0 bottom-[122px] sm:bottom-7 z-20 flex justify-center px-4"
        >
          <div
            className="animate-skill-banner relative flex items-center gap-2.5 rounded-xl bg-[#151b30]/95 border-2 px-4 py-1.5 sm:px-7 sm:py-2.5 shadow-[0_10px_30px_rgba(8,10,24,0.72)]"
            style={{
              borderColor: hud.skillBannerColorHex,
              boxShadow: `0 0 26px ${hud.skillBannerColorHex}88, 0 10px 28px rgba(8,10,24,0.75)`,
            }}
          >
            <SkillBurstIconSvg colorHex={hud.skillBannerColorHex} />
            <div className="leading-none">
              <p
                className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-[0.26em]"
                style={{ color: hud.skillBannerColorHex }}
              >
                Ultimate Skill
              </p>
              <p className="mt-0.5 font-display text-base sm:text-2xl font-bold uppercase tracking-wide text-[#fff8ee] hud-text-shadow">
                {hud.skillBannerName}!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Floating combat damage numbers layer */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
        {floatingDamages.map((dmg) => (
          <div
            key={dmg.id}
            style={{ left: `${dmg.screenX}px`, top: `${dmg.screenY}px` }}
            className={`absolute animate-float-damage font-bold tabular-nums hud-text-shadow ${
              dmg.isHeal
                ? 'text-[#6bf09a] text-base sm:text-lg'
                : dmg.isPlayerHurt
                  ? 'text-[#ff5c72] text-lg'
                  : dmg.isCrit
                    ? 'text-[#ffe066] text-2xl'
                    : 'text-[#fff7eb] text-base'
            }`}
          >
            {dmg.isHeal ? `+${dmg.amount}` : dmg.isCrit ? `${dmg.amount}!` : dmg.amount}
          </div>
        ))}
      </div>

      {/* Compact Perimeter HUD */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 px-2 pt-2 sm:px-4 sm:pt-3">
        <div className="mx-auto flex max-w-[1280px] items-start justify-between gap-1.5 sm:gap-2">
          {/* Top-Left Cluster: Player, Level, HP, XP, Gold */}
          <div className="flex items-center gap-2 rounded-xl bg-[#1d253d]/94 border border-[#566999]/70 px-2 py-1.5 sm:px-2.5 sm:py-2 shadow-[0_4px_12px_rgba(10,16,32,0.45)] min-w-0 max-w-[54%] sm:max-w-none">
            <div className="relative shrink-0 rounded-lg bg-[#2a3859] border border-[#5cd66e]/65 p-0.5">
              <PlushPortraitSvg
                spritelingId={hud.selectedCharacterId}
                bodyColor={customization.bodyColor}
                faceColor={customization.faceColor}
                costumeColor={customization.costumeColor}
                eyeColor={customization.eyeColor}
                costume={customization.costume}
                expression={customization.expression}
                className="w-8 h-8 sm:w-10 sm:h-10"
              />
              <span
                data-testid="player-level-badge"
                className="absolute -bottom-1.5 -right-1.5 rounded-md bg-[#ffd15c] px-1 text-[9px] sm:text-[10px] font-extrabold leading-tight text-[#241905] tabular-nums shadow"
              >
                Lv.{hud.level}
              </span>
            </div>

            <div className="min-w-[92px] sm:min-w-[158px]">
              <div className="flex items-baseline justify-between gap-1.5 leading-none">
                <span className="font-display text-xs sm:text-sm font-bold text-[#f9f2e4] truncate">
                  {hud.playerName}
                </span>
                <span
                  data-testid="player-hp-text"
                  className="text-[10px] sm:text-xs font-bold tabular-nums text-[#f9f2e4] shrink-0"
                >
                  {hud.playerHp}/{hud.playerMaxHp}
                </span>
              </div>

              {/* HP bar */}
              <div className="relative mt-1 h-2.5 w-full overflow-hidden rounded-sm bg-[#121626] border border-[#ffffff]/12">
                <div
                  className="absolute inset-y-0 left-0 bg-[#f6b33c] transition-[width] duration-300"
                  style={{ width: `${Math.max(playerGhostPct, playerPct)}%` }}
                />
                <div
                  className="relative h-full transition-[width] duration-100"
                  style={{
                    width: `${playerPct}%`,
                    backgroundColor: lowHp ? '#e53945' : '#5cd66e',
                  }}
                />
              </div>

              {/* XP bar */}
              <div className="relative mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-[#121626]">
                <div
                  data-testid="player-xp-bar"
                  className="h-full bg-[#5cb8ff] transition-[width] duration-150"
                  style={{ width: `${xpPct}%` }}
                />
              </div>

              <div className="mt-1 flex items-center gap-1.5 text-[10px] sm:text-[11px] leading-none text-[#dbe4f8]">
                <span className="relative inline-flex items-center gap-1 font-bold tabular-nums text-[#ffd15c]">
                  <CoinIconSvg className="w-3.5 h-3.5" />
                  <span data-testid="gold-text">{hud.gold}</span>
                  {goldPop && (
                    <span className="ml-0.5 text-[10px] font-extrabold text-[#fff29c]">
                      {goldPop}
                    </span>
                  )}
                </span>
                <span aria-hidden="true" className="text-[#6979a3]">·</span>
                <span className="hidden sm:inline truncate text-[#b9c8e8]">
                  {hud.xp}/{hud.xpToNextLevel} XP
                </span>
                <span aria-hidden="true" className="hidden sm:inline text-[#6979a3]">·</span>
                <span data-testid="combat-status" className="truncate text-[#d9e4ff]">
                  {hud.combatStatus}
                </span>
              </div>
            </div>
          </div>

          {/* Top-Center Cluster (Desktop): Wave & Enemy / Boss */}
          <div className="hidden sm:flex flex-col items-center rounded-xl bg-[#1d253d]/92 border border-[#566999]/65 px-4 py-2 shadow-[0_4px_12px_rgba(10,16,32,0.45)] min-w-[230px]">
            <div className="flex items-baseline gap-2 leading-none">
              <span className="text-[11px] uppercase tracking-widest text-[#ffd15c] font-bold">
                {hud.isBossWave ? 'Boss Wave' : 'Wave'}
              </span>
              <span
                data-testid="wave-text"
                className="font-display text-xl font-bold tabular-nums text-[#f9f2e4]"
              >
                {hud.waveNumber}
              </span>
              <span className="text-xs text-[#aebad6]">
                {hud.endlessMode ? `Boss W${hud.nextBossWave}` : `/ ${hud.totalWaves}`}
              </span>
            </div>
            <div className="mt-1.5 flex w-full items-center gap-2">
              <ShadowlingBlobSvg className="w-5 h-5 shrink-0" />
              <div className="relative h-2 flex-1 overflow-hidden rounded-sm bg-[#121626] border border-[#ffffff]/12">
                <div
                  className="absolute inset-y-0 left-0 bg-[#f09eff] transition-[width] duration-300"
                  style={{ width: `${Math.max(enemyGhostPct, enemyPct)}%` }}
                />
                <div
                  className="relative h-full bg-[#9b4dff] transition-[width] duration-100"
                  style={{ width: `${enemyPct}%` }}
                />
              </div>
              <span
                data-testid="enemy-hp-text"
                className="text-[11px] font-bold tabular-nums text-[#e5d4f7] shrink-0"
              >
                {hud.enemiesRemaining} left
              </span>
            </div>
          </div>

          {/* Top-Right Cluster: Bag, Speed, Mute, Pause */}
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-bag-button"
              aria-label="Open gear and synergies"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenInventory();
              }}
              className="relative min-h-[42px] min-w-[42px] sm:min-h-[44px] sm:px-2.5 flex items-center justify-center gap-1 rounded-xl bg-[#1d253d]/94 hover:bg-[#2a3556] border border-[#5cd66e]/65 text-[#f4f7ff] text-xs font-bold cursor-pointer"
            >
              <BagIconSvg className="w-4 h-4 text-[#5cd66e]" />
              <span className="hidden sm:inline tabular-nums">{equippedCount}/5</span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Game speed ${hud.speedMultiplier}x. Click to cycle`}
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleSpeed();
              }}
              className="min-h-[42px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] px-1.5 rounded-xl bg-[#1d253d]/94 hover:bg-[#2a3556] border border-[#566999]/70 text-[#ffd15c] text-xs sm:text-sm font-bold tabular-nums cursor-pointer"
            >
              {hud.speedMultiplier}×
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="min-h-[42px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-xl bg-[#1d253d]/94 hover:bg-[#2a3556] border border-[#566999]/70 text-[#f4f7ff] cursor-pointer"
            >
              {hud.muted ? <VolumeOffIconSvg /> : <VolumeOnIconSvg />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game"
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              className="min-h-[42px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-xl bg-[#1d253d]/94 hover:bg-[#2a3556] border border-[#566999]/70 text-[#f4f7ff] cursor-pointer"
            >
              <PauseIconSvg />
            </button>
          </div>
        </div>

        {/* Mobile Wave & Active Synergy Slim Row */}
        <div className="mt-1.5 flex sm:hidden items-center justify-between gap-2 rounded-lg bg-[#1d253d]/92 border border-[#566999]/60 px-2.5 py-1">
          <span className="font-display text-xs font-bold text-[#ffd15c] tabular-nums whitespace-nowrap">
            Wave {hud.waveNumber}
          </span>
          <div className="flex flex-1 items-center gap-1.5 min-w-0">
            <ShadowlingBlobSvg className="w-3.5 h-3.5 shrink-0" />
            <div className="relative h-1.5 flex-1 overflow-hidden rounded-sm bg-[#121626]">
              <div
                className="h-full bg-[#a259ff] transition-[width] duration-100"
                style={{ width: `${enemyPct}%` }}
              />
            </div>
            <span className="text-[10px] font-bold text-[#e5d4f7] tabular-nums whitespace-nowrap">
              {hud.enemiesRemaining} left
            </span>
          </div>
        </div>

        {/* Active Synergy Indicator Strip (compact) */}
        {activeSynergies.length > 0 && (
          <div className="mt-1.5 mx-auto flex max-w-[1280px] flex-wrap items-center gap-1.5">
            {activeSynergies.map((syn) => (
              <span
                key={syn.id}
                style={{ borderColor: syn.colorHex, color: syn.colorHex }}
                className="rounded-lg bg-[#182036]/92 border px-2 py-0.5 text-[10px] font-bold tracking-wide"
              >
                {syn.activeLabel}
              </span>
            ))}
          </div>
        )}

        {/* Dedicated Boss HP Bar when active */}
        {hud.boss && (
          <div
            data-testid="boss-hp-bar"
            className="mx-auto mt-2 max-w-[560px] rounded-xl bg-[#201433]/94 border-2 border-[#ff5eb4]/85 px-3.5 py-2 shadow-[0_8px_24px_rgba(12,4,24,0.65)]"
          >
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-display font-bold text-[#ffca4a] truncate">
                  {hud.boss.name}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#ff9fd3] whitespace-nowrap">
                  P{hud.boss.phaseNumber} · {hud.boss.phaseName}
                </span>
              </div>
              <span className="font-bold tabular-nums text-[#fff2fa] shrink-0">
                {hud.boss.hp}/{hud.boss.maxHp}
              </span>
            </div>
            <div className="relative mt-1.5 h-3 w-full overflow-hidden rounded-md bg-[#120b1f] border border-[#ffffff]/15">
              <div
                className="h-full bg-[#ff4c98] transition-[width] duration-150"
                style={{ width: `${bossPct}%` }}
              />
              {/* Phase threshold markers at 65% and 35% */}
              <div className="absolute inset-y-0 left-[35%] w-0.5 bg-[#ffffff]/60" />
              <div className="absolute inset-y-0 left-[65%] w-0.5 bg-[#ffffff]/60" />
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Right Thumb-Friendly Ultimate Skill Controls */}
      {showSkillControls && (
        <div className="pointer-events-auto fixed bottom-4 right-3 sm:bottom-5 sm:right-5 z-20 flex flex-col items-end gap-1.5 pb-[env(safe-area-inset-bottom)]">
          <button
            type="button"
            tabIndex={-1}
            data-testid="skill-auto-toggle"
            aria-pressed={hud.skillAutoCast}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSkillAuto();
            }}
            className={`min-h-[28px] rounded-lg border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
              hud.skillAutoCast
                ? 'bg-[#1a3326]/95 border-[#5cd66e] text-[#8ef09c]'
                : 'bg-[#1d253d]/92 border-[#566999]/70 text-[#b6c4e3]'
            }`}
          >
            Auto {hud.skillAutoCast ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="skill-cast-button"
            disabled={!hud.skillReady}
            aria-label={`Cast ${hud.skillName}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onCastSkill();
            }}
            style={
              {
                borderColor: hud.skillReady ? hud.skillColorHex : '#50608a',
                '--skill-glow': `${hud.skillColorHex}aa`,
              } as CSSProperties
            }
            className={`relative min-h-[60px] min-w-[132px] sm:min-w-[152px] overflow-hidden rounded-2xl border-2 px-3.5 py-2 text-left transition-transform cursor-pointer disabled:cursor-default ${
              hud.skillReady
                ? 'bg-[#1c233c]/95 animate-skill-ready active:scale-95'
                : 'bg-[#171d31]/92 opacity-90'
            }`}
          >
            {/* Cooldown / Charge progress wash */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-100"
              style={{
                width: `${skillChargePct}%`,
                background: hud.skillReady
                  ? `linear-gradient(90deg, ${hud.skillColorHex}44 0%, ${hud.skillColorHex}22 100%)`
                  : `${hud.skillColorHex}26`,
              }}
            />

            <div className="relative flex items-center gap-2.5">
              <SkillBurstIconSvg colorHex={hud.skillReady ? hud.skillColorHex : '#8898be'} />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[10px] font-extrabold uppercase tracking-[0.14em]"
                    style={{ color: hud.skillReady ? hud.skillColorHex : '#9fb0d4' }}
                  >
                    {hud.skillReady ? 'ULT READY' : `${hud.skillCooldownRemaining.toFixed(1)}s`}
                  </span>
                  <span className="hidden sm:inline rounded bg-[#0e1324]/80 border border-[#ffffff]/18 px-1 text-[9px] font-bold text-[#dbe4f8]">
                    Q
                  </span>
                </div>
                <p className="font-display text-sm sm:text-[15px] font-bold text-[#fff8ee] truncate">
                  {hud.skillShortLabel}
                </p>
              </div>
            </div>

            {/* Crisp bottom charge bar */}
            <div className="relative mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0e1324]">
              <div
                className="h-full transition-[width] duration-100"
                style={{
                  width: `${skillChargePct}%`,
                  backgroundColor: hud.skillReady ? hud.skillColorHex : '#6b85ba',
                }}
              />
            </div>
          </button>
        </div>
      )}
    </>
  );
}
