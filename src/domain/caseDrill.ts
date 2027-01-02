import {SLOTS} from '../data/slots';
import type {SlotName} from '../types';

export type Grade = 'Again' | 'Good' | 'Easy';
export interface Rep {
  slot: SlotName;
  grade: Grade;
  ms: number | null;
  revealed: boolean;
}

export function suggestedSlots(current: SlotName, remaining: SlotName[]) {
  if (remaining.length === SLOTS.length) return [current];
  return remaining.length ? remaining : SLOTS;
}

// Cover every slot once per round. Add one extra turn for a miss or assisted solve.
export function drillRound<T extends string>(slots: T[], shuffle: boolean, previous: (Omit<Rep, "slot"> & {slot: T})[] = []) {
  const order = [...slots];
  const latest = new Map(previous.map(rep => [rep.slot, rep]));
  const easy = (slot: T) => {
    const rep = latest.get(slot);
    return Number(rep?.grade === 'Easy' && !rep.revealed);
  };
  if (shuffle) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    // Keep easy slots in rotation, but put them after harder slots.
    order.sort((a, b) => easy(a) - easy(b));
  }
  const retries = order.filter(slot => {
    const last = latest.get(slot);
    return last && (last.grade === 'Again' || last.revealed);
  });
  if (slots.length < 2 || !retries.length) return order;
  // Avoid presenting a retry twice in succession at the round boundary.
  if (retries.at(-1) === order[0]) order.push(order.shift()!);
  return retries.concat(order);
}

export function drillStats(reps: Rep[]) {
  const times = reps.flatMap(r => r.ms === null ? [] : [r.ms]);
  const average = times.length ? times.reduce((sum, t) => sum + t, 0) / times.length : null;
  const successes = reps.filter(r => r.grade !== 'Again' && !r.revealed).length;
  return {average, best: times.length ? Math.min(...times) : null, successes, count: reps.length};
}

export function slotResults(reps: Rep[]) {
  const rows = SLOTS.map(slot => ({slot, ...drillStats(reps.filter(r => r.slot === slot))}))
    .filter(row => row.count);
  const ranked = [...rows].sort((a, b) =>
    a.successes / a.count - b.successes / b.count || (b.average ?? 0) - (a.average ?? 0));
  const [first, second] = ranked;
  const weakest = second && (first.successes / first.count !== second.successes / second.count ||
    first.average !== second.average) ? first.slot : null;
  return {rows, weakest};
}
