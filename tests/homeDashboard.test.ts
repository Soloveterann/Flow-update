import {describe, expect, it} from 'vitest';
import {
  combinedCountsByDay,
  countDueReviewSlots,
  dayKey,
  getTodayActivity,
} from '../src/domain/activity';
import {buildBackupPayload, parseBackupJson} from '../src/domain/backup';
import {summarizeDrillBests} from '../src/domain/coach';
import {
  addDrillRepsByDay,
  consumeDrillNewBestFlare,
  markDrillNewBestFlare,
  sanitizeDrillRepsByDay,
} from '../src/domain/drill';
import {getDefaultState, migrateState} from '../src/domain/storage';
import {F2L_CASES} from '../src/data/cases';
import {
  buildFibonacciSphere,
  projectTesseractVertex,
  TESSERACT_EDGES,
  TESSERACT_VERTICES,
} from '../src/components/home/tesseractMath';

describe('daily drill reps & combined today activity', () => {
  it('sanitizes drillRepsByDay keys and positive integer counts', () => {
    expect(sanitizeDrillRepsByDay(null)).toEqual({});
    expect(
      sanitizeDrillRepsByDay({
        '2026-12-26': 12.9,
        '2026-12-25': 0,
        '2026-12-24': -5,
        'bad-key': 10,
        '2026-12-23': '7',
        ' 2026-12-22 ': 4,
      }),
    ).toEqual({
      '2026-12-26': 12,
      '2026-12-22': 4,
    });
  });

  it('adds drill reps to local calendar date key without mutating previous map', () => {
    const day = new Date(2026, 11, 26, 14, 30, 0);
    const prev = {'2026-12-26': 6};
    const next = addDrillRepsByDay(prev, 10, day);
    expect(prev).toEqual({'2026-12-26': 6});
    expect(next).toEqual({'2026-12-26': 16});
    expect(addDrillRepsByDay(next, 0, day)).toBe(next);
  });

  it('combines practice attempts and drill reps for today progress and streak', () => {
    const now = new Date(2026, 11, 26, 15, 0, 0);
    const yesterday = new Date(2026, 11, 25, 18, 0, 0);
    const twoDaysAgo = new Date(2026, 11, 24, 9, 0, 0);

    const history = [
      {case: 1, slot: 'Front Right' as const, result: 'correct' as const, durationMs: 2100, at: now.toISOString()},
      {case: 2, slot: 'Front Right' as const, result: 'correct' as const, durationMs: 2400, at: now.toISOString()},
      {case: 3, slot: 'Front Right' as const, result: 'correct' as const, durationMs: 2500, at: twoDaysAgo.toISOString()},
    ];
    // Yesterday had drill reps only — streak should stay unbroken at 3 days!
    const drillRepsByDay = {
      [dayKey(now)]: 8,
      [dayKey(yesterday)]: 12,
    };

    const combined = combinedCountsByDay(history, drillRepsByDay);
    expect(combined.get(dayKey(now))).toBe(10);
    expect(combined.get(dayKey(yesterday))).toBe(12);
    expect(combined.get(dayKey(twoDaysAgo))).toBe(1);

    const today = getTodayActivity(history, drillRepsByDay, 20, now);
    expect(today.practiceReps).toBe(2);
    expect(today.drillReps).toBe(8);
    expect(today.totalReps).toBe(10);
    expect(today.goal).toBe(20);
    expect(today.pct).toBe(50);
    expect(today.streak.current).toBe(3);
    expect(today.streak.activeToday).toBe(true);
  });

  it('counts only due or overdue SRS slots', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const srs = {
      '1|Front Right': {reps: 1, intervalDays: 1, ease: 2.5, dueAt: '2026-12-25T12:00:00.000Z', lastReviewedAt: '2026-12-24T12:00:00.000Z'},
      '2|Front Right': {reps: 1, intervalDays: 1, ease: 2.5, dueAt: '2026-12-26T12:00:00.000Z', lastReviewedAt: '2026-12-25T12:00:00.000Z'},
      '3|Front Right': {reps: 2, intervalDays: 6, ease: 2.5, dueAt: '2026-12-30T12:00:00.000Z', lastReviewedAt: '2026-12-24T12:00:00.000Z'},
    };
    expect(countDueReviewSlots(srs, now)).toBe(2);
    expect(countDueReviewSlots(undefined, now)).toBe(0);
  });
});

describe('summarizeDrillBests', () => {
  it('returns empty summary when no drill bests exist', () => {
    expect(summarizeDrillBests({drillBestSpeeds: {}, preferred: {}, custom: {}})).toEqual({
      fastest: [],
      slowest: null,
      totalCount: 0,
    });
  });

  it('omits slowest when there are 3 or fewer bests so rows do not duplicate', () => {
    const alg1 = F2L_CASES[0].slots['Front Right'].algorithm;
    const alg2 = F2L_CASES[1].slots['Front Right'].algorithm;
    const alg3 = F2L_CASES[2].slots['Front Right'].algorithm;
    const res = summarizeDrillBests({
      drillBestSpeeds: {[alg1]: 5.2, [alg2]: 3.1, [alg3]: 4.0},
      preferred: {},
      custom: {},
    });
    expect(res.totalCount).toBe(3);
    expect(res.fastest.map(x => x.bestMps)).toEqual([5.2, 4.0, 3.1]);
    expect(res.slowest).toBeNull();
  });

  it('returns top 3 fastest and slowest distinct entry with resolved case labels', () => {
    const alg1 = F2L_CASES[0].slots['Front Right'].algorithm;
    const alg2 = F2L_CASES[1].slots['Front Right'].algorithm;
    const alg3 = F2L_CASES[2].slots['Front Right'].algorithm;
    const alg4 = F2L_CASES[3].slots['Front Right'].algorithm;
    const customAlg = "M' U M U2 M' U M";

    const res = summarizeDrillBests({
      drillBestSpeeds: {
        [alg1]: 6.5,
        [alg2]: 4.8,
        [alg3]: 5.1,
        [alg4]: 1.9,
        [customAlg]: 3.2,
      },
      preferred: {},
      custom: {},
    });

    expect(res.totalCount).toBe(5);
    expect(res.fastest.map(x => x.bestMps)).toEqual([6.5, 5.1, 4.8]);
    expect(res.fastest[0].caseNo).toBe(F2L_CASES[0].case);
    expect(res.fastest[0].label).toBe(`F2L-${F2L_CASES[0].case}`);
    expect(res.slowest?.bestMps).toBe(1.9);
    expect(res.slowest?.caseNo).toBe(F2L_CASES[3].case);
    expect(res.slowest?.label).toBe(`F2L-${F2L_CASES[3].case}`);
  });
});

describe('backup & legacy migration for drillRepsByDay', () => {
  it('defaults drillRepsByDay to {} when loading legacy state without it', () => {
    const migrated = migrateState({learnStatus: {1: 'Learned'}, dailyGoal: 30});
    expect(migrated.drillRepsByDay).toEqual({});
    expect(migrated.dailyGoal).toBe(30);
  });

  it('round-trips drillRepsByDay and dailyGoal through JSON backup', () => {
    const base = getDefaultState();
    base.dailyGoal = 45;
    base.drillRepsByDay = {'2026-12-26': 24, '2026-12-25': 15};
    const json = JSON.stringify(buildBackupPayload(base, new Date('2026-12-26T12:00:00Z')));
    const parsed = parseBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.dailyGoal).toBe(45);
      expect(parsed.state.drillRepsByDay).toEqual({'2026-12-26': 24, '2026-12-25': 15});
    }
  });
});

describe('4D core flare flag & tesseract geometry', () => {
  it('consumes the new-best flare flag once', () => {
    const store = new Map<string, string>();
    const prev = (globalThis as {sessionStorage?: Storage}).sessionStorage;
    (globalThis as {sessionStorage?: unknown}).sessionStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    try {
      expect(consumeDrillNewBestFlare()).toBe(false);
      markDrillNewBestFlare(12345);
      expect(consumeDrillNewBestFlare()).toBe(true);
      expect(consumeDrillNewBestFlare()).toBe(false);
    } finally {
      (globalThis as {sessionStorage?: unknown}).sessionStorage = prev;
    }
  });

  it('defines canonical tesseract topology and 41 unit-sphere case nodes', () => {
    expect(TESSERACT_VERTICES).toHaveLength(16);
    expect(TESSERACT_EDGES).toHaveLength(32);

    const sphere = buildFibonacciSphere(41);
    expect(sphere).toHaveLength(41);
    for (const pt of sphere) {
      const len = Math.hypot(pt.x, pt.y, pt.z);
      expect(len).toBeCloseTo(1, 5);
    }

    const out = {x: 0, y: 0, z: 0, wDepth: 0};
    projectTesseractVertex(TESSERACT_VERTICES[0], 0.5, 0.3, 0.1, 3.15, 0.8, out);
    expect(Number.isFinite(out.x)).toBe(true);
    expect(Number.isFinite(out.y)).toBe(true);
    expect(Number.isFinite(out.z)).toBe(true);
    expect(out.wDepth).toBeGreaterThanOrEqual(0);
    expect(out.wDepth).toBeLessThanOrEqual(1);
  });
});
