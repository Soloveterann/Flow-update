import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {GRIP_BY_ID} from '../../data/fingerTricks';
import {rotatePointAroundAxis} from '../../domain/fingerIK3D';
import {
  type CompiledFingerTrickTimeline,
  type Studio3DCameraMode,
  type StudioTimelinePhase,
  type TimelineFrameSample,
  sampleTimelineAt,
} from '../../domain/fingerTrickTimeline';
import {resolveContactPoint3D, sampleTurnArc3D} from '../../domain/motionProjection';
import type {CrossColor, MaskingMode, SlotName} from '../../types';
import type {GripId, HandDominance} from '../../types/fingerTricks';
import {type ArmRigViewMode, createArmRigPair3D} from './armRigVerbatim';
import {createCubeModel, createShadowTexture, isSoftwareGl} from './cubeModel';

export interface StudioCameraSpec {
  theta: number;
  phi: number;
  distance: number;
  targetY: number;
  targetZ: number;
}

export const STUDIO_CAMERA_PRESETS: Record<Exclude<Studio3DCameraMode, 'free'>, StudioCameraSpec> = {
  // Classic angled teaching view showing U, F, R faces plus both verbatim Arm-rig hands clearly
  tutor: {theta: 0.48, phi: 1.00, distance: 14.0, targetY: -0.35, targetZ: 0.0},
  // Over-the-shoulder solver perspective matching your own hands while speedcubing
  pov: {theta: 0.04, phi: 0.72, distance: 13.4, targetY: -0.25, targetZ: 0.24},
  // Low rear-angled inspection view specifically built for D ring pushes, back slots & M slices
  inspect: {theta: Math.PI - 0.56, phi: 1.94, distance: 14.0, targetY: -0.35, targetZ: 0.0},
};

export const STUDIO_MIN_ZOOM = 6.2;
export const STUDIO_MAX_ZOOM = 18.5;

export interface StudioRuntimeSnapshot {
  tMs: number;
  stepIndex: number;
  phase: StudioTimelinePhase;
  completed: boolean;
  playing: boolean;
  direction: 1 | -1;
}

export interface Studio3DController {
  setTimeline: (timeline: CompiledFingerTrickTimeline, resetTime?: boolean) => void;
  seekToMs: (tMs: number, pauseIfPlaying?: boolean) => void;
  setPlaying: (playing: boolean) => void;
  setDirection: (direction: 1 | -1) => void;
  setSpeed: (speed: number) => void;
  setLoop: (loop: boolean) => void;
  setHandsVisible: (visible: boolean) => void;
  setHandOpacity: (opacity: number) => void;
  setHandViewMode: (mode: ArmRigViewMode) => void;
  setDominantHand: (hand: HandDominance) => void;
  setPreviewGripId: (gripId: GripId | null) => void;
  setCameraMode: (mode: Studio3DCameraMode) => void;
  adjustZoom: (delta: number) => void;
  resetCamera: () => void;
  syncAppearance: (slot: SlotName, crossColor: CrossColor, maskingMode: MaskingMode, accentHex: string) => void;
  getCurrentTimeMs: () => number;
  dispose: () => void;
}

export interface MountStudio3DParams {
  container: HTMLDivElement;
  initialTimeline: CompiledFingerTrickTimeline;
  initialSlot: SlotName;
  initialCrossColor: CrossColor;
  initialMaskingMode: MaskingMode;
  initialDominantHand: HandDominance;
  initialHandsVisible: boolean;
  initialHandOpacity: number;
  initialHandViewMode?: ArmRigViewMode;
  initialAccentHex: string;
  initialPreviewGripId?: GripId | null;
  initialCameraMode?: Studio3DCameraMode;
  reducedMotion?: boolean;
  onSnapshot?: (snap: StudioRuntimeSnapshot) => void;
  onPlayingChange?: (playing: boolean) => void;
  onDirectionChange?: (direction: 1 | -1) => void;
  onCameraModeChange?: (mode: Studio3DCameraMode) => void;
  onFirstRender?: () => void;
  onContextLostError?: (msg: string) => void;
  onContextRestoredOk?: () => void;
  onInitError?: (msg: string) => void;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/**
 * Resolves a gentle fallback accent color when a theme CSS variable isn't a plain hex value.
 */
export function resolveCssAccentHex(fallback = '#38bdf8'): string {
  if (typeof window === 'undefined' || !document.documentElement) return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--t-accent').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw) || /^rgb/i.test(raw)) return raw;
  return fallback;
}

export function mountStudio3DRuntime(params: MountStudio3DParams): Studio3DController | null {
  const {container} = params;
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
    params.onInitError?.(err instanceof Error ? err.message : 'WebGL could not be initialized.');
    return null;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setPixelRatio(softwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  if (!softwareGl) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  const scene = new THREE.Scene();

  // Studio PBR environment reflections via procedural RoomEnvironment (zero external assets)
  // Skip synchronous PMREM cubemap bake on software WebGL (SwiftShader) to avoid multi-second main-thread stalls.
  let envTarget: THREE.WebGLRenderTarget | null = null;
  if (!softwareGl) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    envTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    if ('environmentIntensity' in scene) {
      (scene as THREE.Scene & {environmentIntensity: number}).environmentIntensity = 0.52;
    }
    envScene.dispose();
    pmrem.dispose();
  }

  // Studio-scoped three-point PBR lighting + gentle under-fill for D / M slice inspection
  const hemiLight = new THREE.HemisphereLight(0xdceaff, 0x4b5563, softwareGl ? 1.35 : 0.92);
  const keyLight = new THREE.DirectionalLight(0xfff1e0, softwareGl ? 2.3 : 2.05);
  keyLight.position.set(4.8, 7.2, 5.4);
  if (!softwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    const sc = 4.6;
    keyLight.shadow.camera.left = -sc;
    keyLight.shadow.camera.right = sc;
    keyLight.shadow.camera.top = sc;
    keyLight.shadow.camera.bottom = -sc;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
  }
  const rimLight = new THREE.DirectionalLight(0xe0f2fe, softwareGl ? 1.15 : 0.92);
  rimLight.position.set(-5.0, 2.8, -5.2);
  const underFill = new THREE.DirectionalLight(0xe2e8f0, softwareGl ? 0.85 : 0.52);
  underFill.position.set(0.4, -5.5, -2.4);
  scene.add(hemiLight, keyLight, rimLight, underFill);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 60);

  // Reuse Flow's exact 3D Rubik's cube model (colors, masking, cubie geometry)
  const cubeModel = createCubeModel();
  cubeModel.cubeRoot.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = !softwareGl;
      obj.receiveShadow = true;
    }
  });
  scene.add(cubeModel.cubeRoot);

  // Subtle soft contact shadow floor beneath cube & hands (no harsh slab)
  const shadowTex = createShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.28,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 5.6), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -2.65;
  scene.add(shadowPlane);

  // Verbatim Soloveterann/Arm-rig procedural left & right hands (hand + tapered forearm only)
  const hands = createArmRigPair3D({
    castShadow: !softwareGl,
    simplifiedMaterials: softwareGl,
    initialViewMode: params.initialHandViewMode ?? 'skin',
  });
  hands.setOpacity(params.initialHandOpacity);
  hands.right.root.visible = params.initialHandsVisible;
  hands.left.root.visible = params.initialHandsVisible;
  scene.add(hands.right.root, hands.left.root);

  // Subtle 3D directional arc arrow indicating push/flick trajectory on the moving layer
  const arcGroup = new THREE.Group();
  arcGroup.name = 'studio-move-arc';
  scene.add(arcGroup);
  const arcMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(params.initialAccentHex),
    emissive: new THREE.Color(params.initialAccentHex),
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.05,
    transparent: true,
    opacity: 0.86,
  });
  const arcConeGeo = new THREE.ConeGeometry(0.115, 0.3, 14);
  let arcTubeGeo: THREE.BufferGeometry | null = null;
  let arcTubeMesh: THREE.Mesh | null = null;
  const arcConeMesh = new THREE.Mesh(arcConeGeo, arcMat);
  arcGroup.add(arcConeMesh);
  arcGroup.visible = false;
  let lastArcCacheKey = '';

  // Subtle static 3D contact-point marker ring seated flat on the active moving sticker
  const contactRingGeo = new THREE.RingGeometry(0.11, 0.168, 28);
  const contactRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(params.initialAccentHex),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const contactRingMesh = new THREE.Mesh(contactRingGeo, contactRingMat);
  contactRingMesh.name = 'studio-contact-ring';
  contactRingMesh.renderOrder = 6;
  contactRingMesh.visible = false;
  scene.add(contactRingMesh);

  // Mutable controller state (decoupled from React renders)
  let timeline = params.initialTimeline;
  let tMs = 0;
  let playing = false;
  let playDirection: 1 | -1 = 1;
  let speed = 1;
  let loop = false;
  let slot = params.initialSlot;
  let crossColor = params.initialCrossColor;
  let maskingMode = params.initialMaskingMode;
  let dominantHand: HandDominance = params.initialDominantHand;
  let handsVisible = params.initialHandsVisible;
  let handOpacity = params.initialHandOpacity;
  let accentHex = params.initialAccentHex;
  let previewGripId: GripId | null = params.initialPreviewGripId ?? null;
  let reducedMotion = Boolean(params.reducedMotion);
  let cameraMode: Studio3DCameraMode = params.initialCameraMode ?? 'tutor';

  // Camera orbit state (smooth exponential damping)
  const initialSpec = STUDIO_CAMERA_PRESETS[cameraMode === 'free' ? 'tutor' : cameraMode];
  const camCur: StudioCameraSpec = {...initialSpec};
  const camTarget: StudioCameraSpec = {...initialSpec};

  // Last pushed snapshot tracking to eliminate redundant React updates
  let lastUiEmitTs = 0;
  let lastStepKey = '';
  let lastCubeStateRef: unknown = null;
  let lastPlayingEmitted = false;
  let hasRenderedOnce = false;

  // Scratch vectors (zero per-frame allocations)
  const _dirVec = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _zAxis = new THREE.Vector3(0, 0, 1);
  const _contactNorm = new THREE.Vector3();
  const _pEnd = new THREE.Vector3();
  const _pPrev = new THREE.Vector3();

  const domEl = renderer.domElement;
  domEl.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;';
  container.innerHTML = '';
  container.appendChild(domEl);

  const updateSize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w > 0 && h > 0) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
  };
  updateSize();

  const rebuildMoveArc = (sample: TimelineFrameSample) => {
    const step = sample.step;
    if (
      previewGripId ||
      !step ||
      sample.phase === 'regrip' ||
      sample.phase === 'return' ||
      sample.completed ||
      !step.move ||
      reducedMotion
    ) {
      arcGroup.visible = false;
      return;
    }

    const key = `${step.move}|${step.gripBefore}|${step.technique.id}|${dominantHand}`;
    if (key !== lastArcCacheKey) {
      lastArcCacheKey = key;
      if (arcTubeMesh) {
        arcGroup.remove(arcTubeMesh);
        arcTubeMesh = null;
      }
      if (arcTubeGeo) {
        arcTubeGeo.dispose();
        arcTubeGeo = null;
      }

      const grip = GRIP_BY_ID[step.gripBefore] ?? GRIP_BY_ID.home;
      const contactPt = resolveContactPoint3D(step.technique, grip, step.move);
      // Float indicator slightly off cube surface so it reads cleanly without z-fighting
      const lifted: [number, number, number] = [
        contactPt[0] * 1.12,
        contactPt[1] * 1.12,
        contactPt[2] * 1.12,
      ];
      const arcPtsRaw = sampleTurnArc3D(lifted, step.move, {samples: 18});
      if (arcPtsRaw.length < 3) {
        arcGroup.visible = false;
        return;
      }
      const vecPts = arcPtsRaw.map(p => new THREE.Vector3(p[0], p[1], p[2]));
      const curve = new THREE.CatmullRomCurve3(vecPts);
      arcTubeGeo = new THREE.TubeGeometry(curve, 18, 0.042, 8, false);
      arcTubeMesh = new THREE.Mesh(arcTubeGeo, arcMat);
      arcGroup.add(arcTubeMesh);

      const last = vecPts[vecPts.length - 1];
      const prev = vecPts[vecPts.length - 2];
      _pEnd.copy(last);
      _pPrev.copy(prev);
      _dirVec.subVectors(_pEnd, _pPrev).normalize();
      arcConeMesh.position.copy(_pEnd);
      arcConeMesh.quaternion.setFromUnitVectors(_upAxis, _dirVec);
    }

    arcGroup.visible = true;
    const visOpacity =
      sample.phase === 'idle'
        ? 0.62
        : sample.phase === 'approach' || sample.phase === 'contact'
          ? 0.85
          : sample.phase === 'turn'
            ? 0.72
            : 0.35;
    arcMat.opacity = visOpacity;
  };

  const applySampleToScene = (sample: TimelineFrameSample, forceCubeSync = false) => {
    // 1. Update discrete cube sticker colors only when reference changes or forced
    if (forceCubeSync || sample.cubeState !== lastCubeStateRef) {
      lastCubeStateRef = sample.cubeState;
      cubeModel.resetCubieTransforms();
      cubeModel.syncState(sample.cubeState, slot, crossColor, maskingMode);
    } else {
      cubeModel.resetCubieTransforms();
    }

    // 2. Attach & rotate active slice layer strictly locked to the deterministic timeline
    if (sample.activeMove && sample.activeMove.angleRad !== 0) {
      const {axis, layers, angleRad} = sample.activeMove;
      for (const cubie of cubeModel.cubies) {
        const coord = axis === 'x' ? cubie.gx : axis === 'y' ? cubie.gy : cubie.gz;
        if (layers.includes(coord)) {
          cubeModel.turnPivot.attach(cubie.group);
        }
      }
      cubeModel.turnPivot.rotation[axis] = angleRad;
    }

    // 3 & 4. Solve & apply verbatim Arm-rig poses + restrained active-finger highlight
    hands.applyTimelineSample(sample, dominantHand, previewGripId, accentHex);

    // 5. Update subtle 3D directional arc indicator
    rebuildMoveArc(sample);

    // 6. Update static 3D contact-point marker ring seated flush on the active rotating sticker
    const showRing =
      !previewGripId &&
      Boolean(sample.step) &&
      Boolean(sample.contactPoint3D) &&
      Boolean(sample.contactNormal3D) &&
      sample.phase !== 'regrip' &&
      sample.phase !== 'return' &&
      !sample.completed;

    if (showRing && sample.contactPoint3D && sample.contactNormal3D) {
      const axis = sample.activeMove?.axis ?? sample.segment?.parsedMove?.axis ?? 'y';
      const angleRad = sample.activeMove
        ? sample.activeMove.angleRad
        : sample.phase === 'release'
          ? sample.segment?.targetRad ?? 0
          : 0;
      const rotPt = rotatePointAroundAxis(sample.contactPoint3D, axis, angleRad);
      const rotN = rotatePointAroundAxis(sample.contactNormal3D, axis, angleRad);
      // Mirror marker X in left-handed mode so it stays seated directly beneath the mirrored fingertip
      const mx = dominantHand === 'left' ? -1 : 1;
      contactRingMesh.position.set(
        (rotPt[0] + rotN[0] * 0.032) * mx,
        rotPt[1] + rotN[1] * 0.032,
        rotPt[2] + rotN[2] * 0.032,
      );
      _contactNorm.set(rotN[0] * mx, rotN[1], rotN[2]).normalize();
      contactRingMesh.quaternion.setFromUnitVectors(_zAxis, _contactNorm);
      contactRingMesh.visible = true;
      contactRingMat.opacity =
        sample.phase === 'contact' || sample.phase === 'force' || sample.phase === 'turn'
          ? 0.92
          : sample.phase === 'release'
            ? 0.32
            : 0.6;
    } else {
      contactRingMesh.visible = false;
    }
  };

  const emitSnapshotIfNeeded = (sample: TimelineFrameSample, nowTs: number, force = false) => {
    if (!params.onSnapshot || disposed) return;
    const stepKey = `${sample.stepIndex}|${sample.phase}|${sample.completed ? 1 : 0}|${playing ? 1 : 0}|${playDirection}`;
    const stepChanged = stepKey !== lastStepKey;
    const timeDue = nowTs - lastUiEmitTs >= 66; // ~15Hz max scrubber updates while playing
    if (force || stepChanged || timeDue) {
      lastStepKey = stepKey;
      lastUiEmitTs = nowTs;
      params.onSnapshot({
        tMs: sample.tMs,
        stepIndex: sample.stepIndex,
        phase: sample.phase,
        completed: sample.completed,
        playing,
        direction: playDirection,
      });
    }
  };

  const setPlayingInternal = (next: boolean) => {
    if (playing === next) return;
    playing = next;
    if (playing && timeline.totalMs > 0) {
      if (playDirection > 0 && tMs >= timeline.totalMs) tMs = 0;
      else if (playDirection < 0 && tMs <= 0) tMs = timeline.totalMs;
    }
    if (lastPlayingEmitted !== playing) {
      lastPlayingEmitted = playing;
      params.onPlayingChange?.(playing);
    }
    const sample = sampleTimelineAt(timeline, tMs, {reducedMotion});
    emitSnapshotIfNeeded(sample, performance.now(), true);
    scheduleRender();
  };

  // Initial pose sync before first frame
  const initialSample = sampleTimelineAt(timeline, tMs, {reducedMotion});
  applySampleToScene(initialSample, true);
  if (!softwareGl) renderer.compile(scene, camera);

  // Camera drag orbit & wheel/pinch zoom handlers
  let dragging = false;
  let lastPtrX = 0;
  let lastPtrY = 0;
  const activePointers = new Map<number, {x: number; y: number}>();
  let lastPinchDist = 0;

  const enterFreeMode = () => {
    if (cameraMode !== 'free') {
      cameraMode = 'free';
      params.onCameraModeChange?.('free');
    }
  };

  const onPointerDown = (ev: PointerEvent) => {
    activePointers.set(ev.pointerId, {x: ev.clientX, y: ev.clientY});
    if (activePointers.size === 1) {
      dragging = true;
      lastPtrX = ev.clientX;
      lastPtrY = ev.clientY;
    } else if (activePointers.size === 2) {
      dragging = false;
      const pts = Array.from(activePointers.values());
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
    domEl.setPointerCapture?.(ev.pointerId);
  };

  const onPointerMove = (ev: PointerEvent) => {
    if (!activePointers.has(ev.pointerId)) return;
    activePointers.set(ev.pointerId, {x: ev.clientX, y: ev.clientY});

    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (lastPinchDist > 1 && dist > 1) {
        const delta = (lastPinchDist - dist) * 0.028;
        camTarget.distance = clamp(camTarget.distance + delta, STUDIO_MIN_ZOOM, STUDIO_MAX_ZOOM);
        scheduleRender();
      }
      lastPinchDist = dist;
      return;
    }

    if (!dragging) return;
    const dx = ev.clientX - lastPtrX;
    const dy = ev.clientY - lastPtrY;
    lastPtrX = ev.clientX;
    lastPtrY = ev.clientY;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      enterFreeMode();
      camTarget.theta -= dx * 0.011;
      camTarget.phi = clamp(camTarget.phi - dy * 0.01, 0.18, Math.PI - 0.18);
      scheduleRender();
    }
  };

  const onPointerUp = (ev: PointerEvent) => {
    activePointers.delete(ev.pointerId);
    if (activePointers.size < 2) lastPinchDist = 0;
    if (activePointers.size === 0) dragging = false;
  };

  const onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    const delta = ev.deltaY * 0.008;
    camTarget.distance = clamp(camTarget.distance + delta, STUDIO_MIN_ZOOM, STUDIO_MAX_ZOOM);
    scheduleRender();
  };

  domEl.addEventListener('pointerdown', onPointerDown);
  domEl.addEventListener('pointermove', onPointerMove);
  domEl.addEventListener('pointerup', onPointerUp);
  domEl.addEventListener('pointercancel', onPointerUp);
  domEl.addEventListener('wheel', onWheel, {passive: false});

  // Main animation loop
  let rafId = 0;
  let fenceTimer = 0;
  let rendering = false;
  let needsAnother = false;
  let lastTs = performance.now();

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
    const dtSec = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    let activeMotion = false;

    // 1. Exponentially damped camera transition / orbit
    const dTheta = shortestAngleDiff(camCur.theta, camTarget.theta);
    const dPhi = camTarget.phi - camCur.phi;
    const dDist = camTarget.distance - camCur.distance;
    const dTY = camTarget.targetY - camCur.targetY;
    const dTZ = camTarget.targetZ - camCur.targetZ;
    if (
      Math.abs(dTheta) > 0.001 ||
      Math.abs(dPhi) > 0.001 ||
      Math.abs(dDist) > 0.005 ||
      Math.abs(dTY) > 0.002 ||
      Math.abs(dTZ) > 0.002
    ) {
      const k = reducedMotion ? 1 : 1 - Math.exp(-10 * dtSec);
      camCur.theta += dTheta * k;
      camCur.phi += dPhi * k;
      camCur.distance += dDist * k;
      camCur.targetY += dTY * k;
      camCur.targetZ += dTZ * k;
      if (k < 1) activeMotion = true;
    } else {
      camCur.theta = camTarget.theta;
      camCur.phi = camTarget.phi;
      camCur.distance = camTarget.distance;
      camCur.targetY = camTarget.targetY;
      camCur.targetZ = camTarget.targetZ;
    }

    // Apply aspect-aware framing so hands + cube never clip on narrow portrait phones
    const aspect = Math.max(0.55, Math.min(2.4, camera.aspect || 1));
    const portraitBoost = aspect < 1.15 ? (1.15 - aspect) * 5.4 : 0;
    const r = camCur.distance + portraitBoost;
    const sinPhi = Math.sin(camCur.phi);
    camera.position.set(
      r * sinPhi * Math.sin(camCur.theta),
      r * Math.cos(camCur.phi) + camCur.targetY,
      r * sinPhi * Math.cos(camCur.theta) + camCur.targetZ,
    );
    camera.lookAt(0, camCur.targetY, camCur.targetZ);

    // 2. Advance single deterministic timeline clock (forward or reverse)
    if (playing && timeline.totalMs > 0) {
      tMs += dtSec * 1000 * speed * playDirection;
      if (playDirection > 0 && tMs >= timeline.totalMs) {
        if (loop) {
          tMs = tMs % timeline.totalMs;
          activeMotion = true;
        } else {
          tMs = timeline.totalMs;
          playing = false;
          if (lastPlayingEmitted) {
            lastPlayingEmitted = false;
            params.onPlayingChange?.(false);
          }
        }
      } else if (playDirection < 0 && tMs <= 0) {
        if (loop) {
          tMs = timeline.totalMs + (tMs % timeline.totalMs);
          activeMotion = true;
        } else {
          tMs = 0;
          playing = false;
          if (lastPlayingEmitted) {
            lastPlayingEmitted = false;
            params.onPlayingChange?.(false);
          }
        }
      } else {
        activeMotion = true;
      }
    }

    // 3. Synchronously evaluate cube & both articulated 3D hands at exact tMs
    const sample = sampleTimelineAt(timeline, tMs, {reducedMotion});
    applySampleToScene(sample);
    emitSnapshotIfNeeded(sample, ts, !playing && !activeMotion);

    // 4. Render single unified scene
    renderer.render(scene, camera);
    if (!hasRenderedOnce) {
      hasRenderedOnce = true;
      params.onFirstRender?.();
    }

    const finishTick = () => {
      rendering = false;
      if (!disposed && (needsAnother || activeMotion || playing)) {
        needsAnother = false;
        scheduleRender();
      }
    };

    if (softwareGl) waitSoftwareSync(finishTick);
    else finishTick();
  };

  function scheduleRender() {
    if (disposed) return;
    if (rendering) {
      needsAnother = true;
    } else {
      rendering = true;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(drawFrame);
    }
  }

  scheduleRender();

  const resizeObserver = new ResizeObserver(() => {
    updateSize();
    scheduleRender();
  });
  resizeObserver.observe(container);

  const onContextLost = (ev: Event) => {
    ev.preventDefault();
    params.onContextLostError?.('3D graphics context paused. Tap Retry to restore.');
  };
  const onContextRestored = () => {
    params.onContextRestoredOk?.();
    scheduleRender();
  };
  domEl.addEventListener('webglcontextlost', onContextLost);
  domEl.addEventListener('webglcontextrestored', onContextRestored);

  return {
    setTimeline(nextTimeline, resetTime = true) {
      timeline = nextTimeline;
      lastArcCacheKey = '';
      if (resetTime) {
        tMs = 0;
        if (playing) setPlayingInternal(false);
      } else {
        tMs = clamp(tMs, 0, timeline.totalMs);
      }
      const s = sampleTimelineAt(timeline, tMs, {reducedMotion});
      applySampleToScene(s, true);
      emitSnapshotIfNeeded(s, performance.now(), true);
      scheduleRender();
    },
    seekToMs(nextTMs, pauseIfPlaying = false) {
      if (pauseIfPlaying && playing) setPlayingInternal(false);
      tMs = clamp(nextTMs, 0, timeline.totalMs);
      const s = sampleTimelineAt(timeline, tMs, {reducedMotion});
      applySampleToScene(s);
      emitSnapshotIfNeeded(s, performance.now(), true);
      scheduleRender();
    },
    setPlaying(next) {
      setPlayingInternal(next);
    },
    setDirection(nextDir) {
      if (playDirection === nextDir) return;
      playDirection = nextDir;
      params.onDirectionChange?.(playDirection);
      const s = sampleTimelineAt(timeline, tMs, {reducedMotion});
      emitSnapshotIfNeeded(s, performance.now(), true);
      scheduleRender();
    },
    setSpeed(nextSpeed) {
      speed = clamp(nextSpeed, 0.2, 1.5);
    },
    setLoop(nextLoop) {
      loop = nextLoop;
    },
    setHandsVisible(visible) {
      handsVisible = visible;
      hands.right.root.visible = visible;
      hands.left.root.visible = visible;
      scheduleRender();
    },
    setHandOpacity(nextOpacity) {
      handOpacity = clamp(nextOpacity, 0.18, 1);
      hands.setOpacity(handOpacity);
      scheduleRender();
    },
    setHandViewMode(mode) {
      hands.setViewMode(mode);
      scheduleRender();
    },
    setDominantHand(hand) {
      dominantHand = hand;
      lastArcCacheKey = '';
      const s = sampleTimelineAt(timeline, tMs, {reducedMotion});
      applySampleToScene(s);
      scheduleRender();
    },
    setPreviewGripId(nextGripId) {
      previewGripId = nextGripId;
      lastArcCacheKey = '';
      const s = sampleTimelineAt(timeline, tMs, {reducedMotion});
      applySampleToScene(s);
      scheduleRender();
    },
    setCameraMode(mode) {
      cameraMode = mode;
      if (mode !== 'free') {
        const spec = STUDIO_CAMERA_PRESETS[mode];
        camTarget.theta = spec.theta;
        camTarget.phi = spec.phi;
        camTarget.distance = spec.distance;
        camTarget.targetY = spec.targetY;
        camTarget.targetZ = spec.targetZ;
      }
      scheduleRender();
    },
    adjustZoom(delta) {
      camTarget.distance = clamp(camTarget.distance + delta, STUDIO_MIN_ZOOM, STUDIO_MAX_ZOOM);
      scheduleRender();
    },
    resetCamera() {
      const targetMode: Exclude<Studio3DCameraMode, 'free'> = cameraMode === 'free' ? 'tutor' : cameraMode;
      cameraMode = targetMode;
      params.onCameraModeChange?.(targetMode);
      const spec = STUDIO_CAMERA_PRESETS[targetMode];
      camTarget.theta = spec.theta;
      camTarget.phi = spec.phi;
      camTarget.distance = spec.distance;
      camTarget.targetY = spec.targetY;
      camTarget.targetZ = spec.targetZ;
      scheduleRender();
    },
    syncAppearance(nextSlot, nextCross, nextMask, nextAccent) {
      slot = nextSlot;
      crossColor = nextCross;
      maskingMode = nextMask;
      accentHex = nextAccent;
      arcMat.color.set(accentHex);
      arcMat.emissive.set(accentHex);
      contactRingMat.color.set(accentHex);
      const s = sampleTimelineAt(timeline, tMs, {reducedMotion});
      applySampleToScene(s, true);
      scheduleRender();
    },
    getCurrentTimeMs() {
      return tMs;
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fenceTimer);
      resizeObserver.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      domEl.removeEventListener('webglcontextlost', onContextLost);
      domEl.removeEventListener('webglcontextrestored', onContextRestored);

      if (arcTubeGeo) arcTubeGeo.dispose();
      arcConeGeo.dispose();
      arcMat.dispose();
      contactRingGeo.dispose();
      contactRingMat.dispose();
      shadowPlane.geometry.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      hands.dispose();
      cubeModel.dispose();
      envTarget?.dispose();
      scene.environment = null;
      scene.remove(hemiLight, keyLight, rimLight, underFill);
      renderer.dispose();
    },
  };
}
