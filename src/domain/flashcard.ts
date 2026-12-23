import {F2L_CASES, getCaseByNumber} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import type {RecognitionStats, SlotName} from '../types';

export type FlashcardDeckSource = 'all' | 'learning' | 'due' | 'picked';
export type FlashcardExposureMs = 0 | 3000 | 1500;
export type FlashcardRoundLength = 10 | 20 | 0;
export type FlashcardSlotScope = 'all' | 'back';

export interface FlashcardConfig {
  source: FlashcardDeckSource;
  exposureMs: FlashcardExposureMs;
  roundLength: FlashcardRoundLength;
  slotScope: FlashcardSlotScope;
}

export interface FlashcardChoice {
  caseNo: number;
  name: string;
  group: string;
  algorithm: string;
}

export interface FlashcardAttemptRecord {
  caseNo: number;
  slot: SlotName;
  auf: string;
  pickedCase: number;
  correct: boolean;
  reactionMs: number;
  isNewPb: boolean;
}

export interface FlashcardSummary {
  attempts: number;
  correct: number;
  accuracyPct: number;
  roundPbMs: number | null;
  ao5Ms: number | null;
  missedCases: number[];
  durationMs: number;
}

export function getDefaultRecognitionStats(): RecognitionStats {
  return {
    totalAnswered: 0,
    totalCorrect: 0,
    bestReactionMs: null,
    recentReactionsMs: [],
    caseBestMs: {},
  };
}

export function normalizeRecognitionStats(raw: unknown): RecognitionStats {
  const defaults = getDefaultRecognitionStats();
  if (!raw || typeof raw !== 'object') return defaults;
  const input = raw as Partial<RecognitionStats>;
  const totalAnswered =
    typeof input.totalAnswered === 'number' && Number.isFinite(input.totalAnswered) && input.totalAnswered >= 0
      ? Math.round(input.totalAnswered)
      : 0;
  const totalCorrect =
    typeof input.totalCorrect === 'number' && Number.isFinite(input.totalCorrect) && input.totalCorrect >= 0
      ? Math.min(totalAnswered, Math.round(input.totalCorrect))
      : 0;
  const bestReactionMs =
    typeof input.bestReactionMs === 'number' && Number.isFinite(input.bestReactionMs) && input.bestReactionMs > 0
      ? Math.round(input.bestReactionMs)
      : null;
  const recentReactionsMs = Array.isArray(input.recentReactionsMs)
    ? input.recentReactionsMs
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
        .slice(-12)
        .map(v => Math.round(v))
    : [];
  const caseBestMs: Record<number, number> = {};
  if (input.caseBestMs && typeof input.caseBestMs === 'object') {
    for (const [k, v] of Object.entries(input.caseBestMs)) {
      const cNo = Number(k);
      if (Number.isInteger(cNo) && cNo >= 1 && cNo <= 41 && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        caseBestMs[cNo] = Math.round(v);
      }
    }
  }
  return {totalAnswered, totalCorrect, bestReactionMs, recentReactionsMs, caseBestMs};
}

/**
 * Computes WCA-style trimmed Average of 5 from the 5 most recent valid times:
 * drops the single fastest and single slowest solve and averages the remaining 3.
 */
export function computeWcaAo5(timesMs: number[]): number | null {
  const valid = timesMs.filter(t => typeof t === 'number' && Number.isFinite(t) && t > 0);
  if (valid.length < 5) return null;
  const last5 = valid.slice(-5).sort((a, b) => a - b);
  const middle3 = last5.slice(1, 4);
  return Math.round((middle3[0] + middle3[1] + middle3[2]) / 3);
}

export function formatLatencySec(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—';
  return `${(ms / 1000).toFixed(2)}s`;
}

function shuffleCopy<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildFlashcardDeck(poolCases: number[], roundLength: FlashcardRoundLength): number[] {
  const cleanPool = Array.from(new Set(poolCases.filter(c => Number.isInteger(c) && c >= 1 && c <= 41)));
  const source = cleanPool.length ? cleanPool : F2L_CASES.map(c => c.case);
  if (roundLength === 0) {
    return shuffleCopy(source);
  }
  const deck: number[] = [];
  let prevLast = 0;
  while (deck.length < roundLength) {
    const batch = shuffleCopy(source);
    if (batch.length > 1 && batch[0] === prevLast) {
      [batch[0], batch[1]] = [batch[1], batch[0]];
    }
    for (const cNo of batch) {
      if (deck.length >= roundLength) break;
      deck.push(cNo);
      prevLast = cNo;
    }
  }
  return deck;
}

export function pickFlashcardSlot(scope: FlashcardSlotScope): SlotName {
  const pool: readonly SlotName[] = scope === 'back' ? ['Back Left', 'Back Right'] : SLOTS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function buildDistractorChoices(
  targetCaseNo: number,
  slot: SlotName,
  preferred: Record<string, string>,
): FlashcardChoice[] {
  const target = getCaseByNumber(targetCaseNo);
  const sameGroup = shuffleCopy(F2L_CASES.filter(c => c.case !== targetCaseNo && c.group === target.group));
  const nearbyOthers = shuffleCopy(
    F2L_CASES.filter(c => c.case !== targetCaseNo && c.group !== target.group),
  ).sort((a, b) => Math.abs(a.case - targetCaseNo) - Math.abs(b.case - targetCaseNo));

  const distractors = [...sameGroup, ...nearbyOthers].slice(0, 3);
  const all = [target, ...distractors].map(c => ({
    caseNo: c.case,
    name: c.name,
    group: c.group,
    algorithm: preferred[makeSlotKey(c.case, slot)] || c.slots[slot].algorithm,
  }));
  return shuffleCopy(all);
}

export function applyRecognitionResult(
  prev: RecognitionStats,
  params: {caseNo: number; correct: boolean; reactionMs: number},
): {next: RecognitionStats; isNewPb: boolean; ao5Ms: number | null} {
  const ms = Math.max(50, Math.round(params.reactionMs));
  const totalAnswered = prev.totalAnswered + 1;
  const totalCorrect = prev.totalCorrect + (params.correct ? 1 : 0);

  let isNewPb = false;
  let bestReactionMs = prev.bestReactionMs;
  const recentReactionsMs = [...prev.recentReactionsMs];
  const caseBestMs = {...prev.caseBestMs};

  if (params.correct) {
    if (bestReactionMs === null || ms < bestReactionMs) {
      bestReactionMs = ms;
      isNewPb = true;
    }
    recentReactionsMs.push(ms);
    if (recentReactionsMs.length > 12) recentReactionsMs.splice(0, recentReactionsMs.length - 12);
    const prevCaseBest = caseBestMs[params.caseNo];
    if (prevCaseBest === undefined || ms < prevCaseBest) {
      caseBestMs[params.caseNo] = ms;
    }
  }

  const next: RecognitionStats = {
    totalAnswered,
    totalCorrect,
    bestReactionMs,
    recentReactionsMs,
    caseBestMs,
  };
  return {
    next,
    isNewPb,
    ao5Ms: computeWcaAo5(next.recentReactionsMs),
  };
}
