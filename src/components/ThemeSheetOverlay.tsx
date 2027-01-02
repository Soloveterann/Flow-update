import {useEffect, useState} from 'react';
import {Moon, Sun} from 'lucide-react';
import {F2L_THEME_SHEET_EVENT} from '../hooks/usePwa';
import type {ColorMode, ThemeId} from '../types';
import {SlidingSegmentedBar} from './SlidingSegmentedBar';
import {ThemeScrollWheel} from './ThemeScrollWheel';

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
      className="ios-sheet-backdrop theme-sheet-backdrop"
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
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="theme-sheet-done t-btn-primary min-h-[44px] px-4"
          >
            Done
          </button>
        </div>

        <div className="theme-sheet-body">
          <SlidingSegmentedBar<ColorMode>
            ariaLabel="Color mode"
            role="radiogroup"
            fullWidth
            accentThumb
            value={colorMode}
            onChange={onSelectColorMode}
            options={[
              {
                value: 'light',
                label: (
                  <>
                    <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Light</span>
                  </>
                ),
              },
              {
                value: 'dark',
                label: (
                  <>
                    <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Dark</span>
                  </>
                ),
              },
            ]}
          />

          <ThemeScrollWheel
            theme={theme}
            colorMode={colorMode}
            onSelectTheme={onSelectTheme}
          />
        </div>
      </div>
    </div>
  );
}
