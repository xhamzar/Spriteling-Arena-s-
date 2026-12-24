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

  return (
  <svg viewBox="0 0 80 80" className={className} aria-hidden="true" fill="none">
    {earStyle === 'flame' && (<>
        <path d="M22 28 C16 14, 24 8, 29 19 C31 12, 37 14, 34 25 Z" fill="#ff621a" stroke="#422217" strokeWidth="1.4" />
        <path d="M24 25 C22 18, 26 16, 29 22 Z" fill="#ffd252" />
        <path d="M58 28 C64 14, 56 8, 51 19 C49 12, 43 14, 46 25 Z" fill="#ff621a" stroke="#422217" strokeWidth="1.4" />
        <path d="M56 25 C58 18, 54 16, 51 22 Z" fill="#ffd252" />
      </>)}
    {earStyle === 'drop' && (<>
        <path d="M24 24 C18 14, 24 10, 31 20 Z" fill={body} stroke="#22364d" strokeWidth="1.4" />
        <path d="M56 24 C62 14, 56 10, 49 20 Z" fill={body} stroke="#22364d" strokeWidth="1.4" />
      </>)}
    {earStyle === 'leaf_tuft' && (<>
        <circle cx="24" cy="24" r="6" fill={body} stroke="#36281c" strokeWidth="1.4" />
        <circle cx="56" cy="24" r="6" fill={body} stroke="#36281c" strokeWidth="1.4" />
        <path d="M40 18 Q33 8, 28 15 Q34 18, 40 18 Z" fill="#5fb84e" />
        <path d="M40 18 Q47 8, 52 15 Q46 18, 40 18 Z" fill="#78d166" />
      </>)}
    {earStyle === 'lightning' && (<>
        <path d="M23 26 L16 10 L29 19 Z" fill="#ffe054" stroke="#4d3d14" strokeWidth="1.4" />
        <path d="M57 26 L65 8 L51 19 Z" fill="#ffe054" stroke="#4d3d14" strokeWidth="1.4" />
      </>)}
    {earStyle === 'feather' && (<>
        <ellipse cx="22" cy="24" rx="5.5" ry="9" transform="rotate(-24 22 24)" fill={body} stroke="#34423b" strokeWidth="1.2" />
        <ellipse cx="58" cy="24" rx="5.5" ry="9" transform="rotate(24 58 24)" fill={body} stroke="#34423b" strokeWidth="1.2" />
        <path d="M40 17 Q46 7, 50 15 Q44 19, 40 17 Z" fill="#7bd48d" />
      </>)}
    {earStyle === 'polar' && (<>
        <circle cx="23" cy="22" r="7" fill={body} stroke="#2e4866" strokeWidth="1.4" />
        <circle cx="57" cy="22" r="7" fill={body} stroke="#2e4866" strokeWidth="1.4" />
      </>)}
    {earStyle === 'antler' && (<>
        <path d="M26 24 L20 11 M23 18 L16 16" stroke="#855a38" strokeWidth="3" strokeLinecap="round" />
        <path d="M54 24 L60 11 M57 18 L64 16" stroke="#855a38" strokeWidth="3" strokeLinecap="round" />
        <circle cx="16" cy="15" r="3" fill="#ffd966" />
        <circle cx="64" cy="15" r="3" fill="#ffd966" />
      </>)}
    {earStyle === 'umbra_horn' && (<>
        <path d="M23 26 L18 11 L32 20 Z" fill="#8f54e6" stroke="#211238" strokeWidth="1.4" />
        <path d="M57 26 L62 11 L48 20 Z" fill="#8f54e6" stroke="#211238" strokeWidth="1.4" />
      </>)}
    <path d="M20 42 C20 22, 60 22, 60 42 L61 61 C61 69, 54 71, 47 71 L45 65 L35 65 L33 71 C26 71, 19 69, 19 61 Z" fill={body} stroke="#272133" strokeWidth="2.4" strokeLinejoin="round" />
    {costume === 'classic' && (<>
        <ellipse cx={40} cy={62.5} rx={10.5} ry={7} fill={face} stroke="none" opacity="0.5" />
        <ellipse cx={40} cy={62.5} rx={10.5} ry={7} fill="none" stroke="#2b2135" strokeWidth="1.5" strokeDasharray="3 2.6" opacity="0.3" />
      </>)}
    {costume === 'fox_hoodie' && (<>
        <path d="M22 27 L17 7.5 L34.5 20 Z" fill={accent} stroke="#2b2135" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M58 27 L63 7.5 L45.5 20 Z" fill={accent} stroke="#2b2135" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M22.6 23 L20.4 12.5 L29.5 19.6 Z" fill="#fff2de" stroke="none" />
        <path d="M57.4 23 L59.6 12.5 L50.5 19.6 Z" fill="#fff2de" stroke="none" />
        <path d="M19 45 C18 20 62 20 61 45 L61 55 L19 55 Z" fill={accent} stroke="#2b2135" strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx={40} cy={40} rx={19.5} ry={16.5} fill="none" stroke="#fff2de" strokeWidth="3" opacity="0.92" />
        <path d="M22.5 30 C21.5 38 21.5 46 22.5 52" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
        <path d="M57.5 30 C58.5 38 58.5 46 57.5 52" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
      </>)}
    {costume === 'pajamas' && (<>
        <path d="M20 52 Q40 60.5 60 52 L61 61 C61 69 54 71 47 71 L45 65 L35 65 L33 71 C26 71 19 69 19 61 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M20.5 58.5 Q40 66 59.5 58.5" fill="none" stroke="#ffffff" strokeWidth="2.4" opacity="0.5" strokeLinecap="round" />
        <path d="M32.5 50.5 L40 57.5 L47.5 50.5" fill="none" stroke="#fff2de" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </>)}
    {costume === 'wizard_robe' && (<>
        <path d="M24 31 C28 16 38.5 6.5 54.5 5.5 C46.5 13 48.5 21.5 54 31 Z" fill={accent} stroke="#2b2135" strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx={40} cy={30.5} rx={23.5} ry={6.8} fill={accent} stroke="#2b2135" strokeWidth="2.2" />
        <path d="M26.5 26.5 Q40 30.5 53.5 26.5" fill="none" stroke="#ffd23e" strokeWidth="3.6" strokeLinecap="round" />
        <path d="M37.0 13.6 L38.0 15.6 L40.2 15.9 L38.6 17.5 L39.0 19.8 L37.0 18.7 L35.0 19.8 L35.4 17.5 L33.8 15.9 L36.0 15.6 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
        <path d="M45.5 9.2 L46.2 10.6 L47.7 10.8 L46.6 11.9 L46.9 13.4 L45.5 12.7 L44.1 13.4 L44.4 11.9 L43.3 10.8 L44.8 10.6 Z" fill="#fff2de" stroke="none" strokeLinejoin="round" />
        <path d="M20 54 Q40 63.5 60 54 L61 63 C58 69.5 50 71.5 45 70.5 L40 64.5 L35 70.5 C30 71.5 22 69.5 19 63 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
      </>)}
    {costume === 'knight_armor' && (<>
        <path d="M40 21 C33.5 11 39.5 4 48.5 5.5 C43.5 9.5 45 15.5 47.5 21 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M36 21 C31.5 13.5 34.5 7.5 41 6.5 C37.5 11 38.5 16 40 21 Z" fill={accent} stroke="#2b2135" strokeWidth="1.8" opacity="0.75" strokeLinejoin="round" />
        <path d="M19 39 C20 18.5 60 18.5 61 39 L61 45 L19 45 Z" fill="#aebdd2" stroke="#33415c" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M40 20 V35" fill="none" stroke="#7e90ab" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M19 39 h7.5 v13.5 q-7.5 0-7.5-7.5 Z" fill="#93a6c0" stroke="#33415c" strokeWidth="2" strokeLinejoin="round" />
        <path d="M61 39 h-7.5 v13.5 q7.5 0 7.5-7.5 Z" fill="#93a6c0" stroke="#33415c" strokeWidth="2" strokeLinejoin="round" />
        <circle cx={27} cy={33} r={1.7} fill="#e6eef8" stroke="none" />
        <circle cx={53} cy={33} r={1.7} fill="#e6eef8" stroke="none" />
        <path d="M20 55 Q40 63.5 60 55 L61 63 C58 69.5 50 71.5 45 70.5 L40 65 L35 70.5 C30 71.5 22 69.5 19 63 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
      </>)}
    {costume === 'frog_cape' && (<>
        <circle cx={25.5} cy={18.5} r={7.6} fill={accent} stroke="#2b2135" strokeWidth="2.2" />
        <circle cx={54.5} cy={18.5} r={7.6} fill={accent} stroke="#2b2135" strokeWidth="2.2" />
        <circle cx={25.5} cy={17.5} r={4.2} fill="#ffffff" stroke="none" />
        <circle cx={54.5} cy={17.5} r={4.2} fill="#ffffff" stroke="none" />
        <circle cx={25.5} cy={16.8} r={2.3} fill="#2b2135" stroke="none" />
        <circle cx={54.5} cy={16.8} r={2.3} fill="#2b2135" stroke="none" />
        <circle cx={26.4} cy={15.9} r={0.85} fill="#ffffff" stroke="none" />
        <circle cx={55.4} cy={15.9} r={0.85} fill="#ffffff" stroke="none" />
        <path d="M19 46 C18 24 62 24 61 46 L60 53 L20 53 Z" fill={accent} stroke="#2b2135" strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx={40} cy={41} rx={19} ry={16} fill="none" stroke="#eaf7df" strokeWidth="2.8" opacity="0.85" />
        <path d="M40 24 Q36.5 16.5 30.5 17.5 Q34 23.5 40 24 Z" fill="#8fd07a" stroke="#24401c" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M40 24 Q43.5 16.5 49.5 17.5 Q46 23.5 40 24 Z" fill="#a5dd8f" stroke="#24401c" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M19 54.5 Q26 62.5 33 55.5 Q40 63.5 47 55.5 Q54 62.5 61 54.5 L61 62.5 C58 69.5 50 71.5 45 70.5 L40 65.5 L35 70.5 C30 71.5 22 69.5 19 62.5 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
      </>)}
    {costume === 'winter_parka' && (<>
        <path d="M19 46 C18 20 62 20 61 46 L61 55 L19 55 Z" fill={accent} stroke="#2b2135" strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx={20.5} cy={41} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={21.5} cy={35.9} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={24.2} cy={31.3} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={28.5} cy={27.7} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={34} cy={25.3} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={40} cy={24.5} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={46} cy={25.3} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={51.5} cy={27.7} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={55.8} cy={31.3} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={58.5} cy={35.9} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={59.5} cy={41} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={20.5} cy={46} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={20.5} cy={52} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={59.5} cy={46} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <circle cx={59.5} cy={52} r={4.4} fill="#f7fbff" stroke="#b9d4ea" strokeWidth="1.3" />
        <path d="M20 55 h40 l1 6.5 C61 69 54 71 47 71 L45 65.5 L35 65.5 L33 71 C26 71 19 69 19 61.5 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
      </>)}
    <ellipse cx="40" cy="40" rx="16.5" ry="13.5" fill={face} />
    <ellipse cx="29" cy="43.5" rx="4" ry="2.6" fill="#ff9fb2" opacity="0.65" />
    <ellipse cx="51" cy="43.5" rx="4" ry="2.6" fill="#ff9fb2" opacity="0.65" />
    {expression === 'sleepy' ? (<>
        <path d="M29 38.5 Q32 41, 35 38.5" stroke={eyes} strokeWidth="2.2" strokeLinecap="round" />
        <path d="M45 38.5 Q48 41, 51 38.5" stroke={eyes} strokeWidth="2.2" strokeLinecap="round" />
      </>) : (<>
        <circle cx="32.5" cy="38.5" r={expression === 'surprised' ? 3.8 : 3.2} fill={eyes} />
        <circle cx="33.5" cy="37.3" r="1.05" fill="#ffffff" />
        <circle cx="47.5" cy="38.5" r={expression === 'surprised' ? 3.8 : 3.2} fill={eyes} />
        <circle cx="48.5" cy="37.3" r="1.05" fill="#ffffff" />
      </>)}
    {expression === 'surprised' ? (<circle cx="40" cy="43.5" r="2.2" stroke={eyes} strokeWidth="1.6" />) : expression === 'sad' ? (<path d="M36.5 45 Q40 42.5, 43.5 45" stroke={eyes} strokeWidth="1.8" strokeLinecap="round" />) : (<path d="M36.5 42.5 Q40 45.8, 43.5 42.5" stroke={eyes} strokeWidth="1.8" strokeLinecap="round" />)}
    {costume === 'classic' && (<>
        <path d="M20 51 C28 57.5 52 57.5 60 51 L59 59.5 C50 64.5 30 64.5 21 59.5 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M47 57.5 L52.5 68.5 Q55.5 70.5 56.5 65 L52.5 55.5 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M23.5 54.5 C31 59.5 49 59.5 56.5 54.5" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
        <path d="M40.0 56.1 L41.3 58.7 L44.2 59.1 L42.1 61.2 L42.6 64.1 L40.0 62.7 L37.4 64.1 L37.9 61.2 L35.8 59.1 L38.7 58.7 Z" fill="#ffd23e" stroke="#8a5a10" strokeWidth="1.5" strokeLinejoin="round" />
      </>)}
    {costume === 'fox_hoodie' && (<>
        <path d="M19.5 34 C21 30 25 28.5 27.5 31 L26.5 56 L19.5 56 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M60.5 34 C59 30 55 28.5 52.5 31 L53.5 56 L60.5 56 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M34.5 54.5 v6.5 M45.5 54.5 v6.5" fill="none" stroke="#fff2de" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx={34.5} cy={62.5} r={1.9} fill="#fff2de" stroke="none" />
        <circle cx={45.5} cy={62.5} r={1.9} fill="#fff2de" stroke="none" />
        <path d="M30.5 64.5 h19 l-2.6 6 h-13.8 Z" fill="none" stroke="#fff2de" strokeWidth="1.9" strokeDasharray="3 2.4" opacity="0.9" strokeLinejoin="round" />
      </>)}
    {costume === 'pajamas' && (<>
        <circle cx={40} cy={60.5} r={1.7} fill="#fff2de" stroke="none" />
        <circle cx={40} cy={65.5} r={1.7} fill="#fff2de" stroke="none" />
        <path d="M31.5 58.5a4.8 4.8 0 1 0 2.8 7.6 5.8 5.8 0 0 1-2.8-7.6z" fill="#ffe98a" stroke="none" />
        <path d="M50.5 59.3 L51.4 61.2 L53.5 61.5 L52.0 63.0 L52.4 65.1 L50.5 64.1 L48.6 65.1 L49.0 63.0 L47.5 61.5 L49.6 61.2 Z" fill="#fff2de" stroke="none" strokeLinejoin="round" />
      </>)}
    {costume === 'wizard_robe' && (<>
        <path d="M27 53.5 Q40 61 53 53.5" fill="none" stroke="#fff2de" strokeWidth="1.9" strokeDasharray="3 2.4" opacity="0.9" strokeLinecap="round" />
        <path d="M40.0 54.2 L41.4 57.1 L44.6 57.5 L42.3 59.7 L42.8 62.9 L40.0 61.4 L37.2 62.9 L37.7 59.7 L35.4 57.5 L38.6 57.1 Z" fill="#ffd23e" stroke="#8a5a10" strokeWidth="1.6" strokeLinejoin="round" />
      </>)}
    {costume === 'knight_armor' && (<>
        <path d="M40 54.5l6.5 2.2v5.2c0 4.2-2.8 6.8-6.5 8.6-3.7-1.8-6.5-4.4-6.5-8.6v-5.2z" fill="#d7e1ee" stroke="#33415c" strokeWidth="2" strokeLinejoin="round" />
        <path d="M40.0 59.1 L40.9 61.0 L43.0 61.3 L41.5 62.8 L41.9 64.9 L40.0 63.9 L38.1 64.9 L38.5 62.8 L37.0 61.3 L39.1 61.0 Z" fill={accent} stroke="none" strokeLinejoin="round" />
      </>)}
    {costume === 'frog_cape' && (<>
        <path d="M19.5 36 C21 32 25 30.5 27.5 33 L26.5 55 L19.5 55 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M60.5 36 C59 32 55 30.5 52.5 33 L53.5 55 L60.5 55 Z" fill={accent} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M40 59 Q34 52.5 28.5 55 Q32 61.5 40 59 Z" fill="#8fd07a" stroke="#24401c" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M40 59 Q46 52.5 51.5 55 Q48 61.5 40 59 Z" fill="#a5dd8f" stroke="#24401c" strokeWidth="1.7" strokeLinejoin="round" />
        <circle cx={40} cy={59.5} r={2.2} fill="#ffe98a" stroke="#8a5a10" strokeWidth="1.3" />
      </>)}
    {costume === 'winter_parka' && (<>
        <path d="M40 55 V70" fill="none" stroke="#fff2de" strokeWidth="2.7" strokeDasharray="3.2 2.4" strokeLinecap="round" />
        <path d="M40.0 56.9 L41.1 59.0 L43.4 59.4 L41.7 61.1 L42.1 63.4 L40.0 62.3 L37.9 63.4 L38.3 61.1 L36.6 59.4 L38.9 59.0 Z" fill="#eaf6ff" stroke="#7fb2d9" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M24 63.5h7M49 63.5h7" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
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
