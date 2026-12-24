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
      className="ui-scope fixed inset-0 z-30 flex items-center justify-center bg-[#0a1a38]/70 p-3 sm:p-4"
      style={uiPalette(characterId)}>
      <div className="ui-panel w-full max-w-[480px] p-4 max-h-[92dvh] overflow-y-auto no-scrollbar">
        <div className="flex items-center justify-center gap-2">
          <UiIcon name="star" className="w-6 h-6 text-[#ffd23e]" />
          <h2 className="ui-title text-2xl">Lv.{level}</h2>
          {pendingCount > 1 && <span className="ui-chip" title="Picks left">×{pendingCount}</span>}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2">
          {choices.map((u) => {
            const rarityColor = RARITY_COLORS[u.rarity];
            const elemColor = u.element ? ELEMENT_COLORS[u.element] : undefined;
            const currentStacks =
              appliedUpgrades.find((entry) => entry.upgradeId === u.id)?.stacks ?? 0;
            return (
              <button key={u.id} type="button" data-testid={`upgrade-card-${u.id}`}
                onClick={() => onSelect(u.id)}
                aria-label={`${u.name}, ${u.rarity}${u.element ? `, ${u.element}` : ''}. ${u.description} ${u.effectLabel}`}
                title={`${u.name} · ${u.rarity}`}
                className="ui-card !flex-row !items-center !justify-start gap-3 px-3 py-2.5 text-left w-full"
                style={{ borderColor: `${rarityColor}aa` }}>
                <GameIcon id={u.id}
                  className="shrink-0 w-12 h-12 sm:w-14 sm:h-14 rounded-[22%]"
                  style={{ boxShadow: `0 0 0 2px ${rarityColor}, 0 4px 10px rgba(4,20,48,.45)` }}
                  fallback={(
                    <span className="shrink-0 w-12 h-12 rounded-full grid place-items-center border-2"
                      style={{ borderColor: rarityColor, color: elemColor ?? rarityColor }}>
                      <UiIcon name={CATEGORY_ICONS[u.category]} className="w-6 h-6" />
                    </span>
                  )} />
                <span className="min-w-0 flex-1">
                  <span className="ui-title block text-base leading-tight truncate">{u.name}</span>
                  <span className="block text-[11px] leading-snug text-[#dceeff]/90">{u.description}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="ui-num block text-sm text-[#8ff0a8] whitespace-nowrap">{u.effectLabel}</span>
                  <span className="ui-num block text-[10px] opacity-75" title="Stacks">
                    {currentStacks}/{u.maxStacks}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
