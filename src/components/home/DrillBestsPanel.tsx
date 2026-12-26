import {Gauge, TrendingDown, Zap} from 'lucide-react';
import type {DrillBestEntry, DrillBestsSummary} from '../../domain/coach';
import {formatDrillSpeed} from '../../domain/drill';
import type {SlotName} from '../../types';
import {AnimNum} from '../AnimNum';

export interface DrillBestsPanelProps {
  summary: DrillBestsSummary;
  onDrillEntry: (entry: DrillBestEntry) => void;
  onOpenDrill: () => void;
  style?: React.CSSProperties;
}

function shortSlot(slot: SlotName): string {
  return slot.replace('Front ', 'F').replace('Back ', 'B').replace('Right', 'R').replace('Left', 'L');
}

export function DrillBestsPanel({
  summary,
  onDrillEntry,
  onOpenDrill,
  style,
}: DrillBestsPanelProps) {
  const {fastest, slowest, totalCount} = summary;

  return (
    <section
      className="home-hud-panel p-4 sm:p-5 flex flex-col gap-3"
      style={style}
      aria-label="Drill best speeds"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold tracking-tight t-text">Drill bests</h2>
        {totalCount > 0 && (
          <span className="text-xs t-muted tabular-nums">
            <AnimNum value={totalCount} /> saved
          </span>
        )}
      </div>

      {totalCount === 0 ? (
        <div className="space-y-2.5 py-1">
          <p className="text-xs t-muted leading-relaxed">
            Run Push my limit in Drill mode to record your fastest clean speeds.
          </p>
          <button
            type="button"
            onClick={onOpenDrill}
            className="t-btn-secondary min-h-[40px] px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Gauge className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />
            <span>Open Drill</span>
          </button>
        </div>
      ) : (
        <div className="space-y-1.5">
          {fastest.map((entry, idx) => (
            <button
              key={`fast-${entry.alg}`}
              type="button"
              onClick={() => onDrillEntry(entry)}
              className="home-best-row w-full flex items-center justify-between gap-2.5 px-2.5 py-2 text-left cursor-pointer min-h-[40px]"
            >
              <span className="min-w-0 flex items-center gap-2">
                <Zap
                  className="w-3.5 h-3.5 shrink-0"
                  style={{color: idx === 0 ? 'var(--t-accent)' : 'var(--st-learned)'}}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold t-text truncate">{entry.label}</span>
                {entry.slot && (
                  <span className="text-[11px] t-muted shrink-0">{shortSlot(entry.slot)}</span>
                )}
              </span>
              <span className="text-xs font-mono font-bold tabular-nums t-accent shrink-0">
                {formatDrillSpeed(entry.bestMps)}
              </span>
            </button>
          ))}

          {slowest && (
            <div className="pt-1.5 mt-1 border-t t-divider">
              <button
                type="button"
                onClick={() => onDrillEntry(slowest)}
                className="home-best-row w-full flex items-center justify-between gap-2.5 px-2.5 py-2 text-left cursor-pointer min-h-[40px]"
              >
                <span className="min-w-0 flex items-center gap-2">
                  <TrendingDown
                    className="w-3.5 h-3.5 shrink-0"
                    style={{color: 'var(--st-learning)'}}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold t-text truncate">{slowest.label}</span>
                  <span className="text-[11px] t-muted shrink-0">
                    {slowest.slot ? `${shortSlot(slowest.slot)} · ` : ''}slowest
                  </span>
                </span>
                <span className="text-xs font-mono font-bold tabular-nums t-text shrink-0">
                  {formatDrillSpeed(slowest.bestMps)}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
