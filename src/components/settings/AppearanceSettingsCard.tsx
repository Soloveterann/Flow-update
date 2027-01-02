import {useState} from 'react';
import {Eye, EyeOff, RotateCcw} from 'lucide-react';
import {
  DEFAULT_INTERNALS_COLOR,
  DEFAULT_MAGNET_COLOR,
  isCustomCubeAppearance,
  normalizeHexColor,
} from '../../domain/cubeAppearance';
import type {CubeStyle} from '../../types';
import {SlidingSegmentedBar} from '../SlidingSegmentedBar';
import {InlineColorPicker} from './InlineColorPicker';
import {SettingsCubePreview} from './SettingsCubePreview';

export interface AppearanceSettingsCardProps {
  cubeStyle: CubeStyle;
  internalsColor: string;
  magnetColor: string;
  onChangeCubeStyle: (style: CubeStyle) => void;
  onChangeInternalsColor: (hex: string) => void;
  onChangeMagnetColor: (hex: string) => void;
  onResetCubeAppearance: () => void;
}

type HardwareColorTab = 'internals' | 'magnets';

/**
 * Compact unified Cube customization box in Settings.
 * Houses a clean live 3D cube preview, a single row with Realistic/Flat +
 * Peek magnets + Reset view, and a tabbed Internals/Magnets color picker.
 */
export function AppearanceSettingsCard({
  cubeStyle,
  internalsColor,
  magnetColor,
  onChangeCubeStyle,
  onChangeInternalsColor,
  onChangeMagnetColor,
  onResetCubeAppearance,
}: AppearanceSettingsCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<HardwareColorTab>('internals');
  const safeInternals = normalizeHexColor(internalsColor, DEFAULT_INTERNALS_COLOR);
  const safeMagnet = normalizeHexColor(magnetColor, DEFAULT_MAGNET_COLOR);
  const hasCustomHardware = isCustomCubeAppearance(safeInternals, safeMagnet);

  return (
    <details
      className="t-card sf-appear"
      onToggle={ev => setIsOpen(ev.currentTarget.open)}
    >
      <summary className="sf-appear-summary">
        <div className="space-y-1 min-w-0">
          <div className="text-sm font-semibold t-text">Cube Appearance</div>
          <div className="flex flex-wrap items-center gap-2 text-xs t-muted">
            <span>{cubeStyle === 'realistic' ? 'Realistic cube' : 'Flat cube'}</span>
            <span aria-hidden="true">·</span>
            <span>Hardware colors</span>
            <span className="inline-flex items-center -space-x-1 shrink-0" aria-hidden="true">
              <span
                className="w-3 h-3 rounded-full border border-black/25"
                style={{backgroundColor: safeInternals}}
              />
              <span
                className="w-3 h-3 rounded-full border border-black/25"
                style={{backgroundColor: safeMagnet}}
              />
            </span>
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

      <div className="sf-appear-body">
        {isOpen && (
          <SettingsCubePreview
            cubeStyle={cubeStyle}
            internalsColor={safeInternals}
            magnetColor={safeMagnet}
          >
            {({peeking, onTogglePeek, onResetView}) => (
              <>
                <div className="flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 min-w-0">
                  <SlidingSegmentedBar<CubeStyle>
                    role="radiogroup"
                    ariaLabel="Cube finish"
                    size="sm"
                    accentThumb
                    value={cubeStyle}
                    onChange={onChangeCubeStyle}
                    options={[
                      {value: 'realistic', label: 'Realistic'},
                      {value: 'flat', label: 'Flat'},
                    ]}
                  />

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-pressed={peeking}
                      aria-label={peeking ? 'Close layer' : 'Peek magnets'}
                      title={peeking ? 'Close layer' : 'Peek magnets'}
                      onClick={onTogglePeek}
                      className={`min-h-[34px] px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                        peeking ? 't-btn-primary' : 't-btn-secondary'
                      }`}
                      style={{borderRadius: '9999px'}}
                    >
                      {peeking ? (
                        <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {peeking ? 'Close' : (
                          <>
                            <span>Peek</span>
                            <span className="hidden sm:inline"> magnets</span>
                          </>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onResetView}
                      aria-label="Reset preview angle"
                      title="Reset preview angle"
                      className="t-well-btn min-w-[34px] min-h-[34px] px-2 sm:px-2.5 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      style={{borderRadius: '9999px'}}
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">Reset</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div
                      role="tablist"
                      aria-label="Hardware color target"
                      className="grid grid-cols-2 gap-1 p-1 t-well flex-1 min-w-0"
                      style={{borderRadius: 'var(--t-radius-btn)'}}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'internals'}
                        onClick={() => setActiveTab('internals')}
                        className={`min-h-[32px] px-2.5 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                          activeTab === 'internals' ? 't-btn-accent-soft' : 't-muted hover:t-text'
                        }`}
                        style={{borderRadius: 'calc(var(--t-radius-btn) - 2px)'}}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/25 shrink-0"
                          style={{backgroundColor: safeInternals}}
                          aria-hidden="true"
                        />
                        <span>Internals</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'magnets'}
                        onClick={() => setActiveTab('magnets')}
                        className={`min-h-[32px] px-2.5 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                          activeTab === 'magnets' ? 't-btn-accent-soft' : 't-muted hover:t-text'
                        }`}
                        style={{borderRadius: 'calc(var(--t-radius-btn) - 2px)'}}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/25 shrink-0"
                          style={{backgroundColor: safeMagnet}}
                          aria-hidden="true"
                        />
                        <span>Magnets</span>
                      </button>
                    </div>

                    {hasCustomHardware && (
                      <button
                        type="button"
                        onClick={onResetCubeAppearance}
                        title="Reset hardware colors to defaults"
                        aria-label="Reset hardware colors"
                        className="t-btn-secondary inline-flex items-center justify-center gap-1 px-2.5 min-h-[38px] text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span className="hidden sm:inline">Defaults</span>
                      </button>
                    )}
                  </div>

                  {activeTab === 'internals' ? (
                    <InlineColorPicker
                      id="cubeInternalsColorPicker"
                      title="Internals Plastic"
                      value={safeInternals}
                      defaultColor={DEFAULT_INTERNALS_COLOR}
                      compact
                      onChange={onChangeInternalsColor}
                    />
                  ) : (
                    <InlineColorPicker
                      id="cubeMagnetColorPicker"
                      title="Magnet Capsules"
                      value={safeMagnet}
                      defaultColor={DEFAULT_MAGNET_COLOR}
                      compact
                      onChange={onChangeMagnetColor}
                    />
                  )}
                </div>
              </>
            )}
          </SettingsCubePreview>
        )}
      </div>
    </details>
  );
}
