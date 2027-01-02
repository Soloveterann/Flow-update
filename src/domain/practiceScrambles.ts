import {makeAdvancedSlotKey, makeSlotKey, SLOTS} from '../data/slots';
import type {AppState, AttemptResult, LearnStatus, PracticeOrder, SlotName} from '../types';
import {isInverseSequence} from './disguisedScramble';
import {isSrsDue} from './srs';

export const PRACTICE_SCRAMBLES_URL = './assets/aistudio/f2l-case-scrambles_32dbcfff.json';
export const PREBAKED_SCRAMBLES_URL = './assets/aistudio/f2l-prebaked-scrambles.json';

export interface PrebakedScramblePayload {
  version: number;
  variantsPerCase: number;
  count: number;
  scrambles: Record<string, string[]>;
}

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
  pending?: boolean;
  id?: string;
  itemKey: string;
  label: string;
  kind: 'core' | 'advanced';
  caseId: string;
  slot: SlotName;
  auf: string;
  result: AttemptResult;
  durationMs: number | null;
  recognitionMs?: number | null;
  executionMs?: number | null;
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

function getAlgMetaPrefix(item: PracticeCaseItem): string {
  const itemKey = item.kind === 'core' ? `std-${item.caseNo}` : `adv-${item.caseId}`;
  return `${itemKey}|${item.slot}|`;
}

export function resolvePracticeSolution(
  item: PracticeCaseItem,
  state: Pick<AppState, 'preferred'> & {algMeta?: AppState['algMeta']},
): string {
  const preferredRaw = state.preferred?.[item.key];
  const preferred =
    typeof preferredRaw === 'string' && preferredRaw.trim().length > 0 ? preferredRaw.trim() : null;

  const algMeta = state.algMeta;
  if (algMeta && typeof algMeta === 'object') {
    const prefix = getAlgMetaPrefix(item);
    const favorites: string[] = [];
    for (const [metaKey, meta] of Object.entries(algMeta)) {
      if (!meta?.favorite || !metaKey.startsWith(prefix)) continue;
      const alg = metaKey.slice(prefix.length).trim();
      if (alg.length > 0) favorites.push(alg);
    }
    if (favorites.length > 0) {
      if (preferred && favorites.includes(preferred)) return preferred;
      return favorites[0];
    }
  }

  if (preferred) return preferred;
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

const U_TURN_VALUES: Record<string, number> = {
  '': 0,
  U: 1,
  U2: 2,
  "U'": 3,
};

const U_TURN_BY_VALUE: Record<number, string> = {
  0: '',
  1: 'U',
  2: 'U2',
  3: "U'",
};

/**
 * Merges an optional AUF turn (`'' | 'U' | "U'" | 'U2'`) cleanly onto the end of
 * a scramble sequence, combining or canceling any trailing U-face move.
 */
export function mergeAufOntoScramble(scramble: string, auf: string): string {
  const tokens = scramble.trim().split(/\s+/).filter(Boolean);
  const aufVal = U_TURN_VALUES[auf.trim()] ?? 0;
  if (aufVal === 0) return tokens.join(' ');

  if (tokens.length > 0) {
    const last = tokens[tokens.length - 1];
    if (last === 'U' || last === "U'" || last === 'U2') {
      const combined = (U_TURN_VALUES[last] + aufVal) % 4;
      if (combined === 0) {
        tokens.pop();
      } else {
        tokens[tokens.length - 1] = U_TURN_BY_VALUE[combined];
      }
      return tokens.join(' ');
    }
  }

  tokens.push(U_TURN_BY_VALUE[aufVal]);
  return tokens.join(' ');
}

/**
 * Picks a pre-baked `<U,R,F,D,L,B>` scramble variant for the given case,
 * merging the active AUF and avoiding any variant that is a direct inverse of
 * the active solving algorithm (including custom preferred algorithms).
 */
export function pickPrebakedScramble(
  variants: readonly string[] | undefined,
  alg: string,
  auf: string,
  seedIndex: number,
): string | null {
  if (!variants || variants.length === 0) return null;
  const merged = variants.map(v => mergeAufOntoScramble(v, auf)).filter(Boolean);
  if (merged.length === 0) return null;

  const nonInverse = merged.filter(cand => !isInverseSequence(cand, alg));
  const pool = nonInverse.length > 0 ? nonInverse : merged;
  const idx = ((seedIndex % pool.length) + pool.length) % pool.length;
  return pool[idx];
}

let cachedItems: PracticeCaseItem[] | null = null;
let cachedPrebaked: Record<string, string[]> | null = null;
let inflightPromise: Promise<PracticeCaseItem[]> | null = null;

export function getCachedPracticeScrambles(): PracticeCaseItem[] | null {
  return cachedItems;
}

export function getCachedPrebakedScrambles(): Record<string, string[]> | null {
  return cachedPrebaked;
}

export function loadPrebakedScrambles(): Promise<Record<string, string[]>> {
  if (cachedPrebaked) return Promise.resolve(cachedPrebaked);
  return fetch(PREBAKED_SCRAMBLES_URL).then(async res => {
    if (!res.ok) {
      throw new Error(`Failed to load pre-baked scrambles (${res.status}).`);
    }
    const payload = (await res.json()) as PrebakedScramblePayload;
    const map = payload && typeof payload.scrambles === 'object' && payload.scrambles ? payload.scrambles : {};
    cachedPrebaked = map;
    return map;
  });
}

export function loadPracticeScrambles(): Promise<PracticeCaseItem[]> {
  if (cachedItems && cachedPrebaked) return Promise.resolve(cachedItems);
  if (inflightPromise) return inflightPromise;

  if (import.meta.env.FLOW_STANDARD_ONLY) {
    inflightPromise = import('./standardPractice')
      .then(({standardDeck, variants}) => {
        cachedPrebaked = variants;
        cachedItems = buildPracticeDeckItems(standardDeck);
        return cachedItems;
      })
      .finally(() => { inflightPromise = null; });
    return inflightPromise;
  }

  inflightPromise = Promise.all([
    fetch(PRACTICE_SCRAMBLES_URL).then(async res => {
      if (!res.ok) {
        throw new Error(`Failed to load practice scrambles (${res.status}).`);
      }
      const payload = (await res.json()) as RawPracticeScramblePayload;
      return buildPracticeDeckItems(payload);
    }),
    loadPrebakedScrambles().catch(() => null),
  ])
    .then(([built]) => {
      cachedItems = built;
      return built;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}
