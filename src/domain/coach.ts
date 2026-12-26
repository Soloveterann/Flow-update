import {F2L_CASES, getCaseByNumber} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import type {AppState, HistoryEntry, SlotName} from '../types';
import {pickReviewCases} from './activity';
import {isRotationless, tokenizeMoves} from './cube';
import {formatDrillSpeed, SLOW_DRILL_BEST_THRESHOLD_MPS} from './drill';

/** Fixed pedagogical order for beginners: 3-move direct inserts, 4-move inserts, then basic setups. */
export const STARTER_TRACK_CASES = [4, 3, 1, 2, 5, 6, 7, 8] as const;

/** Beginners stay on the starter track until this many core cases are learned (unless skipped). */
export const STARTER_TRACK_THRESHOLD = 8;

/** Advanced F2L auto-reveals once a learner knows this chunk of the core 41 (always toggleable earlier). */
export const ADVANCED_UNLOCK_THRESHOLD = 20;

export function countCoreLearned(learnStatus: Record<number, string> | undefined): number {
  if (!learnStatus) return 0;
  let count = 0;
  for (const c of F2L_CASES) {
    if (learnStatus[c.case] === 'Learned') count += 1;
  }
  return count;
}

export function countCoreMastered(mastered: Record<string, boolean> | undefined): number {
  if (!mastered) return 0;
  let count = 0;
  for (const c of F2L_CASES) {
    if (SLOTS.every(s => !!mastered[makeSlotKey(c.case, s)])) count += 1;
  }
  return count;
}

export function countCaseMasteredSlots(mastered: Record<string, boolean> | undefined, caseNo: number): number {
  if (!mastered) return 0;
  let count = 0;
  for (const s of SLOTS) {
    if (mastered[makeSlotKey(caseNo, s)]) count += 1;
  }
  return count;
}

export function countAdvancedLearned(advancedLearnStatus: Record<string, string> | undefined): number {
  if (!advancedLearnStatus) return 0;
  return Object.values(advancedLearnStatus).filter(st => st === 'Learned').length;
}

export function isAdvancedCasesVisible(state: Pick<AppState, 'showAdvancedCases' | 'learnStatus'>): boolean {
  if (typeof state.showAdvancedCases === 'boolean') return state.showAdvancedCases;
  return countCoreLearned(state.learnStatus) >= ADVANCED_UNLOCK_THRESHOLD;
}

/** Counts whole-cube rotations (x, y, z) in an algorithm string, matching isRotationless(). */
export function countRotations(seq: string): number {
  const tokens = tokenizeMoves(seq);
  let count = 0;
  for (const tok of tokens) {
    if (/^[xyz](?:2'|2|')?$/i.test(tok)) count += 1;
  }
  return count;
}

export type AlgStyleTag = 'sledgehammer' | 'rotationless' | 'intuitive';

/** Lightweight style classification for alternative algorithm badges. */
export function classifyAlgStyle(alg: string, isPrimary: boolean): AlgStyleTag | null {
  const norm = alg.replace(/\s+/g, ' ').trim();
  if (/R' F R F'|F R' F' R|L F' L' F|F' L F L'/.test(norm)) {
    return 'sledgehammer';
  }
  if (isPrimary) return 'intuitive';
  if (isRotationless(norm)) return 'rotationless';
  return null;
}

export interface EfficiencyStats {
  totalTracked: number;
  avgRotations: number | null;
  rotationlessCount: number;
  rotationlessPct: number | null;
}

export function computeEfficiencyStats(history: HistoryEntry[] | undefined): EfficiencyStats {
  const rows = (history || []).filter(h => typeof h.rotations === 'number' && Number.isFinite(h.rotations));
  if (!rows.length) {
    return {
      totalTracked: 0,
      avgRotations: null,
      rotationlessCount: 0,
      rotationlessPct: null,
    };
  }
  let sum = 0;
  let zeroCount = 0;
  for (const r of rows) {
    const val = Math.max(0, r.rotations as number);
    sum += val;
    if (val === 0) zeroCount += 1;
  }
  return {
    totalTracked: rows.length,
    avgRotations: sum / rows.length,
    rotationlessCount: zeroCount,
    rotationlessPct: Math.round((zeroCount / rows.length) * 100),
  };
}

export interface NextUpRecommendation {
  kind: 'starter' | 'review' | 'slow-drill' | 'advanced' | 'complete';
  caseNo: number;
  advancedId?: string;
  title: string;
  group: string;
  slot: SlotName;
  reason: string;
  stepIndex?: number;
  totalSteps?: number;
  dueSlots?: number;
  misses?: number;
  slowDrillMps?: number;
  coreLearned: number;
  allCoreLearned: boolean;
}

export interface SlowDrillSuggestion {
  caseNo: number;
  slot: SlotName;
  alg: string;
  bestMps: number;
}

function buildAlgToCoreCaseIndex(
  state: Pick<AppState, 'preferred' | 'custom'>,
): Map<string, {caseNo: number; slot: SlotName}> {
  const algToCase = new Map<string, {caseNo: number; slot: SlotName}>();
  for (const c of F2L_CASES) {
    for (const slot of SLOTS) {
      const slotKey = makeSlotKey(c.case, slot);
      const preferredAlg = state.preferred?.[slotKey]?.trim();
      if (preferredAlg && !algToCase.has(preferredAlg)) {
        algToCase.set(preferredAlg, {caseNo: c.case, slot});
      }
      const slotInfo = c.slots[slot];
      const defaultAlg = slotInfo?.algorithm?.trim();
      if (defaultAlg && !algToCase.has(defaultAlg)) {
        algToCase.set(defaultAlg, {caseNo: c.case, slot});
      }
      for (const customAlg of state.custom?.[slotKey] || []) {
        const norm = customAlg.trim();
        if (norm && !algToCase.has(norm)) {
          algToCase.set(norm, {caseNo: c.case, slot});
        }
      }
      for (const altAlg of slotInfo?.alternatives || []) {
        const norm = altAlg.trim();
        if (norm && !algToCase.has(norm)) {
          algToCase.set(norm, {caseNo: c.case, slot});
        }
      }
    }
  }
  return algToCase;
}

/**
 * Finds the core case/slot with the lowest saved best drill speed strictly
 * below `thresholdMps` (default 3 MPS). Returns null if none qualify.
 */
export function findSlowestDrillCase(
  state: Pick<AppState, 'drillBestSpeeds' | 'preferred' | 'custom'>,
  thresholdMps: number = SLOW_DRILL_BEST_THRESHOLD_MPS,
): SlowDrillSuggestion | null {
  const bests = state.drillBestSpeeds;
  if (!bests) return null;

  const slowEntries = Object.entries(bests)
    .filter(
      ([alg, mps]) =>
        alg.trim().length > 0 &&
        typeof mps === 'number' &&
        Number.isFinite(mps) &&
        mps > 0 &&
        mps < thresholdMps,
    )
    .sort((a, b) => a[1] - b[1]);

  if (slowEntries.length === 0) return null;

  const algToCase = buildAlgToCoreCaseIndex(state);
  for (const [rawAlg, bestMps] of slowEntries) {
    const alg = rawAlg.trim();
    const match = algToCase.get(alg);
    if (match) {
      return {
        caseNo: match.caseNo,
        slot: match.slot,
        alg,
        bestMps,
      };
    }
  }

  return null;
}

export interface DrillBestEntry {
  alg: string;
  bestMps: number;
  caseNo: number | null;
  slot: SlotName | null;
  label: string;
}

export interface DrillBestsSummary {
  fastest: DrillBestEntry[];
  slowest: DrillBestEntry | null;
  totalCount: number;
}

/**
 * Summarizes saved clean drill bests into the top `fastestLimit` (default 3)
 * fastest entries and the slowest distinct entry (null if already in fastest).
 */
export function summarizeDrillBests(
  state: Pick<AppState, 'drillBestSpeeds' | 'preferred' | 'custom'>,
  fastestLimit = 3,
): DrillBestsSummary {
  const bests = state.drillBestSpeeds;
  if (!bests) return {fastest: [], slowest: null, totalCount: 0};

  const valid = Object.entries(bests)
    .filter(
      ([alg, mps]) =>
        alg.trim().length > 0 &&
        typeof mps === 'number' &&
        Number.isFinite(mps) &&
        mps > 0,
    )
    .map(([alg, bestMps]) => ({alg: alg.trim(), bestMps}))
    .sort((a, b) => b.bestMps - a.bestMps || a.alg.localeCompare(b.alg));

  if (valid.length === 0) return {fastest: [], slowest: null, totalCount: 0};

  const algToCase = buildAlgToCoreCaseIndex(state);
  const toEntry = ({alg, bestMps}: {alg: string; bestMps: number}): DrillBestEntry => {
    const match = algToCase.get(alg);
    if (match) {
      return {
        alg,
        bestMps,
        caseNo: match.caseNo,
        slot: match.slot,
        label: `F2L-${match.caseNo}`,
      };
    }
    return {
      alg,
      bestMps,
      caseNo: null,
      slot: null,
      label: alg.length > 18 ? `${alg.slice(0, 17)}…` : alg,
    };
  };

  const limit = Math.max(1, Math.floor(fastestLimit));
  const fastest = valid.slice(0, limit).map(toEntry);
  const slowest = valid.length > limit ? toEntry(valid[valid.length - 1]) : null;
  return {fastest, slowest, totalCount: valid.length};
}

export function computeNextUp(
  state: AppState,
  now: Date = new Date(),
  advancedCases: Array<{id: string; name: string; subgroup: string}> = [],
): NextUpRecommendation {
  const coreLearned = countCoreLearned(state.learnStatus);
  const allCoreLearned = coreLearned >= F2L_CASES.length;

  if (allCoreLearned) {
    const nextAdv = advancedCases.find(c => state.advancedLearnStatus?.[c.id] !== 'Learned') || advancedCases[0];
    if (nextAdv) {
      return {
        kind: 'advanced',
        caseNo: 1,
        advancedId: nextAdv.id,
        title: nextAdv.name,
        group: nextAdv.subgroup,
        slot: 'Front Right',
        reason: 'All 41 core cases learned — sharpen up with an advanced pair.',
        coreLearned,
        allCoreLearned: true,
      };
    }
    return {
      kind: 'complete',
      caseNo: 1,
      title: 'All 41 learned',
      group: 'Core Library Complete',
      slot: 'Front Right',
      reason: 'Keep sharpening your speed across all four slot angles.',
      coreLearned,
      allCoreLearned: true,
    };
  }

  if (!state.starterTrackSkipped && coreLearned < STARTER_TRACK_THRESHOLD) {
    const starterIndex = STARTER_TRACK_CASES.findIndex(cNo => state.learnStatus?.[cNo] !== 'Learned');
    if (starterIndex >= 0) {
      const cNo = STARTER_TRACK_CASES[starterIndex];
      const info = getCaseByNumber(cNo);
      return {
        kind: 'starter',
        caseNo: cNo,
        title: `F2L-${cNo}`,
        group: info.group,
        slot: 'Front Right',
        reason: `Starter track ${starterIndex + 1} of ${STARTER_TRACK_CASES.length} — one of the simplest inserts.`,
        stepIndex: starterIndex + 1,
        totalSteps: STARTER_TRACK_CASES.length,
        coreLearned,
        allCoreLearned: false,
      };
    }
  }

  const [top] = pickReviewCases(state.history || [], state.practice.mastered || {}, 1, now, state.srs || {});
  const cNo = top?.caseNo ?? 1;
  const info = getCaseByNumber(cNo);
  const dueSlots = top?.dueSlots ?? 0;
  const misses = top?.misses ?? 0;

  // Never override cases due for SM-2 review; otherwise suggest slowest drill best below 3 MPS.
  if (dueSlots === 0) {
    const slowDrill = findSlowestDrillCase(state, SLOW_DRILL_BEST_THRESHOLD_MPS);
    if (slowDrill) {
      const slowInfo = getCaseByNumber(slowDrill.caseNo);
      return {
        kind: 'slow-drill',
        caseNo: slowDrill.caseNo,
        title: `F2L-${slowDrill.caseNo}`,
        group: slowInfo.group,
        slot: slowDrill.slot,
        reason: `Slowest drill best (${formatDrillSpeed(slowDrill.bestMps)}) — under ${SLOW_DRILL_BEST_THRESHOLD_MPS} MPS.`,
        slowDrillMps: slowDrill.bestMps,
        coreLearned,
        allCoreLearned: false,
      };
    }
  }

  const unmasteredSlot =
    SLOTS.find(s => !state.practice.mastered?.[makeSlotKey(cNo, s)]) || 'Front Right';

  let reason = 'Good next case to lock in across every slot angle.';
  if (dueSlots > 0) {
    reason = `Due for review on ${dueSlots} slot angle${dueSlots === 1 ? '' : 's'}.`;
  } else if (misses > 0) {
    reason = `Recent miss${misses === 1 ? '' : 'es'} — worth another clean run.`;
  } else if (state.learnStatus?.[cNo] === 'Learning') {
    reason = 'Currently marked Learning — drill it to lock it in.';
  }

  return {
    kind: 'review',
    caseNo: cNo,
    title: `F2L-${cNo}`,
    group: info.group,
    slot: unmasteredSlot,
    reason,
    dueSlots,
    misses,
    coreLearned,
    allCoreLearned: false,
  };
}

/** Suggests the next case to drill after finishing a practice session. */
export function pickPostDrillRecommendation(
  state: AppState,
  justDrilledCases: number[],
  now: Date = new Date(),
): {caseNo: number; reason: string; group: string} {
  const excluded = new Set(justDrilledCases);
  const candidates = pickReviewCases(state.history || [], state.practice.mastered || {}, 10, now, state.srs || {});
  const next = candidates.find(c => !excluded.has(c.caseNo)) || candidates[0];
  const caseNo = next?.caseNo ?? 1;
  const info = getCaseByNumber(caseNo);
  const reason =
    next && next.dueSlots > 0
      ? `${next.dueSlots} slot${next.dueSlots === 1 ? '' : 's'} worth drilling next`
      : next && next.misses > 0
        ? `Picked from recent misses`
        : 'Next unmastered case in queue';
  return {caseNo, reason, group: info.group};
}
