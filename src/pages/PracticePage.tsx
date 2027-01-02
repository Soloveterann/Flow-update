import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';
import {AUF_OPTIONS, combineAlgWithAuf, combineSetupWithAuf} from '../domain/cube';
import {
  ALL_SUBGROUPS_LABEL,
  buildShuffleOrder,
  DEFAULT_PRACTICE_FILTER,
  filterPracticeItems,
  getCachedPrebakedScrambles,
  getSubgroupOptions,
  pickPrebakedScramble,
  resolvePracticeSolution,
  type PracticeAttemptItem,
  type PracticeCaseItem,
  type PracticeFilter,
  type PracticeStatusFilter,
} from '../domain/practiceScrambles';
import {usePracticeScrambles} from '../hooks/usePracticeScrambles';
import type {AppState, AttemptResult, CrossColor, DrillPrefs, DrillQueueItem, MaskingMode, SlotName} from '../types';
import {PracticeActiveView, type PracticeDeckMode} from '../components/practice/PracticeActiveView';

interface DeckEntry {
  item: PracticeCaseItem;
  auf: string;
}

export interface PracticePageProps {
  state: AppState;
  deckMode: PracticeDeckMode;
  onChangeDeckMode: (next: PracticeDeckMode) => void;
  initialCaseKey?: string | null;
  onConsumeInitialCaseKey?: () => void;
  initialStatusFilter?: PracticeStatusFilter | null;
  onConsumeInitialStatusFilter?: () => void;
  onOpenCase: (caseNo: number, slot: SlotName, itemKey: string) => void;
  onOpenAdvancedCase: (caseId: string, slot: SlotName, itemKey: string) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onChangeInspectionEnabled: (enabled: boolean) => void;
  onUpdatePracticePrefs: (
    patch: Partial<
      Pick<AppState['practice'], 'timer' | 'order' | 'randomAuf' | 'strictBlind' | 'recognitionTiming'>
    >,
  ) => void;
  onRecordAttempt: (payload: {
    item: PracticeCaseItem;
    result: AttemptResult;
    durationMs: number | null;
    recognitionMs?: number | null;
    executionMs?: number | null;
    revealed: boolean;
  }) => void;
  onRecordDrillBestSpeed: (alg: string, mps: number) => void;
  onRecordDrillReps: (alg: string, reps: number) => void;
  onUpdateDrillPrefs: (patch: Partial<DrillPrefs>) => void;
  onSetDrillQueue: (queue: DrillQueueItem[]) => void;
  onCopyText: (text: string) => void;
  onToast: (text: string, tone?: 'neutral' | 'success' | 'error') => void;
}

function assignAuf(items: PracticeCaseItem[], randomAuf: boolean): DeckEntry[] {
  return items.map(item => ({
    item,
    auf: randomAuf ? AUF_OPTIONS[Math.floor(Math.random() * AUF_OPTIONS.length)].id : '',
  }));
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
  deckMode,
  onChangeDeckMode,
  initialCaseKey,
  onConsumeInitialCaseKey,
  initialStatusFilter,
  onConsumeInitialStatusFilter,
  onOpenCase,
  onOpenAdvancedCase,
  onChangeMasking,
  onChangeCrossColor,
  onChangeInspectionEnabled,
  onUpdatePracticePrefs,
  onRecordAttempt,
  onRecordDrillBestSpeed,
  onRecordDrillReps,
  onUpdateDrillPrefs,
  onSetDrillQueue,
  onCopyText,
  onToast,
}: PracticePageProps) {
  const {items, status, error, retry} = usePracticeScrambles();

  const effectiveInitialFilter = useMemo<PracticeFilter>(
    () =>
      initialStatusFilter
        ? {...DEFAULT_PRACTICE_FILTER, status: initialStatusFilter}
        : DEFAULT_PRACTICE_FILTER,
    // Compute initial filter once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [filter, setFilter] = useState<PracticeFilter>(effectiveInitialFilter);
  const initialDeckState = useMemo(() => {
    if (status !== 'ready' || items.length === 0) {
      return {deck: [] as DeckEntry[], index: 0, initialized: false, consumedKey: false};
    }
    const initialList = filterPracticeItems(items, effectiveInitialFilter, state);
    const pool = initialList.length > 0 ? initialList : initialStatusFilter ? [] : items;
    if (initialCaseKey) {
      const targetPool = pool.some(entry => entry.key === initialCaseKey) ? pool : items;
      const ordered = buildShuffleOrder(targetPool, state.practice.order);
      const nextDeck = assignAuf(ordered, Boolean(state.practice.randomAuf));
      const foundIdx = nextDeck.findIndex(entry => entry.item.key === initialCaseKey);
      return {deck: nextDeck, index: foundIdx >= 0 ? foundIdx : 0, initialized: true, consumedKey: true};
    }
    const ordered = buildShuffleOrder(pool, state.practice.order);
    return {
      deck: assignAuf(ordered, Boolean(state.practice.randomAuf)),
      index: 0,
      initialized: true,
      consumedKey: false,
    };
    // Intentionally compute initial deck only once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [deck, setDeck] = useState<DeckEntry[]>(initialDeckState.deck);
  const [currentIndex, setCurrentIndex] = useState(initialDeckState.index);
  const [cardSerial, setCardSerial] = useState(initialDeckState.initialized ? 1 : 0);
  const [attempts, setAttempts] = useState<PracticeAttemptItem[]>(()=>{
    try{const a=JSON.parse(localStorage.getItem('flow.trainer')||'{}').attempts;
      return Array.isArray(a)?a.filter(r=>r&&Number.isFinite(r.at)&&typeof r.itemKey==='string'):[]}catch{return []}
  });
  const recovered=useRef(false);
  useEffect(()=>{
    if(!deck.length)return;
    if(!recovered.current){
      recovered.current=true;
      if(!initialCaseKey&&!initialStatusFilter)try{
        const saved=JSON.parse(localStorage.getItem('flow.trainer')||'{}');
        const index=deck.findIndex(a=>a.item.key===saved.key);
        if(index>=0 && saved.attempts?.length){
          setCurrentIndex(index);
          const positions = new Map(deck.map(entry => [entry.item.key,entry]));
          if(Array.isArray(saved.order) && saved.order.length===deck.length){
            const restored:DeckEntry[]=[];
            for(const [key,auf] of saved.order){
              const entry=positions.get(key);
              if(!entry || !AUF_OPTIONS.some(a=>a.id===auf))break;
              restored.push({...entry,auf});
              positions.delete(key);
            }
            if(!positions.size){
              setDeck(restored);
              setCurrentIndex(restored.findIndex(a=>a.item.key===saved.key));
              return;
            }
          }
          setDeck(d=>d.map((r,i)=>i===index&&AUF_OPTIONS.some(a=>a.id===saved.auf)?{...r,auf:saved.auf}:r));
          return;
        }
      }catch{ /* clean session */ }
    }
    try{localStorage.setItem('flow.trainer',JSON.stringify({order:deck.map(a=>[a.item.key,a.auf]),key:deck[currentIndex]?.item.key,auf:deck[currentIndex]?.auf,attempts:attempts.filter(a=>!a.pending).slice(-500)}))}catch{ /* optional checkpoint */ }
  },[deck,currentIndex,attempts]);
  const [hideCube, setHideCube] = useState<boolean>(readInitialHideCube);

  const deckInitializedRef = useRef(initialDeckState.initialized);
  const consumedInitialKeyRef = useRef(initialDeckState.consumedKey);

  const consumedInitialFilterRef = useRef(Boolean(initialStatusFilter));

  useEffect(() => {
    if (consumedInitialKeyRef.current) {
      consumedInitialKeyRef.current = false;
      onConsumeInitialCaseKey?.();
    }
  }, [onConsumeInitialCaseKey]);

  useEffect(() => {
    if (consumedInitialFilterRef.current) {
      consumedInitialFilterRef.current = false;
      onConsumeInitialStatusFilter?.();
    }
  }, [onConsumeInitialStatusFilter]);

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

  // Open straight into the live trainer once scrambles finish loading on a cold cache.
  useEffect(() => {
    if (status !== 'ready' || items.length === 0 || deckInitializedRef.current) return;
    deckInitializedRef.current = true;
    const initialList = filterPracticeItems(items, filter, state);
    const pool = initialList.length > 0 ? initialList : filter.status !== 'all' ? [] : items;
    if (initialCaseKey) {
      const targetPool = pool.some(entry => entry.key === initialCaseKey) ? pool : items;
      const ordered = buildShuffleOrder(targetPool, state.practice.order);
      const nextDeck = assignAuf(ordered, Boolean(state.practice.randomAuf));
      const foundIdx = nextDeck.findIndex(entry => entry.item.key === initialCaseKey);
      setDeck(nextDeck);
      setCurrentIndex(foundIdx >= 0 ? foundIdx : 0);
      setCardSerial(prev => prev + 1);
      onConsumeInitialCaseKey?.();
      return;
    }
    if (pool.length === 0) {
      setDeck([]);
      setCurrentIndex(0);
      return;
    }
    rebuildDeck(pool);
  }, [status, items, filter, state, initialCaseKey, onConsumeInitialCaseKey, rebuildDeck]);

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
    (
      patch: Partial<
        Pick<AppState['practice'], 'timer' | 'order' | 'randomAuf' | 'strictBlind' | 'recognitionTiming'>
      >,
    ) => {
      onUpdatePracticePrefs(patch);
      if (patch.order && patch.order !== state.practice.order && filteredItems.length > 0) {
        rebuildDeck(filteredItems, patch.order);
      }
    },
    [onUpdatePracticePrefs, state.practice.order, filteredItems, rebuildDeck],
  );

  const activeEntry = deck[currentIndex] ?? null;

  // Select a verified, pre-baked <U,R,F,D,L,B> scramble instantaneously with zero runtime solving.
  const displayScramble = useMemo(() => {
    if (!activeEntry) return null;
    const baseAlg = resolvePracticeSolution(activeEntry.item, state);
    const fullAlg = combineAlgWithAuf(baseAlg, activeEntry.auf);
    const prebakedMap = getCachedPrebakedScrambles();
    const variants = prebakedMap?.[activeEntry.item.key];
    const picked = pickPrebakedScramble(variants, fullAlg, activeEntry.auf, cardSerial + currentIndex);
    if (picked) return picked;
    return combineSetupWithAuf(activeEntry.item.scrambleSetup, activeEntry.auf);
  }, [activeEntry, cardSerial, currentIndex, state.preferred, state.algMeta]);

  const jumpToItemKey = useCallback(
    (itemKey: string) => {
      const existingIdx = deck.findIndex(entry => entry.item.key === itemKey);
      if (existingIdx >= 0) {
        setCurrentIndex(existingIdx);
        setCardSerial(prev => prev + 1);
        return;
      }
      const target = items.find(entry => entry.key === itemKey);
      if (!target) return;
      const nextDeck: DeckEntry[] = [{item: target, auf: ''}, ...deck];
      setDeck(nextDeck);
      setCurrentIndex(0);
      setCardSerial(prev => prev + 1);
    },
    [deck, items],
  );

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

  const handleRecordTimedSolve = useCallback(
    (
      result: AttemptResult,
      durationMs: number,
      revealed: boolean,
      timing?: {recognitionMs?: number | null; executionMs?: number | null},
    ): string | null => {
      if (!activeEntry) return null;
      const at = Date.now();
      const attemptId = `${at}-${Math.random().toString(36).slice(2, 7)}`;
      const recognitionMs =
        typeof timing?.recognitionMs === 'number' && Number.isFinite(timing.recognitionMs)
          ? Math.round(timing.recognitionMs)
          : null;
      const executionMs =
        typeof timing?.executionMs === 'number' && Number.isFinite(timing.executionMs)
          ? Math.round(timing.executionMs)
          : null;
      setAttempts(prev => [
        ...prev,
        {
          id: attemptId,
          pending: true,
          itemKey: activeEntry.item.key,
          label: activeEntry.item.label,
          kind: activeEntry.item.kind,
          caseId: activeEntry.item.caseId,
          slot: activeEntry.item.slot,
          auf: activeEntry.auf,
          result,
          durationMs,
          ...(recognitionMs !== null ? {recognitionMs} : {}),
          ...(executionMs !== null ? {executionMs} : {}),
          revealed,
          at,
        },
      ]);
      return attemptId;
    },
    [activeEntry, onRecordAttempt],
  );

  const handleUpdateAttemptResult = useCallback(
    (attemptId: string, result: AttemptResult, stayOnCard = false) => {
      const solve=attempts.find(a=>a.id===attemptId);
      if(solve && activeEntry && solve.itemKey===activeEntry.item.key)onRecordAttempt({
        item:activeEntry.item, durationMs:solve.durationMs, recognitionMs:solve.recognitionMs,
        executionMs:solve.executionMs, result, revealed:solve.revealed,
      });
      setAttempts(prev => prev.map(a => (a.id === attemptId ? {...a, result, pending:false} : a)));
      if (!stayOnCard) {
        advanceNext();
      }
    },
    [advanceNext,attempts,activeEntry,onRecordAttempt],
  );

  const handleGrade = useCallback(
    (
      result: AttemptResult,
      durationMs: number | null,
      revealed: boolean,
      stayOnCard = false,
      timing?: {recognitionMs?: number | null; executionMs?: number | null},
    ) => {
      if (!activeEntry) return;
      const recognitionMs =
        typeof timing?.recognitionMs === 'number' && Number.isFinite(timing.recognitionMs)
          ? Math.round(timing.recognitionMs)
          : null;
      const executionMs =
        typeof timing?.executionMs === 'number' && Number.isFinite(timing.executionMs)
          ? Math.round(timing.executionMs)
          : null;
      onRecordAttempt({
        item: activeEntry.item,
        result,
        durationMs,
        recognitionMs,
        executionMs,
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
          ...(recognitionMs !== null ? {recognitionMs} : {}),
          ...(executionMs !== null ? {executionMs} : {}),
          revealed,
          at,
        },
      ]);
      if (!stayOnCard) {
        advanceNext();
      }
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
        onOpenCase(item.caseNo, item.slot, item.key);
      } else {
        onOpenAdvancedCase(item.caseId, item.slot, item.key);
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
      deckMode={deckMode}
      onChangeDeckMode={onChangeDeckMode}
      item={activeEntry.item}
      auf={activeEntry.auf}
      displayScramble={displayScramble}
      scrambleLoading={false}
      attempts={attempts}
      filter={filter}
      subgroupOptions={subgroupOptions}
      hasActiveFilters={hasActiveFilters}
      hideCube={hideCube}
      onToggleHideCube={handleToggleHideCube}
      onChangeFilter={handleChangeFilter}
      onResetFilters={handleResetFilters}
      onGrade={handleGrade}
      onRecordTimedSolve={handleRecordTimedSolve}
      onUpdateAttemptResult={handleUpdateAttemptResult}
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
      onRecordDrillBestSpeed={onRecordDrillBestSpeed}
      onRecordDrillReps={onRecordDrillReps}
      onUpdateDrillPrefs={onUpdateDrillPrefs}
      onSetDrillQueue={onSetDrillQueue}
      allLibraryItems={items}
      onJumpToLibraryItem={jumpToItemKey}
      onCopyText={onCopyText}
      cardSerial={cardSerial}
    />
  );
}
