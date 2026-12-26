import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {getThemeDefinition} from '../../data/themes';
import {applyMoves, createSolvedCube, tokenizeMoves} from '../../domain/cube';
import {useCubeStyle} from '../../state/CubeStyleContext';
import type {ColorMode, CubeStyle, ThemeId} from '../../types';
import {createCubeModel, createStudioSoftboxEnv, isSoftwareGl} from '../three/cubeModel';

export interface HeroOrbitCubeProps {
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
  const raw = palette.accent || '#b8f729';
  const base = new THREE.Color(raw);
  const isLight = colorMode === 'light';

  const bright = base.clone().lerp(_white, isLight ? 0.12 : 0.34);
  const nodeCore = base.clone().lerp(_white, 0.86);
  const mid = isLight ? base.clone().lerp(_black, 0.08) : base.clone().lerp(_white, 0.1);
  const deep = isLight ? base.clone().lerp(_white, 0.68) : base.clone().lerp(_black, 0.52);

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

interface BrickPropsHandle {
  group: THREE.Group;
  floatingBricks: Array<{mesh: THREE.Group; baseY: number; phase: number; speed: number; rotZ: number}>;
  dispose: () => void;
}

/** Builds a procedural dark studded baseplate + floating/resting colorful molded ABS bricks for Brick Studio. */
function buildBrickStudioHeroProps(isLight: boolean): BrickPropsHandle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Dark charcoal (or cool slate in light mode) studded baseplate under the cube
  const plateW = 5.6;
  const plateD = 4.6;
  const plateH = 0.34;
  const plateGeo = new THREE.BoxGeometry(plateW, plateH, plateD);
  const plateMat = new THREE.MeshStandardMaterial({
    color: isLight ? 0xcfd7e3 : 0x1a1e24,
    roughness: isLight ? 0.48 : 0.62,
    metalness: 0.06,
    envMapIntensity: isLight ? 0.7 : 0.52,
  });
  geometries.push(plateGeo);
  materials.push(plateMat);

  const plateGroup = new THREE.Group();
  plateGroup.position.set(-0.15, -1.96, 0.2);
  plateGroup.rotation.set(0.08, 0.52, 0.02);
  const plateMesh = new THREE.Mesh(plateGeo, plateMat);
  plateMesh.position.y = -plateH / 2;
  plateGroup.add(plateMesh);

  // Subtle recessed underside lip for molded depth
  const plateRimGeo = new THREE.BoxGeometry(plateW + 0.06, 0.08, plateD + 0.06);
  const plateRimMat = new THREE.MeshStandardMaterial({
    color: isLight ? 0x94a3b8 : 0x0d1014,
    roughness: 0.72,
    metalness: 0.05,
  });
  geometries.push(plateRimGeo);
  materials.push(plateRimMat);
  const plateRim = new THREE.Mesh(plateRimGeo, plateRimMat);
  plateRim.position.y = -plateH + 0.02;
  plateGroup.add(plateRim);

  // Instanced cylindrical studs across the top of the baseplate
  const cols = 8;
  const rows = 7;
  const spacing = 0.62;
  const studGeo = new THREE.CylinderGeometry(0.19, 0.2, 0.14, 16);
  const studMat = new THREE.MeshStandardMaterial({
    color: isLight ? 0xdbe2ec : 0x242931,
    roughness: isLight ? 0.36 : 0.46,
    metalness: 0.08,
    envMapIntensity: isLight ? 0.85 : 0.65,
  });
  geometries.push(studGeo);
  materials.push(studMat);
  const studInst = new THREE.InstancedMesh(studGeo, studMat, cols * rows);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      dummy.position.set((c - (cols - 1) / 2) * spacing, 0.07, (r - (rows - 1) / 2) * spacing);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      studInst.setMatrixAt(idx++, dummy.matrix);
    }
  }
  studInst.instanceMatrix.needsUpdate = true;
  studInst.computeBoundingSphere();
  plateGroup.add(studInst);
  group.add(plateGroup);

  // Shared stud geometry for scattered molded bricks
  const brickStudGeo = new THREE.CylinderGeometry(0.155, 0.165, 0.13, 14);
  geometries.push(brickStudGeo);

  const makeBrick = (sx: number, sz: number, height: number, hex: number) => {
    const bGroup = new THREE.Group();
    const cell = 0.5;
    const bodyGeo = new THREE.BoxGeometry(sx * cell - 0.02, height, sz * cell - 0.02);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.26,
      metalness: 0.02,
      clearcoat: 0.65,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.8,
    });
    geometries.push(bodyGeo);
    materials.push(bodyMat);

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    bGroup.add(body);

    for (let ix = 0; ix < sx; ix++) {
      for (let iz = 0; iz < sz; iz++) {
        const sMesh = new THREE.Mesh(brickStudGeo, bodyMat);
        sMesh.position.set((ix - (sx - 1) / 2) * cell, height / 2 + 0.06, (iz - (sz - 1) / 2) * cell);
        bGroup.add(sMesh);
      }
    }
    return bGroup;
  };

  // Scattered blue, red, and yellow molded ABS bricks matching the mockup composition
  const blueBrick = makeBrick(3, 2, 0.42, 0x0b73c9);
  blueBrick.position.set(2.58, 1.35, -0.55);
  blueBrick.rotation.set(0.32, -0.62, -0.24);
  group.add(blueBrick);

  const redBrick = makeBrick(2, 2, 0.42, 0xd82027);
  redBrick.position.set(3.25, -0.25, 0.45);
  redBrick.rotation.set(0.24, -0.78, 0.22);
  group.add(redBrick);

  const yellowBrick = makeBrick(2, 2, 0.46, 0xffd000);
  yellowBrick.position.set(2.55, -1.48, 1.55);
  yellowBrick.rotation.set(0.18, 0.56, -0.06);
  group.add(yellowBrick);

  const floatingBricks = [
    {mesh: blueBrick, baseY: 1.35, phase: 0.2, speed: 1.25, rotZ: -0.24},
    {mesh: redBrick, baseY: -0.25, phase: 1.9, speed: 1.05, rotZ: 0.22},
    {mesh: yellowBrick, baseY: -1.48, phase: 3.1, speed: 0.9, rotZ: -0.06},
  ];

  return {
    group,
    floatingBricks,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

function HeroOrbitCubeFallback({accentHex, isLight}: {accentHex: string; isLight: boolean}) {
  return (
    <svg
      viewBox="0 0 220 200"
      className="w-full h-full select-none pointer-events-none"
      role="img"
      aria-label="Interactive F2L Rubik's cube preview"
    >
      <defs>
        <radialGradient id="hv-fb-glow" cx="50%" cy="48%" r="48%">
          <stop offset="0%" stopColor={accentHex} stopOpacity={isLight ? '0.24' : '0.34'} />
          <stop offset="55%" stopColor={accentHex} stopOpacity={isLight ? '0.08' : '0.12'} />
          <stop offset="100%" stopColor={accentHex} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="110" cy="96" rx="92" ry="82" fill="url(#hv-fb-glow)" />
      <ellipse cx="110" cy="158" rx="84" ry="22" fill="none" stroke={accentHex} strokeOpacity="0.48" strokeWidth="1.5" strokeDasharray="3 5" />
      <ellipse cx="110" cy="158" rx="60" ry="15" fill="none" stroke={accentHex} strokeOpacity="0.32" strokeWidth="1" />
      <g transform="rotate(-14 110 98)">
        <ellipse cx="110" cy="98" rx="86" ry="30" fill="none" stroke={accentHex} strokeOpacity="0.7" strokeWidth="1.5" />
        <circle cx="190" cy="92" r="4.5" fill={isLight ? accentHex : '#ffffff'} />
      </g>
      <g transform="translate(110 92)">
        {/* Top (Yellow) */}
        <polygon points="0,-52 46,-26 0,0 -46,-26" fill="#090c0b" stroke="#090c0b" strokeWidth="4" strokeLinejoin="round" />
        <polygon points="0,-46 39,-25 0,-4 -39,-25" fill="#f4e416" />
        {/* Left (Blue / Green accent) */}
        <polygon points="-46,-26 0,0 0,52 -46,26" fill="#090c0b" stroke="#090c0b" strokeWidth="4" strokeLinejoin="round" />
        <polygon points="-41,-20 -4,1 -4,45 -41,24" fill="#1878e8" />
        <polygon points="-41,-20 -25,-11 -25,4 -41,-5" fill="#44da24" />
        {/* Right (Red / Orange / White accent) */}
        <polygon points="0,0 46,-26 46,26 0,52" fill="#090c0b" stroke="#090c0b" strokeWidth="4" strokeLinejoin="round" />
        <polygon points="4,1 41,-20 41,24 4,45" fill="#de2224" />
        <polygon points="4,1 19,-7 19,8 4,16" fill="#f46f10" />
        <polygon points="4,30 19,22 19,36 4,45" fill="#f8fafc" />
      </g>
    </svg>
  );
}

export function HeroOrbitCube({theme = 'studio', colorMode, cubeStyle, className = ''}: HeroOrbitCubeProps) {
  const ctxCubeStyle = useCubeStyle();
  const effectiveStyle = cubeStyle ?? ctxCubeStyle;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const fallbackAccent = getThemeDefinition(theme).palettes[colorMode].accent || '#b8f729';
  const isLight = colorMode === 'light';

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const accent = buildAccentPalette(theme, colorMode);
    const soft = isSoftwareGl();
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

    renderer.setPixelRatio(soft ? 1 : Math.min(window.devicePixelRatio || 1, 2));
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

    // Balanced studio rig: low ambient + strong key keeps colors jewel-vivid & bevels sharp
    const isReal = effectiveStyle === 'realistic';
    const ambient = new THREE.AmbientLight(0xffffff, isReal ? (isLight ? 0.28 : 0.22) : isLight ? 1.7 : 1.45);
    const hemi = new THREE.HemisphereLight(
      0xf8fafc,
      isReal ? 0x0f172a : accent.deep.getHex(),
      isReal ? 0.44 : isLight ? 0.65 : 0.72,
    );
    const keyLight = new THREE.DirectionalLight(0xffffff, isReal ? 2.25 : 1.15);
    keyLight.position.set(4.5, 6.8, 5.2);
    const fillLight = new THREE.DirectionalLight(0xdce8ff, isReal ? 0.68 : 0);
    fillLight.position.set(-5.2, 2.2, 3.2);
    const rimLight = new THREE.DirectionalLight(accent.bright.getHex(), isReal ? (isLight ? 0.52 : 0.9) : isLight ? 0.45 : 0.92);
    rimLight.position.set(-4.2, -1.8, -3.5);
    const underGlow = new THREE.PointLight(accent.base.getHex(), isReal ? (isLight ? 1.2 : 3.2) : isLight ? 2.2 : 5.4, 12, 1.8);
    underGlow.position.set(0.1, -2.6, 1.6);
    scene.add(ambient, hemi, keyLight, fillLight, rimLight, underGlow);

    const isBrick = theme === 'brick-studio';

    // Cube rig (authentic sticker colors preserved)
    const cubePivot = new THREE.Group();
    cubePivot.scale.setScalar(isBrick ? 0.8 : 0.84);
    if (isBrick) {
      cubePivot.position.y = 0.08;
    }
    scene.add(cubePivot);

    const cubeModel = createCubeModel(effectiveStyle);
    const heroState = applyMoves(createSolvedCube(), tokenizeMoves("L' U' L U R U' R' U"));
    cubeModel.syncState(heroState, 'Front Right', 'white', 'full');
    cubePivot.add(cubeModel.cubeRoot);

    // Brick Studio procedural dark studded baseplate + scattered colorful ABS bricks
    const brickProps = isBrick ? buildBrickStudioHeroProps(isLight) : null;
    if (brickProps) {
      scene.add(brickProps.group);
    }

    // Elliptical glowing tick-mark dial under the floating cube (hidden under Brick Studio studded baseplate)
    const dialTex = createBaseDialTexture(accent, isLight);
    const dialGeo = new THREE.PlaneGeometry(5.6, 5.6);
    const dialMat = new THREE.MeshBasicMaterial({
      map: dialTex,
      transparent: true,
      depthWrite: false,
      blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const dialMesh = new THREE.Mesh(dialGeo, dialMat);
    dialMesh.rotation.x = -Math.PI / 2;
    dialMesh.position.set(0, -1.92, 0);
    dialMesh.visible = !isBrick;
    scene.add(dialMesh);

    // Subtle secondary glow ring resting on the floor
    const floorRingGeo = new THREE.TorusGeometry(2.22, 0.018, 12, 96);
    const floorRingMat = new THREE.MeshBasicMaterial({
      color: isLight ? accent.base : accent.bright,
      transparent: true,
      opacity: isLight ? 0.45 : 0.74,
      depthWrite: false,
      blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const floorRing = new THREE.Mesh(floorRingGeo, floorRingMat);
    floorRing.rotation.x = Math.PI / 2;
    floorRing.position.set(0, -1.9, 0);
    floorRing.visible = !isBrick;
    scene.add(floorRing);

    // Tilted glowing orbital ring around the floating cube
    const orbitGroup = new THREE.Group();
    orbitGroup.rotation.set(isBrick ? 0.24 : 0.32, isBrick ? -0.14 : -0.18, isBrick ? 0.16 : 0.24);
    orbitGroup.position.set(0, isBrick ? -0.14 : -0.05, 0);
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
    let yaw = 0.62;
    let pitch = 0.28;
    let velYaw = 0;
    let velPitch = 0;
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;
    let orbitAngle = 0.36;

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
    let lastTs = performance.now();
    let elapsed = 0;

    const scheduleNext = () => {
      if (disposed) return;
      if (soft) {
        paceTimer = window.setTimeout(() => {
          paceTimer = null;
          if (!disposed) rafId = window.requestAnimationFrame(tick);
        }, 42);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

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
        cubePivot.position.y = (isBrick ? 0.08 : 0) + Math.sin(elapsed * 1.45) * 0.14;
        if (brickProps) {
          for (const b of brickProps.floatingBricks) {
            b.mesh.position.y = b.baseY + Math.sin(elapsed * b.speed + b.phase) * 0.09;
            b.mesh.rotation.z = b.rotZ + Math.sin(elapsed * 0.8 + b.phase) * 0.04;
          }
        }
      } else {
        cubePivot.position.y = isBrick ? 0.08 : 0;
      }

      cubePivot.rotation.set(pitch, yaw, -0.14);
      dialMesh.rotation.z = prefersReduced ? 0 : elapsed * 0.08;

      _nodePos.set(Math.cos(orbitAngle) * orbitRadiusX, 0, Math.sin(orbitAngle) * orbitRadiusZ);
      nodeMesh.position.copy(_nodePos);

      renderer.render(scene, camera);
      scheduleNext();
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      if (paceTimer !== null) window.clearTimeout(paceTimer);
      ro.disconnect();
      reducedQuery?.removeEventListener?.('change', onMotionChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      cubeModel.dispose();
      brickProps?.dispose();
      dialGeo.dispose();
      dialMat.dispose();
      dialTex.dispose();
      floorRingGeo.dispose();
      floorRingMat.dispose();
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
  }, [theme, colorMode, isLight, effectiveStyle]);

  return (
    <div className={`hv-cube-wrap ${className}`}>
      <div className="hv-cube-aura" aria-hidden="true" />
      {webglFailed ? (
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          <HeroOrbitCubeFallback accentHex={fallbackAccent} isLight={isLight} />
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
