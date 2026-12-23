import {F2L_CASES} from '../data/cases';
import {SLOTS} from '../data/slots';
import type {SlotName} from '../types';
import {applyMoves, createSolvedCube, stickerToGrid, tokenizeMoves} from './cube';
import {getStandardDatasetScramblesFallback, type CaseScrambleRecord} from './caseScrambles';
import {generateFull3x3Scramble} from './scramble';

export interface CrossPlusOneChallenge {
  id: string;
  scramble: string;
  checklist: string[];
}

export interface PairPlanningScenario {
  id: string;
  title: string;
  prompt: string;
  setup: string;
  checkpoints: string[];
  coachTip: string;
}

export type PieceZone = 'U layer' | 'Front Right' | 'Front Left' | 'Back Right' | 'Back Left';

export interface HiddenPieceQuestion {
  id: string;
  pieceLabel: string;
  homeSlot: SlotName;
  sequence: string;
  question: string;
  options: PieceZone[];
  correctZone: PieceZone;
  explanation: string;
}

export const CROSS_PLUS_ONE_CHECKLIST = [
  'Plan all 4 cross pieces during inspection (aim for 8 moves or fewer).',
  'Track one F2L corner or edge through your cross solution before turning.',
  'Execute the cross smoothly while keeping eyes on where that first pair lands.',
  'Assess honestly below whether you paused between cross and first pair.',
];

export function generateCrossPlusOneChallenge(len = 20): CrossPlusOneChallenge {
  return {
    id: `c1-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    scramble: generateFull3x3Scramble('', len),
    checklist: CROSS_PLUS_ONE_CHECKLIST,
  };
}

export const PAIR_PLANNING_SCENARIOS: PairPlanningScenario[] = [
  {
    id: 'pp-1',
    title: 'Track a U-layer corner while inserting FR',
    setup: "U R U' R'",
    prompt: 'Before executing your FR insert, locate one other unsolved corner on the U layer and predict where it ends up after the insert.',
    checkpoints: [
      'Spot the next piece before starting the current insert.',
      'Execute the insert without looking at the FR pair being solved.',
      'Immediately point to where your tracked piece landed.',
    ],
    coachTip: 'Because R U R\' / R U\' R\' is pure muscle memory, your eyes are free to track U-layer pieces the moment the insert begins.',
  },
  {
    id: 'pp-2',
    title: 'Decide back slot vs front slot order',
    setup: "L' U L R U' R'",
    prompt: 'When two pairs look equally easy, solve the back slot (BL or BR) first so remaining unsolved pieces stay visible in front.',
    checkpoints: [
      'Scan BL/BR openings before committing to FR/FL.',
      'Keep your cube steady without unnecessary y rotations.',
      'Check whether your remaining slot is now in the front.',
    ],
    coachTip: 'Solving back slots first shrinks the blind spots behind the cube for pairs #3 and #4.',
  },
  {
    id: 'pp-3',
    title: 'Slow turning metronome transition',
    setup: "R U R' U' L' U' L",
    prompt: 'Turn at a calm, even pace (1–2 moves per second). Your only goal is zero pause between completing pair #1 and starting pair #2.',
    checkpoints: [
      'Maintain steady turning speed with no bursts.',
      'Identify the next corner-edge pair before finishing pair #1.',
      'Finish both inserts with zero blind search pauses.',
    ],
    coachTip: 'Smooth 2 TPS with zero pauses beats frantic 6 TPS followed by a 1.5-second freeze.',
  },
  {
    id: 'pp-4',
    title: 'Preserve a free pair in U layer',
    setup: "U' R U R' U2 L' U L",
    prompt: 'Spot any connected pair in the U layer and ask whether your current insert would break it apart.',
    checkpoints: [
      'Check all 4 U-layer stickers before inserting.',
      'Predict whether your R/L turn disturbs the preserved pair.',
      'Choose a harmless U setup if it keeps the pair intact.',
    ],
    coachTip: 'Preserving a lucky pair often saves 6 to 8 moves later in the solve.',
  },
];

const PIECE_TRACK_POOL: Array<{
  pieceLabel: string;
  homeSlot: SlotName;
  homeSticker: string;
}> = [
  {pieceLabel: 'Front Right F2L corner', homeSlot: 'Front Right', homeSticker: 'D:2'},
  {pieceLabel: 'Front Left F2L corner', homeSlot: 'Front Left', homeSticker: 'D:0'},
  {pieceLabel: 'Back Right F2L corner', homeSlot: 'Back Right', homeSticker: 'D:8'},
  {pieceLabel: 'Back Left F2L corner', homeSlot: 'Back Left', homeSticker: 'D:6'},
  {pieceLabel: 'Front Right F2L edge', homeSlot: 'Front Right', homeSticker: 'F:5'},
  {pieceLabel: 'Front Left F2L edge', homeSlot: 'Front Left', homeSticker: 'F:3'},
];

const STANDARD_DATASET_SEQUENCES: string[] = Array.from(
  new Set(getStandardDatasetScramblesFallback().map(r => r.scramble_setup).filter(Boolean)),
);

function posToZone(p: [number, number, number]): PieceZone {
  if (p[1] === 1) return 'U layer';
  if (p[0] === 1 && p[2] === 1) return 'Front Right';
  if (p[0] === -1 && p[2] === 1) return 'Front Left';
  if (p[0] === 1 && p[2] === -1) return 'Back Right';
  if (p[0] === -1 && p[2] === -1) return 'Back Left';
  return 'U layer';
}

export function locateStickerZone(sequence: string, homeSticker: string): PieceZone {
  const solved = createSolvedCube();
  const after = applyMoves(solved, tokenizeMoves(sequence));
  const [targetFace, targetIdxStr] = homeSticker.split(':');
  const targetIdx = Number(targetIdxStr);

  for (const [key, identity] of Object.entries(after)) {
    if (identity.homeFace === targetFace && identity.homeIndex === targetIdx) {
      const [face, idxStr] = key.split(':');
      const {p} = stickerToGrid(face as 'U' | 'D' | 'F' | 'B' | 'L' | 'R', Number(idxStr));
      return posToZone(p);
    }
  }
  return 'U layer';
}

/**
 * Generates a real engine-verified hidden-piece deduction question.
 * Starting from a solved cube, applies `sequence` via `applyMoves` and computes
 * the exact physical destination zone of the target piece.
 */
export function generateHiddenPieceQuestion(
  seedIndex?: number,
  datasetRecords?: CaseScrambleRecord[],
): HiddenPieceQuestion {
  const sequencePool =
    datasetRecords && datasetRecords.length > 0
      ? datasetRecords.map(r => r.scramble_setup).filter(Boolean)
      : STANDARD_DATASET_SEQUENCES;
  const pieceIdx =
    seedIndex !== undefined
      ? Math.abs(seedIndex) % PIECE_TRACK_POOL.length
      : Math.floor(Math.random() * PIECE_TRACK_POOL.length);
  const seqIdx =
    seedIndex !== undefined
      ? Math.abs(seedIndex * 3 + 1) % sequencePool.length
      : Math.floor(Math.random() * sequencePool.length);

  const piece = PIECE_TRACK_POOL[pieceIdx];
  const sequence = sequencePool[seqIdx];
  const correctZone = locateStickerZone(sequence, piece.homeSticker);

  const allZones: PieceZone[] = ['U layer', 'Front Right', 'Front Left', 'Back Right', 'Back Left'];
  const options = allZones;

  return {
    id: `ded-${pieceIdx}-${seqIdx}-${Date.now()}`,
    pieceLabel: piece.pieceLabel,
    homeSlot: piece.homeSlot,
    sequence,
    question: `Starting from a solved cube, where does the ${piece.pieceLabel} end up after executing "${sequence}"?`,
    options,
    correctZone,
    explanation: `Verified by Flow's cube engine: after "${sequence}", the ${piece.pieceLabel} moves to ${correctZone}.`,
  };
}

export function pickRandomRecallTarget(): {caseNo: number; slot: SlotName; group: string} {
  const c = F2L_CASES[Math.floor(Math.random() * F2L_CASES.length)];
  const slot = SLOTS[Math.floor(Math.random() * SLOTS.length)];
  return {caseNo: c.case, slot, group: c.group};
}
