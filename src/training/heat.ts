import {seconds, type Preferences, type Ranked} from './model';

export const metrics = ['Accuracy', 'Execution', 'Recognition', 'Mastery'] as const;
export type Metric = (typeof metrics)[number];
export const levels = ['No data', 'Needs practice', 'Developing', 'Strong'];

export function measure(
  metric: Metric,
  stat: Ranked['stat'],
  goals: Preferences,
  earned: number,
  total: number,
  practised: boolean,
) {
  const empty = {value: '—', level: 0, score: null};
  if (metric === 'Mastery') {
    const score = earned / total;
    return {
      value: earned + '/' + total,
      score: practised || earned ? score : null,
      level: score === 1 ? 3 : score > 0 ? 2 : practised ? 1 : 0,
    };
  }
  if (metric === 'Accuracy') {
    if (!stat.total) return empty;
    const score = stat.timesOk / stat.total;
    return {value: stat.accuracy, score, level: score >= 0.9 ? 3 : score >= 0.7 ? 2 : 1};
  }
  const field = metric === 'Execution' ? 'execution' : 'recognition';
  const time = stat[field];
  if (!time) return empty;
  const target = goals[field] * 1000;
  return {value: seconds(time), score: target / time, level: time <= target ? 3 : time <= 1.5 * target ? 2 : 1};
}

// Preserve review priority for ties. Missing measurements are never treated as misses.
export function weakest<T extends {key: string; heat: ReturnType<typeof measure>}>(entries: T[]) {
  return entries
    .filter((e) => e.heat.score !== null && e.heat.level < 3)
    .sort((a, b) => a.heat.score! - b.heat.score!)
    .slice(0, 10)
    .map((e) => e.key);
}
export function activityWindow(now: Date, page: number, range: number) {
  const date = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const end = 6 - ((now.getDay() + 6) % 7) - page * 84;
  return Array.from({length: 84}, (_, i) => {
    const offset = end - 83 + i;
    return offset > 0 || (range > 0 && offset <= -range) ? null : date(offset);
  });
}
