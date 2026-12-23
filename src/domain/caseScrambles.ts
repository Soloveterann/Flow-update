import {F2L_CASES, getCaseByNumber} from '../data/cases';
import {SLOTS} from '../data/slots';
import type {SlotName} from '../types';

export const CASE_SCRAMBLES_URL = './assets/aistudio/f2l-case-scrambles_32dbcfff.json';

export type DatasetScrambleScope = 'all' | 'standard' | 'advanced';

export interface CaseScrambleRecord {
  id: string;
  category: 'F2L' | 'Advanced F2L';
  subgroup: string;
  case: string;
  slot: SlotName;
  name: string;
  scramble_setup: string;
  solving_algorithm: string;
}

export interface RawCaseScramblesPayload {
  source?: string;
  retrieved?: string;
  description?: string;
  counts?: {
    standard?: number;
    advanced?: number;
    total?: number;
  };
  records?: Array<{
    category?: string;
    subgroup?: string;
    case?: string | number;
    slot?: string;
    name?: string;
    scramble_setup?: string;
    solving_algorithm?: string;
  }>;
}

export interface CaseScramblesDataset {
  source: string;
  retrieved: string;
  description: string;
  records: CaseScrambleRecord[];
  standardRecords: CaseScrambleRecord[];
  advancedRecords: CaseScrambleRecord[];
  byKey: Record<string, CaseScrambleRecord>;
}

function makeRecordKey(category: 'F2L' | 'Advanced F2L', caseId: string | number, slot: SlotName): string {
  return `${category === 'Advanced F2L' ? 'AF2L' : 'F2L'}|${String(caseId)}|${slot}`;
}

export function buildCaseScramblesDataset(payload: RawCaseScramblesPayload): CaseScramblesDataset {
  const rawRecords = Array.isArray(payload?.records) ? payload.records : [];
  const records: CaseScrambleRecord[] = [];
  const standardRecords: CaseScrambleRecord[] = [];
  const advancedRecords: CaseScrambleRecord[] = [];
  const byKey: Record<string, CaseScrambleRecord> = {};

  for (const raw of rawRecords) {
    const slot = raw?.slot as SlotName | undefined;
    if (!slot || !SLOTS.includes(slot)) continue;
    const category: 'F2L' | 'Advanced F2L' = raw.category === 'Advanced F2L' ? 'Advanced F2L' : 'F2L';
    const caseId = String(raw.case ?? '').trim();
    const scrambleSetup = String(raw.scramble_setup ?? '').trim();
    const solvingAlgorithm = String(raw.solving_algorithm ?? '').trim();
    if (!caseId || !scrambleSetup) continue;

    const id = makeRecordKey(category, caseId, slot);
    const rec: CaseScrambleRecord = {
      id,
      category,
      subgroup: String(raw.subgroup ?? (category === 'Advanced F2L' ? 'Advanced F2L' : 'F2L')),
      case: caseId,
      slot,
      name: String(raw.name ?? `${category === 'Advanced F2L' ? 'AF2L' : 'F2L'} ${caseId} - ${slot}`),
      scramble_setup: scrambleSetup,
      solving_algorithm: solvingAlgorithm,
    };

    records.push(rec);
    byKey[id] = rec;
    if (category === 'Advanced F2L') advancedRecords.push(rec);
    else standardRecords.push(rec);
  }

  return {
    source: payload.source || 'https://zktimer.app/trainer/algorithms/f2l',
    retrieved: payload.retrieved || '',
    description: payload.description || 'Verbatim F2L case setup sequences.',
    records,
    standardRecords,
    advancedRecords,
    byKey,
  };
}

let cachedDataset: CaseScramblesDataset | null = null;
let inflightPromise: Promise<CaseScramblesDataset> | null = null;

export function getCachedCaseScrambles(): CaseScramblesDataset | null {
  return cachedDataset;
}

export function loadCaseScrambles(): Promise<CaseScramblesDataset> {
  if (cachedDataset) return Promise.resolve(cachedDataset);
  if (inflightPromise) return inflightPromise;

  inflightPromise = fetch(CASE_SCRAMBLES_URL)
    .then(res => {
      if (!res.ok) throw new Error(`Failed to load F2L scrambles dataset (HTTP ${res.status}).`);
      return res.json() as Promise<RawCaseScramblesPayload>;
    })
    .then(payload => {
      const built = buildCaseScramblesDataset(payload);
      if (built.records.length === 0) {
        throw new Error('F2L scrambles dataset contained zero records.');
      }
      cachedDataset = built;
      return built;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

/**
 * Returns the exact verbatim `scramble_setup` from the loaded dataset for a standard F2L case/slot,
 * falling back synchronously to `F2L_CASES` (which matches all 164 standard records verbatim).
 */
export function getDatasetSetupForCaseSlot(
  caseNo: number,
  slot: SlotName,
  dataset?: CaseScramblesDataset | null,
): string {
  const active = dataset ?? cachedDataset;
  if (active) {
    const rec = active.byKey[makeRecordKey('F2L', caseNo, slot)];
    if (rec?.scramble_setup) return rec.scramble_setup;
  }
  return getCaseByNumber(caseNo).slots[slot].setup;
}

/**
 * Synchronous standard-case records derived directly from F2L_CASES (164 verbatim setups),
 * used seamlessly while the full 380-record JSON finishes loading or in pure-Node tests.
 */
export function getStandardDatasetScramblesFallback(): CaseScrambleRecord[] {
  const out: CaseScrambleRecord[] = [];
  for (const c of F2L_CASES) {
    for (const slot of SLOTS) {
      const data = c.slots[slot];
      out.push({
        id: makeRecordKey('F2L', c.case, slot),
        category: 'F2L',
        subgroup: c.group,
        case: String(c.case),
        slot,
        name: `F2L ${c.case} - ${slot}`,
        scramble_setup: data.setup,
        solving_algorithm: data.algorithm,
      });
    }
  }
  return out;
}

export function filterDatasetScrambles(
  dataset: CaseScramblesDataset | null | undefined,
  scope: DatasetScrambleScope,
): CaseScrambleRecord[] {
  if (!dataset) {
    return scope === 'advanced' ? [] : getStandardDatasetScramblesFallback();
  }
  if (scope === 'standard') return dataset.standardRecords;
  if (scope === 'advanced') return dataset.advancedRecords;
  return dataset.records;
}
