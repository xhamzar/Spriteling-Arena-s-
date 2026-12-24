import { useState } from 'react';
import { computeEquipmentUpgradeCost, ECONOMY_CONFIG } from '../game/data/economyData';
import {
  EQUIPMENT_SLOTS,
  formatModifierList,
  getScaledEquipmentStats,
  RARITY_COLORS,
} from '../game/data/equipmentData';
import { ELEMENT_COLORS } from '../game/data/synergyData';
import type { EquipmentItem, EquipmentSlot, HudSnapshot } from '../game/types';
import { CoinIconSvg } from './Icons';
import { useDialogFocus } from './useDialogFocus';
import { ItemPreviewSvg, UpgradeIconSvg } from './ItemIcons';

interface EquipmentInventoryModalProps {
  hud: HudSnapshot;
  onEquip: (itemId: string) => void;
  onUnequip: (slot: EquipmentSlot) => void;
  onUpgrade: (itemId: string) => void;
  onSell: (itemId: string) => void;
  onClose: () => void;
}

const SLOT_LABELS: Record<EquipmentSlot, string> = {
  weapon: 'Weapon',
  armor: 'Armor',
  boots: 'Boots',
  accessory: 'Accessory',
  artifact: 'Artifact',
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
  hud,
  onEquip,
  onUnequip,
  onUpgrade,
  onSell,
  onClose,
}: EquipmentInventoryModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(hud.inventory[0]?.id ?? null);
  const selectedItem = hud.inventory.find((i) => i.id === selectedId) ?? hud.inventory[0] ?? null;
  const equippedInSlot = selectedItem ? hud.equipped[selectedItem.slot] : undefined;
  const isSelectedEquipped = Boolean(selectedItem && equippedInSlot?.id === selectedItem.id);
  const upgradeCost = selectedItem
    ? computeEquipmentUpgradeCost(selectedItem.level, selectedItem.rarity)
    : 0;
  const canUpgrade = Boolean(
    selectedItem &&
      selectedItem.level < ECONOMY_CONFIG.maxEquipmentLevel &&
      hud.gold >= upgradeCost,
  );
  const compText = selectedItem ? comparePrimaryStat(selectedItem, equippedInSlot) : null;
  const dialogRef = useDialogFocus<HTMLDivElement>();

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Equipment and Synergies"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#101627]/80 p-2.5 sm:p-4"
    >
      <div className="w-full max-w-[720px] max-h-[92dvh] flex flex-col rounded-2xl bg-[#1d253d] border border-[#5a6ea3]/70 shadow-[0_18px_46px_rgba(6,10,24,0.75)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#344269] bg-[#182036]">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#f7f4ec]">
              Gear &amp; Synergies
            </h2>
            <p className="text-[11px] text-[#aebad6] inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-bold text-[#ffd15c] tabular-nums">
                <CoinIconSvg className="w-3.5 h-3.5" />
                {hud.gold} Gold
              </span>
              <span>·</span>
              <span>
                ATK {hud.playerAttackDamage} · DEF {hud.playerDefense} · HP {hud.playerMaxHp}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#2a3556] hover:bg-[#38466f] text-sm font-bold text-[#f4f7ff] cursor-pointer"
          >
            Done
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 no-scrollbar">
          {/* 5 Equipped Slots */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-bold text-[#9db0d6] mb-2">
              Equipped ({Object.keys(hud.equipped).length}/5)
            </h3>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
              {EQUIPMENT_SLOTS.map((slot) => {
                const eq = hud.equipped[slot];
                const isSel = eq && selectedItem?.id === eq.id;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => eq && setSelectedId(eq.id)}
                    style={{ borderColor: eq ? RARITY_COLORS[eq.rarity] : '#3a4973' }}
                    className={`rounded-xl border p-1.5 sm:p-2 flex flex-col items-center text-center min-h-[76px] sm:min-h-[88px] transition-colors ${
                      eq ? 'bg-[#26314f] cursor-pointer' : 'bg-[#171e33]/75 border-dashed'
                    } ${isSel ? 'ring-2 ring-[#5cd66e]' : ''}`}
                  >
                    {eq ? (
                      <>
                        <ItemPreviewSvg slot={slot} element={eq.element} className="w-8 h-8 sm:w-10 sm:h-10" />
                        <span className="mt-1 text-[10px] font-bold text-[#f4f7ff] line-clamp-1">
                          {eq.name}
                        </span>
                        <span className="text-[9px] font-semibold text-[#ffd15c] tabular-nums">
                          Lv.{eq.level}
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg border border-dashed border-[#465785] flex items-center justify-center text-[10px] text-[#7c8eb8]">
                          —
                        </div>
                        <span className="mt-1.5 text-[10px] text-[#8fa1c7]">
                          {SLOT_LABELS[slot]}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Item Inspector & Actions */}
          {selectedItem && (
            <div
              style={{ borderColor: `${RARITY_COLORS[selectedItem.rarity]}88` }}
              className="rounded-xl bg-[#25304d] border p-3.5"
            >
              <div className="flex items-start gap-3">
                <ItemPreviewSvg
                  slot={selectedItem.slot}
                  element={selectedItem.element}
                  className="w-12 h-12 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-display text-base font-bold text-[#f7f4ec]">
                      {selectedItem.name}
                    </span>
                    <span
                      style={{ color: RARITY_COLORS[selectedItem.rarity] }}
                      className="text-[11px] font-bold uppercase tracking-wider"
                    >
                      {selectedItem.rarity}
                    </span>
                    <span className="text-[11px] text-[#ffd15c] font-bold tabular-nums">
                      Lv.{selectedItem.level}
                    </span>
                    <span
                      style={{ color: ELEMENT_COLORS[selectedItem.element] }}
                      className="text-[11px] font-bold"
                    >
                      {selectedItem.element}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#b8c6e3]">{selectedItem.description}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {formatModifierList(getScaledEquipmentStats(selectedItem)).map((line) => (
                      <span
                        key={line}
                        className="rounded-md bg-[#182036] px-2 py-0.5 text-[11px] font-semibold text-[#5cd66e] tabular-nums"
                      >
                        {line}
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-[#d9e4ff]">
                    <span className="font-bold text-[#ffd15c]">{selectedItem.passiveName}:</span>{' '}
                    {selectedItem.passiveDescription}
                  </p>
                  {compText && (
                    <p className="mt-1 text-[11px] font-semibold text-[#9fc5ff]">
                      vs. Equipped: {compText}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-[1fr_1.45fr_auto] gap-1.5 sm:gap-2">
                {isSelectedEquipped ? (
                  <button
                    type="button"
                    onClick={() => onUnequip(selectedItem.slot)}
                    className="min-h-[40px] rounded-xl bg-[#344269] hover:bg-[#425382] px-2 text-xs font-bold text-[#f4f7ff] cursor-pointer whitespace-nowrap"
                  >
                    Unequip
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onEquip(selectedItem.id)}
                    className="min-h-[40px] rounded-xl bg-[#5cd66e] hover:bg-[#70e381] px-2 text-xs font-bold text-[#102419] cursor-pointer whitespace-nowrap"
                  >
                    Equip
                  </button>
                )}

                <button
                  type="button"
                  disabled={!canUpgrade}
                  onClick={() => onUpgrade(selectedItem.id)}
                  className={`min-h-[40px] rounded-xl px-2 text-xs font-bold inline-flex items-center justify-center gap-1 tabular-nums whitespace-nowrap ${
                    canUpgrade
                      ? 'bg-[#f5b83d] hover:bg-[#ffc857] text-[#241905] cursor-pointer'
                      : 'bg-[#2c354f] text-[#7a89ad] cursor-not-allowed'
                  }`}
                >
                  <UpgradeIconSvg className="w-3.5 h-3.5 shrink-0" />
                  {selectedItem.level >= ECONOMY_CONFIG.maxEquipmentLevel
                    ? 'Max'
                    : `Upgrade (${upgradeCost}g)`}
                </button>

                <button
                  type="button"
                  onClick={() => onSell(selectedItem.id)}
                  className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-[#3a2433] hover:bg-[#523047] text-xs font-bold text-[#ff9bb0] tabular-nums cursor-pointer whitespace-nowrap"
                >
                  Sell +{selectedItem.sellValue}g
                </button>
              </div>
            </div>
          )}

          {/* Owned Inventory Grid */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-bold text-[#9db0d6] mb-2">
              Inventory ({hud.inventory.length})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {hud.inventory.map((item) => {
                const isEq = hud.equipped[item.slot]?.id === item.id;
                const isSel = selectedItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    style={{ borderColor: isSel ? '#5cd66e' : `${RARITY_COLORS[item.rarity]}66` }}
                    className={`rounded-xl border p-2 flex items-center gap-2 text-left bg-[#242e4a] hover:bg-[#2e3b5f] cursor-pointer ${
                      isSel ? 'ring-1 ring-[#5cd66e]' : ''
                    }`}
                  >
                    <ItemPreviewSvg slot={item.slot} element={item.element} className="w-9 h-9 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#f4f7ff] truncate">{item.name}</div>
                      <div className="text-[10px] text-[#aebad6] flex items-center gap-1.5 tabular-nums">
                        <span style={{ color: RARITY_COLORS[item.rarity] }}>{item.rarity}</span>
                        <span>Lv.{item.level}</span>
                        {isEq && <span className="text-[#5cd66e] font-bold">ON</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Elemental Synergies */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-bold text-[#9db0d6] mb-2">
              Elemental Synergies
            </h3>
            {hud.activeSynergies.length === 0 ? (
              <p className="text-xs text-[#91a3cc]">Equip matching elemental items to unlock synergies.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {hud.activeSynergies.map((syn) => {
                  const active = syn.activeTierIndex >= 0;
                  return (
                    <div
                      key={syn.id}
                      style={{ borderColor: active ? syn.colorHex : '#394870' }}
                      className="rounded-xl border bg-[#222b45] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold" style={{ color: syn.colorHex }}>
                          {syn.activeLabel}
                        </span>
                        <span className="text-[10px] font-bold text-[#c7d2eb] tabular-nums">
                          {active ? 'ACTIVE' : `${syn.count}/${syn.nextRequired ?? 2}`}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#aebad6]">{syn.activeDescription}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
