import {useMemo} from 'react';
import {applyMoves, createSolvedCube, tokenizeMoves} from '../../domain/cube';
import type {FaceId} from '../../types';

/** Official WCA orientation: White top (U), Green front (F), Red right (R), Orange left (L), Blue back (B), Yellow bottom (D). */
export const WCA_FACE_COLORS: Record<FaceId, string> = {
  U: '#FFFFFF',
  F: '#44DA24',
  R: '#DE2224',
  B: '#1878E8',
  L: '#F46F10',
  D: '#F4E416',
};

const NET_FACES: ReadonlyArray<{face: FaceId; col: number; row: number}> = [
  {face: 'U', col: 1, row: 0},
  {face: 'L', col: 0, row: 1},
  {face: 'F', col: 1, row: 1},
  {face: 'R', col: 2, row: 1},
  {face: 'B', col: 3, row: 1},
  {face: 'D', col: 1, row: 2},
];

export interface WcaCubeNetProps {
  scramble: string;
  className?: string;
}

/**
 * Unfolded 2D 3x3 cube net rendered strictly in official WCA orientation
 * (White top, Green front) using the shared cube simulation engine.
 */
export function WcaCubeNet({scramble, className = ''}: WcaCubeNetProps) {
  const cube = useMemo(() => {
    const solved = createSolvedCube();
    const tokens = tokenizeMoves(scramble);
    return tokens.length > 0 ? applyMoves(solved, tokens) : solved;
  }, [scramble]);

  const faceSize = 30;
  const stickerSize = 8.4;
  const stickerGap = 1.6;
  const facePad = 0.8;
  const faceGap = 3.2;
  const vbWidth = faceSize * 4 + faceGap * 3 + 4;
  const vbHeight = faceSize * 3 + faceGap * 2 + 4;

  return (
    <div
      className={`t-stage w-full h-full flex items-center justify-center p-1.5 overflow-hidden select-none ${className}`}
      role="img"
      aria-label="2D unfolded cube net with White top and Green front showing the current scramble"
    >
      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="w-full h-full"
        shapeRendering="geometricPrecision"
      >
        {NET_FACES.map(({face, col, row}) => {
          const fx = 2 + col * (faceSize + faceGap);
          const fy = 2 + row * (faceSize + faceGap);
          return (
            <g key={face}>
              <rect
                x={fx - 0.8}
                y={fy - 0.8}
                width={faceSize + 1.6}
                height={faceSize + 1.6}
                rx={2.5}
                fill="#0b0d12"
                fillOpacity={0.92}
              />
              {Array.from({length: 9}, (_, idx) => {
                const sRow = Math.floor(idx / 3);
                const sCol = idx % 3;
                const sx = fx + facePad + sCol * (stickerSize + stickerGap);
                const sy = fy + facePad + sRow * (stickerSize + stickerGap);
                const sticker = cube[`${face}:${idx}`];
                const fill = WCA_FACE_COLORS[sticker?.homeFace ?? face];
                return (
                  <rect
                    key={idx}
                    x={sx}
                    y={sy}
                    width={stickerSize}
                    height={stickerSize}
                    rx={1.4}
                    fill={fill}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
