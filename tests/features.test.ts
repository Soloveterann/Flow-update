import {applyCoreStatusToSlots} from '../src/domain/learnProgress';
import {describe, expect, it} from 'vitest';
import {F2L_CASES} from '../src/data/cases.ts';
import {makeSlotKey, SLOTS} from '../src/data/slots.ts';
import {clampDailyGoal, DEFAULT_DAILY_GOAL, pickReviewCases} from '../src/domain/activity.ts';
import {exportBackupJson, parseBackupJson} from '../src/domain/backup.ts';
import {
  applyRecognitionResult,
  buildDistractorChoices,
  buildFlashcardDeck,
  computeWcaAo5,
} from '../src/domain/flashcard.ts';
import {evaluateUnlockedMilestones, getNewMilestones} from '../src/domain/milestones.ts';
import {isSrsDue, qualityFromAttempt, summarizeSrsQueue, updateSrsCard} from '../src/domain/srs.ts';
import {getDefaultState, normalizeState} from '../src/domain/storage.ts';

describe('SM-2 spaced repetition, milestones, daily goal & backup', () => {
  it('computes SM-2 intervals and resets immediately on a lapse', () => {
    const t0 = new Date('2026-01-01T12:00:00.000Z');
    const c1 = updateSrsCard(undefined, 5, t0);
    expect(c1.reps).toBe(1);
    expect(c1.intervalDays).toBe(1);
    expect(isSrsDue(c1, t0)).toBe(false);

    const t1 = new Date('2026-01-02T13:00:00.000Z');
    expect(isSrsDue(c1, t1)).toBe(true);
    const c2 = updateSrsCard(c1, 5, t1);
    expect(c2.reps).toBe(2);
    expect(c2.intervalDays).toBe(6);

    const t2 = new Date('2026-01-09T12:00:00.000Z');
    const c3 = updateSrsCard(c2, 4, t2);
    expect(c3.reps).toBe(3);
    expect(c3.intervalDays).toBeGreaterThanOrEqual(6);

    const lapsed = updateSrsCard(c3, 1, t2);
    expect(lapsed.reps).toBe(0);
    expect(lapsed.intervalDays).toBe(0);
    expect(isSrsDue(lapsed, t2)).toBe(true);

    expect(qualityFromAttempt(false, false, 1500)).toBe(1);
    expect(qualityFromAttempt(true, true, 1500)).toBe(3);
    expect(qualityFromAttempt(true, false, 8000)).toBe(4);
    expect(qualityFromAttempt(true, false, 1800)).toBe(5);
  });

  it('prioritizes SM-2 due cases ahead of scheduled or unpracticed cases', () => {
    const now = new Date('2026-02-10T12:00:00.000Z');
    const dueCard = {
      reps: 1,
      intervalDays: 1,
      ease: 2.5,
      dueAt: '2026-02-09T12:00:00.000Z',
      lastReviewedAt: '2026-02-08T12:00:00.000Z',
    };
    const futureCard = {
      reps: 2,
      intervalDays: 6,
      ease: 2.5,
      dueAt: '2026-02-20T12:00:00.000Z',
      lastReviewedAt: '2026-02-10T12:00:00.000Z',
    };

    const srs = {
      [makeSlotKey(12, 'Back Left')]: dueCard,
      [makeSlotKey(1, 'Front Right')]: futureCard,
    };

    const queueSummary = summarizeSrsQueue(srs, now);
    expect(queueSummary.dueSlots).toBe(1);
    expect(queueSummary.dueCases).toEqual([12]);

    const picks = pickReviewCases([], {}, 5, now, srs);
    expect(picks[0].caseNo).toBe(12);
    expect(picks[0].dueSlots).toBe(1);
  });

  it('clamps daily goals and validates JSON backups safely', () => {
    expect(clampDailyGoal(undefined)).toBe(DEFAULT_DAILY_GOAL);
    expect(clampDailyGoal(2)).toBe(5);
    expect(clampDailyGoal(35)).toBe(35);
    expect(clampDailyGoal(999)).toBe(200);

    const base = getDefaultState();
    base.dailyGoal = 40;
    base.learnStatus[3] = 'Learned';
    base.learnSlots = applyCoreStatusToSlots({}, 3, 'Learned');
    base.practice.mastered[makeSlotKey(3, 'Front Right')] = true;

    const json = exportBackupJson(base);
    const parsed = parseBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.dailyGoal).toBe(40);
      expect(parsed.state.onboardingCompleted).toBe(true);
      expect(parsed.summary.casesLearned).toBe(1);
      expect(parsed.summary.slotsMastered).toBe(1);
    }

    expect(parseBackupJson('not json')).toMatchObject({ok: false});
    expect(parseBackupJson(JSON.stringify({hello: 'world'}))).toMatchObject({ok: false});
  });

  it('evaluates milestones once unlocked and skips seen ones', () => {
    const state = getDefaultState();
    for (const s of SLOTS) {
      state.practice.mastered[makeSlotKey(1, s)] = true;
    }
    expect(evaluateUnlockedMilestones(state)).toContain('first_mastered');
    expect(getNewMilestones(state).map(m => m.id)).toContain('first_mastered');

    state.milestonesSeen = ['first_mastered'];
    expect(getNewMilestones(state).map(m => m.id)).not.toContain('first_mastered');

    for (const c of F2L_CASES) {
      state.learnStatus[c.case] = 'Learned';
    }
    expect(evaluateUnlockedMilestones(state)).toContain('all_41_learned');
  });

  it('defaults onboardingCompleted false for fresh users and true for legacy state objects', () => {
    expect(getDefaultState().onboardingCompleted).toBe(false);
    expect(normalizeState({learnStatus: {1: 'Learning'}}).onboardingCompleted).toBe(true);
  });

  it('builds 4-choice group-weighted distractors and computes WCA Ao5 & PB accurately', () => {
    const choices = buildDistractorChoices(1, 'Front Right', {});
    expect(choices).toHaveLength(4);
    expect(choices.some(c => c.caseNo === 1)).toBe(true);
    expect(new Set(choices.map(c => c.caseNo)).size).toBe(4);

    const deck = buildFlashcardDeck([1, 2, 3], 10);
    expect(deck).toHaveLength(10);

    // WCA Ao5 drops min (900) and max (2500), averaging 1100, 1300, 1500 => 1300
    expect(computeWcaAo5([900, 1100, 1300, 1500, 2500])).toBe(1300);
    expect(computeWcaAo5([900, 1100, 1300, 1500])).toBeNull();

    let stats = getDefaultState().recognitionStats;
    const r1 = applyRecognitionResult(stats, {caseNo: 5, correct: true, reactionMs: 1450});
    expect(r1.isNewPb).toBe(true);
    expect(r1.next.bestReactionMs).toBe(1450);
    expect(r1.next.caseBestMs[5]).toBe(1450);
    stats = r1.next;

    const r2 = applyRecognitionResult(stats, {caseNo: 5, correct: false, reactionMs: 900});
    expect(r2.isNewPb).toBe(false);
    expect(r2.next.bestReactionMs).toBe(1450);
    expect(r2.next.totalAnswered).toBe(2);
    expect(r2.next.totalCorrect).toBe(1);
  });

  it('preserves recognition stats and practice preferences in backup round-trips', () => {
    const base = getDefaultState();
    base.practice.strictBlind = true;
    base.recognitionStats = {
      totalAnswered: 5,
      totalCorrect: 4,
      bestReactionMs: 980,
      recentReactionsMs: [1200, 980, 1400, 1300],
      caseBestMs: {4: 980},
    };
    const roundTrip = parseBackupJson(exportBackupJson(base));
    expect(roundTrip.ok).toBe(true);
    if (roundTrip.ok) {
      expect(roundTrip.state.practice.strictBlind).toBe(true);
      expect(roundTrip.state.recognitionStats.bestReactionMs).toBe(980);
      expect(roundTrip.state.recognitionStats.caseBestMs[4]).toBe(980);
    }
  });
});
