import type {AppState, AttemptResult, SlotName} from '../types';
import {SLOTS} from '../data/slots';
import type {Target} from '../domain/dashboard';
import {targetKey, learned} from '../domain/dashboard';
import {dayKey} from '../domain/activity';
import {isRotationless, verifyF2LSolved} from '../domain/cube';
import {resolvePracticeSolution, type PracticeCaseItem} from '../domain/practiceScrambles';

export interface Trial {
  key: string;
  at: string;
  result: AttemptResult;
  durationMs: number | null;
  recognitionMs?: number | null;
  executionMs?: number | null;
  revealed?: boolean;
}
export interface Collection {
  name: string;
  keys: string[];
}
export interface Preferences {
  count: number;
  execution: number;
  recognition: number;
  left: boolean;
  revealKey: string;
  restartKey: string;
  automatic: boolean;
}
export const defaults: Preferences = {
  count: 5,
  execution: 6,
  recognition: 2,
  left: false,
  revealKey: 'r',
  restartKey: 'r',
  automatic: true,
};
export const prefs = (s: AppState) => ({...defaults, ...s.training});
export function readPrefs(v: Partial<Preferences> | undefined): Preferences {
  const number = (x: unknown, d: number, max: number) =>
    typeof x === 'number' && Number.isFinite(x) && x >= 1 && x <= max ? x : d;
  const key = (x: unknown) => (typeof x === 'string' && /^[a-z]$/i.test(x) ? x.toLowerCase() : 'r');
  return {
    count: Math.round(number(v?.count, 5, 30)),
    execution: number(v?.execution, 6, 120),
    recognition: number(v?.recognition, 2, 60),
    left: v?.left === true,
    automatic: v?.automatic !== false,
    revealKey: key(v?.revealKey),
    restartKey: key(v?.restartKey),
  };
}
export function target(key: string): Target {
  const [id, slot] = key.split('|');
  return {id: id.startsWith('adv:') ? id.slice(4) : Number(id), slot: slot as SlotName};
}
export const validKey = (k: unknown): k is string =>
  typeof k === 'string' && /^(?:adv:[\da-zA-Z-]+|[1-9]|[1-3]\d|4[01])\|(Front|Back) (Left|Right)$/.test(k);
export function collection(v: unknown): v is Collection {
  const c = v as Collection;
  return (
    !!c &&
    typeof c.name === 'string' &&
    !!c.name.trim() &&
    c.name.length <= 60 &&
    Array.isArray(c.keys) &&
    c.keys.length <= 380 &&
    c.keys.every(validKey)
  );
}
export const clean = (a: Pick<Trial, 'result' | 'revealed'>) => a.result === 'correct' && !a.revealed;
export const execution = (a: Trial) => a.executionMs ?? (a.recognitionMs == null ? a.durationMs : null);
export function qualifies(a: Trial, p: Preferences) {
  const ms = execution(a);
  return (
    clean(a) &&
    ms != null &&
    ms > 0 &&
    ms <= 1000 * p.execution &&
    (a.recognitionMs == null || a.recognitionMs <= 1000 * p.recognition)
  );
}
export function trials(s: AppState): Trial[] {
  return [...s.history.map((h) => ({...h, key: h.case + '|' + h.slot})), ...(s.advancedHistory ?? [])].sort((a, b) =>
    a.at.localeCompare(b.at),
  );
}
export const seconds = (ms: number | null | undefined) => (ms == null ? '—' : (ms / 1000).toFixed(2) + 's');
export const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
export function summary(rows: Trial[]) {
  const ok = rows.filter(clean);
  const times = ok.flatMap((r) => (execution(r) != null && r.durationMs ? [r.durationMs] : []));
  const mean = avg(times);
  return {
    timesOk: ok.length,
    total: rows.length,
    accuracy: rows.length ? Math.round((ok.length / rows.length) * 100) + '%' : '—',
    best: times.length ? Math.min(...times) : null,
    mean,
    spread: mean && times.length > 1 ? Math.sqrt(avg(times.map((t) => (t - mean) ** 2))!) : null,
    recognition: avg(rows.flatMap((r) => (r.recognitionMs ? [r.recognitionMs] : []))),
    execution: avg(ok.flatMap((r) => (execution(r) ? [execution(r)!] : []))),
  };
}
export function group(rows: Trial[]) {
  const map = new Map<string, Trial[]>();
  for (const row of rows) {
    if (!map.has(row.key)) map.set(row.key, []);
    map.get(row.key)!.push(row);
  }
  return map;
}
export function rank(s: AppState, items: PracticeCaseItem[], now = new Date()) {
  const byKey = group(trials(s)),
    p = prefs(s);
  return items
    .map((i) => {
      const rows = byKey.get(i.key) ?? [],
        last = rows.at(-1),
        recent = rows.slice(-5);
      const stat = summary(recent),
        prior = summary(rows.slice(-10, -5));
      const age = last ? Math.max(0, (+now - Date.parse(last.at)) / 86400000) : 0;
      const missed = recent.filter((r) => !clean(r)).length;
      const due = Date.parse(s.srs[i.key]?.dueAt) <= +now;
      const known = learned(s, target(i.key));
      const slow = (stat.execution ?? 0) > p.execution * 1000;
      const recognition = (stat.recognition ?? 0) > p.recognition * 1000;
      const fading = prior.execution && stat.execution && stat.execution > prior.execution * 1.2;
      const streak = s.practice.streaks[i.key] || 0;
      const drillMiss = s.drillPrefs?.reviewKeys?.includes(i.key);
      const score =
        (drillMiss ? 20 : 0) +
        (last && !clean(last) ? 28 : 0) +
        missed * 4 +
        Number(due) * 15 +
        Number(slow) * 8 +
        Number(recognition) * 7 +
        (fading ? 6 : 0) +
        Math.min(age, 15) +
        (known ? 3 : 0) +
        (streak === p.count - 1 ? 6 : 0) -
        (s.practice.mastered[i.key] ? 4 : 0);
      const reason = drillMiss
        ? 'Missed in a drill'
        : missed
          ? missed + ' of the last ' + recent.length + ' attempts needed help or missed'
          : due
            ? 'Due for spaced review'
            : slow
              ? seconds(stat.execution) + ' execution · target ' + p.execution + 's'
              : recognition
                ? seconds(stat.recognition) + ' recognition · target ' + p.recognition + 's'
                : fading
                  ? 'Execution slowed by over 20%'
                  : last
                    ? Math.floor(age) + ' days since practice'
                    : known
                      ? 'Learned · ready to test'
                      : 'New angle';
      return {item: i, key: i.key, score, reason, stat, due, missed, age, slow, recognition, streak, known, last};
    })
    .sort((a, b) => b.score - a.score);
}
export type Ranked = ReturnType<typeof rank>[number];
export function diverse(list: Ranked[], limit: number, seed = '') {
  const hash = (str: string) =>
    Array.from(str).reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const pool = seed ? [...list].sort((a, b) => b.score - a.score || hash(seed + b.key) - hash(seed + a.key)) : list;
  const result: Ranked[] = [],
    seen = new Set<string>();
  for (const r of pool) {
    const id = r.key.split('|')[0];
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(r);
  }
  return [...result, ...pool.filter((r) => !result.includes(r))].slice(0, limit);
}
export function daily(list: Ranked[], s: AppState) {
  return s.dailySet?.date === dayKey(new Date())
    ? s.dailySet.keys
    : diverse(list, 10, dayKey(new Date())).map((r) => r.key);
}
export function rotationless(i: PracticeCaseItem, s: AppState) {
  const alg = resolvePracticeSolution(i, s);
  return isRotationless(alg) && verifyF2LSolved(i.scrambleSetup, alg);
}
export const slotsFor = (id: Target['id']) => SLOTS.map((slot) => targetKey({id, slot}));
export function saveFile(name: string, data: string, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], {type}));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
