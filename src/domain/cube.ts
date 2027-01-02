import {FACES} from '../data/slots';
import type {CrossColor, FaceId, MaskingMode, MoveTriggerChunk, SlotName} from '../types';

export interface StickerIdentity {
  homeFace: FaceId;
  homeIndex: number;
}

export type CubeStickerMap = Record<string, StickerIdentity>;

export interface ParsedMove {
  axis: 'x' | 'y' | 'z';
  layers: number[];
  degrees: number;
  face: string;
  token: string;
}

export interface StickerVisual {
  color: string;
  dimmed: boolean;
  highlighted: boolean;
}

export interface OrbitAngles {
  theta: number;
  phi: number;
}

export interface CrossColorOption {
  label: string;
  swatch: string;
  faceMap: Record<FaceId, string>;
}

export const CROSS_COLORS: Record<CrossColor, CrossColorOption> = {
  white: {
    label: 'White',
    swatch: '#FFFFFF',
    faceMap: {D: '#FFFFFF', U: '#F4E416', F: '#1878E8', R: '#DE2224', B: '#44DA24', L: '#F46F10'},
  },
  yellow: {
    label: 'Yellow',
    swatch: '#F4E416',
    faceMap: {D: '#F4E416', U: '#FFFFFF', F: '#DE2224', R: '#1878E8', B: '#F46F10', L: '#44DA24'},
  },
  green: {
    label: 'Green',
    swatch: '#44DA24',
    faceMap: {D: '#44DA24', U: '#1878E8', F: '#DE2224', R: '#F4E416', B: '#F46F10', L: '#FFFFFF'},
  },
  blue: {
    label: 'Blue',
    swatch: '#1878E8',
    faceMap: {D: '#1878E8', U: '#44DA24', F: '#DE2224', R: '#FFFFFF', B: '#F46F10', L: '#F4E416'},
  },
  red: {
    label: 'Red',
    swatch: '#DE2224',
    faceMap: {D: '#DE2224', U: '#F46F10', F: '#F4E416', R: '#44DA24', B: '#FFFFFF', L: '#1878E8'},
  },
  orange: {
    label: 'Orange',
    swatch: '#F46F10',
    faceMap: {D: '#F46F10', U: '#DE2224', F: '#FFFFFF', R: '#44DA24', B: '#F4E416', L: '#1878E8'},
  },
};

export const DIMMED_STICKER_COLOR = '#2D333D';

export function stickerToGrid(face: FaceId, index: number): {p: [number, number, number]; n: [number, number, number]} {
  const row = Math.floor(index / 3);
  const col = index % 3;
  switch (face) {
    case 'U':
      return {p: [col - 1, 1, row - 1], n: [0, 1, 0]};
    case 'D':
      return {p: [col - 1, -1, 1 - row], n: [0, -1, 0]};
    case 'F':
      return {p: [col - 1, 1 - row, 1], n: [0, 0, 1]};
    case 'B':
      return {p: [1 - col, 1 - row, -1], n: [0, 0, -1]};
    case 'R':
      return {p: [1, 1 - row, 1 - col], n: [1, 0, 0]};
    case 'L':
      return {p: [-1, 1 - row, col - 1], n: [-1, 0, 0]};
  }
}

export function gridToStickerKey(pos: [number, number, number], norm: [number, number, number]): string {
  const face: FaceId =
    norm[1] === 1
      ? 'U'
      : norm[1] === -1
        ? 'D'
        : norm[0] === 1
          ? 'R'
          : norm[0] === -1
            ? 'L'
            : norm[2] === 1
              ? 'F'
              : 'B';
  for (let i = 0; i < 9; i++) {
    const g = stickerToGrid(face, i);
    if (g.p[0] === pos[0] && g.p[1] === pos[1] && g.p[2] === pos[2]) {
      return `${face}:${i}`;
    }
  }
  return `${face}:0`;
}

export function createSolvedCube(): CubeStickerMap {
  const state: CubeStickerMap = {};
  for (const face of FACES) {
    for (let i = 0; i < 9; i++) {
      state[`${face}:${i}`] = {homeFace: face, homeIndex: i};
    }
  }
  return state;
}

function rotateVec(vec: [number, number, number], axis: 'x' | 'y' | 'z', degrees: number): [number, number, number] {
  const rad = (degrees * Math.PI) / 180;
  const c = Math.round(Math.cos(rad));
  const s = Math.round(Math.sin(rad));
  const [x, y, z] = vec;
  if (axis === 'x') return [x, c * y - s * z, s * y + c * z];
  if (axis === 'y') return [c * x + s * z, y, -s * x + c * z];
  return [c * x - s * y, s * x + c * y, z];
}

const MOVE_AXIS: Record<string, 'x' | 'y' | 'z'> = {
  U: 'y',
  D: 'y',
  R: 'x',
  L: 'x',
  F: 'z',
  B: 'z',
  M: 'x',
  E: 'y',
  S: 'z',
  x: 'x',
  y: 'y',
  z: 'z',
};

const MOVE_DIR: Record<string, number> = {
  U: 1,
  D: -1,
  R: 1,
  L: -1,
  F: 1,
  B: -1,
  M: -1,
  E: -1,
  S: 1,
  x: 1,
  y: 1,
  z: 1,
};

export function parseMove(token: string): ParsedMove | null {
  const m = token.match(/^([URFDLBMESxyzurfdlb])(w)?(2'|2|')?$/);
  if (!m) return null;
  const rawFace = m[1];
  const isLowerWide = rawFace === rawFace.toLowerCase() && 'urfdlb'.includes(rawFace);
  const face = isLowerWide ? rawFace.toUpperCase() : rawFace;
  const isWide = !!m[2] || isLowerWide;
  const mod = m[3] || '';
  const axis = MOVE_AXIS[face];
  const dir = MOVE_DIR[face];
  if (!axis || dir === undefined) return null;
  const layers = 'xyz'.includes(face)
    ? [-1, 0, 1]
    : face === 'M' || face === 'E' || face === 'S'
      ? [0]
      : isWide
        ? [0, dir]
        : [dir];
  const isHalfTurn = mod === '2' || mod === "2'";
  const degrees = (isHalfTurn ? 180 : mod === "'" ? 90 : -90) * (isHalfTurn ? 1 : dir);
  return {axis, layers, degrees, face, token};
}

export function tokenizeMoves(seq: string): string[] {
  return String(seq || '').match(/[URFDLBMESxyzurfdlb](?:w)?(?:2'|2|')?/g) || [];
}

export function isValidNotation(seq: string): boolean {
  const parts = seq.trim().split(/\s+/).filter(Boolean);
  return parts.length > 0 && parts.every(tok => parseMove(tok) !== null);
}

export function applyMove(state: CubeStickerMap, token: string): CubeStickerMap {
  const parsed = parseMove(token);
  if (!parsed) return state;
  const next: CubeStickerMap = {...state};
  for (const face of FACES) {
    for (let i = 0; i < 9; i++) {
      const g = stickerToGrid(face, i);
      const coord = parsed.axis === 'x' ? g.p[0] : parsed.axis === 'y' ? g.p[1] : g.p[2];
      if (parsed.layers.includes(coord)) {
        const nextPos = rotateVec(g.p, parsed.axis, parsed.degrees);
        const nextNorm = rotateVec(g.n, parsed.axis, parsed.degrees);
        next[gridToStickerKey(nextPos, nextNorm)] = state[`${face}:${i}`];
      }
    }
  }
  return next;
}

export function applyMoves(state: CubeStickerMap, tokens: string[]): CubeStickerMap {
  let cur = state;
  for (const tok of tokens) {
    cur = applyMove(cur, tok);
  }
  return cur;
}

let cachedRotations: CubeStickerMap[] | null = null;
let cachedF2LKeys: string[] | null = null;

export function getF2LVerificationData(): {rotations: CubeStickerMap[]; f2lKeys: string[]} {
  if (cachedRotations && cachedF2LKeys) {
    return {rotations: cachedRotations, f2lKeys: cachedF2LKeys};
  }
  const rotations: CubeStickerMap[] = [];
  const seen = new Set<string>();
  const queue: string[] = [''];
  const solved = createSolvedCube();
  while (queue.length > 0) {
    const seq = queue.shift()!;
    const st = applyMoves(solved, tokenizeMoves(seq));
    const sig = FACES.flatMap(face => Array.from({length: 9}, (_, idx) => st[`${face}:${idx}`].homeFace)).join('');
    if (!seen.has(sig)) {
      seen.add(sig);
      rotations.push(st);
      const len = seq ? seq.split(' ').length : 0;
      if (len < 5) {
        for (const rot of ['x', 'y', 'z']) {
          queue.push((seq ? `${seq} ` : '') + rot);
        }
      }
    }
  }
  const f2lKeys: string[] = [];
  for (const face of FACES) {
    if (face !== 'U') {
      for (let i = 0; i < 9; i++) {
        if (stickerToGrid(face, i).p[1] <= 0) {
          f2lKeys.push(`${face}:${i}`);
        }
      }
    }
  }
  cachedRotations = rotations;
  cachedF2LKeys = f2lKeys;
  return {rotations, f2lKeys};
}

export type F2LVerificationStatus = 'full' | 'partial' | 'invalid';

const SLOT_COORDS: Record<SlotName, {x: number; z: number}> = {
  'Front Right': {x: 1, z: 1},
  'Front Left': {x: -1, z: 1},
  'Back Right': {x: 1, z: -1},
  'Back Left': {x: -1, z: -1},
};

const SLOT_NAMES: SlotName[] = ['Front Right', 'Front Left', 'Back Right', 'Back Left'];

function getSlotForCoord(x: number, y: number, z: number): SlotName | null {
  const dist = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (y === 1 || dist === 1 || (y === -1 && (x === 0 || z === 0))) return null;
  for (const s of SLOT_NAMES) {
    const t = SLOT_COORDS[s];
    if (x === t.x && z === t.z && y <= 0) return s;
  }
  return null;
}

const involvedSlotsCache = new Map<string, SlotName[]>();

/**
 * Returns the solved home F2L slots disturbed by `setup`, invariant to whole-cube rotations (e.g. trailing y/y').
 * Standard F2L setups disturb 1 slot; Advanced F2L setups disturb 2 slots (target + trapped/helper slot).
 */
export function getInvolvedSlots(setup: string, fallbackSlot: SlotName): SlotName[] {
  const cacheKey = `${setup}||${fallbackSlot}`;
  const hit = involvedSlotsCache.get(cacheKey);
  if (hit) return hit;

  const {rotations, f2lKeys} = getF2LVerificationData();
  const afterSetup = applyMoves(createSolvedCube(), tokenizeMoves(setup));

  let bestCount = Number.POSITIVE_INFINITY;
  let bestSlots: SlotName[] = [];

  for (const rot of rotations) {
    const badSlots = new Set<SlotName>();
    let badCount = 0;
    for (const k of f2lKeys) {
      if (afterSetup[k].homeFace !== rot[k].homeFace) {
        badCount += 1;
        const [hx, hy, hz] = stickerToGrid(rot[k].homeFace, rot[k].homeIndex).p;
        const slot = getSlotForCoord(hx, hy, hz);
        if (slot) badSlots.add(slot);
      }
    }
    if (badCount < bestCount) {
      bestCount = badCount;
      bestSlots = Array.from(badSlots);
    }
  }

  const result = bestSlots.length > 0 ? bestSlots : [fallbackSlot];
  involvedSlotsCache.set(cacheKey, result);
  return result;
}

function findBestF2LRotation(state: CubeStickerMap): {
  rot: CubeStickerMap;
  crossOk: boolean;
  unsolvedSlots: SlotName[];
  unsolvedHomeSlots: SlotName[];
  badCount: number;
} {
  const {rotations, f2lKeys} = getF2LVerificationData();
  let best: {
    rot: CubeStickerMap;
    crossOk: boolean;
    unsolvedSlots: SlotName[];
    unsolvedHomeSlots: SlotName[];
    badCount: number;
  } | null = null;

  for (const rot of rotations) {
    let crossOk = true;
    const badSlots = new Set<SlotName>();
    const badHomeSlots = new Set<SlotName>();
    let badCount = 0;
    for (const k of f2lKeys) {
      if (state[k].homeFace !== rot[k].homeFace) {
        badCount += 1;
        const [face, idxStr] = k.split(':');
        const [x, y, z] = stickerToGrid(face as FaceId, Number(idxStr)).p;
        const slot = getSlotForCoord(x, y, z);
        if (slot === null) {
          crossOk = false;
        } else {
          badSlots.add(slot);
        }
        const [hx, hy, hz] = stickerToGrid(rot[k].homeFace, rot[k].homeIndex).p;
        const homeSlot = getSlotForCoord(hx, hy, hz);
        if (homeSlot) badHomeSlots.add(homeSlot);
      }
    }
    const candidate = {
      rot,
      crossOk,
      unsolvedSlots: Array.from(badSlots),
      unsolvedHomeSlots: Array.from(badHomeSlots),
      badCount,
    };
    if (
      !best ||
      (candidate.crossOk && !best.crossOk) ||
      (candidate.crossOk === best.crossOk && candidate.badCount < best.badCount)
    ) {
      best = candidate;
    }
    if (crossOk && badCount === 0) break;
  }

  return (
    best || {
      rot: rotations[0],
      crossOk: false,
      unsolvedSlots: SLOT_NAMES,
      unsolvedHomeSlots: SLOT_NAMES,
      badCount: f2lKeys.length,
    }
  );
}

export function analyzeF2LState(state: CubeStickerMap): {
  crossOk: boolean;
  unsolvedSlots: SlotName[];
  badCount: number;
} {
  const {crossOk, unsolvedSlots, badCount} = findBestF2LRotation(state);
  return {crossOk, unsolvedSlots, badCount};
}

/**
 * Verifies whether `algorithm` solves F2L from `setup` up to any whole-cube rotation.
 * - `'full'`: Cross and all 4 F2L slots are solved.
 * - `'partial'`: Setup disturbed 2+ F2L slots (multi-slot / Advanced F2L), and algorithm preserves the cross
 *   while solving all but 1 slot (valid single-pair / empty-slot insert).
 * - `'invalid'`: Cross is broken, 2+ slots remain unsolved, or a 1-slot setup failed to solve.
 */
export function verifyF2LStatus(setup: string, algorithm: string): F2LVerificationStatus {
  const solved = createSolvedCube();
  const afterSetup = applyMoves(solved, tokenizeMoves(setup));
  const afterAlg = applyMoves(afterSetup, tokenizeMoves(algorithm));

  const endCheck = analyzeF2LState(afterAlg);
  if (endCheck.crossOk && endCheck.unsolvedSlots.length === 0) return 'full';

  if (endCheck.crossOk && endCheck.unsolvedSlots.length === 1) {
    const startCheck = analyzeF2LState(afterSetup);
    if (startCheck.unsolvedSlots.length >= 2) return 'partial';
  }

  return 'invalid';
}

export function verifyF2LSolved(setup: string, algorithm: string): boolean {
  return verifyF2LStatus(setup, algorithm) === 'full';
}

const targetSolveSlotCache = new Map<string, SlotName[]>();

/**
 * Returns the single home F2L pair currently being solved from `setup` (and optional `algorithm`).
 * - Standard F2L (1 disturbed slot): returns that slot.
 * - Advanced F2L (2+ disturbed slots):
 *   1. If `algorithm` performs a 1-pair solve (leaving 1 slot unsolved), returns the home slot that gets solved.
 *   2. Otherwise identifies the trapped pair whose piece(s) sit inside `activeSlot` (preferring a foreign
 *      slot trapped in the active keyhole slot over the empty keyhole slot itself).
 */
export function getTargetSolveSlot(setup: string, activeSlot: SlotName, algorithm?: string): SlotName[] {
  const cacheKey = `${setup}||${activeSlot}||${algorithm || ''}`;
  const hit = targetSolveSlotCache.get(cacheKey);
  if (hit) return hit;

  const {f2lKeys} = getF2LVerificationData();
  const afterSetup = applyMoves(createSolvedCube(), tokenizeMoves(setup));
  const startBest = findBestF2LRotation(afterSetup);
  const badHome = startBest.unsolvedHomeSlots;

  let chosen: SlotName[] = badHome.length === 1 ? badHome : [activeSlot];

  if (badHome.length >= 2) {
    let picked: SlotName | null = null;

    if (algorithm) {
      const afterAlg = applyMoves(afterSetup, tokenizeMoves(algorithm));
      const endBest = findBestF2LRotation(afterAlg);
      if (endBest.crossOk && endBest.unsolvedSlots.length === 1) {
        const remaining = new Set(endBest.unsolvedHomeSlots);
        const solvedSlots = badHome.filter(s => !remaining.has(s));
        if (solvedSlots.length === 1) {
          picked = solvedSlots[0];
        }
      }
    }

    if (!picked) {
      const viewTarget = SLOT_COORDS[activeSlot];
      let viewHomeSlot: SlotName | null = null;
      const trappedInView = new Set<SlotName>();

      for (const k of f2lKeys) {
        const [face, idxStr] = k.split(':');
        const [x, y, z] = stickerToGrid(face as FaceId, Number(idxStr)).p;
        if (x === viewTarget.x && z === viewTarget.z && y <= 0) {
          if (y === -1 && !viewHomeSlot) {
            const [rx, ry, rz] = stickerToGrid(startBest.rot[k].homeFace, startBest.rot[k].homeIndex).p;
            viewHomeSlot = getSlotForCoord(rx, ry, rz);
          }
          const [hx, hy, hz] = stickerToGrid(afterSetup[k].homeFace, afterSetup[k].homeIndex).p;
          const pieceHomeSlot = getSlotForCoord(hx, hy, hz);
          if (pieceHomeSlot && badHome.includes(pieceHomeSlot)) {
            trappedInView.add(pieceHomeSlot);
          }
        }
      }

      const foreignInView = Array.from(trappedInView).filter(s => s !== viewHomeSlot);
      if (foreignInView.length === 1) {
        picked = foreignInView[0];
      } else if (trappedInView.size === 1) {
        picked = Array.from(trappedInView)[0];
      } else {
        const others = badHome.filter(s => s !== viewHomeSlot);
        picked = others.length === 1 ? others[0] : badHome[0];
      }
    }

    chosen = [picked];
  }

  targetSolveSlotCache.set(cacheKey, chosen);
  return chosen;
}

export type PieceRole = 'last-layer' | 'cross' | 'active-slot' | 'other-f2l';

export function classifyStickerRole(
  sticker: StickerIdentity,
  activeSlot: SlotName,
  focusSlots?: SlotName[],
): PieceRole {
  const [x, y, z] = stickerToGrid(sticker.homeFace, sticker.homeIndex).p;
  const dist = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (y === 1) return 'last-layer';
  if (dist === 1 || (y === -1 && (x === 0 || z === 0))) return 'cross';
  const targets = focusSlots && focusSlots.length > 0 ? focusSlots : [activeSlot];
  const isTarget = targets.some(sName => {
    const target = SLOT_COORDS[sName];
    return x === target.x && z === target.z && y <= 0;
  });
  return isTarget ? 'active-slot' : 'other-f2l';
}

export function getRotatedFaceColors(crossColor: CrossColor, activeSlot: SlotName): Record<FaceId, string> {
  const base = CROSS_COLORS[crossColor].faceMap;
  switch (activeSlot) {
    case 'Front Right':
      return base;
    case 'Front Left':
      return {...base, F: base.R, R: base.B, B: base.L, L: base.F};
    case 'Back Left':
      return {...base, F: base.B, R: base.L, B: base.F, L: base.R};
    case 'Back Right':
      return {...base, F: base.L, R: base.F, B: base.R, L: base.B};
  }
}

export function resolveStickerVisual(
  sticker: StickerIdentity,
  activeSlot: SlotName,
  crossColor: CrossColor,
  maskingMode: MaskingMode,
  focusSlots?: SlotName[],
): StickerVisual {
  const color = getRotatedFaceColors(crossColor, activeSlot)[sticker.homeFace];
  const role = classifyStickerRole(sticker, activeSlot, focusSlots);
  if (maskingMode === 'full') {
    return {color, dimmed: false, highlighted: role === 'active-slot'};
  }
  if (maskingMode === 'dim-ll') {
    const dimmed = role === 'last-layer';
    return {color: dimmed ? DIMMED_STICKER_COLOR : color, dimmed, highlighted: role === 'active-slot'};
  }
  const dimmed = role === 'last-layer' || role === 'other-f2l';
  return {color: dimmed ? DIMMED_STICKER_COLOR : color, dimmed, highlighted: role === 'active-slot'};
}

export const DEFAULT_ORBIT: OrbitAngles = {theta: 0.62, phi: 1.04};

export function getDefaultOrbit(_slot?: SlotName): OrbitAngles {
  return {...DEFAULT_ORBIT};
}

export const AUF_OPTIONS = [
  {id: '', label: 'None'},
  {id: 'U', label: 'U'},
  {id: "U'", label: "U'"},
  {id: 'U2', label: 'U2'},
] as const;

export function invertMove(token: string): string {
  if (!token || token.endsWith('2')) return token;
  return token.endsWith("'") ? token.slice(0, -1) : `${token}'`;
}

export function combineSetupWithAuf(setup: string, auf: string): string {
  const trimmed = setup.trim();
  if (!auf) return trimmed;
  return trimmed ? `${trimmed} ${auf}` : auf;
}

export function combineAlgWithAuf(alg: string, auf: string): string {
  const trimmed = alg.trim();
  if (!auf) return trimmed;
  const inv = invertMove(auf);
  return trimmed ? `${inv} ${trimmed}` : inv;
}

/**
 * Simple move count for display:
 * - Double turns (e.g. U2, U2', R2, r2, M2, E2, S2) count as 2 moves
 * - Single face, wide, and slice turns (e.g. U, R', r, M, E, S) count as 1 move
 * - Cube rotations (x, y, z) are ignored (0 moves)
 */
export function countMoves(moves: string[]): number {
  let total = 0;
  for (const tok of moves) {
    const parsed = parseMove(tok);
    if (!parsed || parsed.face === 'x' || parsed.face === 'y' || parsed.face === 'z') continue;
    const isDouble = tok.endsWith('2') || tok.endsWith("2'");
    total += isDouble ? 2 : 1;
  }
  return total;
}

export function countMoveMetrics(moves: string[]): {htm: number; qtm: number; stm: number} {
  let htm = 0;
  let qtm = 0;
  let stm = 0;
  for (const tok of moves) {
    const parsed = parseMove(tok);
    if (!parsed || parsed.face === 'x' || parsed.face === 'y' || parsed.face === 'z') continue;
    const isDouble = tok.endsWith('2') || tok.endsWith("2'");
    const isSlice = parsed.face === 'M' || parsed.face === 'E' || parsed.face === 'S';
    if (isSlice) {
      stm += 1;
      htm += 2;
      qtm += isDouble ? 4 : 2;
    } else {
      stm += 1;
      htm += 1;
      qtm += isDouble ? 2 : 1;
    }
  }
  return {htm, qtm, stm};
}

export function isRotationless(seq: string): boolean {
  const tokens = tokenizeMoves(seq);
  return tokens.length > 0 && !tokens.some(tok => /^[xyz]/i.test(tok));
}

export function customAlgorithmError(seq: string): string | null {
  if (!isValidNotation(seq)) return "Not valid notation. Use moves like R U R' U2 r M.";
  return isRotationless(seq) ? null : 'Use an algorithm without whole-cube rotations (x, y or z).';
}

// Re-express saved moves in the starting frame. A slice turns like L, D or F,
// with the direction reversed when that face maps to the opposite side.
export function withoutCubeRotations(seq: string): string {
  if (!/[xyz]/.test(seq)) return seq;
  let orientation = createSolvedCube();
  const sliceFace: Record<string, string> = {M: 'L', E: 'D', S: 'F'};
  const result: string[] = [];
  for (const token of tokenizeMoves(seq)) {
    const face = token[0];
    if ('xyz'.includes(face)) {
      orientation = applyMove(orientation, token);
      continue;
    }
    const original = orientation[(sliceFace[face] || face.toUpperCase()) + ':4'].homeFace;
    if (sliceFace[face]) {
      const slice = {x: 'M', y: 'E', z: 'S'}[MOVE_AXIS[original]];
      const reverse = MOVE_DIR[original] !== MOVE_DIR[slice];
      result.push(slice + (token.includes('2') ? '2' : reverse !== token.endsWith("'") ? "'" : ''));
    } else {
      result.push((face === face.toUpperCase() ? original : original.toLowerCase()) + token.slice(1));
    }
  }
  return result.join(' ');
}

const TRIGGER_PATTERNS: Array<{pattern: string[]; label: string; kind: MoveTriggerChunk['kind']}> = [
  {pattern: ['R', 'U', "R'", "U'"], label: 'Sexy Move', kind: 'sexy'},
  {pattern: ['U', 'R', "U'", "R'"], label: 'Reverse Sexy', kind: 'sexy'},
  {pattern: ["R'", "U'", 'R', 'U'], label: 'Back Sexy', kind: 'sexy'},
  {pattern: ["L'", "U'", 'L', 'U'], label: 'Left Sexy', kind: 'sexy'},
  {pattern: ["U'", "L'", 'U', 'L'], label: 'Left Rev Sexy', kind: 'sexy'},
  {pattern: ['L', 'U', "L'", "U'"], label: 'Back Left Sexy', kind: 'sexy'},
  {pattern: ["R'", 'F', 'R', "F'"], label: 'Sledgehammer', kind: 'sledge'},
  {pattern: ['F', "R'", "F'", 'R'], label: 'Hedgeslammer', kind: 'sledge'},
  {pattern: ['L', "F'", "L'", 'F'], label: 'Left Sledge', kind: 'sledge'},
  {pattern: ["F'", 'L', 'F', "L'"], label: 'Left Hedge', kind: 'sledge'},
  {pattern: ['r', 'U', "R'", "U'"], label: 'Wide Sexy', kind: 'sexy'},
  {pattern: ['r', 'U', "r'", "U'"], label: 'Wide Sexy', kind: 'sexy'},
  {pattern: ['R', 'U2', "R'", "U'"], label: 'Double-U Setup', kind: 'setup'},
  {pattern: ["L'", 'U2', 'L', 'U'], label: 'Left Double-U', kind: 'setup'},
  {pattern: ['R', 'U', "R'"], label: 'Right Insert', kind: 'insert'},
  {pattern: ['R', "U'", "R'"], label: 'Right Insert', kind: 'insert'},
  {pattern: ['R', 'U2', "R'"], label: 'Right 2U Insert', kind: 'insert'},
  {pattern: ["L'", "U'", 'L'], label: 'Left Insert', kind: 'insert'},
  {pattern: ["L'", 'U', 'L'], label: 'Left Insert', kind: 'insert'},
  {pattern: ["L'", 'U2', 'L'], label: 'Left 2U Insert', kind: 'insert'},
  {pattern: ["R'", "U'", 'R'], label: 'Back Right Insert', kind: 'insert'},
  {pattern: ["R'", 'U', 'R'], label: 'Back Right Insert', kind: 'insert'},
  {pattern: ["R'", 'U2', 'R'], label: 'Back Right 2U', kind: 'insert'},
  {pattern: ['L', 'U', "L'"], label: 'Back Left Insert', kind: 'insert'},
  {pattern: ['L', "U'", "L'"], label: 'Back Left Insert', kind: 'insert'},
  {pattern: ['L', 'U2', "L'"], label: 'Back Left 2U', kind: 'insert'},
  {pattern: ["F'", "U'", 'F'], label: 'Front Insert', kind: 'insert'},
  {pattern: ["F'", 'U', 'F'], label: 'Front Insert', kind: 'insert'},
  {pattern: ['F', 'U', "F'"], label: 'Left Front Insert', kind: 'insert'},
  {pattern: ['F', "U'", "F'"], label: 'Left Front Insert', kind: 'insert'},
  {pattern: ['r', 'U', "r'"], label: 'Wide Insert', kind: 'insert'},
  {pattern: ['r', "U'", "r'"], label: 'Wide Insert', kind: 'insert'},
  {pattern: ['f', 'R', "f'"], label: 'Wide Back Insert', kind: 'insert'},
  {pattern: ['f', "R'", "f'"], label: 'Wide Back Insert', kind: 'insert'},
  {pattern: ["f'", "L'", 'f'], label: 'Wide Back Left', kind: 'insert'},
  {pattern: ["f'", 'L', 'f'], label: 'Wide Back Left', kind: 'insert'},
];

export function chunkMoveTriggers(moves: string[]): MoveTriggerChunk[] {
  const chunks: MoveTriggerChunk[] = [];
  let i = 0;
  while (i < moves.length) {
    let matched = false;
    for (const trig of TRIGGER_PATTERNS) {
      const len = trig.pattern.length;
      if (i + len <= moves.length) {
        let ok = true;
        for (let k = 0; k < len; k++) {
          if (moves[i + k] !== trig.pattern[k]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          chunks.push({
            id: `${i}-${trig.label}`,
            label: trig.label,
            kind: trig.kind,
            moves: moves.slice(i, i + len),
            startIndex: i,
            endIndex: i + len - 1,
          });
          i += len;
          matched = true;
          break;
        }
      }
    }
    if (!matched) {
      chunks.push({
        id: `${i}-${moves[i]}`,
        label: moves[i],
        kind: 'move',
        moves: [moves[i]],
        startIndex: i,
        endIndex: i,
      });
      i += 1;
    }
  }
  return chunks;
}

const KEY_TO_MOVE: Record<string, string> = {
  u: 'U',
  r: 'R',
  f: 'F',
  d: 'D',
  l: 'L',
  b: 'B',
  m: 'M',
  e: 'E',
  s: 'S',
  x: 'x',
  y: 'y',
  z: 'z',
};

export function mapKeyToMove(key: string, shiftKey: boolean, wide = false): string | null {
  const base = KEY_TO_MOVE[key.toLowerCase()];
  if (!base) return null;
  const face = wide && 'URFDLB'.includes(base) ? base.toLowerCase() : base;
  return shiftKey ? `${face}'` : face;
}
