import type {AppState} from '../types';
import {DEFAULT_PRACTICE_FILTER, filterPracticeItems, type PracticeCaseItem} from './practiceScrambles';

export interface DrillProgress {
  alg: string;
  label: string;
  level: number;
  firstClean: number | null;
  bestClean: number | null;
}

export function rateSet(progress: DrillProgress[], alg: string, label: string, clean: boolean, speed: number) {
  const previous = progress.find(row => row.alg === alg);
  const row: DrillProgress = {
    alg, label,
    level: Math.max(0, Math.min(3, (previous?.level ?? 0) + (clean ? 1 : -1))),
    firstClean: previous?.firstClean ?? (clean ? speed : null),
    bestClean: clean ? Math.max(previous?.bestClean ?? 0, speed) : previous?.bestClean ?? null,
  };
  return [...progress.filter(entry => entry.alg !== alg), row];
}

export function ghostMove(index: number, level: number, length: number) {
  // Distribute hidden moves across the strip and keep earlier gaps as the level rises.
  return length < 3 ? index < level : index % 3 >= 3 - level;
}

export function reviewAfterSet(previous: string[], key: string, clean: boolean) {
  const rest = previous.filter(k => k !== key);
  return clean ? rest : [key, ...rest].slice(0, 380);
}

// Prioritize recent drill mistakes, then missed practice attempts, due reviews and learning slots.
export function weakDrillKeys(items: PracticeCaseItem[], state: AppState) {
  const valid = new Set(items.map(i => i.key));
  const missed = items.filter(i => state.practice.streaks[i.key] === 0);
  const weak = filterPracticeItems(items, {...DEFAULT_PRACTICE_FILTER, status: 'weak'}, state);
  const keys = new Set([
    ...(state.drillPrefs?.reviewKeys ?? []),
    ...missed.map(i => i.key),
    ...weak.map(i => i.key),
  ]);
  return [...keys].filter(k => valid.has(k)).slice(0, 8);
}
