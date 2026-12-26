import {describe, expect, it} from 'vitest';
import {
  ADVANCED_UNLOCK_THRESHOLD,
  classifyAlgStyle,
  computeEfficiencyStats,
  computeNextUp,
  countAdvancedLearned,
  countCaseMasteredSlots,
  countCoreLearned,
  countCoreMastered,
  countRotations,
  findSlowestDrillCase,
  isAdvancedCasesVisible,
  STARTER_TRACK_CASES,
} from '../src/domain/coach.ts';
import {getCaseByNumber} from '../src/data/cases.ts';
import {makeSlotKey, SLOTS} from '../src/data/slots.ts';
import {getDefaultState, normalizeState} from '../src/domain/storage.ts';

describe('Coach logic, starter track, efficiency & advanced visibility', () => {
  it('follows fixed pedagogical starter track until 8 learned or skipped', () => {
    const s = getDefaultState();
    const first = computeNextUp(s);
    expect(first.kind).toBe('starter');
    expect(first.caseNo).toBe(STARTER_TRACK_CASES[0]);
    expect(first.coreLearned).toBe(0);
    expect(first.allCoreLearned).toBe(false);

    // Mark first starter case learned -> advances to second
    s.learnStatus[STARTER_TRACK_CASES[0]] = 'Learned';
    const second = computeNextUp(s);
    expect(second.kind).toBe('starter');
    expect(second.caseNo).toBe(STARTER_TRACK_CASES[1]);
    expect(second.coreLearned).toBe(1);

    // Skipping starter track moves directly to review queue
    s.starterTrackSkipped = true;
    const skipped = computeNextUp(s);
    expect(skipped.kind).toBe('review');

    // Reaching 8 core learned also exits starter track automatically
    s.starterTrackSkipped = false;
    for (const cNo of STARTER_TRACK_CASES) {
      s.learnStatus[cNo] = 'Learned';
    }
    expect(countCoreLearned(s.learnStatus)).toBe(8);
    expect(computeNextUp(s).kind).toBe('review');
  });

  it('keeps core denominator at 41 and celebrates + recommends advanced at 41/41', () => {
    const s = getDefaultState();
    s.advancedLearnStatus = {'1': 'Learned', '2': 'Learned'};
    expect(countCoreLearned(s.learnStatus)).toBe(0);
    expect(countAdvancedLearned(s.advancedLearnStatus)).toBe(2);

    for (let i = 1; i <= 41; i++) {
      s.learnStatus[i] = 'Learned';
    }
    const advCases = [
      {id: '1', name: 'AF2L-1', subgroup: 'Trapped Corner'},
      {id: '2', name: 'AF2L-2', subgroup: 'Trapped Corner'},
      {id: '3', name: 'AF2L-3', subgroup: 'Trapped Corner'},
    ];
    const next = computeNextUp(s, new Date(), advCases);
    expect(next.coreLearned).toBe(41);
    expect(next.allCoreLearned).toBe(true);
    expect(next.kind).toBe('advanced');
    expect(next.advancedId).toBe('3');
  });

  it('gates advanced cases behind 20 learned unless toggled explicitly', () => {
    const s = getDefaultState();
    expect(isAdvancedCasesVisible(s)).toBe(false);

    s.showAdvancedCases = true;
    expect(isAdvancedCasesVisible(s)).toBe(true);

    s.showAdvancedCases = undefined;
    for (let i = 1; i <= ADVANCED_UNLOCK_THRESHOLD - 1; i++) {
      s.learnStatus[i] = 'Learned';
    }
    expect(isAdvancedCasesVisible(s)).toBe(false);

    s.learnStatus[ADVANCED_UNLOCK_THRESHOLD] = 'Learned';
    expect(isAdvancedCasesVisible(s)).toBe(true);

    // Explicit toggle off overrides threshold
    s.showAdvancedCases = false;
    expect(isAdvancedCasesVisible(s)).toBe(false);
  });

  it('counts core mastered cases and per-case mastered slots accurately', () => {
    const s = getDefaultState();
    s.practice.mastered[makeSlotKey(1, 'Front Right')] = true;
    s.practice.mastered[makeSlotKey(1, 'Back Left')] = true;
    expect(countCaseMasteredSlots(s.practice.mastered, 1)).toBe(2);
    expect(countCoreMastered(s.practice.mastered)).toBe(0);

    for (const slot of SLOTS) {
      s.practice.mastered[makeSlotKey(1, slot)] = true;
    }
    expect(countCaseMasteredSlots(s.practice.mastered, 1)).toBe(4);
    expect(countCoreMastered(s.practice.mastered)).toBe(1);
  });

  it('counts whole-cube rotations, classifies styles, and summarizes efficiency', () => {
    expect(countRotations("R U R'")).toBe(0);
    expect(countRotations("y U' L' U L")).toBe(1);
    expect(countRotations("y2 x U R'")).toBe(2);

    expect(classifyAlgStyle("R' F R F'", false)).toBe('sledgehammer');
    expect(classifyAlgStyle("R U R'", true)).toBe('intuitive');
    expect(classifyAlgStyle("U R U' R'", false)).toBe('rotationless');
    expect(classifyAlgStyle("y U' L' U L", false)).toBeNull();

    const empty = computeEfficiencyStats([]);
    expect(empty.totalTracked).toBe(0);
    expect(empty.avgRotations).toBeNull();

    const stats = computeEfficiencyStats([
      {at: '2026-01-01T10:00:00.000Z', case: 1, slot: 'Front Right', result: 'correct', durationMs: 1200, rotations: 0},
      {at: '2026-01-01T10:01:00.000Z', case: 1, slot: 'Front Left', result: 'correct', durationMs: 1500, rotations: 1},
      {at: '2026-01-01T10:02:00.000Z', case: 2, slot: 'Back Right', result: 'correct', durationMs: 1100, rotations: 0},
      {at: '2026-01-01T10:03:00.000Z', case: 2, slot: 'Back Left', result: 'incorrect', durationMs: 2400, rotations: 3},
    ]);
    expect(stats.totalTracked).toBe(4);
    expect(stats.avgRotations).toBe(1);
    expect(stats.rotationlessCount).toBe(2);
    expect(stats.rotationlessPct).toBe(50);
  });

  it('counts core learned cases consistently across edge cases and matches computeNextUp', () => {
    const empty = getDefaultState();
    expect(countCoreLearned(undefined)).toBe(0);
    expect(countCoreLearned(empty.learnStatus)).toBe(0);
    expect(computeNextUp(empty).coreLearned).toBe(0);

    // Partial + Learning/Not Learned + out-of-range keys + advanced learned
    const partial = getDefaultState();
    partial.learnStatus = {
      0: 'Learned',
      1: 'Learned',
      2: 'Learning',
      3: 'Not Learned',
      4: 'Learned',
      42: 'Learned',
      999: 'Learned',
    };
    partial.advancedLearnStatus = {'1': 'Learned', '2': 'Learned'};
    expect(countCoreLearned(partial.learnStatus)).toBe(2);
    expect(computeNextUp(partial).coreLearned).toBe(2);

    // All 41 learned
    const full = getDefaultState();
    for (let i = 1; i <= 41; i++) {
      full.learnStatus[i] = 'Learned';
    }
    full.learnStatus[42] = 'Learned';
    expect(countCoreLearned(full.learnStatus)).toBe(41);
    expect(computeNextUp(full).coreLearned).toBe(41);
  });

  it('normalizes legacy removed pages cleanly and preserves viewState', () => {
    const fromLookahead = normalizeState({
      page: 'lookahead',
      starterTrackSkipped: true,
      showAdvancedCases: true,
      viewState: {
        scrollBySection: {'learn-library': 420},
        casesLastView: 'detail',
      },
    });
    expect(fromLookahead.page).toBe('home');
    expect(fromLookahead.viewState?.scrollBySection['cases-library']).toBe(420);
    expect(fromLookahead.viewState?.casesLastView).toBe('detail');
    expect(fromLookahead.starterTrackSkipped).toBe(true);
    expect(fromLookahead.showAdvancedCases).toBe(true);

    expect(normalizeState({page: 'practice'}).page).toBe('practice');
    expect(normalizeState({page: 'finger-tricks'}).page).toBe('home');
    expect(normalizeState({page: 'progress'}).page).toBe('home');
    expect(normalizeState({page: 'complete'}).page).toBe('home');
  });

  it('suggests the slowest saved drill best below 3 MPS without overriding due reviews', () => {
    const s = getDefaultState();
    s.starterTrackSkipped = true;

    const algCase4 = getCaseByNumber(4).slots['Front Right'].algorithm;
    const algCase1 = getCaseByNumber(1).slots['Front Right'].algorithm;
    const algCase2 = getCaseByNumber(2).slots['Back Left'].algorithm;

    // Speeds >= 3 MPS do not trigger slow-drill suggestion
    s.drillBestSpeeds = {[algCase4]: 3.0, [algCase1]: 5.2};
    expect(findSlowestDrillCase(s)).toBeNull();
    expect(computeNextUp(s).kind).toBe('review');

    // Adds two slow algs below 3 MPS -> picks slowest (case 2 BL at 1.8 MPS)
    s.drillBestSpeeds = {[algCase4]: 2.6, [algCase2]: 1.8, [algCase1]: 4.0};
    const match = findSlowestDrillCase(s);
    expect(match?.caseNo).toBe(2);
    expect(match?.slot).toBe('Back Left');
    expect(match?.bestMps).toBe(1.8);

    const nextSlow = computeNextUp(s);
    expect(nextSlow.kind).toBe('slow-drill');
    expect(nextSlow.caseNo).toBe(2);
    expect(nextSlow.slot).toBe('Back Left');
    expect(nextSlow.slowDrillMps).toBe(1.8);

    // Due SM-2 review takes precedence over slow-drill suggestion
    const dueNow = new Date('2026-12-26T12:00:00.000Z');
    s.srs[makeSlotKey(10, 'Front Right')] = {
      reps: 1,
      intervalDays: 1,
      ease: 2.5,
      dueAt: '2026-12-25T12:00:00.000Z',
      lastReviewedAt: '2026-12-24T12:00:00.000Z',
    };
    const nextDue = computeNextUp(s, dueNow);
    expect(nextDue.kind).toBe('review');
    expect(nextDue.caseNo).toBe(10);
    expect(nextDue.dueSlots).toBe(1);
  });
});
