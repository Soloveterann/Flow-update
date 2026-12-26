import {useEffect, useState} from 'react';
import {Check, Moon, Sun} from 'lucide-react';
import {THEMES} from '../data/themes';
import {F2L_THEME_SHEET_EVENT} from '../hooks/usePwa';
import type {ColorMode, ThemeId} from '../types';

export interface ThemeSheetOverlayProps {
  theme: ThemeId;
  colorMode: ColorMode;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectColorMode: (mode: ColorMode) => void;
}

export function ThemeSheetOverlay({
  theme,
  colorMode,
  onSelectTheme,
  onSelectColorMode,
}: ThemeSheetOverlayProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onResize = () => {
      if (window.innerWidth >= 768) setOpen(false);
    };
    window.addEventListener(F2L_THEME_SHEET_EVENT, onOpen);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener(F2L_THEME_SHEET_EVENT, onOpen);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="ios-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Theme settings"
      onClick={ev => {
        if (ev.target === ev.currentTarget) setOpen(false);
      }}
    >
      <div className="ios-sheet theme-ios-sheet">
        <div className="ios-sheet-handle" aria-hidden="true" />
        <div className="theme-sheet-hdr">
          <h2 className="ios-sheet-title">Appearance</h2>
          <button type="button" onClick={() => setOpen(false)} className="theme-sheet-done t-btn-primary min-h-[44px] px-4">
            Done
          </button>
        </div>

        <div className="theme-sheet-body">
          <div className="t-well p-1 grid grid-cols-2 gap-1" role="group" aria-label="Color mode">
            {(['light', 'dark'] as const).map(mode => {
              const active = colorMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectColorMode(mode)}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2 text-xs font-semibold cursor-pointer ${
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

          <div className="space-y-1.5">
            <div className="px-0.5 flex items-center justify-between text-xs font-semibold t-muted">
              <span>Themes</span>
              <span className="font-mono tabular-nums opacity-75">{THEMES.length}</span>
            </div>
            <div className="theme-grid-2">
              {THEMES.map(item => {
                const active = item.id === theme;
                const pal = item.palettes[colorMode];
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectTheme(item.id)}
                    className={`flex items-center justify-between gap-2 px-3 min-h-[44px] py-2.5 text-left text-xs cursor-pointer ${
                      active ? 't-btn-accent-soft font-semibold' : 't-well-btn'
                    }`}
                    style={{
                      borderRadius: 'var(--t-radius-btn)',
                      color: active ? 'var(--t-accent-soft-text)' : 'var(--t-text)',
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                        <span
                          className="w-3 h-3 rounded-full border border-black/25"
                          style={{backgroundColor: pal.canvas}}
                        />
                        <span
                          className="w-3 h-3 rounded-full border border-black/25"
                          style={{backgroundColor: pal.surface}}
                        />
                        <span
                          className="w-3 h-3 rounded-full border border-black/25"
                          style={{backgroundColor: pal.accent}}
                        />
                      </span>
                      <span className="truncate leading-tight">{item.name}</span>
                    </span>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
