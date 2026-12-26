import { GamePhase, type HudSnapshot, type RewardOption } from '../game/types';
import type { CharacterCustomization } from '../game/data/customization';
import { UiIcon, uiPalette, type UiIconName } from './Icons';
import { GameIcon, GoldCoinIcon } from './ItemIcons';
import { EndPlushStage3D } from './EndPlushStage3D';
import { useDialogFocus } from './useDialogFocus';

interface StatusModalsProps {
  hud: HudSnapshot;
  customization: CharacterCustomization;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onOpenSettings: () => void;
  onChooseReward: (rewardId: string, openShop: boolean) => void;
}

const REWARD_ICONS: Record<RewardOption['kind'], { id: string; icon: UiIconName; color: string }> = {
  heal: { id: 'heart_marshmallow', icon: 'heart', color: '#fb4d6d' },
  damage: { id: 'atk_power', icon: 'sword', color: '#fbbf24' },
  speed: { id: 'move_speed', icon: 'gauge', color: '#38bdf8' },
  crit: { id: 'crit_chance', icon: 'sparkles', color: '#fbbf24' },
  maxHp: { id: 'max_hp', icon: 'heart', color: '#34d399' },
};

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function StatusModals({ hud, customization, onResume, onRestart, onMainMenu, onOpenSettings, onChooseReward }: StatusModalsProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(hud.phase);
  const scope = {
    className: 'ui-scope ui-overlay z-30',
    style: uiPalette(hud.selectedCharacterId),
  };

  if (hud.phase === GamePhase.PAUSED) {
    return (
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Game paused" {...scope}>
        <div className="ui-panel ui-dialog max-w-[360px]">
          <div className="ui-dialog-head">
            <span className="ui-dialog-icon !text-[#1d7fa8]" aria-hidden="true"><UiIcon name="pause" /></span>
            <h2 className="ui-dialog-title">Paused</h2>
            <span className="ui-dialog-head-actions">
              <span className="ui-chip" title="Wave">
                <UiIcon name="wave" className="w-4 h-4 text-[#1d7fa8]" />{hud.waveNumber}
              </span>
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <span className="ui-chip justify-center" title="Level">
              <UiIcon name="star" className="w-4 h-4 text-[#b5763a]" />{hud.level}
            </span>
            <span className="ui-chip justify-center" title="Gold">
              <GoldCoinIcon className="w-[1.15rem] h-[1.15rem]" />{hud.gold}
            </span>
            <span className="ui-chip justify-center" title="HP">
              <UiIcon name="heart" className="w-4 h-4 text-[#fb4d6d]" />{hud.playerHp}
            </span>
          </div>
          <div className="mt-4 flex items-center justify-center gap-2">
            <button type="button" onClick={onMainMenu} className="ui-btn ui-btn-blue"
              aria-label="Main menu" title="Main menu">
              <UiIcon name="home" />
            </button>
            <button type="button" onClick={onRestart} className="ui-btn"
              aria-label="Restart run" title="Restart">
              <UiIcon name="restart" />
            </button>
            <button type="button" onClick={onResume} className="ui-btn ui-btn-primary !min-w-[4.5rem] !min-h-[3.5rem]"
              aria-label="Resume game" title="Resume">
              <UiIcon name="play" className="w-7 h-7" />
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
        <div className="ui-panel ui-dialog max-w-[520px]">
          <div className="ui-dialog-head">
            <span className="ui-dialog-icon" aria-hidden="true"><UiIcon name="trophy" /></span>
            <h2 className="ui-dialog-title">Rewards</h2>
            <span className="ui-dialog-head-actions">
              <span className="ui-chip" title="Wave cleared">
                <UiIcon name="wave" className="w-4 h-4 text-[#1d7fa8]" />{hud.waveNumber}
              </span>
              <span className="ui-chip" title="Gold bonus">
                <GoldCoinIcon className="w-[1.15rem] h-[1.15rem]" />+{hud.rewardGoldBonus}
              </span>
            </span>
          </div>
          <div className="ui-dialog-scroll">
            <div className="flex flex-col gap-2">
              {hud.rewardOptions.map((option) => {
                const rewardIcon = REWARD_ICONS[option.kind];
                return (
                  <div key={option.id} className="ui-card reward-row">
                    <span className="reward-icon" aria-hidden="true" style={{ color: rewardIcon.color }}>
                      <GameIcon id={rewardIcon.id} className="w-full h-full rounded-[14px]"
                        fallback={<UiIcon name={rewardIcon.icon} className="w-6 h-6" />} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="ui-title block text-base leading-tight">{option.name}</span>
                      <span className="ui-num mt-0.5 block text-sm leading-tight text-[#2e7d46]">{option.effectLabel}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-[#8a6742]">
                        {option.description}
                      </span>
                    </span>
                    <span className="reward-actions">
                      <button type="button" onClick={() => onChooseReward(option.id, true)}
                        className="ui-btn ui-btn-primary"
                        aria-label={`Take ${option.name} and visit shop`} title="Take & shop">
                        <UiIcon name="shop" />
                      </button>
                      <button type="button" onClick={() => onChooseReward(option.id, false)}
                        className="ui-btn ui-btn-blue"
                        aria-label={`Take ${option.name} and go to next wave`} title="Next wave">
                        <UiIcon name="next" />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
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
        <div className="ui-panel ui-dialog end-dialog max-w-[440px]">
          <div className="ui-dialog-head">
            <span className={`ui-dialog-icon ${isVictory ? '' : '!text-[#fb4d6d]'}`} aria-hidden="true">
              <UiIcon name={isVictory ? 'trophy' : 'skull'} />
            </span>
            <h2 className="ui-dialog-title !text-2xl">{isVictory ? 'Victory' : 'Game Over'}</h2>
            <span className="ui-dialog-head-actions">
              <span className="ui-chip" title="Level">
                <UiIcon name="sparkles" className="w-4 h-4 text-[#2e7d46]" />{hud.level}
              </span>
            </span>
          </div>

          <EndPlushStage3D
            isVictory={isVictory}
            characterId={hud.selectedCharacterId}
            look={customization}
          />

          <div className="ui-dialog-scroll">
            <div className="grid grid-cols-3 gap-2">
              <span className="ui-chip justify-center !min-h-[2.75rem]" title="Wave reached">
                <UiIcon name="wave" className="w-4 h-4 text-[#1d7fa8]" />{hud.waveNumber}
              </span>
              <span className="ui-chip justify-center !min-h-[2.75rem]" title="Score">
                <UiIcon name="star" className="w-4 h-4 text-[#b5763a]" />{hud.stats.score}
              </span>
              <span className="ui-chip justify-center !min-h-[2.75rem]" title="Gold">
                <GoldCoinIcon className="w-[1.15rem] h-[1.15rem]" />{hud.gold}
              </span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2">
              <span className="ui-stat-row" title="Highest wave">
                <span><UiIcon name="wave" className="w-4 h-4 text-[#1d7fa8]" />Best Wave</span>
                <strong>{hud.records.highestWave}</strong>
              </span>
              <span className="ui-stat-row" title="Best score">
                <span><UiIcon name="star" className="w-4 h-4 text-[#b5763a]" />Best Score</span>
                <strong>{hud.records.bestScore}</strong>
              </span>
              <span className="ui-stat-row" title="Enemies defeated (all time)">
                <span><UiIcon name="swords" className="w-4 h-4 text-[#5b7a8a]" />Defeated</span>
                <strong>{hud.records.totalEnemiesDefeated}</strong>
              </span>
              <span className="ui-stat-row" title="Bosses defeated">
                <span><UiIcon name="crown" className="w-4 h-4 text-[#b5763a]" />Bosses</span>
                <strong>{hud.records.totalBossesDefeated}</strong>
              </span>
              <span className="ui-stat-row col-span-2" title="Best survival time">
                <span><UiIcon name="clock" className="w-4 h-4 text-[#1d7fa8]" />Best Time</span>
                <strong>{formatDuration(hud.records.bestSurvivalSeconds)}</strong>
              </span>
            </div>
          </div>

          <div className="end-actions">
            <button type="button" onClick={onMainMenu} className="ui-btn ui-btn-blue end-home"
              aria-label="Main menu" title="Main menu">
              <UiIcon name="home" className="w-6 h-6" />
            </button>
            <button type="button" data-start="true" onClick={onRestart}
              className="ui-btn ui-btn-primary end-restart"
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
