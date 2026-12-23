import * as THREE from 'three';
import {applyMoves, createSolvedCube, tokenizeMoves, type CubeStickerMap, type OrbitAngles} from '../../domain/cube';
import {
  CUBE_CAMERA_FAR,
  CUBE_CAMERA_FOV_DEG,
  CUBE_CAMERA_NEAR,
  buildCameraPoseForOrbit,
  buildProjectionSnapshotKey,
} from '../../domain/motionProjection';
import type {CrossColor, LearnStatus, MaskingMode, SlotName} from '../../types';
import type {CubeProjectionSnapshot, MotionEasingKind} from '../../types/fingerTricks';
import {evaluateMotionEasing} from '../../domain/motionProfiles';
import {createCubeModel, isSoftwareGl, setupLighting, type CubeModelHandle} from './cubeModel';
import type {HandRigFrameInput} from '../../domain/handPoseAdapter';
import {ProceduralHandsController} from './handRig';
import {createStatusPedestal} from './statusPedestal';

export interface CubeTurnMotionFrame {
  turnProgress: number;
  linearProgress: number;
  stage: 'preload' | 'active' | 'complete' | 'idle';
  stageProgress: number;
}

export interface TurnAnimState {
  token: string;
  axis: 'x' | 'y' | 'z';
  layers: number[];
  targetRad: number;
  elapsedMs: number;
  durationMs: number;
  /** Optional physical easing profile (omitted in legacy mode to preserve original cubic ease-out) */
  easing?: MotionEasingKind;
  /** Optional pre-turn preload window in ms during which the layer stays stationary while the finger approaches */
  preloadMs?: number;
  onProgress?: (token: string, progress: number) => void;
  onTurnProgress?: (progress: number) => void;
  onMotionFrame?: (frame: CubeTurnMotionFrame) => void;
  onComplete: () => void;
}

export interface TurnAnimStepResult {
  rotationRad: number;
  linearProgress: number;
  turnProgress: number;
  stage: 'preload' | 'active' | 'complete';
  stageProgress: number;
  completed: boolean;
}

export function stepTurnAnimation(anim: TurnAnimState, dtMs: number): TurnAnimStepResult {
  const safeDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  anim.elapsedMs += safeDt;
  const safePreload =
    anim.preloadMs !== undefined && Number.isFinite(anim.preloadMs) && anim.preloadMs > 0
      ? anim.preloadMs
      : 0;
  const safeDuration = Number.isFinite(anim.durationMs) && anim.durationMs > 0 ? anim.durationMs : 1;

  if (safePreload > 0 && anim.elapsedMs < safePreload) {
    const stageProgress = Math.min(1, Math.max(0, anim.elapsedMs / safePreload));
    return {
      rotationRad: 0,
      linearProgress: 0,
      turnProgress: 0,
      stage: 'preload',
      stageProgress,
      completed: false,
    };
  }

  const activeElapsed = Math.max(0, anim.elapsedMs - safePreload);
  const linearProgress = Math.min(1, Math.max(0, activeElapsed / safeDuration));
  const eased = anim.easing
    ? evaluateMotionEasing(anim.easing, linearProgress)
    : 1 - (1 - linearProgress) ** 3;
  const rotationRad = Number.isFinite(anim.targetRad) ? anim.targetRad * eased : 0;
  const turnProgress =
    Number.isFinite(rotationRad) && Number.isFinite(anim.targetRad) && anim.targetRad !== 0
      ? Math.min(1, Math.max(0, Math.abs(rotationRad / anim.targetRad)))
      : 0;
  const completed = linearProgress >= 1;
  return {
    rotationRad,
    linearProgress,
    turnProgress,
    stage: completed ? 'complete' : 'active',
    stageProgress: linearProgress,
    completed,
  };
}

export function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function computeCubeStateAt(base: string, moves: string[], count: number): CubeStickerMap {
  const baseTokens = tokenizeMoves(base);
  return applyMoves(applyMoves(createSolvedCube(), baseTokens), moves.slice(0, count));
}

export interface MountCubeRuntimeParams {
  container: HTMLDivElement;
  initialState: CubeStickerMap;
  initialSlot: SlotName;
  initialCrossColor: CrossColor;
  initialMaskingMode: MaskingMode;
  initialFocusSlots?: SlotName[];
  orbitCurRef: {current: OrbitAngles};
  orbitTargetRef: {current: OrbitAngles};
  animRef: {current: TurnAnimState | null};
  onModelReady: (model: CubeModelHandle | null) => void;
  onScheduleRenderBind: (fn: () => void) => void;
  onFirstRender: () => void;
  onContextLostError: (msg: string) => void;
  onContextRestoredOk: () => void;
  onInitError: (msg: string) => void;
  onProjectionChange?: (snapshot: CubeProjectionSnapshot) => void;
  /** When provided, mounts the procedural translucent 3D hand rig into the cube scene */
  handRigStateRef?: {current: HandRigFrameInput | null};
  /** Optional ref supplying the active learning status for the color-coded 3D floor pedestal */
  learnStatusRef?: {current: LearnStatus | undefined};
}

export function mountCubeStageRuntime({
  container,
  initialState,
  initialSlot,
  initialCrossColor,
  initialMaskingMode,
  initialFocusSlots,
  orbitCurRef,
  orbitTargetRef,
  animRef,
  onModelReady,
  onScheduleRenderBind,
  onFirstRender,
  onContextLostError,
  onContextRestoredOk,
  onInitError,
  onProjectionChange,
  handRigStateRef,
  learnStatusRef,
}: MountCubeRuntimeParams): () => void {
  let disposed = false;
  const softwareGl = isSoftwareGl();
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !softwareGl,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    onInitError(err instanceof Error ? err.message : 'WebGL could not be initialized.');
    return () => {};
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(softwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CUBE_CAMERA_FOV_DEG, 1, CUBE_CAMERA_NEAR, CUBE_CAMERA_FAR);
  const cleanupLights = setupLighting(scene);
  const model = createCubeModel();
  onModelReady(model);
  scene.add(model.cubeRoot);

  const isDarkMode = () =>
    typeof document !== 'undefined' && document.documentElement.dataset.mode === 'dark';

  const statusPedestal = createStatusPedestal(learnStatusRef?.current, isDarkMode());
  scene.add(statusPedestal.group);

  const handsController = handRigStateRef ? new ProceduralHandsController() : null;
  const cameraDistScale = handsController ? 1.66 : 1;
  if (handsController) {
    scene.add(handsController.group);
  }

  const domEl = renderer.domElement;
  domEl.style.cssText = 'width:100%;height:100%;display:block;';
  container.innerHTML = '';
  container.appendChild(domEl);

  const updateSize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w && h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
  };

  updateSize();
  model.syncState(initialState, initialSlot, initialCrossColor, initialMaskingMode, initialFocusSlots);
  if (!softwareGl) renderer.compile(scene, camera);

  let rafId = 0;
  let fenceTimer = 0;
  let rendering = false;
  let needsAnother = false;
  let hasRenderedOnce = false;
  let lastTs = performance.now();
  let lastProjectionKey = '';

  const emitProjectionIfChanged = (orbit: OrbitAngles) => {
    if (!onProjectionChange || disposed) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    const snapshot = buildCameraPoseForOrbit(orbit, w, h, model.cubeRoot.scale.x || 1, cameraDistScale);
    const key = buildProjectionSnapshotKey(snapshot);
    if (key !== lastProjectionKey) {
      lastProjectionKey = key;
      onProjectionChange(snapshot);
    }
  };

  const waitSoftwareSync = (cb: () => void) => {
    const gl = renderer.getContext();
    if (!('fenceSync' in gl) || typeof gl.fenceSync !== 'function') {
      fenceTimer = window.setTimeout(cb, 80);
      return;
    }
    const gl2 = gl as WebGL2RenderingContext;
    const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl2.flush();
    const poll = () => {
      if (disposed) return;
      const status = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
      if (status === gl2.UNSIGNALED) {
        fenceTimer = window.setTimeout(poll, 5);
      } else {
        if (sync) gl2.deleteSync(sync);
        fenceTimer = window.setTimeout(cb, 80);
      }
    };
    fenceTimer = window.setTimeout(poll, 5);
  };

  const drawFrame = (ts: number) => {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    let activeMotion = false;

    const cur = orbitCurRef.current;
    const tgt = orbitTargetRef.current;
    const dTheta = shortestAngleDiff(cur.theta, tgt.theta);
    const dPhi = tgt.phi - cur.phi;
    if (Math.abs(dTheta) > 0.001 || Math.abs(dPhi) > 0.001) {
      const k = 1 - Math.exp(-12 * dt);
      cur.theta += dTheta * k;
      cur.phi += dPhi * k;
      activeMotion = true;
    } else {
      cur.theta = tgt.theta;
      cur.phi = tgt.phi;
    }

    const pose = buildCameraPoseForOrbit(
      cur,
      container.clientWidth || Math.max(1, Math.round((camera.aspect || 1) * 300)),
      container.clientHeight || 300,
      model.cubeRoot.scale.x || 1,
      cameraDistScale,
    );
    camera.position.set(pose.cameraPos[0], pose.cameraPos[1], pose.cameraPos[2]);
    camera.lookAt(pose.lookAt[0], pose.lookAt[1], pose.lookAt[2]);
    emitProjectionIfChanged(cur);

    let liveTurnProgress: number | null = null;
    let liveMotionStage: 'preload' | 'active' | 'complete' | 'idle' | null = null;
    const anim = animRef.current;
    if (anim) {
      const step = stepTurnAnimation(anim, dt * 1000);
      model.turnPivot.rotation[anim.axis] = step.rotationRad;
      liveTurnProgress = step.turnProgress;
      liveMotionStage = step.stage;
      anim.onProgress?.(anim.token, step.linearProgress);
      anim.onTurnProgress?.(step.turnProgress);
      anim.onMotionFrame?.({
        turnProgress: step.turnProgress,
        linearProgress: step.linearProgress,
        stage: step.stage,
        stageProgress: step.stageProgress,
      });
      if (step.completed) {
        animRef.current = null;
        anim.onComplete();
      } else {
        activeMotion = true;
      }
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (statusPedestal.update(learnStatusRef?.current, isDarkMode(), dt, reducedMotion)) {
      activeMotion = true;
    }

    if (handsController && handRigStateRef) {
      const rawInput = handRigStateRef.current;
      if (rawInput && liveTurnProgress !== null && liveMotionStage !== null) {
        rawInput.turnProgress = liveTurnProgress;
        rawInput.motionStage = liveMotionStage;
      }
      if (handsController.update(rawInput, dt, reducedMotion)) {
        activeMotion = true;
      }
    }

    renderer.render(scene, camera);
    if (!hasRenderedOnce) {
      hasRenderedOnce = true;
      onFirstRender();
    }

    const finishTick = () => {
      rendering = false;
      if (!disposed && (needsAnother || activeMotion)) {
        needsAnother = false;
        scheduleRender();
      }
    };

    if (softwareGl) waitSoftwareSync(finishTick);
    else finishTick();
  };

  const scheduleRender = () => {
    if (disposed) return;
    if (rendering) {
      needsAnother = true;
    } else {
      rendering = true;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(drawFrame);
    }
  };

  onScheduleRenderBind(scheduleRender);
  scheduleRender();

  const observer = new ResizeObserver(() => {
    updateSize();
    scheduleRender();
  });
  observer.observe(container);

  const modeObserver =
    typeof MutationObserver !== 'undefined' && typeof document !== 'undefined'
      ? new MutationObserver(() => scheduleRender())
      : null;
  modeObserver?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-mode'],
  });

  const onContextLost = (ev: Event) => {
    ev.preventDefault();
    onContextLostError('3D graphics context paused. Reload or tap Retry to restore.');
  };
  const onContextRestored = () => {
    onContextRestoredOk();
    scheduleRender();
  };
  domEl.addEventListener('webglcontextlost', onContextLost);
  domEl.addEventListener('webglcontextrestored', onContextRestored);

  return () => {
    disposed = true;
    window.cancelAnimationFrame(rafId);
    window.clearTimeout(fenceTimer);
    observer.disconnect();
    modeObserver?.disconnect();
    domEl.removeEventListener('webglcontextlost', onContextLost);
    domEl.removeEventListener('webglcontextrestored', onContextRestored);
    statusPedestal.dispose();
    handsController?.dispose();
    model.dispose();
    cleanupLights();
    renderer.dispose();
    onModelReady(null);
  };
}
