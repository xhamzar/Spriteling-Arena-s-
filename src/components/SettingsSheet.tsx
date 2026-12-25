import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { CharacterCustomization } from '../game/data/customization';
import {
  GAME_VERSION_MARKER,
  type BattleSpeed,
  type CameraShakeMode,
  type GameSettings,
  type GraphicsQuality,
} from '../game/settings';
import { UiIcon, uiPalette, type UiIconName } from './Icons';
import { useDialogFocus } from './useDialogFocus';

interface SettingsSheetProps {
  settings: GameSettings;
  selectedCharacterId: string;
  customization: CharacterCustomization;
  hasSavedRun: boolean;
  onChange: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
  onResetRecords: () => boolean;
  onDeleteSave: () => boolean;
}

type SheetView = 'settings' | 'help';
type ConfirmAction = 'records' | 'save' | null;

function SettingLabel({ icon, children }: { icon: UiIconName; children: ReactNode }) {
  return (
    <span className="settings-label">
      <UiIcon name={icon} className="settings-label-icon" />
      <span>{children}</span>
    </span>
  );
}

function VolumeSlider({
  label,
  value,
  onChange,
  testId,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  testId: string;
}) {
  const percent = Math.round(value * 100);
  return (
    <>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        data-testid={testId}
        aria-label={label}
        aria-valuetext={`${percent}%`}
        className="settings-slider"
        style={{ '--settings-fill': `${percent}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.currentTarget.value) / 100)}
      />
      <span className="settings-percent" aria-hidden="true">
        {percent}%
      </span>
    </>
  );
}

function Switch({
  checked,
  label,
  onChange,
  testId,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      className="settings-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="settings-switch-track" aria-hidden="true">
        <span className="settings-switch-text">{checked ? 'ON' : 'OFF'}</span>
        <span className="settings-switch-knob" />
      </span>
    </button>
  );
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  testId: string;
}) {
  return (
    <div className="settings-segmented" role="group" aria-label={label} data-testid={testId}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          aria-pressed={value === option.value}
          data-value={String(option.value)}
          className="settings-segment"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const HELP_STEPS: Array<{ icon: UiIconName; title: string; text: string }> = [
  { icon: 'shirt', title: 'Pilih plush', text: 'Customize & Play, lalu atur tampilanmu.' },
  { icon: 'swords', title: 'Bertahan', text: 'Plush menyerang otomatis di tiap wave.' },
  { icon: 'sparkles', title: 'Upgrade', text: 'Naik level dan pilih upgrade terkuat.' },
  { icon: 'shop', title: 'Shop', text: 'Pakai gold untuk gear dan sinergi.' },
  { icon: 'crown', title: 'Boss', text: 'Boss datang tiap 10 wave. Siapkan skill!' },
];

export function SettingsSheet({
  settings,
  selectedCharacterId,
  customization,
  hasSavedRun,
  onChange,
  onClose,
  onResetRecords,
  onDeleteSave,
}: SettingsSheetProps) {
  const [view, setView] = useState<SheetView>('settings');
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const [status, setStatus] = useState('');
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ pointerId: number; y: number } | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (confirm) {
        setConfirm(null);
      } else if (view === 'help') {
        setView('settings');
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [confirm, onClose, view]);

  const beginDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, input')) return;
    dragStartRef.current = { pointerId: event.pointerId, y: event.clientY };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    setDragY(Math.max(0, event.clientY - start.y));
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const distance = Math.max(0, event.clientY - start.y);
    dragStartRef.current = null;
    setDragging(false);
    setDragY(0);
    if (distance > 72) onClose();
  };

  const runConfirmedAction = () => {
    if (confirm === 'records') {
      setStatus(onResetRecords() ? 'Records sudah direset.' : 'Records gagal direset.');
    } else if (confirm === 'save') {
      setStatus(onDeleteSave() ? 'Save Continue sudah dihapus.' : 'Save gagal dihapus.');
    }
    setConfirm(null);
  };

  return (
    <div
      className="settings-overlay ui-scope"
      style={uiPalette(selectedCharacterId, customization)}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={view === 'settings' ? 'Pengaturan' : 'Cara main'}
        data-testid="settings-sheet"
        data-view={view}
        className={`settings-sheet ${dragging ? 'is-dragging' : ''}`}
        style={{ transform: `translateY(${dragY}px)` }}
      >
        <div
          className="settings-drag-zone"
          data-testid="settings-drag-handle"
          aria-hidden="true"
          onPointerDown={beginDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="settings-handle" />
        </div>

        <header
          className="settings-header"
          onPointerDown={beginDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <h2 className="settings-title">
            <UiIcon name={view === 'settings' ? 'gear' : 'help'} className="settings-title-icon" />
            {view === 'settings' ? 'Pengaturan' : 'Cara Main'}
          </h2>
          <button
            type="button"
            className="settings-help-button"
            data-testid="settings-view-toggle"
            onClick={() => {
              setConfirm(null);
              setView(view === 'settings' ? 'help' : 'settings');
            }}
          >
            <UiIcon name={view === 'settings' ? 'help' : 'gear'} className="w-5 h-5" />
            <span>{view === 'settings' ? 'Cara main' : 'Pengaturan'}</span>
          </button>
          <button
            type="button"
            className="settings-close"
            data-testid="settings-close"
            aria-label="Tutup pengaturan"
            onClick={onClose}
          >
            <UiIcon name="close" className="w-5 h-5" />
          </button>
        </header>

        {view === 'help' ? (
          <>
            <ol className="settings-help-list">
              {HELP_STEPS.map((step, index) => (
                <li key={step.title} className="settings-help-step">
                  <span className="settings-help-icon">
                    <UiIcon name={step.icon} className="w-6 h-6" />
                  </span>
                  <span className="settings-help-copy">
                    <strong>
                      {index + 1}. {step.title}
                    </strong>
                    <span>{step.text}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="settings-about">
              Spriteling Arena {GAME_VERSION_MARKER} · Plush auto-battler
            </p>
          </>
        ) : (
          <>
            <div className="settings-rows">
              <div className="settings-row">
                <SettingLabel icon="music">Musik</SettingLabel>
                <VolumeSlider
                  label="Volume musik"
                  value={settings.musicVolume}
                  testId="settings-music-volume"
                  onChange={(musicVolume) => onChange({ musicVolume })}
                />
                <button
                  type="button"
                  className="settings-mute"
                  data-testid="settings-mute"
                  aria-pressed={settings.muted}
                  aria-label={settings.muted ? 'Nyalakan semua suara' : 'Mute semua suara'}
                  title={settings.muted ? 'Nyalakan suara' : 'Mute semua suara'}
                  onClick={() => onChange({ muted: !settings.muted })}
                >
                  {settings.muted ? (
                    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 10v4h3.5L13 19V5L7.5 10z" fill="currentColor" stroke="none" />
                      <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" />
                    </svg>
                  ) : (
                    <UiIcon name="volume" className="w-5 h-5" />
                  )}
                </button>
              </div>

              <div className="settings-row">
                <SettingLabel icon="volume">Efek</SettingLabel>
                <VolumeSlider
                  label="Volume efek suara"
                  value={settings.sfxVolume}
                  testId="settings-sfx-volume"
                  onChange={(sfxVolume) => onChange({ sfxVolume })}
                />
                <Switch
                  checked={settings.sfxEnabled}
                  label="Efek suara"
                  testId="settings-sfx-toggle"
                  onChange={(sfxEnabled) => onChange({ sfxEnabled })}
                />
              </div>

              <div className="settings-row settings-row-pair">
                <div className="settings-group">
                  <SettingLabel icon="sparkles">Grafis</SettingLabel>
                  <Segmented<GraphicsQuality>
                    label="Kualitas grafis"
                    value={settings.graphicsQuality}
                    testId="settings-graphics"
                    options={[
                      { value: 'low', label: 'Rendah' },
                      { value: 'medium', label: 'Sedang' },
                      { value: 'high', label: 'Tinggi' },
                    ]}
                    onChange={(graphicsQuality) => onChange({ graphicsQuality })}
                  />
                </div>
                <div className="settings-group">
                  <SettingLabel icon="shake">Guncang</SettingLabel>
                  <Segmented<CameraShakeMode>
                    label="Guncang kamera"
                    value={settings.cameraShake}
                    testId="settings-shake"
                    options={[
                      { value: 'full', label: 'Penuh' },
                      { value: 'reduced', label: 'Kurang' },
                      { value: 'off', label: 'Mati' },
                    ]}
                    onChange={(cameraShake) => onChange({ cameraShake })}
                  />
                </div>
              </div>

              <div className="settings-row settings-row-triple">
                <div className="settings-group">
                  <SettingLabel icon="gauge">Kecepatan</SettingLabel>
                  <Segmented<BattleSpeed>
                    label="Kecepatan battle"
                    value={settings.battleSpeed}
                    testId="settings-speed"
                    options={[
                      { value: 1, label: '1×' },
                      { value: 2, label: '2×' },
                    ]}
                    onChange={(battleSpeed) => onChange({ battleSpeed })}
                  />
                </div>
                <div className="settings-group settings-group-center">
                  <SettingLabel icon="vibrate">Getar</SettingLabel>
                  <Switch
                    checked={settings.vibration}
                    label="Getar"
                    testId="settings-vibration"
                    onChange={(vibration) => onChange({ vibration })}
                  />
                </div>
                <div className="settings-group settings-group-center">
                  <SettingLabel icon="swords">Angka</SettingLabel>
                  <Switch
                    checked={settings.damageNumbers}
                    label="Angka damage"
                    testId="settings-damage-numbers"
                    onChange={(damageNumbers) => onChange({ damageNumbers })}
                  />
                </div>
              </div>
            </div>

            {confirm ? (
              <div className="settings-confirm" role="alert" data-testid="settings-confirm">
                <p>
                  {confirm === 'records'
                    ? 'Reset records? Best wave/score hilang. Save + customization aman.'
                    : 'Hapus save Continue? Records + customization tetap aman.'}
                </p>
                <div className="settings-confirm-actions">
                  <button
                    type="button"
                    className="settings-cancel"
                    data-testid="settings-confirm-cancel"
                    onClick={() => setConfirm(null)}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    className="settings-confirm-yes"
                    data-testid="settings-confirm-yes"
                    onClick={runConfirmedAction}
                  >
                    {confirm === 'records' ? 'Ya, reset' : 'Ya, hapus'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="settings-danger">
                  <button
                    type="button"
                    className="settings-danger-button"
                    data-testid="settings-reset-records"
                    onClick={() => {
                      setStatus('');
                      setConfirm('records');
                    }}
                  >
                    <UiIcon name="trash" className="w-4 h-4" />
                    Reset records
                  </button>
                  <button
                    type="button"
                    className="settings-danger-button"
                    data-testid="settings-delete-save"
                    disabled={!hasSavedRun}
                    title={hasSavedRun ? 'Hapus save Continue' : 'Belum ada save Continue'}
                    onClick={() => {
                      setStatus('');
                      setConfirm('save');
                    }}
                  >
                    <UiIcon name="save" className="w-4 h-4" />
                    Hapus save
                  </button>
                </div>
                <p className="settings-about" aria-live="polite">
                  {status || `Spriteling Arena ${GAME_VERSION_MARKER} · Plush auto-battler`}
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
