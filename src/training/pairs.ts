import {
  analyzeF2LState,
  applyMoves,
  createSolvedCube,
  invertMove,
  isValidNotation,
  tokenizeMoves,
} from '../domain/cube';
import type {SlotName} from '../types';

// Each trigger inserts into exactly one slot. Check every prefix against the simulator.
export function fourPairs(random = Math.random) {
  const faces: Record<SlotName, string> = {
    'Front Right': 'R',
    'Front Left': "L'",
    'Back Right': "R'",
    'Back Left': 'L',
  };
  const slots = Object.keys(faces) as SlotName[];
  for (let i = 3; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const steps = slots.map((slot) => {
    const f = faces[slot];
    return {slot, alg: [f, random() < 0.5 ? 'U' : "U'", invertMove(f)].join(' ')};
  });
  const setup = steps
    .flatMap((s) => s.alg.split(' '))
    .reverse()
    .map(invertMove)
    .join(' ');
  let cube = applyMoves(createSolvedCube(), tokenizeMoves(setup));
  for (let i = 0; i <= 4; i++) {
    const {crossOk, unsolvedSlots} = analyzeF2LState(cube);
    if (!crossOk || unsolvedSlots.length !== 4 - i || slots.slice(0, i).some((s) => unsolvedSlots.includes(s)))
      throw Error('Invalid insertion sequence');
    if (i < 4) cube = applyMoves(cube, tokenizeMoves(steps[i].alg));
  }
  return {setup, steps};
}
// Reflection across the left/right plane reverses turns except those around x.
export function mirror(seq: string) {
  if (!isValidNotation(seq)) return '';
  return tokenizeMoves(seq)
    .map((move) => {
      const face = move[0];
      const swap: Record<string, string> = {R: 'L', L: 'R', r: 'l', l: 'r'};
      const next = (swap[face] ?? face) + move.slice(1);
      return /^[Mx]/.test(face) || next.includes('2') ? next : invertMove(next);
    })
    .join(' ');
}
