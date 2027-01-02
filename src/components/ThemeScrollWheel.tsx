import {useCallback, useLayoutEffect, useRef} from 'react';
import {Check} from 'lucide-react';
import {THEMES, isSolidTheme} from '../data/themes';
import {useIosWheelPhysics} from '../hooks/useIosWheelPhysics';
import {useHapticEnabled} from '../state/HapticContext';
import type {ColorMode, ThemeId} from '../types';

export interface ThemeScrollWheelProps {
  theme: ThemeId;
  colorMode: ColorMode;
  onSelectTheme: (theme: ThemeId) => void;
}

const CARD_PITCH = 88;
const CYLINDER_RADIUS = 160;
const ANGLE_STEP_DEG = 26;
const DEFAULT_GLASS_ALPHA_PCT = 68;

function applyCardTransform(el: HTMLDivElement, delta: number) {
  const absDelta = Math.abs(delta);
  if (absDelta > 2.9) {
    el.style.visibility = 'hidden';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    return;
  }
  const angleDeg = -delta * ANGLE_STEP_DEG;
  const angleRad = (angleDeg * Math.PI) / 180;
  const yPx = Math.sin(-angleRad) * CYLINDER_RADIUS;
  const zPx = (Math.cos(angleRad) - 1) * CYLINDER_RADIUS;
  const opacity = Math.max(0, 1 - absDelta * 0.34);
  const scale = Math.max(0.8, 1 - absDelta * 0.08);
  const isCenter = absDelta < 0.45;
  el.style.visibility = 'visible';
  el.style.pointerEvents = 'auto';
  el.style.transform = `translate3d(0, calc(-50% + ${yPx.toFixed(2)}px), ${zPx.toFixed(2)}px) rotateX(${angleDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
  el.style.opacity = opacity.toFixed(3);
  el.style.zIndex = String(10 - Math.round(absDelta * 2));
  el.classList.toggle('is-center', isCenter);
}

/**
 * Apple iOS 3D cylindrical scroll wheel of mini theme preview cards.
 * Drives card transforms imperatively inside RAF for silky 60–120fps motion
 * with zero per-frame React re-renders and no nested blur layers inside 3D cards.
 */
export function ThemeScrollWheel({
  theme,
  colorMode,
  onSelectTheme,
}: ThemeScrollWheelProps) {
  const hapticsOn = useHapticEnabled();
  const activeIdx = Math.max(
    0,
    THEMES.findIndex(t => t.id === theme),
  );
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const counterRef = useRef<HTMLSpanElement | null>(null);

  const handleSelectIdx = useCallback(
    (idx: number) => {
      const target = THEMES[idx];
      if (target && target.id !== theme) {
        onSelectTheme(target.id);
      }
    },
    [onSelectTheme, theme],
  );

  const handleVisualFrame = useCallback((pos: number) => {
    for (let i = 0; i < THEMES.length; i += 1) {
      const el = cardRefs.current[i];
      if (el) applyCardTransform(el, i - pos);
    }
    if (counterRef.current) {
      const clamped = Math.max(0, Math.min(THEMES.length - 1, Math.round(pos)));
      counterRef.current.textContent = `${clamped + 1}/${THEMES.length}`;
    }
  }, []);

  const wheel = useIosWheelPhysics({
    value: activeIdx,
    min: 0,
    max: THEMES.length - 1,
    itemHeight: CARD_PITCH,
    onChange: handleSelectIdx,
    hapticsOn,
    liveChange: true,
    enableStepTap: false,
    onVisualFrame: handleVisualFrame,
  });

  useLayoutEffect(() => {
    handleVisualFrame(wheel.visualPosRef.current);
  }, [colorMode, handleVisualFrame, wheel.visualPosRef]);

  const handleCardClick = (idx: number) => {
    if (wheel.isDraggingRef.current) return;
    wheel.snapTo(idx, true);
    const target = THEMES[idx];
    if (target) onSelectTheme(target.id);
  };

  return (
    <div className="space-y-1.5">
      <div className="px-1 flex items-center justify-between text-[11px] font-semibold t-muted">
        <span>Themes</span>
        <span ref={counterRef} className="font-mono tabular-nums opacity-75">
          {activeIdx + 1}/{THEMES.length}
        </span>
      </div>

      <div
        role="listbox"
        tabIndex={0}
        aria-label="Visual themes scroll wheel. Drag, scroll, or use arrow keys."
        aria-activedescendant={`theme-wheel-opt-${THEMES[activeIdx]?.id || ''}`}
        onPointerDown={wheel.handlePointerDown}
        onPointerMove={wheel.handlePointerMove}
        onPointerUp={wheel.handlePointerUp}
        onPointerCancel={wheel.handlePointerCancel}
        onWheel={wheel.handleWheel}
        onKeyDown={ev => wheel.handleKeyDown(ev, false)}
        className={`theme-wheel ${wheel.isDragging ? 'is-dragging' : ''}`}
      >
        <div className="theme-wheel-lens" aria-hidden="true" />
        <div className="theme-wheel-stage">
          {THEMES.map((item, idx) => {
            const selected = item.id === theme;
            const itemSolid = isSolidTheme(item.id);
            const itemGlass = !itemSolid;
            const pal = item.palettes[colorMode];
            const cardBg = itemGlass
              ? `color-mix(in srgb, ${pal.surface} ${DEFAULT_GLASS_ALPHA_PCT}%, ${pal.canvas})`
              : pal.surfacePreview || pal.surface;
            const borderSpec = `${pal.borderWidth || '1.5px'} ${pal.borderStyle || 'solid'} ${pal.border}`;

            return (
              <div
                key={item.id}
                ref={el => {
                  cardRefs.current[idx] = el;
                  if (el) applyCardTransform(el, idx - wheel.visualPosRef.current);
                }}
                id={`theme-wheel-opt-${item.id}`}
                role="option"
                aria-selected={selected}
                onClick={() => handleCardClick(idx)}
                className={`theme-wheel-card ${idx === activeIdx ? 'is-center' : ''}`}
              >
                <div
                  className="w-[84px] h-[56px] p-1.5 flex flex-col justify-between overflow-hidden relative shrink-0"
                  style={{
                    backgroundColor: pal.canvas,
                    borderRadius: pal.radius,
                    border: `1px solid ${pal.border}`,
                    backgroundImage:
                      pal.canvasPreviewBg ||
                      (itemGlass ? `radial-gradient(circle at 22% 20%, ${pal.accent}44, transparent 58%)` : undefined),
                    backgroundSize: pal.canvasPreviewSize,
                  }}
                >
                  <div
                    className="w-full flex-1 p-1.5 flex flex-col justify-between relative"
                    style={{
                      background: cardBg,
                      border: borderSpec,
                      borderRadius: pal.radius,
                      overflow: 'hidden',
                    }}
                  >
                    {pal.titleBar && (
                      <div
                        className="absolute top-0 inset-x-0 h-1"
                        style={{background: pal.titleBar}}
                      />
                    )}
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="text-[8px] font-bold tracking-tight leading-none"
                        style={{color: pal.text, fontFamily: pal.fontDisplayPreview}}
                      >
                        F2L
                      </span>
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{backgroundColor: pal.accent}} />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <div className="space-y-0.5 flex-1">
                        <div className="h-1 w-3/4 rounded-full opacity-35" style={{backgroundColor: pal.text}} />
                        <div className="h-1 w-1/2 rounded-full opacity-20" style={{backgroundColor: pal.text}} />
                      </div>
                      <span
                        className="px-1 py-[1px] text-[6.5px] font-bold leading-none"
                        style={{
                          background: pal.ctaBg,
                          color: pal.ctaText,
                          borderRadius: pal.ctaRadius || pal.radius,
                        }}
                      >
                        Go
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-w-0 text-left pr-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold t-text truncate">{item.name}</span>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0 t-accent" aria-hidden="true" />}
                  </div>
                  <p className="text-[10.5px] t-muted leading-snug line-clamp-2 mt-0.5">
                    {item.tagline}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        <div className="theme-wheel-fade-top" aria-hidden="true" />
        <div className="theme-wheel-fade-bot" aria-hidden="true" />
      </div>
    </div>
  );
}
