import {F2L_CASES} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import type {HistoryEntry, SrsCardState} from '../types';
import {dueDeltaDays} from './srs';

/** Default reps per day that count as hitting the daily goal. */
export const DEFAULT_DAILY_GOAL = 20;
export const DAILY_GOAL = DEFAULT_DAILY_GOAL;

export function clampDailyGoal(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_DAILY_GOAL;
  return Math.max(5, Math.min(200, Math.round(value)));
}

const DAY_MS = 86_400_000;

/** Local-calendar day key, e.g. "2026-12-13". */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Number of graded attempts per local day. */
export function countsByDay(history: HistoryEntry[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of history) {
    const t = new Date(item.at);
    if (Number.isNaN(t.getTime())) continue;
    const key = dayKey(t);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}

/** Combines Practice graded attempts and Drill reps keyed by local YYYY-MM-DD day. */
export function combinedCountsByDay(
  history: HistoryEntry[],
  drillRepsByDay?: Record<string, number>,
): Map<string, number> {
  const map = countsByDay(history);
  if (drillRepsByDay) {
    for (const [key, rawCount] of Object.entries(drillRepsByDay)) {
      if (typeof rawCount !== 'number' || !Number.isFinite(rawCount) || rawCount <= 0) continue;
      const count = Math.floor(rawCount);
      map.set(key, (map.get(key) ?? 0) + count);
    }
  }
  return map;
}

/** Counts how many SM-2 slot cards are currently due or overdue for review. */
export function countDueReviewSlots(
  srs: Record<string, SrsCardState> | undefined,
  now: Date = new Date(),
): number {
  if (!srs) return 0;
  let due = 0;
  for (const card of Object.values(srs)) {
    const delta = dueDeltaDays(card, now);
    if (delta !== null && delta >= 0) due += 1;
  }
  return due;
}

export interface TodayActivitySummary {
  practiceReps: number;
  drillReps: number;
  totalReps: number;
  goal: number;
  pct: number;
  streak: StreakInfo;
}

/** Summarizes today's Practice + Drill reps against daily goal and combined streak. */
export function getTodayActivity(
  history: HistoryEntry[],
  drillRepsByDay: Record<string, number> | undefined,
  dailyGoal: number,
  now: Date = new Date(),
): TodayActivitySummary {
  const todayKey = dayKey(now);
  const practiceCounts = countsByDay(history);
  const practiceReps = practiceCounts.get(todayKey) ?? 0;
  const rawDrill = drillRepsByDay?.[todayKey];
  const drillReps = typeof rawDrill === 'number' && Number.isFinite(rawDrill) && rawDrill > 0 ? Math.floor(rawDrill) : 0;
  const totalReps = practiceReps + drillReps;
  const goal = clampDailyGoal(dailyGoal);
  const pct = Math.min(100, Math.round((totalReps / goal) * 100));
  const combined = combinedCountsByDay(history, drillRepsByDay);
  const streak = computeStreak(combined, now);
  return {practiceReps, drillReps, totalReps, goal, pct, streak};
}


export interface StreakInfo {
  current: number;
  best: number;
  activeToday: boolean;
}

/** Consecutive practice days. Today not practised yet does not break the streak. */
export function computeStreak(counts: Map<string, number>, now: Date = new Date()): StreakInfo {
  const today = startOfDay(now);
  const activeToday = (counts.get(dayKey(today)) ?? 0) > 0;

  let current = 0;
  let cursor = activeToday ? today : new Date(today.getTime() - DAY_MS);
  while ((counts.get(dayKey(cursor)) ?? 0) > 0) {
    current += 1;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
  }

  const days = [...counts.keys()].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const key of days) {
    const [y, m, d] = key.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    run = prev && Math.round((date.getTime() - prev.getTime()) / DAY_MS) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = date;
  }

  return {current, best: Math.max(best, current), activeToday};
}

export interface DayCell {
  key: string;
  date: Date;
  count: number;
  future: boolean;
}

/** Calendar grid of `weeks` columns (Mon→Sun rows), ending with the current week. */
export function buildHeatmap(counts: Map<string, number>, weeks: number, now: Date = new Date()): DayCell[][] {
  const today = startOfDay(now);
  const mondayOffset = (today.getDay() + 6) % 7;
  const thisMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset);
  const columns: DayCell[][] = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const col: DayCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const date = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - w * 7 + d);
      const key = dayKey(date);
      col.push({key, date, count: counts.get(key) ?? 0, future: date.getTime() > today.getTime()});
    }
    columns.push(col);
  }
  return columns;
}

/** Last 7 days (oldest first) with counts, for sparklines. */
export function lastSevenDays(counts: Map<string, number>, now: Date = new Date()): DayCell[] {
  const today = startOfDay(now);
  return Array.from({length: 7}, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
    const key = dayKey(date);
    return {key, date, count: counts.get(key) ?? 0, future: false};
  });
}

export interface WeakCase {
  caseNo: number;
  score: number;
  misses: number;
  attempts: number;
  dueSlots: number;
}

/**
 * SM-2 spaced repetition first: cases with due/overdue slots lead the queue,
 * ordered by overdue urgency and due-slot count, followed by recent misses,
 * unmastered slots, and staleness. Always returns up to `limit` cases.
 */
export function pickReviewCases(
  history: HistoryEntry[],
  mastered: Record<string, boolean>,
  limit = 8,
  now: Date = new Date(),
  srs: Record<string, SrsCardState> = {},
): WeakCase[] {
  const stats = new Map<number, {misses: number; attempts: number; lastAt: number}>();
  for (const item of history) {
    const at = new Date(item.at).getTime();
    if (Number.isNaN(at)) continue;
    const s = stats.get(item.case) ?? {misses: 0, attempts: 0, lastAt: 0};
    s.attempts += 1;
    if (item.result !== 'correct') {
      const ageDays = (now.getTime() - at) / DAY_MS;
      s.misses += ageDays < 7 ? 1 : 0.4;
    }
    s.lastAt = Math.max(s.lastAt, at);
    stats.set(item.case, s);
  }

  const scored = F2L_CASES.map(c => {
    const s = stats.get(c.case);
    const unmastered = SLOTS.filter(slot => !mastered[makeSlotKey(c.case, slot)]).length;
    let dueSlots = 0;
    let maxOverdue = 0;
    let earliestScheduled: number | null = null;

    for (const slot of SLOTS) {
      const delta = dueDeltaDays(srs[makeSlotKey(c.case, slot)], now);
      if (delta === null) continue;
      if (delta >= 0) {
        dueSlots += 1;
        maxOverdue = Math.max(maxOverdue, delta);
      } else {
        earliestScheduled = earliestScheduled === null ? -delta : Math.min(earliestScheduled, -delta);
      }
    }

    const missRate = s && s.attempts ? s.misses / s.attempts : 0;
    const staleDays = s ? (now.getTime() - s.lastAt) / DAY_MS : 30;
    const srsBoost = dueSlots > 0 ? 100 + dueSlots * 15 + Math.min(maxOverdue, 14) * 4 : 0;
    const deferredPenalty = dueSlots === 0 && earliestScheduled !== null ? Math.min(earliestScheduled, 7) * 0.25 : 0;
    const score =
      srsBoost +
      missRate * 6 +
      (s?.misses ?? 0) * 0.8 +
      unmastered * 0.6 +
      Math.min(staleDays, 30) * 0.05 -
      deferredPenalty;

    return {
      caseNo: c.case,
      score,
      misses: Math.round(s?.misses ?? 0),
      attempts: s?.attempts ?? 0,
      dueSlots,
    };
  });

  return scored.sort((a, b) => b.score - a.score || a.caseNo - b.caseNo).slice(0, limit);
}
