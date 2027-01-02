import * as THREE from 'three';
import type {LearnStatus} from '../../types';

export interface StatusPedestalHandle {
  group: THREE.Group;
  update: (status: LearnStatus | undefined, isDark: boolean, dt: number, reducedMotion: boolean) => boolean;
  dispose: () => void;
}

interface PedestalTarget {
  hasDisk: boolean;
  shadowColor: string;
  shadowOpacity: number;
  shadowScale: number;
  haloColor: string;
  haloOpacity: number;
  haloScale: number;
  glassColor: string;
  glassEmissive: string;
  glassOpacity: number;
  bandColor: string;
  bandOpacity: number;
  rimColor: string;
  rimOpacity: number;
  diskScale: number;
  notLearnedPadOpacity: number;
  learningPadOpacity: number;
  learnedPadOpacity: number;
  outerRingOpacity: number;
}

function getPedestalTarget(status: LearnStatus | undefined, isDark: boolean): PedestalTarget {
  if (status === 'Not Learned') {
    return {
      hasDisk: true,
      shadowColor: isDark ? '#0f172a' : '#334155',
      shadowOpacity: isDark ? 0.56 : 0.32,
      shadowScale: 0.98,
      haloColor: isDark ? '#64748b' : '#94a3b8',
      haloOpacity: isDark ? 0.24 : 0.18,
      haloScale: 0.94,
      glassColor: isDark ? '#64748b' : '#cbd5e1',
      glassEmissive: isDark ? '#475569' : '#94a3b8',
      glassOpacity: isDark ? 0.42 : 0.46,
      bandColor: isDark ? '#94a3b8' : '#64748b',
      bandOpacity: isDark ? 0.24 : 0.26,
      rimColor: isDark ? '#cbd5e1' : '#64748b',
      rimOpacity: isDark ? 0.72 : 0.68,
      diskScale: 0.96,
      notLearnedPadOpacity: isDark ? 0.68 : 0.58,
      learningPadOpacity: 0,
      learnedPadOpacity: 0,
      outerRingOpacity: 0,
    };
  }
  if (status === 'Learning') {
    return {
      hasDisk: true,
      shadowColor: isDark ? '#78350f' : '#78350f',
      shadowOpacity: isDark ? 0.52 : 0.32,
      shadowScale: 1.02,
      haloColor: isDark ? '#fbbf24' : '#f59e0b',
      haloOpacity: isDark ? 0.48 : 0.34,
      haloScale: 1.02,
      glassColor: isDark ? '#92400e' : '#fde68a',
      glassEmissive: isDark ? '#d97706' : '#f59e0b',
      glassOpacity: isDark ? 0.46 : 0.48,
      bandColor: isDark ? '#fbbf24' : '#d97706',
      bandOpacity: isDark ? 0.32 : 0.28,
      rimColor: isDark ? '#fde68a' : '#d97706',
      rimOpacity: isDark ? 0.88 : 0.82,
      diskScale: 1.0,
      notLearnedPadOpacity: 0,
      learningPadOpacity: isDark ? 0.88 : 0.82,
      learnedPadOpacity: 0,
      outerRingOpacity: 0,
    };
  }
  if (status === 'Learned') {
    return {
      hasDisk: true,
      shadowColor: isDark ? '#064e3b' : '#065f46',
      shadowOpacity: isDark ? 0.5 : 0.3,
      shadowScale: 1.08,
      haloColor: isDark ? '#34d399' : '#10b981',
      haloOpacity: isDark ? 0.6 : 0.42,
      haloScale: 1.12,
      glassColor: isDark ? '#065f46' : '#a7f3d0',
      glassEmissive: isDark ? '#10b981' : '#059669',
      glassOpacity: isDark ? 0.5 : 0.5,
      bandColor: isDark ? '#34d399' : '#059669',
      bandOpacity: isDark ? 0.36 : 0.32,
      rimColor: isDark ? '#6ee7b7' : '#059669',
      rimOpacity: isDark ? 0.94 : 0.86,
      diskScale: 1.06,
      notLearnedPadOpacity: 0,
      learningPadOpacity: 0,
      learnedPadOpacity: isDark ? 0.92 : 0.86,
      outerRingOpacity: isDark ? 0.58 : 0.46,
    };
  }
  // Neutral default (Trainer, Practice, Hand Rig views) — contact shadow only
  return {
    hasDisk: false,
    shadowColor: '#000000',
    shadowOpacity: 0.34,
    shadowScale: 1.0,
    haloColor: '#64748b',
    haloOpacity: 0,
    haloScale: 0.92,
    glassColor: '#64748b',
    glassEmissive: '#475569',
    glassOpacity: 0,
    bandColor: '#94a3b8',
    bandOpacity: 0,
    rimColor: '#cbd5e1',
    rimOpacity: 0,
    diskScale: 0.9,
    notLearnedPadOpacity: 0,
    learningPadOpacity: 0,
    learnedPadOpacity: 0,
    outerRingOpacity: 0,
  };
}

function createSoftShadowMask(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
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

function createEtchedRingTexture(mode: 'not-learned' | 'learning' | 'learned'): THREE.CanvasTexture {
  const size = 512;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const innerAlpha = mode === 'learned' ? 0.24 : mode === 'learning' ? 0.18 : 0.14;
    const inner = ctx.createRadialGradient(c, c, size * 0.04, c, c, size * 0.40);
    inner.addColorStop(0, `rgba(255, 255, 255, ${innerAlpha})`);
    inner.addColorStop(0.66, `rgba(255, 255, 255, ${innerAlpha * 0.48})`);
    inner.addColorStop(0.92, `rgba(255, 255, 255, ${innerAlpha * 1.15})`);
    inner.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.40, 0, Math.PI * 2);
    ctx.fill();

    // Subtle specular sheen crescent across top-left of glass surface
    const sheen = ctx.createLinearGradient(c - 150, c - 170, c + 120, c + 140);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0.08)');
    sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Subtle radial bloom behind etched ring
    ctx.save();
    ctx.strokeStyle = mode === 'not-learned' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.38)';
    ctx.lineWidth = mode === 'learned' ? 18 : 14;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
    ctx.shadowBlur = mode === 'not-learned' ? 10 : 18;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.365, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Crisp etched ring
    ctx.strokeStyle = mode === 'not-learned' ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.92)';
    ctx.lineWidth = mode === 'learned' ? 5 : 4;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.365, 0, Math.PI * 2);
    ctx.stroke();

    // Fine inner decorative ring
    ctx.strokeStyle = mode === 'not-learned' ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.31, 0, Math.PI * 2);
    ctx.stroke();

    if (mode === 'not-learned') {
      // Subtle etched tick marks around the slate-silver frosted disk
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * size * 0.325, c + Math.sin(a) * size * 0.325);
        ctx.lineTo(c + Math.cos(a) * size * 0.35, c + Math.sin(a) * size * 0.35);
        ctx.stroke();
      }
    }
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
  const notLearnedPadTex = createEtchedRingTexture('not-learned');
  const learningPadTex = createEtchedRingTexture('learning');
  const showcasePadTex = createEtchedRingTexture('learned');

  const init = getPedestalTarget(initialStatus, initialDark);
  const diskTopY = -1.96;
  const diskDepth = 0.24;

  // Soft wide color-coded ambient floor wash (renders lowest beneath the glass puck)
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: new THREE.Color(init.haloColor),
    transparent: true,
    depthWrite: false,
    opacity: init.haloOpacity,
    side: THREE.FrontSide,
  });
  const haloGeo = new THREE.PlaneGeometry(5.8, 5.8);
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = diskTopY - diskDepth - 0.02;
  haloMesh.renderOrder = -14;
  haloMesh.scale.setScalar(init.haloScale);
  group.add(haloMesh);

  // Soft grounded shadow plane directly beneath the glass puck (or cube when neutral)
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    color: new THREE.Color(init.shadowColor),
    transparent: true,
    depthWrite: false,
    opacity: init.shadowOpacity,
    side: THREE.FrontSide,
  });
  const shadowGeo = new THREE.PlaneGeometry(4.3, 4.3);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = init.hasDisk ? diskTopY - diskDepth - 0.008 : -2.02;
  shadowMesh.renderOrder = -13;
  shadowMesh.scale.setScalar(init.shadowScale);
  group.add(shadowMesh);

  // Shared beveled 3D glass disk group for Not Learned / Learning / Learned
  const diskGroup = new THREE.Group();
  diskGroup.position.y = diskTopY;
  diskGroup.scale.setScalar(init.diskScale);
  diskGroup.visible = init.hasDisk;
  group.add(diskGroup);

  const puckProfile = [
    new THREE.Vector2(0.0, -diskDepth),
    new THREE.Vector2(1.88, -diskDepth),
    new THREE.Vector2(2.01, -diskDepth + 0.055),
    new THREE.Vector2(2.03, -diskDepth * 0.5),
    new THREE.Vector2(2.0, -0.045),
    new THREE.Vector2(1.9, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const puckGeo = new THREE.LatheGeometry(puckProfile, 64);
  const puckMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(init.glassColor),
    emissive: new THREE.Color(init.glassEmissive),
    emissiveIntensity: initialDark ? 0.24 : 0.16,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    ior: 1.5,
    reflectivity: 0.9,
    transparent: true,
    opacity: init.glassOpacity,
    depthWrite: false,
  });
  const puckMesh = new THREE.Mesh(puckGeo, puckMat);
  puckMesh.renderOrder = -10;
  diskGroup.add(puckMesh);

  // Recessed side-wall luminous band so the beveled slab reads thick and glassy
  const bandGeo = new THREE.CylinderGeometry(1.97, 1.97, 0.135, 64, 1, true);
  const bandMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(init.bandColor),
    emissive: new THREE.Color(init.bandColor),
    emissiveIntensity: initialDark ? 0.45 : 0.28,
    roughness: 0.22,
    metalness: 0.18,
    transparent: true,
    opacity: init.bandOpacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  bandMesh.position.y = -diskDepth * 0.5;
  bandMesh.renderOrder = -11;
  diskGroup.add(bandMesh);

  // Polished top chamfer bevel rim
  const topRimGeo = new THREE.TorusGeometry(1.93, 0.026, 12, 84);
  const topRimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(init.rimColor),
    emissive: new THREE.Color(init.rimColor),
    emissiveIntensity: initialDark ? 0.65 : 0.36,
    roughness: 0.14,
    metalness: 0.35,
    transparent: true,
    opacity: init.rimOpacity,
    depthWrite: false,
  });
  const topRim = new THREE.Mesh(topRimGeo, topRimMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = -0.008;
  topRim.renderOrder = -8;
  diskGroup.add(topRim);

  // Subtle lower chamfer rim
  const bottomRimGeo = new THREE.TorusGeometry(1.93, 0.017, 10, 84);
  const bottomRimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(init.bandColor),
    emissive: new THREE.Color(init.bandColor),
    emissiveIntensity: initialDark ? 0.44 : 0.24,
    roughness: 0.2,
    metalness: 0.28,
    transparent: true,
    opacity: init.rimOpacity * 0.68,
    depthWrite: false,
  });
  const bottomRim = new THREE.Mesh(bottomRimGeo, bottomRimMat);
  bottomRim.rotation.x = Math.PI / 2;
  bottomRim.position.y = -diskDepth + 0.026;
  bottomRim.renderOrder = -8;
  diskGroup.add(bottomRim);

  // Etched inner ring right on the glass top
  const innerRingGeo = new THREE.TorusGeometry(1.36, 0.012, 10, 72);
  const innerRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(init.rimColor),
    transparent: true,
    opacity: init.rimOpacity * 0.48,
    depthWrite: false,
  });
  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 0.003;
  innerRing.renderOrder = -7;
  diskGroup.add(innerRing);

  // Outer floating showcase ring exclusively for Learned status
  const outerRingGeo = new THREE.TorusGeometry(2.2, 0.016, 10, 88);
  const outerRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(initialDark ? '#6ee7b7' : '#059669'),
    transparent: true,
    opacity: init.outerRingOpacity,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
  outerRing.rotation.x = Math.PI / 2;
  outerRing.position.y = -diskDepth * 0.46;
  outerRing.renderOrder = -7;
  outerRing.visible = init.outerRingOpacity > 0.005;
  diskGroup.add(outerRing);

  // Etched status artwork layers flush on top of the 3D glass disk
  const padGeo = new THREE.PlaneGeometry(4.32, 4.32);

  const notLearnedMat = new THREE.MeshBasicMaterial({
    map: notLearnedPadTex,
    color: new THREE.Color(initialDark ? '#cbd5e1' : '#475569'),
    transparent: true,
    depthWrite: false,
    opacity: init.notLearnedPadOpacity,
    side: THREE.FrontSide,
  });
  const notLearnedMesh = new THREE.Mesh(padGeo, notLearnedMat);
  notLearnedMesh.rotation.x = -Math.PI / 2;
  notLearnedMesh.position.y = 0.005;
  notLearnedMesh.renderOrder = -7;
  notLearnedMesh.visible = init.notLearnedPadOpacity > 0.005;
  diskGroup.add(notLearnedMesh);

  const learningMat = new THREE.MeshBasicMaterial({
    map: learningPadTex,
    color: new THREE.Color(initialDark ? '#fbbf24' : '#d97706'),
    transparent: true,
    depthWrite: false,
    opacity: init.learningPadOpacity,
    side: THREE.FrontSide,
  });
  const learningMesh = new THREE.Mesh(padGeo, learningMat);
  learningMesh.rotation.x = -Math.PI / 2;
  learningMesh.position.y = 0.006;
  learningMesh.renderOrder = -6;
  learningMesh.visible = init.learningPadOpacity > 0.005;
  diskGroup.add(learningMesh);

  const learnedMat = new THREE.MeshBasicMaterial({
    map: showcasePadTex,
    color: new THREE.Color(initialDark ? '#34d399' : '#059669'),
    transparent: true,
    depthWrite: false,
    opacity: init.learnedPadOpacity,
    side: THREE.FrontSide,
  });
  const learnedMesh = new THREE.Mesh(padGeo, learnedMat);
  learnedMesh.rotation.x = -Math.PI / 2;
  learnedMesh.position.y = 0.007;
  learnedMesh.renderOrder = -5;
  learnedMesh.visible = init.learnedPadOpacity > 0.005;
  diskGroup.add(learnedMesh);

  const tmpShadowCol = new THREE.Color();
  const tmpHaloCol = new THREE.Color();
  const tmpGlassCol = new THREE.Color();
  const tmpGlassEm = new THREE.Color();
  const tmpBandCol = new THREE.Color();
  const tmpRimCol = new THREE.Color();
  const tmpNotCol = new THREE.Color();
  const tmpLearnCol = new THREE.Color();
  const tmpMasterCol = new THREE.Color();

  const update = (
    status: LearnStatus | undefined,
    isDark: boolean,
    dt: number,
    reducedMotion: boolean,
  ): boolean => {
    const tgt = getPedestalTarget(status, isDark);
    const k = reducedMotion ? 1 : 1 - Math.exp(-11 * Math.max(0.001, dt));

    tmpShadowCol.set(tgt.shadowColor);
    tmpHaloCol.set(tgt.haloColor);
    tmpGlassCol.set(tgt.glassColor);
    tmpGlassEm.set(tgt.glassEmissive);
    tmpBandCol.set(tgt.bandColor);
    tmpRimCol.set(tgt.rimColor);
    tmpNotCol.set(isDark ? '#cbd5e1' : '#475569');
    tmpLearnCol.set(isDark ? '#fbbf24' : '#d97706');
    tmpMasterCol.set(isDark ? '#34d399' : '#059669');

    shadowMat.color.lerp(tmpShadowCol, k);
    haloMat.color.lerp(tmpHaloCol, k);
    puckMat.color.lerp(tmpGlassCol, k);
    puckMat.emissive.lerp(tmpGlassEm, k);
    bandMat.color.lerp(tmpBandCol, k);
    bandMat.emissive.lerp(tmpBandCol, k);
    topRimMat.color.lerp(tmpRimCol, k);
    topRimMat.emissive.lerp(tmpRimCol, k);
    bottomRimMat.color.lerp(tmpBandCol, k);
    bottomRimMat.emissive.lerp(tmpBandCol, k);
    innerRingMat.color.lerp(tmpRimCol, k);
    outerRingMat.color.lerp(tmpMasterCol, k);
    notLearnedMat.color.lerp(tmpNotCol, k);
    learningMat.color.lerp(tmpLearnCol, k);
    learnedMat.color.lerp(tmpMasterCol, k);

    puckMat.emissiveIntensity += ((isDark ? 0.24 : 0.16) - puckMat.emissiveIntensity) * k;
    topRimMat.emissiveIntensity += ((isDark ? 0.65 : 0.36) - topRimMat.emissiveIntensity) * k;
    bandMat.emissiveIntensity += ((isDark ? 0.45 : 0.28) - bandMat.emissiveIntensity) * k;

    shadowMat.opacity += (tgt.shadowOpacity - shadowMat.opacity) * k;
    haloMat.opacity += (tgt.haloOpacity - haloMat.opacity) * k;
    puckMat.opacity += (tgt.glassOpacity - puckMat.opacity) * k;
    bandMat.opacity += (tgt.bandOpacity - bandMat.opacity) * k;
    topRimMat.opacity += (tgt.rimOpacity - topRimMat.opacity) * k;
    bottomRimMat.opacity += (tgt.rimOpacity * 0.68 - bottomRimMat.opacity) * k;
    innerRingMat.opacity += (tgt.rimOpacity * 0.48 - innerRingMat.opacity) * k;
    outerRingMat.opacity += (tgt.outerRingOpacity - outerRingMat.opacity) * k;
    notLearnedMat.opacity += (tgt.notLearnedPadOpacity - notLearnedMat.opacity) * k;
    learningMat.opacity += (tgt.learningPadOpacity - learningMat.opacity) * k;
    learnedMat.opacity += (tgt.learnedPadOpacity - learnedMat.opacity) * k;

    const targetShadowY = tgt.hasDisk ? diskTopY - diskDepth - 0.008 : -2.02;
    shadowMesh.position.y += (targetShadowY - shadowMesh.position.y) * k;
    shadowMesh.scale.setScalar(shadowMesh.scale.x + (tgt.shadowScale - shadowMesh.scale.x) * k);
    haloMesh.scale.setScalar(haloMesh.scale.x + (tgt.haloScale - haloMesh.scale.x) * k);
    diskGroup.scale.setScalar(diskGroup.scale.x + (tgt.diskScale - diskGroup.scale.x) * k);

    const anyDiskVis = puckMat.opacity > 0.005 || topRimMat.opacity > 0.005;
    diskGroup.visible = anyDiskVis;
    haloMesh.visible = haloMat.opacity > 0.005;
    outerRing.visible = outerRingMat.opacity > 0.005;
    notLearnedMesh.visible = notLearnedMat.opacity > 0.005;
    learningMesh.visible = learningMat.opacity > 0.005;
    learnedMesh.visible = learnedMat.opacity > 0.005;

    if (reducedMotion) {
      shadowMat.color.copy(tmpShadowCol);
      haloMat.color.copy(tmpHaloCol);
      puckMat.color.copy(tmpGlassCol);
      puckMat.emissive.copy(tmpGlassEm);
      bandMat.color.copy(tmpBandCol);
      bandMat.emissive.copy(tmpBandCol);
      topRimMat.color.copy(tmpRimCol);
      topRimMat.emissive.copy(tmpRimCol);
      bottomRimMat.color.copy(tmpBandCol);
      bottomRimMat.emissive.copy(tmpBandCol);
      innerRingMat.color.copy(tmpRimCol);
      outerRingMat.color.copy(tmpMasterCol);
      shadowMat.opacity = tgt.shadowOpacity;
      haloMat.opacity = tgt.haloOpacity;
      puckMat.opacity = tgt.glassOpacity;
      bandMat.opacity = tgt.bandOpacity;
      topRimMat.opacity = tgt.rimOpacity;
      bottomRimMat.opacity = tgt.rimOpacity * 0.68;
      innerRingMat.opacity = tgt.rimOpacity * 0.48;
      outerRingMat.opacity = tgt.outerRingOpacity;
      notLearnedMat.opacity = tgt.notLearnedPadOpacity;
      learningMat.opacity = tgt.learningPadOpacity;
      learnedMat.opacity = tgt.learnedPadOpacity;
      shadowMesh.position.y = targetShadowY;
      shadowMesh.scale.setScalar(tgt.shadowScale);
      haloMesh.scale.setScalar(tgt.haloScale);
      diskGroup.scale.setScalar(tgt.diskScale);
      diskGroup.visible = tgt.hasDisk;
      haloMesh.visible = haloMat.opacity > 0.005;
      outerRing.visible = outerRingMat.opacity > 0.005;
      notLearnedMesh.visible = notLearnedMat.opacity > 0.005;
      learningMesh.visible = learningMat.opacity > 0.005;
      learnedMesh.visible = learnedMat.opacity > 0.005;
      return false;
    }

    const settling =
      Math.abs(tgt.shadowOpacity - shadowMat.opacity) > 0.004 ||
      Math.abs(tgt.haloOpacity - haloMat.opacity) > 0.004 ||
      Math.abs(tgt.glassOpacity - puckMat.opacity) > 0.004 ||
      Math.abs(tgt.rimOpacity - topRimMat.opacity) > 0.004 ||
      Math.abs(tgt.outerRingOpacity - outerRingMat.opacity) > 0.004 ||
      Math.abs(tgt.notLearnedPadOpacity - notLearnedMat.opacity) > 0.004 ||
      Math.abs(tgt.learningPadOpacity - learningMat.opacity) > 0.004 ||
      Math.abs(tgt.learnedPadOpacity - learnedMat.opacity) > 0.004 ||
      Math.abs(tgt.diskScale - diskGroup.scale.x) > 0.003 ||
      Math.abs(targetShadowY - shadowMesh.position.y) > 0.003;

    if (!settling) {
      shadowMat.opacity = tgt.shadowOpacity;
      haloMat.opacity = tgt.haloOpacity;
      puckMat.opacity = tgt.glassOpacity;
      bandMat.opacity = tgt.bandOpacity;
      topRimMat.opacity = tgt.rimOpacity;
      bottomRimMat.opacity = tgt.rimOpacity * 0.68;
      innerRingMat.opacity = tgt.rimOpacity * 0.48;
      outerRingMat.opacity = tgt.outerRingOpacity;
      notLearnedMat.opacity = tgt.notLearnedPadOpacity;
      learningMat.opacity = tgt.learningPadOpacity;
      learnedMat.opacity = tgt.learnedPadOpacity;
      diskGroup.scale.setScalar(tgt.diskScale);
      diskGroup.visible = tgt.hasDisk;
      haloMesh.visible = haloMat.opacity > 0.005;
      outerRing.visible = outerRingMat.opacity > 0.005;
      notLearnedMesh.visible = notLearnedMat.opacity > 0.005;
      learningMesh.visible = learningMat.opacity > 0.005;
      learnedMesh.visible = learnedMat.opacity > 0.005;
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
    puckGeo.dispose();
    puckMat.dispose();
    bandGeo.dispose();
    bandMat.dispose();
    topRimGeo.dispose();
    topRimMat.dispose();
    bottomRimGeo.dispose();
    bottomRimMat.dispose();
    innerRingGeo.dispose();
    innerRingMat.dispose();
    outerRingGeo.dispose();
    outerRingMat.dispose();
    padGeo.dispose();
    notLearnedMat.dispose();
    notLearnedPadTex.dispose();
    learningMat.dispose();
    learningPadTex.dispose();
    learnedMat.dispose();
    showcasePadTex.dispose();
  };

  return {group, update, dispose};
}
