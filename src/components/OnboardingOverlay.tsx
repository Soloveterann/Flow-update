import {useEffect, useState} from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  CircleDashed,
  Clock,
  Compass,
  Flame,
  HelpCircle,
  Layers,
  Minus,
  Moon,
  Palette,
  Plus,
  Sparkles,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import {THEMES} from '../data/themes';
import {clampDailyGoal} from '../domain/activity';
import {CROSS_COLORS} from '../domain/cube';
import type {ColorMode, CrossColor, ThemeId} from '../types';
import {BrandLogo} from './BrandLogo';

export interface OnboardingOverlayProps {
  open: boolean;
  crossColor: CrossColor;
  theme: ThemeId;
  colorMode: ColorMode;
  dailyGoal: number;
  onChangeCrossColor: (color: CrossColor) => void;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectColorMode: (mode: ColorMode) => void;
  onSaveDailyGoal: (goal: number) => void;
  onSkip: () => void;
  onFinish: () => void;
}

const TOTAL_STEPS = 4;
const GOAL_PRESETS = [10, 20, 30, 50] as const;

function SlotDiagramSvg() {
  return (
    <svg
      viewBox="0 0 220 120"
      className="w-full max-w-[216px] h-auto mx-auto"
      role="img"
      aria-label="Top-down diagram of the cross center surrounded by four F2L slots: Front Left, Front Right, Back Left, and Back Right"
    >
      <rect x="44" y="8" width="132" height="98" rx="14" fill="var(--t-surface-solid)" stroke="var(--t-border)" strokeWidth="1.5" />
      {/* Back Left */}
      <rect x="54" y="18" width="38" height="32" rx="6" fill="var(--t-well)" stroke="var(--t-border-subtle)" strokeWidth="1.5" />
      <text x="73" y="38" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--t-text-muted)" fontFamily="var(--t-font-mono)">BL</text>
      {/* Back Right */}
      <rect x="128" y="18" width="38" height="32" rx="6" fill="var(--t-well)" stroke="var(--t-border-subtle)" strokeWidth="1.5" />
      <text x="147" y="38" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--t-text-muted)" fontFamily="var(--t-font-mono)">BR</text>
      {/* Center cross */}
      <rect x="96" y="42" width="28" height="32" rx="6" fill="var(--t-accent-soft)" stroke="var(--t-accent)" strokeWidth="1.5" />
      <path d="M110 50v16M102 58h16" stroke="var(--t-accent)" strokeWidth="2.5" strokeLinecap="round" />
      {/* Front Left */}
      <rect x="54" y="66" width="38" height="32" rx="6" fill="var(--t-well)" stroke="var(--t-border-subtle)" strokeWidth="1.5" />
      <text x="73" y="86" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--t-text)" fontFamily="var(--t-font-mono)">FL</text>
      {/* Front Right (highlighted) */}
      <rect x="128" y="66" width="38" height="32" rx="6" fill="var(--t-accent)" stroke="var(--t-accent)" strokeWidth="1.5" />
      <text x="147" y="86" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--t-accent-contrast)" fontFamily="var(--t-font-mono)">FR</text>
      <text x="110" y="117" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="var(--t-text-muted)" fontFamily="var(--t-font-body)">Front of cube</text>
    </svg>
  );
}

export function OnboardingOverlay({
  open,
  crossColor,
  theme,
  colorMode,
  dailyGoal,
  onChangeCrossColor,
  onSelectTheme,
  onSelectColorMode,
  onSaveDailyGoal,
  onSkip,
  onFinish,
}: OnboardingOverlayProps) {
  const [step, setStep] = useState(0);
  const [showBeginnerGuide, setShowBeginnerGuide] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setShowBeginnerGuide(false);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onSkip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onSkip]);

  if (!open) return null;

  const safeGoal = clampDailyGoal(dailyGoal);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="f2l-onboarding-title"
    >
      <div className="t-card-solid w-full max-w-xl max-h-[92dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5 my-auto fx-stagger">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo variant="nav" />
            {!showBeginnerGuide && (
              <span className="text-xs font-mono font-semibold t-muted tabular-nums whitespace-nowrap">
                Step {step + 1} / {TOTAL_STEPS}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="t-well-btn inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold cursor-pointer shrink-0"
          >
            <span>Skip setup</span>
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* 4-segment progress indicator */}
        {!showBeginnerGuide && (
          <div className="grid grid-cols-4 gap-2" aria-hidden="true">
            {Array.from({length: TOTAL_STEPS}, (_, idx) => (
              <div
                key={idx}
                className={`h-1.5 rounded-full transition-colors ${idx <= step ? 't-progress-fill' : 't-progress-track'}`}
              />
            ))}
          </div>
        )}

        {showBeginnerGuide ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-accent">
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                F2L in 30 seconds
              </div>
              <h2 id="f2l-onboarding-title" className="text-xl sm:text-2xl font-extrabold tracking-tight t-text">
                What is F2L?
              </h2>
              <p className="text-xs sm:text-sm t-muted leading-relaxed">
                After solving the bottom cross, F2L (First Two Layers) pairs each matching corner and edge together and drops it straight into one of the four slots.
              </p>
            </div>

            <div className="t-well p-4 space-y-3">
              <SlotDiagramSvg />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="space-y-0.5">
                  <div className="font-bold t-text">1. Spot a pair</div>
                  <p className="t-muted leading-snug">Find a bottom-color corner and its matching middle-layer edge.</p>
                </div>
                <div className="space-y-0.5">
                  <div className="font-bold t-text">2. Pair them up</div>
                  <p className="t-muted leading-snug">Most cases are just a short sequence of U, R, and F moves.</p>
                </div>
                <div className="space-y-0.5">
                  <div className="font-bold t-text">3. Insert into the slot</div>
                  <p className="t-muted leading-snug">Start with the simplest inserts to build momentum fast.</p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t t-divider">
              <button
                type="button"
                onClick={() => setShowBeginnerGuide(false)}
                className="t-btn-secondary inline-flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Back to setup
              </button>
              <button
                type="button"
                onClick={onFinish}
                className="t-btn-primary fx-shine inline-flex items-center gap-1.5 px-5 min-h-[44px] text-xs font-semibold cursor-pointer"
              >
                Start Training
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Step 1: Cross Color */}
            {step === 0 && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-accent">
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    Welcome to F2L Flow
                  </div>
                  <h2 id="f2l-onboarding-title" className="text-xl sm:text-2xl font-extrabold tracking-tight t-text">
                    Pick your bottom cross color
                  </h2>
                  <p className="text-xs sm:text-sm t-muted leading-relaxed">
                    Every 3D cube and case thumbnail adapts to the cross color you solve with.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {(Object.keys(CROSS_COLORS) as CrossColor[]).map(cId => {
                    const info = CROSS_COLORS[cId];
                    const active = crossColor === cId;
                    return (
                      <button
                        key={cId}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeCrossColor(cId)}
                        className={`flex items-center justify-between gap-2 px-3.5 min-h-[50px] text-left transition-colors cursor-pointer ${
                          active ? 't-btn-accent-soft font-semibold' : 't-btn-secondary font-medium'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-5 h-5 rounded-md border border-black/25 shrink-0"
                            style={{backgroundColor: info.swatch}}
                            aria-hidden="true"
                          />
                          <span className="text-xs sm:text-sm truncate">{info.label}</span>
                        </span>
                        {active && <Check className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 2: Slots & Status Tracking */}
            {step === 1 && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-accent">
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    Slots &amp; tracking
                  </div>
                  <h2 id="f2l-onboarding-title" className="text-xl sm:text-2xl font-extrabold tracking-tight t-text">
                    Four slots, clear progress
                  </h2>
                  <p className="text-xs sm:text-sm t-muted leading-relaxed">
                    Learn all four slot angles (FL, FR, BL, BR) without unnecessary rotations, and mark each case as you go.
                  </p>
                </div>

                <div className="t-well p-3.5">
                  <SlotDiagramSvg />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="t-well p-2.5 sm:p-3 space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold t-muted">
                      <CircleDashed className="w-4 h-4 shrink-0 opacity-85" aria-hidden="true" />
                      <span className="truncate">To Learn</span>
                    </div>
                    <p className="text-[10.5px] sm:text-[11px] t-muted leading-snug">
                      Not started yet.
                    </p>
                  </div>
                  <div className="t-well p-2.5 sm:p-3 space-y-1.5">
                    <div
                      className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold"
                      style={{color: 'var(--st-learning)'}}
                    >
                      <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Learning</span>
                    </div>
                    <p className="text-[10.5px] sm:text-[11px] t-muted leading-snug">
                      Building recall &amp; speed.
                    </p>
                  </div>
                  <div className="t-well p-2.5 sm:p-3 space-y-1.5">
                    <div
                      className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold"
                      style={{color: 'var(--st-learned)'}}
                    >
                      <span className="hv-stat-check-ring scale-90" aria-hidden="true">
                        <Check className="w-3 h-3 stroke-[2.8]" />
                      </span>
                      <span className="truncate">Learned</span>
                    </div>
                    <p className="text-[10.5px] sm:text-[11px] t-muted leading-snug">
                      Confident in solves.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Step 3: Practice Modes & Daily Goal */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-accent">
                    <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                    Practice &amp; daily target
                  </div>
                  <h2 id="f2l-onboarding-title" className="text-xl sm:text-2xl font-extrabold tracking-tight t-text">
                    Build speed every day
                  </h2>
                  <p className="text-xs sm:text-sm t-muted leading-relaxed">
                    Train recognition, drill muscle memory, and track your weekly pace right on Home.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="t-well p-3 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold t-text">
                      <Timer className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />
                      <span>Trainer</span>
                    </div>
                    <p className="text-[11px] t-muted leading-snug">
                      Timed recognition with smart spaced review.
                    </p>
                  </div>
                  <div className="t-well p-3 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold t-text">
                      <Flame className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />
                      <span>Drill</span>
                    </div>
                    <p className="text-[11px] t-muted leading-snug">
                      Looping cycle reps to push your MPS speed.
                    </p>
                  </div>
                  <div className="t-well p-3 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold t-text">
                      <Activity className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />
                      <span>Lookahead</span>
                    </div>
                    <p className="text-[11px] t-muted leading-snug">
                      Metronome pacing for smoother turning.
                    </p>
                  </div>
                </div>

                <div className="t-well p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold t-text">Daily rep goal</div>
                      <p className="text-[11px] t-muted">Practice + drill reps per day (5–200)</p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label="Decrease daily goal by 5"
                        onClick={() => onSaveDailyGoal(clampDailyGoal(safeGoal - 5))}
                        className="t-btn-secondary w-9 h-9 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span
                        className="min-w-[44px] text-center font-mono text-base font-extrabold t-text tabular-nums"
                        aria-live="polite"
                      >
                        {safeGoal}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase daily goal by 5"
                        onClick={() => onSaveDailyGoal(clampDailyGoal(safeGoal + 5))}
                        className="t-btn-secondary w-9 h-9 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2" role="group" aria-label="Daily goal presets">
                    {GOAL_PRESETS.map(preset => {
                      const active = safeGoal === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSaveDailyGoal(preset)}
                          className={`min-h-[38px] text-xs font-mono font-semibold cursor-pointer transition-colors tabular-nums ${
                            active ? 't-btn-accent-soft' : 't-btn-secondary'
                          }`}
                        >
                          {preset} reps
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Step 4: Theme & Appearance */}
            {step === 3 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-accent">
                      <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                      Make it yours
                    </div>
                    <h2 id="f2l-onboarding-title" className="text-xl sm:text-2xl font-extrabold tracking-tight t-text">
                      Pick your theme &amp; mode
                    </h2>
                    <p className="text-xs sm:text-sm t-muted leading-relaxed">
                      Preview live right now. You can switch anytime from the header.
                    </p>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="Onboarding color mode"
                    className="inline-flex items-center gap-1 p-1 t-well shrink-0"
                    style={{borderRadius: '9999px'}}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={colorMode === 'dark'}
                      onClick={() => onSelectColorMode('dark')}
                      className={`inline-flex items-center gap-1.5 px-3 min-h-[34px] text-xs font-semibold cursor-pointer transition-colors ${
                        colorMode === 'dark' ? 't-btn-accent-soft' : 't-muted hover:t-text'
                      }`}
                      style={{borderRadius: '9999px'}}
                    >
                      <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Dark</span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={colorMode === 'light'}
                      onClick={() => onSelectColorMode('light')}
                      className={`inline-flex items-center gap-1.5 px-3 min-h-[34px] text-xs font-semibold cursor-pointer transition-colors ${
                        colorMode === 'light' ? 't-btn-accent-soft' : 't-muted hover:t-text'
                      }`}
                      style={{borderRadius: '9999px'}}
                    >
                      <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Light</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Visual themes">
                  {THEMES.map(item => {
                    const palette = item.palettes[colorMode];
                    const active = theme === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onSelectTheme(item.id)}
                        className={`flex items-center gap-2.5 p-2.5 text-left transition-colors cursor-pointer min-h-[48px] ${
                          active ? 't-btn-accent-soft font-semibold' : 't-btn-secondary font-medium'
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-lg shrink-0 border flex items-center justify-center overflow-hidden"
                          style={{
                            background: palette.canvasPreviewBg,
                            borderColor: palette.border,
                          }}
                          aria-hidden="true"
                        >
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{backgroundColor: palette.accent}}
                          />
                        </span>
                        <span className="min-w-0 flex-1 text-xs sm:text-[13px] truncate">
                          {item.name}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Footer Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t t-divider">
              <div className="flex items-center gap-2">
                {step > 0 && (
                  <button
                    type="button"
                    onClick={() => setStep(s => Math.max(0, s - 1))}
                    className="t-btn-secondary inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Back
                  </button>
                )}
                {step === 0 && (
                  <button
                    type="button"
                    onClick={() => setShowBeginnerGuide(true)}
                    className="t-well-btn inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-medium cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5 t-accent" aria-hidden="true" />
                    <span>New to F2L?</span>
                  </button>
                )}
              </div>

              {step < TOTAL_STEPS - 1 ? (
                <button
                  type="button"
                  onClick={() => setStep(s => Math.min(TOTAL_STEPS - 1, s + 1))}
                  className="t-btn-primary inline-flex items-center gap-1.5 px-5 min-h-[44px] text-xs font-semibold cursor-pointer shrink-0"
                >
                  Continue
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onFinish}
                  className="t-btn-primary fx-shine inline-flex items-center gap-1.5 px-5 min-h-[44px] text-xs font-semibold cursor-pointer shrink-0"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Start Training
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
