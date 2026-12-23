import {useEffect} from 'react';
import {AlertTriangle, ArrowLeftRight, CheckCircle2, Star, X} from 'lucide-react';
import {verifyF2LStatusCached} from '../../domain/algorithmArchive';
import {classifyAlgStyle, countRotations} from '../../domain/coach';
import {countMoves, tokenizeMoves} from '../../domain/cube';
import type {AlgUserMeta} from '../../types';

export interface AlgorithmCompareItem {
  alg: string;
  label: string;
  isCustom?: boolean;
  meta?: AlgUserMeta;
}

export interface AlgorithmCompareModalProps {
  open: boolean;
  setup: string;
  title: string;
  left: AlgorithmCompareItem | null;
  right: AlgorithmCompareItem | null;
  allOptions: AlgorithmCompareItem[];
  onChangeLeft: (alg: string) => void;
  onChangeRight: (alg: string) => void;
  onSwap: () => void;
  onPreview: (alg: string) => void;
  onSetPreferred: (alg: string) => void;
  onClose: () => void;
}

function summarize(alg: string, setup: string, isCustom: boolean) {
  const moves = tokenizeMoves(alg);
  const moveCount = countMoves(moves);
  const rotations = countRotations(alg);
  const style = classifyAlgStyle(alg, false);
  const status = isCustom ? 'full' : verifyF2LStatusCached(setup, alg);
  return {moveCount, rotations, style, status};
}

export function AlgorithmCompareModal({
  open,
  setup,
  title,
  left,
  right,
  allOptions,
  onChangeLeft,
  onChangeRight,
  onSwap,
  onPreview,
  onSetPreferred,
  onClose,
}: AlgorithmCompareModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !left || !right) return null;

  const leftData = summarize(left.alg, setup, Boolean(left.isCustom));
  const rightData = summarize(right.alg, setup, Boolean(right.isCustom));

  const betterTag = (a: number, b: number) => (a < b ? 't-accent font-bold' : 't-text');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Compare algorithms for ${title}`}
      onClick={onClose}
    >
      <div
        className="t-card-solid w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4"
        onClick={ev => ev.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base sm:text-lg font-bold t-text">Compare algorithms</h2>
            <p className="text-xs t-muted truncate">{title} · Setup: <code className="font-mono">{setup}</code></p>
          </div>
          <button
            type="button"
            aria-label="Close comparison"
            onClick={onClose}
            className="t-well-btn w-10 h-10 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2 items-center">
          <select
            aria-label="First algorithm to compare"
            value={left.alg}
            onChange={ev => onChangeLeft(ev.target.value)}
            className="t-input min-h-[42px] px-2.5 text-xs font-mono"
          >
            {allOptions.map((opt, idx) => (
              <option key={`l-${idx}-${opt.alg}`} value={opt.alg}>
                {opt.label}: {opt.alg}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Swap algorithms"
            onClick={onSwap}
            className="t-well-btn min-h-[42px] px-3 inline-flex items-center justify-center gap-1 text-xs font-medium cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="sm:hidden">Swap</span>
          </button>
          <select
            aria-label="Second algorithm to compare"
            value={right.alg}
            onChange={ev => onChangeRight(ev.target.value)}
            className="t-input min-h-[42px] px-2.5 text-xs font-mono"
          >
            {allOptions.map((opt, idx) => (
              <option key={`r-${idx}-${opt.alg}`} value={opt.alg}>
                {opt.label}: {opt.alg}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {item: left, data: leftData, other: rightData, side: 'A'},
            {item: right, data: rightData, other: leftData, side: 'B'},
          ].map(({item, data, other, side}) => (
            <div key={side} className="t-well p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[11px] font-semibold t-muted uppercase tracking-wider">
                    Option {side} · {item.label}
                  </div>
                  <code className="block text-sm font-mono font-semibold t-text break-words">
                    {item.alg}
                  </code>
                </div>
                {item.meta?.favorite && (
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0" aria-label="Favourited" />
                )}
              </div>

              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded p-2.5" style={{backgroundColor: 'var(--t-surface-solid)'}}>
                  <dt className="text-[11px] t-muted">Moves</dt>
                  <dd className={`font-mono text-base tabular-nums ${betterTag(data.moveCount, other.moveCount)}`}>
                    {data.moveCount}
                  </dd>
                </div>
                <div className="rounded p-2.5" style={{backgroundColor: 'var(--t-surface-solid)'}}>
                  <dt className="text-[11px] t-muted">Rotations (x/y/z)</dt>
                  <dd className={`font-mono text-base tabular-nums ${betterTag(data.rotations, other.rotations)}`}>
                    {data.rotations === 0 ? '0 (none)' : data.rotations}
                  </dd>
                </div>
              </dl>

              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-1.5">
                  {data.status === 'invalid' ? (
                    <AlertTriangle className="w-3.5 h-3.5 t-text-warn shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />
                  )}
                  <span className="t-muted">
                    {data.status === 'full'
                      ? 'Engine-verified solve'
                      : data.status === 'partial'
                        ? '1-pair solve (leaves 1 empty slot)'
                        : 'Not engine-verified from this setup'}
                  </span>
                </div>
                <div className="t-muted">
                  Style: <span className="t-text font-medium">{data.style || 'Standard execution'}</span>
                </div>
                <div className="t-muted">
                  Self-rated comfort:{' '}
                  <span className="t-text font-medium tabular-nums">
                    {item.meta?.comfort ? `${item.meta.comfort}/5` : 'Not rated'}
                  </span>
                </div>
                {item.meta?.fingerTrick && (
                  <div className="t-muted">
                    Finger trick: <span className="t-text">{item.meta.fingerTrick}</span>
                  </div>
                )}
                {item.meta?.note && (
                  <div className="t-muted">
                    Note: <span className="t-text">{item.meta.note}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onPreview(item.alg);
                    onClose();
                  }}
                  className="t-btn-secondary flex-1 min-h-[40px] px-3 text-xs font-semibold cursor-pointer"
                >
                  Preview 3D
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetPreferred(item.alg);
                    onClose();
                  }}
                  className="t-btn-primary flex-1 min-h-[40px] px-3 text-xs font-semibold cursor-pointer"
                >
                  Use preferred
                </button>
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] t-muted leading-relaxed">
          Move counts treat double turns like U2 as 2 moves, slice moves like M as 1 (M2 as 2), and ignore cube rotations (x, y, z). Comfort ratings and notes are self-recorded.
        </p>
      </div>
    </div>
  );
}
