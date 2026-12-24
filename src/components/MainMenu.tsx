import { TitleEmblemSvg } from './Icons';

interface MainMenuProps {
  bestWave: number;
  hasSavedRun?: boolean;
  savedWave?: number;
  onPlay: () => void;
  onQuickStart: () => void;
  onContinueRun?: () => void;
}

export function MainMenu({
  bestWave,
  hasSavedRun = false,
  savedWave = 1,
  onPlay,
  onQuickStart,
  onContinueRun,
}: MainMenuProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-between px-4 py-8 sm:py-9 bg-gradient-to-b from-[#253252]/40 via-transparent to-[#182036]/58">
      {/* Upper calm negative-space lockup — plush centerpiece stays clear */}
      <div className="flex flex-col items-center text-center">
        <TitleEmblemSvg className="w-[min(86vw,390px)] h-auto" />
      </div>

      {/* Bottom safe action zone */}
      <div className="pointer-events-auto flex flex-col items-center gap-3 pb-1 sm:pb-2">
        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onPlay}
            className="min-h-[52px] min-w-[180px] px-6 py-3 rounded-2xl bg-[#62d672] hover:bg-[#74e383] active:scale-[0.98] text-[#102419] font-extrabold text-base tracking-wide border-2 border-[#a8f5b2] shadow-[0_6px_0_rgba(16,38,24,0.8)] transition-transform cursor-pointer whitespace-nowrap"
          >
            Customize &amp; Play
          </button>
          <button
            type="button"
            onClick={onQuickStart}
            className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#1f2740]/92 hover:bg-[#2d3859] active:scale-[0.98] text-[#edf2ff] font-bold text-sm border border-[#5a6d9c]/75 shadow-[0_4px_0_rgba(14,20,38,0.8)] transition-transform cursor-pointer whitespace-nowrap"
          >
            Quick Battle
          </button>
          {hasSavedRun && onContinueRun && (
            <button
              type="button"
              onClick={onContinueRun}
              className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#f5b83d] hover:bg-[#ffc857] active:scale-[0.98] text-[#241905] font-extrabold text-sm border-2 border-[#ffe28a] shadow-[0_4px_0_rgba(40,26,4,0.8)] transition-transform cursor-pointer whitespace-nowrap"
            >
              Continue Wave {savedWave}
            </button>
          )}
        </div>

        <p className="text-xs font-semibold text-white hud-text-shadow tracking-wide text-center">
          {bestWave > 1 ? `Best Wave ${bestWave} · ` : ''}8 Plush Spritelings · Endless Survival · Boss Every 10 Waves
        </p>
      </div>
    </div>
  );
}
