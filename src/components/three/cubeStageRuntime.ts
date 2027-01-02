import * as THREE from 'three';
import {applyMoves, createSolvedCube, tokenizeMoves, type CubeStickerMap, type OrbitAngles} from '../../domain/cube';
import type {CrossColor, CubeStyle, LearnStatus, MaskingMode, SlotName} from '../../types';
import {createCubeModel, isSoftwareGl, setupLighting, type CubeModelHandle} from './cubeModel';
import {createStatusPedestal} from './statusPedestal';
import {easeSnapTurn} from '../../domain/drill';

const CUBE_CAMERA_FOV_DEG = 34;
const CUBE_CAMERA_NEAR = 0.1;
const CUBE_CAMERA_FAR = 50;
const CUBE_CAMERA_LOOK_AT: [number, number, number] = [0, -0.04, 0];

function buildCameraPoseForOrbit(orbit: OrbitAngles, width: number, height: number) {
  const safeW = Number.isFinite(width) && width > 0 ? width : 400;
  const safeH = Number.isFinite(height) && height > 0 ? height : 300;
  const aspectClamped = Math.max(0.45, Math.min(2.5, safeW / safeH || 1));
  const dist =
    Math.max(6.4, 6.6 / aspectClamped) /
    (2 * Math.tan(THREE.MathUtils.degToRad(CUBE_CAMERA_FOV_DEG * 0.5)));
  const sinPhi = Math.sin(orbit.phi);
  return {
    cameraPos: [
      dist * sinPhi * Math.sin(orbit.theta),
      dist * Math.cos(orbit.phi),
      dist * sinPhi * Math.cos(orbit.theta),
    ] as [number, number, number],
    lookAt: CUBE_CAMERA_LOOK_AT,
  };
}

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
  /** Wall-clock timestamp (performance.now()) when this turn began rotating. */
  startTs?: number;
  easing?: 'ease-out' | 'smooth' | 'snap' | 'linear';
  onProgress?: (token: string, progress: number) => void;
  onComplete: () => void;
}

export interface TurnAnimStepResult {
  rotationRad: number;
  linearProgress: number;
  turnProgress: number;
  stage: 'preload' | 'active' | 'complete';
  stageProgress: number;
  completed: boolean;
  overshootMs: number;
}

export function stepTurnAnimation(
  anim: TurnAnimState,
  dtMs: number,
  nowMs?: number,
): TurnAnimStepResult {
  const safeDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  const safeDuration = Number.isFinite(anim.durationMs) && anim.durationMs > 0 ? anim.durationMs : 1;

  if (nowMs !== undefined && Number.isFinite(nowMs)) {
    if (anim.startTs === undefined || !Number.isFinite(anim.startTs)) {
      anim.startTs = nowMs - safeDt;
    }
    anim.elapsedMs = Math.max(0, nowMs - anim.startTs);
  } else {
    anim.elapsedMs += safeDt;
  }

  const linearProgress = Math.min(1, Math.max(0, anim.elapsedMs / safeDuration));
  const eased =
    anim.easing === 'linear'
      ? linearProgress
      : anim.easing === 'snap'
        ? easeSnapTurn(linearProgress)
        : anim.easing === 'smooth'
          ? 0.5 - 0.5 * Math.cos(Math.PI * linearProgress)
          : 1 - (1 - linearProgress) ** 3;
  const rotationRad = Number.isFinite(anim.targetRad) ? anim.targetRad * eased : 0;
  const turnProgress =
    Number.isFinite(rotationRad) && Number.isFinite(anim.targetRad) && anim.targetRad !== 0
      ? Math.min(1, Math.max(0, Math.abs(rotationRad / anim.targetRad)))
      : 0;
  const completed = anim.elapsedMs >= safeDuration;
  const overshootMs = completed ? Math.max(0, anim.elapsedMs - safeDuration) : 0;
  return {
    rotationRad,
    linearProgress,
    turnProgress,
    stage: completed ? 'complete' : 'active',
    stageProgress: linearProgress,
    completed,
    overshootMs,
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
  /** Optional ref supplying the active learning status for the color-coded 3D floor pedestal */
  learnStatusRef?: {current: LearnStatus | undefined};
  cubeStyle?: CubeStyle;
  initialInternalsColor?: string;
  initialMagnetColor?: string;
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
  learnStatusRef,
  cubeStyle = 'realistic',
  initialInternalsColor,
  initialMagnetColor,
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
  renderer.toneMapping = cubeStyle === 'realistic' ? THREE.NeutralToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = cubeStyle === 'realistic' ? 1.0 : 1;
  renderer.setPixelRatio(softwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CUBE_CAMERA_FOV_DEG, 1, CUBE_CAMERA_NEAR, CUBE_CAMERA_FAR);
  const cleanupLights = setupLighting(scene, cubeStyle, renderer);
  const model = createCubeModel(cubeStyle, {
    internalsColor: initialInternalsColor,
    magnetColor: initialMagnetColor,
  });
  onModelReady(model);
  scene.add(model.cubeRoot);

  const isDarkMode = () =>
    typeof document !== 'undefined' && document.documentElement.dataset.mode === 'dark';

  const statusPedestal = createStatusPedestal(learnStatusRef?.current, isDarkMode());
  scene.add(statusPedestal.group);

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

  let rafId = 0;
  let fenceTimer = 0;
  let rendering = false;
  let needsAnother = false;
  let hasRenderedOnce = false;
  let lastTs = performance.now();

  if (!softwareGl) {
    const initialCur = orbitCurRef.current;
    const initPose = buildCameraPoseForOrbit(
      initialCur,
      container.clientWidth || Math.max(1, Math.round((camera.aspect || 1) * 300)),
      container.clientHeight || 300,
    );
    camera.position.set(initPose.cameraPos[0], initPose.cameraPos[1], initPose.cameraPos[2]);
    camera.lookAt(initPose.lookAt[0], initPose.lookAt[1], initPose.lookAt[2]);
    renderer.render(scene, camera);
    hasRenderedOnce = true;
    onFirstRender();
  }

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
    );
    camera.position.set(pose.cameraPos[0], pose.cameraPos[1], pose.cameraPos[2]);
    camera.lookAt(pose.lookAt[0], pose.lookAt[1], pose.lookAt[2]);

    const nowMs = performance.now();
    let anim = animRef.current;
    let remainingOvershoot = 0;
    // Allow chained turns to carry exact wall-clock overshoot without stealing duration at high speeds
    let safety = 0;
    const maxChainedTurns = 4;
    while (anim && safety < maxChainedTurns) {
      safety += 1;
      if (anim.startTs === undefined) {
        anim.startTs = nowMs - remainingOvershoot;
      }
      const step = stepTurnAnimation(anim, safety === 1 ? dt * 1000 : 0, nowMs);
      model.turnPivot.rotation[anim.axis] = step.rotationRad;
      anim.onProgress?.(anim.token, step.linearProgress);
      if (step.completed) {
        remainingOvershoot = step.overshootMs;
        animRef.current = null;
        anim.onComplete();
        const nextAnim = animRef.current as TurnAnimState | null;
        anim = nextAnim;
        if (nextAnim) {
          activeMotion = true;
          // If we hit the per-frame safety cap, reset backlog so cube angle & highlight stay locked cleanly
          if (safety >= maxChainedTurns) {
            nextAnim.startTs = nowMs;
            const kick = stepTurnAnimation(nextAnim, 0, nowMs);
            model.turnPivot.rotation[nextAnim.axis] = kick.rotationRad;
            nextAnim.onProgress?.(nextAnim.token, kick.linearProgress);
            break;
          }
          // Start the next turn immediately on this frame using exact carried overshoot
          if (remainingOvershoot < nextAnim.durationMs) {
            nextAnim.startTs = nowMs - remainingOvershoot;
            const kick = stepTurnAnimation(nextAnim, 0, nowMs);
            model.turnPivot.rotation[nextAnim.axis] = kick.rotationRad;
            nextAnim.onProgress?.(nextAnim.token, kick.linearProgress);
            break;
          }
        }
      } else {
        activeMotion = true;
        break;
      }
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (statusPedestal.update(learnStatusRef?.current, isDarkMode(), dt, reducedMotion)) {
      activeMotion = true;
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
  if (!hasRenderedOnce) {
    scheduleRender();
  }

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
    model.dispose();
    cleanupLights();
    renderer.dispose();
    onModelReady(null);
  };
}
