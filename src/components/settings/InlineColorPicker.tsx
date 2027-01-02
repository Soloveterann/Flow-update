import {useCallback, useEffect, useRef, useState} from 'react';
import {hexToRgb, normalizeHexColor} from '../../domain/cubeAppearance';

interface Hsv {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

function rgbToHsv(r: number, g: number, b: number): Hsv {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return {h, s, v: max};
}

function hsvToHex({h, s, v}: Hsv): string {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hue < 60) [rn, gn, bn] = [c, x, 0];
  else if (hue < 120) [rn, gn, bn] = [x, c, 0];
  else if (hue < 180) [rn, gn, bn] = [0, c, x];
  else if (hue < 240) [rn, gn, bn] = [0, x, c];
  else if (hue < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  const toByte = (n: number) =>
    Math.max(0, Math.min(255, Math.round((n + m) * 255)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toByte(rn)}${toByte(gn)}${toByte(bn)}`;
}

function hexToHsv(hex: string): Hsv {
  const {r, g, b} = hexToRgb(hex);
  return rgbToHsv(r, g, b);
}

const HEX_INPUT_VALID = /^#?[0-9a-fA-F]{3}$|^#?[0-9a-fA-F]{6}$/;

export interface InlineColorPickerProps {
  id: string;
  title: string;
  description?: string;
  value: string;
  defaultColor: string;
  compact?: boolean;
  onChange: (hex: string) => void;
}

export function InlineColorPicker({
  id,
  title,
  description,
  value,
  defaultColor,
  compact = false,
  onChange,
}: InlineColorPickerProps) {
  const normalized = normalizeHexColor(value, defaultColor);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(normalized));
  const [hexDraft, setHexDraft] = useState(normalized);
  const [isEditingHex, setIsEditingHex] = useState(false);

  const padRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingHexRef = useRef<string | null>(null);
  const hsvRef = useRef<Hsv>(hsv);
  const lastEmittedRef = useRef<string>(normalized);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Keep local picker state in sync when external value changes (e.g. Reset colors)
  useEffect(() => {
    if (draggingRef.current) return;
    if (normalized === lastEmittedRef.current) return;
    lastEmittedRef.current = normalized;
    const nextHsv = hexToHsv(normalized);
    // Preserve current hue when resetting to pure grey/white/black only if not changed
    hsvRef.current = nextHsv;
    setHsv(nextHsv);
    if (!isEditingHex) {
      setHexDraft(normalized);
    }
  }, [normalized, isEditingHex]);

  const flushEmit = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const hex = pendingHexRef.current;
    pendingHexRef.current = null;
    if (hex && hex !== lastEmittedRef.current) {
      lastEmittedRef.current = hex;
      onChangeRef.current(hex);
    }
  }, []);

  const scheduleEmit = useCallback((hex: string) => {
    pendingHexRef.current = hex;
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const next = pendingHexRef.current;
      pendingHexRef.current = null;
      if (next && next !== lastEmittedRef.current) {
        lastEmittedRef.current = next;
        onChangeRef.current(next);
      }
    });
  }, []);

  useEffect(
    () => () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    },
    [],
  );

  const applyHsv = useCallback(
    (next: Hsv, immediate = false) => {
      hsvRef.current = next;
      setHsv(next);
      const hex = hsvToHex(next);
      setHexDraft(hex);
      if (immediate) {
        pendingHexRef.current = hex;
        flushEmit();
      } else {
        scheduleEmit(hex);
      }
    },
    [flushEmit, scheduleEmit],
  );

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const pad = padRef.current;
      if (!pad) return;
      const rect = pad.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
      applyHsv({h: hsvRef.current.h, s, v});
    },
    [applyHsv],
  );

  const onPadPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    ev.preventDefault();
    draggingRef.current = true;
    setIsEditingHex(false);
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    updateFromPointer(ev.clientX, ev.clientY);
  };

  const onPadPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromPointer(ev.clientX, ev.clientY);
  };

  const onPadPointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      ev.currentTarget.releasePointerCapture?.(ev.pointerId);
    } catch {
      // ignore capture release errors
    }
    flushEmit();
  };

  const onPadKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    const step = ev.shiftKey ? 0.1 : 0.03;
    const cur = hsvRef.current;
    if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      applyHsv({...cur, s: Math.min(1, cur.s + step)}, true);
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      applyHsv({...cur, s: Math.max(0, cur.s - step)}, true);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      applyHsv({...cur, v: Math.min(1, cur.v + step)}, true);
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      applyHsv({...cur, v: Math.max(0, cur.v - step)}, true);
    }
  };

  const onHueChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const h = Number(ev.target.value);
    setIsEditingHex(false);
    applyHsv({...hsvRef.current, h});
  };

  const onHueCommit = () => {
    flushEmit();
  };

  const onHexInputChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const raw = ev.target.value;
    setHexDraft(raw);
    if (HEX_INPUT_VALID.test(raw.trim())) {
      const clean = normalizeHexColor(raw, normalized);
      const nextHsv = hexToHsv(clean);
      hsvRef.current = nextHsv;
      setHsv(nextHsv);
      lastEmittedRef.current = clean;
      onChangeRef.current(clean);
    }
  };

  const onHexInputBlur = () => {
    setIsEditingHex(false);
    if (HEX_INPUT_VALID.test(hexDraft.trim())) {
      const clean = normalizeHexColor(hexDraft, normalized);
      setHexDraft(clean);
      const nextHsv = hexToHsv(clean);
      hsvRef.current = nextHsv;
      setHsv(nextHsv);
      if (clean !== lastEmittedRef.current) {
        lastEmittedRef.current = clean;
        onChangeRef.current(clean);
      }
    } else {
      setHexDraft(hsvToHex(hsvRef.current));
    }
  };

  const currentHex = hsvToHex(hsv);
  const pureHueHex = hsvToHex({h: hsv.h, s: 1, v: 1});

  return (
    <div
      className={compact ? 't-well p-2.5 space-y-2' : 't-well p-3.5 space-y-3'}
      style={{borderRadius: 'var(--t-radius-well)'}}
    >
      <div className={compact ? 'flex items-center justify-between gap-2' : 'flex flex-wrap items-start justify-between gap-2.5'}>
        <div className="space-y-0.5 min-w-0">
          <label htmlFor={`${id}-hex`} className="text-xs font-semibold t-text block">
            {title}
          </label>
          {description && (
            <p className="text-[11px] t-muted leading-snug">{description}</p>
          )}
        </div>

        <div
          className={`inline-flex items-center gap-1.5 px-2 shrink-0 ${compact ? 'min-h-[32px]' : 'min-h-[38px] gap-2 px-2.5'}`}
          style={{
            borderRadius: 'var(--t-radius-btn)',
            background: 'color-mix(in srgb, var(--t-surface-solid) 86%, transparent)',
            border: '1px solid var(--t-border)',
          }}
        >
          <span
            className={compact ? 'w-3.5 h-3.5 rounded-full border border-black/25 shrink-0' : 'w-4 h-4 rounded-full border border-black/25 shrink-0'}
            style={{backgroundColor: currentHex}}
            aria-hidden="true"
          />
          <input
            id={`${id}-hex`}
            type="text"
            inputMode="text"
            spellCheck={false}
            autoComplete="off"
            maxLength={7}
            value={hexDraft}
            aria-label={`${title} hex color`}
            onFocus={() => setIsEditingHex(true)}
            onChange={onHexInputChange}
            onBlur={onHexInputBlur}
            onKeyDown={ev => {
              if (ev.key === 'Enter') {
                (ev.currentTarget as HTMLInputElement).blur();
              }
            }}
            className="w-[4.5rem] bg-transparent border-0 outline-none text-[11px] font-mono font-semibold t-text uppercase tracking-wider"
          />
        </div>
      </div>

      {/* 2D Saturation / Value gradient pad */}
      <div
        ref={padRef}
        id={`${id}-pad`}
        role="slider"
        tabIndex={0}
        aria-label={`${title} saturation and brightness`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.v * 100)}
        aria-valuetext={`${currentHex}, saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
        onPointerDown={onPadPointerDown}
        onPointerMove={onPadPointerMove}
        onPointerUp={onPadPointerUp}
        onPointerCancel={onPadPointerUp}
        onKeyDown={onPadKeyDown}
        className={`icp-sv-pad relative w-full cursor-crosshair select-none touch-none overflow-hidden ${compact ? 'h-[92px]' : 'h-32'}`}
        style={{
          backgroundColor: pureHueHex,
          borderRadius: 'calc(var(--t-radius-btn) + 2px)',
          border: '1px solid color-mix(in srgb, var(--t-border) 88%, transparent)',
        }}
      >
        <div
          className="absolute inset-0 pointer-events-none"
          style={{background: 'linear-gradient(to right, #ffffff 0%, transparent 100%)'}}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{background: 'linear-gradient(to top, #000000 0%, transparent 100%)'}}
        />
        <span
          className="icp-sv-thumb absolute w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none"
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: currentHex,
            border: '2px solid #ffffff',
            boxShadow: '0 0 0 1px rgba(0,0,0,0.45), 0 2px 6px rgba(0,0,0,0.42)',
          }}
        />
      </div>

      {/* Horizontal spectrum Hue slider */}
      <div className="flex items-center gap-2.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider t-muted shrink-0">Hue</span>
        <input
          id={`${id}-hue`}
          type="range"
          min={0}
          max={360}
          step={1}
          value={Math.round(hsv.h)}
          onChange={onHueChange}
          onPointerUp={onHueCommit}
          onKeyUp={onHueCommit}
          aria-label={`${title} hue`}
          className="icp-hue-slider flex-1"
        />
      </div>
    </div>
  );
}
