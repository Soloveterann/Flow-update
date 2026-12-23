import type {CSSProperties} from 'react';
import type {ColorMode, ThemeId} from '../types';

function getThemeGlow(theme: ThemeId, isLight: boolean): string {
  switch (theme) {
    case 'studio':
      return isLight
        ? 'radial-gradient(circle at 14% 16%, rgba(16, 185, 129, 0.22), transparent 46%), radial-gradient(circle at 86% 18%, rgba(56, 189, 248, 0.22), transparent 44%), radial-gradient(circle at 52% 88%, rgba(52, 211, 153, 0.18), transparent 50%)'
        : 'radial-gradient(circle at 14% 16%, rgba(16, 185, 129, 0.28), transparent 48%), radial-gradient(circle at 86% 20%, rgba(56, 189, 248, 0.24), transparent 48%), radial-gradient(circle at 50% 90%, rgba(16, 185, 129, 0.18), transparent 52%)';
    case 'pitch-obsidian':
      return isLight
        ? 'radial-gradient(circle at 20% 10%, rgba(163, 230, 53, 0.28), transparent 46%), radial-gradient(circle at 84% 78%, rgba(148, 163, 184, 0.22), transparent 50%)'
        : 'radial-gradient(circle at 22% 12%, rgba(163, 230, 53, 0.24), transparent 48%), radial-gradient(circle at 82% 80%, rgba(56, 189, 248, 0.18), transparent 52%)';
    case 'retro-os':
      return isLight
        ? 'radial-gradient(circle at 18% 18%, rgba(13, 148, 136, 0.2), transparent 44%), radial-gradient(circle at 84% 24%, rgba(249, 115, 22, 0.16), transparent 42%)'
        : 'radial-gradient(circle at 18% 18%, rgba(45, 212, 191, 0.2), transparent 45%), radial-gradient(circle at 84% 72%, rgba(109, 74, 255, 0.28), transparent 48%)';
    case 'violet-brutalist':
      return isLight
        ? 'radial-gradient(circle at 16% 14%, rgba(94, 43, 255, 0.22), transparent 45%), radial-gradient(circle at 84% 76%, rgba(216, 255, 0, 0.24), transparent 44%)'
        : 'radial-gradient(circle at 16% 16%, rgba(139, 92, 246, 0.34), transparent 48%), radial-gradient(circle at 84% 80%, rgba(216, 255, 0, 0.14), transparent 46%)';
    case 'hardware':
      return isLight
        ? 'radial-gradient(circle at 18% 16%, rgba(255, 61, 0, 0.13), transparent 44%), radial-gradient(circle at 82% 82%, rgba(100, 116, 139, 0.16), transparent 46%)'
        : 'radial-gradient(circle at 18% 16%, rgba(255, 61, 0, 0.2), transparent 44%), radial-gradient(circle at 82% 82%, rgba(148, 163, 184, 0.14), transparent 48%)';
    case 'crimson-velvet':
      return isLight
        ? 'radial-gradient(circle at 18% 12%, rgba(225, 29, 72, 0.15), transparent 46%), radial-gradient(circle at 85% 82%, rgba(244, 63, 94, 0.16), transparent 50%)'
        : 'radial-gradient(circle at 18% 12%, rgba(251, 113, 133, 0.24), transparent 46%), radial-gradient(circle at 85% 82%, rgba(225, 29, 72, 0.22), transparent 50%)';
    case 'pixel-cabin':
      return isLight
        ? 'radial-gradient(circle at 76% 24%, rgba(251, 191, 36, 0.22), transparent 45%)'
        : 'radial-gradient(circle at 50% 62%, rgba(245, 158, 11, 0.2), transparent 48%)';
    case 'arctic-cobalt':
      return isLight
        ? 'radial-gradient(circle at 16% 18%, rgba(59, 130, 246, 0.18), transparent 46%), radial-gradient(circle at 86% 80%, rgba(14, 165, 233, 0.16), transparent 46%)'
        : 'radial-gradient(circle at 18% 16%, rgba(56, 189, 248, 0.24), transparent 46%), radial-gradient(circle at 84% 82%, rgba(37, 99, 235, 0.22), transparent 48%)';
    case 'matcha-paper':
      return isLight
        ? 'radial-gradient(circle at 18% 16%, rgba(74, 222, 128, 0.14), transparent 46%), radial-gradient(circle at 82% 84%, rgba(132, 204, 22, 0.12), transparent 46%)'
        : 'radial-gradient(circle at 18% 18%, rgba(111, 209, 141, 0.2), transparent 46%), radial-gradient(circle at 82% 82%, rgba(52, 211, 153, 0.14), transparent 48%)';
    case 'solar-amber':
      return isLight
        ? 'radial-gradient(circle at 20% 14%, rgba(245, 158, 11, 0.16), transparent 45%), radial-gradient(circle at 84% 82%, rgba(217, 119, 6, 0.12), transparent 46%)'
        : 'radial-gradient(circle at 20% 14%, rgba(245, 158, 11, 0.24), transparent 46%), radial-gradient(circle at 84% 82%, rgba(234, 88, 12, 0.18), transparent 48%)';
    case 'sakura-ink':
      return isLight
        ? 'radial-gradient(circle at 18% 16%, rgba(244, 114, 182, 0.18), transparent 46%), radial-gradient(circle at 84% 82%, rgba(190, 24, 93, 0.1), transparent 46%)'
        : 'radial-gradient(circle at 18% 16%, rgba(244, 114, 182, 0.24), transparent 46%), radial-gradient(circle at 84% 82%, rgba(192, 132, 252, 0.16), transparent 48%)';
    case 'nordic-slate':
      return isLight
        ? 'radial-gradient(circle at 16% 18%, rgba(45, 212, 191, 0.15), transparent 46%), radial-gradient(circle at 84% 80%, rgba(100, 116, 139, 0.14), transparent 46%)'
        : 'radial-gradient(circle at 16% 18%, rgba(45, 212, 191, 0.22), transparent 46%), radial-gradient(circle at 84% 82%, rgba(56, 189, 248, 0.16), transparent 48%)';
    case 'comic-book':
      return isLight
        ? 'radial-gradient(circle at 15% 15%, rgba(250, 204, 21, 0.28), transparent 44%), radial-gradient(circle at 85% 84%, rgba(2, 132, 199, 0.18), transparent 46%)'
        : 'radial-gradient(circle at 16% 16%, rgba(255, 62, 138, 0.22), transparent 46%), radial-gradient(circle at 86% 80%, rgba(56, 189, 248, 0.2), transparent 46%)';
    case 'street-cartoon':
      return isLight
        ? 'radial-gradient(circle at 16% 14%, rgba(132, 204, 22, 0.22), transparent 44%), radial-gradient(circle at 86% 82%, rgba(255, 92, 53, 0.18), transparent 46%)'
        : 'radial-gradient(circle at 18% 16%, rgba(163, 230, 53, 0.18), transparent 46%), radial-gradient(circle at 84% 82%, rgba(251, 146, 60, 0.18), transparent 48%)';
    case 'y2k-chrome':
      return isLight
        ? 'radial-gradient(circle at 18% 14%, rgba(56, 189, 248, 0.28), transparent 48%), radial-gradient(circle at 84% 22%, rgba(192, 132, 252, 0.24), transparent 46%), radial-gradient(circle at 52% 86%, rgba(103, 232, 249, 0.22), transparent 50%)'
        : 'radial-gradient(circle at 18% 14%, rgba(56, 189, 248, 0.28), transparent 48%), radial-gradient(circle at 84% 22%, rgba(232, 121, 249, 0.22), transparent 46%), radial-gradient(circle at 50% 88%, rgba(56, 189, 248, 0.18), transparent 52%)';
    case 'digital-nostalgia':
      return isLight
        ? 'radial-gradient(circle at 22% 18%, rgba(255, 255, 255, 0.14), transparent 46%), radial-gradient(circle at 82% 82%, rgba(10, 36, 106, 0.18), transparent 48%)'
        : 'radial-gradient(circle at 18% 16%, rgba(0, 229, 163, 0.16), transparent 46%), radial-gradient(circle at 84% 82%, rgba(56, 189, 248, 0.14), transparent 48%)';
    case 'rpg-quest':
      return isLight
        ? 'radial-gradient(circle at 50% 24%, rgba(217, 119, 6, 0.16), transparent 54%), radial-gradient(circle at 16% 84%, rgba(21, 128, 61, 0.12), transparent 46%)'
        : 'radial-gradient(circle at 50% 22%, rgba(245, 158, 11, 0.18), transparent 52%), radial-gradient(circle at 84% 82%, rgba(139, 92, 246, 0.18), transparent 48%)';
    case 'japanese-editorial':
      return isLight
        ? 'radial-gradient(circle at 86% 18%, rgba(214, 54, 38, 0.08), transparent 42%)'
        : 'radial-gradient(circle at 86% 18%, rgba(225, 75, 59, 0.14), transparent 44%)';
    case 'sketchbook':
      return isLight
        ? 'radial-gradient(circle at 16% 18%, rgba(251, 191, 36, 0.16), transparent 44%), radial-gradient(circle at 84% 82%, rgba(59, 130, 246, 0.1), transparent 46%)'
        : 'radial-gradient(circle at 18% 16%, rgba(56, 189, 248, 0.14), transparent 46%), radial-gradient(circle at 84% 84%, rgba(251, 191, 36, 0.12), transparent 46%)';
    case 'blueprint-studio':
      return isLight
        ? 'radial-gradient(circle at 22% 16%, rgba(2, 132, 199, 0.14), transparent 48%), radial-gradient(circle at 82% 82%, rgba(29, 78, 216, 0.12), transparent 48%)'
        : 'radial-gradient(circle at 22% 16%, rgba(34, 211, 238, 0.18), transparent 48%), radial-gradient(circle at 82% 82%, rgba(56, 189, 248, 0.14), transparent 50%)';
    case 'industrial':
      return isLight
        ? 'radial-gradient(circle at 18% 14%, rgba(255, 90, 31, 0.12), transparent 44%), radial-gradient(circle at 82% 84%, rgba(75, 85, 99, 0.14), transparent 48%)'
        : 'radial-gradient(circle at 18% 14%, rgba(255, 90, 31, 0.16), transparent 44%), radial-gradient(circle at 84% 84%, rgba(148, 163, 184, 0.1), transparent 48%)';
    case 'risograph':
      return isLight
        ? 'radial-gradient(circle at 18% 18%, rgba(255, 94, 91, 0.16), transparent 44%), radial-gradient(circle at 84% 78%, rgba(13, 148, 136, 0.15), transparent 46%)'
        : 'radial-gradient(circle at 18% 18%, rgba(255, 107, 107, 0.18), transparent 44%), radial-gradient(circle at 84% 78%, rgba(94, 234, 212, 0.15), transparent 46%)';
  }
}

export interface ThemeBackdropProps {
  theme: ThemeId;
  colorMode: ColorMode;
}

export function ThemeBackdrop({theme, colorMode}: ThemeBackdropProps) {
  const isLight = colorMode === 'light';
  const glowOverlay = (
    <div
      className="fixed inset-0 -z-10 pointer-events-none transition-opacity duration-200"
      aria-hidden="true"
      style={{background: getThemeGlow(theme, isLight), opacity: 'var(--t-glass-glow, 0)' as unknown as number}}
    />
  );

  if (theme === 'pixel-cabin') {
    const skyBands = isLight
      ? ['#A8D5EA', '#C2E3F1', '#D8EEF6', '#EAF4F2']
      : ['#101A24', '#172733', '#203744', '#284652'];
    const ridgeFill = isLight ? '#6EA0B2' : '#152932';
    const bgTreeFill = isLight ? '#48886F' : '#193830';
    const trunkFill = isLight ? '#5C3A28' : '#2A1C15';
    const midTree = isLight
      ? ['#4C9E76', '#3E8A65', '#347857', '#2A674A', '#22583F']
      : ['#265A48', '#214E3E', '#1D4437', '#193B30', '#143228'];
    const groundBands = isLight ? ['#4F8E57', '#407A48', '#33653A'] : ['#233D29', '#1B3021', '#142219'];
    const scrim = isLight
      ? 'linear-gradient(180deg, rgba(255,252,245,0.22) 0%, rgba(255,252,245,0.34) 100%)'
      : 'linear-gradient(180deg, rgba(10,15,22,0.36) 0%, rgba(10,15,22,0.44) 100%)';

    return (
      <>
        <div
          className="fixed inset-0 -z-10 pointer-events-none overflow-hidden"
          aria-hidden="true"
          style={{background: skyBands[0]}}
        >
          <svg
            viewBox="0 0 160 90"
            preserveAspectRatio="xMidYMax meet"
            shapeRendering="crispEdges"
            className="absolute bottom-0 left-0 block w-full h-auto"
            style={{aspectRatio: '160 / 90'}}
          >
            <rect x="0" y="0" width="160" height="18" fill={skyBands[0]} />
            <rect x="0" y="18" width="160" height="16" fill={skyBands[1]} />
            <rect x="0" y="34" width="160" height="16" fill={skyBands[2]} />
            <rect x="0" y="50" width="160" height="16" fill={skyBands[3]} />
            {isLight ? (
              <>
                <rect x="130" y="8" width="10" height="10" fill="#FDE68A" />
                <rect x="132" y="10" width="6" height="6" fill="#FEF3C7" />
                <rect x="20" y="12" width="16" height="3" fill="#FFFFFF" opacity="0.82" />
                <rect x="23" y="9" width="10" height="3" fill="#FFFFFF" opacity="0.82" />
                <rect x="82" y="16" width="18" height="3" fill="#FFFFFF" opacity="0.72" />
                <rect x="86" y="13" width="9" height="3" fill="#FFFFFF" opacity="0.72" />
              </>
            ) : (
              <>
                <rect x="18" y="8" width="1" height="1" fill="#FDE68A" opacity="0.65" />
                <rect x="44" y="13" width="1" height="1" fill="#E2E8F0" opacity="0.5" />
                <rect x="92" y="6" width="1" height="1" fill="#FDE68A" opacity="0.7" />
                <rect x="132" y="11" width="1" height="1" fill="#E2E8F0" opacity="0.55" />
                <rect x="148" y="19" width="1" height="1" fill="#FDE68A" opacity="0.45" />
              </>
            )}
            <polygon points="0,58 18,43 34,51 54,39 76,53 96,42 118,52 140,40 160,50 160,68 0,68" fill={ridgeFill} />
            {[
              [4, 24],
              [12, 28],
              [22, 22],
              [31, 30],
              [42, 25],
              [52, 21],
              [106, 23],
              [116, 29],
              [126, 22],
              [137, 27],
              [147, 24],
              [155, 29],
            ].map(([tx, th], idx) => (
              <g key={`bg-tree-${idx}`} fill={bgTreeFill}>
                <rect x={tx} y={66 - th} width="2" height="4" />
                <rect x={tx - 1} y={66 - th + 4} width="4" height="5" />
                <rect x={tx - 2} y={66 - th + 9} width="6" height="6" />
                <rect x={tx - 3} y={66 - th + 15} width="8" height="10" />
              </g>
            ))}
            {[
              [8, 34],
              [20, 38],
              [35, 31],
              [120, 33],
              [134, 39],
              [149, 35],
            ].map(([tx, th], idx) => (
              <g key={`mid-tree-${idx}`}>
                <rect x={tx} y="66" width="2" height="5" fill={trunkFill} />
                <rect x={tx} y={66 - th} width="2" height="4" fill={midTree[0]} />
                <rect x={tx - 2} y={66 - th + 4} width="6" height="6" fill={midTree[1]} />
                <rect x={tx - 3} y={66 - th + 10} width="8" height="7" fill={midTree[2]} />
                <rect x={tx - 4} y={66 - th + 17} width="10" height="9" fill={midTree[3]} />
                <rect x={tx - 5} y={66 - th + 26} width="12" height="8" fill={midTree[4]} />
              </g>
            ))}
            <rect x="0" y="65" width="160" height="5" fill={groundBands[0]} />
            <rect x="0" y="70" width="160" height="8" fill={groundBands[1]} />
            <rect x="0" y="78" width="160" height="12" fill={groundBands[2]} />
            <rect x="89" y="38" width="5" height="14" fill={isLight ? '#64748B' : '#374151'} />
            <rect x="90" y="38" width="2" height="14" fill={isLight ? '#94A3B8' : '#4B5563'} />
            <rect x="91" y="34" width="2" height="2" fill={isLight ? '#FFFFFF' : '#94A3B8'} opacity="0.45" />
            <rect x="92" y="30" width="3" height="2" fill={isLight ? '#FFFFFF' : '#CBD5E1'} opacity="0.3" />
            <polygon points="60,52 80,39 100,52" fill={isLight ? '#4A2B1B' : '#291811'} />
            <polygon points="62,52 80,41 98,52" fill={isLight ? '#6E4229' : '#3B2318'} />
            <rect x="59" y="51" width="42" height="2" fill={isLight ? '#3B2114' : '#21130D'} />
            <rect x="63" y="53" width="34" height="16" fill={isLight ? '#855031' : '#45291A'} />
            <rect x="63" y="55" width="34" height="1" fill={isLight ? '#6B3E24' : '#351F13'} />
            <rect x="63" y="58" width="34" height="1" fill={isLight ? '#6B3E24' : '#351F13'} />
            <rect x="63" y="61" width="34" height="1" fill={isLight ? '#6B3E24' : '#351F13'} />
            <rect x="63" y="64" width="34" height="1" fill={isLight ? '#6B3E24' : '#351F13'} />
            <rect x="63" y="67" width="34" height="1" fill={isLight ? '#6B3E24' : '#351F13'} />
            <rect x="67" y="56" width="7" height="6" fill="#23140C" />
            <rect x="68" y="57" width="5" height="4" fill={isLight ? '#FBBF24' : '#F59E0B'} />
            <rect x="69" y="58" width="2" height="2" fill="#FEF3C7" />
            <rect x="70" y="57" width="1" height="4" fill="#23140C" />
            <rect x="86" y="56" width="7" height="6" fill="#23140C" />
            <rect x="87" y="57" width="5" height="4" fill={isLight ? '#FBBF24' : '#F59E0B'} />
            <rect x="88" y="58" width="2" height="2" fill="#FEF3C7" />
            <rect x="89" y="57" width="1" height="4" fill="#23140C" />
            <rect x="77" y="58" width="6" height="11" fill="#2A180F" />
            <rect x="78" y="59" width="4" height="9" fill={isLight ? '#A1623D' : '#593522'} />
            <rect x="81" y="63" width="1" height="1" fill="#FBBF24" />
            <rect x="66" y="69" width="9" height="2" fill="#F59E0B" opacity={isLight ? '0.12' : '0.24'} />
            <rect x="85" y="69" width="9" height="2" fill="#F59E0B" opacity={isLight ? '0.12' : '0.24'} />
            <rect x="76" y="69" width="8" height="3" fill={isLight ? '#6B4E3B' : '#3F2D22'} />
            {[46, 51, 56, 102, 107, 112].map(postX => (
              <rect
                key={`post-${postX}`}
                x={postX}
                y="64"
                width="1"
                height="5"
                fill={isLight ? '#5C3A28' : '#3B2418'}
              />
            ))}
            <rect x="46" y="66" width="12" height="1" fill={isLight ? '#784D35' : '#4A2F20'} />
            <rect x="102" y="66" width="11" height="1" fill={isLight ? '#784D35' : '#4A2F20'} />
          </svg>
          <div className="absolute inset-0" style={{background: scrim}} />
        </div>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'comic-book') {
    const dotColor = isLight ? 'rgba(2, 132, 199, 0.22)' : 'rgba(56, 189, 248, 0.16)';
    const rayColor = isLight ? 'rgba(239, 68, 68, 0.08)' : 'rgba(250, 204, 21, 0.08)';
    return (
      <>
        <div
          className="fixed inset-0 -z-10 pointer-events-none"
          aria-hidden="true"
          style={{
            backgroundImage: `radial-gradient(${dotColor} 1.6px, transparent 1.6px)`,
            backgroundSize: '14px 14px',
          }}
        />
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <g fill={rayColor}>
            <polygon points="0,0 240,0 0,210" />
            <polygon points="1200,800 940,800 1200,560" />
          </g>
          <g
            transform="translate(92 128) rotate(-14)"
            fill={isLight ? '#FACC15' : '#FF3E8A'}
            stroke={isLight ? '#111827' : '#FACC15'}
            strokeWidth="3"
            opacity="0.22"
          >
            <polygon points="0,-34 10,-11 35,-18 18,3 38,20 12,18 6,42 -8,19 -34,26 -17,4 -35,-14 -10,-12" />
          </g>
          <g
            transform="translate(1095 660) rotate(12)"
            fill={isLight ? '#38BDF8' : '#FACC15'}
            stroke={isLight ? '#111827' : '#38BDF8'}
            strokeWidth="3"
            opacity="0.2"
          >
            <polygon points="0,-38 11,-12 38,-14 18,6 32,29 8,19 -4,40 -12,16 -38,20 -18,0 -33,-22 -9,-13" />
          </g>
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'street-cartoon') {
    const speckle = isLight ? 'rgba(24, 24, 27, 0.08)' : 'rgba(163, 230, 53, 0.09)';
    return (
      <>
        <div
          className="fixed inset-0 -z-10 pointer-events-none"
          aria-hidden="true"
          style={{
            backgroundImage: `radial-gradient(${speckle} 1.25px, transparent 1.25px)`,
            backgroundSize: '20px 20px',
          }}
        />
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <g transform="translate(88 156) rotate(-12)" opacity={isLight ? '0.24' : '0.22'}>
            <rect
              x="-26"
              y="-26"
              width="52"
              height="52"
              rx="14"
              fill={isLight ? '#84CC16' : '#A3E635'}
              stroke={isLight ? '#18181B' : '#09090B'}
              strokeWidth="4"
            />
            <path d="M-8 0 L-2 6 L10 -8" fill="none" stroke="#18181B" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <g transform="translate(1110 155) rotate(18)" opacity={isLight ? '0.22' : '0.22'}>
            <path
              d="M6 -34 L-16 2 H2 L-6 34 L22 -4 H4 Z"
              fill="#FF5C35"
              stroke={isLight ? '#18181B' : '#FAFAFA'}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
          </g>
          <g transform="translate(1060 680) rotate(-8)" opacity={isLight ? '0.2' : '0.2'}>
            <circle cx="0" cy="0" r="28" fill="#8B5CF6" stroke={isLight ? '#18181B' : '#A3E635'} strokeWidth="4" />
            <path d="M-10 -6 h4 v4 h-4 z M6 -6 h4 v4 h-4 z M-10 6 Q0 16 10 6" fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
          </g>
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'y2k-chrome') {
    const lineColor = isLight ? 'rgba(255, 255, 255, 0.55)' : 'rgba(56, 189, 248, 0.16)';
    return (
      <>
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="y2k-ring" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.32" />
              <stop offset="50%" stopColor="#E879F9" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.28" />
            </linearGradient>
          </defs>
          <ellipse cx="180" cy="140" rx="220" ry="72" transform="rotate(-18 180 140)" fill="none" stroke="url(#y2k-ring)" strokeWidth="2.5" />
          <ellipse cx="1020" cy="650" rx="260" ry="86" transform="rotate(-14 1020 650)" fill="none" stroke="url(#y2k-ring)" strokeWidth="2.5" />
          <g fill={lineColor}>
            <path d="M110 92 Q114 114 136 118 Q114 122 110 144 Q106 122 84 118 Q106 114 110 92 Z" />
            <path d="M1080 132 Q1083 148 1099 151 Q1083 154 1080 170 Q1077 154 1061 151 Q1077 148 1080 132 Z" />
            <path d="M990 618 Q994 640 1016 644 Q994 648 990 670 Q986 648 964 644 Q986 640 990 618 Z" />
          </g>
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'digital-nostalgia') {
    const patternStyle: CSSProperties = isLight
      ? {
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.07) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }
      : {
          backgroundImage: 'linear-gradient(to bottom, rgba(0, 229, 163, 0.08) 1px, transparent 1px)',
          backgroundSize: '100% 4px',
        };
    return (
      <>
        <div className="fixed inset-0 -z-10 pointer-events-none" aria-hidden="true" style={patternStyle} />
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          shapeRendering="crispEdges"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <g opacity={isLight ? '0.18' : '0.16'} fill="none" stroke={isLight ? '#FFFFFF' : '#00E5A3'} strokeWidth="2">
            <rect x="44" y="96" width="110" height="72" />
            <line x1="44" y1="112" x2="154" y2="112" />
            <rect x="1040" y="610" width="118" height="80" />
            <line x1="1040" y1="626" x2="1158" y2="626" />
          </g>
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'rpg-quest') {
    const lineColor = isLight ? 'rgba(154, 116, 55, 0.22)' : 'rgba(200, 155, 60, 0.16)';
    return (
      <>
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <g fill="none" stroke={lineColor} strokeWidth="1.5">
            <circle cx="600" cy="400" r="290" strokeDasharray="6 8" />
            <circle cx="600" cy="400" r="330" />
            <polygon points="600,60 618,90 600,120 582,90" />
            <polygon points="600,680 618,710 600,740 582,710" />
            <rect x="28" y="28" width="1144" height="744" rx="14" />
          </g>
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'japanese-editorial') {
    const ink = isLight ? 'rgba(28, 25, 23, 0.12)' : 'rgba(239, 233, 221, 0.1)';
    const seal = isLight ? 'rgba(214, 54, 38, 0.18)' : 'rgba(225, 75, 59, 0.22)';
    return (
      <>
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <line x1="72" y1="0" x2="72" y2="800" stroke={ink} strokeWidth="1" />
          <line x1="1128" y1="0" x2="1128" y2="800" stroke={ink} strokeWidth="1" />
          <circle cx="1076" cy="178" r="24" fill={seal} />
          <rect x="1062" y="164" width="28" height="28" fill="none" stroke={seal} strokeWidth="1.5" />
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'sketchbook') {
    const ruleLine = isLight ? 'rgba(59, 130, 246, 0.14)' : 'rgba(148, 163, 184, 0.1)';
    const marginLine = isLight ? 'rgba(239, 68, 68, 0.18)' : 'rgba(56, 189, 248, 0.14)';
    const doodleInk = isLight ? 'rgba(30, 41, 59, 0.2)' : 'rgba(226, 232, 240, 0.18)';
    return (
      <>
        <div
          className="fixed inset-0 -z-10 pointer-events-none"
          aria-hidden="true"
          style={{
            backgroundImage: `linear-gradient(to bottom, ${ruleLine} 1px, transparent 1px)`,
            backgroundSize: '100% 28px',
          }}
        />
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <line x1="76" y1="0" x2="76" y2="800" stroke={marginLine} strokeWidth="2" />
          <g fill="none" stroke={doodleInk} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1070 130 l28 -14 l26 15 l0 30 l-28 14 l-26 -15 z M1070 130 l26 15 l28 -14 M1096 145 l0 30" />
            <path d="M1050 650 q36 -26 68 4 m-10 -14 l12 15 l-18 4" />
            <path d="M110 675 l8 -18 l8 18 l18 2 l-14 13 l4 18 l-16 -10 l-16 10 l4 -18 l-14 -13 z" />
          </g>
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'blueprint-studio') {
    const minor = isLight ? 'rgba(29, 78, 216, 0.08)' : 'rgba(56, 189, 248, 0.08)';
    const major = isLight ? 'rgba(29, 78, 216, 0.15)' : 'rgba(56, 189, 248, 0.16)';
    const ink = isLight ? 'rgba(29, 78, 216, 0.2)' : 'rgba(34, 211, 238, 0.2)';
    return (
      <>
        <div
          className="fixed inset-0 -z-10 pointer-events-none"
          aria-hidden="true"
          style={{
            backgroundImage: `linear-gradient(to right, ${major} 1px, transparent 1px), linear-gradient(to bottom, ${major} 1px, transparent 1px), linear-gradient(to right, ${minor} 1px, transparent 1px), linear-gradient(to bottom, ${minor} 1px, transparent 1px)`,
            backgroundSize: '120px 120px, 120px 120px, 24px 24px, 24px 24px',
          }}
        />
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <g fill="none" stroke={ink} strokeWidth="1.5">
            <rect x="24" y="24" width="1152" height="752" />
            <circle cx="1068" cy="176" r="56" strokeDasharray="4 4" />
            <line x1="996" y1="176" x2="1140" y2="176" />
            <line x1="1068" y1="104" x2="1068" y2="248" />
            <path d="M90 660 L146 628 L202 660 L202 724 L146 756 L90 724 Z" />
            <path d="M90 660 L146 692 L202 660 M146 692 L146 756" strokeDasharray="3 3" />
          </g>
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'industrial') {
    const dot = isLight ? 'rgba(17, 24, 39, 0.11)' : 'rgba(255, 255, 255, 0.07)';
    const stripe = isLight ? 'rgba(255, 90, 31, 0.16)' : 'rgba(255, 90, 31, 0.18)';
    return (
      <>
        <div
          className="fixed inset-0 -z-10 pointer-events-none"
          aria-hidden="true"
          style={{
            backgroundImage: `radial-gradient(${dot} 1.2px, transparent 1.2px)`,
            backgroundSize: '18px 18px',
          }}
        />
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <g fill={stripe}>
            <polygon points="0,786 24,786 12,800 -12,800" />
            <polygon points="40,786 64,786 52,800 28,800" />
            <polygon points="80,786 104,786 92,800 68,800" />
            <polygon points="1096,0 1120,0 1108,14 1084,14" />
            <polygon points="1136,0 1160,0 1148,14 1124,14" />
            <polygon points="1176,0 1200,0 1188,14 1164,14" />
          </g>
        </svg>
        {glowOverlay}
      </>
    );
  }

  if (theme === 'risograph') {
    const grain = isLight ? 'rgba(23, 37, 84, 0.08)' : 'rgba(165, 180, 252, 0.09)';
    return (
      <>
        <div
          className="fixed inset-0 -z-10 pointer-events-none"
          aria-hidden="true"
          style={{
            backgroundImage: `radial-gradient(${grain} 1px, transparent 1px)`,
            backgroundSize: '12px 12px',
          }}
        />
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <circle cx="110" cy="148" r="78" fill={isLight ? 'rgba(255, 94, 91, 0.16)' : 'rgba(255, 107, 107, 0.18)'} />
          <circle cx="136" cy="172" r="64" fill={isLight ? 'rgba(13, 148, 136, 0.15)' : 'rgba(94, 234, 212, 0.15)'} />
          <rect
            x="1010"
            y="590"
            width="120"
            height="120"
            transform="rotate(16 1070 650)"
            fill={isLight ? 'rgba(30, 58, 138, 0.12)' : 'rgba(94, 234, 212, 0.12)'}
          />
          <rect
            x="1032"
            y="608"
            width="120"
            height="120"
            transform="rotate(16 1092 668)"
            fill={isLight ? 'rgba(255, 94, 91, 0.14)' : 'rgba(255, 107, 107, 0.15)'}
          />
        </svg>
        {glowOverlay}
      </>
    );
  }

  let patternStyle: CSSProperties | undefined;
  if (theme === 'retro-os') {
    const lineColor = isLight ? 'rgba(67,44,133,0.1)' : 'rgba(255,255,255,0.06)';
    patternStyle = {
      backgroundImage: `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
      backgroundSize: '28px 28px',
    };
  } else if (theme === 'violet-brutalist') {
    patternStyle = {
      backgroundImage: `radial-gradient(${
        isLight ? 'rgba(94,43,255,0.16)' : 'rgba(167,139,250,0.18)'
      } 1px, transparent 1px)`,
      backgroundSize: '22px 22px',
    };
  } else if (theme === 'hardware') {
    patternStyle = {
      backgroundImage: `radial-gradient(${
        isLight ? 'rgba(17,18,20,0.11)' : 'rgba(255,255,255,0.08)'
      } 1px, transparent 1px)`,
      backgroundSize: '20px 20px',
    };
  }

  return (
    <>
      {patternStyle && <div className="fixed inset-0 -z-10 pointer-events-none" aria-hidden="true" style={patternStyle} />}
      {glowOverlay}
    </>
  );
}
