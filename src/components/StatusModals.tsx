import { GamePhase, type HudSnapshot } from '../game/types';
import { CoinIconSvg, PlayIconSvg } from './Icons';
import { ShopIconSvg } from './ItemIcons';
import { useDialogFocus } from './useDialogFocus';

interface StatusModalsProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onChooseReward: (rewardId: string, openShop: boolean) => void;
}

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function StatusModals({
  hud,
  onResume,
  onRestart,
  onMainMenu,
  onChooseReward,
}: StatusModalsProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(hud.phase);
  if (hud.phase === GamePhase.PAUSED) {
    return (
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Game paused"
        className="fixed inset-0 z-30 flex items-center justify-center bg-[#101627]/72 p-4"
      >
        <div className="w-full max-w-[360px] rounded-2xl bg-[#1d253d] border border-[#ffd15c]/60 p-6 text-center shadow-[0_14px_38px_rgba(0,0,0,0.65)]">
          <h2 className="font-display text-2xl font-bold text-[#f7f4ec]">Paused</h2>
          <p className="mt-1 text-xs text-[#aebad6] tabular-nums">
            Wave {hud.waveNumber} · Lv.{hud.level} · {hud.gold} Gold
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="min-h-[48px] w-full flex items-center justify-center gap-2 rounded-xl bg-[#5cd66e] hover:bg-[#70e381] text-[#102419] font-display font-bold tracking-wide cursor-pointer"
            >
              <PlayIconSvg className="w-4 h-4" />
              Resume
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="min-h-[44px] w-full rounded-xl bg-[#2a3556] hover:bg-[#38466f] text-[#f4f7ff] font-semibold text-sm border border-[#566999]/50 cursor-pointer"
            >
              Restart Run
            </button>
            <button
              type="button"
              onClick={onMainMenu}
              className="min-h-[44px] w-full rounded-xl bg-transparent hover:bg-[#ffffff]/8 text-[#aebad6] font-semibold text-sm cursor-pointer"
            >
              Main Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === GamePhase.WAVE_REWARD) {
    return (
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Wave cleared reward"
        className="fixed inset-0 z-30 flex items-center justify-center bg-[#101627]/72 p-3 sm:p-4"
      >
        <div className="w-full max-w-[480px] rounded-2xl bg-[#1d253d] border border-[#ffd15c]/70 p-5 sm:p-6 shadow-[0_14px_38px_rgba(0,0,0,0.65)] max-h-[92dvh] overflow-y-auto no-scrollbar">
          <div className="text-center">
            <p className="text-xs uppercase tracking-widest text-[#ffd15c] font-bold">
              Wave {hud.waveNumber} Cleared
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#f7f4ec]">
              Choose a Boon
            </h2>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-bold text-[#ffd15c] tabular-nums">
              <CoinIconSvg className="w-4 h-4" />+{hud.rewardGoldBonus} Gold Bonus
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-2.5">
            {hud.rewardOptions.map((option) => (
              <div
                key={option.id}
                className="rounded-xl bg-[#27314f] border border-[#586d9e]/65 p-3.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-base font-bold text-[#f7f4ec]">
                    {option.name}
                  </span>
                  <span className="text-xs font-bold text-[#5cd66e] whitespace-nowrap">
                    {option.effectLabel}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#b8c6e3]">{option.description}</p>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onChooseReward(option.id, true)}
                    className="min-h-[40px] flex-1 rounded-lg bg-[#ffd15c] hover:bg-[#ffdc7c] text-[#241905] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShopIconSvg className="w-4 h-4" />
                    Take &amp; Visit Shop
                  </button>
                  <button
                    type="button"
                    onClick={() => onChooseReward(option.id, false)}
                    className="min-h-[40px] px-3.5 rounded-lg bg-[#344269] hover:bg-[#435587] text-[#f4f7ff] text-xs font-bold cursor-pointer"
                  >
                    Next Wave
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === GamePhase.VICTORY || hud.phase === GamePhase.DEFEAT) {
    const isVictory = hud.phase === GamePhase.VICTORY;
    return (
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={isVictory ? 'Victory' : 'Defeat'}
        className="fixed inset-0 z-30 flex items-center justify-center bg-[#101627]/78 p-4"
      >
        <div
          className={`w-full max-w-[420px] rounded-2xl bg-[#1d253d] border p-5 sm:p-6 text-center shadow-[0_14px_38px_rgba(0,0,0,0.68)] ${
            isVictory ? 'border-[#ffd15c]/80' : 'border-[#ff6b81]/75'
          }`}
        >
          <p
            className={`text-xs uppercase tracking-widest font-bold ${
              isVictory ? 'text-[#ffd15c]' : 'text-[#ff7d92]'
            }`}
          >
            {isVictory ? 'Arena Conquered' : 'Defeated'}
          </p>
          <h2 className="mt-1 font-display text-3xl font-bold text-[#f7f4ec]">
            {isVictory ? 'Victory' : 'Game Over'}
          </h2>

          <div className="mt-4 grid grid-cols-3 gap-2 border-y border-[#344269] py-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#9db0d6]">Wave</div>
              <div className="text-lg font-bold tabular-nums text-[#f7f4ec]">
                {hud.waveNumber}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#9db0d6]">Score</div>
              <div className="text-lg font-bold tabular-nums text-[#ffd15c]">
                {hud.stats.score}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#9db0d6]">Level</div>
              <div className="text-lg font-bold tabular-nums text-[#5cd66e]">
                {hud.level}
              </div>
            </div>
          </div>

          <div className="mt-3 rounded-xl bg-[#171e33] border border-[#2f3c61] p-3 text-left text-[11px] text-[#c7d2eb] space-y-1 tabular-nums">
            <div className="text-[10px] uppercase tracking-wider text-[#ffd15c] font-bold mb-1">
              Permanent Records
            </div>
            <div className="flex justify-between">
              <span>Highest Wave</span>
              <span className="font-bold text-[#f7f4ec]">{hud.records.highestWave}</span>
            </div>
            <div className="flex justify-between">
              <span>Best Score</span>
              <span className="font-bold text-[#ffd15c]">{hud.records.bestScore}</span>
            </div>
            <div className="flex justify-between">
              <span>Enemies Defeated (All Time)</span>
              <span className="font-bold text-[#f7f4ec]">{hud.records.totalEnemiesDefeated}</span>
            </div>
            <div className="flex justify-between">
              <span>Bosses Defeated</span>
              <span className="font-bold text-[#ff8ac4]">{hud.records.totalBossesDefeated}</span>
            </div>
            <div className="flex justify-between">
              <span>Best Survival Time</span>
              <span className="font-bold text-[#5cd66e]">
                {formatDuration(hud.records.bestSurvivalSeconds)}
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="min-h-[48px] w-full rounded-xl bg-[#5cd66e] hover:bg-[#70e381] text-[#102419] font-display font-bold tracking-wider cursor-pointer"
            >
              {isVictory ? 'Play Again' : 'Try Again'}
            </button>
            <button
              type="button"
              onClick={onMainMenu}
              className="min-h-[44px] w-full rounded-xl bg-[#2a3556] hover:bg-[#38466f] text-[#f4f7ff] font-semibold text-sm border border-[#566999]/50 cursor-pointer"
            >
              Main Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
