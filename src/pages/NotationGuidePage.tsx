import {useState} from 'react';
import {ArrowLeft, Play} from 'lucide-react';
import {NOTATION_GROUPS} from '../data/notation';
import {tokenizeMoves} from '../domain/cube';
import type {AppState, CrossColor, CubeSequence, MaskingMode} from '../types';
import {CubeStage} from '../components/CubeStage';

export interface NotationGuidePageProps {
  state: AppState;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
  onBackToHub?: () => void;
}

const ALL_NOTATION_MOVES = NOTATION_GROUPS.flatMap(grp => grp.moves);

export function NotationGuidePage({
  state,
  onChangeMasking,
  onChangeCrossColor,
  onBackToHub,
}: NotationGuidePageProps) {
  const [activeMove, setActiveMove] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [sequence, setSequence] = useState<CubeSequence>({id: 1, base: '', moves: [], autoPlay: false});

  const playMove = (mv: string) => {
    setActiveMove(mv);
    setSequence(prev => ({id: prev.id + 1, base: '', moves: tokenizeMoves(mv), autoPlay: true}));
  };

  const replay = () => {
    if (!activeMove) return;
    setSequence(prev => ({id: prev.id + 1, base: '', moves: tokenizeMoves(activeMove), autoPlay: true}));
  };

  const reset = () => {
    setActiveMove(null);
    setResetSignal(v => v + 1);
    setSequence(prev => ({id: prev.id + 1, base: '', moves: [], autoPlay: false}));
  };

  return (
    <div className="ng-screen flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3">
      <div className="ng-header shrink-0">
        <div className="flex items-start gap-2.5">
          {onBackToHub && (
            <button
              type="button"
              onClick={onBackToHub}
              className="chub-back-btn mt-0.5 shrink-0"
              aria-label="Back to Cases"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
              <span>Cases</span>
            </button>
          )}
          <div className="min-w-0">
            <h1 className="ll-h1 t-canvas-title">Notation Guide</h1>
            <p className="text-sm t-canvas-muted mt-0.5">
              Tap any move to watch it turn on the cube.
            </p>
          </div>
        </div>
      </div>

      <section className="t-card ng-stage-card shrink-0 w-full lg:w-[calc(50%-12px)] mx-auto flex flex-col gap-1.5 sm:gap-2 lg:gap-2.5">
        <CubeStage
          activeSlot="Front Right"
          crossColor={state.crossColor}
          maskingMode={state.maskingMode}
          sequence={sequence}
          heightClass="cd-stage-height"
          hideControlsBar
          showActiveSlotLabel={false}
          orbitHintPosition="top-left"
          resetCameraSignal={resetSignal}
          speed={1}
          onChangeMasking={onChangeMasking}
          onChangeCrossColor={onChangeCrossColor}
        />

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={reset}
            title="Reset cube and view"
            className="t-well-btn inline-flex items-center justify-center px-3 min-h-[34px] sm:min-h-[36px] text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Reset
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-xs sm:text-sm font-bold t-text truncate">
              {activeMove || 'Solved'}
            </span>
            {activeMove && (
              <button
                type="button"
                onClick={replay}
                title={`Replay ${activeMove}`}
                className="t-btn-accent-soft inline-flex items-center gap-1 px-2.5 sm:px-3 min-h-[34px] sm:min-h-[36px] text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                style={{borderRadius: 'var(--t-radius-btn)'}}
              >
                <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Replay</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <section
        className="t-card flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-3.5 sm:p-5"
        aria-label="Notation moves"
      >
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
          {ALL_NOTATION_MOVES.map(mv => {
            const isActive = activeMove === mv;
            return (
              <button
                key={mv}
                type="button"
                onClick={() => playMove(mv)}
                aria-pressed={isActive}
                className={`min-h-[44px] w-full px-2 py-2 text-sm font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center ${
                  isActive ? 't-btn-accent-soft' : 't-btn-secondary'
                }`}
              >
                {mv}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
