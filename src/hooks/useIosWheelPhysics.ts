import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {playHapticTick} from '../domain/sound';

export interface UseIosWheelPhysicsOptions {
  /** Current committed index/value (integer). */
  value: number;
  /** Minimum integer value (inclusive). */
  min: number;
  /** Maximum integer value (inclusive), or null for unbounded upward scrolling. */
  max: number | null;
  /** Row pitch in pixels used to convert pointer deltas into item steps. */
  itemHeight: number;
  /** Callback fired when a committed integer value is selected or snapped. */
  onChange: (next: number) => void;
  /** Whether haptic vibration ticks are enabled. */
  hapticsOn: boolean;
  /** If true, calls onChange live as each boundary detent is crossed during drag/inertia. */
  liveChange?: boolean;
  /** Tap zone deadband around center (px) when distinguishing top/bottom taps. */
  tapDeadbandPx?: number;
  /** Enable tapping above/below center to step +1 / -1 (or toward tapped card). */
  enableStepTap?: boolean;
  /**
   * Optional imperative frame callback invoked on every pointer/RAF/wheel update.
   * When provided, React state only updates on integer detent crossings so 3D wheel
   * motion runs at locked 60–120fps with zero per-frame React reconciliation.
   */
  onVisualFrame?: (pos: number) => void;
}

const TAP_SLOP_PX = 6;
const VELOCITY_HISTORY_MS = 100;
const FRICTION_PER_MS = 0.0042;
const SNAP_STIFFNESS = 16;

function rubberBand(overshoot: number, limit: number): number {
  const c = 0.55;
  const abs = Math.abs(overshoot);
  const damped = (abs * limit * c) / (limit + c * abs);
  return overshoot < 0 ? -damped : damped;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Shared Apple iOS UIPickerView-style cylindrical wheel physics hook.
 * Provides smooth pointer drag with velocity-based inertia, edge rubber-banding,
 * spring snap to integer detents, wheel accumulation, haptic ticks on every
 * detent crossing, and keyboard stepping.
 */
export function useIosWheelPhysics({
  value,
  min,
  max,
  itemHeight,
  onChange,
  hapticsOn,
  liveChange = false,
  tapDeadbandPx = 12,
  enableStepTap = true,
  onVisualFrame,
}: UseIosWheelPhysicsOptions) {
  const clampInt = useCallback(
    (n: number) => {
      const r = Math.round(n);
      if (r < min) return min;
      if (max !== null && r > max) return max;
      return r;
    },
    [min, max],
  );

  const applyBounds = useCallback(
    (raw: number) => {
      if (raw < min) {
        return min + rubberBand(raw - min, 0.9);
      }
      if (max !== null && raw > max) {
        return max + rubberBand(raw - max, 0.9);
      }
      return raw;
    },
    [min, max],
  );

  const [visualPos, setVisualPos] = useState<number>(() => clampInt(value));
  const [isDragging, setIsDragging] = useState(false);

  const visualPosRef = useRef(clampInt(value));
  const lastReactIntRef = useRef(clampInt(value));
  const lastDetentRef = useRef(clampInt(value));
  const isDraggingRef = useRef(false);
  const targetPosRef = useRef<number | null>(null);
  const velocityRef = useRef(0); // items per ms
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef(0);
  const wheelAccumRef = useRef(0);
  const wheelSnapTimerRef = useRef<number | null>(null);
  const samplesRef = useRef<Array<{t: number; y: number}>>([]);
  const onChangeRef = useRef(onChange);
  const hapticsRef = useRef(hapticsOn);
  const liveChangeRef = useRef(liveChange);
  const onVisualFrameRef = useRef(onVisualFrame);

  onChangeRef.current = onChange;
  hapticsRef.current = hapticsOn;
  liveChangeRef.current = liveChange;
  onVisualFrameRef.current = onVisualFrame;

  const emitVisual = useCallback(
    (pos: number, forceReact = false) => {
      visualPosRef.current = pos;
      const frameCb = onVisualFrameRef.current;
      if (frameCb) {
        frameCb(pos);
        const rounded = clampInt(pos);
        if (forceReact || rounded !== lastReactIntRef.current) {
          lastReactIntRef.current = rounded;
          setVisualPos(rounded);
        }
      } else {
        setVisualPos(pos);
      }
    },
    [clampInt],
  );

  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startPos: number;
    moved: boolean;
  } | null>(null);

  const stopAnim = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const notifyDetent = useCallback(
    (rawPos: number, forceCommit = false) => {
      const snapped = clampInt(rawPos);
      if (snapped !== lastDetentRef.current) {
        lastDetentRef.current = snapped;
        playHapticTick(hapticsRef.current, 8);
        if (liveChangeRef.current || forceCommit) {
          onChangeRef.current(snapped);
        }
      } else if (forceCommit) {
        onChangeRef.current(snapped);
      }
    },
    [clampInt],
  );

  const animateToSettle = useCallback(() => {
    stopAnim();
    if (prefersReducedMotion()) {
      const target =
        targetPosRef.current !== null ? clampInt(targetPosRef.current) : clampInt(visualPosRef.current);
      targetPosRef.current = null;
      velocityRef.current = 0;
      emitVisual(target, true);
      notifyDetent(target, true);
      return;
    }

    lastTsRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(40, Math.max(1, now - lastTsRef.current));
      lastTsRef.current = now;

      let pos = visualPosRef.current;

      if (targetPosRef.current !== null) {
        const target = targetPosRef.current;
        const alpha = 1 - Math.exp((-SNAP_STIFFNESS * dt) / 1000);
        pos += (target - pos) * alpha;
        if (Math.abs(target - pos) < 0.002) {
          pos = target;
          targetPosRef.current = null;
          emitVisual(pos, true);
          notifyDetent(pos, true);
          rafRef.current = null;
          return;
        }
        emitVisual(pos, false);
        notifyDetent(pos, false);
        rafRef.current = window.requestAnimationFrame(tick);
        return;
      }

      // Inertia phase
      let v = velocityRef.current;
      const outLow = pos < min;
      const outHigh = max !== null && pos > max;
      if (outLow || outHigh) {
        // Snap smoothly back from rubber-band edge
        targetPosRef.current = clampInt(pos);
        velocityRef.current = 0;
        rafRef.current = window.requestAnimationFrame(tick);
        return;
      }

      pos += v * dt;
      v *= Math.exp(-FRICTION_PER_MS * dt);
      velocityRef.current = v;

      if (pos < min || (max !== null && pos > max)) {
        pos = applyBounds(pos);
        targetPosRef.current = clampInt(pos);
        velocityRef.current = 0;
      } else if (Math.abs(v) < 0.00075) {
        targetPosRef.current = clampInt(pos);
        velocityRef.current = 0;
      }

      emitVisual(pos, false);
      notifyDetent(pos, false);
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [stopAnim, clampInt, emitVisual, notifyDetent, min, max, applyBounds]);

  // Sync external value changes when not actively dragging or animating
  useEffect(() => {
    const next = clampInt(value);
    if (!dragRef.current && rafRef.current === null && Math.abs(visualPosRef.current - next) > 0.001) {
      lastDetentRef.current = next;
      emitVisual(next, true);
    }
  }, [value, clampInt, emitVisual]);

  useEffect(() => {
    return () => {
      stopAnim();
      if (wheelSnapTimerRef.current !== null) window.clearTimeout(wheelSnapTimerRef.current);
    };
  }, [stopAnim]);

  const snapTo = useCallback(
    (next: number, playTick = true) => {
      const clamped = clampInt(next);
      velocityRef.current = 0;
      if (clamped !== lastDetentRef.current && playTick) {
        lastDetentRef.current = clamped;
        playHapticTick(hapticsRef.current, 9);
      }
      if (prefersReducedMotion()) {
        stopAnim();
        targetPosRef.current = null;
        emitVisual(clamped, true);
        onChangeRef.current(clamped);
        return;
      }
      targetPosRef.current = clamped;
      animateToSettle();
    },
    [clampInt, stopAnim, emitVisual, animateToSettle],
  );

  const handlePointerDown = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      stopAnim();
      targetPosRef.current = null;
      velocityRef.current = 0;
      ev.currentTarget.focus({preventScroll: true});
      samplesRef.current = [{t: performance.now(), y: ev.clientY}];
      dragRef.current = {
        pointerId: ev.pointerId,
        startY: ev.clientY,
        startPos: visualPosRef.current,
        moved: false,
      };
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {
        // ignore if unsupported
      }
    },
    [stopAnim],
  );

  const handlePointerMove = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== ev.pointerId) return;
      const dy = drag.startY - ev.clientY;
      if (!drag.moved && Math.abs(dy) >= TAP_SLOP_PX) {
        drag.moved = true;
        isDraggingRef.current = true;
        setIsDragging(true);
      }
      if (!drag.moved) return;
      const now = performance.now();
      const samples = samplesRef.current;
      samples.push({t: now, y: ev.clientY});
      while (samples.length > 2 && now - samples[0].t > VELOCITY_HISTORY_MS) {
        samples.shift();
      }
      const raw = drag.startPos + dy / itemHeight;
      const bounded = applyBounds(raw);
      emitVisual(bounded, false);
      notifyDetent(bounded, false);
    },
    [itemHeight, applyBounds, emitVisual, notifyDetent],
  );

  const finishDrag = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== ev.pointerId) return;
      dragRef.current = null;
      if (isDraggingRef.current) {
        // Keep isDraggingRef true until next macrotask so trailing click handler ignores drag release
        window.setTimeout(() => {
          isDraggingRef.current = false;
        }, 0);
      }
      setIsDragging(false);
      try {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }

      if (cancelled) {
        targetPosRef.current = clampInt(visualPosRef.current);
        velocityRef.current = 0;
        animateToSettle();
        return;
      }

      if (!drag.moved) {
        if (enableStepTap) {
          const rect = ev.currentTarget.getBoundingClientRect();
          const midY = rect.top + rect.height / 2;
          const cur = clampInt(value);
          if (ev.clientY < midY - tapDeadbandPx) {
            snapTo(cur + 1, true);
          } else if (ev.clientY > midY + tapDeadbandPx) {
            snapTo(cur - 1, true);
          }
        }
        return;
      }

      const samples = samplesRef.current;
      let v = 0;
      if (samples.length >= 2) {
        const first = samples[0];
        const last = samples[samples.length - 1];
        const dt = last.t - first.t;
        if (dt > 8 && performance.now() - last.t < 90) {
          v = (first.y - last.y) / itemHeight / dt; // items/ms
          v = Math.max(-0.022, Math.min(0.022, v));
        }
      }
      velocityRef.current = v;
      if (Math.abs(v) < 0.0011) {
        targetPosRef.current = clampInt(visualPosRef.current);
        velocityRef.current = 0;
      } else {
        targetPosRef.current = null;
      }
      animateToSettle();
    },
    [clampInt, animateToSettle, enableStepTap, value, tapDeadbandPx, snapTo, itemHeight],
  );

  const handleWheel = useCallback(
    (ev: ReactWheelEvent<HTMLDivElement>) => {
      ev.preventDefault();
      stopAnim();
      targetPosRef.current = null;
      velocityRef.current = 0;
      wheelAccumRef.current += ev.deltaY;
      const stepDelta = wheelAccumRef.current / (itemHeight * 0.95);
      wheelAccumRef.current = 0;
      const nextRaw = applyBounds(visualPosRef.current + stepDelta);
      emitVisual(nextRaw, false);
      notifyDetent(nextRaw, false);

      if (wheelSnapTimerRef.current !== null) window.clearTimeout(wheelSnapTimerRef.current);
      wheelSnapTimerRef.current = window.setTimeout(() => {
        wheelSnapTimerRef.current = null;
        targetPosRef.current = clampInt(visualPosRef.current);
        velocityRef.current = 0;
        animateToSettle();
      }, 90);
    },
    [stopAnim, itemHeight, applyBounds, emitVisual, notifyDetent, clampInt, animateToSettle],
  );

  const handleKeyDown = useCallback(
    (ev: ReactKeyboardEvent<HTMLDivElement>, invertVertical = false) => {
      const cur = clampInt(value);
      const upDelta = invertVertical ? -1 : 1;
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        snapTo(cur + upDelta, true);
      } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        snapTo(cur - upDelta, true);
      } else if (ev.key === 'PageUp') {
        ev.preventDefault();
        snapTo(cur + upDelta * 5, true);
      } else if (ev.key === 'PageDown') {
        ev.preventDefault();
        snapTo(cur - upDelta * 5, true);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        snapTo(min, true);
      } else if (ev.key === 'End' && max !== null) {
        ev.preventDefault();
        snapTo(max, true);
      }
    },
    [clampInt, value, snapTo, min, max],
  );

  return {
    visualPos,
    visualPosRef,
    isDragging,
    isDraggingRef,
    snapTo,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp: (ev: ReactPointerEvent<HTMLDivElement>) => finishDrag(ev, false),
    handlePointerCancel: (ev: ReactPointerEvent<HTMLDivElement>) => finishDrag(ev, true),
    handleWheel,
    handleKeyDown,
  };
}
