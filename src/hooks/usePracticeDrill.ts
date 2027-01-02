import {rateSet, reviewAfterSet} from '../domain/drillCoaching';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getCaseByNumber} from '../data/cases';
import {makeAdvancedSlotKey, makeSlotKey} from '../data/slots';
import {
  adjustDrillSpeedPercent,
  buildDrillBaseSequence,
  calculateCrossF2LCycle,
  createDrillQueueItem,
  DEFAULT_DRILL_PREFS,
  DRILL_AUTO_NEXT_BEAT_MS,
  DRILL_COUNTDOWN_SECONDS,
  DRILL_DEFAULT_SPEED,
  getDrillTokenDurationMs,
  playDrillTick,
  removeDrillQueueItem,
  reorderDrillQueue,
  resolveDrillStartSpeed,
  resolveDrillTargetReps,
  roundUpToCycleMultiple,
  trackLowestSetSpeed,
} from '../domain/drill';
import type {PracticeCaseItem} from '../domain/practiceScrambles';
import type {
  AlgUserMeta,
  AppState,
  DrillPrefs,
  DrillQueueItem,
  SlotName,
} from '../types';
import type {
  DrillAlgOption,
  PracticeDrillPanelHandle,
} from '../components/practice/PracticeDrillPanel';
import type {DrillSessionSummaryData} from '../components/practice/DrillSessionSummaryModal';
import {useWakeLock} from './useWakeLock';

const SLOT_ABBR: Record<SlotName, string> = {
  'Front Right': 'FR',
  'Front Left': 'FL',
  'Back Right': 'BR',
  'Back Left': 'BL',
};

export interface DrillAlgorithmArchive {
  standardExtras: Record<string, string[]>;
  advancedById: Record<
    string,
    {
      slots: Partial<Record<SlotName, {algorithm?: string; alternatives?: string[]}>>;
    }
  >;
}

export interface UsePracticeDrillOptions {
  active: boolean;
  hideCube: boolean;
  item: PracticeCaseItem;
  baseAlg: string;
  archive: DrillAlgorithmArchive | null;
  preferred: Record<string, string>;
  custom: Record<string, string[]>;
  algMeta?: Record<string, AlgUserMeta>;
  drillBestSpeeds?: Record<string, number>;
  drillPrefs?: AppState['drillPrefs'];
  drillQueue?: DrillQueueItem[];
  onRecordDrillBestSpeed: (alg: string, mps: number) => void;
  onRecordDrillReps: (alg: string, reps: number) => void;
  onUpdateDrillPrefs: (patch: Partial<DrillPrefs>) => void;
  onSetDrillQueue: (nextQueue: DrillQueueItem[]) => void;
  onJumpToLibraryItem: (itemKey: string) => void;
}

export function usePracticeDrill({
  active,
  hideCube,
  item,
  baseAlg,
  archive,
  preferred,
  custom,
  algMeta,
  drillBestSpeeds,
  drillPrefs: drillPrefsProp,
  drillQueue: drillQueueProp,
  onRecordDrillBestSpeed,
  onRecordDrillReps,
  onUpdateDrillPrefs,
  onSetDrillQueue,
  onJumpToLibraryItem,
}: UsePracticeDrillOptions) {
  const drillPrefs = drillPrefsProp ?? DEFAULT_DRILL_PREFS;
  const loopSets = drillPrefs.loopSets;
  const tickSound = drillPrefs.tickSound;
  const pushMyLimit = drillPrefs.pushMyLimit;
  const ghostMode = Boolean(drillPrefs.ghostMode);
  const shouldRate = !loopSets || pushMyLimit || ghostMode;
  const queue = drillQueueProp ?? [];

  const [selectedAlg, setSelectedAlg] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [speed, setSpeed] = useState(drillPrefs.speed ?? DRILL_DEFAULT_SPEED);
  const [customReps, setCustomReps] = useState<number | null>(null);
  const [displayIndex, setDisplayIndex] = useState(0);
  const [completedSets, setCompletedSets] = useState(0);
  const [setComplete, setSetComplete] = useState(false);
  const [seqId, setSeqId] = useState(0);
  const [togglePlayReq, setTogglePlayReq] = useState(0);
  const [stopReq, setStopReq] = useState(0);
  const [stageUnavailable, setStageUnavailable] = useState(false);
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);
  const [awaitingClean, setAwaitingClean] = useState(false);
  const [pendingCleanSpeed, setPendingCleanSpeed] = useState<number | null>(null);
  const [autoNextPending, setAutoNextPending] = useState(false);
  const [newBestFlash, setNewBestFlash] = useState(false);
  const [queueModalOpen, setQueueModalOpen] = useState(false);
  const [activeQueueIndex, setActiveQueueIndex] = useState(-1);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [sessionStats, setSessionStats] = useState<DrillSessionSummaryData>({
    totalReps: 0,
    cleanSets: 0,
    uncleanSets: 0,
    newBests: [],
    progress: [],
  });

  const panelRef = useRef<PracticeDrillPanelHandle | null>(null);
  const speedRef = useRef(drillPrefs.speed ?? DRILL_DEFAULT_SPEED);
  const rememberedSpeedRef = useRef(drillPrefs.speed ?? DRILL_DEFAULT_SPEED);
  const bestSpeedsRef = useRef(drillBestSpeeds);
  const setLowestSpeedRef = useRef<number | null>(null);
  const pendingCleanSpeedRef = useRef<number | null>(null);
  const targetRepsRef = useRef(1);
  const displayIndexRef = useRef(0);
  const totalMovesRef = useRef(0);
  const algLenRef = useRef(0);
  const setCompleteRef = useRef(false);
  const tickSoundRef = useRef(false);
  const shouldRateRef = useRef(false);
  const countdownDoneAlgRef = useRef<string | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const autoNextTimerRef = useRef<number | null>(null);
  const newBestTimerRef = useRef<number | null>(null);
  const fallbackNextTsRef = useRef<number | null>(null);
  const pendingQueueAlgRef = useRef<string | null>(null);
  const pendingQueueCountdownRef = useRef<string | null>(null);
  const activeAlgRef = useRef(baseAlg);
  const onRecordDrillRepsRef = useRef(onRecordDrillReps);

  speedRef.current = speed;
  rememberedSpeedRef.current = drillPrefs.speed ?? DRILL_DEFAULT_SPEED;
  bestSpeedsRef.current = drillBestSpeeds;
  pendingCleanSpeedRef.current = pendingCleanSpeed;
  displayIndexRef.current = displayIndex;
  setCompleteRef.current = setComplete;
  tickSoundRef.current = tickSound;
  shouldRateRef.current = shouldRate;
  onRecordDrillRepsRef.current = onRecordDrillReps;

  useWakeLock(active && (isPlaying || countdownLeft !== null || awaitingClean));

  const algOptions = useMemo<DrillAlgOption[]>(() => {
    const slotKey =
      item.kind === 'core' && item.caseNo !== null
        ? makeSlotKey(item.caseNo, item.slot)
        : makeAdvancedSlotKey(item.caseId, item.slot);
    const metaPrefix = `${item.kind === 'core' ? `std-${item.caseNo}` : `adv-${item.caseId}`}|${item.slot}|`;
    const preferredRaw = (preferred[slotKey] || '').trim();
    const customList = custom[slotKey] || [];

    const defaultCandidates: string[] = [];
    const altCandidates: string[] = [];

    if (item.kind === 'core' && item.caseNo !== null) {
      const slotInfo = getCaseByNumber(item.caseNo).slots[item.slot];
      if (slotInfo?.algorithm) defaultCandidates.push(slotInfo.algorithm);
      if (slotInfo?.alternatives) altCandidates.push(...slotInfo.alternatives);
      const extras = archive?.standardExtras[slotKey] || [];
      altCandidates.push(...extras);
    } else {
      const slotInfo = archive?.advancedById[item.caseId]?.slots[item.slot];
      if (slotInfo?.algorithm) defaultCandidates.push(slotInfo.algorithm);
      if (slotInfo?.alternatives) altCandidates.push(...slotInfo.alternatives);
    }

    if (item.solvingAlgorithm) defaultCandidates.push(item.solvingAlgorithm);

    const seen = new Set<string>();
    const options: DrillAlgOption[] = [];

    const pushAlg = (raw: string, origin: DrillAlgOption['origin']) => {
      const alg = raw.trim();
      if (!alg || seen.has(alg)) return;
      seen.add(alg);
      const isFavorite = Boolean(algMeta?.[`${metaPrefix}${alg}`]?.favorite);
      const isPreferred = Boolean(preferredRaw && alg === preferredRaw);
      const sourceLabel = isFavorite
        ? 'Favorite alg'
        : isPreferred
          ? 'Preferred alg'
          : origin === 'Custom'
            ? 'Custom alg'
            : origin === 'Alt'
              ? 'Alternate alg'
              : 'Default alg';
      const bestVal = drillBestSpeeds?.[alg];
      const bestMps = typeof bestVal === 'number' && Number.isFinite(bestVal) ? bestVal : null;
      options.push({alg, origin, isFavorite, isPreferred, sourceLabel, bestMps});
    };

    defaultCandidates.forEach(a => pushAlg(a, 'Default'));
    if (baseAlg) pushAlg(baseAlg, 'Default');
    customList.forEach(a => pushAlg(a, 'Custom'));
    altCandidates.forEach(a => pushAlg(a, 'Alt'));

    const originRank: Record<DrillAlgOption['origin'], number> = {
      Default: 0,
      Custom: 1,
      Alt: 2,
    };
    options.sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      if (a.isPreferred !== b.isPreferred) return a.isPreferred ? -1 : 1;
      return originRank[a.origin] - originRank[b.origin];
    });
    return options;
  }, [item, archive, preferred, custom, algMeta, drillBestSpeeds, baseAlg]);

  const activeAlgOption = useMemo<DrillAlgOption | null>(() => {
    if (selectedAlg) {
      const matched = algOptions.find(opt => opt.alg === selectedAlg.trim());
      if (matched) return matched;
    }
    return algOptions.find(opt => opt.alg === baseAlg.trim()) ?? algOptions[0] ?? null;
  }, [selectedAlg, algOptions, baseAlg]);

  const activeAlg = activeAlgOption?.alg ?? baseAlg;
  activeAlgRef.current = activeAlg;

  const cycle = useMemo(() => calculateCrossF2LCycle(activeAlg, 'case'), [activeAlg]);
  const baseSequence = useMemo(
    () => buildDrillBaseSequence(activeAlg, 'case'),
    [activeAlg],
  );
  const targetReps = useMemo(
    () => resolveDrillTargetReps(customReps, cycle.repsPerSet),
    [customReps, cycle.repsPerSet],
  );
  const repeatedMoves = useMemo(
    () => Array.from({length: targetReps}, () => cycle.moves).flat(),
    [cycle.moves, targetReps],
  );
  totalMovesRef.current = repeatedMoves.length;
  algLenRef.current = cycle.moves.length;
  targetRepsRef.current = targetReps;

  const useCubeStageClock = active && !hideCube && !stageUnavailable;

  const currentRep =
    cycle.moves.length > 0 && displayIndex > 0
      ? Math.min(targetReps, Math.floor((displayIndex - 1) / cycle.moves.length) + 1)
      : 1;
  const currentMoveIdx =
    cycle.moves.length > 0 && displayIndex > 0
      ? (displayIndex - 1) % cycle.moves.length
      : -1;

  const clearPendingTimers = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (autoNextTimerRef.current !== null) {
      window.clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    setCountdownLeft(null);
    setAutoNextPending(false);
  }, []);

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current !== null) window.clearTimeout(countdownTimerRef.current);
      if (autoNextTimerRef.current !== null) window.clearTimeout(autoNextTimerRef.current);
      if (newBestTimerRef.current !== null) window.clearTimeout(newBestTimerRef.current);
    };
  }, []);

  // Keep activeQueueIndex valid if queue shrinks externally
  useEffect(() => {
    if (activeQueueIndex >= queue.length) {
      setActiveQueueIndex(queue.length > 0 ? queue.length - 1 : -1);
    }
  }, [activeQueueIndex, queue.length]);

  // Reset drill state and apply 80%-of-best start speed whenever the active drilled algorithm changes
  useEffect(() => {
    clearPendingTimers();
    countdownDoneAlgRef.current = null;
    fallbackNextTsRef.current = null;
    pendingCleanSpeedRef.current = null;
    setPendingCleanSpeed(null);
    setLowestSpeedRef.current = null;
    setAwaitingClean(false);
    setNewBestFlash(false);
    setIsPlaying(false);
    setAutoPlay(false);
    setSetComplete(false);
    setDisplayIndex(0);
    setCompletedSets(0);
    setSeqId(prev => prev + 1);

    const bestRaw = bestSpeedsRef.current?.[activeAlg.trim()];
    const bestVal = typeof bestRaw === 'number' && Number.isFinite(bestRaw) ? bestRaw : null;
    const startSpeed = resolveDrillStartSpeed(bestVal, rememberedSpeedRef.current);
    speedRef.current = startSpeed;
    setSpeed(startSpeed);
  }, [activeAlg, clearPendingTimers]);

  const activeBestMps = useMemo(() => {
    const val = drillBestSpeeds?.[activeAlg.trim()];
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  }, [drillBestSpeeds, activeAlg]);

  const startPlaybackNow = useCallback(
    (restartSequence: boolean) => {
      fallbackNextTsRef.current = null;
      if (restartSequence) {
        setCompleteRef.current = false;
        setLowestSpeedRef.current = speedRef.current;
        pendingCleanSpeedRef.current = null;
        setPendingCleanSpeed(null);
        setSetComplete(false);
        setDisplayIndex(0);
        displayIndexRef.current = 0;
        panelRef.current?.syncDisplayIndex(0, false);
        if (useCubeStageClock) {
          setAutoPlay(true);
          setSeqId(prev => prev + 1);
        } else {
          setIsPlaying(true);
        }
        return;
      }
      if (!isPlaying && (displayIndexRef.current === 0 || setLowestSpeedRef.current === null)) {
        setLowestSpeedRef.current = speedRef.current;
      }
      if (useCubeStageClock) {
        setTogglePlayReq(prev => prev + 1);
      } else {
        setIsPlaying(prev => !prev);
      }
    },
    [useCubeStageClock, isPlaying],
  );

  const startFirstSetCountdown = useCallback(() => {
    clearPendingTimers();
    setAwaitingClean(false);
    pendingCleanSpeedRef.current = null;
    setPendingCleanSpeed(null);
    const deadline = performance.now() + DRILL_COUNTDOWN_SECONDS * 1000;
    let remaining = DRILL_COUNTDOWN_SECONDS;
    setCountdownLeft(remaining);
    if (tickSoundRef.current) playDrillTick(false);

    const tick = () => {
      remaining = Math.ceil((deadline - performance.now()) / 1000);
      if (remaining > 0) {
        setCountdownLeft(remaining);
        if (tickSoundRef.current) playDrillTick(false);
        countdownTimerRef.current = window.setTimeout(tick, deadline - performance.now() - (remaining - 1) * 1000);
      } else {
        countdownTimerRef.current = null;
        countdownDoneAlgRef.current = activeAlg.trim();
        setCountdownLeft(null);
        if (tickSoundRef.current) playDrillTick(true);
        startPlaybackNow(true);
      }
    };
    countdownTimerRef.current = window.setTimeout(tick, 1000);
  }, [activeAlg, clearPendingTimers, startPlaybackNow]);

  // Auto-apply queued alg and start 3s countdown when Next jumps across items
  useEffect(() => {
    if (!active) return;
    const targetAlg = pendingQueueCountdownRef.current;
    if (!targetAlg) return;
    if (pendingQueueAlgRef.current && item.key) {
      const queuedEntry = activeQueueIndex >= 0 ? queue[activeQueueIndex] : null;
      if (queuedEntry && queuedEntry.itemKey === item.key && activeAlg.trim() !== targetAlg) {
        setSelectedAlg(queuedEntry.alg);
        return;
      }
    }
    if (activeAlg.trim() === targetAlg) {
      pendingQueueAlgRef.current = null;
      pendingQueueCountdownRef.current = null;
      countdownDoneAlgRef.current = null;
      startFirstSetCountdown();
    }
  }, [active, activeAlg, item.key, activeQueueIndex, queue, startFirstSetCountdown]);

  const changeSpeed = useCallback(
    (nextSpeed: number) => {
      speedRef.current = nextSpeed;
      setSpeed(nextSpeed);
      onUpdateDrillPrefs({speed: nextSpeed});
      // Track lowest speed played during an active set, never after Clean? is shown
      if (
        (isPlaying || displayIndexRef.current > 0) &&
        !awaitingClean &&
        !setCompleteRef.current
      ) {
        setLowestSpeedRef.current = trackLowestSetSpeed(
          setLowestSpeedRef.current,
          nextSpeed,
        );
      }
    },
    [isPlaying, awaitingClean, onUpdateDrillPrefs],
  );

  const selectAlg = useCallback(
    (nextAlg: string) => {
      clearPendingTimers();
      pendingQueueAlgRef.current = null;
      pendingQueueCountdownRef.current = null;
      pendingCleanSpeedRef.current = null;
      setPendingCleanSpeed(null);
      setLowestSpeedRef.current = null;
      setAwaitingClean(false);
      setSelectedAlg(nextAlg);
      setIsPlaying(false);
      setAutoPlay(false);
      setSetComplete(false);
      setDisplayIndex(0);
      setSeqId(prev => prev + 1);
    },
    [clearPendingTimers],
  );

  const selectAutoReps = useCallback(() => {
    clearPendingTimers();
    pendingCleanSpeedRef.current = null;
    setPendingCleanSpeed(null);
    setLowestSpeedRef.current = null;
    setAwaitingClean(false);
    setCustomReps(null);
    setIsPlaying(false);
    setAutoPlay(false);
    setSetComplete(false);
    setDisplayIndex(0);
    setSeqId(prev => prev + 1);
  }, [clearPendingTimers]);

  const selectCustomReps = useCallback(
    (reps: number) => {
      clearPendingTimers();
      pendingCleanSpeedRef.current = null;
      setPendingCleanSpeed(null);
      setLowestSpeedRef.current = null;
      setAwaitingClean(false);
      const adjusted = roundUpToCycleMultiple(reps, cycle.repsPerSet);
      setCustomReps(adjusted);
      setIsPlaying(false);
      setAutoPlay(false);
      setSetComplete(false);
      setDisplayIndex(0);
      setSeqId(prev => prev + 1);
    },
    [clearPendingTimers, cycle.repsPerSet],
  );

  const restart = useCallback(() => {
    clearPendingTimers();
    countdownDoneAlgRef.current = null;
    fallbackNextTsRef.current = null;
    pendingCleanSpeedRef.current = null;
    setPendingCleanSpeed(null);
    setLowestSpeedRef.current = null;
    setAwaitingClean(false);
    setIsPlaying(false);
    setAutoPlay(false);
    setSetComplete(false);
    setDisplayIndex(0);
    setSeqId(prev => prev + 1);
  }, [clearPendingTimers]);

  const togglePlay = useCallback(() => {
    if (cycle.moves.length === 0) return;
    if (awaitingClean) return;
    if (countdownLeft !== null || autoNextPending) {
      clearPendingTimers();
      return;
    }
    if (setComplete) {
      startPlaybackNow(true);
      return;
    }
    const algKey = activeAlg.trim();
    if (!isPlaying && displayIndexRef.current === 0 && countdownDoneAlgRef.current !== algKey) {
      startFirstSetCountdown();
      return;
    }
    startPlaybackNow(false);
  }, [
    activeAlg,
    clearPendingTimers,
    awaitingClean,
    autoNextPending,
    countdownLeft,
    cycle.moves.length,
    isPlaying,
    setComplete,
    startPlaybackNow,
    startFirstSetCountdown,
  ]);

  const answerClean = useCallback(
    (clean: boolean) => {
      if (!awaitingClean) return;
      const recordedSpeed = pendingCleanSpeedRef.current ?? speedRef.current;
      const algKey = activeAlg.trim();
      let isNewBest = false;
      const prevBestRaw = drillBestSpeeds?.[algKey];
      const prevBest = typeof prevBestRaw === 'number' && Number.isFinite(prevBestRaw) ? prevBestRaw : null;

      if (clean && algKey) {
        isNewBest = prevBest === null || recordedSpeed > prevBest;
        onRecordDrillBestSpeed(algKey, recordedSpeed);
        if (isNewBest) {
          setNewBestFlash(true);
          if (newBestTimerRef.current !== null) window.clearTimeout(newBestTimerRef.current);
          newBestTimerRef.current = window.setTimeout(() => {
            newBestTimerRef.current = null;
            setNewBestFlash(false);
          }, 2200);
        }
      }

      setSessionStats(prev => {
        const nextBests = [...prev.newBests];
        if (clean && isNewBest && algKey) {
          const existingIdx = nextBests.findIndex(b => b.alg === algKey);
          if (existingIdx >= 0) {
            nextBests[existingIdx] = {
              ...nextBests[existingIdx],
              newBestMps: recordedSpeed,
            };
          } else {
            nextBests.push({
              alg: algKey,
              label: `${item.label} · ${SLOT_ABBR[item.slot]}`,
              prevBestMps: prevBest,
              newBestMps: recordedSpeed,
            });
          }
        }
        return {
          ...prev,
          cleanSets: prev.cleanSets + (clean ? 1 : 0),
          uncleanSets: prev.uncleanSets + (clean ? 0 : 1),
          progress: rateSet(prev.progress, algKey, `${item.label} · ${SLOT_ABBR[item.slot]}`, clean, recordedSpeed),
          newBests: nextBests,
        };
      });

      onUpdateDrillPrefs({reviewKeys: reviewAfterSet(drillPrefs.reviewKeys ?? [], item.key, clean)});
      pendingCleanSpeedRef.current = null;
      setPendingCleanSpeed(null);
      setAwaitingClean(false);
      if (!pushMyLimit) return;
      const nextSpeed = adjustDrillSpeedPercent(recordedSpeed, clean);
      setLowestSpeedRef.current = nextSpeed;
      speedRef.current = nextSpeed;
      setSpeed(nextSpeed);
      setAutoNextPending(true);

      if (autoNextTimerRef.current !== null) {
        window.clearTimeout(autoNextTimerRef.current);
      }
      autoNextTimerRef.current = window.setTimeout(() => {
        autoNextTimerRef.current = null;
        setAutoNextPending(false);
        startPlaybackNow(true);
      }, DRILL_AUTO_NEXT_BEAT_MS);
    },
    [
      activeAlg,
      awaitingClean,
      pushMyLimit,
      drillPrefs.reviewKeys,
      onUpdateDrillPrefs,
      item.key,
      item.label,
      item.slot,
      onRecordDrillBestSpeed,
      startPlaybackNow,
      drillBestSpeeds,
    ],
  );

  const addQueueItem = useCallback(
    (params: {itemKey: string; label: string; slot: SlotName; alg: string}) => {
      const normalizedAlg = params.alg.trim();
      if (!normalizedAlg) return;
      if (queue.some(q => q.itemKey === params.itemKey && q.alg === normalizedAlg)) return;
      const nextItem = createDrillQueueItem({...params, alg: normalizedAlg});
      onSetDrillQueue([...queue, nextItem]);
    },
    [queue, onSetDrillQueue],
  );

  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      const next = reorderDrillQueue(queue, fromIndex, toIndex);
      if (next === queue) return;
      onSetDrillQueue(next);
      setActiveQueueIndex(prev => {
        if (prev === fromIndex) return toIndex;
        if (fromIndex < prev && toIndex >= prev) return prev - 1;
        if (fromIndex > prev && toIndex <= prev) return prev + 1;
        return prev;
      });
    },
    [queue, onSetDrillQueue],
  );

  const removeQueueItem = useCallback(
    (id: string) => {
      const removedIdx = queue.findIndex(q => q.id === id);
      if (removedIdx < 0) return;
      onSetDrillQueue(removeDrillQueueItem(queue, id));
      setActiveQueueIndex(prev => {
        if (prev === removedIdx) return -1;
        if (removedIdx < prev) return prev - 1;
        return prev;
      });
    },
    [queue, onSetDrillQueue],
  );

  const clearQueue = useCallback(() => {
    onSetDrillQueue([]);
    setActiveQueueIndex(-1);
  }, [onSetDrillQueue]);

  const jumpToQueueIndex = useCallback(
    (index: number) => {
      const entry = queue[index];
      if (!entry) return;
      clearPendingTimers();
      countdownDoneAlgRef.current = null;
      fallbackNextTsRef.current = null;
      pendingCleanSpeedRef.current = null;
      setPendingCleanSpeed(null);
      setLowestSpeedRef.current = null;
      setAwaitingClean(false);
      setIsPlaying(false);
      setAutoPlay(false);
      setSetComplete(false);
      setDisplayIndex(0);
      setSeqId(prev => prev + 1);
      setActiveQueueIndex(index);

      if (entry.itemKey !== item.key) {
        pendingQueueAlgRef.current = entry.alg;
        pendingQueueCountdownRef.current = entry.alg.trim();
        setSelectedAlg(entry.alg);
        onJumpToLibraryItem(entry.itemKey);
      } else if (entry.alg.trim() !== activeAlg.trim()) {
        pendingQueueAlgRef.current = entry.alg;
        pendingQueueCountdownRef.current = entry.alg.trim();
        setSelectedAlg(entry.alg);
      } else {
        pendingQueueAlgRef.current = null;
        pendingQueueCountdownRef.current = null;
        startFirstSetCountdown();
      }
    },
    [queue, clearPendingTimers, item.key, activeAlg, onJumpToLibraryItem, startFirstSetCountdown],
  );

  const startSession = useCallback(
    (items: Array<{itemKey: string; label: string; slot: SlotName; alg: string}>) => {
      if (items.length === 0) return;
      const nextQueue = items.map(entry =>
        createDrillQueueItem({...entry, alg: entry.alg.trim()}),
      );
      onSetDrillQueue(nextQueue);
      const first = nextQueue[0];
      clearPendingTimers();
      countdownDoneAlgRef.current = null;
      fallbackNextTsRef.current = null;
      pendingCleanSpeedRef.current = null;
      setPendingCleanSpeed(null);
      setLowestSpeedRef.current = null;
      setAwaitingClean(false);
      setIsPlaying(false);
      setAutoPlay(false);
      setSetComplete(false);
      setDisplayIndex(0);
      setSeqId(prev => prev + 1);
      setActiveQueueIndex(0);

      if (first.itemKey !== item.key) {
        pendingQueueAlgRef.current = first.alg;
        pendingQueueCountdownRef.current = first.alg.trim();
        setSelectedAlg(first.alg);
        onJumpToLibraryItem(first.itemKey);
      } else if (first.alg.trim() !== activeAlg.trim()) {
        pendingQueueAlgRef.current = first.alg;
        pendingQueueCountdownRef.current = first.alg.trim();
        setSelectedAlg(first.alg);
      } else {
        pendingQueueAlgRef.current = null;
        pendingQueueCountdownRef.current = null;
        startFirstSetCountdown();
      }
    },
    [onSetDrillQueue, clearPendingTimers, item.key, activeAlg, onJumpToLibraryItem, startFirstSetCountdown],
  );

  const queueNext = useCallback(() => {
    if (queue.length === 0) return;
    const nextIdx =
      activeQueueIndex >= 0 && activeQueueIndex < queue.length
        ? (activeQueueIndex + 1) % queue.length
        : 0;
    jumpToQueueIndex(nextIdx);
  }, [queue.length, activeQueueIndex, jumpToQueueIndex]);

  const endSession = useCallback(() => {
    clearPendingTimers();
    fallbackNextTsRef.current = null;
    pendingQueueAlgRef.current = null;
    pendingQueueCountdownRef.current = null;
    setIsPlaying(false);
    setAutoPlay(false);
    setAwaitingClean(false);
    setStopReq(prev => prev + 1);
    setSummaryOpen(true);
  }, [clearPendingTimers]);

  const closeSummary = useCallback(() => {
    setSummaryOpen(false);
    setCompletedSets(0);
    setSessionStats({
      totalReps: 0,
      cleanSets: 0,
      uncleanSets: 0,
      newBests: [],
      progress: [],
    });
  }, []);

  const canEndSession =
    sessionStats.totalReps > 0 ||
    sessionStats.cleanSets > 0 ||
    sessionStats.uncleanSets > 0 ||
    sessionStats.newBests.length > 0;

  const handleMoveStartSync = useCallback((idx: number) => {
    panelRef.current?.syncDisplayIndex(idx, false);
    panelRef.current?.syncProgress(0);
    if (idx > 0 && tickSoundRef.current && algLenRef.current > 0) {
      playDrillTick((idx - 1) % algLenRef.current === 0);
    }
  }, []);

  const handleAnimProgress = useCallback((_token: string, progress: number) => {
    panelRef.current?.syncProgress(progress);
  }, []);

  const handleLoopCycle = useCallback(() => {
    setCompletedSets(prev => prev + 1);
    const reps = targetRepsRef.current;
    setSessionStats(prev => ({
      ...prev,
      totalReps: prev.totalReps + reps,
    }));
    const algKey = activeAlgRef.current.trim();
    if (algKey) onRecordDrillRepsRef.current(algKey, reps);
  }, []);

  const handleStageIndexChange = useCallback((idx: number) => {
    displayIndexRef.current = idx;
    setDisplayIndex(idx);
  }, []);

  const handleStagePlayingChange = useCallback((playing: boolean) => {
    if (playing && (displayIndexRef.current === 0 || setLowestSpeedRef.current === null)) {
      setLowestSpeedRef.current = speedRef.current;
    }
    setIsPlaying(playing);
    if (
      !playing &&
      shouldRateRef.current &&
      totalMovesRef.current > 0 &&
      displayIndexRef.current >= totalMovesRef.current &&
      !setCompleteRef.current
    ) {
      setCompleteRef.current = true;
      panelRef.current?.syncDisplayIndex(totalMovesRef.current, true);
      setSetComplete(true);
      setCompletedSets(prev => prev + 1);
      const reps = targetRepsRef.current;
      setSessionStats(prev => ({
        ...prev,
        totalReps: prev.totalReps + reps,
      }));
      const algKey = activeAlgRef.current.trim();
      if (algKey) onRecordDrillRepsRef.current(algKey, reps);
      setAutoPlay(false);
      const snapshot = setLowestSpeedRef.current ?? speedRef.current;
      pendingCleanSpeedRef.current = snapshot;
      setPendingCleanSpeed(snapshot);
      setAwaitingClean(true);
    }
  }, []);

  // Drift-corrected wall-clock fallback stepper used only when the 3D cube is hidden or WebGL is unavailable
  useEffect(() => {
    if (!active || useCubeStageClock || !isPlaying || repeatedMoves.length === 0) {
      fallbackNextTsRef.current = null;
      return;
    }

    const activeToken =
      displayIndex > 0 ? repeatedMoves[displayIndex - 1] ?? '' : '';
    const moveDurationMs =
      displayIndex === 0
        ? 16
        : getDrillTokenDurationMs(activeToken, speedRef.current);
    const nowStart = performance.now();
    const plannedStart =
      displayIndex > 0 && fallbackNextTsRef.current !== null
        ? fallbackNextTsRef.current
        : nowStart;
    const targetEndTs = plannedStart + moveDurationMs;
    const delay = Math.max(0, targetEndTs - nowStart);
    let sweepRafId: number | null = null;
    if (displayIndex > 0) {
      const tickSweep = (now: number) => {
        const p = Math.max(0, Math.min(1, (now - plannedStart) / Math.max(1, moveDurationMs)));
        panelRef.current?.syncProgress(p);
        if (p < 1) {
          sweepRafId = window.requestAnimationFrame(tickSweep);
        }
      };
      sweepRafId = window.requestAnimationFrame(tickSweep);
    }

    const timer = window.setTimeout(() => {
      fallbackNextTsRef.current = targetEndTs;
      const nextIndex = displayIndex + 1;
      if (nextIndex > repeatedMoves.length) {
        const reps = targetRepsRef.current;
        const algKey = activeAlgRef.current.trim();
        if (!shouldRateRef.current) {
          setCompletedSets(prev => prev + 1);
          setSessionStats(prev => ({
            ...prev,
            totalReps: prev.totalReps + reps,
          }));
          if (algKey) onRecordDrillRepsRef.current(algKey, reps);
          panelRef.current?.syncDisplayIndex(1, false);
          panelRef.current?.syncProgress(0);
          if (tickSoundRef.current) playDrillTick(true);
          setDisplayIndex(1);
          return;
        }
        fallbackNextTsRef.current = null;
        panelRef.current?.syncDisplayIndex(repeatedMoves.length, true);
        setIsPlaying(false);
        setSetComplete(true);
        setCompletedSets(prev => prev + 1);
        setSessionStats(prev => ({
          ...prev,
          totalReps: prev.totalReps + reps,
        }));
        if (algKey) onRecordDrillRepsRef.current(algKey, reps);
        if (shouldRateRef.current) {
          const snapshot = setLowestSpeedRef.current ?? speedRef.current;
          pendingCleanSpeedRef.current = snapshot;
          setPendingCleanSpeed(snapshot);
          setAwaitingClean(true);
        }
        return;
      }
      panelRef.current?.syncDisplayIndex(nextIndex, false);
      panelRef.current?.syncProgress(0);
      if (tickSoundRef.current && algLenRef.current > 0) {
        playDrillTick((nextIndex - 1) % algLenRef.current === 0);
      }
      setDisplayIndex(nextIndex);
    }, delay);

    return () => {
      window.clearTimeout(timer);
      if (sweepRafId !== null) window.cancelAnimationFrame(sweepRafId);
    };
  }, [active, useCubeStageClock, isPlaying, displayIndex, repeatedMoves.length]);

  const stopOnModeLeave = useCallback(() => {
    clearPendingTimers();
    setAwaitingClean(false);
    setIsPlaying(false);
    setAutoPlay(false);
  }, [clearPendingTimers]);

  const resetOnEnterMode = useCallback(() => {
    clearPendingTimers();
    setAwaitingClean(false);
    setIsPlaying(false);
    setAutoPlay(false);
    setSetComplete(false);
    setDisplayIndex(0);
    setSeqId(s => s + 1);
  }, [clearPendingTimers]);

  const openWithAlg = useCallback(
    (alg: string) => {
      clearPendingTimers();
      pendingQueueAlgRef.current = null;
      pendingQueueCountdownRef.current = null;
      pendingCleanSpeedRef.current = null;
      setPendingCleanSpeed(null);
      setLowestSpeedRef.current = null;
      setAwaitingClean(false);
      setSelectedAlg(alg);
      setIsPlaying(false);
      setAutoPlay(false);
      setSetComplete(false);
      setDisplayIndex(0);
      setSeqId(s => s + 1);
    },
    [clearPendingTimers],
  );

  const resetOnCardChange = useCallback(() => {
    setIsPlaying(false);
    setAutoPlay(false);
    setSetComplete(false);
    setDisplayIndex(0);
    setCompletedSets(0);
    setSelectedAlg(null);
    setSeqId(prev => prev + 1);
  }, []);

  const handleKeyDown = useCallback(
    (ev: KeyboardEvent,restartKey='r'): boolean => {
      if (awaitingClean) {
        if (ev.key === 'y' || ev.key === 'Y' || ev.key === 'Enter') {
          ev.preventDefault();
          answerClean(true);
          return true;
        }
        if (ev.key === 'n' || ev.key === 'N') {
          ev.preventDefault();
          answerClean(false);
          return true;
        }
      }
      if (ev.code === 'Space') {
        ev.preventDefault();
        togglePlay();
        return true;
      }
      if (ev.key.toLowerCase()===restartKey) {
        ev.preventDefault();
        restart();
        return true;
      }
      return false;
    },
    [awaitingClean, answerClean, togglePlay, restart],
  );

  const setupTokens = useMemo(
    () => (baseSequence ? baseSequence.trim().split(/\s+/).filter(Boolean) : []),
    [baseSequence],
  );
  const algSourceLabel = activeAlgOption?.sourceLabel ?? 'Default alg';
  const hasModalOpen = queueModalOpen || summaryOpen;
  const hasCustomOptions = loopSets || tickSound || pushMyLimit || ghostMode;
  const ghostLevel = ghostMode
    ? sessionStats.progress.find(row => row.alg === activeAlg.trim())?.level ?? 0
    : 0;

  return {
    // Derived data
    prefs: drillPrefs,
    ghostMode,
    ghostLevel,
    shouldRate,
    loopSets,
    tickSound,
    pushMyLimit,
    hasCustomOptions,
    hasModalOpen,
    queue,
    activeQueueIndex,
    algOptions,
    activeAlg,
    algSourceLabel,
    cycle,
    baseSequence,
    setupTokens,
    targetReps,
    isAutoReps: customReps === null,
    repeatedMoves,
    currentRep,
    currentMoveIdx,
    completedSets,
    isPlaying,
    autoPlay,
    setComplete,
    seqId,
    togglePlayReq,
    stopReq,
    speed,
    bestMps: activeBestMps,
    newBestFlash,
    countdownLeft,
    awaitingClean,
    pendingCleanSpeed,
    autoNextPending,
    queueModalOpen,
    summaryOpen,
    sessionStats,
    canEndSession,
    panelRef,

    // Actions & handlers
    setQueueModalOpen,
    setStageUnavailable,
    onUpdateDrillPrefs,
    changeSpeed,
    selectAlg,
    selectAutoReps,
    selectCustomReps,
    togglePlay,
    restart,
    answerClean,
    clearPendingTimers,
    addQueueItem,
    moveQueueItem,
    removeQueueItem,
    clearQueue,
    jumpToQueueIndex,
    startSession,
    queueNext,
    endSession,
    closeSummary,
    handleMoveStartSync,
    handleAnimProgress,
    handleLoopCycle,
    handleStageIndexChange,
    handleStagePlayingChange,
    handleKeyDown,
    stopOnModeLeave,
    resetOnEnterMode,
    openWithAlg,
    resetOnCardChange,
  };
}

export type PracticeDrillController = ReturnType<typeof usePracticeDrill>;
