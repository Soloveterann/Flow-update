import {F2L_CASES} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import type {AdvancedF2LCase, AdvancedSubgroup, SlotAlgorithmData, SlotName} from '../types';
import {getInvolvedSlots, getTargetSolveSlot, verifyF2LSolved, verifyF2LStatus, type F2LVerificationStatus} from './cube';

export const ALGORITHM_ARCHIVE_URL = './assets/aistudio/f2l-algorithms_10f4da0c.json';

export const ADVANCED_SUBGROUPS: AdvancedSubgroup[] = [
  'Trapped Corner',
  'Trapped Edge',
  'Both Pieces Trapped',
];

export interface RawArchiveAlternative {
  algorithm: string;
  notation?: string | null;
  alternative_index?: number;
}

export interface RawArchiveRecord {
  category: 'F2L' | 'Advanced F2L' | string;
  subgroup: string;
  case: string | number;
  slot: SlotName;
  name: string;
  algorithm: string;
  setup: string;
  alternative_count?: number;
  notation?: string | null;
  alternatives?: RawArchiveAlternative[];
}

export interface RawArchivePayload {
  source?: string;
  retrieved?: string;
  library_version?: string;
  summary?: {
    primary_algorithms: number;
    standard_primary: number;
    standard_alternatives: number;
    advanced_primary: number;
    advanced_alternatives: number;
    total_sequences: number;
  };
  records: RawArchiveRecord[];
}

export interface AlgorithmArchiveData {
  source: string;
  retrieved: string;
  libraryVersion: string;
  totalSequences: number;
  standardRecordCount: number;
  standardAlternativeCount: number;
  advancedRecordCount: number;
  advancedAlternativeCount: number;
  /** Extra verbatim sequences from the JSON appended after each standard case's existing top picks. */
  standardExtras: Record<string, string[]>;
  /** Exact raw JSON sequence lists keyed by `<caseNo>|<slot>` (includes JSON primary + every alternative). */
  standardRawCount: Record<string, number>;
  /** Ordered list of all 54 Advanced F2L cases with all 4 slots and verbatim alternatives. */
  advancedCases: AdvancedF2LCase[];
  advancedById: Record<string, AdvancedF2LCase>;
}

const VALID_ADVANCED_SUBGROUPS = new Set<string>(ADVANCED_SUBGROUPS);

function normalizeSlotMap(): Record<SlotName, SlotAlgorithmData> {
  return {
    'Front Right': {algorithm: '', alternatives: [], setup: ''},
    'Front Left': {algorithm: '', alternatives: [], setup: ''},
    'Back Right': {algorithm: '', alternatives: [], setup: ''},
    'Back Left': {algorithm: '', alternatives: [], setup: ''},
  };
}

/**
 * Pure parser converting the raw JSON payload into indexed Standard extras and 54 Advanced F2L cases.
 * Keeps every single sequence from the document verbatim without silently dropping entries.
 */
export function buildAlgorithmArchive(payload: RawArchivePayload): AlgorithmArchiveData {
  const records = Array.isArray(payload?.records) ? payload.records : [];
  const standardExtras: Record<string, string[]> = {};
  const standardRawCount: Record<string, number> = {};
  const advancedMap = new Map<string, AdvancedF2LCase>();
  const advancedOrder: string[] = [];

  const existingBySlot = new Map<string, Set<string>>();
  for (const c of F2L_CASES) {
    for (const slot of SLOTS) {
      const data = c.slots[slot];
      existingBySlot.set(makeSlotKey(c.case, slot), new Set([data.algorithm, ...(data.alternatives || [])]));
    }
  }

  let standardRecordCount = 0;
  let standardAlternativeCount = 0;
  let advancedRecordCount = 0;
  let advancedAlternativeCount = 0;

  for (const rec of records) {
    const slot = rec.slot;
    if (!SLOTS.includes(slot)) continue;
    const altList = Array.isArray(rec.alternatives)
      ? rec.alternatives.map(a => String(a?.algorithm ?? '')).filter(s => s.length > 0)
      : [];

    if (rec.category === 'F2L') {
      const caseNo = Number(rec.case);
      if (!Number.isFinite(caseNo)) continue;
      standardRecordCount += 1;
      standardAlternativeCount += altList.length;

      const key = makeSlotKey(caseNo, slot);
      const baseSet = existingBySlot.get(key) || new Set<string>();
      const extras: string[] = [];

      // Keep the JSON primary verbatim if it differs from the existing top picks.
      if (rec.algorithm && !baseSet.has(rec.algorithm)) {
        extras.push(rec.algorithm);
      }
      // Keep every JSON alternative verbatim (avoid duplicating exact strings already in top picks).
      for (const alt of altList) {
        if (!baseSet.has(alt)) {
          extras.push(alt);
        }
      }

      standardExtras[key] = extras;
      standardRawCount[key] = (rec.algorithm ? 1 : 0) + altList.length;
    } else if (rec.category === 'Advanced F2L') {
      const caseId = String(rec.case).trim();
      if (!caseId) continue;
      advancedRecordCount += 1;
      advancedAlternativeCount += altList.length;

      let entry = advancedMap.get(caseId);
      if (!entry) {
        const subgroup: AdvancedSubgroup = VALID_ADVANCED_SUBGROUPS.has(rec.subgroup)
          ? (rec.subgroup as AdvancedSubgroup)
          : 'Trapped Corner';
        entry = {
          id: caseId,
          name: `AF2L-${caseId}`,
          subgroup,
          slots: normalizeSlotMap(),
        };
        advancedMap.set(caseId, entry);
        advancedOrder.push(caseId);
      }

      entry.slots[slot] = {
        algorithm: rec.algorithm || '',
        setup: rec.setup || '',
        alternatives: altList,
      };
    }
  }

  const advancedCases = advancedOrder.map(id => advancedMap.get(id)!).filter(Boolean);
  const advancedById: Record<string, AdvancedF2LCase> = {};
  for (const c of advancedCases) {
    advancedById[c.id] = c;
  }

  const totalSequences =
    standardRecordCount + standardAlternativeCount + advancedRecordCount + advancedAlternativeCount;

  return {
    source: payload.source || '',
    retrieved: payload.retrieved || '',
    libraryVersion: payload.library_version || '',
    totalSequences,
    standardRecordCount,
    standardAlternativeCount,
    advancedRecordCount,
    advancedAlternativeCount,
    standardExtras,
    standardRawCount,
    advancedCases,
    advancedById,
  };
}

let cachedArchive: AlgorithmArchiveData | null = null;
let inflightPromise: Promise<AlgorithmArchiveData> | null = null;

export function getCachedAlgorithmArchive(): AlgorithmArchiveData | null {
  return cachedArchive;
}

export function loadAlgorithmArchive(): Promise<AlgorithmArchiveData> {
  if (cachedArchive) return Promise.resolve(cachedArchive);
  if (inflightPromise) return inflightPromise;

  inflightPromise = fetch(ALGORITHM_ARCHIVE_URL)
    .then(async res => {
      if (res.status === 404 || res.headers.get('content-type')?.includes('text/html')) {
        throw new Error('The Advanced F2L library is unavailable. You can still train all 41 Standard cases.');
      }
      if (!res.ok) {
        throw new Error(`Failed to load algorithm archive (${res.status}).`);
      }
      const payload = (await res.json()) as RawArchivePayload;
      const built = buildAlgorithmArchive(payload);
      cachedArchive = built;
      return built;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

const verifyCache = new Map<string, boolean>();
const verifyStatusCache = new Map<string, F2LVerificationStatus>();

/** Memoized F2L solve verifier so expanding 50+ alternatives remains instant on mobile. */
export function verifyF2LSolvedCached(setup: string, algorithm: string): boolean {
  const key = `${setup}||${algorithm}`;
  const hit = verifyCache.get(key);
  if (hit !== undefined) return hit;
  const result = verifyF2LSolved(setup, algorithm);
  verifyCache.set(key, result);
  return result;
}

/** Memoized verifier distinguishing full F2L solves from valid multi-slot/empty-slot single-pair inserts. */
export function verifyF2LStatusCached(setup: string, algorithm: string): F2LVerificationStatus {
  const key = `${setup}||${algorithm}`;
  const hit = verifyStatusCache.get(key);
  if (hit !== undefined) return hit;
  const result = verifyF2LStatus(setup, algorithm);
  verifyStatusCache.set(key, result);
  return result;
}

export function getInvolvedSlotsCached(setup: string, fallbackSlot: SlotName): SlotName[] {
  return getInvolvedSlots(setup, fallbackSlot);
}

export function getTargetSolveSlotCached(setup: string, activeSlot: SlotName, algorithm?: string): SlotName[] {
  return getTargetSolveSlot(setup, activeSlot, algorithm);
}
