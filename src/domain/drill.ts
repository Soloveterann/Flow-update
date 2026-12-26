import {
  applyMoves,
  createSolvedCube,
  getF2LVerificationData,
  invertMove,
  tokenizeMoves,
  type CubeStickerMap,
} from './cube';

/** Exact maximum possible element order in the entire 3x3x3 Rubik's Cube group. */
export const MAX_DRILL_CYCLE_REPS = 1260;

export const DRILL_MIN_REPS = 1;
export const DRILL_MAX_REPS = MAX_DRILL_CYCLE_REPS;
export const DRILL_CYCLE_PRESET_MULTIPLES = [2, 3, 5] as const;

export const DRILL_BASE_MOVE_MS = 580;
export const DRILL_MIN_MOVE_MS = 110;

export const DRILL_SPEED_MIN = 0.25;
export const DRILL_SPEED_MAX = 2.5;
export const DRILL_SPEED_STEP = 0.25;
export const DRILL_DEFAULT_SPEED = 1;

export type DrillStartState = 'solved' | 'case';

export interface DrillCycleResult {
  moves: string[];
  repsPerSet: number;
  exact: boolean;
}

export interface DrillRepPreset {
  multiple: number;
  reps: number;
}

/** Returns the exact inverse sequence of move tokens. */
export function invertMoveTokens(moves: string[]): string[] {
  return moves.slice().reverse().map(invertMove);
}

/**
 * Builds the starting base scramble for Drill mode:
 * - 'solved' starts from a fully solved cube.
 * - 'case' starts from the exact setup state matching `algorithm`.
 */
export function buildDrillBaseSequence(algorithm: string, startState: DrillStartState): string {
  if (startState === 'solved') return '';
  const moves = tokenizeMoves(algorithm);
  if (moves.length === 0) return '';
  return invertMoveTokens(moves).join(' ');
}

/**
 * Checks whether every Cross and F2L sticker (position & orientation) matches
 * the reference starting state under any of the 24 whole-cube rotations.
 */
export function isCrossAndF2LAtStart(
  state: CubeStickerMap,
  rotations: CubeStickerMap[],
  f2lKeys: string[],
  referenceState?: CubeStickerMap,
): boolean {
  for (let r = 0; r < rotations.length; r += 1) {
    const rot = rotations[r];
    let matches = true;
    for (let k = 0; k < f2lKeys.length; k += 1) {
      const key = f2lKeys[k];
      const cur = state[key];
      const rotEntry = rot[key];
      if (!cur || !rotEntry) {
        matches = false;
        break;
      }
      const ref = referenceState
        ? referenceState[`${rotEntry.homeFace}:${rotEntry.homeIndex}`]
        : rotEntry;
      if (!ref || cur.homeFace !== ref.homeFace || cur.homeIndex !== ref.homeIndex) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

/**
 * Checks whether every sticker currently belonging to a Cross or F2L piece
 * (including pairs temporarily sitting in the U layer in Case mode) matches
 * the reference starting state under any of the 24 whole-cube rotations.
 */
export function isCrossAndF2LPiecesAtStart(
  state: CubeStickerMap,
  referenceState: CubeStickerMap,
  rotations: CubeStickerMap[],
  f2lHomeKeySet: Set<string>,
  allKeys: string[],
): boolean {
  for (let r = 0; r < rotations.length; r += 1) {
    const rot = rotations[r];
    let matches = true;
    for (let k = 0; k < allKeys.length; k += 1) {
      const key = allKeys[k];
      const cur = state[key];
      const rotEntry = rot[key];
      if (!cur || !rotEntry) {
        matches = false;
        break;
      }
      const ref = referenceState[`${rotEntry.homeFace}:${rotEntry.homeIndex}`];
      if (!ref) {
        matches = false;
        break;
      }
      const refIsF2L = f2lHomeKeySet.has(`${ref.homeFace}:${ref.homeIndex}`);
      const curIsF2L = f2lHomeKeySet.has(`${cur.homeFace}:${cur.homeIndex}`);
      if (refIsF2L !== curIsF2L) {
        matches = false;
        break;
      }
      if (refIsF2L && (cur.homeFace !== ref.homeFace || cur.homeIndex !== ref.homeIndex)) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

/**
 * Simulates repeating `algorithm` from the chosen starting state ('solved' or 'case')
 * and returns the exact number of repetitions required until all Cross and F2L pieces
 * return to their starting positions and orientations (ignoring Last Layer pieces).
 */
export function calculateCrossF2LCycle(
  algorithm: string,
  startState: DrillStartState = 'solved',
  maxReps: number = MAX_DRILL_CYCLE_REPS,
): DrillCycleResult {
  const moves = tokenizeMoves(algorithm);
  if (moves.length === 0) {
    return {moves: [], repsPerSet: 1, exact: true};
  }

  const {rotations, f2lKeys} = getF2LVerificationData();
  const solved = createSolvedCube();
  const initial =
    startState === 'case' ? applyMoves(solved, invertMoveTokens(moves)) : solved;
  const limit = Math.max(1, Math.floor(maxReps));

  if (startState === 'case') {
    const f2lHomeKeySet = new Set(f2lKeys);
    const allKeys = Object.keys(solved);
    // Precompute only the active Cross & F2L piece sticker checks for each of the 24 rotations
    const rotatedTargets: Array<Array<{key: string; homeFace: string; homeIndex: number}>> =
      rotations.map(rot => {
        const entries: Array<{key: string; homeFace: string; homeIndex: number}> = [];
        for (let k = 0; k < allKeys.length; k += 1) {
          const key = allKeys[k];
          const rotEntry = rot[key];
          const ref = initial[`${rotEntry.homeFace}:${rotEntry.homeIndex}`];
          if (ref && f2lHomeKeySet.has(`${ref.homeFace}:${ref.homeIndex}`)) {
            entries.push({key, homeFace: ref.homeFace, homeIndex: ref.homeIndex});
          }
        }
        return entries;
      });

    let state = initial;
    for (let rep = 1; rep <= limit; rep += 1) {
      state = applyMoves(state, moves);
      for (let r = 0; r < rotatedTargets.length; r += 1) {
        const entries = rotatedTargets[r];
        let matches = true;
        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i];
          const cur = state[entry.key];
          if (!cur || cur.homeFace !== entry.homeFace || cur.homeIndex !== entry.homeIndex) {
            matches = false;
            break;
          }
        }
        if (matches) return {moves, repsPerSet: rep, exact: true};
      }
    }
    return {moves, repsPerSet: limit, exact: false};
  }

  let state = initial;
  for (let rep = 1; rep <= limit; rep += 1) {
    state = applyMoves(state, moves);
    if (isCrossAndF2LAtStart(state, rotations, f2lKeys)) {
      return {moves, repsPerSet: rep, exact: true};
    }
  }

  return {moves, repsPerSet: limit, exact: false};
}

/** Clamps a raw rep request cleanly to the supported range [1, 1260]. */
export function clampDrillReps(raw: number): number {
  if (!Number.isFinite(raw)) return DRILL_MIN_REPS;
  return Math.max(DRILL_MIN_REPS, Math.min(DRILL_MAX_REPS, Math.round(raw)));
}

/**
 * Rounds any requested rep count UP to the nearest full multiple of `cycleReps`
 * so the cube always returns cleanly to its starting state when the set ends.
 * Never exceeds `DRILL_MAX_REPS` while preserving an exact multiple.
 */
export function roundUpToCycleMultiple(requestedReps: number, cycleReps: number): number {
  const safeCycle = clampDrillReps(cycleReps);
  const safeReq = clampDrillReps(requestedReps);
  const maxMultiple = Math.max(1, Math.floor(DRILL_MAX_REPS / safeCycle));
  const desiredMultiple = Math.max(1, Math.ceil(safeReq / safeCycle));
  return Math.min(maxMultiple, desiredMultiple) * safeCycle;
}

/** Returns quick-pick full-cycle multiple presets (e.g. 2×, 3×, 5×) that fit within the rep cap. */
export function getDrillCyclePresets(cycleReps: number): DrillRepPreset[] {
  const safeCycle = clampDrillReps(cycleReps);
  const presets: DrillRepPreset[] = [];
  for (const multiple of DRILL_CYCLE_PRESET_MULTIPLES) {
    const reps = multiple * safeCycle;
    if (reps <= DRILL_MAX_REPS) {
      presets.push({multiple, reps});
    }
  }
  return presets;
}

/** Parses a free-form rep text input; returns null when empty or non-numeric. */
export function parseDrillRepsInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || parsed < DRILL_MIN_REPS) return null;
  return clampDrillReps(parsed);
}

/** Resolves the active cycle-aligned target rep count from an optional custom request. */
export function resolveDrillTargetReps(requestedReps: number | null, cycleReps: number): number {
  const safeCycle = clampDrillReps(cycleReps);
  if (requestedReps === null) return safeCycle;
  return roundUpToCycleMultiple(requestedReps, safeCycle);
}

/**
 * Shared duration per cube turn in milliseconds at the chosen playback speed.
 * Used by both the 3D CubeStage animation loop and the hidden-cube fallback so
 * continuous playback matches identically in every view.
 */
export function getDrillMoveDurationMs(speed: number): number {
  const clamped = Math.max(DRILL_SPEED_MIN, Math.min(DRILL_SPEED_MAX, speed));
  return Math.max(DRILL_MIN_MOVE_MS, Math.round(DRILL_BASE_MOVE_MS / clamped));
}

/** Multiplier applied to 180° half-turns so constant-speed rotation stays visually readable. */
export const DRILL_HALF_TURN_FACTOR = 1.45;

/**
 * Returns the exact duration in milliseconds for a single move token at `speed`,
 * scaling 180° half-turns proportionally so quarter- and half-turns move at a consistent feel.
 */
export function getDrillTokenDurationMs(token: string, speed: number): number {
  const base = getDrillMoveDurationMs(speed);
  const isHalfTurn = /2'?$/.test(token.trim());
  return isHalfTurn ? Math.round(base * DRILL_HALF_TURN_FACTOR) : base;
}

export type MoveFaceGroup = 'R' | 'L' | 'U' | 'F' | 'D' | 'B' | 'rot';

export const MOVE_FACE_COLORS: Record<MoveFaceGroup, string> = {
  R: '#0ea5e9',
  L: '#10b981',
  U: '#f59e0b',
  F: '#f43f5e',
  D: '#14b8a6',
  B: '#8b5cf6',
  rot: '#6366f1',
};

/** Maps any standard cube move token to a semantic face-group accent for faster reading. */
export function getMoveFaceGroup(token: string): MoveFaceGroup {
  const first = token.trim().charAt(0);
  if (first === 'R' || first === 'r') return 'R';
  if (first === 'L' || first === 'l') return 'L';
  if (first === 'U' || first === 'u') return 'U';
  if (first === 'F' || first === 'f') return 'F';
  if (first === 'D' || first === 'd') return 'D';
  if (first === 'B' || first === 'b') return 'B';
  return 'rot';
}

/** Default lead fraction (0 = immediate crisp snap turn; highlight fires on completion). */
export const DRILL_LEAD_FRACTION = 0;

/**
 * Snap-aligned quartic ease-out used in Drill mode:
 * - Launches immediately and snaps squarely into 90°/180° alignment.
 * - Optional `leadFraction` stays supported for explicit hold calculations.
 */
export function easeSnapTurn(
  linearProgress: number,
  leadFraction: number = DRILL_LEAD_FRACTION,
): number {
  const t = Math.min(1, Math.max(0, linearProgress));
  const lead = Math.min(0.6, Math.max(0, leadFraction));
  if (lead > 0 && t <= lead) return 0;
  const u = (t - lead) / Math.max(0.001, 1 - lead);
  return 1 - (1 - u) ** 4;
}

/**
 * Symmetric smooth easing retained for continuous math utilities and tests.
 */
export function easeContinuousTurn(linearProgress: number): number {
  const t = Math.min(1, Math.max(0, linearProgress));
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

let drillAudioCtx: AudioContext | null = null;

/** Plays a subtle procedural Web Audio tick cue on drill move highlights (no external assets). */
export function playDrillTick(isRepStart: boolean): void {
  if (typeof window === 'undefined') return;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtor) return;
  try {
    if (!drillAudioCtx) {
      drillAudioCtx = new AudioCtor();
    }
    if (drillAudioCtx.state === 'suspended') {
      void drillAudioCtx.resume();
    }
    const now = drillAudioCtx.currentTime;
    const osc = drillAudioCtx.createOscillator();
    const gain = drillAudioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isRepStart ? 920 : 620, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(isRepStart ? 0.14 : 0.08, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
    osc.connect(gain);
    gain.connect(drillAudioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  } catch {
    // Ignore audio initialization failures cleanly
  }
}

/** Formats playback speed cleanly for display (e.g. "1×", "1.5×"). */
export function formatDrillSpeed(speed: number): string {
  return `${speed.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}×`;
}
