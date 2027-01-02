import {Moon, Sun} from 'lucide-react';
import type {ColorMode, ThemeId} from '../types';
import {SlidingSegmentedBar} from './SlidingSegmentedBar';
import {ThemeScrollWheel} from './ThemeScrollWheel';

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
      role="dialog"
      aria-label="Choose visual theme and color mode"
      className="t-card-solid theme-menu-desktop absolute right-0 mt-2 p-3 z-50 space-y-3 shadow-xl"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold t-text px-0.5">Appearance</span>
        <button
          type="button"
          onClick={onClose}
          className="t-btn-primary px-3 min-h-[28px] text-[11px] font-semibold cursor-pointer"
          style={{borderRadius: '9999px'}}
        >
          Done
        </button>
      </div>

      <SlidingSegmentedBar<ColorMode>
        ariaLabel="Color mode"
        role="radiogroup"
        fullWidth
        accentThumb
        size="sm"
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

      <div className="pt-2 border-t t-divider">
        <ThemeScrollWheel
          theme={theme}
          colorMode={colorMode}
          onSelectTheme={onSelectTheme}
        />
      </div>
    </div>
  );
}
