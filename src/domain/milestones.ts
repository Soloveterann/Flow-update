import {F2L_CASES} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import type {AppState, MilestoneDef, MilestoneId} from '../types';
import {computeStreak, combinedCountsByDay} from './activity';
import {countCoreLearned} from './coach';

export const MILESTONES: MilestoneDef[] = [
  {
    id: 'first_mastered',
    badge: '1 / 41 Mastered',
    title: 'First Case Mastered',
    subtitle: 'You locked in a timed mastery streak across all four slot angles for your first F2L case.',
  },
  {
    id: 'streak_7',
    badge: '7-Day Streak',
    title: '7-Day Practice Streak',
    subtitle: 'Seven straight days of steady F2L reps. Consistency builds effortless recognition.',
  },
  {
    id: 'all_41_learned',
    badge: '41 / 41 Learned',
    title: 'All 41 Cases Learned',
    subtitle: 'Every case in the F2L library is marked Learned. Keep sharpening speed and lookahead!',
  },
  {
    id: 'all_164_mastered',
    badge: 'All 4 Angles',
    title: 'Full F2L Slot Mastery',
    subtitle: 'All 41 cases mastered across Front Right, Front Left, Back Right, and Back Left.',
  },
];

export function evaluateUnlockedMilestones(state: AppState, now: Date = new Date()): MilestoneId[] {
  const mastered = state.practice.mastered || {};
  const masteredCases = F2L_CASES.filter(c => SLOTS.every(slot => !!mastered[makeSlotKey(c.case, slot)])).length;
  const slotsMastered = Object.keys(mastered).filter(k => !k.startsWith('adv:') && mastered[k]).length;
  const learnedCases = countCoreLearned(state.learnStatus);
  const streak = computeStreak(combinedCountsByDay(state.history || [],state.drillRepsByDay), now);

  const unlocked: MilestoneId[] = [];
  if (masteredCases >= 1) unlocked.push('first_mastered');
  if (streak.best >= 7 || streak.current >= 7) unlocked.push('streak_7');
  if (learnedCases >= F2L_CASES.length) unlocked.push('all_41_learned');
  if (slotsMastered >= F2L_CASES.length * SLOTS.length) unlocked.push('all_164_mastered');
  return unlocked;
}

export function getNewMilestones(state: AppState, now: Date = new Date()): MilestoneDef[] {
  const seen = new Set(state.milestonesSeen || []);
  const unlocked = evaluateUnlockedMilestones(state, now);
  return MILESTONES.filter(def => unlocked.includes(def.id) && !seen.has(def.id));
}
