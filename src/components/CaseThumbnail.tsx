import {useEffect, useState} from 'react';
import * as THREE from 'three';
import {applyMoves, createSolvedCube, getDefaultOrbit, tokenizeMoves} from '../domain/cube';
import type {CrossColor, MaskingMode, SlotName} from '../types';
import {createCubeModel, isSoftwareGl, setupLighting, type CubeModelHandle} from './three/cubeModel';

interface SharedThumbnailRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  model: CubeModelHandle;
  cleanupEnv: () => void;
}

const THUMB_CACHE_MAX = 240;
const THUMB_SIZE = 160;
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_DELAY_MS = 180;
const thumbCache = new Map<string, string>();
let sharedRig: SharedThumbnailRig | null = null;
let lastInitFailureTs = 0;
let renderQueue: Array<() => void> = [];
let queueScheduled = false;

function disposeSharedRig(): void {
  if (!sharedRig) return;
  const rig = sharedRig;
  sharedRig = null;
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

function getSharedRig(): SharedThumbnailRig | null {
  if (sharedRig) {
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
    renderer.toneMapping = THREE.NoToneMapping;

    renderer.domElement.addEventListener(
      'webglcontextlost',
      ev => {
        ev.preventDefault();
        disposeSharedRig();
      },
      false,
    );

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    const cleanupEnv = setupLighting(scene);
    const model = createCubeModel();
    scene.add(model.cubeRoot);

    sharedRig = {renderer, scene, camera, model, cleanupEnv};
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
    const patch = 16;
    const buf = new Uint8Array(patch * patch * 4);
    gl.readPixels(Math.floor((w - patch) / 2), Math.floor((h - patch) / 2), patch, patch, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    for (let i = 3; i < buf.length; i += 4) {
      if (buf[i] > 8) return true;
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
  focusSlots?: SlotName[],
): string {
  const focusKey = focusSlots && focusSlots.length > 0 ? focusSlots.slice().sort().join(',') : '';
  return `v10|${caseNo}|${setup}|${slot}|${crossColor}|${maskingMode}|${focusKey}`;
}

function renderThumbSync(
  caseNo: number | string,
  setup: string,
  slot: SlotName,
  crossColor: CrossColor,
  maskingMode: MaskingMode,
  focusSlots?: SlotName[],
): string | null {
  const key = getThumbKey(caseNo, setup, slot, crossColor, maskingMode, focusSlots);
  const cached = thumbCache.get(key);
  if (cached) return cached;

  const rig = getSharedRig();
  if (!rig) return null;

  try {
    const gl = rig.renderer.getContext();
    if (!gl || gl.isContextLost()) {
      disposeSharedRig();
      return null;
    }

    const state = applyMoves(createSolvedCube(), tokenizeMoves(setup));
    rig.model.resetCubieTransforms();
    rig.model.syncState(state, slot, crossColor, maskingMode, focusSlots);
    const {theta, phi} = getDefaultOrbit(slot);
    const dist = 9.8;
    rig.camera.position.set(
      dist * Math.sin(phi) * Math.sin(theta),
      dist * Math.cos(phi),
      dist * Math.sin(phi) * Math.cos(theta),
    );
    rig.camera.lookAt(0, 0, 0);
    rig.renderer.render(rig.scene, rig.camera);

    if (gl.isContextLost() || !hasVisiblePixels(gl)) {
      if (gl.isContextLost()) disposeSharedRig();
      return null;
    }

    const url = rig.renderer.domElement.toDataURL('image/png');
    if (!url || !url.startsWith('data:image/png;base64,')) return null;

    if (thumbCache.size >= THUMB_CACHE_MAX) {
      const oldest = thumbCache.keys().next().value;
      if (oldest !== undefined) thumbCache.delete(oldest);
    }
    thumbCache.set(key, url);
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
    for (let i = 0; i < 8 && renderQueue.length > 0; i++) {
      renderQueue.shift()?.();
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
  const key = getThumbKey(caseNo, setup, slot, crossColor, maskingMode, focusSlots);
  const [src, setSrc] = useState<string | null>(() => thumbCache.get(key) ?? null);

  useEffect(() => {
    let active = true;
    let retryTimer: number | null = null;
    const hit = thumbCache.get(key);
    if (hit) {
      setSrc(hit);
      return;
    }
    setSrc(null);

    const attempt = (triesLeft: number) => {
      enqueueThumbTask(() => {
        if (!active) return;
        const generated = renderThumbSync(caseNo, setup, slot, crossColor, maskingMode, focusSlots);
        if (!active) return;
        if (generated) {
          setSrc(generated);
        } else if (triesLeft > 0) {
          retryTimer = window.setTimeout(() => {
            if (active) attempt(triesLeft - 1);
          }, RETRY_DELAY_MS);
        }
      });
    };

    attempt(MAX_RETRY_ATTEMPTS);

    return () => {
      active = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [key, caseNo, setup, slot, crossColor, maskingMode]);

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
