import {expect, it} from 'vitest';
import {ghostMove, rateSet, reviewAfterSet, weakDrillKeys} from '../src/domain/drillCoaching';
import {getDefaultState} from '../src/domain/storage';
import {sanitizeDrillPrefs} from '../src/domain/drill';
import {buildPracticeDeckItems} from '../src/domain/practiceScrambles';

it('fades and restores the move strip independently per algorithm', () => {
  let rows = rateSet([], 'R U', 'A', true, 3);
  rows = rateSet(rows, 'R U', 'A', true, 4);
  rows = rateSet(rows, 'F U', 'B', false, 6);
  expect(rows[0]).toMatchObject({firstClean: 3, bestClean: 4, level: 2});
  expect(rows[1]).toMatchObject({firstClean: null, bestClean: null, level: 0});
  rows = rateSet(rows, 'R U', 'A', false, 8);
  expect(rows[1]).toMatchObject({firstClean: 3, bestClean: 4, level: 1});
  for (const level of [0, 1, 2, 3]) {
    expect([0, 1, 2, 3, 4, 5].filter(i => ghostMove(i, level, 6))).toHaveLength(level * 2);
  }
  expect(ghostMove(0, 1, 2)).toBe(true);
});

it('prioritizes missed sets, preserves advanced slot identity and caps queues at eight', () => {
  const state = getDefaultState();
  const items = buildPracticeDeckItems({records: Array.from({length: 12}, (_, i) => ({
    category: i === 11 ? 'Advanced F2L' : 'F2L', case: i === 11 ? 1 : i + 1,
    subgroup: '', slot: 'Front Right', name: 'demo', scramble_setup: "R'", solving_algorithm: 'R',
  }))});
  expect(weakDrillKeys(items, state)).toEqual([]);
  const key = items[11].key;
  const missed = reviewAfterSet([key], key, false);
  state.drillPrefs = sanitizeDrillPrefs({ghostMode: true, reviewKeys: missed});
  expect(state.drillPrefs.ghostMode).toBe(true);
  expect(weakDrillKeys(items, state)).toEqual([key]);
  state.drillPrefs.reviewKeys = reviewAfterSet(missed, key, true);
  expect(weakDrillKeys(items, state)).toEqual([]);
  state.practice.streaks = Object.fromEntries(items.map(item => [item.key, 0]));
  expect(weakDrillKeys(items, state)).toHaveLength(8);
});
