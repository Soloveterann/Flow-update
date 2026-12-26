import {Moon, Sun} from 'lucide-react';
import {getThemeDefinition, isSolidTheme} from '../../data/themes';
import type {ColorMode, CubeStyle, ThemeId} from '../../types';
import {ThemeGalleryGrid} from './ThemeGalleryGrid';

export interface AppearanceSettingsCardProps {
  theme: ThemeId;
  colorMode: ColorMode;
  cubeStyle: CubeStyle;
  onChangeTheme: (theme: ThemeId) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onChangeCubeStyle: (style: CubeStyle) => void;
}

const DEFAULT_GLASS_LEVEL = 65;
const DEFAULT_GLASS_PREVIEW_ALPHA_PCT = Math.round((0.94 - (DEFAULT_GLASS_LEVEL / 100) * 0.68) * 100);

export function AppearanceSettingsCard({
  theme,
  colorMode,
  cubeStyle,
  onChangeTheme,
  onChangeColorMode,
  onChangeCubeStyle,
}: AppearanceSettingsCardProps) {
  const themeDef = getThemeDefinition(theme);
  const pal = themeDef.palettes[colorMode];
  const solidTheme = isSolidTheme(theme);
  const glassActive = !solidTheme;
  const previewAlphaPct = solidTheme ? 94 : DEFAULT_GLASS_PREVIEW_ALPHA_PCT;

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
            <span>{cubeStyle === 'realistic' ? 'Realistic cube' : 'Flat cube'}</span>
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
            <h2 className="text-sm font-semibold t-text">Visual Theme</h2>
            <p className="text-xs t-muted">Choose a theme and light or dark mode.</p>
          </div>
          <div className="t-well p-1 inline-flex items-center gap-1 shrink-0" role="group" aria-label="Color mode">
            {(['light', 'dark'] as const).map(mode => {
              const active = colorMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeColorMode(mode)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active ? 't-btn-accent-soft' : ''
                  }`}
                  style={{
                    borderRadius: 'var(--t-radius-btn)',
                    color: active ? 'var(--t-accent-soft-text)' : 'var(--t-text-muted)',
                  }}
                >
                  {mode === 'light' ? (
                    <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {mode === 'light' ? 'Light' : 'Dark'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t t-divider">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold t-text">Cube Finish</h3>
            <p className="text-xs t-muted">Switch between glossy UV-coated realism and classic flat matte.</p>
          </div>
          <div className="t-well p-1 inline-flex items-center gap-1 shrink-0" role="group" aria-label="Cube finish">
            {(
              [
                ['realistic', 'Realistic'],
                ['flat', 'Flat'],
              ] as const
            ).map(([styleId, label]) => {
              const active = cubeStyle === styleId;
              return (
                <button
                  key={styleId}
                  type="button"
                  onClick={() => onChangeCubeStyle(styleId)}
                  aria-pressed={active}
                  className={`inline-flex items-center justify-center px-3.5 min-h-[44px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active ? 't-btn-accent-soft' : ''
                  }`}
                  style={{
                    borderRadius: 'var(--t-radius-btn)',
                    color: active ? 'var(--t-accent-soft-text)' : 'var(--t-text-muted)',
                  }}
                >
                  {label}
                </button>
              );
            })}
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
