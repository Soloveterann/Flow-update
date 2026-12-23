import {useState} from 'react';
import {tokenizeMoves} from '../domain/cube';
import type {CubeSequence, StageStepRequest} from '../types';

const SPEEDS = [0.5, 1, 1.5, 2] as const;

export function usePracticeStagePlayer(initialBase: string) {
  const [speed, setSpeed] = useState(1);
  const [moveIndex, setMoveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [toggleSignal, setToggleSignal] = useState(0);
  const [stepRequest, setStepRequest] = useState<StageStepRequest | null>(null);
  const [sequence, setSequence] = useState<CubeSequence>(() => ({
    id: 1,
    base: initialBase,
    moves: [],
    autoPlay: false,
  }));

  const hasMoves = sequence.moves.length > 0;

  const nextSpeed = () => {
    setSpeed(current => SPEEDS[(SPEEDS.indexOf(current as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]);
  };

  const playOrLoadSetup = (setupMovesText: string) => {
    if (hasMoves) {
      setToggleSignal(v => v + 1);
    } else {
      setSequence(prev => ({id: prev.id + 1, base: '', moves: tokenizeMoves(setupMovesText), autoPlay: true}));
    }
  };

  const stepBack = () => {
    if (!hasMoves || moveIndex <= 0) return;
    setStepRequest({id: Date.now() + Math.random(), dir: -1});
  };

  const stepForward = (setupMovesText: string) => {
    if (!hasMoves) {
      const moves = tokenizeMoves(setupMovesText);
      if (!moves.length) return;
      setSequence(prev => ({id: prev.id + 1, base: '', moves, autoPlay: false}));
      setStepRequest({id: Date.now() + Math.random(), dir: 1});
      return;
    }
    if (moveIndex >= sequence.moves.length) return;
    setStepRequest({id: Date.now() + Math.random(), dir: 1});
  };

  const replaySequence = (setupMovesText: string) => {
    if (hasMoves) {
      setSequence(prev => ({...prev, id: prev.id + 1, autoPlay: true}));
    } else {
      setSequence(prev => ({id: prev.id + 1, base: '', moves: tokenizeMoves(setupMovesText), autoPlay: true}));
    }
  };

  return {
    speed,
    moveIndex,
    setMoveIndex,
    playing,
    setPlaying,
    toggleSignal,
    setToggleSignal,
    stepRequest,
    setStepRequest,
    sequence,
    setSequence,
    nextSpeed,
    playOrLoadSetup,
    stepBack,
    stepForward,
    replaySequence,
  };
}
