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
  | 'trophy' | 'skull' | 'gear' | 'music' | 'volume' | 'vibrate' | 'shake'
  | 'help' | 'trash' | 'save' | 'info' | 'idle' | 'bounce' | 'walk' | 'run' | 'jump' | 'attack'
  | 'hurt' | 'sleep' | 'dance' | 'victory' | 'boot' | 'artifact' | 'clock'
  | 'tab-costume' | 'tab-accessory' | 'tab-colors' | 'tab-effects'
  | 'preview-studio' | 'preview-arena'
  | 'plush-back' | 'plush-play' | 'plush-rotate-left' | 'plush-rotate-right'
  | 'plush-reset-view' | 'plush-hanger' | 'plush-check' | 'plush-crown'
  | 'plush-face' | 'plush-body' | 'plush-eye' | 'plush-heart'
  | 'plush-sword' | 'plush-shield' | 'plush-note'
  | 'anim-idle' | 'anim-bounce' | 'anim-walk' | 'anim-run' | 'anim-jump'
  | 'anim-attack' | 'anim-hurt' | 'anim-sleep' | 'anim-dance' | 'anim-victory'
  | 'anim-roll' | 'anim-spin' | 'anim-backflip' | 'anim-dashslide' | 'anim-wave'
  | 'anim-bow' | 'anim-sit' | 'anim-stretch' | 'anim-dizzy' | 'anim-cheer';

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
  gear: <path d="M12 2.2l1.7 3.1 3.5-1 1 3.5 3.6 1.7-2.3 2.5 2.3 2.5-3.6 1.7-1 3.5-3.5-1L12 21.8l-1.7-3.1-3.5 1-1-3.5-3.6-1.7L4.5 12 2.2 9.5l3.6-1.7 1-3.5 3.5 1zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill="currentColor" fillRule="evenodd" stroke="none" />,
  music: (<><path d="M9 18V6l10-2v11" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="15" r="2.5" /></>),
  volume: (<><path d="M4 10v4h3.5L13 19V5L7.5 10z" fill="currentColor" stroke="none" /><path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /></>),
  vibrate: (<><rect x="8" y="4" width="8" height="16" rx="2.5" /><path d="M4 8v8M20 8v8M2.5 10v4M21.5 10v4" /></>),
  shake: (<><path d="M3 8l3 4-3 4M21 8l-3 4 3 4M9 5l6 14" /></>),
  help: (<><circle cx="12" cy="12" r="8.5" /><path d="M9.5 9.2A2.7 2.7 0 0 1 12 7.5c1.5 0 2.7 1 2.7 2.3 0 1.8-2.7 2-2.7 3.7" /><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none" /></>),
  trash: (<><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5" /></>),
  save: (<><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v6h8V4M8 20v-6h8v6" /></>),
  info: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5" /><circle cx="12" cy="8" r="1" fill="currentColor" stroke="none" /></>),
  /* Custom-menu plush set: stitched plush icons, one family, each choice matches its content */
  'tab-costume': (
    <>
      <path d="M6.8 8.2 L5.2 3.6 L10.2 6 Z" fill="currentColor" stroke="none" />
      <path d="M17.2 8.2 L18.8 3.6 L13.8 6 Z" fill="currentColor" stroke="none" />
      <path d="M12 5.4c-4.1 0-6.6 2.7-6.6 6.6v7.6a1.6 1.6 0 0 0 1.6 1.6h10a1.6 1.6 0 0 0 1.6-1.6V12c0-3.9-2.5-6.6-6.6-6.6z" fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={11.6} rx={3.7} ry={3.3} fill="#fff2de" stroke="none" />
      <circle cx={10.6} cy={11.2} r={0.85} fill="#2b2135" stroke="none" />
      <circle cx={13.4} cy={11.2} r={0.85} fill="#2b2135" stroke="none" />
      <path d="M10.9 13.1 Q12 14 13.1 13.1" fill="none" stroke="#2b2135" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M8.8 18.6h6.4" fill="none" stroke="#ffffff" strokeWidth="1.1" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
      <path d="M9.2 21.2l.9-2.6h3.8l.9 2.6" fill="none" stroke="#ffffff" strokeWidth="1.1" opacity="0.55" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  'tab-accessory': (
    <>
      <path d="M5.5 15.5C5.5 7.5 18.5 7.5 18.5 15.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <rect x={3.2} y={13.5} width={5.4} height={7.6} rx={2.7} fill="currentColor" stroke="none" />
      <rect x={15.4} y={13.5} width={5.4} height={7.6} rx={2.7} fill="currentColor" stroke="none" />
      <rect x={4.9} y={15.6} width={2.2} height={3.6} rx={1.1} fill="#fff2de" stroke="none" opacity="0.92" />
      <rect x={17} y={15.6} width={2.2} height={3.6} rx={1.1} fill="#fff2de" stroke="none" opacity="0.92" />
      <path d="M12 8.6 L12.8 10.3 L14.7 10.6 L13.3 11.9 L13.7 13.8 L12 12.9 L10.3 13.8 L10.7 11.9 L9.3 10.6 L11.2 10.3 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'tab-colors': (
    <>
      <path d="M12 3.4a8.6 8.6 0 1 0 0 17.2c1.4 0 2.1-1 2.1-2.1 0-.9.7-1.7 1.7-1.7h1.2a4.6 4.6 0 0 0 3.6-7.5C18.7 5.9 15.6 3.4 12 3.4z" fill="currentColor" stroke="none" />
      <circle cx={8} cy={9.4} r={1.55} fill="#ff8ab8" stroke="none" opacity="0.92" />
      <circle cx={12.5} cy={7.3} r={1.55} fill="#ffd23e" stroke="none" opacity="0.92" />
      <circle cx={16.6} cy={10.4} r={1.55} fill="#7fd0ff" stroke="none" opacity="0.92" />
      <circle cx={8.4} cy={15.6} r={1.7} fill="#ffffff" stroke="none" opacity="0.92" />
    </>
  ),
  'tab-effects': (
    <>
      <ellipse cx={12} cy={16.8} rx={8.2} ry={3.3} fill="none" stroke="currentColor" strokeWidth="2.3" />
      <ellipse cx={12} cy={16.8} rx={4.9} ry={1.9} fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.55" />
      <path d="M12 2.8l1.5 3.9 3.9 1.5-3.9 1.5L12 13.6l-1.5-3.9L6.6 8.2l3.9-1.5z" fill="currentColor" stroke="none" />
      <circle cx={4.6} cy={6.4} r={1.15} fill="currentColor" stroke="none" />
      <circle cx={19.6} cy={5.6} r={1.15} fill="currentColor" stroke="none" />
    </>
  ),
  'preview-studio': (
    <>
      <rect x={3.4} y={3.4} width={17.2} height={17.2} rx={5.2} fill="none" stroke="currentColor" strokeWidth="2.1" strokeDasharray="3.2 2.4" />
      <circle cx={8.652} cy={9.312} r={2.052} fill="currentColor" stroke="none" />
      <circle cx={15.348} cy={9.312} r={2.052} fill="currentColor" stroke="none" />
      <circle cx={12} cy={13.2} r={5.4} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={14.172} rx={3.348} ry={2.7} fill="#fff2de" stroke="none" />
      <circle cx={10.38} cy={12.93} r={0.702} fill="#2b2135" stroke="none" />
      <circle cx={13.62} cy={12.93} r={0.702} fill="#2b2135" stroke="none" />
    </>
  ),
  'preview-arena': (
    <>
      <path d="M4.6 3.8l8.6 8.6M19.4 3.8l-8.6 8.6" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" />
      <circle cx={4.2} cy={19.6} r={1.7} fill="currentColor" stroke="none" />
      <circle cx={19.8} cy={19.6} r={1.7} fill="currentColor" stroke="none" />
      <path d="M12 5.8l6.2 2.3v5.1c0 4.1-2.7 6.8-6.2 8.6-3.5-1.8-6.2-4.5-6.2-8.6V8.1z" fill="currentColor" stroke="none" />
      <path d="M12.0 10.1 L12.9 11.9 L14.9 12.2 L13.5 13.7 L13.8 15.7 L12.0 14.8 L10.2 15.7 L10.5 13.7 L9.1 12.2 L11.1 11.9 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'plush-back': (
    <>
      <path d="M15.2 4.6L7.4 12l7.8 7.4" fill="none" stroke="currentColor" strokeWidth="3.7" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  'plush-play': (
    <>
      <path d="M8.2 5.1c0-1.3 1.4-2 2.5-1.3l8.8 6.1c1 .7 1 2.1 0 2.8l-8.8 6.1c-1.1.7-2.5 0-2.5-1.3z" fill="currentColor" stroke="none" />
      <circle cx={10.6} cy={8.1} r={1.15} fill="#ffffff" stroke="none" opacity="0.55" />
    </>
  ),
  'plush-rotate-left': (
    <>
      <path d="M5.8 12.4a6.6 6.6 0 1 0 2-4.9" fill="none" stroke="currentColor" strokeWidth="3.1" strokeLinecap="round" />
      <path d="M3.2 3.4l6.4 1-4.2 4.4z" fill="currentColor" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'plush-rotate-right': (
    <>
      <path d="M18.2 12.4a6.6 6.6 0 1 1-2-4.9" fill="none" stroke="currentColor" strokeWidth="3.1" strokeLinecap="round" />
      <path d="M20.8 3.4l-6.4 1 4.2 4.4z" fill="currentColor" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'plush-reset-view': (
    <>
      <path d="M4 9.2V5.6A1.6 1.6 0 0 1 5.6 4h3.6M14.8 4h3.6A1.6 1.6 0 0 1 20 5.6v3.6M20 14.8v3.6a1.6 1.6 0 0 1-1.6 1.6h-3.6M9.2 20H5.6A1.6 1.6 0 0 1 4 18.4v-3.6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx={9.272} cy={9.432} r={1.672} fill="currentColor" stroke="none" />
      <circle cx={14.728} cy={9.432} r={1.672} fill="currentColor" stroke="none" />
      <circle cx={12} cy={12.6} r={4.4} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={13.392} rx={2.728} ry={2.2} fill="#fff2de" stroke="none" />
      <circle cx={10.68} cy={12.38} r={0.572} fill="#2b2135" stroke="none" />
      <circle cx={13.32} cy={12.38} r={0.572} fill="#2b2135" stroke="none" />
    </>
  ),
  'plush-hanger': (
    <>
      <path d="M12 3.6a2.1 2.1 0 1 1 2.1 2.1c-1.3.3-2.1 1.1-2.1 2.4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M12 8.6L3.7 16.2a1.7 1.7 0 0 0 1.1 3h14.4a1.7 1.7 0 0 0 1.1-3z" fill="currentColor" stroke="none" />
      <path d="M7 16.6h10" fill="none" stroke="#ffffff" strokeWidth="1.1" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
    </>
  ),
  'plush-check': (
    <>
      <path d="M4.4 12.9l5.1 5.1L19.6 6.7" fill="none" stroke="currentColor" strokeWidth="3.7" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  'plush-crown': (
    <>
      <path d="M4.2 17.6L3 8.2l5.6 3.9L12 5.2l3.4 6.9L21 8.2l-1.2 9.4z" fill="currentColor" stroke="none" strokeLinejoin="round" />
      <rect x={4.4} y={18.4} width={15.2} height={2.4} rx={1.2} fill="currentColor" stroke="none" />
      <circle cx={3.2} cy={6.8} r={1.5} fill="currentColor" stroke="none" />
      <circle cx={12} cy={3.8} r={1.6} fill="currentColor" stroke="none" />
      <circle cx={20.8} cy={6.8} r={1.5} fill="currentColor" stroke="none" />
      <circle cx={8.4} cy={14.6} r={1.25} fill="#ffffff" stroke="none" opacity="0.9" />
      <circle cx={12} cy={13.4} r={1.45} fill="#ffffff" stroke="none" opacity="0.9" />
      <circle cx={15.6} cy={14.6} r={1.25} fill="#ffffff" stroke="none" opacity="0.9" />
    </>
  ),
  'plush-face': (
    <>
      <circle cx={7.536} cy={7.816} r={2.736} fill="currentColor" stroke="none" />
      <circle cx={16.464} cy={7.816} r={2.736} fill="currentColor" stroke="none" />
      <circle cx={12} cy={13} r={7.2} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={14.296} rx={4.464} ry={3.6} fill="#fff2de" stroke="none" />
      <circle cx={9.84} cy={12.64} r={0.936} fill="#2b2135" stroke="none" />
      <circle cx={14.16} cy={12.64} r={0.936} fill="#2b2135" stroke="none" />
      <path d="M10.2 15.2 Q12 16.6 13.8 15.2" fill="none" stroke="#2b2135" strokeWidth="1.3" strokeLinecap="round" />
      <ellipse cx={8.6} cy={14.8} rx={1.5} ry={1} fill="#ffb8cb" stroke="none" opacity="0.8" />
      <ellipse cx={15.4} cy={14.8} rx={1.5} ry={1} fill="#ffb8cb" stroke="none" opacity="0.8" />
    </>
  ),
  'plush-body': (
    <>
      <circle cx={7.6} cy={7.6} r={2.7} fill="currentColor" stroke="none" />
      <circle cx={16.4} cy={7.6} r={2.7} fill="currentColor" stroke="none" />
      <path d="M12 5.6c-4.4 0-7.2 3.2-7.2 7.6v4.6c0 2 1.6 3.6 3.6 3.6h7.2c2 0 3.6-1.6 3.6-3.6v-4.6c0-4.4-2.8-7.6-7.2-7.6z" fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={16.4} rx={3.6} ry={3} fill="#fff2de" stroke="none" />
      <path d="M8.6 16.4h6.8" fill="none" stroke="#ffffff" strokeWidth="1.1" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
      <circle cx={10.3} cy={10.8} r={0.9} fill="#fff2de" stroke="none" />
      <circle cx={13.7} cy={10.8} r={0.9} fill="#fff2de" stroke="none" />
    </>
  ),
  'plush-eye': (
    <>
      <path d="M2.8 12c2.2-4.4 5.4-6.6 9.2-6.6S19 7.6 21.2 12c-2.2 4.4-5.4 6.6-9.2 6.6S5 16.4 2.8 12z" fill="currentColor" stroke="none" />
      <circle cx={12} cy={12} r={3.4} fill="#ffffff" stroke="none" />
      <circle cx={12} cy={12} r={1.8} fill="#2b2135" stroke="none" />
      <circle cx={12.7} cy={11.2} r={0.65} fill="#ffffff" stroke="none" />
      <path d="M6.4 6.4L5.2 4.4M12 5.2V2.9M17.6 6.4l1.2-2" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  'plush-heart': (
    <>
      <path d="M12 20.6S4.2 15.8 4.2 10.2A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 7.8 2.8c0 5.6-7.8 10.4-7.8 10.4z" fill="currentColor" stroke="none" />
      <path d="M7.6 9.2c1.4-1.2 3.2-1 4.4.4 1.2-1.4 3-1.6 4.4-.4" fill="none" stroke="#ffffff" strokeWidth="1.1" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
    </>
  ),
  'plush-sword': (
    <>
      <path d="M15.8 3.4l4.8 4.8-8.9 8.9-4.8-4.8z" fill="currentColor" stroke="none" strokeLinejoin="round" />
      <path d="M5.6 13.6l4.8 4.8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path d="M7.8 16.2l-3.4 3.4" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx={3.9} cy={20.1} r={1.8} fill="currentColor" stroke="none" />
      <path d="M16.4 6.2l-6.6 6.6" fill="none" stroke="#ffffff" strokeWidth="1.1" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
    </>
  ),
  'plush-shield': (
    <>
      <path d="M12 3.2l7.2 2.6v6c0 4.7-3.1 7.9-7.2 9.9C7.9 19.7 4.8 16.5 4.8 11.8v-6z" fill="currentColor" stroke="none" />
      <path d="M12.0 8.2 L13.1 10.3 L15.4 10.7 L13.7 12.4 L14.1 14.7 L12.0 13.6 L9.9 14.7 L10.3 12.4 L8.6 10.7 L10.9 10.3 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'plush-note': (
    <>
      <path d="M9.5 18.6V6.2l9.5-2v11.2" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx={6.8} cy={18.8} rx={3.1} ry={2.5} fill="currentColor" stroke="none" />
      <ellipse cx={16.3} cy={16.6} rx={3.1} ry={2.5} fill="currentColor" stroke="none" />
      <path d="M9.5 6.2l9.5-2v3.4l-9.5 2z" fill="currentColor" stroke="none" />
      <path d="M19.6 3.2 L20.2 4.5 L21.7 4.7 L20.6 5.7 L20.9 7.2 L19.6 6.5 L18.3 7.2 L18.6 5.7 L17.5 4.7 L19.0 4.5 Z" fill="#f7c64d" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'anim-idle': (
    <>
      <circle cx={8.032} cy={9.392} r={2.432} fill="currentColor" stroke="none" />
      <circle cx={15.968} cy={9.392} r={2.432} fill="currentColor" stroke="none" />
      <circle cx={12} cy={14} r={6.4} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={15.152} rx={3.968} ry={3.2} fill="#fff2de" stroke="none" />
      <path d="M9.1 13.7 Q10.1 15.0 11.1 13.7" fill="none" stroke="#2b2135" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M12.9 13.7 Q13.9 15.0 14.9 13.7" fill="none" stroke="#2b2135" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M12 7.4Q10.6 4.6 7.8 4.8Q9.4 7.6 12 7.4Z" fill="currentColor" stroke="none" />
      <path d="M12 7.4Q13.4 4.6 16.2 4.8Q14.6 7.6 12 7.4Z" fill="currentColor" stroke="none" opacity="0.75" />
      <ellipse cx={12} cy={21.2} rx={6.4} ry={1.5} fill="currentColor" stroke="none" opacity="0.45" />
    </>
  ),
  'anim-bounce': (
    <>
      <circle cx={8.404} cy={6.424} r={2.204} fill="currentColor" stroke="none" />
      <circle cx={15.596} cy={6.424} r={2.204} fill="currentColor" stroke="none" />
      <circle cx={12} cy={10.6} r={5.8} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={11.644} rx={3.596} ry={2.9} fill="#fff2de" stroke="none" />
      <circle cx={10.26} cy={10.31} r={0.754} fill="#2b2135" stroke="none" />
      <circle cx={13.74} cy={10.31} r={0.754} fill="#2b2135" stroke="none" />
      <path d="M4.6 7.6v4.4M19.4 7.6v4.4" fill="none" stroke="currentColor" strokeWidth="2.4" opacity="0.7" strokeLinecap="round" />
      <ellipse cx={12} cy={20.4} rx={7.4} ry={2} fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path d="M12 16.6v2.2M10.2 17.6L12 19.2l1.8-1.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  'anim-walk': (
    <>
      <ellipse cx={8} cy={9.93} rx={2.47} ry={1.995} fill="currentColor" stroke="none" opacity="0.55" />
      <circle cx={5.53} cy={7.46} r={1.0925} fill="currentColor" stroke="none" opacity="0.55" />
      <circle cx={8} cy={6.605} r={1.0925} fill="currentColor" stroke="none" opacity="0.55" />
      <circle cx={10.47} cy={7.46} r={1.0925} fill="currentColor" stroke="none" opacity="0.55" />
      <ellipse cx={15.8} cy={17.94} rx={2.86} ry={2.31} fill="currentColor" stroke="none" />
      <circle cx={12.94} cy={15.08} r={1.265} fill="currentColor" stroke="none" />
      <circle cx={15.8} cy={14.09} r={1.265} fill="currentColor" stroke="none" />
      <circle cx={18.66} cy={15.08} r={1.265} fill="currentColor" stroke="none" />
    </>
  ),
  'anim-run': (
    <>
      <circle cx={11.928} cy={8.568} r={2.128} fill="currentColor" stroke="none" />
      <circle cx={18.872} cy={8.568} r={2.128} fill="currentColor" stroke="none" />
      <circle cx={15.4} cy={12.6} r={5.6} fill="currentColor" stroke="none" />
      <ellipse cx={15.4} cy={13.608} rx={3.472} ry={2.8} fill="#fff2de" stroke="none" />
      <circle cx={13.72} cy={12.32} r={0.728} fill="#2b2135" stroke="none" />
      <circle cx={17.08} cy={12.32} r={0.728} fill="#2b2135" stroke="none" />
      <path d="M2.8 8.4h5.4M2 12.4h6.4M3.4 16.4h4.8" fill="none" stroke="currentColor" strokeWidth="2.6" opacity="0.75" strokeLinecap="round" />
    </>
  ),
  'anim-jump': (
    <>
      <circle cx={8.404} cy={5.624} r={2.204} fill="currentColor" stroke="none" />
      <circle cx={15.596} cy={5.624} r={2.204} fill="currentColor" stroke="none" />
      <circle cx={12} cy={9.8} r={5.8} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={10.844} rx={3.596} ry={2.9} fill="#fff2de" stroke="none" />
      <circle cx={10.26} cy={9.51} r={0.754} fill="#2b2135" stroke="none" />
      <circle cx={13.74} cy={9.51} r={0.754} fill="#2b2135" stroke="none" />
      <path d="M6.4 20.6l5.6-4 5.6 4" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.6 13.6l2.2-2.2M20.4 13.6l-2.2-2.2" fill="none" stroke="currentColor" strokeWidth="2.3" opacity="0.7" strokeLinecap="round" />
    </>
  ),
  'anim-attack': (
    <>
      <path d="M5.4 3.6c4.6 4.8 7.6 9.8 8.8 15.6" fill="none" stroke="currentColor" strokeWidth="3.1" strokeLinecap="round" />
      <path d="M11 3.2c4.2 4.6 6.8 9.4 7.8 14.8" fill="none" stroke="currentColor" strokeWidth="3.1" opacity="0.78" strokeLinecap="round" />
      <path d="M16.4 3.6c3.6 4.2 5.6 8.6 6.2 13.4" fill="none" stroke="currentColor" strokeWidth="3.1" opacity="0.55" strokeLinecap="round" />
      <path d="M6.4 17.0 L7.1 18.4 L8.7 18.7 L7.5 19.8 L7.8 21.3 L6.4 20.6 L5.0 21.3 L5.3 19.8 L4.1 18.7 L5.7 18.4 Z" fill="#f7c64d" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'anim-hurt': (
    <>
      <path d="M12 2.8l1.9 4.6 4.9-1.8-2.6 4.5 4.9 1.7-4.9 1.8 2.6 4.5-4.9-1.8L12 21.2l-1.9-4.9-4.9 1.8 2.6-4.5-4.9-1.8 4.9-1.7L5.2 5.6l4.9 1.8z" fill="currentColor" stroke="none" opacity="0.9" strokeLinejoin="round" />
      <circle cx={8.962} cy={8.872} r={1.862} fill="currentColor" stroke="none" />
      <circle cx={15.038} cy={8.872} r={1.862} fill="currentColor" stroke="none" />
      <circle cx={12} cy={12.4} r={4.9} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={13.282} rx={3.038} ry={2.45} fill="#fff2de" stroke="none" />
      <path d="M9.6 11.3 L11.4 13.1 M11.4 11.3 L9.6 13.1" fill="none" stroke="#2b2135" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M12.6 11.3 L14.4 13.1 M14.4 11.3 L12.6 13.1" fill="none" stroke="#2b2135" strokeWidth="1.2" strokeLinecap="round" />
    </>
  ),
  'anim-sleep': (
    <>
      <circle cx={6.88} cy={10.28} r={2.28} fill="currentColor" stroke="none" />
      <circle cx={14.32} cy={10.28} r={2.28} fill="currentColor" stroke="none" />
      <circle cx={10.6} cy={14.6} r={6} fill="currentColor" stroke="none" />
      <ellipse cx={10.6} cy={15.68} rx={3.72} ry={3} fill="#fff2de" stroke="none" />
      <path d="M7.8 14.3 Q8.8 15.5 9.8 14.3" fill="none" stroke="#2b2135" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M11.4 14.3 Q12.4 15.5 13.4 14.3" fill="none" stroke="#2b2135" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M19.8 3.4a6.4 6.4 0 1 0 2.8 9.6A7.4 7.4 0 0 1 19.8 3.4z" fill="currentColor" stroke="none" />
      <path d="M20.6 14.9 L21.2 16.0 L22.4 16.2 L21.5 17.1 L21.7 18.3 L20.6 17.8 L19.5 18.3 L19.7 17.1 L18.8 16.2 L20.0 16.0 Z" fill="#f7c64d" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'anim-dance': (
    <>
      <g transform="rotate(-9 10.8 14.2)">
        <circle cx={7.08} cy={9.88} r={2.28} fill="currentColor" stroke="none" />
        <circle cx={14.52} cy={9.88} r={2.28} fill="currentColor" stroke="none" />
        <circle cx={10.8} cy={14.2} r={6} fill="currentColor" stroke="none" />
        <ellipse cx={10.8} cy={15.28} rx={3.72} ry={3} fill="#fff2de" stroke="none" />
        <circle cx={9} cy={13.9} r={0.78} fill="#2b2135" stroke="none" />
        <circle cx={12.6} cy={13.9} r={0.78} fill="#2b2135" stroke="none" />
      </g>
      <path d="M17.6 12.4V5.2l4.6-1v6.4" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx={15.6} cy={12.6} rx={2.4} ry={1.9} fill="currentColor" stroke="none" />
      <ellipse cx={20.2} cy={11.8} rx={2.4} ry={1.9} fill="currentColor" stroke="none" />
      <path d="M4.6 3.6 L5.2 4.8 L6.5 5.0 L5.6 5.9 L5.8 7.2 L4.6 6.6 L3.4 7.2 L3.6 5.9 L2.7 5.0 L4.0 4.8 Z" fill="#f7c64d" stroke="none" strokeLinejoin="round" />
    </>
  ),
  'anim-victory': (
    <>
      <path d="M7.4 3.8h9.2v4.6a4.6 4.6 0 0 1-9.2 0z" fill="currentColor" stroke="none" />
      <path d="M7.4 4.8H4.6a3.2 3.2 0 0 0 3.6 4.2M16.6 4.8h2.8a3.2 3.2 0 0 1-3.6 4.2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M12 13v3.2M8.6 20.4h6.8M10.2 16.2h3.6l.7 4.2H9.5z" fill="currentColor" stroke="none" strokeLinejoin="round" />
      <path d="M12.0 5.7 L12.7 7.2 L14.4 7.4 L13.2 8.6 L13.5 10.2 L12.0 9.4 L10.5 10.2 L10.8 8.6 L9.6 7.4 L11.3 7.2 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
      <circle cx={4.4} cy={15.6} r={1.15} fill="currentColor" stroke="none" />
      <circle cx={19.6} cy={15.6} r={1.15} fill="currentColor" stroke="none" />
    </>
  ),
  'anim-roll': (
    <>
      <path d="M4.2 8.6a8.6 8.6 0 1 1-1.4 6.2" fill="none" stroke="currentColor" strokeWidth="2.4" opacity="0.75" strokeLinecap="round" />
      <path d="M2.2 11.4l.6 3.8 3.4-1.6z" fill="currentColor" stroke="none" />
      <g transform="rotate(38 12 12.6)">
        <circle cx={8.6} cy={7.6} r={2.1} fill="currentColor" stroke="none" />
        <circle cx={15.4} cy={7.6} r={2.1} fill="currentColor" stroke="none" />
        <circle cx={12} cy={12.6} r={5.6} fill="currentColor" stroke="none" />
        <ellipse cx={12} cy={13.7} rx={3.5} ry={2.8} fill="#fff2de" stroke="none" />
        <circle cx={10.4} cy={12.5} r={0.72} fill="#2b2135" stroke="none" />
        <circle cx={13.6} cy={12.5} r={0.72} fill="#2b2135" stroke="none" />
      </g>
    </>
  ),
  'anim-spin': (
    <>
      <path d="M3.4 15.5a9.4 4.6 0 0 0 17.2 0" fill="none" stroke="currentColor" strokeWidth="2.4" opacity="0.75" strokeLinecap="round" />
      <path d="M20.6 12.4l.2 3.6-3.4-1z" fill="currentColor" stroke="none" />
      <path d="M20.6 8.5a9.4 4.6 0 0 0-17.2 0" fill="none" stroke="currentColor" strokeWidth="2.4" opacity="0.45" strokeLinecap="round" />
      <circle cx={8.6} cy={7.4} r={2.1} fill="currentColor" stroke="none" />
      <circle cx={15.4} cy={7.4} r={2.1} fill="currentColor" stroke="none" />
      <circle cx={12} cy={12.4} r={5.6} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={13.5} rx={3.5} ry={2.8} fill="#fff2de" stroke="none" />
      <circle cx={10.4} cy={12.3} r={0.72} fill="#2b2135" stroke="none" />
      <circle cx={13.6} cy={12.3} r={0.72} fill="#2b2135" stroke="none" />
    </>
  ),
  'anim-backflip': (
    <>
      <path d="M18.6 13.8A8.2 8.2 0 1 0 6.4 6.2" fill="none" stroke="currentColor" strokeWidth="2.4" opacity="0.75" strokeLinecap="round" />
      <path d="M3.4 6.8l3.2-.8.4 3.4z" fill="currentColor" stroke="none" />
      <g transform="rotate(-24 12 14.6)">
        <circle cx={8.8} cy={10.2} r={2} fill="currentColor" stroke="none" />
        <circle cx={15.2} cy={10.2} r={2} fill="currentColor" stroke="none" />
        <circle cx={12} cy={14.6} r={5.3} fill="currentColor" stroke="none" />
        <ellipse cx={12} cy={15.6} rx={3.3} ry={2.6} fill="#fff2de" stroke="none" />
        <circle cx={10.5} cy={14.5} r={0.68} fill="#2b2135" stroke="none" />
        <circle cx={13.5} cy={14.5} r={0.68} fill="#2b2135" stroke="none" />
      </g>
      <path d="M5 21.2h14" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.6" strokeLinecap="round" />
    </>
  ),
  'anim-dashslide': (
    <>
      <path d="M2.4 9.4h6M1.8 13h7M3 16.6h5.4" fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.75" strokeLinecap="round" />
      <ellipse cx={15.2} cy={14.8} rx={6.2} ry={4.9} fill="currentColor" stroke="none" />
      <circle cx={12.4} cy={10.6} r={1.9} fill="currentColor" stroke="none" />
      <circle cx={18} cy={10.6} r={1.9} fill="currentColor" stroke="none" />
      <ellipse cx={15.2} cy={15.8} rx={3.6} ry={2.7} fill="#fff2de" stroke="none" />
      <circle cx={13.6} cy={14.7} r={0.7} fill="#2b2135" stroke="none" />
      <circle cx={16.8} cy={14.7} r={0.7} fill="#2b2135" stroke="none" />
      <path d="M6.4 20.8h14.6" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.6" strokeLinecap="round" />
    </>
  ),
  'anim-wave': (
    <>
      <path d="M17.8 3.2a5.4 5.4 0 0 1 3 3M15.6 2.2a8 8 0 0 1 5.6 5.2" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.7" strokeLinecap="round" />
      <circle cx={7.4} cy={9} r={2.1} fill="currentColor" stroke="none" />
      <circle cx={13.6} cy={9} r={2.1} fill="currentColor" stroke="none" />
      <circle cx={10.5} cy={14} r={5.7} fill="currentColor" stroke="none" />
      <ellipse cx={10.5} cy={15.1} rx={3.5} ry={2.8} fill="#fff2de" stroke="none" />
      <circle cx={8.9} cy={13.9} r={0.72} fill="#2b2135" stroke="none" />
      <circle cx={12.1} cy={13.9} r={0.72} fill="#2b2135" stroke="none" />
      <path d="M15.2 11.6l2.6-4.4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx={18.4} cy={6.2} r={2} fill="currentColor" stroke="none" />
    </>
  ),
  'anim-bow': (
    <>
      <path d="M5.4 4.6a9 9 0 0 1 8.6-1.4" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.65" strokeLinecap="round" />
      <path d="M14.6 1.8l-.4 3.4-3.2-1.2z" fill="currentColor" stroke="none" />
      <g transform="rotate(30 10 15)">
        <circle cx={6.8} cy={10.4} r={2.1} fill="currentColor" stroke="none" />
        <circle cx={13.2} cy={10.4} r={2.1} fill="currentColor" stroke="none" />
        <circle cx={10} cy={15} r={5.6} fill="currentColor" stroke="none" />
        <ellipse cx={10} cy={16.1} rx={3.5} ry={2.8} fill="#fff2de" stroke="none" />
        <path d="M7.6 15Q8.6 16.1 9.6 15M10.6 15Q11.6 16.1 12.6 15" fill="none" stroke="#2b2135" strokeWidth="1.2" strokeLinecap="round" />
      </g>
      <path d="M4 21.4h15" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.6" strokeLinecap="round" />
    </>
  ),
  'anim-sit': (
    <>
      <circle cx={8.4} cy={7.6} r={2.1} fill="currentColor" stroke="none" />
      <circle cx={15.6} cy={7.6} r={2.1} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={13.4} rx={6.6} ry={5.4} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={14.3} rx={3.8} ry={2.9} fill="#fff2de" stroke="none" />
      <path d="M9.2 13.2Q10.2 14.3 11.2 13.2M12.9 13.2Q13.9 14.3 14.9 13.2" fill="none" stroke="#2b2135" strokeWidth="1.25" strokeLinecap="round" />
      <ellipse cx={6.4} cy={19.6} rx={2.7} ry={1.7} fill="currentColor" stroke="none" />
      <ellipse cx={17.6} cy={19.6} rx={2.7} ry={1.7} fill="currentColor" stroke="none" />
      <ellipse cx={6.4} cy={19.3} rx={1.4} ry={0.9} fill="#fff2de" stroke="none" />
      <ellipse cx={17.6} cy={19.3} rx={1.4} ry={0.9} fill="#fff2de" stroke="none" />
    </>
  ),
  'anim-stretch': (
    <>
      <path d="M6.8 11.4L4.2 5.4M17.2 11.4l2.6-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx={4} cy={4.6} r={1.8} fill="currentColor" stroke="none" />
      <circle cx={20} cy={4.6} r={1.8} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={14} rx={5.2} ry={6.4} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={15} rx={3.2} ry={3.4} fill="#fff2de" stroke="none" />
      <path d="M9.4 13.4Q10.2 14.3 11 13.4M13 13.4Q13.8 14.3 14.6 13.4" fill="none" stroke="#2b2135" strokeWidth="1.2" strokeLinecap="round" />
      <ellipse cx={12} cy={16.6} rx={1.15} ry={1.5} fill="#2b2135" stroke="none" />
    </>
  ),
  'anim-dizzy': (
    <>
      <path d="M12 2.6l.9 1.9 2.1.2-1.6 1.4.5 2-1.9-1.1-1.9 1.1.5-2L9 4.7l2.1-.2z" fill="#f7c64d" stroke="none" strokeLinejoin="round" />
      <path d="M4.6 6.2l.6 1.3 1.4.1-1.1 1 .4 1.4-1.3-.8-1.3.8.4-1.4-1.1-1 1.4-.1z" fill="#f7c64d" stroke="none" opacity="0.8" strokeLinejoin="round" />
      <path d="M19.4 6.2l.6 1.3 1.4.1-1.1 1 .4 1.4-1.3-.8-1.3.8.4-1.4-1.1-1 1.4-.1z" fill="#f7c64d" stroke="none" opacity="0.8" strokeLinejoin="round" />
      <g transform="rotate(-8 12 15)">
        <circle cx={8.6} cy={10.6} r={2.1} fill="currentColor" stroke="none" />
        <circle cx={15.4} cy={10.6} r={2.1} fill="currentColor" stroke="none" />
        <circle cx={12} cy={15.2} r={5.6} fill="currentColor" stroke="none" />
        <ellipse cx={12} cy={16.2} rx={3.5} ry={2.7} fill="#fff2de" stroke="none" />
        <path d="M9.4 14.2l1.8 1.8M11.2 14.2l-1.8 1.8M12.9 14.2l1.8 1.8M14.7 14.2l-1.8 1.8" fill="none" stroke="#2b2135" strokeWidth="1.2" strokeLinecap="round" />
      </g>
    </>
  ),
  'anim-cheer': (
    <>
      <path d="M6.6 11L4 5.6M17.4 11L20 5.6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx={3.8} cy={4.8} r={1.9} fill="currentColor" stroke="none" />
      <circle cx={20.2} cy={4.8} r={1.9} fill="currentColor" stroke="none" />
      <path d="M12 1.8l.8 1.7 1.9.2-1.4 1.3.4 1.8-1.7-1-1.7 1 .4-1.8-1.4-1.3 1.9-.2z" fill="#f7c64d" stroke="none" strokeLinejoin="round" />
      <circle cx={8.6} cy={10.8} r={2.1} fill="currentColor" stroke="none" />
      <circle cx={15.4} cy={10.8} r={2.1} fill="currentColor" stroke="none" />
      <circle cx={12} cy={15.4} r={5.6} fill="currentColor" stroke="none" />
      <ellipse cx={12} cy={16.4} rx={3.5} ry={2.7} fill="#fff2de" stroke="none" />
      <circle cx={10.4} cy={15.3} r={0.72} fill="#2b2135" stroke="none" />
      <circle cx={13.6} cy={15.3} r={0.72} fill="#2b2135" stroke="none" />
      <path d="M10.6 17.4Q12 18.6 13.4 17.4" fill="none" stroke="#2b2135" strokeWidth="1.25" strokeLinecap="round" />
    </>
  ),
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
