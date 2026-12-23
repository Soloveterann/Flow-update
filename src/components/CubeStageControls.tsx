import {Check, ChevronDown, CircleDashed, Clock, Keyboard, SlidersHorizontal, X} from 'lucide-react';
import {CROSS_COLORS} from '../domain/cube';
import type {CameraPreset} from '../hooks/useCubeStage';
import type {CrossColor, LearnStatus, MaskingMode} from '../types';

export const VIEW_PRESETS: Array<{id: Exclude<CameraPreset, 'reset'>; label: string}> = [
  {id: 'front', label: 'Front'},
  {id: 'right', label: 'Right'},
  {id: 'left', label: 'Left'},
  {id: 'back', label: 'Back'},
  {id: 'top', label: 'Top'},
];

export const MASKING_OPTIONS: Array<{id: MaskingMode; label: string}> = [
  {id: 'f2l-focus', label: 'F2L Focus'},
  {id: 'dim-ll', label: 'Dim U'},
  {id: 'full', label: 'Full'},
];

export interface CubeStageControlsProps {
  hideToolbarOnMobile: boolean;
  toolsOpen: boolean;
  onToggleTools: () => void;
  keysOpen: boolean;
  onToggleKeys: () => void;
  onCloseKeys: () => void;
  showMaskControls: boolean;
  maskingMode: MaskingMode;
  onChangeMasking?: (mode: MaskingMode) => void;
  crossColor: CrossColor;
  onChangeCrossColor?: (color: CrossColor) => void;
  enableKeyboardMoves: boolean;
  wideMoves: boolean;
  onToggleWideMoves: () => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  learnStatus?: LearnStatus;
  onChangeStatus?: (status: LearnStatus) => void;
}

export function CubeStageControls({
  hideToolbarOnMobile,
  toolsOpen,
  onToggleTools,
  keysOpen,
  onToggleKeys,
  onCloseKeys,
  showMaskControls,
  maskingMode,
  onChangeMasking,
  crossColor,
  onChangeCrossColor,
  enableKeyboardMoves,
  wideMoves,
  onToggleWideMoves,
  onSelectCameraPreset,
  learnStatus,
  onChangeStatus,
}: CubeStageControlsProps) {
  const showInlineStatus = Boolean(learnStatus && onChangeStatus);

  return (
    <>
      <div className={`${hideToolbarOnMobile ? 'hidden lg:flex' : 'flex'} items-center ${showInlineStatus ? 'justify-between gap-1 sm:gap-2' : 'justify-between gap-2'}`}>
        <button
          type="button"
          onClick={() => onSelectCameraPreset('reset')}
          title="Reset to front isometric view"
          className="t-well-btn inline-flex items-center justify-center px-2 sm:px-3 min-h-[34px] sm:min-h-[36px] text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Reset</span>
        </button>

        <div className="flex items-center justify-end gap-1 sm:gap-2 min-w-0">
          {showInlineStatus && learnStatus && onChangeStatus && (
            <div role="radiogroup" aria-label="Learning status" className="cd-status-strip">
              {(['Not Learned', 'Learning', 'Learned'] as const).map(option => {
                const on = learnStatus === option;
                const statusClass =
                  option === 'Learned'
                    ? 'is-learned'
                    : option === 'Learning'
                      ? 'is-learning'
                      : 'is-not-learned';
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onChangeStatus(option)}
                    className={`cd-status-strip-btn ${on ? `is-on ${statusClass}` : ''}`}
                  >
                    {option === 'Learned' ? (
                      <Check className="hidden sm:block w-3 h-3 shrink-0" aria-hidden="true" />
                    ) : option === 'Learning' ? (
                      <Clock className="hidden sm:block w-3 h-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <CircleDashed className="hidden sm:block w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>{option}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            aria-expanded={toolsOpen}
            onClick={onToggleTools}
            className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 min-h-[34px] sm:min-h-[36px] text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              toolsOpen ? 't-btn-accent-soft font-semibold' : 't-well-btn'
            }`}
            style={{borderRadius: 'var(--t-radius-btn)'}}
          >
            <SlidersHorizontal className="hidden sm:block w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Tools</span>
            {showMaskControls && (
              <span className="hidden sm:inline text-[11px] opacity-80">
                · {MASKING_OPTIONS.find(m => m.id === maskingMode)?.label || 'Dim U'}
              </span>
            )}
            {showMaskControls && onChangeCrossColor && (
              <span
                className="hidden sm:block w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                style={{backgroundColor: CROSS_COLORS[crossColor].swatch}}
                aria-hidden="true"
              />
            )}
            <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${toolsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {toolsOpen && (
        <div className={`${hideToolbarOnMobile ? 'hidden lg:block' : ''} t-well p-3 space-y-3 text-xs`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <span className="t-muted text-[11px] mr-1">View</span>
              {VIEW_PRESETS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectCameraPreset(p.id)}
                  className="t-btn-secondary px-3 min-h-[44px] text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
            {showMaskControls && onChangeMasking && (
              <div
                className="flex items-center gap-1 p-1"
                style={{backgroundColor: 'var(--t-surface-solid)', borderRadius: 'var(--t-radius-btn)'}}
              >
                {MASKING_OPTIONS.map(m => {
                  const selected = maskingMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onChangeMasking(m.id)}
                      className={`px-2.5 min-h-[44px] text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selected ? 't-btn-accent-soft font-semibold' : 't-well-btn bg-transparent'
                      }`}
                      style={{borderRadius: 'var(--t-radius-btn)'}}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {showMaskControls && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t t-divider">
              {onChangeCrossColor ? (
                <div className="flex items-center gap-1.5">
                  <span className="t-muted text-[11px] mr-0.5">Cross</span>
                  <div className="flex items-center gap-0.5">
                    {(Object.keys(CROSS_COLORS) as CrossColor[]).map(cId => {
                      const info = CROSS_COLORS[cId];
                      const active = crossColor === cId;
                      return (
                        <button
                          key={cId}
                          type="button"
                          onClick={() => onChangeCrossColor(cId)}
                          title={`${info.label} cross`}
                          aria-label={`Set cross color to ${info.label}`}
                          aria-pressed={active}
                          className="cs-swatch-hit"
                        >
                          <span
                            className={`w-5 h-5 rounded-md border transition-transform ${
                              active ? 'scale-110' : 'opacity-80'
                            }`}
                            style={{
                              backgroundColor: info.swatch,
                              borderColor: active ? 'var(--t-text)' : 'var(--t-border)',
                              boxShadow: active ? '0 0 0 2px var(--t-accent)' : undefined,
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <span />
              )}

              {enableKeyboardMoves && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={wideMoves}
                    onClick={onToggleWideMoves}
                    title="Toggle wide turns (W key)"
                    className={`px-3 min-h-[44px] text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      wideMoves ? 't-btn-accent-solid font-semibold' : 't-btn-secondary'
                    }`}
                  >
                    Wide {wideMoves ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    aria-expanded={keysOpen}
                    onClick={onToggleKeys}
                    className={`inline-flex items-center gap-1 px-3 min-h-[44px] text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      keysOpen ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
                    }`}
                  >
                    <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                    Keys
                  </button>
                </div>
              )}
            </div>
          )}

          {keysOpen && (
            <div className="pt-2.5 border-t t-divider space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold t-text">Keyboard cube & playback shortcuts</span>
                <button
                  type="button"
                  onClick={onCloseKeys}
                  aria-label="Close keyboard shortcuts"
                  className="t-btn-secondary min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] t-muted">
                <div>
                  <span className="font-mono t-text">U R F D L B</span> — Clockwise turns
                </div>
                <div>
                  <span className="font-mono t-text">Shift + Key</span> — Prime (&apos;) turns
                </div>
                <div>
                  <span className="font-mono t-text">M E S / X Y Z</span> — Slices & cube rotations
                </div>
                <div>
                  <span className="font-mono t-text">W</span> — Toggle wide moves (r u f…)
                </div>
                <div>
                  <span className="font-mono t-text">Backspace / 0</span> — Undo move / Reset stage
                </div>
                <div>
                  <span className="font-mono t-text">← / →</span> — Step algorithm sequence
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
