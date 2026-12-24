import type {
  AccessoryId,
  EffectId,
  ExpressionId,
  HeadwearId,
} from '../game/data/customization';

/**
 * Custom-menu choice previews: one stitched-plush family on a soft
 * character-tinted disc, so every option reads as what it actually is.
 */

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
    <circle cx={32} cy={32} r={25} fill="none" stroke="none" style={{fill: 'color-mix(in oklab, var(--m-body) 36%, #27477e)'}} />
    <circle cx={32} cy={32} r={21.6} fill="none" stroke="none" strokeWidth="1.6" strokeDasharray="3.5 3" opacity="0.75" style={{stroke: 'var(--m-line)'}} />
    {id === 'none' && (<>
        <path d="M20 42 C15 24 22 14 29 27 L30.5 42 Z" fill={color} stroke="#2b2135" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M44 42 C49 24 42 14 35 27 L33.5 42 Z" fill={color} stroke="#2b2135" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M21.5 38 C19 27 23 20 27.5 29 L28 38 Z" fill="#fff2de" stroke="none" opacity="0.9" />
        <path d="M42.5 38 C45 27 41 20 36.5 29 L36 38 Z" fill="#fff2de" stroke="none" opacity="0.9" />
        <path d="M32 31 Q30 23 23 22 Q29 18 32 25 Q35 18 41 22 Q34 23 32 31 Z" fill={color} stroke="#2b2135" strokeWidth="2" strokeLinejoin="round" />
        <path d="M17 46 Q32 37 47 46" fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" />
        <path d="M20 44.5 Q32 37.5 44 44.5" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
      </>)}
    {id === 'cat_ears' && (<>
        <path d="M15 44 C12.5 26 19 15 27 23 L30.5 42 Z" fill={color} stroke="#2b2135" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M49 44 C51.5 26 45 15 37 23 L33.5 42 Z" fill={color} stroke="#2b2135" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M18.5 39 C17.5 28 21.5 21.5 26 27 L27.5 38 Z" fill="#ffb8cb" stroke="none" />
        <path d="M45.5 39 C46.5 28 42.5 21.5 38 27 L36.5 38 Z" fill="#ffb8cb" stroke="none" />
        <path d="M16 46 Q32 38 48 46" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />
        <path d="M32.0 39.6 L33.0 41.6 L35.2 41.9 L33.6 43.5 L34.0 45.8 L32.0 44.7 L30.0 45.8 L30.4 43.5 L28.8 41.9 L31.0 41.6 Z" fill="#ffd23e" stroke="#8a5a10" strokeWidth="1.2" strokeLinejoin="round" />
      </>)}
    {id === 'crown' && (<>
        <circle cx={13.5} cy={21} r={3.2} fill="#ffe98a" stroke="#6b4a10" strokeWidth="2" />
        <circle cx={32} cy={15.5} r={3.6} fill="#ffe98a" stroke="#6b4a10" strokeWidth="2" />
        <circle cx={50.5} cy={21} r={3.2} fill="#ffe98a" stroke="#6b4a10" strokeWidth="2" />
        <path d="M16 45 L13.5 24 L25 33.5 L32 18.5 L39 33.5 L50.5 24 L48 45 Z" fill="#f7c64d" stroke="#6b4a10" strokeWidth="2.6" strokeLinejoin="round" />
        <rect x={15.5} y={45} width={33} height={6.5} rx={3.2} fill="#f0a832" stroke="#6b4a10" strokeWidth="2.4" />
        <circle cx={32} cy={37} r={3.4} fill="#ff738a" stroke="#8a3049" strokeWidth="1.6" />
        <circle cx={21.5} cy={39.5} r={2.5} fill="#74c8ff" stroke="#2c5a80" strokeWidth="1.4" />
        <circle cx={42.5} cy={39.5} r={2.5} fill="#74c8ff" stroke="#2c5a80" strokeWidth="1.4" />
        <path d="M19 48.2h26" fill="none" stroke="#8a5a10" strokeWidth="1.3" strokeDasharray="2 2" opacity="0.6" strokeLinecap="round" />
      </>)}
    {id === 'wizard_hat' && (<>
        <path d="M20 43 C24 25 33 13 47 11 C40.5 19 42 29 46 43 Z" fill={color} stroke="#2b2135" strokeWidth="2.6" strokeLinejoin="round" />
        <ellipse cx={32} cy={44.5} rx={20.5} ry={6.5} fill={color} stroke="#2b2135" strokeWidth="2.6" />
        <path d="M23.5 38.5 Q32 42 42.5 38.5" fill="none" stroke="#ffd23e" strokeWidth="4" strokeLinecap="round" />
        <path d="M33.0 22.4 L34.1 24.5 L36.4 24.9 L34.7 26.6 L35.1 28.9 L33.0 27.8 L30.9 28.9 L31.3 26.6 L29.6 24.9 L31.9 24.5 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
        <path d="M40.0 15.1 L40.7 16.5 L42.3 16.8 L41.1 17.9 L41.4 19.4 L40.0 18.7 L38.6 19.4 L38.9 17.9 L37.7 16.8 L39.3 16.5 Z" fill="#fff2de" stroke="none" strokeLinejoin="round" />
        <path d="M27 31.5a3.4 3.4 0 1 0 2.4 5.4 4.2 4.2 0 0 1-2.4-5.4z" fill="#fff2de" stroke="none" />
      </>)}
    {id === 'leaf_sprout' && (<>
        <ellipse cx={32} cy={50.5} rx={12.5} ry={4.2} fill="#8d6442" stroke="#5a3d24" strokeWidth="2" />
        <path d="M32 49 Q32 38 32 30" fill="none" stroke="#4f9942" strokeWidth="5" strokeLinecap="round" />
        <path d="M32 31 Q17 13 12.5 25 Q20 37 32 31 Z" fill="#74d463" stroke="#2c5925" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M32 31 Q47 13 51.5 25 Q44 37 32 31 Z" fill="#63c253" stroke="#2c5925" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M30 29.5 Q22 22 16.5 24.5 M34 29.5 Q42 22 47.5 24.5" fill="none" stroke="#2c5925" strokeWidth="1.7" opacity="0.65" strokeLinecap="round" />
        <circle cx={32} cy={29} r={2.6} fill="#a5e88f" stroke="#2c5925" strokeWidth="1.6" />
      </>)}
    {id === 'star_halo' && (<>
        <ellipse cx={32} cy={33} rx={19} ry={7.6} fill="none" stroke="#ffd23e" strokeWidth="6" />
        <ellipse cx={32} cy={33} rx={19} ry={7.6} fill="none" stroke="#fff7cc" strokeWidth="2" />
        <path d="M32.0 14.8 L33.5 17.9 L36.9 18.4 L34.5 20.8 L35.1 24.2 L32.0 22.6 L28.9 24.2 L29.5 20.8 L27.1 18.4 L30.5 17.9 Z" fill="#ffd23e" stroke="#8a5a10" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M14.5 19.4 L15.3 20.9 L17.0 21.2 L15.7 22.4 L16.0 24.1 L14.5 23.3 L13.0 24.1 L13.3 22.4 L12.0 21.2 L13.7 20.9 Z" fill="#fff2de" stroke="none" strokeLinejoin="round" />
        <path d="M49.5 19.4 L50.3 20.9 L52.0 21.2 L50.7 22.4 L51.0 24.1 L49.5 23.3 L48.0 24.1 L48.3 22.4 L47.0 21.2 L48.7 20.9 Z" fill="#fff2de" stroke="none" strokeLinejoin="round" />
        <path d="M20 47 Q32 41 44 47" fill="none" stroke="#ffe98a" strokeWidth="4.5" opacity="0.85" strokeLinecap="round" />
      </>)}
    {id === 'winter_hood' && (<>
        <path d="M16 40 C16 17 48 17 48 40" fill="none" stroke={color} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M18.5 33 C20 21 44 21 45.5 33" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
        <circle cx={16} cy={41} r={11} fill="#f7fbff" stroke="#89b4db" strokeWidth="2.6" />
        <circle cx={48} cy={41} r={11} fill="#f7fbff" stroke="#89b4db" strokeWidth="2.6" />
        <circle cx={16} cy={41} r={6} fill={color} stroke="none" opacity="0.55" />
        <circle cx={48} cy={41} r={6} fill={color} stroke="none" opacity="0.55" />
        <circle cx={16} cy={41} r={8.6} fill="none" stroke="#bcd9f2" strokeWidth="1.6" strokeDasharray="3 2.6" />
        <circle cx={48} cy={41} r={8.6} fill="none" stroke="#bcd9f2" strokeWidth="1.6" strokeDasharray="3 2.6" />
      </>)}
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
    <circle cx={32} cy={32} r={25} fill="none" stroke="none" style={{fill: 'color-mix(in oklab, var(--m-body) 36%, #27477e)'}} />
    <circle cx={32} cy={32} r={21.6} fill="none" stroke="none" strokeWidth="1.6" strokeDasharray="3.5 3" opacity="0.75" style={{stroke: 'var(--m-line)'}} />
    {id === 'scarf' && (<>
        <path d="M13 25 C19 36 45 36 51 25 L49 38 C41 47 23 47 15 38 Z" fill={color} stroke="#2b2135" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M38 38 L45 53 Q49 56 51 50 L46 35 Z" fill={color} stroke="#2b2135" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M17 31.5 C24 38 40 38 47 31.5" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
        <path d="M43.5 49.5l2.4 2.6M46.5 47.5l2.2 2.4" fill="none" stroke="#ffffff" strokeWidth="1.6" opacity="0.65" strokeLinecap="round" />
        <path d="M27.0 34.9 L28.4 37.6 L31.4 38.1 L29.2 40.2 L29.7 43.2 L27.0 41.8 L24.3 43.2 L24.8 40.2 L22.6 38.1 L25.6 37.6 Z" fill="#ffd23e" stroke="#8a5a10" strokeWidth="1.6" strokeLinejoin="round" />
      </>)}
    {id === 'glasses' && (<>
        <path d="M11 29 L5 25 M53 29 L59 25" fill="none" stroke={color} strokeWidth="4.4" strokeLinecap="round" />
        <circle cx={21} cy={34} r={11.5} fill="#dbeaff" stroke={color} strokeWidth="4.6" opacity="0.35" />
        <circle cx={43} cy={34} r={11.5} fill="#dbeaff" stroke={color} strokeWidth="4.6" opacity="0.35" />
        <path d="M32.5 31 Q32 28 31.5 31" fill="none" stroke={color} strokeWidth="4.4" strokeLinecap="round" />
        <circle cx={21} cy={35} r={2.4} fill="#2b2135" stroke="none" />
        <circle cx={43} cy={35} r={2.4} fill="#2b2135" stroke="none" />
        <path d="M15.5 28.5 L19.5 25.5 M37.5 28.5 L41.5 25.5" fill="none" stroke="#ffffff" strokeWidth="2" opacity="0.8" strokeLinecap="round" />
        <path d="M53.5 19.9 L54.3 21.4 L56.0 21.7 L54.7 22.9 L55.0 24.6 L53.5 23.8 L52.0 24.6 L52.3 22.9 L51.0 21.7 L52.7 21.4 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
      </>)}
    {id === 'headphones' && (<>
        <path d="M15 37 C15 15 49 15 49 37" fill="none" stroke={color} strokeWidth="7.5" strokeLinecap="round" />
        <path d="M17.5 30 C19 18.5 45 18.5 46.5 30" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
        <rect x={8.5} y={30} width={13.5} height={20} rx={6.7} fill={color} stroke="#2b2135" strokeWidth="2.6" />
        <rect x={42} y={30} width={13.5} height={20} rx={6.7} fill={color} stroke="#2b2135" strokeWidth="2.6" />
        <rect x={12.5} y={35.5} width={5.5} height={9.5} rx={2.7} fill="#fff2de" stroke="none" opacity="0.92" />
        <rect x={46} y={35.5} width={5.5} height={9.5} rx={2.7} fill="#fff2de" stroke="none" opacity="0.92" />
        <path d="M15.2 38.0 L15.8 39.3 L17.3 39.5 L16.2 40.5 L16.5 42.0 L15.2 41.3 L13.9 42.0 L14.2 40.5 L13.1 39.5 L14.6 39.3 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
        <path d="M48.8 38.0 L49.4 39.3 L50.9 39.5 L49.8 40.5 L50.1 42.0 L48.8 41.3 L47.5 42.0 L47.8 40.5 L46.7 39.5 L48.2 39.3 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
      </>)}
    {id === 'backpack' && (<>
        <path d="M25 18 Q32 10 39 18" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" />
        <rect x={17.5} y={17} width={29} height={33} rx={11} fill={color} stroke="#2b2135" strokeWidth="2.6" />
        <path d="M17.5 28.5 Q32 35.5 46.5 28.5 L46.5 24 Q46.5 17 39.5 17 L24.5 17 Q17.5 17 17.5 24 Z" fill="#ffffff" stroke="none" opacity="0.22" />
        <path d="M21 21.5h22" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
        <rect x={24.5} y={35} width={15} height={11} rx={4.5} fill="#fff2de" stroke="#2b2135" strokeWidth="2.2" opacity="0.94" />
        <circle cx={32} cy={32.5} r={3.6} fill="#f7c64d" stroke="#8a5a10" strokeWidth="1.8" />
        <path d="M32.0 37.7 L32.8 39.4 L34.7 39.6 L33.3 40.9 L33.6 42.8 L32.0 41.9 L30.4 42.8 L30.7 40.9 L29.3 39.6 L31.2 39.4 Z" fill="#f0a832" stroke="none" strokeLinejoin="round" />
      </>)}
    {id === 'satchel' && (<>
        <path d="M14 14 L48 46" fill="none" stroke={color} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M17.5 17.5 L44.5 43.5" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
        <rect x={23} y={29.5} width={25} height={19} rx={7} fill={color} stroke="#2b2135" strokeWidth="2.6" />
        <path d="M23 37 Q35.5 42.5 48 37" fill="none" stroke="#fff2de" strokeWidth="3" opacity="0.85" strokeLinecap="round" />
        <circle cx={35.5} cy={39.5} r={3.2} fill="#f7c64d" stroke="#8a5a10" strokeWidth="1.7" />
        <path d="M27 45.5h17" fill="none" stroke="#ffffff" strokeWidth="1.3" strokeDasharray="2 2" opacity="0.55" strokeLinecap="round" />
      </>)}
    {id === 'star_badge' && (<>
        <path d="M24 40 L19 54 L27 50.5 L30 57 L33 43 Z" fill={color} stroke="#2b2135" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M40 40 L45 54 L37 50.5 L34 57 L31 43 Z" fill={color} stroke="#2b2135" strokeWidth="2.2" opacity="0.85" strokeLinejoin="round" />
        <path d="M32.0 13.0 L37.0 23.1 L48.2 24.7 L40.1 32.6 L42.0 43.8 L32.0 38.5 L22.0 43.8 L23.9 32.6 L15.8 24.7 L27.0 23.1 Z" fill="#f7c64d" stroke="#8a5a10" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M32.0 18.5 L35.4 25.3 L42.9 26.4 L37.5 31.8 L38.8 39.3 L32.0 35.8 L25.2 39.3 L26.5 31.8 L21.1 26.4 L28.6 25.3 Z" fill="none" stroke="#b57415" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx={32} cy={30} r={4.2} fill="#fff2de" stroke="#8a5a10" strokeWidth="1.6" />
      </>)}
    {id === 'none' && (<>
        <circle cx={32} cy={32} r={15.5} fill="#fff2de" stroke="#c7d4ee" strokeWidth="3" strokeDasharray="5 4" opacity="0.14" />
        <path d="M23 41 L41 23" fill="none" stroke="#c7d4ee" strokeWidth="4" strokeLinecap="round" />
      </>)}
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
    <circle cx={32} cy={32} r={25} fill="none" stroke="none" style={{fill: 'color-mix(in oklab, var(--m-body) 36%, #27477e)'}} />
    <circle cx={32} cy={32} r={21.6} fill="none" stroke="none" strokeWidth="1.6" strokeDasharray="3.5 3" opacity="0.75" style={{stroke: 'var(--m-line)'}} />
    {id === 'elemental_aura' && (<>
        <circle cx={32} cy={29} r={17.5} fill={color} stroke="none" opacity="0.3" />
        <circle cx={24.25} cy={20} r={5} fill="none" stroke="#2b2135" strokeWidth="2" style={{fill: 'var(--m-body)'}} />
        <circle cx={39.75} cy={20} r={5} fill="none" stroke="#2b2135" strokeWidth="2" style={{fill: 'var(--m-body)'}} />
        <circle cx={32} cy={29} r={12.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <ellipse cx={32} cy={31.5} rx={7.5} ry={6} fill="#fff2de" stroke="none" />
        <circle cx={28.5} cy={28.375} r={1.625} fill="#2b2135" stroke="none" />
        <circle cx={35.5} cy={28.375} r={1.625} fill="#2b2135" stroke="none" />
        <ellipse cx={32} cy={46.5} rx={19.5} ry={7.5} fill="none" stroke={color} strokeWidth="5" />
        <ellipse cx={32} cy={46.5} rx={12.5} ry={4.4} fill="none" stroke="#ffffff" strokeWidth="2" opacity="0.85" />
        <path d="M14.0 14.2 L14.8 15.9 L16.7 16.1 L15.3 17.4 L15.6 19.3 L14.0 18.4 L12.4 19.3 L12.7 17.4 L11.3 16.1 L13.2 15.9 Z" fill={color} stroke="none" strokeLinejoin="round" />
        <path d="M50.0 12.2 L50.8 13.9 L52.7 14.1 L51.3 15.4 L51.6 17.3 L50.0 16.4 L48.4 17.3 L48.7 15.4 L47.3 14.1 L49.2 13.9 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
      </>)}
    {id === 'floating_particles' && (<>
        <circle cx={25.49} cy={30.44} r={4.2} fill="none" stroke="#2b2135" strokeWidth="2" style={{fill: 'var(--m-body)'}} />
        <circle cx={38.51} cy={30.44} r={4.2} fill="none" stroke="#2b2135" strokeWidth="2" style={{fill: 'var(--m-body)'}} />
        <circle cx={32} cy={38} r={10.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <ellipse cx={32} cy={40.1} rx={6.3} ry={5.04} fill="#fff2de" stroke="none" />
        <circle cx={29.06} cy={37.475} r={1.365} fill="#2b2135" stroke="none" />
        <circle cx={34.94} cy={37.475} r={1.365} fill="#2b2135" stroke="none" />
        <path d="M32 12l4.5 6.5L32 25l-4.5-6.5Z" fill={color} stroke="#2b2135" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M16 24l3.4 5L16 34l-3.4-5Z" fill="#ffd23e" stroke="#2b2135" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M48 22l3.8 5.5L48 33l-3.8-5.5Z" fill="#fff2de" stroke="#2b2135" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx={22} cy={15} r={2.4} fill={color} stroke="none" />
        <circle cx={43} cy={13.5} r={2} fill="#ffd23e" stroke="none" />
        <circle cx={52} cy={40} r={2.2} fill={color} stroke="none" opacity="0.8" />
        <path d="M13.0 39.4 L13.8 40.9 L15.5 41.2 L14.2 42.4 L14.5 44.1 L13.0 43.3 L11.5 44.1 L11.8 42.4 L10.5 41.2 L12.2 40.9 Z" fill={color} stroke="none" strokeLinejoin="round" />
      </>)}
    {id === 'idle_sparkles' && (<>
        <ellipse cx={32} cy={33} rx={19.5} ry={9} fill="none" stroke={color} strokeWidth="2.2" strokeDasharray="4.5 3.5" opacity="0.9" />
        <circle cx={25.18} cy={25.08} r={4.4} fill="none" stroke="#2b2135" strokeWidth="2" style={{fill: 'var(--m-body)'}} />
        <circle cx={38.82} cy={25.08} r={4.4} fill="none" stroke="#2b2135" strokeWidth="2" style={{fill: 'var(--m-body)'}} />
        <circle cx={32} cy={33} r={11} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <ellipse cx={32} cy={35.2} rx={6.6} ry={5.28} fill="#fff2de" stroke="none" />
        <circle cx={28.92} cy={32.45} r={1.43} fill="#2b2135" stroke="none" />
        <circle cx={35.08} cy={32.45} r={1.43} fill="#2b2135" stroke="none" />
        <path d="M14.0 20.6 L15.3 23.2 L18.2 23.6 L16.1 25.7 L16.6 28.6 L14.0 27.2 L11.4 28.6 L11.9 25.7 L9.8 23.6 L12.7 23.2 Z" fill="#ffd23e" stroke="#8a5a10" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M50.5 33.2 L51.9 36.1 L55.1 36.5 L52.8 38.7 L53.3 41.9 L50.5 40.4 L47.7 41.9 L48.2 38.7 L45.9 36.5 L49.1 36.1 Z" fill={color} stroke="#2b2135" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M38.0 13.1 L39.0 15.1 L41.2 15.4 L39.6 17.0 L40.0 19.3 L38.0 18.2 L36.0 19.3 L36.4 17.0 L34.8 15.4 L37.0 15.1 Z" fill="#fff2de" stroke="#2b2135" strokeWidth="1.2" strokeLinejoin="round" />
      </>)}
    {id === 'walking_trail' && (<>
        <ellipse cx={17} cy={46.76} rx={3.36} ry={2.64} fill={color} stroke="none" opacity="0.45" />
        <circle cx={13.64} cy={43.56} r={1.48} fill={color} stroke="none" opacity="0.45" />
        <circle cx={17} cy={42.28} r={1.48} fill={color} stroke="none" opacity="0.45" />
        <circle cx={20.36} cy={43.56} r={1.48} fill={color} stroke="none" opacity="0.45" />
        <ellipse cx={31} cy={36.09} rx={3.99} ry={3.135} fill={color} stroke="none" opacity="0.75" />
        <circle cx={27.01} cy={32.29} r={1.7575} fill={color} stroke="none" opacity="0.75" />
        <circle cx={31} cy={30.77} r={1.7575} fill={color} stroke="none" opacity="0.75" />
        <circle cx={34.99} cy={32.29} r={1.7575} fill={color} stroke="none" opacity="0.75" />
        <ellipse cx={46} cy={24.42} rx={4.62} ry={3.63} fill={color} stroke="none" opacity="1" />
        <circle cx={41.38} cy={20.02} r={2.035} fill={color} stroke="none" opacity="1" />
        <circle cx={46} cy={18.26} r={2.035} fill={color} stroke="none" opacity="1" />
        <circle cx={50.62} cy={20.02} r={2.035} fill={color} stroke="none" opacity="1" />
        <path d="M12 54h40" fill="none" stroke="#ffffff" strokeWidth="2" strokeDasharray="3 4" opacity="0.5" strokeLinecap="round" />
      </>)}
    {id === 'victory_confetti' && (<>
        <path d="M32.0 24.5 L34.2 29.0 L39.1 29.7 L35.6 33.2 L36.4 38.1 L32.0 35.8 L27.6 38.1 L28.4 33.2 L24.9 29.7 L29.8 29.0 Z" fill="#ffd23e" stroke="#8a5a10" strokeWidth="2" strokeLinejoin="round" />
        <rect x={15} y={15} width={8} height={4.5} rx={1.6} fill="#5cd66e" stroke="none" transform="rotate(-28 19 17)" />
        <rect x={41} y={13.5} width={8} height={4.5} rx={1.6} fill="#ff8ab8" stroke="none" transform="rotate(30 45 16)" />
        <rect x={14} y={40} width={8} height={4.5} rx={1.6} fill="#70c2ff" stroke="none" transform="rotate(24 18 42)" />
        <rect x={42} y={42} width={8} height={4.5} rx={1.6} fill="#b78bff" stroke="none" transform="rotate(-30 46 44)" />
        <path d="M20 27q3-4 6 0M38 27q3-4 6 0M26 47q3 4 6 0" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
        <circle cx={24} cy={18} r={2.4} fill="#ffe066" stroke="none" />
        <circle cx={48} cy={30} r={2.4} fill="#5cd66e" stroke="none" />
        <circle cx={16} cy={31} r={2.2} fill="#ff9fb2" stroke="none" />
        <circle cx={36} cy={50} r={2.4} fill="#70c2ff" stroke="none" />
      </>)}
    {id === 'none' && (<>
        <circle cx={32} cy={32} r={15.5} fill="#fff2de" stroke="#c7d4ee" strokeWidth="3" strokeDasharray="5 4" opacity="0.14" />
        <path d="M23 41 L41 23" fill="none" stroke="#c7d4ee" strokeWidth="4" strokeLinecap="round" />
      </>)}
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
    {id === 'happy' && (<>
        <circle cx={13} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={35} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={13} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={35} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={24} cy={26} r={17} fill="none" stroke="#2b2135" strokeWidth="2.4" style={{fill: 'color-mix(in oklab, var(--m-body) 26%, #fff2de)'}} />
        <path d="M14.5 16.5 Q24 11.5 33.5 16.5" fill="none" stroke="#2b2135" strokeWidth="1.5" strokeDasharray="2.4 2.4" opacity="0.35" strokeLinecap="round" />
        <ellipse cx={13.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.65" />
        <ellipse cx={34.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.65" />
        <circle cx={17.5} cy={24} r={2.3} fill="#2b2135" stroke="none" />
        <circle cx={18.3} cy={23.1} r={0.828} fill="#ffffff" stroke="none" />
        <circle cx={30.5} cy={24} r={2.3} fill="#2b2135" stroke="none" />
        <circle cx={31.3} cy={23.1} r={0.828} fill="#ffffff" stroke="none" />
        <path d="M19.5 29.5 Q24 33.8 28.5 29.5" fill="none" stroke="#2b2135" strokeWidth="2.2" strokeLinecap="round" />
      </>)}
    {id === 'excited' && (<>
        <circle cx={13} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={35} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={13} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={35} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={24} cy={26} r={17} fill="none" stroke="#2b2135" strokeWidth="2.4" style={{fill: 'color-mix(in oklab, var(--m-body) 26%, #fff2de)'}} />
        <path d="M14.5 16.5 Q24 11.5 33.5 16.5" fill="none" stroke="#2b2135" strokeWidth="1.5" strokeDasharray="2.4 2.4" opacity="0.35" strokeLinecap="round" />
        <ellipse cx={13.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.8" />
        <ellipse cx={34.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.8" />
        <path d="M14.8 24.5 Q17.5 21.4 20.2 24.5 M27.8 24.5 Q30.5 21.4 33.2 24.5" fill="none" stroke="#2b2135" strokeWidth="2.3" strokeLinecap="round" />
        <path d="M18.8 28.8 Q24 36.5 29.2 28.8 Z" fill="#2b2135" stroke="none" strokeLinejoin="round" />
        <ellipse cx={24} cy={32.6} rx={2.6} ry={1.5} fill="#ff8fa3" stroke="none" />
        <path d="M6.5 17.4 L7.3 18.9 L9.0 19.2 L7.7 20.4 L8.0 22.1 L6.5 21.3 L5.0 22.1 L5.3 20.4 L4.0 19.2 L5.7 18.9 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
        <path d="M41.5 17.4 L42.3 18.9 L44.0 19.2 L42.7 20.4 L43.0 22.1 L41.5 21.3 L40.0 22.1 L40.3 20.4 L39.0 19.2 L40.7 18.9 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
      </>)}
    {id === 'surprised' && (<>
        <circle cx={13} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={35} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={13} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={35} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={24} cy={26} r={17} fill="none" stroke="#2b2135" strokeWidth="2.4" style={{fill: 'color-mix(in oklab, var(--m-body) 26%, #fff2de)'}} />
        <path d="M14.5 16.5 Q24 11.5 33.5 16.5" fill="none" stroke="#2b2135" strokeWidth="1.5" strokeDasharray="2.4 2.4" opacity="0.35" strokeLinecap="round" />
        <ellipse cx={13.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.65" />
        <ellipse cx={34.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.65" />
        <circle cx={17.5} cy={24.5} r={3} fill="#2b2135" stroke="none" />
        <circle cx={18.3} cy={23.6} r={1.08} fill="#ffffff" stroke="none" />
        <circle cx={30.5} cy={24.5} r={3} fill="#2b2135" stroke="none" />
        <circle cx={31.3} cy={23.6} r={1.08} fill="#ffffff" stroke="none" />
        <path d="M14.5 19.5 Q17.5 17.8 20.5 19.5 M27.5 19.5 Q30.5 17.8 33.5 19.5" fill="none" stroke="#2b2135" strokeWidth="2" strokeLinecap="round" />
        <circle cx={24} cy={31} r={2.9} fill="none" stroke="#2b2135" strokeWidth="2.2" />
      </>)}
    {id === 'sleepy' && (<>
        <circle cx={13} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={35} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={13} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={35} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={24} cy={26} r={17} fill="none" stroke="#2b2135" strokeWidth="2.4" style={{fill: 'color-mix(in oklab, var(--m-body) 26%, #fff2de)'}} />
        <path d="M14.5 16.5 Q24 11.5 33.5 16.5" fill="none" stroke="#2b2135" strokeWidth="1.5" strokeDasharray="2.4 2.4" opacity="0.35" strokeLinecap="round" />
        <ellipse cx={13.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.5" />
        <ellipse cx={34.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.5" />
        <path d="M14.8 23.8 Q17.5 26.6 20.2 23.8 M27.8 23.8 Q30.5 26.6 33.2 23.8" fill="none" stroke="#2b2135" strokeWidth="2.3" strokeLinecap="round" />
        <circle cx={24} cy={30.5} r={1.9} fill="none" stroke="#2b2135" strokeWidth="2" />
        <path d="M39.5 6.5a5.4 5.4 0 1 0 2.4 8.1A6.2 6.2 0 0 1 39.5 6.5z" fill="#b3a3f5" stroke="#2b2135" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M8.0 6.8 L8.6 8.1 L10.1 8.3 L9.0 9.3 L9.3 10.8 L8.0 10.1 L6.7 10.8 L7.0 9.3 L5.9 8.3 L7.4 8.1 Z" fill="#ffd23e" stroke="none" strokeLinejoin="round" />
      </>)}
    {id === 'angry' && (<>
        <circle cx={13} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={35} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={13} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={35} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={24} cy={26} r={17} fill="none" stroke="#2b2135" strokeWidth="2.4" style={{fill: 'color-mix(in oklab, var(--m-body) 26%, #fff2de)'}} />
        <path d="M14.5 16.5 Q24 11.5 33.5 16.5" fill="none" stroke="#2b2135" strokeWidth="1.5" strokeDasharray="2.4 2.4" opacity="0.35" strokeLinecap="round" />
        <ellipse cx={13.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.85" />
        <ellipse cx={34.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.85" />
        <circle cx={17.5} cy={25} r={2.2} fill="#2b2135" stroke="none" />
        <circle cx={18.3} cy={24.1} r={0.792} fill="#ffffff" stroke="none" />
        <circle cx={30.5} cy={25} r={2.2} fill="#2b2135" stroke="none" />
        <circle cx={31.3} cy={24.1} r={0.792} fill="#ffffff" stroke="none" />
        <path d="M14 19.5 L20.5 22.2 M34 19.5 L27.5 22.2" fill="none" stroke="#2b2135" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M20.3 32.2 Q24 29.6 27.7 32.2" fill="none" stroke="#2b2135" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M11 26.5l2.4 1.4M37 26.5l-2.4 1.4" fill="none" stroke="#ff8fa3" strokeWidth="1.8" opacity="0.8" strokeLinecap="round" />
      </>)}
    {id === 'sad' && (<>
        <circle cx={13} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={35} cy={13.5} r={6.5} fill="none" stroke="#2b2135" strokeWidth="2.2" style={{fill: 'var(--m-body)'}} />
        <circle cx={13} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={35} cy={13.5} r={3} fill="#ffb8cb" stroke="none" opacity="0.85" />
        <circle cx={24} cy={26} r={17} fill="none" stroke="#2b2135" strokeWidth="2.4" style={{fill: 'color-mix(in oklab, var(--m-body) 26%, #fff2de)'}} />
        <path d="M14.5 16.5 Q24 11.5 33.5 16.5" fill="none" stroke="#2b2135" strokeWidth="1.5" strokeDasharray="2.4 2.4" opacity="0.35" strokeLinecap="round" />
        <ellipse cx={13.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.9" />
        <ellipse cx={34.5} cy={29} rx={3.6} ry={2.3} fill="#ff9fb2" stroke="none" opacity="0.9" />
        <circle cx={17.5} cy={25.5} r={2.2} fill="#2b2135" stroke="none" />
        <circle cx={18.3} cy={24.6} r={0.792} fill="#ffffff" stroke="none" />
        <circle cx={30.5} cy={25.5} r={2.2} fill="#2b2135" stroke="none" />
        <circle cx={31.3} cy={24.6} r={0.792} fill="#ffffff" stroke="none" />
        <path d="M14.2 21.5 L20.3 19 M33.8 21.5 L27.7 19" fill="none" stroke="#2b2135" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M20.5 32.4 Q24 30.2 27.5 32.4" fill="none" stroke="#2b2135" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M36.5 26.5c1.8 2.4 2.6 3.8 2.6 5a2.6 2.6 0 1 1-5.2 0c0-1.2.8-2.6 2.6-5z" fill="#8bd3ff" stroke="#3a7ca8" strokeWidth="1.4" strokeLinejoin="round" />
      </>)}
  </svg>
  );
}
