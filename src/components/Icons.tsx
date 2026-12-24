import type { CSSProperties, ReactNode } from 'react';
import { getCharacterById } from '../game/data/characters';
import type { CharacterCustomization } from '../game/data/customization';

export function TitleEmblemSvg({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 124"
      className={className}
      role="img"
      aria-label="Spriteling Arena"
      fill="none"
    >
      {/* Flame Crest Icon */}
      <g transform="translate(210, 26)">
        <path
          d="M0 -22 C7 -11, 14 -6, 13 6 C12 14, 7 20, 0 21 C-7 20, -12 14, -13 6 C-14 -6, -7 -11, 0 -22 Z"
          fill="#f26419"
          stroke="#201622"
          strokeWidth="3"
        />
        <path
          d="M0 -10 C4 -3, 7 1, 6 9 C5 14, 3 17, 0 18 C-3 17, -5 14, -6 9 C-7 1, -4 -3, 0 -10 Z"
          fill="#ffd15c"
        />
        <path d="M-46 6 H-22 M22 6 H46" stroke="#e9b85b" strokeWidth="2" strokeLinecap="round" />
        <circle cx="-50" cy="6" r="2.5" fill="#e9b85b" />
        <circle cx="50" cy="6" r="2.5" fill="#e9b85b" />
      </g>

      {/* Main Display Wordmark */}
      <text
        x="210"
        y="78"
        textAnchor="middle"
        fill="#f9f2e4"
        stroke="#221826"
        strokeWidth="6"
        paintOrder="stroke fill"
        style={{
          fontFamily: '"Cinzel", Georgia, serif',
          fontSize: '39px',
          fontWeight: 800,
          letterSpacing: '0.07em',
        }}
      >
        SPRITELING
      </text>
      <text
        x="210"
        y="108"
        textAnchor="middle"
        fill="#f6b33c"
        stroke="#221826"
        strokeWidth="4.5"
        paintOrder="stroke fill"
        style={{
          fontFamily: '"Cinzel", Georgia, serif',
          fontSize: '23px',
          fontWeight: 700,
          letterSpacing: '0.28em',
        }}
      >
        ARENA
      </text>
    </svg>
  );
}

export function IgnisIconSvg({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true" fill="none">
      <rect x="2" y="2" width="32" height="32" rx="6" fill="#2d1f21" stroke="#e2a544" strokeWidth="2" />
      <path
        d="M18 5 C22 11, 27 14, 26 22 C25 27, 22 30, 18 30 C14 30, 11 27, 10 22 C9 14, 14 11, 18 5 Z"
        fill="#f26419"
        stroke="#1c1218"
        strokeWidth="1.5"
      />
      <path
        d="M18 12 C20 16, 22 18, 22 23 C21 26, 20 27, 18 28 C16 27, 15 26, 14 23 C14 18, 16 16, 18 12 Z"
        fill="#ffdd66"
      />
      <circle cx="15" cy="21" r="1.4" fill="#fff9e2" />
      <circle cx="21" cy="21" r="1.4" fill="#fff9e2" />
    </svg>
  );
}

export function ShadowlingIconSvg({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none">
      <path
        d="M12 2 L19 9 L17 20 L12 18 L7 20 L5 9 Z"
        fill="#3e245c"
        stroke="#140c1f"
        strokeWidth="1.6"
      />
      <path d="M8.5 11.5 L11 12.6" stroke="#d594ff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M15.5 11.5 L13 12.6" stroke="#d594ff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12 4 L13.5 7 L12 9 L10.5 7 Z" fill="#b95cff" />
    </svg>
  );
}

export function CoinIconSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none">
      <circle cx="12" cy="12" r="9" fill="#e6a32e" stroke="#241914" strokeWidth="2" />
      <circle cx="12" cy="12" r="6" fill="#ffd15c" stroke="#b57415" strokeWidth="1" />
      <path d="M12 8.2 L14 12 L12 15.8 L10 12 Z" fill="#b57415" />
    </svg>
  );
}

export function PauseIconSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

export function PlayIconSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M7 5.2 L19 12 L7 18.8 Z" />
    </svg>
  );
}

export function VolumeOnIconSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor" stroke="none" />
      <path d="M15.5 8.5a5 5 0 010 7" />
      <path d="M18.8 5.5a9.5 9.5 0 010 13" />
    </svg>
  );
}

export function VolumeOffIconSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor" stroke="none" />
      <path d="M16 9l5 6M21 9l-5 6" />
    </svg>
  );
}

/* ===== Minimal icon set: one rounded, chunky plush/arena family ===== */
export type UiIconName =
  | 'back' | 'play' | 'swords' | 'shirt' | 'crown' | 'gem' | 'palette' | 'sparkles'
  | 'smile' | 'eye' | 'rotate-left' | 'rotate-right' | 'reset' | 'check' | 'close'
  | 'bag' | 'shop' | 'dice' | 'next' | 'home' | 'restart' | 'pause' | 'gauge'
  | 'auto' | 'sword' | 'shield' | 'heart' | 'star' | 'wave' | 'sell' | 'upgrade'
  | 'trophy' | 'skull' | 'idle' | 'bounce' | 'walk' | 'run' | 'jump' | 'attack'
  | 'hurt' | 'sleep' | 'dance' | 'victory' | 'boot' | 'artifact' | 'clock';

const UI_PATHS: Record<UiIconName, ReactNode> = {
  back: <path d="M15 5l-7 7 7 7" />,
  play: <path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />,
  swords: (<><path d="M5 4l11 11" /><path d="M19 4L8 15" /><path d="M4 20l2.5-2.5M20 20l-2.5-2.5" /><circle cx="5.5" cy="18.5" r="1.6" /><circle cx="18.5" cy="18.5" r="1.6" /></>),
  shirt: <path d="M9 4L4.5 7 6.5 11 8.5 10v9.5h7V10l2 1 2-4L15 4a3 3 0 0 1-6 0z" />,
  crown: <path d="M4 17.5L3 8l5.5 4L12 5.5 15.5 12 21 8l-1 9.5zM5 20.5h14" />,
  gem: <path d="M7 4h10l3.5 5L12 20 3.5 9zM3.5 9h17M12 20L8.5 9 12 4l3.5 5z" />,
  palette: (<><path d="M12 4a8 8 0 1 0 0 16c1.2 0 1.6-.9 1.6-1.7 0-.7.5-1.3 1.3-1.3H17a4 4 0 0 0 4-4c0-4.4-4-9-9-9z" /><circle cx="8" cy="9" r="1.3" fill="currentColor" stroke="none" /><circle cx="12.5" cy="7.5" r="1.3" fill="currentColor" stroke="none" /><circle cx="16.5" cy="10.5" r="1.3" fill="currentColor" stroke="none" /></>),
  sparkles: (<><path d="M11 4l1.6 4.4L17 10l-4.4 1.6L11 16l-1.6-4.4L5 10l4.4-1.6z" /><path d="M18 14.5l.8 2.2 2.2.8-2.2.8L18 20.5l-.8-2.2-2.2-.8 2.2-.8z" /></>),
  smile: (<><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14a4.5 4.5 0 0 0 7 0" /><circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none" /><circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none" /></>),
  eye: (<><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" /><circle cx="12" cy="12" r="3" /></>),
  'rotate-left': (<><path d="M4 12a8 8 0 1 0 2.3-5.6" /><path d="M3.5 3.5v4h4" /></>),
  'rotate-right': (<><path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20.5 3.5v4h-4" /></>),
  reset: (<><path d="M4 12a8 8 0 1 0 2.3-5.6" /><path d="M3.5 3.5v4h4" /></>),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  bag: (<><path d="M5 8h14l-1.2 12H6.2z" /><path d="M9 10V6a3 3 0 0 1 6 0v4" /></>),
  shop: (<><path d="M4 9l1.5-4h13L20 9a3.2 3.2 0 0 1-6.4 0 3.2 3.2 0 0 1-3.2 0A3.2 3.2 0 0 1 4 9z" /><path d="M5.5 12.5V20h13v-7.5M9.5 20v-4.5h5V20" /></>),
  dice: (<><rect x="4" y="4" width="16" height="16" rx="4" /><circle cx="9" cy="9" r="1.4" fill="currentColor" stroke="none" /><circle cx="15" cy="15" r="1.4" fill="currentColor" stroke="none" /><circle cx="15" cy="9" r="1.4" fill="currentColor" stroke="none" /><circle cx="9" cy="15" r="1.4" fill="currentColor" stroke="none" /></>),
  next: (<><path d="M5 5.5v13l9-6.5z" fill="currentColor" stroke="none" /><path d="M17 5.5v13" /></>),
  home: <path d="M4 11l8-7 8 7M6.5 9.5V20h11V9.5" />,
  restart: (<><path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20.5 3.5v4h-4" /></>),
  pause: (<><path d="M8 5v14M16 5v14" /></>),
  gauge: (<><path d="M4 15a8 8 0 1 1 16 0" /><path d="M12 15l4.5-5" /><path d="M4 19h16" /></>),
  auto: (<><path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20.5 3.5v4h-4" /><path d="M12 9.5l1 2.5-1 2.5-1-2.5z" fill="currentColor" stroke="none" /></>),
  sword: (<><path d="M5 19L15.5 8.5" /><path d="M14 4l6 6-3.5.5L14 8z" /><path d="M4 20l1-3 2 2z" fill="currentColor" stroke="none" /></>),
  shield: <path d="M12 3.5l7 2.5v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />,
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z" />,
  star: <path d="M12 3.5l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.2l-5.1 2.7L8 13.3 3.8 9.4l5.7-.7z" fill="currentColor" stroke="none" />,
  wave: (<><path d="M3 9c2.5-2.4 5-2.4 7.5 0s5 2.4 7.5 0 3-1.8 3-1.8" /><path d="M3 15c2.5-2.4 5-2.4 7.5 0s5 2.4 7.5 0 3-1.8 3-1.8" /></>),
  sell: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 7v10M15 9.2c-.7-1-4.8-1.2-4.8.8 0 2.6 5.6 1.2 5.6 3.6 0 2.1-4.4 1.9-5.3.6" /></>),
  upgrade: (<><path d="M12 19V6M6 11l6-6 6 6" /></>),
  trophy: (<><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 5H4a3 3 0 0 0 3.4 4M17 5h3a3 3 0 0 1-3.4 4M12 14v3M8.5 20h7M10 17h4l.7 3H9.3z" /></>),
  skull: (<><path d="M6 18v-6a6 6 0 0 1 12 0v6H6z" /><circle cx="9.5" cy="13" r="1.3" fill="currentColor" stroke="none" /><circle cx="14.5" cy="13" r="1.3" fill="currentColor" stroke="none" /><path d="M10 21v-3M14 21v-3" /></>),
  idle: (<><circle cx="12" cy="12" r="3.5" /><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2" /></>),
  bounce: (<><path d="M12 4v13M7 12l5 5 5-5" /><path d="M5 21h14" /></>),
  walk: (<><circle cx="13" cy="4.5" r="1.8" /><path d="M13 7l-2.5 4L13 14l1 5M10.5 11L7 13M13 14l-3.5 2L8 20M11 8.5L8 10.5M13.5 9l2.5 2" /></>),
  run: (<><path d="M3 8h9M2 12h11M4 16h8" /><path d="M16 5l4 7-4 7" /></>),
  jump: (<><path d="M6 14l6-6 6 6M6 20l6-6 6 6" /></>),
  attack: (<><path d="M5 4l11 11" /><path d="M19 4L8 15" /><path d="M4 20l2.5-2.5M20 20l-2.5-2.5" /></>),
  hurt: (<><path d="M12 3l1.8 5.2L19 6l-2.8 4.8L21 14l-5.4.6L17 20l-5-3.4L7 20l1.4-5.4L3 14l4.8-3.2L5 6l5.2 2.2z" /></>),
  sleep: <path d="M19 15A8 8 0 1 1 9 5a6.5 6.5 0 0 0 10 10z" />,
  dance: (<><path d="M9 18V6l10-2v11" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="15" r="2.5" /></>),
  victory: (<><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 5H4a3 3 0 0 0 3.4 4M17 5h3a3 3 0 0 1-3.4 4M12 14v3M8.5 20h7" /></>),
  boot: <path d="M7 3v11l-3 4h16v-3.5H12V3z" />,
  artifact: (<><path d="M12 3l2.2 5.5L20 10l-5.8 1.5L12 17l-2.2-5.5L4 10l5.8-1.5z" /><path d="M12 17v4" /></>),
  clock: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>),
};

export function UiIcon({ name, className = 'w-5 h-5' }: { name: UiIconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {UI_PATHS[name]}
    </svg>
  );
}

/** Character palette vars shared with the main menu (accent/body/costume). */
export function uiPalette(characterId: string, look?: CharacterCustomization): CSSProperties {
  const profile = getCharacterById(characterId);
  const l = look ?? profile.defaultCustomization;
  return {
    '--m-accent': profile.elementColorHex,
    '--m-body': l.bodyColor,
    '--m-costume': l.costumeColor,
  } as CSSProperties;
}
