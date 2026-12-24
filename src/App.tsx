import {useCallback, useEffect, useRef, useState} from 'react';
import {makeSlotKey} from './data/slots';
import {isValidNotation} from './domain/cube';
import {getDefaultFingerTrickPrefs} from './domain/fingerTricks';
import {recordRecentCase} from './domain/storage';
import {useAppState} from './state/useAppState';
import type {DialogConfig, SlotName, ToastState} from './types';
import {ConfirmPromptDialog, ToastBanner} from './components/FeedbackUI';
import {FingerTrickHub} from './components/fingerTricks/FingerTrickHub';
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
import {SettingsPage} from './pages/SettingsPage';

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
    setEnhancedFingerTrickRealism,
    updateAlgMeta,
    updateFingerTrickPrefs,
    importBackupState,
  } = useAppState();

  const [dialog, setDialog] = useState<DialogConfig | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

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
  const isGuideView =
    state.page === 'cases' && !state.caseDetail && !state.advancedDetail && state.casesTab === 'guide';
  const scrollBySectionRef = useRef(state.viewState?.scrollBySection || {});
  scrollBySectionRef.current = state.viewState?.scrollBySection || {};

  useEffect(() => {
    const targetY = isDetailView ? 0 : scrollBySectionRef.current[pageStageKey] ?? 0;
    const raf = window.requestAnimationFrame(() => {
      try {
        window.scrollTo({top: targetY, left: 0, behavior: 'instant' as ScrollBehavior});
      } catch {
        window.scrollTo(0, targetY);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pageStageKey, isDetailView]);

  return (
    <div className="app-shell-root min-h-screen flex flex-col relative">
      <ThemeBackdrop theme={state.theme} colorMode={state.colorMode} />

      <Header
        currentPage={state.page}
        theme={state.theme}
        colorMode={state.colorMode}
        glassLevel={state.glassLevel}
        onNavigate={navigate}
        onSelectTheme={setTheme}
        onSelectColorMode={setColorMode}
        onToggleColorMode={toggleColorMode}
        onChangeGlassLevel={setGlassLevel}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <main
        className={`flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 ${
          state.page === 'finger-tricks'
            ? 'pt-2.5 sm:pt-6 pb-20 lg:pb-16'
            : isDetailView
              ? 'pt-1.5 lg:pt-8 pb-0 lg:pb-16'
              : isGuideView
                ? 'pt-2 lg:pt-8 pb-0 lg:pb-16'
                : 'pt-5 sm:pt-8 pb-24 md:pb-16'
        }`}
      >
        <div key={pageStageKey} className="page-stage">
          {state.page === 'home' && (
            <HomePage
              state={state}
              onNavigate={navigate}
              onOpenCase={(cNo, slot) => openCaseDetail(cNo, slot || 'Front Right')}
              onOpenAdvancedCase={(caseId, slot) => openAdvancedCaseDetail(caseId, slot || 'Front Right')}
              onOpenCasesWithStatus={openCasesWithStatus}
              onOpenAdvancedList={() => {
                setCasesTab('advanced');
                navigate('cases');
              }}
            />
          )}

          {state.page === 'cases' && !state.caseDetail && !state.advancedDetail && (
            <div className={isGuideView ? 'ng-cases-wrap space-y-4' : 'space-y-4'}>
              <div className="flex items-center">
                <div
                  role="tablist"
                  aria-label="Cases sections"
                  className="t-well inline-flex items-center gap-0.5 p-1 shrink-0 overflow-x-auto no-scrollbar max-w-full"
                  style={{borderRadius: 'var(--t-radius-btn)'}}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={(state.casesTab || 'library') === 'library'}
                    onClick={() => setCasesTab('library')}
                    className={`px-3.5 min-h-[44px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      (state.casesTab || 'library') === 'library'
                        ? 't-btn-accent-soft'
                        : 't-well-btn bg-transparent'
                    }`}
                    style={{borderRadius: 'var(--t-radius-btn)'}}
                  >
                    Core 41
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={state.casesTab === 'advanced'}
                    onClick={() => setCasesTab('advanced')}
                    className={`px-3.5 min-h-[44px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      state.casesTab === 'advanced' ? 't-btn-accent-soft' : 't-well-btn bg-transparent'
                    }`}
                    style={{borderRadius: 'var(--t-radius-btn)'}}
                  >
                    Advanced cases
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={state.casesTab === 'guide'}
                    onClick={() => setCasesTab('guide')}
                    className={`px-3.5 min-h-[44px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      state.casesTab === 'guide' ? 't-btn-accent-soft' : 't-well-btn bg-transparent'
                    }`}
                    style={{borderRadius: 'var(--t-radius-btn)'}}
                  >
                    Notation Guide
                  </button>
                </div>
              </div>

              {state.casesTab === 'advanced' ? (
                <AdvancedListPage
                  state={state}
                  compact={Boolean(state.viewState?.compactLayout)}
                  onChangeCompact={setCompactLayout}
                  onSelectCase={(caseId, s) => openAdvancedCaseDetail(caseId, s)}
                  onChangeGroup={grp => setState(prev => ({...prev, advancedGroup: grp}))}
                  onChangeSearch={q => setState(prev => ({...prev, advancedSearch: q}))}
                  onChangeSort={sort => setState(prev => ({...prev, advancedSort: sort}))}
                />
              ) : state.casesTab === 'guide' ? (
                <NotationGuidePage
                  state={state}
                  onChangeMasking={setMaskingMode}
                  onChangeCrossColor={setCrossColor}
                />
              ) : (
                <LearnListPage
                  state={state}
                  compact={Boolean(state.viewState?.compactLayout)}
                  statusFilter={learnStatusFilter}
                  onChangeStatusFilter={setLearnStatusFilter}
                  onChangeCompact={setCompactLayout}
                  onSelectCase={(cNo, s) => openCaseDetail(cNo, s)}
                  onChangeGroup={grp => setState(prev => ({...prev, learnGroup: grp}))}
                  onChangeSearch={q => setState(prev => ({...prev, learnSearch: q}))}
                  onChangeSort={sort => setState(prev => ({...prev, learnSort: sort}))}
                />
              )}
            </div>
          )}

          {state.page === 'cases' && state.caseDetail && (
            <CaseDetailPage
              state={state}
              onBackToList={() =>
                setState(prev => ({
                  ...prev,
                  caseDetail: false,
                  viewState: {
                    scrollBySection: prev.viewState?.scrollBySection || {},
                    casesLastView: 'list',
                    compactLayout: Boolean(prev.viewState?.compactLayout),
                  },
                }))
              }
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
              onUpdateFingerTrickPrefs={updateFingerTrickPrefs}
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
              onBackToList={() =>
                setState(prev => ({
                  ...prev,
                  advancedDetail: false,
                  viewState: {
                    scrollBySection: prev.viewState?.scrollBySection || {},
                    casesLastView: 'list',
                    compactLayout: Boolean(prev.viewState?.compactLayout),
                  },
                }))
              }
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
              onUpdateFingerTrickPrefs={updateFingerTrickPrefs}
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

          {state.page === 'finger-tricks' && (
            <FingerTrickHub
              crossColor={state.crossColor}
              prefs={state.fingerTrickPrefs ?? getDefaultFingerTrickPrefs()}
              onUpdatePrefs={updateFingerTrickPrefs}
              enhancedRealism={state.enhancedFingerTrickRealism !== false}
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
              onToggleEnhancedFingerTrickRealism={setEnhancedFingerTrickRealism}
              onChangeDominantHand={hand =>
                updateFingerTrickPrefs(prev => ({...prev, dominantHand: hand}))
              }
              onImportBackup={importBackupState}
              onOpenShortcuts={() => setShortcutsOpen(true)}
              onReopenOnboarding={reopenOnboarding}
              onResetJourney={handleResetJourney}
              onConfirmDialog={setDialog}
              onToast={showToast}
            />
          )}
        </div>
      </main>

      <MobileNav currentPage={state.page} onNavigate={navigate} />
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
