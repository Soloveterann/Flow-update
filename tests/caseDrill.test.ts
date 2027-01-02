import {describe, expect, it} from 'vitest';
import {SLOTS} from '../src/data/slots';
import {drillRound, drillStats, slotResults, suggestedSlots, type Rep} from '../src/domain/caseDrill';

describe('case drill', () => {
  const [current, other] = SLOTS;
  const good: Rep = {slot: current, grade: 'Good', ms: 2000, revealed: false};
  const again: Rep = {...good, slot: other, grade: 'Again', ms: 1000};

  it('suggests current, remaining or all according to learned progress', () => {
    expect(suggestedSlots(current, SLOTS)).toEqual([current]);
    for (const n of [1, 2, 3]) {
      expect(suggestedSlots(current, SLOTS.slice(n))).toEqual(SLOTS.slice(n));
    }
    expect(suggestedSlots(current, [])).toEqual(SLOTS);
  });

  it('covers selected slots and revisits misses and reveals until successful', () => {
    const selected = [current, other];
    expect(drillRound(selected, false, [good, again])).toEqual([other, current, other]);
    expect(drillRound(selected, false, [again, {...good, slot: other}])).toEqual(selected);
    expect(drillRound(selected, true, [{...good, revealed: true}]).sort()).toEqual([current, current, other].sort());
    expect(drillRound(selected, true, [{...good, grade: 'Easy'}, {...good, slot: other}])).toEqual([other, current]);
    expect(drillRound([other], true, [again])).toEqual([other]);
  });

  it('uses unassisted rate first and time as a tie-breaker', () => {
    expect(slotResults([good, again]).weakest).toBe(other);
    expect(slotResults([good, {...again, grade: 'Easy'}]).weakest).toBe(current);
    expect(slotResults([good]).weakest).toBeNull();
    expect(slotResults([good, {...good, slot: other}]).weakest).toBeNull();
    expect(drillStats([good, again])).toMatchObject({average: 1500, best: 1000, successes: 1});
    expect(drillStats([{...good, ms: null, revealed: true}])).toMatchObject({average: null, best: null, successes: 0});
  });
});
