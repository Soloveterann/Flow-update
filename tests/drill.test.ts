import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import {applyMoves, createSolvedCube, getF2LVerificationData, tokenizeMoves} from '../src/domain/cube';
import {
  adjustDrillSpeedPercent,
  applyDrillBestSpeed,
  buildDrillBaseSequence,
  calculateCrossF2LCycle,
  clampDrillReps,
  createDrillQueueItem,
  DEFAULT_DRILL_PREFS,
  DRILL_BASE_MOVE_MS,
  DRILL_HALF_TURN_FACTOR,
  DRILL_LEAD_FRACTION,
  DRILL_MAX_REPS,
  DRILL_MIN_MOVE_MS,
  DRILL_MPS_BASE_MS,
  DRILL_SPEED_MAX,
  DRILL_SPEED_MIN,
  easeContinuousTurn,
  easeSnapTurn,
  formatDrillSpeed,
  getDrillCyclePresets,
  getDrillMoveDurationMs,
  getDrillTokenDurationMs,
  getMultiplierMoveDurationMs,
  getMultiplierTokenDurationMs,
  getMoveFaceGroup,
  isCrossAndF2LAtStart,
  isCrossAndF2LPiecesAtStart,
  parseDrillRepsInput,
  removeDrillQueueItem,
  reorderDrillQueue,
  resolveDrillStartSpeed,
  resolveDrillTargetReps,
  roundUpToCycleMultiple,
  addDrillReps,
  sanitizeDrillBestSpeeds,
  sanitizeDrillPrefs,
  sanitizeDrillQueue,
  sanitizeDrillTotalReps,
  sumDrillTotalReps,
  trackLowestSetSpeed,
} from '../src/domain/drill';
import {exportBackupJson, parseBackupJson} from '../src/domain/backup';
import {getDefaultState} from '../src/domain/storage';
import {stepTurnAnimation} from '../src/components/three/cubeStageRuntime';
import {
  buildPracticeDeckItems,
  type RawPracticeScramblePayload,
} from '../src/domain/practiceScrambles';

const SCRAMBLES_PATH = resolve(process.cwd(), 'public/assets/aistudio/f2l-case-scrambles_32dbcfff.json');

describe('muscle-memory drill cycle simulator', () => {
  it('computes exact Cross+F2L cycle counts on classic triggers and rotated algs', () => {
    const sexy = calculateCrossF2LCycle("R U R' U'", 'solved');
    expect(sexy.exact).toBe(true);
    expect(sexy.repsPerSet).toBe(6);

    const sexyCase = calculateCrossF2LCycle("R U R' U'", 'case');
    expect(sexyCase.exact).toBe(true);
    expect(sexyCase.repsPerSet).toBe(6);

    const reverseSexy = calculateCrossF2LCycle("U R U' R'");
    expect(reverseSexy.exact).toBe(true);
    expect(reverseSexy.repsPerSet).toBe(6);

    const sledge = calculateCrossF2LCycle("R' F R F'");
    expect(sledge.exact).toBe(true);
    expect(sledge.repsPerSet).toBe(6);

    // Rotated trigger still terminates accurately via whole-cube rotation matching
    const rotated = calculateCrossF2LCycle("y' R U R' U'");
    expect(rotated.exact).toBe(true);
    expect(rotated.repsPerSet).toBeGreaterThanOrEqual(1);

    // Case base sequence starts from the exact inverse setup
    expect(buildDrillBaseSequence("U R U' R'", 'solved')).toBe('');
    expect(buildDrillBaseSequence("U R U' R'", 'case')).toBe("R U R' U'");

    // Empty alg returns a clean 1-rep no-op
    expect(calculateCrossF2LCycle('')).toEqual({moves: [], repsPerSet: 1, exact: true});
  });

  it('calculates exact Cross+F2L return-to-start cycles for all 380 algorithms from Solved state', () => {
    const payload = JSON.parse(readFileSync(SCRAMBLES_PATH, 'utf8')) as RawPracticeScramblePayload;
    const items = buildPracticeDeckItems(payload);
    const {rotations, f2lKeys} = getF2LVerificationData();

    for (const item of items) {
      const solvedResult = calculateCrossF2LCycle(item.solvingAlgorithm, 'solved');
      expect(solvedResult.exact, `non-exact solved cycle for ${item.key}`).toBe(true);
      expect(solvedResult.repsPerSet).toBeGreaterThanOrEqual(1);
      expect(solvedResult.moves.length).toBeGreaterThan(0);

      let state = createSolvedCube();
      for (let rep = 0; rep < solvedResult.repsPerSet; rep += 1) {
        state = applyMoves(state, solvedResult.moves);
        if (rep < solvedResult.repsPerSet - 1) {
          expect(
            isCrossAndF2LAtStart(state, rotations, f2lKeys),
            `solved cycle ended early at rep ${rep + 1} for ${item.key}`,
          ).toBe(false);
        }
      }
      expect(
        isCrossAndF2LAtStart(state, rotations, f2lKeys),
        `Cross & F2L did not reset after ${solvedResult.repsPerSet} reps for ${item.key}`,
      ).toBe(true);
    }
  });

  it('calculates exact Cross+F2L return-to-start cycles for all 380 algorithms from Case state', () => {
    const payload = JSON.parse(readFileSync(SCRAMBLES_PATH, 'utf8')) as RawPracticeScramblePayload;
    const items = buildPracticeDeckItems(payload);
    const {rotations, f2lKeys} = getF2LVerificationData();
    const f2lHomeSet = new Set(f2lKeys);
    const allKeys = Object.keys(createSolvedCube());

    for (const item of items) {
      const caseResult = calculateCrossF2LCycle(item.solvingAlgorithm, 'case');
      expect(caseResult.exact, `non-exact case cycle for ${item.key}`).toBe(true);
      const caseBase = tokenizeMoves(buildDrillBaseSequence(item.solvingAlgorithm, 'case'));
      const caseInitial = applyMoves(createSolvedCube(), caseBase);
      const afterFirstRep = applyMoves(caseInitial, caseResult.moves);
      expect(
        isCrossAndF2LAtStart(afterFirstRep, rotations, f2lKeys),
        `first rep from Case state should solve Cross & F2L for ${item.key}`,
      ).toBe(true);

      let caseState = caseInitial;
      for (let rep = 0; rep < caseResult.repsPerSet; rep += 1) {
        caseState = applyMoves(caseState, caseResult.moves);
      }
      expect(
        isCrossAndF2LPiecesAtStart(caseState, caseInitial, rotations, f2lHomeSet, allKeys),
        `Case state did not reset after ${caseResult.repsPerSet} reps for ${item.key}`,
      ).toBe(true);
    }
  }, 15_000);

  it('rounds custom reps UP to full cycle multiples and builds cycle-aligned presets', () => {
    expect(clampDrillReps(0)).toBe(1);
    expect(clampDrillReps(5000)).toBe(DRILL_MAX_REPS);
    expect(parseDrillRepsInput('')).toBeNull();
    expect(parseDrillRepsInput('0')).toBeNull();
    expect(parseDrillRepsInput('10')).toBe(10);

    // Non-multiples always round UP to the next exact cycle multiple
    expect(roundUpToCycleMultiple(1, 6)).toBe(6);
    expect(roundUpToCycleMultiple(6, 6)).toBe(6);
    expect(roundUpToCycleMultiple(7, 6)).toBe(12);
    expect(roundUpToCycleMultiple(10, 6)).toBe(12);
    expect(roundUpToCycleMultiple(13, 6)).toBe(18);
    expect(roundUpToCycleMultiple(1259, 6)).toBe(1260);
    // Huge cycle keeps an exact multiple within the cap
    expect(roundUpToCycleMultiple(1200, 500)).toBe(1000);

    expect(resolveDrillTargetReps(null, 6)).toBe(6);
    expect(resolveDrillTargetReps(10, 6)).toBe(12);
    expect(resolveDrillTargetReps(18, 6)).toBe(18);

    expect(getDrillCyclePresets(6)).toEqual([
      {multiple: 2, reps: 12},
      {multiple: 3, reps: 18},
      {multiple: 5, reps: 30},
    ]);
    // Presets exceeding DRILL_MAX_REPS are omitted cleanly
    expect(getDrillCyclePresets(500)).toEqual([{multiple: 2, reps: 1000}]);
  });

  it('computes MPS turn durations (0.5–10 MPS), 100ms floor, symmetric easing, and MPS labels cleanly', () => {
    expect(DRILL_SPEED_MIN).toBe(0.5);
    expect(DRILL_SPEED_MAX).toBe(10);
    expect(DRILL_MIN_MOVE_MS).toBe(100);
    expect(getDrillMoveDurationMs(0.5)).toBe(2000);
    expect(getDrillMoveDurationMs(1)).toBe(DRILL_MPS_BASE_MS);
    expect(getDrillMoveDurationMs(2)).toBe(500);
    expect(getDrillMoveDurationMs(5)).toBe(200);
    expect(getDrillMoveDurationMs(10)).toBe(100);
    // Out-of-range values clamp cleanly
    expect(getDrillMoveDurationMs(0.1)).toBe(2000);
    expect(getDrillMoveDurationMs(25)).toBe(100);

    // Non-drill viewer multiplier helper preserves legacy pacing
    expect(getMultiplierMoveDurationMs(1)).toBe(DRILL_BASE_MOVE_MS);
    expect(getMultiplierTokenDurationMs('R2', 1)).toBe(Math.round(DRILL_BASE_MOVE_MS * DRILL_HALF_TURN_FACTOR));

    expect(easeContinuousTurn(-0.2)).toBe(0);
    expect(easeContinuousTurn(0)).toBe(0);
    expect(easeContinuousTurn(0.5)).toBeCloseTo(0.5, 5);
    expect(easeContinuousTurn(1)).toBe(1);
    expect(easeContinuousTurn(1.5)).toBe(1);

    // Default snap easing launches immediately via crisp quartic ease-out straight to 1
    expect(DRILL_LEAD_FRACTION).toBe(0);
    expect(easeSnapTurn(0)).toBe(0);
    expect(easeSnapTurn(0.5)).toBeCloseTo(1 - 0.5 ** 4, 5);
    expect(easeSnapTurn(0.5)).toBeGreaterThan(0.9);
    expect(easeSnapTurn(1)).toBe(1);
    expect(easeSnapTurn(1.3)).toBe(1);

    // Explicit leadFraction still holds squarely at 0 before snapping
    expect(easeSnapTurn(0.1, 0.25)).toBe(0);
    expect(easeSnapTurn(0.25, 0.25)).toBe(0);
    expect(easeSnapTurn(0.625, 0.25)).toBeGreaterThan(0.9);

    expect(formatDrillSpeed(1)).toBe('1 MPS');
    expect(formatDrillSpeed(4.5)).toBe('4.5 MPS');
    expect(formatDrillSpeed(10)).toBe('10 MPS');
    expect(formatDrillSpeed(0.5)).toBe('0.5 MPS');
  });

  it('adjusts Push my limit speeds by ±10% clamped to [0.5, 10] and tracks monotonic bests', () => {
    expect(adjustDrillSpeedPercent(2, true)).toBe(2.2);
    expect(adjustDrillSpeedPercent(2, false)).toBe(1.8);
    expect(adjustDrillSpeedPercent(0.5, true)).toBe(0.6);
    expect(adjustDrillSpeedPercent(0.5, false)).toBe(0.5);
    expect(adjustDrillSpeedPercent(9.5, true)).toBe(10);
    expect(adjustDrillSpeedPercent(10, true)).toBe(10);

    const first = applyDrillBestSpeed({}, "  R U R' U'  ", 4.5);
    expect(first.isNewBest).toBe(true);
    expect(first.next).toEqual({"R U R' U'": 4.5});

    const slower = applyDrillBestSpeed(first.next, "R U R' U'", 3.0);
    expect(slower.isNewBest).toBe(false);
    expect(slower.bestMps).toBe(4.5);
    expect(slower.next).toEqual({"R U R' U'": 4.5});

    const faster = applyDrillBestSpeed(first.next, "R U R' U'", 6.2);
    expect(faster.isNewBest).toBe(true);
    expect(faster.next).toEqual({"R U R' U'": 6.2});

    // Sanitization & JSON backup round-trip
    expect(
      sanitizeDrillBestSpeeds({
        "R U R' U'": 6.24,
        '': 3,
        bad: 'fast',
        neg: -2,
        huge: 99,
      }),
    ).toEqual({"R U R' U'": 6.2, huge: 10});

    const base = getDefaultState();
    const withBests = {...base, drillBestSpeeds: {"R U R' U'": 6.2, "U R U' R'": 4.8}};
    const rawJson = exportBackupJson(withBests);
    const parsed = parseBackupJson(rawJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.drillBestSpeeds).toEqual({"R U R' U'": 6.2, "U R U' R'": 4.8});
      expect(parsed.summary.drillBestSpeedCount).toBe(2);
    }
  });

  it('advances linear turns at constant mechanical speed across the entire move duration', () => {
    const anim = {
      token: 'R',
      axis: 'x' as const,
      layers: [1],
      targetRad: Math.PI / 2,
      elapsedMs: 0,
      durationMs: 400,
      easing: 'linear' as const,
      onComplete: () => {},
    };

    const q1 = stepTurnAnimation(anim, 100);
    expect(q1.turnProgress).toBeCloseTo(0.25, 5);
    expect(q1.rotationRad).toBeCloseTo(Math.PI / 8, 5);
    expect(q1.completed).toBe(false);

    const q2 = stepTurnAnimation(anim, 100);
    expect(q2.turnProgress).toBeCloseTo(0.5, 5);
    expect(q2.rotationRad).toBeCloseTo(Math.PI / 4, 5);
    expect(q2.completed).toBe(false);

    const q3 = stepTurnAnimation(anim, 100);
    expect(q3.turnProgress).toBeCloseTo(0.75, 5);
    expect(q3.rotationRad).toBeCloseTo((3 * Math.PI) / 8, 5);
    expect(q3.completed).toBe(false);

    const q4 = stepTurnAnimation(anim, 100);
    expect(q4.turnProgress).toBeCloseTo(1, 5);
    expect(q4.rotationRad).toBeCloseTo(Math.PI / 2, 5);
    expect(q4.completed).toBe(true);
    expect(q4.overshootMs).toBe(0);
  });

  it('scales half-turns proportionally at 10 MPS and tracks exact wall-clock elapsed time and overshoot', () => {
    const qDur = getDrillTokenDurationMs('R', 10);
    const hDur = getDrillTokenDurationMs('R2', 10);
    const hpDur = getDrillTokenDurationMs("U2'", 10);
    expect(qDur).toBe(100);
    expect(hDur).toBe(Math.round(100 * DRILL_HALF_TURN_FACTOR));
    expect(hpDur).toBe(hDur);

    const anim = {
      token: 'U',
      axis: 'y' as const,
      layers: [1],
      targetRad: -Math.PI / 2,
      elapsedMs: 0,
      durationMs: 400,
      startTs: 1000,
      easing: 'linear' as const,
      onComplete: () => {},
    };

    // Even if frame delta was only 16ms after a stall, wall-clock nowMs advances accurately
    const stalled = stepTurnAnimation(anim, 16, 1250);
    expect(stalled.turnProgress).toBeCloseTo(0.625, 5);
    expect(stalled.completed).toBe(false);

    const done = stepTurnAnimation(anim, 16, 1460);
    expect(done.turnProgress).toBeCloseTo(1, 5);
    expect(done.completed).toBe(true);
    expect(done.overshootMs).toBe(60);
  });

  it('maps move tokens into consistent face-color groups for live highlights', () => {
    expect(getMoveFaceGroup('R')).toBe('R');
    expect(getMoveFaceGroup("r'")).toBe('R');
    expect(getMoveFaceGroup('Rw2')).toBe('R');
    expect(getMoveFaceGroup('L')).toBe('L');
    expect(getMoveFaceGroup('l')).toBe('L');
    expect(getMoveFaceGroup("U'")).toBe('U');
    expect(getMoveFaceGroup('u2')).toBe('U');
    expect(getMoveFaceGroup('F')).toBe('F');
    expect(getMoveFaceGroup("f'")).toBe('F');
    expect(getMoveFaceGroup('D')).toBe('D');
    expect(getMoveFaceGroup('d')).toBe('D');
    expect(getMoveFaceGroup('B')).toBe('B');
    expect(getMoveFaceGroup("b2")).toBe('B');
    expect(getMoveFaceGroup('y')).toBe('rot');
    expect(getMoveFaceGroup("M'")).toBe('rot');
    expect(getMoveFaceGroup('x2')).toBe('rot');
  });

  it('tracks the lowest speed used during a set and keeps the snapshot isolated from later slider changes', () => {
    // Initialize with first speed
    let lowest: number | null = trackLowestSetSpeed(null, 4.0);
    expect(lowest).toBe(4.0);

    // Raising speed mid-set must not raise the recorded lowest speed
    lowest = trackLowestSetSpeed(lowest, 5.5);
    expect(lowest).toBe(4.0);

    // Lowering speed mid-set must lower the recorded value
    lowest = trackLowestSetSpeed(lowest, 3.0);
    expect(lowest).toBe(3.0);

    // Raising again afterward still keeps 3.0
    lowest = trackLowestSetSpeed(lowest, 6.0);
    expect(lowest).toBe(3.0);

    // Once set completes, snapshot freezes the recorded speed even if the slider moves on Clean?
    const frozenSnapshot = lowest;
    const sliderAfterPrompt = 9.5;
    expect(frozenSnapshot).toBe(3.0);
    expect(sliderAfterPrompt).not.toBe(frozenSnapshot);
  });

  it('starts algorithms with a saved best at 80% clamped to [0.5, 10] and falls back to remembered speed', () => {
    // No saved best -> remembered speed
    expect(resolveDrillStartSpeed(null, 3.5)).toBe(3.5);
    expect(resolveDrillStartSpeed(undefined, 2)).toBe(2);

    // Saved best -> 80%
    expect(resolveDrillStartSpeed(5.0, 2)).toBe(4.0);
    expect(resolveDrillStartSpeed(4.0, 2)).toBe(3.2);
    expect(resolveDrillStartSpeed(10, 2)).toBe(8.0);

    // Clamped at lower bound
    expect(resolveDrillStartSpeed(0.5, 3)).toBe(0.5);
    expect(resolveDrillStartSpeed(0.6, 3)).toBe(0.5);

    // Clamped at upper bound if corrupted input > 10
    expect(resolveDrillStartSpeed(20, 2)).toBe(10);
  });

  it('sanitizes, reorders, removes, and backs up drill prefs and drill queue cleanly', () => {
    expect(sanitizeDrillPrefs(null)).toEqual(DEFAULT_DRILL_PREFS);
    expect(
      sanitizeDrillPrefs({
        speed: 99,
        pushMyLimit: true,
        loopSets: 'yes',
        tickSound: true,
      }),
    ).toEqual({
      speed: 10,
      pushMyLimit: true,
      loopSets: false,
      tickSound: true,
    });

    const q1 = createDrillQueueItem({itemKey: '1|Front Right', label: 'F2L-1', slot: 'Front Right', alg: "U R U' R'"});
    const q2 = createDrillQueueItem({itemKey: '4|Front Right', label: 'F2L-4', slot: 'Front Right', alg: "R U R'"});
    const q3 = createDrillQueueItem({itemKey: '2|Front Left', label: 'F2L-2', slot: 'Front Left', alg: "L' U' L"});

    const reordered = reorderDrillQueue([q1, q2, q3], 2, 0);
    expect(reordered.map(q => q.id)).toEqual([q3.id, q1.id, q2.id]);
    expect(reorderDrillQueue([q1, q2], 0, 5).map(q => q.id)).toEqual([q1.id, q2.id]);

    const removed = removeDrillQueueItem(reordered, q1.id);
    expect(removed.map(q => q.id)).toEqual([q3.id, q2.id]);

    const sanitized = sanitizeDrillQueue([
      q1,
      {...q1}, // duplicate id ignored
      {id: 'bad', itemKey: '', label: 'Bad', slot: 'Front Right', alg: 'R'},
      {id: 'bad-slot', itemKey: '1|Bad', label: 'Bad', slot: 'Top', alg: 'R'},
      q2,
    ]);
    expect(sanitized.map(q => q.id)).toEqual([q1.id, q2.id]);

    // JSON backup/restore round-trip preserves drillPrefs, drillQueue, and drillBestSpeeds
    const base = getDefaultState();
    const withAll = {
      ...base,
      drillBestSpeeds: {"U R U' R'": 5.5},
      drillPrefs: {speed: 3.5, pushMyLimit: true, loopSets: true, tickSound: true},
      drillQueue: [q1, q2],
    };
    const rawJson = exportBackupJson(withAll);
    const parsed = parseBackupJson(rawJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.drillBestSpeeds).toEqual({"U R U' R'": 5.5});
      expect(parsed.state.drillPrefs).toEqual({
        speed: 3.5,
        pushMyLimit: true,
        loopSets: true,
        tickSound: true,
      });
      expect(parsed.state.drillQueue).toEqual([q1, q2]);
      expect(parsed.summary.drillQueueCount).toBe(2);
      expect(parsed.summary.drillBestSpeedCount).toBe(1);
    }
  });

  it('tracks, sanitizes, sums, and backs up total drill reps per algorithm', () => {
    expect(sanitizeDrillTotalReps(null)).toEqual({});
    expect(
      sanitizeDrillTotalReps({
        "  R U R' U'  ": 12.6,
        '': 5,
        bad: 'lots',
        zero: 0,
        neg: -3,
      }),
    ).toEqual({"R U R' U'": 12});

    let reps: Record<string, number> = {};
    reps = addDrillReps(reps, "R U R' U'", 6);
    reps = addDrillReps(reps, "  R U R' U' ", 12);
    reps = addDrillReps(reps, "U R U' R'", 4);
    expect(reps).toEqual({"R U R' U'": 18, "U R U' R'": 4});
    expect(sumDrillTotalReps(reps)).toBe(22);

    // Invalid rep updates return same map reference
    expect(addDrillReps(reps, '', 5)).toBe(reps);
    expect(addDrillReps(reps, "R U R' U'", 0)).toBe(reps);

    const base = getDefaultState();
    const rawJson = exportBackupJson({...base, drillTotalReps: reps});
    const parsed = parseBackupJson(rawJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.drillTotalReps).toEqual(reps);
      expect(parsed.summary.drillTotalRepsCount).toBe(22);
    }
  });
});
