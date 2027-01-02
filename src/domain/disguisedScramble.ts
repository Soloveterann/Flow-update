import {applyMoves, createSolvedCube, invertMove, tokenizeMoves, verifyF2LStatus} from './cube';

export interface DisguisedScrambleResult {
  scramble: string;
  method: 'solver' | 'fallback';
  sourceSetup: string;
}

export interface KPatternPieceGroup {
  pieces: number[];
  orientation: number[];
  orientationMod?: number[];
}

export interface CubePatternData {
  CORNERS: KPatternPieceGroup;
  EDGES: KPatternPieceGroup;
  CENTERS: KPatternPieceGroup;
}

// Last-Layer (U-layer) home piece IDs in cubing's standard 3x3x3 kpuzzle definition.
// Corners 0..3 = U-layer corners, 4..7 = D-layer corners.
// Edges 0..3 = U-layer edges, 4..7 = D-layer cross edges, 8..11 = E-slice edges.
const U_LAYER_CORNER_IDS = new Set([0, 1, 2, 3]);
const U_LAYER_EDGE_IDS = new Set([0, 1, 2, 3]);
const U_LAYER_POSITIONS = [0, 1, 2, 3];

const FACES_INDEX_MAP: Record<string, number> = {U: 0, L: 1, F: 2, R: 3, B: 4, D: 5};
const DEFAULT_CENTERS = [0, 1, 2, 3, 4, 5];

function applyCenterRotation(centers: number[], rot: 'x' | 'y' | 'z'): number[] {
  const [U, L, F, R, B, D] = centers;
  if (rot === 'y') return [U, F, R, B, L, D];
  if (rot === 'x') return [F, L, D, R, U, B];
  return [L, D, F, U, B, R]; // z
}

// Cached map from a center permutation key (e.g. "0,4,1,2,3,5") to the rotation sequence
// that, when prepended to `setup`, cancels `setup`'s center shift back to [0,1,2,3,4,5].
let centerResetMap: Map<string, string> | null = null;

function getCenterResetMap(): Map<string, string> {
  if (centerResetMap) return centerResetMap;
  const map = new Map<string, string>();
  const queue: Array<{centers: number[]; seq: string[]}> = [{centers: [...DEFAULT_CENTERS], seq: []}];
  map.set(DEFAULT_CENTERS.join(','), '');

  const rotTokens: Array<{tok: string; axis: 'x' | 'y' | 'z'; reps: number}> = [
    {tok: 'y', axis: 'y', reps: 1},
    {tok: "y'", axis: 'y', reps: 3},
    {tok: 'y2', axis: 'y', reps: 2},
    {tok: 'x', axis: 'x', reps: 1},
    {tok: "x'", axis: 'x', reps: 3},
    {tok: 'x2', axis: 'x', reps: 2},
    {tok: 'z', axis: 'z', reps: 1},
    {tok: "z'", axis: 'z', reps: 3},
    {tok: 'z2', axis: 'z', reps: 2},
  ];

  while (queue.length > 0 && map.size < 24) {
    const cur = queue.shift()!;
    for (const r of rotTokens) {
      let next = cur.centers;
      for (let i = 0; i < r.reps; i += 1) next = applyCenterRotation(next, r.axis);
      const key = next.join(',');
      if (!map.has(key)) {
        const nextSeq = [...cur.seq, r.tok];
        map.set(key, nextSeq.join(' '));
        queue.push({centers: next, seq: nextSeq});
      }
    }
  }

  centerResetMap = map;
  return map;
}

/**
 * Returns the shortest whole-cube rotation sequence `rot` such that applying
 * `rot + setup` to a solved cube leaves CENTERS at [0,1,2,3,4,5].
 */
export function findCenterResetRotation(centers: readonly number[]): string {
  const key = centers.join(',');
  if (key === DEFAULT_CENTERS.join(',')) return '';
  const invMap = getCenterResetMap();
  const rotToReach = invMap.get(key);
  if (!rotToReach) return '';
  // If `rotToReach` maps [0..5] -> `centers`, its inverse maps `centers` -> [0..5].
  return invertSequence(rotToReach);
}

export function normalizeMoveSeq(seq: string): string {
  return tokenizeMoves(seq)
    .map(tok => (tok.endsWith("2'") ? `${tok.slice(0, -1)}` : tok))
    .join(' ');
}

export function invertSequence(seq: string): string {
  const tokens = tokenizeMoves(seq);
  return tokens
    .slice()
    .reverse()
    .map(invertMove)
    .join(' ');
}

function stripLeadingTrailingU(tokens: string[]): string[] {
  let start = 0;
  let end = tokens.length;
  while (start < end && /^U/.test(tokens[start])) start += 1;
  while (end > start && /^U/.test(tokens[end - 1])) end -= 1;
  return tokens.slice(start, end);
}

/**
 * Returns true if `candidate` is the direct inverse of `alg` (either exact or
 * differing only by leading/trailing U adjustments).
 */
export function isInverseSequence(candidate: string, alg: string): boolean {
  const candTokens = tokenizeMoves(candidate);
  const invTokens = tokenizeMoves(invertSequence(alg));
  if (candTokens.length === 0 || invTokens.length === 0) return false;
  if (candTokens.join(' ') === invTokens.join(' ')) return true;
  const strippedCand = stripLeadingTrailingU(candTokens).join(' ');
  const strippedInv = stripLeadingTrailingU(invTokens).join(' ');
  return strippedCand.length > 0 && strippedCand === strippedInv;
}

function countInversions(arr: number[]): number {
  let inv = 0;
  for (let i = 0; i < arr.length; i += 1) {
    for (let j = i + 1; j < arr.length; j += 1) {
      if (arr[i] > arr[j]) inv += 1;
    }
  }
  return inv;
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function permutationParity(orig: number[], next: number[]): number {
  const idxMap = new Map<number, number>();
  orig.forEach((val, idx) => idxMap.set(val, idx));
  const mapped = next.map(val => idxMap.get(val) ?? 0);
  return countInversions(mapped) % 2;
}

/**
 * Randomizes ONLY free Last-Layer pieces (pieces whose home is the U layer AND
 * which currently sit in a U-layer position).
 *
 * Cross pieces, solved F2L pairs, and unsolved F2L pair pieces stay at their
 * EXACT original positions and orientations.
 *
 * Preserves full cube solvability:
 *  - Corner perm parity + edge perm parity is always EVEN.
 *  - Sum of corner twist deltas ≡ 0 (mod 3).
 *  - Sum of edge flip deltas ≡ 0 (mod 2).
 */
export function randomizeFreeLastLayer(
  input: CubePatternData,
  rng: () => number = Math.random,
): CubePatternData {
  const corners = {
    pieces: [...input.CORNERS.pieces],
    orientation: [...input.CORNERS.orientation],
  };
  const edges = {
    pieces: [...input.EDGES.pieces],
    orientation: [...input.EDGES.orientation],
  };
  const centers = {
    pieces: [...input.CENTERS.pieces],
    orientation: [...input.CENTERS.orientation],
    ...(input.CENTERS.orientationMod ? {orientationMod: [...input.CENTERS.orientationMod]} : {}),
  };

  // Identify free U-layer slots holding true Last-Layer pieces (never F2L or cross pieces)
  const freeCornerSlots = U_LAYER_POSITIONS.filter(pos => U_LAYER_CORNER_IDS.has(corners.pieces[pos]));
  const freeEdgeSlots = U_LAYER_POSITIONS.filter(pos => U_LAYER_EDGE_IDS.has(edges.pieces[pos]));

  const origCornerOrder = freeCornerSlots.map(pos => corners.pieces[pos]);
  const origEdgeOrder = freeEdgeSlots.map(pos => edges.pieces[pos]);

  let nextCornerOrder = [...origCornerOrder];
  let nextEdgeOrder = [...origEdgeOrder];

  if (freeCornerSlots.length >= 2) {
    shuffleInPlace(nextCornerOrder, rng);
  }
  if (freeEdgeSlots.length >= 2) {
    shuffleInPlace(nextEdgeOrder, rng);
  }

  // Enforce matching permutation parity so total cube parity stays even.
  const cParity = freeCornerSlots.length >= 2 ? permutationParity(origCornerOrder, nextCornerOrder) : 0;
  const eParity = freeEdgeSlots.length >= 2 ? permutationParity(origEdgeOrder, nextEdgeOrder) : 0;
  if (cParity !== eParity) {
    if (freeEdgeSlots.length >= 2) {
      [nextEdgeOrder[0], nextEdgeOrder[1]] = [nextEdgeOrder[1], nextEdgeOrder[0]];
    } else if (freeCornerSlots.length >= 2) {
      [nextCornerOrder[0], nextCornerOrder[1]] = [nextCornerOrder[1], nextCornerOrder[0]];
    }
  }

  freeCornerSlots.forEach((pos, idx) => {
    corners.pieces[pos] = nextCornerOrder[idx];
  });
  freeEdgeSlots.forEach((pos, idx) => {
    edges.pieces[pos] = nextEdgeOrder[idx];
  });

  // Apply valid corner twist deltas summing to 0 mod 3 exclusively on free LL corners.
  if (freeCornerSlots.length >= 2) {
    let deltaSum = 0;
    const twists: number[] = freeCornerSlots.map((_, idx) => {
      if (idx === freeCornerSlots.length - 1) {
        return (3 - (deltaSum % 3)) % 3;
      }
      const d = Math.floor(rng() * 3);
      deltaSum += d;
      return d;
    });
    // Guarantee at least one visible LL change when orientation was unchanged
    const sameOrder =
      nextCornerOrder.every((v, i) => v === origCornerOrder[i]) &&
      nextEdgeOrder.every((v, i) => v === origEdgeOrder[i]);
    const allTwistsZero = twists.every(t => t === 0);
    const finalTwists: number[] =
      sameOrder && allTwistsZero
        ? freeCornerSlots.map((_, idx) => (idx === 0 ? 1 : idx === freeCornerSlots.length - 1 ? 2 : 0))
        : twists;
    freeCornerSlots.forEach((pos, idx) => {
      corners.orientation[pos] = (corners.orientation[pos] + finalTwists[idx]) % 3;
    });
  }

  // Apply valid edge flip deltas summing to 0 mod 2 exclusively on free LL edges.
  if (freeEdgeSlots.length >= 2) {
    let flipSum = 0;
    const flips: number[] = freeEdgeSlots.map((_, idx) => {
      if (idx === freeEdgeSlots.length - 1) {
        return flipSum % 2;
      }
      const f = Math.floor(rng() * 2);
      flipSum += f;
      return f;
    });
    freeEdgeSlots.forEach((pos, idx) => {
      edges.orientation[pos] = (edges.orientation[pos] + flips[idx]) % 2;
    });
  }

  return {CORNERS: corners, EDGES: edges, CENTERS: centers};
}

// Sanity helper exporting face indices for tests/debugging.
export function getCenterLabels(): Record<string, number> {
  return {...FACES_INDEX_MAP};
}

/**
 * Clones patternData deeply (including orientationMod metadata) so constructing
 * a KPattern never shares or mutates kpuzzle's cached default pattern.
 */
export function clonePatternData(input: CubePatternData): CubePatternData {
  return {
    CORNERS: {
      pieces: [...input.CORNERS.pieces],
      orientation: [...input.CORNERS.orientation],
    },
    EDGES: {
      pieces: [...input.EDGES.pieces],
      orientation: [...input.EDGES.orientation],
    },
    CENTERS: {
      pieces: [...input.CENTERS.pieces],
      orientation: [...input.CENTERS.orientation],
      ...(input.CENTERS.orientationMod
        ? {orientationMod: [...input.CENTERS.orientationMod]}
        : {orientationMod: [1, 1, 1, 1, 1, 1]}),
    },
  };
}

/**
 * Verifies that `candidate` preserves every cross edge, every F2L corner,
 * and every F2L edge (any piece with home ID >= 4 or position >= 4) identically
 * to `canonical`, ensuring no unaffected F2L slots are ever disturbed.
 */
export function preservesUnaffectedF2LAndCross(
  canonical: CubePatternData,
  candidate: CubePatternData,
): boolean {
  for (let pos = 0; pos < 8; pos += 1) {
    const piece = canonical.CORNERS.pieces[pos];
    if (piece >= 4 || pos >= 4) {
      if (candidate.CORNERS.pieces[pos] !== piece) return false;
      if (candidate.CORNERS.orientation[pos] !== canonical.CORNERS.orientation[pos]) return false;
    }
  }
  for (let pos = 0; pos < 12; pos += 1) {
    const piece = canonical.EDGES.pieces[pos];
    if (piece >= 4 || pos >= 4) {
      if (candidate.EDGES.pieces[pos] !== piece) return false;
      if (candidate.EDGES.orientation[pos] !== canonical.EDGES.orientation[pos]) return false;
    }
  }
  return true;
}

/**
 * Constructs a brand-new isolated KPattern without mutating kpuzzle.defaultPattern().
 */
export function buildIsolatedPattern(
  kpuzzle: import('cubing/kpuzzle').KPuzzle,
  KPatternCtor: typeof import('cubing/kpuzzle').KPattern,
  data: CubePatternData,
): import('cubing/kpuzzle').KPattern {
  return new KPatternCtor(kpuzzle, clonePatternData(data) as unknown as import('cubing/kpuzzle').KPatternData);
}

type YRotation = 'y' | "y'" | 'y2';

const Y_REMAP_TABLES: Record<YRotation, Record<string, [string, boolean]>> = {
  y: {
    U: ['U', false], D: ['D', false], u: ['u', false], d: ['d', false], y: ['y', false], E: ['E', false],
    R: ['F', false], F: ['L', false], L: ['B', false], B: ['R', false],
    r: ['f', false], f: ['l', false], l: ['b', false], b: ['r', false],
    M: ['S', true], S: ['M', false], x: ['z', true], z: ['x', false],
  },
  "y'": {
    U: ['U', false], D: ['D', false], u: ['u', false], d: ['d', false], y: ['y', false], E: ['E', false],
    R: ['B', false], B: ['L', false], L: ['F', false], F: ['R', false],
    r: ['b', false], b: ['l', false], l: ['f', false], f: ['r', false],
    M: ['S', false], S: ['M', true], x: ['z', false], z: ['x', true],
  },
  y2: {
    U: ['U', false], D: ['D', false], u: ['u', false], d: ['d', false], y: ['y', false], E: ['E', false],
    R: ['L', false], L: ['R', false], F: ['B', false], B: ['F', false],
    r: ['l', false], l: ['r', false], f: ['b', false], b: ['f', false],
    M: ['M', true], S: ['S', true], x: ['x', true], z: ['z', true],
  },
};

function flipMoveSuffix(suffix: string): string {
  if (suffix === '') return "'";
  if (suffix === "'") return '';
  return suffix;
}

function remapMoveForY(token: string, rot: YRotation): string {
  const face = token[0];
  const suffix = token.slice(1);
  const mapped = Y_REMAP_TABLES[rot][face];
  if (!mapped) return token;
  return mapped[0] + (mapped[1] ? flipMoveSuffix(suffix) : suffix);
}

function cubeStatesIdentical(seqA: string, seqB: string): boolean {
  const a = applyMoves(createSolvedCube(), tokenizeMoves(seqA));
  const b = applyMoves(createSolvedCube(), tokenizeMoves(seqB));
  for (const key of Object.keys(a)) {
    if (a[key].homeFace !== b[key].homeFace || a[key].homeIndex !== b[key].homeIndex) {
      return false;
    }
  }
  return true;
}

/**
 * Pure TypeScript fallback disguise used only if the Web Worker solver is unavailable
 * or times out. Uses face-remapped y/y'/y2 conjugation so the resulting cube state is
 * identical to `setup` while breaking direct inverse readability.
 */
export function buildFallbackDisguisedScramble(
  setup: string,
  alg: string,
  rng: () => number = Math.random,
): string {
  const cleanSetup = normalizeMoveSeq(setup);
  if (!isInverseSequence(cleanSetup, alg)) {
    return cleanSetup;
  }

  const rotations: YRotation[] = ['y', "y'", 'y2'];
  shuffleInPlace(rotations, rng);
  const tokens = tokenizeMoves(cleanSetup);

  for (const rot of rotations) {
    const inv = rot === 'y' ? "y'" : rot === "y'" ? 'y' : 'y2';
    const remapped = tokens.map(tok => remapMoveForY(tok, rot));
    const candidate = normalizeMoveSeq([rot, ...remapped, inv].join(' '));
    if (
      !isInverseSequence(candidate, alg) &&
      cubeStatesIdentical(cleanSetup, candidate) &&
      verifyF2LStatus(candidate, alg) !== 'invalid'
    ) {
      return candidate;
    }
  }

  return cleanSetup;
}

const scrambleCache = new Map<string, DisguisedScrambleResult>();
const inflightMap = new Map<string, Promise<DisguisedScrambleResult>>();

const SOLVER_TIMEOUT_MS = 5000;

let kpuzzlePromise: Promise<{
  kpuzzle: import('cubing/kpuzzle').KPuzzle;
  KPatternCtor: typeof import('cubing/kpuzzle').KPattern;
}> | null = null;

async function getKPuzzleBundle() {
  if (!kpuzzlePromise) {
    kpuzzlePromise = Promise.all([import('cubing/puzzles'), import('cubing/kpuzzle')]).then(
      async ([{cube3x3x3}, {KPattern}]) => ({
        kpuzzle: await cube3x3x3.kpuzzle(),
        KPatternCtor: KPattern,
      }),
    );
  }
  return kpuzzlePromise;
}

async function runSolverWithTimeout(pattern: import('cubing/kpuzzle').KPattern): Promise<string> {
  const {experimentalSolve3x3x3IgnoringCenters} = await import('cubing/search');
  let timer: number | undefined;
  try {
    const result = await Promise.race([
      experimentalSolve3x3x3IgnoringCenters(pattern),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('Solver timeout')), SOLVER_TIMEOUT_MS);
      }),
    ]);
    return normalizeMoveSeq(result.invert().toString());
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

export function getCachedDisguisedScramble(cacheKey: string): DisguisedScrambleResult | null {
  return scrambleCache.get(cacheKey) ?? null;
}

export function clearDisguisedScrambleCache(): void {
  scrambleCache.clear();
  inflightMap.clear();
}

/**
 * Generates a disguised, non-inverse scramble for an F2L case setup.
 * Randomizes the free Last Layer pieces while keeping the cross, solved slots,
 * and target F2L pair 100% identical, then solves via `cubing/search` so the
 * resulting <U,R,F,D,L,B> scramble never resembles the inverse of the solution.
 */
export function generateDisguisedScramble(
  setup: string,
  alg: string,
  cacheKey: string,
): Promise<DisguisedScrambleResult> {
  const cached = scrambleCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const pending = inflightMap.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<DisguisedScrambleResult> => {
    const cleanSetup = normalizeMoveSeq(setup);
    try {
      const {kpuzzle, KPatternCtor} = await getKPuzzleBundle();
      const basePattern = kpuzzle.defaultPattern().applyAlg(cleanSetup);
      const resetRot = findCenterResetRotation(basePattern.patternData.CENTERS.pieces);
      const canonical = resetRot
        ? kpuzzle.defaultPattern().applyAlg(`${resetRot} ${cleanSetup}`)
        : basePattern;
      const canonicalData = canonical.patternData as unknown as CubePatternData;

      // Try up to 2 randomized LL states in the rare case a short scramble matches the inverse.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const randomizedData = randomizeFreeLastLayer(canonicalData);
        const targetPattern = buildIsolatedPattern(kpuzzle, KPatternCtor, randomizedData);

        const scramble = await runSolverWithTimeout(targetPattern);
        if (!scramble || isInverseSequence(scramble, alg)) continue;

        // Verify the generated scramble leaves the cross and all unaffected F2L slots intact.
        const applied = kpuzzle.defaultPattern().applyAlg(scramble);
        if (
          preservesUnaffectedF2LAndCross(
            canonicalData,
            applied.patternData as unknown as CubePatternData,
          )
        ) {
          const result: DisguisedScrambleResult = {
            scramble,
            method: 'solver',
            sourceSetup: cleanSetup,
          };
          scrambleCache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fall through to pure-TS non-inverse disguise fallback
    }

    const fallback: DisguisedScrambleResult = {
      scramble: buildFallbackDisguisedScramble(cleanSetup, alg),
      method: 'fallback',
      sourceSetup: cleanSetup,
    };
    scrambleCache.set(cacheKey, fallback);
    return fallback;
  })().finally(() => {
    inflightMap.delete(cacheKey);
  });

  inflightMap.set(cacheKey, task);
  return task;
}
