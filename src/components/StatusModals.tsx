import { GamePhase, type HudSnapshot } from '../game/types';
import { UiIcon, uiPalette } from './Icons';
import { GoldCoinIcon } from './ItemIcons';
import { useDialogFocus } from './useDialogFocus';

interface StatusModalsProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onOpenSettings: () => void;
  onChooseReward: (rewardId: string, openShop: boolean) => void;
}

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function StatusModals({ hud, onResume, onRestart, onMainMenu, onOpenSettings, onChooseReward }: StatusModalsProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(hud.phase);
  const scope = {
    className: 'ui-scope fixed inset-0 z-30 flex items-center justify-center bg-[#0a1a38]/70 p-3 sm:p-4',
    style: uiPalette(hud.selectedCharacterId),
  };

  if (hud.phase === GamePhase.PAUSED) {
    return (
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Game paused" {...scope}>
        <div className="ui-panel w-full max-w-[320px] p-4 text-center">
          <div className="flex items-center justify-center gap-2">
            <UiIcon name="pause" className="w-6 h-6 text-[#ffd23e]" />
            <h2 className="ui-title text-2xl">Paused</h2>
          </div>
          <div className="mt-2 flex items-center justify-center gap-1.5">
            <span className="ui-chip" title="Wave"><UiIcon name="wave" className="w-3.5 h-3.5" />{hud.waveNumber}</span>
            <span className="ui-chip" title="Level"><UiIcon name="star" className="w-3.5 h-3.5" />{hud.level}</span>
            <span className="ui-chip" title="Gold"><GoldCoinIcon className="w-[1.15rem] h-[1.15rem]" />{hud.gold}</span>
          </div>
          <div className="mt-4 flex items-center justify-center gap-2">
            <button type="button" onClick={onRestart} className="ui-btn"
              aria-label="Restart run" title="Restart">
              <UiIcon name="restart" />
            </button>
            <button type="button" onClick={onResume} className="ui-btn ui-btn-primary !min-w-[4.5rem] !min-h-[3.5rem]"
              aria-label="Resume game" title="Resume">
              <UiIcon name="play" className="w-7 h-7" />
            </button>
            <button type="button" onClick={onMainMenu} className="ui-btn"
              aria-label="Main menu" title="Main menu">
              <UiIcon name="home" />
            </button>
            <button type="button" onClick={onOpenSettings} className="ui-btn"
              data-testid="pause-settings-button"
              aria-label="Buka pengaturan" title="Pengaturan">
              <UiIcon name="gear" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === GamePhase.WAVE_REWARD) {
    return (
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Wave cleared reward" {...scope}>
        <div className="ui-panel w-full max-w-[460px] p-4 max-h-[92dvh] overflow-y-auto no-scrollbar">
          <div className="flex items-center justify-center gap-2">
            <UiIcon name="trophy" className="w-6 h-6 text-[#ffd23e]" />
            <h2 className="ui-title text-2xl">Wave {hud.waveNumber}</h2>
            <span className="ui-chip" title="Gold bonus"><GoldCoinIcon className="w-[1.15rem] h-[1.15rem]" />+{hud.rewardGoldBonus}</span>
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {hud.rewardOptions.map((option) => (
              <div key={option.id} className="ui-card !items-stretch !justify-start px-3 py-2.5 cursor-default">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="ui-title text-base truncate">{option.name}</span>
                  <span className="ui-num text-sm text-[#8ff0a8] whitespace-nowrap">{option.effectLabel}</span>
                </div>
                <p className="text-[11px] text-[#dceeff]/85 leading-snug">{option.description}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => onChooseReward(option.id, true)}
                    className="ui-btn ui-btn-primary flex-1"
                    aria-label={`Take ${option.name} and visit shop`} title="Take & shop">
                    <UiIcon name="shop" />
                  </button>
                  <button type="button" onClick={() => onChooseReward(option.id, false)} className="ui-btn flex-1"
                    aria-label={`Take ${option.name} and go to next wave`} title="Next wave">
                    <UiIcon name="next" />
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
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true"
        aria-label={isVictory ? 'Victory' : 'Defeat'} {...scope}>
        <div className="ui-panel w-full max-w-[400px] p-4 text-center max-h-[92dvh] overflow-y-auto no-scrollbar">
          <div className="flex items-center justify-center gap-2">
            <UiIcon name={isVictory ? 'trophy' : 'skull'}
              className={`w-7 h-7 ${isVictory ? 'text-[#ffd23e]' : 'text-[#ff8fa3]'}`} />
            <h2 className="ui-title text-3xl">{isVictory ? 'Victory' : 'Game Over'}</h2>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5">
            <span className="ui-chip justify-center !py-1.5" title="Wave reached">
              <UiIcon name="wave" className="w-4 h-4 text-[#ffd23e]" />{hud.waveNumber}
            </span>
            <span className="ui-chip justify-center !py-1.5" title="Score">
              <UiIcon name="star" className="w-4 h-4 text-[#ffd23e]" />{hud.stats.score}
            </span>
            <span className="ui-chip justify-center !py-1.5" title="Level">
              <UiIcon name="sparkles" className="w-4 h-4 text-[#8ff0a8]" />{hud.level}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-1.5 text-left">
            <span className="ui-chip justify-between" title="Highest wave">
              <UiIcon name="wave" className="w-4 h-4 opacity-80" />{hud.records.highestWave}
            </span>
            <span className="ui-chip justify-between" title="Best score">
              <UiIcon name="star" className="w-4 h-4 opacity-80" />{hud.records.bestScore}
            </span>
            <span className="ui-chip justify-between" title="Enemies defeated (all time)">
              <UiIcon name="swords" className="w-4 h-4 opacity-80" />{hud.records.totalEnemiesDefeated}
            </span>
            <span className="ui-chip justify-between" title="Bosses defeated">
              <UiIcon name="crown" className="w-4 h-4 opacity-80" />{hud.records.totalBossesDefeated}
            </span>
            <span className="ui-chip justify-between col-span-2" title="Best survival time">
              <UiIcon name="clock" className="w-4 h-4 opacity-80" />{formatDuration(hud.records.bestSurvivalSeconds)}
            </span>
          </div>

          <div className="mt-4 flex items-center justify-center gap-2">
            <button type="button" onClick={onMainMenu} className="ui-btn"
              aria-label="Main menu" title="Main menu">
              <UiIcon name="home" />
            </button>
            <button type="button" data-start="true" onClick={onRestart}
              className="ui-btn ui-btn-primary !min-w-[4.5rem] !min-h-[3.5rem]"
              aria-label={isVictory ? 'Play again' : 'Try again'} title={isVictory ? 'Play again' : 'Try again'}>
              <UiIcon name="restart" className="w-7 h-7" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
