import { useState } from 'react';
import { computeEquipmentUpgradeCost, ECONOMY_CONFIG } from '../game/data/economyData';
import {
  EQUIPMENT_SLOTS, formatModifierList, getScaledEquipmentStats, RARITY_COLORS,
} from '../game/data/equipmentData';
import { ELEMENT_COLORS } from '../game/data/synergyData';
import type { EquipmentItem, EquipmentSlot, HudSnapshot } from '../game/types';
import { UiIcon, uiPalette, type UiIconName } from './Icons';
import { useDialogFocus } from './useDialogFocus';
import { GameIcon, GoldCoinIcon, ItemPreviewSvg } from './ItemIcons';

interface EquipmentInventoryModalProps {
  hud: HudSnapshot;
  onEquip: (itemId: string) => void;
  onUnequip: (slot: EquipmentSlot) => void;
  onUpgrade: (itemId: string) => void;
  onSell: (itemId: string) => void;
  onClose: () => void;
}

const SLOT_ICONS: Record<EquipmentSlot, UiIconName> = {
  weapon: 'sword', armor: 'shield', boots: 'boot', accessory: 'gem', artifact: 'artifact',
};
const SLOT_LABELS: Record<EquipmentSlot, string> = {
  weapon: 'Weapon', armor: 'Armor', boots: 'Boots', accessory: 'Accessory', artifact: 'Artifact',
};

function comparePrimaryStat(item: EquipmentItem, equipped?: EquipmentItem): string | null {
  if (!equipped || equipped.id === item.id) return null;
  const a = getScaledEquipmentStats(item);
  const b = getScaledEquipmentStats(equipped);
  const atkDiff = Math.round((a.attackPower ?? 0) - (b.attackPower ?? 0));
  const hpDiff = Math.round((a.maxHp ?? 0) - (b.maxHp ?? 0));
  const defDiff = Math.round((a.defense ?? 0) + (a.earthDefense ?? 0) - ((b.defense ?? 0) + (b.earthDefense ?? 0)));
  const parts: string[] = [];
  if (atkDiff !== 0) parts.push(`${atkDiff > 0 ? '+' : ''}${atkDiff} ATK`);
  if (hpDiff !== 0) parts.push(`${hpDiff > 0 ? '+' : ''}${hpDiff} HP`);
  if (defDiff !== 0) parts.push(`${defDiff > 0 ? '+' : ''}${defDiff} DEF`);
  return parts.length > 0 ? parts.join(' · ') : 'Sidegrade';
}

export function EquipmentInventoryModal({
  hud, onEquip, onUnequip, onUpgrade, onSell, onClose,
}: EquipmentInventoryModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(hud.inventory[0]?.id ?? null);
  const selectedItem = hud.inventory.find((i) => i.id === selectedId) ?? hud.inventory[0] ?? null;
  const equippedInSlot = selectedItem ? hud.equipped[selectedItem.slot] : undefined;
  const isSelectedEquipped = Boolean(selectedItem && equippedInSlot?.id === selectedItem.id);
  const upgradeCost = selectedItem ? computeEquipmentUpgradeCost(selectedItem.level, selectedItem.rarity) : 0;
  const canUpgrade = Boolean(
    selectedItem && selectedItem.level < ECONOMY_CONFIG.maxEquipmentLevel && hud.gold >= upgradeCost,
  );
  const compText = selectedItem ? comparePrimaryStat(selectedItem, equippedInSlot) : null;
  const dialogRef = useDialogFocus<HTMLDivElement>();

  return (
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Equipment and Synergies"
      className="ui-scope fixed inset-0 z-40 flex items-center justify-center bg-[#0a1a38]/72 p-2.5 sm:p-4"
      style={uiPalette(hud.selectedCharacterId)}>
      <div className="ui-panel w-full max-w-[640px] max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center gap-1.5 px-3 py-2.5 flex-wrap">
          <span className="inline-flex items-center gap-1.5 mr-1" title="Gear">
            <UiIcon name="bag" className="w-6 h-6 text-[#ffd23e]" />
            <span className="ui-title text-lg">Gear</span>
          </span>
          <span className="ui-chip" title="Gold"><GoldCoinIcon className="w-[1.15rem] h-[1.15rem]" />{hud.gold}</span>
          <span className="ui-chip hidden sm:inline-flex" title="Attack"><UiIcon name="sword" className="w-3.5 h-3.5" />{hud.playerAttackDamage}</span>
          <span className="ui-chip hidden sm:inline-flex" title="Defense"><UiIcon name="shield" className="w-3.5 h-3.5" />{hud.playerDefense}</span>
          <span className="ui-chip hidden sm:inline-flex" title="Max HP"><UiIcon name="heart" className="w-3.5 h-3.5" />{hud.playerMaxHp}</span>
          <button type="button" onClick={onClose} className="ui-btn ml-auto"
            aria-label="Close gear" title="Close">
            <UiIcon name="close" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-3 no-scrollbar">
          {/* Equipped slots */}
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={`Equipped ${Object.keys(hud.equipped).length} of 5`}>
            {EQUIPMENT_SLOTS.map((slot) => {
              const eq = hud.equipped[slot];
              const isSel = Boolean(eq && selectedItem?.id === eq.id);
              return (
                <button key={slot} type="button" aria-pressed={isSel}
                  onClick={() => eq && setSelectedId(eq.id)}
                  aria-label={eq ? `${SLOT_LABELS[slot]}: ${eq.name}, level ${eq.level}` : `${SLOT_LABELS[slot]} empty`}
                  title={eq ? `${eq.name} · Lv.${eq.level}` : SLOT_LABELS[slot]}
                  className="ui-card py-1.5"
                  style={{ borderColor: eq ? RARITY_COLORS[eq.rarity] : undefined, borderStyle: eq ? 'solid' : 'dashed' }}>
                  {eq ? (
                    <>
                      <GameIcon id={eq.templateId} className="w-10 h-10 sm:w-11 sm:h-11 rounded-[22%]"
                        style={{ boxShadow: `0 0 0 2px ${RARITY_COLORS[eq.rarity]}` }}
                        fallback={<ItemPreviewSvg slot={slot} element={eq.element} className="w-10 h-10" />} />
                      <span className="ui-num text-[10px] text-[#ffd23e]">Lv.{eq.level}</span>
                    </>
                  ) : (
                    <span className="opacity-45 py-1"><UiIcon name={SLOT_ICONS[slot]} className="w-7 h-7" /></span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected item */}
          {selectedItem && (
            <div className="ui-card !items-stretch !justify-start px-3 py-2.5 cursor-default"
              style={{ borderColor: `${RARITY_COLORS[selectedItem.rarity]}99` }}>
              <div className="flex items-center gap-3">
                <GameIcon id={selectedItem.templateId} className="w-14 h-14 sm:w-16 sm:h-16 rounded-[22%] shrink-0"
                  style={{ boxShadow: `0 0 0 2px ${RARITY_COLORS[selectedItem.rarity]}, 0 5px 12px rgba(4,20,48,.45)` }}
                  fallback={<ItemPreviewSvg slot={selectedItem.slot} element={selectedItem.element} className="w-14 h-14 shrink-0" />} />
                <div className="min-w-0 flex-1 text-left">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className="ui-title text-base truncate">{selectedItem.name}</span>
                    <span className="w-2 h-2 rounded-full shrink-0"
                      title={`${selectedItem.rarity} · ${selectedItem.element}`}
                      style={{ backgroundColor: ELEMENT_COLORS[selectedItem.element] }} />
                    <span className="ui-num text-xs text-[#ffd23e]">Lv.{selectedItem.level}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {formatModifierList(getScaledEquipmentStats(selectedItem)).map((line) => (
                      <span key={line} className="ui-chip !text-[11px] !py-0 text-[#8ff0a8]">{line}</span>
                    ))}
                    {compText && <span className="ui-chip !text-[11px] !py-0 text-[#9be7ff]" title="Compared to equipped">{compText}</span>}
                  </div>
                  <p className="mt-1 text-[10px] text-[#dceeff]/80 truncate" title={selectedItem.passiveDescription}>
                    {selectedItem.passiveName}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex gap-2">
                {isSelectedEquipped ? (
                  <button type="button" onClick={() => onUnequip(selectedItem.slot)} className="ui-btn flex-1"
                    aria-label={`Unequip ${selectedItem.name}`} title="Unequip">
                    <UiIcon name="close" />
                  </button>
                ) : (
                  <button type="button" onClick={() => onEquip(selectedItem.id)} className="ui-btn ui-btn-accent flex-1"
                    aria-label={`Equip ${selectedItem.name}`} title="Equip">
                    <UiIcon name="check" className="w-6 h-6" />
                  </button>
                )}
                <button type="button" disabled={!canUpgrade} onClick={() => onUpgrade(selectedItem.id)}
                  className={`ui-btn flex-1 px-2 ${canUpgrade ? 'ui-btn-primary' : ''}`}
                  aria-label={selectedItem.level >= ECONOMY_CONFIG.maxEquipmentLevel
                    ? 'Max level' : `Upgrade for ${upgradeCost} gold`}
                  title={selectedItem.level >= ECONOMY_CONFIG.maxEquipmentLevel ? 'Max level' : 'Upgrade'}>
                  <UiIcon name="upgrade" />
                  {selectedItem.level >= ECONOMY_CONFIG.maxEquipmentLevel
                    ? <UiIcon name="star" className="w-4 h-4" />
                    : <><GoldCoinIcon className="w-5 h-5" />{upgradeCost}</>}
                </button>
                <button type="button" onClick={() => onSell(selectedItem.id)} className="ui-btn px-3"
                  aria-label={`Sell ${selectedItem.name} for ${selectedItem.sellValue} gold`} title="Sell">
                  <UiIcon name="sell" /><span className="ui-num text-sm">+{selectedItem.sellValue}</span>
                </button>
              </div>
            </div>
          )}

          {/* Inventory */}
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5" role="group" aria-label={`Inventory ${hud.inventory.length} items`}>
            {hud.inventory.map((item) => {
              const isEq = hud.equipped[item.slot]?.id === item.id;
              const isSel = selectedItem?.id === item.id;
              return (
                <button key={item.id} type="button" aria-pressed={isSel}
                  onClick={() => setSelectedId(item.id)}
                  aria-label={`${item.name}, ${item.rarity}, level ${item.level}${isEq ? ', equipped' : ''}`}
                  title={`${item.name} · Lv.${item.level}`}
                  className="ui-card py-1.5"
                  style={{ borderColor: isSel ? '#fff' : `${RARITY_COLORS[item.rarity]}77` }}>
                  {isEq && <span className="ui-check"><UiIcon name="check" /></span>}
                  <GameIcon id={item.templateId} className="w-10 h-10 sm:w-11 sm:h-11 rounded-[22%]"
                  style={{ boxShadow: `0 0 0 1.5px ${RARITY_COLORS[item.rarity]}88` }}
                  fallback={<ItemPreviewSvg slot={item.slot} element={item.element} className="w-10 h-10" />} />
                  <span className="ui-num text-[10px] opacity-85">Lv.{item.level}</span>
                </button>
              );
            })}
          </div>

          {/* Synergies */}
          {hud.activeSynergies.length > 0 && (
            <div className="flex flex-wrap gap-1.5" aria-label="Elemental synergies">
              {hud.activeSynergies.map((syn) => {
                const active = syn.activeTierIndex >= 0;
                return (
                  <span key={syn.id} title={`${syn.activeLabel} — ${syn.activeDescription}`}
                    className={`ui-chip ${active ? '' : 'opacity-60'}`} style={{ color: syn.colorHex }}>
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: syn.colorHex }} />
                    <span className="text-white">{syn.count}/{syn.nextRequired ?? syn.count}</span>
                    {active && <UiIcon name="check" className="w-3.5 h-3.5 text-[#8ff0a8]" />}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
