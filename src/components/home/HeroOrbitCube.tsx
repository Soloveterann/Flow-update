import {CaseThumbnail} from '../CaseThumbnail';
import {getTargetSolveSlotCached} from '../../domain/algorithmArchive';
import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {getThemeDefinition} from '../../data/themes';
import {applyMoves, createSolvedCube, tokenizeMoves} from '../../domain/cube';
import {useCubeAppearance} from '../../state/CubeStyleContext';
import type {AppState, ColorMode, CubeStyle, ThemeId} from '../../types';
import {createCubeModel, createStudioSoftboxEnv, isSoftwareGl} from '../three/cubeModel';

export interface HeroOrbitCubeProps {
  label: string;
  algorithm: string;
  setup: string;
  appearance: Pick<AppState, "slot" | "crossColor" | "maskingMode">;
  theme?: ThemeId;
  colorMode: ColorMode;
  cubeStyle?: CubeStyle;
  className?: string;
}

interface AccentPalette {
  base: THREE.Color;
  bright: THREE.Color;
  nodeCore: THREE.Color;
  mid: THREE.Color;
  deep: THREE.Color;
  hex: string;
}

const _camTarget = new THREE.Vector3(0, -0.18, 0);
const _nodePos = new THREE.Vector3();
const _white = new THREE.Color(0xffffff);
const _black = new THREE.Color(0x000000);

function colorRgba(color: THREE.Color, alpha: number): string {
  const r = Math.round(Math.max(0, Math.min(1, color.r)) * 255);
  const g = Math.round(Math.max(0, Math.min(1, color.g)) * 255);
  const b = Math.round(Math.max(0, Math.min(1, color.b)) * 255);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function buildAccentPalette(theme: ThemeId, colorMode: ColorMode): AccentPalette {
  const palette = getThemeDefinition(theme).palettes[colorMode];
  const isLight = colorMode === 'light';
  const raw = theme === 'studio' && !isLight ? '#48e88c' : (palette.accent || '#b8f729');
  const base = new THREE.Color(raw);

  const bright = base.clone().lerp(_white, isLight ? 0.12 : theme === 'studio' ? 0.42 : 0.34);
  const nodeCore = base.clone().lerp(_white, 0.9);
  const mid = isLight ? base.clone().lerp(_black, 0.08) : base.clone().lerp(_white, 0.12);
  const deep = isLight ? base.clone().lerp(_white, 0.68) : base.clone().lerp(_black, 0.56);

  return {
    base,
    bright,
    nodeCore,
    mid,
    deep,
    hex: `#${base.getHexString()}`,
  };
}

function createGlowTexture(innerRgba: string, midRgba: string, outerRgba: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.28, midRgba);
    grad.addColorStop(0.62, outerRgba);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBaseDialTexture(accent: AccentPalette, isLight: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    // Soft glowing floor pool under the floating cube tinted to the active theme accent
    const floorGrad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.48);
    if (isLight) {
      floorGrad.addColorStop(0, colorRgba(accent.base, 0.24));
      floorGrad.addColorStop(0.45, colorRgba(accent.mid, 0.12));
      floorGrad.addColorStop(0.75, colorRgba(accent.base, 0.04));
      floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      floorGrad.addColorStop(0, colorRgba(accent.base, 0.3));
      floorGrad.addColorStop(0.42, colorRgba(accent.mid, 0.15));
      floorGrad.addColorStop(0.74, colorRgba(accent.deep, 0.08));
      floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 0, size, size);

    // Outer thin crisp ring
    ctx.strokeStyle = isLight ? colorRgba(accent.base, 0.38) : colorRgba(accent.bright, 0.48);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.445, 0, Math.PI * 2);
    ctx.stroke();

    // Inner subtle ring
    ctx.strokeStyle = isLight ? colorRgba(accent.base, 0.24) : colorRgba(accent.base, 0.3);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.305, 0, Math.PI * 2);
    ctx.stroke();

    // Radial tick-mark dial
    const tickCount = 64;
    for (let i = 0; i < tickCount; i++) {
      const ang = (i / tickCount) * Math.PI * 2;
      const isMajor = i % 8 === 0;
      const frontWeight = 0.5 + 0.5 * Math.sin(ang);
      const rIn = size * (isMajor ? 0.345 : 0.36);
      const rOut = size * (isMajor ? 0.415 : 0.398);
      ctx.strokeStyle = isLight
        ? colorRgba(accent.base, 0.22 + frontWeight * 0.55)
        : colorRgba(accent.bright, 0.2 + frontWeight * 0.72);
      ctx.lineWidth = isMajor ? 2.6 : 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
      ctx.lineTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createDiskShadowTexture(isLight: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49);
    const alpha = isLight ? 0.28 : 0.54;
    grad.addColorStop(0, `rgba(2, 6, 23, ${alpha})`);
    grad.addColorStop(0.62, `rgba(2, 6, 23, ${alpha * 0.46})`);
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface GlassTurntableHandle {
  group: THREE.Group;
  dialMesh: THREE.Mesh;
  dispose: () => void;
}

/** Single-pass beveled 3D glass turntable disk with chamfered rims and rotating dial graphic. */
function buildGlassTurntable(accent: AccentPalette, isLight: boolean, isReal: boolean): GlassTurntableHandle {
  const group = new THREE.Group();
  group.position.set(0, -1.88, 0);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // Beveled cylindrical glass puck (height 0.24, outer radius 2.28, top at y = 0)
  const profile = [
    new THREE.Vector2(0.0, -0.24),
    new THREE.Vector2(2.12, -0.24),
    new THREE.Vector2(2.26, -0.185),
    new THREE.Vector2(2.28, -0.12),
    new THREE.Vector2(2.25, -0.045),
    new THREE.Vector2(2.14, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const puckGeo = new THREE.LatheGeometry(profile, 64);
  const glassTint = isLight
    ? accent.base.clone().lerp(_white, 0.62)
    : accent.base.clone().lerp(new THREE.Color('#0f172a'), 0.56);
  const puckMat = new THREE.MeshPhysicalMaterial({
    color: glassTint,
    emissive: isLight ? accent.mid : accent.base,
    emissiveIntensity: isLight ? 0.14 : 0.28,
    roughness: 0.1,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    ior: 1.52,
    reflectivity: 0.95,
    transparent: true,
    opacity: isLight ? 0.44 : 0.52,
    envMapIntensity: isReal ? 1.45 : 0.95,
    depthWrite: false,
  });
  const puckMesh = new THREE.Mesh(puckGeo, puckMat);
  puckMesh.renderOrder = 1;
  group.add(puckMesh);
  geometries.push(puckGeo);
  materials.push(puckMat);

  // Subtle recessed inner side-wall glow band so the thickness reads clearly from side angles
  const bandGeo = new THREE.CylinderGeometry(2.22, 2.22, 0.13, 64, 1, true);
  const bandMat = new THREE.MeshStandardMaterial({
    color: isLight ? accent.base : accent.bright,
    emissive: isLight ? accent.base : accent.bright,
    emissiveIntensity: isLight ? 0.28 : 0.48,
    roughness: 0.22,
    metalness: 0.18,
    transparent: true,
    opacity: isLight ? 0.24 : 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  bandMesh.position.y = -0.12;
  bandMesh.renderOrder = 0;
  group.add(bandMesh);
  geometries.push(bandGeo);
  materials.push(bandMat);

  // Crisp top chamfer rim catching key light
  const topRimGeo = new THREE.TorusGeometry(2.18, 0.028, 12, 96);
  const topRimMat = new THREE.MeshStandardMaterial({
    color: isLight ? accent.base.clone().lerp(_white, 0.25) : accent.bright,
    emissive: isLight ? accent.base : accent.bright,
    emissiveIntensity: isLight ? 0.45 : 0.72,
    roughness: 0.14,
    metalness: 0.35,
    transparent: true,
    opacity: isLight ? 0.76 : 0.88,
  });
  const topRim = new THREE.Mesh(topRimGeo, topRimMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = -0.008;
  topRim.renderOrder = 2;
  group.add(topRim);
  geometries.push(topRimGeo);
  materials.push(topRimMat);

  // Lower bevel rim catching underglow
  const bottomRimGeo = new THREE.TorusGeometry(2.19, 0.018, 10, 96);
  const bottomRimMat = new THREE.MeshStandardMaterial({
    color: isLight ? accent.mid : accent.base,
    emissive: isLight ? accent.base : accent.bright,
    emissiveIntensity: isLight ? 0.3 : 0.52,
    roughness: 0.22,
    metalness: 0.28,
    transparent: true,
    opacity: isLight ? 0.46 : 0.58,
    depthWrite: false,
  });
  const bottomRim = new THREE.Mesh(bottomRimGeo, bottomRimMat);
  bottomRim.rotation.x = Math.PI / 2;
  bottomRim.position.y = -0.215;
  bottomRim.renderOrder = 2;
  group.add(bottomRim);
  geometries.push(bottomRimGeo);
  materials.push(bottomRimMat);

  // Inner concentric specular ring etched on top of the glass
  const innerRimGeo = new THREE.TorusGeometry(1.48, 0.014, 10, 72);
  const innerRimMat = new THREE.MeshBasicMaterial({
    color: isLight ? accent.base : accent.bright,
    transparent: true,
    opacity: isLight ? 0.42 : 0.55,
    depthWrite: false,
  });
  const innerRim = new THREE.Mesh(innerRimGeo, innerRimMat);
  innerRim.rotation.x = Math.PI / 2;
  innerRim.position.y = 0.003;
  innerRim.renderOrder = 3;
  group.add(innerRim);
  geometries.push(innerRimGeo);
  materials.push(innerRimMat);

  // Rotating dial graphic flush on top of the glass surface
  const dialTex = createBaseDialTexture(accent, isLight);
  const dialGeo = new THREE.PlaneGeometry(4.8, 4.8);
  const dialMat = new THREE.MeshBasicMaterial({
    map: dialTex,
    transparent: true,
    depthWrite: false,
    blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const dialMesh = new THREE.Mesh(dialGeo, dialMat);
  dialMesh.rotation.x = -Math.PI / 2;
  dialMesh.position.y = 0.006;
  dialMesh.renderOrder = 3;
  group.add(dialMesh);
  geometries.push(dialGeo);
  materials.push(dialMat);
  textures.push(dialTex);

  // Grounded soft shadow plane beneath the glass turntable
  const shadowTex = createDiskShadowTexture(isLight);
  const shadowGeo = new THREE.PlaneGeometry(5.5, 5.5);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = -0.265;
  shadowMesh.renderOrder = -1;
  group.add(shadowMesh);
  geometries.push(shadowGeo);
  materials.push(shadowMat);
  textures.push(shadowTex);

  return {
    group,
    dialMesh,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

export function HeroOrbitCube({label, algorithm, setup, appearance: {slot, crossColor, maskingMode}, theme = 'studio', colorMode, cubeStyle, className = ''}: HeroOrbitCubeProps) {
  const {cubeStyle: ctxCubeStyle, internalsColor, magnetColor} = useCubeAppearance();
  const effectiveStyle = cubeStyle ?? ctxCubeStyle;
  const internalsColorRef = useRef(internalsColor);
  const magnetColorRef = useRef(magnetColor);
  const cubeModelRef = useRef<ReturnType<typeof createCubeModel> | null>(null);
  internalsColorRef.current = internalsColor;
  magnetColorRef.current = magnetColor;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const isLight = colorMode === 'light';

  useEffect(() => {
    cubeModelRef.current?.setAppearance({internalsColor, magnetColor});
  }, [internalsColor, magnetColor]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const accent = buildAccentPalette(theme, colorMode);
    const soft = isSoftwareGl();
    const isTouchDevice = Boolean(
      window.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints ?? 0) > 0,
    );
    const reducedQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let prefersReduced = Boolean(reducedQuery?.matches);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !soft,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const maxDpr = isTouchDevice ? 1.5 : 2;
    renderer.setPixelRatio(soft ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = effectiveStyle === 'realistic' ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = effectiveStyle === 'realistic' ? 1.02 : 1;
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    mount.innerHTML = '';
    mount.appendChild(canvas);

    const scene = new THREE.Scene();

    // High-contrast dark-room softbox reflections: crisp glossy streaks without milky washout
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (effectiveStyle === 'realistic') {
      envTarget = createStudioSoftboxEnv(renderer);
      scene.environment = envTarget.texture;
    }

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    camera.position.set(0, 2.35, 10.6);
    camera.lookAt(_camTarget);

    // Balanced studio rig: low ambient + strong key keeps colors crisp & bevels sharp
    const isReal = effectiveStyle === 'realistic';
    const ambient = new THREE.AmbientLight(0xffffff, isReal ? (isLight ? 0.28 : 0.22) : isLight ? 1.18 : 1.05);
    const hemi = new THREE.HemisphereLight(
      0xf8fafc,
      isReal ? 0x0f172a : accent.deep.getHex(),
      isReal ? 0.44 : isLight ? 0.52 : 0.58,
    );
    const keyLight = new THREE.DirectionalLight(0xffffff, isReal ? 2.25 : 1.65);
    if (isReal) keyLight.position.set(4.5, 6.8, 5.2);
    else keyLight.position.set(-2.6, 6.8, 5.6);
    const fillLight = new THREE.DirectionalLight(isReal ? 0xdce8ff : 0xf1f5f9, isReal ? 0.68 : 0.52);
    if (isReal) fillLight.position.set(-5.2, 2.2, 3.2);
    else fillLight.position.set(6.0, 1.8, 2.0);
    const rimLight = new THREE.DirectionalLight(accent.bright.getHex(), isReal ? (isLight ? 0.52 : 0.9) : isLight ? 0.45 : 0.92);
    rimLight.position.set(-4.2, -1.8, -3.5);
    const underGlow = new THREE.PointLight(accent.base.getHex(), isReal ? (isLight ? 1.2 : 3.2) : isLight ? 2.2 : 5.4, 12, 1.8);
    underGlow.position.set(0.1, -2.6, 1.6);
    scene.add(ambient, hemi, keyLight, fillLight, rimLight, underGlow);

    // Cube rig (authentic sticker colors preserved)
    const cubePivot = new THREE.Group();
    cubePivot.scale.setScalar(0.84);
    scene.add(cubePivot);

    const cubeModel = createCubeModel(effectiveStyle, {
      internalsColor: internalsColorRef.current,
      magnetColor: magnetColorRef.current,
    });
    cubeModelRef.current = cubeModel;
    const heroState = applyMoves(createSolvedCube(), tokenizeMoves(setup));
    cubeModel.syncState(heroState, slot, crossColor, maskingMode, getTargetSolveSlotCached(setup, slot, algorithm));
    cubePivot.add(cubeModel.cubeRoot);

    // Beveled 3D glass rotating turntable disk under the floating cube (shared by all themes)
    const turntable = buildGlassTurntable(accent, isLight, isReal);
    scene.add(turntable.group);

    // Tilted glowing orbital ring around the floating cube
    const orbitGroup = new THREE.Group();
    orbitGroup.rotation.set(0.32, -0.18, 0.24);
    orbitGroup.position.set(0, -0.05, 0);
    scene.add(orbitGroup);

    const orbitRadiusX = 2.92;
    const orbitRadiusZ = 2.38;
    const orbitPts: THREE.Vector3[] = [];
    const orbitSegs = 96;
    for (let i = 0; i <= orbitSegs; i++) {
      const a = (i / orbitSegs) * Math.PI * 2;
      orbitPts.push(new THREE.Vector3(Math.cos(a) * orbitRadiusX, 0, Math.sin(a) * orbitRadiusZ));
    }
    const orbitCurve = new THREE.CatmullRomCurve3(orbitPts, true);
    const orbitTubeGeo = new THREE.TubeGeometry(orbitCurve, 128, 0.016, 8, true);
    const orbitTubeMat = new THREE.MeshBasicMaterial({
      color: isLight ? accent.base : accent.bright,
      transparent: true,
      opacity: isLight ? 0.52 : 0.8,
      depthWrite: false,
      blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const orbitTube = new THREE.Mesh(orbitTubeGeo, orbitTubeMat);
    orbitGroup.add(orbitTube);

    // Soft wide halo around orbital ring
    const orbitHaloGeo = new THREE.TubeGeometry(orbitCurve, 96, 0.055, 8, true);
    const orbitHaloMat = new THREE.MeshBasicMaterial({
      color: isLight ? accent.mid : accent.base,
      transparent: true,
      opacity: isLight ? 0.14 : 0.24,
      depthWrite: false,
      blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const orbitHalo = new THREE.Mesh(orbitHaloGeo, orbitHaloMat);
    orbitGroup.add(orbitHalo);

    // Bright glowing orbiting node dot + soft bloom sprite
    const nodeGeo = new THREE.SphereGeometry(0.11, 16, 16);
    const nodeMat = new THREE.MeshBasicMaterial({color: accent.nodeCore});
    const nodeMesh = new THREE.Mesh(nodeGeo, nodeMat);
    orbitGroup.add(nodeMesh);

    const nodeGlowTex = createGlowTexture(
      colorRgba(accent.nodeCore, 1),
      isLight ? colorRgba(accent.base, 0.55) : colorRgba(accent.bright, 0.8),
      isLight ? colorRgba(accent.mid, 0.12) : colorRgba(accent.base, 0.2),
    );
    const nodeGlowMat = new THREE.SpriteMaterial({
      map: nodeGlowTex,
      transparent: true,
      depthWrite: false,
      blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const nodeGlow = new THREE.Sprite(nodeGlowMat);
    nodeGlow.scale.set(0.95, 0.95, 1);
    nodeMesh.add(nodeGlow);

    // Interaction state (drag to orbit)
    let yaw = 0.66;
    let pitch = 0.3;
    let velYaw = 0;
    let velPitch = 0;
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;
    let orbitAngle = 0.08;

    const resize = () => {
      const rect = mount.getBoundingClientRect();
      const w = Math.max(120, Math.round(rect.width));
      const h = Math.max(120, Math.round(rect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    const onPointerDown = (ev: PointerEvent) => {
      isDragging = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      velYaw = 0;
      velPitch = 0;
      canvas.setPointerCapture?.(ev.pointerId);
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (!isDragging) return;
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      const sensitivity = 0.011;
      yaw += dx * sensitivity;
      pitch = Math.max(-0.65, Math.min(0.85, pitch + dy * sensitivity));
      velYaw = dx * sensitivity;
      velPitch = dy * sensitivity;
    };
    const endDrag = (ev: PointerEvent) => {
      isDragging = false;
      try {
        canvas.releasePointerCapture?.(ev.pointerId);
      } catch {
        // ignore capture release errors
      }
    };

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglFailed(true);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    const onMotionChange = (ev: MediaQueryListEvent) => {
      prefersReduced = ev.matches;
    };
    reducedQuery?.addEventListener?.('change', onMotionChange);

    let disposed = false;
    let rafId = 0;
    let paceTimer: number | null = null;
    let isInView = true;
    let isPageVisible = !document.hidden;
    let running = false;
    let lastRenderTs = performance.now();
    let elapsed = 0;
    const minFrameMs = !soft && isTouchDevice ? 1000 / 30 : 0;

    const cancelScheduled = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (paceTimer !== null) {
        window.clearTimeout(paceTimer);
        paceTimer = null;
      }
    };

    const scheduleNext = () => {
      if (disposed || !running) return;
      if (soft) {
        paceTimer = window.setTimeout(() => {
          paceTimer = null;
          if (!disposed && running) rafId = window.requestAnimationFrame(tick);
        }, 42);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(isTouchDevice ? 0.08 : 0.05, Math.max(0.001, (now - lastRenderTs) / 1000));
      lastRenderTs = now;

      if (!prefersReduced) {
        elapsed += dt;
        orbitAngle += dt * 0.62;
        if (!isDragging) {
          yaw += velYaw;
          pitch = Math.max(-0.65, Math.min(0.85, pitch + velPitch));
          velYaw *= 0.92;
          velPitch *= 0.92;
          yaw += dt * 0.14;
        }
        cubePivot.position.y = Math.sin(elapsed * 1.45) * 0.14;
      } else {
        cubePivot.position.y = 0;
      }

      cubePivot.rotation.set(pitch, yaw, -0.04);
      turntable.dialMesh.rotation.z = prefersReduced ? 0 : elapsed * 0.08;

      _nodePos.set(Math.cos(orbitAngle) * orbitRadiusX, 0, Math.sin(orbitAngle) * orbitRadiusZ);
      nodeMesh.position.copy(_nodePos);

      renderer.render(scene, camera);
    };

    const tick = (now: number) => {
      rafId = 0;
      if (disposed || !running) return;
      if (minFrameMs > 0 && now - lastRenderTs < minFrameMs - 1) {
        scheduleNext();
        return;
      }
      renderFrame(now);
      scheduleNext();
    };

    const syncLoopState = () => {
      const shouldRun = !disposed && isInView && isPageVisible;
      if (shouldRun && !running) {
        running = true;
        lastRenderTs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      } else if (!shouldRun && running) {
        running = false;
        cancelScheduled();
      }
    };

    const onVisibilityChange = () => {
      isPageVisible = !document.hidden;
      syncLoopState();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        entries => {
          isInView = entries.some(entry => entry.isIntersecting);
          syncLoopState();
        },
        {threshold: 0.01},
      );
      io.observe(mount);
    }

    // Paint initial frame immediately so first view is crisp even before observer callback
    renderFrame(performance.now());
    syncLoopState();

    return () => {
      disposed = true;
      running = false;
      cancelScheduled();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      ro.disconnect();
      reducedQuery?.removeEventListener?.('change', onMotionChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      cubeModelRef.current = null;
      cubeModel.dispose();
      turntable.dispose();
      orbitTubeGeo.dispose();
      orbitTubeMat.dispose();
      orbitHaloGeo.dispose();
      orbitHaloMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      nodeGlowMat.dispose();
      nodeGlowTex.dispose();
      if (envTarget) envTarget.dispose();
      renderer.dispose();
      mount.innerHTML = '';
    };
  }, [theme, colorMode, isLight, effectiveStyle, slot, setup, algorithm, crossColor, maskingMode]);

  return (
    <div className={`hv-cube-wrap ${className}`}>
      <div className="hv-cube-aura" aria-hidden="true" />
      {webglFailed ? (
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          <CaseThumbnail caseNo={label} label={label} slot={slot} setup={setup} crossColor={crossColor}
            maskingMode={maskingMode} focusSlots={getTargetSolveSlotCached(setup, slot, algorithm)} className="w-full h-full"/>
        </div>
      ) : (
        <div
          ref={mountRef}
          className="hv-cube-canvas-slot"
          role="img"
          aria-label="Interactive 3D Rubik's cube floating above a glowing orbital ring. Drag to rotate."
        />
      )}
    </div>
  );
}
