import {useCallback, useEffect, useRef, type RefObject} from 'react';
import {ChevronLeft, ChevronRight, Copy, Pause, Play, RotateCcw} from 'lucide-react';
import {chunkMoveTriggers, countMoves} from '../../domain/cube';
import {getMoveFaceGroup} from '../../domain/drill';
import type {
  AppState,
  CrossColor,
  CubeSequence,
  LearnStatus,
  MaskingMode,
  SlotBadgeInfo,
  SlotName,
  StageJumpRequest,
  StageStepRequest,
} from '../../types';
import {CubeStage} from '../CubeStage';
import {SlidingSegmentedBar} from '../SlidingSegmentedBar';
import {CaseSlotProgressRow} from './CaseSlotProgressRow';

const SPEEDS = [0.5, 1, 1.5, 2] as const;

export interface CaseDetailPlayerProps {
  state: AppState;
  stageCardRef: RefObject<HTMLElement | null>;
  stageDockRef: RefObject<HTMLDivElement | null>;
  sequence: CubeSequence;
  moveIndex: number;
  playing: boolean;
  speed: number;
  mode: 'solve' | 'setup';
  currentText: string;
  stepRequest: StageStepRequest | null;
  jumpRequest: StageJumpRequest | null;
  toggleSignal: number;
  onChangeSlot: (slot: SlotName) => void;
  onChangeIndex: (index: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onStep: (dir: -1 | 1) => void;
  onJumpToIndex: (index: number) => void;
  onTogglePlay: () => void;
  onReplay: () => void;
  onChangeSpeed: (nextSpeed: number) => void;
  onChangeMode: (mode: 'solve' | 'setup') => void;
  onCopyText: (text: string) => void;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  resetCameraKey?: string | number;
  focusSlots?: SlotName[];
  learnStatus?: LearnStatus;
  onChangeStatus?: (status: LearnStatus) => void;
  slotBadges?: Partial<Record<SlotName, SlotBadgeInfo>>;
  activeSlotLearned?: boolean;
  learnedSlotsCount?: number;
  onToggleSlotLearned?: () => void;
  onToggleSlot?: (slot: SlotName, nextLearned: boolean) => void;
  onDrill?: () => void;
  renderDetails?: boolean;
  onMoveStartSync?: (nextDisplayIndex: number) => void;
  onAnimProgress?: (token: string, progress: number) => void;
  onRegisterMoveButton?: (index: number, el: HTMLButtonElement | null) => void;
}

export interface CaseDetailPlayerDetailsProps {
  moves: CubeSequence['moves'];
  moveIndex: number;
  mode: 'solve' | 'setup';
  currentText: string;
  onChangeMode: (mode: 'solve' | 'setup') => void;
  onCopyText: (text: string) => void;
  onJumpToIndex: (index: number) => void;
  onRegisterMoveButton?: (index: number, el: HTMLButtonElement | null) => void;
}

export function useCaseDetailMoveSync(
  moves: CubeSequence['moves'],
  moveIndex: number,
  playing: boolean,
) {
  const btnMapRef = useRef<Map<number, HTMLButtonElement>>(new Map());
  const activeIdxRef = useRef(-1);
  const hasSyncedPlayingRef = useRef(false);
  const lastMovesRef = useRef(moves);
  const movesLenRef = useRef(moves.length);
  movesLenRef.current = moves.length;

  const applyHighlight = useCallback((displayIndex: number) => {
    const currentIdx = displayIndex - 1;
    const len = movesLenRef.current;
    const nextIdx =
      len === 0 ? -1 : currentIdx < 0 ? 0 : currentIdx + 1 < len ? currentIdx + 1 : -1;
    activeIdxRef.current = currentIdx;
    btnMapRef.current.forEach((btn, idx) => {
      const isCurrent = idx === currentIdx;
      const isDone = idx < currentIdx;
      const isNext = !isCurrent && !isDone && idx === nextIdx;
      btn.classList.toggle('is-current', isCurrent);
      btn.classList.toggle('is-done', isDone);
      btn.classList.toggle('is-next', isNext);
      if (isCurrent) {
        btn.setAttribute('aria-current', 'step');
      } else {
        if (btn.hasAttribute('aria-current')) btn.removeAttribute('aria-current');
        if (btn.style.getPropertyValue('--turn-progress') !== '0') {
          btn.style.setProperty('--turn-progress', '0');
        }
      }
    });

    if (currentIdx >= 0) {
      const activeBtn = btnMapRef.current.get(currentIdx);
      const strip = activeBtn?.closest('.cd-moves');
      if (activeBtn && strip instanceof HTMLElement && strip.scrollWidth > strip.clientWidth) {
        const stripRect = strip.getBoundingClientRect();
        const btnRect = activeBtn.getBoundingClientRect();
        const targetLeft =
          strip.scrollLeft + (btnRect.left - stripRect.left) - strip.clientWidth / 2 + btnRect.width / 2;
        const maxLeft = strip.scrollWidth - strip.clientWidth;
        strip.scrollLeft = Math.max(0, Math.min(maxLeft, targetLeft));
      }
    }
  }, []);

  const onMoveStartSync = useCallback(
    (displayIndex: number) => {
      hasSyncedPlayingRef.current = displayIndex > 0;
      applyHighlight(displayIndex);
      const activeBtn = btnMapRef.current.get(displayIndex - 1);
      if (activeBtn) activeBtn.style.setProperty('--turn-progress', '0');
    },
    [applyHighlight],
  );

  const onAnimProgress = useCallback((_token: string, progress: number) => {
    const activeIdx = activeIdxRef.current;
    if (activeIdx < 0) return;
    const activeBtn = btnMapRef.current.get(activeIdx);
    if (!activeBtn) return;
    const clamped = Math.max(0, Math.min(1, progress));
    activeBtn.style.setProperty('--turn-progress', String(clamped));
  }, []);

  const onRegisterMoveButton = useCallback((index: number, el: HTMLButtonElement | null) => {
    if (el) btnMapRef.current.set(index, el);
    else btnMapRef.current.delete(index);
  }, []);

  useEffect(() => {
    const movesChanged = lastMovesRef.current !== moves;
    lastMovesRef.current = moves;
    if (movesChanged || !playing || !hasSyncedPlayingRef.current) {
      if (movesChanged || !playing) {
        hasSyncedPlayingRef.current = false;
      }
      applyHighlight(moveIndex);
    }
  }, [moves, moveIndex, playing, applyHighlight]);

  return {onMoveStartSync, onAnimProgress, onRegisterMoveButton};
}

export function CaseDetailPlayerDetails({
  moves,
  moveIndex,
  mode,
  currentText,
  onChangeMode,
  onCopyText,
  onJumpToIndex,
  onRegisterMoveButton,
}: CaseDetailPlayerDetailsProps) {
  const chunks = chunkMoveTriggers(moves);
  const moveCount = countMoves(moves);

  return (
    <div className="t-card cd-player-details">
      <div className="cd-player-top">
        <SlidingSegmentedBar<'solve' | 'setup'>
          role="radiogroup"
          ariaLabel="Sequence to play"
          size="sm"
          accentThumb
          value={mode}
          onChange={onChangeMode}
          options={[
            {value: 'solve', label: 'Solve'},
            {value: 'setup', label: 'Setup'},
          ]}
        />

        <button
          type="button"
          aria-label={mode === 'setup' ? 'Copy setup' : 'Copy algorithm'}
          title={mode === 'setup' ? 'Copy setup' : 'Copy algorithm'}
          onClick={() => onCopyText(currentText)}
          className="cd-icon-btn cd-ghost cd-player-copy ml-auto"
        >
          <Copy className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="cd-moves" aria-label="Moves">
        {moves.length === 0 ? (
          <div className="t-well w-full px-3 py-2 text-center text-xs t-muted cd-empty">
            No turns needed — cube already matches this state.
          </div>
        ) : (
          chunks.map(chunk => (
            <div
              key={chunk.id}
              className="cd-chunk"
              title={chunk.kind !== 'move' ? chunk.label : undefined}
            >
              {chunk.moves.map((move, offset) => {
                const index = chunk.startIndex + offset;
                const currentIdx = moveIndex - 1;
                const nextIdx =
                  moves.length === 0 ? -1 : currentIdx < 0 ? 0 : currentIdx + 1 < moves.length ? currentIdx + 1 : -1;
                const stepState =
                  index === currentIdx
                    ? 'is-current'
                    : index < currentIdx
                      ? 'is-done'
                      : index === nextIdx
                        ? 'is-next'
                        : '';
                return (
                  <button
                    key={`${index}-${move}`}
                    ref={onRegisterMoveButton ? el => onRegisterMoveButton(index, el) : undefined}
                    data-face={getMoveFaceGroup(move)}
                    type="button"
                    onClick={() => onJumpToIndex(index + 1)}
                    title={`Jump to step ${index + 1}: ${move}`}
                    className={onRegisterMoveButton ? 'cd-move' : `cd-move ${stepState}`}
                  >
                    {move}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      <p className="cd-meta t-muted tabular-nums">
        {moveIndex}/{moves.length} · {moveCount} {moveCount === 1 ? 'move' : 'moves'}
        {mode === 'setup' ? ' · setup from solved' : ''}
      </p>
    </div>
  );
}

export function CaseDetailPlayer({
  state,
  stageCardRef,
  stageDockRef,
  sequence,
  moveIndex,
  playing,
  speed,
  mode,
  currentText,
  stepRequest,
  jumpRequest,
  toggleSignal,
  onChangeSlot,
  onChangeIndex,
  onPlayingChange,
  onStep,
  onJumpToIndex,
  onTogglePlay,
  onReplay,
  onChangeSpeed,
  onChangeMode,
  onCopyText,
  onChangeMasking,
  onChangeCrossColor,
  resetCameraKey,
  focusSlots,
  learnStatus,
  onChangeStatus,
  slotBadges,
  activeSlotLearned,
  learnedSlotsCount,
  onToggleSlotLearned,
  onToggleSlot,
  onDrill,
  renderDetails = true,
  onMoveStartSync,
  onAnimProgress,
  onRegisterMoveButton,
}: CaseDetailPlayerProps) {
  const moves = sequence.moves;

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(speed as (typeof SPEEDS)[number]);
    onChangeSpeed(SPEEDS[(idx + 1) % SPEEDS.length]);
  };

  const playback = (
    <div className="cd-transport" role="group" aria-label="Playback controls">
      <button
        type="button"
        aria-label="Replay from start"
        title="Replay from start"
        disabled={moves.length === 0}
        onClick={onReplay}
        className="cd-icon-btn t-well-btn"
      >
        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Previous move"
        title="Previous move"
        disabled={moveIndex <= 0}
        onClick={() => onStep(-1)}
        className="cd-icon-btn t-well-btn"
      >
        <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onTogglePlay}
        disabled={moves.length === 0}
        aria-label={playing ? 'Pause' : 'Play'}
        title={playing ? 'Pause' : 'Play'}
        className="cd-play t-btn-accent-solid"
      >
        {playing ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
      </button>
      <button
        type="button"
        aria-label="Next move"
        title="Next move"
        disabled={moveIndex >= moves.length}
        onClick={() => onStep(1)}
        className="cd-icon-btn t-well-btn"
      >
        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={cycleSpeed}
        className="cd-speed t-well-btn"
        aria-label={`Playback speed ${speed}×, tap to change`}
        title="Playback speed"
      >
        {speed}×
      </button>
    </div>
  );

  return (
    <section ref={stageCardRef} className="t-card cd-card cd-stage-card">
      <div ref={stageDockRef} data-learn-status={learnStatus} className="t-card-solid cd-stage-dock">
        <CubeStage
          activeSlot={state.slot}
          crossColor={state.crossColor}
          maskingMode={state.maskingMode}
          focusSlots={focusSlots}
          learnStatus={learnStatus}
          onChangeStatus={onToggleSlot ? undefined : onChangeStatus}
          slotBadges={slotBadges}
          activeSlotLearned={onToggleSlot ? undefined : activeSlotLearned}
          learnedSlotsCount={onToggleSlot ? undefined : learnedSlotsCount}
          onToggleSlotLearned={onToggleSlot ? undefined : onToggleSlotLearned}
          onDrill={onToggleSlot ? undefined : onDrill}
          playback={playback}
          belowStage={
            onToggleSlot && onDrill ? (
              <CaseSlotProgressRow
                key={resetCameraKey ?? state.caseNo}
                activeSlot={state.slot}
                slotBadges={slotBadges}
                onToggleSlot={onToggleSlot}
                onMarkAllLearned={onChangeStatus ? () => onChangeStatus('Learned') : undefined}
                onDrill={onDrill}
              />
            ) : undefined
          }
          sequence={sequence}
          onSelectSlot={onChangeSlot}
          onMoveStartSync={onMoveStartSync}
          onAnimProgress={onAnimProgress}
          showLiveMoveBadge
          onIndexChange={onChangeIndex}
          onPlayingChange={onPlayingChange}
          stepRequest={stepRequest}
          jumpRequest={jumpRequest}
          togglePlayRequest={toggleSignal}
          speed={speed}
          onChangeMasking={onChangeMasking}
          onChangeCrossColor={onChangeCrossColor}
          resetCameraSignal={resetCameraKey ?? state.caseNo}
          heightClass="cd-stage-height"
          onKeyboardStep={onStep}
          onKeyboardTogglePlay={onTogglePlay}
        />
      </div>

      {renderDetails && (
        <CaseDetailPlayerDetails
          moves={moves}
          moveIndex={moveIndex}
          mode={mode}
          currentText={currentText}
          onChangeMode={onChangeMode}
          onCopyText={onCopyText}
          onJumpToIndex={onJumpToIndex}
          onRegisterMoveButton={onRegisterMoveButton}
        />
      )}
    </section>
  );
}
