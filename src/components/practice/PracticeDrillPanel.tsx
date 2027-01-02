import {ghostMove} from '../../domain/drillCoaching';
import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {Check, ChevronDown, Flag, Flame, ListOrdered, Pause, Play, RotateCcw, SkipForward, Star, Trophy} from 'lucide-react';
import {chunkMoveTriggers} from '../../domain/cube';
import {
  adjustDrillSpeedPercent,
  DRILL_SPEED_MAX,
  DRILL_SPEED_MIN,
  DRILL_SPEED_STEP,
  formatDrillSpeed,
  getMoveFaceGroup,
} from '../../domain/drill';
import {CycleRepsWheel} from './CycleRepsWheel';

export interface DrillAlgOption {
  alg: string;
  origin: 'Default' | 'Alt' | 'Custom';
  isFavorite: boolean;
  isPreferred: boolean;
  sourceLabel: string;
  bestMps?: number | null;
}

export interface PracticeDrillPanelHandle {
  /** Synchronously updates move token highlight classes on the DOM right as a turn starts. */
  syncDisplayIndex: (displayIndex: number, setComplete: boolean) => void;
  /** Synchronously updates the live progress fill sweep inside the active move token. */
  syncProgress: (progress: number) => void;
}

export interface PracticeDrillPanelProps {
  moves: string[];
  cycleReps: number;
  exact: boolean;
  targetReps: number;
  isAutoReps: boolean;
  algSourceLabel: string;
  algOptions: DrillAlgOption[];
  selectedAlg: string;
  onSelectAlg: (alg: string) => void;
  currentRep: number;
  currentMoveIdx: number;
  completedSets: number;
  isPlaying: boolean;
  setComplete: boolean;
  loopSets?: boolean;
  ghostLevel: number;
  ghostMode: boolean;
  onToggleGhost: () => void;
  pushMyLimit: boolean;
  onTogglePushMyLimit: () => void;
  bestMps: number | null;
  newBestFlash?: boolean;
  countdownLeft: number | null;
  awaitingCleanPrompt: boolean;
  autoNextPending: boolean;
  onAnswerClean: (clean: boolean) => void;
  onCancelPending: () => void;
  speed: number;
  onSelectAutoReps: () => void;
  onSelectCustomReps: (reps: number) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onChangeSpeed: (speed: number) => void;
  pendingCleanSpeed: number | null;
  queueCount: number;
  activeQueueIndex: number;
  onOpenQueue: () => void;
  onQueueNext: () => void;
  canEndSession: boolean;
  onEndSession: () => void;
}

const TOKEN_BASE_CLASS = 'dr-move';
const TOKEN_ACTIVE_CLASS = 'dr-move is-current';
const TOKEN_NEXT_CLASS = 'dr-move is-next';
const TOKEN_DONE_CLASS = 'dr-move is-done';
const TOKEN_UPCOMING_CLASS = TOKEN_BASE_CLASS;

export const PracticeDrillPanel = forwardRef<PracticeDrillPanelHandle, PracticeDrillPanelProps>(
  function PracticeDrillPanel(
    {
      moves,
      cycleReps,
      exact,
      targetReps,
      isAutoReps,
      algSourceLabel,
      algOptions,
      selectedAlg,
      onSelectAlg,
      currentRep,
      currentMoveIdx,
      completedSets,
      isPlaying,
      setComplete,
      loopSets = false,
      ghostLevel,
      ghostMode,
      onToggleGhost,
      pushMyLimit,
      onTogglePushMyLimit,
      bestMps,
      newBestFlash = false,
      countdownLeft,
      awaitingCleanPrompt,
      autoNextPending,
      onAnswerClean,
      onCancelPending,
      speed,
      onSelectAutoReps,
      onSelectCustomReps,
      onTogglePlay,
      onRestart,
      onChangeSpeed,
      pendingCleanSpeed,
      queueCount,
      activeQueueIndex,
      onOpenQueue,
      onQueueNext,
      canEndSession,
      onEndSession,
    },
    ref,
  ) {
    const [algMenuOpen, setAlgMenuOpen] = useState(false);
    const algWrapRef = useRef<HTMLDivElement | null>(null);
    const stripRef = useRef<HTMLDivElement | null>(null);
    const tokenRefs = useRef<Array<HTMLSpanElement | null>>([]);
    const activeIdxRef = useRef(-1);
    const movesLenRef = useRef(moves.length);
    const targetRepsRef = useRef(targetReps);
    const loopSetsRef = useRef(loopSets);
    movesLenRef.current = moves.length;
    targetRepsRef.current = targetReps;
    loopSetsRef.current = loopSets;

    const moveChunks = useMemo(() => chunkMoveTriggers(moves), [moves]);

    useEffect(() => {
      if (!algMenuOpen) return;
      const onPointerDown = (ev: PointerEvent) => {
        if (algWrapRef.current && ev.target instanceof Node && !algWrapRef.current.contains(ev.target)) {
          setAlgMenuOpen(false);
        }
      };
      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          setAlgMenuOpen(false);
        }
      };
      window.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('keydown', onKeyDown);
      return () => {
        window.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('keydown', onKeyDown);
      };
    }, [algMenuOpen]);

    const applyHighlightDom = useCallback(
      (moveIdx: number, done: boolean, hasMoreAfterMove: boolean) => {
        const len = movesLenRef.current;
        const activeIdx = !done ? moveIdx : -1;
        activeIdxRef.current = activeIdx;
        const nextIdx =
          done || len === 0
            ? -1
            : moveIdx < 0
              ? 0
              : moveIdx + 1 < len
                ? moveIdx + 1
                : hasMoreAfterMove
                  ? 0
                  : -1;

        for (let i = 0; i < len; i += 1) {
          const el = tokenRefs.current[i];
          if (!el) continue;
          const isCurrent = !done && i === moveIdx;
          const isDone = done || (moveIdx >= 0 && i < moveIdx);
          const isNext = !isCurrent && !isDone && i === nextIdx;
          const nextClass = isCurrent
            ? TOKEN_ACTIVE_CLASS
            : isNext
              ? TOKEN_NEXT_CLASS
              : isDone
                ? TOKEN_DONE_CLASS
                : TOKEN_UPCOMING_CLASS;
          if (el.className !== nextClass) el.className = nextClass;
          if (isCurrent) {
            el.setAttribute('aria-current', 'step');
          } else {
            if (el.hasAttribute('aria-current')) el.removeAttribute('aria-current');
            if (el.style.getPropertyValue('--turn-progress') !== '0') {
              el.style.setProperty('--turn-progress', '0');
            }
          }
        }

        if (activeIdx >= 0) {
          const strip = stripRef.current;
          const el = tokenRefs.current[activeIdx];
          if (strip && el && strip.scrollWidth > strip.clientWidth) {
            const stripRect = strip.getBoundingClientRect();
            const elRect = el.getBoundingClientRect();
            const targetLeft =
              strip.scrollLeft + (elRect.left - stripRect.left) - strip.clientWidth / 2 + elRect.width / 2;
            const maxLeft = strip.scrollWidth - strip.clientWidth;
            strip.scrollLeft = Math.max(0, Math.min(maxLeft, targetLeft));
          }
        }
      },
      [],
    );

    const lastMovesRef = useRef(moves);
    const hasSyncedPlayingRef = useRef(false);

    useImperativeHandle(
      ref,
      () => ({
        syncDisplayIndex(displayIndex: number, done: boolean) {
          const len = movesLenRef.current;
          const moveIdx = len > 0 && displayIndex > 0 ? (displayIndex - 1) % len : -1;
          const repIdx = len > 0 && displayIndex > 0 ? Math.floor((displayIndex - 1) / len) : 0;
          const hasMoreAfterMove = loopSetsRef.current || repIdx < Math.max(1, targetRepsRef.current) - 1;
          hasSyncedPlayingRef.current = !done && moveIdx >= 0;
          applyHighlightDom(moveIdx, done, hasMoreAfterMove);
        },
        syncProgress(progress: number) {
          const idx = activeIdxRef.current;
          if (idx < 0) return;
          const el = tokenRefs.current[idx];
          if (!el) return;
          const clamped = Math.max(0, Math.min(1, progress));
          el.style.setProperty('--turn-progress', String(clamped));
        },
      }),
      [applyHighlightDom],
    );

    // Close alg dropdown whenever the cycle length or selected algorithm changes
    useEffect(() => {
      setAlgMenuOpen(false);
    }, [cycleReps, selectedAlg]);

    // Keep DOM highlight synced on idle/reset/complete/move-list changes without letting stale renders override active playback
    useEffect(() => {
      const movesChanged = lastMovesRef.current !== moves;
      lastMovesRef.current = moves;
      if (movesChanged || setComplete || !isPlaying || !hasSyncedPlayingRef.current) {
        if (movesChanged || setComplete || !isPlaying) {
          hasSyncedPlayingRef.current = false;
        }
        const hasMoreAfterMove = loopSets || currentRep < Math.max(1, targetReps);
        applyHighlightDom(currentMoveIdx, setComplete, hasMoreAfterMove);
      }
    }, [moves, currentMoveIdx, currentRep, targetReps, loopSets, setComplete, isPlaying, applyHighlightDom]);

    const cycleMultiple = Math.max(1, Math.round(targetReps / Math.max(1, cycleReps)));
    const totalSteps = Math.max(1, moves.length * Math.max(1, targetReps));
    const completedSteps = setComplete
      ? totalSteps
      : currentMoveIdx < 0
        ? Math.max(0, (currentRep - 1) * moves.length)
        : Math.min(totalSteps, (currentRep - 1) * moves.length + currentMoveIdx + 1);
    const progressPct = Math.round((completedSteps / totalSteps) * 100);
    const isCountingDown = countdownLeft !== null;
    const isBusy = isPlaying || isCountingDown || autoNextPending;
    const hasStarted = completedSteps > 0 || isBusy || completedSets > 0 || awaitingCleanPrompt;
    const playLabel = isCountingDown
      ? 'Cancel'
      : autoNextPending
        ? 'Pause'
        : isPlaying
          ? 'Pause'
          : setComplete && !awaitingCleanPrompt
            ? 'Replay'
            : 'Play';
    const recordedCleanSpeed = pendingCleanSpeed ?? speed;
    const nextYesMps = adjustDrillSpeedPercent(recordedCleanSpeed, true);
    const nextNoMps = adjustDrillSpeedPercent(recordedCleanSpeed, false);
    const sliderMovedDuringPrompt =
      awaitingCleanPrompt && Math.abs(speed - recordedCleanSpeed) > 0.01;
    const sliderValue = Math.max(
      DRILL_SPEED_MIN,
      Math.min(DRILL_SPEED_MAX, Math.round(speed / DRILL_SPEED_STEP) * DRILL_SPEED_STEP),
    );

    return (
      <div className="space-y-3" aria-label="Muscle-memory drill controls">
        {/* Unboxed readout + instant progress bar */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono tabular-nums">
              <span className="font-bold t-text">
                Rep {setComplete ? targetReps : currentRep} of {targetReps}
              </span>
              <span className="t-muted" aria-hidden="true">·</span>
              <span className="t-muted">
                {cycleReps} cycle{exact ? '' : '+'}
              </span>
              {cycleMultiple > 1 && (
                <>
                  <span className="t-muted" aria-hidden="true">·</span>
                  <span className="t-muted">{cycleMultiple}×</span>
                </>
              )}
              <span className="t-muted" aria-hidden="true">·</span>
              <span className="t-muted">Sets {completedSets}</span>
            </div>
            <div className="flex items-center gap-2">
              {bestMps !== null && (
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-[var(--t-radius-btn)] transition-colors ${
                    newBestFlash ? 't-btn-accent-soft' : 't-well t-accent'
                  }`}
                  title="Fastest clean speed for this exact algorithm"
                >
                  <Trophy className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{newBestFlash ? 'New best' : 'Best'} {formatDrillSpeed(bestMps)}</span>
                </span>
              )}
              {awaitingCleanPrompt ? (
                <span className="text-[11px] font-semibold t-accent">Clean?</span>
              ) : autoNextPending ? (
                <span className="text-[11px] font-semibold t-accent tabular-nums">
                  Next · {formatDrillSpeed(speed)}
                </span>
              ) : isCountingDown ? (
                <span className="text-[11px] font-semibold t-accent tabular-nums">
                  Starting in {countdownLeft}…
                </span>
              ) : setComplete ? (
                <span className="text-[11px] font-semibold t-accent">Set complete</span>
              ) : (
                <span className="text-[11px] font-medium t-muted">{algSourceLabel}</span>
              )}
            </div>
          </div>

          <div
            className="t-progress-track h-1.5 w-full overflow-hidden rounded-full"
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Drill set progress"
          >
            <div
              className="t-progress-fill h-full rounded-full transition-none"
              style={{width: `${progressPct}%`}}
            />
          </div>
        </div>

        {/* Live zero-latency highlighted move token strip grouped by trigger */}
        <div className="t-well relative px-3 py-3 sm:px-4 sm:py-3.5 rounded-[var(--t-radius-well)] overflow-hidden">
          {isCountingDown && (
            <div
              role="status"
              aria-live="assertive"
              aria-label={`Starting in ${countdownLeft}`}
              className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-0.5 rounded-[inherit]"
              style={{
                background: 'color-mix(in srgb, var(--t-surface-solid, #0b0d12) 88%, transparent)',
                backdropFilter: 'blur(8px)',
              }}
            >
              <span className="font-mono text-4xl font-extrabold leading-none t-accent tabular-nums">
                {countdownLeft}
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider t-muted">
                Get ready
              </span>
            </div>
          )}
          {moves.length === 0 ? (
            <p className="text-xs t-muted text-center">No moves available for this case.</p>
          ) : (
            <div
              ref={stripRef}
              className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 font-mono leading-none"
              aria-live="off"
            >
              {moveChunks.map(chunk => {
                const hasMoreAfterMove = loopSets || currentRep < Math.max(1, targetReps);
                const nextIdx =
                  setComplete || moves.length === 0
                    ? -1
                    : currentMoveIdx < 0
                      ? 0
                      : currentMoveIdx + 1 < moves.length
                        ? currentMoveIdx + 1
                        : hasMoreAfterMove
                          ? 0
                          : -1;
                return (
                  <div
                    key={chunk.id}
                    className="dr-chunk"
                    title={!ghostLevel && chunk.kind !== 'move' ? chunk.label : undefined}
                  >
                    {chunk.moves.map((move, offset) => {
                      const idx = chunk.startIndex + offset;
                      const hidden = ghostMove(idx, ghostLevel, moves.length);
                      const isCurrent = !setComplete && idx === currentMoveIdx;
                      const isDone = setComplete || (currentMoveIdx >= 0 && idx < currentMoveIdx);
                      const isNext = !isCurrent && !isDone && idx === nextIdx;
                      return (
                        <span
                          key={`${idx}-${move}`}
                          ref={el => {
                            tokenRefs.current[idx] = el;
                          }}
                          data-face={hidden ? undefined : getMoveFaceGroup(move)}
                          aria-current={isCurrent ? 'step' : undefined}
                          className={
                            isCurrent
                              ? TOKEN_ACTIVE_CLASS
                              : isNext
                                ? TOKEN_NEXT_CLASS
                                : isDone
                                  ? TOKEN_DONE_CLASS
                                  : TOKEN_UPCOMING_CLASS
                          }
                        >
                          {hidden ? '•' : move}
                        </span>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Compact algorithm selector with favorite star and preferred/alt/custom tags */}
        {algOptions.length > 0 && (() => {
          const activeOption =
            algOptions.find(opt => opt.alg.trim() === selectedAlg.trim()) ?? algOptions[0];
          const canSwitch = algOptions.length > 1;
          return (
            <div className="relative" ref={algWrapRef}>
              <button
                type="button"
                disabled={!canSwitch}
                aria-haspopup={canSwitch ? 'listbox' : undefined}
                aria-expanded={canSwitch ? algMenuOpen : undefined}
                aria-label={`Drill algorithm: ${activeOption.sourceLabel}`}
                onClick={() => canSwitch && setAlgMenuOpen(prev => !prev)}
                className="t-well w-full min-h-[38px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-left rounded-[var(--t-radius-btn)] cursor-pointer disabled:cursor-default"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  {activeOption.isFavorite && (
                    <Star
                      className="w-3.5 h-3.5 shrink-0 text-amber-400 fill-amber-400"
                      aria-hidden="true"
                    />
                  )}
                  <span className="text-[11px] font-semibold t-muted shrink-0">
                    {activeOption.isFavorite && activeOption.isPreferred
                      ? 'Fav · Pref'
                      : activeOption.isFavorite
                        ? 'Fav'
                        : activeOption.isPreferred
                          ? 'Pref'
                          : activeOption.origin}
                  </span>
                  <span className="font-mono text-xs font-bold t-text truncate">
                    {ghostLevel ? 'Moves hidden' : activeOption.alg}
                  </span>
                </span>
                {canSwitch && (
                  <span className="flex items-center gap-1 shrink-0 text-[10px] font-semibold t-muted">
                    <span>{algOptions.length}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform motion-reduce:transition-none ${
                        algMenuOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                )}
              </button>

              {algMenuOpen && canSwitch && (
                <div
                  role="listbox"
                  aria-label="Choose algorithm to drill"
                  className="t-card-solid absolute left-0 right-0 top-full mt-1.5 max-h-56 overflow-y-auto p-1.5 z-40 space-y-1 shadow-xl"
                >
                  {algOptions.map((opt, idx) => {
                    const selected = opt.alg.trim() === activeOption.alg.trim();
                    const tagParts: string[] = [];
                    if (opt.isFavorite) tagParts.push('Fav');
                    if (opt.isPreferred) tagParts.push('Pref');
                    if (tagParts.length === 0 || opt.origin === 'Custom') {
                      if (!tagParts.includes(opt.origin)) tagParts.push(opt.origin);
                    }
                    return (
                      <button
                        key={`${idx}-${opt.alg}`}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          setAlgMenuOpen(false);
                          if (!selected) onSelectAlg(opt.alg);
                        }}
                        className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-[var(--t-radius-btn)] flex items-center justify-between gap-2 text-left cursor-pointer ${
                          selected ? 't-btn-accent-soft' : 'hover:opacity-90 t-well'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            {opt.isFavorite && (
                              <Star
                                className="w-3 h-3 shrink-0 text-amber-400 fill-amber-400"
                                aria-hidden="true"
                              />
                            )}
                            <span className="text-[10px] font-semibold uppercase tracking-wide t-muted">
                              {tagParts.join(' · ')}
                            </span>
                            {typeof opt.bestMps === 'number' && (
                              <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold t-accent tabular-nums ml-auto">
                                <Trophy className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                <span>{formatDrillSpeed(opt.bestMps)}</span>
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs font-bold t-text break-words leading-snug">
                            {opt.alg}
                          </div>
                        </div>
                        {selected && <Check className="w-3.5 h-3.5 shrink-0 t-accent" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* Paired deck: taller iOS 3D Reps drum on the left, 4 stacked control rows on the right */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 items-stretch">
          <CycleRepsWheel
            cycleReps={cycleReps}
            targetReps={targetReps}
            onSelectMultiple={onSelectCustomReps}
          />

          <div className="flex flex-col justify-between gap-2 min-w-0">
            {/* Row 1: Play / Pause (~50% width) + Restart */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={moves.length === 0 || awaitingCleanPrompt}
                onClick={isCountingDown || autoNextPending ? onCancelPending : onTogglePlay}
                aria-pressed={isBusy}
                className={`min-h-[44px] px-2.5 sm:px-3 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                  isBusy ? 't-btn-secondary' : 't-btn-primary'
                }`}
                style={{borderRadius: '9999px'}}
              >
                {isBusy ? (
                  <Pause className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{playLabel}</span>
              </button>

              <button
                type="button"
                disabled={!hasStarted}
                onClick={onRestart}
                aria-label="Restart drill set"
                title="Restart drill set"
                className="t-btn-secondary min-w-[44px] min-h-[44px] px-2.5 sm:px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40"
                style={{borderRadius: '9999px'}}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Restart</span>
              </button>
            </div>

            {/* Row 2: Speed slider (0.5–10 MPS, 0.5 step) */}
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <label
                  htmlFor="drill-speed-slider"
                  className="text-[11px] font-semibold t-muted whitespace-nowrap"
                >
                  Speed
                </label>
                <span className="font-mono text-xs font-semibold t-text tabular-nums shrink-0">
                  {formatDrillSpeed(speed)}
                </span>
              </div>
              <input
                id="drill-speed-slider"
                type="range"
                min={DRILL_SPEED_MIN}
                max={DRILL_SPEED_MAX}
                step={DRILL_SPEED_STEP}
                value={sliderValue}
                onChange={ev => onChangeSpeed(Number(ev.target.value))}
                aria-label="Drill speed in moves per second"
                className="pr-bpm-slider w-full min-w-0 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" role="switch" aria-label="Adaptive speed"
                aria-checked={pushMyLimit} onClick={onTogglePushMyLimit}
                className={`min-h-[44px] text-xs font-semibold cursor-pointer ${pushMyLimit ? 't-btn-accent-soft' : 't-well'}`}>
                Adaptive speed
                <span className="block text-[10px]">{pushMyLimit ? 'On · ±10%' : 'Off'}</span>
              </button>
              <button type="button" role="switch" aria-label="Ghost mode"
                aria-checked={ghostMode} onClick={onToggleGhost}
                className={`min-h-[44px] text-xs font-semibold cursor-pointer ${ghostMode ? 't-btn-accent-soft' : 't-well'}`}>
                Ghost mode
                <span className="block text-[10px]">{ghostMode ? `On · ${ghostLevel}/3` : 'Off'}</span>
              </button>
            </div>
            {ghostMode && <p className="t-muted text-[11px]">
              Clean sets hide more moves. Mistakes bring them back.
            </p>}

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={onOpenQueue}
                aria-label={queueCount > 0 ? `Open session cases (${queueCount})` : 'Open session cases'}
                className={`min-h-[44px] px-1.5 sm:px-2 text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap min-w-0 ${
                  queueCount > 0 ? 't-btn-accent-soft' : 't-btn-secondary'
                }`}
                style={{borderRadius: '9999px'}}
              >
                <ListOrdered className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{queueCount > 0 ? `Queue (${queueCount})` : 'Cases'}</span>
              </button>

              <button
                type="button"
                disabled={queueCount === 0}
                onClick={onQueueNext}
                aria-label={
                  queueCount > 0 && activeQueueIndex >= 0
                    ? `Next case ${activeQueueIndex + 1} of ${queueCount}`
                    : 'Next case in queue'
                }
                className="t-btn-secondary min-h-[44px] px-1.5 sm:px-2 text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40 min-w-0"
                style={{borderRadius: '9999px'}}
              >
                <SkipForward className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {queueCount > 0 && activeQueueIndex >= 0
                    ? `${activeQueueIndex + 1}/${queueCount}`
                    : 'Next'}
                </span>
              </button>

              <button
                type="button"
                disabled={!canEndSession}
                onClick={onEndSession}
                aria-label="End session"
                className="t-btn-secondary min-h-[44px] px-1.5 sm:px-2 text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40 min-w-0"
                style={{borderRadius: '9999px'}}
              >
                <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  End<span className="hidden sm:inline"> session</span>
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Rate each completed set */}
        {awaitingCleanPrompt && (
          <div
            role="group"
            aria-label="Was that set clean?"
            className="t-well p-3 space-y-2.5 border rounded-[var(--t-radius-well)]"
            style={{borderColor: 'var(--t-accent)'}}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold t-text">
                <Flame className="w-4 h-4 t-accent shrink-0" aria-hidden="true" />
                <span>Clean?</span>
              </div>
              <span className="font-mono text-[11px] t-muted tabular-nums">
                Played at {formatDrillSpeed(recordedCleanSpeed)}
              </span>
            </div>
            {sliderMovedDuringPrompt && (
              <p className="text-[11px] t-muted">
                Slider changed — recording {formatDrillSpeed(recordedCleanSpeed)}.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onAnswerClean(true)}
                className="t-btn-primary min-h-[44px] px-3 text-xs font-semibold inline-flex flex-col items-center justify-center leading-tight cursor-pointer"
              >
                <span>Clean</span>
                <span className="font-mono text-[10px] opacity-85 tabular-nums">
                  {pushMyLimit && '+10% · '}{formatDrillSpeed(pushMyLimit ? nextYesMps : speed)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onAnswerClean(false)}
                className="t-btn-secondary min-h-[44px] px-3 text-xs font-semibold inline-flex flex-col items-center justify-center leading-tight cursor-pointer"
              >
                <span>Mistake</span>
                <span className="font-mono text-[10px] t-muted tabular-nums">
                  {pushMyLimit && '−10% · '}{formatDrillSpeed(pushMyLimit ? nextNoMps : speed)}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Pause before the next adaptive set */}
        {autoNextPending && !awaitingCleanPrompt && (
          <div
            role="status"
            aria-live="polite"
            className="t-well px-3 py-2.5 flex items-center justify-between gap-2 rounded-[var(--t-radius-well)]"
          >
            <span className="text-xs font-semibold t-accent font-mono tabular-nums">
              Starting next set at {formatDrillSpeed(speed)}…
            </span>
            <button
              type="button"
              onClick={onCancelPending}
              className="t-btn-secondary min-h-[32px] px-2.5 text-[11px] font-semibold cursor-pointer"
            >
              Pause
            </button>
          </div>
        )}

        <p className="text-[11px] t-muted hidden sm:block text-center">
          Always ends back on case state
          {' · '}
          <kbd className="font-mono font-semibold">Space</kbd> play/pause ·{' '}
          <kbd className="font-mono font-semibold">R</kbd> restart
          {awaitingCleanPrompt && (
            <>
              {' · '}
              <kbd className="font-mono font-semibold">Y</kbd>/<kbd className="font-mono font-semibold">N</kbd> grade
            </>
          )}
        </p>
      </div>
    );
  },
);
