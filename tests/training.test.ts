import {describe, expect, it} from 'vitest';
import {deck, hasDeck, mixedDeck} from './practiceData';
import {buildPracticeDeckItems} from '../src/domain/practiceScrambles';
import {getDefaultState, normalizeState} from '../src/domain/storage';
import {fourPairs, mirror} from '../src/training/pairs';
import {
  clean,
  defaults,
  qualifies,
  summary,
  rank,
  daily,
  collection,
  rotationless,
  target,
} from '../src/training/model';
import {targetKey} from '../src/domain/dashboard';
import {verifyF2LStatus, isValidNotation} from '../src/domain/cube';
import {SLOTS} from '../src/data/slots';

const items = buildPracticeDeckItems(deck);
const state = getDefaultState();
const good = {key: items[0].key, at: new Date().toISOString(), result: 'correct' as const, durationMs: 5500};
describe('Flow training', () => {
  it('checks each of the available solutions and its reflection', () => {
    expect(new Set(items.map((i) => i.key)).size).toBe(hasDeck ? 380 : 164);
    for (const item of items) {
      expect(targetKey(target(item.key))).toBe(item.key);
      const alg = item.solvingAlgorithm,
        setup = item.scrambleSetup;
      expect(isValidNotation(alg), item.key).toBe(true);
      const status = verifyF2LStatus(setup, alg);
      expect(status, item.key).not.toBe('invalid');
      expect(verifyF2LStatus(mirror(setup), mirror(alg)), item.key).toBe(status);
      if (rotationless(item, state)) expect(status).toBe('full');
    }
  }, 60000);
  it('preserves every solved pair and the cross in 24 orders × 16 insertion choices', () => {
    const orders = new Set<string>();
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 3; b++)
        for (let c = 0; c < 2; c++)
          for (let bits = 0; bits < 16; bits++) {
            const stream = [a / 4, b / 3, c / 2, ...SLOTS.map((_, i) => ((bits >> i) & 1 ? 0.75 : 0.25))];
            const run = fourPairs(() => stream.shift()!);
            orders.add(run.steps.map((s) => s.slot).join());
            expect(verifyF2LStatus(run.setup, run.steps.map((s) => s.alg).join(' '))).toBe('full');
          }
    expect(orders.size).toBe(24);
  }, 60000);
  it('requires clean execution and applies separate recognition thresholds', () => {
    expect(qualifies(good, defaults)).toBe(true);
    for (const row of [
      {...good, revealed: true},
      {...good, durationMs: null},
      {...good, recognitionMs: 1000},
      {...good, executionMs: 7000},
      {...good, executionMs: 500, recognitionMs: 3000},
    ])
      expect(qualifies(row, defaults)).toBe(false);
    expect(qualifies({...good, executionMs: 5000, recognitionMs: 1500}, defaults)).toBe(true);
    expect(summary([good, {...good, revealed: true, durationMs: 60}]).best).toBe(5500);
    expect(summary([{...good, recognitionMs: 5500}]).best).toBeNull();
    expect(clean({...good, revealed: true})).toBe(false);
  });
  it('works offline for starters, incomplete history and mastered users', () => {
    for (const s of [
      state,
      normalizeState({history: [null]}),
      {...state, practice: {...state.practice, mastered: Object.fromEntries(items.map((i) => [i.key, true]))}},
    ]) {
      const list = rank(s, items);
      expect(list.length).toBe(hasDeck ? 380 : 164);
      expect(daily(list, s)).toEqual(daily(list, s));
      expect(new Set(daily(list, s).map((k) => k.split('|')[0])).size).toBe(10);
    }
  });
  it('prioritises misses and rejects malformed collections', () => {
    const pool = buildPracticeDeckItems(mixedDeck);
    const advanced = pool.find((i) => i.kind === 'advanced')!;
    const list = rank({...state, advancedHistory: [{...good, key: advanced.key, result: 'incorrect'}]}, pool);
    expect(list[0].key).toBe(advanced.key);
    expect(collection({name: 'Try', keys: [advanced.key, good.key]})).toBe(true);
    expect(collection({name: 'Try', keys: ['0|Bad Slot']})).toBe(false);
  });
});
