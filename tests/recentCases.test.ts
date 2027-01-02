import {describe, expect, it} from 'vitest';
import {
  getDefaultState,
  MAX_RECENT_CASES,
  normalizeState,
  recordRecentCase,
  sanitizeRecentCases,
} from '../src/domain/storage.ts';

describe('Recently viewed cases storage helpers', () => {
  it('defaults to an empty list and clears cleanly on default state', () => {
    expect(getDefaultState().recentCases).toEqual([]);
    expect(normalizeState({}).recentCases).toEqual([]);
  });

  it('prepends, deduplicates by kind+id, preserves slot, and caps at MAX_RECENT_CASES', () => {
    let list = recordRecentCase([], {kind: 'core', id: '1', slot: 'Front Right'}, '2026-12-01T10:00:00.000Z');
    list = recordRecentCase(list, {kind: 'advanced', id: '3', slot: 'Back Left'}, '2026-12-01T10:01:00.000Z');
    list = recordRecentCase(list, {kind: 'core', id: '1', slot: 'Front Left'}, '2026-12-01T10:02:00.000Z');

    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({kind: 'core', id: '1', slot: 'Front Left'});
    expect(list[1]).toMatchObject({kind: 'advanced', id: '3', slot: 'Back Left'});

    for (let i = 2; i <= 14; i++) {
      list = recordRecentCase(list, {kind: 'core', id: String(i), slot: 'Front Right'});
    }
    expect(list).toHaveLength(MAX_RECENT_CASES);
    expect(list[0].id).toBe('14');
  });

  it('prunes invalid entries and normalizes unknown slots safely', () => {
    const cleaned = sanitizeRecentCases([
      {kind: 'bogus', id: '1', slot: 'Front Right', viewedAt: '2026-12-01T10:00:00.000Z'},
      {kind: 'core', id: '99', slot: 'Front Right', viewedAt: '2026-12-01T10:00:00.000Z'},
      {kind: 'core', id: '0', slot: 'Front Right', viewedAt: '2026-12-01T10:00:00.000Z'},
      {kind: 'core', id: '7', slot: 'Invalid Slot', viewedAt: 'not-a-date'},
      {kind: 'core', id: 7, slot: 'Back Right', viewedAt: '2026-12-01T10:05:00.000Z'},
      {kind: 'advanced', id: '  ', slot: 'Front Right', viewedAt: '2026-12-01T10:05:00.000Z'},
      {kind: 'advanced', id: '12', slot: 'Back Right', viewedAt: '2026-12-01T10:06:00.000Z'},
    ]);

    expect(cleaned).toHaveLength(2);
    expect(cleaned[0]).toMatchObject({kind: 'core', id: '7', slot: 'Front Right'});
    expect(cleaned[1]).toMatchObject({kind: 'advanced', id: '12', slot: 'Back Right'});
  });
});
