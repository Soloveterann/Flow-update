import {Moon, Sun} from 'lucide-react';
import {getGlassLabel, getThemeDefinition, GLASS_PRESETS, isSolidTheme} from '../../data/themes';
import type {ColorMode, ThemeId} from '../../types';
import {ThemeGalleryGrid} from './ThemeGalleryGrid';

export interface AppearanceSettingsCardProps {
  theme: ThemeId;
  colorMode: ColorMode;
  glassLevel: number;
  onChangeTheme: (theme: ThemeId) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onChangeGlassLevel: (level: number) => void;
}

export function AppearanceSettingsCard({
  theme,
  colorMode,
  glassLevel: rawGlassLevel,
  onChangeTheme,
  onChangeColorMode,
  onChangeGlassLevel,
}: AppearanceSettingsCardProps) {
  const themeDef = getThemeDefinition(theme);
  const pal = themeDef.palettes[colorMode];
  const solidTheme = isSolidTheme(theme);
  const glassLevel = solidTheme ? 0 : rawGlassLevel;
  const glassLabel = getGlassLabel(glassLevel);
  const previewAlphaPct = Math.round((0.94 - (glassLevel / 100) * 0.68) * 100);
  const glassActive = glassLevel > 0;

  return (
    <details className="t-card sf-appear">
      <summary className="sf-appear-summary">
        <div className="space-y-1 min-w-0">
          <div className="text-sm font-semibold t-text">Appearance</div>
          <div className="flex flex-wrap items-center gap-2 text-xs t-muted">
            <span className="inline-flex items-center -space-x-1 shrink-0" aria-hidden="true">
              <span className="w-3 h-3 rounded-full border border-black/25" style={{backgroundColor: pal.canvas}} />
              <span className="w-3 h-3 rounded-full border border-black/25" style={{backgroundColor: pal.surface}} />
              <span className="w-3 h-3 rounded-full border border-black/25" style={{backgroundColor: pal.accent}} />
            </span>
            <span className="font-medium t-text">{themeDef.name}</span>
            <span aria-hidden="true">·</span>
            <span>{colorMode === 'light' ? 'Light' : 'Dark'}</span>
            <span aria-hidden="true">·</span>
            <span>{solidTheme ? 'Solid' : `${glassLabel} ${glassLevel}%`}</span>
          </div>
        </div>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="sf-appear-chev"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>

      <div className="sf-appear-body space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold t-text">Visual Theme &amp; Liquid Glass</h2>
            <p className="text-xs t-muted">Choose a theme, light/dark mode, and glass transparency.</p>
          </div>
          <div className="t-well p-1 inline-flex items-center gap-1 shrink-0" role="group" aria-label="Color mode">
            <button
              type="button"
              onClick={() => onChangeColorMode('light')}
              aria-pressed={colorMode === 'light'}
              className={`inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                colorMode === 'light' ? 't-btn-accent-soft' : ''
              }`}
              style={{
                borderRadius: 'var(--t-radius-btn)',
                color: colorMode === 'light' ? 'var(--t-accent-soft-text)' : 'var(--t-text-muted)',
              }}
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onChangeColorMode('dark')}
              aria-pressed={colorMode === 'dark'}
              className={`inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                colorMode === 'dark' ? 't-btn-accent-soft' : ''
              }`}
              style={{
                borderRadius: 'var(--t-radius-btn)',
                color: colorMode === 'dark' ? 'var(--t-accent-soft-text)' : 'var(--t-text-muted)',
              }}
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              Dark
            </button>
          </div>
        </div>

        <div className={`t-well p-4 space-y-3 ${solidTheme ? 'opacity-50 pointer-events-none' : ''}`} aria-disabled={solidTheme}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold t-text">Liquid Glass Transparency</span>
                <span className="text-xs font-mono tabular-nums t-accent font-semibold">
                  {solidTheme ? 'Solid in this theme' : `${glassLabel} · ${glassLevel}%`}
                </span>
              </div>
              <p className="text-[11px] t-muted mt-0.5">Adjust surface transparency from solid to clear.</p>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1">
              {GLASS_PRESETS.map(preset => {
                const active =
                  (preset.value === 0 && glassLevel === 0) ||
                  (preset.value > 0 && glassLevel > 0 && glassLabel === preset.label);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeGlassLevel(preset.value)}
                    aria-pressed={active}
                    className={`px-3 min-h-[44px] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      active ? 't-btn-accent-soft' : 't-btn-secondary'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={glassLevel}
              onChange={ev => onChangeGlassLevel(Number(ev.target.value))}
              aria-label="Liquid Glass transparency level"
              className="t-glass-slider w-full block"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums t-muted">
              <span>0% Off</span>
              <span>35% Matte</span>
              <span>65% Glass</span>
              <span>100% Clear</span>
            </div>
          </div>
        </div>

        <ThemeGalleryGrid
          theme={theme}
          colorMode={colorMode}
          glassActive={glassActive}
          previewAlphaPct={previewAlphaPct}
          onChangeTheme={onChangeTheme}
        />
      </div>
    </details>
  );
}
