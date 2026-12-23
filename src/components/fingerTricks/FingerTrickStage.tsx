import {type ReactNode, useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Pause,
  Play,
  Repeat,
  Rewind,
  RotateCcw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {GRIP_BY_ID} from '../../data/fingerTricks';
import {
  formatProvenanceLabel,
  getSourcesByIds,
  isRegripStep,
} from '../../domain/fingerTricks';
import {
  STUDIO_3D_MAX_SPEED,
  STUDIO_3D_MIN_SPEED,
  STUDIO_3D_SPEED_PRESETS,
  type Studio3DCameraMode,
  type StudioTimelinePhase,
  compileFingerTrickTimeline,
  describeContactPoint,
  formatPhaseLabel,
  formatTimelineClock,
  getSegmentStartMsForStep,
} from '../../domain/fingerTrickTimeline';
import {
  formatMirroredFingerLabel,
  mirrorHandInstructionText,
  mirrorStepPresentationForHand,
} from '../../domain/handDepthAndHandedness';
import {
  SLOW_MO_SPEED_MULTIPLIER,
  estimateSequenceExecutionMs,
  formatExecutionTimeSeconds,
} from '../../domain/motionProfiles';
import type {CrossColor, CubeSequence, MaskingMode, SlotName} from '../../types';
import type {
  GripId,
  HandDominance,
  ResolvedExecutionSequence,
} from '../../types/fingerTricks';
import {CubeStageErrorFallback} from '../CubeStageErrorFallback';
import type {ArmRigViewMode} from '../three/armRigVerbatim';
import {
  type Studio3DController,
  mountStudio3DRuntime,
  resolveCssAccentHex,
} from '../three/studio3DRuntime';

const CAMERA_MODE_OPTIONS: Array<{id: Studio3DCameraMode; label: string; title: string}> = [
  {id: 'tutor', label: 'Tutor', title: 'Front-top teaching view'},
  {id: 'pov', label: 'POV', title: 'Over-the-shoulder solver perspective'},
  {id: 'inspect', label: 'Inspect', title: 'Bottom-back view for D and M slices'},
  {id: 'free', label: 'Free', title: 'Free orbit view — drag to rotate'},
];

const HAND_VIEW_MODE_OPTIONS: Array<{id: ArmRigViewMode; label: string; title: string}> = [
  {id: 'skin', label: 'Skin', title: 'Seamless SDF skin with fingernails'},
  {id: 'xray', label: 'X-ray', title: 'Translucent skin with bone hierarchy overlay'},
  {id: 'weights', label: 'Weights', title: 'Vertex-colored bone skinning weights'},
];

export interface FingerTrickStageProps {
  sequence: ResolvedExecutionSequence;
  /** Optional setup string to place the cube in a case's starting state verbatim */
  setupBase?: string;
  slot?: SlotName;
  crossColor: CrossColor;
  maskingMode?: MaskingMode;
  heightClass?: string;
  /** Static grip preview mode used by the Grip Library tab */
  previewGripId?: GripId | null;
  difficultTransitions?: string[];
  onToggleDifficultTransition?: (transitionKey: string) => void;
  showReferences?: boolean;
  sequenceKey?: string | number;
  /** Retained for API compatibility with existing callers; 3D Studio always uses unified timeline sync */
  enhancedRealism?: boolean;
  /** Dominant-hand preference mirroring 3D hands & labels without altering cube notation */
  dominantHand?: HandDominance;
  /** Optional observer receiving clamped 0..1 progress along the active sequence */
  onTurnProgress?: (progress: number) => void;
  /** Pin the 3D stage + transport at the top on mobile while options & details scroll below */
  splitForMobile?: boolean;
  /** Optional header rendered at top of stage card (e.g., active grip/trigger/drill title) */
  stageHeader?: ReactNode;
  /** Options/list column shown below pinned stage on mobile and in left column on desktop */
  mobileOptionsPane?: ReactNode;
  /** Optional content rendered at bottom of stage details (e.g., prefs, drill checklist, refs) */
  afterStagePane?: ReactNode;
}

export function FingerTrickStage({
  sequence,
  setupBase = '',
  slot = 'Front Right',
  crossColor,
  maskingMode = 'full',
  heightClass = 'h-[216px] sm:h-[310px] lg:h-[380px]',
  previewGripId = null,
  difficultTransitions = [],
  onToggleDifficultTransition,
  showReferences = true,
  sequenceKey,
  dominantHand = 'right',
  onTurnProgress,
  splitForMobile = false,
  stageHeader,
  mobileOptionsPane,
  afterStagePane,
}: FingerTrickStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Studio3DController | null>(null);
  const onTurnProgressRef = useRef(onTurnProgress);
  onTurnProgressRef.current = onTurnProgress;

  const [stepIndex, setStepIndex] = useState(0);
  const [timelineMs, setTimelineMs] = useState(0);
  const [phase, setPhase] = useState<StudioTimelinePhase>('idle');
  const [playing, setPlaying] = useState(false);
  const [playDirection, setPlayDirection] = useState<1 | -1>(1);
  const [loop, setLoop] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [handsVisible, setHandsVisible] = useState(true);
  const [handOpacity, setHandOpacity] = useState(1);
  const [handViewMode, setHandViewMode] = useState<ArmRigViewMode>('skin');
  const [cameraMode, setCameraMode] = useState<Studio3DCameraMode>('tutor');
  const [controlsOpen, setControlsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [glError, setGlError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const timeline = useMemo(
    () => compileFingerTrickTimeline(sequence, setupBase),
    [sequence, setupBase],
  );

  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;

  const seqIdentityKey = useMemo(
    () => `${sequenceKey ?? ''}|${sequence.normalizedAlg}|${sequence.variant}|${setupBase}`,
    [sequenceKey, sequence.normalizedAlg, sequence.variant, setupBase],
  );

  const prevSeqKeyRef = useRef(seqIdentityKey);

  // Mount unified 3D Studio WebGL scene (cube + articulated 3D hands + studio PBR rig)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    setGlError(null);
    setIsReady(false);

    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const ctrl = mountStudio3DRuntime({
      container,
      initialTimeline: timelineRef.current,
      initialSlot: slot,
      initialCrossColor: crossColor,
      initialMaskingMode: maskingMode,
      initialDominantHand: dominantHand,
      initialHandsVisible: handsVisible,
      initialHandOpacity: handOpacity,
      initialHandViewMode: handViewMode,
      initialAccentHex: resolveCssAccentHex('#38bdf8'),
      initialPreviewGripId: previewGripId,
      initialCameraMode: cameraMode,
      reducedMotion,
      onSnapshot: snap => {
        setTimelineMs(snap.tMs);
        setStepIndex(snap.stepIndex);
        setPhase(snap.phase);
        const total = timelineRef.current.totalMs;
        if (total > 0) {
          onTurnProgressRef.current?.(Math.min(1, Math.max(0, snap.tMs / total)));
        }
      },
      onPlayingChange: next => setPlaying(next),
      onDirectionChange: nextDir => setPlayDirection(nextDir),
      onCameraModeChange: nextMode => setCameraMode(nextMode),
      onFirstRender: () => setIsReady(true),
      onContextLostError: msg => setGlError(msg),
      onContextRestoredOk: () => {
        setGlError(null);
        setIsReady(true);
      },
      onInitError: msg => setGlError(msg),
    });

    if (ctrl) {
      ctrl.setSpeed(speed);
      ctrl.setLoop(loop);
      ctrl.setDirection(playDirection);
      controllerRef.current = ctrl;
    }

    return () => {
      ctrl?.dispose();
      controllerRef.current = null;
    };
    // Mount only once per WebGL retry — all reactive updates go imperatively via controllerRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryCount]);

  // Synchronize compiled timeline whenever sequence changes
  useEffect(() => {
    const isNewSequence = prevSeqKeyRef.current !== seqIdentityKey;
    prevSeqKeyRef.current = seqIdentityKey;
    controllerRef.current?.setTimeline(timeline, isNewSequence);
    if (isNewSequence) {
      setTimelineMs(0);
      setStepIndex(0);
      setPhase('idle');
      setPlaying(false);
    }
  }, [timeline, seqIdentityKey]);

  // Imperative sync for appearance, hands, opacity, speed, loop, dominant hand, preview grip
  useEffect(() => {
    controllerRef.current?.setSpeed(Math.min(STUDIO_3D_MAX_SPEED, Math.max(STUDIO_3D_MIN_SPEED, speed)));
  }, [speed]);

  useEffect(() => {
    controllerRef.current?.setLoop(loop);
  }, [loop]);

  useEffect(() => {
    controllerRef.current?.setDirection(playDirection);
  }, [playDirection]);

  useEffect(() => {
    controllerRef.current?.setHandsVisible(handsVisible);
  }, [handsVisible]);

  useEffect(() => {
    controllerRef.current?.setHandOpacity(handOpacity);
  }, [handOpacity]);

  useEffect(() => {
    controllerRef.current?.setHandViewMode(handViewMode);
  }, [handViewMode]);

  useEffect(() => {
    controllerRef.current?.setDominantHand(dominantHand);
  }, [dominantHand]);

  useEffect(() => {
    controllerRef.current?.setPreviewGripId(previewGripId);
  }, [previewGripId]);

  useEffect(() => {
    controllerRef.current?.syncAppearance(slot, crossColor, maskingMode, resolveCssAccentHex('#38bdf8'));
  }, [slot, crossColor, maskingMode]);

  const fallbackSequence: CubeSequence = useMemo(
    () => ({
      id: 1,
      base: setupBase,
      moves: sequence.steps.filter(s => !isRegripStep(s)).map(s => s.move),
      autoPlay: false,
    }),
    [setupBase, sequence.steps],
  );

  const clampedIdx = Math.max(
    0,
    Math.min(
      Math.max(0, sequence.steps.length - 1),
      stepIndex >= sequence.steps.length ? sequence.steps.length - 1 : stepIndex,
    ),
  );
  const activeStep = sequence.steps[clampedIdx] ?? null;
  const displayActiveStep = useMemo(
    () => (activeStep ? mirrorStepPresentationForHand(activeStep, dominantHand) : null),
    [activeStep, dominantHand],
  );
  const activeIsRegrip = isRegripStep(activeStep);
  const prevStep = clampedIdx > 0 ? sequence.steps[clampedIdx - 1] : null;
  const transitionKey =
    prevStep && activeStep && !isRegripStep(prevStep) && !activeIsRegrip
      ? `${prevStep.move}→${activeStep.move}`
      : null;
  const isTransitionFlagged = transitionKey ? difficultTransitions.includes(transitionKey) : false;

  const sources = useMemo(
    () => getSourcesByIds(activeStep ? [...activeStep.technique.sourceIds, ...sequence.sourceIds] : sequence.sourceIds),
    [activeStep, sequence.sourceIds],
  );

  const executionEstimate = useMemo(
    () => estimateSequenceExecutionMs(sequence),
    [sequence],
  );

  const handleSelectCamera = (mode: Studio3DCameraMode) => {
    setCameraMode(mode);
    controllerRef.current?.setCameraMode(mode);
  };

  const handleTogglePlay = () => {
    const ctrl = controllerRef.current;
    if (!ctrl || timeline.totalMs <= 0) return;
    ctrl.setPlaying(!playing);
  };

  const handleToggleReverse = () => {
    const nextDir: 1 | -1 = playDirection === -1 ? 1 : -1;
    setPlayDirection(nextDir);
    controllerRef.current?.setDirection(nextDir);
  };

  const handleRestart = () => {
    controllerRef.current?.seekToMs(playDirection === -1 ? timeline.totalMs : 0, true);
  };

  const handleStep = (dir: -1 | 1) => {
    const ctrl = controllerRef.current;
    if (!ctrl || sequence.steps.length === 0) return;
    if (dir < 0) {
      const targetStep = Math.max(0, clampedIdx - 1);
      ctrl.seekToMs(getSegmentStartMsForStep(timeline, targetStep), true);
    } else if (clampedIdx >= sequence.steps.length - 1) {
      ctrl.seekToMs(timeline.totalMs, true);
    } else {
      const targetStep = Math.min(sequence.steps.length - 1, clampedIdx + 1);
      ctrl.seekToMs(getSegmentStartMsForStep(timeline, targetStep), true);
    }
  };

  const handleJump = (idx: number) => {
    const clampedTarget = Math.max(0, Math.min(sequence.steps.length - 1, idx));
    controllerRef.current?.seekToMs(getSegmentStartMsForStep(timeline, clampedTarget), true);
  };

  const handleSkipRegrip = () => {
    if (!activeIsRegrip) return;
    const nextIdx = Math.min(sequence.steps.length - 1, clampedIdx + 1);
    controllerRef.current?.seekToMs(getSegmentStartMsForStep(timeline, nextIdx), true);
  };

  const handleScrub = (nextMs: number) => {
    controllerRef.current?.seekToMs(nextMs, true);
  };

  const handleSlowMo = () => {
    setSpeed(prev => (Math.abs(prev - SLOW_MO_SPEED_MULTIPLIER) < 0.01 ? 1 : SLOW_MO_SPEED_MULTIPLIER));
  };

  const isSlowMo = Math.abs(speed - SLOW_MO_SPEED_MULTIPLIER) < 0.01;
  const gripBefore = activeStep ? GRIP_BY_ID[activeStep.gripBefore] : null;
  const gripAfter = activeStep ? GRIP_BY_ID[activeStep.gripAfter] : null;
  const activeSegment = useMemo(
    () => timeline.segments.find(seg => seg.stepIndex === clampedIdx) ?? null,
    [timeline.segments, clampedIdx],
  );
  const contactReadout = useMemo(() => {
    if (!activeStep || activeIsRegrip || !activeSegment) return '';
    return describeContactPoint(
      activeStep.move,
      activeStep.hand,
      activeStep.finger,
      activeSegment.contactPoint3D,
      dominantHand,
    );
  }, [activeStep, activeIsRegrip, activeSegment, dominantHand]);

  const activeHandViewLabel =
    HAND_VIEW_MODE_OPTIONS.find(o => o.id === handViewMode)?.label ?? 'Skin';
  const activeCameraLabel =
    CAMERA_MODE_OPTIONS.find(o => o.id === cameraMode)?.label ?? 'Tutor';
  const controlsSummary = [
    cameraMode !== 'tutor' ? activeCameraLabel : null,
    handViewMode !== 'skin' ? activeHandViewLabel : null,
    handOpacity < 0.99 ? `${Math.round(handOpacity * 100)}%` : null,
    `${speed}×`,
  ]
    .filter(Boolean)
    .join(' · ');

  const readoutNode = !previewGripId && activeStep ? (
    <div className="t-well flex items-center justify-between gap-2 px-2.5 py-1.5 sm:px-3.5 sm:py-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="font-mono text-2xl sm:text-3xl font-bold tracking-tight t-text tabular-nums leading-none shrink-0">
              {activeIsRegrip ? 'Regrip' : activeStep.move}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-sm font-semibold t-text truncate">
                {activeIsRegrip && activeStep.regrip ? (
                  <>
                    {gripBefore?.shortName ?? activeStep.regrip.fromGripId}
                    {' → '}
                    {gripAfter?.shortName ?? activeStep.regrip.toGripId}
                    <span className="t-muted font-normal hidden sm:inline">
                      {' · '}
                      {activeStep.regripKind === 'necessary' ? 'Necessary regrip' : 'Avoidable regrip'}
                    </span>
                  </>
                ) : (
                  <>
                    {formatMirroredFingerLabel(activeStep.hand, activeStep.finger, activeStep.technique.secondaryFinger, dominantHand)}
                    <span className="t-muted font-normal hidden sm:inline"> · {displayActiveStep?.technique.name ?? activeStep.technique.name}</span>
                  </>
                )}
              </div>
              <div className="text-[11px] sm:text-xs t-muted truncate">
                Step {clampedIdx + 1}/{sequence.steps.length}
                {' · '}
                {formatPhaseLabel(phase)}
                {' · '}
                {gripBefore?.shortName ?? 'Home'}
                {gripAfter && gripAfter.id !== gripBefore?.id ? ` → ${gripAfter.shortName}` : ' grip'}
                <span className="hidden sm:inline">
                  {' · '}
                  {formatProvenanceLabel(sequence.provenance)}
                </span>
              </div>
              {contactReadout && (
                <div className="text-[11px] sm:text-xs t-muted mt-0.5 truncate" data-ft-contact-label="true">
                  <span className="font-medium t-text">Contact point:</span> {contactReadout}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeIsRegrip && (
              <button
                type="button"
                onClick={handleSkipRegrip}
                className="t-btn-secondary px-2.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                Skip
              </button>
            )}
            <button
              type="button"
              onClick={() => setHandsVisible(v => !v)}
              aria-pressed={handsVisible}
              aria-label={handsVisible ? 'Hide 3D hands' : 'Show 3D hands'}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[44px] min-w-[44px] sm:min-h-[38px] text-xs font-medium whitespace-nowrap cursor-pointer ${
                handsVisible ? 't-btn-accent-soft' : 't-btn-secondary'
              }`}
            >
              {handsVisible ? <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" /> : <EyeOff className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />}
              <span className="hidden sm:inline">3D Hands</span>
            </button>
          </div>
        </div>
  ) : null;

  const viewportNode = (
    <div
      className={`t-stage relative w-full ${heightClass} overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing`}
      aria-label="Interactive 3D Rubik's Cube and articulated 3D hands. Drag to orbit, scroll or pinch to zoom."
    >
      <div ref={containerRef} className="w-full h-full" />

      <CubeStageErrorFallback
        glError={glError}
        isReady={isReady}
        sequence={fallbackSequence}
        activeSlot={slot}
        crossColor={crossColor}
        maskingMode={maskingMode}
        onRetry={() => setRetryCount(c => c + 1)}
      />

      {/* Subtle bottom-edge cue (plain unboxed text, zero obstruction) */}
      <div
        className="pointer-events-none absolute bottom-1.5 inset-x-2.5 flex items-center justify-between text-[10px] sm:text-[11px]"
        style={{color: 'var(--t-stage-muted)'}}
      >
        <span>Drag to orbit · Scroll or pinch to zoom</span>
      </div>
    </div>
  );

  const scrubberNode = !previewGripId && timeline.totalMs > 0 ? (
    <div className="t-well px-3 py-2 sm:px-3.5 sm:py-2.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] t-muted">
            <span className="font-mono tabular-nums t-text">
              {formatTimelineClock(timelineMs)} / {formatTimelineClock(timeline.totalMs)}
            </span>
            <span className="truncate ml-2">
              {formatPhaseLabel(phase)}
              {timeline.regripCount > 0 && ` · ${timeline.regripCount} regrip${timeline.regripCount === 1 ? '' : 's'}`}
            </span>
          </div>

          <div className="relative h-8 sm:h-6 flex items-center">
            {/* Proportional segment backdrop bar */}
            <div
              className="absolute inset-x-0 h-2 rounded-full overflow-hidden flex pointer-events-none"
              style={{background: 'var(--t-border-subtle)'}}
              aria-hidden="true"
            >
              {timeline.segments.map(seg => {
                const widthPct = (seg.durationMs / Math.max(1, timeline.totalMs)) * 100;
                const isRegripSeg = seg.kind === 'regrip';
                const isActiveSeg = seg.stepIndex === clampedIdx;
                return (
                  <div
                    key={`bar-${seg.index}`}
                    style={{
                      width: `${widthPct}%`,
                      borderRight: '1px solid var(--t-surface-solid, #111827)',
                      background: isRegripSeg
                        ? seg.step.regripKind === 'necessary'
                          ? 'rgba(245, 158, 11, 0.72)'
                          : 'rgba(239, 68, 68, 0.65)'
                        : isActiveSeg
                          ? 'var(--t-accent)'
                          : 'transparent',
                      opacity: isRegripSeg ? 0.9 : isActiveSeg ? 0.45 : 1,
                    }}
                  />
                );
              })}
            </div>

            <input
              type="range"
              min={0}
              max={timeline.totalMs}
              step={10}
              value={Math.round(timelineMs)}
              aria-label="Animation timeline scrubber"
              onChange={ev => handleScrub(Number(ev.target.value))}
              className="relative z-10 w-full h-8 sm:h-6 appearance-none bg-transparent cursor-pointer"
            />
          </div>
        </div>
  ) : null;

  const transportNode = !previewGripId && sequence.steps.length > 0 ? (
    <div
      className="flex flex-nowrap items-center justify-between sm:justify-center gap-1.5 sm:gap-2"
      role="group"
      aria-label="Playback controls"
    >
          <button
            type="button"
            onClick={handleRestart}
            aria-label="Replay sequence"
            title="Replay"
            className="t-btn-secondary inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => handleStep(-1)}
            disabled={timelineMs <= 0 && stepIndex <= 0}
            aria-label="Previous move"
            className="t-btn-secondary inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={playing ? 'Pause' : playDirection === -1 ? 'Play in reverse' : 'Play'}
            className="t-btn-primary inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none px-3 sm:px-5 min-h-[44px] text-sm font-semibold whitespace-nowrap cursor-pointer"
          >
            {playing ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
            {playing ? 'Pause' : playDirection === -1 ? 'Rev' : 'Play'}
          </button>
          <button
            type="button"
            onClick={handleToggleReverse}
            aria-pressed={playDirection === -1}
            aria-label="Toggle reverse playback"
            title={playDirection === -1 ? 'Reverse playback active' : 'Switch to reverse playback'}
            className={`inline-flex items-center justify-center gap-1 min-w-[44px] sm:px-3 min-h-[44px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              playDirection === -1 ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
            }`}
          >
            <Rewind className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Reverse</span>
          </button>
          <button
            type="button"
            onClick={() => handleStep(1)}
            disabled={timelineMs >= timeline.totalMs}
            aria-label="Next move"
            className="t-btn-secondary inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 cursor-pointer disabled:opacity-40"
          >
            <ChevronRight className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setLoop(v => !v)}
            aria-pressed={loop}
            aria-label="Loop playback"
            className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 cursor-pointer ${
              loop ? 't-btn-accent-soft' : 't-btn-secondary'
            }`}
          >
            <Repeat className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
  ) : null;

  const controlsNode = (
    <>
      {/* Mobile collapsible Controls toggle (keeps extra rows out of the way until tapped) */}
      <button
        type="button"
        onClick={() => setControlsOpen(v => !v)}
        aria-expanded={controlsOpen}
        aria-controls="ft-stage-controls-panel"
        className={`md:hidden w-full flex items-center justify-between gap-2 px-3.5 min-h-[44px] text-xs font-medium cursor-pointer ${
          controlsOpen ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
        }`}
      >
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Controls</span>
        </span>
        <span className="inline-flex items-center gap-1.5 t-muted font-mono tabular-nums whitespace-nowrap">
          <span>{controlsSummary}</span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-150 ${controlsOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>

      {/* Camera, zoom, rig view mode, opacity & speed controls (collapsible on mobile, always open on md+) */}
      <div
        id="ft-stage-controls-panel"
        className={`${controlsOpen ? 'flex t-well p-3' : 'hidden'} md:flex md:bg-transparent md:p-0 flex-col md:flex-row md:flex-wrap items-stretch md:items-center justify-between gap-3 md:gap-2`}
      >
        <div className="space-y-1.5 md:space-y-0">
          <div className="text-[11px] font-medium t-muted md:hidden">Camera</div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Camera mode">
            {CAMERA_MODE_OPTIONS.map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectCamera(opt.id)}
                aria-pressed={cameraMode === opt.id}
                title={opt.title}
                className={`px-3 min-h-[44px] md:min-h-[38px] text-xs font-medium whitespace-nowrap cursor-pointer ${
                  cameraMode === opt.id ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => controllerRef.current?.adjustZoom(-1.2)}
              aria-label="Zoom in"
              className="t-btn-secondary inline-flex items-center justify-center min-w-[44px] min-h-[44px] md:min-w-[38px] md:min-h-[38px] cursor-pointer"
            >
              <ZoomIn className="w-4 h-4 md:w-3.5 md:h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => controllerRef.current?.adjustZoom(1.2)}
              aria-label="Zoom out"
              className="t-btn-secondary inline-flex items-center justify-center min-w-[44px] min-h-[44px] md:min-w-[38px] md:min-h-[38px] cursor-pointer"
            >
              <ZoomOut className="w-4 h-4 md:w-3.5 md:h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => controllerRef.current?.resetCamera()}
              aria-label="Reset camera view"
              title="Reset camera"
              className="t-btn-secondary inline-flex items-center justify-center min-w-[44px] min-h-[44px] md:min-w-[38px] md:min-h-[38px] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 md:w-3.5 md:h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:flex-wrap items-stretch md:items-center gap-3 md:gap-2">
          {/* Verbatim Arm-rig view mode toggle (Skin / X-ray / Weights) */}
          <div className="space-y-1.5 md:space-y-0">
            <div className="text-[11px] font-medium t-muted md:hidden">Hand view</div>
            <div className="grid grid-cols-3 md:flex items-center gap-1.5 md:gap-1" role="group" aria-label="Hand rig view mode">
              {HAND_VIEW_MODE_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setHandViewMode(opt.id)}
                  aria-pressed={handViewMode === opt.id}
                  title={opt.title}
                  className={`px-2.5 min-h-[44px] md:min-h-[38px] text-xs font-medium whitespace-nowrap cursor-pointer ${
                    handViewMode === opt.id ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Hand opacity slider for inspecting D / B / M slices through fingers */}
          <label className="flex items-center justify-between md:justify-start gap-2.5 text-xs t-muted whitespace-nowrap">
            <span>Opacity</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={handOpacity}
              aria-label="3D hand opacity"
              onChange={ev => setHandOpacity(Number(ev.target.value))}
              className="t-glass-slider flex-1 md:flex-none md:w-24 cursor-pointer"
            />
            <span className="font-mono tabular-nums w-9 text-right t-text">
              {Math.round(handOpacity * 100)}%
            </span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSlowMo}
              aria-pressed={isSlowMo}
              className={`inline-flex items-center justify-center gap-1.5 flex-1 md:flex-none px-3 min-h-[44px] md:min-h-[38px] text-xs font-medium whitespace-nowrap cursor-pointer ${
                isSlowMo ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
              }`}
            >
              <Gauge className="w-4 h-4 md:w-3.5 md:h-3.5" aria-hidden="true" />
              Slow-mo
            </button>
            <select
              aria-label="Playback speed"
              value={String(speed)}
              onChange={ev => setSpeed(Number(ev.target.value))}
              className="t-select w-24 shrink-0 md:w-auto min-h-[44px] md:min-h-[38px] px-3 md:px-2 text-xs font-mono tabular-nums cursor-pointer"
            >
              {STUDIO_3D_SPEED_PRESETS.map(s => (
                <option key={s} value={String(s)}>
                  {s}×
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </>
  );

  const chipsNode = !previewGripId && sequence.steps.length > 0 ? (
    <div
      className="t-well p-2 flex flex-nowrap sm:flex-wrap gap-1.5 items-center overflow-x-auto sm:overflow-visible snap-x touch-pan-x no-scrollbar"
          role="list"
          aria-label="Algorithm moves"
        >
          {sequence.steps.map((s, idx) => {
            const isCurrent = idx === clampedIdx;
            const isDone = idx < clampedIdx || (timeline.totalMs > 0 && timelineMs >= timeline.totalMs);
            const stepIsRegrip = isRegripStep(s);
            const isRegrip = s.regripKind !== 'none' || stepIsRegrip;
            const fromShort = s.regrip ? GRIP_BY_ID[s.regrip.fromGripId]?.shortName ?? s.regrip.fromGripId : '';
            const toShort = s.regrip ? GRIP_BY_ID[s.regrip.toGripId]?.shortName ?? s.regrip.toGripId : '';
            return (
              <button
                key={`${stepIsRegrip ? 'regrip' : s.move}-${idx}`}
                type="button"
                role="listitem"
                onClick={() => handleJump(idx)}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={
                  stepIsRegrip
                    ? `Regrip from ${fromShort} to ${toShort}`
                    : `${s.move} — ${formatMirroredFingerLabel(s.hand, s.finger, undefined, dominantHand)}`
                }
                title={
                  stepIsRegrip
                    ? `Regrip: ${fromShort} → ${toShort} (${s.regrip?.durationMs ?? 250} ms)`
                    : `${s.move} — ${formatMirroredFingerLabel(s.hand, s.finger, undefined, dominantHand)}${isRegrip ? ` (${s.regripKind} regrip)` : ''}`
                }
                data-ft-chip-kind={stepIsRegrip ? 'regrip' : 'move'}
                className={`relative snap-start shrink-0 ${stepIsRegrip ? 'text-[11px] font-semibold tracking-tight' : 'font-mono text-sm'} px-2.5 min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] whitespace-nowrap cursor-pointer transition-colors ${
                  isCurrent
                    ? 't-btn-primary font-bold'
                    : isDone
                      ? 't-btn-accent-soft font-medium'
                      : 't-btn-secondary font-medium'
                }`}
              >
                {stepIsRegrip ? 'Regrip' : s.move}
                {isRegrip && (
                  <span
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full"
                    style={{
                      background: s.regripKind === 'necessary' ? '#f59e0b' : '#ef4444',
                    }}
                    aria-label={s.regripKind === 'necessary' ? 'Regrip' : 'Avoidable regrip'}
                  />
                )}
              </button>
            );
          })}
        </div>
  ) : null;

  const breakdownNode = !previewGripId && activeStep ? (
    <div className="t-well p-3.5 space-y-2.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs t-muted">
              {sequence.regripCount === 0
                ? '0 regrips'
                : `${sequence.regripCount} regrip${sequence.regripCount === 1 ? '' : 's'} (${sequence.necessaryRegrips} necessary, ${sequence.avoidableRegrips} avoidable)`}
              {' · '}
              {sequence.handAlternations} hand alternation{sequence.handAlternations === 1 ? '' : 's'}
              {executionEstimate.totalMs > 0 && (
                <>
                  {' · '}
                  <span data-ft-estimated-time="true" className="tabular-nums">
                    Estimated execution time: <span className="font-mono">{formatExecutionTimeSeconds(executionEstimate.totalMs)}</span>
                  </span>
                </>
              )}
            </div>
            {transitionKey && onToggleDifficultTransition && (
              <button
                type="button"
                onClick={() => onToggleDifficultTransition(transitionKey)}
                aria-pressed={isTransitionFlagged}
                className={`px-3 min-h-[44px] sm:min-h-[34px] text-xs font-medium whitespace-nowrap cursor-pointer ${
                  isTransitionFlagged ? 't-btn-accent-soft' : 't-btn-secondary'
                }`}
              >
                {isTransitionFlagged ? `Marked hard: ${transitionKey}` : `Mark ${transitionKey} hard`}
              </button>
            )}
          </div>

          {sequence.provenance !== 'curated' && (
            <p className="text-xs t-muted">
              Note: {sequence.provenance === 'trigger-composed'
                ? 'This sequence combines curated trigger blocks with foundational move-by-move finger-trick defaults.'
                : 'This custom sequence uses foundational move-by-move finger-trick fallback rules rather than a hand-curated algorithm.'}
            </p>
          )}

          <p className="t-text leading-relaxed">{displayActiveStep?.note ?? activeStep.note}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1 border-t" style={{borderColor: 'var(--t-border-subtle)'}}>
            <div>
              <span className="font-semibold t-text">Next move prep: </span>
              <span className="t-muted">{displayActiveStep?.nextMovePrep ?? activeStep.nextMovePrep}</span>
            </div>
            <div>
              <span className="font-semibold t-text">Grip shift: </span>
              <span className="t-muted">
                {mirrorHandInstructionText(gripBefore?.name ?? 'Home Grip', dominantHand)}
                {gripAfter && gripAfter.id !== gripBefore?.id
                  ? ` → ${mirrorHandInstructionText(gripAfter.name, dominantHand)}`
                  : ' (hold steady)'}
              </span>
            </div>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setDetailsOpen(v => !v)}
              className="inline-flex items-center min-h-[44px] sm:min-h-[28px] text-xs font-medium t-accent hover:underline cursor-pointer"
            >
              {detailsOpen ? 'Hide mistakes, tips & sources' : 'Mistakes, tips & sources'}
            </button>

            {detailsOpen && (
              <div className="mt-2.5 space-y-2.5 text-xs">
                {activeStep.technique.commonMistakes.length > 0 && (
                  <div>
                    <div className="font-semibold t-text mb-1">Common mistakes</div>
                    <ul className="list-disc pl-4 space-y-0.5 t-muted">
                      {activeStep.technique.commonMistakes.map((err, i) => (
                        <li key={i}>{mirrorHandInstructionText(err, dominantHand)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeStep.technique.practiceTips.length > 0 && (
                  <div>
                    <div className="font-semibold t-text mb-1">Practice tip</div>
                    <ul className="list-disc pl-4 space-y-0.5 t-muted">
                      {activeStep.technique.practiceTips.map((tip, i) => (
                        <li key={i}>{mirrorHandInstructionText(tip, dominantHand)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {showReferences && sources.length > 0 && (
                  <div>
                    <div className="font-semibold t-text mb-1">Verified references</div>
                    <ul className="space-y-1">
                      {sources.map(src => (
                        <li key={src.id}>
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 t-accent hover:underline"
                          >
                            {src.author} — {src.title}
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
  ) : null;

  if (splitForMobile) {
    return (
      <div
        className="ft-mobile-shell lg:grid lg:grid-cols-12 lg:gap-x-4 lg:gap-y-0 lg:items-start"
        data-ft-studio-mode="3d"
        data-ft-handedness={dominantHand}
      >
        <div className="ft-pinned-stage lg:col-start-6 lg:col-span-7 lg:row-start-1 t-card p-2.5 sm:p-3 lg:p-4 lg:pb-3 lg:rounded-b-none lg:border-b-0 space-y-2 min-w-0">
          {stageHeader}
          {readoutNode}
          {viewportNode}
          {transportNode}
        </div>

        <div className="ft-scroll-pane space-y-3 lg:contents">
          <div className="lg:col-start-1 lg:col-span-5 lg:row-start-1 lg:row-span-2 space-y-3 min-w-0">
            {mobileOptionsPane}
          </div>

          <div className="t-card p-3 lg:p-4 lg:pt-2 lg:rounded-t-none lg:border-t-0 lg:before:hidden lg:col-start-6 lg:col-span-7 lg:row-start-2 space-y-2.5 sm:space-y-3 min-w-0">
            {scrubberNode}
            {controlsNode}
            {chipsNode}
            {breakdownNode}
            {afterStagePane}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="space-y-2 sm:space-y-3"
      data-ft-studio-mode="3d"
      data-ft-handedness={dominantHand}
    >
      {stageHeader}
      {readoutNode}
      {viewportNode}
      {scrubberNode}
      {transportNode}
      {controlsNode}
      {chipsNode}
      {breakdownNode}
      {afterStagePane}
    </div>
  );
}
