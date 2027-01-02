import {withoutCubeRotations} from './cube';
import {collection,readPrefs,validKey} from '../training/model';
import {SLOTS} from '../data/slots';
import {clampGlassLevel, resolveThemeAndMode} from '../data/themes';
import type {
  AlgUserMeta,
  AppState,
  CoachingActivityKind,
  CoachingLogEntry,
  MilestoneId,
  OperatingMode,
  RecentCaseEntry,
  SlotName,
} from '../types';
import {clampDailyGoal, DEFAULT_DAILY_GOAL} from './activity';
import {DEFAULT_INTERNALS_COLOR, DEFAULT_MAGNET_COLOR, normalizeHexColor} from './cubeAppearance';
import {
  DEFAULT_DRILL_PREFS,
  sanitizeDrillBestSpeeds,
  sanitizeDrillPrefs,
  sanitizeDrillQueue,
  sanitizeDrillRepsByDay,
  sanitizeDrillTotalReps,
} from './drill';
import {getDefaultRecognitionStats, normalizeRecognitionStats} from './flashcard';
import {LEARN_SLOT_SCHEMA_VERSION, migrateLearnProgress} from './learnProgress';
import {normalizeSrsMap} from './srs';

export const CURRENT_SCHEMA_VERSION = LEARN_SLOT_SCHEMA_VERSION;

export const STORAGE_KEYS = {
  STATE: 'f2lTrainerState',
  PREV: 'f2lTrainerPrev',
  SEED_ID: 'f2lTrainerSeedId',
} as const;

export const EXTRA_STORAGE_KEYS = [
  'flow.sync.active','flow.trainer','flow.paused','flow.caseDrill.v1','flow.round',
  'f2lSmartCubeMac',
  'f2lMetronomePrefs',
  'f2lDismissedTooltips',
] as const;

export function clearAllStoredData(): void {
  if (typeof localStorage === 'undefined') return;
  const keys = [...Object.values(STORAGE_KEYS), ...EXTRA_STORAGE_KEYS];
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('flow.sync.')) localStorage.removeItem(key);
    }
  } catch { /* Storage may be disabled. */ }
  for (const key of keys) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  }
}

declare global {
  interface Window {
    __F2L_SEED_STATE__?: {
      seedId?: string;
      state?: Partial<AppState>;
    } | null;
  }
}

export function getDefaultColorMode(): 'dark' | 'light' {
  return 'dark';
}

export function getDefaultState(): AppState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    training: readPrefs(undefined),
    operatingMode: 'standard',
    page: 'home',
    caseNo: 1,
    slot: 'Front Right',
    caseDetail: false,
    casesTab: 'hub',
    learnGroup: 'All groups',
    learnSearch: '',
    learnSort: 'number',
    learnStatus: {},
    learnSlots: {},
    advancedDetail: false,
    advancedCaseId: '1',
    advancedGroup: 'All groups',
    advancedSearch: '',
    advancedSort: 'order',
    advancedLearnStatus: {},
    advancedLearnSlots: {},
    preferred: {},
    custom: {},
    algMeta: {},
    coachingLog: [],
    completedLessons: [],
    inspectionEnabled: false,
    practice: {
      caseNo: 1,
      slotIndex: 0,
      streaks: {},
      mastered: {},
      order: 'fixed',
      timer: true,
      splitTimer: false,
      paceEnabled: false,
      paceBpm: 90,
      randomAuf: false,
      strictBlind: false,
      solutionLock: false,
      recognitionTiming: false,
      startedAt: null,
      attemptStarted: null,
      assisted: false,
      pausedAt: null,
      active: false,
      paused: false,
      session: null,
      lastSummary: null,
      pick: [],
    },
    history: [],
    srs: {},
    recognitionStats: getDefaultRecognitionStats(),
    dailyGoal: DEFAULT_DAILY_GOAL,
    onboardingCompleted: false,
    milestonesSeen: [],
    soundFeedback: true,
    hapticFeedback: true,
    starterTrackSkipped: false,
    viewState: {
      scrollBySection: {},
      casesLastView: 'list',
      compactLayout: false,
    },
    attempts: 0,
    correct: 0,
    incorrect: 0,
    reveals: 0,
    elapsed: [],
    completedAt: null,
    theme: 'studio',
    colorMode: getDefaultColorMode(),
    glassLevel: 65,
    crossColor: 'white',
    maskingMode: 'dim-ll',
    cubeStyle: 'realistic',
    cubeInternalsColor: DEFAULT_INTERNALS_COLOR,
    cubeMagnetColor: DEFAULT_MAGNET_COLOR,
    recentCases: [],
    drillBestSpeeds: {},
    drillTotalReps: {},
    drillRepsByDay: {},
    drillPrefs: {...DEFAULT_DRILL_PREFS},
    drillQueue: [],
  };
}

const VALID_MILESTONES: MilestoneId[] = [
  'first_mastered',
  'streak_7',
  'all_41_learned',
  'all_164_mastered',
];

const VALID_COACHING_KINDS: CoachingActivityKind[] = [
  'cross-plus-1',
  'pair-planning',
  'deduction',
  'recall',
  'lesson',
];

export function sanitizeAlgMeta(raw: unknown): Record<string, AlgUserMeta> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, AlgUserMeta> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const entry = val as Record<string, unknown>;
    const clean: AlgUserMeta = {};
    if (entry.favorite === true) clean.favorite = true;
    if (typeof entry.note === 'string' && entry.note.trim()) clean.note = entry.note.slice(0, 500);
    if (
      typeof entry.comfort === 'number' &&
      Number.isInteger(entry.comfort) &&
      entry.comfort >= 1 &&
      entry.comfort <= 5
    ) {
      clean.comfort = entry.comfort as 1 | 2 | 3 | 4 | 5;
    }
    if (Object.keys(clean).length > 0) {
      const split = key.lastIndexOf('|') + 1;
      const newKey = split ? key.slice(0, split) + withoutCubeRotations(key.slice(split)) : key;
      result[newKey] = {...result[newKey], ...clean};
    }
  }
  return result;
}

export function sanitizeCoachingLog(raw: unknown): CoachingLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: CoachingLogEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const kind = rec.kind as CoachingActivityKind;
    if (!VALID_COACHING_KINDS.includes(kind)) continue;
    const at = typeof rec.at === 'string' && !Number.isNaN(Date.parse(rec.at)) ? rec.at : new Date().toISOString();
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id : `${kind}-${at}-${cleaned.length}`;
    const entry: CoachingLogEntry = {id, kind, at};
    if (typeof rec.success === 'boolean') entry.success = rec.success;
    if (typeof rec.paused === 'boolean') entry.paused = rec.paused;
    if (typeof rec.revealed === 'boolean') entry.revealed = rec.revealed;
    if (
      typeof rec.selfRating === 'number' &&
      Number.isInteger(rec.selfRating) &&
      rec.selfRating >= 1 &&
      rec.selfRating <= 5
    ) {
      entry.selfRating = rec.selfRating as 1 | 2 | 3 | 4 | 5;
    }
    if (typeof rec.detail === 'string' && rec.detail.trim()) entry.detail = rec.detail.slice(0, 200);
    cleaned.push(entry);
  }
  // Cap retained coaching log to most recent 500 records to protect localStorage quota.
  return cleaned.slice(-500);
}

export function sanitizeCompletedLessons(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)));
}

export const MAX_RECENT_CASES = 8;

const VALID_SLOTS = new Set<string>(SLOTS);

export function sanitizeRecentCases(raw: unknown): RecentCaseEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: RecentCaseEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const kind = rec.kind === 'core' || rec.kind === 'advanced' ? rec.kind : null;
    if (!kind) continue;
    const rawId = typeof rec.id === 'number' ? String(rec.id) : typeof rec.id === 'string' ? rec.id.trim() : '';
    if (!rawId) continue;
    if (kind === 'core') {
      const n = Number(rawId);
      if (!Number.isInteger(n) || n < 1 || n > 41) continue;
    }
    const id = kind === 'core' ? String(Number(rawId)) : rawId;
    const dedupeKey = `${kind}:${id}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const slot: SlotName = typeof rec.slot === 'string' && VALID_SLOTS.has(rec.slot) ? (rec.slot as SlotName) : 'Front Right';
    const viewedAt =
      typeof rec.viewedAt === 'string' && !Number.isNaN(Date.parse(rec.viewedAt))
        ? rec.viewedAt
        : new Date().toISOString();
    cleaned.push({kind, id, slot, viewedAt});
    if (cleaned.length >= MAX_RECENT_CASES) break;
  }
  return cleaned;
}

export function recordRecentCase(
  list: RecentCaseEntry[] | undefined,
  entry: {kind: 'core' | 'advanced'; id: string; slot: SlotName},
  viewedAt: string = new Date().toISOString(),
): RecentCaseEntry[] {
  const id = entry.kind === 'core' ? String(Math.max(1, Math.min(41, Number(entry.id) || 1))) : entry.id.trim();
  if (!id) return sanitizeRecentCases(list);
  const next: RecentCaseEntry = {kind: entry.kind, id, slot: entry.slot, viewedAt};
  const rest = sanitizeRecentCases(list).filter(item => !(item.kind === entry.kind && item.id === id));
  return [next, ...rest].slice(0, MAX_RECENT_CASES);
}

/**
 * Versioned migration entry point. Accepts legacy unversioned (v0), v1, and v2
 * saved state payloads and returns a normalized v2 AppState preserving all user data.
 */
export function migrateState(raw: unknown): AppState {
  return normalizeState(raw);
}

export function normalizeState(raw: unknown): AppState {
  const defaults = getDefaultState();
  if (!raw || typeof raw !== 'object') return defaults;
  const input = raw as Partial<AppState> & Record<string, unknown>;
  const custom: AppState['custom'] = {};
  const preferred: AppState['preferred'] = {};
  for (const [key, list] of Object.entries(input.custom || {})) {
    if (!Array.isArray(list)) continue;
    custom[key] = list.filter(alg => typeof alg === 'string').map(withoutCubeRotations).filter(Boolean);
  }
  for (const [key, alg] of Object.entries(input.preferred || {})) {
    if (typeof alg !== 'string') continue;
    const converted = withoutCubeRotations(alg);
    // Removed library alternatives fall back to the slot default.
    if (converted && (converted === alg || custom[key]?.includes?.(converted))) preferred[key] = converted;
  }
  const resolved = resolveThemeAndMode(input.theme, input.colorMode, defaults.colorMode);
  const rawRecord = input as Record<string, unknown>;
  const prevSchemaVersion = typeof rawRecord.schemaVersion === 'number' ? rawRecord.schemaVersion : 0;
  const rawPage = typeof rawRecord.page === 'string' ? rawRecord.page : undefined;
  const isLegacyGuide = rawPage === 'guide';
  const isLegacyLearn = rawPage === 'learn';
  const isLegacyHomeRedirect =
    rawPage === 'progress' || rawPage === 'complete' || rawPage === 'lookahead' || rawPage === 'finger-tricks';
  const rawView =
    input.viewState && typeof input.viewState === 'object' ? (input.viewState as Partial<NonNullable<AppState['viewState']>>) : {};
  const scrollBySection: Record<string, number> = {};
  if (rawView.scrollBySection && typeof rawView.scrollBySection === 'object') {
    for (const [k, v] of Object.entries(rawView.scrollBySection)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        const mappedKey = k.startsWith('learn-') ? `cases-${k.slice('learn-'.length)}` : k;
        scrollBySection[mappedKey] = Math.round(v);
      }
    }
  }
  const rawPractice = (input.practice && typeof input.practice === 'object' ? input.practice : {}) as Partial<
    AppState['practice']
  >;
  const rawBpm = rawPractice.paceBpm;
  const paceBpm =
    typeof rawBpm === 'number' && Number.isFinite(rawBpm) ? Math.max(1, Math.min(999, Math.round(rawBpm))) : 90;

  const onboardingCompleted =
    typeof input.onboardingCompleted === 'boolean' ? input.onboardingCompleted : true;

  const milestonesSeen = Array.isArray(input.milestonesSeen)
    ? input.milestonesSeen.filter((m): m is MilestoneId => VALID_MILESTONES.includes(m as MilestoneId))
    : [];

  const operatingMode: OperatingMode = input.operatingMode === 'smart' ? 'smart' : 'standard';

  const legacyDetail =
    typeof rawRecord.caseDetail === 'boolean' ? rawRecord.caseDetail : Boolean(rawRecord.learnDetail);
  const legacyTab = (rawRecord.casesTab ?? rawRecord.learnTab) as AppState['casesTab'] | undefined;
  const normalizedBase = {...rawRecord};
  delete normalizedBase.learnDetail;
  delete normalizedBase.learnTab;
  delete normalizedBase.progressTab;
  delete normalizedBase.fingerTrickPrefs;
  delete normalizedBase.enhancedFingerTrickRealism;

  const normalizedPage: AppState['page'] =
    isLegacyGuide || isLegacyLearn
      ? 'cases'
      : isLegacyHomeRedirect
        ? 'home'
        : rawPage === 'home' || rawPage === 'cases' || rawPage === 'practice' || rawPage === 'settings'
          ? rawPage
          : defaults.page;

  const migratedLearning = migrateLearnProgress(
    prevSchemaVersion,
    input.learnStatus,
    input.advancedLearnStatus,
    input.learnSlots,
    input.advancedLearnSlots,
  );

  return {
    ...defaults,
    ...(normalizedBase as Partial<AppState>),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    operatingMode,
    page: normalizedPage,
    caseDetail: isLegacyGuide ? false : legacyDetail,
    casesTab: isLegacyGuide ? 'guide' : legacyTab || 'hub',
    learnGroup: (input.learnGroup as string) || 'All groups',
    learnSearch: (input.learnSearch as string) || '',
    learnSort: (input.learnSort as AppState['learnSort']) || 'number',
    learnStatus: migratedLearning.learnStatus,
    learnSlots: migratedLearning.learnSlots,
    advancedDetail: isLegacyGuide ? false : Boolean(input.advancedDetail),
    advancedCaseId: typeof input.advancedCaseId === 'string' && input.advancedCaseId.trim() ? input.advancedCaseId : '1',
    advancedGroup: typeof input.advancedGroup === 'string' && input.advancedGroup.trim() ? input.advancedGroup : 'All groups',
    advancedSearch: typeof input.advancedSearch === 'string' ? input.advancedSearch : '',
    advancedSort:
      input.advancedSort === 'order' ||
      input.advancedSort === 'unlearned' ||
      input.advancedSort === 'learned' ||
      input.advancedSort === 'subgroup'
        ? input.advancedSort
        : 'order',
    advancedLearnStatus: migratedLearning.advancedLearnStatus,
    advancedLearnSlots: migratedLearning.advancedLearnSlots,
    preferred,
    custom,
    algMeta: sanitizeAlgMeta(input.algMeta),
    coachingLog: sanitizeCoachingLog(input.coachingLog),
    completedLessons: sanitizeCompletedLessons(input.completedLessons),
    inspectionEnabled: typeof input.inspectionEnabled === 'boolean' ? input.inspectionEnabled : false,
    practice: {
      ...defaults.practice,
      ...rawPractice,
      timer: prevSchemaVersion < 4 ? true : typeof rawPractice.timer === 'boolean' ? rawPractice.timer : true,
      assisted: !!rawPractice.assisted,
      splitTimer: false,
      paceEnabled: !!rawPractice.paceEnabled,
      paceBpm,
      randomAuf: !!rawPractice.randomAuf,
      strictBlind: !!rawPractice.strictBlind,
      solutionLock: !!rawPractice.solutionLock,
      recognitionTiming: !!rawPractice.recognitionTiming,
      streaks: rawPractice.streaks || {},
      mastered: rawPractice.mastered || {},
      pick: Array.isArray(rawPractice.pick) ? rawPractice.pick : [],
    },
    history: Array.isArray(input.history) ? input.history.filter(h=>h && Number.isFinite(Date.parse(h.at)) && validKey(h.case+'|'+h.slot)) : [],
    training: readPrefs(input.training),
    advancedHistory: Array.isArray(input.advancedHistory)?input.advancedHistory.filter(h=>h && validKey(h.key) && Number.isFinite(Date.parse(h.at))):[],
    collections: Array.isArray(input.collections)?input.collections.filter(collection):[],
    notes: Object.fromEntries(Object.entries(input.notes??{}).filter(([k,v])=>validKey(k)&&typeof v==='string')),
    dailySet: Array.isArray(input.dailySet?.keys)&&input.dailySet.keys.every(validKey)?input.dailySet:undefined,
    challenges: Array.isArray(input.challenges)?input.challenges.filter(c=>c&&typeof c.mode==='string'&&Number.isFinite(Date.parse(c.at))):[],
    survivalBest: Number.isFinite(input.survivalBest)?input.survivalBest:0,
    srs: normalizeSrsMap(input.srs),
    recognitionStats: normalizeRecognitionStats(input.recognitionStats),
    dailyGoal: clampDailyGoal(input.dailyGoal),
    onboardingCompleted,
    milestonesSeen,
    soundFeedback: typeof input.soundFeedback === 'boolean' ? input.soundFeedback : true,
    hapticFeedback: typeof input.hapticFeedback === 'boolean' ? input.hapticFeedback : true,
    showAdvancedCases: typeof input.showAdvancedCases === 'boolean' ? input.showAdvancedCases : undefined,
    starterTrackSkipped: typeof input.starterTrackSkipped === 'boolean' ? input.starterTrackSkipped : false,
    viewState: {
      scrollBySection,
      casesLastView:
        rawView.casesLastView === 'detail' || rawView.casesLastView === 'advanced-detail' || rawView.casesLastView === 'list'
          ? rawView.casesLastView
          : 'list',
      compactLayout: Boolean(rawView.compactLayout),
    },
    elapsed: Array.isArray(input.elapsed) ? input.elapsed : [],
    theme: resolved.theme,
    colorMode: resolved.colorMode,
    glassLevel: typeof input.glassLevel === 'number' ? clampGlassLevel(input.glassLevel) : 65,
    crossColor: (input.crossColor as AppState['crossColor']) || 'white',
    maskingMode: (input.maskingMode as AppState['maskingMode']) || 'dim-ll',
    cubeStyle: input.cubeStyle === 'flat' ? 'flat' : 'realistic',
    cubeInternalsColor: normalizeHexColor(input.cubeInternalsColor, DEFAULT_INTERNALS_COLOR),
    cubeMagnetColor: normalizeHexColor(input.cubeMagnetColor, DEFAULT_MAGNET_COLOR),
    favoriteCases: Array.isArray(input.favoriteCases) ? input.favoriteCases.filter(k => typeof k === 'string') : [],
    recognitionMode: input.recognitionMode === true,
    advancedReviews: Object.fromEntries(Object.entries(input.advancedReviews ?? {}).filter(([key, v]) =>
      key.startsWith('adv:') && v && Number.isFinite(Date.parse(v.at)) && typeof v.missed === 'boolean' &&
      (v.ms === null || Number.isFinite(v.ms)))),
    recentCases: sanitizeRecentCases(input.recentCases),
    drillBestSpeeds: sanitizeDrillBestSpeeds(input.drillBestSpeeds),
    drillTotalReps: sanitizeDrillTotalReps(input.drillTotalReps),
    drillRepsByDay: sanitizeDrillRepsByDay(input.drillRepsByDay),
    drillPrefs: sanitizeDrillPrefs(input.drillPrefs),
    drillQueue: sanitizeDrillQueue(input.drillQueue),
  };
}

export function loadInitialState(): AppState {
  let savedRaw: string | null = null;
  try {
    savedRaw = localStorage.getItem(STORAGE_KEYS.STATE);
    localStorage.getItem(STORAGE_KEYS.SEED_ID);
  } catch {
    savedRaw = null;
  }

  const seed = typeof window !== 'undefined' ? window.__F2L_SEED_STATE__ : null;
  if (seed && seed.state && seed.seedId && !savedRaw) {
    const normalized = migrateState(seed.state);
    const hydrated: AppState = {
      ...normalized,
      page: 'home',
      caseDetail: false,
      onboardingCompleted:
        typeof seed.state.onboardingCompleted === 'boolean' ? seed.state.onboardingCompleted : true,
      practice: {
        ...normalized.practice,
        assisted: false,
        attemptStarted: null,
      },
    };
    try {
      localStorage.setItem(STORAGE_KEYS.SEED_ID, seed.seedId);
      localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(hydrated));
    } catch {
      // ignore storage quota errors
    }
    return hydrated;
  }

  try {
    if(savedRaw) {
      const candidate=JSON.parse(savedRaw);
      if(!candidate || typeof candidate!=='object'||Array.isArray(candidate))throw Error('Invalid stored data');
      return migrateState(candidate);
    }
    return getDefaultState();
  } catch {
    try {
      const previous = localStorage.getItem(STORAGE_KEYS.PREV);
      if(previous) return migrateState(JSON.parse(previous));
    } catch { /* Backup also damaged */ }
    return getDefaultState();
  }
}

export function saveState(state: AppState): void {
  try {
    const serialized=JSON.stringify({...state,schemaVersion:CURRENT_SCHEMA_VERSION});
    const old=localStorage.getItem(STORAGE_KEYS.STATE);
    if(old===serialized)return;
    try { if(old && JSON.parse(old)?.practice) localStorage.setItem(STORAGE_KEYS.PREV,old); } catch { /* Keep the valid backup */ }
    try {localStorage.setItem(STORAGE_KEYS.STATE,serialized);}
    catch {localStorage.removeItem(STORAGE_KEYS.PREV);localStorage.setItem(STORAGE_KEYS.STATE,serialized);}
  } catch {
    window.dispatchEvent(new Event('flow-storage-error'));
  }
}
