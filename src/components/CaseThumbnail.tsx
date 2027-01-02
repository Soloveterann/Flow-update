import {useEffect, useState} from 'react';
import * as THREE from 'three';
import {
  applyMoves,
  createSolvedCube,
  getDefaultOrbit,
  resolveStickerVisual,
  stickerToGrid,
  tokenizeMoves,
  type CubeStickerMap,
} from '../domain/cube';
import {
  DEFAULT_INTERNALS_COLOR,
  DEFAULT_MAGNET_COLOR,
  shiftHexBrightness,
} from '../domain/cubeAppearance';
import {useCubeAppearance} from '../state/CubeStyleContext';
import type {CrossColor, CubeStyle, FaceId, MaskingMode, SlotName} from '../types';
import {createCubeModel, isSoftwareGl, setupLighting, type CubeModelHandle} from './three/cubeModel';

interface SharedThumbnailRig {
  cubeStyle: CubeStyle;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  model: CubeModelHandle;
  cleanupEnv: () => void;
  onContextRestored: () => void;
}

const THUMB_CACHE_MAX = 240;
const THUMB_SIZE = 160;
const RETRY_DELAYS_MS = [180, 450, 1000, 2000];
const CAMERA_FOV_DEG = 34;
const CAMERA_DIST = 9.8;

const thumbCache3d = new Map<string, string>();
const thumbCache2d = new Map<string, string>();
const recoveryListeners = new Set<() => void>();

let sharedRig: SharedThumbnailRig | null = null;
let lastInitFailureTs = 0;
let renderQueue: Array<() => void> = [];
let queueScheduled = false;
let visibilityBound = false;

function setBoundedCache(cache: Map<string, string>, key: string, value: string): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= THUMB_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function notifyRecoveryListeners(): void {
  for (const listener of recoveryListeners) {
    listener();
  }
}

function ensureVisibilityListener(): void {
  if (visibilityBound || typeof document === 'undefined') return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      lastInitFailureTs = 0;
      notifyRecoveryListeners();
    }
  });
}

function disposeSharedRig(): void {
  if (!sharedRig) return;
  const rig = sharedRig;
  sharedRig = null;
  try {
    rig.renderer.domElement.removeEventListener('webglcontextrestored', rig.onContextRestored);
  } catch {
    // ignore cleanup error on lost context
  }
  try {
    rig.model.dispose();
  } catch {
    // ignore disposal error on lost context
  }
  try {
    rig.cleanupEnv();
  } catch {
    // ignore disposal error on lost context
  }
  try {
    rig.renderer.dispose();
  } catch {
    // ignore disposal error on lost context
  }
}

function getSharedRig(cubeStyle: CubeStyle): SharedThumbnailRig | null {
  if (sharedRig) {
    if (sharedRig.cubeStyle !== cubeStyle) {
      disposeSharedRig();
    } else {
      try {
        const gl = sharedRig.renderer.getContext();
        if (!gl || gl.isContextLost()) {
          disposeSharedRig();
        } else {
          return sharedRig;
        }
      } catch {
        disposeSharedRig();
      }
    }
  }

  // Brief cooldown after an init error so navigation transitions can release old contexts
  if (Date.now() - lastInitFailureTs < 120) return null;

  try {
    const soft = isSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !soft,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
    renderer.setPixelRatio(soft ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = cubeStyle === 'realistic' ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = cubeStyle === 'realistic' ? 1.0 : 1;

    const onContextRestored = () => {
      lastInitFailureTs = 0;
      notifyRecoveryListeners();
    };

    renderer.domElement.addEventListener(
      'webglcontextlost',
      ev => {
        ev.preventDefault();
        disposeSharedRig();
      },
      false,
    );
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 40);
    const cleanupEnv = setupLighting(scene, cubeStyle, renderer);
    const model = createCubeModel(cubeStyle);
    scene.add(model.cubeRoot);

    sharedRig = {cubeStyle, renderer, scene, camera, model, cleanupEnv, onContextRestored};
    return sharedRig;
  } catch {
    lastInitFailureTs = Date.now();
    return null;
  }
}

function hasVisiblePixels(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    if (w < 16 || h < 16) return false;
    const patch = 12;
    const buf = new Uint8Array(patch * patch * 4);
    const coords: Array<[number, number]> = [
      [Math.floor((w - patch) / 2), Math.floor((h - patch) / 2)],
      [Math.floor(w * 0.35 - patch / 2), Math.floor(h * 0.35 - patch / 2)],
      [Math.floor(w * 0.65 - patch / 2), Math.floor(h * 0.65 - patch / 2)],
    ];
    for (const [x, y] of coords) {
      gl.readPixels(
        Math.max(0, Math.min(w - patch, x)),
        Math.max(0, Math.min(h - patch, y)),
        patch,
        patch,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        buf,
      );
      for (let i = 3; i < buf.length; i += 4) {
        if (buf[i] > 8) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function getThumbKey(
  caseNo: number | string,
  setup: string,
  slot: SlotName,
  crossColor: CrossColor,
  maskingMode: MaskingMode,
  cubeStyle: CubeStyle,
  internalsColor: string,
  magnetColor: string,
  focusSlots?: SlotName[],
): string {
  const focusKey = focusSlots && focusSlots.length > 0 ? focusSlots.slice().sort().join(',') : '';
  return `v18|${cubeStyle}|${internalsColor}|${magnetColor}|${caseNo}|${setup}|${slot}|${crossColor}|${maskingMode}|${focusKey}`;
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

type Vec3 = [number, number, number];

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function norm3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function stickerCorners3d(face: FaceId, index: number, inset: number): Vec3[] {
  const {p} = stickerToGrid(face, index);
  const [x, y, z] = p;
  const lo = -0.5 + inset;
  const hi = 0.5 - inset;
  switch (face) {
    case 'U':
      return [
        [x + lo, 1.5, z + lo],
        [x + hi, 1.5, z + lo],
        [x + hi, 1.5, z + hi],
        [x + lo, 1.5, z + hi],
      ];
    case 'F':
      return [
        [x + lo, y + hi, 1.5],
        [x + hi, y + hi, 1.5],
        [x + hi, y + lo, 1.5],
        [x + lo, y + lo, 1.5],
      ];
    case 'R':
      return [
        [1.5, y + hi, z + hi],
        [1.5, y + hi, z + lo],
        [1.5, y + lo, z + lo],
        [1.5, y + lo, z + hi],
      ];
    case 'L':
      return [
        [-1.5, y + hi, z + lo],
        [-1.5, y + hi, z + hi],
        [-1.5, y + lo, z + hi],
        [-1.5, y + lo, z + lo],
      ];
    case 'B':
      return [
        [x + hi, y + hi, -1.5],
        [x + lo, y + hi, -1.5],
        [x + lo, y + lo, -1.5],
        [x + hi, y + lo, -1.5],
      ];
    case 'D':
      return [
        [x + lo, -1.5, z + hi],
        [x + hi, -1.5, z + hi],
        [x + hi, -1.5, z + lo],
        [x + lo, -1.5, z + lo],
      ];
  }
}

function facePlaneCorners3d(face: FaceId): Vec3[] {
  switch (face) {
    case 'U':
      return [
        [-1.5, 1.5, -1.5],
        [1.5, 1.5, -1.5],
        [1.5, 1.5, 1.5],
        [-1.5, 1.5, 1.5],
      ];
    case 'F':
      return [
        [-1.5, 1.5, 1.5],
        [1.5, 1.5, 1.5],
        [1.5, -1.5, 1.5],
        [-1.5, -1.5, 1.5],
      ];
    case 'R':
      return [
        [1.5, 1.5, 1.5],
        [1.5, 1.5, -1.5],
        [1.5, -1.5, -1.5],
        [1.5, -1.5, 1.5],
      ];
    case 'L':
      return [
        [-1.5, 1.5, -1.5],
        [-1.5, 1.5, 1.5],
        [-1.5, -1.5, 1.5],
        [-1.5, -1.5, -1.5],
      ];
    case 'B':
      return [
        [1.5, 1.5, -1.5],
        [-1.5, 1.5, -1.5],
        [-1.5, -1.5, -1.5],
        [1.5, -1.5, -1.5],
      ];
    case 'D':
      return [
        [-1.5, -1.5, 1.5],
        [1.5, -1.5, 1.5],
        [1.5, -1.5, -1.5],
        [-1.5, -1.5, -1.5],
      ];
  }
}

const FACE_SHADE: Record<FaceId, number> = {
  U: 1,
  F: 0.94,
  R: 0.87,
  L: 0.89,
  B: 0.84,
  D: 0.8,
};

function renderThumb2dFallback(
  caseNo: number | string,
  setup: string,
  slot: SlotName,
  crossColor: CrossColor,
  maskingMode: MaskingMode,
  focusSlots?: SlotName[],
  internalsColor: string = DEFAULT_INTERNALS_COLOR,
  magnetColor: string = DEFAULT_MAGNET_COLOR,
): string | null {
  const key = getThumbKey(caseNo, setup, slot, crossColor, maskingMode, 'flat', internalsColor, magnetColor, focusSlots);
  const cached = thumbCache2d.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') return null;

  try {
    const size = THUMB_SIZE;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const {theta, phi} = getDefaultOrbit(slot);
    const camPos: Vec3 = [
      CAMERA_DIST * Math.sin(phi) * Math.sin(theta),
      CAMERA_DIST * Math.cos(phi),
      CAMERA_DIST * Math.sin(phi) * Math.cos(theta),
    ];
    const forward = norm3(sub3([0, 0, 0], camPos));
    const right = norm3(cross3(forward, [0, 1, 0]));
    const up = cross3(right, forward);
    const f = (size * 0.5) / Math.tan(((CAMERA_FOV_DEG * Math.PI) / 180) * 0.5);

    const project = (p: Vec3): [number, number] => {
      const rel = sub3(p, camPos);
      const zCam = dot3(rel, forward);
      const xCam = dot3(rel, right);
      const yCam = dot3(rel, up);
      return [size * 0.5 + (xCam / zCam) * f, size * 0.5 - (yCam / zCam) * f];
    };

    const drawQuad = (pts: Vec3[], fill: string, stroke?: string, lineWidth = 1) => {
      const projected = pts.map(project);
      ctx.beginPath();
      ctx.moveTo(projected[0][0], projected[0][1]);
      for (let i = 1; i < projected.length; i++) {
        ctx.lineTo(projected[i][0], projected[i][1]);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    };

    const cubeState: CubeStickerMap = applyMoves(createSolvedCube(), tokenizeMoves(setup));
    const visibleFaces: Array<{face: FaceId; normal: Vec3}> = (
      [
        {face: 'U', normal: [0, 1, 0]},
        {face: 'D', normal: [0, -1, 0]},
        {face: 'F', normal: [0, 0, 1]},
        {face: 'B', normal: [0, 0, -1]},
        {face: 'R', normal: [1, 0, 0]},
        {face: 'L', normal: [-1, 0, 0]},
      ] as Array<{face: FaceId; normal: Vec3}>
    ).filter(entry => dot3(entry.normal, camPos) > 0);

    const backingStroke = shiftHexBrightness(internalsColor, 0.9);
    for (const {face} of visibleFaces) {
      drawQuad(facePlaneCorners3d(face), internalsColor, backingStroke, 2.2);
      for (let i = 0; i < 9; i++) {
        const identity = cubeState[`${face}:${i}`];
        if (!identity) continue;
        const vis = resolveStickerVisual(identity, slot, crossColor, maskingMode, focusSlots);
        const shade = vis.dimmed ? FACE_SHADE[face] * 0.96 : FACE_SHADE[face];
        const fill = shadeHex(vis.color, shade);
        const corners = stickerCorners3d(face, i, 0.036);
        drawQuad(corners, fill, 'rgba(30, 34, 42, 0.2)', 0.65);
      }
    }

    const url = canvas.toDataURL('image/png');
    if (!url || !url.startsWith('data:image/png;base64,')) return null;
    setBoundedCache(thumbCache2d, key, url);
    return url;
  } catch {
    return null;
  }
}

function renderThumbSync(
  caseNo: number | string,
  setup: string,
  slot: SlotName,
  crossColor: CrossColor,
  maskingMode: MaskingMode,
  cubeStyle: CubeStyle,
  internalsColor: string,
  magnetColor: string,
  focusSlots?: SlotName[],
): string | null {
  const key = getThumbKey(caseNo, setup, slot, crossColor, maskingMode, cubeStyle, internalsColor, magnetColor, focusSlots);
  const cached = thumbCache3d.get(key);
  if (cached) return cached;

  const rig = getSharedRig(cubeStyle);
  if (!rig) return null;

  try {
    const gl = rig.renderer.getContext();
    if (!gl || gl.isContextLost()) {
      disposeSharedRig();
      return null;
    }

    const state = applyMoves(createSolvedCube(), tokenizeMoves(setup));
    rig.model.resetCubieTransforms();
    rig.model.setAppearance({internalsColor, magnetColor});
    rig.model.syncState(state, slot, crossColor, maskingMode, focusSlots);
    const {theta, phi} = getDefaultOrbit(slot);
    rig.camera.position.set(
      CAMERA_DIST * Math.sin(phi) * Math.sin(theta),
      CAMERA_DIST * Math.cos(phi),
      CAMERA_DIST * Math.sin(phi) * Math.cos(theta),
    );
    rig.camera.lookAt(0, 0, 0);
    rig.renderer.render(rig.scene, rig.camera);

    if (gl.isContextLost() || !hasVisiblePixels(gl)) {
      if (gl.isContextLost()) disposeSharedRig();
      return null;
    }

    const url = rig.renderer.domElement.toDataURL('image/png');
    if (!url || !url.startsWith('data:image/png;base64,')) return null;

    setBoundedCache(thumbCache3d, key, url);
    return url;
  } catch {
    disposeSharedRig();
    return null;
  }
}

function enqueueThumbTask(task: () => void): void {
  renderQueue.push(task);
  if (queueScheduled) return;
  queueScheduled = true;
  const step = () => {
    const start = performance.now();
    let count = 0;
    while (count < 3 && renderQueue.length > 0) {
      renderQueue.shift()?.();
      count += 1;
      if (performance.now() - start > 10) break;
    }
    if (renderQueue.length > 0) {
      window.requestAnimationFrame(step);
    } else {
      queueScheduled = false;
    }
  };
  window.requestAnimationFrame(step);
}

export interface CaseThumbnailProps {
  caseNo: number | string;
  setup: string;
  slot: SlotName;
  crossColor: CrossColor;
  maskingMode: MaskingMode;
  focusSlots?: SlotName[];
  className?: string;
  label?: string;
}

export function CaseThumbnail({
  caseNo,
  setup,
  slot,
  crossColor,
  maskingMode,
  focusSlots,
  className = 'w-16 h-16',
  label,
}: CaseThumbnailProps) {
  const {cubeStyle, internalsColor, magnetColor} = useCubeAppearance();
  const focusSlotsKey = focusSlots && focusSlots.length > 0 ? focusSlots.slice().sort().join(',') : '';
  const key = getThumbKey(caseNo, setup, slot, crossColor, maskingMode, cubeStyle, internalsColor, magnetColor, focusSlots);
  const [src, setSrc] = useState<string | null>(() => thumbCache3d.get(key) ?? thumbCache2d.get(key) ?? null);

  useEffect(() => {
    ensureVisibilityListener();
    let active = true;
    let retryTimer: number | null = null;
    let fallbackShown = false;

    const hit3d = thumbCache3d.get(key);
    if (hit3d) {
      setSrc(hit3d);
      return;
    }

    const hit2d = thumbCache2d.get(key);
    if (hit2d) {
      fallbackShown = true;
      setSrc(hit2d);
    }

    const clearRetry = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const showFallbackOnce = () => {
      if (!active || fallbackShown) return;
      const fallbackUrl = renderThumb2dFallback(
        caseNo,
        setup,
        slot,
        crossColor,
        maskingMode,
        focusSlots,
        internalsColor,
        magnetColor,
      );
      if (fallbackUrl && active) {
        fallbackShown = true;
        setSrc(fallbackUrl);
      }
    };

    // CPU rendering a WebGL context per grid is costly. Keep the simulated sticker projection.
    if (isSoftwareGl()) {
      showFallbackOnce();
      return;
    }

    const attempt = (attemptIdx: number) => {
      enqueueThumbTask(() => {
        if (!active) return;
        const generated = renderThumbSync(
          caseNo,
          setup,
          slot,
          crossColor,
          maskingMode,
          cubeStyle,
          internalsColor,
          magnetColor,
          focusSlots,
        );
        if (!active) return;
        if (generated) {
          clearRetry();
          setSrc(generated);
          return;
        }
        // Immediately render an accurate 2D isometric cube so the card is never stuck blank.
        showFallbackOnce();
        if (attemptIdx < RETRY_DELAYS_MS.length) {
          clearRetry();
          retryTimer = window.setTimeout(() => {
            if (active) attempt(attemptIdx + 1);
          }, RETRY_DELAYS_MS[attemptIdx]);
        }
      });
    };

    const onRecover = () => {
      if (!active || thumbCache3d.has(key)) return;
      attempt(0);
    };
    recoveryListeners.add(onRecover);

    attempt(0);

    return () => {
      active = false;
      clearRetry();
      recoveryListeners.delete(onRecover);
    };
  }, [key, caseNo, setup, slot, crossColor, maskingMode, cubeStyle, internalsColor, magnetColor, focusSlotsKey]);

  if (!src) {
    return (
      <div
        className={`${className} t-well rounded-lg`}
        aria-hidden="true"
      />
    );
  }

  return (
    <img
      src={src}
      alt={`${label || `F2L-${caseNo}`} ${slot} preview`}
      referrerPolicy="no-referrer"
      className={`${className} object-contain select-none pointer-events-none`}
    />
  );
}
