import { getCharacterById } from '../game/data/characters';
import type { CostumeId, ExpressionId } from '../game/data/customization';

interface PlushPortraitSvgProps {
  spritelingId: string;
  bodyColor?: string;
  faceColor?: string;
  costumeColor?: string;
  eyeColor?: string;
  costume?: CostumeId;
  expression?: ExpressionId;
  className?: string;
}

export function PlushPortraitSvg({
  spritelingId,
  bodyColor,
  faceColor,
  costumeColor,
  eyeColor,
  costume,
  expression = 'happy',
  className = 'w-14 h-14',
}: PlushPortraitSvgProps) {
  const profile = getCharacterById(spritelingId);
  const body = bodyColor ?? profile.defaultCustomization.bodyColor;
  const face = faceColor ?? profile.defaultCustomization.faceColor;
  const accent = costumeColor ?? profile.defaultCustomization.costumeColor;
  const eyes = eyeColor ?? profile.defaultCustomization.eyeColor;
  const earStyle = profile.earStyle;

  return (
    <svg viewBox="0 0 80 80" className={className} aria-hidden="true" fill="none">
      {/* Elemental Ears behind head */}
      {earStyle === 'flame' && (
        <>
          <path d="M22 28 C16 14, 24 8, 29 19 C31 12, 37 14, 34 25 Z" fill="#ff621a" stroke="#422217" strokeWidth="1.4" />
          <path d="M24 25 C22 18, 26 16, 29 22 Z" fill="#ffd252" />
          <path d="M58 28 C64 14, 56 8, 51 19 C49 12, 43 14, 46 25 Z" fill="#ff621a" stroke="#422217" strokeWidth="1.4" />
          <path d="M56 25 C58 18, 54 16, 51 22 Z" fill="#ffd252" />
        </>
      )}
      {earStyle === 'drop' && (
        <>
          <path d="M24 24 C18 14, 24 10, 31 20 Z" fill={body} stroke="#22364d" strokeWidth="1.4" />
          <path d="M56 24 C62 14, 56 10, 49 20 Z" fill={body} stroke="#22364d" strokeWidth="1.4" />
        </>
      )}
      {earStyle === 'leaf_tuft' && (
        <>
          <circle cx="24" cy="24" r="6" fill={body} stroke="#36281c" strokeWidth="1.4" />
          <circle cx="56" cy="24" r="6" fill={body} stroke="#36281c" strokeWidth="1.4" />
          <path d="M40 18 Q33 8, 28 15 Q34 18, 40 18 Z" fill="#5fb84e" />
          <path d="M40 18 Q47 8, 52 15 Q46 18, 40 18 Z" fill="#78d166" />
        </>
      )}
      {earStyle === 'lightning' && (
        <>
          <path d="M23 26 L16 10 L29 19 Z" fill="#ffe054" stroke="#4d3d14" strokeWidth="1.4" />
          <path d="M57 26 L65 8 L51 19 Z" fill="#ffe054" stroke="#4d3d14" strokeWidth="1.4" />
        </>
      )}
      {earStyle === 'feather' && (
        <>
          <ellipse cx="22" cy="24" rx="5.5" ry="9" transform="rotate(-24 22 24)" fill={body} stroke="#34423b" strokeWidth="1.2" />
          <ellipse cx="58" cy="24" rx="5.5" ry="9" transform="rotate(24 58 24)" fill={body} stroke="#34423b" strokeWidth="1.2" />
          <path d="M40 17 Q46 7, 50 15 Q44 19, 40 17 Z" fill="#7bd48d" />
        </>
      )}
      {earStyle === 'polar' && (
        <>
          <circle cx="23" cy="22" r="7" fill={body} stroke="#2e4866" strokeWidth="1.4" />
          <circle cx="57" cy="22" r="7" fill={body} stroke="#2e4866" strokeWidth="1.4" />
        </>
      )}
      {earStyle === 'antler' && (
        <>
          <path d="M26 24 L20 11 M23 18 L16 16" stroke="#855a38" strokeWidth="3" strokeLinecap="round" />
          <path d="M54 24 L60 11 M57 18 L64 16" stroke="#855a38" strokeWidth="3" strokeLinecap="round" />
          <circle cx="16" cy="15" r="3" fill="#ffd966" />
          <circle cx="64" cy="15" r="3" fill="#ffd966" />
        </>
      )}
      {earStyle === 'umbra_horn' && (
        <>
          <path d="M23 26 L18 11 L32 20 Z" fill="#8f54e6" stroke="#211238" strokeWidth="1.4" />
          <path d="M57 26 L62 11 L48 20 Z" fill="#8f54e6" stroke="#211238" strokeWidth="1.4" />
        </>
      )}

      {/* Cute rounded bean body */}
      <path
        d="M20 42 C20 22, 60 22, 60 42 L61 61 C61 69, 54 71, 47 71 L45 65 L35 65 L33 71 C26 71, 19 69, 19 61 Z"
        fill={body}
        stroke="#272133"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />

      {/* Costume Hood Overlay */}
      {costume === 'fox_hoodie' && (
        <>
          <path d="M21 26 L18 10 L33 21 Z" fill={accent} stroke="#2a1618" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M59 26 L62 10 L47 21 Z" fill={accent} stroke="#2a1618" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M20 42 C20 20, 60 20, 60 42 L61 52 L19 52 Z" fill={accent} stroke="#2a1618" strokeWidth="2" />
        </>
      )}
      {costume === 'pajamas' && (
        <path d="M20 50 Q40 58, 60 50 L60 66 L20 66 Z" fill={accent} opacity="0.88" />
      )}
      {costume === 'wizard_robe' && (
        <path d="M14 28 L66 28 L40 6 Z" fill={accent} stroke="#1d1430" strokeWidth="2" />
      )}
      {costume === 'knight_armor' && (
        <path d="M19 36 C20 19, 60 19, 61 36 Z" fill="#9fb0c7" stroke="#263042" strokeWidth="2" />
      )}
      {costume === 'winter_parka' && (
        <path d="M20 42 C20 20, 60 20, 60 42 L58 46 L22 46 Z" fill={accent} stroke="#f5f8fc" strokeWidth="3.5" />
      )}
      {costume === 'frog_cape' && (
        <>
          <circle cx="26" cy="21" r="6" fill="#5da649" stroke="#1f3b18" strokeWidth="1.6" />
          <circle cx="54" cy="21" r="6" fill="#5da649" stroke="#1f3b18" strokeWidth="1.6" />
        </>
      )}

      {/* Soft Cream Face Patch */}
      <ellipse cx="40" cy="40" rx="16.5" ry="13.5" fill={face} />

      {/* Rosy Blush Cheeks */}
      <ellipse cx="29" cy="43.5" rx="4" ry="2.6" fill="#ff9fb2" opacity="0.65" />
      <ellipse cx="51" cy="43.5" rx="4" ry="2.6" fill="#ff9fb2" opacity="0.65" />

      {/* Glossy Bead Eyes */}
      {expression === 'sleepy' ? (
        <>
          <path d="M29 38.5 Q32 41, 35 38.5" stroke={eyes} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M45 38.5 Q48 41, 51 38.5" stroke={eyes} strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="32.5" cy="38.5" r={expression === 'surprised' ? 3.8 : 3.2} fill={eyes} />
          <circle cx="33.5" cy="37.3" r="1.05" fill="#ffffff" />
          <circle cx="47.5" cy="38.5" r={expression === 'surprised' ? 3.8 : 3.2} fill={eyes} />
          <circle cx="48.5" cy="37.3" r="1.05" fill="#ffffff" />
        </>
      )}

      {/* Tiny Expression Mouth */}
      {expression === 'surprised' ? (
        <circle cx="40" cy="43.5" r="2.2" stroke={eyes} strokeWidth="1.6" />
      ) : expression === 'sad' ? (
        <path d="M36.5 45 Q40 42.5, 43.5 45" stroke={eyes} strokeWidth="1.8" strokeLinecap="round" />
      ) : (
        <path d="M36.5 42.5 Q40 45.8, 43.5 42.5" stroke={eyes} strokeWidth="1.8" strokeLinecap="round" />
      )}

      {/* Cozy Scarf + Gold Medallion */}
      <path d="M20 51 C28 57, 52 57, 60 51 L59 58 C50 63, 30 63, 21 58 Z" fill={accent} stroke="#231926" strokeWidth="1.6" />
      <circle cx="40" cy="59" r="4" fill="#f5bd42" stroke="#5e4010" strokeWidth="1.2" />
    </svg>
  );
}

export function ShadowlingBlobSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden="true" fill="none">
      <ellipse cx="14" cy="15.5" rx="11" ry="9.5" fill="#965de8" stroke="#281642" strokeWidth="1.8" />
      <circle cx="10.2" cy="14" r="1.7" fill="#1e132b" />
      <circle cx="10.8" cy="13.4" r="0.55" fill="#ffffff" />
      <circle cx="17.8" cy="14" r="1.7" fill="#1e132b" />
      <circle cx="18.4" cy="13.4" r="0.55" fill="#ffffff" />
      <path d="M12 17 Q14 18.8, 16 17" stroke="#1e132b" strokeWidth="1.2" strokeLinecap="round" />
      <ellipse cx="7.8" cy="16.4" rx="1.8" ry="1.1" fill="#ff9fb2" opacity="0.55" />
      <ellipse cx="20.2" cy="16.4" rx="1.8" ry="1.1" fill="#ff9fb2" opacity="0.55" />
    </svg>
  );
}
