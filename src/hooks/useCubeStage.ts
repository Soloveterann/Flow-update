import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {
  applyMove,
  createSolvedCube,
  getDefaultOrbit,
  invertMove,
  mapKeyToMove,
  parseMove,
  type CubeStickerMap,
  type OrbitAngles,
} from '../domain/cube';
import type {
  CrossColor,
  CubeSequence,
  LearnStatus,
  MaskingMode,
  SlotName,
  StageJumpRequest,
  StageStepRequest,
} from '../types';
import type {CubeProjectionSnapshot, MotionEasingKind} from '../types/fingerTricks';
import type {CubeModelHandle} from '../components/three/cubeModel';
import {
  computeCubeStateAt,
  mountCubeStageRuntime,
  type CubeTurnMotionFrame,
  type TurnAnimState,
} from '../components/three/cubeStageRuntime';
import type {HandRigFrameInput} from '../domain/handPoseAdapter';

export interface StepTurnConfig {
  durationMs: number;
  easing?: MotionEasingKind;
  preloadMs?: number;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export type CameraPreset = 'front' | 'right' | 'left' | 'back' | 'top' | 'reset';

export interface UseCubeStageOptions {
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
  speed: number;
  enableKeyboardMoves: boolean;
  disableSpacePlay: boolean;
  resetCameraSignal?: string | number;
  cameraPresetRequest?: {id: number; preset: CameraPreset} | null;
  loop?: boolean;
  onAnimProgress?: (token: string, progress: number) => void;
  onTurnProgress?: (progress: number) => void;
  onMotionFrame?: (frame: CubeTurnMotionFrame) => void;
  getStepTurnConfig?: (stepIndex: number, token: string) => StepTurnConfig | null;
  getPlaybackGapMs?: (speed: number) => number;
  onProjectionChange?: (snapshot: CubeProjectionSnapshot) => void;
  onUserOrbit?: () => void;
  onKeyboardStep?: (dir: -1 | 1) => void;
  onKeyboardTogglePlay?: () => void;
  handRigStateRef?: {current: HandRigFrameInput | null};
  handRigWakeRef?: {current: () => void};
  learnStatus?: LearnStatus;
}

export function useCubeStage({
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
  speed,
  enableKeyboardMoves,
  disableSpacePlay,
  resetCameraSignal,
  cameraPresetRequest,
  loop = false,
  onAnimProgress,
  onTurnProgress,
  onMotionFrame,
  getStepTurnConfig,
  getPlaybackGapMs,
  onProjectionChange,
  onUserOrbit,
  onKeyboardStep,
  onKeyboardTogglePlay,
  handRigStateRef,
  handRigWakeRef,
  learnStatus,
}: UseCubeStageOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [glError, setGlError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [wideMoves, setWideMoves] = useState(false);
  const [manualMoves, setManualMoves] = useState<string[]>([]);

  const slotRef = useRef(activeSlot);
  const crossRef = useRef(crossColor);
  const maskRef = useRef(maskingMode);
  const learnStatusRef = useRef<LearnStatus | undefined>(learnStatus);
  const focusSlotsRef = useRef(focusSlots);
  const focusSlotsKey = focusSlots ? focusSlots.join('|') : '';
  const speedRef = useRef(speed);
  const wideRef = useRef(wideMoves);
  const disableSpaceRef = useRef(disableSpacePlay);
  const onIndexChangeRef = useRef(onIndexChange);
  const onPlayingChangeRef = useRef(onPlayingChange);
  const onAnimProgressRef = useRef(onAnimProgress);
  const onTurnProgressRef = useRef(onTurnProgress);
  const onMotionFrameRef = useRef(onMotionFrame);
  const getStepTurnConfigRef = useRef(getStepTurnConfig);
  const getPlaybackGapMsRef = useRef(getPlaybackGapMs);
  const onProjectionChangeRef = useRef(onProjectionChange);
  const onUserOrbitRef = useRef(onUserOrbit);
  const loopRef = useRef(loop);
  const onKeyboardStepRef = useRef(onKeyboardStep);
  const onKeyboardTogglePlayRef = useRef(onKeyboardTogglePlay);
  const handRigWakeTargetRef = useRef(handRigWakeRef);
  const lastEmittedTurnProgressRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const prevSpeedRef = useRef(speed);

  slotRef.current = activeSlot;
  crossRef.current = crossColor;
  maskRef.current = maskingMode;
  learnStatusRef.current = learnStatus;
  focusSlotsRef.current = focusSlots;
  speedRef.current = speed;
  wideRef.current = wideMoves;
  disableSpaceRef.current = disableSpacePlay;
  onIndexChangeRef.current = onIndexChange;
  onPlayingChangeRef.current = onPlayingChange;
  onAnimProgressRef.current = onAnimProgress;
  onTurnProgressRef.current = onTurnProgress;
  onMotionFrameRef.current = onMotionFrame;
  getStepTurnConfigRef.current = getStepTurnConfig;
  getPlaybackGapMsRef.current = getPlaybackGapMs;
  onProjectionChangeRef.current = onProjectionChange;
  onUserOrbitRef.current = onUserOrbit;
  loopRef.current = loop;
  onKeyboardStepRef.current = onKeyboardStep;
  onKeyboardTogglePlayRef.current = onKeyboardTogglePlay;
  handRigWakeTargetRef.current = handRigWakeRef;

  const cubeStateRef = useRef<CubeStickerMap>(createSolvedCube());
  const seqRef = useRef<CubeSequence>(sequence);
  const indexRef = useRef(0);
  const playingRef = useRef(false);
  const playTimerRef = useRef<number | null>(null);
  const animRef = useRef<TurnAnimState | null>(null);
  const manualQueueRef = useRef<Array<{token: string; isUndo: boolean}>>([]);
  const manualListRef = useRef<string[]>([]);
  const isHandStage = Boolean(handRigStateRef);
  const handStagePovOrbit: OrbitAngles = {theta: 0.0, phi: 0.80};
  const orbitCurRef = useRef<OrbitAngles>(isHandStage ? {...handStagePovOrbit} : getDefaultOrbit(activeSlot));
  const orbitTargetRef = useRef<OrbitAngles>(isHandStage ? {...handStagePovOrbit} : getDefaultOrbit(activeSlot));
  const draggingRef = useRef(false);
  const lastPointerRef = useRef<{x: number; y: number}>({x: 0, y: 0});
  const requestRenderRef = useRef<() => void>(() => {});
  const modelRef = useRef<CubeModelHandle | null>(null);

  const syncVisuals = () => {
    const model = modelRef.current;
    if (!model) return;
    model.resetCubieTransforms();
    model.syncState(cubeStateRef.current, slotRef.current, crossRef.current, maskRef.current, focusSlotsRef.current);
    requestRenderRef.current();
  };

  const clearPlayTimer = () => {
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
  };

  const emitTurnProgress = (rawProgress: number, force = false) => {
    const clamped = Number.isFinite(rawProgress) ? Math.min(1, Math.max(0, rawProgress)) : 0;
    if (!force && clamped === 0 && lastEmittedTurnProgressRef.current === 0) return;
    lastEmittedTurnProgressRef.current = clamped;
    onTurnProgressRef.current?.(clamped);
  };

  const stopAnimations = () => {
    animRef.current = null;
    manualQueueRef.current = [];
    modelRef.current?.resetCubieTransforms();
    emitTurnProgress(0);
    onMotionFrameRef.current?.({turnProgress: 0, linearProgress: 0, stage: 'idle', stageProgress: 0});
  };

  const setIndex = (idx: number) => {
    indexRef.current = idx;
    onIndexChangeRef.current?.(idx);
  };

  const setPlaying = (val: boolean) => {
    playingRef.current = val;
    onPlayingChangeRef.current?.(val);
  };

  const clearManualMoves = () => {
    manualListRef.current = [];
    manualQueueRef.current = [];
    setManualMoves([]);
  };

  const animateTurn = (
    token: string,
    onDone: () => void,
    durationOverride?: number,
    reverse?: boolean,
    stepIdxOverride?: number,
  ) => {
    const parsed = parseMove(token);
    const model = modelRef.current;
    const effectiveToken = reverse ? invertMove(token) : token;
    emitTurnProgress(0);
    if (!parsed || !model) {
      cubeStateRef.current = applyMove(cubeStateRef.current, effectiveToken);
      syncVisuals();
      emitTurnProgress(0);
      onDone();
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      cubeStateRef.current = applyMove(cubeStateRef.current, effectiveToken);
      syncVisuals();
      emitTurnProgress(0);
      onDone();
      return;
    }
    model.resetCubieTransforms();
    model.syncState(cubeStateRef.current, slotRef.current, crossRef.current, maskRef.current, focusSlotsRef.current);
    for (const cubie of model.cubies) {
      const coord = parsed.axis === 'x' ? cubie.gx : parsed.axis === 'y' ? cubie.gy : cubie.gz;
      if (parsed.layers.includes(coord)) model.turnPivot.attach(cubie.group);
    }
    const deg = reverse ? -parsed.degrees : parsed.degrees;
    const stepConfig =
      durationOverride === undefined && stepIdxOverride !== undefined
        ? getStepTurnConfigRef.current?.(stepIdxOverride, token) ?? null
        : null;
    const durationMs =
      durationOverride ??
      stepConfig?.durationMs ??
      Math.max(110, 580 / Math.max(0.25, speedRef.current));
    animRef.current = {
      token,
      axis: parsed.axis,
      layers: parsed.layers,
      targetRad: THREE.MathUtils.degToRad(deg),
      elapsedMs: 0,
      durationMs,
      easing: stepConfig?.easing,
      preloadMs: stepConfig?.preloadMs,
      onProgress: (tok, p) => {
        if (!mountedRef.current) return;
        onAnimProgressRef.current?.(tok, p);
      },
      onTurnProgress: progress => {
        if (!mountedRef.current) return;
        emitTurnProgress(progress);
      },
      onMotionFrame: frame => {
        if (!mountedRef.current) return;
        onMotionFrameRef.current?.(frame);
      },
      onComplete: () => {
        cubeStateRef.current = applyMove(cubeStateRef.current, effectiveToken);
        syncVisuals();
        emitTurnProgress(0);
        onMotionFrameRef.current?.({turnProgress: 0, linearProgress: 0, stage: 'idle', stageProgress: 0});
        if (mountedRef.current) onDone();
      },
    };
    requestRenderRef.current();
  };

  const flushManualQueue = () => {
    if (animRef.current) return;
    const next = manualQueueRef.current.shift();
    if (!next) return;
    animateTurn(
      next.token,
      () => {
        manualListRef.current = next.isUndo
          ? manualListRef.current.slice(0, -1)
          : [...manualListRef.current, next.token];
        setManualMoves([...manualListRef.current]);
        flushManualQueue();
      },
      145,
    );
  };

  const enqueueManualMove = (token: string, isUndo = false) => {
    clearPlayTimer();
    if (playingRef.current) setPlaying(false);
    manualQueueRef.current.push({token, isUndo});
    flushManualQueue();
  };

  const undoLastManualMove = () => {
    const last = manualListRef.current[manualListRef.current.length - 1];
    if (last) enqueueManualMove(invertMove(last), true);
  };

  const resetStageToCurrentStep = () => {
    clearPlayTimer();
    stopAnimations();
    setPlaying(false);
    clearManualMoves();
    cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, indexRef.current);
    syncVisuals();
  };

  const runPlaybackLoop = () => {
    clearPlayTimer();
    if (!playingRef.current) return;
    const moves = seqRef.current.moves;
    if (indexRef.current >= moves.length) {
      setPlaying(false);
      return;
    }
    const currentIdx = indexRef.current;
    const token = moves[currentIdx];
    animateTurn(
      token,
      () => {
        const nextIdx = indexRef.current + 1;
        setIndex(nextIdx);
        if (!playingRef.current) return;
        if (nextIdx >= seqRef.current.moves.length) {
          if (loopRef.current && seqRef.current.moves.length > 0) {
            const loopGap = Math.max(240, 620 / Math.max(0.25, speedRef.current));
            playTimerRef.current = window.setTimeout(() => {
              if (!playingRef.current) return;
              cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, 0);
              setIndex(0);
              syncVisuals();
              runPlaybackLoop();
            }, loopGap);
            return;
          }
          setPlaying(false);
          return;
        }
        const customGap = getPlaybackGapMsRef.current?.(speedRef.current);
        const gap =
          customGap !== undefined && Number.isFinite(customGap) && customGap >= 0
            ? customGap
            : Math.max(40, 240 / Math.max(0.25, speedRef.current));
        playTimerRef.current = window.setTimeout(() => runPlaybackLoop(), gap);
      },
      undefined,
      false,
      currentIdx,
    );
  };

  useEffect(() => {
    mountedRef.current = true;
    const container = containerRef.current;
    if (!container) return;
    setGlError(null);
    setIsReady(false);
    cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, indexRef.current);
    const cleanup = mountCubeStageRuntime({
      container,
      initialState: cubeStateRef.current,
      initialSlot: slotRef.current,
      initialCrossColor: crossRef.current,
      initialMaskingMode: maskRef.current,
      initialFocusSlots: focusSlotsRef.current,
      orbitCurRef,
      orbitTargetRef,
      animRef,
      onModelReady: model => {
        modelRef.current = model;
      },
      onScheduleRenderBind: fn => {
        requestRenderRef.current = fn;
        if (handRigWakeTargetRef.current) {
          handRigWakeTargetRef.current.current = fn;
        }
      },
      onFirstRender: () => setIsReady(true),
      onContextLostError: msg => setGlError(msg),
      onContextRestoredOk: () => {
        setGlError(null);
        setIsReady(true);
      },
      onInitError: msg => setGlError(msg),
      onProjectionChange: snapshot => {
        if (!mountedRef.current) return;
        onProjectionChangeRef.current?.(snapshot);
      },
      handRigStateRef,
      learnStatusRef,
    });
    return () => {
      mountedRef.current = false;
      clearPlayTimer();
      animRef.current = null;
      manualQueueRef.current = [];
      emitTurnProgress(0);
      cleanup();
    };
  }, [retryCount]);

  useEffect(() => {
    syncVisuals();
  }, [activeSlot, crossColor, maskingMode, focusSlotsKey]);

  useEffect(() => {
    requestRenderRef.current();
  }, [learnStatus]);

  useEffect(() => {
    seqRef.current = sequence;
    clearPlayTimer();
    stopAnimations();
    clearManualMoves();
    cubeStateRef.current = computeCubeStateAt(sequence.base, sequence.moves, 0);
    setIndex(0);
    syncVisuals();
    if (sequence.autoPlay && sequence.moves.length > 0) {
      setPlaying(true);
      playTimerRef.current = window.setTimeout(() => runPlaybackLoop(), 60);
    } else {
      setPlaying(false);
    }
  }, [sequence.id]);

  const prevToggleRef = useRef(togglePlayRequest);
  useEffect(() => {
    if (togglePlayRequest !== undefined && togglePlayRequest !== prevToggleRef.current) {
      prevToggleRef.current = togglePlayRequest;
      clearManualMoves();
      if (playingRef.current) {
        setPlaying(false);
        clearPlayTimer();
      } else if (!animRef.current) {
        if (indexRef.current >= seqRef.current.moves.length) {
          cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, 0);
          setIndex(0);
        } else {
          cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, indexRef.current);
        }
        syncVisuals();
        if (seqRef.current.moves.length > 0) {
          setPlaying(true);
          runPlaybackLoop();
        }
      }
    }
  }, [togglePlayRequest]);

  const prevStepRef = useRef<number | null>(null);
  useEffect(() => {
    if (!stepRequest || stepRequest.id === prevStepRef.current) return;
    prevStepRef.current = stepRequest.id;
    clearPlayTimer();
    setPlaying(false);
    clearManualMoves();
    if (stepRequest.dir < 0) {
      if (animRef.current || indexRef.current <= 0) return;
      const targetIdx = indexRef.current - 1;
      const token = seqRef.current.moves[targetIdx];
      cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, indexRef.current);
      animateTurn(token, () => setIndex(targetIdx), undefined, true, targetIdx);
    } else if (!animRef.current && indexRef.current < seqRef.current.moves.length) {
      cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, indexRef.current);
      const curIdx = indexRef.current;
      const token = seqRef.current.moves[curIdx];
      animateTurn(token, () => setIndex(indexRef.current + 1), undefined, false, curIdx);
    }
  }, [stepRequest?.id]);

  // Smoothly rescale any active turn duration when speed changes mid-animation (no jump or reset)
  useEffect(() => {
    const prevSpeed = prevSpeedRef.current;
    prevSpeedRef.current = speed;
    const anim = animRef.current;
    if (!anim || prevSpeed <= 0 || speed <= 0 || prevSpeed === speed) return;
    const ratio = prevSpeed / speed;
    const safePreload = anim.preloadMs ?? 0;
    const totalPrev = safePreload + anim.durationMs;
    if (totalPrev <= 0) return;
    anim.elapsedMs *= ratio;
    anim.durationMs *= ratio;
    if (anim.preloadMs !== undefined) anim.preloadMs *= ratio;
  }, [speed]);

  const prevJumpRef = useRef<number | null>(null);
  useEffect(() => {
    if (!jumpRequest || jumpRequest.id === prevJumpRef.current) return;
    prevJumpRef.current = jumpRequest.id;
    clearPlayTimer();
    stopAnimations();
    clearManualMoves();
    setPlaying(false);
    const clamped = Math.max(0, Math.min(seqRef.current.moves.length, jumpRequest.index));
    cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, clamped);
    setIndex(clamped);
    syncVisuals();
  }, [jumpRequest?.id]);

  useEffect(() => {
    if (!enableKeyboardMoves) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || isEditableElement(ev.target) || document.querySelector('[role="dialog"]')) {
        return;
      }
      if (ev.key === 'w' || ev.key === 'W') {
        ev.preventDefault();
        setWideMoves(v => !v);
      } else if (ev.key === '0') {
        ev.preventDefault();
        resetStageToCurrentStep();
      } else if (ev.key === 'Backspace') {
        const last = manualListRef.current[manualListRef.current.length - 1];
        if (last) {
          ev.preventDefault();
          enqueueManualMove(invertMove(last), true);
        }
      } else if (ev.key === 'ArrowLeft' && onKeyboardStepRef.current) {
        ev.preventDefault();
        onKeyboardStepRef.current(-1);
      } else if (ev.key === 'ArrowRight' && onKeyboardStepRef.current) {
        ev.preventDefault();
        onKeyboardStepRef.current(1);
      } else if (ev.code === 'Space' && !disableSpaceRef.current && onKeyboardTogglePlayRef.current && seqRef.current.moves.length > 0) {
        ev.preventDefault();
        onKeyboardTogglePlayRef.current();
      } else {
        const mapped = mapKeyToMove(ev.key, ev.shiftKey, wideRef.current);
        if (mapped) {
          ev.preventDefault();
          enqueueManualMove(mapped, false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableKeyboardMoves]);

  const setCameraPreset = (preset: CameraPreset) => {
    const def = isHandStage ? {theta: 0.0, phi: 0.80} : getDefaultOrbit(slotRef.current);
    const map: Record<CameraPreset, OrbitAngles> = {
      front: isHandStage ? {theta: 0.0, phi: 0.80} : {theta: 0.42, phi: 1.08},
      right: {theta: Math.PI / 2 + 0.35, phi: 1.08},
      left: {theta: -Math.PI / 2 - 0.35, phi: 1.08},
      back: {theta: Math.PI - 0.42, phi: 1.08},
      top: {theta: def.theta, phi: 0.32},
      reset: def,
    };
    orbitTargetRef.current = map[preset];
    requestRenderRef.current();
  };

  const prevResetSignalRef = useRef(resetCameraSignal);
  useEffect(() => {
    if (resetCameraSignal !== undefined && resetCameraSignal !== prevResetSignalRef.current) {
      prevResetSignalRef.current = resetCameraSignal;
      setCameraPreset('reset');
    }
  }, [resetCameraSignal]);

  const prevPresetReqRef = useRef<number | null>(null);
  useEffect(() => {
    if (cameraPresetRequest && cameraPresetRequest.id !== prevPresetReqRef.current) {
      prevPresetReqRef.current = cameraPresetRequest.id;
      setCameraPreset(cameraPresetRequest.preset);
    }
  }, [cameraPresetRequest?.id]);

  const onPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    setIsDragging(true);
    lastPointerRef.current = {x: ev.clientX, y: ev.clientY};
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const onPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = ev.clientX - lastPointerRef.current.x;
    const dy = ev.clientY - lastPointerRef.current.y;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      onUserOrbitRef.current?.();
    }
    lastPointerRef.current = {x: ev.clientX, y: ev.clientY};
    const nextTheta = orbitTargetRef.current.theta - dx * 0.011;
    const nextPhi = Math.max(0.18, Math.min(Math.PI - 0.18, orbitTargetRef.current.phi - dy * 0.01));
    orbitTargetRef.current = {theta: nextTheta, phi: nextPhi};
    requestRenderRef.current();
  };

  const onPointerEnd = () => {
    draggingRef.current = false;
    setIsDragging(false);
  };

  return {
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
    retryWebGl: () => setRetryCount(c => c + 1),
    onPointerDown,
    onPointerMove,
    onPointerEnd,
  };
}
