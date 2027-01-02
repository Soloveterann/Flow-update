import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {createSolvedCube} from '../../domain/cube';
import {useCubeAppearance} from '../../state/CubeStyleContext';
import type {CrossColor, CubeStyle} from '../../types';
import {
  createCubeModel,
  createGoldStudioEnv,
  createShadowTexture,
  createStudioSoftboxEnv,
  isSoftwareGl,
} from '../three/cubeModel';

export interface CasesHubCubeProps {
  variant: 'standard' | 'advanced';
  crossColor: CrossColor;
  cubeStyle?: CubeStyle;
  className?: string;
}

const _camTarget = new THREE.Vector3(0, -0.06, 0);

function HubCubeFallback({variant}: {variant: 'standard' | 'advanced'}) {
  const isAdv = variant === 'advanced';
  return (
    <svg viewBox="0 0 120 120" className="w-full h-full p-2" aria-hidden="true">
      <ellipse
        cx="60"
        cy="98"
        rx="40"
        ry="9"
        fill="rgba(0,0,0,0.22)"
      />
      <polygon
        points="60,16 98,38 60,60 22,38"
        fill="#2d333d"
        stroke="#161920"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <polygon
        points="22,38 60,60 60,100 22,78"
        fill={isAdv ? '#e6a825' : '#1878e8'}
        stroke="#161920"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <polygon
        points="60,60 98,38 98,78 60,100"
        fill={isAdv ? '#c98a12' : '#de2224'}
        stroke="#161920"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {!isAdv && (
        <>
          <polygon points="22,38 60,60 60,73.3 22,51.3" fill="#2d333d" opacity="0.92" />
          <polygon points="60,60 98,38 98,51.3 60,73.3" fill="#2d333d" opacity="0.92" />
        </>
      )}
      {isAdv && (
        <>
          <polygon points="22,38 60,60 60,73.3 22,51.3" fill="#2d333d" opacity="0.94" />
          <polygon points="60,60 98,38 98,51.3 60,73.3" fill="#2d333d" opacity="0.94" />
        </>
      )}
    </svg>
  );
}

export function CasesHubCube({
  variant,
  crossColor,
  cubeStyle,
  className = '',
}: CasesHubCubeProps) {
  const {cubeStyle: ctxCubeStyle, internalsColor, magnetColor} = useCubeAppearance();
  const effectiveStyle = cubeStyle ?? ctxCubeStyle;
  const internalsColorRef = useRef(internalsColor);
  const magnetColorRef = useRef(magnetColor);
  const cubeModelRef = useRef<ReturnType<typeof createCubeModel> | null>(null);
  const crossColorRef = useRef(crossColor);
  const variantRef = useRef(variant);

  internalsColorRef.current = internalsColor;
  magnetColorRef.current = magnetColor;
  crossColorRef.current = crossColor;
  variantRef.current = variant;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    cubeModelRef.current?.setAppearance({internalsColor, magnetColor});
  }, [internalsColor, magnetColor]);

  useEffect(() => {
    const model = cubeModelRef.current;
    if (!model) return;
    model.syncState(
      createSolvedCube(),
      'Front Right',
      crossColor,
      'dim-ll',
      undefined,
      variant === 'advanced' ? 'gold-f2l' : 'standard',
    );
  }, [crossColor, variant]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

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
    renderer.toneMappingExposure = effectiveStyle === 'realistic' ? 1.04 : 1;
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    mount.innerHTML = '';
    mount.appendChild(canvas);

    const scene = new THREE.Scene();

    const isReal = effectiveStyle === 'realistic';
    const isAdv = variantRef.current === 'advanced';
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (isReal) {
      envTarget = isAdv ? createGoldStudioEnv(renderer) : createStudioSoftboxEnv(renderer);
      scene.environment = envTarget.texture;
    }

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
    camera.position.set(0, 3.3, 8.2);
    camera.lookAt(_camTarget);

    const ambient = new THREE.AmbientLight(0xffffff, isReal ? (isAdv ? 0.18 : 0.32) : 1.15);
    const hemi = new THREE.HemisphereLight(
      isAdv ? 0xfff5d6 : 0xf8fafc,
      isAdv ? 0x3b2a10 : 0x64748b,
      isReal ? (isAdv ? 0.38 : 0.62) : 0.56,
    );
    const keyLight = new THREE.DirectionalLight(isAdv ? 0xfff7e0 : 0xffffff, isReal ? (isAdv ? 2.4 : 2.3) : 1.65);
    keyLight.position.set(4.5, 6.8, 5.2);
    const fillLight = new THREE.DirectionalLight(isAdv ? 0xffe4a0 : 0xe4eeff, isReal ? (isAdv ? 1.05 : 0.92) : 0.52);
    fillLight.position.set(-5.2, 2.2, 3.2);
    const rimLight = new THREE.DirectionalLight(isAdv ? 0xffd666 : 0xfff8eb, isReal ? (isAdv ? 1.15 : 1.05) : 0.45);
    rimLight.position.set(-2.2, -1.8, -5.0);
    scene.add(ambient, hemi, keyLight, fillLight, rimLight);

    const cubePivot = new THREE.Group();
    cubePivot.scale.setScalar(0.92);
    scene.add(cubePivot);

    const cubeModel = createCubeModel(effectiveStyle, {
      internalsColor: internalsColorRef.current,
      magnetColor: magnetColorRef.current,
    });
    cubeModelRef.current = cubeModel;
    cubeModel.syncState(
      createSolvedCube(),
      'Front Right',
      crossColorRef.current,
      'dim-ll',
      undefined,
      variantRef.current === 'advanced' ? 'gold-f2l' : 'standard',
    );
    cubePivot.add(cubeModel.cubeRoot);

    const shadowTex = createShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(4.2, 4.2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = -2.02;
    shadowMesh.renderOrder = -1;
    scene.add(shadowMesh);

    const resize = () => {
      const rect = mount.getBoundingClientRect();
      const w = Math.max(88, Math.round(rect.width));
      const h = Math.max(88, Math.round(rect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglFailed(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    // Fixed hero 3/4 isometric showcase angle; slight phase offset between Standard and Advanced floating cycles
    const baseYaw = 0.64;
    const basePitch = 0.06;
    let elapsed = variantRef.current === 'advanced' ? 1.55 : 0;
    let disposed = false;
    let rafId = 0;
    let pollTimer = 0;
    let isInView = true;
    let isPageVisible = !document.hidden;
    let running = false;
    let lastRenderTs = performance.now();
    const minFrameMs = !soft && isTouchDevice ? 1000 / 30 : 0;

    const cancelScheduled = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (pollTimer) {
        window.clearTimeout(pollTimer);
        pollTimer = 0;
      }
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext | WebGLRenderingContext;
      const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      if (!isWebGL2 || typeof gl.fenceSync !== 'function') {
        pollTimer = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed || !running) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          pollTimer = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          pollTimer = window.setTimeout(cb, 80);
        }
      };
      pollTimer = window.setTimeout(poll, 5);
    };

    const scheduleNext = () => {
      if (disposed || !running || prefersReduced) return;
      if (soft) {
        afterDraw(tickSoftware);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(isTouchDevice ? 0.08 : 0.05, Math.max(0.001, (now - lastRenderTs) / 1000));
      lastRenderTs = now;

      let floatNorm = 0;
      if (!prefersReduced) {
        elapsed += dt;
        const wave = Math.sin(elapsed * 1.45);
        floatNorm = wave;
        cubePivot.position.y = wave * 0.14;
        if (isAdv) {
          // Gentle specular light sweep keeps 24k gold reflections alive without spinning the cube
          keyLight.position.x = 3.8 + Math.sin(elapsed * 0.95) * 2.1;
          keyLight.position.y = 6.5 + Math.cos(elapsed * 0.72) * 0.9;
        }
      } else {
        cubePivot.position.y = 0;
      }

      // Shadow expands slightly and softens as the cube rises; tightens and darkens as it lowers
      const height01 = (floatNorm + 1) * 0.5;
      shadowMesh.scale.setScalar(0.94 + height01 * 0.16);
      shadowMat.opacity = 0.62 - height01 * 0.2;

      cubePivot.rotation.set(basePitch, baseYaw, 0);
      renderer.render(scene, camera);
    };

    const tickSoftware = () => {
      pollTimer = 0;
      if (disposed || !running || prefersReduced) return;
      renderFrame(performance.now());
      scheduleNext();
    };

    const tick = (now: number) => {
      rafId = 0;
      if (disposed || !running || prefersReduced) return;
      if (minFrameMs > 0 && now - lastRenderTs < minFrameMs - 1) {
        scheduleNext();
        return;
      }
      renderFrame(now);
      scheduleNext();
    };

    const syncLoopState = () => {
      const shouldRun = !disposed && isInView && isPageVisible && !prefersReduced;
      if (shouldRun && !running) {
        running = true;
        lastRenderTs = performance.now();
        scheduleNext();
      } else if (!shouldRun && running) {
        running = false;
        cancelScheduled();
      }
    };

    const onMotionChange = (ev: MediaQueryListEvent) => {
      prefersReduced = ev.matches;
      renderFrame(performance.now());
      syncLoopState();
    };
    reducedQuery?.addEventListener?.('change', onMotionChange);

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

    renderFrame(performance.now());
    syncLoopState();

    return () => {
      disposed = true;
      running = false;
      cancelScheduled();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedQuery?.removeEventListener?.('change', onMotionChange);
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      cubeModelRef.current = null;
      cubeModel.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      if (envTarget) envTarget.dispose();
      renderer.dispose();
      mount.innerHTML = '';
    };
  }, [effectiveStyle, variant]);

  return (
    <div className={`chub-cube-3d ${className}`} aria-hidden="true">
      {webglFailed ? (
        <HubCubeFallback variant={variant} />
      ) : (
        <div ref={mountRef} className="w-full h-full" />
      )}
    </div>
  );
}
