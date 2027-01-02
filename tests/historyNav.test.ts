import {describe, expect, it} from 'vitest';
import {
  buildRouteHash,
  codeToSlot,
  getSectionKey,
  isNavHistoryState,
  parseRouteHash,
  slotToCode,
  type RouteSnapshot,
} from '../src/domain/historyNav';

describe('historyNav', () => {
  it('maps slots to short URL codes and back', () => {
    expect(slotToCode('Front Right')).toBe('FR');
    expect(slotToCode('Front Left')).toBe('FL');
    expect(slotToCode('Back Right')).toBe('BR');
    expect(slotToCode('Back Left')).toBe('BL');

    expect(codeToSlot('fr')).toBe('Front Right');
    expect(codeToSlot('FL')).toBe('Front Left');
    expect(codeToSlot('br')).toBe('Back Right');
    expect(codeToSlot('BL')).toBe('Back Left');
    expect(codeToSlot('invalid', 'Front Left')).toBe('Front Left');
  });

  it('builds and parses hash URLs for every primary view and tab', () => {
    const base: RouteSnapshot = {
      page: 'home',
      casesTab: 'library',
      caseDetail: false,
      advancedDetail: false,
      caseNo: 1,
      advancedCaseId: 'adv-1',
      slot: 'Front Right',
    };

    expect(buildRouteHash(base)).toBe('#/');
    expect(parseRouteHash('#/')).toEqual({page: 'home', caseDetail: false, advancedDetail: false});

    expect(buildRouteHash({...base, page: 'cases', casesTab: 'hub'})).toBe('#/cases');
    expect(parseRouteHash('#/cases')).toEqual({
      page: 'cases',
      casesTab: 'hub',
      caseDetail: false,
      advancedDetail: false,
    });

    expect(buildRouteHash({...base, page: 'cases', casesTab: 'library'})).toBe('#/cases/library');
    expect(parseRouteHash('#/cases/library')).toEqual({
      page: 'cases',
      casesTab: 'library',
      caseDetail: false,
      advancedDetail: false,
    });

    expect(buildRouteHash({...base, page: 'cases', casesTab: 'advanced'})).toBe('#/cases/advanced');
    expect(parseRouteHash('#/cases/advanced')).toEqual({
      page: 'cases',
      casesTab: 'advanced',
      caseDetail: false,
      advancedDetail: false,
    });

    expect(buildRouteHash({...base, page: 'cases', casesTab: 'guide'})).toBe('#/cases/guide');
    expect(parseRouteHash('#/cases/guide')).toEqual({
      page: 'cases',
      casesTab: 'guide',
      caseDetail: false,
      advancedDetail: false,
    });

    expect(buildRouteHash({...base, page: 'practice'})).toBe('#/practice');
    expect(parseRouteHash('#/practice')).toEqual({page: 'practice', caseDetail: false, advancedDetail: false});

    expect(buildRouteHash({...base, page: 'settings'})).toBe('#/settings');
    expect(parseRouteHash('#/settings')).toEqual({page: 'settings', caseDetail: false, advancedDetail: false});
  });

  it('round-trips core and advanced case detail URLs with slots', () => {
    const coreHash = buildRouteHash({
      page: 'cases',
      casesTab: 'library',
      caseDetail: true,
      advancedDetail: false,
      caseNo: 17,
      advancedCaseId: 'adv-1',
      slot: 'Back Left',
    });
    expect(coreHash).toBe('#/case/17?slot=BL');
    expect(parseRouteHash(coreHash)).toEqual({
      page: 'cases',
      casesTab: 'library',
      caseDetail: true,
      advancedDetail: false,
      caseNo: 17,
      slot: 'Back Left',
    });

    const coreDefaultSlotHash = buildRouteHash({
      page: 'cases',
      casesTab: 'library',
      caseDetail: true,
      advancedDetail: false,
      caseNo: 5,
      advancedCaseId: 'adv-1',
      slot: 'Front Right',
    });
    expect(coreDefaultSlotHash).toBe('#/case/5');
    expect(parseRouteHash(coreDefaultSlotHash)).toEqual({
      page: 'cases',
      casesTab: 'library',
      caseDetail: true,
      advancedDetail: false,
      caseNo: 5,
    });

    const advHash = buildRouteHash({
      page: 'cases',
      casesTab: 'advanced',
      caseDetail: false,
      advancedDetail: true,
      caseNo: 1,
      advancedCaseId: 'TC-1',
      slot: 'Front Left',
    });
    expect(advHash).toBe('#/advanced/TC-1?slot=FL');
    expect(parseRouteHash(advHash)).toEqual({
      page: 'cases',
      casesTab: 'advanced',
      caseDetail: false,
      advancedDetail: true,
      advancedCaseId: 'TC-1',
      slot: 'Front Left',
    });
  });

  it('clamps out-of-range core case numbers and ignores invalid hashes', () => {
    expect(parseRouteHash('#/case/99')?.caseNo).toBe(41);
    expect(parseRouteHash('#/case/0')?.caseNo).toBe(1);
    expect(parseRouteHash('')).toBeNull();
    expect(parseRouteHash('#/does-not-exist')).toBeNull();
  });

  it('builds stable section keys and validates history state objects', () => {
    expect(
      getSectionKey({
        page: 'cases',
        casesTab: 'hub',
        caseDetail: false,
        caseNo: 1,
        advancedDetail: false,
        advancedCaseId: 'a1',
      }),
    ).toBe('cases-hub');
    expect(
      getSectionKey({
        page: 'cases',
        casesTab: 'library',
        caseDetail: false,
        caseNo: 1,
        advancedDetail: false,
        advancedCaseId: 'a1',
      }),
    ).toBe('cases-library');
    expect(
      getSectionKey({
        page: 'cases',
        casesTab: 'advanced',
        caseDetail: false,
        caseNo: 1,
        advancedDetail: false,
        advancedCaseId: 'a1',
      }),
    ).toBe('cases-advanced');
    expect(
      getSectionKey({
        page: 'cases',
        casesTab: 'library',
        caseDetail: true,
        caseNo: 12,
        advancedDetail: false,
        advancedCaseId: 'a1',
      }),
    ).toBe('case-12');
    expect(
      getSectionKey({
        page: 'cases',
        casesTab: 'advanced',
        caseDetail: false,
        caseNo: 1,
        advancedDetail: true,
        advancedCaseId: 'adv-7',
      }),
    ).toBe('adv-case-adv-7');
    expect(
      getSectionKey({
        page: 'settings',
        casesTab: 'library',
        caseDetail: false,
        caseNo: 1,
        advancedDetail: false,
        advancedCaseId: 'a1',
      }),
    ).toBe('settings');

    expect(isNavHistoryState({f2lNav: true, idx: 2})).toBe(true);
    expect(isNavHistoryState({idx: 2})).toBe(false);
    expect(isNavHistoryState(null)).toBe(false);
  });
});
