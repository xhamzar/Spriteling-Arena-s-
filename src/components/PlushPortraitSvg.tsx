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

/**
 * Mini plush portrait. Characters mirror the reference strip and the
 * 3D rig: hood + body in fur colour framing a big cream face, twin
 * flame ears (Ignis), droplet fin (Aqualis), sprout (Terron),
 * lightning ears (Voltix), green leaves (Zephyra), ice tuft
 * (Glacius), antlers (Naturia), small dark horns (Umbra); classic
 * wears the elemental scarf + pendant or belly patch from the
 * reference. Other costumes mirror the Nano Banana costume icons;
 * hooded/helm costumes cover the elemental ears, like the 3D model.
 * 'base' is the plain spriteling: body, arms, face and elemental
 * ears, with no costume shell, scarf or trim at all.
 */
export function PlushPortraitSvg({
  spritelingId,
  bodyColor,
  faceColor,
  costumeColor,
  eyeColor,
  costume = 'classic',
  expression = 'happy',
  className = 'w-14 h-14',
}: PlushPortraitSvgProps) {
  const profile = getCharacterById(spritelingId);
  const body = bodyColor ?? profile.defaultCustomization.bodyColor;
  const face = faceColor ?? profile.defaultCustomization.faceColor;
  const accent = costumeColor ?? profile.defaultCustomization.costumeColor;
  const eyes = eyeColor ?? profile.defaultCustomization.eyeColor;
  const earStyle = profile.earStyle;
  const hooded =
    costume === 'fox_hoodie' ||
    costume === 'frog_cape' ||
    costume === 'winter_parka' ||
    costume === 'knight_armor';
  // Old saves stored the steel accent for knight; the icon cape is red.
  const cape = accent.toLowerCase() === '#94a6bd' ? '#c93a3a' : accent;
  const ink = '#2b2135';

  return (
  <svg viewBox="0 0 80 80" className={className} aria-hidden="true" fill="none">
    {!hooded && earStyle === 'flame' && (<>
        <path d="M21 30 C13 12, 22 3, 29 16 C30 8, 38 10, 35 26 Z" fill="#ff621a" stroke="#422217" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M23 26 C20 16, 25 11, 29 20 Z" fill="#ffd252" />
        <path d="M59 30 C67 12, 58 3, 51 16 C50 8, 42 10, 45 26 Z" fill="#ff621a" stroke="#422217" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M57 26 C60 16, 55 11, 51 20 Z" fill="#ffd252" />
      </>)}
    {!hooded && earStyle === 'drop' && (<>
        <path d="M40 4 C46 13, 48 18, 44.5 22.5 C41.5 26, 36.5 25, 35 21 C33.5 16, 36 10, 40 4 Z" fill="#7fc4f5" stroke="#22364d" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M39 10 C42 15, 42.5 18, 40.5 20.5 C38.5 22, 36.5 20.5, 36.5 17.5 C36.5 14.5, 37.5 12, 39 10 Z" fill="#cdeaff" />
        <path d="M21 34 C14 30, 13 24, 18 21 C21 25, 22 30, 21 34 Z" fill={body} stroke="#22364d" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M59 34 C66 30, 67 24, 62 21 C59 25, 58 30, 59 34 Z" fill={body} stroke="#22364d" strokeWidth="1.3" strokeLinejoin="round" />
      </>)}
    {!hooded && earStyle === 'leaf_tuft' && (<>
        <path d="M40 20 L40 12" stroke="#4c8f43" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M40 13 Q31 4, 25 10 Q31 16, 40 13 Z" fill="#5fb84e" stroke="#2e4d24" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M40 13 Q49 4, 55 10 Q49 16, 40 13 Z" fill="#78d166" stroke="#2e4d24" strokeWidth="1.2" strokeLinejoin="round" />
      </>)}
    {!hooded && earStyle === 'lightning' && (<>
        <path d="M30 4 L16 24 L24 24 L19 38 L36 17 L27 17 Z" fill="#ffd83e" stroke="#4d3d14" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M50 4 L64 24 L56 24 L61 38 L44 17 L53 17 Z" fill="#ffd83e" stroke="#4d3d14" strokeWidth="1.4" strokeLinejoin="round" />
      </>)}
    {!hooded && earStyle === 'feather' && (<>
        <path d="M38 20 Q28 6, 20 10 Q24 22, 38 20 Z" fill="#4da843" stroke="#2e4d24" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M42 20 Q52 6, 60 10 Q56 22, 42 20 Z" fill="#6fc45e" stroke="#2e4d24" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M40 19 Q38 8, 44 4 Q48 13, 40 19 Z" fill="#5fb84e" stroke="#2e4d24" strokeWidth="1.2" strokeLinejoin="round" />
      </>)}
    {!hooded && earStyle === 'polar' && (<>
        <path d="M40 3 L46 20 L34 20 Z" fill="#9fd8f7" stroke="#2e4866" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M31 9 L36 21 L26 20 Z" fill="#cdeaff" stroke="#2e4866" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M49 9 L54 20 L44 21 Z" fill="#f4f9ff" stroke="#2e4866" strokeWidth="1.2" strokeLinejoin="round" />
      </>)}
    {!hooded && earStyle === 'antler' && (<>
        <path d="M27 25 L21 9 M24.5 18 L16 15 M25.5 13 L19 8" stroke="#8a5f3a" strokeWidth="3.6" strokeLinecap="round" />
        <path d="M53 25 L59 9 M55.5 18 L64 15 M54.5 13 L61 8" stroke="#8a5f3a" strokeWidth="3.6" strokeLinecap="round" />
      </>)}
    {!hooded && earStyle === 'umbra_horn' && (<>
        <path d="M24 27 L20 13 L33 21 Z" fill="#6b45a8" stroke="#211238" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M56 27 L60 13 L47 21 Z" fill="#6b45a8" stroke="#211238" strokeWidth="1.4" strokeLinejoin="round" />
      </>)}
    <path d="M20 42 C20 22, 60 22, 60 42 L61 61 C61 69, 54 71, 47 71 L45 65 L35 65 L33 71 C26 71, 19 69, 19 61 Z" fill={body} stroke="#272133" strokeWidth="2.4" strokeLinejoin="round" />

    {/* Costume shell behind the face */}
    {costume === 'base' && (<>
        <ellipse cx="16.5" cy="53" rx="5" ry="7.5" transform="rotate(18 16.5 53)" fill={body} stroke={ink} strokeWidth="2" />
        <ellipse cx="63.5" cy="53" rx="5" ry="7.5" transform="rotate(-18 63.5 53)" fill={body} stroke={ink} strokeWidth="2" />
      </>)}
    {costume === 'classic' && (<>
        <ellipse cx="16.5" cy="53" rx="5" ry="7.5" transform="rotate(18 16.5 53)" fill={body} stroke={ink} strokeWidth="2" />
        <ellipse cx="63.5" cy="53" rx="5" ry="7.5" transform="rotate(-18 63.5 53)" fill={body} stroke={ink} strokeWidth="2" />
        <path d="M19 50 Q40 58.5 61 50 L61 61 C61 69 54 71 47 71 L45 65 L35 65 L33 71 C26 71 19 69 19 61 Z" fill={body} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
      </>)}
    {costume === 'fox_hoodie' && (<>
        <path d="M23 27 L17.5 7 L35 19.5 Z" fill={accent} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M57 27 L62.5 7 L45 19.5 Z" fill={accent} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M23.4 23 L20.8 12 L30 19.2 Z" fill="#fff2de" />
        <path d="M56.6 23 L59.2 12 L50 19.2 Z" fill="#fff2de" />
        <path d="M19 62 C17.5 44 19 21 40 20 C61 21 62.5 44 61 62 C59 69.5 50 72 45 71 L40 66 L35 71 C30 72 21 69.5 19 62 Z" fill={accent} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx="16" cy="54" rx="4.8" ry="7.5" transform="rotate(18 16 54)" fill={accent} stroke={ink} strokeWidth="2" />
        <ellipse cx="64" cy="54" rx="4.8" ry="7.5" transform="rotate(-18 64 54)" fill={accent} stroke={ink} strokeWidth="2" />
        <circle cx="13.8" cy="60.5" r="3.4" fill="#fff2de" stroke={ink} strokeWidth="1.7" />
        <circle cx="66.2" cy="60.5" r="3.4" fill="#fff2de" stroke={ink} strokeWidth="1.7" />
      </>)}
    {costume === 'pajamas' && (<>
        <ellipse cx="40" cy="51" rx="17" ry="7" fill="#cdbcf2" stroke={ink} strokeWidth="1.8" />
        <path d="M40 50 Q29.5 55.5 19.5 50.5 L19 61 C19 69 26 71 33 71 L35 65 L40 65 Z" fill="#f2b8d8" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <path d="M40 50 Q50.5 55.5 60.5 50.5 L61 61 C61 69 54 71 47 71 L45 65 L40 65 Z" fill={accent} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <ellipse cx="16.5" cy="55" rx="4.6" ry="7" transform="rotate(16 16.5 55)" fill="#f2b8d8" stroke={ink} strokeWidth="2" />
        <ellipse cx="63.5" cy="55" rx="4.6" ry="7" transform="rotate(-16 63.5 55)" fill={accent} stroke={ink} strokeWidth="2" />
      </>)}
    {costume === 'wizard_robe' && (<>
        <path d="M14 58 L20 47 L27 52 L24 66 Q17 66 14 58 Z" fill={accent} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <path d="M66 58 L60 47 L53 52 L56 66 Q63 66 66 58 Z" fill={accent} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <path d="M19 50 Q40 59 61 50 L62 64 C59 70.5 50 72 45 71 L40 66 L35 71 C30 72 21 70.5 18 64 Z" fill={accent} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <path d="M20 50 Q40 59.5 60 50 L60 55 Q40 63.5 20 55 Z" fill="#4a2680" stroke="#f2bc45" strokeWidth="1.8" strokeLinejoin="round" />
      </>)}
    {costume === 'knight_armor' && (<>
        <path d="M19 44 C19 19 61 19 61 44 L61 50 L19 50 Z" fill="#b9c6d8" stroke="#33415c" strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx="40" cy="18.5" rx="3.4" ry="6" fill="#d9e4f0" stroke="#33415c" strokeWidth="1.8" />
        <circle cx="18.5" cy="41" r="4.4" fill="#93a6c0" stroke="#33415c" strokeWidth="1.8" />
        <circle cx="61.5" cy="41" r="4.4" fill="#93a6c0" stroke="#33415c" strokeWidth="1.8" />
        <path d="M18.5 62 C18 52 19 45 21 40 L59 40 C61 45 62 52 61.5 62 C59 69.5 50 72 45 71 L40 66 L35 71 C30 72 21 69.5 18.5 62 Z" fill={cape} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
      </>)}
    {costume === 'frog_cape' && (<>
        <circle cx="25.5" cy="18.5" r="7.6" fill={accent} stroke={ink} strokeWidth="2.2" />
        <circle cx="54.5" cy="18.5" r="7.6" fill={accent} stroke={ink} strokeWidth="2.2" />
        <circle cx="25.5" cy="17.5" r="3.1" fill="#2b2135" />
        <circle cx="54.5" cy="17.5" r="3.1" fill="#2b2135" />
        <circle cx="26.5" cy="16.5" r="1" fill="#ffffff" />
        <circle cx="55.5" cy="16.5" r="1" fill="#ffffff" />
        <path d="M18.5 61 C17 44 19 23 40 22 C61 23 63 44 61.5 61 C59 69 50 71.5 45 70.5 L40 65.5 L35 70.5 C30 71.5 21 69 18.5 61 Z" fill={accent} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx="15.8" cy="54" rx="4.8" ry="7.5" transform="rotate(18 15.8 54)" fill={accent} stroke={ink} strokeWidth="2" />
        <ellipse cx="64.2" cy="54" rx="4.8" ry="7.5" transform="rotate(-18 64.2 54)" fill={accent} stroke={ink} strokeWidth="2" />
        <circle cx="13.6" cy="60.5" r="3.4" fill={body} stroke={ink} strokeWidth="1.7" />
        <circle cx="66.4" cy="60.5" r="3.4" fill={body} stroke={ink} strokeWidth="1.7" />
      </>)}
    {costume === 'winter_parka' && (<>
        <path d="M19 62 C17.5 44 19 21 40 20 C61 21 62.5 44 61 62 C59 69.5 50 72 45 71 L40 66 L35 71 C30 72 21 69.5 19 62 Z" fill={accent} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx="15.5" cy="56" rx="4.8" ry="7.5" transform="rotate(16 15.5 56)" fill={accent} stroke={ink} strokeWidth="2" />
        <ellipse cx="64.5" cy="56" rx="4.8" ry="7.5" transform="rotate(-16 64.5 56)" fill={accent} stroke={ink} strokeWidth="2" />
      </>)}

    {/* Face */}
    <ellipse cx="40" cy="40" rx="15.5" ry="15" fill={face} />
    {costume === 'classic' && (
      <ellipse cx="40" cy="40" rx="18.5" ry="17.5" fill="none" stroke={body} strokeWidth="4.6" />
    )}
    <ellipse cx="29" cy="43.5" rx="4" ry="2.6" fill="#ff9fb2" opacity="0.65" />
    <ellipse cx="51" cy="43.5" rx="4" ry="2.6" fill="#ff9fb2" opacity="0.65" />
    {expression === 'sleepy' ? (<>
        <path d="M29 38.5 Q32 41, 35 38.5" stroke={eyes} strokeWidth="2.2" strokeLinecap="round" />
        <path d="M45 38.5 Q48 41, 51 38.5" stroke={eyes} strokeWidth="2.2" strokeLinecap="round" />
      </>) : (<>
        <circle cx="32.5" cy="38.5" r={expression === 'surprised' ? 3.4 : 2.7} fill={eyes} />
        <circle cx="33.5" cy="37.3" r="1.05" fill="#ffffff" />
        <circle cx="47.5" cy="38.5" r={expression === 'surprised' ? 3.4 : 2.7} fill={eyes} />
        <circle cx="48.5" cy="37.3" r="1.05" fill="#ffffff" />
      </>)}
    {expression === 'surprised' ? (<circle cx="40" cy="43.5" r="2.2" stroke={eyes} strokeWidth="1.6" />) : expression === 'sad' ? (<path d="M36.5 45 Q40 42.5, 43.5 45" stroke={eyes} strokeWidth="1.8" strokeLinecap="round" />) : (<path d="M36.5 42.5 Q40 45.8, 43.5 42.5" stroke={eyes} strokeWidth="1.8" strokeLinecap="round" />)}

    {/* Costume details over the face / chest */}
    {costume === 'classic' && (<>
        {(spritelingId === 'aqualis' || spritelingId === 'naturia') && (<>
          <ellipse cx="40" cy="61" rx="11.5" ry="9.5" fill={spritelingId === 'aqualis' ? '#cdeaff' : '#faf2e1'} />
          {spritelingId === 'aqualis' && (
            <path d="M40 66.5 C33 60.5, 34.5 54.5, 38 54.5 C39.5 54.5, 40 55.8, 40 56.8 C40 55.8, 40.5 54.5, 42 54.5 C45.5 54.5, 47 60.5, 40 66.5 Z" fill="#8fd0f7" />
          )}
        </>)}
        {spritelingId === 'terron' && (<>
          <ellipse cx="27" cy="63" rx="4.6" ry="3.4" transform="rotate(-18 27 63)" fill="#96795a" opacity="0.75" />
          <ellipse cx="54" cy="59" rx="3.6" ry="2.8" transform="rotate(14 54 59)" fill="#96795a" opacity="0.75" />
        </>)}
        {['ignis', 'terron', 'voltix', 'glacius', 'umbra'].includes(spritelingId) && (<>
          <ellipse cx="40" cy="54" rx="19" ry="7" fill={accent} stroke={ink} strokeWidth="2" />
          <path d="M23 52.5 Q40 58.5 57 52.5" fill="none" stroke="#ffffff" strokeWidth="1.6" strokeDasharray="2.4 2.2" opacity="0.6" strokeLinecap="round" />
        </>)}
        {['ignis', 'terron', 'voltix'].includes(spritelingId) && (<>
          <path d="M47 56.5 h7.5 v10.5 h-7.5 Z" fill={accent} stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M48.2 64.5 v2.2 M50.7 64.5 v2.2 M53.2 64.5 v2.2" stroke="#c9a87c" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="50.7" cy="60.5" r="4" fill="#f2bc45" stroke="#8a5a10" strokeWidth="1.6" />
          <circle cx="50.7" cy="60.5" r="1.6" fill="#ffe98a" />
        </>)}
        {spritelingId === 'glacius' && (<>
          <path d="M28 56.5 h8.5 v9 h-8.5 Z" fill={accent} stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M50.7 53.5 v9 M46.8 55.8 l7.8 4.4 M54.6 55.8 l-7.8 4.4" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="50.7" cy="58" r="1.5" fill="#ffffff" />
        </>)}
      </>)}
    {costume === 'fox_hoodie' && (<>
        <ellipse cx="40" cy="40" rx="19.5" ry="16.5" fill="none" stroke="#8f1f1a" strokeWidth="1.6" strokeDasharray="2.6 2.2" opacity="0.7" />
        <ellipse cx="40" cy="24.6" rx="3.4" ry="2.4" fill="#fff2de" />
        <circle cx="35.8" cy="22.6" r="1.5" fill="#fff2de" />
        <circle cx="40" cy="21.8" r="1.5" fill="#fff2de" />
        <circle cx="44.2" cy="22.6" r="1.5" fill="#fff2de" />
        <circle cx="40" cy="56.5" r="4" fill="#f2bc45" stroke="#8a5a10" strokeWidth="1.6" />
        <circle cx="40" cy="56.5" r="1.6" fill="#ffe98a" />
        <path d="M29 62 Q40 68.5 51 62" fill="none" stroke="#fff2de" strokeWidth="2.2" strokeLinecap="round" />
      </>)}
    {costume === 'pajamas' && (<>
        <path d="M27 53.5 Q40 59 53 53.5" fill="none" stroke="#cdbcf2" strokeWidth="4.4" strokeLinecap="round" />
        <path d="M40 55.5 V65" stroke="#fdf6ec" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="40" cy="57.5" r="1.7" fill="#fdf6ec" stroke="#b08bb8" strokeWidth="1" />
        <circle cx="40" cy="61.5" r="1.7" fill="#fdf6ec" stroke="#b08bb8" strokeWidth="1" />
        <path d="M29.5 57.2 L30.6 59.4 L33 59.7 L31.3 61.4 L31.7 63.8 L29.5 62.7 L27.3 63.8 L27.7 61.4 L26 59.7 L28.4 59.4 Z" fill="#ffe98a" strokeLinejoin="round" />
        <path d="M50.5 57.2 L51.6 59.4 L54 59.7 L52.3 61.4 L52.7 63.8 L50.5 62.7 L48.3 63.8 L48.7 61.4 L47 59.7 L49.4 59.4 Z" fill="#ffe98a" strokeLinejoin="round" />
        <path d="M24.5 64.2 L25.2 65.6 L26.7 65.8 L25.6 66.9 L25.9 68.4 L24.5 67.7 L23.1 68.4 L23.4 66.9 L22.3 65.8 L23.8 65.6 Z" fill="#ffffff" strokeLinejoin="round" />
        <path d="M55.5 64.2 L56.2 65.6 L57.7 65.8 L56.6 66.9 L56.9 68.4 L55.5 67.7 L54.1 68.4 L54.4 66.9 L53.3 65.8 L54.8 65.6 Z" fill="#ffffff" strokeLinejoin="round" />
      </>)}
    {costume === 'wizard_robe' && (<>
        <path d="M36.5 55.5 L35.5 69 M43.5 55.5 L44.5 69" stroke="#f2bc45" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="40" cy="54.5" r="3.6" fill="#f2bc45" stroke="#8a5a10" strokeWidth="1.5" />
        <path d="M30 56.5 V63 M50 56.5 V63" stroke="#f2bc45" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M27.8 63 h4.4 l-0.8 4.4 h-2.8 Z" fill="#f2bc45" stroke="#8a5a10" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M47.8 63 h4.4 l-0.8 4.4 h-2.8 Z" fill="#f2bc45" stroke="#8a5a10" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M25.5 58.5a3.6 3.6 0 1 0 2.1 5.7 4.4 4.4 0 0 1-2.1-5.7z" fill="#f2bc45" />
        <path d="M54.5 58.5a3.6 3.6 0 1 0 2.1 5.7 4.4 4.4 0 0 1-2.1-5.7z" fill="#f2bc45" />
        <path d="M29.5 65.4 L30.3 67 L32 67.2 L30.8 68.4 L31.1 70.1 L29.5 69.3 L27.9 70.1 L28.2 68.4 L27 67.2 L28.7 67 Z" fill="#ffe98a" strokeLinejoin="round" />
        <path d="M50.5 65.4 L51.3 67 L53 67.2 L51.8 68.4 L52.1 70.1 L50.5 69.3 L48.9 70.1 L49.2 68.4 L48 67.2 L49.7 67 Z" fill="#ffe98a" strokeLinejoin="round" />
        <path d="M20.5 68.5 Q40 73 59.5 68.5" fill="none" stroke="#f2bc45" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="16" cy="63" r="3.3" fill={body} stroke={ink} strokeWidth="1.7" />
        <circle cx="64" cy="63" r="3.3" fill={body} stroke={ink} strokeWidth="1.7" />
      </>)}
    {costume === 'knight_armor' && (<>
        <path d="M22 33.5 Q40 27.5 58 33.5 L58 27 Q40 21.5 22 27 Z" fill="#d9e4f0" stroke="#33415c" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M29 29.2 v3.6 M34 28.2 v4 M40 27.8 v4.2 M46 28.2 v4 M51 29.2 v3.6" stroke="#2b2430" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M24 50.5 Q40 56.5 56 50.5" fill="none" stroke="#93a6c0" strokeWidth="3.4" strokeLinecap="round" />
        <ellipse cx="20.5" cy="53" rx="6" ry="4.6" fill="#b9c6d8" stroke="#33415c" strokeWidth="1.8" />
        <ellipse cx="59.5" cy="53" rx="6" ry="4.6" fill="#b9c6d8" stroke="#33415c" strokeWidth="1.8" />
        <circle cx="16.5" cy="59.5" r="3.3" fill={body} stroke={ink} strokeWidth="1.7" />
        <circle cx="63.5" cy="59.5" r="3.3" fill={body} stroke={ink} strokeWidth="1.7" />
        <circle cx="52" cy="57.5" r="3.4" fill="#f2bc45" stroke="#8a5a10" strokeWidth="1.5" />
        <circle cx="52" cy="57.5" r="1.3" fill="#ffe98a" />
      </>)}
    {costume === 'frog_cape' && (<>
        <ellipse cx="40" cy="40" rx="19" ry="16" fill="none" stroke="#3d7a2e" strokeWidth="1.6" strokeDasharray="2.6 2.2" opacity="0.75" />
        <circle cx="37" cy="24.8" r="1.1" fill="#2b2135" />
        <circle cx="43" cy="24.8" r="1.1" fill="#2b2135" />
        <path d="M35 58 Q28.5 54 24 57.5 Q27.5 64 35 62.5 Z" fill="#8fd07a" stroke="#24401c" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M45 58 Q51.5 54 56 57.5 Q52.5 64 45 62.5 Z" fill="#a5dd8f" stroke="#24401c" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M34 59.5 Q30 61 27 62.5 M46 59.5 Q50 61 53 62.5" fill="none" stroke="#3d7a2e" strokeWidth="1.4" strokeLinecap="round" />
        <ellipse cx="33.5" cy="55.5" rx="5" ry="3.2" transform="rotate(-24 33.5 55.5)" fill="#8fd07a" stroke="#24401c" strokeWidth="1.6" />
        <ellipse cx="46.5" cy="55.5" rx="5" ry="3.2" transform="rotate(24 46.5 55.5)" fill="#8fd07a" stroke="#24401c" strokeWidth="1.6" />
        <circle cx="40" cy="55.8" r="2.4" fill="#3d7a2e" stroke="#24401c" strokeWidth="1.3" />
        <path d="M37.5 58 Q36.5 61.5 35.5 63.5 M42.5 58 Q43.5 61.5 44.5 63.5" fill="none" stroke="#3d7a2e" strokeWidth="1.7" strokeLinecap="round" />
      </>)}
    {costume === 'winter_parka' && (<>
        <ellipse cx="40" cy="40" rx="19.5" ry="16.5" fill="none" stroke="#fbf7ee" strokeWidth="5" />
        <ellipse cx="40" cy="40" rx="19.5" ry="16.5" fill="none" stroke="#b9d4ea" strokeWidth="1.4" strokeDasharray="3 3.4" />
        <path d="M22 60.5 Q40 65.5 58 60.5 M23 66 Q40 70.5 57 66" fill="none" stroke="#3d7ab8" strokeWidth="1.6" opacity="0.8" strokeLinecap="round" />
        <path d="M40 55 V69" stroke="#3d7ab8" strokeWidth="2.6" strokeDasharray="3 2.2" strokeLinecap="round" />
        <path d="M25.5 60.5 h8 v6.5 h-8 Z" fill="none" stroke="#3d7ab8" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M46.5 60.5 h8 v6.5 h-8 Z" fill="none" stroke="#3d7ab8" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M20 68.5 Q40 73 60 68.5" fill="none" stroke="#fbf7ee" strokeWidth="4.4" strokeLinecap="round" />
        <path d="M13.5 60.5 Q16 63 19 62 M61 62 Q64 63 66.5 60.5" fill="none" stroke="#fbf7ee" strokeWidth="3.6" strokeLinecap="round" />
        <circle cx="13.8" cy="64" r="3.6" fill={accent} stroke={ink} strokeWidth="1.7" />
        <circle cx="66.2" cy="64" r="3.6" fill={accent} stroke={ink} strokeWidth="1.7" />
      </>)}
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
