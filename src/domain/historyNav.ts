import type {AppState, CasesTabId, PageId, SlotName} from '../types';

export type NavOrigin = 'library' | 'advanced' | 'guide' | 'practice' | 'home' | 'settings';
export type NavPracticeMode = 'trainer' | 'drill' | 'metronome';

export interface RouteSnapshot {
  page: Exclude<PageId, 'guide'>;
  casesTab: CasesTabId;
  caseDetail: boolean;
  advancedDetail: boolean;
  caseNo: number;
  advancedCaseId: string;
  slot: SlotName;
}

export interface NavHistoryState {
  f2lNav: true;
  idx: number;
  returnIdx?: number;
  from?: NavOrigin;
  practiceMode?: NavPracticeMode;
  practiceCaseKey?: string;
  settingsReturnPage?: 'home' | 'cases' | 'practice' | 'guide';
}

const SLOT_TO_CODE: Record<SlotName, string> = {
  'Front Right': 'FR',
  'Front Left': 'FL',
  'Back Right': 'BR',
  'Back Left': 'BL',
};

const CODE_TO_SLOT: Record<string, SlotName> = {
  FR: 'Front Right',
  FL: 'Front Left',
  BR: 'Back Right',
  BL: 'Back Left',
};

export function slotToCode(slot: SlotName): string {
  return SLOT_TO_CODE[slot] || 'FR';
}

export function codeToSlot(code: string | null | undefined, fallback: SlotName = 'Front Right'): SlotName {
  if (!code) return fallback;
  const normalized = code.trim().toUpperCase();
  return CODE_TO_SLOT[normalized] || fallback;
}

export function getSectionKey(
  s: Pick<AppState, 'page' | 'casesTab' | 'caseDetail' | 'caseNo' | 'advancedDetail' | 'advancedCaseId'>,
): string {
  if (s.page === 'cases') {
    if (s.caseDetail) return `case-${s.caseNo}`;
    if (s.advancedDetail) return `adv-case-${s.advancedCaseId}`;
    return `cases-${s.casesTab || 'hub'}`;
  }
  return s.page;
}

export function buildRouteHash(route: RouteSnapshot): string {
  if (route.page === 'home') return '#/';
  if (route.page === 'practice') return '#/practice';
  if (route.page === 'settings') return '#/settings';

  // Cases views
  if (route.caseDetail) {
    const caseNo = Math.max(1, Math.min(41, Math.round(route.caseNo) || 1));
    const slotCode = slotToCode(route.slot);
    return slotCode === 'FR' ? `#/case/${caseNo}` : `#/case/${caseNo}?slot=${slotCode}`;
  }
  if (route.advancedDetail && route.advancedCaseId) {
    const encodedId = encodeURIComponent(route.advancedCaseId);
    const slotCode = slotToCode(route.slot);
    return slotCode === 'FR' ? `#/advanced/${encodedId}` : `#/advanced/${encodedId}?slot=${slotCode}`;
  }
  if (route.casesTab === 'library') return '#/cases/library';
  if (route.casesTab === 'advanced') return '#/cases/advanced';
  if (route.casesTab === 'guide') return '#/cases/guide';
  return '#/cases';
}

export function parseRouteHash(hash: string): Partial<RouteSnapshot> | null {
  const raw = (hash || '').trim();
  if (!raw || raw === '#' || raw === '#/' || raw === '#') {
    if (!raw) return null;
    return {page: 'home', caseDetail: false, advancedDetail: false};
  }

  const withoutHash = raw.startsWith('#') ? raw.slice(1) : raw;
  const [rawPath, rawQuery = ''] = withoutHash.split('?');
  const path = (rawPath || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(rawQuery);
  const slotParam = params.get('slot');
  const parsedSlot = slotParam ? codeToSlot(slotParam) : undefined;

  if (path === '/') {
    return {page: 'home', caseDetail: false, advancedDetail: false};
  }
  if (path === '/practice') {
    return {page: 'practice', caseDetail: false, advancedDetail: false};
  }
  if (path === '/settings') {
    return {page: 'settings', caseDetail: false, advancedDetail: false};
  }
  if (path === '/cases') {
    return {page: 'cases', casesTab: 'hub', caseDetail: false, advancedDetail: false};
  }
  if (path === '/cases/library') {
    return {page: 'cases', casesTab: 'library', caseDetail: false, advancedDetail: false};
  }
  if (path === '/cases/advanced') {
    return {page: 'cases', casesTab: 'advanced', caseDetail: false, advancedDetail: false};
  }
  if (path === '/cases/guide' || path === '/guide') {
    return {page: 'cases', casesTab: 'guide', caseDetail: false, advancedDetail: false};
  }

  const coreMatch = /^\/case\/(\d+)$/.exec(path);
  if (coreMatch) {
    const num = Number.parseInt(coreMatch[1], 10);
    if (Number.isFinite(num)) {
      const clamped = Math.max(1, Math.min(41, num));
      return {
        page: 'cases',
        casesTab: 'library',
        caseDetail: true,
        advancedDetail: false,
        caseNo: clamped,
        ...(parsedSlot ? {slot: parsedSlot} : {}),
      };
    }
  }

  const advMatch = /^\/advanced\/([^/]+)$/.exec(path);
  if (advMatch) {
    let caseId = advMatch[1];
    try {
      caseId = decodeURIComponent(caseId);
    } catch {
      // Keep raw segment if malformed encoding
    }
    if (caseId) {
      return {
        page: 'cases',
        casesTab: 'advanced',
        caseDetail: false,
        advancedDetail: true,
        advancedCaseId: caseId,
        ...(parsedSlot ? {slot: parsedSlot} : {}),
      };
    }
  }

  return null;
}

export function isNavHistoryState(value: unknown): value is NavHistoryState {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Partial<NavHistoryState>).f2lNav === true &&
    typeof (value as Partial<NavHistoryState>).idx === 'number'
  );
}

export function routeSnapshotFromState(state: AppState): RouteSnapshot {
  return {
    page: state.page === 'guide' ? 'cases' : state.page,
    casesTab: state.page === 'guide' ? 'guide' : state.casesTab || 'hub',
    caseDetail: state.page === 'cases' && Boolean(state.caseDetail),
    advancedDetail: state.page === 'cases' && Boolean(state.advancedDetail),
    caseNo: state.caseNo,
    advancedCaseId: state.advancedCaseId,
    slot: state.slot,
  };
}
