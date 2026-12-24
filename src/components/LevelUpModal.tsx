import { RARITY_COLORS } from '../game/data/equipmentData';
import { ELEMENT_COLORS } from '../game/data/synergyData';
import type { AppliedUpgrade, UpgradeDefinition } from '../game/types';
import { useDialogFocus } from './useDialogFocus';

interface LevelUpModalProps {
  level: number;
  pendingCount: number;
  choices: UpgradeDefinition[];
  appliedUpgrades: AppliedUpgrade[];
  onSelect: (upgradeId: string) => void;
}

const CATEGORY_LABELS: Record<UpgradeDefinition['category'], string> = {
  offensive: 'Offensive',
  defensive: 'Defensive',
  utility: 'Utility',
  elemental: 'Elemental',
};

export function LevelUpModal({
  level,
  pendingCount,
  choices,
  appliedUpgrades,
  onSelect,
}: LevelUpModalProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(level);
  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Level up upgrade selection"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#12182b]/78 p-3 sm:p-4"
    >
      <div className="w-full max-w-[540px] rounded-2xl bg-[#1d253d] border border-[#ffd15c]/70 p-4 sm:p-6 shadow-[0_18px_46px_rgba(6,10,24,0.72)] max-h-[92dvh] overflow-y-auto no-scrollbar">
        <div className="text-center">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#ffd15c] font-bold">
            Level {level} Reached{pendingCount > 1 ? ` · ${pendingCount} Picks` : ''}
          </p>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#f7f4ec]">
            Choose an Upgrade
          </h2>
          <p className="mt-1 text-xs text-[#aebad6]">
            Combat is paused until you select a blessing.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:gap-3">
          {choices.map((u) => {
            const rarityColor = RARITY_COLORS[u.rarity];
            const elemColor = u.element ? ELEMENT_COLORS[u.element] : undefined;
            const currentStacks =
              appliedUpgrades.find((entry) => entry.upgradeId === u.id)?.stacks ?? 0;

            return (
              <button
                key={u.id}
                type="button"
                data-testid={`upgrade-card-${u.id}`}
                onClick={() => onSelect(u.id)}
                style={{ borderColor: `${rarityColor}88` }}
                className="min-h-[78px] w-full rounded-xl bg-[#27314f] hover:bg-[#313e63] active:scale-[0.99] border-2 px-4 py-3 text-left transition-transform cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display text-base sm:text-lg font-bold text-[#f7f4ec]">
                        {u.name}
                      </span>
                      <span
                        style={{ color: rarityColor }}
                        className="text-[10px] uppercase tracking-wider font-bold"
                      >
                        {u.rarity}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-[#9db0d6]">
                        {CATEGORY_LABELS[u.category]}
                      </span>
                      {u.element && elemColor && (
                        <span style={{ color: elemColor }} className="text-[10px] font-bold">
                          {u.element}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#c7d2eb] leading-snug">{u.description}</p>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="text-sm font-bold text-[#5cd66e] whitespace-nowrap">
                      {u.effectLabel}
                    </div>
                    <div className="mt-0.5 text-[10px] tabular-nums text-[#9eb0d6]">
                      {currentStacks}/{u.maxStacks} stacks
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
