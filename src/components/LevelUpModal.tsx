import { RARITY_COLORS } from '../game/data/equipmentData';
import { ELEMENT_COLORS } from '../game/data/synergyData';
import type { AppliedUpgrade, UpgradeDefinition } from '../game/types';
import { UiIcon, uiPalette, type UiIconName } from './Icons';
import { GameIcon } from './ItemIcons';
import { useDialogFocus } from './useDialogFocus';

interface LevelUpModalProps {
  level: number;
  pendingCount: number;
  choices: UpgradeDefinition[];
  appliedUpgrades: AppliedUpgrade[];
  onSelect: (upgradeId: string) => void;
  characterId?: string;
}

const CATEGORY_ICONS: Record<UpgradeDefinition['category'], UiIconName> = {
  offensive: 'sword',
  defensive: 'shield',
  utility: 'gauge',
  elemental: 'sparkles',
};

export function LevelUpModal({
  level, pendingCount, choices, appliedUpgrades, onSelect, characterId = 'ignis',
}: LevelUpModalProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(level);
  return (
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true"
      aria-label="Level up upgrade selection"
      className="ui-scope ui-overlay z-30"
      style={uiPalette(characterId)}>
      <div className="ui-panel ui-dialog max-w-[560px]">
        <div className="ui-dialog-head">
          <span className="ui-dialog-icon" aria-hidden="true"><UiIcon name="star" /></span>
          <h2 className="ui-dialog-title">Level Up</h2>
          <span className="ui-dialog-head-actions">
            <span className="ui-chip" title="Level">
              <UiIcon name="star" className="w-4 h-4 text-[#b5763a]" />Lv.{level}
            </span>
            {pendingCount > 1 && <span className="ui-chip" title="Picks left">×{pendingCount}</span>}
          </span>
        </div>

        <div className="ui-dialog-scroll">
          <div className="level-grid">
            {choices.map((u) => {
              const rarityColor = RARITY_COLORS[u.rarity];
              const elemColor = u.element ? ELEMENT_COLORS[u.element] : undefined;
              const currentStacks =
                appliedUpgrades.find((entry) => entry.upgradeId === u.id)?.stacks ?? 0;
              const stackPct = u.maxStacks > 0
                ? Math.max(0, Math.min(100, (currentStacks / u.maxStacks) * 100))
                : 0;
              return (
                <button key={u.id} type="button" data-testid={`upgrade-card-${u.id}`}
                  onClick={() => onSelect(u.id)}
                  aria-label={`${u.name}, ${u.rarity}${u.element ? `, ${u.element}` : ''}. ${u.description} ${u.effectLabel}`}
                  title={`${u.name} · ${u.rarity}`}
                  className="ui-card level-card"
                  style={{ borderColor: `${rarityColor}aa` }}>
                  <GameIcon id={u.id}
                    className="mx-auto w-14 h-14 rounded-[22%] shrink-0"
                    style={{ boxShadow: `0 0 0 2px ${rarityColor}, 0 5px 12px rgba(4,15,34,.45)` }}
                    fallback={(
                      <span className="mx-auto w-14 h-14 rounded-full grid place-items-center border-2 shrink-0"
                        style={{ borderColor: rarityColor, color: elemColor ?? rarityColor }}>
                        <UiIcon name={CATEGORY_ICONS[u.category]} className="w-7 h-7" />
                      </span>
                    )} />
                  <span className="level-card-name mt-2">{u.name}</span>
                  <span className="ui-num block text-sm text-[#2e7d46]">{u.effectLabel}</span>
                  <span className="level-card-desc mt-1">{u.description}</span>
                  <span className="mt-auto block pt-3">
                    <span className="ui-track block" role="img"
                      aria-label={`${currentStacks} of ${u.maxStacks} stacks`}>
                      <span className="ui-fill block"
                        style={{ width: `${stackPct}%`, background: 'linear-gradient(90deg,#67e8f9,#38bdf8)' }} />
                    </span>
                    <span className="ui-num mt-1 block text-[11px] text-[#8a6742]" title="Stacks">
                      {currentStacks}/{u.maxStacks}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
