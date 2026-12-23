import {Check, Moon, Sun} from 'lucide-react';
import {GLASS_PRESETS, getGlassLabel, isSolidTheme, SORTED_THEMES} from '../data/themes';
import type {ColorMode, ThemeId} from '../types';

export interface DesktopThemeMenuProps {
  theme: ThemeId;
  colorMode: ColorMode;
  glassLevel: number;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectColorMode: (mode: ColorMode) => void;
  onChangeGlassLevel: (level: number) => void;
  onClose: () => void;
}

export function DesktopThemeMenu({
  theme,
  colorMode,
  glassLevel: rawGlassLevel,
  onSelectTheme,
  onSelectColorMode,
  onChangeGlassLevel,
  onClose,
}: DesktopThemeMenuProps) {
  const solid = isSolidTheme(theme);
  const glassLevel = solid ? 0 : rawGlassLevel;
  const glassLabel = getGlassLabel(glassLevel);

  return (
    <div
      role="menu"
      aria-label="Choose visual theme, mode, and Liquid Glass"
      className="t-card-solid theme-menu-desktop absolute right-0 mt-2 p-2.5 z-50 space-y-2 shadow-xl"
    >
      <div className="t-well p-1 grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => onSelectColorMode('light')}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2 text-xs font-semibold transition-colors cursor-pointer ${
            colorMode === 'light' ? 't-btn-accent-soft' : 't-well-btn bg-transparent'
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
          onClick={() => onSelectColorMode('dark')}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2 text-xs font-semibold transition-colors cursor-pointer ${
            colorMode === 'dark' ? 't-btn-accent-soft' : 't-well-btn bg-transparent'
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

      <div
        className={`t-well p-2.5 space-y-2 ${solid ? 'opacity-50 pointer-events-none' : ''}`}
        aria-disabled={solid}
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold t-text">Liquid Glass</span>
          <span className="font-mono tabular-nums t-muted">
            {solid ? 'Solid in this theme' : `${glassLabel} · ${glassLevel}%`}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={glassLevel}
          onChange={ev => onChangeGlassLevel(Number(ev.target.value))}
          aria-label="Liquid Glass transparency"
          className="t-glass-slider w-full block"
        />
        <div className="grid grid-cols-4 gap-1">
          {GLASS_PRESETS.map(preset => {
            const active =
              (preset.value === 0 && glassLevel === 0) ||
              (preset.value > 0 && glassLevel > 0 && glassLabel === preset.label);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeGlassLevel(preset.value)}
                className={`min-h-[44px] py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active ? 't-btn-accent-soft' : 't-well-btn'
                }`}
                style={{
                  borderRadius: 'var(--t-radius-btn)',
                  color: active ? 'var(--t-accent-soft-text)' : 'var(--t-text-muted)',
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-1.5 border-t t-divider space-y-1.5">
        <div className="px-1 flex items-center justify-between text-[11px] font-semibold t-muted">
          <span>Themes</span>
          <span className="font-mono tabular-nums opacity-75">{SORTED_THEMES.length}</span>
        </div>
        <div className="theme-grid-2">
          {SORTED_THEMES.map(item => {
            const selected = item.id === theme;
            const pal = item.palettes[colorMode];
            return (
              <button
                key={item.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onSelectTheme(item.id);
                  onClose();
                }}
                className={`w-full min-h-[44px] flex items-center justify-between gap-2.5 px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                  selected ? 't-btn-accent-soft font-semibold' : 't-well-btn bg-transparent'
                }`}
                style={{
                  borderRadius: 'var(--t-radius-btn)',
                  color: selected ? 'var(--t-accent-soft-text)' : 'var(--t-text)',
                }}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/25"
                      style={{backgroundColor: pal.canvas}}
                    />
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/25"
                      style={{backgroundColor: pal.surface}}
                    />
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/25"
                      style={{backgroundColor: pal.accent}}
                    />
                  </span>
                  <span className="truncate">{item.name}</span>
                </span>
                {selected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
