import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {playHapticTick} from '../domain/sound';
import {useHapticEnabled} from '../state/HapticContext';

export interface SlidingSegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
  badge?: ReactNode;
  testId?: string;
}

export interface SlidingSegmentedBarProps<T extends string> {
  options: readonly SlidingSegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  role?: 'tablist' | 'radiogroup' | 'group';
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  equalWidth?: boolean;
  className?: string;
  buttonClassName?: string;
  thumbClassName?: string;
  accentThumb?: boolean;
  hapticEnabled?: boolean;
  allowDeselect?: boolean;
}

interface ThumbRect {
  x: number;
  width: number;
  visible: boolean;
}

const DRAG_THRESHOLD_PX = 4;

function rubberBand(overshoot: number, limit = 18): number {
  const c = 0.52;
  const abs = Math.abs(overshoot);
  const damped = (abs * limit * c) / (limit + c * abs);
  return overshoot < 0 ? -damped : damped;
}

/**
 * Connected segmented bar with Apple iOS continuous finger-tracking thumb physics:
 * pixel-accurate drag following across variable-width segments, edge rubber-banding,
 * subtle lift/scale while pressed, haptic ticks on boundary crossings, and spring snap settle.
 */
export function SlidingSegmentedBar<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  role = 'group',
  size = 'md',
  fullWidth = false,
  equalWidth = true,
  className = '',
  buttonClassName = '',
  thumbClassName = '',
  accentThumb = false,
  hapticEnabled,
}: SlidingSegmentedBarProps<T>) {
  const ctxHaptic = useHapticEnabled();
  const hapticsOn = hapticEnabled ?? ctxHaptic;

  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const lastThumbRef = useRef<ThumbRect>({x: 0, width: 0, visible: false});

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    grabOffsetX: number;
    moved: boolean;
    activeIdx: number;
    startIdx: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const selectedIdx = options.findIndex(o => o.value === value);
  const displayedIdx = hoverIdx !== null ? hoverIdx : selectedIdx;

  const paintThumb = useCallback((rect: ThumbRect, lift = false) => {
    lastThumbRef.current = rect;
    const el = thumbRef.current;
    if (!el) return;
    el.style.width = `${rect.width}px`;
    el.style.transform = `translate3d(${rect.x}px, 0, 0)${lift ? ' scale(1.03)' : ''}`;
    el.style.opacity = rect.visible ? '1' : '0';
    el.classList.toggle('is-dragging', lift);
  }, []);

  const measureThumb = useCallback(() => {
    if (dragRef.current?.moved) return;
    const track = trackRef.current;
    const btn = displayedIdx >= 0 ? btnRefs.current[displayedIdx] : null;
    if (!track || !btn) {
      if (lastThumbRef.current.visible) {
        paintThumb({...lastThumbRef.current, visible: false}, false);
      }
      return;
    }
    const x = btn.offsetLeft;
    const width = btn.offsetWidth;
    const prev = lastThumbRef.current;
    if (prev.visible && Math.abs(prev.x - x) < 0.25 && Math.abs(prev.width - width) < 0.25) {
      return;
    }
    paintThumb({x, width, visible: true}, false);
  }, [displayedIdx, paintThumb]);

  useLayoutEffect(() => {
    measureThumb();
  }, [measureThumb, options.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureThumb());
    ro.observe(track);
    btnRefs.current.forEach(btn => {
      if (btn) ro.observe(btn);
    });
    return () => ro.disconnect();
  }, [measureThumb, options.length]);

  const getSegmentRects = useCallback(() => {
    const rects: Array<{idx: number; left: number; width: number; center: number}> = [];
    for (let i = 0; i < options.length; i += 1) {
      if (options[i].disabled) continue;
      const btn = btnRefs.current[i];
      if (!btn) continue;
      rects.push({
        idx: i,
        left: btn.offsetLeft,
        width: btn.offsetWidth,
        center: btn.offsetLeft + btn.offsetWidth * 0.5,
      });
    }
    return rects;
  }, [options]);

  const findIndexAtClientX = useCallback(
    (clientX: number): number => {
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < options.length; i += 1) {
        if (options[i].disabled) continue;
        const btn = btnRefs.current[i];
        if (!btn) continue;
        const rect = btn.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right) return i;
        const center = rect.left + rect.width * 0.5;
        const dist = Math.abs(clientX - center);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      return bestIdx;
    },
    [options],
  );

  const computeContinuousThumb = useCallback(
    (localX: number, grabOffsetX: number): ThumbRect | null => {
      const rects = getSegmentRects();
      if (rects.length === 0) return null;
      const first = rects[0];
      const last = rects[rects.length - 1];
      const minLeft = first.left;
      const maxRight = last.left + last.width;

      // Target thumb center follows pointer continuously
      const desiredCenter = localX - grabOffsetX;

      if (desiredCenter <= first.center) {
        const over = desiredCenter - first.center;
        return {
          x: first.left + rubberBand(over, 12),
          width: first.width,
          visible: true,
        };
      }
      if (desiredCenter >= last.center) {
        const over = desiredCenter - last.center;
        return {
          x: last.left + rubberBand(over, 12),
          width: last.width,
          visible: true,
        };
      }

      // Linearly interpolate position and width between the two bracketing segments
      for (let i = 0; i < rects.length - 1; i += 1) {
        const a = rects[i];
        const b = rects[i + 1];
        if (desiredCenter >= a.center && desiredCenter <= b.center) {
          const span = Math.max(1, b.center - a.center);
          const t = (desiredCenter - a.center) / span;
          const width = a.width + (b.width - a.width) * t;
          const rawX = desiredCenter - width * 0.5;
          const clampedX = Math.max(minLeft - 6, Math.min(maxRight - width + 6, rawX));
          return {x: clampedX, width, visible: true};
        }
      }
      return {x: first.left, width: first.width, visible: true};
    },
    [getSegmentRects],
  );

  const handlePointerDown = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    const track = trackRef.current;
    if (!track) return;
    const idx = findIndexAtClientX(ev.clientX);
    if (idx < 0 || options[idx]?.disabled) return;
    const trackRect = track.getBoundingClientRect();
    const activeBtn = selectedIdx >= 0 ? btnRefs.current[selectedIdx] : btnRefs.current[idx];
    const startCenter = activeBtn ? activeBtn.offsetLeft + activeBtn.offsetWidth * 0.5 : 0;
    const localX = ev.clientX - trackRect.left;
    dragRef.current = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      grabOffsetX: idx === selectedIdx ? localX - startCenter : 0,
      moved: false,
      activeIdx: idx,
      startIdx: idx,
    };
  };

  const handlePointerMove = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || !track || drag.pointerId !== ev.pointerId) return;
    const delta = Math.abs(ev.clientX - drag.startX);
    if (!drag.moved && delta >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      track.classList.add('is-dragging');
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {
        // ignore if pointer capture unavailable
      }
    }
    if (!drag.moved) return;

    const trackRect = track.getBoundingClientRect();
    const localX = ev.clientX - trackRect.left;
    const nextThumb = computeContinuousThumb(localX, drag.grabOffsetX);
    if (nextThumb) paintThumb(nextThumb, true);

    const nextIdx = findIndexAtClientX(ev.clientX);
    if (nextIdx >= 0 && nextIdx !== drag.activeIdx && !options[nextIdx]?.disabled) {
      drag.activeIdx = nextIdx;
      setHoverIdx(nextIdx);
      playHapticTick(hapticsOn, 7);
    }
  };

  const finishDrag = (ev: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== ev.pointerId) return;
    const wasMoved = drag.moved;
    const targetIdx = drag.activeIdx;
    dragRef.current = null;

    if (wasMoved) {
      trackRef.current?.classList.remove('is-dragging');
      try {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      setHoverIdx(null);

      const chosen = !cancelled ? options[targetIdx] : null;
      const snapIdx = chosen && !chosen.disabled ? targetIdx : selectedIdx;
      const snapBtn = snapIdx >= 0 ? btnRefs.current[snapIdx] : null;
      if (snapBtn) {
        paintThumb({x: snapBtn.offsetLeft, width: snapBtn.offsetWidth, visible: true}, false);
      }

      if (chosen && !chosen.disabled && chosen.value !== value) {
        onChange(chosen.value);
      }
    }
  };

  const handleKeyDown = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') {
      return;
    }
    const enabledIndices = options
      .map((opt, idx) => (opt.disabled ? -1 : idx))
      .filter(idx => idx >= 0);
    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(selectedIdx);
    let nextIdx = enabledIndices[0];
    if (ev.key === 'ArrowRight') {
      nextIdx = enabledIndices[(currentPos + 1) % enabledIndices.length];
    } else if (ev.key === 'ArrowLeft') {
      nextIdx = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (ev.key === 'End') {
      nextIdx = enabledIndices[enabledIndices.length - 1];
    }
    ev.preventDefault();
    const target = options[nextIdx];
    if (target) {
      btnRefs.current[nextIdx]?.focus();
      if (target.value !== value) {
        playHapticTick(hapticsOn, 7);
        onChange(target.value);
      }
    }
  };

  const gridTemplateColumns = equalWidth ? `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` : undefined;

  return (
    <div
      ref={trackRef}
      role={role}
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={ev => finishDrag(ev, false)}
      onPointerCancel={ev => finishDrag(ev, true)}
      onKeyDown={handleKeyDown}
      className={`seg-bar ${size === 'sm' ? 'seg-bar-sm' : 'seg-bar-md'} ${fullWidth ? 'seg-bar-full' : ''} ${className}`}
      style={equalWidth ? {gridTemplateColumns} : {display: 'inline-grid', gridAutoFlow: 'column', gridAutoColumns: 'max-content'}}
    >
      <span
        ref={thumbRef}
        aria-hidden="true"
        className={`seg-thumb ${accentThumb ? 'is-accent' : ''} ${thumbClassName}`}
        style={{opacity: 0}}
      />
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        const isActiveVisual = displayedIdx === idx;
        const ariaProps =
          role === 'tablist'
            ? {role: 'tab' as const, 'aria-selected': isSelected, tabIndex: isSelected ? 0 : -1}
            : role === 'radiogroup'
              ? {role: 'radio' as const, 'aria-checked': isSelected, tabIndex: isSelected ? 0 : -1}
              : {'aria-pressed': isSelected};
        return (
          <button
            key={opt.value}
            ref={el => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            disabled={opt.disabled}
            aria-label={opt.ariaLabel}
            title={opt.title}
            data-testid={opt.testId}
            {...ariaProps}
            onClick={() => {
              if (suppressClickRef.current || opt.disabled) return;
              if (opt.value !== value) {
                playHapticTick(hapticsOn, 7);
                onChange(opt.value);
              }
            }}
            className={`seg-btn ${size === 'sm' ? 'seg-btn-sm' : 'seg-btn-md'} ${
              isActiveVisual ? 'is-active' : ''
            } ${buttonClassName}`}
          >
            <span className="seg-btn-inner">
              {opt.label}
              {opt.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
}
