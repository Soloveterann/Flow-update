import {useEffect, useState} from 'react';
import {ArrowLeft, ArrowRight, Check, Compass, HelpCircle, Layers, Sparkles, X} from 'lucide-react';
import {CROSS_COLORS} from '../domain/cube';
import type {CrossColor} from '../types';
import {BrandLogo} from './BrandLogo';

export interface OnboardingOverlayProps {
  open: boolean;
  crossColor: CrossColor;
  onChangeCrossColor: (color: CrossColor) => void;
  onSkip: () => void;
  onFinish: () => void;
}

function SlotDiagramSvg() {
  return (
    <svg
      viewBox="0 0 220 120"
      className="w-full max-w-[240px] h-auto mx-auto"
      role="img"
      aria-label="Top-down diagram of the cross center surrounded by four F2L slots: Front Left, Front Right, Back Left, and Back Right"
    >
      <rect x="44" y="10" width="132" height="100" rx="14" fill="var(--t-surface-solid)" stroke="var(--t-border)" strokeWidth="1.5" />
      {/* Back Left */}
      <rect x="54" y="20" width="38" height="32" rx="6" fill="var(--t-well)" stroke="var(--t-border-subtle)" strokeWidth="1.5" />
      <text x="73" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--t-text-muted)" fontFamily="var(--t-font-mono)">BL</text>
      {/* Back Right */}
      <rect x="128" y="20" width="38" height="32" rx="6" fill="var(--t-well)" stroke="var(--t-border-subtle)" strokeWidth="1.5" />
      <text x="147" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--t-text-muted)" fontFamily="var(--t-font-mono)">BR</text>
      {/* Center cross */}
      <rect x="96" y="44" width="28" height="32" rx="6" fill="var(--t-accent-soft)" stroke="var(--t-accent)" strokeWidth="1.5" />
      <path d="M110 52v16M102 60h16" stroke="var(--t-accent)" strokeWidth="2.5" strokeLinecap="round" />
      {/* Front Left */}
      <rect x="54" y="68" width="38" height="32" rx="6" fill="var(--t-well)" stroke="var(--t-border-subtle)" strokeWidth="1.5" />
      <text x="73" y="88" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--t-text)" fontFamily="var(--t-font-mono)">FL</text>
      {/* Front Right (highlighted) */}
      <rect x="128" y="68" width="38" height="32" rx="6" fill="var(--t-accent)" stroke="var(--t-accent)" strokeWidth="1.5" />
      <text x="147" y="88" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--t-accent-contrast)" fontFamily="var(--t-font-mono)">FR</text>
      <text x="110" y="118" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="var(--t-text-muted)" fontFamily="var(--t-font-body)">Front of cube</text>
    </svg>
  );
}

export function OnboardingOverlay({
  open,
  crossColor,
  onChangeCrossColor,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="f2l-onboarding-title"
    >
      <div className="t-card-solid w-full max-w-xl p-5 sm:p-7 shadow-2xl space-y-5 my-auto fx-stagger">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo variant="nav" />
            {!showBeginnerGuide && (
              <span className="text-xs font-mono font-semibold t-muted tabular-nums">
                Step {step + 1} / 3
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

        {!showBeginnerGuide && (
          <div className="grid grid-cols-3 gap-2" aria-hidden="true">
            {[0, 1, 2].map(idx => (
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
                After solving the bottom cross, F2L (First Two Layers) solves each matching corner and edge pair together and drops it straight into one of the four slots.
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
                  <p className="t-muted leading-snug">We start with the 8 simplest inserts so you gain momentum fast.</p>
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
                Start starter track
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <>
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
                    Every 3D cube preview adapts to the cross color you solve with.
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
                        className={`flex items-center gap-2.5 px-3.5 min-h-[48px] text-left transition-colors cursor-pointer ${
                          active ? 't-btn-accent-soft font-semibold' : 't-btn-secondary font-medium'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-sm border border-black/25 shrink-0"
                          style={{backgroundColor: info.swatch}}
                          aria-hidden="true"
                        />
                        <span className="text-xs sm:text-sm truncate">{info.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-accent">
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    How slots work
                  </div>
                  <h2 id="f2l-onboarding-title" className="text-xl sm:text-2xl font-extrabold tracking-tight t-text">
                    Four slots. Zero wasted rotations.
                  </h2>
                  <p className="text-xs sm:text-sm t-muted leading-relaxed">
                    An F2L slot is one of the four corner-and-edge gaps around the cross. Every case shows algorithms for all four slot angles—including the back slots—so you can solve cleanly without rotating the cube.
                  </p>
                </div>

                <div className="t-well p-4 space-y-2.5">
                  <SlotDiagramSvg />
                  <p className="text-xs t-muted text-center">
                    Switch slots right under the 3D cube to inspect every angle and finger trick.
                  </p>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-accent">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Simple status tracking
                  </div>
                  <h2 id="f2l-onboarding-title" className="text-xl sm:text-2xl font-extrabold tracking-tight t-text">
                    Track your cases at a glance
                  </h2>
                  <p className="text-xs sm:text-sm t-muted leading-relaxed">
                    Mark each case as Not Learned, Learning, or Learned. Both the card accent and the 3D cube floor pedestal shift to match.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="t-well p-4 space-y-1.5">
                    <div className="text-sm font-bold t-text">Learning</div>
                    <p className="text-xs t-muted leading-relaxed">
                      Currently working on recognition and smooth finger tricks. Highlighted with an amber floor ring.
                    </p>
                  </div>
                  <div className="t-well p-4 space-y-1.5">
                    <div className="text-sm font-bold t-accent">Learned</div>
                    <p className="text-xs t-muted leading-relaxed">
                      Confident executing the case across your slots without checking the reference. Highlighted with an emerald pedestal.
                    </p>
                  </div>
                </div>
              </div>
            )}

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
                <button
                  type="button"
                  onClick={() => setShowBeginnerGuide(true)}
                  className="t-well-btn inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-medium cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5 t-accent" aria-hidden="true" />
                  <span>New to F2L?</span>
                </button>
              </div>

              {step < 2 ? (
                <button
                  type="button"
                  onClick={() => setStep(s => Math.min(2, s + 1))}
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
