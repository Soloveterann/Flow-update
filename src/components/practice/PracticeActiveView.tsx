import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Infinity as InfinityIcon,
  RotateCcw,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Target,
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
  formatDurationMs,
  resolvePracticeSolution,
  type PracticeAttemptItem,
  type PracticeCaseItem,
  type PracticeFilter,
  type PracticeStatusFilter,
} from '../../domain/practiceScrambles';
import {DEFAULT_SLOW_SOLVE_MS, getCaseSlowThresholdMs} from '../../domain/srs';
import type {
  AppState,
  AttemptResult,
  CrossColor,
  CubeSequence,
  DrillPrefs,
  DrillQueueItem,
  MaskingMode,
  PracticeOrder,
  SlotName,
} from '../../types';
import {
  generateFullWcaScramble,
  SCRAMBLE_LENGTH_OPTIONS,
  type MetronomePreviewMode,
  type ScrambleLength,
} from '../../domain/metronome';
import {useAlgorithmArchive} from '../../hooks/useAlgorithmArchive';
import {useMetronome} from '../../hooks/useMetronome';
import {usePracticeDrill} from '../../hooks/usePracticeDrill';
import {CubeStage} from '../CubeStage';
import {MASKING_OPTIONS} from '../CubeStageControls';
import {PracticeDrillModals, PracticeDrillSection} from './PracticeDrillSection';
import {PracticeMetronomePanel} from './PracticeMetronomePanel';
import {WcaCubeNet} from './WcaCubeNet';

export type PracticeDeckMode = 'trainer' | 'drill' | 'metronome';

const SLOT_ABBR: Record<SlotName, string> = {
  'Front Right': 'FR',
  'Front Left': 'FL',
  'Back Right': 'BR',
  'Back Left': 'BL',
};

type TimerPhase = 'idle' | 'inspecting' | 'recognizing' | 'running' | 'stopped';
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

const PREVIEW_MODE_OPTIONS: Array<{id: MetronomePreviewMode; label: string}> = [
  {id: '3d', label: '3D Cube'},
  {id: 'net', label: 'Cube Net'},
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



export interface PracticeActiveViewProps {
  state: AppState;
  deckMode: PracticeDeckMode;
  onChangeDeckMode: (next: PracticeDeckMode) => void;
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
  onGrade: (
    result: AttemptResult,
    durationMs: number | null,
    revealed: boolean,
    stayOnCard?: boolean,
    timing?: {recognitionMs?: number | null; executionMs?: number | null},
  ) => void;
  onRecordTimedSolve?: (
    result: AttemptResult,
    durationMs: number,
    revealed: boolean,
    timing?: {recognitionMs?: number | null; executionMs?: number | null},
  ) => string | null;
  onUpdateAttemptResult?: (
    attemptId: string,
    result: AttemptResult,
    stayOnCard?: boolean,
  ) => void;
  onDeleteAttempt: (attemptId: string) => void;
  onClearAttempts: () => void;
  onSkip: () => void;
  onOpenCaseDetail: (item: PracticeCaseItem) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onChangeInspectionEnabled: (enabled: boolean) => void;
  onUpdatePracticePrefs: (
    patch: Partial<
      Pick<AppState['practice'], 'timer' | 'order' | 'randomAuf' | 'strictBlind' | 'recognitionTiming'>
    >,
  ) => void;
  onToggleRandomAuf: (enabled: boolean) => void;
  onToggleBlindRecall: (enabled: boolean) => void;
  onRecordDrillBestSpeed: (alg: string, mps: number) => void;
  onRecordDrillReps: (alg: string, reps: number) => void;
  onUpdateDrillPrefs: (patch: Partial<DrillPrefs>) => void;
  onSetDrillQueue: (nextQueue: DrillQueueItem[]) => void;
  allLibraryItems: PracticeCaseItem[];
  onJumpToLibraryItem: (itemKey: string) => void;
  onCopyText: (text: string) => void;
  cardSerial: number;
}

export function PracticeActiveView({
  state,
  deckMode,
  onChangeDeckMode,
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
  onRecordTimedSolve,
  onUpdateAttemptResult,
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
  onRecordDrillBestSpeed,
  onRecordDrillReps,
  onUpdateDrillPrefs,
  onSetDrillQueue,
  allLibraryItems,
  onJumpToLibraryItem,
  onCopyText,
  cardSerial,
}: PracticeActiveViewProps) {
  const {archive} = useAlgorithmArchive(true);
  const timerEnabled = Boolean(state.practice.timer);
  const inspectionEnabled = Boolean(state.inspectionEnabled) && timerEnabled;
  const recognitionTiming = Boolean(state.practice.recognitionTiming);
  const timerMode: TimerMode = !timerEnabled ? 'off' : inspectionEnabled ? 'inspection' : 'timer';
  const randomAuf = Boolean(state.practice.randomAuf);
  const strictBlind = Boolean(state.practice.strictBlind);
  const order: PracticeOrder = state.practice.order === 'random' ? 'random' : 'fixed';
  const [statsView, setStatsView] = useState<StatsView>(null);
  const metronome = useMetronome();
  const [fullScramble, setFullScramble] = useState<string>(() =>
    generateFullWcaScramble(metronome.prefs.scrambleLength),
  );
  const [fullScrambleSerial, setFullScrambleSerial] = useState(0);
  const isMetronomeMode = deckMode === 'metronome';
  const isDrillActive = deckMode === 'drill';

  const baseAlg = useMemo(
    () => resolvePracticeSolution(item, {preferred: state.preferred, algMeta: state.algMeta}),
    [item, state.preferred, state.algMeta],
  );

  const drill = usePracticeDrill({
    active: isDrillActive,
    hideCube,
    item,
    baseAlg,
    archive,
    preferred: state.preferred,
    custom: state.custom,
    algMeta: state.algMeta,
    drillBestSpeeds: state.drillBestSpeeds,
    drillPrefs: state.drillPrefs,
    drillQueue: state.drillQueue,
    onRecordDrillBestSpeed,
    onRecordDrillReps,
    onUpdateDrillPrefs,
    onSetDrillQueue,
    onJumpToLibraryItem,
  });

  const handleNewFullScramble = useCallback(
    (lengthOverride?: ScrambleLength) => {
      const targetLength = lengthOverride ?? metronome.prefs.scrambleLength;
      setFullScramble(generateFullWcaScramble(targetLength));
      setFullScrambleSerial(prev => prev + 1);
      setHasOrbited(false);
    },
    [metronome.prefs.scrambleLength],
  );

  const handleChangeScrambleLength = useCallback(
    (length: ScrambleLength) => {
      metronome.setScrambleLength(length);
      handleNewFullScramble(length);
    },
    [metronome.setScrambleLength, handleNewFullScramble],
  );

  const [revealed, setRevealed] = useState(false);
  const [revealedMoveCount, setRevealedMoveCount] = useState(0);
  const [everRevealed, setEverRevealed] = useState(false);
  const [blindUnmasked, setBlindUnmasked] = useState(false);
  const [hasOrbited, setHasOrbited] = useState(false);
  const [cameraResetSeq, setCameraResetSeq] = useState(0);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const optionsWrapRef = useRef<HTMLDivElement | null>(null);

  // Timer & 15s inspection state (Stackmat-style 300ms hold-to-start + optional 2-tap recognition timing)
  const [timerPhase, setTimerPhase] = useState<TimerPhase>('idle');
  const [holdState, setHoldState] = useState<HoldState>('none');
  const [displayMs, setDisplayMs] = useState(0);
  const [recognitionMs, setRecognitionMs] = useState<number | null>(null);
  const [executionMs, setExecutionMs] = useState<number | null>(null);
  const [lastStoppedMs, setLastStoppedMs] = useState<number | null>(null);
  const [lastMissed, setLastMissed] = useState(false);
  const [inspectionPenalty, setInspectionPenalty] = useState<'none' | '+2' | 'DNF'>('none');
  const [inspectionRemainingMs, setInspectionRemainingMs] = useState(15000);

  const rafRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdStateRef = useRef<HoldState>('none');
  const activePointerIdRef = useRef<number | null>(null);
  const startTsRef = useRef<number>(0);
  const execStartTsRef = useRef<number>(0);
  const recognitionMsRef = useRef<number | null>(null);
  const executionMsRef = useRef<number | null>(null);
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
    setRevealedMoveCount(0);
    setEverRevealed(false);
    setBlindUnmasked(false);
    setHasOrbited(false);
    setTimerPhase('idle');
    setDisplayMs(0);
    setRecognitionMs(null);
    setExecutionMs(null);
    setLastStoppedMs(null);
    setLastMissed(false);
    setInspectionPenalty('none');
    setInspectionRemainingMs(15000);
    drill.resetOnCardChange();
    finalMsRef.current = null;
    recognitionMsRef.current = null;
    executionMsRef.current = null;
    pendingAttemptIdRef.current = null;
  }, [item.key, cardSerial, cancelRaf, clearHold, drill.resetOnCardChange]);

  useEffect(
    () => () => {
      cancelRaf();
      clearHold();
    },
    [cancelRaf, clearHold],
  );

  const pendingAttemptIdRef = useRef<string | null>(null);
  const revealedMoveCountRef = useRef(0);
  const everRevealedRef = useRef(false);

  revealedMoveCountRef.current = revealedMoveCount;
  everRevealedRef.current = everRevealed;

  const caseSlowThresholdMs = useMemo(
    () =>
      item.kind === 'core' && item.caseNo !== null
        ? getCaseSlowThresholdMs(state.history, item.caseNo)
        : DEFAULT_SLOW_SOLVE_MS,
    [item.kind, item.caseNo, state.history],
  );

  const lockRecognition = useCallback(() => {
    const now = performance.now();
    const rec = Math.max(0, Math.round(now - startTsRef.current));
    recognitionMsRef.current = rec;
    execStartTsRef.current = now;
    setRecognitionMs(rec);
    setExecutionMs(0);
    setTimerPhase('running');
  }, []);

  const stopTimer = useCallback(() => {
    cancelRaf();
    const now = performance.now();
    const rec = recognitionMsRef.current;
    let clamped: number;
    let exec: number | null = null;
    if (rec !== null) {
      exec = Math.max(0, Math.round(now - execStartTsRef.current));
      clamped = rec + exec;
      executionMsRef.current = exec;
      setExecutionMs(exec);
    } else {
      clamped = Math.max(0, Math.round(now - startTsRef.current));
      executionMsRef.current = null;
      setExecutionMs(null);
    }
    finalMsRef.current = clamped;
    setLastStoppedMs(clamped);
    setDisplayMs(clamped);
    setTimerPhase('stopped');

    const usedHint = revealedMoveCountRef.current > 0 || everRevealedRef.current;
    const effectiveResult: AttemptResult = usedHint ? 'assisted' : 'correct';
    const recordedId = onRecordTimedSolve
      ? onRecordTimedSolve(effectiveResult, clamped, everRevealedRef.current, {
          recognitionMs: rec,
          executionMs: exec,
        })
      : null;
    pendingAttemptIdRef.current = recordedId;
  }, [cancelRaf, onRecordTimedSolve]);

  const startSolveTimer = useCallback(() => {
    cancelRaf();
    finalMsRef.current = null;
    recognitionMsRef.current = null;
    executionMsRef.current = null;
    pendingAttemptIdRef.current = null;
    startTsRef.current = performance.now();
    execStartTsRef.current = startTsRef.current;
    setDisplayMs(0);
    setRecognitionMs(null);
    setExecutionMs(null);
    setLastStoppedMs(null);
    setLastMissed(false);
    setTimerPhase(recognitionTiming ? 'recognizing' : 'running');
  }, [cancelRaf, recognitionTiming]);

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
    recognitionMsRef.current = null;
    executionMsRef.current = null;
    pendingAttemptIdRef.current = null;
    setDisplayMs(0);
    setRecognitionMs(null);
    setExecutionMs(null);
    setLastStoppedMs(null);
    setInspectionPenalty('none');
    setInspectionRemainingMs(15000);
    setTimerPhase('idle');
  }, [cancelRaf, clearHold]);

  // Animation loop for running/recognizing timer or 15s inspection countdown
  useEffect(() => {
    if (timerPhase !== 'recognizing' && timerPhase !== 'running' && timerPhase !== 'inspecting') {
      cancelRaf();
      return;
    }
    const tick = () => {
      const now = performance.now();
      if (timerPhase === 'recognizing') {
        const recElapsed = now - startTsRef.current;
        setDisplayMs(recElapsed);
      } else if (timerPhase === 'running') {
        setDisplayMs(now - startTsRef.current);
        if (recognitionMsRef.current !== null) {
          setExecutionMs(now - execStartTsRef.current);
        }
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
      if (timerPhase === 'recognizing') {
        lockRecognition();
        return;
      }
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
    [timerPhase, inspectionEnabled, lockRecognition, stopTimer, startInspection, beginHold],
  );

  const handlePadPointerUp = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== null && ev.pointerId !== activePointerIdRef.current) return;
      const wasReady = holdStateRef.current === 'ready';
      clearHold();
      if (wasReady && timerPhase !== 'running' && timerPhase !== 'recognizing') {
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
      } else {
        setRevealedMoveCount(0);
      }
      return next;
    });
  }, []);

  const isSolutionOverride = useMemo(
    () => baseAlg.trim() !== item.solvingAlgorithm.trim(),
    [baseAlg, item.solvingAlgorithm],
  );
  const isFavoriteOverride = useMemo(() => {
    const prefix = `${item.kind === 'core' ? `std-${item.caseNo}` : `adv-${item.caseId}`}|${item.slot}|`;
    return Boolean(state.algMeta?.[`${prefix}${baseAlg.trim()}`]?.favorite);
  }, [item, state.algMeta, baseAlg]);

  const canonicalSetup = useMemo(() => combineSetupWithAuf(item.scrambleSetup, auf), [item.scrambleSetup, auf]);
  const displayAlg = useMemo(() => combineAlgWithAuf(baseAlg, auf), [baseAlg, auf]);
  const solveMoves = useMemo(() => tokenizeMoves(displayAlg), [displayAlg]);
  const moveCount = useMemo(() => countMoves(solveMoves), [solveMoves]);
  const rotationless = useMemo(() => isRotationless(displayAlg), [displayAlg]);
  const hintShown = revealedMoveCount > 0;
  const hintPreview = useMemo(
    () => solveMoves.slice(0, revealedMoveCount).join(' '),
    [solveMoves, revealedMoveCount],
  );
  const hintHasMore = revealedMoveCount < solveMoves.length;

  const handleHintClick = useCallback(() => {
    if (solveMoves.length === 0 || revealed) return;
    const next = Math.min(solveMoves.length, revealedMoveCount + 1);
    setEverRevealed(true);
    setBlindUnmasked(true);
    setRevealedMoveCount(next);
    if (next >= solveMoves.length) {
      setRevealed(true);
    }
  }, [solveMoves.length, revealed, revealedMoveCount]);

  const handleDrillThis = useCallback(() => {
    cancelRaf();
    clearHold();
    setTimerPhase('idle');
    setLastMissed(false);
    onChangeDeckMode('drill');
    drill.openWithAlg(baseAlg);
  }, [cancelRaf, clearHold, onChangeDeckMode, drill.openWithAlg, baseAlg]);

  const handleGradeClick = useCallback(
    (result: AttemptResult) => {
      const effectiveResult: AttemptResult =
        result === 'correct' && (revealedMoveCount > 0 || everRevealed) ? 'assisted' : result;
      const stayOnCard = effectiveResult === 'incorrect';

      const existingId = pendingAttemptIdRef.current;
      if (existingId && onUpdateAttemptResult) {
        pendingAttemptIdRef.current = null;
        setLastMissed(stayOnCard);
        onUpdateAttemptResult(existingId, effectiveResult, stayOnCard);
        return;
      }

      let durationMs: number | null = null;
      let timing: {recognitionMs?: number | null; executionMs?: number | null} | undefined;
      if (timerEnabled) {
        if (timerPhase === 'recognizing' || timerPhase === 'running') {
          const now = performance.now();
          durationMs = Math.max(0, Math.round(now - startTsRef.current));
          if (recognitionMsRef.current !== null) {
            timing = {
              recognitionMs: recognitionMsRef.current,
              executionMs: Math.max(0, Math.round(now - execStartTsRef.current)),
            };
          } else if (timerPhase === 'recognizing') {
            timing = {recognitionMs: durationMs, executionMs: null};
          }
          cancelRaf();
          setTimerPhase('stopped');
        } else if (finalMsRef.current !== null) {
          durationMs = finalMsRef.current;
          if (recognitionMsRef.current !== null || executionMsRef.current !== null) {
            timing = {
              recognitionMs: recognitionMsRef.current,
              executionMs: executionMsRef.current,
            };
          }
        }
      }
      setLastMissed(stayOnCard);
      onGrade(effectiveResult, durationMs, everRevealed, stayOnCard, timing);
    },
    [
      timerEnabled,
      timerPhase,
      cancelRaf,
      onGrade,
      onUpdateAttemptResult,
      revealedMoveCount,
      everRevealed,
    ],
  );

  // Keyboard shortcuts: Metronome (M/T/Up/Down), Drill (Space play/pause, R restart), Trainer (Space timer, R reveal)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || isInputFocused(ev.target)) return;
      if (optionsOpen || drill.hasModalOpen) return;

      if (deckMode === 'metronome') {
        if (ev.key === 'm' || ev.key === 'M') {
          ev.preventDefault();
          metronome.toggle();
          return;
        }
        if (ev.key === 't' || ev.key === 'T') {
          ev.preventDefault();
          metronome.tapTempo();
          return;
        }
        if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          metronome.nudgeBpm(5);
          return;
        }
        if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          metronome.nudgeBpm(-5);
          return;
        }
      }

      if (isDrillActive && drill.handleKeyDown(ev)) {
        return;
      }

      if (deckMode === 'trainer' && ev.code === 'Space' && timerEnabled) {
        ev.preventDefault();
        if (timerPhase === 'recognizing') {
          lockRecognition();
        } else if (timerPhase === 'running') {
          stopTimer();
        } else if (inspectionEnabled && (timerPhase === 'idle' || timerPhase === 'stopped')) {
          startInspection();
        } else if (holdStateRef.current === 'none') {
          beginHold();
        }
        return;
      }

      if (deckMode === 'trainer' && (ev.key === 'r' || ev.key === 'R')) {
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
      if (wasReady && timerPhase !== 'running' && timerPhase !== 'recognizing') {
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
    deckMode,
    isDrillActive,
    optionsOpen,
    drill.hasModalOpen,
    drill.handleKeyDown,
    timerEnabled,
    timerPhase,
    inspectionEnabled,
    lockRecognition,
    stopTimer,
    startInspection,
    beginHold,
    clearHold,
    startSolveTimer,
    handleToggleReveal,
    metronome.toggle,
    metronome.tapTempo,
    metronome.nudgeBpm,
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

  const activeScramble = isMetronomeMode ? fullScramble : displayScramble;
  const scrambleTokens = useMemo(
    () => (activeScramble ? activeScramble.trim().split(/\s+/).filter(Boolean) : []),
    [activeScramble],
  );

  const focusSlots = useMemo(
    () => getTargetSolveSlotCached(canonicalSetup, item.slot, displayAlg),
    [canonicalSetup, item.slot, displayAlg],
  );

  // Cube preview displays the exact active scramble in Metronome/Trainer,
  // or starts cleanly from solved in Drill mode and steps move-by-move in sync.
  const cubeSequence = useMemo<CubeSequence>(
    () =>
      isDrillActive
        ? {
            id: 2_000_000 + drill.seqId,
            base: drill.baseSequence,
            moves: drill.repeatedMoves,
            autoPlay: drill.autoPlay,
          }
        : {
            id: isMetronomeMode ? 1_000_000 + fullScrambleSerial : cardSerial + 1,
            base: isMetronomeMode ? fullScramble : displayScramble || canonicalSetup,
            moves: [],
            autoPlay: false,
          },
    [
      isDrillActive,
      drill.seqId,
      drill.baseSequence,
      drill.repeatedMoves,
      drill.autoPlay,
      isMetronomeMode,
      fullScrambleSerial,
      fullScramble,
      cardSerial,
      displayScramble,
      canonicalSetup,
    ],
  );

  const sessionStats = useMemo(() => computePracticeSessionStats(attempts), [attempts]);

  const inspectionSeconds = Math.max(0, Math.ceil(inspectionRemainingMs / 1000));
  const inspectionColorClass =
    inspectionPenalty === 'DNF' || inspectionRemainingMs <= 3000
      ? 'text-red-500'
      : inspectionRemainingMs <= 7000
        ? 'text-amber-500'
        : '';

  const showBlindOverlay = !isMetronomeMode && !isDrillActive && strictBlind && !blindUnmasked && !revealed;
  const drillCopyValue = drill.baseSequence;
  const drillSetupTokens = drill.setupTokens;
  const drillAlgSourceLabel = drill.algSourceLabel;
  const activeOptionsLabel = isMetronomeMode
    ? 'Metronome Options'
    : isDrillActive
      ? 'Drill Options'
      : 'Trainer Options';

  return (
    <div className="pr-active-screen max-w-xl mx-auto w-full">
      {/* Compact top bar: case badge (Trainer/Drill) or Lookahead Trainer (Metronome) + mode-labeled Options popover */}
      <div className="flex items-center justify-between gap-2">
        {isMetronomeMode ? (
          <span className="text-sm font-semibold t-text tracking-tight truncate">
            Lookahead Trainer
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="px-2.5 py-1 text-xs font-bold rounded-[var(--t-radius-btn)] t-btn-accent-soft shrink-0">
              {item.label}
            </span>
            <span className="t-well px-2 py-1 text-xs font-semibold shrink-0">{SLOT_ABBR[item.slot]}</span>
            {!isDrillActive && auf && (
              <span className="t-well px-2 py-1 text-xs font-semibold shrink-0">AUF {auf}</span>
            )}
            <span className="text-xs font-medium t-muted truncate">
              {isDrillActive
                ? drillAlgSourceLabel
                : attempts.length > 0
                  ? `${attempts.length} done · ${sessionStats.accuracyPct}% acc`
                  : item.subgroup}
            </span>
          </div>
        )}

        <div className="relative shrink-0" ref={optionsWrapRef}>
          <button
            type="button"
            onClick={() => setOptionsOpen(v => !v)}
            aria-expanded={optionsOpen}
            aria-haspopup="menu"
            aria-label={activeOptionsLabel}
            className={`min-h-[44px] px-2.5 sm:px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              isMetronomeMode
                ? metronome.prefs.previewMode !== 'net' ||
                  metronome.prefs.scrambleLength !== 20 ||
                  metronome.prefs.haptic
                  ? 't-btn-accent-soft'
                  : 't-btn-secondary'
                : isDrillActive
                  ? hasActiveFilters || drill.hasCustomOptions || hideCube
                    ? 't-btn-accent-soft'
                    : 't-btn-secondary'
                  : hasActiveFilters || randomAuf || strictBlind || recognitionTiming || hideCube
                    ? 't-btn-accent-soft'
                    : 't-btn-secondary'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{activeOptionsLabel}</span>
          </button>

          {optionsOpen && isMetronomeMode && (
            <div
              role="menu"
              aria-label="Metronome Options"
              className="t-card-solid absolute right-0 top-full mt-2 w-[min(92vw,290px)] max-h-[75dvh] overflow-y-auto p-3.5 z-50 space-y-3.5 shadow-xl"
            >
              <div
                className="flex items-center justify-between gap-2 pb-2 border-b"
                style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
              >
                <span className="text-xs font-bold t-text tracking-tight">Metronome Options</span>
              </div>
              {/* Preview type: 3D Cube / Cube Net */}
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">Preview</span>
                <div role="radiogroup" aria-label="Cube preview type" className="t-well p-1 grid grid-cols-2 gap-1">
                  {PREVIEW_MODE_OPTIONS.map(opt => {
                    const active = metronome.prefs.previewMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => metronome.setPreviewMode(opt.id)}
                        className={`min-h-[36px] px-2 text-xs font-semibold rounded-[calc(var(--t-radius-btn)-2px)] cursor-pointer whitespace-nowrap ${
                          active ? 't-btn-primary' : 't-muted'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scramble length: 18 / 20 / 25 */}
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">
                  Scramble length
                </span>
                <div role="radiogroup" aria-label="Scramble length" className="t-well p-1 grid grid-cols-3 gap-1">
                  {SCRAMBLE_LENGTH_OPTIONS.map(len => {
                    const active = metronome.prefs.scrambleLength === len;
                    return (
                      <button
                        key={len}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handleChangeScrambleLength(len)}
                        className={`min-h-[36px] px-2 font-mono text-xs font-semibold rounded-[calc(var(--t-radius-btn)-2px)] cursor-pointer tabular-nums ${
                          active ? 't-btn-primary' : 't-muted'
                        }`}
                      >
                        {len}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Haptic pulse toggle */}
              <div className="space-y-1.5">
                <SwitchRow
                  label="Haptic pulse"
                  checked={metronome.prefs.haptic}
                  onToggle={() => metronome.setHaptic(!metronome.prefs.haptic)}
                />
              </div>
            </div>
          )}

          {optionsOpen && isDrillActive && (
            <div
              role="menu"
              aria-label="Drill Options"
              className="t-card-solid absolute right-0 top-full mt-2 w-[min(92vw,300px)] max-h-[75dvh] overflow-y-auto p-3.5 z-50 space-y-3.5 shadow-xl"
            >
              <div
                className="flex items-center justify-between gap-2 pb-2 border-b"
                style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
              >
                <span className="text-xs font-bold t-text tracking-tight">Drill Options</span>
              </div>
              {/* Scope selector: All / Core / Advanced */}
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wide t-muted">Cases</span>
                <div role="radiogroup" aria-label="Drill case set" className="t-well p-1 grid grid-cols-3 gap-1">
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

              {/* Drill-specific switches */}
              <div className="space-y-1.5">
                <SwitchRow
                  label="Push my limit"
                  checked={drill.pushMyLimit}
                  onToggle={() => onUpdateDrillPrefs({pushMyLimit: !drill.pushMyLimit})}
                />
                <SwitchRow
                  label="Loop sets"
                  checked={drill.loopSets}
                  onToggle={() => onUpdateDrillPrefs({loopSets: !drill.loopSets})}
                />
                <SwitchRow
                  label="Move tick"
                  checked={drill.tickSound}
                  onToggle={() => onUpdateDrillPrefs({tickSound: !drill.tickSound})}
                />
                <SwitchRow
                  label="Hide 3D cube"
                  checked={hideCube}
                  onToggle={() => onToggleHideCube(!hideCube)}
                />
              </div>

              {/* Cube appearance */}
              <div className="space-y-2.5 pt-2 border-t" style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}>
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
              </div>

              {/* Collapsible case filters */}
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
                      <label htmlFor="drill-opt-subgroup" className="block text-[10px] font-semibold uppercase tracking-wide t-muted">
                        Subgroup
                      </label>
                      <select
                        id="drill-opt-subgroup"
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

          {optionsOpen && !isMetronomeMode && !isDrillActive && (
            <div
              role="menu"
              aria-label="Trainer Options"
              className="t-card-solid absolute right-0 top-full mt-2 w-[min(92vw,310px)] max-h-[75dvh] overflow-y-auto p-3.5 z-50 space-y-3.5 shadow-xl"
            >
              <div
                className="flex items-center justify-between gap-2 pb-2 border-b"
                style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
              >
                <span className="text-xs font-bold t-text tracking-tight">Trainer Options</span>
              </div>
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

                {timerEnabled && (
                  <SwitchRow
                    label="Recognition timing"
                    checked={recognitionTiming}
                    onToggle={() => {
                      resetTimer();
                      onUpdatePracticePrefs({recognitionTiming: !recognitionTiming});
                    }}
                  />
                )}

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

      {/* Unified scramble / drill setup + compact orbitable 3D cube card */}
      <section className="t-card p-2 sm:p-2.5 flex items-stretch gap-2.5 sm:gap-3">
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
          <div className="t-well w-full flex-1 flex items-center px-2.5 py-2 sm:px-3.5 sm:py-3 rounded-[var(--t-radius-btn)] font-mono text-[13.5px] sm:text-[15px] font-bold tracking-normal select-all leading-snug">
            {isDrillActive ? (
              <div className="w-full space-y-1.5">
                <span className="block font-sans text-[10px] font-semibold uppercase tracking-wide t-muted select-none">
                  Setup moves
                </span>
                {drillSetupTokens.length === 0 ? (
                  <span className="t-muted font-sans font-medium text-xs">No setup moves.</span>
                ) : (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5ch,1fr))] gap-x-1 gap-y-1.5 w-full items-center">
                    {drillSetupTokens.map((move, moveIdx) => (
                      <span key={`${moveIdx}-${move}`} className="text-left whitespace-nowrap tabular-nums">
                        {move}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (!isMetronomeMode && scrambleLoading) || !activeScramble ? (
              <span className="t-muted font-medium text-xs">Generating scramble…</span>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5ch,1fr))] gap-x-1 gap-y-1.5 w-full items-center">
                {scrambleTokens.map((move, moveIdx) => (
                  <span key={`${moveIdx}-${move}`} className="text-left whitespace-nowrap tabular-nums">
                    {move}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className={`grid gap-1.5 w-full ${isMetronomeMode ? 'grid-cols-2' : 'grid-cols-3'}`}>
            <button
              type="button"
              disabled={isDrillActive ? !drillCopyValue : !activeScramble}
              onClick={() => {
                if (isDrillActive) {
                  if (drillCopyValue) onCopyText(drillCopyValue);
                } else if (activeScramble) {
                  onCopyText(activeScramble);
                }
              }}
              aria-label={isDrillActive ? 'Copy setup' : 'Copy scramble'}
              className="t-btn-secondary w-full h-8 sm:h-9 min-h-0 px-2 text-[11px] sm:text-xs font-semibold leading-none whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Copy className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
              <span>Copy</span>
            </button>
            {isMetronomeMode ? (
              <button
                type="button"
                onClick={() => handleNewFullScramble()}
                aria-label="Generate new scramble"
                className="t-btn-secondary w-full h-8 sm:h-9 min-h-0 px-2 text-[11px] sm:text-xs font-semibold leading-none whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Shuffle className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                <span>New</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenCaseDetail(item)}
                  aria-label={`Open ${item.label} walkthrough`}
                  className="t-btn-secondary w-full h-8 sm:h-9 min-h-0 px-2 text-[11px] sm:text-xs font-semibold leading-none whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                  <span>Case</span>
                </button>
                <button
                  type="button"
                  onClick={onSkip}
                  aria-label="Next case"
                  className="t-btn-secondary w-full h-8 sm:h-9 min-h-0 px-2 text-[11px] sm:text-xs font-semibold leading-none whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Next</span>
                  <SkipForward className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>

        {(isMetronomeMode || !hideCube) && (
          <div className="w-[132px] sm:w-[168px] shrink-0">
            {isMetronomeMode && metronome.prefs.previewMode === 'net' ? (
              <div className="h-[132px] sm:h-[168px] rounded-[var(--t-radius-card)] overflow-hidden">
                <WcaCubeNet scramble={fullScramble} />
              </div>
            ) : (
              <CubeStage
                activeSlot={isMetronomeMode ? 'Back Right' : item.slot}
                crossColor={isMetronomeMode ? 'yellow' : state.crossColor}
                maskingMode={isMetronomeMode ? 'full' : state.maskingMode}
                focusSlots={isMetronomeMode ? undefined : focusSlots}
                sequence={cubeSequence}
                continuous={isDrillActive}
                loop={isDrillActive && drill.loopSets && !drill.pushMyLimit}
                togglePlayRequest={isDrillActive ? drill.togglePlayReq : undefined}
                stopRequest={isDrillActive ? drill.stopReq : undefined}
                onMoveStartSync={isDrillActive ? drill.handleMoveStartSync : undefined}
                onAnimProgress={isDrillActive ? drill.handleAnimProgress : undefined}
                showLiveMoveBadge={isDrillActive}
                onLoopCycle={isDrillActive ? drill.handleLoopCycle : undefined}
                onIndexChange={isDrillActive ? drill.handleStageIndexChange : undefined}
                onPlayingChange={isDrillActive ? drill.handleStagePlayingChange : undefined}
                onGlUnavailable={drill.setStageUnavailable}
                speed={isDrillActive ? drill.speed : 1}
                speedUnit={isDrillActive ? 'mps' : 'multiplier'}
                heightClass="h-[132px] sm:h-[168px]"
                hideControlsBar
                showActiveSlotLabel={false}
                hideOrbitHint
              onChangeMasking={onChangeMasking}
              onChangeCrossColor={onChangeCrossColor}
              disableSpacePlay={timerEnabled || isDrillActive}
              enableKeyboardMoves={false}
              onUserOrbit={() => setHasOrbited(true)}
              resetCameraSignal={
                isMetronomeMode
                  ? `metronome-${fullScrambleSerial}-${cameraResetSeq}`
                  : `${item.key}-${cardSerial}-${cameraResetSeq}`
              }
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
            )}
          </div>
        )}
      </section>

      {/* Focused single-column trainer / metronome controls */}
      <div className="w-full">
        {/* Timer, compact inline Show Solution strip, self-grading, or Lookahead Metronome */}
        <section className="t-card pr-drill-card">
          <div
            role="tablist"
            aria-label="Practice tool mode"
            className="t-well p-1 grid grid-cols-3 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={deckMode === 'trainer'}
              onClick={() => {
                onChangeDeckMode('trainer');
                drill.stopOnModeLeave();
              }}
              className={`min-h-[40px] sm:min-h-[38px] px-2 text-[11px] sm:text-xs font-semibold rounded-[calc(var(--t-radius-btn)-2px)] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                deckMode === 'trainer' ? 't-btn-primary' : 't-muted'
              }`}
            >
              <Target className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Trainer</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={deckMode === 'drill'}
              onClick={() => {
                cancelRaf();
                clearHold();
                setTimerPhase('idle');
                onChangeDeckMode('drill');
                drill.resetOnEnterMode();
              }}
              className={`min-h-[40px] sm:min-h-[38px] px-2 text-[11px] sm:text-xs font-semibold rounded-[calc(var(--t-radius-btn)-2px)] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                deckMode === 'drill' ? 't-btn-primary' : 't-muted'
              }`}
            >
              <InfinityIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Drill</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={deckMode === 'metronome'}
              onClick={() => {
                onChangeDeckMode('metronome');
                drill.stopOnModeLeave();
              }}
              className={`min-h-[40px] sm:min-h-[38px] px-1.5 sm:px-2 text-[11px] sm:text-xs font-semibold rounded-[calc(var(--t-radius-btn)-2px)] inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap transition-colors tabular-nums ${
                deckMode === 'metronome'
                  ? 't-btn-primary'
                  : metronome.isRunning
                    ? 't-btn-accent-soft'
                    : 't-muted'
              }`}
            >
              <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {metronome.isRunning ? `Metronome · ${metronome.prefs.bpm}` : 'Metronome'}
              </span>
            </button>
          </div>

          {deckMode === 'metronome' ? (
            <PracticeMetronomePanel metronome={metronome} />
          ) : deckMode === 'drill' ? (
            <PracticeDrillSection drill={drill} />
          ) : (
            <>
              {timerEnabled && (
            <div className="space-y-2">
              <div
                role="button"
                tabIndex={0}
                aria-label={
                  timerPhase === 'recognizing'
                    ? 'Mark recognition complete'
                    : timerPhase === 'running'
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
                      : timerPhase === 'recognizing'
                        ? 'border-sky-500/70'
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
                        : timerPhase === 'recognizing'
                          ? 'text-sky-500'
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
                        : timerPhase === 'recognizing'
                          ? 'Recognizing · tap when seen'
                          : timerPhase === 'running'
                            ? recognitionMs !== null
                              ? 'Executing · tap when solved'
                              : 'Solving · tap to stop'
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

                {recognitionMs !== null && (timerPhase === 'running' || timerPhase === 'stopped') && (
                  <div className="pt-1.5 grid grid-cols-3 gap-2 max-w-[280px] mx-auto text-center">
                    <div>
                      <div className="text-[9px] font-semibold uppercase tracking-wider t-muted">Rec</div>
                      <div className="font-mono text-xs font-bold tabular-nums">
                        {formatDurationMs(recognitionMs)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] font-semibold uppercase tracking-wider t-muted">Exec</div>
                      <div className="font-mono text-xs font-bold tabular-nums">
                        {formatDurationMs(executionMs)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] font-semibold uppercase tracking-wider t-muted">Total</div>
                      <div className="font-mono text-xs font-bold tabular-nums">
                        {formatDurationMs(displayMs)}
                      </div>
                    </div>
                  </div>
                )}

                <p className="text-[11px] t-muted hidden sm:block">
                  {recognitionTiming
                    ? <>Hold or <kbd className="font-mono font-semibold">Space</kbd> to start · tap when seen · tap when solved</>
                    : <>Hold box or <kbd className="font-mono font-semibold">Space</kbd> to start · tap to stop</>}
                </p>
              </div>

              {timerPhase === 'stopped' && lastStoppedMs !== null && lastStoppedMs > caseSlowThresholdMs && !lastMissed && (
                <div className="t-well px-3 py-2 flex items-center justify-between gap-2">
                  <div className="text-xs t-muted min-w-0">
                    Slow solve <span className="font-mono tabular-nums">({formatDurationMs(lastStoppedMs)} vs {formatDurationMs(caseSlowThresholdMs)} target)</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDrillThis}
                    className="t-btn-accent-soft min-h-[44px] px-3 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <InfinityIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Drill this</span>
                  </button>
                </div>
              )}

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
                                {typeof attempt.recognitionMs === 'number' && (
                                  <span className="font-mono text-[10px] t-muted tabular-nums whitespace-nowrap">
                                    R {formatDurationMs(attempt.recognitionMs)}
                                    {typeof attempt.executionMs === 'number'
                                      ? ` · E ${formatDurationMs(attempt.executionMs)}`
                                      : ''}
                                  </span>
                                )}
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
                      {moveCount}m{rotationless ? ' · rot-free' : ''}
                      {isFavoriteOverride ? ' · fav' : isSolutionOverride ? ' · pref' : ''}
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
                <div className="min-w-0 flex-1 flex items-baseline justify-between gap-2">
                  <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wide t-muted shrink-0">Hint</span>
                    <code className="font-mono text-xs sm:text-sm font-bold break-words">
                      {hintPreview}
                      {hintHasMore ? ' …' : ''}
                    </code>
                  </div>
                  <span className="text-[11px] font-mono font-medium t-muted tabular-nums whitespace-nowrap shrink-0">
                    {revealedMoveCount} / {solveMoves.length}
                  </span>
                </div>
              ) : (
                <span className="text-xs t-muted w-full text-center">
                  Press <kbd className="font-mono font-semibold">R</kbd> or click Show Solution
                </span>
              )}
            </div>
          </div>

          {/* Self-grade actions + progressive Hint +1 reveal */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleGradeClick('correct')}
              className="pr-btn-gotit min-h-[44px] px-2 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Got It</span>
            </button>
            <button
              type="button"
              disabled={revealed || solveMoves.length === 0}
              onClick={handleHintClick}
              aria-pressed={hintShown}
              aria-label={
                hintShown && !revealed
                  ? `Reveal next hint move (${revealedMoveCount} of ${solveMoves.length})`
                  : 'Reveal first move hint'
              }
              className={`pr-btn-hint min-h-[44px] px-1.5 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                hintShown && !revealed ? 'is-active' : ''
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Hint</span>
            </button>
            <button
              type="button"
              onClick={() => handleGradeClick('incorrect')}
              className="pr-btn-missed min-h-[44px] px-2 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Missed</span>
            </button>
          </div>
          {lastMissed && (
            <div className="t-well p-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium t-muted">Case missed — drill it now?</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDrillThis}
                  className="t-btn-accent-soft min-h-[44px] px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <InfinityIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Drill this</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLastMissed(false);
                    onSkip();
                  }}
                  className="t-btn-secondary min-h-[44px] px-3 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Next case</span>
                  <SkipForward className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
            </>
          )}
        </section>
      </div>

      <PracticeDrillModals
        drill={drill}
        allLibraryItems={allLibraryItems}
        preferredMap={state.preferred}
        customMap={state.custom}
        bestSpeeds={state.drillBestSpeeds ?? {}}
        currentItem={item}
      />
    </div>
  );
}
