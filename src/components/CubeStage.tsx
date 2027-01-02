import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {Check, Undo2} from 'lucide-react';
import {getMoveFaceGroup} from '../domain/drill';
import {useCubeStage, type CameraPreset} from '../hooks/useCubeStage';
import type {
  CrossColor,
  CubeSequence,
  LearnStatus,
  MaskingMode,
  SlotBadgeInfo,
  SlotName,
  StageJumpRequest,
  StageStepRequest,
} from '../types';
import {CubeStageControls} from './CubeStageControls';
import {CubeStageErrorFallback} from './CubeStageErrorFallback';

const SLOT_BUTTON_POSITIONS: Array<{slot: SlotName; positionClass: string; alignClass: string}> = [
  {slot: 'Back Left', positionClass: 'top-1.5 left-1.5 sm:top-2 sm:left-2', alignClass: 'justify-start'},
  {slot: 'Back Right', positionClass: 'top-1.5 right-1.5 sm:top-2 sm:right-2', alignClass: 'justify-end'},
  {slot: 'Front Left', positionClass: 'bottom-1.5 left-1.5 sm:bottom-2 sm:left-2', alignClass: 'justify-start'},
  {slot: 'Front Right', positionClass: 'bottom-1.5 right-1.5 sm:bottom-2 sm:right-2', alignClass: 'justify-end'},
];

export interface CubeStageProps {
  activeSlot: SlotName;
  crossColor: CrossColor;
  maskingMode: MaskingMode;
  focusSlots?: SlotName[];
  sequence: CubeSequence;
  onIndexChange?: (index: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  stepRequest?: StageStepRequest | null;
  jumpRequest?: StageJumpRequest | null;
  togglePlayRequest?: number;
  stopRequest?: number;
  speed: number;
  speedUnit?: 'multiplier' | 'mps';
  heightClass?: string;
  onSelectSlot?: (slot: SlotName) => void;
  slotBadges?: Partial<Record<SlotName, SlotBadgeInfo>>;
  onChangeMasking?: (mode: MaskingMode) => void;
  onChangeCrossColor?: (color: CrossColor) => void;
  showMaskControls?: boolean;
  enableKeyboardMoves?: boolean;
  disableSpacePlay?: boolean;
  hideToolbarOnMobile?: boolean;
  resetCameraSignal?: string | number;
  cameraPresetRequest?: {id: number; preset: CameraPreset} | null;
  loop?: boolean;
  /** Chain every move back-to-back with zero delay and smooth symmetric easing */
  continuous?: boolean;
  /** Synchronous callback invoked right as a move starts (before WebGL renders that frame) */
  onMoveStartSync?: (nextDisplayIndex: number) => void;
  /** Optional callback fired each time continuous loop playback completes a full cycle and wraps */
  onLoopCycle?: () => void;
  onGlUnavailable?: (unavailable: boolean) => void;
  onAnimProgress?: (token: string, progress: number) => void;
  onUserOrbit?: () => void;
  /** Optional SVG/visual layer rendered behind the transparent 3D cube canvas for physical occlusion */
  behindOverlay?: ReactNode;
  overlay?: ReactNode;
  /** Optional content rendered directly beneath the 3D stage canvas and above the Reset/Tools bar */
  playback?: ReactNode;
  belowStage?: ReactNode;
  hideControlsBar?: boolean;
  onKeyboardStep?: (dir: -1 | 1) => void;
  onKeyboardTogglePlay?: () => void;
  /** Optional learning status that drives the color-coded 3D floor pedestal and shadow */
  learnStatus?: LearnStatus;
  /** Optional handler enabling inline learning status switching next to Tools */
  onChangeStatus?: (status: LearnStatus) => void;
  /** Whether the currently selected slot is marked learned */
  activeSlotLearned?: boolean;
  /** Number of learned slots for the active case (0-4) */
  learnedSlotsCount?: number;
  /** Optional handler toggling learned state for the currently selected slot */
  onToggleSlotLearned?: () => void;
  /** Optional handler launching Practice Drill mode for the active case & slot */
  onDrill?: () => void;
  /** Optional toggle for the passive bottom-right slot label when slot buttons are hidden */
  showActiveSlotLabel?: boolean;
  /** Placement of the "Drag to orbit" hint when slot buttons are hidden */
  orbitHintPosition?: 'bottom' | 'top-left';
  /** Hide the passive "Drag to orbit" overlay text on very compact stages */
  hideOrbitHint?: boolean;
  /** Show a floating live move chip in the top-left of the stage during active turns */
  showLiveMoveBadge?: boolean;
}

export function CubeStage({
  activeSlot,
  crossColor,
  maskingMode,
  focusSlots,
  sequence,
  onIndexChange,
  onPlayingChange,
  stepRequest,
  jumpRequest,
  togglePlayRequest,
  stopRequest,
  speed,
  speedUnit,
  heightClass = 'cd-stage-height',
  onSelectSlot,
  slotBadges,
  onChangeMasking,
  onChangeCrossColor,
  showMaskControls = true,
  enableKeyboardMoves = true,
  disableSpacePlay = false,
  hideToolbarOnMobile = false,
  resetCameraSignal,
  cameraPresetRequest,
  loop,
  continuous,
  onMoveStartSync,
  onLoopCycle,
  onGlUnavailable,
  onAnimProgress,
  onUserOrbit,
  behindOverlay,
  overlay,
  playback,
  belowStage,
  hideControlsBar = false,
  onKeyboardStep,
  onKeyboardTogglePlay,
  learnStatus,
  onChangeStatus,
  activeSlotLearned,
  learnedSlotsCount,
  onToggleSlotLearned,
  onDrill,
  showActiveSlotLabel = true,
  orbitHintPosition = 'bottom',
  hideOrbitHint = false,
  showLiveMoveBadge = false,
}: CubeStageProps) {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);

  const liveBadgeRef = useRef<HTMLDivElement | null>(null);
  const liveTokenRef = useRef<HTMLSpanElement | null>(null);
  const liveHideTimerRef = useRef<number | null>(null);
  const onAnimProgressRef = useRef(onAnimProgress);
  const onPlayingChangeRef = useRef(onPlayingChange);
  const showLiveMoveBadgeRef = useRef(showLiveMoveBadge);
  onAnimProgressRef.current = onAnimProgress;
  onPlayingChangeRef.current = onPlayingChange;
  showLiveMoveBadgeRef.current = showLiveMoveBadge;

  const hideLiveBadge = useCallback(() => {
    if (liveHideTimerRef.current !== null) {
      window.clearTimeout(liveHideTimerRef.current);
      liveHideTimerRef.current = null;
    }
    const badge = liveBadgeRef.current;
    if (badge) {
      badge.classList.remove('is-visible');
      badge.style.setProperty('--turn-progress', '0');
    }
  }, []);

  useEffect(() => {
    hideLiveBadge();
  }, [sequence.id, showLiveMoveBadge, hideLiveBadge]);

  useEffect(() => hideLiveBadge, [hideLiveBadge]);

  const handleStageAnimProgress = useCallback(
    (token: string, progress: number) => {
      if (showLiveMoveBadgeRef.current) {
        const badge = liveBadgeRef.current;
        const tokEl = liveTokenRef.current;
        if (badge && tokEl) {
          if (liveHideTimerRef.current !== null) {
            window.clearTimeout(liveHideTimerRef.current);
            liveHideTimerRef.current = null;
          }
          const clamped = Math.max(0, Math.min(1, progress));
          badge.setAttribute('data-face', getMoveFaceGroup(token));
          badge.style.setProperty('--turn-progress', String(clamped));
          if (tokEl.textContent !== token) tokEl.textContent = token;
          badge.classList.add('is-visible');
          if (clamped >= 1) {
            liveHideTimerRef.current = window.setTimeout(() => {
              liveHideTimerRef.current = null;
              liveBadgeRef.current?.classList.remove('is-visible');
            }, 90);
          }
        }
      }
      onAnimProgressRef.current?.(token, progress);
    },
    [],
  );

  const handleStagePlayingChange = useCallback(
    (playing: boolean) => {
      if (!playing) {
        hideLiveBadge();
      }
      onPlayingChangeRef.current?.(playing);
    },
    [hideLiveBadge],
  );

  const {
    containerRef,
    glError,
    isReady,
    isDragging,
    wideMoves,
    setWideMoves,
    manualMoves,
    setCameraPreset,
    undoLastManualMove,
    resetStageToCurrentStep,
    retryWebGl,
    onPointerDown,
    onPointerMove,
    onPointerEnd,
  } = useCubeStage({
    activeSlot,
    crossColor,
    maskingMode,
    focusSlots,
    sequence,
    onIndexChange,
    onPlayingChange: handleStagePlayingChange,
    stepRequest,
    jumpRequest,
    togglePlayRequest,
    stopRequest,
    speed,
    speedUnit,
    enableKeyboardMoves,
    disableSpacePlay,
    resetCameraSignal,
    cameraPresetRequest,
    loop,
    continuous,
    onMoveStartSync,
    onLoopCycle,
    onGlUnavailable,
    onAnimProgress: handleStageAnimProgress,
    onUserOrbit,
    onKeyboardStep,
    onKeyboardTogglePlay,
    learnStatus,
  });

  return (
    <div className="space-y-2" data-case-slots={belowStage ? true : undefined}>
      <div
        data-learn-status={learnStatus}
        className={`t-stage relative w-full ${heightClass} overflow-hidden select-none touch-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        aria-label="Interactive 3D Rubik's Cube. Drag to rotate or use keyboard move keys."
      >
        {behindOverlay}
        <div ref={containerRef} className="relative z-[1] w-full h-full" />

        {showLiveMoveBadge && !onSelectSlot && (
          <div ref={liveBadgeRef} className="cs-live-move" aria-hidden="true">
            <div className="cs-live-move-row">
              <span className="cs-live-move-dot" />
              <span ref={liveTokenRef} />
            </div>
            <div className="cs-live-move-track">
              <div className="cs-live-move-fill" />
            </div>
          </div>
        )}

        <CubeStageErrorFallback
          glError={glError}
          isReady={isReady}
          sequence={sequence}
          activeSlot={activeSlot}
          crossColor={crossColor}
          maskingMode={maskingMode}
          focusSlots={focusSlots}
          onRetry={retryWebGl}
        />

        {overlay}

        {onSelectSlot ? (
          <>
            <div className="cs-left-slots pointer-events-none absolute inset-y-1.5 left-1.5 sm:inset-y-2 sm:left-2 z-10 flex flex-col justify-between items-center">
              {(['Back Left', 'Front Left'] as const).map(slot => {
                const selected = activeSlot === slot;
                const badge = slotBadges?.[slot];
                const orderClass = slot === 'Back Left' ? 'order-1' : 'order-3';
                return (
                  <button
                    key={slot}
                    type="button"
                    onPointerDown={ev => ev.stopPropagation()}
                    onClick={() => onSelectSlot(slot)}
                    aria-pressed={selected}
                    aria-label={`Select ${slot} slot${badge?.label ? ` (${badge.label})` : ''}`}
                    className={`cs-slot-hit pointer-events-auto justify-center ${orderClass}`}
                  >
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] sm:px-2.5 sm:py-1 sm:text-[11px] whitespace-nowrap transition-all select-none ${
                        selected ? 't-btn-accent-soft font-semibold shadow-sm' : 't-well-btn font-medium'
                      }`}
                      style={{
                        borderRadius: 'var(--t-radius-btn)',
                        border: selected
                          ? '1px solid color-mix(in srgb, var(--t-accent) 55%, transparent)'
                          : '1px solid var(--t-border-subtle)',
                        backdropFilter: 'blur(var(--t-glass-blur))',
                        WebkitBackdropFilter: 'blur(var(--t-glass-blur))',
                      }}
                    >
                      <span>{slot}</span>
                      {badge?.mastered ? (
                        <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      ) : badge?.label ? (
                        <span className="font-mono text-[9.5px] opacity-80 tabular-nums">{badge.label}</span>
                      ) : null}
                    </span>
                  </button>
                );
              })}

              {showLiveMoveBadge && (
                <div
                  ref={liveBadgeRef}
                  className="cs-live-move is-middle-left order-2"
                  aria-hidden="true"
                >
                  <div className="cs-live-move-row">
                    <span className="cs-live-move-dot" />
                    <span ref={liveTokenRef} />
                  </div>
                  <div className="cs-live-move-track">
                    <div className="cs-live-move-fill" />
                  </div>
                </div>
              )}
            </div>

            {SLOT_BUTTON_POSITIONS.filter(
              pos => pos.slot === 'Back Right' || pos.slot === 'Front Right',
            ).map(({slot, positionClass, alignClass}) => {
              const selected = activeSlot === slot;
              const badge = slotBadges?.[slot];
              return (
                <button
                  key={slot}
                  type="button"
                  onPointerDown={ev => ev.stopPropagation()}
                  onClick={() => onSelectSlot(slot)}
                  aria-pressed={selected}
                  aria-label={`Select ${slot} slot${badge?.label ? ` (${badge.label})` : ''}`}
                  className={`cs-slot-hit absolute ${positionClass} z-10 ${alignClass}`}
                >
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] sm:px-2.5 sm:py-1 sm:text-[11px] whitespace-nowrap transition-all select-none ${
                      selected ? 't-btn-accent-soft font-semibold shadow-sm' : 't-well-btn font-medium'
                    }`}
                    style={{
                      borderRadius: 'var(--t-radius-btn)',
                      border: selected
                        ? '1px solid color-mix(in srgb, var(--t-accent) 55%, transparent)'
                        : '1px solid var(--t-border-subtle)',
                      backdropFilter: 'blur(var(--t-glass-blur))',
                      WebkitBackdropFilter: 'blur(var(--t-glass-blur))',
                    }}
                  >
                    <span>{slot}</span>
                    {badge?.mastered ? (
                      <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    ) : badge?.label ? (
                      <span className="font-mono text-[9.5px] opacity-80 tabular-nums">{badge.label}</span>
                    ) : null}
                  </span>
                </button>
              );
            })}
            <div
              className="hidden sm:block pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 text-[11px] opacity-75"
              style={{color: 'var(--t-stage-muted)'}}
            >
              Drag to orbit
            </div>
          </>
        ) : orbitHintPosition === 'top-left' ? (
          <>
            <div
              className="pointer-events-none absolute top-2 left-3 z-[2] text-[11px]"
              style={{color: 'var(--t-stage-muted)'}}
            >
              Drag to orbit
            </div>
            {showActiveSlotLabel && (
              <div
                className="pointer-events-none absolute bottom-2.5 right-3.5 z-[2] text-[11px] font-medium"
                style={{color: 'var(--t-stage-text)'}}
              >
                {activeSlot}
              </div>
            )}
          </>
        ) : hideOrbitHint ? null : (
          <div
            className={`pointer-events-none absolute bottom-2.5 inset-x-3.5 flex items-center text-[11px] ${
              showActiveSlotLabel ? 'justify-between' : 'justify-center'
            }`}
            style={{color: 'var(--t-stage-muted)'}}
          >
            <span>Drag to orbit</span>
            {showActiveSlotLabel && (
              <span className="font-medium" style={{color: 'var(--t-stage-text)'}}>
                {activeSlot}
              </span>
            )}
          </div>
        )}
      </div>

      {manualMoves.length > 0 && (
        <div className="t-well flex items-center justify-between gap-2 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium t-muted shrink-0">Moves</span>
            <span className="font-mono t-text truncate">{manualMoves.join(' ')}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={undoLastManualMove}
              className="t-btn-secondary inline-flex items-center gap-1 px-3 min-h-[44px] text-xs font-medium cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              onClick={resetStageToCurrentStep}
              className="t-btn-secondary px-3 min-h-[44px] text-xs font-medium cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {belowStage}

      {!hideControlsBar && (
        <CubeStageControls
          playback={playback}
          hideToolbarOnMobile={hideToolbarOnMobile}
          toolsOpen={toolsOpen}
          onToggleTools={() => setToolsOpen(v => !v)}
          keysOpen={keysOpen}
          onToggleKeys={() => setKeysOpen(v => !v)}
          onCloseKeys={() => setKeysOpen(false)}
          showMaskControls={showMaskControls}
          maskingMode={maskingMode}
          onChangeMasking={onChangeMasking}
          crossColor={crossColor}
          onChangeCrossColor={onChangeCrossColor}
          enableKeyboardMoves={enableKeyboardMoves}
          wideMoves={wideMoves}
          onToggleWideMoves={() => setWideMoves(v => !v)}
          onSelectCameraPreset={setCameraPreset}
          learnStatus={learnStatus}
          onChangeStatus={onChangeStatus}
          activeSlot={activeSlot}
          activeSlotLearned={activeSlotLearned}
          learnedSlotsCount={learnedSlotsCount}
          onToggleSlotLearned={onToggleSlotLearned}
          onDrill={onDrill}
        />
      )}
    </div>
  );
}
