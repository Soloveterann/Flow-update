import type {CSSProperties} from 'react';
import type {ColorMode, ThemeId} from '../types';

function getThemeGlow(theme: ThemeId, isLight: boolean): string {
  switch (theme) {
    case 'studio':
      return isLight
        ? 'radial-gradient(ellipse 48% 38% at 6% 6%, rgba(132, 224, 22, 0.34), transparent 60%), radial-gradient(ellipse 52% 44% at 84% 16%, rgba(16, 185, 129, 0.24), transparent 60%), radial-gradient(ellipse 58% 44% at 50% 60%, rgba(163, 230, 53, 0.14), transparent 66%), radial-gradient(ellipse 68% 46% at 90% 94%, rgba(5, 150, 105, 0.22), transparent 68%)'
        : 'radial-gradient(ellipse 40% 34% at 4% 8%, rgba(180, 247, 42, 0.34), transparent 58%), radial-gradient(ellipse 52% 40% at 76% 18%, rgba(34, 197, 94, 0.18), transparent 60%), radial-gradient(ellipse 58% 42% at 50% 56%, rgba(110, 190, 28, 0.11), transparent 66%), radial-gradient(ellipse 70% 45% at 88% 96%, rgba(6, 78, 59, 0.26), transparent 68%)';
    case 'pitch-obsidian':
      return isLight
        ? 'radial-gradient(ellipse 48% 38% at 10% 8%, rgba(132, 204, 22, 0.32), transparent 58%), radial-gradient(ellipse 50% 42% at 82% 18%, rgba(56, 189, 248, 0.18), transparent 60%), radial-gradient(ellipse 60% 46% at 50% 62%, rgba(163, 230, 53, 0.1), transparent 66%), radial-gradient(ellipse 64% 46% at 88% 90%, rgba(100, 116, 139, 0.22), transparent 66%)'
        : 'radial-gradient(ellipse 42% 36% at 8% 8%, rgba(163, 230, 53, 0.28), transparent 56%), radial-gradient(ellipse 52% 42% at 78% 18%, rgba(148, 163, 184, 0.14), transparent 60%), radial-gradient(ellipse 58% 42% at 50% 58%, rgba(132, 204, 22, 0.08), transparent 66%), radial-gradient(ellipse 68% 44% at 88% 94%, rgba(56, 189, 248, 0.16), transparent 68%)';
    case 'hardware':
      return isLight
        ? 'radial-gradient(ellipse 48% 36% at 8% 8%, rgba(255, 61, 0, 0.26), transparent 58%), radial-gradient(ellipse 50% 42% at 82% 18%, rgba(255, 112, 67, 0.18), transparent 60%), radial-gradient(ellipse 60% 44% at 50% 62%, rgba(148, 163, 184, 0.16), transparent 66%), radial-gradient(ellipse 66% 46% at 90% 92%, rgba(71, 85, 105, 0.22), transparent 68%)'
        : 'radial-gradient(ellipse 42% 34% at 6% 8%, rgba(255, 61, 0, 0.3), transparent 56%), radial-gradient(ellipse 50% 38% at 78% 18%, rgba(255, 112, 67, 0.16), transparent 60%), radial-gradient(ellipse 56% 42% at 48% 58%, rgba(255, 61, 0, 0.08), transparent 66%), radial-gradient(ellipse 68% 46% at 90% 94%, rgba(71, 85, 105, 0.24), transparent 68%)';
    case 'crimson-velvet':
      return isLight
        ? 'radial-gradient(ellipse 48% 38% at 8% 8%, rgba(225, 29, 72, 0.28), transparent 58%), radial-gradient(ellipse 54% 42% at 80% 18%, rgba(244, 63, 94, 0.22), transparent 60%), radial-gradient(ellipse 58% 44% at 50% 62%, rgba(251, 113, 133, 0.14), transparent 66%), radial-gradient(ellipse 68% 46% at 88% 92%, rgba(190, 18, 60, 0.22), transparent 68%)'
        : 'radial-gradient(ellipse 42% 36% at 6% 8%, rgba(251, 113, 133, 0.32), transparent 56%), radial-gradient(ellipse 52% 40% at 76% 18%, rgba(225, 29, 72, 0.24), transparent 60%), radial-gradient(ellipse 58% 42% at 50% 58%, rgba(244, 63, 94, 0.11), transparent 66%), radial-gradient(ellipse 70% 45% at 88% 96%, rgba(136, 19, 55, 0.34), transparent 68%)';
    case 'sakura-ink':
      return isLight
        ? 'radial-gradient(ellipse 48% 38% at 8% 8%, rgba(244, 114, 182, 0.32), transparent 58%), radial-gradient(ellipse 52% 42% at 82% 18%, rgba(192, 132, 252, 0.2), transparent 60%), radial-gradient(ellipse 58% 44% at 48% 60%, rgba(251, 207, 232, 0.26), transparent 66%), radial-gradient(ellipse 68% 46% at 88% 94%, rgba(190, 24, 93, 0.2), transparent 68%)'
        : 'radial-gradient(ellipse 42% 36% at 6% 8%, rgba(244, 114, 182, 0.32), transparent 56%), radial-gradient(ellipse 52% 40% at 78% 18%, rgba(192, 132, 252, 0.18), transparent 60%), radial-gradient(ellipse 58% 42% at 48% 56%, rgba(244, 114, 182, 0.1), transparent 66%), radial-gradient(ellipse 70% 45% at 88% 96%, rgba(131, 24, 67, 0.3), transparent 68%)';
    case 'digital-nostalgia':
      return isLight
        ? 'radial-gradient(ellipse 56% 42% at 14% 12%, rgba(255, 255, 255, 0.24), transparent 58%), radial-gradient(ellipse 62% 52% at 86% 88%, rgba(10, 36, 106, 0.3), transparent 62%), radial-gradient(ellipse 80% 70% at 50% 50%, rgba(110, 178, 184, 0.16), transparent 72%)'
        : 'radial-gradient(ellipse 50% 38% at 10% 10%, rgba(76, 201, 240, 0.22), transparent 58%), radial-gradient(ellipse 58% 46% at 86% 88%, rgba(16, 78, 102, 0.38), transparent 64%), radial-gradient(ellipse 72% 60% at 50% 48%, rgba(34, 211, 238, 0.08), transparent 72%)';
    case 'rpg-quest':
      return isLight
        ? 'radial-gradient(ellipse 50% 40% at 8% 8%, rgba(217, 119, 6, 0.26), transparent 58%), radial-gradient(ellipse 54% 42% at 80% 18%, rgba(245, 158, 11, 0.2), transparent 60%), radial-gradient(ellipse 60% 46% at 50% 60%, rgba(251, 191, 36, 0.14), transparent 66%), radial-gradient(ellipse 68% 46% at 88% 94%, rgba(146, 64, 14, 0.22), transparent 68%)'
        : 'radial-gradient(ellipse 46% 36% at 10% 8%, rgba(245, 158, 11, 0.26), transparent 56%), radial-gradient(ellipse 54% 40% at 78% 18%, rgba(200, 155, 60, 0.2), transparent 60%), radial-gradient(ellipse 58% 42% at 50% 58%, rgba(168, 85, 247, 0.12), transparent 66%), radial-gradient(ellipse 70% 45% at 88% 96%, rgba(120, 53, 15, 0.34), transparent 68%)';
    case 'brick-studio':
      return isLight
        ? 'radial-gradient(ellipse 48% 36% at 8% 8%, rgba(220, 38, 38, 0.22), transparent 58%), radial-gradient(ellipse 50% 40% at 84% 16%, rgba(37, 99, 235, 0.22), transparent 60%), radial-gradient(ellipse 52% 40% at 50% 64%, rgba(250, 204, 21, 0.18), transparent 66%), radial-gradient(ellipse 64% 46% at 88% 92%, rgba(22, 163, 74, 0.16), transparent 68%)'
        : 'radial-gradient(ellipse 44% 34% at 6% 8%, rgba(239, 68, 68, 0.3), transparent 56%), radial-gradient(ellipse 50% 38% at 80% 18%, rgba(59, 130, 246, 0.26), transparent 60%), radial-gradient(ellipse 52% 40% at 48% 60%, rgba(250, 204, 21, 0.12), transparent 66%), radial-gradient(ellipse 66% 46% at 88% 94%, rgba(34, 197, 94, 0.18), transparent 68%)';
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

  if (theme === 'digital-nostalgia') {
    const lineColor = isLight ? 'rgba(255,255,255,0.08)' : 'rgba(76, 201, 240, 0.08)';
    const frameColor = isLight ? '#FFFFFF' : '#4CC9F0';
    const patternStyle: CSSProperties = {
      backgroundImage: `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
      backgroundSize: '18px 18px',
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
          <g opacity={isLight ? '0.18' : '0.14'} fill="none" stroke={frameColor} strokeWidth="2">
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
    const crestColor = isLight ? 'rgba(146, 64, 14, 0.16)' : 'rgba(200, 155, 60, 0.16)';
    return (
      <>
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <g fill="none" stroke={crestColor} strokeWidth="1.5">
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

  if (theme === 'brick-studio') {
    const studStyle: CSSProperties = isLight
      ? {
          backgroundColor: '#d4dce7',
          backgroundImage:
            'radial-gradient(circle at 50% 44%, rgba(255,255,255,0.92) 0%, rgba(226,232,240,0.6) 17%, rgba(100,116,139,0.28) 23%, rgba(100,116,139,0.08) 28%, transparent 33%)',
          backgroundSize: '36px 36px',
          backgroundPosition: '18px 18px',
        }
      : {
          backgroundColor: '#13161b',
          backgroundImage:
            'radial-gradient(ellipse 85% 65% at 62% 16%, rgba(255,213,0,0.065), transparent 60%), radial-gradient(circle at 50% 42%, rgba(56,64,77,0.48) 0%, rgba(36,41,50,0.5) 16%, rgba(6,8,11,0.66) 24%, rgba(0,0,0,0.18) 29%, transparent 34%)',
          backgroundSize: '100% 100%, 34px 34px',
          backgroundPosition: '0 0, 17px 17px',
        };
    return (
      <>
        <div className="fixed inset-0 -z-10 pointer-events-none" aria-hidden="true" style={studStyle} />
        {/* Molded colorful corner bricks echoing the Brick Studio workshop edge frame */}
        <svg
          viewBox="0 0 430 932"
          preserveAspectRatio="xMidYMid slice"
          className="fixed inset-0 -z-10 w-full h-full pointer-events-none"
          style={{opacity: isLight ? 0.55 : 0.92}}
          aria-hidden="true"
        >
          {/* Top-left peeking green & crimson bricks */}
          <g transform="translate(-26, 26) rotate(-14)">
            <rect x="0" y="14" width="46" height="58" rx="4" fill="#0d7a3a" />
            <rect x="0" y="0" width="46" height="22" rx="4" fill="#17a64f" />
            <ellipse cx="14" cy="11" rx="7" ry="4" fill="#23c15f" />
            <ellipse cx="32" cy="11" rx="7" ry="4" fill="#23c15f" />
          </g>
          {/* Mid-left blue brick peek */}
          <g transform="translate(-14, 304) rotate(-26)">
            <rect x="0" y="10" width="54" height="24" rx="3" fill="#084b8f" />
            <polygon points="0,10 18,0 54,0 36,10" fill="#1178d6" />
            <ellipse cx="18" cy="5" rx="6" ry="2.8" fill="#3196ef" />
            <ellipse cx="36" cy="5" rx="6" ry="2.8" fill="#3196ef" />
          </g>
          {/* Bottom-left blue & red brick cluster */}
          <g transform="translate(-18, 742) rotate(12)">
            <rect x="0" y="18" width="56" height="44" rx="4" fill="#074480" />
            <polygon points="0,18 18,4 64,4 46,18" fill="#1178d6" />
            <ellipse cx="22" cy="11" rx="7" ry="3.2" fill="#369bf0" />
            <ellipse cx="42" cy="11" rx="7" ry="3.2" fill="#369bf0" />
          </g>
          <g transform="translate(-24, 798) rotate(-8)">
            <rect x="0" y="12" width="52" height="52" rx="4" fill="#8b0d13" />
            <polygon points="0,12 16,0 58,0 42,12" fill="#d92027" />
          </g>
          {/* Bottom-right green & yellow brick cluster */}
          <g transform="translate(388, 760) rotate(-18)">
            <rect x="0" y="12" width="58" height="48" rx="4" fill="#075c2a" />
            <polygon points="0,12 16,0 60,0 44,12" fill="#14a54e" />
            <ellipse cx="20" cy="6" rx="6.5" ry="3" fill="#2cc768" />
          </g>
          <g transform="translate(394, 818) rotate(14)">
            <rect x="0" y="10" width="52" height="54" rx="4" fill="#a87200" />
            <polygon points="0,10 14,0 56,0 42,10" fill="#ffd200" />
          </g>
        </svg>
        <div
          className="fixed inset-0 -z-10 pointer-events-none"
          aria-hidden="true"
          style={{
            background: isLight
              ? 'radial-gradient(ellipse 90% 90% at 50% 45%, transparent 55%, rgba(15,23,42,0.14) 100%)'
              : 'radial-gradient(ellipse 90% 88% at 50% 45%, transparent 52%, rgba(0,0,0,0.52) 100%)',
          }}
        />
      </>
    );
  }

  const patternStyle: CSSProperties | undefined =
    theme === 'hardware'
      ? {
          backgroundImage: `radial-gradient(${
            isLight ? 'rgba(17,18,20,0.12)' : 'rgba(255,255,255,0.08)'
          } 1px, transparent 1px)`,
          backgroundSize: '20px 20px',
        }
      : undefined;

  return (
    <>
      {patternStyle && <div className="fixed inset-0 -z-10 pointer-events-none" aria-hidden="true" style={patternStyle} />}
      {glowOverlay}
    </>
  );
}
