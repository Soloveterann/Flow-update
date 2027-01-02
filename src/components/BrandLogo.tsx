import {useEffect, useId, useRef, useState} from 'react';
import type {ThemeId} from '../types';

const BRAND_LOGO_URL = `${import.meta.env.BASE_URL}icons/brand-logo.png`;

export interface BrandLogoProps {
  variant?: 'nav' | 'hero';
  theme?: ThemeId;
  className?: string;
}

export function BrandLogo({variant = 'nav', className = ''}: BrandLogoProps) {
  const [fallback, setFallback] = useState(false);
  const [tilting, setTilting] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [shimmer, setShimmer] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const pressTimer = useRef<number>(0);
  const shimTimer = useRef<number>(0);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  useEffect(
    () => () => {
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
      if (shimTimer.current) window.clearTimeout(shimTimer.current);
    },
    [],
  );

  const onMove = (ev: React.PointerEvent<HTMLSpanElement>) => {
    if (ev.pointerType === 'touch' || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
    const maxX = variant === 'hero' ? 7.5 : 4.5;
    const maxY = variant === 'hero' ? 9.5 : 6;
    setTilting(true);
    wrapRef.current.style.setProperty('--lg-rx', `${(-ny * maxX).toFixed(2)}deg`);
    wrapRef.current.style.setProperty('--lg-ry', `${(nx * maxY).toFixed(2)}deg`);
  };

  const onLeave = () => {
    setTilting(false);
    if (wrapRef.current) {
      wrapRef.current.style.setProperty('--lg-rx', '0deg');
      wrapRef.current.style.setProperty('--lg-ry', '0deg');
    }
  };

  const onTap = () => {
    setPressed(true);
    setShimmer(false);
    window.requestAnimationFrame(() => setShimmer(true));
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    if (shimTimer.current) window.clearTimeout(shimTimer.current);
    pressTimer.current = window.setTimeout(() => setPressed(false), 190);
    shimTimer.current = window.setTimeout(() => setShimmer(false), 900);
  };

  if (fallback) {
    return (
      <span
        className={`t-display font-extrabold tracking-tight whitespace-nowrap ${
          variant === 'hero' ? 'text-2xl sm:text-3xl' : 'text-base'
        } ${className}`}
        style={{color: variant === 'nav' ? 'var(--t-nav-text)' : 'var(--t-text)'}}
      >
        F2L <span className="t-accent">Flow</span>
      </span>
    );
  }

  const fId = `lgf-${uid}`;
  const mId = `lgm-${uid}`;
  const gId = `lgg-${uid}`;
  const oId = `lgo-${uid}`;
  const outlineRad = variant === 'hero' ? 3.1 : 4.2;

  return (
    <span
      ref={wrapRef}
      role="img"
      aria-label="F2L Flow"
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onPointerDown={onTap}
      className={`lg-color-logo ${variant === 'hero' ? 'lg-color-hero' : 'lg-color-nav'}${
        tilting ? ' is-tilting' : ''
      }${pressed ? ' is-pressed' : ''}${shimmer ? ' is-shimmering' : ''} select-none shrink-0 ${className}`}
    >
      <span className="lg-color-inner">
        <svg viewBox="87 421 849 140" preserveAspectRatio="xMinYMid meet" className="lg-color-svg" aria-hidden="true">
          <defs>
            <filter id={oId} x="-4%" y="-15%" width="108%" height="130%" colorInterpolationFilters="sRGB">
              <feMorphology in="SourceAlpha" operator="dilate" radius={outlineRad} result="DILATED" />
              <feFlood floodColor="#090d16" floodOpacity={0.95} result="INK" />
              <feComposite in="INK" in2="DILATED" operator="in" />
            </filter>
            <filter id={fId}>
              <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0" />
            </filter>
            <mask id={mId}>
              <image href={BRAND_LOGO_URL} x={0} y={0} width={1024} height={1024} filter={`url(#${fId})`} />
            </mask>
            <linearGradient id={gId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity={0} />
              <stop offset="46%" stopColor="#ffffff" stopOpacity={0.78} />
              <stop offset="54%" stopColor="#ffffff" stopOpacity={0.86} />
              <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
            </linearGradient>
          </defs>
          <image
            className="lg-outline-layer"
            href={BRAND_LOGO_URL}
            x={0}
            y={0}
            width={1024}
            height={1024}
            filter={`url(#${oId})`}
          />
          <image href={BRAND_LOGO_URL} x={0} y={0} width={1024} height={1024} onError={() => setFallback(true)} />
          <g mask={`url(#${mId})`} style={{pointerEvents: 'none'}}>
            <rect className="lg-sheen-beam" x={0} y={405} width={220} height={180} fill={`url(#${gId})`} />
          </g>
        </svg>
      </span>
    </span>
  );
}
