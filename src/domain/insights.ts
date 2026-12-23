import {F2L_CASES} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import type {AppState, CoachingLogEntry, HistoryEntry, SlotName} from '../types';
import {computeEfficiencyStats} from './coach';

export type DataSourceKind = 'measured' | 'manual' | 'calculated' | 'estimate';

export interface CoachingInsight {
  id: string;
  title: string;
  detail: string;
  evidence: string;
  source: DataSourceKind;
  priority: number;
  actionLabel?: string;
  actionCases?: number[];
  actionSlot?: SlotName;
  openCaseNo?: number;
}

export interface SolveConsistencyStats {
  count: number;
  bestMs: number | null;
  worstMs: number | null;
  meanMs: number | null;
  medianMs: number | null;
  stdDevMs: number | null;
  ao5Ms: number | null;
  ao12Ms: number | null;
}

export interface CategoryStatRow {
  group: string;
  totalCases: number;
  learnedCount: number;
  masteredCases: number;
  attempts: number;
  correct: number;
  accuracyPct: number | null;
  avgMs: number | null;
}

export interface CoachingActivitySummary {
  totalEntries: number;
  crossPlus1Count: number;
  crossPlus1NoPausePct: number | null;
  pairPlanningCount: number;
  deductionCount: number;
  deductionAccuracyPct: number | null;
  recallCount: number;
  recallSuccessPct: number | null;
  lessonsCompletedCount: number;
}

const DAY_MS = 86_400_000;

/** WCA-style trimmed average of the most recent `windowSize` solves (drops best 1 and worst 1). */
export function computeTrimmedAverage(values: number[], windowSize: number): number | null {
  if (values.length < windowSize) return null;
  const slice = values.slice(-windowSize).slice().sort((a, b) => a - b);
  const trimmed = slice.slice(1, slice.length - 1);
  if (!trimmed.length) return null;
  return Math.round(trimmed.reduce((s, v) => s + v, 0) / trimmed.length);
}

export function computeSolveConsistency(history: HistoryEntry[], fallbackElapsed: number[] = []): SolveConsistencyStats {
  const fromHistory = history
    .map(h => h.durationMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const times = fromHistory.length ? fromHistory : fallbackElapsed.filter(v => Number.isFinite(v) && v > 0);
  const count = times.length;
  if (count === 0) {
    return {
      count: 0,
      bestMs: null,
      worstMs: null,
      meanMs: null,
      medianMs: null,
      stdDevMs: null,
      ao5Ms: null,
      ao12Ms: null,
    };
  }
  const sorted = times.slice().sort((a, b) => a - b);
  const bestMs = sorted[0];
  const worstMs = sorted[sorted.length - 1];
  const meanMs = Math.round(times.reduce((s, v) => s + v, 0) / count);
  const mid = Math.floor(count / 2);
  const medianMs = count % 2 === 1 ? Math.round(sorted[mid]) : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  const variance = times.reduce((s, v) => s + (v - meanMs) ** 2, 0) / count;
  const stdDevMs = count >= 2 ? Math.round(Math.sqrt(variance)) : null;

  return {
    count,
    bestMs,
    worstMs,
    meanMs,
    medianMs,
    stdDevMs,
    ao5Ms: computeTrimmedAverage(times, 5),
    ao12Ms: computeTrimmedAverage(times, 12),
  };
}

export function computeCategoryStats(state: AppState): CategoryStatRow[] {
  const groupByCase = new Map<number, string>();
  const groupsOrder: string[] = [];
  for (const c of F2L_CASES) {
    groupByCase.set(c.case, c.group);
    if (!groupsOrder.includes(c.group)) groupsOrder.push(c.group);
  }

  const map = new Map<
    string,
    {totalCases: number; learnedCount: number; masteredCases: number; attempts: number; correct: number; times: number[]}
  >();
  for (const g of groupsOrder) {
    map.set(g, {totalCases: 0, learnedCount: 0, masteredCases: 0, attempts: 0, correct: 0, times: []});
  }

  for (const c of F2L_CASES) {
    const bucket = map.get(c.group)!;
    bucket.totalCases += 1;
    if (state.learnStatus[c.case] === 'Learned') bucket.learnedCount += 1;
    if (SLOTS.every(s => Boolean(state.practice.mastered[makeSlotKey(c.case, s)]))) bucket.masteredCases += 1;
  }

  for (const item of state.history || []) {
    const g = groupByCase.get(item.case);
    if (!g) continue;
    const bucket = map.get(g)!;
    bucket.attempts += 1;
    if (item.result === 'correct') bucket.correct += 1;
    if (typeof item.durationMs === 'number' && item.durationMs > 0) bucket.times.push(item.durationMs);
  }

  return groupsOrder.map(group => {
    const b = map.get(group)!;
    return {
      group,
      totalCases: b.totalCases,
      learnedCount: b.learnedCount,
      masteredCases: b.masteredCases,
      attempts: b.attempts,
      correct: b.correct,
      accuracyPct: b.attempts > 0 ? Math.round((b.correct / b.attempts) * 100) : null,
      avgMs: b.times.length > 0 ? Math.round(b.times.reduce((s, v) => s + v, 0) / b.times.length) : null,
    };
  });
}

export function computeCoachingActivitySummary(
  log: CoachingLogEntry[] = [],
  completedLessons: string[] = [],
): CoachingActivitySummary {
  const cross = log.filter(e => e.kind === 'cross-plus-1');
  const crossNoPause = cross.filter(e => e.paused === false).length;
  const pair = log.filter(e => e.kind === 'pair-planning');
  const ded = log.filter(e => e.kind === 'deduction');
  const dedOk = ded.filter(e => e.success === true).length;
  const rec = log.filter(e => e.kind === 'recall');
  const recOk = rec.filter(e => e.success === true && !e.revealed).length;

  return {
    totalEntries: log.length,
    crossPlus1Count: cross.length,
    crossPlus1NoPausePct: cross.length > 0 ? Math.round((crossNoPause / cross.length) * 100) : null,
    pairPlanningCount: pair.length,
    deductionCount: ded.length,
    deductionAccuracyPct: ded.length > 0 ? Math.round((dedOk / ded.length) * 100) : null,
    recallCount: rec.length,
    recallSuccessPct: rec.length > 0 ? Math.round((recOk / rec.length) * 100) : null,
    lessonsCompletedCount: completedLessons.length,
  };
}

/**
 * Generates concise, actionable coaching insights solely from real recorded user data.
 * Returns an empty array when there is not enough recorded history to support any claim.
 */
export function generateCoachingInsights(state: AppState, now: Date = new Date()): CoachingInsight[] {
  const insights: CoachingInsight[] = [];
  const history = state.history || [];

  // 1. Declining accuracy on recent vs older reps (requires >= 12 attempts)
  if (history.length >= 12) {
    const recent = history.slice(-10);
    const prior = history.slice(-20, -10);
    if (prior.length >= 5) {
      const recentAcc = recent.filter(h => h.result === 'correct').length / recent.length;
      const priorAcc = prior.filter(h => h.result === 'correct').length / prior.length;
      const diffPct = Math.round((recentAcc - priorAcc) * 100);
      if (diffPct <= -15) {
        const missedCases = Array.from(new Set(recent.filter(h => h.result !== 'correct').map(h => h.case))).slice(0, 6);
        insights.push({
          id: 'declining-accuracy',
          title: 'Recent accuracy dipped',
          detail: `Your last ${recent.length} reps were ${Math.round(recentAcc * 100)}% accurate compared with ${Math.round(priorAcc * 100)}% in the prior batch. Slow down and drill the cases you missed.`,
          evidence: `${Math.round(recentAcc * 100)}% vs ${Math.round(priorAcc * 100)}% (${diffPct}%)`,
          source: 'calculated',
          priority: 100,
          actionLabel: missedCases.length ? 'Drill recent misses' : undefined,
          actionCases: missedCases.length ? missedCases : undefined,
        });
      }
    }
  }

  // 2. Weakest slot angle (when >= 8 total attempts and a slot has >= 3 attempts & < 75% accuracy)
  const slotAgg = new Map<SlotName, {attempts: number; correct: number}>();
  for (const h of history) {
    const entry = slotAgg.get(h.slot) ?? {attempts: 0, correct: 0};
    entry.attempts += 1;
    if (h.result === 'correct') entry.correct += 1;
    slotAgg.set(h.slot, entry);
  }
  let weakestSlot: {slot: SlotName; acc: number; attempts: number} | null = null;
  for (const [slot, entry] of slotAgg.entries()) {
    if (entry.attempts < 3) continue;
    const acc = Math.round((entry.correct / entry.attempts) * 100);
    if (!weakestSlot || acc < weakestSlot.acc) {
      weakestSlot = {slot, acc, attempts: entry.attempts};
    }
  }
  if (weakestSlot && weakestSlot.acc < 75) {
    insights.push({
      id: 'weak-slot',
      title: `${weakestSlot.slot} needs focused reps`,
      detail: `Your lowest recorded accuracy by angle is ${weakestSlot.slot}. Practicing back or off-hand angles directly reduces mid-solve pauses.`,
      evidence: `${weakestSlot.acc}% across ${weakestSlot.attempts} graded reps`,
      source: 'calculated',
      priority: 90,
      actionLabel: `Drill ${weakestSlot.slot}`,
      actionSlot: weakestSlot.slot,
    });
  }

  // 3. Learned/mastered cases untouched for 14+ days
  const lastSeenByCase = new Map<number, number>();
  for (const h of history) {
    const t = Date.parse(h.at);
    if (Number.isNaN(t)) continue;
    lastSeenByCase.set(h.case, Math.max(lastSeenByCase.get(h.case) ?? 0, t));
  }
  const staleLearned: number[] = [];
  for (const c of F2L_CASES) {
    const isLearnedOrMastered =
      state.learnStatus[c.case] === 'Learned' ||
      SLOTS.some(s => Boolean(state.practice.mastered[makeSlotKey(c.case, s)]));
    if (!isLearnedOrMastered) continue;
    const lastSeen = lastSeenByCase.get(c.case);
    if (lastSeen && (now.getTime() - lastSeen) / DAY_MS >= 14) {
      staleLearned.push(c.case);
    }
  }
  if (staleLearned.length > 0) {
    insights.push({
      id: 'unpractised-learned',
      title: `${staleLearned.length} learned ${staleLearned.length === 1 ? 'case hasn’t' : 'cases haven’t'} been drilled recently`,
      detail: 'Quick maintenance reps keep recall automatic before recognition starts drifting.',
      evidence: `14+ days since last logged attempt (e.g. F2L-${staleLearned.slice(0, 3).join(', F2L-')})`,
      source: 'calculated',
      priority: 80,
      actionLabel: 'Review stale cases',
      actionCases: staleLearned.slice(0, 8),
    });
  }

  // 4. Slowest timed case -> suggest comparing alternative algorithms
  const timedByCase = new Map<number, number[]>();
  for (const h of history) {
    if (typeof h.durationMs !== 'number' || h.durationMs <= 0) continue;
    const list = timedByCase.get(h.case) ?? [];
    list.push(h.durationMs);
    timedByCase.set(h.case, list);
  }
  let slowest: {caseNo: number; avgMs: number; count: number} | null = null;
  for (const [caseNo, arr] of timedByCase.entries()) {
    if (arr.length < 2) continue;
    const avgMs = Math.round(arr.reduce((s, v) => s + v, 0) / arr.length);
    if (!slowest || avgMs > slowest.avgMs) slowest = {caseNo, avgMs, count: arr.length};
  }
  if (slowest) {
    insights.push({
      id: 'compare-slowest-case',
      title: `Compare alternatives for F2L-${slowest.caseNo}`,
      detail: 'Your slowest multi-attempt timed case is a great candidate to compare rotationless alternatives and comfort ratings.',
      evidence: `${(slowest.avgMs / 1000).toFixed(2)}s avg across ${slowest.count} timed attempts`,
      source: 'measured',
      priority: 70,
      actionLabel: `Open F2L-${slowest.caseNo}`,
      openCaseNo: slowest.caseNo,
    });
  }

  // 5. Efficiency / rotation rate insight
  const eff = computeEfficiencyStats(history);
  if (eff.totalTracked >= 5 && eff.avgRotations !== null && eff.avgRotations >= 0.6) {
    insights.push({
      id: 'high-rotations',
      title: 'Cube rotations are adding up',
      detail: 'Your preferred algorithms average over half a rotation per solve. Try filtering for rotationless alternatives on your most frequent cases.',
      evidence: `${eff.avgRotations.toFixed(2)} avg rotations · ${eff.rotationlessPct}% rotationless (${eff.totalTracked} reps)`,
      source: 'calculated',
      priority: 65,
    });
  }

  // 6. Recognition quiz feedback when answered >= 5
  if (state.recognitionStats.totalAnswered >= 5) {
    const acc = Math.round((state.recognitionStats.totalCorrect / state.recognitionStats.totalAnswered) * 100);
    if (acc < 80) {
      insights.push({
        id: 'recognition-accuracy',
        title: 'Recognition accuracy has room to climb',
        detail: 'Identifying cases accurately on sight comes before raw turning speed. Focus on corner/edge top-sticker patterns.',
        evidence: `${state.recognitionStats.totalCorrect}/${state.recognitionStats.totalAnswered} spotted (${acc}%) in Recognition Quiz`,
        source: 'measured',
        priority: 75,
      });
    }
  }

  // 7. Weakest F2L category with >= 4 attempts
  const categories = computeCategoryStats(state).filter(c => c.attempts >= 4 && c.accuracyPct !== null);
  categories.sort((a, b) => (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100));
  if (categories.length > 0 && (categories[0].accuracyPct ?? 100) < 80) {
    const weakest = categories[0];
    const groupCases = F2L_CASES.filter(c => c.group === weakest.group).map(c => c.case);
    insights.push({
      id: 'weak-category',
      title: `Focus category: ${weakest.group}`,
      detail: `This group currently has your lowest logged accuracy (${weakest.accuracyPct}%). Grouping similar setups builds pattern recognition faster.`,
      evidence: `${weakest.correct}/${weakest.attempts} correct in ${weakest.group}`,
      source: 'calculated',
      priority: 60,
      actionLabel: `Drill ${weakest.group}`,
      actionCases: groupCases.slice(0, 8),
    });
  }

  return insights.sort((a, b) => b.priority - a.priority).slice(0, 5);
}
