import { useEffect, useRef, useState } from 'react';
import { CHARACTER_LIST, getCharacterById, getEffectiveBaseDefense } from '../game/data/characters';
import {
  ACCESSORY_CATALOG,
  ACCESSORY_SWATCHES,
  BODY_SWATCHES,
  COSTUME_CATALOG,
  COSTUME_SWATCHES,
  EFFECT_CATALOG,
  EXPRESSION_CATALOG,
  EYE_SWATCHES,
  FACE_SWATCHES,
  HEADWEAR_CATALOG,
  PLUSH_ANIMATION_OPTIONS,
  type CharacterCustomization,
  type PlushAnimationState,
  type RarityTier,
} from '../game/data/customization';
import {
  AccessoryPreviewSvg,
  EffectPreviewSvg,
  ExpressionPreviewSvg,
  HeadwearPreviewSvg,
} from './CosmeticPreviews';
import { PlushPortraitSvg } from './PlushPortraitSvg';

type StudioTab = 'costume' | 'accessories' | 'colors' | 'effects';

interface CustomizationStudioProps {
  selectedCharacterId: string;
  customization: CharacterCustomization;
  previewAnimation: PlushAnimationState;
  previewMode: 'studio' | 'ingame';
  onSelectCharacter: (id: string) => void;
  onChangeCustomization: (next: CharacterCustomization) => void;
  onApply: () => void;
  onResetLook: () => void;
  onChangeAnimation: (anim: PlushAnimationState) => void;
  onChangePreviewMode: (mode: 'studio' | 'ingame') => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onResetView: () => void;
  onStartBattle: () => void;
  onBack: () => void;
}

const RARITY_STYLE: Record<RarityTier, string> = {
  Common: 'text-[#b7c6e4]',
  Rare: 'text-[#89cbff]',
  Epic: 'text-[#ffd46b]',
};

export function CustomizationStudio({
  selectedCharacterId,
  customization,
  previewAnimation,
  previewMode,
  onSelectCharacter,
  onChangeCustomization,
  onApply,
  onResetLook,
  onChangeAnimation,
  onChangePreviewMode,
  onRotateLeft,
  onRotateRight,
  onResetView,
  onStartBattle,
  onBack,
}: CustomizationStudioProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('costume');
  const [appliedToast, setAppliedToast] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    },
    [],
  );

  const profile = getCharacterById(selectedCharacterId);

  const update = (patch: Partial<CharacterCustomization>) => {
    onChangeCustomization({ ...customization, ...patch });
  };

  const handleApplyClick = () => {
    onApply();
    setAppliedToast(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setAppliedToast(false);
    }, 1200);
  };

  const primaryAnims = PLUSH_ANIMATION_OPTIONS.slice(0, 5); // Idle, Bounce, Walk, Run, Jump

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between safe-studio-pad sm:p-4 lg:p-5 overflow-hidden">
      {/* TOP BAR: Back + Character Name | Studio/Arena Tabs | Start Battle */}
      <header className="flex items-center justify-between gap-2 shrink-0">
        <div className="pointer-events-auto flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="shrink-0 min-h-[40px] px-3.5 rounded-2xl bg-[#1d253d]/90 hover:bg-[#2a3656] text-[#f3f6fc] text-xs sm:text-sm font-semibold shadow-sm border border-white/12 cursor-pointer whitespace-nowrap"
          >
            Back
          </button>
          <span className="hidden sm:inline-block px-3 py-1.5 rounded-2xl bg-[#1d253d]/72 font-display text-sm font-bold text-white border border-white/10">
            Spriteling Studio
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Preview mode"
            className="flex items-center rounded-2xl bg-[#1d253d]/90 p-1 border border-white/12"
          >
            <button
              type="button"
              role="tab"
              aria-selected={previewMode === 'studio'}
              onClick={() => onChangePreviewMode('studio')}
              className={`min-h-[32px] px-3 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                previewMode === 'studio'
                  ? 'bg-[#5cd66e] text-[#11291a]'
                  : 'text-[#c9d6f2] hover:text-white'
              }`}
            >
              Studio
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={previewMode === 'ingame'}
              onClick={() => onChangePreviewMode('ingame')}
              className={`min-h-[32px] px-3 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                previewMode === 'ingame'
                  ? 'bg-[#5cd66e] text-[#11291a]'
                  : 'text-[#c9d6f2] hover:text-white'
              }`}
            >
              Arena
            </button>
          </div>

          <button
            type="button"
            data-start="true"
            onClick={onStartBattle}
            className="min-h-[40px] px-4 sm:px-5 rounded-2xl bg-[#5cd66e] hover:bg-[#6fe080] active:scale-[0.98] text-[#11291a] font-extrabold text-xs sm:text-sm shadow-[0_3px_0_rgba(17,41,26,0.7)] cursor-pointer whitespace-nowrap"
          >
            Start Battle
          </button>
        </div>
      </header>

      {/* MIDDLE: Large Clear Plush Showcase | Refined Customization Panel */}
      <div className="flex-1 min-h-0 my-2 flex flex-col lg:flex-row items-stretch justify-between gap-2.5 lg:gap-4">
        {/* HERO 3D PREVIEW STAGE */}
        <section
          aria-label="Character preview"
          className="relative flex-1 min-h-[190px] flex flex-col justify-between"
        >
          {/* Minimal Floating Character Identity & Compact Stats */}
          <div className="pointer-events-auto self-stretch lg:self-start lg:mt-4 lg:ml-auto lg:mr-1 w-full lg:w-[228px] rounded-2xl bg-[#1d253d]/84 border border-white/12 px-3 py-2 lg:p-3.5 shadow-[0_8px_24px_rgba(20,30,58,0.28)] flex items-center justify-between gap-3 lg:block">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-7 h-7 lg:w-8 lg:h-8 rounded-full flex items-center justify-center shrink-0 text-white font-bold text-[10px] lg:text-xs shadow-inner"
                style={{ backgroundColor: profile.elementColorHex }}
                aria-hidden="true"
              >
                {profile.element.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-sm lg:text-lg leading-tight font-bold text-white truncate">
                  {profile.name}
                </h1>
                <p className="text-[10px] lg:text-[11px] font-semibold text-[#c5d4f0] truncate">
                  {profile.title} · Lv. {profile.level}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 lg:grid lg:grid-cols-2 lg:gap-x-3 lg:gap-y-1.5 text-[11px] lg:text-xs tabular-nums lg:mt-3 lg:border-t lg:border-white/10 lg:pt-2.5 shrink-0">
              <StatPair label="HP" value={profile.maxHp} />
              <StatPair label="ATK" value={profile.attackDamage} />
              <StatPair label="DEF" value={getEffectiveBaseDefense(profile)} />
              <StatPair label="CRIT" value={`${Math.round(profile.critChance * 100)}%`} />
            </div>

            <p className="hidden lg:block mt-2.5 text-[11px] leading-relaxed text-[#d2ddf2]">
              {profile.description}
            </p>
          </div>

          {/* Clean Horizontal Animation Selector & Subtle Rotate Controls */}
          <div className="pointer-events-auto mt-auto flex flex-wrap items-center gap-1.5 pb-0.5">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="Rotate plush left"
                onClick={onRotateLeft}
                className="w-9 h-9 rounded-xl bg-[#1d253d]/84 hover:bg-[#2a3656] text-white text-sm font-bold border border-white/12 cursor-pointer"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Rotate plush right"
                onClick={onRotateRight}
                className="w-9 h-9 rounded-xl bg-[#1d253d]/84 hover:bg-[#2a3656] text-white text-sm font-bold border border-white/12 cursor-pointer"
              >
                ›
              </button>
              <button
                type="button"
                onClick={onResetView}
                className="h-9 px-2.5 rounded-xl bg-[#1d253d]/84 hover:bg-[#2a3656] text-[#dce6fa] text-[11px] font-semibold border border-white/12 cursor-pointer whitespace-nowrap"
              >
                Reset
              </button>
            </div>

            <div className="flex flex-1 min-w-[240px] items-center gap-1 pl-1 border-l border-white/15">
              {primaryAnims.map((anim) => {
                const active = previewAnimation === anim.id;
                return (
                  <button
                    key={anim.id}
                    type="button"
                    onClick={() => onChangeAnimation(anim.id)}
                    className={`h-9 flex-1 min-w-0 px-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#5cd66e] text-[#11291a]'
                        : 'bg-[#1d253d]/84 text-[#d5e0f5] hover:bg-[#2a3656]'
                    }`}
                  >
                    {anim.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* CUSTOMIZATION PANEL (4 Tabs: Costume, Accessories, Colors, Effects) */}
        <aside
          aria-label="Customization options"
          className="pointer-events-auto w-full lg:w-[410px] xl:w-[440px] max-h-[31vh] lg:max-h-none flex flex-col rounded-3xl bg-gradient-to-b from-[#212b48]/95 to-[#192137]/96 border border-white/14 p-3 sm:p-4 shadow-[0_14px_34px_rgba(16,24,48,0.42)] overflow-hidden"
        >
          {/* 4 Main Tabs */}
          <div className="grid grid-cols-4 gap-1 rounded-2xl bg-[#141b30]/85 p-1 shrink-0">
            {([
              { id: 'costume', label: 'Costume' },
              { id: 'accessories', label: 'Accessories' },
              { id: 'colors', label: 'Colors' },
              { id: 'effects', label: 'Effects' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] rounded-xl text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#5cd66e] text-[#11291a]'
                    : 'text-[#c0cee8] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Scrollable Tab Content */}
          <div className="mt-3 flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-3.5">
            {activeTab === 'costume' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {COSTUME_CATALOG.map((item) => {
                    const selected = customization.costume === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          update({
                            costume: item.id,
                            costumeColor:
                              item.id === 'classic'
                                ? profile.defaultCustomization.costumeColor
                                : item.accentHex,
                          })
                        }
                        className={`relative flex flex-col items-center rounded-2xl px-2 py-2.5 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#2c3b61] ring-2 ring-[#5cd66e]'
                            : 'bg-[#242e4d]/90 hover:bg-[#2b3759]'
                        }`}
                      >
                        {selected && <SelectedBadge />}
                        <PlushPortraitSvg
                          spritelingId={profile.id}
                          bodyColor={customization.bodyColor}
                          faceColor={customization.faceColor}
                          costumeColor={item.accentHex}
                          costume={item.id}
                          expression={customization.expression}
                          className="w-12 h-12 sm:w-14 sm:h-14"
                        />
                        <span className="mt-1 text-[11px] font-bold text-white truncate w-full text-center">
                          {item.name}
                        </span>
                        <span className={`text-[9px] font-semibold ${RARITY_STYLE[item.rarity]}`}>
                          {item.rarity}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <h3 className="text-[11px] font-bold text-[#b4c3e0] mb-2 px-0.5">Headwear</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {HEADWEAR_CATALOG.map((hw) => {
                      const active = customization.headwear === hw.id;
                      return (
                        <button
                          key={hw.id}
                          type="button"
                          onClick={() => update({ headwear: hw.id })}
                          className={`relative flex flex-col items-center rounded-2xl px-2 py-2 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#2c3b61] ring-2 ring-[#5cd66e]'
                              : 'bg-[#242e4d]/90 hover:bg-[#2b3759]'
                          }`}
                        >
                          {active && <SelectedBadge />}
                          <HeadwearPreviewSvg
                            id={hw.id}
                            color={customization.accessoryColor || hw.accentHex}
                            className="w-11 h-11"
                          />
                          <span className="mt-1 text-[11px] font-bold text-white truncate w-full text-center">
                            {hw.name}
                          </span>
                          <span className={`text-[9px] font-semibold ${RARITY_STYLE[hw.rarity]}`}>
                            {hw.rarity}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'accessories' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {ACCESSORY_CATALOG.map((acc) => {
                    const active = customization.accessory === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => update({ accessory: acc.id })}
                        className={`relative flex flex-col items-center rounded-2xl px-2 py-2.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2c3b61] ring-2 ring-[#5cd66e]'
                            : 'bg-[#242e4d]/90 hover:bg-[#2b3759]'
                        }`}
                      >
                        {active && <SelectedBadge />}
                        <AccessoryPreviewSvg
                          id={acc.id}
                          color={customization.accessoryColor || acc.accentHex}
                          className="w-12 h-12"
                        />
                        <span className="mt-1 text-[11px] font-bold text-white truncate w-full text-center">
                          {acc.name}
                        </span>
                        <span className={`text-[9px] font-semibold ${RARITY_STYLE[acc.rarity]}`}>
                          {acc.rarity}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <h3 className="text-[11px] font-bold text-[#b4c3e0] mb-2 px-0.5">Expression</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {EXPRESSION_CATALOG.map((expr) => {
                      const active = customization.expression === expr.id;
                      return (
                        <button
                          key={expr.id}
                          type="button"
                          onClick={() => update({ expression: expr.id })}
                          className={`relative flex flex-col items-center rounded-2xl px-2 py-2 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#2c3b61] ring-2 ring-[#5cd66e]'
                              : 'bg-[#242e4d]/90 hover:bg-[#2b3759]'
                          }`}
                        >
                          {active && <SelectedBadge />}
                          <ExpressionPreviewSvg id={expr.id} className="w-10 h-10" />
                          <span className="mt-1 text-[11px] font-bold text-white">{expr.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'colors' && (
              <div className="space-y-3.5 px-0.5">
                <ColorRow
                  label="Body Plush"
                  swatches={BODY_SWATCHES}
                  value={customization.bodyColor}
                  onPick={(c) => update({ bodyColor: c })}
                />
                <ColorRow
                  label="Face Cushion"
                  swatches={FACE_SWATCHES}
                  value={customization.faceColor}
                  onPick={(c) => update({ faceColor: c })}
                />
                <ColorRow
                  label="Eyes"
                  swatches={EYE_SWATCHES}
                  value={customization.eyeColor}
                  onPick={(c) => update({ eyeColor: c })}
                />
                <ColorRow
                  label="Costume"
                  swatches={COSTUME_SWATCHES}
                  value={customization.costumeColor}
                  onPick={(c) => update({ costumeColor: c })}
                />
                <ColorRow
                  label="Accessory"
                  swatches={ACCESSORY_SWATCHES}
                  value={customization.accessoryColor}
                  onPick={(c) => update({ accessoryColor: c })}
                />
              </div>
            )}

            {activeTab === 'effects' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-3 gap-2">
                  {EFFECT_CATALOG.map((fx) => {
                    const active = customization.effect === fx.id;
                    return (
                      <button
                        key={fx.id}
                        type="button"
                        onClick={() => update({ effect: fx.id })}
                        className={`relative flex flex-col items-center rounded-2xl px-2 py-2.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2c3b61] ring-2 ring-[#5cd66e]'
                            : 'bg-[#242e4d]/90 hover:bg-[#2b3759]'
                        }`}
                      >
                        {active && <SelectedBadge />}
                        <EffectPreviewSvg id={fx.id} color={fx.accentHex} className="w-12 h-12" />
                        <span className="mt-1 text-[11px] font-bold text-white truncate w-full text-center">
                          {fx.name}
                        </span>
                        <span className={`text-[9px] font-semibold ${RARITY_STYLE[fx.rarity]}`}>
                          {fx.rarity}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <h3 className="text-[11px] font-bold text-[#b4c3e0] mb-2 px-0.5">All Animations</h3>
                  <div className="grid grid-cols-5 gap-1.5">
                    {PLUSH_ANIMATION_OPTIONS.map((anim) => {
                      const active = previewAnimation === anim.id;
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          onClick={() => onChangeAnimation(anim.id)}
                          className={`min-h-[34px] rounded-xl text-[10px] font-bold cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#5cd66e] text-[#11291a]'
                              : 'bg-[#242e4d]/90 text-[#d0daf0] hover:bg-[#2b3759]'
                          }`}
                        >
                          {anim.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Primary Action Row: Reset + Apply Look */}
          <div className="mt-3 shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={onResetLook}
              className="min-h-[44px] px-4 rounded-2xl bg-[#293454] hover:bg-[#334168] text-[#dce6fa] font-bold text-xs sm:text-sm cursor-pointer whitespace-nowrap"
            >
              Reset Look
            </button>
            <button
              type="button"
              onClick={handleApplyClick}
              className="flex-1 min-h-[44px] rounded-2xl bg-[#5cd66e] hover:bg-[#6fe080] active:scale-[0.99] text-[#11291a] font-extrabold text-sm tracking-wide shadow-[0_3px_0_rgba(17,41,26,0.75)] cursor-pointer"
            >
              {appliedToast ? '✓ Look Saved' : '✓ Apply Look'}
            </button>
          </div>
        </aside>
      </div>

      {/* BOTTOM STRIP: Clean Horizontal Spriteling Collection */}
      <nav
        aria-label="Spriteling collection"
        className="pointer-events-auto shrink-0 rounded-3xl bg-[#1d253d]/92 border border-white/12 px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-[0_10px_28px_rgba(16,24,48,0.36)]"
      >
        <div className="grid grid-cols-4 gap-1 py-0.5 sm:flex sm:items-stretch sm:gap-2 sm:overflow-x-auto sm:no-scrollbar">
          {CHARACTER_LIST.map((sp) => {
            const active = sp.id === selectedCharacterId;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => onSelectCharacter(sp.id)}
                className={`relative shrink-0 w-full sm:w-[92px] flex flex-col items-center rounded-2xl p-1 sm:p-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2c3b61] ring-2 ring-[#5cd66e]'
                    : 'bg-[#242e4d]/85 hover:bg-[#2c385c]'
                }`}
              >
                {active && <SelectedBadge />}
                <span
                  className="absolute left-1.5 top-1.5 w-2.5 h-2.5 rounded-full ring-1 ring-white/50"
                  style={{ backgroundColor: sp.elementColorHex }}
                  aria-hidden="true"
                />
                <PlushPortraitSvg
                  spritelingId={sp.id}
                  className="w-8 h-8 sm:w-12 sm:h-12"
                />
                <span className="mt-0.5 text-[10px] sm:text-[11px] font-bold text-white truncate w-full text-center">
                  {sp.name}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function SelectedBadge() {
  return (
    <span
      aria-hidden="true"
      className="absolute right-1.5 top-1.5 w-4 h-4 rounded-full bg-[#5cd66e] text-[#11291a] text-[10px] font-black flex items-center justify-center shadow-sm"
    >
      ✓
    </span>
  );
}

function StatPair({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex flex-col lg:flex-row lg:justify-between items-center">
      <span className="text-[#a8b8da] text-[9px] lg:text-xs font-semibold">{label}</span>
      <span className="font-bold text-white">{value}</span>
    </div>
  );
}

function ColorRow({
  label,
  swatches,
  value,
  onPick,
}: {
  label: string;
  swatches: string[];
  value: string;
  onPick: (hex: string) => void;
}) {
  return (
    <div>
      <p className="text-[11px] font-bold text-[#b4c3e0] mb-2">{label}</p>
      <div className="flex flex-wrap gap-2.5">
        {swatches.map((hex) => {
          const active = value.toLowerCase() === hex.toLowerCase();
          return (
            <button
              key={hex}
              type="button"
              aria-label={`${label} ${hex}`}
              onClick={() => onPick(hex)}
              style={{ backgroundColor: hex }}
              className={`w-9 h-9 rounded-full cursor-pointer transition-transform active:scale-95 ${
                active
                  ? 'ring-3 ring-[#5cd66e] ring-offset-2 ring-offset-[#1d253d] scale-105'
                  : 'ring-1 ring-white/30 hover:scale-105'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
