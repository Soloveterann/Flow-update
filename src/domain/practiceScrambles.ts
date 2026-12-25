import {makeAdvancedSlotKey, makeSlotKey, SLOTS} from '../data/slots';
import type {AppState, AttemptResult, LearnStatus, PracticeOrder, SlotName} from '../types';
import {isSrsDue} from './srs';

export const PRACTICE_SCRAMBLES_URL = './assets/aistudio/f2l-case-scrambles_32dbcfff.json';

export type PracticeScope = 'all' | 'core' | 'advanced';

export type PracticeStatusFilter = 'all' | 'unlearned' | 'learning' | 'weak';

export interface RawPracticeScrambleRecord {
  category: 'F2L' | 'Advanced F2L' | string;
  subgroup: string;
  case: string | number;
  slot: SlotName;
  name: string;
  scramble_setup: string;
  solving_algorithm: string;
}

export interface RawPracticeScramblePayload {
  source?: string;
  retrieved?: string;
  description?: string;
  counts?: {
    standard: number;
    advanced: number;
    total: number;
  };
  records: RawPracticeScrambleRecord[];
}

export interface PracticeCaseItem {
  key: string;
  kind: 'core' | 'advanced';
  caseId: string;
  caseNo: number | null;
  label: string;
  subgroup: string;
  slot: SlotName;
  name: string;
  scrambleSetup: string;
  solvingAlgorithm: string;
}

export interface PracticeFilter {
  scope: PracticeScope;
  status: PracticeStatusFilter;
  subgroup: string;
  slots: SlotName[];
}

export interface PracticeAttemptItem {
  id?: string;
  itemKey: string;
  label: string;
  kind: 'core' | 'advanced';
  caseId: string;
  slot: SlotName;
  auf: string;
  result: AttemptResult;
  durationMs: number | null;
  revealed: boolean;
  at: number;
}

export interface PracticeStats {
  total: number;
  correct: number;
  assisted: number;
  incorrect: number;
  accuracyPct: number;
  timedCount: number;
  bestMs: number | null;
  avgMs: number | null;
  lastMs: number | null;
  ao5Ms: number | null;
}

export const ALL_SUBGROUPS_LABEL = 'All subgroups';

export const DEFAULT_PRACTICE_FILTER: PracticeFilter = {
  scope: 'all',
  status: 'all',
  subgroup: ALL_SUBGROUPS_LABEL,
  slots: [...SLOTS],
};

/**
 * Parses the raw case-scrambles JSON payload into normalized trainer items
 * covering all 41 Core F2L cases (164 setups) and 54 Advanced F2L cases (216 setups).
 */
export function buildPracticeDeckItems(payload: RawPracticeScramblePayload): PracticeCaseItem[] {
  const records = Array.isArray(payload?.records) ? payload.records : [];
  const items: PracticeCaseItem[] = [];

  for (const rec of records) {
    if (!rec || !SLOTS.includes(rec.slot)) continue;
    const scrambleSetup = typeof rec.scramble_setup === 'string' ? rec.scramble_setup.trim() : '';
    const solvingAlgorithm = typeof rec.solving_algorithm === 'string' ? rec.solving_algorithm.trim() : '';
    if (!scrambleSetup && !solvingAlgorithm) continue;

    if (rec.category === 'F2L') {
      const caseNo = Number(rec.case);
      if (!Number.isFinite(caseNo)) continue;
      const caseId = String(caseNo);
      items.push({
        key: makeSlotKey(caseNo, rec.slot),
        kind: 'core',
        caseId,
        caseNo,
        label: `F2L-${caseNo}`,
        subgroup: (rec.subgroup || 'Standard').trim(),
        slot: rec.slot,
        name: (rec.name || `F2L ${caseNo} - ${rec.slot}`).trim(),
        scrambleSetup,
        solvingAlgorithm,
      });
    } else if (rec.category === 'Advanced F2L') {
      const caseId = String(rec.case).trim();
      if (!caseId) continue;
      items.push({
        key: makeAdvancedSlotKey(caseId, rec.slot),
        kind: 'advanced',
        caseId,
        caseNo: null,
        label: `AF2L-${caseId}`,
        subgroup: (rec.subgroup || 'Advanced').trim(),
        slot: rec.slot,
        name: (rec.name || `AF2L ${caseId} - ${rec.slot}`).trim(),
        scrambleSetup,
        solvingAlgorithm,
      });
    }
  }

  return items;
}

export function getSubgroupOptions(items: PracticeCaseItem[], scope: PracticeScope): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of items) {
    if (scope !== 'all' && item.kind !== scope) continue;
    if (!seen.has(item.subgroup)) {
      seen.add(item.subgroup);
      ordered.push(item.subgroup);
    }
  }
  return [ALL_SUBGROUPS_LABEL, ...ordered];
}

export function getItemLearnStatus(
  item: PracticeCaseItem,
  state: Pick<AppState, 'learnStatus' | 'advancedLearnStatus'>,
): LearnStatus {
  if (item.kind === 'core' && item.caseNo !== null) {
    return state.learnStatus?.[item.caseNo] || 'Not Learned';
  }
  return state.advancedLearnStatus?.[item.caseId] || 'Not Learned';
}

function getLatestMissedSlotKeys(state: Pick<AppState, 'history'>): Set<string> {
  const latestBySlot = new Map<string, AttemptResult>();
  const history = Array.isArray(state.history) ? state.history : [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entry = history[i];
    if (!entry) continue;
    const key = makeSlotKey(entry.case, entry.slot);
    if (!latestBySlot.has(key)) {
      latestBySlot.set(key, entry.result);
    }
  }
  const missed = new Set<string>();
  for (const [key, result] of latestBySlot.entries()) {
    if (result !== 'correct') missed.add(key);
  }
  return missed;
}

export function filterPracticeItems(
  items: PracticeCaseItem[],
  filter: PracticeFilter,
  state: Pick<AppState, 'learnStatus' | 'advancedLearnStatus' | 'srs' | 'history' | 'practice'>,
  now: Date = new Date(),
): PracticeCaseItem[] {
  const allowedSlots = new Set<SlotName>(filter.slots.length > 0 ? filter.slots : SLOTS);
  const missedKeys = filter.status === 'weak' ? getLatestMissedSlotKeys(state) : null;
  const mastered = state.practice?.mastered || {};
  const srs = state.srs || {};

  return items.filter(item => {
    if (filter.scope !== 'all' && item.kind !== filter.scope) return false;
    if (!allowedSlots.has(item.slot)) return false;
    if (filter.subgroup !== ALL_SUBGROUPS_LABEL && item.subgroup !== filter.subgroup) return false;

    if (filter.status === 'all') return true;
    const learnStatus = getItemLearnStatus(item, state);
    if (filter.status === 'unlearned') return learnStatus === 'Not Learned';
    if (filter.status === 'learning') return learnStatus === 'Learning';

    // 'weak': SRS due/overdue, last attempt missed/assisted, or unmastered Learning case
    if (isSrsDue(srs[item.key], now)) return true;
    if (missedKeys?.has(item.key)) return true;
    if (!mastered[item.key] && learnStatus === 'Learning') return true;
    return false;
  });
}

export function resolvePracticeSolution(
  item: PracticeCaseItem,
  state: Pick<AppState, 'preferred'>,
): string {
  const preferred = state.preferred?.[item.key];
  if (typeof preferred === 'string' && preferred.trim().length > 0) {
    return preferred.trim();
  }
  return item.solvingAlgorithm;
}

export function buildShuffleOrder<T>(
  items: T[],
  order: PracticeOrder,
  rng: () => number = Math.random,
): T[] {
  const copy = [...items];
  if (order !== 'random') return copy;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—';
  const totalCentiseconds = Math.floor(ms / 10);
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  const csStr = String(centiseconds).padStart(2, '0');
  if (minutes > 0) {
    return `${minutes}:${String(seconds).padStart(2, '0')}.${csStr}`;
  }
  return `${seconds}.${csStr}s`;
}

export function computePracticeSessionStats(attempts: PracticeAttemptItem[]): PracticeStats {
  const total = attempts.length;
  let correct = 0;
  let assisted = 0;
  let incorrect = 0;
  const timed: number[] = [];

  for (const a of attempts) {
    if (a.result === 'correct') correct += 1;
    else if (a.result === 'assisted') assisted += 1;
    else incorrect += 1;

    if (typeof a.durationMs === 'number' && Number.isFinite(a.durationMs) && a.durationMs >= 0) {
      timed.push(a.durationMs);
    }
  }

  const accuracyPct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const bestMs = timed.length > 0 ? Math.min(...timed) : null;
  const avgMs = timed.length > 0 ? Math.round(timed.reduce((sum, n) => sum + n, 0) / timed.length) : null;
  const lastMs = timed.length > 0 ? timed[timed.length - 1] : null;

  let ao5Ms: number | null = null;
  if (timed.length >= 5) {
    const last5 = timed.slice(-5).sort((a, b) => a - b);
    ao5Ms = Math.round((last5[1] + last5[2] + last5[3]) / 3);
  }

  return {
    total,
    correct,
    assisted,
    incorrect,
    accuracyPct,
    timedCount: timed.length,
    bestMs,
    avgMs,
    lastMs,
    ao5Ms,
  };
}

let cachedItems: PracticeCaseItem[] | null = null;
let inflightPromise: Promise<PracticeCaseItem[]> | null = null;

export function getCachedPracticeScrambles(): PracticeCaseItem[] | null {
  return cachedItems;
}

export function loadPracticeScrambles(): Promise<PracticeCaseItem[]> {
  if (cachedItems) return Promise.resolve(cachedItems);
  if (inflightPromise) return inflightPromise;

  inflightPromise = fetch(PRACTICE_SCRAMBLES_URL)
    .then(async res => {
      if (!res.ok) {
        throw new Error(`Failed to load practice scrambles (${res.status}).`);
      }
      const payload = (await res.json()) as RawPracticeScramblePayload;
      const built = buildPracticeDeckItems(payload);
      cachedItems = built;
      return built;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}
