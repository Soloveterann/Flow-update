import {describe, expect, it} from 'vitest';
import {
  buildHeatmap,
  computeStreak,
  countsByDay,
  dayKey,
  lastSevenDays,
  pickReviewCases,
} from '../src/domain/activity.ts';
import type {AttemptResult, HistoryEntry} from '../src/types/index.ts';

function historyEntry(caseNo: number, result: AttemptResult, at: Date): HistoryEntry {
  return {
    case: caseNo,
    slot: 'Front Right',
    result,
    durationMs: null,
    at: at.toISOString(),
  };
}

describe('practice activity helpers', () => {
  it('formats local day keys and counts graded attempts by day', () => {
    const day = new Date(2025, 4, 10, 12);
    const counts = countsByDay([
      historyEntry(1, 'correct', new Date(2025, 4, 10, 8)),
      historyEntry(2, 'incorrect', new Date(2025, 4, 10, 22)),
      historyEntry(3, 'correct', new Date(2025, 4, 9, 23)),
      {...historyEntry(4, 'correct', day), at: 'not-a-date'},
    ]);

    expect(dayKey(day)).toBe('2025-05-10');
    expect([...counts.entries()]).toEqual([
      ['2025-05-10', 2],
      ['2025-05-09', 1],
    ]);
  });

  it('keeps a streak active when today has not started yet and tracks the best run', () => {
    const now = new Date(2025, 0, 10, 12);
    const streak = computeStreak(
      new Map([
        ['2025-01-09', 1],
        ['2025-01-08', 2],
        ['2025-01-07', 1],
        ['2025-01-03', 1],
      ]),
      now,
    );

    expect(streak).toEqual({current: 3, best: 3, activeToday: false});
  });

  it('builds Monday-first heatmap columns and marks future dates', () => {
    const now = new Date(2025, 0, 8, 12);
    const columns = buildHeatmap(new Map([['2025-01-07', 4]]), 2, now);

    expect(columns).toHaveLength(2);
    expect(columns[1].map(day => day.key)).toEqual([
      '2025-01-06',
      '2025-01-07',
      '2025-01-08',
      '2025-01-09',
      '2025-01-10',
      '2025-01-11',
      '2025-01-12',
    ]);
    expect(columns[1][1].count).toBe(4);
    expect(columns[1].slice(3).every(day => day.future)).toBe(true);
  });

  it('returns seven recent days oldest-first with their counts', () => {
    const days = lastSevenDays(new Map([['2025-01-04', 5]]), new Date(2025, 0, 8, 12));

    expect(days).toHaveLength(7);
    expect(days[0].key).toBe('2025-01-02');
    expect(days[2].count).toBe(5);
    expect(days[6].key).toBe('2025-01-08');
  });

  it('puts a case with a recent miss ahead of the general review queue', () => {
    const now = new Date(2025, 0, 10, 12);
    const review = pickReviewCases(
      [
        historyEntry(1, 'incorrect', new Date(2025, 0, 9, 12)),
        historyEntry(2, 'correct', new Date(2025, 0, 9, 12)),
      ],
      {},
      3,
      now,
    );

    expect(review).toHaveLength(3);
    expect(review[0]).toMatchObject({caseNo: 1, misses: 1, attempts: 1});
  });
});
