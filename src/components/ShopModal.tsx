import { formatModifierList, RARITY_COLORS } from '../game/data/equipmentData';
import { ELEMENT_COLORS } from '../game/data/synergyData';
import type { HudSnapshot } from '../game/types';
import { CoinIconSvg } from './Icons';
import { useDialogFocus } from './useDialogFocus';
import { BagIconSvg, ItemPreviewSvg, SpecialItemSvg } from './ItemIcons';

interface ShopModalProps {
  hud: HudSnapshot;
  onBuyOffer: (offerId: string) => void;
  onReroll: () => void;
  onOpenInventory: () => void;
  onNextWave: () => void;
}

export function ShopModal({
  hud,
  onBuyOffer,
  onReroll,
  onOpenInventory,
  onNextWave,
}: ShopModalProps) {
  const canReroll = hud.gold >= hud.shopRerollCost;
  const dialogRef = useDialogFocus<HTMLDivElement>(hud.waveNumber);

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Equipment Shop"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#101627]/78 p-2.5 sm:p-4"
    >
      <div className="w-full max-w-[660px] max-h-[92dvh] flex flex-col rounded-2xl bg-[#1d253d] border border-[#ffd15c]/65 shadow-[0_18px_46px_rgba(6,10,24,0.72)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#344269] bg-[#182036]">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-[#ffd15c] font-bold whitespace-nowrap">
              Next · Wave {hud.waveNumber + 1}
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#f7f4ec] whitespace-nowrap">
              Sanctuary Shop
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-xl bg-[#27314f] border border-[#ffd15c]/50 px-3 py-1.5 text-sm font-bold text-[#ffd15c] tabular-nums">
              <CoinIconSvg className="w-4 h-4" />
              {hud.gold}
            </span>
            <button
              type="button"
              onClick={onOpenInventory}
              className="min-h-[40px] px-3 rounded-xl bg-[#2a3556] hover:bg-[#38466f] text-xs font-bold text-[#f4f7ff] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <BagIconSvg className="w-4 h-4" />
              Bag
            </button>
          </div>
        </div>

        {/* Shop Offers */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-2.5 no-scrollbar">
          {hud.shopOffers.map((offer) => {
            const affordable = !offer.purchased && hud.gold >= offer.cost;
            if (offer.kind === 'equipment' && offer.item) {
              const item = offer.item;
              const stats = formatModifierList(item.baseStats).slice(0, 3);
              return (
                <div
                  key={offer.id}
                  style={{ borderColor: `${RARITY_COLORS[item.rarity]}77` }}
                  className={`rounded-xl border p-3 flex items-center gap-3 ${
                    offer.purchased ? 'bg-[#1a2238]/60 opacity-55' : 'bg-[#25304d]'
                  }`}
                >
                  <ItemPreviewSvg slot={item.slot} element={item.element} className="w-11 h-11 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-display text-sm sm:text-base font-bold text-[#f7f4ec]">
                        {item.name}
                      </span>
                      <span
                        style={{ color: RARITY_COLORS[item.rarity] }}
                        className="text-[10px] font-bold uppercase"
                      >
                        {item.rarity}
                      </span>
                      <span
                        style={{ color: ELEMENT_COLORS[item.element] }}
                        className="text-[10px] font-bold"
                      >
                        {item.element}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#c7d2eb]">
                      {stats.join(' · ')}
                    </p>
                    <p className="text-[10px] text-[#9eb0d6] truncate">
                      {item.passiveName}: {item.passiveDescription}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!affordable}
                    onClick={() => onBuyOffer(offer.id)}
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold tabular-nums shrink-0 ${
                      offer.purchased
                        ? 'bg-[#242e47] text-[#8090b5]'
                        : affordable
                          ? 'bg-[#ffd15c] hover:bg-[#ffdc7c] text-[#241905] cursor-pointer'
                          : 'bg-[#2c354f] text-[#7a89ad] cursor-not-allowed'
                    }`}
                  >
                    {offer.purchased ? 'Owned' : `${offer.cost}g`}
                  </button>
                </div>
              );
            }

            if (offer.kind === 'special' && offer.special) {
              const sp = offer.special;
              return (
                <div
                  key={offer.id}
                  className={`rounded-xl border border-[#4a6296]/70 p-3 flex items-center gap-3 ${
                    offer.purchased ? 'bg-[#1a2238]/60 opacity-55' : 'bg-[#222d4a]'
                  }`}
                >
                  <SpecialItemSvg kind={sp.kind} className="w-11 h-11 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-display text-sm sm:text-base font-bold text-[#f7f4ec]">
                        {sp.name}
                      </span>
                      <span className="text-[11px] font-bold text-[#5cd66e]">
                        {sp.effectLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#b8c6e3]">{sp.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!affordable}
                    onClick={() => onBuyOffer(offer.id)}
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold tabular-nums shrink-0 ${
                      offer.purchased
                        ? 'bg-[#242e47] text-[#8090b5]'
                        : affordable
                          ? 'bg-[#ffd15c] hover:bg-[#ffdc7c] text-[#241905] cursor-pointer'
                          : 'bg-[#2c354f] text-[#7a89ad] cursor-not-allowed'
                    }`}
                  >
                    {offer.purchased ? 'Bought' : `${offer.cost}g`}
                  </button>
                </div>
              );
            }

            return null;
          })}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-t border-[#344269] bg-[#182036]">
          <button
            type="button"
            disabled={!canReroll}
            onClick={onReroll}
            className={`min-h-[46px] px-4 rounded-xl text-xs sm:text-sm font-bold tabular-nums border ${
              canReroll
                ? 'bg-[#2a3556] hover:bg-[#38466f] border-[#6178b5] text-[#f4f7ff] cursor-pointer'
                : 'bg-[#212a42] border-[#313e61] text-[#7585aa] cursor-not-allowed'
            }`}
          >
            Reroll ({hud.shopRerollCost}g)
          </button>
          <button
            type="button"
            onClick={onNextWave}
            className="min-h-[46px] flex-1 rounded-xl bg-[#5cd66e] hover:bg-[#70e381] text-[#102419] font-display text-sm sm:text-base font-bold tracking-wide cursor-pointer"
          >
            Start Wave {hud.waveNumber + 1}
          </button>
        </div>
      </div>
    </div>
  );
}
