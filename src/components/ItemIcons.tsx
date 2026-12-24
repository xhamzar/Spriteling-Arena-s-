import { useState, type CSSProperties, type ReactNode } from 'react';
import { ELEMENT_COLORS } from '../game/data/synergyData';
import { EquipmentSlot, type ElementType } from '../game/types';
import { CoinIconSvg } from './Icons';

/**
 * Nano Banana 3 item/skill icons (HOK/ML style: rounded square, gold frame,
 * glossy 3D object), one WebP per game id under assets/icons/.
 * A few equipment templateIds differ from their display-name icon file.
 */
const ICON_ALIASES: Record<string, string> = {
  umbra_scythe: 'twilight_baton',
  thunder_greaves: 'thunder_boots',
  stone_aegis_charm: 'stone_aegis',
  sunburst_bell: 'storm_bell',
  tempest_pinwheel: 'cloud_pinwheel',
  earth_totem: 'pebble_totem',
};

export function gameIconSrc(id: string): string {
  return `assets/icons/${ICON_ALIASES[id] ?? id}.webp`;
}

interface GameIconProps {
  id: string;
  className?: string;
  style?: CSSProperties;
  /** Rendered instead if the icon file is missing/fails to load. */
  fallback?: ReactNode;
}

export function GameIcon({ id, className = 'w-11 h-11 rounded-[22%]', style, fallback }: GameIconProps) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback ?? null}</>;
  return (
    <img
      src={gameIconSrc(id)}
      alt=""
      aria-hidden="true"
      draggable={false}
      onError={() => setFailed(true)}
      className={`${className} object-cover select-none`}
      style={style}
    />
  );
}

export function GoldCoinIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <GameIcon
      id="gold_coin"
      className={`${className} rounded-full shrink-0`}
      fallback={<CoinIconSvg className={className} />}
    />
  );
}

interface ItemPreviewSvgProps {
  slot: EquipmentSlot;
  element: ElementType;
  className?: string;
}

export function ItemPreviewSvg({ slot, element, className = 'w-9 h-9' }: ItemPreviewSvgProps) {
  const accent = ELEMENT_COLORS[element] ?? '#5cd66e';

  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="9" fill="#182036" stroke={accent} strokeWidth="2" strokeOpacity="0.65" />
      {slot === EquipmentSlot.WEAPON && (
        <g>
          <path d="M12 28 L27 11 L30 14 L15 31 Z" fill={accent} stroke="#fff7eb" strokeWidth="1.2" />
          <path d="M14 23 L19 28" stroke="#ffd15c" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="11.5" cy="29.5" r="2.2" fill="#ffd15c" />
          <circle cx="27" cy="11" r="2.4" fill="#ffffff" fillOpacity="0.85" />
        </g>
      )}
      {slot === EquipmentSlot.ARMOR && (
        <g>
          <path
            d="M12 12 L20 9 L28 12 L30 22 L20 31 L10 22 Z"
            fill={accent}
            stroke="#fff7eb"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M20 12 L20 27" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="1.6" />
          <circle cx="20" cy="19" r="3" fill="#ffd15c" />
        </g>
      )}
      {slot === EquipmentSlot.BOOTS && (
        <g>
          <path
            d="M14 11 L21 11 L21 22 L29 24 Q31 28 28 29 L13 29 Q11 26 14 22 Z"
            fill={accent}
            stroke="#fff7eb"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <rect x="13" y="27" width="16" height="3" rx="1.2" fill="#ffd15c" />
          <path d="M14 15 L21 15" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="1.8" />
        </g>
      )}
      {slot === EquipmentSlot.ACCESSORY && (
        <g>
          <circle cx="20" cy="22" r="8.5" fill="none" stroke="#ffd15c" strokeWidth="3.2" />
          <path d="M20 9 L24 14 L20 18 L16 14 Z" fill={accent} stroke="#fff7eb" strokeWidth="1.2" />
          <circle cx="19" cy="13" r="1.2" fill="#ffffff" />
        </g>
      )}
      {slot === EquipmentSlot.ARTIFACT && (
        <g>
          <circle cx="20" cy="20" r="10.5" fill={accent} fillOpacity="0.22" />
          <path
            d="M20 8 L24 16 L32 20 L24 24 L20 32 L16 24 L8 20 L16 16 Z"
            fill={accent}
            stroke="#fff7eb"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="20" r="3.4" fill="#ffd15c" />
        </g>
      )}
    </svg>
  );
}

export function SpecialItemSvg({ kind, className = 'w-9 h-9' }: { kind: string; className?: string }) {
  const color =
    kind === 'heal_pct'
      ? '#62db74'
      : kind === 'max_hp_potion'
        ? '#ff7a9d'
        : kind === 'xp_tome'
          ? '#6eb8ff'
          : kind === 'gold_charm'
            ? '#ffd15c'
            : '#ff8a3d';

  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="9" fill="#182036" stroke={color} strokeWidth="2" strokeOpacity="0.65" />
      <path d="M16 9 H24 V14 L29 24 Q29 30 20 30 Q11 30 11 24 L16 14 Z" fill={color} fillOpacity="0.88" stroke="#fff7eb" strokeWidth="1.3" />
      <rect x="15" y="7" width="10" height="3.2" rx="1.4" fill="#ffd15c" />
      <circle cx="17" cy="22" r="2.2" fill="#ffffff" fillOpacity="0.55" />
    </svg>
  );
}

export function BagIconSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8h12l1.5 11.5a2 2 0 0 1-2 2.2H6.5a2 2 0 0 1-2-2.2L6 8z" fill="currentColor" fillOpacity="0.16" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      <path d="M10 13h4" />
    </svg>
  );
}

export function ShopIconSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10h16v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9z" fill="currentColor" fillOpacity="0.14" />
      <path d="M3 10l2-5h14l2 5" />
      <path d="M9 21v-6h6v6" />
    </svg>
  );
}

export function UpgradeIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
    </svg>
  );
}
