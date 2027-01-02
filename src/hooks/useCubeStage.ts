import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {useCubeAppearance} from '../state/CubeStyleContext';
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
import type {CubeModelHandle} from '../components/three/cubeModel';
import {
  computeCubeStateAt,
  mountCubeStageRuntime,
  type TurnAnimState,
} from '../components/three/cubeStageRuntime';
import {getDrillTokenDurationMs, getMultiplierTokenDurationMs} from '../domain/drill';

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
  stopRequest?: number;
  speed: number;
  /** 'mps' treats speed as moves per second (0.5–10); 'multiplier' preserves viewer scaling (default). */
  speedUnit?: 'multiplier' | 'mps';
  enableKeyboardMoves: boolean;
  disableSpacePlay: boolean;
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
  onKeyboardStep?: (dir: -1 | 1) => void;
  onKeyboardTogglePlay?: () => void;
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
  stopRequest,
  speed,
  speedUnit = 'multiplier',
  enableKeyboardMoves,
  disableSpacePlay,
  resetCameraSignal,
  cameraPresetRequest,
  loop = false,
  continuous = false,
  onMoveStartSync,
  onLoopCycle,
  onGlUnavailable,
  onAnimProgress,
  onUserOrbit,
  onKeyboardStep,
  onKeyboardTogglePlay,
  learnStatus,
}: UseCubeStageOptions) {
  const {cubeStyle, internalsColor, magnetColor} = useCubeAppearance();
  const internalsColorRef = useRef(internalsColor);
  const magnetColorRef = useRef(magnetColor);
  internalsColorRef.current = internalsColor;
  magnetColorRef.current = magnetColor;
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
  const speedUnitRef = useRef(speedUnit);
  const wideRef = useRef(wideMoves);
  const disableSpaceRef = useRef(disableSpacePlay);
  const onIndexChangeRef = useRef(onIndexChange);
  const onPlayingChangeRef = useRef(onPlayingChange);
  const onAnimProgressRef = useRef(onAnimProgress);
  const onUserOrbitRef = useRef(onUserOrbit);
  const loopRef = useRef(loop);
  const continuousRef = useRef(continuous);
  const onMoveStartSyncRef = useRef(onMoveStartSync);
  const onLoopCycleRef = useRef(onLoopCycle);
  const onGlUnavailableRef = useRef(onGlUnavailable);
  const onKeyboardStepRef = useRef(onKeyboardStep);
  const onKeyboardTogglePlayRef = useRef(onKeyboardTogglePlay);
  const mountedRef = useRef(true);
  const prevSpeedRef = useRef(speed);

  slotRef.current = activeSlot;
  crossRef.current = crossColor;
  maskRef.current = maskingMode;
  learnStatusRef.current = learnStatus;
  focusSlotsRef.current = focusSlots;
  speedRef.current = speed;
  speedUnitRef.current = speedUnit;
  wideRef.current = wideMoves;
  disableSpaceRef.current = disableSpacePlay;
  onIndexChangeRef.current = onIndexChange;
  onPlayingChangeRef.current = onPlayingChange;
  onAnimProgressRef.current = onAnimProgress;
  onUserOrbitRef.current = onUserOrbit;
  loopRef.current = loop;
  continuousRef.current = continuous;
  onMoveStartSyncRef.current = onMoveStartSync;
  onLoopCycleRef.current = onLoopCycle;
  onGlUnavailableRef.current = onGlUnavailable;
  onKeyboardStepRef.current = onKeyboardStep;
  onKeyboardTogglePlayRef.current = onKeyboardTogglePlay;

  const cubeStateRef = useRef<CubeStickerMap>(createSolvedCube());
  const seqRef = useRef<CubeSequence>(sequence);
  const indexRef = useRef(0);
  const displayIndexRef = useRef(0);
  const playingRef = useRef(false);
  const playTimerRef = useRef<number | null>(null);
  const animRef = useRef<TurnAnimState | null>(null);
  const manualQueueRef = useRef<Array<{token: string; isUndo: boolean}>>([]);
  const manualListRef = useRef<string[]>([]);
  const orbitCurRef = useRef<OrbitAngles>(getDefaultOrbit(activeSlot));
  const orbitTargetRef = useRef<OrbitAngles>(getDefaultOrbit(activeSlot));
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

  const stopAnimations = () => {
    animRef.current = null;
    manualQueueRef.current = [];
    modelRef.current?.resetCubieTransforms();
  };

  const setDisplayIndex = (idx: number) => {
    displayIndexRef.current = idx;
    onMoveStartSyncRef.current?.(idx);
    onIndexChangeRef.current?.(idx);
  };

  const setIndex = (idx: number) => {
    indexRef.current = idx;
    setDisplayIndex(idx);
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
    easingOverride?: TurnAnimState['easing'],
    playback = false,
  ) => {
    const parsed = parseMove(token);
    const model = modelRef.current;
    const effectiveToken = reverse ? invertMove(token) : token;
    const durationMs =
      durationOverride ??
      (speedUnitRef.current === 'mps'
        ? getDrillTokenDurationMs(token, speedRef.current)
        : getMultiplierTokenDurationMs(token, speedRef.current));
    if (!parsed || !model || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      const snap = () => {
        cubeStateRef.current = applyMove(cubeStateRef.current, effectiveToken);
        syncVisuals();
        onDone();
      };
      // Looping playback must yield even when the turn itself has no animation.
      // Manual steps stay instant. Pause and End cancel the pending snap.
      if (playback) playTimerRef.current = window.setTimeout(snap, durationMs);
      else snap();
      return;
    }
    model.resetCubieTransforms();
    model.syncState(cubeStateRef.current, slotRef.current, crossRef.current, maskRef.current, focusSlotsRef.current);
    for (const cubie of model.cubies) {
      const coord = parsed.axis === 'x' ? cubie.gx : parsed.axis === 'y' ? cubie.gy : cubie.gz;
      if (parsed.layers.includes(coord)) model.turnPivot.attach(cubie.group);
    }
    const deg = reverse ? -parsed.degrees : parsed.degrees;
    animRef.current = {
      token,
      axis: parsed.axis,
      layers: parsed.layers,
      targetRad: THREE.MathUtils.degToRad(deg),
      elapsedMs: 0,
      durationMs,
      easing: easingOverride ?? 'ease-out',
      onProgress: (tok, p) => {
        if (!mountedRef.current) return;
        onAnimProgressRef.current?.(tok, p);
      },
      onComplete: () => {
        cubeStateRef.current = applyMove(cubeStateRef.current, effectiveToken);
        syncVisuals();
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
    setDisplayIndex(indexRef.current);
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
    // Lock the highlight synchronously onto the exact move starting its turn right now
    setDisplayIndex(currentIdx + 1);
    animateTurn(
      token,
      () => {
        const nextIdx = currentIdx + 1;
        indexRef.current = nextIdx;
        if (displayIndexRef.current !== nextIdx) {
          setDisplayIndex(nextIdx);
        }
        if (!playingRef.current) return;
        if (nextIdx >= seqRef.current.moves.length) {
          if (loopRef.current && seqRef.current.moves.length > 0) {
            if (continuousRef.current) {
              onLoopCycleRef.current?.();
              cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, 0);
              indexRef.current = 0;
              displayIndexRef.current = 0;
              syncVisuals();
              runPlaybackLoop();
              return;
            }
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
        if (continuousRef.current) {
          runPlaybackLoop();
          return;
        }
        const gap = Math.max(40, 180 / Math.max(0.25, speedRef.current));
        playTimerRef.current = window.setTimeout(() => runPlaybackLoop(), gap);
      },
      undefined,
      false,
      'linear',
      true,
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
      },
      onFirstRender: () => setIsReady(true),
      onContextLostError: msg => setGlError(msg),
      onContextRestoredOk: () => {
        setGlError(null);
        setIsReady(true);
      },
      onInitError: msg => setGlError(msg),
      learnStatusRef,
      cubeStyle,
      initialInternalsColor: internalsColorRef.current,
      initialMagnetColor: magnetColorRef.current,
    });
    return () => {
      mountedRef.current = false;
      clearPlayTimer();
      animRef.current = null;
      manualQueueRef.current = [];
      cleanup();
    };
  }, [retryCount, cubeStyle]);

  useEffect(() => {
    onGlUnavailableRef.current?.(Boolean(glError));
  }, [glError]);

  useEffect(() => {
    syncVisuals();
  }, [activeSlot, crossColor, maskingMode, focusSlotsKey]);

  useEffect(() => {
    requestRenderRef.current();
  }, [learnStatus]);

  useEffect(() => {
    modelRef.current?.setAppearance({internalsColor, magnetColor});
    requestRenderRef.current();
  }, [internalsColor, magnetColor]);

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
      runPlaybackLoop();
    } else {
      setPlaying(false);
    }
  }, [sequence.id]);

  const prevToggleRef = useRef(togglePlayRequest);
  useEffect(() => {
    if (
      togglePlayRequest === undefined ||
      togglePlayRequest === 0 ||
      prevToggleRef.current === undefined
    ) {
      prevToggleRef.current = togglePlayRequest;
      return;
    }
    if (togglePlayRequest !== prevToggleRef.current) {
      prevToggleRef.current = togglePlayRequest;
      clearManualMoves();
      if (playingRef.current) {
        setPlaying(false);
        clearPlayTimer();
      } else if (animRef.current) {
        // In continuous mode, let the finishing turn chain straight into the next move
        if (continuousRef.current) {
          setPlaying(true);
        }
      } else {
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

  const prevStopRef = useRef(stopRequest);
  useEffect(() => {
    if (
      stopRequest === undefined ||
      stopRequest === 0 ||
      prevStopRef.current === undefined
    ) {
      prevStopRef.current = stopRequest;
      return;
    }
    if (stopRequest !== prevStopRef.current) {
      prevStopRef.current = stopRequest;
      clearPlayTimer();
      stopAnimations();
      clearManualMoves();
      setPlaying(false);
      displayIndexRef.current = indexRef.current;
      onIndexChangeRef.current?.(indexRef.current);
      syncVisuals();
    }
  }, [stopRequest]);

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
      setDisplayIndex(targetIdx);
      animateTurn(token, () => setIndex(targetIdx), undefined, true, 'linear');
    } else if (!animRef.current && indexRef.current < seqRef.current.moves.length) {
      cubeStateRef.current = computeCubeStateAt(seqRef.current.base, seqRef.current.moves, indexRef.current);
      const curIdx = indexRef.current;
      const token = seqRef.current.moves[curIdx];
      setDisplayIndex(curIdx + 1);
      animateTurn(token, () => setIndex(curIdx + 1), undefined, false, 'linear');
    }
  }, [stepRequest?.id]);

  // Smoothly rescale any active turn duration when speed changes mid-animation (preserving wall-clock angle)
  useEffect(() => {
    const prevSpeed = prevSpeedRef.current;
    prevSpeedRef.current = speed;
    const anim = animRef.current;
    if (!anim || prevSpeed <= 0 || speed <= 0 || prevSpeed === speed) return;
    const ratio = prevSpeed / speed;
    if (anim.durationMs <= 0) return;
    const now = performance.now();
    const curElapsed = anim.startTs !== undefined ? Math.max(0, now - anim.startTs) : anim.elapsedMs;
    const nextElapsed = curElapsed * ratio;
    anim.elapsedMs = nextElapsed;
    anim.durationMs *= ratio;
    if (anim.startTs !== undefined) {
      anim.startTs = now - nextElapsed;
    }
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
    const def = getDefaultOrbit(slotRef.current);
    const map: Record<CameraPreset, OrbitAngles> = {
      front: {theta: 0.42, phi: 1.08},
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
