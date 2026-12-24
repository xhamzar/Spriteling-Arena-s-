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
