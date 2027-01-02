import {Study,swipeCases} from '../training/Study';
import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ChevronLeft, ChevronRight} from 'lucide-react';
import {getCaseByNumber} from '../data/cases';
import {makeSlotKey} from '../data/slots';
import {tokenizeMoves} from '../domain/cube';
import {
  countCoreLearnedSlots,
  deriveLearnStatusFromCount,
  getCoreSlotBadges,
  isCoreSlotLearned,
} from '../domain/learnProgress';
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
import {useAlgorithmArchive} from '../hooks/useAlgorithmArchive';
import {useDockHeightVar} from '../hooks/useDockHeightVar';
import {useLinkedScrollHandoff} from '../hooks/useLinkedScrollHandoff';
import {useMediaQuery} from '../hooks/useMediaQuery';

export interface CaseDetailPageProps {
  state: AppState;
  backToPracticeLabel?: string | null;
  onBackToList: () => void;
  onChangeCase: (caseNo: number) => void;
  onChangeSlot: (slot: SlotName) => void;
  onChangeStatus?: (caseNo: number, status: LearnStatus) => void;
  onToggleSlotLearned: (caseNo: number, slot: SlotName, learned: boolean) => void;
  onDrill: (caseNo: number, slot: SlotName) => void;
  onSetPreferred: (caseNo: number, slot: SlotName, alg: string) => void;
  onUpdateAlgMeta?: (algKey: string, patch: Partial<AlgUserMeta>) => void;
  onAddCustom: (caseNo: number, slot: SlotName, alg: string) => void;
  onEditCustom: (caseNo: number, slot: SlotName, index: number) => void;
  onDeleteCustom: (caseNo: number, slot: SlotName, index: number) => void;
  onRestoreOriginals: (caseNo: number, slot: SlotName) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onCopyText: (text: string) => void;
}

export function CaseDetailPage({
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
}: CaseDetailPageProps) {
  const caseInfo = getCaseByNumber(state.caseNo);
  const slotInfo = caseInfo.slots[state.slot];
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const slotKey = makeSlotKey(state.caseNo, state.slot);
  const {archive, status: archiveStatus, error: archiveError, retry: retryArchive} = useAlgorithmArchive(true);
  const archiveExtras = archive?.standardExtras[slotKey] || [];
  const preferredAlg = state.preferred[slotKey] || slotInfo.algorithm;
  const customAlgs = state.custom[slotKey] || [];
  const allAlgs = [slotInfo.algorithm, ...slotInfo.alternatives, ...archiveExtras, ...customAlgs];
  const learnedSlotsCount = countCoreLearnedSlots(state.learnSlots, state.caseNo);
  const activeSlotLearned = isCoreSlotLearned(state.learnSlots, state.caseNo, state.slot);
  const slotBadges = getCoreSlotBadges(state.learnSlots, state.caseNo);
  const status: LearnStatus = deriveLearnStatusFromCount(learnedSlotsCount);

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

  useDockHeightVar(stageDockRef, screenRef, state.caseNo);
  useLinkedScrollHandoff(gridRef, stageDockRef, `${state.caseNo}-${state.slot}`);

  const activeAlg = selectedAlg && allAlgs.includes(selectedAlg) ? selectedAlg : preferredAlg;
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
  }, [state.caseNo, state.slot]);

  useEffect(() => {
    const autoPlay = pendingAutoPlay.current;
    pendingAutoPlay.current = false;
    setSequence(prev => buildSequence(prev.id + 1, autoPlay));
  }, [state.caseNo, state.slot, activeAlg, slotInfo.setup, mode]);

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

  return (
    <div ref={screenRef} {...swipeCases(()=>state.caseNo>1&&onChangeCase(state.caseNo-1),()=>state.caseNo<41&&onChangeCase(state.caseNo+1))} className="cd-screen cd-screen-split">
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
              aria-label="Back to case library"
              title="Back to case library"
              onClick={onBackToList}
              className="cd-icon-btn t-btn-secondary"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <div className="cd-title">
            <h1 className="cd-h1 t-canvas-title">F2L-{caseInfo.case}</h1>
            <p className="cd-sub t-canvas-muted truncate">{caseInfo.group}</p>
          </div>
          <div className="cd-case-nav">
            <button
              type="button"
              aria-label="Previous case"
              title="Previous case"
              disabled={state.caseNo <= 1}
              onClick={() => onChangeCase(Math.max(1, state.caseNo - 1))}
              className="cd-icon-btn t-btn-secondary"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next case"
              title="Next case"
              disabled={state.caseNo >= 41}
              onClick={() => onChangeCase(Math.min(41, state.caseNo + 1))}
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
          learnStatus={status}
          onChangeStatus={onChangeStatus ? nextStatus => onChangeStatus(state.caseNo, nextStatus) : undefined}
          slotBadges={slotBadges}
          activeSlotLearned={activeSlotLearned}
          learnedSlotsCount={learnedSlotsCount}
          onToggleSlot={(slot, nextLearned) => onToggleSlotLearned(state.caseNo, slot, nextLearned)}
          onDrill={() => onDrill(state.caseNo, state.slot)}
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
            itemKey={`std-${state.caseNo}`}
            slot={state.slot}
            slotInfo={slotInfo}
            archiveExtras={archiveExtras}
            archiveStatus={archiveStatus}
            archiveError={archiveError}
            onRetryArchive={retryArchive}
            preferredAlg={preferredAlg}
            activeAlg={activeAlg}
            mode={mode}
            customAlgs={customAlgs}
            algMeta={state.algMeta}
            hasOverrides={customAlgs.length > 0 || Boolean(state.preferred[slotKey])}
            onSetPreferred={alg => onSetPreferred(state.caseNo, state.slot, alg)}
            onUpdateAlgMeta={onUpdateAlgMeta}
            onPreviewAlg={previewAlg}
            onAddCustom={alg => onAddCustom(state.caseNo, state.slot, alg)}
            onEditCustom={index => onEditCustom(state.caseNo, state.slot, index)}
            onDeleteCustom={index => onDeleteCustom(state.caseNo, state.slot, index)}
            onRestoreOriginals={() => onRestoreOriginals(state.caseNo, state.slot)}
          />
        </div>
      </div>
    </div>
  );
}
