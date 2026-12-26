import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {makeSlotKey} from './data/slots';
import {loadAlgorithmArchive} from './domain/algorithmArchive';
import {isValidNotation} from './domain/cube';
import {loadPracticeScrambles} from './domain/practiceScrambles';
import {recordRecentCase} from './domain/storage';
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
import {AdvancedCaseDetailPage} from './pages/AdvancedCaseDetailPage';
import {AdvancedListPage} from './pages/AdvancedListPage';
import {CaseDetailPage} from './pages/CaseDetailPage';
import {HomePage} from './pages/HomePage';
import {useCardSpotlight} from './hooks/useCardSpotlight';
import {LearnListPage} from './pages/LearnListPage';
import {NotationGuidePage} from './pages/NotationGuidePage';
import {PracticePage} from './pages/PracticePage';
import {SettingsPage} from './pages/SettingsPage';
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

const INVALID_NOTATION_HINT = "Not valid notation. Use moves like R U R' U2 r M x.";

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function App() {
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
  const [practiceReturn, setPracticeReturn] = useState<PracticeReturnOrigin | null>(null);
  const [restorePracticeCaseKey, setRestorePracticeCaseKey] = useState<string | null>(null);
  const [initialPracticeStatusFilter, setInitialPracticeStatusFilter] = useState<PracticeStatusFilter | null>(null);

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
      setPracticeReturn(null);
      navigate(page);
    },
    [navigate],
  );

  const handleOpenCaseFromLibrary = useCallback(
    (caseNo: number, slot: SlotName) => {
      setPracticeReturn(null);
      openCaseDetail(caseNo, slot);
    },
    [openCaseDetail],
  );

  const handleOpenAdvancedCaseFromLibrary = useCallback(
    (caseId: string, slot: SlotName) => {
      setPracticeReturn(null);
      openAdvancedCaseDetail(caseId, slot);
    },
    [openAdvancedCaseDetail],
  );

  const handleOpenCaseFromPractice = useCallback(
    (caseNo: number, slot: SlotName, itemKey: string) => {
      setPracticeReturn({mode: practiceDeckMode, caseKey: itemKey});
      openCaseDetail(caseNo, slot);
    },
    [practiceDeckMode, openCaseDetail],
  );

  const handleOpenAdvancedCaseFromPractice = useCallback(
    (caseId: string, slot: SlotName, itemKey: string) => {
      setPracticeReturn({mode: practiceDeckMode, caseKey: itemKey});
      openAdvancedCaseDetail(caseId, slot);
    },
    [practiceDeckMode, openAdvancedCaseDetail],
  );

  const handleBackFromCaseDetail = useCallback(() => {
    if (practiceReturn) {
      const origin = practiceReturn;
      setPracticeReturn(null);
      setPracticeDeckMode(origin.mode);
      setRestorePracticeCaseKey(origin.caseKey);
      setState(prev => ({
        ...prev,
        page: 'practice',
        caseDetail: false,
        advancedDetail: false,
      }));
      return;
    }
    setState(prev => ({
      ...prev,
      caseDetail: false,
      viewState: {
        scrollBySection: prev.viewState?.scrollBySection || {},
        casesLastView: 'list',
        compactLayout: Boolean(prev.viewState?.compactLayout),
      },
    }));
  }, [practiceReturn, setPracticeDeckMode, setState]);

  const handleBackFromAdvancedDetail = useCallback(() => {
    if (practiceReturn) {
      const origin = practiceReturn;
      setPracticeReturn(null);
      setPracticeDeckMode(origin.mode);
      setRestorePracticeCaseKey(origin.caseKey);
      setState(prev => ({
        ...prev,
        page: 'practice',
        caseDetail: false,
        advancedDetail: false,
      }));
      return;
    }
    setState(prev => ({
      ...prev,
      advancedDetail: false,
      viewState: {
        scrollBySection: prev.viewState?.scrollBySection || {},
        casesLastView: 'list',
        compactLayout: Boolean(prev.viewState?.compactLayout),
      },
    }));
  }, [practiceReturn, setPracticeDeckMode, setState]);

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
      validate: val => (isValidNotation(val) ? null : INVALID_NOTATION_HINT),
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
      validate: val => (isValidNotation(val) ? null : INVALID_NOTATION_HINT),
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

  const pageStageKey =
    state.page === 'cases'
      ? state.caseDetail
        ? `case-${state.caseNo}`
        : state.advancedDetail
          ? `adv-case-${state.advancedCaseId}`
          : `cases-${state.casesTab || 'library'}`
      : state.page;

  const isDetailView = state.page === 'cases' && (state.caseDetail || state.advancedDetail);
  const isCasesListView = state.page === 'cases' && !state.caseDetail && !state.advancedDetail;
  const isGuideView = isCasesListView && state.casesTab === 'guide';
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollYRef = useRef(0);
  const scrollBySectionRef = useRef(state.viewState?.scrollBySection || {});
  scrollBySectionRef.current = state.viewState?.scrollBySection || {};

  const [visitedCoreList, setVisitedCoreList] = useState(false);
  const [visitedAdvancedList, setVisitedAdvancedList] = useState(false);
  const activeCasesTab = state.casesTab || 'library';

  useEffect(() => {
    if (isCasesListView) {
      if (activeCasesTab === 'advanced') setVisitedAdvancedList(true);
      else if (activeCasesTab === 'library') setVisitedCoreList(true);
    }
  }, [isCasesListView, activeCasesTab]);

  // Silently warm Practice & Advanced data caches during browser idle so tab switches never show loading screens
  useEffect(() => {
    let cancelled = false;
    const warmCaches = () => {
      if (cancelled) return;
      loadPracticeScrambles().catch(() => {});
      loadAlgorithmArchive().catch(() => {});
    };
    const ric = (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: {timeout: number}) => number;
      cancelIdleCallback?: (id: number) => void;
    }).requestIdleCallback;
    const cic = (window as Window & {
      cancelIdleCallback?: (id: number) => void;
    }).cancelIdleCallback;
    if (typeof ric === 'function') {
      const id = ric(warmCaches, {timeout: 1200});
      return () => {
        cancelled = true;
        cic?.(id);
      };
    }
    const timer = window.setTimeout(warmCaches, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useLayoutEffect(() => {
    const targetY = isDetailView ? 0 : scrollBySectionRef.current[pageStageKey] ?? 0;
    try {
      window.scrollTo({top: targetY, left: 0, behavior: 'instant' as ScrollBehavior});
    } catch {
      window.scrollTo(0, targetY);
    }
  }, [pageStageKey, isDetailView]);

  useEffect(() => {
    setHeaderHidden(false);
    lastScrollYRef.current = window.scrollY;
    if (!isCasesListView || isGuideView) return;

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
  }, [pageStageKey, isCasesListView, isGuideView]);

  return (
    <div
      className={`app-shell-root flex flex-col relative ${
        isGuideView ? 'h-dvh overflow-hidden' : 'min-h-screen'
      }`}
    >
      <ThemeBackdrop theme={state.theme} colorMode={state.colorMode} />

      <div
        className={`app-top-chrome t-nav border-b sticky top-0 z-30 shrink-0 ${
          isCasesListView && !isGuideView && headerHidden ? 'is-header-hidden' : ''
        }`}
        onFocusCapture={() => setHeaderHidden(false)}
      >
        <Header
          currentPage={state.page}
          theme={state.theme}
          colorMode={state.colorMode}
          glassLevel={state.glassLevel}
          onNavigate={handleNavigate}
          onSelectTheme={setTheme}
          onSelectColorMode={setColorMode}
          onToggleColorMode={toggleColorMode}
          onChangeGlassLevel={setGlassLevel}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />

        {isCasesListView && (
          <div className="cases-subbar">
            <div className="max-w-5xl mx-auto px-4 sm:px-6">
              <div
                role="tablist"
                aria-label="Cases sections"
                className="w-full grid grid-cols-3"
              >
                {(
                  [
                    {id: 'library', label: 'Core 41'},
                    {id: 'advanced', label: 'Advanced cases'},
                    {id: 'guide', label: 'Notation Guide'},
                  ] as const
                ).map(tab => {
                  const selected = activeCasesTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setCasesTab(tab.id)}
                      className={`cases-subtab relative min-h-[38px] px-2 text-xs sm:text-[13px] whitespace-nowrap truncate transition-colors cursor-pointer flex items-center justify-center ${
                        selected ? 'font-semibold is-active' : 'font-medium'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {selected && (
                        <span
                          className="cases-subtab-indicator"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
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
          <div className={isCasesListView && activeCasesTab === 'library' ? 'page-stage' : 'hidden'}>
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
            />
          </div>
        )}

        {(visitedAdvancedList || (isCasesListView && activeCasesTab === 'advanced')) && (
          <div className={isCasesListView && activeCasesTab === 'advanced' ? 'page-stage' : 'hidden'}>
            <AdvancedListPage
              state={state}
              compact={Boolean(state.viewState?.compactLayout)}
              onChangeCompact={setCompactLayout}
              onSelectCase={(caseId, s) => handleOpenAdvancedCaseFromLibrary(caseId, s)}
              onChangeGroup={grp => setState(prev => ({...prev, advancedGroup: grp}))}
              onChangeSearch={q => setState(prev => ({...prev, advancedSearch: q}))}
              onChangeSort={sort => setState(prev => ({...prev, advancedSort: sort}))}
            />
          </div>
        )}

        {!(isCasesListView && (activeCasesTab === 'library' || activeCasesTab === 'advanced')) && (
        <div
          key={pageStageKey}
          className={`page-stage ${isGuideView ? 'flex-1 min-h-0 flex flex-col' : ''}`}
        >
          {state.page === 'home' && (
            <HomePage
              state={state}
              onNavigate={handleNavigate}
              onOpenCase={(cNo, slot) => handleOpenCaseFromLibrary(cNo, slot || 'Front Right')}
              onOpenAdvancedCase={(caseId, slot) => handleOpenAdvancedCaseFromLibrary(caseId, slot || 'Front Right')}
              onOpenCasesWithStatus={openCasesWithStatus}
              onOpenAdvancedList={() => {
                setPracticeReturn(null);
                setCasesTab('advanced');
                navigate('cases');
              }}
              onDrillCase={(cNo, slot) => {
                setPracticeDeckMode('drill');
                setRestorePracticeCaseKey(`${cNo}|${slot}`);
                navigate('practice');
              }}
              onReviewDue={() => {
                setPracticeDeckMode('trainer');
                setInitialPracticeStatusFilter('weak');
                navigate('practice');
              }}
              onContinueDrillQueue={() => {
                setPracticeDeckMode('drill');
                const firstKey = state.drillQueue?.[0]?.itemKey;
                if (firstKey) {
                  setRestorePracticeCaseKey(firstKey);
                }
                navigate('practice');
              }}
              onOpenPractice={() => {
                setPracticeDeckMode('trainer');
                navigate('practice');
              }}
              onSaveDailyGoal={goal => {
                setDailyGoal(goal);
                showToast(`Daily goal set to ${goal} reps`, 'success');
              }}
            />
          )}

          {isCasesListView && activeCasesTab === 'guide' && (
            <div className="ng-cases-shell">
              <NotationGuidePage
                state={state}
                onChangeMasking={setMaskingMode}
                onChangeCrossColor={setCrossColor}
              />
            </div>
          )}

          {state.page === 'cases' && state.caseDetail && (
            <CaseDetailPage
              state={state}
              backToPracticeLabel={backToPracticeLabel}
              onBackToList={handleBackFromCaseDetail}
              onChangeCase={cNo =>
                setState(prev => ({
                  ...prev,
                  caseNo: cNo,
                  recentCases: recordRecentCase(prev.recentCases, {kind: 'core', id: String(cNo), slot: prev.slot}),
                }))
              }
              onChangeSlot={setSlot}
              onChangeStatus={setLearnStatus}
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
              onChangeCase={caseId =>
                setState(prev => ({
                  ...prev,
                  advancedCaseId: caseId,
                  recentCases: recordRecentCase(prev.recentCases, {kind: 'advanced', id: caseId, slot: prev.slot}),
                }))
              }
              onChangeSlot={setSlot}
              onChangeStatus={setAdvancedLearnStatus}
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
              onChangeTheme={setTheme}
              onChangeColorMode={setColorMode}
              onChangeGlassLevel={setGlassLevel}
              onChangeCrossColor={setCrossColor}
              onChangeMasking={setMaskingMode}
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
        </div>
        )}
      </main>

      <MobileNav currentPage={state.page} onNavigate={handleNavigate} />
      <PwaOverlays />
      <ThemeSheetOverlay
        theme={state.theme}
        colorMode={state.colorMode}
        glassLevel={state.glassLevel}
        onSelectTheme={setTheme}
        onSelectColorMode={setColorMode}
        onChangeGlassLevel={setGlassLevel}
      />
      <OnboardingOverlay
        open={!state.onboardingCompleted}
        crossColor={state.crossColor}
        onChangeCrossColor={setCrossColor}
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
  );
}
export default App;
