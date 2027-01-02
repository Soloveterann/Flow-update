import {F2L_CASES} from '../data/cases';
import {SLOTS, makeAdvancedSlotKey, makeSlotKey} from '../data/slots';
import type {AdvancedF2LCase, AppState, SlotName} from '../types';
import {computeNextUp, STARTER_TRACK_THRESHOLD} from './coach';

export type Target = {id: string | number; slot: SlotName};
export type DrillRequest = Target & {targets?: Target[]; title?: string};
export const targetKey = ({id, slot}: Target) =>
  typeof id === 'number' ? makeSlotKey(id, slot) : makeAdvancedSlotKey(id, slot);
export function learned(state: AppState, target: Target) {
  return !!(typeof target.id === 'number' ? state.learnSlots : state.advancedLearnSlots)?.[targetKey(target)];
}

export function dashboard(state: AppState, advanced: AdvancedF2LCase[], now = new Date()) {
  const cases = [
    ...F2L_CASES.map(c => ({id: c.case, name: 'F2L-' + c.case, group: c.group, slots: c.slots})),
    ...advanced.map(c => ({...c, group: c.subgroup})),
  ].map(c => ({...c, missing: SLOTS.filter(slot => !learned(state, {id: c.id, slot}))}));
  const recent = (state.recentCases ?? []).flatMap(r => {
    const info = cases.find(c => c.id === (r.kind === 'core' ? Number(r.id) : r.id));
    return info ? [{info, slot: r.slot}] : [];
  });
  const almost = cases.filter(c => c.missing.length === 1).map(c => ({id: c.id, slot: c.missing[0]}));
  const latest = new Map(Object.entries(state.advancedReviews ?? {}));
  for (const h of state.history) {
    if (!h || !Number.isFinite(Date.parse(h.at))) continue;
    latest.set(makeSlotKey(h.case, h.slot), {at: h.at, missed: h.result !== 'correct' || !!h.revealed,
      ms: h.executionMs ?? h.durationMs});
  }
  const review = cases.flatMap(c => SLOTS.flatMap(slot => {
    const target = {id: c.id, slot};
    const key = targetKey(target);
    const last = latest.get(key);
    const alg = state.preferred[key] || c.slots[slot].algorithm;
    const speed = state.drillBestSpeeds?.[alg];
    if (!last && !speed && !learned(state, target)) return [];
    // Prioritize misses, then slow execution and time away (up to two weeks).
    const age = last ? Math.max(0, (now.getTime() - Date.parse(last.at)) / 86400000) : 7;
    const due=Date.parse(state.srs[key]?.dueAt)<=now.getTime();
    const slow=!!last?.ms&&last.ms>(state.training?.execution??6)*1000;
    const reason=last?.missed?'Last attempt missed or assisted':due?'Due for spaced review':slow?
      ((last?.ms??0)/1000).toFixed(1)+'s · above your target':last?Math.floor(age)+' days since practice':'Ready for a timed review';
    const score = (due?10:0)+(slow?5:0)+(last?.missed ? 30 : 0) + Math.min(14, age) +
      Math.min(12, (last?.ms ?? 0) / 1000) + (speed ? Math.max(0, 5 - speed) : 0);
    return [{...target, score,reason,due,slow}];
  })).sort((a,b) => b.score - a.score).slice(0, 5);
  const next = computeNextUp(state, now, advanced);
  const resume = recent[0]?.info.missing.length ? recent[0] : undefined;
  const complete = advanced.length > 0 && cases.every(c => !c.missing.length);
  const prioritizeReview = complete || (!resume && next.coreLearned >= STARTER_TRACK_THRESHOLD &&
    !!review.length && (latest.get(targetKey(review[0]))?.missed || next.kind === 'slow-drill'));
  const focus = prioritizeReview ? review[0] : undefined;
  const info = resume?.info ?? cases.find(c => c.id === focus?.id) ??
    cases.find(c => c.missing.length && c.missing.length < 4) ??
    cases.find(c => c.id === (next.advancedId ?? next.caseNo) && c.missing.length) ??
    cases.find(c => c.missing.length) ?? cases[0];
  const preferred = resume?.slot ?? next.slot;
  const slot = focus?.slot ?? (info.missing.includes(preferred) ? preferred : info.missing[0] ?? preferred);
  return {info, slot, almost, review, recent, complete, prioritizeReview, continuing: !!resume || info.missing.length < 4};
}
