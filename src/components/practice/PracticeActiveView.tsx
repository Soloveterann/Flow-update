import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  RotateCcw,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {GROUP_SHORT_LABELS, SLOTS} from '../../data/slots';
import {getTargetSolveSlotCached} from '../../domain/algorithmArchive';
import {
  combineAlgWithAuf,
  combineSetupWithAuf,
  countMoves,
  CROSS_COLORS,
  isRotationless,
  tokenizeMoves,
} from '../../domain/cube';
import {
  ALL_SUBGROUPS_LABEL,
  computePracticeSessionStats,
  DEFAULT_PRACTICE_FILTER,
  formatDurationMs,
  resolvePracticeSolution,
  type PracticeAttemptItem,
  type PracticeCaseItem,
  type PracticeFilter,
  type PracticeStatusFilter,
} from '../../domain/practiceScrambles';
import type {
  AppState,
  AttemptResult,
  CrossColor,
  CubeSequence,
  MaskingMode,
  PracticeOrder,
  SlotName,
} from '../../types';
import {CubeStage} from '../CubeStage';
import {MASKING_OPTIONS} from '../CubeStageControls';

const SLOT_ABBR: Record<SlotName, string> = {
  'Front Right': 'FR',
  'Front Left': 'FL',
  'Back Right': 'BR',
  'Back Left': 'BL',
};

type TimerPhase = 'idle' | 'inspecting' | 'running' | 'stopped';
type HoldState = 'none' | 'holding' | 'ready';
type TimerMode = 'off' | 'timer' | 'inspection';
type StatsView = 'last' | 'best' | 'avg' | 'ao5' | null;

const HOLD_READY_MS = 300;

const SCOPE_OPTIONS: Array<{id: PracticeFilter['scope']; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'core', label: 'Core'},
  {id: 'advanced', label: 'Advanced'},
];

const STATUS_OPTIONS: Array<{id: PracticeStatusFilter; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'unlearned', label: 'To Learn'},
  {id: 'learning', label: 'Learning'},
  {id: 'weak', label: 'Weak / Due'},
];

const TIMER_MODE_OPTIONS: Array<{id: TimerMode; label: string}> = [
  {id: 'off', label: 'Off'},
  {id: 'timer', label: 'Timer'},
  {id: 'inspection', label: '+15s'},
];

function SwitchRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="w-full min-h-[38px] px-2.5 flex items-center justify-between gap-2 text-xs font-semibold rounded-[var(--t-radius-btn)] cursor-pointer t-well"
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors motion-reduce:transition-none"
        style={{
          background: checked
            ? 'var(--t-accent, #3b82f6)'
            : 'color-mix(in srgb, var(--t-text-muted, #64748b) 35%, transparent)',
        }}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </span>
    </button>
  );
}

function isInputFocused(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return true;
  return Boolean(target.closest('[role="dialog"]'));
}

function splitIntoThreeBalancedRows(seq: string): string[][] {
  const tokens = seq.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  if (tokens.length <= 3) return [tokens];

  const base = Math.floor(tokens.length / 3);
  const remainder = tokens.length % 3;
  const rows: string[][] = [];
  let cursor = 0;

  for (let i = 0; i < 3; i += 1) {
    const count = base + (i < remainder ? 1 : 0);
    rows.push(tokens.slice(cursor, cursor + count));
    cursor += count;
  }

  return rows;
}

const SCRAMBLE_GRID_COLS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
  7: 'grid-cols-7',
  8: 'grid-cols-8',
  9: 'grid-cols-9',
  10: 'grid-cols-10',
};

const SCRAMBLE_TOKEN_WIDTH: Record<number, string> = {
  1: 'w-[1ch]',
  2: 'w-[2ch]',
  3: 'w-[3ch]',
};

export interface PracticeActiveViewProps {
  state: AppState;
  item: PracticeCaseItem;
  auf: string;
  displayScramble: string | null;
  scrambleLoading: boolean;
  attempts: PracticeAttemptItem[];
  filter: PracticeFilter;
  subgroupOptions: string[];
  hasActiveFilters: boolean;
  hideCube: boolean;
  onToggleHideCube: (next: boolean) => void;
  onChangeFilter: (next: PracticeFilter) => void;
  onResetFilters: () => void;
  onGrade: (result: AttemptResult, durationMs: number | null, revealed: boolean) => void;
  onDeleteAttempt: (attemptId: string) => void;
  onClearAttempts: () => void;
  onSkip: () => void;
  onOpenCaseDetail: (item: PracticeCaseItem) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onChangeInspectionEnabled: (enabled: boolean) => void;
  onUpdatePracticePrefs: (
    patch: Partial<Pick<AppState['practice'], 'timer' | 'order' | 'randomAuf' | 'strictBlind'>>,
  ) => void;
  onToggleRandomAuf: (enabled: boolean) => void;
  onToggleBlindRecall: (enabled: boolean) => void;
  onCopyText: (text: string) => void;
  cardSerial: number;
}

export function PracticeActiveView({
  state,
  item,
  auf,
  displayScramble,
  scrambleLoading,
  attempts,
  filter,
  subgroupOptions,
  hasActiveFilters,
  hideCube,
  onToggleHideCube,
  onChangeFilter,
  onResetFilters,
  onGrade,
  onDeleteAttempt,
  onClearAttempts,
  onSkip,
  onOpenCaseDetail,
  onChangeMasking,
  onChangeCrossColor,
  onChangeInspectionEnabled,
  onUpdatePracticePrefs,
  onToggleRandomAuf,
  onToggleBlindRecall,
  onCopyText,
  cardSerial,
}: PracticeActiveViewProps) {
  const timerEnabled = Boolean(state.practice.timer);
  const inspectionEnabled = Boolean(state.inspectionEnabled) && timerEnabled;
  const timerMode: TimerMode = !timerEnabled ? 'off' : inspectionEnabled ? 'inspection' : 'timer';
  const randomAuf = Boolean(state.practice.randomAuf);
  const strictBlind = Boolean(state.practice.strictBlind);
  const order: PracticeOrder = state.practice.order === 'random' ? 'random' : 'fixed';
  const [statsView, setStatsView] = useState<StatsView>(null);

  const [revealed, setRevealed] = useState(false);
  const [hintShown, setHintShown] = useState(false);
  const [everRevealed, setEverRevealed] = useState(false);
  const [blindUnmasked, setBlindUnmasked] = useState(false);
  const [hasOrbited, setHasOrbited] = useState(false);
  const [cameraResetSeq, setCameraResetSeq] = useState(0);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const optionsWrapRef = useRef<HTMLDivElement | null>(null);

  // Timer & 15s inspection state (Stackmat-style 300ms hold-to-start)
  const [timerPhase, setTimerPhase] = useState<TimerPhase>('idle');
  const [holdState, setHoldState] = useState<HoldState>('none');
  const [displayMs, setDisplayMs] = useState(0);
  const [inspectionPenalty, setInspectionPenalty] = useState<'none' | '+2' | 'DNF'>('none');
  const [inspectionRemainingMs, setInspectionRemainingMs] = useState(15000);

  const rafRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdStateRef = useRef<HoldState>('none');
  const activePointerIdRef = useRef<number | null>(null);
  const startTsRef = useRef<number>(0);
  const inspectionStartTsRef = useRef<number>(0);
  const finalMsRef = useRef<number | null>(null);

  const cancelRaf = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStateRef.current = 'none';
    activePointerIdRef.current = null;
    setHoldState('none');
  }, []);

  // Close options popover on outside pointer down or Escape
  useEffect(() => {
    if (!optionsOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (optionsWrapRef.current && ev.target instanceof Node && !optionsWrapRef.current.contains(ev.target)) {
        setOptionsOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOptionsOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [optionsOpen]);

  // Reset per-card state cleanly whenever moving to a new card
  useEffect(() => {
    cancelRaf();
    clearHold();
    setRevealed(false);
    setHintShown(false);
    setEverRevealed(false);
    setBlindUnmasked(false);
    setHasOrbited(false);
    setTimerPhase('idle');
    setDisplayMs(0);
    setInspectionPenalty('none');
    setInspectionRemainingMs(15000);
    finalMsRef.current = null;
  }, [item.key, cardSerial, cancelRaf, clearHold]);

  useEffect(
    () => () => {
      cancelRaf();
      clearHold();
    },
    [cancelRaf, clearHold],
  );

  const stopTimer = useCallback(() => {
    cancelRaf();
    const total = performance.now() - startTsRef.current;
    const clamped = Math.max(0, Math.round(total));
    finalMsRef.current = clamped;
    setDisplayMs(clamped);
    setTimerPhase('stopped');
  }, [cancelRaf]);

  const startSolveTimer = useCallback(() => {
    cancelRaf();
    finalMsRef.current = null;
    startTsRef.current = performance.now();
    setDisplayMs(0);
    setTimerPhase('running');
  }, [cancelRaf]);

  const startInspection = useCallback(() => {
    cancelRaf();
    inspectionStartTsRef.current = performance.now();
    setInspectionPenalty('none');
    setInspectionRemainingMs(15000);
    setTimerPhase('inspecting');
  }, [cancelRaf]);

  const resetTimer = useCallback(() => {
    cancelRaf();
    clearHold();
    finalMsRef.current = null;
    setDisplayMs(0);
    setInspectionPenalty('none');
    setInspectionRemainingMs(15000);
    setTimerPhase('idle');
  }, [cancelRaf, clearHold]);

  // Animation loop for running timer or 15s inspection countdown
  useEffect(() => {
    if (timerPhase !== 'running' && timerPhase !== 'inspecting') {
      cancelRaf();
      return;
    }
    const tick = () => {
      const now = performance.now();
      if (timerPhase === 'running') {
        setDisplayMs(now - startTsRef.current);
      } else {
        const elapsed = now - inspectionStartTsRef.current;
        setInspectionRemainingMs(15000 - elapsed);
        if (elapsed >= 17000) setInspectionPenalty('DNF');
        else if (elapsed >= 15000) setInspectionPenalty('+2');
        else setInspectionPenalty('none');
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return cancelRaf;
  }, [timerPhase, cancelRaf]);

  const beginHold = useCallback(() => {
    clearHold();
    holdStateRef.current = 'holding';
    setHoldState('holding');
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      holdStateRef.current = 'ready';
      setHoldState('ready');
    }, HOLD_READY_MS);
  }, [clearHold]);

  const handlePadPointerDown = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      if (timerPhase === 'running') {
        stopTimer();
        return;
      }
      if (inspectionEnabled && (timerPhase === 'idle' || timerPhase === 'stopped')) {
        startInspection();
        return;
      }
      activePointerIdRef.current = ev.pointerId;
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {
        // Safe fallback on environments without pointer capture
      }
      beginHold();
    },
    [timerPhase, inspectionEnabled, stopTimer, startInspection, beginHold],
  );

  const handlePadPointerUp = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== null && ev.pointerId !== activePointerIdRef.current) return;
      const wasReady = holdStateRef.current === 'ready';
      clearHold();
      if (wasReady && timerPhase !== 'running') {
        startSolveTimer();
      }
    },
    [clearHold, timerPhase, startSolveTimer],
  );

  const handlePadPointerCancel = useCallback(() => {
    clearHold();
  }, [clearHold]);

  const handleToggleReveal = useCallback(() => {
    setRevealed(prev => {
      const next = !prev;
      if (next) {
        setEverRevealed(true);
        setBlindUnmasked(true);
      }
      return next;
    });
  }, []);

  const handleHintClick = useCallback(() => {
    setHintShown(true);
    setEverRevealed(true);
    setBlindUnmasked(true);
  }, []);

  const handleGradeClick = useCallback(
    (result: AttemptResult) => {
      let durationMs: number | null = null;
      if (timerEnabled) {
        if (timerPhase === 'running') {
          durationMs = Math.max(0, Math.round(performance.now() - startTsRef.current));
          cancelRaf();
        } else if (finalMsRef.current !== null) {
          durationMs = finalMsRef.current;
        }
      }
      const effectiveResult: AttemptResult =
        result === 'correct' && (hintShown || everRevealed) ? 'assisted' : result;
      onGrade(effectiveResult, durationMs, everRevealed);
    },
    [timerEnabled, timerPhase, cancelRaf, onGrade, hintShown, everRevealed],
  );

  // Keyboard shortcuts: Space mirrors hold-300ms-to-start / tap-to-stop, R toggles inline solution
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || isInputFocused(ev.target)) return;
      if (optionsOpen) return;

      if (ev.code === 'Space' && timerEnabled) {
        ev.preventDefault();
        if (timerPhase === 'running') {
          stopTimer();
        } else if (inspectionEnabled && (timerPhase === 'idle' || timerPhase === 'stopped')) {
          startInspection();
        } else if (holdStateRef.current === 'none') {
          beginHold();
        }
        return;
      }

      if (ev.key === 'r' || ev.key === 'R') {
        ev.preventDefault();
        handleToggleReveal();
      }
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.code !== 'Space' || !timerEnabled) return;
      if (holdStateRef.current === 'none') return;
      ev.preventDefault();
      const wasReady = holdStateRef.current === 'ready';
      clearHold();
      if (wasReady && timerPhase !== 'running') {
        startSolveTimer();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    optionsOpen,
    timerEnabled,
    timerPhase,
    inspectionEnabled,
    stopTimer,
    startInspection,
    beginHold,
    clearHold,
    startSolveTimer,
    handleToggleReveal,
  ]);

  const handleTimerModeChange = (mode: TimerMode) => {
    resetTimer();
    if (mode === 'off') {
      onUpdatePracticePrefs({timer: false});
      onChangeInspectionEnabled(false);
    } else if (mode === 'timer') {
      onUpdatePracticePrefs({timer: true});
      onChangeInspectionEnabled(false);
    } else {
      onUpdatePracticePrefs({timer: true});
      onChangeInspectionEnabled(true);
    }
  };

  const handleToggleSlot = (slot: SlotName) => {
    const exists = filter.slots.includes(slot);
    if (exists) {
      if (filter.slots.length <= 1) return;
      onChangeFilter({...filter, slots: filter.slots.filter(s => s !== slot)});
    } else {
      onChangeFilter({...filter, slots: [...filter.slots, slot]});
    }
  };

  const baseAlg = useMemo(() => resolvePracticeSolution(item, state), [item, state]);
  const isPreferredOverride = Boolean(
    typeof state.preferred?.[item.key] === 'string' &&
      state.preferred[item.key].trim().length > 0 &&
      state.preferred[item.key].trim() !== item.solvingAlgorithm,
  );

  const canonicalSetup = useMemo(() => combineSetupWithAuf(item.scrambleSetup, auf), [item.scrambleSetup, auf]);
  const displayAlg = useMemo(() => combineAlgWithAuf(baseAlg, auf), [baseAlg, auf]);
  const solveMoves = useMemo(() => tokenizeMoves(displayAlg), [displayAlg]);
  const moveCount = useMemo(() => countMoves(solveMoves), [solveMoves]);
  const rotationless = useMemo(() => isRotationless(displayAlg), [displayAlg]);
  const hintCount = solveMoves.length <= 4 ? Math.min(2, solveMoves.length) : 3;
  const hintPreview = useMemo(() => solveMoves.slice(0, hintCount).join(' '), [solveMoves, hintCount]);
  const hintHasMore = hintCount < solveMoves.length;
  const scrambleRows = useMemo(
    () => (displayScramble ? splitIntoThreeBalancedRows(displayScramble) : []),
    [displayScramble],
  );
  const maxScrambleCols = useMemo(
    () => scrambleRows.reduce((max, row) => Math.max(max, row.length), 1),
    [scrambleRows],
  );
  const maxTokenLen = useMemo(
    () => scrambleRows.reduce((max, row) => row.reduce((m, tok) => Math.max(m, tok.length), max), 1),
    [scrambleRows],
  );
  const scrambleGridColsClass = SCRAMBLE_GRID_COLS[Math.min(maxScrambleCols, 10)] ?? 'grid-cols-6';
  const scrambleTokenWidthClass = SCRAMBLE_TOKEN_WIDTH[Math.min(maxTokenLen, 3)] ?? 'w-[3ch]';

  const focusSlots = useMemo(
    () => getTargetSolveSlotCached(canonicalSetup, item.slot, displayAlg),
    [canonicalSetup, item.slot, displayAlg],
  );

  // Cube preview ALWAYS displays the exact same F2L state as the disguised scramble,
  // with fixed compact height and NO expanding playback deck.
  const cubeSequence = useMemo<CubeSequence>(
    () => ({
      id: cardSerial + 1,
      base: displayScramble || canonicalSetup,
      moves: [],
      autoPlay: false,
    }),
    [cardSerial, displayScramble, canonicalSetup],
  );

  const sessionStats = useMemo(() => computePracticeSessionStats(attempts), [attempts]);

  const inspectionSeconds = Math.max(0, Math.ceil(inspectionRemainingMs / 1000));
  const inspectionColorClass =
    inspectionPenalty === 'DNF' || inspectionRemainingMs <= 3000
      ? 'text-red-500'
      : inspectionRemainingMs <= 7000
        ? 'text-amber-500'
        : '';

  const showBlindOverlay = strictBlind && !blindUnmasked && !revealed;

  return (
    <div className="pr-active-screen max-w-lg mx-auto w-full">
      {/* Compact top bar: case badge + live stats + Options popover */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="px-2.5 py-1 text-xs font-bold rounded-[var(--t-radius-btn)] t-btn-accent-soft shrink-0">
            {item.label}
          </span>
          <span className="t-well px-2 py-1 text-xs font-semibold shrink-0">{SLOT_ABBR[item.slot]}</span>
          {auf && (
            <span className="t-well px-2 py-1 text-xs font-semibold shrink-0">AUF {auf}</span>
          )}
          <span className="text-xs font-medium t-muted truncate">
            {attempts.length > 0
              ? `${attempts.length} done · ${sessionStats.accuracyPct}% acc`
              : item.subgroup}
          </span>
        </div>

        <div className="relative shrink-0" ref={optionsWrapRef}>
          <button
            type="button"
            onClick={() => setOptionsOpen(v => !v)}
            aria-expanded={optionsOpen}
            aria-haspopup="menu"
            aria-label="Practice options and filters"
            className={`min-h-[44px] px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              hasActiveFilters || randomAuf || strictBlind || hideCube ? 't-btn-accent-soft' : 't-btn-secondary'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Options</span>
          </button>

          {optionsOpen && (
            <div
              role="menu"
              aria-label="Practice options"
              className="t-card absolute right-0 top-full mt-2 w-[min(92vw,310px)] max-h-[75dvh] overflow-y-auto p-3.5 z-40 space-y-3.5 shadow-xl"
            >
              {/* Scope selector: All / Core / Advanced (no counts) */}
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">Cases</span>
                <div role="radiogroup" aria-label="Case set" className="t-well p-1 grid grid-cols-3 gap-1">
                  {SCOPE_OPTIONS.map(opt => {
                    const active = filter.scope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          onChangeFilter({
                            ...filter,
                            scope: opt.id,
                            subgroup: ALL_SUBGROUPS_LABEL,
                          })
                        }
                        className={`min-h-[34px] px-2 text-xs font-semibold rounded-[calc(var(--t-radius-btn)-2px)] cursor-pointer ${
                          active ? 't-btn-primary' : 't-muted'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Status selector (single home for Weak / Due) */}
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">Status</span>
                <div className="grid grid-cols-2 gap-1">
                  {STATUS_OPTIONS.map(opt => {
                    const active = filter.status === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeFilter({...filter, status: opt.id})}
                        className={`min-h-[34px] px-2 text-xs font-semibold rounded-[var(--t-radius-btn)] cursor-pointer ${
                          active ? 't-btn-primary' : 't-well'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Combined Timer switch */}
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">Timer</span>
                <div role="radiogroup" aria-label="Timer mode" className="t-well p-1 grid grid-cols-3 gap-1">
                  {TIMER_MODE_OPTIONS.map(opt => {
                    const active = timerMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handleTimerModeChange(opt.id)}
                        className={`min-h-[34px] px-2 text-xs font-semibold rounded-[calc(var(--t-radius-btn)-2px)] cursor-pointer ${
                          active ? 't-btn-primary' : 't-muted'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Order + sliding switches */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide t-muted">Order</span>
                  <div role="radiogroup" aria-label="Case order" className="t-well p-0.5 grid grid-cols-2 gap-0.5">
                    {([
                      {id: 'fixed', label: 'Fixed'},
                      {id: 'random', label: 'Shuffle'},
                    ] as const).map(opt => {
                      const active = order === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onUpdatePracticePrefs({order: opt.id})}
                          className={`min-h-[32px] px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 rounded-[calc(var(--t-radius-btn)-2px)] cursor-pointer ${
                            active ? 't-btn-primary' : 't-muted'
                          }`}
                        >
                          {opt.id === 'random' && <Shuffle className="w-3 h-3" aria-hidden="true" />}
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SwitchRow
                  label="Random AUF"
                  checked={randomAuf}
                  onToggle={() => onToggleRandomAuf(!randomAuf)}
                />

                <SwitchRow
                  label="Blind recall"
                  checked={strictBlind}
                  onToggle={() => {
                    const next = !strictBlind;
                    if (next) setBlindUnmasked(false);
                    onToggleBlindRecall(next);
                  }}
                />

                <SwitchRow
                  label="Hide 3D cube"
                  checked={hideCube}
                  onToggle={() => onToggleHideCube(!hideCube)}
                />
              </div>

              {/* Collapsible extra filters */}
              <div className="pt-2 border-t space-y-2.5" style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}>
                <button
                  type="button"
                  aria-expanded={moreFiltersOpen}
                  onClick={() => setMoreFiltersOpen(prev => !prev)}
                  className="w-full flex items-center justify-between text-[11px] font-semibold t-muted cursor-pointer"
                >
                  <span>More filters</span>
                  {moreFiltersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {moreFiltersOpen && (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label htmlFor="practice-opt-subgroup" className="block text-[10px] font-semibold uppercase tracking-wide t-muted">
                        Subgroup
                      </label>
                      <select
                        id="practice-opt-subgroup"
                        value={filter.subgroup}
                        onChange={ev => onChangeFilter({...filter, subgroup: ev.target.value})}
                        className="t-input w-full min-h-[38px] px-2.5 text-xs font-medium"
                      >
                        {subgroupOptions.map(grp => (
                          <option key={grp} value={grp}>
                            {grp === ALL_SUBGROUPS_LABEL ? 'All subgroups' : GROUP_SHORT_LABELS[grp] || grp}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">Slots</span>
                      <div className="grid grid-cols-4 gap-1">
                        {SLOTS.map(slot => {
                          const active = filter.slots.includes(slot);
                          return (
                            <button
                              key={slot}
                              type="button"
                              aria-pressed={active}
                              onClick={() => handleToggleSlot(slot)}
                              className={`min-h-[34px] text-[11px] font-semibold rounded-[var(--t-radius-btn)] cursor-pointer ${
                                active ? 't-btn-accent-soft' : 't-well opacity-60'
                              }`}
                            >
                              {SLOT_ABBR[slot]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">Masking</span>
                      <div className="grid grid-cols-2 gap-1">
                        {MASKING_OPTIONS.map(m => {
                          const active = state.maskingMode === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => onChangeMasking(m.id)}
                              className={`min-h-[32px] px-2 text-[11px] font-semibold rounded-[var(--t-radius-btn)] cursor-pointer ${
                                active ? 't-btn-primary' : 't-well'
                              }`}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">Cross color</span>
                      <div className="grid grid-cols-6 gap-1">
                        {(Object.keys(CROSS_COLORS) as CrossColor[]).map(cId => {
                          const info = CROSS_COLORS[cId];
                          const active = state.crossColor === cId;
                          return (
                            <button
                              key={cId}
                              type="button"
                              title={info.label}
                              aria-label={`${info.label} cross`}
                              aria-pressed={active}
                              onClick={() => onChangeCrossColor(cId)}
                              className={`h-8 rounded-[var(--t-radius-btn)] border flex items-center justify-center cursor-pointer ${
                                active ? 'ring-2 ring-[var(--t-accent)] border-transparent' : 'border-black/15'
                              }`}
                              style={{backgroundColor: info.swatch}}
                            />
                          );
                        })}
                      </div>
                    </div>

                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={onResetFilters}
                        className="t-btn-secondary w-full min-h-[36px] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset filters</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Unified scramble + compact orbitable 3D cube card */}
      <section className="t-card p-1.5 flex items-stretch gap-2">
        <div className="flex-1 min-w-0 px-0.5 py-0.5 flex flex-col justify-between gap-1.5">
          <div className="t-well w-full px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-[var(--t-radius-btn)] font-mono text-[11.5px] sm:text-[13.5px] font-bold tracking-normal select-all leading-tight space-y-0.5 overflow-x-auto">
            {scrambleLoading || !displayScramble ? (
              <span className="t-muted font-medium text-xs">Generating scramble…</span>
            ) : (
              scrambleRows.map((row, rowIdx) => (
                <div key={rowIdx} className={`grid ${scrambleGridColsClass} gap-x-0.5 w-full items-center`}>
                  {row.map((move, moveIdx) => (
                    <span
                      key={moveIdx}
                      className={`justify-self-center inline-block ${scrambleTokenWidthClass} text-left whitespace-nowrap`}
                    >
                      {move}
                    </span>
                  ))}
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-3 gap-1 w-full">
            <button
              type="button"
              disabled={!displayScramble}
              onClick={() => displayScramble && onCopyText(displayScramble)}
              aria-label="Copy scramble"
              className="t-btn-secondary w-full h-6 min-h-0 px-1.5 text-[10px] font-semibold leading-none whitespace-nowrap inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
            >
              <Copy className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span>Copy</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCaseDetail(item)}
              aria-label={`Open ${item.label} walkthrough`}
              className="t-btn-secondary w-full h-6 min-h-0 px-1.5 text-[10px] font-semibold leading-none whitespace-nowrap inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span>Case</span>
            </button>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Next case"
              className="t-btn-secondary w-full h-6 min-h-0 px-1.5 text-[10px] font-semibold leading-none whitespace-nowrap inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <SkipForward className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>

        {!hideCube && (
          <div className="w-[108px] sm:w-[136px] shrink-0">
            <CubeStage
              activeSlot={item.slot}
              crossColor={state.crossColor}
              maskingMode={state.maskingMode}
              focusSlots={focusSlots}
              sequence={cubeSequence}
              speed={1}
              heightClass="h-[108px] sm:h-[136px]"
              hideControlsBar
              showActiveSlotLabel={false}
              hideOrbitHint
              onChangeMasking={onChangeMasking}
              onChangeCrossColor={onChangeCrossColor}
              disableSpacePlay={timerEnabled}
              enableKeyboardMoves={false}
              onUserOrbit={() => setHasOrbited(true)}
              resetCameraSignal={`${item.key}-${cardSerial}-${cameraResetSeq}`}
              overlay={
                showBlindOverlay ? (
                  <div
                    className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 p-2 text-center rounded-[inherit]"
                    style={{
                      background: 'color-mix(in srgb, var(--t-surface-solid, #0b0d12) 86%, transparent)',
                      backdropFilter: 'blur(14px)',
                    }}
                  >
                    <EyeOff className="w-4 h-4 t-muted" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => setBlindUnmasked(true)}
                      className="t-btn-secondary h-7 min-h-0 px-2 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3 h-3" aria-hidden="true" />
                      <span>Reveal</span>
                    </button>
                  </div>
                ) : hasOrbited ? (
                  <button
                    type="button"
                    onPointerDown={ev => ev.stopPropagation()}
                    onPointerUp={ev => ev.stopPropagation()}
                    onClick={ev => {
                      ev.stopPropagation();
                      setCameraResetSeq(seq => seq + 1);
                      setHasOrbited(false);
                    }}
                    aria-label="Reset cube view"
                    title="Reset cube view"
                    className="t-btn-secondary absolute top-1.5 right-1.5 z-20 w-6 h-6 min-h-0 p-0 inline-flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  </button>
                ) : undefined
              }
            />
          </div>
        )}
      </section>

      {/* Focused single-column trainer controls */}
      <div className="w-full">
        {/* Timer, compact inline Show Solution strip, and self-grading */}
        <section className="t-card pr-drill-card">
          {timerEnabled && (
            <div className="space-y-2">
              <div
                role="button"
                tabIndex={0}
                aria-label={
                  timerPhase === 'running'
                    ? 'Stop timer'
                    : inspectionEnabled && (timerPhase === 'idle' || timerPhase === 'stopped')
                      ? 'Tap to start 15 second inspection'
                      : 'Hold to arm timer, release to start'
                }
                onPointerDown={handlePadPointerDown}
                onPointerUp={handlePadPointerUp}
                onPointerCancel={handlePadPointerCancel}
                onLostPointerCapture={handlePadPointerCancel}
                className={`t-well relative py-4 px-3 text-center space-y-1 select-none touch-none cursor-pointer border transition-colors ${
                  holdState === 'ready'
                    ? 'border-emerald-500/80 ring-1 ring-emerald-500/40'
                    : holdState === 'holding'
                      ? 'border-amber-500/70'
                      : 'border-transparent'
                }`}
              >
                {(timerPhase === 'stopped' || timerPhase === 'inspecting') && (
                  <button
                    type="button"
                    onPointerDown={ev => ev.stopPropagation()}
                    onPointerUp={ev => ev.stopPropagation()}
                    onClick={ev => {
                      ev.stopPropagation();
                      resetTimer();
                    }}
                    aria-label="Reset timer"
                    title="Reset timer"
                    className="t-btn-secondary absolute top-2 right-2 w-7 h-7 inline-flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}

                <div
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    holdState === 'ready'
                      ? 'text-emerald-500'
                      : holdState === 'holding'
                        ? 'text-amber-500'
                        : 't-muted'
                  }`}
                >
                  {holdState === 'ready'
                    ? 'Release to start'
                    : holdState === 'holding'
                      ? 'Hold…'
                      : timerPhase === 'inspecting'
                        ? inspectionPenalty !== 'none'
                          ? `Inspection (${inspectionPenalty})`
                          : 'Inspection · hold to start'
                        : timerPhase === 'running'
                          ? 'Solving · tap to stop'
                          : timerPhase === 'stopped'
                            ? 'Recorded · hold to restart'
                            : inspectionEnabled
                              ? 'Tap to inspect'
                              : 'Hold to start'}
                </div>

                <div
                  className={`font-mono text-4xl sm:text-5xl font-bold tabular-nums tracking-tight transition-colors ${
                    holdState === 'ready'
                      ? 'text-emerald-500'
                      : holdState === 'holding'
                        ? 'text-amber-500'
                        : timerPhase === 'inspecting'
                          ? inspectionColorClass
                          : ''
                  }`}
                  aria-live="off"
                >
                  {timerPhase === 'inspecting' && holdState === 'none'
                    ? inspectionPenalty === 'DNF'
                      ? 'DNF'
                      : inspectionPenalty === '+2'
                        ? '+2'
                        : `${inspectionSeconds}s`
                    : formatDurationMs(displayMs)}
                </div>

                <p className="text-[11px] t-muted hidden sm:block">
                  Hold box or <kbd className="font-mono font-semibold">Space</kbd> to start · tap to stop
                </p>
              </div>

              <div className={`grid gap-1.5 text-center ${sessionStats.ao5Ms !== null ? 'grid-cols-4' : 'grid-cols-3'}`}>
                {([
                  {id: 'last', label: 'Last', value: sessionStats.lastMs},
                  {id: 'best', label: 'Best', value: sessionStats.bestMs},
                  {id: 'avg', label: 'Avg', value: sessionStats.avgMs},
                  ...(sessionStats.ao5Ms !== null
                    ? [{id: 'ao5' as const, label: 'Ao5', value: sessionStats.ao5Ms}]
                    : []),
                ] as Array<{id: Exclude<StatsView, null>; label: string; value: number | null}>).map(stat => {
                  const active = statsView === stat.id;
                  return (
                    <button
                      key={stat.id}
                      type="button"
                      aria-expanded={active}
                      onClick={() => setStatsView(prev => (prev === stat.id ? null : stat.id))}
                      className={`py-1.5 px-1 rounded-[var(--t-radius-btn)] cursor-pointer transition-colors ${
                        active ? 't-btn-accent-soft' : 't-well'
                      }`}
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-wide t-muted">{stat.label}</div>
                      <div className="font-mono text-xs font-bold tabular-nums">{formatDurationMs(stat.value)}</div>
                    </button>
                  );
                })}
              </div>

              {statsView !== null && (() => {
                const timed = attempts
                  .map((a, idx) => ({attempt: a, key: a.id ?? String(idx)}))
                  .filter(entry => typeof entry.attempt.durationMs === 'number');
                const reversed = [...timed].reverse();
                const lastKey = timed.length > 0 ? timed[timed.length - 1].key : null;
                const bestKey =
                  timed.length > 0
                    ? timed.reduce((best, cur) =>
                        (cur.attempt.durationMs ?? Infinity) < (best.attempt.durationMs ?? Infinity) ? cur : best,
                      ).key
                    : null;
                const ao5Keys = new Set(reversed.slice(0, 5).map(e => e.key));
                const heading =
                  statsView === 'last'
                    ? 'Latest solve'
                    : statsView === 'best'
                      ? 'Best solve'
                      : statsView === 'ao5'
                        ? 'Last 5 solves'
                        : `Recent solves (${timed.length})`;

                return (
                  <div className="t-well p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold t-muted">{heading}</span>
                      <div className="flex items-center gap-1.5">
                        {attempts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onClearAttempts();
                              setStatsView(null);
                            }}
                            className="t-btn-secondary h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Clear stats</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setStatsView(null)}
                          aria-label="Close recent solves"
                          className="t-btn-secondary w-7 h-7 inline-flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {reversed.length === 0 ? (
                      <p className="text-xs t-muted text-center py-2">No timed solves yet.</p>
                    ) : (
                      <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                        {reversed.slice(0, 20).map(({attempt, key}) => {
                          const highlighted =
                            (statsView === 'last' && key === lastKey) ||
                            (statsView === 'best' && key === bestKey) ||
                            (statsView === 'ao5' && ao5Keys.has(key));
                          return (
                            <div
                              key={key}
                              className={`flex items-center justify-between gap-2 px-2 py-1 rounded-[var(--t-radius-btn)] text-xs ${
                                highlighted ? 't-btn-accent-soft' : ''
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold truncate">{attempt.label}</span>
                                <span className="text-[10px] t-muted shrink-0">{SLOT_ABBR[attempt.slot]}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono font-bold tabular-nums">
                                  {formatDurationMs(attempt.durationMs)}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Remove ${attempt.label} solve`}
                                  onClick={() => onDeleteAttempt(key)}
                                  className="p-1 rounded hover:opacity-80 t-muted cursor-pointer"
                                >
                                  <X className="w-3 h-3" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Show Solution button + compact inline strip (hidden on mobile until Hint or Show Solution) */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={handleToggleReveal}
              aria-expanded={revealed}
              className="t-btn-secondary w-full min-h-[42px] px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {revealed ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
              <span>{revealed ? 'Hide Solution' : 'Show Solution'}</span>
            </button>

            <div
              className={`t-well min-h-[48px] px-3 py-2 items-center justify-between gap-2 ${
                revealed || hintShown ? 'flex' : 'hidden sm:flex'
              }`}
              aria-live="polite"
            >
              {revealed ? (
                <>
                  <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <code className="font-mono text-xs sm:text-sm font-bold break-words">{displayAlg}</code>
                    <span className="text-[11px] font-medium t-muted whitespace-nowrap">
                      {moveCount}m{rotationless ? ' · rot-free' : ''}{isPreferredOverride ? ' · pref' : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCopyText(displayAlg)}
                    aria-label="Copy solution"
                    title="Copy solution"
                    className="t-btn-secondary min-w-[34px] min-h-[34px] inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </>
              ) : hintShown ? (
                <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wide t-muted shrink-0">Hint</span>
                  <code className="font-mono text-xs sm:text-sm font-bold break-words">
                    {hintPreview}
                    {hintHasMore ? ' …' : ''}
                  </code>
                </div>
              ) : (
                <span className="text-xs t-muted w-full text-center">
                  Press <kbd className="font-mono font-semibold">R</kbd> or click Show Solution
                </span>
              )}
            </div>
          </div>

          {/* Self-grade actions + real progressive Hint reveal */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleGradeClick('correct')}
              className="t-btn-primary min-h-[44px] px-2 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Got It</span>
            </button>
            <button
              type="button"
              disabled={revealed || hintShown}
              onClick={handleHintClick}
              aria-pressed={hintShown}
              className={`min-h-[44px] px-2 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                hintShown ? 't-btn-accent-soft' : 't-btn-secondary'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{hintShown ? 'Hinted' : 'Hint'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleGradeClick('incorrect')}
              className="t-btn-secondary min-h-[44px] px-2 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Missed</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
