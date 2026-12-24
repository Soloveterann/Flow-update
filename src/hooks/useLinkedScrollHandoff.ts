import {useEffect} from 'react';
import type {RefObject} from 'react';

const SPLIT_MEDIA_QUERY = '(max-width: 1023px) and (min-height: 640px)';
const ALGS_TOP_GAP_PX = 8;
const EPS = 0.5;
const AXIS_LOCK_PX = 6;
const MIN_FLING_VELOCITY = 0.08; // px per ms
const MAX_FLING_VELOCITY = 2.6; // px per ms
const FRICTION = 0.94; // per 16ms frame

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function hasHorizontalScrollableAncestor(target: EventTarget | null, stopAt: HTMLElement): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== stopAt) {
    if (node.scrollWidth > node.clientWidth + 1) {
      const style = window.getComputedStyle(node);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function hasNestedVerticalScrollRoom(
  target: EventTarget | null,
  stopAt: HTMLElement,
  dy: number,
): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== stopAt) {
    if (node.scrollHeight > node.clientHeight + 1) {
      const style = window.getComputedStyle(node);
      if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
        if (dy > 0 && node.scrollTop < node.scrollHeight - node.clientHeight - EPS) return true;
        if (dy < 0 && node.scrollTop > EPS) return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function normalizeWheelDelta(ev: WheelEvent, pageHeight: number): {dx: number; dy: number} {
  let scale = 1;
  if (ev.deltaMode === 1) scale = 16;
  else if (ev.deltaMode === 2) scale = pageHeight || window.innerHeight;
  return {dx: ev.deltaX * scale, dy: ev.deltaY * scale};
}

/**
 * Coordinates vertical scrolling between the outer Case Detail scroll container
 * (.cd-grid) and the inner Algorithms card (.cd-algs) on narrow split viewports:
 * - Scrolling down tucks the Solve/Setup card behind the sticky 3D cube dock first,
 *   stopping the Algorithms card 8px below the dock, then continues into the rows.
 * - Scrolling up scrolls the algorithm rows to the top first, then brings the
 *   Solve/Setup card back out from behind the 3D cube dock.
 */
export function useLinkedScrollHandoff(
  gridRef: RefObject<HTMLElement | null>,
  dockRef: RefObject<HTMLElement | null>,
  activeKey?: string | number,
): void {
  useEffect(() => {
    const grid = gridRef.current;
    const dock = dockRef.current;
    if (!grid || !dock || typeof window === 'undefined') return;

    const algs = grid.querySelector<HTMLElement>('.cd-algs');
    if (!algs) return;

    const mq = typeof window.matchMedia === 'function' ? window.matchMedia(SPLIT_MEDIA_QUERY) : null;
    const isActiveLayout = () => (mq ? mq.matches : false);

    let rafId: number | null = null;

    const stopMomentum = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const getTuckStop = () => {
      const dockHeight = dock.getBoundingClientRect().height;
      const gridRect = grid.getBoundingClientRect();
      const algsRect = algs.getBoundingClientRect();
      const algsTopInGrid = algsRect.top - gridRect.top + grid.scrollTop;
      const desiredTuck = Math.max(0, algsTopInGrid - dockHeight - ALGS_TOP_GAP_PX);
      const maxGridScroll = Math.max(0, grid.scrollHeight - grid.clientHeight);
      return Math.min(desiredTuck, maxGridScroll);
    };

    const applyDelta = (dy: number): number => {
      if (dy === 0) return 0;
      const tuckStop = getTuckStop();
      const maxAlgsScroll = Math.max(0, algs.scrollHeight - algs.clientHeight);
      let remaining = dy;

      if (dy > 0) {
        const gridRoom = Math.max(0, tuckStop - grid.scrollTop);
        if (gridRoom > EPS) {
          const take = Math.min(remaining, gridRoom);
          grid.scrollTop += take;
          remaining -= take;
        }
        if (remaining > 0) {
          const algsRoom = Math.max(0, maxAlgsScroll - algs.scrollTop);
          const take = Math.min(remaining, algsRoom);
          algs.scrollTop += take;
          remaining -= take;
        }
      } else {
        const absRem = -remaining;
        const algsBack = Math.max(0, algs.scrollTop);
        let left = absRem;
        if (algsBack > EPS) {
          const take = Math.min(left, algsBack);
          algs.scrollTop -= take;
          left -= take;
        }
        if (left > 0) {
          const gridBack = Math.max(0, grid.scrollTop);
          const take = Math.min(left, gridBack);
          grid.scrollTop -= take;
          left -= take;
        }
        remaining = -left;
      }

      return dy - remaining;
    };

    const startMomentum = (initialVelocity: number) => {
      stopMomentum();
      let velocity = Math.max(-MAX_FLING_VELOCITY, Math.min(MAX_FLING_VELOCITY, initialVelocity));
      if (Math.abs(velocity) < MIN_FLING_VELOCITY) return;
      let prevTime = performance.now();

      const step = (now: number) => {
        const dt = Math.min(48, Math.max(1, now - prevTime));
        prevTime = now;
        const delta = velocity * dt;
        const consumed = applyDelta(delta);
        const decay = Math.pow(FRICTION, dt / 16);
        velocity *= decay;

        if (Math.abs(consumed) < 0.1 || Math.abs(velocity) < 0.02) {
          rafId = null;
          return;
        }
        rafId = window.requestAnimationFrame(step);
      };

      rafId = window.requestAnimationFrame(step);
    };

    const handleWheel = (ev: WheelEvent) => {
      if (!isActiveLayout() || ev.ctrlKey) return;
      if (isEditableTarget(ev.target)) return;

      const {dx, dy} = normalizeWheelDelta(ev, algs.clientHeight);
      if (Math.abs(dy) < EPS || Math.abs(dx) > Math.abs(dy)) return;
      if (hasNestedVerticalScrollRoom(ev.target, algs, dy)) return;

      stopMomentum();

      const tuckStop = getTuckStop();
      if (dy > 0) {
        if (grid.scrollTop < tuckStop - EPS) {
          ev.preventDefault();
          applyDelta(dy);
        }
        return;
      }

      // dy < 0: let inner list scroll up until reaching top row, then reveal Solve/Setup.
      if (grid.scrollTop > EPS && algs.scrollTop + dy <= EPS) {
        ev.preventDefault();
        applyDelta(dy);
      }
    };

    // Touch gesture tracking
    let tracking = false;
    let manualScroll = false;
    let axis: 'pending' | 'horizontal' | 'vertical' = 'pending';
    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let lastTime = 0;
    let velocity = 0;
    let touchTarget: EventTarget | null = null;
    let allowHorizontalCheck = false;

    const resetTouch = () => {
      tracking = false;
      manualScroll = false;
      axis = 'pending';
      velocity = 0;
      touchTarget = null;
      allowHorizontalCheck = false;
    };

    const handleTouchStart = (ev: TouchEvent) => {
      stopMomentum();
      if (!isActiveLayout() || ev.touches.length !== 1 || isEditableTarget(ev.target)) {
        resetTouch();
        return;
      }
      const touch = ev.touches[0];
      tracking = true;
      manualScroll = false;
      axis = 'pending';
      startX = touch.clientX;
      startY = touch.clientY;
      lastY = touch.clientY;
      lastTime = performance.now();
      velocity = 0;
      touchTarget = ev.target;
      allowHorizontalCheck = hasHorizontalScrollableAncestor(ev.target, algs);
    };

    const handleTouchMove = (ev: TouchEvent) => {
      if (!tracking || !isActiveLayout() || ev.touches.length !== 1) return;
      const touch = ev.touches[0];
      const now = performance.now();

      if (axis === 'pending') {
        const totalDx = touch.clientX - startX;
        const totalDy = touch.clientY - startY;
        if (Math.abs(totalDx) < AXIS_LOCK_PX && Math.abs(totalDy) < AXIS_LOCK_PX) {
          return;
        }
        if (Math.abs(totalDx) > Math.abs(totalDy) && (allowHorizontalCheck || Math.abs(totalDx) > Math.abs(totalDy) * 1.15)) {
          axis = 'horizontal';
          return;
        }
        axis = 'vertical';
        const prevTime = lastTime;
        lastY = touch.clientY;
        lastTime = now;
        const initialDy = startY - touch.clientY;
        if (hasNestedVerticalScrollRoom(touchTarget, algs, initialDy)) {
          tracking = false;
          return;
        }
        const tuckStop = getTuckStop();
        if (initialDy > 0 && grid.scrollTop < tuckStop - EPS) {
          manualScroll = true;
        } else if (initialDy < 0 && algs.scrollTop <= EPS && grid.scrollTop > EPS) {
          manualScroll = true;
        }
        if (manualScroll) {
          if (ev.cancelable) ev.preventDefault();
          applyDelta(initialDy);
          const dt = Math.max(1, now - prevTime);
          velocity = initialDy / dt;
        }
        return;
      }

      if (axis !== 'vertical') return;

      const dy = lastY - touch.clientY;
      const dt = Math.max(1, now - lastTime);
      lastY = touch.clientY;
      lastTime = now;

      if (Math.abs(dy) < 0.01) return;

      if (!manualScroll) {
        if (dy < 0 && algs.scrollTop <= EPS && grid.scrollTop > EPS) {
          manualScroll = true;
        } else if (dy > 0 && grid.scrollTop < getTuckStop() - EPS) {
          manualScroll = true;
        }
      }

      if (manualScroll) {
        if (ev.cancelable) ev.preventDefault();
        applyDelta(dy);
        const instantVelocity = dy / dt;
        velocity = velocity * 0.35 + instantVelocity * 0.65;
      }
    };

    const handleTouchEnd = () => {
      if (tracking && manualScroll && Math.abs(velocity) >= MIN_FLING_VELOCITY) {
        startMomentum(velocity);
      }
      resetTouch();
    };

    const handleGridScroll = () => {
      if (!isActiveLayout()) return;
      const tuckStop = getTuckStop();
      if (grid.scrollTop > tuckStop + EPS) {
        grid.scrollTop = tuckStop;
      }
    };

    algs.addEventListener('wheel', handleWheel, {passive: false});
    algs.addEventListener('touchstart', handleTouchStart, {passive: true});
    algs.addEventListener('touchmove', handleTouchMove, {passive: false});
    algs.addEventListener('touchend', handleTouchEnd, {passive: true});
    algs.addEventListener('touchcancel', handleTouchEnd, {passive: true});
    grid.addEventListener('scroll', handleGridScroll, {passive: true});

    return () => {
      stopMomentum();
      algs.removeEventListener('wheel', handleWheel);
      algs.removeEventListener('touchstart', handleTouchStart);
      algs.removeEventListener('touchmove', handleTouchMove);
      algs.removeEventListener('touchend', handleTouchEnd);
      algs.removeEventListener('touchcancel', handleTouchEnd);
      grid.removeEventListener('scroll', handleGridScroll);
    };
  }, [gridRef, dockRef, activeKey]);
}
