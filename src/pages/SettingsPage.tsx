import {Keyboard, Sparkles} from 'lucide-react';
import {CROSS_COLORS} from '../domain/cube';
import type {
  AppState,
  ColorMode,
  CrossColor,
  CubeStyle,
  DialogConfig,
  MaskingMode,
  OperatingMode,
  ThemeId,
  ToastState,
} from '../types';
import {PwaSettingsInstallCard} from '../components/PwaOverlays';
import {AppearanceSettingsCard} from '../components/settings/AppearanceSettingsCard';
import {BackupAboutSection} from '../components/settings/BackupAboutSection';
import {CubeModeCard} from '../components/settings/CubeModeCard';

export interface SettingsPageProps {
  state: AppState;
  onChangeTheme: (theme: ThemeId) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCubeStyle: (style: CubeStyle) => void;
  onToggleSound: (enabled: boolean) => void;
  onToggleHaptic: (enabled: boolean) => void;
  onChangeOperatingMode?: (mode: OperatingMode) => void;
  onImportBackup: (nextState: AppState) => void;
  onOpenShortcuts: () => void;
  onReopenOnboarding: () => void;
  onResetJourney: () => void;
  onConfirmDialog: (dialog: DialogConfig) => void;
  onToast: (text: string, tone?: ToastState['tone']) => void;
}

export function SettingsPage({
  state,
  onChangeTheme,
  onChangeColorMode,
  onChangeCrossColor,
  onChangeMasking,
  onChangeCubeStyle,
  onToggleSound,
  onToggleHaptic,
  onChangeOperatingMode,
  onImportBackup,
  onOpenShortcuts,
  onReopenOnboarding,
  onResetJourney,
  onConfirmDialog,
  onToast,
}: SettingsPageProps) {
  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight t-canvas-title">Settings</h1>
          <p className="text-xs t-canvas-muted">Preferences, appearance, and saved data</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="t-btn-secondary inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
            Shortcuts (?)
          </button>
          <button
            type="button"
            onClick={onReopenOnboarding}
            className="t-btn-secondary inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Welcome Setup
          </button>
        </div>
      </div>

      <PwaSettingsInstallCard />

      <CubeModeCard
        operatingMode={state.operatingMode || 'standard'}
        onChangeMode={mode => onChangeOperatingMode?.(mode)}
      />

      <AppearanceSettingsCard
        theme={state.theme}
        colorMode={state.colorMode}
        cubeStyle={state.cubeStyle === 'flat' ? 'flat' : 'realistic'}
        onChangeTheme={onChangeTheme}
        onChangeColorMode={onChangeColorMode}
        onChangeCubeStyle={onChangeCubeStyle}
      />

      <section className="t-card p-5 sm:p-6 space-y-5">
        <h2 className="text-sm font-semibold t-text">3D Cube Display</h2>

        <div className="space-y-2">
          <div className="text-sm font-medium t-text">F2L Piece Masking</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                ['f2l-focus', 'F2L Focus', 'Dims U-layer & other slots'],
                ['dim-ll', 'Dim U-Layer', 'Dims last layer only'],
                ['full', 'Full Colors', 'All 54 stickers bright'],
              ] as const
            ).map(([modeId, label, desc]) => {
              const active = state.maskingMode === modeId;
              return (
                <button
                  key={modeId}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeMasking(modeId)}
                  className={`p-3 min-h-[44px] text-left transition-colors cursor-pointer ${
                    active ? 't-btn-accent-soft' : 't-well-btn'
                  }`}
                  style={{borderRadius: 'var(--t-radius-well)'}}
                >
                  <div
                    className="text-xs font-semibold"
                    style={{color: active ? 'var(--t-accent-soft-text)' : 'var(--t-text)'}}
                  >
                    {label}
                  </div>
                  <div
                    className="text-[11px] mt-0.5"
                    style={{color: active ? 'var(--t-accent-soft-text)' : 'var(--t-text-muted)'}}
                  >
                    {desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t t-divider">
          <div className="text-sm font-medium t-text">Cross Color (Bottom Face)</div>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CROSS_COLORS) as CrossColor[]).map(cId => {
              const info = CROSS_COLORS[cId];
              const active = state.crossColor === cId;
              return (
                <button
                  key={cId}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeCrossColor(cId)}
                  className={`inline-flex items-center gap-2 px-3.5 min-h-[44px] text-xs font-medium transition-colors cursor-pointer ${
                    active ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-xs border border-black/20 shrink-0"
                    style={{backgroundColor: info.swatch}}
                    aria-hidden="true"
                  />
                  {info.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="t-card p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold t-text">Feedback</h2>

        <div className="space-y-1">
          <button
            type="button"
            role="switch"
            aria-checked={state.soundFeedback}
            onClick={() => onToggleSound(!state.soundFeedback)}
            className="sf-switch-row"
          >
            <div>
              <div className="text-sm font-medium t-text">Sound cues</div>
              <div className="text-xs t-muted">Subtle Web Audio chimes for milestones and feedback cues.</div>
            </div>
            <span className={`sf-switch-track ${state.soundFeedback ? 'is-on' : ''}`} aria-hidden="true">
              <span className="sf-switch-thumb" />
            </span>
          </button>

          <div className="border-t t-divider" />

          <button
            type="button"
            role="switch"
            aria-checked={state.hapticFeedback}
            onClick={() => onToggleHaptic(!state.hapticFeedback)}
            className="sf-switch-row"
          >
            <div>
              <div className="text-sm font-medium t-text">Haptic feedback</div>
              <div className="text-xs t-muted">Light vibration pulse on mobile devices.</div>
            </div>
            <span className={`sf-switch-track ${state.hapticFeedback ? 'is-on' : ''}`} aria-hidden="true">
              <span className="sf-switch-thumb" />
            </span>
          </button>
        </div>
      </section>

      <BackupAboutSection
        state={state}
        onImportBackup={onImportBackup}
        onConfirmDialog={onConfirmDialog}
        onToast={onToast}
      />

      <section className="t-card p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold t-text">Reset saved data</h2>
          <p className="text-xs t-muted leading-relaxed">
            Resets every single thing back to defaults — learned cases, favourites, notes, custom algorithms, theme, and the welcome setup screen.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetJourney}
          className="t-btn-danger-outline px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
        >
          Reset everything
        </button>
      </section>
    </div>
  );
}
