import {describe, expect, it} from 'vitest';
import {F2L_CASES} from '../src/data/cases';
import {SLOTS, makeAdvancedSlotKey, makeSlotKey} from '../src/data/slots';
import {dashboard} from '../src/domain/dashboard';
import {getDefaultState, normalizeState, recordRecentCase} from '../src/domain/storage';

const advanced = [{id: '1', name: 'AF2L-1', subgroup: 'Trapped Corner' as const, slots: F2L_CASES[0].slots}];
const now = new Date('2026-03-25T12:00:00Z');

describe('Home recommendations', () => {
  it('starts with a starter insert and no empty reviews', () => {
    const home = dashboard(getDefaultState(), advanced, now);
    expect(home.info.id).toBe(4);
    expect(home.review).toEqual([]);
    expect(home.continuing).toBe(false);
  });

  it('resumes the last slot, then finds just the remaining slots across both libraries', () => {
    const state = getDefaultState();
    state.recentCases = recordRecentCase([], {kind: 'advanced', id: '1', slot: 'Back Right'});
    const home = dashboard(state, advanced, now);
    expect(home.info.id).toBe('1');
    expect(home.slot).toBe('Back Right');
    state.learnSlots = Object.fromEntries(SLOTS.slice(1).map(s => [makeSlotKey(1, s), true]));
    state.advancedLearnSlots = Object.fromEntries(SLOTS.slice(0,3).map(s => [makeAdvancedSlotKey('1', s), true]));
    const partial = dashboard(state, advanced, now);
    expect(partial.slot).toBe('Back Left');
    expect(partial.almost).toEqual([{id: 1, slot: 'Front Right'}, {id: '1', slot: 'Back Left'}]);
  });

  it('prioritizes a miss over slow and older solves, keeping advanced history after reload', () => {
    const state = getDefaultState();
    state.history = [
      {case: 2, slot: 'Front Right', at: now.toISOString(), result: 'correct', durationMs: 6200},
      {case: 3, slot: 'Front Right', at: now.toISOString(), result: 'correct', durationMs: 900},
      {case: 4, slot: 'Front Right', at: '2026-03-13T12:00:00Z', result: 'correct', durationMs: 900},
    ];
    state.advancedReviews = {'adv:1|Front Right': {at: now.toISOString(), missed: true, ms: null}};
    state.favoriteCases = ['core:1','adv:1'];
    state.recognitionMode = true;
    const restored = normalizeState(state);
    expect(restored.favoriteCases).toEqual(state.favoriteCases);
    expect(restored.recognitionMode).toBe(true);
    expect(dashboard(restored, advanced, now).review.map(t => t.id)).toEqual(['1',4,2,3]);
  });
});
