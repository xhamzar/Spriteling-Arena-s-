import type { CSSProperties, ReactNode } from 'react';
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
 * Main menu (v26): one navy design system shared with every other screen.
 * The selected plush only supplies the active accent; panels stay navy,
 * Quick Battle is the single yellow primary, and only real game data is
 * shown — records, saved wave, HP/ATK — no invented currency.
 * Styles live in index.css under `.menu-*`.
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
  const profile = getCharacterById(selectedCharacterId);
  const look = customization ?? profile.defaultCustomization;
  const maxHp = Math.max(1, Math.round(playerMaxHp ?? profile.maxHp));
  const hp = Math.max(0, Math.min(maxHp, Math.round(playerHp ?? maxHp)));
  const hpPct = Math.round((hp / maxHp) * 100);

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
  const playIcon = icon(<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />);
  const shirtIcon = icon(<path d="M9 4L4.5 7 6.5 11 8.5 10v9.5h7V10l2 1 2-4L15 4a3 3 0 0 1-6 0z" />);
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

  return (
    <div className="menu-root" style={palette}>
      <div
        className="menu-backdrop"
        aria-hidden="true"
        style={{ backgroundImage: 'url(assets/menu-backdrop.webp)' }}
      />
      <div className="menu-col">
        <header className="menu-panel menu-header">
          <div className="menu-avatar">
            <GameIcon id={`char_${profile.id}`} className="w-full h-full rounded-[0.8rem]"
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
            <div className="menu-name">{profile.name}</div>
            <div className="menu-title">
              <span>{profile.element} Spirit</span>
              <span className="menu-stars" aria-label={`${profile.stars} stars`}>
                {Array.from({ length: profile.stars }, (_, i) => (
                  <span key={i}>{starIcon}</span>
                ))}
              </span>
            </div>
          </div>
          <div className="menu-header-actions">
            <button
              type="button"
              className="menu-iconbtn"
              data-testid="menu-mute-button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              aria-pressed={muted}
            >
              {soundIcon}
            </button>
            <button
              type="button"
              className="menu-iconbtn"
              data-testid="menu-settings-button"
              onClick={onOpenSettings}
              aria-label="Buka pengaturan"
              title="Pengaturan"
            >
              <UiIcon name="gear" />
            </button>
          </div>
        </header>

        <div className="menu-resources">
          <div className="menu-resource">
            <small>Best Wave</small>
            <strong>
              <span className="menu-ric">{waveIcon}</span>
              {bestWave}
            </strong>
          </div>
          <div className="menu-resource">
            <small>Best Score</small>
            <strong>
              <span className="menu-ric">{starIcon}</span>
              {records?.bestScore ?? 0}
            </strong>
          </div>
        </div>

        <div className="menu-logo">
          <img src="assets/menu-emblem.webp" alt="" aria-hidden="true" />
          <div className="menu-logo-text" role="img" aria-label="Spriteling Arena">
            <span className="l1">SPRITELING</span>
            <span className="l2">ARENA</span>
          </div>
        </div>

        <div className="menu-stage">
          <div className="menu-frame" aria-hidden="true" />
          <div className="menu-hp">
            <div className="menu-hp-label">
              <span className="menu-hp-value">
                <UiIcon name="heart" className="menu-hp-icon" />
                HP {hp}/{maxHp}
              </span>
              <span className="atk">
                <UiIcon name="sword" className="menu-hp-icon" />
                ATK {profile.attackDamage}
              </span>
            </div>
            <div
              className="menu-hp-track"
              role="img"
              aria-label={`Health ${hp} of ${maxHp}`}
            >
              <div className="menu-hp-fill" style={{ width: `${hpPct}%` }} />
            </div>
          </div>
        </div>

        <div className="menu-actions">
          <button type="button" onClick={onQuickStart} className="menu-btn menu-btn-primary">
            {playIcon}
            <span className="menu-btn-copy">
              <span className="menu-btn-label">Quick Battle</span>
              <span className="menu-btn-sub">Jump into Wave 1</span>
            </span>
          </button>
          <div
            className={
              hasSavedRun && onContinueRun
                ? 'menu-actions-secondary menu-actions-secondary-2'
                : 'menu-actions-secondary'
            }
          >
            <button type="button" data-start="true" onClick={onPlay} className="menu-btn menu-btn-green">
              {shirtIcon}
              <span className="menu-btn-copy">
                <span className="menu-btn-label">Customize &amp; Play</span>
                <span className="menu-btn-sub">Pick your plush</span>
              </span>
            </button>
            {hasSavedRun && onContinueRun ? (
              <button type="button" onClick={onContinueRun} className="menu-btn menu-btn-dark">
                {continueIcon}
                <span className="menu-btn-copy">
                  <span className="menu-btn-label">Continue Wave {savedWave}</span>
                  <span className="menu-btn-sub">Saved run</span>
                </span>
              </button>
            ) : null}
          </div>
        </div>

        <section className="menu-panel menu-records" aria-label="Your records">
          <div className="menu-records-head">
            <span>Records</span>
            <span>8 Plush Spritelings</span>
          </div>
          <div className="menu-records-grid">
            <div className="menu-stat">
              <span className="menu-stat-top">{waveIcon}<strong>{bestWave}</strong></span>
              <small>Best Wave</small>
            </div>
            <div className="menu-stat">
              <span className="menu-stat-top">{starIcon}<strong>{records?.bestScore ?? 0}</strong></span>
              <small>Best Score</small>
            </div>
            <div className="menu-stat">
              <span className="menu-stat-top">{swordsIcon}<strong>{records?.totalRuns ?? 0}</strong></span>
              <small>Runs</small>
            </div>
            <div className="menu-stat">
              <span className="menu-stat-top">{crownIcon}<strong>{records?.totalBossesDefeated ?? 0}</strong></span>
              <small>Bosses</small>
            </div>
          </div>
        </section>

        <p className="menu-tagline">Endless Survival · Boss Every 10 Waves · {GAME_VERSION_MARKER}</p>
      </div>
    </div>
  );
}
