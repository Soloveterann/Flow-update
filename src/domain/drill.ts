import type {DrillPrefs, DrillQueueItem, SlotName} from '../types';
import {SLOTS} from '../data/slots';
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
export const DRILL_MPS_BASE_MS = 1000;
export const DRILL_MIN_MOVE_MS = 100;

export const DRILL_SPEED_MIN = 0.5;
export const DRILL_SPEED_MAX = 10;
export const DRILL_SPEED_STEP = 0.5;
export const DRILL_DEFAULT_SPEED = 2;

export const DRILL_PUSH_LIMIT_STEP_RATIO = 0.1;
export const DRILL_COUNTDOWN_SECONDS = 3;
export const DRILL_AUTO_NEXT_BEAT_MS = 650;

export const VIEWER_SPEED_MIN = 0.25;
export const VIEWER_SPEED_MAX = 2.5;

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

/** Clamps a drill speed in moves per second to [0.5, 10], rounded to 0.1 MPS. */
export function clampDrillMps(raw: number): number {
  if (!Number.isFinite(raw)) return DRILL_DEFAULT_SPEED;
  const clamped = Math.max(DRILL_SPEED_MIN, Math.min(DRILL_SPEED_MAX, raw));
  return Math.round(clamped * 10) / 10;
}

/**
 * Raises speed by 10% after a clean set or lowers it by 10% after an unclean set,
 * rounded to 0.1 MPS and clamped to [0.5, 10].
 */
export function adjustDrillSpeedPercent(speed: number, clean: boolean): number {
  const safe = clampDrillMps(speed);
  const factor = clean ? 1 + DRILL_PUSH_LIMIT_STEP_RATIO : 1 - DRILL_PUSH_LIMIT_STEP_RATIO;
  return clampDrillMps(safe * factor);
}

/**
 * Duration per quarter-turn in milliseconds for a drill speed in moves per second (MPS).
 * 0.5 MPS = 2000 ms, 1 MPS = 1000 ms, 10 MPS = 100 ms (matches `DRILL_MIN_MOVE_MS`).
 */
export function getDrillMoveDurationMs(mps: number): number {
  const safe = Number.isFinite(mps) ? Math.max(DRILL_SPEED_MIN, Math.min(DRILL_SPEED_MAX, mps)) : DRILL_DEFAULT_SPEED;
  return Math.max(DRILL_MIN_MOVE_MS, Math.round(DRILL_MPS_BASE_MS / safe));
}

/** Multiplier applied to 180° half-turns so constant-speed rotation stays visually readable. */
export const DRILL_HALF_TURN_FACTOR = 1.45;

/**
 * Returns the exact duration in milliseconds for a single move token at `mps`,
 * scaling 180° half-turns proportionally so quarter- and half-turns move at a consistent feel.
 */
export function getDrillTokenDurationMs(token: string, mps: number): number {
  const base = getDrillMoveDurationMs(mps);
  const isHalfTurn = /2'?$/.test(token.trim());
  return isHalfTurn ? Math.round(base * DRILL_HALF_TURN_FACTOR) : base;
}

/** Duration per quarter-turn for multiplier-based viewers (Case Detail & Notation Guide). */
export function getMultiplierMoveDurationMs(multiplier: number): number {
  const safe = Number.isFinite(multiplier)
    ? Math.max(VIEWER_SPEED_MIN, Math.min(VIEWER_SPEED_MAX, multiplier))
    : 1;
  return Math.max(DRILL_MIN_MOVE_MS, Math.round(DRILL_BASE_MOVE_MS / safe));
}

/** Token duration for multiplier-based viewers (Case Detail & Notation Guide). */
export function getMultiplierTokenDurationMs(token: string, multiplier: number): number {
  const base = getMultiplierMoveDurationMs(multiplier);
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

/** Formats drill speed cleanly in moves per second (e.g. "2 MPS", "4.5 MPS", "10 MPS"). */
export function formatDrillSpeed(speed: number): string {
  const rounded = clampDrillMps(speed);
  return `${rounded.toFixed(1).replace(/\.0$/, '')} MPS`;
}

/** Sanitizes a persisted map of exact algorithm string -> fastest clean speed (MPS). */
export function sanitizeDrillBestSpeeds(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const algKey = key.trim();
    if (!algKey || typeof val !== 'number' || !Number.isFinite(val) || val <= 0) continue;
    result[algKey] = clampDrillMps(val);
  }
  return result;
}

/** Updates a best-speed map only when the new clean speed beats the existing record. */
export function applyDrillBestSpeed(
  prev: Record<string, number> | undefined,
  alg: string,
  mps: number,
): {next: Record<string, number>; isNewBest: boolean; bestMps: number} {
  const algKey = alg.trim();
  const safeSpeed = clampDrillMps(mps);
  const currentMap = prev ?? {};
  if (!algKey) {
    return {next: currentMap, isNewBest: false, bestMps: safeSpeed};
  }
  const existing = currentMap[algKey];
  if (typeof existing === 'number' && Number.isFinite(existing) && existing >= safeSpeed) {
    return {next: currentMap, isNewBest: false, bestMps: existing};
  }
  return {
    next: {...currentMap, [algKey]: safeSpeed},
    isNewBest: true,
    bestMps: safeSpeed,
  };
}

export const DEFAULT_DRILL_PREFS: DrillPrefs = {
  speed: DRILL_DEFAULT_SPEED,
  pushMyLimit: false,
  loopSets: false,
  tickSound: false,
};

/**
 * Tracks the lowest speed used during an active drill set so mid-set slider
 * drops are respected and mid-set bumps cannot inflate a clean record.
 */
export function trackLowestSetSpeed(currentLowest: number | null, speed: number): number {
  const safe = clampDrillMps(speed);
  if (currentLowest === null || !Number.isFinite(currentLowest)) return safe;
  return Math.min(clampDrillMps(currentLowest), safe);
}

/**
 * Computes the starting speed for an algorithm:
 * - If it has a saved clean best, start at 80% of that best (clamped to 0.5–10 MPS).
 * - Otherwise start at the user's remembered speed (clamped to 0.5–10 MPS).
 */
export function resolveDrillStartSpeed(
  bestMps: number | null | undefined,
  rememberedSpeed: number,
): number {
  if (typeof bestMps === 'number' && Number.isFinite(bestMps) && bestMps > 0) {
    return clampDrillMps(bestMps * 0.8);
  }
  return clampDrillMps(rememberedSpeed);
}

/** Sanitizes persisted Drill preferences (speed, Push my limit, Loop sets, tick sound). */
export function sanitizeDrillPrefs(raw: unknown): DrillPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {...DEFAULT_DRILL_PREFS};
  }
  const rec = raw as Record<string, unknown>;
  return {
    speed: typeof rec.speed === 'number' && Number.isFinite(rec.speed) ? clampDrillMps(rec.speed) : DRILL_DEFAULT_SPEED,
    ...(rec.ghostMode === true ? {ghostMode: true} : {}),
    ...(Array.isArray(rec.reviewKeys) ? {
      reviewKeys: rec.reviewKeys.filter((k): k is string => typeof k === 'string' && k.length < 100).slice(0, 380),
    } : {}),
    pushMyLimit: typeof rec.pushMyLimit === 'boolean' ? rec.pushMyLimit : DEFAULT_DRILL_PREFS.pushMyLimit,
    loopSets: typeof rec.loopSets === 'boolean' ? rec.loopSets : DEFAULT_DRILL_PREFS.loopSets,
    tickSound: typeof rec.tickSound === 'boolean' ? rec.tickSound : DEFAULT_DRILL_PREFS.tickSound,
  };
}

const VALID_DRILL_SLOTS = new Set<string>(SLOTS);

/** Sanitizes a persisted Drill queue list. */
export function sanitizeDrillQueue(raw: unknown): DrillQueueItem[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: DrillQueueItem[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const itemKey = typeof rec.itemKey === 'string' ? rec.itemKey.trim() : '';
    const alg = typeof rec.alg === 'string' ? rec.alg.trim() : '';
    const label = typeof rec.label === 'string' ? rec.label.trim() : '';
    const slot = typeof rec.slot === 'string' && VALID_DRILL_SLOTS.has(rec.slot) ? (rec.slot as SlotName) : null;
    if (!itemKey || !alg || !label || !slot) continue;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `dq-${i}-${itemKey}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    cleaned.push({id, itemKey, label, slot, alg});
  }
  return cleaned;
}

/** Creates a new unique queue item. */
export function createDrillQueueItem(params: {
  itemKey: string;
  label: string;
  slot: SlotName;
  alg: string;
}): DrillQueueItem {
  const uniqueSuffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id: `dq-${uniqueSuffix}`,
    itemKey: params.itemKey.trim(),
    label: params.label.trim(),
    slot: params.slot,
    alg: params.alg.trim(),
  };
}

/** Returns a new queue array with the item at `fromIndex` moved to `toIndex`. */
export function reorderDrillQueue(
  queue: DrillQueueItem[],
  fromIndex: number,
  toIndex: number,
): DrillQueueItem[] {
  if (
    fromIndex < 0 ||
    fromIndex >= queue.length ||
    toIndex < 0 ||
    toIndex >= queue.length ||
    fromIndex === toIndex
  ) {
    return queue;
  }
  const next = queue.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/** Removes the queue item matching `id`. */
export function removeDrillQueueItem(queue: DrillQueueItem[], id: string): DrillQueueItem[] {
  return queue.filter(entry => entry.id !== id);
}

/** Threshold below which a saved drill best speed is considered slow for Home Next up. */
export const SLOW_DRILL_BEST_THRESHOLD_MPS = 3;

/** Sanitizes a persisted map of exact algorithm string -> cumulative drill reps. */
export function sanitizeDrillTotalReps(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const algKey = key.trim();
    if (!algKey || typeof val !== 'number' || !Number.isFinite(val)) continue;
    const count = Math.floor(val);
    if (count > 0) result[algKey] = count;
  }
  return result;
}

/** Adds completed drill reps to the exact trimmed algorithm key. */
export function addDrillReps(
  prev: Record<string, number> | undefined,
  alg: string,
  reps: number,
): Record<string, number> {
  const algKey = alg.trim();
  const delta = Math.floor(reps);
  const current = prev ?? {};
  if (!algKey || !Number.isFinite(delta) || delta <= 0) return current;
  return {
    ...current,
    [algKey]: (current[algKey] ?? 0) + delta,
  };
}

/** Returns the sum of all recorded cumulative drill reps across algorithms. */
export function sumDrillTotalReps(map: Record<string, number> | undefined): number {
  if (!map) return 0;
  let total = 0;
  for (const val of Object.values(map)) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      total += Math.floor(val);
    }
  }
  return total;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Sanitizes a persisted map of local YYYY-MM-DD day key -> completed drill reps. */
export function sanitizeDrillRepsByDay(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const k = key.trim();
    if (!DAY_KEY_RE.test(k) || typeof val !== 'number' || !Number.isFinite(val)) continue;
    const count = Math.floor(val);
    if (count > 0) result[k] = count;
  }
  return result;
}

/** Adds completed drill reps to the given local calendar date (defaults to today). */
export function addDrillRepsByDay(
  prev: Record<string, number> | undefined,
  reps: number,
  date: Date = new Date(),
): Record<string, number> {
  const delta = Math.floor(reps);
  const current = prev ?? {};
  if (!Number.isFinite(delta) || delta <= 0) return current;
  const key = localDayKey(date);
  return {
    ...current,
    [key]: (current[key] ?? 0) + delta,
  };
}

export const DRILL_NEW_BEST_FLARE_KEY = 'f2lDrillNewBestFlareAt';

/** Records a pending one-shot flare signal so the Home 4D core bursts on next visit. */
export function markDrillNewBestFlare(timestamp: number = Date.now()): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(DRILL_NEW_BEST_FLARE_KEY, String(timestamp));
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

/** Consumes and clears the pending new-best flare signal (returns true at most once per best). */
export function consumeDrillNewBestFlare(): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false;
    const raw = sessionStorage.getItem(DRILL_NEW_BEST_FLARE_KEY);
    if (!raw) return false;
    sessionStorage.removeItem(DRILL_NEW_BEST_FLARE_KEY);
    return true;
  } catch {
    return false;
  }
}

