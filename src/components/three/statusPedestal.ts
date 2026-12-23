import * as THREE from 'three';
import type {LearnStatus} from '../../types';

export interface StatusPedestalHandle {
  group: THREE.Group;
  update: (status: LearnStatus | undefined, isDark: boolean, dt: number, reducedMotion: boolean) => boolean;
  dispose: () => void;
}

interface PedestalTarget {
  shadowColor: string;
  shadowOpacity: number;
  shadowScale: number;
  padOpacity: number;
  padScale: number;
  haloOpacity: number;
  haloScale: number;
  ringMix: number; // 0 = neutral/none, 0.5 = amber pad, 1 = emerald showcase pedestal
}

function getPedestalTarget(status: LearnStatus | undefined, isDark: boolean): PedestalTarget {
  if (status === 'Not Learned') {
    return {
      shadowColor: isDark ? '#475569' : '#334155',
      shadowOpacity: isDark ? 0.52 : 0.36,
      shadowScale: 0.96,
      padOpacity: 0,
      padScale: 0.88,
      haloOpacity: isDark ? 0.22 : 0.14,
      haloScale: 0.92,
      ringMix: 0,
    };
  }
  if (status === 'Learning') {
    return {
      shadowColor: isDark ? '#92400e' : '#78350f',
      shadowOpacity: isDark ? 0.48 : 0.34,
      shadowScale: 1.0,
      padOpacity: isDark ? 0.92 : 0.86,
      padScale: 1.0,
      haloOpacity: isDark ? 0.55 : 0.44,
      haloScale: 1.0,
      ringMix: 0.5,
    };
  }
  if (status === 'Learned') {
    return {
      shadowColor: isDark ? '#065f46' : '#064e3b',
      shadowOpacity: isDark ? 0.44 : 0.32,
      shadowScale: 1.06,
      padOpacity: isDark ? 0.98 : 0.92,
      padScale: 1.08,
      haloOpacity: isDark ? 0.72 : 0.58,
      haloScale: 1.12,
      ringMix: 1,
    };
  }
  // Neutral default (Trainer, Practice, Home, Hand Rig views)
  return {
    shadowColor: '#000000',
    shadowOpacity: 0.34,
    shadowScale: 1.0,
    padOpacity: 0,
    padScale: 0.92,
    haloOpacity: 0,
    haloScale: 0.92,
    ringMix: 0,
  };
}

function createSoftShadowMask(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Pure white RGB with soft radial alpha so material.color cleanly tints the shadow
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.42)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.5);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.18)');
    grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.05)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLearningPadTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Soft glowing inner amber pad
    const inner = ctx.createRadialGradient(c, c, size * 0.04, c, c, size * 0.38);
    inner.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    inner.addColorStop(0.72, 'rgba(255, 255, 255, 0.10)');
    inner.addColorStop(0.94, 'rgba(255, 255, 255, 0.28)');
    inner.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Soft bloom halo behind the ring
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 24;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.85)';
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.365, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Crisp luminous floating ring edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.365, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShowcasePedestalTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Showcase glowing glass-like disc pad directly beneath cube
    const inner = ctx.createRadialGradient(c, c, size * 0.04, c, c, size * 0.40);
    inner.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    inner.addColorStop(0.58, 'rgba(255, 255, 255, 0.16)');
    inner.addColorStop(0.86, 'rgba(255, 255, 255, 0.26)');
    inner.addColorStop(0.96, 'rgba(255, 255, 255, 0.42)');
    inner.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.40, 0, Math.PI * 2);
    ctx.fill();

    // Outer subtle halo tier
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Primary beveled showcase ring glow
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 22;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.37, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Crisp inner showcase rim
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.37, 0, Math.PI * 2);
    ctx.stroke();

    // Fine inner ring accent for pedestal depth
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.315, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStatusPedestal(
  initialStatus: LearnStatus | undefined,
  initialDark: boolean,
): StatusPedestalHandle {
  const group = new THREE.Group();
  group.renderOrder = -10;

  const shadowTex = createSoftShadowMask();
  const haloTex = createFloorHaloTexture();
  const learningPadTex = createLearningPadTexture();
  const showcasePadTex = createShowcasePedestalTexture();

  const init = getPedestalTarget(initialStatus, initialDark);

  // Soft wide color-coded ambient floor wash (renders lowest)
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: new THREE.Color(
      initialStatus === 'Learned'
        ? initialDark ? '#34d399' : '#10b981'
        : initialStatus === 'Learning'
          ? initialDark ? '#fbbf24' : '#f59e0b'
          : '#64748b',
    ),
    transparent: true,
    depthWrite: false,
    opacity: init.haloOpacity,
    side: THREE.FrontSide,
  });
  const haloGeo = new THREE.PlaneGeometry(5.6, 5.6);
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = -2.04;
  haloMesh.renderOrder = -12;
  haloMesh.scale.setScalar(init.haloScale);
  group.add(haloMesh);

  // Floating contact shadow plane directly beneath the cube
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    color: new THREE.Color(init.shadowColor),
    transparent: true,
    depthWrite: false,
    opacity: init.shadowOpacity,
    side: THREE.FrontSide,
  });
  const shadowGeo = new THREE.PlaneGeometry(3.85, 3.85);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = -2.02;
  shadowMesh.renderOrder = -11;
  shadowMesh.scale.setScalar(init.shadowScale);
  group.add(shadowMesh);

  // Learning glowing amber ring/pad
  const learningMat = new THREE.MeshBasicMaterial({
    map: learningPadTex,
    color: new THREE.Color(initialDark ? '#fbbf24' : '#d97706'),
    transparent: true,
    depthWrite: false,
    opacity: initialStatus === 'Learning' ? init.padOpacity : 0,
    side: THREE.FrontSide,
  });
  const learningGeo = new THREE.PlaneGeometry(4.55, 4.55);
  const learningMesh = new THREE.Mesh(learningGeo, learningMat);
  learningMesh.rotation.x = -Math.PI / 2;
  learningMesh.position.y = -2.005;
  learningMesh.renderOrder = -10;
  learningMesh.scale.setScalar(init.padScale);
  group.add(learningMesh);

  // Learned emerald showcase halo pad
  const learnedMat = new THREE.MeshBasicMaterial({
    map: showcasePadTex,
    color: new THREE.Color(initialDark ? '#34d399' : '#059669'),
    transparent: true,
    depthWrite: false,
    opacity: initialStatus === 'Learned' ? init.padOpacity : 0,
    side: THREE.FrontSide,
  });
  const learnedGeo = new THREE.PlaneGeometry(4.75, 4.75);
  const learnedMesh = new THREE.Mesh(learnedGeo, learnedMat);
  learnedMesh.rotation.x = -Math.PI / 2;
  learnedMesh.position.y = -2.0;
  learnedMesh.renderOrder = -9;
  learnedMesh.scale.setScalar(init.padScale);
  group.add(learnedMesh);

  const tmpShadowCol = new THREE.Color();
  const tmpHaloCol = new THREE.Color();
  const tmpLearnCol = new THREE.Color();
  const tmpMasterCol = new THREE.Color();

  const update = (
    status: LearnStatus | undefined,
    isDark: boolean,
    dt: number,
    reducedMotion: boolean,
  ): boolean => {
    const tgt = getPedestalTarget(status, isDark);
    const k = reducedMotion ? 1 : 1 - Math.exp(-10 * Math.max(0.001, dt));

    tmpShadowCol.set(tgt.shadowColor);
    const haloHex =
      status === 'Learned'
        ? isDark ? '#34d399' : '#10b981'
        : status === 'Learning'
          ? isDark ? '#fbbf24' : '#f59e0b'
          : isDark ? '#64748b' : '#475569';
    tmpHaloCol.set(haloHex);
    tmpLearnCol.set(isDark ? '#fbbf24' : '#d97706');
    tmpMasterCol.set(isDark ? '#34d399' : '#059669');

    const targetLearningOpacity = status === 'Learning' ? tgt.padOpacity : 0;
    const targetLearnedOpacity = status === 'Learned' ? tgt.padOpacity : 0;

    shadowMat.color.lerp(tmpShadowCol, k);
    haloMat.color.lerp(tmpHaloCol, k);
    learningMat.color.lerp(tmpLearnCol, k);
    learnedMat.color.lerp(tmpMasterCol, k);

    shadowMat.opacity += (tgt.shadowOpacity - shadowMat.opacity) * k;
    haloMat.opacity += (tgt.haloOpacity - haloMat.opacity) * k;
    learningMat.opacity += (targetLearningOpacity - learningMat.opacity) * k;
    learnedMat.opacity += (targetLearnedOpacity - learnedMat.opacity) * k;

    const nextShadowScale = shadowMesh.scale.x + (tgt.shadowScale - shadowMesh.scale.x) * k;
    shadowMesh.scale.setScalar(nextShadowScale);

    const nextHaloScale = haloMesh.scale.x + (tgt.haloScale - haloMesh.scale.x) * k;
    haloMesh.scale.setScalar(nextHaloScale);

    const learningScaleTgt = status === 'Learning' ? tgt.padScale : 0.88;
    const nextLearningScale = learningMesh.scale.x + (learningScaleTgt - learningMesh.scale.x) * k;
    learningMesh.scale.setScalar(nextLearningScale);

    const learnedScaleTgt = status === 'Learned' ? tgt.padScale : 0.9;
    const nextLearnedScale = learnedMesh.scale.x + (learnedScaleTgt - learnedMesh.scale.x) * k;
    learnedMesh.scale.setScalar(nextLearnedScale);

    learningMesh.visible = learningMat.opacity > 0.005;
    learnedMesh.visible = learnedMat.opacity > 0.005;
    haloMesh.visible = haloMat.opacity > 0.005;

    if (reducedMotion) {
      shadowMat.color.copy(tmpShadowCol);
      haloMat.color.copy(tmpHaloCol);
      learningMat.color.copy(tmpLearnCol);
      learnedMat.color.copy(tmpMasterCol);
      shadowMat.opacity = tgt.shadowOpacity;
      haloMat.opacity = tgt.haloOpacity;
      learningMat.opacity = targetLearningOpacity;
      learnedMat.opacity = targetLearnedOpacity;
      shadowMesh.scale.setScalar(tgt.shadowScale);
      haloMesh.scale.setScalar(tgt.haloScale);
      learningMesh.scale.setScalar(learningScaleTgt);
      learnedMesh.scale.setScalar(learnedScaleTgt);
      return false;
    }

    const settling =
      Math.abs(tgt.shadowOpacity - shadowMat.opacity) > 0.004 ||
      Math.abs(tgt.haloOpacity - haloMat.opacity) > 0.004 ||
      Math.abs(targetLearningOpacity - learningMat.opacity) > 0.004 ||
      Math.abs(targetLearnedOpacity - learnedMat.opacity) > 0.004 ||
      Math.abs(tgt.shadowScale - shadowMesh.scale.x) > 0.003 ||
      Math.abs(tgt.haloScale - haloMesh.scale.x) > 0.003 ||
      Math.abs(learningScaleTgt - learningMesh.scale.x) > 0.003 ||
      Math.abs(learnedScaleTgt - learnedMesh.scale.x) > 0.003;

    if (!settling) {
      shadowMat.color.copy(tmpShadowCol);
      haloMat.color.copy(tmpHaloCol);
      shadowMat.opacity = tgt.shadowOpacity;
      haloMat.opacity = tgt.haloOpacity;
      learningMat.opacity = targetLearningOpacity;
      learnedMat.opacity = targetLearnedOpacity;
      learningMesh.visible = learningMat.opacity > 0.005;
      learnedMesh.visible = learnedMat.opacity > 0.005;
      haloMesh.visible = haloMat.opacity > 0.005;
    }

    return settling;
  };

  const dispose = () => {
    haloGeo.dispose();
    haloMat.dispose();
    haloTex.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    shadowTex.dispose();
    learningGeo.dispose();
    learningMat.dispose();
    learningPadTex.dispose();
    learnedGeo.dispose();
    learnedMat.dispose();
    showcasePadTex.dispose();
  };

  return {group, update, dispose};
}
