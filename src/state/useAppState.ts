import {prefs,qualifies} from '../training/model';
import {useCallback, useEffect, useRef, useState} from 'react';
import {makeSlotKey} from '../data/slots';
import {
  buildGlassCssVars,
  clampGlassLevel,
  getThemeDefinition,
  isSolidTheme,
  resolveEffectiveColorMode,
} from '../data/themes';
import {DEFAULT_INTERNALS_COLOR, DEFAULT_MAGNET_COLOR, normalizeHexColor} from '../domain/cubeAppearance';
import {getSectionKey} from '../domain/historyNav';
import {
  applyAdvancedStatusToSlots,
  applyCoreStatusToSlots,
  buildAdvancedLearnStatusMap,
  buildCoreLearnStatusMap,
  setAdvancedSlotLearnedInMaps,
  setCoreSlotLearnedInMaps,
} from '../domain/learnProgress';
import {getNewMilestones} from '../domain/milestones';
import type {PracticeCaseItem} from '../domain/practiceScrambles';
import {playFeedbackCue} from '../domain/sound';
import {clampDailyGoal} from '../domain/activity';
import {
  addDrillReps,
  addDrillRepsByDay,
  applyDrillBestSpeed,
  DEFAULT_DRILL_PREFS,
  markDrillNewBestFlare,
} from '../domain/drill';
import {getCaseSlowThresholdMs, qualityFromAttempt, updateSrsCard} from '../domain/srs';
import {clearAllStoredData, getDefaultState, loadInitialState, recordRecentCase, saveState} from '../domain/storage';
import type {
  AlgUserMeta,
  AppState,
  AttemptResult,
  ColorMode,
  CrossColor,
  CubeStyle,
  CasesTabId,
  DrillPrefs,
  DrillQueueItem,
  HistoryEntry,
  LearnStatus,
  MaskingMode,
  MilestoneDef,
  OperatingMode,
  PageId,
  SlotName,
  ThemeId,
} from '../types';

export function useAppState() {
  const [state, setState] = useState<AppState>(() => loadInitialState());
  const [pendingMilestone, setPendingMilestone] = useState<MilestoneDef | null>(null);
  const [learnStatusFilter, setLearnStatusFilter] = useState<'all' | LearnStatus>('all');
  const soundRef = useRef(state.soundFeedback);
  const hapticRef = useRef(state.hapticFeedback);
  soundRef.current = state.soundFeedback;
  hapticRef.current = state.hapticFeedback;

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    if (!state.onboardingCompleted) return;
    const newlyUnlocked = getNewMilestones(state);
    if (!newlyUnlocked.length) return;
    setPendingMilestone(newlyUnlocked[0]);
    setState(prev => ({
      ...prev,
      milestonesSeen: Array.from(new Set([...(prev.milestonesSeen || []), ...newlyUnlocked.map(m => m.id)])),
    }));
    playFeedbackCue('milestone', {sound: soundRef.current, haptic: hapticRef.current});
  }, [state.onboardingCompleted, state.practice.mastered, state.learnStatus, state.history.length, state.milestonesSeen]);

  const hasAppliedThemeRef = useRef(false);
  const themeSwapRafRef = useRef<number | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const def = getThemeDefinition(state.theme);
    const effectiveMode = resolveEffectiveColorMode(def.id, state.colorMode);
    const isLiveSwap = hasAppliedThemeRef.current;
    hasAppliedThemeRef.current = true;

    if (isLiveSwap) {
      root.setAttribute('data-theme-switching', 'true');
      if (themeSwapRafRef.current !== null) {
        window.cancelAnimationFrame(themeSwapRafRef.current);
      }
    }

    root.setAttribute('data-theme', def.id);
    root.setAttribute('data-mode', effectiveMode);
    const effectiveGlass = isSolidTheme(def.id) ? 0 : 65;
    root.setAttribute('data-glass', effectiveGlass === 0 ? 'off' : 'on');
    if (effectiveMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const vars = buildGlassCssVars(effectiveGlass);
    Object.keys(vars).forEach(key => {
      root.style.setProperty(key, vars[key]);
    });
    try {
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'theme-color');
        document.head.appendChild(meta);
      }
      const canvasColor = def?.palettes?.[effectiveMode]?.canvas;
      if (canvasColor) meta.setAttribute('content', canvasColor);
    } catch {
      // ignore DOM errors
    }

    if (isLiveSwap) {
      themeSwapRafRef.current = window.requestAnimationFrame(() => {
        themeSwapRafRef.current = window.requestAnimationFrame(() => {
          root.removeAttribute('data-theme-switching');
          themeSwapRafRef.current = null;
        });
      });
    }

    return () => {
      if (themeSwapRafRef.current !== null) {
        window.cancelAnimationFrame(themeSwapRafRef.current);
        themeSwapRafRef.current = null;
      }
    };
  }, [state.theme, state.colorMode]);

  const readScrollY = () => (typeof window !== 'undefined' ? Math.max(0, Math.round(window.scrollY)) : 0);

  const navigate = useCallback((page: PageId) => {
    const scrollY = readScrollY();
    setState(prev => {
      const prevKey = getSectionKey(prev);
      const prevScroll = prev.viewState?.scrollBySection || {};
      const nextScroll = {...prevScroll, [prevKey]: scrollY};
      const baseView = {
        scrollBySection: nextScroll,
        casesLastView: prev.viewState?.casesLastView || ('list' as const),
        compactLayout: Boolean(prev.viewState?.compactLayout),
      };

      const targetPage: PageId = page === 'guide' ? 'cases' : page;

      if (page === 'guide') {
        return {
          ...prev,
          page: 'cases',
          caseDetail: false,
          advancedDetail: false,
          casesTab: 'guide',
          viewState: {...baseView, casesLastView: 'list'},
        };
      }
      if (targetPage === 'cases') {
        return {
          ...prev,
          page: 'cases',
          casesTab: prev.casesTab === 'advanced' ? 'advanced' : 'library',
          caseDetail: false,
          advancedDetail: false,
          viewState: {...baseView, casesLastView: 'list'},
        };
      }
      return {
        ...prev,
        page: targetPage,
        viewState: baseView,
      };
    });
  }, []);

  const setCasesTab = useCallback((tab: CasesTabId) => {
    const scrollY = readScrollY();
    setState(prev => {
      const prevKey = getSectionKey(prev);
      const nextScroll = {...(prev.viewState?.scrollBySection || {}), [prevKey]: scrollY};
      return {
        ...prev,
        casesTab: tab,
        caseDetail: false,
        advancedDetail: false,
        viewState: {
          scrollBySection: nextScroll,
          casesLastView: 'list',
          compactLayout: Boolean(prev.viewState?.compactLayout),
        },
      };
    });
  }, []);

  const setCompactLayout = useCallback((compactLayout: boolean) => {
    setState(prev => ({
      ...prev,
      viewState: {
        scrollBySection: prev.viewState?.scrollBySection || {},
        casesLastView: prev.viewState?.casesLastView || 'list',
        compactLayout,
      },
    }));
  }, []);

  const setShowAdvancedCases = useCallback((show: boolean) => {
    const scrollY = readScrollY();
    setState(prev => {
      const switchingTab = !show && prev.casesTab === 'advanced';
      const prevKey = getSectionKey(prev);
      const nextScroll = switchingTab
        ? {...(prev.viewState?.scrollBySection || {}), [prevKey]: scrollY}
        : prev.viewState?.scrollBySection || {};
      return {
        ...prev,
        showAdvancedCases: show,
        casesTab: switchingTab ? 'library' : prev.casesTab,
        advancedDetail: show ? prev.advancedDetail : false,
        viewState: switchingTab
          ? {
              scrollBySection: nextScroll,
              casesLastView: 'list',
              compactLayout: Boolean(prev.viewState?.compactLayout),
            }
          : prev.viewState,
      };
    });
  }, []);

  const openCaseDetail = useCallback((caseNo: number, slot: SlotName = 'Front Right') => {
    const scrollY = readScrollY();
    const clampedNo = Math.max(1, Math.min(41, caseNo));
    setState(prev => {
      const prevKey = getSectionKey(prev);
      const nextScroll = {...(prev.viewState?.scrollBySection || {}), [prevKey]: scrollY};
      return {
        ...prev,
        page: 'cases',
        casesTab: 'library',
        caseDetail: true,
        advancedDetail: false,
        caseNo: clampedNo,
        slot,
        recentCases: recordRecentCase(prev.recentCases, {kind: 'core', id: String(clampedNo), slot}),
        viewState: {
          scrollBySection: nextScroll,
          casesLastView: 'detail',
          compactLayout: Boolean(prev.viewState?.compactLayout),
        },
      };
    });
  }, []);

  const openAdvancedCaseDetail = useCallback((caseId: string, slot: SlotName = 'Front Right') => {
    const scrollY = readScrollY();
    setState(prev => {
      const prevKey = getSectionKey(prev);
      const nextScroll = {...(prev.viewState?.scrollBySection || {}), [prevKey]: scrollY};
      return {
        ...prev,
        page: 'cases',
        casesTab: 'advanced',
        caseDetail: false,
        advancedDetail: true,
        advancedCaseId: caseId,
        slot,
        recentCases: recordRecentCase(prev.recentCases, {kind: 'advanced', id: caseId, slot}),
        viewState: {
          scrollBySection: nextScroll,
          casesLastView: 'advanced-detail',
          compactLayout: Boolean(prev.viewState?.compactLayout),
        },
      };
    });
  }, []);

  const openCasesWithStatus = useCallback((status: 'all' | LearnStatus) => {
    const scrollY = readScrollY();
    setLearnStatusFilter(status);
    setState(prev => {
      const prevKey = getSectionKey(prev);
      const nextScroll = {...(prev.viewState?.scrollBySection || {}), [prevKey]: scrollY};
      return {
        ...prev,
        page: 'cases',
        casesTab: 'library',
        caseDetail: false,
        advancedDetail: false,
        viewState: {
          scrollBySection: nextScroll,
          casesLastView: 'list',
          compactLayout: Boolean(prev.viewState?.compactLayout),
        },
      };
    });
  }, []);

  const setSlot = useCallback((slot: SlotName) => {
    setState(prev => ({
      ...prev,
      slot,
      recentCases:
        prev.page === 'cases' && prev.caseDetail
          ? recordRecentCase(prev.recentCases, {kind: 'core', id: String(prev.caseNo), slot})
          : prev.page === 'cases' && prev.advancedDetail
            ? recordRecentCase(prev.recentCases, {kind: 'advanced', id: prev.advancedCaseId, slot})
            : prev.recentCases,
    }));
  }, []);

  const setLearnStatus = useCallback((caseNo: number, status: LearnStatus) => {
    setState(prev => {
      const learnSlots = applyCoreStatusToSlots(prev.learnSlots, caseNo, status);
      return {...prev, learnSlots, learnStatus: buildCoreLearnStatusMap(learnSlots)};
    });
  }, []);

  const setAdvancedLearnStatus = useCallback((caseId: string, status: LearnStatus) => {
    setState(prev => {
      const advancedLearnSlots = applyAdvancedStatusToSlots(prev.advancedLearnSlots, caseId, status);
      return {
        ...prev,
        advancedLearnSlots,
        advancedLearnStatus: buildAdvancedLearnStatusMap(advancedLearnSlots),
      };
    });
  }, []);

  const setCoreSlotLearned = useCallback((caseNo: number, slot: SlotName, learned: boolean) => {
    setState(prev => {
      const next = setCoreSlotLearnedInMaps(prev.learnSlots, prev.learnStatus, caseNo, slot, learned);
      return {...prev, ...next};
    });
  }, []);

  const setAdvancedSlotLearned = useCallback((caseId: string, slot: SlotName, learned: boolean) => {
    setState(prev => {
      const next = setAdvancedSlotLearnedInMaps(
        prev.advancedLearnSlots,
        prev.advancedLearnStatus,
        caseId,
        slot,
        learned,
      );
      return {...prev, ...next};
    });
  }, []);

  const setSlotKeyPreferred = useCallback((key: string, alg: string) => {
    setState(prev => ({...prev, preferred: {...prev.preferred, [key]: alg}}));
  }, []);

  const addSlotKeyCustom = useCallback((key: string, alg: string) => {
    setState(prev => ({...prev, custom: {...prev.custom, [key]: [...(prev.custom[key] || []), alg]}}));
  }, []);

  const editSlotKeyCustom = useCallback((key: string, index: number, nextAlg: string) => {
    setState(prev => {
      const list = [...(prev.custom[key] || [])];
      const oldAlg = list[index];
      if (oldAlg === undefined) return prev;
      list[index] = nextAlg;
      const preferred = {...prev.preferred};
      if (preferred[key] === oldAlg) preferred[key] = nextAlg;
      return {...prev, custom: {...prev.custom, [key]: list}, preferred};
    });
  }, []);

  const deleteSlotKeyCustom = useCallback((key: string, index: number) => {
    setState(prev => {
      const list = [...(prev.custom[key] || [])];
      const oldAlg = list[index];
      if (oldAlg === undefined) return prev;
      list.splice(index, 1);
      const preferred = {...prev.preferred};
      if (preferred[key] === oldAlg) delete preferred[key];
      return {...prev, custom: {...prev.custom, [key]: list}, preferred};
    });
  }, []);

  const restoreSlotKeyOriginals = useCallback((key: string) => {
    setState(prev => {
      const custom = {...prev.custom};
      const preferred = {...prev.preferred};
      delete custom[key];
      delete preferred[key];
      return {...prev, custom, preferred};
    });
  }, []);

  const setPreferredAlgorithm = useCallback(
    (caseNo: number, slot: SlotName, alg: string) => setSlotKeyPreferred(makeSlotKey(caseNo, slot), alg),
    [setSlotKeyPreferred],
  );

  const addCustomAlgorithm = useCallback(
    (caseNo: number, slot: SlotName, alg: string) => addSlotKeyCustom(makeSlotKey(caseNo, slot), alg),
    [addSlotKeyCustom],
  );

  const editCustomAlgorithm = useCallback(
    (caseNo: number, slot: SlotName, index: number, nextAlg: string) =>
      editSlotKeyCustom(makeSlotKey(caseNo, slot), index, nextAlg),
    [editSlotKeyCustom],
  );

  const deleteCustomAlgorithm = useCallback(
    (caseNo: number, slot: SlotName, index: number) => deleteSlotKeyCustom(makeSlotKey(caseNo, slot), index),
    [deleteSlotKeyCustom],
  );

  const restoreOriginals = useCallback(
    (caseNo: number, slot: SlotName) => restoreSlotKeyOriginals(makeSlotKey(caseNo, slot)),
    [restoreSlotKeyOriginals],
  );

  const resetJourney = useCallback(() => {
    clearAllStoredData();
    const fresh = getDefaultState();
    saveState(fresh);
    setPendingMilestone(null);
    setLearnStatusFilter('all');
    setState(fresh);
  }, []);

  const setTheme = useCallback(
    (theme: ThemeId) =>
      setState(prev => ({
        ...prev,
        theme,
        colorMode: resolveEffectiveColorMode(theme, prev.colorMode),
      })),
    [],
  );
  const setColorMode = useCallback(
    (colorMode: ColorMode) =>
      setState(prev => ({
        ...prev,
        colorMode,
      })),
    [],
  );
  const toggleColorMode = useCallback(
    () =>
      setState(prev => ({
        ...prev,
        colorMode: prev.colorMode === 'dark' ? 'light' : 'dark',
      })),
    [],
  );
  const setGlassLevel = useCallback(
    (glassLevel: number) => setState(prev => ({...prev, glassLevel: clampGlassLevel(glassLevel)})),
    [],
  );
  const setCrossColor = useCallback((crossColor: CrossColor) => setState(prev => ({...prev, crossColor})), []);
  const setMaskingMode = useCallback((maskingMode: MaskingMode) => setState(prev => ({...prev, maskingMode})), []);
  const setCubeStyle = useCallback((cubeStyle: CubeStyle) => setState(prev => ({...prev, cubeStyle})), []);
  const setCubeInternalsColor = useCallback((hex: string) => {
    const next = normalizeHexColor(hex, DEFAULT_INTERNALS_COLOR);
    setState(prev => (prev.cubeInternalsColor === next ? prev : {...prev, cubeInternalsColor: next}));
  }, []);
  const setCubeMagnetColor = useCallback((hex: string) => {
    const next = normalizeHexColor(hex, DEFAULT_MAGNET_COLOR);
    setState(prev => (prev.cubeMagnetColor === next ? prev : {...prev, cubeMagnetColor: next}));
  }, []);
  const resetCubeAppearance = useCallback(
    () =>
      setState(prev => ({
        ...prev,
        cubeInternalsColor: DEFAULT_INTERNALS_COLOR,
        cubeMagnetColor: DEFAULT_MAGNET_COLOR,
      })),
    [],
  );
  const completeOnboarding = useCallback(
    () => setState(prev => ({...prev, onboardingCompleted: true})),
    [],
  );
  const reopenOnboarding = useCallback(
    () => setState(prev => ({...prev, onboardingCompleted: false})),
    [],
  );
  const setSoundFeedback = useCallback(
    (soundFeedback: boolean) => setState(prev => ({...prev, soundFeedback})),
    [],
  );
  const setHapticFeedback = useCallback(
    (hapticFeedback: boolean) => setState(prev => ({...prev, hapticFeedback})),
    [],
  );
  const setOperatingMode = useCallback(
    (operatingMode: OperatingMode) => setState(prev => ({...prev, operatingMode})),
    [],
  );
  const updateAlgMeta = useCallback((algKey: string, patch: Partial<AlgUserMeta>) => {
    setState(prev => {
      const existing = prev.algMeta?.[algKey] || {};
      const next: AlgUserMeta = {...existing, ...patch};
      if (!next.favorite) delete next.favorite;
      if (!next.note?.trim()) delete next.note;
      else next.note = next.note.slice(0, 500);
      if (!next.comfort) delete next.comfort;
      const nextMap = {...(prev.algMeta || {})};
      if (Object.keys(next).length === 0) {
        delete nextMap[algKey];
      } else {
        nextMap[algKey] = next;
      }
      return {...prev, algMeta: nextMap};
    });
  }, []);
  const setInspectionEnabled = useCallback(
    (inspectionEnabled: boolean) => setState(prev => ({...prev, inspectionEnabled})),
    [],
  );
  const updatePracticePrefs = useCallback(
    (
      patch: Partial<
        Pick<AppState['practice'], 'timer' | 'order' | 'randomAuf' | 'strictBlind' | 'recognitionTiming'>
      >,
    ) => {
      setState(prev => ({
        ...prev,
        practice: {
          ...prev.practice,
          ...patch,
        },
      }));
    },
    [],
  );
  const recordPracticeAttempt = useCallback(
    (payload: {
      item: PracticeCaseItem;
      result: AttemptResult;
      durationMs: number | null;
      recognitionMs?: number | null;
      executionMs?: number | null;
      revealed: boolean;
    }) => {
      const {item, result, durationMs, recognitionMs, executionMs, revealed} = payload;
      const now = new Date();
      let unlockedMastered = false;

      setState(prev => {
        const slotKey = item.key;
        const prevStreak = prev.practice.streaks[slotKey] ?? 0;
        const settings=prefs(prev);
        const nextStreak = qualifies({...payload,key:slotKey,at:now.toISOString()},settings) ? prevStreak + 1 : 0;
        const wasMastered = Boolean(prev.practice.mastered[slotKey]);
        const nowMastered = wasMastered || nextStreak >= settings.count;
        if (!wasMastered && nowMastered) unlockedMastered = true;

        const nextStreaks = {...prev.practice.streaks, [slotKey]: nextStreak};
        const nextMastered = {...prev.practice.mastered};
        if (nowMastered) nextMastered[slotKey] = true;

        const validMs = typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0 ? Math.round(durationMs) : null;
        const validRecMs = typeof recognitionMs === 'number' && Number.isFinite(recognitionMs) && recognitionMs >= 0 ? Math.round(recognitionMs) : null;
        const validExecMs = typeof executionMs === 'number' && Number.isFinite(executionMs) && executionMs >= 0 ? Math.round(executionMs) : null;
        const nextElapsed = validMs !== null ? [...prev.elapsed, validMs] : prev.elapsed;

        let nextHistory = prev.history;
        let nextSrs = prev.srs;
        if (item.kind === 'core' && item.caseNo !== null) {
          const slowThresholdMs = getCaseSlowThresholdMs(prev.history, item.caseNo);
          const entry: HistoryEntry = {
            case: item.caseNo,
            slot: item.slot,
            result,
            durationMs: validMs,
            ...(validRecMs !== null ? {recognitionMs: validRecMs} : {}),
            ...(validExecMs !== null ? {executionMs: validExecMs} : {}),
            revealed: Boolean(revealed),
            at: now.toISOString(),
          };
          nextHistory = [...prev.history, entry];
          const quality = qualityFromAttempt(
            result !== 'incorrect',
            result === 'assisted' || revealed,
            validMs,
            slowThresholdMs,
          );
          nextSrs = {
            ...prev.srs,
            [slotKey]: updateSrsCard(prev.srs[slotKey], quality, now),
          };
        }

        return {
          ...prev,
          attempts: prev.attempts + 1,
          correct: prev.correct + (result === 'correct' ? 1 : 0),
          incorrect: prev.incorrect + (result === 'incorrect' ? 1 : 0),
          reveals: prev.reveals + (revealed ? 1 : 0),
          elapsed: nextElapsed,
          history: nextHistory,
          ...(item.kind === 'advanced' && {
            advancedHistory:[...prev.advancedHistory??[],{key:slotKey,at:now.toISOString(),result,durationMs:validMs,recognitionMs:validRecMs,executionMs:validExecMs,revealed}],
            advancedReviews: {...prev.advancedReviews, [slotKey]: {
              at: now.toISOString(), missed: result !== 'correct' || revealed, ms: validExecMs ?? validMs,
            }},
            drillRepsByDay: addDrillRepsByDay(prev.drillRepsByDay, 1),
          }),
          srs: item.kind==='advanced'?{...nextSrs,[slotKey]:updateSrsCard(prev.srs[slotKey],
            qualityFromAttempt(result!=='incorrect',result==='assisted'||revealed,validMs,prefs(prev).execution*1000),now)}:nextSrs,
          practice: {
            ...prev.practice,
            streaks: nextStreaks,
            mastered: nextMastered,
          },
        };
      });

      const cue = unlockedMastered
        ? 'mastered'
        : result === 'incorrect'
          ? 'incorrect'
          : 'correct';
      playFeedbackCue(cue, {sound: soundRef.current, haptic: hapticRef.current});
    },
    [],
  );
  const recordDrillBestSpeed = useCallback((alg: string, mps: number) => {
    let achievedBest = false;
    setState(prev => {
      const {next, isNewBest} = applyDrillBestSpeed(prev.drillBestSpeeds, alg, mps);
      if (!isNewBest) return prev;
      achievedBest = true;
      markDrillNewBestFlare();
      return {...prev, drillBestSpeeds: next};
    });
    if (achievedBest) {
      playFeedbackCue('new_best', {sound: soundRef.current, haptic: hapticRef.current});
    }
  }, []);
  const recordDrillReps = useCallback((alg: string, reps: number) => {
    setState(prev => {
      const next = addDrillReps(prev.drillTotalReps, alg, reps);
      const nextByDay = addDrillRepsByDay(prev.drillRepsByDay, reps);
      if (next === prev.drillTotalReps && nextByDay === prev.drillRepsByDay) return prev;
      return {...prev, drillTotalReps: next, drillRepsByDay: nextByDay};
    });
  }, []);
  const setDailyGoal = useCallback((goal: number) => {
    const clamped = clampDailyGoal(goal);
    setState(prev => (prev.dailyGoal === clamped ? prev : {...prev, dailyGoal: clamped}));
  }, []);
  const updateDrillPrefs = useCallback((patch: Partial<DrillPrefs>) => {
    setState(prev => ({
      ...prev,
      drillPrefs: {
        ...(prev.drillPrefs ?? DEFAULT_DRILL_PREFS),
        ...patch,
      },
    }));
  }, []);
  const setDrillQueue = useCallback((nextQueue: DrillQueueItem[]) => {
    setState(prev => ({
      ...prev,
      drillQueue: nextQueue,
    }));
  }, []);
  const importBackupState = useCallback((nextState: AppState) => setState(nextState), []);
  const dismissMilestone = useCallback(() => setPendingMilestone(null), []);

  return {
    state,
    setState,
    pendingMilestone,
    dismissMilestone,
    navigate,
    setCasesTab,
    setCompactLayout,
    setShowAdvancedCases,
    openCaseDetail,
    openAdvancedCaseDetail,
    openCasesWithStatus,
    learnStatusFilter,
    setLearnStatusFilter,
    setSlot,
    setLearnStatus,
    setAdvancedLearnStatus,
    setCoreSlotLearned,
    setAdvancedSlotLearned,
    setPreferredAlgorithm,
    addCustomAlgorithm,
    editCustomAlgorithm,
    deleteCustomAlgorithm,
    restoreOriginals,
    setSlotKeyPreferred,
    addSlotKeyCustom,
    editSlotKeyCustom,
    deleteSlotKeyCustom,
    restoreSlotKeyOriginals,
    resetJourney,
    setTheme,
    setColorMode,
    toggleColorMode,
    setGlassLevel,
    setCrossColor,
    setMaskingMode,
    setCubeStyle,
    setCubeInternalsColor,
    setCubeMagnetColor,
    resetCubeAppearance,
    completeOnboarding,
    reopenOnboarding,
    setSoundFeedback,
    setHapticFeedback,
    setOperatingMode,
    updateAlgMeta,
    setInspectionEnabled,
    updatePracticePrefs,
    recordPracticeAttempt,
    recordDrillBestSpeed,
    recordDrillReps,
    setDailyGoal,
    updateDrillPrefs,
    setDrillQueue,
    importBackupState,
  };
}
