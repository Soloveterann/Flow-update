import {Check} from 'lucide-react';
import {THEMES, isSolidTheme} from '../../data/themes';
import type {ColorMode, ThemeId} from '../../types';

export interface ThemeGalleryGridProps {
  theme: ThemeId;
  colorMode: ColorMode;
  glassActive: boolean;
  previewAlphaPct: number;
  onChangeTheme: (theme: ThemeId) => void;
}

export function ThemeGalleryGrid({
  theme,
  colorMode,
  glassActive,
  previewAlphaPct,
  onChangeTheme,
}: ThemeGalleryGridProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold t-muted">Themes</h3>
        <span className="text-[11px] font-mono tabular-nums t-muted">{THEMES.length} themes</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {THEMES.map(item => {
          const selected = theme === item.id;
          const itemSolid = isSolidTheme(item.id);
          const itemGlass = glassActive && !itemSolid;
          const pal = item.palettes[colorMode];
          const cardBg = itemGlass
            ? `color-mix(in srgb, ${pal.surface} ${previewAlphaPct}%, transparent)`
            : pal.surfacePreview || pal.surface;
          const ctaBg = pal.ctaBg;
          const borderSpec = `${pal.borderWidth || '1.5px'} ${pal.borderStyle || 'solid'} ${pal.border}`;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTheme(item.id)}
              aria-pressed={selected}
              className={`group text-left p-3 min-h-[44px] transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                selected ? 't-btn-accent-soft' : 't-well'
              }`}
              style={{
                borderRadius: 'var(--t-radius-well)',
                boxShadow: selected ? '0 0 0 2px var(--t-accent)' : 'inset 0 0 0 1px var(--t-border)',
              }}
            >
              <div
                className="w-full h-24 p-2.5 flex flex-col justify-between overflow-hidden relative"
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
                  className="w-full flex-1 p-2 flex flex-col justify-between relative"
                  style={{
                    background: cardBg,
                    backdropFilter: itemGlass ? 'blur(8px) saturate(1.4)' : undefined,
                    border: borderSpec,
                    borderRadius: pal.radius,
                    overflow: item.id === 'brick-studio' ? 'visible' : 'hidden',
                    boxShadow:
                      [pal.shadow, itemGlass ? 'inset 0 1px 0 rgba(255,255,255,0.45)' : null]
                        .filter(Boolean)
                        .join(', ') || 'none',
                  }}
                >
                  {item.id === 'brick-studio' && (
                    <div
                      className="absolute -top-[5px] left-2 right-2 flex items-center justify-between pointer-events-none"
                      aria-hidden="true"
                    >
                      {['#E3000B', '#FFD500', '#006CB7', '#00A650'].map(c => (
                        <span
                          key={c}
                          className="h-[5px] w-3.5 rounded-t-[2px]"
                          style={{
                            backgroundColor: c,
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), inset -1px 0 0 rgba(0,0,0,0.2)',
                          }}
                        />
                      ))}
                    </div>
                  )}
                  {pal.titleBar && (
                    <div
                      className="absolute top-0 inset-x-0 h-1.5"
                      style={{
                        background: pal.titleBar,
                        borderRadius: item.id === 'brick-studio' ? '11px 11px 0 0' : undefined,
                      }}
                    />
                  )}
                  <div className="flex items-center justify-between gap-1 pt-0.5">
                    <span
                      className="text-[10px] font-bold tracking-tight"
                      style={{color: pal.text, fontFamily: pal.fontDisplayPreview}}
                    >
                      F2L-1
                    </span>
                    <span className="w-2 h-2 rounded-full" style={{backgroundColor: pal.accent}} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="space-y-1 flex-1">
                      <div className="h-1.5 w-3/4 rounded-full opacity-35" style={{backgroundColor: pal.text}} />
                      <div className="h-1.5 w-1/2 rounded-full opacity-20" style={{backgroundColor: pal.text}} />
                    </div>
                    <span
                      className="px-1.5 py-0.5 text-[8px] font-bold leading-none"
                      style={{
                        background: ctaBg,
                        color: pal.ctaText,
                        borderRadius: pal.ctaRadius || pal.radius,
                      }}
                    >
                      Go
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className="text-xs font-bold truncate"
                    style={{color: selected ? 'var(--t-accent-soft-text)' : 'var(--t-text)'}}
                  >
                    {item.name}
                  </span>
                  {selected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                </div>
                <p
                  className="text-[11px] leading-snug line-clamp-2"
                  style={{color: selected ? 'var(--t-accent-soft-text)' : 'var(--t-text-muted)'}}
                >
                  {item.tagline}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
