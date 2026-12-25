import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';
import {AUF_OPTIONS, combineAlgWithAuf, combineSetupWithAuf} from '../domain/cube';
import {
  generateDisguisedScramble,
  getCachedDisguisedScramble,
} from '../domain/disguisedScramble';
import {
  ALL_SUBGROUPS_LABEL,
  buildShuffleOrder,
  DEFAULT_PRACTICE_FILTER,
  filterPracticeItems,
  getSubgroupOptions,
  resolvePracticeSolution,
  type PracticeAttemptItem,
  type PracticeCaseItem,
  type PracticeFilter,
} from '../domain/practiceScrambles';
import {usePracticeScrambles} from '../hooks/usePracticeScrambles';
import type {AppState, AttemptResult, CrossColor, MaskingMode, SlotName} from '../types';
import {PracticeActiveView} from '../components/practice/PracticeActiveView';

interface DeckEntry {
  item: PracticeCaseItem;
  auf: string;
}

export interface PracticePageProps {
  state: AppState;
  onOpenCase: (caseNo: number, slot: SlotName) => void;
  onOpenAdvancedCase: (caseId: string, slot: SlotName) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onChangeInspectionEnabled: (enabled: boolean) => void;
  onUpdatePracticePrefs: (
    patch: Partial<Pick<AppState['practice'], 'timer' | 'order' | 'randomAuf' | 'strictBlind'>>,
  ) => void;
  onRecordAttempt: (payload: {
    item: PracticeCaseItem;
    result: AttemptResult;
    durationMs: number | null;
    revealed: boolean;
  }) => void;
  onCopyText: (text: string) => void;
  onToast: (text: string, tone?: 'neutral' | 'success' | 'error') => void;
}

function assignAuf(items: PracticeCaseItem[], randomAuf: boolean): DeckEntry[] {
  return items.map(item => ({
    item,
    auf: randomAuf ? AUF_OPTIONS[Math.floor(Math.random() * AUF_OPTIONS.length)].id : '',
  }));
}

function makeScrambleCacheKey(entry: DeckEntry, serial: number, alg: string): string {
  return `${entry.item.key}|${entry.auf}|${alg}|${serial}`;
}

const HIDE_CUBE_STORAGE_KEY = 'f2l-practice-hide-cube';

function readInitialHideCube(): boolean {
  try {
    return window.localStorage.getItem(HIDE_CUBE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function PracticePage({
  state,
  onOpenCase,
  onOpenAdvancedCase,
  onChangeMasking,
  onChangeCrossColor,
  onChangeInspectionEnabled,
  onUpdatePracticePrefs,
  onRecordAttempt,
  onCopyText,
  onToast,
}: PracticePageProps) {
  const {items, status, error, retry} = usePracticeScrambles();

  const [filter, setFilter] = useState<PracticeFilter>(DEFAULT_PRACTICE_FILTER);
  const [deck, setDeck] = useState<DeckEntry[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [cardSerial, setCardSerial] = useState(0);
  const [attempts, setAttempts] = useState<PracticeAttemptItem[]>([]);
  const [displayScramble, setDisplayScramble] = useState<string | null>(null);
  const [scrambleLoading, setScrambleLoading] = useState(false);
  const [hideCube, setHideCube] = useState<boolean>(readInitialHideCube);

  const deckInitializedRef = useRef(false);

  const subgroupOptions = useMemo(() => getSubgroupOptions(items, filter.scope), [items, filter.scope]);

  const filteredItems = useMemo(
    () => filterPracticeItems(items, filter, state),
    [items, filter, state],
  );

  const hasActiveFilters =
    filter.scope !== 'all' ||
    filter.status !== 'all' ||
    filter.subgroup !== ALL_SUBGROUPS_LABEL ||
    filter.slots.length !== 4;

  const rebuildDeck = useCallback(
    (sourceItems: PracticeCaseItem[], orderOverride?: AppState['practice']['order']) => {
      const targetOrder = orderOverride ?? state.practice.order;
      const ordered = buildShuffleOrder(sourceItems, targetOrder);
      setDeck(assignAuf(ordered, Boolean(state.practice.randomAuf)));
      setCurrentIndex(0);
      setCardSerial(prev => prev + 1);
    },
    [state.practice.order, state.practice.randomAuf],
  );

  // Open straight into the live trainer once scrambles finish loading.
  useEffect(() => {
    if (status !== 'ready' || items.length === 0 || deckInitializedRef.current) return;
    deckInitializedRef.current = true;
    const initialList = filterPracticeItems(items, filter, state);
    rebuildDeck(initialList.length > 0 ? initialList : items);
  }, [status, items, filter, state, rebuildDeck]);

  const handleChangeFilter = useCallback(
    (next: PracticeFilter) => {
      setFilter(next);
      const nextItems = filterPracticeItems(items, next, state);
      if (nextItems.length > 0) {
        rebuildDeck(nextItems);
      }
    },
    [items, state, rebuildDeck],
  );

  const handleResetFilters = useCallback(() => {
    setFilter(DEFAULT_PRACTICE_FILTER);
    if (items.length > 0) {
      rebuildDeck(items);
    }
  }, [items, rebuildDeck]);

  const handleUpdatePracticePrefs = useCallback(
    (patch: Partial<Pick<AppState['practice'], 'timer' | 'order' | 'randomAuf' | 'strictBlind'>>) => {
      onUpdatePracticePrefs(patch);
      if (patch.order && patch.order !== state.practice.order && filteredItems.length > 0) {
        rebuildDeck(filteredItems, patch.order);
      }
    },
    [onUpdatePracticePrefs, state.practice.order, filteredItems, rebuildDeck],
  );

  const activeEntry = deck[currentIndex] ?? null;

  // Generate disguised non-inverse scramble for the active card and prefetch the next card.
  useEffect(() => {
    if (!activeEntry) {
      setDisplayScramble(null);
      setScrambleLoading(false);
      return;
    }

    const baseAlg = resolvePracticeSolution(activeEntry.item, state);
    const fullSetup = combineSetupWithAuf(activeEntry.item.scrambleSetup, activeEntry.auf);
    const fullAlg = combineAlgWithAuf(baseAlg, activeEntry.auf);
    const cacheKey = makeScrambleCacheKey(activeEntry, 0, fullAlg);

    const cached = getCachedDisguisedScramble(cacheKey);
    if (cached) {
      setDisplayScramble(cached.scramble);
      setScrambleLoading(false);
    } else {
      let cancelled = false;
      setScrambleLoading(true);
      generateDisguisedScramble(fullSetup, fullAlg, cacheKey)
        .then(res => {
          if (cancelled) return;
          setDisplayScramble(res.scramble);
          setScrambleLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setScrambleLoading(false);
        });

      return () => {
        cancelled = true;
      };
    }

    // Background prefetch for next card so advancing feels instantaneous.
    const nextEntry = deck[(currentIndex + 1) % deck.length];
    if (nextEntry && nextEntry !== activeEntry) {
      const nextAlg = combineAlgWithAuf(resolvePracticeSolution(nextEntry.item, state), nextEntry.auf);
      const nextSetup = combineSetupWithAuf(nextEntry.item.scrambleSetup, nextEntry.auf);
      const nextKey = makeScrambleCacheKey(nextEntry, 0, nextAlg);
      if (!getCachedDisguisedScramble(nextKey)) {
        void generateDisguisedScramble(nextSetup, nextAlg, nextKey);
      }
    }
  }, [activeEntry, currentIndex, deck, state.preferred]);

  const advanceNext = useCallback(() => {
    if (deck.length === 0) return;
    if (currentIndex + 1 >= deck.length) {
      const source = filteredItems.length > 0 ? filteredItems : items;
      rebuildDeck(source, state.practice.order === 'random' ? 'random' : 'fixed');
      onToast('Round complete — reshuffled', 'neutral');
    } else {
      setCurrentIndex(prev => prev + 1);
      setCardSerial(prev => prev + 1);
    }
  }, [deck.length, currentIndex, filteredItems, items, rebuildDeck, state.practice.order, onToast]);

  const handleGrade = useCallback(
    (result: AttemptResult, durationMs: number | null, revealed: boolean) => {
      if (!activeEntry) return;
      onRecordAttempt({
        item: activeEntry.item,
        result,
        durationMs,
        revealed,
      });
      const at = Date.now();
      setAttempts(prev => [
        ...prev,
        {
          id: `${at}-${Math.random().toString(36).slice(2, 7)}`,
          itemKey: activeEntry.item.key,
          label: activeEntry.item.label,
          kind: activeEntry.item.kind,
          caseId: activeEntry.item.caseId,
          slot: activeEntry.item.slot,
          auf: activeEntry.auf,
          result,
          durationMs,
          revealed,
          at,
        },
      ]);
      advanceNext();
    },
    [activeEntry, onRecordAttempt, advanceNext],
  );

  const handleDeleteAttempt = useCallback((attemptId: string) => {
    setAttempts(prev => prev.filter((a, idx) => (a.id ?? String(idx)) !== attemptId));
  }, []);

  const handleClearAttempts = useCallback(() => {
    setAttempts([]);
    onToast('Session stats cleared', 'neutral');
  }, [onToast]);

  const handleToggleHideCube = useCallback((next: boolean) => {
    setHideCube(next);
    try {
      window.localStorage.setItem(HIDE_CUBE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage quota/privacy failures
    }
  }, []);

  const handleToggleRandomAuf = useCallback(
    (enabled: boolean) => {
      onUpdatePracticePrefs({randomAuf: enabled});
      setDeck(prev =>
        prev.map((entry, idx) =>
          idx < currentIndex
            ? entry
            : {
                ...entry,
                auf: enabled ? AUF_OPTIONS[Math.floor(Math.random() * AUF_OPTIONS.length)].id : '',
              },
        ),
      );
      setCardSerial(prev => prev + 1);
    },
    [onUpdatePracticePrefs, currentIndex],
  );

  const handleToggleBlindRecall = useCallback(
    (enabled: boolean) => {
      onUpdatePracticePrefs({strictBlind: enabled});
    },
    [onUpdatePracticePrefs],
  );

  const handleOpenCaseDetail = useCallback(
    (item: PracticeCaseItem) => {
      if (item.kind === 'core' && item.caseNo !== null) {
        onOpenCase(item.caseNo, item.slot);
      } else {
        onOpenAdvancedCase(item.caseId, item.slot);
      }
    },
    [onOpenCase, onOpenAdvancedCase],
  );

  if (status === 'loading') {
    return (
      <div className="t-card p-8 text-center space-y-2">
        <div className="text-base font-bold">Loading practice cases…</div>
        <p className="text-xs t-muted">Preparing all 95 Core &amp; Advanced F2L setups.</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="t-card p-6 sm:p-8 text-center space-y-3">
        <AlertTriangle className="w-7 h-7 mx-auto text-amber-500" aria-hidden="true" />
        <div className="text-base font-bold">Could not load practice scrambles</div>
        <p className="text-xs t-muted max-w-sm mx-auto">{error || 'Please try again.'}</p>
        <button
          type="button"
          onClick={retry}
          className="t-btn-primary min-h-[44px] px-5 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (!activeEntry) {
    return (
      <div className="t-card p-6 sm:p-8 text-center space-y-3">
        <div className="text-base font-bold">No matching cases</div>
        <p className="text-xs t-muted">Reset filters to jump back into practice.</p>
        <button
          type="button"
          onClick={handleResetFilters}
          className="t-btn-primary min-h-[44px] px-5 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          <span>Reset filters</span>
        </button>
      </div>
    );
  }

  return (
    <PracticeActiveView
      state={state}
      item={activeEntry.item}
      auf={activeEntry.auf}
      displayScramble={displayScramble}
      scrambleLoading={scrambleLoading}
      attempts={attempts}
      filter={filter}
      subgroupOptions={subgroupOptions}
      hasActiveFilters={hasActiveFilters}
      hideCube={hideCube}
      onToggleHideCube={handleToggleHideCube}
      onChangeFilter={handleChangeFilter}
      onResetFilters={handleResetFilters}
      onGrade={handleGrade}
      onDeleteAttempt={handleDeleteAttempt}
      onClearAttempts={handleClearAttempts}
      onSkip={advanceNext}
      onOpenCaseDetail={handleOpenCaseDetail}
      onChangeMasking={onChangeMasking}
      onChangeCrossColor={onChangeCrossColor}
      onChangeInspectionEnabled={onChangeInspectionEnabled}
      onUpdatePracticePrefs={handleUpdatePracticePrefs}
      onToggleRandomAuf={handleToggleRandomAuf}
      onToggleBlindRecall={handleToggleBlindRecall}
      onCopyText={onCopyText}
      cardSerial={cardSerial}
    />
  );
}
