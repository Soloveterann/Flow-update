import {useEffect, useState} from 'react';
import {Check, Flame, Minus, Pencil, Plus, X} from 'lucide-react';
import {clampDailyGoal, type TodayActivitySummary} from '../../domain/activity';
import {AnimNum} from '../AnimNum';

export interface TodayHudPanelProps {
  today: TodayActivitySummary;
  onSaveDailyGoal: (goal: number) => void;
  style?: React.CSSProperties;
}

const RING_SIZE = 104;
const RING_STROKE = 7;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

export function TodayHudPanel({today, onSaveDailyGoal, style}: TodayHudPanelProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(today.goal));
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!editing) {
      setDraft(String(today.goal));
    }
  }, [today.goal, editing]);

  const progressRatio = Math.min(1, today.totalReps / Math.max(1, today.goal));
  const dashOffset = RING_CIRC * (1 - (entered ? progressRatio : 0));
  const goalMet = today.totalReps >= today.goal;

  const commitGoal = (raw: number) => {
    const clamped = clampDailyGoal(raw);
    onSaveDailyGoal(clamped);
    setDraft(String(clamped));
    setEditing(false);
  };

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const parsed = Number.parseInt(draft.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setDraft(String(today.goal));
      setEditing(false);
      return;
    }
    commitGoal(parsed);
  };

  const stepDraft = (delta: number) => {
    const current = Number.parseInt(draft, 10);
    const base = Number.isFinite(current) ? current : today.goal;
    setDraft(String(clampDailyGoal(base + delta)));
  };

  return (
    <section
      className="home-hud-panel p-4 sm:p-5 flex flex-col gap-3.5"
      style={style}
      aria-label="Today's activity"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold tracking-tight t-text">Today</h2>
        <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums t-muted">
          <Flame
            className="w-3.5 h-3.5 shrink-0"
            style={{color: today.streak.current > 0 ? 'var(--t-accent)' : undefined}}
            aria-hidden="true"
          />
          <span className={today.streak.current > 0 ? 't-text' : 't-muted'}>
            <AnimNum value={today.streak.current} />d streak
          </span>
        </span>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative shrink-0" style={{width: RING_SIZE, height: RING_SIZE}}>
          <svg
            width={RING_SIZE}
            height={RING_SIZE}
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            className="-rotate-90"
            role="img"
            aria-label={`${today.totalReps} of ${today.goal} reps completed today (${today.pct}%)`}
          >
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="var(--t-border)"
              strokeOpacity="0.45"
              strokeWidth={RING_STROKE}
            />
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="var(--t-accent)"
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={RING_CIRC}
              strokeDashoffset={dashOffset}
              className="home-ring-arc"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="text-xl font-bold leading-none tabular-nums t-text font-mono">
              <AnimNum value={today.totalReps} />
            </span>
            <span className="text-[11px] font-medium t-muted tabular-nums mt-0.5">
              / {today.goal}
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold t-text tabular-nums">
              {goalMet ? 'Daily goal hit' : `${today.pct}% of goal`}
            </div>
            <div className="text-xs t-muted tabular-nums leading-snug">
              <span className="t-text font-medium"><AnimNum value={today.practiceReps} /></span> practice
              <span aria-hidden="true"> · </span>
              <span className="t-text font-medium"><AnimNum value={today.drillReps} /></span> drill
            </div>
          </div>

          {!editing ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`Edit daily goal (currently ${today.goal} reps)`}
              className="home-hud-inline-btn min-h-[36px] px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Goal: {today.goal}</span>
            </button>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => stepDraft(-5)}
                  aria-label="Decrease goal by 5"
                  className="t-btn-secondary w-9 h-9 min-w-[36px] min-h-[36px] inline-flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={200}
                  step={1}
                  value={draft}
                  onChange={ev => setDraft(ev.target.value)}
                  aria-label="Daily rep goal"
                  autoFocus
                  className="t-input h-9 w-16 px-2 text-center text-xs font-semibold font-mono tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => stepDraft(5)}
                  aria-label="Increase goal by 5"
                  className="t-btn-secondary w-9 h-9 min-w-[36px] min-h-[36px] inline-flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  className="t-btn-primary h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(String(today.goal));
                    setEditing(false);
                  }}
                  aria-label="Cancel editing daily goal"
                  className="t-btn-secondary h-8 px-2 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
