import {type ReactNode, useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {createSolvedCube} from '../../domain/cube';
import type {CubeStyle} from '../../types';
import {createCubeModel, isSoftwareGl, setupLighting, type CubeModelHandle} from '../three/cubeModel';

export interface SettingsCubePreviewControls {
  peeking: boolean;
  onTogglePeek: () => void;
  onResetView: () => void;
}

export interface SettingsCubePreviewProps {
  cubeStyle: CubeStyle;
  internalsColor: string;
  magnetColor: string;
  children?: ReactNode | ((controls: SettingsCubePreviewControls) => ReactNode);
}

const DEFAULT_YAW = -0.62;
const DEFAULT_PITCH = 0.48;
const PEEK_ANGLE_RAD = Math.PI / 4;
const CAMERA_DIST = 9.93;

/**
 * Interactive 3D cube preview embedded inside Appearance Settings.
 * Updates internals and magnet colors live via model.setAppearance() with zero
 * WebGL context teardown, and supports dragging to orbit plus a 45° magnet peek.
 */
export function SettingsCubePreview({
  cubeStyle,
  internalsColor,
  magnetColor,
  children,
}: SettingsCubePreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [peeking, setPeeking] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const modelRef = useRef<CubeModelHandle | null>(null);
  const peekTargetRef = useRef(0);
  const peekAngleRef = useRef(0);
  const layerAttachedRef = useRef(false);
  const internalsRef = useRef(internalsColor);
  const magnetRef = useRef(magnetColor);
  const requestRenderRef = useRef<() => void>(() => {});
  const resetViewRef = useRef<() => void>(() => {});

  internalsRef.current = internalsColor;
  magnetRef.current = magnetColor;
  peekTargetRef.current = peeking ? PEEK_ANGLE_RAD : 0;

  // Trigger smooth animation whenever Peek toggle changes
  useEffect(() => {
    requestRenderRef.current();
  }, [peeking]);

  // Live zero-recreate hardware color updates on every HSV color drag frame
  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;
    model.setAppearance({internalsColor, magnetColor});
    requestRenderRef.current();
  }, [internalsColor, magnetColor]);

  // Create WebGL scene & cube model; rebuild only when cubeStyle switches
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const software = isSoftwareGl();
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !software,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    setWebglFailed(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, software ? 1 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = cubeStyle === 'realistic' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = cubeStyle === 'realistic' ? 1.06 : 1.0;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
    camera.position.set(0, 0, CAMERA_DIST);

    const cleanupLights = setupLighting(scene, cubeStyle, renderer);
    const model = createCubeModel(cubeStyle, {
      internalsColor: internalsRef.current,
      magnetColor: magnetRef.current,
    });
    model.syncState(createSolvedCube(), 'Front Right', 'white', 'full');
    scene.add(model.cubeRoot);
    modelRef.current = model;
    layerAttachedRef.current = false;

    const setRLayerAttached = (attach: boolean) => {
      if (attach === layerAttachedRef.current) return;
      layerAttachedRef.current = attach;
      if (attach) {
        for (const cubie of model.cubies) {
          if (cubie.gx === 1) {
            model.turnPivot.attach(cubie.group);
          }
        }
      } else {
        model.turnPivot.rotation.set(0, 0, 0);
        for (const cubie of model.cubies) {
          if (cubie.gx === 1) {
            model.cubeRoot.attach(cubie.group);
          }
        }
      }
    };

    if (peekTargetRef.current > 0.001) {
      peekAngleRef.current = peekTargetRef.current;
      setRLayerAttached(true);
      model.turnPivot.rotation.x = peekAngleRef.current;
    } else {
      peekAngleRef.current = 0;
    }

    let targetYaw = DEFAULT_YAW;
    let targetPitch = DEFAULT_PITCH;
    let currentYaw = DEFAULT_YAW;
    let currentPitch = DEFAULT_PITCH;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let rafId: number | null = null;
    let lastTs = performance.now();
    let disposed = false;

    const syncSize = () => {
      const w = Math.max(120, Math.round(container.clientWidth));
      const h = 156;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    syncSize();

    const drawFrame = (now: number) => {
      rafId = null;
      if (disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const instant = reducedMotion || software;
      currentYaw = instant ? targetYaw : THREE.MathUtils.damp(currentYaw, targetYaw, 12, dt);
      currentPitch = instant ? targetPitch : THREE.MathUtils.damp(currentPitch, targetPitch, 12, dt);

      const peekTarget = peekTargetRef.current;
      if (peekTarget > 0.001 && !layerAttachedRef.current) {
        setRLayerAttached(true);
      }

      peekAngleRef.current = instant
        ? peekTarget
        : THREE.MathUtils.damp(peekAngleRef.current, peekTarget, 10, dt);

      if (layerAttachedRef.current) {
        model.turnPivot.rotation.x = peekAngleRef.current;
        if (peekTarget <= 0.001 && Math.abs(peekAngleRef.current) < 0.002) {
          peekAngleRef.current = 0;
          model.turnPivot.rotation.x = 0;
          setRLayerAttached(false);
        }
      }

      model.cubeRoot.rotation.order = 'XYZ';
      model.cubeRoot.rotation.x = currentPitch;
      model.cubeRoot.rotation.y = currentYaw;
      renderer.render(scene, camera);

      const stillMoving =
        Math.abs(targetYaw - currentYaw) > 0.001 ||
        Math.abs(targetPitch - currentPitch) > 0.001 ||
        Math.abs(peekTarget - peekAngleRef.current) > 0.002;

      if (stillMoving && !software) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const scheduleRender = () => {
      if (disposed || rafId !== null) return;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(drawFrame);
    };

    requestRenderRef.current = scheduleRender;
    resetViewRef.current = () => {
      targetYaw = DEFAULT_YAW;
      targetPitch = DEFAULT_PITCH;
      scheduleRender();
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      dragging = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!dragging) return;
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      targetYaw += dx * 0.012;
      targetPitch = Math.max(-1.25, Math.min(1.25, targetPitch + dy * 0.012));
      scheduleRender();
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try {
        canvas.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    };

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            syncSize();
            scheduleRender();
          })
        : null;
    ro?.observe(container);

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    // Initial frame
    drawFrame(performance.now());

    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      setRLayerAttached(false);
      model.dispose();
      cleanupLights();
      renderer.dispose();
      modelRef.current = null;
      requestRenderRef.current = () => {};
    };
  }, [cubeStyle]);

  const controls = {
    peeking,
    onTogglePeek: () => setPeeking(v => !v),
    onResetView: () => resetViewRef.current(),
  };

  return (
    <div className="sf-cube-preview" ref={containerRef}>
      <div className="relative">
        {webglFailed ? (
          <div className="h-[156px] flex items-center justify-center p-4 text-center text-xs t-muted">
            Live 3D preview requires WebGL. Color changes still apply to your cube stage and thumbnails.
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="sf-cube-preview-canvas"
            aria-label="Interactive 3D cube appearance preview. Drag to rotate."
          />
        )}

        <span
          className="pointer-events-none absolute left-2.5 bottom-2 text-[10px] font-medium t-muted opacity-75 select-none"
          aria-hidden="true"
        >
          Drag to orbit
        </span>
      </div>

      {children && (
        <div className="p-3 border-t t-divider space-y-2.5">
          {typeof children === 'function' ? children(controls) : children}
        </div>
      )}
    </div>
  );
}
