import {useEffect} from 'react';
import {Award, Sparkles, X} from 'lucide-react';
import type {MilestoneDef} from '../types';

export interface MilestoneModalProps {
  milestone: MilestoneDef | null;
  onDismiss: () => void;
}

export function MilestoneModal({milestone, onDismiss}: MilestoneModalProps) {
  useEffect(() => {
    if (!milestone) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [milestone, onDismiss]);

  if (!milestone) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      onClick={onDismiss}
      role="dialog"
      aria-modal="true"
      aria-labelledby="f2l-milestone-title"
    >
      <div
        onClick={ev => ev.stopPropagation()}
        className="t-card-solid w-full max-w-md p-6 shadow-2xl space-y-4 text-center fx-stagger"
      >
        <div className="flex items-center justify-between">
          <span className="t-btn-accent-soft inline-flex items-center gap-1.5 px-3 py-1 text-xs font-mono font-bold">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            {milestone.badge}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close milestone celebration"
            className="t-well-btn w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mx-auto w-14 h-14 rounded-2xl t-btn-accent-soft inline-flex items-center justify-center">
          <Award className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] t-accent">Milestone Unlocked</p>
          <h2 id="f2l-milestone-title" className="text-xl font-extrabold tracking-tight t-text">
            {milestone.title}
          </h2>
          <p className="text-xs sm:text-sm t-muted leading-relaxed">{milestone.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={onDismiss}
            className="t-btn-primary fx-shine px-5 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            Keep Going
          </button>
        </div>
      </div>
    </div>
  );
}
