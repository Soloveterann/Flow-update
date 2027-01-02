import {F2L_CASES} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import type {HistoryEntry, SrsCardState, SrsQuality} from '../types';

export const DEFAULT_SRS_EASE = 2.5;
export const MIN_SRS_EASE = 1.3;
export const DEFAULT_SLOW_SOLVE_MS = 6000;
export const SLOW_SOLVE_MULTIPLIER = 1.25;
export const MIN_SOLVES_FOR_ADAPTIVE_THRESHOLD = 5;
export const MAX_SOLVES_FOR_ADAPTIVE_THRESHOLD = 12;
const DAY_MS = 86_400_000;

/**
 * Returns the average duration (ms) of up to the user's last 12 correct,
 * unassisted, unrevealed timed solves for the given core F2L case, or null
 * if fewer than 5 qualify. Legacy entries without `revealed` count as unrevealed.
 */
export function getCaseRecentTimedAverageMs(
  history: HistoryEntry[] | undefined,
  caseNo: number,
): number | null {
  if (!Array.isArray(history) || history.length === 0) return null;
  const recent: number[] = [];
  for (let i = history.length - 1; i >= 0 && recent.length < MAX_SOLVES_FOR_ADAPTIVE_THRESHOLD; i -= 1) {
    const entry = history[i];
    if (
      !entry ||
      entry.case !== caseNo ||
      entry.result !== 'correct' ||
      entry.revealed === true
    ) {
      continue;
    }
    if (typeof entry.durationMs === 'number' && Number.isFinite(entry.durationMs) && entry.durationMs > 0) {
      recent.push(entry.durationMs);
    }
  }
  if (recent.length < MIN_SOLVES_FOR_ADAPTIVE_THRESHOLD) return null;
  const sum = recent.reduce((acc, ms) => acc + ms, 0);
  return Math.round(sum / recent.length);
}

/**
 * Returns the adaptive slow-solve threshold (ms) for a case:
 * 1.25x the user's average over up to their last 12 correct, unassisted,
 * unrevealed timed solves, or 6000ms fallback until 5 qualify.
 */
export function getCaseSlowThresholdMs(
  history: HistoryEntry[] | undefined,
  caseNo: number,
): number {
  const avg = getCaseRecentTimedAverageMs(history, caseNo);
  if (avg === null) return DEFAULT_SLOW_SOLVE_MS;
  return Math.round(avg * SLOW_SOLVE_MULTIPLIER);
}

/** Maps an attempt outcome into an SM-2 recall quality rating (1, 3, 4, or 5). */
export function qualityFromAttempt(
  isCorrect: boolean,
  assisted = false,
  durationMs?: number | null,
  slowThresholdMs: number = DEFAULT_SLOW_SOLVE_MS,
): SrsQuality {
  if (!isCorrect) return 1;
  if (assisted) return 3;
  if (typeof durationMs === 'number' && durationMs > slowThresholdMs) return 4;
  return 5;
}

/** Updates (or initializes) a per-slot SM-2 card state given recall quality and timestamp. */
export function updateSrsCard(
  prev: SrsCardState | undefined,
  quality: SrsQuality,
  now: Date = new Date(),
): SrsCardState {
  const prevReps = prev?.reps ?? 0;
  const prevInterval = prev?.intervalDays ?? 0;
  const prevEase = typeof prev?.ease === 'number' && Number.isFinite(prev.ease) ? prev.ease : DEFAULT_SRS_EASE;

  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const nextEase = Number(Math.max(MIN_SRS_EASE, prevEase + delta).toFixed(3));

  let reps: number;
  let intervalDays: number;
  if (quality < 3) {
    reps = 0;
    intervalDays = 0;
  } else {
    reps = prevReps + 1;
    if (reps === 1) {
      intervalDays = 1;
    } else if (reps === 2) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(prevInterval * nextEase));
    }
  }

  const dueAt = new Date(now.getTime() + intervalDays * DAY_MS).toISOString();
  return {
    reps,
    intervalDays,
    ease: nextEase,
    dueAt,
    lastReviewedAt: now.toISOString(),
  };
}

/** Returns true when a tracked SM-2 card is due or overdue at `now`. */
export function isSrsDue(card: SrsCardState | undefined, now: Date = new Date()): boolean {
  if (!card) return false;
  const dueTime = new Date(card.dueAt).getTime();
  if (Number.isNaN(dueTime)) return false;
  return dueTime <= now.getTime();
}

/** Signed days overdue (>0 overdue, 0 due now, <0 days remaining). Null if untracked. */
export function dueDeltaDays(card: SrsCardState | undefined, now: Date = new Date()): number | null {
  if (!card) return null;
  const dueTime = new Date(card.dueAt).getTime();
  if (Number.isNaN(dueTime)) return null;
  return (now.getTime() - dueTime) / DAY_MS;
}

/** Counts total tracked case-slot pairs currently due for SM-2 review. */
export function countDueSlots(srs: Record<string, SrsCardState>, now: Date = new Date()): number {
  let count = 0;
  for (const key of Object.keys(srs)) {
    if (isSrsDue(srs[key], now)) count += 1;
  }
  return count;
}

/** Summarizes due and scheduled slot counts across the 164 case-slot pairs. */
export function summarizeSrsQueue(
  srs: Record<string, SrsCardState>,
  now: Date = new Date(),
): {dueSlots: number; dueCases: number[]; trackedSlots: number} {
  let dueSlots = 0;
  let trackedSlots = 0;
  const caseOverdue = new Map<number, number>();

  for (const c of F2L_CASES) {
    for (const slot of SLOTS) {
      const card = srs[makeSlotKey(c.case, slot)];
      if (!card) continue;
      trackedSlots += 1;
      const delta = dueDeltaDays(card, now);
      if (delta !== null && delta >= 0) {
        dueSlots += 1;
        caseOverdue.set(c.case, Math.max(caseOverdue.get(c.case) ?? 0, delta));
      }
    }
  }

  const dueCases = [...caseOverdue.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([caseNo]) => caseNo);

  return {dueSlots, dueCases, trackedSlots};
}

/** Validates and sanitizes an untrusted SRS map (from storage or backup JSON). */
export function normalizeSrsMap(raw: unknown): Record<string, SrsCardState> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, SrsCardState> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Partial<SrsCardState>;
    const reps = typeof item.reps === 'number' && Number.isFinite(item.reps) ? Math.max(0, Math.round(item.reps)) : 0;
    const intervalDays =
      typeof item.intervalDays === 'number' && Number.isFinite(item.intervalDays)
        ? Math.max(0, Math.round(item.intervalDays))
        : 0;
    const ease =
      typeof item.ease === 'number' && Number.isFinite(item.ease)
        ? Math.max(MIN_SRS_EASE, Math.min(4.0, item.ease))
        : DEFAULT_SRS_EASE;
    const dueMs = typeof item.dueAt === 'string' ? new Date(item.dueAt).getTime() : NaN;
    const revMs = typeof item.lastReviewedAt === 'string' ? new Date(item.lastReviewedAt).getTime() : NaN;
    if (Number.isNaN(dueMs)) continue;
    result[key] = {
      reps,
      intervalDays,
      ease,
      dueAt: new Date(dueMs).toISOString(),
      lastReviewedAt: Number.isNaN(revMs) ? new Date(dueMs).toISOString() : new Date(revMs).toISOString(),
    };
  }
  return result;
}
