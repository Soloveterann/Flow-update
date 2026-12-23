import {AlertTriangle, RefreshCw} from 'lucide-react';
import {useMemo} from 'react';
import {
  applyMoves,
  createSolvedCube,
  gridToStickerKey,
  resolveStickerVisual,
  tokenizeMoves,
} from '../domain/cube';
import type {CrossColor, CubeSequence, MaskingMode, SlotName} from '../types';

export interface CubeStageErrorFallbackProps {
  glError: string | null;
  isReady: boolean;
  sequence: CubeSequence;
  activeSlot: SlotName;
  crossColor: CrossColor;
  maskingMode: MaskingMode;
  focusSlots?: SlotName[];
  onRetry: () => void;
}

const MINI_NORMALS: Record<'U' | 'F' | 'R', [number, number, number]> = {
  U: [0, 1, 0],
  F: [0, 0, 1],
  R: [1, 0, 0],
};

function faceColorGrid(
  face: 'U' | 'F' | 'R',
  sequence: CubeSequence,
  activeSlot: SlotName,
  crossColor: CrossColor,
  maskingMode: MaskingMode,
  focusSlots?: SlotName[],
): string[] {
  const cube = applyMoves(createSolvedCube(), tokenizeMoves(sequence.base));
  const normal = MINI_NORMALS[face];
  const colors: string[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const pos: [number, number, number] =
        face === 'U'
          ? [c - 1, 1, r - 1]
          : face === 'F'
            ? [c - 1, 1 - r, 1]
            : [1, 1 - r, 1 - c];
      const identity = cube[gridToStickerKey(pos, normal)];
      const vis = identity ? resolveStickerVisual(identity, activeSlot, crossColor, maskingMode, focusSlots) : null;
      colors.push(vis?.color || '#334155');
    }
  }
  return colors;
}

export function CubeStageErrorFallback({
  glError,
  isReady,
  sequence,
  activeSlot,
  crossColor,
  maskingMode,
  focusSlots,
  onRetry,
}: CubeStageErrorFallbackProps) {
  const focusKey = focusSlots ? focusSlots.join('|') : '';
  const preview = useMemo(() => {
    if (!glError) return null;
    return {
      u: faceColorGrid('U', sequence, activeSlot, crossColor, maskingMode, focusSlots),
      f: faceColorGrid('F', sequence, activeSlot, crossColor, maskingMode, focusSlots),
      r: faceColorGrid('R', sequence, activeSlot, crossColor, maskingMode, focusSlots),
    };
  }, [glError, sequence.base, activeSlot, crossColor, maskingMode, focusKey]);

  if (!glError && !isReady) {
    return (
      <div
        className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none"
        role="status"
        aria-live="polite"
        style={{color: 'var(--t-stage-muted)'}}
      >
        <span className="cs-spinner" aria-hidden="true" />
        <span className="text-xs font-medium">Loading 3D cube…</span>
      </div>
    );
  }

  if (!glError) return null;

  return (
    <div
      className="t-well absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 p-4 text-center"
      role="alert"
    >
      {preview && (
        <div className="flex items-center gap-2" aria-label="2D cube sticker fallback preview">
          {([
            ['U', preview.u],
            ['F', preview.f],
            ['R', preview.r],
          ] as const).map(([label, cells]) => (
            <div key={label} className="flex flex-col items-center gap-1">
              <div className="grid grid-cols-3 gap-0.5 p-1 rounded border t-divider" style={{backgroundColor: 'var(--t-surface-solid)'}}>
                {cells.map((hex, i) => (
                  <span key={i} className="w-3 h-3 rounded-[2px]" style={{backgroundColor: hex}} />
                ))}
              </div>
              <span className="text-[10px] font-mono t-muted">{label}</span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1 max-w-xs">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-text-danger">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>3D stage unavailable</span>
        </div>
        <p className="text-xs t-muted leading-snug">{glError}</p>
      </div>

      <button
        type="button"
        onPointerDown={ev => ev.stopPropagation()}
        onClick={onRetry}
        className="t-btn-secondary inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        Retry 3D view
      </button>
    </div>
  );
}
