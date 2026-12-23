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
const thumbCache = new Map<string, string>();
let sharedRig: SharedThumbnailRig | null = null;
let webglDisabled = false;
const renderQueue: Array<() => void> = [];
let queueScheduled = false;

function getSharedRig(): SharedThumbnailRig | null {
  if (webglDisabled) return null;
  if (sharedRig) return sharedRig;
  try {
    const soft = isSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !soft,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(160, 160, false);
    renderer.setPixelRatio(soft ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    const cleanupEnv = setupLighting(scene);
    const model = createCubeModel();
    scene.add(model.cubeRoot);

    sharedRig = {renderer, scene, camera, model, cleanupEnv};
    return sharedRig;
  } catch {
    webglDisabled = true;
    return null;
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
  const url = rig.renderer.domElement.toDataURL('image/png');
  if (thumbCache.size >= THUMB_CACHE_MAX) {
    const oldest = thumbCache.keys().next().value;
    if (oldest !== undefined) thumbCache.delete(oldest);
  }
  thumbCache.set(key, url);
  return url;
}

function enqueueThumbTask(task: () => void): void {
  renderQueue.push(task);
  if (queueScheduled) return;
  queueScheduled = true;
  const step = () => {
    for (let i = 0; i < 5 && renderQueue.length > 0; i++) {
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
    const hit = thumbCache.get(key);
    if (hit) {
      setSrc(hit);
      return;
    }
    enqueueThumbTask(() => {
      if (!active) return;
      const generated = renderThumbSync(caseNo, setup, slot, crossColor, maskingMode, focusSlots);
      if (active && generated) setSrc(generated);
    });
    return () => {
      active = false;
    };
  }, [key, caseNo, setup, slot, crossColor, maskingMode]);

  if (!src) {
    return (
      <div
        className={`${className} t-well flex items-center justify-center text-[10px] font-mono t-muted`}
        aria-hidden="true"
      >
        3D
      </div>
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
