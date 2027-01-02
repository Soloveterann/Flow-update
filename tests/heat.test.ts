import {it, expect} from 'vitest';
import {activityWindow, measure, weakest} from '../src/training/heat';
import {defaults, summary} from '../src/training/model';
import {dayKey} from '../src/domain/activity';

it('grades measured times against personal targets and ignores missing measurements', () => {
  const heat = (durationMs: number | null) =>
    measure(
      'Execution',
      summary([{key: '1|Front Right', at: '', result: 'correct', durationMs}]),
      {...defaults, execution: 4},
      0,
      1,
      true,
    );
  const slots = [null, 4000, 6000, 6100].map((t, i) => ({heat: heat(t), key: String(i)}));
  expect(slots.map((s) => s.heat.level)).toEqual([0, 3, 2, 1]);
  expect(weakest(slots)).toEqual(['3', '2']);
  expect(weakest(Array.from({length: 14}, (_, i) => ({key: String(i), heat: heat(7100)})))).toHaveLength(10);
});
it('keeps calendar weeks aligned across years and excludes future and out-of-period days', () => {
  const today = new Date(2026, 0, 1);
  const dates = (page: number, range: number) => activityWindow(today, page, range).filter((d): d is Date => !!d);
  expect(dates(0, 7).map(dayKey)).toEqual([
    '2025-12-26',
    '2025-12-27',
    '2025-12-28',
    '2025-12-29',
    '2025-12-30',
    '2025-12-31',
    '2026-01-01',
  ]);
  expect(dates(0, 0)[0].getDay()).toBe(1);
  expect(dates(1, 0).at(-1)!.getDay()).toBe(0);
  expect(dates(0, 90).length + dates(1, 90).length).toBe(90);
});
