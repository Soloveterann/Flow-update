import {useEffect, useState, type CSSProperties} from 'react';
import {Hand, Minus, Play, Plus, Square} from 'lucide-react';
import {
  bpmToIntervalMs,
  clampBpm,
  formatTpsLabel,
  MAX_BPM,
  METRONOME_SOUNDS,
  MIN_BPM,
  SLIDER_MAX_BPM,
} from '../../domain/metronome';
import type {UseMetronomeResult} from '../../hooks/useMetronome';

export interface PracticeMetronomePanelProps {
  metronome: UseMetronomeResult;
}

export function PracticeMetronomePanel({metronome}: PracticeMetronomePanelProps) {
  const {
    prefs,
    isRunning,
    beatCount,
    tapCount,
    setBpm,
    nudgeBpm,
    setSound,
    tapTempo,
    toggle,
  } = metronome;

  const [draftBpm, setDraftBpm] = useState(() => String(prefs.bpm));
  const [editingBpm, setEditingBpm] = useState(false);

  useEffect(() => {
    if (!editingBpm) {
      setDraftBpm(String(prefs.bpm));
    }
  }, [prefs.bpm, editingBpm]);

  const commitDraftBpm = () => {
    setEditingBpm(false);
    const trimmed = draftBpm.trim();
    if (!trimmed) {
      setDraftBpm(String(prefs.bpm));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraftBpm(String(prefs.bpm));
      return;
    }
    const clamped = clampBpm(parsed, prefs.bpm);
    setBpm(clamped);
    setDraftBpm(String(clamped));
  };

  const pulseDurationMs = Math.max(85, Math.min(260, Math.round(bpmToIntervalMs(prefs.bpm) * 0.85)));
  const pulseStyle = {'--pr-beat-duration': `${pulseDurationMs}ms`} as CSSProperties;
  const isSilent = prefs.sound === 'silent';

  return (
    <div className="space-y-3" aria-label="Lookahead metronome controls">
      {/* Compact beat pulse + editable BPM readout + primary Start/Stop */}
      <div className="t-well px-3.5 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="pr-beat-shell shrink-0"
            style={pulseStyle}
            aria-hidden="true"
          >
            <div
              key={beatCount > 0 ? beatCount : 'idle'}
              className={`pr-beat-ring ${beatCount > 0 ? 'is-pulsing' : ''} ${isRunning ? 'is-running' : ''}`}
            />
            <div className={`pr-beat-core ${isRunning ? 'is-running' : ''}`} />
          </div>

          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5 leading-none">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                value={draftBpm}
                aria-label="BPM"
                onFocus={ev => {
                  setEditingBpm(true);
                  ev.currentTarget.select();
                }}
                onChange={ev => {
                  const digitsOnly = ev.target.value.replace(/\D/g, '');
                  setDraftBpm(digitsOnly);
                  const num = Number(digitsOnly);
                  if (digitsOnly.length > 0 && Number.isFinite(num) && num >= MIN_BPM && num <= MAX_BPM) {
                    setBpm(num);
                  }
                }}
                onBlur={commitDraftBpm}
                onKeyDown={ev => {
                  if (ev.key === 'Enter') {
                    ev.currentTarget.blur();
                  } else if (ev.key === 'Escape') {
                    setDraftBpm(String(prefs.bpm));
                    setEditingBpm(false);
                    ev.currentTarget.blur();
                  }
                }}
                className="font-mono text-3xl sm:text-4xl font-bold tabular-nums t-text bg-transparent w-[3.4ch] min-w-0 p-0 border-0 border-b border-transparent focus:border-[var(--t-accent)] focus:outline-none text-left leading-none"
              />
              <span className="text-xs font-semibold t-muted">BPM</span>
            </div>
            <div className="mt-1 text-xs font-medium t-muted tabular-nums">
              {formatTpsLabel(prefs.bpm)}
              <span aria-hidden="true"> · </span>
              <span>{isRunning ? 'Running' : 'Ready'}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={toggle}
          aria-pressed={isRunning}
          aria-label={isRunning ? 'Stop metronome' : 'Start metronome'}
          className={`min-h-[44px] px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap ${
            isRunning ? 't-btn-secondary' : 't-btn-primary'
          }`}
        >
          {isRunning ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
              <span>Start</span>
            </>
          )}
        </button>
      </div>

      {/* Fine BPM slider (30–600) + -5 / +5 steppers (up to 999) */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => nudgeBpm(-5)}
          disabled={prefs.bpm <= MIN_BPM}
          aria-label="Decrease BPM by 5"
          className="t-btn-secondary min-w-[44px] min-h-[44px] px-2 text-xs font-mono font-semibold inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
        >
          <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only">-5</span>
        </button>

        <input
          type="range"
          min={MIN_BPM}
          max={SLIDER_MAX_BPM}
          step={1}
          value={Math.min(prefs.bpm, SLIDER_MAX_BPM)}
          onChange={ev => setBpm(Number(ev.target.value))}
          aria-label="Tempo in beats per minute"
          className="pr-bpm-slider flex-1 min-w-0 cursor-pointer"
        />

        <button
          type="button"
          onClick={() => nudgeBpm(5)}
          disabled={prefs.bpm >= MAX_BPM}
          aria-label="Increase BPM by 5"
          className="t-btn-secondary min-w-[44px] min-h-[44px] px-2 text-xs font-mono font-semibold inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only">+5</span>
        </button>
      </div>

      {/* Tap Tempo + Tick sound voices */}
      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2 items-stretch">
        <button
          type="button"
          onClick={tapTempo}
          aria-label="Tap tempo"
          className="t-btn-secondary min-h-[44px] px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Hand className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{tapCount === 1 ? 'Tap again…' : 'Tap Tempo'}</span>
        </button>

        <div
          role="radiogroup"
          aria-label="Metronome tick sound"
          className="t-well p-1 grid grid-cols-4 gap-1"
        >
          {METRONOME_SOUNDS.map(opt => {
            const active = prefs.sound === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSound(opt.id)}
                className={`min-h-[36px] px-1.5 text-[11px] font-semibold rounded-[calc(var(--t-radius-btn)-2px)] inline-flex items-center justify-center cursor-pointer whitespace-nowrap transition-colors ${
                  active ? 't-btn-primary' : 't-muted'
                }`}
              >
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
        <span className="t-muted">
          {isSilent ? 'Visual pulse only' : 'One move per beat'}
          <span className="hidden sm:inline">
            {' · '}
            <kbd className="font-mono font-semibold">M</kbd> play · <kbd className="font-mono font-semibold">T</kbd> tap
          </span>
        </span>
      </div>
    </div>
  );
}
