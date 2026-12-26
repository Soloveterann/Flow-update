import {Check, Moon, Sun} from 'lucide-react';
import {THEMES} from '../data/themes';
import type {ColorMode, ThemeId} from '../types';

export interface DesktopThemeMenuProps {
  theme: ThemeId;
  colorMode: ColorMode;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectColorMode: (mode: ColorMode) => void;
  onClose: () => void;
}

export function DesktopThemeMenu({
  theme,
  colorMode,
  onSelectTheme,
  onSelectColorMode,
  onClose,
}: DesktopThemeMenuProps) {
  return (
    <div
      role="menu"
      aria-label="Choose visual theme and color mode"
      className="t-card-solid theme-menu-desktop absolute right-0 mt-2 p-2.5 z-50 space-y-2.5 shadow-xl"
    >
      <div className="t-well p-1 grid grid-cols-2 gap-1" role="group" aria-label="Color mode">
        {(['light', 'dark'] as const).map(mode => {
          const active = colorMode === mode;
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectColorMode(mode)}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active ? 't-btn-accent-soft' : 't-well-btn bg-transparent'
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

      <div className="pt-1.5 border-t t-divider space-y-1.5">
        <div className="px-1 flex items-center justify-between text-[11px] font-semibold t-muted">
          <span>Themes</span>
          <span className="font-mono tabular-nums opacity-75">{THEMES.length}</span>
        </div>
        <div className="theme-grid-2">
          {THEMES.map(item => {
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
                className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                  selected ? 't-btn-accent-soft font-semibold' : 't-well-btn bg-transparent'
                }`}
                style={{
                  borderRadius: 'var(--t-radius-btn)',
                  color: selected ? 'var(--t-accent-soft-text)' : 'var(--t-text)',
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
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
                  <span className="truncate leading-tight">{item.name}</span>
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
