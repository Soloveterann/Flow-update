import {describe, expect, it} from 'vitest';
import {makeAdvancedSlotKey, makeSlotKey, SLOTS} from '../src/data/slots';
import {exportBackupJson, parseBackupJson} from '../src/domain/backup';
import {
  countAdvancedLearnedSlots,
  countCoreLearnedSlots,
  deriveLearnStatusFromCount,
  getAdvancedDerivedStatus,
  getAdvancedSlotBadges,
  getCoreDerivedStatus,
  getCoreSlotBadges,
  isAdvancedSlotLearned,
  isCoreSlotLearned,
  LEARN_SLOT_SCHEMA_VERSION,
  migrateLearnProgress,
  setAdvancedSlotLearnedInMaps,
  setCoreSlotLearnedInMaps,
} from '../src/domain/learnProgress';
import {getDefaultState, normalizeState} from '../src/domain/storage';

describe('4-slot learning progress model', () => {
  it('derives case status from learned slot count (0 -> Not Learned, 1-3 -> Learning, 4 -> Learned)', () => {
    expect(deriveLearnStatusFromCount(0)).toBe('Not Learned');
    expect(deriveLearnStatusFromCount(1)).toBe('Learning');
    expect(deriveLearnStatusFromCount(2)).toBe('Learning');
    expect(deriveLearnStatusFromCount(3)).toBe('Learning');
    expect(deriveLearnStatusFromCount(4)).toBe('Learned');
  });

  it('transitions Standard case status as slots are toggled on and off', () => {
    let learnSlots: Record<string, boolean> = {};
    let learnStatus = {} as ReturnType<typeof setCoreSlotLearnedInMaps>['learnStatus'];

    // 0/4 -> Not Learned
    expect(getCoreDerivedStatus(learnSlots, 7)).toBe('Not Learned');
    expect(countCoreLearnedSlots(learnSlots, 7)).toBe(0);

    // 1/4 -> Learning
    ({learnSlots, learnStatus} = setCoreSlotLearnedInMaps(learnSlots, learnStatus, 7, 'Front Right', true));
    expect(countCoreLearnedSlots(learnSlots, 7)).toBe(1);
    expect(learnStatus[7]).toBe('Learning');
    expect(isCoreSlotLearned(learnSlots, 7, 'Front Right')).toBe(true);
    expect(getCoreSlotBadges(learnSlots, 7)).toEqual({'Front Right': {mastered: true}});

    // 2/4 and 3/4 -> Learning
    ({learnSlots, learnStatus} = setCoreSlotLearnedInMaps(learnSlots, learnStatus, 7, 'Front Left', true));
    ({learnSlots, learnStatus} = setCoreSlotLearnedInMaps(learnSlots, learnStatus, 7, 'Back Right', true));
    expect(countCoreLearnedSlots(learnSlots, 7)).toBe(3);
    expect(learnStatus[7]).toBe('Learning');

    // 4/4 -> Learned
    ({learnSlots, learnStatus} = setCoreSlotLearnedInMaps(learnSlots, learnStatus, 7, 'Back Left', true));
    expect(countCoreLearnedSlots(learnSlots, 7)).toBe(4);
    expect(learnStatus[7]).toBe('Learned');
    expect(getCoreDerivedStatus(learnSlots, 7)).toBe('Learned');

    // Unticking 1 of 4 drops back to Learning
    ({learnSlots, learnStatus} = setCoreSlotLearnedInMaps(learnSlots, learnStatus, 7, 'Back Right', false));
    expect(countCoreLearnedSlots(learnSlots, 7)).toBe(3);
    expect(learnStatus[7]).toBe('Learning');
    expect(learnSlots[makeSlotKey(7, 'Back Right')]).toBeUndefined();

    // Unticking remaining slots returns to Not Learned
    ({learnSlots, learnStatus} = setCoreSlotLearnedInMaps(learnSlots, learnStatus, 7, 'Front Right', false));
    ({learnSlots, learnStatus} = setCoreSlotLearnedInMaps(learnSlots, learnStatus, 7, 'Front Left', false));
    ({learnSlots, learnStatus} = setCoreSlotLearnedInMaps(learnSlots, learnStatus, 7, 'Back Left', false));
    expect(countCoreLearnedSlots(learnSlots, 7)).toBe(0);
    expect(getCoreDerivedStatus(learnSlots, 7)).toBe('Not Learned');
    expect(learnStatus[7]).toBeUndefined();
  });

  it('transitions Advanced case status as slots are toggled on and off', () => {
    let advancedLearnSlots: Record<string, boolean> = {};
    let advancedLearnStatus = {} as ReturnType<typeof setAdvancedSlotLearnedInMaps>['advancedLearnStatus'];
    const caseId = 'adv-case-1';

    ({advancedLearnSlots, advancedLearnStatus} = setAdvancedSlotLearnedInMaps(
      advancedLearnSlots,
      advancedLearnStatus,
      caseId,
      'Back Left',
      true,
    ));
    expect(countAdvancedLearnedSlots(advancedLearnSlots, caseId)).toBe(1);
    expect(advancedLearnStatus[caseId]).toBe('Learning');
    expect(isAdvancedSlotLearned(advancedLearnSlots, caseId, 'Back Left')).toBe(true);
    expect(getAdvancedSlotBadges(advancedLearnSlots, caseId)).toEqual({'Back Left': {mastered: true}});

    for (const slot of SLOTS) {
      ({advancedLearnSlots, advancedLearnStatus} = setAdvancedSlotLearnedInMaps(
        advancedLearnSlots,
        advancedLearnStatus,
        caseId,
        slot,
        true,
      ));
    }
    expect(countAdvancedLearnedSlots(advancedLearnSlots, caseId)).toBe(4);
    expect(advancedLearnStatus[caseId]).toBe('Learned');
    expect(getAdvancedDerivedStatus(advancedLearnSlots, caseId)).toBe('Learned');

    ({advancedLearnSlots, advancedLearnStatus} = setAdvancedSlotLearnedInMaps(
      advancedLearnSlots,
      advancedLearnStatus,
      caseId,
      'Front Right',
      false,
    ));
    expect(countAdvancedLearnedSlots(advancedLearnSlots, caseId)).toBe(3);
    expect(advancedLearnStatus[caseId]).toBe('Learning');
    expect(advancedLearnSlots[makeAdvancedSlotKey(caseId, 'Front Right')]).toBeUndefined();
  });

  it('migrates legacy v4 state: Learned -> 4 slots, Learning -> Front Right, Not Learned -> 0 slots', () => {
    const migrated = migrateLearnProgress(
      4,
      {
        1: 'Learned',
        2: 'Learning',
        3: 'Not Learned',
      },
      {
        'pair-1': 'Learned',
        'pair-2': 'Learning',
        'pair-3': 'Not Learned',
      },
      undefined,
      undefined,
    );

    expect(countCoreLearnedSlots(migrated.learnSlots, 1)).toBe(4);
    expect(migrated.learnStatus[1]).toBe('Learned');

    expect(countCoreLearnedSlots(migrated.learnSlots, 2)).toBe(1);
    expect(isCoreSlotLearned(migrated.learnSlots, 2, 'Front Right')).toBe(true);
    expect(migrated.learnStatus[2]).toBe('Learning');

    expect(countCoreLearnedSlots(migrated.learnSlots, 3)).toBe(0);
    expect(migrated.learnStatus[3]).toBeUndefined();

    expect(countAdvancedLearnedSlots(migrated.advancedLearnSlots, 'pair-1')).toBe(4);
    expect(migrated.advancedLearnStatus['pair-1']).toBe('Learned');

    expect(countAdvancedLearnedSlots(migrated.advancedLearnSlots, 'pair-2')).toBe(1);
    expect(isAdvancedSlotLearned(migrated.advancedLearnSlots, 'pair-2', 'Front Right')).toBe(true);
    expect(migrated.advancedLearnStatus['pair-2']).toBe('Learning');

    expect(countAdvancedLearnedSlots(migrated.advancedLearnSlots, 'pair-3')).toBe(0);
    expect(migrated.advancedLearnStatus['pair-3']).toBeUndefined();
  });

  it('normalizes schema v4 saved states into schema v5 with exact slot maps', () => {
    const normalized = normalizeState({
      schemaVersion: 4,
      learnStatus: {4: 'Learned', 5: 'Learning'},
      advancedLearnStatus: {'adv-4': 'Learned', 'adv-5': 'Learning'},
    });

    expect(normalized.schemaVersion).toBe(LEARN_SLOT_SCHEMA_VERSION);
    expect(countCoreLearnedSlots(normalized.learnSlots, 4)).toBe(4);
    expect(countCoreLearnedSlots(normalized.learnSlots, 5)).toBe(1);
    expect(isCoreSlotLearned(normalized.learnSlots, 5, 'Front Right')).toBe(true);
    expect(countAdvancedLearnedSlots(normalized.advancedLearnSlots, 'adv-4')).toBe(4);
    expect(countAdvancedLearnedSlots(normalized.advancedLearnSlots, 'adv-5')).toBe(1);
    expect(isAdvancedSlotLearned(normalized.advancedLearnSlots, 'adv-5', 'Front Right')).toBe(true);
  });

  it('round-trips per-slot learned state through backup export and restore and migrates legacy backups', () => {
    const base = getDefaultState();
    const core = setCoreSlotLearnedInMaps(base.learnSlots, base.learnStatus, 10, 'Back Left', true);
    const core2 = setCoreSlotLearnedInMaps(core.learnSlots, core.learnStatus, 10, 'Front Right', true);
    let adv = setAdvancedSlotLearnedInMaps(base.advancedLearnSlots, base.advancedLearnStatus, 'edge-1', 'Front Left', true);
    for (const slot of SLOTS) {
      adv = setAdvancedSlotLearnedInMaps(adv.advancedLearnSlots, adv.advancedLearnStatus, 'edge-2', slot, true);
    }

    const withSlots = {
      ...base,
      learnSlots: core2.learnSlots,
      learnStatus: core2.learnStatus,
      advancedLearnSlots: adv.advancedLearnSlots,
      advancedLearnStatus: adv.advancedLearnStatus,
    };

    const json = exportBackupJson(withSlots);
    const parsed = parseBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(countCoreLearnedSlots(parsed.state.learnSlots, 10)).toBe(2);
      expect(isCoreSlotLearned(parsed.state.learnSlots, 10, 'Back Left')).toBe(true);
      expect(isCoreSlotLearned(parsed.state.learnSlots, 10, 'Front Right')).toBe(true);
      expect(parsed.state.learnStatus[10]).toBe('Learning');
      expect(parsed.summary.casesLearned).toBe(0);
      expect(parsed.summary.advancedCasesLearned).toBe(1);
      expect(countAdvancedLearnedSlots(parsed.state.advancedLearnSlots, 'edge-1')).toBe(1);
      expect(countAdvancedLearnedSlots(parsed.state.advancedLearnSlots, 'edge-2')).toBe(4);
    }

    const legacyJson = JSON.stringify({
      schemaVersion: 4,
      learnStatus: {1: 'Learned', 2: 'Learning'},
      advancedLearnStatus: {'adv-a': 'Learned'},
    });
    const parsedLegacy = parseBackupJson(legacyJson);
    expect(parsedLegacy.ok).toBe(true);
    if (parsedLegacy.ok) {
      expect(countCoreLearnedSlots(parsedLegacy.state.learnSlots, 1)).toBe(4);
      expect(countCoreLearnedSlots(parsedLegacy.state.learnSlots, 2)).toBe(1);
      expect(isCoreSlotLearned(parsedLegacy.state.learnSlots, 2, 'Front Right')).toBe(true);
      expect(parsedLegacy.summary.casesLearned).toBe(1);
      expect(parsedLegacy.summary.advancedCasesLearned).toBe(1);
    }
  });
});
