import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { getCharacterById } from '../game/data/characters';
import type { CharacterCustomization } from '../game/data/customization';
import type { PersistentRecords } from '../game/types';
import { PlushPortraitSvg } from './PlushPortraitSvg';
import { GameIcon } from './ItemIcons';
import { UiIcon } from './Icons';
import { GAME_VERSION_MARKER } from '../game/settings';

interface MainMenuProps {
  bestWave: number;
  hasSavedRun?: boolean;
  savedWave?: number;
  onPlay: () => void;
  onQuickStart: () => void;
  onContinueRun?: () => void;
  selectedCharacterId: string;
  customization?: CharacterCustomization;
  records?: PersistentRecords;
  muted?: boolean;
  onToggleMute?: () => void;
  onOpenSettings?: () => void;
  playerHp?: number;
  playerMaxHp?: number;
}

/**
 * Main menu (v30): clay-cookie style. A stitched biscuit title plaque,
 * round notebook/gear buttons, the player's real 3D plush standing on the
 * pastel octagon arena behind this layer, a big pink Quick Battle cookie,
 * cream Customize + green Records cookies, and a stats ribbon with real
 * saved records only. Styles live in index.css under `.menu-*`.
 */
export function MainMenu({
  bestWave,
  hasSavedRun = false,
  savedWave = 1,
  onPlay,
  onQuickStart,
  onContinueRun,
  selectedCharacterId,
  customization,
  records,
  muted = false,
  onToggleMute,
  onOpenSettings,
  playerHp,
  playerMaxHp,
}: MainMenuProps) {
  const [recordsOpen, setRecordsOpen] = useState(false);
  const recordsCloseRef = useRef<HTMLButtonElement>(null);
  const profile = getCharacterById(selectedCharacterId);
  const look = customization ?? profile.defaultCustomization;
  const maxHp = Math.max(1, Math.round(playerMaxHp ?? profile.maxHp));
  const hp = Math.max(0, Math.min(maxHp, Math.round(playerHp ?? maxHp)));
  const hpPct = Math.round((hp / maxHp) * 100);
  const survival = records?.bestSurvivalSeconds ?? 0;
  const survivalLabel = `${Math.floor(survival / 60)}:${String(Math.floor(survival % 60)).padStart(2, '0')}`;

  useEffect(() => {
    if (!recordsOpen) return;
    recordsCloseRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRecordsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [recordsOpen]);

  const icon = (children: ReactNode) => (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
  const starIcon = icon(
    <path
      d="M12 3.5l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.2l-5.1 2.7L8 13.3 3.8 9.4l5.7-.7z"
      fill="currentColor"
      stroke="none"
    />,
  );
  const waveIcon = icon(
    <>
      <path d="M3 9c2.5-2.4 5-2.4 7.5 0s5 2.4 7.5 0 3-1.8 3-1.8" />
      <path d="M3 15c2.5-2.4 5-2.4 7.5 0s5 2.4 7.5 0 3-1.8 3-1.8" />
    </>,
  );
  const swordsIcon = icon(
    <>
      <path d="M5 4l11 11" />
      <path d="M19 4L8 15" />
      <path d="M4 20l2.5-2.5M20 20l-2.5-2.5" />
      <circle cx={5.5} cy={18.5} r={1.6} />
      <circle cx={18.5} cy={18.5} r={1.6} />
    </>,
  );
  const crownIcon = icon(<path d="M4 17.5L3 8l5.5 4L12 5.5 15.5 12 21 8l-1 9.5zM5 20.5h14" />);
  const trophyIcon = icon(
    <>
      <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
      <path d="M7 5H4.5a2.5 2.5 0 0 0 2.6 4M17 5h2.5a2.5 2.5 0 0 1-2.6 4" />
      <path d="M12 14v3M8.5 20.5h7M10 17h4l.6 3.5H9.4z" />
    </>,
  );
  const notebookIcon = icon(
    <>
      <path d="M6 3.5h12.5v17H6z" fill="currentColor" stroke="none" opacity="0.92" />
      <path d="M9 8h6M9 11.5h6" stroke="#fff6df" />
      <path d="M4.5 7h3M4.5 12h3M4.5 17h3" />
    </>,
  );
  const paletteIcon = icon(
    <>
      <path d="M12 4a8 8 0 1 0 0 16c1.2 0 1.6-.9 1.6-1.8 0-.8.7-1.4 1.6-1.4H17a4.5 4.5 0 0 0 4.5-4.5C21.5 7.4 17.2 4 12 4z" />
      <circle cx={7.5} cy={10} r={1.3} fill="#f2604c" stroke="none" />
      <circle cx={11} cy={7.2} r={1.3} fill="#f6b33c" stroke="none" />
      <circle cx={15.5} cy={8.6} r={1.3} fill="#57b96a" stroke="none" />
      <circle cx={7.8} cy={14.4} r={1.3} fill="#38a8c8" stroke="none" />
    </>,
  );
  const continueIcon = icon(
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20.5 3.5v4h-4" />
    </>,
  );
  const soundIcon = icon(
    <>
      <path d="M4 10v4h3.5L13 19V5L7.5 10z" fill="currentColor" stroke="none" />
      {muted ? (
        <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" />
      ) : (
        <>
          <path d="M16 9a4.5 4.5 0 0 1 0 6" />
          <path d="M18.5 6.5a8 8 0 0 1 0 11" />
        </>
      )}
    </>,
  );

  const palette = {
    '--m-accent': profile.elementColorHex,
    '--m-body': look.bodyColor,
    '--m-costume': look.costumeColor,
  } as CSSProperties;

  const recordRows: Array<{ icon: ReactNode; label: string; value: ReactNode }> = [
    { icon: waveIcon, label: 'Best Wave', value: bestWave },
    { icon: trophyIcon, label: 'Best Score', value: records?.bestScore ?? 0 },
    { icon: swordsIcon, label: 'Runs', value: records?.totalRuns ?? 0 },
    { icon: crownIcon, label: 'Bosses Defeated', value: records?.totalBossesDefeated ?? 0 },
    {
      icon: <GameIcon id="gold_coin" className="menu-coin-img" fallback={starIcon} />,
      label: 'Coins Earned',
      value: records?.totalGoldEarned ?? 0,
    },
    { icon: starIcon, label: 'Enemies Defeated', value: records?.totalEnemiesDefeated ?? 0 },
    { icon: continueIcon, label: 'Best Survival', value: survivalLabel },
  ];

  return (
    <div className="menu-root" style={palette}>
      <div className="menu-backdrop" aria-hidden="true" />
      <div className="menu-col">
        <div className="menu-top">
          <div className="menu-plaque">
            <h1 className="menu-plaque-title">
              Spriteling
              <span>Arena</span>
            </h1>
            <p className="menu-plaque-sub">Plush arena adventure</p>
          </div>
          <div className="menu-top-actions">
            <button
              type="button"
              className="menu-roundbtn menu-roundbtn-notebook"
              data-testid="menu-records-button"
              onClick={() => setRecordsOpen(true)}
              aria-label="Buka catatan rekor"
              title="Records"
            >
              {notebookIcon}
            </button>
            <button
              type="button"
              className="menu-roundbtn menu-roundbtn-gear"
              data-testid="menu-settings-button"
              onClick={onOpenSettings}
              aria-label="Buka pengaturan"
              title="Pengaturan"
            >
              <UiIcon name="gear" />
            </button>
            <button
              type="button"
              className="menu-roundbtn menu-roundbtn-mute"
              data-testid="menu-mute-button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              aria-pressed={muted}
            >
              {soundIcon}
            </button>
          </div>
        </div>

        <div className="menu-charpill">
          <div className="menu-avatar">
            <GameIcon id={`char_${profile.id}`} className="w-full h-full rounded-full"
              fallback={<PlushPortraitSvg
                spritelingId={profile.id}
                bodyColor={look.bodyColor}
                faceColor={look.faceColor}
                costumeColor={look.costumeColor}
                eyeColor={look.eyeColor}
                costume={look.costume}
                expression={look.expression}
              />} />
          </div>
          <div className="menu-who">
            <div className="menu-name">
              {profile.name}
              <span className="menu-stars" aria-label={`${profile.stars} stars`}>
                {Array.from({ length: profile.stars }, (_, i) => (
                  <span key={i}>{starIcon}</span>
                ))}
              </span>
            </div>
            <div className="menu-title">{profile.element} Spirit</div>
          </div>
          <div className="menu-hp">
            <div className="menu-hp-label">
              <span className="menu-hp-value">
                <UiIcon name="heart" className="menu-hp-icon" />
                {hp}/{maxHp}
              </span>
              <span className="atk">
                <UiIcon name="sword" className="menu-hp-icon" />
                {profile.attackDamage}
              </span>
            </div>
            <div className="menu-hp-track" role="img" aria-label={`Health ${hp} of ${maxHp}`}>
              <div className="menu-hp-fill" style={{ width: `${hpPct}%` }} />
            </div>
          </div>
        </div>

        <div className="menu-stage" aria-hidden="true" />

        <div className="menu-actions">
          {hasSavedRun && onContinueRun ? (
            <button type="button" onClick={onContinueRun} className="menu-btn menu-btn-continue">
              {continueIcon}
              <span className="menu-btn-label">Continue Wave {savedWave}</span>
            </button>
          ) : null}
          <button type="button" onClick={onQuickStart} className="menu-btn menu-btn-primary">
            {swordsIcon}
            <span className="menu-btn-label">Quick Battle</span>
          </button>
          <div className="menu-actions-secondary">
            <button type="button" data-start="true" onClick={onPlay} className="menu-btn menu-btn-customize">
              {paletteIcon}
              <span className="menu-btn-label">Customize</span>
            </button>
            <button
              type="button"
              onClick={() => setRecordsOpen(true)}
              className="menu-btn menu-btn-records"
              aria-haspopup="dialog"
            >
              {trophyIcon}
              <span className="menu-btn-label">Records</span>
            </button>
          </div>
        </div>

        <section className="menu-ribbon" aria-label="Your records">
          <div className="menu-ribbon-cell">
            <span className="menu-ribbon-ic wave">{waveIcon}</span>
            <span className="menu-ribbon-copy">
              <small>Best Wave</small>
              <strong>{bestWave}</strong>
            </span>
          </div>
          <div className="menu-ribbon-cell">
            <span className="menu-ribbon-ic trophy">{trophyIcon}</span>
            <span className="menu-ribbon-copy">
              <small>Best Score</small>
              <strong>{records?.bestScore ?? 0}</strong>
            </span>
          </div>
          <div className="menu-ribbon-cell">
            <span className="menu-ribbon-ic crown">
              <GameIcon id="gold_coin" className="menu-coin-img" fallback={crownIcon} />
            </span>
            <span className="menu-ribbon-copy">
              <small>Coins</small>
              <strong>{records?.totalGoldEarned ?? 0}</strong>
            </span>
          </div>
        </section>

        <p className="menu-tagline">Endless Survival · Boss Every 10 Waves · {GAME_VERSION_MARKER}</p>
      </div>

      {recordsOpen && (
        <div className="menu-records-overlay" role="presentation" onClick={() => setRecordsOpen(false)}>
          <div
            className="menu-records-page"
            role="dialog"
            aria-modal="true"
            aria-label="Records"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="menu-records-head">
              <div>
                <small>Adventure notebook</small>
                <h2>Records</h2>
              </div>
              <button
                type="button"
                ref={recordsCloseRef}
                className="menu-records-close"
                onClick={() => setRecordsOpen(false)}
                aria-label="Tutup rekor"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <div className="menu-records-list">
              {recordRows.map((row) => (
                <div className="menu-records-row" key={row.label}>
                  <span className="menu-records-ic">{row.icon}</span>
                  <span className="menu-records-label">{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
              ))}
            </div>
            <button type="button" className="menu-btn menu-btn-records menu-records-done" onClick={() => setRecordsOpen(false)}>
              <span className="menu-btn-label">Done</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
