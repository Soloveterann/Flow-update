import type {ReactNode} from 'react';
import {Check, ChevronDown, CircleDashed, Clock, Keyboard, SlidersHorizontal, Target, X} from 'lucide-react';
import {CROSS_COLORS} from '../domain/cube';
import {deriveLearnStatusFromCount, SLOT_SHORT_LABELS} from '../domain/learnProgress';
import type {CameraPreset} from '../hooks/useCubeStage';
import type {CrossColor, LearnStatus, MaskingMode, SlotName} from '../types';
import {SlidingSegmentedBar} from './SlidingSegmentedBar';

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
  playback?: ReactNode;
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
  activeSlot?: SlotName;
  activeSlotLearned?: boolean;
  learnedSlotsCount?: number;
  onToggleSlotLearned?: () => void;
  onDrill?: () => void;
}

export function CubeStageControls({
  playback,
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
  activeSlot,
  activeSlotLearned = false,
  learnedSlotsCount = 0,
  onToggleSlotLearned,
  onDrill,
}: CubeStageControlsProps) {
  const showSlotControls = Boolean(onToggleSlotLearned && activeSlot);
  const showInlineStatus = !showSlotControls && Boolean(learnStatus && onChangeStatus);
  const derivedStatus: LearnStatus = showSlotControls
    ? deriveLearnStatusFromCount(learnedSlotsCount)
    : learnStatus || 'Not Learned';
  const slotShort = activeSlot ? SLOT_SHORT_LABELS[activeSlot] : 'FR';
  const statusThumbClass =
    derivedStatus === 'Learned'
      ? 'is-status-learned'
      : derivedStatus === 'Learning'
        ? 'is-status-learning'
        : 'is-status-not-learned';

  const statusToneStyle =
    derivedStatus === 'Learned'
      ? {
          color: 'var(--st-learned)',
          background: 'var(--st-learned-soft, color-mix(in srgb, var(--st-learned) 14%, transparent))',
          borderColor: 'color-mix(in srgb, var(--st-learned) 36%, transparent)',
        }
      : derivedStatus === 'Learning'
        ? {
            color: 'var(--st-learning)',
            background: 'var(--st-learning-soft, color-mix(in srgb, var(--st-learning) 14%, transparent))',
            borderColor: 'color-mix(in srgb, var(--st-learning) 36%, transparent)',
          }
        : {
            color: 'var(--t-text-muted)',
            background: 'var(--t-well)',
            borderColor: 'var(--t-border-subtle)',
          };

  return (
    <>
      <div className={`${hideToolbarOnMobile ? 'hidden lg:flex' : 'flex'} flex-col gap-2`}>
        {showSlotControls && activeSlot && onToggleSlotLearned ? (
          <>
            <div className="flex items-center justify-center flex-wrap gap-1.5 sm:gap-2 w-full min-w-0">
              <div
                className="cs-status-pill is-slot-row inline-flex items-center gap-1 p-0.5 border rounded-[var(--t-radius-btn)] shrink-0"
                style={{
                  background: 'var(--t-well)',
                  borderColor: 'var(--t-border-subtle)',
                }}
              >
                <button
                  type="button"
                  aria-pressed={activeSlotLearned}
                  aria-label={
                    activeSlotLearned
                      ? `${activeSlot} slot learned, click to unmark`
                      : `Mark ${activeSlot} slot learned`
                  }
                  title={
                    activeSlotLearned
                      ? `${activeSlot} learned — click to unmark`
                      : `Mark ${activeSlot} slot learned`
                  }
                  onClick={onToggleSlotLearned}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[32px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer rounded-[calc(var(--t-radius-btn)-2px)] border"
                  style={
                    activeSlotLearned
                      ? {
                          background: 'var(--st-learned)',
                          color: 'var(--st-learned-contrast, #ffffff)',
                          borderColor: 'transparent',
                          boxShadow: '0 2px 6px -2px var(--st-learned-glow, rgba(16,185,129,0.3))',
                        }
                      : {
                          background: 'var(--t-surface-solid)',
                          color: 'var(--t-text)',
                          borderColor: 'var(--t-border-subtle)',
                        }
                  }
                >
                  {activeSlotLearned ? (
                    <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.6]" aria-hidden="true" />
                  ) : (
                    <CircleDashed className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
                  )}
                  <span>{activeSlotLearned ? `${slotShort} Learned` : `Mark ${slotShort}`}</span>
                </button>

                <span
                  role="status"
                  aria-live="polite"
                  data-derived-status={derivedStatus}
                  className="inline-flex items-center gap-1 px-2 sm:px-2.5 min-h-[32px] text-[11px] font-semibold whitespace-nowrap tabular-nums rounded-[calc(var(--t-radius-btn)-2px)] border"
                  style={statusToneStyle}
                  title={`${derivedStatus} (${learnedSlotsCount} of 4 slots learned)`}
                >
                  {derivedStatus === 'Learned' ? (
                    <Check className="w-3 h-3 shrink-0 stroke-[2.6]" aria-hidden="true" />
                  ) : (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        background:
                          derivedStatus === 'Learning'
                            ? 'var(--st-learning)'
                            : 'var(--st-not-learned)',
                      }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="hidden sm:inline">{derivedStatus} ·</span>
                  <span>{learnedSlotsCount}/4</span>
                </span>
              </div>

              {onDrill && (
                <button
                  type="button"
                  onClick={onDrill}
                  title={`Drill this case (${activeSlot})`}
                  aria-label={`Drill this case in ${activeSlot} slot`}
                  className="t-btn-accent-soft inline-flex items-center justify-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border"
                  style={{
                    borderRadius: 'var(--t-radius-btn)',
                    borderColor: 'color-mix(in srgb, var(--t-accent) 42%, transparent)',
                  }}
                >
                  <Target className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Drill</span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 w-full min-w-0">
              <button
                type="button"
                onClick={() => onSelectCameraPreset('reset')}
                title="Reset to front isometric view"
                className="t-well-btn inline-flex items-center justify-center px-3 min-h-[34px] sm:min-h-[36px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Reset</span>
              </button>

              <button
                type="button"
                aria-expanded={toolsOpen}
                onClick={onToggleTools}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[34px] sm:min-h-[36px] text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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
                    className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                    style={{backgroundColor: CROSS_COLORS[crossColor].swatch}}
                    aria-hidden="true"
                  />
                )}
                <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${toolsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
        <div className={playback ? 'cs-playback-row' : 'flex items-center justify-between gap-1 sm:gap-2 w-full min-w-0'}>
          <button
            type="button"
            onClick={() => onSelectCameraPreset('reset')}
            title="Reset to front isometric view"
            className="t-well-btn inline-flex items-center justify-center px-2 sm:px-3 min-h-[34px] sm:min-h-[36px] text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Reset</span>
          </button>

          {playback ?? (showInlineStatus && learnStatus && onChangeStatus && (
            <div className="flex-1 min-w-0 flex items-center justify-center">
              <SlidingSegmentedBar<LearnStatus>
                role="radiogroup"
                ariaLabel="Learning status"
                equalWidth={false}
                size="sm"
                className="cs-status-pill"
                thumbClassName={statusThumbClass}
                value={learnStatus}
                onChange={onChangeStatus}
                options={[
                  {
                    value: 'Not Learned',
                    label: (
                      <>
                        <CircleDashed className="hidden xl:block w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Not Learned</span>
                      </>
                    ),
                  },
                  {
                    value: 'Learning',
                    label: (
                      <>
                        <Clock className="hidden xl:block w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Learning</span>
                      </>
                    ),
                  },
                  {
                    value: 'Learned',
                    label: (
                      <>
                        <Check className="hidden xl:block w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Learned</span>
                      </>
                    ),
                  },
                ]}
              />
            </div>
          ))}

          <button
            type="button"
            aria-expanded={toolsOpen}
            onClick={onToggleTools}
            className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 min-h-[34px] sm:min-h-[36px] text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              toolsOpen ? 't-btn-accent-soft font-semibold' : 't-well-btn'
            }`}
            style={{borderRadius: 'var(--t-radius-btn)'}}
          >
            {!playback && <SlidersHorizontal className="hidden sm:block w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            <span>Tools</span>
            {!playback && showMaskControls && (
              <span className="hidden xl:inline text-[11px] opacity-80">
                · {MASKING_OPTIONS.find(m => m.id === maskingMode)?.label || 'Dim U'}
              </span>
            )}
            {!playback && showMaskControls && onChangeCrossColor && (
              <span
                className="hidden sm:block w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                style={{backgroundColor: CROSS_COLORS[crossColor].swatch}}
                aria-hidden="true"
              />
            )}
            <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${toolsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </div>
        )}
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
              <SlidingSegmentedBar<MaskingMode>
                role="radiogroup"
                ariaLabel="Cube masking mode"
                size="sm"
                accentThumb
                value={maskingMode}
                onChange={onChangeMasking}
                options={MASKING_OPTIONS.map(m => ({value: m.id, label: m.label}))}
              />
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
