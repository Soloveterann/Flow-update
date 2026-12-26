import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import type {ColorMode, LearnStatus, ThemeId} from '../../types';
import {Core4DFallback} from './Core4DFallback';
import {
  buildFibonacciSphere,
  projectTesseractVertex,
  readCoreThemePalette,
  TESSERACT_EDGES,
  TESSERACT_VERTICES,
} from './tesseractMath';

export interface Core4DSceneProps {
  statuses: LearnStatus[];
  theme: ThemeId;
  colorMode: ColorMode;
  flareToken: number;
  onActivate: () => void;
  ariaLabel: string;
}

const _projTmp = {x: 0, y: 0, z: 0, wDepth: 0.5};
const _tmpColor = new THREE.Color();
const _tmpAccent = new THREE.Color();
const _tmpText = new THREE.Color();
const _tmpLearned = new THREE.Color();
const _tmpLearning = new THREE.Color();
const _tmpNotLearned = new THREE.Color();

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.72)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.16)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export default function Core4DScene({
  statuses,
  theme,
  colorMode,
  flareToken,
  onActivate,
  ariaLabel,
}: Core4DSceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const statusesRef = useRef<LearnStatus[]>(statuses);
  const onActivateRef = useRef(onActivate);
  const flarePowerRef = useRef(0);
  const lastFlareTokenRef = useRef(0);
  const themeDirtyRef = useRef(true);
  const statusDirtyRef = useRef(true);

  onActivateRef.current = onActivate;

  useEffect(() => {
    statusesRef.current = statuses;
    statusDirtyRef.current = true;
  }, [statuses]);

  useEffect(() => {
    themeDirtyRef.current = true;
  }, [theme, colorMode]);

  useEffect(() => {
    if (flareToken > 0 && flareToken !== lastFlareTokenRef.current) {
      lastFlareTokenRef.current = flareToken;
      flarePowerRef.current = 1;
    }
  }, [flareToken]);

  useEffect(() => {
    const host = hostRef.current;
    const mount = canvasMountRef.current;
    if (!host || !mount) return;

    const isSoftwareGl = detectSoftwareGl();
    const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let prefersReduced = Boolean(reducedMotionQuery?.matches);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'pan-y';
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
    camera.position.set(0, 0, 5.2);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const particleTex = createSoftParticleTexture();

    // 1. Tesseract 4D wireframe (32 edges, 2 vertices per segment = 64 positions + colors)
    const edgePos = new Float32Array(TESSERACT_EDGES.length * 2 * 3);
    const edgeCol = new Float32Array(TESSERACT_EDGES.length * 2 * 3);
    const edgeGeom = new THREE.BufferGeometry();
    const edgePosAttr = new THREE.BufferAttribute(edgePos, 3);
    edgePosAttr.setUsage(THREE.DynamicDrawUsage);
    const edgeColAttr = new THREE.BufferAttribute(edgeCol, 3);
    edgeColAttr.setUsage(THREE.DynamicDrawUsage);
    edgeGeom.setAttribute('position', edgePosAttr);
    edgeGeom.setAttribute('color', edgeColAttr);
    const edgeMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const edgeLines = new THREE.LineSegments(edgeGeom, edgeMat);
    rootGroup.add(edgeLines);

    // 2. Tesseract 16 projected vertices as soft glowing nodes
    const vertPos = new Float32Array(TESSERACT_VERTICES.length * 3);
    const vertGeom = new THREE.BufferGeometry();
    const vertPosAttr = new THREE.BufferAttribute(vertPos, 3);
    vertPosAttr.setUsage(THREE.DynamicDrawUsage);
    vertGeom.setAttribute('position', vertPosAttr);
    const vertMat = new THREE.PointsMaterial({
      size: 0.16,
      map: particleTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0x10b981,
    });
    const vertPoints = new THREE.Points(vertGeom, vertMat);
    rootGroup.add(vertPoints);

    // 3. Soft glowing particle orb wrapping the core (procedural shell)
    const orbCount = 180;
    const orbPos = new Float32Array(orbCount * 3);
    const orbBase = buildFibonacciSphere(orbCount);
    for (let i = 0; i < orbCount; i += 1) {
      const jitter = 0.88 + ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 0.62;
      orbPos[i * 3] = orbBase[i].x * jitter;
      orbPos[i * 3 + 1] = orbBase[i].y * jitter;
      orbPos[i * 3 + 2] = orbBase[i].z * jitter;
    }
    const orbGeom = new THREE.BufferGeometry();
    orbGeom.setAttribute('position', new THREE.BufferAttribute(orbPos, 3));
    const orbMat = new THREE.PointsMaterial({
      size: 0.085,
      map: particleTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0x10b981,
    });
    const orbPoints = new THREE.Points(orbGeom, orbMat);
    rootGroup.add(orbPoints);

    // 4. Inner translucent energy halo (soft sprite behind tesseract)
    const haloMat = new THREE.SpriteMaterial({
      map: particleTex,
      color: 0x10b981,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.scale.set(3.2, 3.2, 1);
    scene.add(haloSprite);

    // 5. Two thin orbital rings framing the tesseract
    const createOrbitRing = (radius: number, opacity: number) => {
      const segs = 96;
      const pts = new Float32Array(segs * 3);
      for (let i = 0; i < segs; i += 1) {
        const a = (i / segs) * Math.PI * 2;
        pts[i * 3] = Math.cos(a) * radius;
        pts[i * 3 + 1] = 0;
        pts[i * 3 + 2] = Math.sin(a) * radius;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const m = new THREE.LineBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      return new THREE.LineLoop(g, m);
    };
    const ringA = createOrbitRing(1.58, 0.34);
    ringA.rotation.set(0.58, 0.2, 0.28);
    rootGroup.add(ringA);

    const ringB = createOrbitRing(1.76, 0.22);
    ringB.rotation.set(-0.72, 0.45, -0.35);
    rootGroup.add(ringB);

    // Expanding flare wave ring (visible only during new-best flare pulse)
    const flareRing = createOrbitRing(1.0, 0);
    flareRing.visible = false;
    scene.add(flareRing);

    // 6. 41 F2L case status nodes on a Fibonacci shell around the core (single draw call)
    const caseCount = 41;
    const caseSphere = buildFibonacciSphere(caseCount);
    const casePos = new Float32Array(caseCount * 3);
    const caseColors = new Float32Array(caseCount * 3);
    const caseStates = new Float32Array(caseCount); // 0 = not learned, 1 = learning, 2 = learned
    const casePhases = new Float32Array(caseCount);
    for (let i = 0; i < caseCount; i += 1) {
      casePos[i * 3] = caseSphere[i].x * 1.48;
      casePos[i * 3 + 1] = caseSphere[i].y * 1.48;
      casePos[i * 3 + 2] = caseSphere[i].z * 1.48;
      casePhases[i] = i * 0.41;
    }
    const caseGeom = new THREE.BufferGeometry();
    caseGeom.setAttribute('position', new THREE.BufferAttribute(casePos, 3));
    const caseColorAttr = new THREE.BufferAttribute(caseColors, 3);
    caseColorAttr.setUsage(THREE.DynamicDrawUsage);
    caseGeom.setAttribute('color', caseColorAttr);
    const caseStateAttr = new THREE.BufferAttribute(caseStates, 1);
    caseStateAttr.setUsage(THREE.DynamicDrawUsage);
    caseGeom.setAttribute('aState', caseStateAttr);
    caseGeom.setAttribute('aPhase', new THREE.BufferAttribute(casePhases, 1));

    const caseMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: {value: 0},
        uPixelRatio: {value: renderer.getPixelRatio()},
        uFlare: {value: 0},
        uIsLight: {value: 0},
      },
      vertexShader: /* glsl */ `
        attribute float aState;
        attribute float aPhase;
        attribute vec3 color;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uFlare;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float pulse = 0.5 + 0.5 * sin(uTime * 3.1 + aPhase);
          float baseSize = 7.5;
          float alpha = 0.34;
          if (aState > 1.5) {
            baseSize = 13.5 + uFlare * 4.5;
            alpha = 0.98;
          } else if (aState > 0.5) {
            baseSize = 9.5 + pulse * 4.0 + uFlare * 3.0;
            alpha = 0.62 + pulse * 0.36;
          } else {
            baseSize = 6.2 + uFlare * 2.0;
            alpha = 0.28 + uFlare * 0.2;
          }
          vAlpha = alpha;
          gl_PointSize = baseSize * uPixelRatio * (4.8 / max(1.5, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIsLight;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.08, d);
          float hot = smoothstep(0.24, 0.0, d);
          vec3 col = mix(vColor, vec3(1.0), hot * (1.0 - uIsLight * 0.65));
          gl_FragColor = vec4(col, core * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const casePoints = new THREE.Points(caseGeom, caseMat);
    rootGroup.add(casePoints);

    // Pre-allocated projected vertices buffer
    const projectedVerts = TESSERACT_VERTICES.map(() => ({x: 0, y: 0, z: 0, wDepth: 0.5}));

    let isLightMode = false;
    const syncTheme = () => {
      const pal = readCoreThemePalette();
      isLightMode = pal.isLight;
      _tmpAccent.set(pal.accent);
      _tmpText.set(pal.text);
      _tmpLearned.set(pal.learned);
      _tmpLearning.set(pal.learning);
      _tmpNotLearned.set(pal.notLearned);

      const blend = pal.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
      edgeMat.blending = blend;
      vertMat.blending = blend;
      orbMat.blending = blend;
      haloMat.blending = blend;
      (ringA.material as THREE.LineBasicMaterial).blending = blend;
      (ringB.material as THREE.LineBasicMaterial).blending = blend;
      (flareRing.material as THREE.LineBasicMaterial).blending = blend;
      caseMat.blending = blend;
      caseMat.uniforms.uIsLight.value = pal.isLight ? 1 : 0;

      edgeMat.opacity = pal.isLight ? 0.85 : 0.94;
      vertMat.color.copy(_tmpAccent);
      vertMat.opacity = pal.isLight ? 0.82 : 0.92;
      orbMat.color.copy(_tmpAccent);
      orbMat.opacity = pal.isLight ? 0.28 : 0.44;
      haloMat.color.copy(_tmpAccent);
      haloMat.opacity = pal.isLight ? 0.14 : 0.24;
      (ringA.material as THREE.LineBasicMaterial).color.copy(_tmpAccent);
      (ringA.material as THREE.LineBasicMaterial).opacity = pal.isLight ? 0.34 : 0.36;
      (ringB.material as THREE.LineBasicMaterial).color.copy(_tmpText).lerp(_tmpAccent, 0.55);
      (ringB.material as THREE.LineBasicMaterial).opacity = pal.isLight ? 0.2 : 0.24;
      (flareRing.material as THREE.LineBasicMaterial).color.copy(_tmpAccent);
      statusDirtyRef.current = true;
      themeDirtyRef.current = false;
    };

    const syncCaseStatuses = () => {
      const list = statusesRef.current;
      for (let i = 0; i < caseCount; i += 1) {
        const st = list[i] || 'Not Learned';
        if (st === 'Learned') {
          caseStates[i] = 2;
          _tmpColor.copy(_tmpLearned);
        } else if (st === 'Learning') {
          caseStates[i] = 1;
          _tmpColor.copy(_tmpLearning);
        } else {
          caseStates[i] = 0;
          _tmpColor.copy(_tmpNotLearned);
        }
        caseColors[i * 3] = _tmpColor.r;
        caseColors[i * 3 + 1] = _tmpColor.g;
        caseColors[i * 3 + 2] = _tmpColor.b;
      }
      caseStateAttr.needsUpdate = true;
      caseColorAttr.needsUpdate = true;
      statusDirtyRef.current = false;
    };

    const updateTesseractGeometry = (angleXW: number, angleYZ: number, angleXY: number, flare: number) => {
      const scale = 0.72 + flare * 0.08;
      for (let i = 0; i < TESSERACT_VERTICES.length; i += 1) {
        projectTesseractVertex(
          TESSERACT_VERTICES[i],
          angleXW,
          angleYZ,
          angleXY,
          3.15,
          scale,
          _projTmp,
        );
        const dst = projectedVerts[i];
        dst.x = _projTmp.x;
        dst.y = _projTmp.y;
        dst.z = _projTmp.z;
        dst.wDepth = _projTmp.wDepth;
        vertPos[i * 3] = dst.x;
        vertPos[i * 3 + 1] = dst.y;
        vertPos[i * 3 + 2] = dst.z;
      }
      vertPosAttr.needsUpdate = true;

      for (let i = 0; i < TESSERACT_EDGES.length; i += 1) {
        const [a, b] = TESSERACT_EDGES[i];
        const pa = projectedVerts[a];
        const pb = projectedVerts[b];
        const base = i * 6;
        edgePos[base] = pa.x;
        edgePos[base + 1] = pa.y;
        edgePos[base + 2] = pa.z;
        edgePos[base + 3] = pb.x;
        edgePos[base + 4] = pb.y;
        edgePos[base + 5] = pb.z;

        const brightA = (isLightMode ? 0.42 : 0.34) + pa.wDepth * (isLightMode ? 0.52 : 0.66) + flare * 0.35;
        const brightB = (isLightMode ? 0.42 : 0.34) + pb.wDepth * (isLightMode ? 0.52 : 0.66) + flare * 0.35;
        edgeCol[base] = Math.min(1, _tmpAccent.r * brightA);
        edgeCol[base + 1] = Math.min(1, _tmpAccent.g * brightA);
        edgeCol[base + 2] = Math.min(1, _tmpAccent.b * brightA);
        edgeCol[base + 3] = Math.min(1, _tmpAccent.r * brightB);
        edgeCol[base + 4] = Math.min(1, _tmpAccent.g * brightB);
        edgeCol[base + 5] = Math.min(1, _tmpAccent.b * brightB);
      }
      edgePosAttr.needsUpdate = true;
      edgeColAttr.needsUpdate = true;
    };

    const resize = () => {
      const rect = host.getBoundingClientRect();
      const w = Math.max(180, Math.round(rect.width));
      const h = Math.max(180, Math.round(rect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      caseMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    };

    syncTheme();
    syncCaseStatuses();
    resize();
    updateTesseractGeometry(0.55, 0.4, 0.2, 0);

    // Observe theme attribute mutations on <html> for instant palette sync
    const themeObs = new MutationObserver(() => {
      themeDirtyRef.current = true;
      if (prefersReduced) {
        syncTheme();
        syncCaseStatuses();
        updateTesseractGeometry(angleXW, angleYZ, angleXY, 0);
        renderer.render(scene, camera);
      }
    });
    themeObs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-mode', 'style'],
    });

    const ro = new ResizeObserver(() => {
      resize();
      if (prefersReduced) {
        renderer.render(scene, camera);
      }
    });
    ro.observe(host);

    // Pointer / touch gentle tilt + tap detection
    let targetRotX = 0;
    let targetRotY = 0;
    let currentRotX = 0;
    let currentRotY = 0;
    let downX = 0;
    let downY = 0;
    let pointerDown = false;

    const handlePointerMove = (ev: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
      targetRotY = THREE.MathUtils.clamp(nx * 0.38, -0.45, 0.45);
      targetRotX = THREE.MathUtils.clamp(ny * 0.28, -0.35, 0.35);
    };
    const handlePointerLeave = () => {
      targetRotX = 0;
      targetRotY = 0;
    };
    const handlePointerDown = (ev: PointerEvent) => {
      pointerDown = true;
      downX = ev.clientX;
      downY = ev.clientY;
    };
    const handlePointerUp = (ev: PointerEvent) => {
      if (!pointerDown) return;
      pointerDown = false;
      if (contextLost) return;
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist < 10) {
        onActivateRef.current();
      }
    };

    host.addEventListener('pointermove', handlePointerMove, {passive: true});
    host.addEventListener('pointerleave', handlePointerLeave, {passive: true});
    host.addEventListener('pointerdown', handlePointerDown, {passive: true});
    host.addEventListener('pointerup', handlePointerUp, {passive: true});

    let contextLost = false;
    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      contextLost = true;
      setWebglFailed(true);
    };
    const handleContextRestored = () => {
      contextLost = false;
      setWebglFailed(false);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    let inView = true;
    let docVisible = !document.hidden;
    let frameId = 0;
    let disposed = false;
    let lastTs = performance.now();
    let elapsed = 0;
    let angleXW = 0.55;
    let angleYZ = 0.4;
    let angleXY = 0.2;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const scheduleNext = () => {
      if (disposed || prefersReduced || !inView || !docVisible || contextLost) return;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (frameId) {
        window.cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
        frameId = 0;
      }
    };

    const tick = () => {
      if (disposed || contextLost) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (themeDirtyRef.current) syncTheme();
      if (statusDirtyRef.current) syncCaseStatuses();

      const flare = flarePowerRef.current;
      if (flare > 0.004) {
        flarePowerRef.current = Math.max(0, flare - dt * 0.62);
      } else {
        flarePowerRef.current = 0;
      }

      elapsed += dt;
      const spinBoost = 1 + flare * 3.2;
      angleXW += dt * 0.36 * spinBoost;
      angleYZ += dt * 0.21 * spinBoost;
      angleXY += dt * 0.12 * spinBoost;

      currentRotX = THREE.MathUtils.damp(currentRotX, targetRotX, 5.5, dt);
      currentRotY = THREE.MathUtils.damp(currentRotY, targetRotY, 5.5, dt);
      rootGroup.rotation.x = currentRotX + Math.sin(elapsed * 0.31) * 0.06;
      rootGroup.rotation.y = currentRotY + elapsed * 0.11;

      orbPoints.rotation.y = -elapsed * 0.08;
      ringA.rotation.z += dt * 0.16 * spinBoost;
      ringB.rotation.x -= dt * 0.12 * spinBoost;

      const haloPulse = (isLightMode ? 0.12 : 0.22) + Math.sin(elapsed * 1.4) * 0.03 + flare * 0.28;
      haloMat.opacity = haloPulse;
      const haloSize = 3.1 + Math.sin(elapsed * 1.1) * 0.12 + flare * 1.15;
      haloSprite.scale.set(haloSize, haloSize, 1);

      if (flare > 0.02) {
        flareRing.visible = true;
        const wave = 1 - flare;
        flareRing.scale.setScalar(0.85 + wave * 2.2);
        flareRing.rotation.set(0.4 + wave * 0.6, wave * 0.8, 0.2);
        (flareRing.material as THREE.LineBasicMaterial).opacity = flare * 0.72;
      } else {
        flareRing.visible = false;
      }

      caseMat.uniforms.uTime.value = elapsed;
      caseMat.uniforms.uFlare.value = flare;

      updateTesseractGeometry(angleXW, angleYZ, angleXY, flare);
      renderer.render(scene, camera);
      scheduleNext();
    };

    const startOrRenderStatic = () => {
      stopLoop();
      if (disposed || contextLost) return;
      if (prefersReduced) {
        if (themeDirtyRef.current) syncTheme();
        if (statusDirtyRef.current) syncCaseStatuses();
        updateTesseractGeometry(angleXW, angleYZ, angleXY, 0);
        renderer.render(scene, camera);
        return;
      }
      if (inView && docVisible) {
        lastTs = performance.now();
        if (isSoftwareGl) {
          renderer.render(scene, camera);
          afterDraw(tick);
        } else {
          frameId = window.requestAnimationFrame(tick);
        }
      }
    };

    const io = new IntersectionObserver(
      entries => {
        const visible = entries.some(entry => entry.isIntersecting);
        inView = visible;
        if (visible && docVisible) startOrRenderStatic();
        else stopLoop();
      },
      {threshold: 0.05},
    );
    io.observe(host);

    const handleVisibility = () => {
      docVisible = !document.hidden;
      if (docVisible && inView) startOrRenderStatic();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const handleMotionChange = (ev: MediaQueryListEvent) => {
      prefersReduced = ev.matches;
      startOrRenderStatic();
    };
    reducedMotionQuery?.addEventListener?.('change', handleMotionChange);

    startOrRenderStatic();

    return () => {
      disposed = true;
      stopLoop();
      io.disconnect();
      ro.disconnect();
      themeObs.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      reducedMotionQuery?.removeEventListener?.('change', handleMotionChange);
      host.removeEventListener('pointermove', handlePointerMove);
      host.removeEventListener('pointerleave', handlePointerLeave);
      host.removeEventListener('pointerdown', handlePointerDown);
      host.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);

      edgeGeom.dispose();
      edgeMat.dispose();
      vertGeom.dispose();
      vertMat.dispose();
      orbGeom.dispose();
      orbMat.dispose();
      haloMat.dispose();
      ringA.geometry.dispose();
      (ringA.material as THREE.Material).dispose();
      ringB.geometry.dispose();
      (ringB.material as THREE.Material).dispose();
      flareRing.geometry.dispose();
      (flareRing.material as THREE.Material).dispose();
      caseGeom.dispose();
      caseMat.dispose();
      particleTex.dispose();
      renderer.dispose();
      if (canvas.parentNode === mount) {
        mount.removeChild(canvas);
      }
    };
  }, []);

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      onActivate();
    }
  };

  return (
    <div
      ref={hostRef}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      onClick={() => {
        if (webglFailed) onActivate();
      }}
      className="home-core4d-stage cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--t-accent)]"
    >
      {webglFailed ? (
        <Core4DFallback statuses={statuses} />
      ) : (
        <div ref={canvasMountRef} className="w-full h-full" />
      )}
    </div>
  );
}
