import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ChevronLeft, ChevronRight} from 'lucide-react';
import {getCaseByNumber} from '../data/cases';
import {makeSlotKey} from '../data/slots';
import {tokenizeMoves} from '../domain/cube';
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
import {CaseDetailPlayer, CaseDetailPlayerDetails} from '../components/learn/CaseDetailPlayer';
import {FingerTrickStudioModal} from '../components/fingerTricks/FingerTrickStudioModal';
import {getDefaultFingerTrickPrefs} from '../domain/fingerTricks';
import {useAlgorithmArchive} from '../hooks/useAlgorithmArchive';
import {useDockHeightVar} from '../hooks/useDockHeightVar';
import {useLinkedScrollHandoff} from '../hooks/useLinkedScrollHandoff';
import {useMediaQuery} from '../hooks/useMediaQuery';
import type {FingerTrickUserPrefs} from '../types/fingerTricks';

export interface CaseDetailPageProps {
  state: AppState;
  onBackToList: () => void;
  onChangeCase: (caseNo: number) => void;
  onChangeSlot: (slot: SlotName) => void;
  onChangeStatus: (caseNo: number, status: LearnStatus) => void;
  onSetPreferred: (caseNo: number, slot: SlotName, alg: string) => void;
  onUpdateAlgMeta?: (algKey: string, patch: Partial<AlgUserMeta>) => void;
  onUpdateFingerTrickPrefs?: (updater: (prev: FingerTrickUserPrefs) => FingerTrickUserPrefs) => void;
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
  onBackToList,
  onChangeCase,
  onChangeSlot,
  onChangeStatus,
  onSetPreferred,
  onUpdateAlgMeta,
  onUpdateFingerTrickPrefs,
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
  const status: LearnStatus = state.learnStatus[state.caseNo] || 'Not Learned';

  const [mode, setMode] = useState<'solve' | 'setup'>('solve');
  const [selectedAlg, setSelectedAlg] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [moveIndex, setMoveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [toggleSignal, setToggleSignal] = useState(0);
  const [stepRequest, setStepRequest] = useState<StageStepRequest | null>(null);
  const [jumpRequest, setJumpRequest] = useState<StageJumpRequest | null>(null);
  const [studioAlg, setStudioAlg] = useState<string | null>(null);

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
    <div ref={screenRef} className="cd-screen cd-screen-split">
      <div className="cd-top">
        <div className="cd-header">
          <button
            type="button"
            aria-label="Back to case library"
            title="Back to case library"
            onClick={onBackToList}
            className="cd-icon-btn t-btn-secondary"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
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
          onChangeStatus={nextStatus => onChangeStatus(state.caseNo, nextStatus)}
          renderDetails={isDesktop}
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
            />
          )}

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
            onOpenFingerTricks={alg => setStudioAlg(alg)}
            onAddCustom={alg => onAddCustom(state.caseNo, state.slot, alg)}
            onEditCustom={index => onEditCustom(state.caseNo, state.slot, index)}
            onDeleteCustom={index => onDeleteCustom(state.caseNo, state.slot, index)}
            onRestoreOriginals={() => onRestoreOriginals(state.caseNo, state.slot)}
          />
        </div>
      </div>

      <FingerTrickStudioModal
        open={studioAlg !== null}
        onClose={() => setStudioAlg(null)}
        title={`F2L-${caseInfo.case}`}
        algorithm={studioAlg || solveText}
        setupBase={setupText}
        slot={state.slot}
        crossColor={state.crossColor}
        maskingMode={state.maskingMode}
        prefs={state.fingerTrickPrefs ?? getDefaultFingerTrickPrefs()}
        onUpdatePrefs={updater => onUpdateFingerTrickPrefs?.(updater)}
        enhancedRealism={state.enhancedFingerTrickRealism !== false}
      />
    </div>
  );
}
