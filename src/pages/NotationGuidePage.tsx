import {useState} from 'react';
import {Play, RotateCcw} from 'lucide-react';
import {NOTATION_GROUPS} from '../data/notation';
import {tokenizeMoves} from '../domain/cube';
import type {AppState, CrossColor, CubeSequence, MaskingMode, StageJumpRequest, StageStepRequest} from '../types';
import {CubeStage} from '../components/CubeStage';
import {PlaybackDeck} from '../components/PlaybackDeck';

export interface NotationGuidePageProps {
  state: AppState;
  onChangeMasking: (mode: MaskingMode) => void;
  onChangeCrossColor: (color: CrossColor) => void;
}

export function NotationGuidePage({state, onChangeMasking, onChangeCrossColor}: NotationGuidePageProps) {
  const [speed, setSpeed] = useState(1);
  const [moveIndex, setMoveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [toggleSignal, setToggleSignal] = useState(0);
  const [stepRequest, setStepRequest] = useState<StageStepRequest | null>(null);
  const [jumpRequest, setJumpRequest] = useState<StageJumpRequest | null>(null);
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
    <div className="ng-screen ng-screen-split">
      <div className="ng-header">
        <div>
          <h1 className="ll-h1 t-canvas-title">Notation Guide</h1>
          <p className="text-sm t-canvas-muted mt-0.5">
            Tap any move below to reset to solved and watch the turn in 3D.
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          className="hidden lg:inline-flex t-btn-secondary items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-medium cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset to solved
        </button>
      </div>

      <div className="ng-grid grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        <section className="lg:col-span-6 sticky top-[60px] lg:top-20 z-20 t-card-solid ng-stage-card space-y-2.5 lg:space-y-4">
          <CubeStage
            activeSlot="Front Right"
            crossColor={state.crossColor}
            maskingMode={state.maskingMode}
            sequence={sequence}
            heightClass="cd-stage-height"
            hideToolbarOnMobile
            resetCameraSignal={resetSignal}
            onIndexChange={setMoveIndex}
            onPlayingChange={setPlaying}
            stepRequest={stepRequest}
            jumpRequest={jumpRequest}
            togglePlayRequest={toggleSignal}
            speed={speed}
            onChangeMasking={onChangeMasking}
            onChangeCrossColor={onChangeCrossColor}
            onKeyboardStep={dir => setStepRequest({id: Date.now() + Math.random(), dir})}
            onKeyboardTogglePlay={() => setToggleSignal(v => v + 1)}
          />

          <div className="flex lg:hidden items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-medium t-muted shrink-0">{activeMove ? 'Move' : 'State'}</span>
              <span className="text-xs t-muted" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-sm font-bold t-text truncate">{activeMove || 'Solved'}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {activeMove && (
                <button
                  type="button"
                  onClick={replay}
                  className="t-btn-accent-soft inline-flex items-center gap-1 px-3 min-h-[44px] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  style={{borderRadius: 'var(--t-radius-btn)'}}
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Replay
                </button>
              )}
              <button
                type="button"
                onClick={reset}
                className="t-btn-secondary inline-flex items-center gap-1 px-3 min-h-[44px] text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset
              </button>
            </div>
          </div>

          <div className="hidden lg:block">
            <PlaybackDeck
              moves={sequence.moves}
              currentIndex={moveIndex}
              isPlaying={playing}
              speed={speed}
              emptyPrompt="Cube is solved · Tap any move card to watch the turn in 3D"
              onSpeedChange={setSpeed}
              onTogglePlay={() => setToggleSignal(v => v + 1)}
              onStep={dir => setStepRequest({id: Date.now() + Math.random(), dir})}
              onReplay={() => setSequence(prev => ({...prev, id: prev.id + 1, autoPlay: true}))}
              onJumpToIndex={index => setJumpRequest({id: Date.now() + Math.random(), index})}
            />
          </div>
        </section>

        <section className="ng-groups lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          {NOTATION_GROUPS.map(grp => (
            <div key={grp.title} className="t-card p-3.5 sm:p-5 space-y-2.5 sm:space-y-3">
              <div className="space-y-1">
                <h2 className="text-base font-semibold t-text">{grp.title}</h2>
                <p className="text-xs t-muted leading-relaxed">{grp.description}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {grp.moves.map(mv => {
                  const isActive = activeMove === mv;
                  return (
                    <button
                      key={mv}
                      type="button"
                      onClick={() => playMove(mv)}
                      aria-pressed={isActive}
                      className={`min-h-[44px] min-w-[48px] px-3.5 py-2 text-sm font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        isActive ? 't-btn-accent-soft' : 't-btn-secondary'
                      }`}
                    >
                      {mv}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
