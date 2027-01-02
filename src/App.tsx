import {Training} from './training/Training';
import type {DrillRequest} from './domain/dashboard';
import {lazy, memo, startTransition, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {makeSlotKey} from './data/slots';
import {customAlgorithmError} from './domain/cube';
import {DEFAULT_INTERNALS_COLOR, DEFAULT_MAGNET_COLOR, normalizeHexColor} from './domain/cubeAppearance';
import {
  buildRouteHash,
  getSectionKey,
  isNavHistoryState,
  parseRouteHash,
  routeSnapshotFromState,
  type NavHistoryState,
  type NavOrigin,
} from './domain/historyNav';
import {bindAudioUnlock} from './domain/sound';
import {recordRecentCase} from './domain/storage';
import {CubeStyleProvider} from './state/CubeStyleContext';
import {HapticProvider} from './state/HapticContext';
import {useAppState} from './state/useAppState';
import type {DialogConfig, SlotName, ToastState} from './types';
import {ConfirmPromptDialog, ToastBanner} from './components/FeedbackUI';
import {MilestoneModal} from './components/MilestoneModal';
import {Header, MobileNav} from './components/Navigation';
import {OnboardingOverlay} from './components/OnboardingOverlay';
import {PwaOverlays} from './components/PwaOverlays';
import {ShortcutsDialog} from './components/ShortcutsDialog';
import {SmartCubeMacModal} from './components/SmartCubeMacModal';
import {ThemeBackdrop} from './components/ThemeBackdrop';
import {ThemeSheetOverlay} from './components/ThemeSheetOverlay';
import {HomePage} from './pages/HomePage';
import {useCardSpotlight} from './hooks/useCardSpotlight';

const LearnListPage = lazy(() => import('./pages/LearnListPage').then(m => ({default: m.LearnListPage})));
const AdvancedListPage = lazy(() => import('./pages/AdvancedListPage').then(m => ({default: m.AdvancedListPage})));
const CaseDetailPage = lazy(() => import('./pages/CaseDetailPage').then(m => ({default: m.CaseDetailPage})));
const AdvancedCaseDetailPage = lazy(() => import('./pages/AdvancedCaseDetailPage').then(m => ({default: m.AdvancedCaseDetailPage})));
const NotationGuidePage = lazy(() => import('./pages/NotationGuidePage').then(m => ({default: m.NotationGuidePage})));
const CaseDrill = lazy(() => import('./components/practice/CaseDrill'));
const PracticePage = lazy(() => import('./pages/PracticePage').then(m => ({default: m.PracticePage})));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(m => ({default: m.SettingsPage})));
import type {PracticeDeckMode} from './components/practice/PracticeActiveView';
import type {PracticeStatusFilter} from './domain/practiceScrambles';

const PRACTICE_MODE_STORAGE_KEY = 'f2l-practice-deck-mode';

function readInitialPracticeMode(): PracticeDeckMode {
  try {
    const raw = window.localStorage.getItem(PRACTICE_MODE_STORAGE_KEY);
    if (raw === 'trainer' || raw === 'drill' || raw === 'metronome') return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'trainer';
}

interface PracticeReturnOrigin {
  mode: PracticeDeckMode;
  caseKey: string;
}

interface PendingHistoryIntent {
  mode: 'push' | 'replace';
  returnIdx?: number;
  from?: NavOrigin;
  practiceMode?: PracticeDeckMode;
  practiceCaseKey?: string;
  settingsReturnPage?: 'home' | 'cases' | 'practice' | 'guide';
}

const KeepAlivePane = memo(
  function KeepAlivePane({active, className, children}: {active: boolean; className: string; children: ReactNode}) {
    return <div className={active ? className : 'hidden'}>{children}</div>;
  },
  (prev, next) => !prev.active && !next.active,
);

function RouteFallback() {
  return (
    <div
      className="min-h-[42vh] w-full flex flex-col gap-3 py-2"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="t-well h-10 w-44 rounded-[var(--t-radius-btn)] opacity-50" />
      <div className="t-card h-44 w-full opacity-45" />
    </div>
  );
}

function ScrollRestorer({
  active,
  scrollKey,
  isDetail,
  getScrollY,
}: {
  active: boolean;
  scrollKey: string;
  isDetail: boolean;
  getScrollY: (key: string) => number;
}) {
  useLayoutEffect(() => {
    if (!active) return;
    const targetY = isDetail ? 0 : getScrollY(scrollKey);
    const apply = () => {
      try {
        window.scrollTo({top: targetY, left: 0, behavior: 'instant' as ScrollBehavior});
      } catch {
        window.scrollTo(0, targetY);
      }
    };
    apply();
    if (targetY > 0 && window.scrollY < targetY - 2) {
      const raf = window.requestAnimationFrame(apply);
      return () => window.cancelAnimationFrame(raf);
    }
    return undefined;
  }, [active, scrollKey, isDetail, getScrollY]);
  return null;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function App() {
  useEffect(() => {
    bindAudioUnlock();
  }, []);
  const {
    state,
    setState,
    pendingMilestone,
    dismissMilestone,
    navigate,
    setCasesTab,
    setCompactLayout,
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
  } = useAppState();

  const [dialog, setDialog] = useState<DialogConfig | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [practiceDeckMode, setPracticeDeckModeState] = useState<PracticeDeckMode>(readInitialPracticeMode);
  const [caseDrill, setCaseDrill] = useState<DrillRequest | null>(null);
  useEffect(() => {
    setCaseDrill(null);
  }, [state.page, state.caseDetail, state.advancedDetail, state.caseNo, state.advancedCaseId]);
  const [practiceReturn, setPracticeReturn] = useState<PracticeReturnOrigin | null>(null);
  const [restorePracticeCaseKey, setRestorePracticeCaseKey] = useState<string | null>(null);
  const [initialPracticeStatusFilter, setInitialPracticeStatusFilter] = useState<PracticeStatusFilter | null>(null);
  const [settingsReturnPage, setSettingsReturnPage] = useState<'home' | 'cases' | 'practice' | 'guide'>('home');
  const lastNonSettingsPageRef = useRef<'home' | 'cases' | 'practice' | 'guide'>('home');

  const pageStageKey = getSectionKey(state);
  const currentSectionKeyRef = useRef(pageStageKey);
  currentSectionKeyRef.current = pageStageKey;

  const scrollBySectionRef = useRef<Record<string, number>>(state.viewState?.scrollBySection || {});
  const lastScrollStateRef = useRef(state.viewState?.scrollBySection);
  if (state.viewState?.scrollBySection !== lastScrollStateRef.current) {
    lastScrollStateRef.current = state.viewState?.scrollBySection;
    const nextMap = state.viewState?.scrollBySection || {};
    scrollBySectionRef.current =
      Object.keys(nextMap).length === 0 ? {} : {...scrollBySectionRef.current, ...nextMap};
  }

  const saveScrollNow = useCallback((explicitKey?: string) => {
    const y = Math.max(0, Math.round(window.scrollY));
    const key = explicitKey ?? currentSectionKeyRef.current;
    if (key) {
      scrollBySectionRef.current = {...scrollBySectionRef.current, [key]: y};
    }
    return {key, y};
  }, []);

  const getSavedScrollY = useCallback((key: string) => scrollBySectionRef.current[key] ?? 0, []);

  const historyEntryRef = useRef<NavHistoryState>({f2lNav: true, idx: 0});
  const pendingHistoryRef = useRef<PendingHistoryIntent | null>(null);
  const isApplyingPopRef = useRef(false);
  const historyBootedRef = useRef(false);

  const currentRouteHash = useMemo(() => buildRouteHash(routeSnapshotFromState(state)), [
    state.page,
    state.casesTab,
    state.caseDetail,
    state.advancedDetail,
    state.caseNo,
    state.advancedCaseId,
    state.slot,
  ]);

  useEffect(() => {
    if (state.page !== 'settings') {
      lastNonSettingsPageRef.current = state.page === 'guide' ? 'cases' : state.page;
    }
  }, [state.page]);

  const setPracticeDeckMode = useCallback((next: PracticeDeckMode) => {
    setPracticeDeckModeState(next);
    try {
      window.localStorage.setItem(PRACTICE_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota/privacy failures
    }
  }, []);

  const handleNavigate = useCallback(
    (page: Parameters<typeof navigate>[0]) => {
      saveScrollNow();
      const goingToSettings = page === 'settings' && state.page !== 'settings';
      const returnPage: 'home' | 'cases' | 'practice' | 'guide' =
        state.page === 'settings' ? settingsReturnPage : state.page === 'guide' ? 'cases' : state.page;
      if (goingToSettings) {
        pendingHistoryRef.current = {
          mode: 'push',
          returnIdx: historyEntryRef.current.idx,
          from: 'settings',
          settingsReturnPage: returnPage,
        };
      } else {
        pendingHistoryRef.current = {mode: 'push'};
      }
      startTransition(() => {
        if (goingToSettings) {
          setSettingsReturnPage(returnPage);
        }
        setPracticeReturn(null);
        navigate(page);
      });
    },
    [navigate, saveScrollNow, settingsReturnPage, state.page],
  );

  const handleOpenCasesSubView = useCallback(
    (tab: 'library' | 'advanced' | 'guide') => {
      saveScrollNow();
      pendingHistoryRef.current = {
        mode: 'push',
        returnIdx: historyEntryRef.current.idx,
        from: 'library',
      };
      startTransition(() => {
        setPracticeReturn(null);
        setCasesTab(tab);
      });
    },
    [saveScrollNow, setCasesTab],
  );

  const handleBackFromGuide = useCallback(() => {
    saveScrollNow();
    const entry = historyEntryRef.current;
    // Return to the library that opened the notation guide.
    if (entry.from === 'library' && entry.returnIdx !== undefined && entry.idx > entry.returnIdx && window.location.hash !== '#/cases') {
      window.history.go(entry.returnIdx - entry.idx);
      return;
    }
    pendingHistoryRef.current = {mode: 'replace'};
    startTransition(() => {
      setPracticeReturn(null);
      setCasesTab('library');
    });
  }, [saveScrollNow, setCasesTab]);

  const handleOpenCasesWithStatus = useCallback(
    (status: Parameters<typeof openCasesWithStatus>[0]) => {
      saveScrollNow();
      pendingHistoryRef.current = {mode: 'push'};
      startTransition(() => {
        setPracticeReturn(null);
        openCasesWithStatus(status);
      });
    },
    [openCasesWithStatus, saveScrollNow],
  );

  const handleBackFromSettings = useCallback(() => {
    saveScrollNow();
    const entry = historyEntryRef.current;
    if (entry.from === 'settings' && entry.returnIdx !== undefined && entry.idx > entry.returnIdx) {
      window.history.go(entry.returnIdx - entry.idx);
      return;
    }
    const target = settingsReturnPage || lastNonSettingsPageRef.current || 'home';
    pendingHistoryRef.current = {mode: 'replace'};
    startTransition(() => {
      navigate(target);
    });
  }, [navigate, saveScrollNow, settingsReturnPage]);

  const settingsReturnLabel =
    settingsReturnPage === 'cases'
      ? 'Cases'
      : settingsReturnPage === 'practice'
        ? 'Practice'
        : settingsReturnPage === 'guide'
          ? 'Guide'
          : 'Home';

  const handleOpenCaseFromLibrary = useCallback(
    (caseNo: number, slot: SlotName) => {
      saveScrollNow();
      pendingHistoryRef.current = {
        mode: 'push',
        returnIdx: historyEntryRef.current.idx,
        from: state.page === 'home' ? 'home' : 'library',
      };
      startTransition(() => {
        setPracticeReturn(null);
        openCaseDetail(caseNo, slot);
      });
    },
    [openCaseDetail, saveScrollNow, state.page],
  );

  const handleOpenAdvancedCaseFromLibrary = useCallback(
    (caseId: string, slot: SlotName) => {
      saveScrollNow();
      pendingHistoryRef.current = {
        mode: 'push',
        returnIdx: historyEntryRef.current.idx,
        from: state.page === 'home' ? 'home' : 'advanced',
      };
      startTransition(() => {
        setPracticeReturn(null);
        openAdvancedCaseDetail(caseId, slot);
      });
    },
    [openAdvancedCaseDetail, saveScrollNow, state.page],
  );

  const handleOpenCaseFromPractice = useCallback(
    (caseNo: number, slot: SlotName, itemKey: string) => {
      saveScrollNow();
      pendingHistoryRef.current = {
        mode: 'push',
        returnIdx: historyEntryRef.current.idx,
        from: 'practice',
        practiceMode: practiceDeckMode,
        practiceCaseKey: itemKey,
      };
      startTransition(() => {
        setPracticeReturn({mode: practiceDeckMode, caseKey: itemKey});
        openCaseDetail(caseNo, slot);
      });
    },
    [practiceDeckMode, openCaseDetail, saveScrollNow],
  );

  const handleOpenAdvancedCaseFromPractice = useCallback(
    (caseId: string, slot: SlotName, itemKey: string) => {
      saveScrollNow();
      pendingHistoryRef.current = {
        mode: 'push',
        returnIdx: historyEntryRef.current.idx,
        from: 'practice',
        practiceMode: practiceDeckMode,
        practiceCaseKey: itemKey,
      };
      startTransition(() => {
        setPracticeReturn({mode: practiceDeckMode, caseKey: itemKey});
        openAdvancedCaseDetail(caseId, slot);
      });
    },
    [practiceDeckMode, openAdvancedCaseDetail, saveScrollNow],
  );

  const handleSetSlot = useCallback(
    (slot: SlotName) => {
      if (!pendingHistoryRef.current) {
        pendingHistoryRef.current = {mode: 'replace'};
      }
      setSlot(slot);
    },
    [setSlot],
  );

  const handleChangeCoreCase = useCallback(
    (cNo: number) => {
      const {key: prevKey, y: prevY} = saveScrollNow();
      const entry = historyEntryRef.current;
      pendingHistoryRef.current = {
        mode: 'push',
        ...(entry.returnIdx !== undefined ? {returnIdx: entry.returnIdx} : {}),
        ...(entry.from ? {from: entry.from} : {}),
        ...(entry.practiceMode ? {practiceMode: entry.practiceMode} : {}),
        ...(entry.practiceCaseKey ? {practiceCaseKey: entry.practiceCaseKey} : {}),
      };
      startTransition(() => {
        setState(prev => ({
          ...prev,
          caseNo: cNo,
          recentCases: recordRecentCase(prev.recentCases, {kind: 'core', id: String(cNo), slot: prev.slot}),
          viewState: {
            scrollBySection: {...(prev.viewState?.scrollBySection || {}), [prevKey]: prevY},
            casesLastView: 'detail',
            compactLayout: Boolean(prev.viewState?.compactLayout),
          },
        }));
      });
    },
    [saveScrollNow, setState],
  );

  const handleChangeAdvancedCase = useCallback(
    (caseId: string) => {
      const {key: prevKey, y: prevY} = saveScrollNow();
      const entry = historyEntryRef.current;
      pendingHistoryRef.current = {
        mode: 'push',
        ...(entry.returnIdx !== undefined ? {returnIdx: entry.returnIdx} : {}),
        ...(entry.from ? {from: entry.from} : {}),
        ...(entry.practiceMode ? {practiceMode: entry.practiceMode} : {}),
        ...(entry.practiceCaseKey ? {practiceCaseKey: entry.practiceCaseKey} : {}),
      };
      startTransition(() => {
        setState(prev => ({
          ...prev,
          advancedCaseId: caseId,
          recentCases: recordRecentCase(prev.recentCases, {kind: 'advanced', id: caseId, slot: prev.slot}),
          viewState: {
            scrollBySection: {...(prev.viewState?.scrollBySection || {}), [prevKey]: prevY},
            casesLastView: 'advanced-detail',
            compactLayout: Boolean(prev.viewState?.compactLayout),
          },
        }));
      });
    },
    [saveScrollNow, setState],
  );

  const handleBackFromCaseDetail = useCallback(() => {
    const {key: prevKey, y: prevY} = saveScrollNow();
    const entry = historyEntryRef.current;
    if (entry.returnIdx !== undefined && entry.idx > entry.returnIdx) {
      window.history.go(entry.returnIdx - entry.idx);
      return;
    }
    if (practiceReturn) {
      const origin = practiceReturn;
      pendingHistoryRef.current = {mode: 'replace'};
      startTransition(() => {
        setPracticeReturn(null);
        setPracticeDeckMode(origin.mode);
        setRestorePracticeCaseKey(origin.caseKey);
        setState(prev => ({
          ...prev,
          page: 'practice',
          caseDetail: false,
          advancedDetail: false,
          viewState: {
            scrollBySection: {...(prev.viewState?.scrollBySection || {}), [prevKey]: prevY},
            casesLastView: 'list',
            compactLayout: Boolean(prev.viewState?.compactLayout),
          },
        }));
      });
      return;
    }
    pendingHistoryRef.current = {mode: 'replace'};
    startTransition(() => {
      setState(prev => ({
        ...prev,
        caseDetail: false,
        viewState: {
          scrollBySection: {...(prev.viewState?.scrollBySection || {}), [prevKey]: prevY},
          casesLastView: 'list',
          compactLayout: Boolean(prev.viewState?.compactLayout),
        },
      }));
    });
  }, [practiceReturn, saveScrollNow, setPracticeDeckMode, setState]);

  const handleBackFromAdvancedDetail = useCallback(() => {
    const {key: prevKey, y: prevY} = saveScrollNow();
    const entry = historyEntryRef.current;
    if (entry.returnIdx !== undefined && entry.idx > entry.returnIdx) {
      window.history.go(entry.returnIdx - entry.idx);
      return;
    }
    if (practiceReturn) {
      const origin = practiceReturn;
      pendingHistoryRef.current = {mode: 'replace'};
      startTransition(() => {
        setPracticeReturn(null);
        setPracticeDeckMode(origin.mode);
        setRestorePracticeCaseKey(origin.caseKey);
        setState(prev => ({
          ...prev,
          page: 'practice',
          caseDetail: false,
          advancedDetail: false,
          viewState: {
            scrollBySection: {...(prev.viewState?.scrollBySection || {}), [prevKey]: prevY},
            casesLastView: 'list',
            compactLayout: Boolean(prev.viewState?.compactLayout),
          },
        }));
      });
      return;
    }
    pendingHistoryRef.current = {mode: 'replace'};
    startTransition(() => {
      setState(prev => ({
        ...prev,
        advancedDetail: false,
        viewState: {
          scrollBySection: {...(prev.viewState?.scrollBySection || {}), [prevKey]: prevY},
          casesLastView: 'list',
          compactLayout: Boolean(prev.viewState?.compactLayout),
        },
      }));
    });
  }, [practiceReturn, saveScrollNow, setPracticeDeckMode, setState]);

  // Keep browser history & hash URL synced with active route
  useEffect(() => {
    if (!historyBootedRef.current) {
      historyBootedRef.current = true;
      try {
        if ('scrollRestoration' in window.history) {
          window.history.scrollRestoration = 'manual';
        }
      } catch {
        // ignore unsupported history options
      }

      const rawHash = window.location.hash;
      const parsed = rawHash ? parseRouteHash(rawHash) : null;
      const existingNav = isNavHistoryState(window.history.state) ? window.history.state : null;

      if (parsed) {
        const entry: NavHistoryState = existingNav ?? {f2lNav: true, idx: 0};
        historyEntryRef.current = entry;
        if (!existingNav) {
          try {
            window.history.replaceState(entry, '', window.location.hash);
          } catch {
            // ignore history errors
          }
        }
        if (entry.from === 'practice' && entry.practiceMode && entry.practiceCaseKey && (parsed.caseDetail || parsed.advancedDetail)) {
          setPracticeReturn({mode: entry.practiceMode, caseKey: entry.practiceCaseKey});
        }
        if (parsed.page === 'settings' && entry.settingsReturnPage) {
          setSettingsReturnPage(entry.settingsReturnPage);
        }
        const nextHashFromParsed = buildRouteHash({
          ...routeSnapshotFromState(state),
          ...parsed,
          page: parsed.page ?? routeSnapshotFromState(state).page,
          casesTab: parsed.casesTab ?? routeSnapshotFromState(state).casesTab,
        });
        if (nextHashFromParsed !== currentRouteHash) {
          isApplyingPopRef.current = true;
          startTransition(() => {
            setState(prev => {
              const nextPage = parsed.page ?? prev.page;
              const nextCaseDetail = nextPage === 'cases' ? Boolean(parsed.caseDetail) : false;
              const nextAdvDetail = nextPage === 'cases' ? Boolean(parsed.advancedDetail) : false;
              return {
                ...prev,
                page: nextPage,
                casesTab: parsed.casesTab ?? prev.casesTab ?? 'hub',
                caseDetail: nextCaseDetail,
                advancedDetail: nextAdvDetail,
                ...(parsed.caseNo !== undefined ? {caseNo: parsed.caseNo} : {}),
                ...(parsed.advancedCaseId !== undefined ? {advancedCaseId: parsed.advancedCaseId} : {}),
                ...(parsed.slot !== undefined ? {slot: parsed.slot} : {}),
              };
            });
          });
        }
      } else {
        const entry: NavHistoryState = existingNav ?? {f2lNav: true, idx: 0};
        historyEntryRef.current = entry;
        try {
          window.history.replaceState(entry, '', currentRouteHash);
        } catch {
          // ignore history errors
        }
      }
      return;
    }

    if (isApplyingPopRef.current) {
      isApplyingPopRef.current = false;
      pendingHistoryRef.current = null;
      return;
    }

    const pending = pendingHistoryRef.current;
    pendingHistoryRef.current = null;
    if (window.location.hash === currentRouteHash) return;

    try {
      if (pending?.mode === 'replace') {
        const prevEntry = historyEntryRef.current;
        const nextEntry: NavHistoryState = {
          ...prevEntry,
          f2lNav: true,
          ...(pending.returnIdx !== undefined ? {returnIdx: pending.returnIdx} : {}),
          ...(pending.from ? {from: pending.from} : {}),
          ...(pending.practiceMode ? {practiceMode: pending.practiceMode} : {}),
          ...(pending.practiceCaseKey ? {practiceCaseKey: pending.practiceCaseKey} : {}),
          ...(pending.settingsReturnPage ? {settingsReturnPage: pending.settingsReturnPage} : {}),
        };
        window.history.replaceState(nextEntry, '', currentRouteHash);
        historyEntryRef.current = nextEntry;
      } else {
        const nextEntry: NavHistoryState = {
          f2lNav: true,
          idx: historyEntryRef.current.idx + 1,
          ...(pending?.returnIdx !== undefined ? {returnIdx: pending.returnIdx} : {}),
          ...(pending?.from ? {from: pending.from} : {}),
          ...(pending?.practiceMode ? {practiceMode: pending.practiceMode} : {}),
          ...(pending?.practiceCaseKey ? {practiceCaseKey: pending.practiceCaseKey} : {}),
          ...(pending?.settingsReturnPage ? {settingsReturnPage: pending.settingsReturnPage} : {}),
        };
        window.history.pushState(nextEntry, '', currentRouteHash);
        historyEntryRef.current = nextEntry;
      }
    } catch {
      // Ignore history API restrictions
    }
  }, [currentRouteHash]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onPopState = (ev: PopStateEvent) => {
      const {key: prevKey, y: prevY} = saveScrollNow();
      const prevEntry = historyEntryRef.current;
      const incoming = isNavHistoryState(ev.state) ? ev.state : null;
      const nextEntry: NavHistoryState = incoming ?? {f2lNav: true, idx: 0};
      const parsed = parseRouteHash(window.location.hash) ?? {
        page: 'home' as const,
        caseDetail: false,
        advancedDetail: false,
      };

      const returningToPractice =
        parsed.page === 'practice' &&
        prevEntry.from === 'practice' &&
        prevEntry.returnIdx === nextEntry.idx &&
        Boolean(prevEntry.practiceMode);

      historyEntryRef.current = nextEntry;
      isApplyingPopRef.current = true;
      startTransition(() => {
        if ((parsed.caseDetail || parsed.advancedDetail) && nextEntry.from === 'practice' && nextEntry.practiceMode && nextEntry.practiceCaseKey) {
          setPracticeReturn({mode: nextEntry.practiceMode, caseKey: nextEntry.practiceCaseKey});
        } else {
          setPracticeReturn(null);
        }
        if (parsed.page === 'settings' && nextEntry.settingsReturnPage) {
          setSettingsReturnPage(nextEntry.settingsReturnPage);
        }
        if (returningToPractice && prevEntry.practiceMode) {
          setPracticeDeckMode(prevEntry.practiceMode);
          if (prevEntry.practiceCaseKey) {
            setRestorePracticeCaseKey(prevEntry.practiceCaseKey);
          }
        }
        setState(prev => {
          const nextPage = parsed.page ?? prev.page;
          const nextCasesTab = parsed.casesTab ?? prev.casesTab ?? 'hub';
          const nextCaseDetail = nextPage === 'cases' ? Boolean(parsed.caseDetail) : false;
          const nextAdvDetail = nextPage === 'cases' ? Boolean(parsed.advancedDetail) : false;
          return {
            ...prev,
            page: nextPage,
            casesTab: nextCasesTab,
            caseDetail: nextCaseDetail,
            advancedDetail: nextAdvDetail,
            ...(parsed.caseNo !== undefined ? {caseNo: parsed.caseNo} : {}),
            ...(parsed.advancedCaseId !== undefined ? {advancedCaseId: parsed.advancedCaseId} : {}),
            ...(parsed.slot !== undefined ? {slot: parsed.slot} : {}),
            viewState: {
              scrollBySection: {...(prev.viewState?.scrollBySection || {}), [prevKey]: prevY},
              casesLastView: nextCaseDetail ? 'detail' : nextAdvDetail ? 'advanced-detail' : 'list',
              compactLayout: Boolean(prev.viewState?.compactLayout),
            },
          };
        });
      });
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [saveScrollNow, setPracticeDeckMode, setState]);

  const backToPracticeLabel = practiceReturn
    ? practiceReturn.mode === 'drill'
      ? 'Drill'
      : practiceReturn.mode === 'metronome'
        ? 'Metronome'
        : 'Practice'
    : null;

  const showToast = useCallback((text: string, tone: ToastState['tone'] = 'neutral') => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToast({id: Date.now(), text, tone});
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== '?' || ev.ctrlKey || ev.metaKey || ev.altKey || isEditableElement(ev.target)) return;
      if (!state.onboardingCompleted) return;
      ev.preventDefault();
      setShortcutsOpen(prev => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.onboardingCompleted]);

  const handleCopyText = useCallback(
    async (text: string) => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          showToast('Copied to clipboard', 'success');
          return;
        }
      } catch {
        // fallback below
      }
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) {
          showToast('Copied to clipboard', 'success');
          return;
        }
      } catch {
        // ignore
      }
      showToast('Copy unavailable in this browser context', 'error');
    },
    [showToast],
  );

  const handleEditCustom = (caseNo: number, slot: SlotName, index: number) => {
    const key = makeSlotKey(caseNo, slot);
    const current = (state.custom[key] || [])[index];
    if (current === undefined) return;
    setDialog({
      kind: 'prompt',
      title: 'Edit custom algorithm',
      label: `${slot} · F2L-${caseNo}`,
      initialValue: current,
      confirmLabel: 'Save',
      validate: customAlgorithmError,
      onConfirm: nextAlg => {
        editCustomAlgorithm(caseNo, slot, index, nextAlg);
        showToast('Custom algorithm updated', 'success');
      },
    });
  };

  const handleDeleteCustom = (caseNo: number, slot: SlotName, index: number) => {
    setDialog({
      kind: 'confirm',
      title: 'Delete custom algorithm?',
      message: 'This custom algorithm will be removed from this slot.',
      confirmLabel: 'Delete',
      tone: 'danger',
      onConfirm: () => {
        deleteCustomAlgorithm(caseNo, slot, index);
        showToast('Custom algorithm deleted');
      },
    });
  };

  const handleRestoreOriginals = (caseNo: number, slot: SlotName) => {
    setDialog({
      kind: 'confirm',
      title: 'Restore original algorithms?',
      message: 'Remove custom algorithms for this slot and reset its preferred algorithm to the default.',
      confirmLabel: 'Restore',
      tone: 'danger',
      onConfirm: () => {
        restoreOriginals(caseNo, slot);
        showToast('Restored original algorithm list');
      },
    });
  };

  const handleEditSlotKeyCustom = (key: string, label: string, index: number) => {
    const current = (state.custom[key] || [])[index];
    if (current === undefined) return;
    setDialog({
      kind: 'prompt',
      title: 'Edit custom algorithm',
      label,
      initialValue: current,
      confirmLabel: 'Save',
      validate: customAlgorithmError,
      onConfirm: nextAlg => {
        editSlotKeyCustom(key, index, nextAlg);
        showToast('Custom algorithm updated', 'success');
      },
    });
  };

  const handleDeleteSlotKeyCustom = (key: string, index: number) => {
    setDialog({
      kind: 'confirm',
      title: 'Delete custom algorithm?',
      message: 'This custom algorithm will be removed from this slot.',
      confirmLabel: 'Delete',
      tone: 'danger',
      onConfirm: () => {
        deleteSlotKeyCustom(key, index);
        showToast('Custom algorithm deleted');
      },
    });
  };

  const handleRestoreSlotKeyOriginals = (key: string) => {
    setDialog({
      kind: 'confirm',
      title: 'Restore original algorithms?',
      message: 'Remove custom algorithms for this slot and reset its preferred algorithm to the default.',
      confirmLabel: 'Restore',
      tone: 'danger',
      onConfirm: () => {
        restoreSlotKeyOriginals(key);
        showToast('Restored original algorithm list');
      },
    });
  };

  const handleResetJourney = () => {
    setDialog({
      kind: 'confirm',
      title: 'Reset everything?',
      message:
        'This resets every saved item back to factory defaults: all progress, stats, history, favourites, notes, custom algorithms, practice settings, theme/appearance, and the welcome setup screen.',
      confirmLabel: 'Reset everything',
      tone: 'danger',
      onConfirm: () => {
        resetJourney();
        showToast('All data and settings reset to defaults');
      },
    });
  };

  useCardSpotlight();

  const isDetailView = state.page === 'cases' && (state.caseDetail || state.advancedDetail);
  const isCasesListView = state.page === 'cases' && !state.caseDetail && !state.advancedDetail;
  const isGuideView = isCasesListView && state.casesTab === 'guide';
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollYRef = useRef(0);

  const [visitedCoreList, setVisitedCoreList] = useState(false);
  const [visitedAdvancedList, setVisitedAdvancedList] = useState(false);
  const activeCasesTab = !state.casesTab || state.casesTab === 'hub' ? 'library' : state.casesTab;
  const libraryActions = {
    navigate: handleOpenCasesSubView,
    drill: setCaseDrill,
    favorite: (key: string) => setState(prev => {
      const saved = prev.favoriteCases ?? [];
      return {...prev, favoriteCases: saved.includes(key) ? saved.filter(k => k !== key) : [...saved, key]};
    }),
    toggleRecognition: () => setState(prev => ({...prev, recognitionMode: !prev.recognitionMode})),
  };

  useEffect(() => {
    if (isCasesListView) {
      if (activeCasesTab === 'advanced') setVisitedAdvancedList(true);
      else if (activeCasesTab === 'library') setVisitedCoreList(true);
    }
  }, [isCasesListView, activeCasesTab]);

  const isPracticeView = state.page === 'practice';
  const hasStickySubtabs = (isCasesListView && !isGuideView) || isPracticeView;

  useEffect(() => {
    setHeaderHidden(false);
    lastScrollYRef.current = window.scrollY;
    if (!hasStickySubtabs) return;

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const y = Math.max(0, window.scrollY);
        const delta = y - lastScrollYRef.current;
        if (y <= 12) {
          setHeaderHidden(false);
          lastScrollYRef.current = y;
        } else if (delta >= 8 && y > 56) {
          setHeaderHidden(true);
          lastScrollYRef.current = y;
        } else if (delta <= -8) {
          setHeaderHidden(false);
          lastScrollYRef.current = y;
        }
      });
    };

    window.addEventListener('scroll', onScroll, {passive: true});
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [pageStageKey, hasStickySubtabs]);

  const cubeStyleValue = state.cubeStyle === 'flat' ? 'flat' : 'realistic';
  const cubeInternalsColor = normalizeHexColor(state.cubeInternalsColor, DEFAULT_INTERNALS_COLOR);
  const cubeMagnetColor = normalizeHexColor(state.cubeMagnetColor, DEFAULT_MAGNET_COLOR);
  const cubeAppearanceValue = useMemo(
    () => ({
      cubeStyle: cubeStyleValue as 'flat' | 'realistic',
      internalsColor: cubeInternalsColor,
      magnetColor: cubeMagnetColor,
    }),
    [cubeStyleValue, cubeInternalsColor, cubeMagnetColor],
  );

  return (
    <HapticProvider enabled={state.hapticFeedback !== false}>
    <CubeStyleProvider value={cubeAppearanceValue}>
    <Training state={state} set={setState} drill={setCaseDrill} record={recordPracticeAttempt}>
    <div
      className={`app-shell-root ${state.training?.left?"flow-left":""} flex flex-col relative ${
        isGuideView ? 'h-dvh overflow-hidden' : 'min-h-screen'
      }`}
    >
      <ThemeBackdrop theme={state.theme} colorMode={state.colorMode} />

      <div
        className={`app-top-chrome t-nav border-b sticky top-0 z-30 shrink-0 ${
          hasStickySubtabs && headerHidden ? 'is-header-hidden' : ''
        }`}
        onFocusCapture={() => setHeaderHidden(false)}
      >
        <Header
          currentPage={state.page}
          theme={state.theme}
          colorMode={state.colorMode}
          onNavigate={handleNavigate}
          onSelectTheme={setTheme}
          onSelectColorMode={setColorMode}
          onToggleColorMode={toggleColorMode}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />

      </div>

      <main
        className={`flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 ${
          isDetailView
            ? 'pt-1.5 lg:pt-8 pb-0 lg:pb-16'
            : isGuideView
              ? 'min-h-0 flex flex-col pt-2.5 sm:pt-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-6'
              : isCasesListView
                ? 'pt-3 sm:pt-4 pb-24 md:pb-16'
                : 'pt-5 sm:pt-8 pb-24 md:pb-16'
        }`}
      >
        {(visitedCoreList || (isCasesListView && activeCasesTab === 'library')) && (
          <KeepAlivePane active={isCasesListView && activeCasesTab === 'library'} className="page-stage">
            <Suspense fallback={<RouteFallback />}>
              <ScrollRestorer
                active={isCasesListView && activeCasesTab === 'library'}
                scrollKey="cases-library"
                isDetail={false}
                getScrollY={getSavedScrollY}
              />
              <LearnListPage
                state={state}
                compact={Boolean(state.viewState?.compactLayout)}
                statusFilter={learnStatusFilter}
                onChangeStatusFilter={setLearnStatusFilter}
                onChangeCompact={setCompactLayout}
                onSelectCase={(cNo, s) => handleOpenCaseFromLibrary(cNo, s)}
                onChangeGroup={grp => setState(prev => ({...prev, learnGroup: grp}))}
                onChangeSearch={q => setState(prev => ({...prev, learnSearch: q}))}
                onChangeSort={sort => setState(prev => ({...prev, learnSort: sort}))}
                actions={libraryActions}
              />
            </Suspense>
          </KeepAlivePane>
        )}

        {(visitedAdvancedList || (isCasesListView && activeCasesTab === 'advanced')) && (
          <KeepAlivePane active={isCasesListView && activeCasesTab === 'advanced'} className="page-stage">
            <Suspense fallback={<RouteFallback />}>
              <ScrollRestorer
                active={isCasesListView && activeCasesTab === 'advanced'}
                scrollKey="cases-advanced"
                isDetail={false}
                getScrollY={getSavedScrollY}
              />
              <AdvancedListPage
                state={state}
                compact={Boolean(state.viewState?.compactLayout)}
                onChangeCompact={setCompactLayout}
                onSelectCase={(caseId, s) => handleOpenAdvancedCaseFromLibrary(caseId, s)}
                onChangeGroup={grp => setState(prev => ({...prev, advancedGroup: grp}))}
                onChangeSearch={q => setState(prev => ({...prev, advancedSearch: q}))}
                onChangeSort={sort => setState(prev => ({...prev, advancedSort: sort}))}
                actions={libraryActions}
              />
            </Suspense>
          </KeepAlivePane>
        )}

        {!(isCasesListView && (activeCasesTab === 'library' || activeCasesTab === 'advanced')) && (
        <div
          key={pageStageKey}
          className={`page-stage ${isGuideView ? 'flex-1 min-h-0 flex flex-col' : ''}`}
        >
          <Suspense fallback={<RouteFallback />}>
          <ScrollRestorer
            active
            scrollKey={pageStageKey}
            isDetail={isDetailView}
            getScrollY={getSavedScrollY}
          />
          {state.page === 'home' && (
            <HomePage
              state={state}
              onDrill={setCaseDrill}
              onOpenCase={(cNo, slot) => handleOpenCaseFromLibrary(cNo, slot || 'Front Right')}
              onOpenAdvancedCase={(caseId, slot) => handleOpenAdvancedCaseFromLibrary(caseId, slot || 'Front Right')}
              onOpenCasesWithStatus={handleOpenCasesWithStatus}
              onOpenAdvancedList={() => {
                const {key: prevKey, y: prevY} = saveScrollNow();
                pendingHistoryRef.current = {mode: 'push'};
                startTransition(() => {
                  setPracticeReturn(null);
                  setState(prev => ({
                    ...prev,
                    page: 'cases',
                    casesTab: 'advanced',
                    caseDetail: false,
                    advancedDetail: false,
                    viewState: {
                      scrollBySection: {...(prev.viewState?.scrollBySection || {}), [prevKey]: prevY},
                      casesLastView: 'list',
                      compactLayout: Boolean(prev.viewState?.compactLayout),
                    },
                  }));
                });
              }}
              onOpenPractice={() => {
                handleNavigate('practice');
              }}
            />
          )}

          {isCasesListView && activeCasesTab === 'guide' && (
            <div className="ng-cases-shell">
              <NotationGuidePage
                state={state}
                onChangeMasking={setMaskingMode}
                onChangeCrossColor={setCrossColor}
                onBackToHub={handleBackFromGuide}
              />
            </div>
          )}

          {state.page === 'cases' && state.caseDetail && (
            <CaseDetailPage
              state={state}
              backToPracticeLabel={backToPracticeLabel}
              onBackToList={handleBackFromCaseDetail}
              onChangeCase={handleChangeCoreCase}
              onChangeSlot={handleSetSlot}
              onChangeStatus={setLearnStatus}
              onToggleSlotLearned={setCoreSlotLearned}
              onDrill={(id, slot) => setCaseDrill({id, slot})}
              onSetPreferred={setPreferredAlgorithm}
              onUpdateAlgMeta={updateAlgMeta}
              onAddCustom={(cNo, s, alg) => {
                addCustomAlgorithm(cNo, s, alg);
                showToast('Custom algorithm added', 'success');
              }}
              onEditCustom={handleEditCustom}
              onDeleteCustom={handleDeleteCustom}
              onRestoreOriginals={handleRestoreOriginals}
              onChangeMasking={setMaskingMode}
              onChangeCrossColor={setCrossColor}
              onCopyText={handleCopyText}
            />
          )}

          {state.page === 'cases' && state.advancedDetail && (
            <AdvancedCaseDetailPage
              state={state}
              backToPracticeLabel={backToPracticeLabel}
              onBackToList={handleBackFromAdvancedDetail}
              onChangeCase={handleChangeAdvancedCase}
              onChangeSlot={handleSetSlot}
              onChangeStatus={setAdvancedLearnStatus}
              onToggleSlotLearned={setAdvancedSlotLearned}
              onDrill={(id, slot) => setCaseDrill({id, slot})}
              onSetPreferred={setSlotKeyPreferred}
              onUpdateAlgMeta={updateAlgMeta}
              onAddCustom={(key, alg) => {
                addSlotKeyCustom(key, alg);
                showToast('Custom algorithm added', 'success');
              }}
              onEditCustom={handleEditSlotKeyCustom}
              onDeleteCustom={handleDeleteSlotKeyCustom}
              onRestoreOriginals={handleRestoreSlotKeyOriginals}
              onChangeMasking={setMaskingMode}
              onChangeCrossColor={setCrossColor}
              onCopyText={handleCopyText}
            />
          )}

          {state.page === 'practice' && (
            <PracticePage
              state={state}
              deckMode={practiceDeckMode}
              onChangeDeckMode={setPracticeDeckMode}
              initialCaseKey={restorePracticeCaseKey}
              onConsumeInitialCaseKey={() => setRestorePracticeCaseKey(null)}
              initialStatusFilter={initialPracticeStatusFilter}
              onConsumeInitialStatusFilter={() => setInitialPracticeStatusFilter(null)}
              onOpenCase={handleOpenCaseFromPractice}
              onOpenAdvancedCase={handleOpenAdvancedCaseFromPractice}
              onChangeMasking={setMaskingMode}
              onChangeCrossColor={setCrossColor}
              onChangeInspectionEnabled={setInspectionEnabled}
              onUpdatePracticePrefs={updatePracticePrefs}
              onRecordAttempt={recordPracticeAttempt}
              onRecordDrillBestSpeed={recordDrillBestSpeed}
              onRecordDrillReps={recordDrillReps}
              onUpdateDrillPrefs={updateDrillPrefs}
              onSetDrillQueue={setDrillQueue}
              onCopyText={handleCopyText}
              onToast={showToast}
            />
          )}

          {state.page === 'settings' && (
            <SettingsPage
              state={state}
              previousPageLabel={settingsReturnLabel}
              onBack={handleBackFromSettings}
              onChangeCrossColor={setCrossColor}
              onChangeMasking={setMaskingMode}
              onChangeCubeStyle={setCubeStyle}
              onChangeInternalsColor={setCubeInternalsColor}
              onChangeMagnetColor={setCubeMagnetColor}
              onResetCubeAppearance={resetCubeAppearance}
              onToggleSound={setSoundFeedback}
              onToggleHaptic={setHapticFeedback}
              onChangeOperatingMode={setOperatingMode}
              onImportBackup={importBackupState}
              onOpenShortcuts={() => setShortcutsOpen(true)}
              onReopenOnboarding={reopenOnboarding}
              onResetJourney={handleResetJourney}
              onConfirmDialog={setDialog}
              onToast={showToast}
            />
          )}
          </Suspense>
        </div>
        )}
      </main>
      {caseDrill && (
        <Suspense fallback={null}>
          <CaseDrill
            state={state}
            request={caseDrill}
            onRecord={recordPracticeAttempt}
            onLearn={({id, slot}) => typeof id === 'number'
              ? setCoreSlotLearned(id, slot, true)
              : setAdvancedSlotLearned(id, slot, true)}
            onClose={() => setCaseDrill(null)}
          />
        </Suspense>
      )}

      <MobileNav currentPage={state.page} onNavigate={handleNavigate} />
      <PwaOverlays />
      <ThemeSheetOverlay
        theme={state.theme}
        colorMode={state.colorMode}
        onSelectTheme={setTheme}
        onSelectColorMode={setColorMode}
      />
      <OnboardingOverlay
        open={!state.onboardingCompleted}
        crossColor={state.crossColor}
        theme={state.theme}
        colorMode={state.colorMode}
        dailyGoal={state.dailyGoal}
        onChangeCrossColor={setCrossColor}
        onSelectTheme={setTheme}
        onSelectColorMode={setColorMode}
        onSaveDailyGoal={setDailyGoal}
        onSkip={completeOnboarding}
        onFinish={completeOnboarding}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <MilestoneModal
        milestone={pendingMilestone}
        onDismiss={dismissMilestone}
      />
      <ConfirmPromptDialog dialog={dialog} onClose={() => setDialog(null)} />
      <SmartCubeMacModal />
      <ToastBanner toast={toast} />
    </div>
    </Training>
    </CubeStyleProvider>
    </HapticProvider>
  );
}
export default App;
