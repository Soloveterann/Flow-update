import {F2L_CASES} from '../data/cases';
import {FACES, SLOTS} from '../data/slots';
import type {SlotAlgorithmData, SlotName} from '../types';
import {
  applyMoves,
  classifyStickerRole,
  combineAlgWithAuf,
  combineSetupWithAuf,
  createSolvedCube,
  getF2LVerificationData,
  invertMove,
  stickerToGrid,
  tokenizeMoves,
} from './cube';

const ALL_KEYS: string[] = [];
for (const face of FACES) {
  for (let idx = 0; idx < 9; idx++) {
    ALL_KEYS.push(`${face}:${idx}`);
  }
}

const U_LAYER_KEYS = ALL_KEYS.filter(key => {
  const [face, idx] = key.split(':');
  return stickerToGrid(face as (typeof FACES)[number], Number(idx)).p[1] === 1;
});

const SOLVED = createSolvedCube();
const {f2lKeys} = getF2LVerificationData();

const NON_TARGET_KEYS: Record<SlotName, string[]> = {
  'Front Right': [],
  'Front Left': [],
  'Back Right': [],
  'Back Left': [],
};

for (const sName of SLOTS) {
  NON_TARGET_KEYS[sName] = f2lKeys.filter(key => classifyStickerRole(SOLVED[key], sName) !== 'active-slot');
}

const OPP_FACE: Record<string, string> = {U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F'};

function parseOuterMove(mv: string): {face: string; q: number} | null {
  const m = mv.match(/^([URFDLBurfdlb])(2|')?$/);
  if (!m) return null;
  return {face: m[1], q: m[2] === '2' ? 2 : m[2] === "'" ? 3 : 1};
}

function formatOuterMove(face: string, q: number): string | null {
  const rem = ((q % 4) + 4) % 4;
  if (rem === 0) return null;
  return rem === 1 ? face : rem === 2 ? `${face}2` : `${face}'`;
}

export function simplifyMoves(moves: string[]): string[] {
  let cur = [...moves];
  let changed = true;
  while (changed) {
    changed = false;
    const next: string[] = [];
    for (let idx = 0; idx < cur.length; idx++) {
      const mv = cur[idx];
      const p = parseOuterMove(mv);
      if (!p) {
        next.push(mv);
        continue;
      }
      if (next.length > 0) {
        const prev = parseOuterMove(next[next.length - 1]);
        if (prev && prev.face === p.face) {
          next.pop();
          const merged = formatOuterMove(p.face, prev.q + p.q);
          if (merged) next.push(merged);
          changed = true;
          continue;
        }
        if (next.length > 1) {
          const p2 = parseOuterMove(next[next.length - 2]);
          if (prev && p2 && OPP_FACE[prev.face] === p.face && p2.face === p.face) {
            const merged = formatOuterMove(p.face, p2.q + p.q);
            const mid = next.pop()!;
            next.pop();
            if (merged) next.push(merged);
            next.push(mid);
            changed = true;
            continue;
          }
        }
      }
      next.push(mv);
    }
    cur = next;
  }
  return cur;
}

function invertMoves(moves: string[]): string[] {
  return [...moves].reverse().map(invertMove);
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let idx = copy.length - 1; idx > 0; idx--) {
    const jIdx = Math.floor(Math.random() * (idx + 1));
    const tmp = copy[idx];
    copy[idx] = copy[jIdx];
    copy[jIdx] = tmp;
  }
  return copy;
}

const LL_MIXES = [
  "R U R' U R U2 R'",
  "R U2 R' U' R U' R'",
  "R' U' R U' R' U2 R",
  "R' U2 R U R' U R",
  "L' U' L U' L' U2 L",
  "L U L' U L U2 L'",
  "L' U2 L U L' U L",
  "L U2 L' U' L U' L'",
  "F R U R' U' F'",
  "F U R U' R' F'",
  "F' U' L' U L F",
  "F' L' U' L U F",
  "R' F' U' F U R",
  "B L U L' U' B'",
  "B' R' U' R U B",
  "B U B' U B U2 B'",
  "B' U' B U' B' U2 B",
  "f R U R' U' f'",
  "f' L' U' L U f",
  "F R' F' r U R U' r'",
  "B' R B r' U' R' U r",
  "r U R' U' r' F R F'",
  "R U R' U' R' F R F'",
  "F R' F' R U R U' R'",
].map(text => {
  const moves = tokenizeMoves(text);
  return {moves, lastHead: moves[moves.length - 1]?.[0] || ''};
});

function checkCandidateState(
  stateAfter: ReturnType<typeof createSolvedCube>,
  targetState: ReturnType<typeof createSolvedCube>,
  sName: SlotName,
  requireScrambledLL: boolean,
): boolean {
  const nonTarget = NON_TARGET_KEYS[sName];
  for (let idx = 0; idx < nonTarget.length; idx++) {
    const k = nonTarget[idx];
    if (stateAfter[k].homeFace !== targetState[k].homeFace || stateAfter[k].homeIndex !== targetState[k].homeIndex) {
      return false;
    }
  }
  for (let idx = 0; idx < ALL_KEYS.length; idx++) {
    const k = ALL_KEYS[idx];
    if (classifyStickerRole(targetState[k], sName) === 'active-slot') {
      if (stateAfter[k].homeFace !== targetState[k].homeFace || stateAfter[k].homeIndex !== targetState[k].homeIndex) {
        return false;
      }
    }
  }
  if (!requireScrambledLL) return true;
  for (let idx = 0; idx < U_LAYER_KEYS.length; idx++) {
    const k = U_LAYER_KEYS[idx];
    if (stateAfter[k].homeFace !== targetState[k].homeFace) return true;
  }
  return false;
}

export function generateDisguisedScramble(
  slotData: SlotAlgorithmData,
  sName: SlotName,
  aufMove: string,
  prefAlg: string,
  prevScramble?: string,
): string {
  const canonical = tokenizeMoves(combineSetupWithAuf(slotData.setup, aufMove));
  const canonicalStr = canonical.join(' ');
  const targetState = applyMoves(SOLVED, canonical);
  const forbidden = new Set([
    canonicalStr,
    simplifyMoves(invertMoves(tokenizeMoves(combineAlgWithAuf(slotData.algorithm, aufMove)))).join(' '),
    simplifyMoves(invertMoves(tokenizeMoves(combineAlgWithAuf(prefAlg, aufMove)))).join(' '),
  ]);
  const simpCanonical = simplifyMoves(canonical);
  const setupRoutes = [simpCanonical];
  for (const alt of slotData.alternatives || []) {
    const altSetup = simplifyMoves(tokenizeMoves(combineSetupWithAuf(invertMoves(tokenizeMoves(alt)).join(' '), aufMove)));
    if (altSetup.length && checkCandidateState(applyMoves(SOLVED, altSetup), targetState, sName, false)) {
      setupRoutes.push(altSetup);
    }
  }
  const routeHeads = new Set(setupRoutes.map(route => route[0]?.[0]));
  const matchingMixes = shuffleArray(LL_MIXES.filter(m => routeHeads.has(m.lastHead))).sort(
    (a, b) => a.moves.length - b.moves.length,
  );
  const otherMixes = shuffleArray(LL_MIXES.filter(m => !routeHeads.has(m.lastHead)))
    .sort((a, b) => a.moves.length - b.moves.length)
    .slice(0, 6);
  const mixesToTry = [...matchingMixes, ...otherMixes];
  const uOrder = ['', ...shuffleArray(['U', "U'", 'U2'])];
  const routeOrder = shuffleArray(setupRoutes).sort((a, b) => a.length - b.length);
  const seen = new Set<string>();
  const disguised: Array<{str: string; len: number}> = [];
  const fallback: Array<{str: string; len: number}> = [];
  for (const u1 of uOrder) {
    for (const mix of mixesToTry) {
      for (const route of routeOrder) {
        const raw = [...(u1 ? [u1] : []), ...mix.moves, ...route];
        const cand = simplifyMoves(raw);
        const str = cand.join(' ');
        if (!str || seen.has(str) || forbidden.has(str)) continue;
        seen.add(str);
        if (!checkCandidateState(applyMoves(SOLVED, cand), targetState, sName, true)) continue;
        const endsWithCanonical =
          cand.length >= canonical.length && cand.slice(cand.length - canonical.length).join(' ') === canonicalStr;
        if (endsWithCanonical) fallback.push({str, len: cand.length});
        else disguised.push({str, len: cand.length});
      }
    }
    if (disguised.length >= 4) break;
  }
  const pool = disguised.length > 0 ? disguised : fallback;
  if (!pool.length) return canonicalStr;
  pool.sort((a, b) => a.len - b.len);
  const minLen = pool[0].len;
  const tiedShortest = pool.filter(item => item.len <= (minLen <= 12 ? minLen + 1 : minLen));
  const shortPool = tiedShortest.length >= 2 ? tiedShortest : pool.slice(0, Math.min(3, pool.length));
  const freshPool = prevScramble && shortPool.some(item => item.str !== prevScramble)
    ? shortPool.filter(item => item.str !== prevScramble)
    : shortPool;
  return freshPool[Math.floor(Math.random() * freshPool.length)].str;
}

const SCRAMBLE_FACES = ['U', 'D', 'R', 'L', 'F', 'B'] as const;
const SCRAMBLE_AXIS: Record<string, number> = {U: 0, D: 0, R: 1, L: 1, F: 2, B: 2};
const SCRAMBLE_MODS = ['', "'", '2'] as const;

export function pickRandomAuf(enabled: boolean): string {
  if (!enabled) return '';
  const opts = ['', 'U', "U'", 'U2'];
  return opts[Math.floor(Math.random() * opts.length)];
}

export function generateFull3x3Scramble(prevScramble = '', length = 20): string {
  for (let attempt = 0; attempt < 5; attempt++) {
    const moves: string[] = [];
    let lastFace: string | null = null;
    let prevFace: string | null = null;
    while (moves.length < length) {
      const face = SCRAMBLE_FACES[Math.floor(Math.random() * SCRAMBLE_FACES.length)];
      if (face === lastFace) continue;
      if (lastFace && prevFace && SCRAMBLE_AXIS[face] === SCRAMBLE_AXIS[lastFace] && SCRAMBLE_AXIS[face] === SCRAMBLE_AXIS[prevFace]) {
        continue;
      }
      moves.push(face + SCRAMBLE_MODS[Math.floor(Math.random() * SCRAMBLE_MODS.length)]);
      prevFace = lastFace;
      lastFace = face;
    }
    const text = moves.join(' ');
    if (text !== prevScramble) return text;
  }
  return SCRAMBLE_FACES.map((f, i) => f + SCRAMBLE_MODS[i % 3]).join(' ');
}

export function pickRandomCaseSlot(
  scope: 'all' | 'front' | 'back',
  randomAuf: boolean,
  prev?: {caseNo: number; slot: SlotName},
): {caseNo: number; slot: SlotName; auf: string} {
  const pool: SlotName[] =
    scope === 'front' ? ['Front Right', 'Front Left'] : scope === 'back' ? ['Back Right', 'Back Left'] : SLOTS;
  for (let i = 0; i < 8; i++) {
    const c = F2L_CASES[Math.floor(Math.random() * F2L_CASES.length)];
    const s = pool[Math.floor(Math.random() * pool.length)];
    if (!prev || c.case !== prev.caseNo || s !== prev.slot) {
      return {caseNo: c.case, slot: s, auf: pickRandomAuf(randomAuf)};
    }
  }
  return {caseNo: F2L_CASES[0].case, slot: pool[0], auf: pickRandomAuf(randomAuf)};
}
