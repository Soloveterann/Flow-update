import {Study,swipeCases} from '../training/Study';
import {useEffect, useRef, useState} from 'react';
import {AlertCircle, ArrowLeft, ChevronLeft, ChevronRight, Loader2, RefreshCw} from 'lucide-react';
import {makeAdvancedSlotKey} from '../data/slots';
import {tokenizeMoves} from '../domain/cube';
import {getTargetSolveSlotCached} from '../domain/algorithmArchive';
import {
  countAdvancedLearnedSlots,
  deriveLearnStatusFromCount,
  getAdvancedSlotBadges,
  isAdvancedSlotLearned,
} from '../domain/learnProgress';
import {useAlgorithmArchive} from '../hooks/useAlgorithmArchive';
import type {
  AlgUserMeta,
  AppState,
  CrossColor,
  CubeSequence,
  LearnStatus,
  MaskingMode,
  SlotName,
  StageJumpRequest,
  StageStepRequest,
} from '../types';
import {CaseDetailAlgorithms} from '../components/learn/CaseDetailAlgorithms';
import {
  CaseDetailPlayer,
  CaseDetailPlayerDetails,
  useCaseDetailMoveSync,
} from '../components/learn/CaseDetailPlayer';
import {useDockHeightVar} from '../hooks/useDockHeightVar';
import {useLinkedScrollHandoff} from '../hooks/useLinkedScrollHandoff';
import {useMediaQuery} from '../hooks/useMediaQuery';

export interface AdvancedCaseDetailPageProps {
  state: AppState;
  backToPracticeLabel?: string | null;
  onBackToList: () => void;
  onChangeCase: (caseId: string) => void;
  onChangeSlot: (slot: SlotName) => void;
  onChangeStatus?: (caseId: string, status: LearnStatus) => void;
  onToggleSlotLearned: (caseId: string, slot: SlotName, learned: boolean) => void;
  onDrill: (caseId: string, slot: SlotName) => void;
  onSetPreferred: (key: string, alg: string) => void;
  onUpdateAlgMeta?: (algKey: string, patch: Partial<AlgUserMeta>) => void;
  onAddCustom: (key: string, alg: string) => void;
  onEditCustom: (key: string, label: string, index: number) => void;
  onDeleteCustom: (key: string, index: number) => void;
  onRestoreOriginals: (key: string) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onCopyText: (text: string) => void;
}

export function AdvancedCaseDetailPage({
  state,
  backToPracticeLabel,
  onBackToList,
  onChangeCase,
  onChangeSlot,
  onChangeStatus,
  onToggleSlotLearned,
  onDrill,
  onSetPreferred,
  onUpdateAlgMeta,
  onAddCustom,
  onEditCustom,
  onDeleteCustom,
  onRestoreOriginals,
  onChangeMasking,
  onChangeCrossColor,
  onCopyText,
}: AdvancedCaseDetailPageProps) {
  const {archive, status: archiveStatus, error: archiveError, retry: retryArchive} = useAlgorithmArchive(true);
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  const [mode, setMode] = useState<'solve' | 'setup'>('solve');
  const [selectedAlg, setSelectedAlg] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [moveIndex, setMoveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [toggleSignal, setToggleSignal] = useState(0);
  const [stepRequest, setStepRequest] = useState<StageStepRequest | null>(null);
  const [jumpRequest, setJumpRequest] = useState<StageJumpRequest | null>(null);

  const screenRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const stageCardRef = useRef<HTMLElement | null>(null);
  const stageDockRef = useRef<HTMLDivElement | null>(null);
  const pendingAutoPlay = useRef(false);

  useDockHeightVar(stageDockRef, screenRef, `${archiveStatus}-${state.advancedCaseId}`);
  useLinkedScrollHandoff(gridRef, stageDockRef, `${archiveStatus}-${state.advancedCaseId}-${state.slot}`);

  const allCases = archive?.advancedCases || [];
  const currentIndex = Math.max(
    0,
    allCases.findIndex(c => c.id === state.advancedCaseId),
  );
  const caseInfo = archive?.advancedById[state.advancedCaseId] || allCases[0] || null;
  const slotInfo = caseInfo ? caseInfo.slots[state.slot] : {algorithm: '', alternatives: [], setup: ''};
  const slotKey = caseInfo ? makeAdvancedSlotKey(caseInfo.id, state.slot) : `adv:${state.advancedCaseId}|${state.slot}`;
  const preferredAlg = state.preferred[slotKey] || slotInfo.algorithm;
  const customAlgs = state.custom[slotKey] || [];
  const allAlgs = [slotInfo.algorithm, ...slotInfo.alternatives, ...customAlgs].filter(Boolean);
  const learnedSlotsCount = caseInfo ? countAdvancedLearnedSlots(state.advancedLearnSlots, caseInfo.id) : 0;
  const activeSlotLearned = caseInfo ? isAdvancedSlotLearned(state.advancedLearnSlots, caseInfo.id, state.slot) : false;
  const slotBadges = caseInfo ? getAdvancedSlotBadges(state.advancedLearnSlots, caseInfo.id) : undefined;
  const learnStatus: LearnStatus = deriveLearnStatusFromCount(learnedSlotsCount);

  const activeAlg = selectedAlg && allAlgs.includes(selectedAlg) ? selectedAlg : preferredAlg;
  const focusSlots = caseInfo && slotInfo.setup ? getTargetSolveSlotCached(slotInfo.setup, state.slot, activeAlg) : [state.slot];
  const setupText = slotInfo.setup;
  const solveText = activeAlg;
  const currentText = mode === 'setup' ? setupText : solveText;

  const buildSequence = (id: number, autoPlay: boolean): CubeSequence =>
    mode === 'setup'
      ? {id, base: '', moves: tokenizeMoves(setupText), autoPlay}
      : {id, base: setupText, moves: tokenizeMoves(solveText), autoPlay};

  const [sequence, setSequence] = useState<CubeSequence>(() => buildSequence(1, false));
  const {onMoveStartSync, onAnimProgress, onRegisterMoveButton} = useCaseDetailMoveSync(
    sequence.moves,
    moveIndex,
    playing,
  );

  useEffect(() => {
    setSelectedAlg(null);
  }, [state.advancedCaseId, state.slot]);

  useEffect(() => {
    const autoPlay = pendingAutoPlay.current;
    pendingAutoPlay.current = false;
    setSequence(prev => buildSequence(prev.id + 1, autoPlay));
  }, [caseInfo?.id, state.slot, activeAlg, slotInfo.setup, mode]);

  if (archiveStatus === 'loading' || archiveStatus === 'idle') {
    return (
      <div className="cd-screen">
        <div className="cd-header">
          <button
            type="button"
            aria-label={backToPracticeLabel ? `Back to ${backToPracticeLabel}` : 'Back to Advanced F2L'}
            onClick={onBackToList}
            className={
              backToPracticeLabel
                ? 't-btn-secondary min-h-[38px] lg:min-h-[44px] px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap'
                : 'cd-icon-btn t-btn-secondary'
            }
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            {backToPracticeLabel && <span>{backToPracticeLabel}</span>}
          </button>
          <h1 className="cd-h1 t-canvas-title">Advanced F2L</h1>
        </div>
        <section className="t-card p-10 text-center flex flex-col items-center gap-3" role="status">
          <Loader2 className="w-6 h-6 animate-spin t-accent" aria-hidden="true" />
          <p className="text-xs t-muted">Loading case data…</p>
        </section>
      </div>
    );
  }

  if (archiveStatus === 'error' || !caseInfo) {
    return (
      <div className="cd-screen">
        <div className="cd-header">
          <button
            type="button"
            aria-label={backToPracticeLabel ? `Back to ${backToPracticeLabel}` : 'Back to Advanced F2L'}
            onClick={onBackToList}
            className={
              backToPracticeLabel
                ? 't-btn-secondary min-h-[38px] lg:min-h-[44px] px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap'
                : 'cd-icon-btn t-btn-secondary'
            }
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            {backToPracticeLabel && <span>{backToPracticeLabel}</span>}
          </button>
          <h1 className="cd-h1 t-canvas-title">Advanced F2L</h1>
        </div>
        <section className="t-card p-8 text-center flex flex-col items-center gap-3" role="alert">
          <span className="w-11 h-11 rounded-full t-well inline-flex items-center justify-center t-danger">
            <AlertCircle className="w-5 h-5" aria-hidden="true" />
          </span>
          <p className="text-xs t-muted">{archiveError || 'Case not found in the Advanced F2L archive.'}</p>
          <button
            type="button"
            onClick={retryArchive}
            className="t-btn-secondary inline-flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </button>
        </section>
      </div>
    );
  }

  const requestId = () => Date.now() + Math.random();

  const revealStage = () => {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 1023px) and (min-height: 640px)').matches
    ) {
      return;
    }
    const dock = stageDockRef.current || stageCardRef.current;
    if (!dock) return;
    const rect = dock.getBoundingClientRect();
    if (rect.top < 48 || rect.bottom > window.innerHeight) {
      dock.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    }
  };

  const previewAlg = (alg: string) => {
    if (alg === activeAlg && mode === 'solve') {
      setSequence(prev => buildSequence(prev.id + 1, true));
    } else {
      pendingAutoPlay.current = true;
      setMode('solve');
      setSelectedAlg(alg);
    }
    revealStage();
  };

  const prevCase = currentIndex > 0 ? allCases[currentIndex - 1] : null;
  const nextCase = currentIndex < allCases.length - 1 ? allCases[currentIndex + 1] : null;

  return (
    <div ref={screenRef} {...swipeCases(()=>prevCase&&onChangeCase(prevCase.id),()=>nextCase&&onChangeCase(nextCase.id))} className="cd-screen cd-screen-split">
      <div className="cd-top">
        <div className="cd-header">
          {backToPracticeLabel ? (
            <button
              type="button"
              aria-label={`Back to ${backToPracticeLabel}`}
              title={`Back to ${backToPracticeLabel}`}
              onClick={onBackToList}
              className="t-btn-secondary min-h-[38px] lg:min-h-[44px] px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{backToPracticeLabel}</span>
            </button>
          ) : (
            <button
              type="button"
              aria-label="Back to advanced cases"
              title="Back to advanced cases"
              onClick={onBackToList}
              className="cd-icon-btn t-btn-secondary"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <div className="cd-title">
            <h1 className="cd-h1 t-canvas-title">{caseInfo.name}</h1>
            <p className="cd-sub t-canvas-muted truncate">{caseInfo.subgroup}</p>
          </div>
          <div className="cd-case-nav">
            <button
              type="button"
              aria-label="Previous advanced case"
              title="Previous advanced case"
              disabled={!prevCase}
              onClick={() => prevCase && onChangeCase(prevCase.id)}
              className="cd-icon-btn t-btn-secondary"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next advanced case"
              title="Next advanced case"
              disabled={!nextCase}
              onClick={() => nextCase && onChangeCase(nextCase.id)}
              className="cd-icon-btn t-btn-secondary"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div ref={gridRef} className="cd-grid">
        <CaseDetailPlayer
          state={state}
          learnStatus={learnStatus}
          onChangeStatus={onChangeStatus ? nextStatus => onChangeStatus(caseInfo.id, nextStatus) : undefined}
          slotBadges={slotBadges}
          activeSlotLearned={activeSlotLearned}
          learnedSlotsCount={learnedSlotsCount}
          onToggleSlot={(slot, nextLearned) => onToggleSlotLearned(caseInfo.id, slot, nextLearned)}
          onDrill={() => onDrill(caseInfo.id, state.slot)}
          stageCardRef={stageCardRef}
          stageDockRef={stageDockRef}
          sequence={sequence}
          moveIndex={moveIndex}
          playing={playing}
          speed={speed}
          mode={mode}
          currentText={currentText}
          stepRequest={stepRequest}
          jumpRequest={jumpRequest}
          toggleSignal={toggleSignal}
          resetCameraKey={`adv-${caseInfo.id}`}
          focusSlots={focusSlots}
          onChangeSlot={onChangeSlot}
          onChangeIndex={setMoveIndex}
          onPlayingChange={setPlaying}
          onStep={dir => setStepRequest({id: requestId(), dir})}
          onJumpToIndex={index => setJumpRequest({id: requestId(), index})}
          onTogglePlay={() => setToggleSignal(value => value + 1)}
          onReplay={() => setSequence(prev => ({...prev, id: prev.id + 1, autoPlay: true}))}
          onChangeSpeed={setSpeed}
          onChangeMode={setMode}
          onCopyText={onCopyText}
          onChangeMasking={onChangeMasking}
          onChangeCrossColor={onChangeCrossColor}
          renderDetails={isDesktop}
          onMoveStartSync={onMoveStartSync}
          onAnimProgress={onAnimProgress}
          onRegisterMoveButton={onRegisterMoveButton}
        />

        <div className="cd-scroll-pane">
          {!isDesktop && (
            <CaseDetailPlayerDetails
              moves={sequence.moves}
              moveIndex={moveIndex}
              mode={mode}
              currentText={currentText}
              onChangeMode={setMode}
              onCopyText={onCopyText}
              onJumpToIndex={index => setJumpRequest({id: requestId(), index})}
              onRegisterMoveButton={onRegisterMoveButton}
            />
          )}

          <Study key={slotKey+activeAlg} slotKey={slotKey} alg={activeAlg} algs={allAlgs} setup={slotInfo.setup}
            jump={index=>{setMode('solve');setJumpRequest({id:requestId(),index})}}/>
          <CaseDetailAlgorithms
            itemKey={`adv-${caseInfo.id}`}
            slot={state.slot}
            slotInfo={slotInfo}
            initialAltLimit={3}
            preferredAlg={preferredAlg}
            activeAlg={activeAlg}
            mode={mode}
            customAlgs={customAlgs}
            algMeta={state.algMeta}
            hasOverrides={customAlgs.length > 0 || Boolean(state.preferred[slotKey])}
            onSetPreferred={alg => onSetPreferred(slotKey, alg)}
            onUpdateAlgMeta={onUpdateAlgMeta}
            onPreviewAlg={previewAlg}
            onAddCustom={alg => onAddCustom(slotKey, alg)}
            onEditCustom={index => onEditCustom(slotKey, `${state.slot} · ${caseInfo.name}`, index)}
            onDeleteCustom={index => onDeleteCustom(slotKey, index)}
            onRestoreOriginals={() => onRestoreOriginals(slotKey)}
          />
        </div>
      </div>
    </div>
  );
}
