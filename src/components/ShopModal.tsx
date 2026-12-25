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
      className="ui-scope ui-overlay z-30"
      style={uiPalette(hud.selectedCharacterId)}>
      <div className="ui-panel ui-dialog max-w-[600px]">
        <div className="ui-dialog-head">
          <span className="ui-dialog-icon" aria-hidden="true"><UiIcon name="shop" /></span>
          <h2 className="ui-dialog-title">Shop</h2>
          <span className="ui-dialog-head-actions">
            <span className="ui-chip" title="Gold">
              <GoldCoinIcon className="w-[1.15rem] h-[1.15rem]" />{hud.gold}
            </span>
            <button type="button" onClick={onOpenInventory} className="ui-btn"
              aria-label="Open gear" title="Gear">
              <UiIcon name="bag" />
            </button>
          </span>
        </div>

        <div className="ui-dialog-scroll">
          <div className="shop-grid">
            {hud.shopOffers.map((offer) => {
              const affordable = !offer.purchased && hud.gold >= offer.cost;
              if (offer.kind === 'equipment' && offer.item) {
                const item = offer.item;
                const stats = formatModifierList(item.baseStats).slice(0, 3);
                return (
                  <div key={offer.id}
                    className={`ui-card shop-card ${offer.purchased ? 'opacity-60' : ''}`}
                    style={{ borderColor: `${RARITY_COLORS[item.rarity]}99` }}>
                    {offer.purchased && <span className="ui-check"><UiIcon name="check" /></span>}
                    <div className="shop-card-top">
                      <GameIcon id={item.templateId} className="w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] shrink-0"
                        style={{ boxShadow: `0 0 0 2px ${RARITY_COLORS[item.rarity]}, 0 4px 10px rgba(4,15,34,.45)` }}
                        fallback={<ItemPreviewSvg slot={item.slot} element={item.element} className="w-12 h-12 shrink-0" />} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-1.5 min-w-0">
                          <span className="ui-title text-sm leading-tight">{item.name}</span>
                          <span className="mt-1 w-2 h-2 rounded-full shrink-0" title={`${item.rarity} · ${item.element}`}
                            style={{ backgroundColor: ELEMENT_COLORS[item.element] }} />
                        </div>
                        <p className="ui-num mt-1 text-[11px] leading-snug text-[#6ee7b7]">{stats.join(' · ')}</p>
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] leading-snug text-[#b9cbe6]" title={item.passiveDescription}>
                      {item.passiveName}
                    </p>
                    <button type="button" disabled={!affordable} onClick={() => onBuyOffer(offer.id)}
                      aria-label={offer.purchased ? `${item.name} owned` : `Buy ${item.name} for ${offer.cost} gold`}
                      title={offer.purchased ? 'Owned' : `Buy · ${offer.cost} gold`}
                      className={`ui-btn shop-buy ${offer.purchased ? 'ui-btn-green' : affordable ? 'ui-btn-blue' : ''}`}>
                      {offer.purchased
                        ? <UiIcon name="check" />
                        : <><GoldCoinIcon className="w-5 h-5" />{offer.cost}</>}
                    </button>
                  </div>
                );
              }
              if (offer.kind === 'special' && offer.special) {
                const sp = offer.special;
                return (
                  <div key={offer.id} className={`ui-card shop-card ${offer.purchased ? 'opacity-60' : ''}`}>
                    {offer.purchased && <span className="ui-check"><UiIcon name="check" /></span>}
                    <div className="shop-card-top">
                      <GameIcon id={sp.id} className="w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] shrink-0"
                        style={{ boxShadow: '0 4px 10px rgba(4,15,34,.45)' }}
                        fallback={<SpecialItemSvg kind={sp.kind} className="w-12 h-12 shrink-0" />} />
                      <div className="min-w-0 flex-1">
                        <span className="ui-title block text-sm leading-tight">{sp.name}</span>
                        <span className="ui-num mt-1 block text-[11px] leading-snug text-[#6ee7b7]">{sp.effectLabel}</span>
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] leading-snug text-[#b9cbe6]">{sp.description}</p>
                    <button type="button" disabled={!affordable} onClick={() => onBuyOffer(offer.id)}
                      aria-label={offer.purchased ? `${sp.name} bought` : `Buy ${sp.name} for ${offer.cost} gold`}
                      title={offer.purchased ? 'Bought' : `Buy · ${offer.cost} gold`}
                      className={`ui-btn shop-buy ${offer.purchased ? 'ui-btn-green' : affordable ? 'ui-btn-blue' : ''}`}>
                      {offer.purchased
                        ? <UiIcon name="check" />
                        : <><GoldCoinIcon className="w-5 h-5" />{offer.cost}</>}
                    </button>
                  </div>
                );
              }
              return null;
            })}
          </div>
        </div>

        <div className="ui-dialog-foot">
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
