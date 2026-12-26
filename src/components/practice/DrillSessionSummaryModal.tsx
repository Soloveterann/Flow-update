import {useEffect} from 'react';
import {CheckCircle2, Trophy, X} from 'lucide-react';
import {formatDrillSpeed} from '../../domain/drill';

export interface DrillNewBestEntry {
  alg: string;
  label: string;
  prevBestMps: number | null;
  newBestMps: number;
}

export interface DrillSessionSummaryData {
  totalReps: number;
  cleanSets: number;
  uncleanSets: number;
  newBests: DrillNewBestEntry[];
}

export interface DrillSessionSummaryModalProps {
  open: boolean;
  summary: DrillSessionSummaryData;
  onClose: () => void;
}

export function DrillSessionSummaryModal({open, summary, onClose}: DrillSessionSummaryModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Drill session summary"
      onClick={onClose}
    >
      <div
        className="t-card-solid w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden"
        onClick={ev => ev.stopPropagation()}
      >
        <div
          className="px-4 py-3.5 flex items-center justify-between gap-3 border-b"
          style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-5 h-5 t-accent shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold t-text truncate">Session Summary</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session summary"
            className="t-well-btn w-11 h-11 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="t-well p-3 rounded-[var(--t-radius-well)]">
              <div className="font-mono text-2xl font-extrabold t-text tabular-nums">
                {summary.totalReps}
              </div>
              <div className="text-[11px] font-semibold t-muted">Total reps</div>
            </div>
            <div className="t-well p-3 rounded-[var(--t-radius-well)]">
              <div className="font-mono text-2xl font-extrabold t-accent tabular-nums">
                {summary.cleanSets}
              </div>
              <div className="text-[11px] font-semibold t-muted">Clean sets</div>
            </div>
            <div className="t-well p-3 rounded-[var(--t-radius-well)]">
              <div className="font-mono text-2xl font-extrabold t-text tabular-nums">
                {summary.uncleanSets}
              </div>
              <div className="text-[11px] font-semibold t-muted">Unclean sets</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold t-text">
              <Trophy className="w-4 h-4 t-accent shrink-0" aria-hidden="true" />
              <span>New best speeds ({summary.newBests.length})</span>
            </div>
            {summary.newBests.length === 0 ? (
              <div className="t-well p-3 text-xs t-muted rounded-[var(--t-radius-well)]">
                No new best speeds recorded this session.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {summary.newBests.map(entry => (
                  <li
                    key={entry.alg}
                    className="t-well p-2.5 rounded-[var(--t-radius-btn)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold t-text truncate">{entry.label}</div>
                      <div className="font-mono text-[11px] t-muted truncate">{entry.alg}</div>
                    </div>
                    <div className="font-mono text-xs font-bold t-accent tabular-nums shrink-0 text-right">
                      {entry.prevBestMps !== null ? `${formatDrillSpeed(entry.prevBestMps)} → ` : ''}
                      {formatDrillSpeed(entry.newBestMps)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div
          className="px-4 py-3 border-t flex items-center justify-end"
          style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
        >
          <button
            type="button"
            onClick={onClose}
            className="t-btn-primary w-full min-h-[44px] px-4 text-sm font-semibold cursor-pointer"
          >
            Done &amp; Reset Session
          </button>
        </div>
      </div>
    </div>
  );
}
