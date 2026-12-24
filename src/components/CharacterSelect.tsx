import { CHARACTER_LIST } from '../game/data/characters';
import { IgnisIconSvg } from './Icons';

interface CharacterSelectProps {
  selectedCharacterId: string;
  onSelect: (id: string) => void;
  onStartBattle: () => void;
  onBack: () => void;
}

export function CharacterSelect({
  selectedCharacterId,
  onSelect,
  onStartBattle,
  onBack,
}: CharacterSelectProps) {
  const selected =
    CHARACTER_LIST.find((c) => c.id === selectedCharacterId) ?? CHARACTER_LIST[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6 bg-gradient-to-b from-[#15111c]/55 via-transparent to-[#15111c]/62">
      {/* Minimal top header */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="pointer-events-auto min-h-[44px] px-4 py-2 rounded-lg bg-[#241e29]/90 hover:bg-[#342b3c] text-[#f5ecdc] text-sm font-semibold border border-[#d6aa55]/50 cursor-pointer whitespace-nowrap"
        >
          Back
        </button>
        <h1 className="font-display text-xl sm:text-2xl font-bold text-[#f9f2e4] hud-text-shadow tracking-wide">
          Choose Spriteling
        </h1>
        <div className="w-[72px]" aria-hidden="true" />
      </div>

      {/* Bottom selection dock leaving Ignis centerpiece clearly visible in 3D */}
      <div className="pointer-events-auto mx-auto w-full max-w-[540px] rounded-xl bg-[#201a24]/92 border border-[#d9a94f]/60 p-4 sm:p-5 shadow-[0_10px_28px_rgba(12,8,18,0.6)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <button
              type="button"
              onClick={() => onSelect(selected.id)}
              aria-label={`Select ${selected.name}`}
              className="shrink-0 rounded-lg ring-2 ring-[#f6b33c] cursor-pointer"
            >
              <IgnisIconSvg className="w-14 h-14" />
            </button>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <h2 className="font-display text-xl font-bold text-[#f9f2e4]">
                  {selected.name}
                </h2>
                <span className="text-xs text-[#f6b33c] font-semibold">
                  {selected.element} · {selected.title}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-[#ddd2c2] leading-snug">
                {selected.description}
              </p>
            </div>
          </div>
        </div>

        {/* Clean tabular stat strip (zero pill clutter) */}
        <div className="mt-4 pt-3 border-t border-[#ffffff]/12 grid grid-cols-4 gap-2 text-center">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#b9ab9a]">HP</div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-[#f9f2e4]">
              {selected.maxHp}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#b9ab9a]">Attack</div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-[#f9f2e4]">
              {selected.attackDamage}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#b9ab9a]">Crit</div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-[#f6b33c]">
              {Math.round(selected.critChance * 100)}%
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#b9ab9a]">Range</div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-[#f9f2e4]">
              Ranged
            </div>
          </div>
        </div>

        <button
          type="button"
          data-start="true"
          onClick={onStartBattle}
          className="mt-4 w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#e65c19] hover:bg-[#f26f2b] active:scale-[0.99] text-[#fffaf2] font-display font-bold text-base tracking-wider border-2 border-[#f6c453] shadow-[0_4px_0_rgba(24,14,18,0.85)] transition-transform cursor-pointer whitespace-nowrap"
        >
          Start Battle
        </button>
      </div>
    </div>
  );
}
