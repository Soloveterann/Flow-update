import {useEffect, useId, useRef, useState} from 'react';
import {BRAND_LOGO_DATA_URL} from '../assets/brandLogo';
import type {ThemeId} from '../types';

export interface BrandLogoProps {
  variant?: 'nav' | 'hero';
  theme?: ThemeId;
  className?: string;
}

function BrickStudLetterLogo({variant, className, uid}: {variant: 'nav' | 'hero'; className: string; uid: string}) {
  const letters: Array<{ch: string; fill: string; shade: string; x: number; rot: number; studs: Array<[number, number]>}> = [
    {ch: 'F', fill: '#0c78d4', shade: '#064685', x: 37, rot: -2, studs: [[-6, 11], [6, 11], [-6, 24]]},
    {ch: '2', fill: '#ffd400', shade: '#b57b00', x: 69, rot: 2, studs: [[0, 11], [7, 17], [-6, 30], [6, 30]]},
    {ch: 'L', fill: '#12a94d', shade: '#06612b', x: 101, rot: -1.5, studs: [[-5, 11], [-5, 22], [5, 30]]},
    {ch: 'F', fill: '#e62229', shade: '#8d0e13', x: 147, rot: -1.5, studs: [[-6, 11], [6, 11], [-6, 24]]},
    {ch: 'L', fill: '#e62229', shade: '#8d0e13', x: 177, rot: 1.5, studs: [[-5, 11], [-5, 22], [5, 30]]},
    {ch: 'O', fill: '#e62229', shade: '#8d0e13', x: 210, rot: -1, studs: [[-7, 16], [7, 16], [-7, 27], [7, 27]]},
    {ch: 'W', fill: '#e62229', shade: '#8d0e13', x: 252, rot: 2, studs: [[-11, 13], [0, 29], [11, 13]]},
  ];
  const plateStuds = [18, 42, 66, 90, 114, 138, 162, 186, 210, 234, 258, 282];
  const gradId = `bsPlateGrad-${uid}`;
  return (
    <span
      role="img"
      aria-label="F2L Flow"
      className={`bs-brick-logo ${variant === 'hero' ? 'bs-brick-logo-hero' : 'bs-brick-logo-nav'} select-none shrink-0 ${className}`}
    >
      <svg viewBox="0 0 302 58" className="w-full h-full block" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2c323c" />
            <stop offset="100%" stopColor="#14181e" />
          </linearGradient>
        </defs>
        {/* Dark charcoal studded backing plate */}
        <rect x="2" y="5" width="298" height="48" rx="9" fill="#090b0e" />
        <rect x="2" y="2" width="298" height="47" rx="9" fill={`url(#${gradId})`} stroke="#3e4653" strokeWidth="1.5" />
        {/* Backing plate studs */}
        {plateStuds.map(sx => (
          <g key={`t-${sx}`}>
            <circle cx={sx} cy="13" r="4.2" fill="#171b22" stroke="#363e4a" strokeWidth="0.9" />
            <circle cx={sx - 0.8} cy="11.8" r="1.4" fill="rgba(255,255,255,0.16)" />
            <circle cx={sx} cy="39" r="4.2" fill="#171b22" stroke="#363e4a" strokeWidth="0.9" />
            <circle cx={sx - 0.8} cy="37.8" r="1.4" fill="rgba(255,255,255,0.14)" />
          </g>
        ))}
        {/* Colorful extruded brick letters */}
        {letters.map((l, idx) => (
          <g key={idx} transform={`translate(${l.x}, 4) rotate(${l.rot} 0 22)`}>
            {/* Extruded shadow/side wall */}
            <text
              x="0"
              y="40"
              textAnchor="middle"
              fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
              fontSize="41"
              fontWeight="900"
              fill={l.shade}
              stroke="#080a0d"
              strokeWidth="4.5"
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {l.ch}
            </text>
            {/* Front glossy molded face */}
            <text
              x="0"
              y="36"
              textAnchor="middle"
              fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
              fontSize="41"
              fontWeight="900"
              fill={l.fill}
              stroke="#080a0d"
              strokeWidth="3.2"
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {l.ch}
            </text>
            {/* Subtle raised brick stud highlights on letter face */}
            {l.studs.map(([ox, oy], si) => (
              <circle
                key={si}
                cx={ox}
                cy={oy}
                r="2.0"
                fill={l.fill}
                stroke="rgba(255,255,255,0.42)"
                strokeWidth="0.85"
              />
            ))}
          </g>
        ))}
      </svg>
    </span>
  );
}

export function BrandLogo({variant = 'nav', theme, className = ''}: BrandLogoProps) {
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

  if (theme === 'brick-studio') {
    return <BrickStudLetterLogo variant={variant} className={className} uid={uid} />;
  }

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
              <image href={BRAND_LOGO_DATA_URL} x={0} y={0} width={1024} height={1024} filter={`url(#${fId})`} />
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
            href={BRAND_LOGO_DATA_URL}
            x={0}
            y={0}
            width={1024}
            height={1024}
            filter={`url(#${oId})`}
          />
          <image href={BRAND_LOGO_DATA_URL} x={0} y={0} width={1024} height={1024} onError={() => setFallback(true)} />
          <g mask={`url(#${mId})`} style={{pointerEvents: 'none'}}>
            <rect className="lg-sheen-beam" x={0} y={405} width={220} height={180} fill={`url(#${gId})`} />
          </g>
        </svg>
      </span>
    </span>
  );
}
