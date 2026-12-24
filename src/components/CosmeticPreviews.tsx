import type {
  AccessoryId,
  EffectId,
  ExpressionId,
  HeadwearId,
} from '../game/data/customization';

export function HeadwearPreviewSvg({
  id,
  color = '#f5bd42',
  className = 'w-12 h-12',
}: {
  id: HeadwearId;
  color?: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" fill="none">
      {/* Subtle circular plush swatch backdrop */}
      <circle cx="32" cy="34" r="24" fill="#323f63" fillOpacity="0.6" />
      {id === 'none' && (
        <>
          <path d="M18 42 C14 26, 22 18, 28 32 Z" fill="#ff7a33" stroke="#3c2219" strokeWidth="2" />
          <path d="M46 42 C50 26, 42 18, 36 32 Z" fill="#ff7a33" stroke="#3c2219" strokeWidth="2" />
          <path d="M22 40 Q32 35, 42 40" stroke="#f5e4cb" strokeWidth="6" strokeLinecap="round" />
        </>
      )}
      {id === 'cat_ears' && (
        <>
          <path d="M14 44 C12 22, 24 14, 30 34 Z" fill={color} stroke="#282133" strokeWidth="2" />
          <path d="M18 40 C17 28, 23 24, 26 35 Z" fill="#ffb8cb" />
          <path d="M50 44 C52 22, 40 14, 34 34 Z" fill={color} stroke="#282133" strokeWidth="2" />
          <path d="M46 40 C47 28, 41 24, 38 35 Z" fill="#ffb8cb" />
        </>
      )}
      {id === 'crown' && (
        <>
          <path
            d="M15 44 L13 24 L25 32 L32 18 L39 32 L51 24 L49 44 Z"
            fill="#f7c64d"
            stroke="#593f10"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="36" r="3" fill="#ff738a" />
          <circle cx="21" cy="38" r="2.2" fill="#74c8ff" />
          <circle cx="43" cy="38" r="2.2" fill="#74c8ff" />
        </>
      )}
      {id === 'wizard_hat' && (
        <>
          <ellipse cx="32" cy="43" rx="22" ry="6.5" fill={color} stroke="#1f1833" strokeWidth="2" />
          <path d="M18 42 Q26 16, 46 16 Q38 26, 44 42 Z" fill={color} stroke="#1f1833" strokeWidth="2" strokeLinejoin="round" />
          <path d="M21 38 Q32 41, 43 38" stroke="#f7c64d" strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}
      {id === 'leaf_sprout' && (
        <>
          <path d="M32 48 Q32 34, 32 28" stroke="#4f9942" strokeWidth="4" strokeLinecap="round" />
          <path d="M32 30 Q18 14, 13 26 Q21 36, 32 30 Z" fill="#74d463" stroke="#2c5925" strokeWidth="1.8" />
          <path d="M32 30 Q46 14, 51 26 Q43 36, 32 30 Z" fill="#63c253" stroke="#2c5925" strokeWidth="1.8" />
        </>
      )}
      {id === 'star_halo' && (
        <>
          <ellipse cx="32" cy="31" rx="19" ry="7.5" stroke="#ffe066" strokeWidth="5.5" />
          <ellipse cx="32" cy="31" rx="19" ry="7.5" stroke="#fff7cc" strokeWidth="2" />
          <path d="M32 16 L34 21 L39 22 L35 25 L36 30 L32 27 L28 30 L29 25 L25 22 L30 21 Z" fill="#ffd954" />
        </>
      )}
      {id === 'winter_hood' && (
        <>
          <circle cx="19" cy="34" r="10.5" fill="#f5f8fc" stroke="#89b4db" strokeWidth="2" />
          <circle cx="45" cy="34" r="10.5" fill="#f5f8fc" stroke="#89b4db" strokeWidth="2" />
          <path d="M23 26 Q32 17, 41 26" stroke="#a7cef0" strokeWidth="4.5" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function AccessoryPreviewSvg({
  id,
  color = '#d83a32',
  className = 'w-12 h-12',
}: {
  id: AccessoryId;
  color?: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" fill="none">
      <circle cx="32" cy="32" r="24" fill="#323f63" fillOpacity="0.6" />
      {id === 'scarf' && (
        <>
          <path d="M13 28 C18 39, 46 39, 51 28 L49 38 C42 46, 22 46, 15 38 Z" fill={color} stroke="#2b171b" strokeWidth="2" />
          <path d="M38 36 L44 50 Q48 53, 50 47 L45 34 Z" fill={color} stroke="#2b171b" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="32" cy="40" r="6" fill="#f7c64d" stroke="#5e4212" strokeWidth="1.8" />
        </>
      )}
      {id === 'glasses' && (
        <>
          <circle cx="21" cy="33" r="10" fill="#dbeaff" fillOpacity="0.32" stroke="#262c3d" strokeWidth="3.2" />
          <circle cx="43" cy="33" r="10" fill="#dbeaff" fillOpacity="0.32" stroke="#262c3d" strokeWidth="3.2" />
          <path d="M31 32 Q32 29, 33 32" stroke="#262c3d" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M16 28 L20 26" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
          <path d="M38 28 L42 26" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
        </>
      )}
      {id === 'headphones' && (
        <>
          <path d="M15 35 C15 16, 49 16, 49 35" stroke={color} strokeWidth="5.5" strokeLinecap="round" />
          <rect x="10" y="30" width="11" height="17" rx="5.5" fill={color} stroke="#1d243b" strokeWidth="2" />
          <rect x="43" y="30" width="11" height="17" rx="5.5" fill={color} stroke="#1d243b" strokeWidth="2" />
        </>
      )}
      {id === 'backpack' && (
        <>
          <rect x="18" y="18" width="28" height="30" rx="10" fill={color} stroke="#2b1e16" strokeWidth="2" />
          <path d="M18 30 Q32 36, 46 30" stroke="#f7f0e2" strokeWidth="2.5" opacity="0.65" />
          <circle cx="32" cy="33" r="4.5" fill="#f7c64d" stroke="#5e4212" strokeWidth="1.5" />
        </>
      )}
      {id === 'satchel' && (
        <>
          <path d="M16 17 L46 43" stroke={color} strokeWidth="4.2" strokeLinecap="round" />
          <rect x="26" y="29" width="20" height="17" rx="6" fill={color} stroke="#2b1e16" strokeWidth="2" />
          <circle cx="36" cy="37" r="2.8" fill="#f7c64d" />
        </>
      )}
      {id === 'star_badge' && (
        <>
          <path
            d="M32 14 L37 26 L50 27 L40 35 L43 48 L32 41 L21 48 L24 35 L14 27 L27 26 Z"
            fill="#f7c64d"
            stroke="#5e4212"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="31" r="4" fill="#fff5cc" />
        </>
      )}
      {id === 'none' && (
        <>
          <circle cx="32" cy="32" r="14" stroke="#8ea0c7" strokeWidth="2.6" strokeDasharray="5 4" />
          <path d="M24 40 L40 24" stroke="#8ea0c7" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function EffectPreviewSvg({
  id,
  color = '#ffd466',
  className = 'w-12 h-12',
}: {
  id: EffectId;
  color?: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" fill="none">
      <circle cx="32" cy="32" r="24" fill="#293454" fillOpacity="0.72" />
      {id === 'elemental_aura' && (
        <>
          <ellipse cx="32" cy="38" rx="19" ry="8" stroke={color} strokeWidth="4.5" opacity="0.9" />
          <ellipse cx="32" cy="38" rx="12" ry="4.5" stroke="#fff3cf" strokeWidth="2" opacity="0.85" />
          <circle cx="32" cy="24" r="6" fill={color} opacity="0.5" />
        </>
      )}
      {id === 'floating_particles' && (
        <>
          <rect x="28" y="16" width="8" height="8" rx="2" transform="rotate(45 32 20)" fill={color} />
          <rect x="17" y="30" width="6" height="6" rx="1.5" transform="rotate(45 20 33)" fill="#ffae5c" />
          <rect x="42" y="28" width="7" height="7" rx="1.5" transform="rotate(45 45.5 31.5)" fill="#fff0ad" />
          <circle cx="32" cy="44" r="3" fill={color} />
        </>
      )}
      {id === 'idle_sparkles' && (
        <>
          <ellipse cx="32" cy="34" rx="18" ry="8" stroke="#9be7ff" strokeWidth="1.8" strokeDasharray="4 3" />
          <path d="M18 22 L20 26 L24 27 L20 28 L18 32 L16 28 L12 27 L16 26 Z" fill="#a8ebff" />
          <path d="M46 28 L48 33 L53 34 L48 35 L46 40 L44 35 L39 34 L44 33 Z" fill="#ffe680" />
          <path d="M32 14 L33.5 17.5 L37 18.5 L33.5 19.5 L32 23 L30.5 19.5 L27 18.5 L30.5 17.5 Z" fill="#ffffff" />
        </>
      )}
      {id === 'walking_trail' && (
        <>
          <circle cx="19" cy="40" r="5" fill="#f7d2e8" opacity="0.7" />
          <circle cx="29" cy="35" r="7" fill="#fae2f0" opacity="0.85" />
          <circle cx="42" cy="28" r="9.5" fill="#ffffff" />
        </>
      )}
      {id === 'victory_confetti' && (
        <>
          <rect x="18" y="18" width="7" height="4" rx="1" transform="rotate(-25 18 18)" fill="#5cd66e" />
          <rect x="40" y="16" width="7" height="4" rx="1" transform="rotate(30 40 16)" fill="#ffd15c" />
          <rect x="26" y="34" width="8" height="4" rx="1" transform="rotate(15 26 34)" fill="#ff8ab8" />
          <rect x="42" y="36" width="7" height="4" rx="1" transform="rotate(-35 42 36)" fill="#70c2ff" />
          <circle cx="20" cy="42" r="2.8" fill="#ffe066" />
          <circle cx="34" cy="22" r="2.4" fill="#ff9fb2" />
        </>
      )}
      {id === 'none' && (
        <>
          <circle cx="32" cy="32" r="14" stroke="#8ea0c7" strokeWidth="2.6" strokeDasharray="5 4" />
          <path d="M24 40 L40 24" stroke="#8ea0c7" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function ExpressionPreviewSvg({
  id,
  className = 'w-10 h-10',
}: {
  id: ExpressionId;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" fill="none">
      <circle cx="24" cy="24" r="19" fill="#fff2de" stroke="#30273b" strokeWidth="2" />
      <ellipse cx="13" cy="28" rx="3.4" ry="2.2" fill="#ff9fb2" opacity="0.65" />
      <ellipse cx="35" cy="28" rx="3.4" ry="2.2" fill="#ff9fb2" opacity="0.65" />
      {id === 'sleepy' ? (
        <>
          <path d="M14 22 Q17 25, 20 22" stroke="#221c29" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M28 22 Q31 25, 34 22" stroke="#221c29" strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="17" cy="22" r={id === 'surprised' ? 3 : 2.5} fill="#221c29" />
          <circle cx="17.9" cy="21" r="0.85" fill="#fff" />
          <circle cx="31" cy="22" r={id === 'surprised' ? 3 : 2.5} fill="#221c29" />
          <circle cx="31.9" cy="21" r="0.85" fill="#fff" />
        </>
      )}
      {id === 'angry' && (
        <>
          <path d="M14 17 L20 19.5" stroke="#221c29" strokeWidth="2" strokeLinecap="round" />
          <path d="M34 17 L28 19.5" stroke="#221c29" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {id === 'sad' && (
        <>
          <path d="M14 19 L19.5 16.8" stroke="#221c29" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M34 19 L28.5 16.8" stroke="#221c29" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {id === 'surprised' ? (
        <circle cx="24" cy="29" r="2.6" stroke="#221c29" strokeWidth="2" />
      ) : id === 'excited' ? (
        <path d="M18.5 27 Q24 34, 29.5 27 Z" fill="#221c29" />
      ) : id === 'sad' ? (
        <path d="M20 30 Q24 27, 28 30" stroke="#221c29" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path d="M20 27.5 Q24 31, 28 27.5" stroke="#221c29" strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}
