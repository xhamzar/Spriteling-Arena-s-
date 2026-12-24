import { formatModifierList, RARITY_COLORS } from '../game/data/equipmentData';
import { ELEMENT_COLORS } from '../game/data/synergyData';
import type { HudSnapshot } from '../game/types';
import { UiIcon, uiPalette } from './Icons';
import { useDialogFocus } from './useDialogFocus';
import { GameIcon, GoldCoinIcon, ItemPreviewSvg, SpecialItemSvg } from './ItemIcons';

interface ShopModalProps {
  hud: HudSnapshot;
  onBuyOffer: (offerId: string) => void;
  onReroll: () => void;
  onOpenInventory: () => void;
  onNextWave: () => void;
}

export function ShopModal({ hud, onBuyOffer, onReroll, onOpenInventory, onNextWave }: ShopModalProps) {
  const canReroll = hud.gold >= hud.shopRerollCost;
  const dialogRef = useDialogFocus<HTMLDivElement>(hud.waveNumber);

  return (
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Equipment Shop"
      className="ui-scope fixed inset-0 z-30 flex items-center justify-center bg-[#0a1a38]/70 p-2.5 sm:p-4"
      style={uiPalette(hud.selectedCharacterId)}>
      <div className="ui-panel w-full max-w-[600px] max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <span className="inline-flex items-center gap-1.5 mr-auto" title={`Next wave ${hud.waveNumber + 1}`}>
            <UiIcon name="shop" className="w-6 h-6 text-[#ffd23e]" />
            <span className="ui-title text-lg">Shop</span>
            <span className="ui-chip"><UiIcon name="wave" className="w-3.5 h-3.5" />{hud.waveNumber + 1}</span>
          </span>
          <span className="ui-chip" title="Gold">
            <GoldCoinIcon className="w-[1.15rem] h-[1.15rem]" />{hud.gold}
          </span>
          <button type="button" onClick={onOpenInventory} className="ui-btn"
            aria-label="Open gear" title="Gear">
            <UiIcon name="bag" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-2 space-y-2 no-scrollbar">
          {hud.shopOffers.map((offer) => {
            const affordable = !offer.purchased && hud.gold >= offer.cost;
            if (offer.kind === 'equipment' && offer.item) {
              const item = offer.item;
              const stats = formatModifierList(item.baseStats).slice(0, 3);
              return (
                <div key={offer.id} className={`ui-card !flex-row !items-center !justify-start gap-3 px-3 py-2 cursor-default ${offer.purchased ? 'opacity-55' : ''}`}
                  style={{ borderColor: `${RARITY_COLORS[item.rarity]}88` }}>
                  <GameIcon id={item.templateId} className="w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] shrink-0"
                    style={{ boxShadow: `0 0 0 2px ${RARITY_COLORS[item.rarity]}, 0 4px 10px rgba(4,20,48,.45)` }}
                    fallback={<ItemPreviewSvg slot={item.slot} element={item.element} className="w-12 h-12 shrink-0" />} />
                  <div className="min-w-0 flex-1 text-left">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="ui-title text-sm truncate">{item.name}</span>
                      <span className="w-2 h-2 rounded-full shrink-0" title={`${item.rarity} · ${item.element}`}
                        style={{ backgroundColor: ELEMENT_COLORS[item.element] }} />
                    </div>
                    <p className="ui-num text-[11px] text-[#8ff0a8] truncate">{stats.join(' · ')}</p>
                    <p className="text-[10px] text-[#dceeff]/80 truncate">{item.passiveName}</p>
                  </div>
                  <button type="button" disabled={!affordable} onClick={() => onBuyOffer(offer.id)}
                    aria-label={offer.purchased ? `${item.name} owned` : `Buy ${item.name} for ${offer.cost} gold`}
                    title={offer.purchased ? 'Owned' : `Buy · ${offer.cost} gold`}
                    className={`ui-btn shrink-0 px-3 ${affordable ? 'ui-btn-primary' : ''}`}>
                    {offer.purchased ? <UiIcon name="check" /> : <><GoldCoinIcon className="w-5 h-5" />{offer.cost}</>}
                  </button>
                </div>
              );
            }
            if (offer.kind === 'special' && offer.special) {
              const sp = offer.special;
              return (
                <div key={offer.id} className={`ui-card !flex-row !items-center !justify-start gap-3 px-3 py-2 cursor-default ${offer.purchased ? 'opacity-55' : ''}`}>
                  <GameIcon id={sp.id} className="w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] shrink-0"
                    style={{ boxShadow: '0 4px 10px rgba(4,20,48,.45)' }}
                    fallback={<SpecialItemSvg kind={sp.kind} className="w-12 h-12 shrink-0" />} />
                  <div className="min-w-0 flex-1 text-left">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="ui-title text-sm truncate">{sp.name}</span>
                      <span className="ui-num text-[11px] text-[#8ff0a8] whitespace-nowrap">{sp.effectLabel}</span>
                    </div>
                    <p className="text-[10px] text-[#dceeff]/80 truncate">{sp.description}</p>
                  </div>
                  <button type="button" disabled={!affordable} onClick={() => onBuyOffer(offer.id)}
                    aria-label={offer.purchased ? `${sp.name} bought` : `Buy ${sp.name} for ${offer.cost} gold`}
                    title={offer.purchased ? 'Bought' : `Buy · ${offer.cost} gold`}
                    className={`ui-btn shrink-0 px-3 ${affordable ? 'ui-btn-primary' : ''}`}>
                    {offer.purchased ? <UiIcon name="check" /> : <><GoldCoinIcon className="w-5 h-5" />{offer.cost}</>}
                  </button>
                </div>
              );
            }
            return null;
          })}
        </div>

        <div className="flex items-center gap-2 px-3 py-2.5">
          <button type="button" disabled={!canReroll} onClick={onReroll} className="ui-btn px-3"
            aria-label={`Reroll shop for ${hud.shopRerollCost} gold`} title="Reroll">
            <UiIcon name="dice" /><GoldCoinIcon className="w-5 h-5" />{hud.shopRerollCost}
          </button>
          <button type="button" onClick={onNextWave}
            className="ui-btn ui-btn-primary flex-1 !min-h-[3.25rem]"
            aria-label={`Start wave ${hud.waveNumber + 1}`} title={`Start wave ${hud.waveNumber + 1}`}>
            <UiIcon name="play" className="w-6 h-6" />
            <span className="ui-num text-lg">{hud.waveNumber + 1}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
