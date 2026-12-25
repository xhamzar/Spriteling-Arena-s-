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
} from '../game/data/customization';
import {
  AccessoryPreviewSvg,
  EffectPreviewSvg,
  ExpressionPreviewSvg,
  HeadwearPreviewSvg,
} from './CosmeticPreviews';
import { UiIcon, uiPalette, type UiIconName } from './Icons';
import { GameIcon } from './ItemIcons';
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

const TABS: Array<{ id: StudioTab; icon: UiIconName; label: string }> = [
  { id: 'costume', icon: 'tab-costume', label: 'Costume' },
  { id: 'accessories', icon: 'tab-accessory', label: 'Accessories' },
  { id: 'colors', icon: 'tab-colors', label: 'Colors' },
  { id: 'effects', icon: 'tab-effects', label: 'Effects' },
];

const ANIM_ICONS: Record<PlushAnimationState, UiIconName> = {
  idle: 'anim-idle', bounce: 'anim-bounce', walk: 'anim-walk', run: 'anim-run', jump: 'anim-jump',
  attack: 'anim-attack', hurt: 'anim-hurt', sleep: 'anim-sleep', dance: 'anim-dance', victory: 'anim-victory',
  roll: 'anim-roll', spin: 'anim-spin', backflip: 'anim-backflip', dashslide: 'anim-dashslide',
  wave: 'anim-wave', bow: 'anim-bow', sit: 'anim-sit', stretch: 'anim-stretch',
  dizzy: 'anim-dizzy', cheer: 'anim-cheer',
};

/**
 * Minimal icon-only studio: slim bars, character palette, plush stays the star.
 * Every control is an icon with aria-label + title; only key numbers show.
 */
export function CustomizationStudio({
  selectedCharacterId, customization, previewAnimation, previewMode,
  onSelectCharacter, onChangeCustomization, onApply, onResetLook,
  onChangeAnimation, onChangePreviewMode, onRotateLeft, onRotateRight,
  onResetView, onStartBattle, onBack,
}: CustomizationStudioProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('costume');
  const [appliedToast, setAppliedToast] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  }, []);

  const profile = getCharacterById(selectedCharacterId);
  const update = (patch: Partial<CharacterCustomization>) =>
    onChangeCustomization({ ...customization, ...patch });

  const handleApplyClick = () => {
    onApply();
    setAppliedToast(true);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setAppliedToast(false);
    }, 1200);
  };

  const primaryAnims = PLUSH_ANIMATION_OPTIONS.slice(0, 5);

  return (
    <div
      className="ui-scope pointer-events-none fixed inset-0 z-10 flex flex-col safe-studio-pad !px-2 sm:!px-4 sm:p-4 overflow-hidden"
      style={uiPalette(selectedCharacterId, customization)}
    >
      {/* Top bar: back · name/stats · preview mode · start */}
      <header className="flex items-center gap-2 shrink-0">
        <button type="button" onClick={onBack} className="ui-btn shrink-0"
          aria-label="Back to menu" title="Back to menu">
          <UiIcon name="plush-back" />
        </button>
        <div className="ui-bar pointer-events-auto flex items-center gap-2.5 px-3 py-1.5 min-w-0 mr-auto">
          <span className="ui-title text-base truncate">{profile.name}</span>
          <span className="ui-num text-xs opacity-90 whitespace-nowrap" title="Level">Lv.{profile.level}</span>
          <span className="hidden sm:inline-flex items-center gap-1 ui-num text-xs" title="HP">
            <UiIcon name="plush-heart" className="w-3.5 h-3.5 text-[#ff8fa3]" />{profile.maxHp}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 ui-num text-xs" title="Attack">
            <UiIcon name="plush-sword" className="w-3.5 h-3.5 text-[#ffe98a]" />{profile.attackDamage}
          </span>
          <span className="hidden md:inline-flex items-center gap-1 ui-num text-xs" title="Defense">
            <UiIcon name="plush-shield" className="w-3.5 h-3.5 text-[#9be7ff]" />{getEffectiveBaseDefense(profile)}
          </span>
        </div>
        <div role="tablist" aria-label="Preview mode"
          className="ui-bar pointer-events-auto flex items-center p-1 shrink-0">
          <button type="button" role="tab" aria-selected={previewMode === 'studio'}
            onClick={() => onChangePreviewMode('studio')} className="ui-tab !flex-none px-2.5"
            aria-label="Studio preview" title="Studio preview">
            <UiIcon name="preview-studio" />
          </button>
          <button type="button" role="tab" aria-selected={previewMode === 'ingame'}
            onClick={() => onChangePreviewMode('ingame')} className="ui-tab !flex-none px-2.5"
            aria-label="Arena preview" title="Arena preview">
            <UiIcon name="preview-arena" />
          </button>
        </div>
        <button type="button" data-start="true" onClick={onStartBattle}
          className="ui-btn ui-btn-primary shrink-0 !min-w-[3.5rem] !min-h-[3rem] px-3"
          aria-label="Start battle" title="Start battle">
          <UiIcon name="plush-play" className="w-6 h-6" />
        </button>
      </header>

      {/* Stage + panel */}
      <div className="flex-1 min-h-0 my-2 flex flex-col lg:flex-row items-stretch gap-2 lg:gap-4">
        <section aria-label="Character preview" className="relative flex-1 min-h-[170px] flex flex-col justify-end">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button type="button" onClick={onRotateLeft} className="ui-btn shrink-0"
              aria-label="Rotate plush left" title="Rotate left">
              <UiIcon name="plush-rotate-left" />
            </button>
            <button type="button" onClick={onRotateRight} className="ui-btn shrink-0"
              aria-label="Rotate plush right" title="Rotate right">
              <UiIcon name="plush-rotate-right" />
            </button>
            <div className="ui-bar flex items-center p-1 gap-0.5 ml-auto" role="group" aria-label="Preview animation">
              <button type="button" onClick={onResetView} className="ui-tab !flex-none px-2"
                aria-label="Reset view" title="Reset view">
                <UiIcon name="plush-reset-view" className="w-5 h-5" />
              </button>
              {primaryAnims.map((anim) => (
                <button key={anim.id} type="button" onClick={() => onChangeAnimation(anim.id)}
                  aria-pressed={previewAnimation === anim.id}
                  aria-label={`${anim.label} animation`} title={anim.label}
                  className={`ui-tab !flex-none px-2 ${previewAnimation === anim.id ? '' : 'opacity-80'}`}
                  style={previewAnimation === anim.id ? undefined : { background: 'transparent' }}>
                  <UiIcon name={ANIM_ICONS[anim.id]} className="w-5 h-5" />
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside aria-label="Customization options"
          className="ui-panel pointer-events-auto w-full lg:w-[380px] max-h-[33vh] lg:max-h-none flex flex-col p-2.5 overflow-hidden shrink-0">
          <div className="flex gap-1 shrink-0" role="tablist" aria-label="Customization tabs">
            {TABS.map((tab) => (
              <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)} className="ui-tab"
                aria-label={tab.label} title={tab.label}>
                <UiIcon name={tab.icon} className="w-7 h-7" />
              </button>
            ))}
          </div>

          <div className="mt-2 flex-1 min-h-0 overflow-y-auto no-scrollbar">
            {activeTab === 'costume' && (
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-1.5">
                  {COSTUME_CATALOG.map((item) => {
                    const selected = customization.costume === item.id;
                    return (
                      <button key={item.id} type="button" aria-pressed={selected}
                        aria-label={`Costume ${item.name} (${item.rarity})`} title={`${item.name} · ${item.rarity}`}
                        onClick={() => update({
                          costume: item.id,
                          // Base wears nothing, so keep the picked colour
                          // for when a costume goes back on.
                          costumeColor: item.id === 'classic'
                            ? profile.defaultCustomization.costumeColor
                            : item.id === 'base'
                              ? customization.costumeColor
                              : item.accentHex,
                        })}
                        className="ui-card">
                        {selected && <span className="ui-check"><UiIcon name="plush-check" /></span>}
                        {/* Base icon is the selected spriteling itself, plain. */}
                        <GameIcon id={item.id === 'base' ? `char_${profile.id}` : `costume_${item.id}`}
                          className="w-12 h-12 rounded-[22%]"
                          fallback={<PlushPortraitSvg spritelingId={profile.id}
                            bodyColor={customization.bodyColor} faceColor={customization.faceColor}
                            costumeColor={item.accentHex} costume={item.id}
                            expression={customization.expression} className="w-12 h-12" />} />
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 px-1 pt-1" aria-hidden="true">
                  <UiIcon name="plush-crown" className="w-4 h-4 opacity-80" />
                  <span className="flex-1 h-px bg-white/20" />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {HEADWEAR_CATALOG.map((hw) => {
                    const active = customization.headwear === hw.id;
                    return (
                      <button key={hw.id} type="button" aria-pressed={active}
                        aria-label={`Headwear ${hw.name} (${hw.rarity})`} title={`${hw.name} · ${hw.rarity}`}
                        onClick={() => update({ headwear: hw.id })} className="ui-card">
                        {active && <span className="ui-check"><UiIcon name="plush-check" /></span>}
                        <GameIcon id={`headwear_${hw.id}`} className="w-11 h-11 rounded-[22%]"
                          fallback={<HeadwearPreviewSvg id={hw.id}
                            color={hw.id === 'none' ? profile.elementColorHex : hw.accentHex} className="w-11 h-11" />} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'accessories' && (
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-1.5">
                  {ACCESSORY_CATALOG.map((acc) => {
                    const active = customization.accessory === acc.id;
                    return (
                      <button key={acc.id} type="button" aria-pressed={active}
                        aria-label={`Accessory ${acc.name} (${acc.rarity})`} title={`${acc.name} · ${acc.rarity}`}
                        onClick={() => update({ accessory: acc.id })} className="ui-card">
                        {active && <span className="ui-check"><UiIcon name="plush-check" /></span>}
                        {acc.id === 'none'
                          ? <AccessoryPreviewSvg id={acc.id} color={acc.accentHex} className="w-12 h-12" />
                          : <GameIcon id={`accessory_${acc.id}`} className="w-12 h-12 rounded-[22%]"
                              fallback={<AccessoryPreviewSvg id={acc.id} color={acc.accentHex} className="w-12 h-12" />} />}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 px-1 pt-1" aria-hidden="true">
                  <UiIcon name="plush-face" className="w-4 h-4 opacity-80" />
                  <span className="flex-1 h-px bg-white/20" />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {EXPRESSION_CATALOG.map((expr) => {
                    const active = customization.expression === expr.id;
                    return (
                      <button key={expr.id} type="button" aria-pressed={active}
                        aria-label={`Expression ${expr.name}`} title={expr.name}
                        onClick={() => update({ expression: expr.id })} className="ui-card">
                        {active && <span className="ui-check"><UiIcon name="plush-check" /></span>}
                        <GameIcon id={`expression_${expr.id}`} className="w-11 h-11 rounded-[22%]"
                          fallback={<ExpressionPreviewSvg id={expr.id} className="w-11 h-11" />} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'colors' && (
              <div className="space-y-1.5 px-0.5">
                <ColorRow icon="plush-body" label="Body color" swatches={BODY_SWATCHES}
                  value={customization.bodyColor} onPick={(c) => update({ bodyColor: c })} />
                <ColorRow icon="plush-face" label="Face color" swatches={FACE_SWATCHES}
                  value={customization.faceColor} onPick={(c) => update({ faceColor: c })} />
                <ColorRow icon="plush-eye" label="Eye color" swatches={EYE_SWATCHES}
                  value={customization.eyeColor} onPick={(c) => update({ eyeColor: c })} />
                <ColorRow icon="tab-costume" label="Costume color" swatches={COSTUME_SWATCHES}
                  value={customization.costumeColor} onPick={(c) => update({ costumeColor: c })} />
                <ColorRow icon="tab-accessory" label="Accessory color" swatches={ACCESSORY_SWATCHES}
                  value={customization.accessoryColor} onPick={(c) => update({ accessoryColor: c })} />
              </div>
            )}

            {activeTab === 'effects' && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 px-1 pt-1" aria-hidden="true">
                  <UiIcon name="plush-note" className="w-4 h-4 opacity-80" />
                  <span className="flex-1 h-px bg-white/20" />
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {PLUSH_ANIMATION_OPTIONS.map((anim) => (
                    <button key={anim.id} type="button" aria-pressed={previewAnimation === anim.id}
                      aria-label={`${anim.label} animation`} title={anim.label}
                      onClick={() => onChangeAnimation(anim.id)} className="ui-card !min-h-[2.75rem]">
                      <UiIcon name={ANIM_ICONS[anim.id]} className="w-7 h-7" />
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {EFFECT_CATALOG.map((fx) => {
                    const active = customization.effect === fx.id;
                    return (
                      <button key={fx.id} type="button" aria-pressed={active}
                        aria-label={`Effect ${fx.name} (${fx.rarity})`} title={`${fx.name} · ${fx.rarity}`}
                        onClick={() => update({ effect: fx.id })} className="ui-card">
                        {active && <span className="ui-check"><UiIcon name="plush-check" /></span>}
                        <GameIcon id={`effect_${fx.id}`} className="w-12 h-12 rounded-[22%]"
                          fallback={<EffectPreviewSvg id={fx.id} color={profile.elementColorHex} className="w-12 h-12" />} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="mt-2 shrink-0 flex items-center gap-2">
            <button type="button" onClick={onResetLook} className="ui-btn"
              aria-label="Reset look" title="Reset look">
              <UiIcon name="plush-hanger" />
            </button>
            <button type="button" onClick={handleApplyClick}
              className={`ui-btn flex-1 ${appliedToast ? 'ui-btn-accent' : ''}`}
              aria-label={appliedToast ? 'Look saved' : 'Apply look'}
              title={appliedToast ? 'Look saved' : 'Apply look'}>
              <UiIcon name="plush-check" className="w-6 h-6" />
            </button>
          </div>
        </aside>
      </div>

      {/* Character strip: portraits only */}
      <nav aria-label="Spriteling collection" className="ui-bar pointer-events-auto shrink-0 px-1 py-1.5">
        <div className="grid grid-cols-8 gap-0.5">
          {CHARACTER_LIST.map((sp) => {
            const active = sp.id === selectedCharacterId;
            return (
              <button key={sp.id} type="button" aria-pressed={active}
                aria-label={`Select ${sp.name}, ${sp.element}`} title={`${sp.name} · ${sp.element}`}
                onClick={() => onSelectCharacter(sp.id)} className="ui-card !rounded-full !p-1 aspect-square">
                <span className="absolute left-1 top-1 w-2 h-2 rounded-full ring-1 ring-white/60 z-10"
                  style={{ backgroundColor: sp.elementColorHex }} aria-hidden="true" />
                <GameIcon id={`char_${sp.id}`} className="w-full h-full max-w-[2.6rem] max-h-[2.6rem] rounded-full"
                  fallback={<PlushPortraitSvg spritelingId={sp.id} className="w-full h-full max-w-[2.6rem] max-h-[2.6rem]" />} />
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function ColorRow({ icon, label, swatches, value, onPick }: {
  icon: UiIconName; label: string; swatches: string[]; value: string;
  onPick: (hex: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="shrink-0 w-8 flex justify-center" title={label} aria-hidden="true">
        <UiIcon name={icon} className="w-6 h-6 opacity-95" />
      </span>
      <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
        {swatches.map((hex) => {
          const active = value.toLowerCase() === hex.toLowerCase();
          return (
            <button key={hex} type="button" aria-pressed={active}
              aria-label={`${label} ${hex}`} title={`${label} ${hex}`}
              onClick={() => onPick(hex)}
              className="w-11 h-11 rounded-full cursor-pointer grid place-items-center transition-transform active:scale-95">
              <span className={`block w-8 h-8 rounded-full ${active ? 'ring-[3px] ring-white scale-105' : 'ring-1 ring-white/40'}`}
                style={{ backgroundColor: hex }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
