import {Link} from '../training/Training';
import {ArrowLeft, Check, Cloud, Keyboard, SlidersHorizontal, Sparkles, Volume2} from 'lucide-react';
import {CROSS_COLORS} from '../domain/cube';
import {DEFAULT_INTERNALS_COLOR, DEFAULT_MAGNET_COLOR, normalizeHexColor} from '../domain/cubeAppearance';
import {playFeedbackCue, supportsNativeVibration} from '../domain/sound';
import type {
  AppState,
  CrossColor,
  CubeStyle,
  DialogConfig,
  MaskingMode,
  OperatingMode,
  ToastState,
} from '../types';
import {PwaSettingsInstallCard} from '../components/PwaOverlays';
import {SlidingSegmentedBar} from '../components/SlidingSegmentedBar';
import {AppearanceSettingsCard} from '../components/settings/AppearanceSettingsCard';
import {BackupAboutSection} from '../components/settings/BackupAboutSection';
import {CubeModeCard} from '../components/settings/CubeModeCard';

export interface SettingsPageProps {
  state: AppState;
  previousPageLabel?: string;
  onBack?: () => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCubeStyle: (style: CubeStyle) => void;
  onChangeInternalsColor: (hex: string) => void;
  onChangeMagnetColor: (hex: string) => void;
  onResetCubeAppearance: () => void;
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

const MASKING_DESCRIPTIONS: Record<MaskingMode, string> = {
  'f2l-focus': 'Dims U-layer & other slots so the target pair pops.',
  'dim-ll': 'Dims the last layer stickers only.',
  full: 'All 54 stickers rendered at full brightness.',
};

export function SettingsPage({
  state,
  previousPageLabel = 'Home',
  onBack,
  onChangeCrossColor,
  onChangeMasking,
  onChangeCubeStyle,
  onChangeInternalsColor,
  onChangeMagnetColor,
  onResetCubeAppearance,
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
  const activeMasking: MaskingMode =
    state.maskingMode === 'dim-ll' || state.maskingMode === 'full' ? state.maskingMode : 'f2l-focus';
  const hasNativeVibrate = supportsNativeVibration();

  return (
    <div className="space-y-4 sm:space-y-5 max-w-3xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={`Return to ${previousPageLabel}`}
              title={`Return to ${previousPageLabel}`}
              className="t-btn-secondary inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-3 gap-1.5 text-xs font-semibold shrink-0 cursor-pointer"
              style={{borderRadius: '9999px'}}
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{previousPageLabel}</span>
            </button>
          )}
          <div className="space-y-0.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight t-canvas-title">Settings</h1>
            <p className="text-xs t-canvas-muted">Preferences, appearance, and saved data</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="t-btn-secondary inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-xs font-semibold cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
            Shortcuts (?)
          </button>
          <button
            type="button"
            onClick={onReopenOnboarding}
            className="t-btn-secondary inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Welcome Setup
          </button>
        </div>
      </div>

      <div className="flow-grid settings-links">
        <Link name="Goals & controls"><SlidersHorizontal size={16}/>Goals &amp; controls</Link>
        <Link name="Cloud backup"><Cloud size={16}/>Cloud backup</Link>
      </div>
      <PwaSettingsInstallCard />

      <CubeModeCard
        operatingMode={state.operatingMode || 'standard'}
        onChangeMode={mode => onChangeOperatingMode?.(mode)}
      />

      <AppearanceSettingsCard
        cubeStyle={state.cubeStyle === 'flat' ? 'flat' : 'realistic'}
        internalsColor={normalizeHexColor(state.cubeInternalsColor, DEFAULT_INTERNALS_COLOR)}
        magnetColor={normalizeHexColor(state.cubeMagnetColor, DEFAULT_MAGNET_COLOR)}
        onChangeCubeStyle={onChangeCubeStyle}
        onChangeInternalsColor={onChangeInternalsColor}
        onChangeMagnetColor={onChangeMagnetColor}
        onResetCubeAppearance={onResetCubeAppearance}
      />

      {/* Compact inline 3D Cube Display card */}
      <section className="t-card p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold t-text">3D Cube Display</h2>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-xs font-medium t-text">F2L Masking</span>
            <SlidingSegmentedBar<MaskingMode>
              role="radiogroup"
              ariaLabel="F2L piece masking"
              size="sm"
              accentThumb
              value={activeMasking}
              onChange={onChangeMasking}
              options={[
                {value: 'f2l-focus', label: 'Focus'},
                {value: 'dim-ll', label: 'Dim U'},
                {value: 'full', label: 'Full'},
              ]}
            />
          </div>
          <p className="text-[11px] t-muted leading-snug">
            {MASKING_DESCRIPTIONS[activeMasking]}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t t-divider">
          <span className="text-xs font-medium t-text">Cross Color</span>
          <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Bottom cross color">
            {(Object.keys(CROSS_COLORS) as CrossColor[]).map(cId => {
              const info = CROSS_COLORS[cId];
              const active = state.crossColor === cId;
              const isLightSwatch = cId === 'white' || cId === 'yellow';
              return (
                <button
                  key={cId}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${info.label} cross`}
                  title={info.label}
                  onClick={() => onChangeCrossColor(cId)}
                  className={`w-9 h-9 rounded-lg inline-flex items-center justify-center cursor-pointer transition-transform ${
                    active ? 'ring-2 ring-offset-1 ring-offset-transparent scale-105' : 'hover:scale-105 opacity-85 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: info.swatch,
                    border: active ? '2px solid var(--t-accent)' : '1px solid rgba(0, 0, 0, 0.28)',
                    boxShadow: active ? '0 0 0 2px color-mix(in srgb, var(--t-accent) 45%, transparent)' : undefined,
                  }}
                >
                  {active && (
                    <Check
                      className={`w-4 h-4 stroke-[3] ${isLightSwatch ? 'text-slate-900' : 'text-white'}`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Feedback card with confirming toggle cues & Test cue button */}
      <section className="t-card p-4 sm:p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold t-text">Feedback</h2>
          <button
            type="button"
            onClick={() => {
              playFeedbackCue('toggle', {
                sound: state.soundFeedback,
                haptic: state.hapticFeedback,
              });
              onToast(
                state.soundFeedback || state.hapticFeedback
                  ? 'Played feedback cue'
                  : 'Turn on Sound or Haptics to test',
                'neutral',
              );
            }}
            className="t-well-btn inline-flex items-center gap-1.5 px-3 min-h-[34px] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            style={{borderRadius: '9999px'}}
          >
            <Volume2 className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />
            <span>Test cue</span>
          </button>
        </div>

        <div className="space-y-0.5">
          <button
            type="button"
            role="switch"
            aria-checked={state.soundFeedback}
            onClick={() => {
              const next = !state.soundFeedback;
              onToggleSound(next);
              if (next) {
                playFeedbackCue('toggle', {sound: true, haptic: state.hapticFeedback});
              }
            }}
            className="sf-switch-row"
          >
            <div>
              <div className="text-sm font-medium t-text">Sound cues</div>
              <div className="text-xs t-muted">Chimes for grading, new bests, milestones, and toggles.</div>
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
            onClick={() => {
              const next = !state.hapticFeedback;
              onToggleHaptic(next);
              if (next) {
                playFeedbackCue('toggle', {sound: state.soundFeedback, haptic: true});
              }
            }}
            className="sf-switch-row"
          >
            <div>
              <div className="text-sm font-medium t-text">Haptic feedback</div>
              <div className="text-xs t-muted">
                {hasNativeVibrate
                  ? 'Tactile pulse on wheels, grading, and toggles.'
                  : 'Best-effort Taptic pulse (some browsers limit web vibration).'}
              </div>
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

      <section className="t-card p-4 sm:p-5 space-y-3">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold t-text">Reset saved data</h2>
          <p className="text-xs t-muted leading-relaxed">
            Resets learned cases, favourites, notes, custom algorithms, theme, and welcome setup back to defaults.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetJourney}
          className="t-btn-danger-outline px-4 min-h-[42px] text-xs font-semibold cursor-pointer"
        >
          Reset everything
        </button>
      </section>
    </div>
  );
}
