import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';
import {stepTurnAnimation, type TurnAnimState} from '../src/components/three/cubeStageRuntime';
import {FingerTrickStage} from '../src/components/fingerTricks/FingerTrickStage';
import {FINGER_TRICK_LIBRARY, GRIP_BY_ID} from '../src/data/fingerTricks';
import {parseMove} from '../src/domain/cube';
import {
  computeFingertipGeometry,
  computeLegacyMovePhaseT,
  quadPoint,
  resolveExecutionSequence,
} from '../src/domain/fingerTricks';
import {isValidMotionVector} from '../src/domain/motionProjection';
import {
  DEFAULT_REGRIP_DURATION_MS,
  DEFAULT_TECHNIQUE_TIMING,
  PLAYBACK_SPEED_OPTIONS,
  SLOW_MO_SPEED_MULTIPLIER,
  computeEffectiveDurationMs,
  computePreloadOffset,
  computeReleaseOffset,
  estimateSequenceExecutionMs,
  evaluateCubicBezier,
  evaluateDoubleTurnActions,
  evaluateDoubleTurnEasing,
  evaluateFlickEasing,
  evaluateMotionEasing,
  evaluateRegripEasing,
  evaluateRegripProfile,
  evaluateWristEasing,
  formatExecutionTimeSeconds,
  quadTangentAngleDegSafe,
  resolveTechniqueTiming,
  unwrapAngleDeg,
} from '../src/domain/motionProfiles';
import type {MotionEasingKind, StudioCameraView} from '../src/types/fingerTricks';

function makeAnim(
  token: string,
  durationMs: number,
  options?: {easing?: MotionEasingKind; preloadMs?: number},
): TurnAnimState {
  const parsed = parseMove(token);
  if (!parsed) throw new Error(`Failed to parse move: ${token}`);
  return {
    token,
    axis: parsed.axis,
    layers: parsed.layers,
    targetRad: (parsed.degrees * Math.PI) / 180,
    elapsedMs: 0,
    durationMs,
    easing: options?.easing,
    preloadMs: options?.preloadMs,
    onComplete: vi.fn(),
  };
}

describe('Phase 3: Technique Timing Defaults & Resolution', () => {
  it('populates finite, valid, varied timing data on every technique in FINGER_TRICK_LIBRARY', () => {
    expect(FINGER_TRICK_LIBRARY.length).toBeGreaterThan(0);
    const validEasings = new Set<MotionEasingKind>(['flick', 'wrist', 'double', 'regrip']);
    const distinctDurations = new Set<number>();

    for (const tech of FINGER_TRICK_LIBRARY) {
      expect(tech.timing, `Missing timing for ${tech.id}`).toBeDefined();
      const t = tech.timing!;
      expect(Number.isFinite(t.durationMs)).toBe(true);
      expect(t.durationMs).toBeGreaterThan(0);
      expect(validEasings.has(t.easing)).toBe(true);
      if (t.preloadMs !== undefined) {
        expect(Number.isFinite(t.preloadMs)).toBe(true);
        expect(t.preloadMs).toBeGreaterThanOrEqual(0);
      }
      if (t.recoilPx !== undefined) {
        expect(Number.isFinite(t.recoilPx)).toBe(true);
        expect(t.recoilPx).toBeGreaterThanOrEqual(0);
      }
      distinctDurations.add(t.durationMs);
    }

    // Ensure techniques are not all given one arbitrary identical duration
    expect(distinctDurations.size).toBeGreaterThanOrEqual(8);
  });

  it('provides safe category defaults when timing metadata is missing or invalid', () => {
    expect(resolveTechniqueTiming(null, 'U')).toMatchObject({durationMs: 110, easing: 'flick'});
    expect(resolveTechniqueTiming(undefined, "U'")).toMatchObject({durationMs: 110, easing: 'flick'});
    expect(resolveTechniqueTiming({}, 'U2')).toMatchObject({durationMs: 220, easing: 'double'});
    expect(resolveTechniqueTiming({}, 'R')).toMatchObject({durationMs: 160, easing: 'wrist'});
    expect(resolveTechniqueTiming({}, "L'")).toMatchObject({durationMs: 160, easing: 'wrist'});
    expect(resolveTechniqueTiming({}, 'R2')).toMatchObject({durationMs: 240, easing: 'double'});
    expect(resolveTechniqueTiming({}, 'r')).toMatchObject({durationMs: 180, easing: 'wrist'});
    expect(resolveTechniqueTiming({}, 'y')).toMatchObject({durationMs: 250, easing: 'wrist'});
    expect(resolveTechniqueTiming({}, 'M')).toMatchObject({durationMs: 180, easing: 'flick'});
    expect(resolveTechniqueTiming({}, 'B')).toMatchObject({durationMs: 220, easing: 'wrist'});
    expect(resolveTechniqueTiming({}, 'B2')).toMatchObject({durationMs: 280, easing: 'double'});
    expect(resolveTechniqueTiming({}, '???')).toEqual(DEFAULT_TECHNIQUE_TIMING);

    // Invalid numbers fall back cleanly
    expect(
      resolveTechniqueTiming(
        {move: 'U', timing: {durationMs: Number.NaN, easing: 'flick'}},
      ),
    ).toMatchObject({durationMs: 110, easing: 'flick'});
  });
});

describe('Phase 3: Physical Motion Profiles', () => {
  it('evaluates flick easing as cubic-bezier(0.6, 0, 0.2, 1) with explosive snap', () => {
    expect(evaluateFlickEasing(0)).toBe(0);
    expect(evaluateFlickEasing(1)).toBe(1);
    expect(evaluateFlickEasing(-0.2)).toBe(0);
    expect(evaluateFlickEasing(1.5)).toBe(1);

    let prev = 0;
    for (let i = 1; i <= 20; i++) {
      const t = i / 20;
      const v = evaluateFlickEasing(t);
      expect(v).toBeCloseTo(evaluateCubicBezier(t, 0.6, 0, 0.2, 1), 6);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }

    // Flick launches slower then snaps faster past midpoint than linear/wrist
    expect(evaluateFlickEasing(0.2)).toBeLessThan(0.2);
    expect(evaluateFlickEasing(0.6)).toBeGreaterThan(evaluateWristEasing(0.6));
  });

  it('evaluates wrist easing as smooth sine ease-in-out', () => {
    expect(evaluateWristEasing(0)).toBeCloseTo(0, 6);
    expect(evaluateWristEasing(0.5)).toBeCloseTo(0.5, 6);
    expect(evaluateWristEasing(1)).toBeCloseTo(1, 6);
    expect(evaluateWristEasing(0.25)).toBeCloseTo(0.5 * (1 - Math.cos(Math.PI * 0.25)), 6);
    expect(evaluateWristEasing(0.75)).toBeCloseTo(1 - evaluateWristEasing(0.25), 6);
  });

  it('evaluates double-turn profile as two overlapping actions (0-60% and 40-100%) with no pause', () => {
    const start = evaluateDoubleTurnActions(0);
    expect(start.primary).toBe(0);
    expect(start.secondary).toBe(0);
    expect(start.combined).toBe(0);

    // Before 40%, secondary has not begun
    expect(evaluateDoubleTurnActions(0.3).secondary).toBe(0);
    expect(evaluateDoubleTurnActions(0.3).primary).toBeGreaterThan(0);

    // Overlap zone (40-60%): both actions actively contribute
    const overlap = evaluateDoubleTurnActions(0.5);
    expect(overlap.primary).toBeGreaterThan(0.5);
    expect(overlap.primary).toBeLessThan(1);
    expect(overlap.secondary).toBeGreaterThan(0);
    expect(overlap.secondary).toBeLessThan(0.5);

    // After 60%, primary is finished and secondary drives the finish
    const late = evaluateDoubleTurnActions(0.75);
    expect(late.primary).toBe(1);
    expect(late.secondary).toBeGreaterThan(0.5);

    const end = evaluateDoubleTurnActions(1);
    expect(end.primary).toBe(1);
    expect(end.secondary).toBe(1);
    expect(end.combined).toBe(1);

    // Monotonic with strictly positive step progress throughout (no pause)
    let prev = 0;
    for (let i = 1; i <= 40; i++) {
      const cur = evaluateDoubleTurnEasing(i / 40);
      expect(cur).toBeGreaterThan(prev);
      prev = cur;
    }
  });

  it('evaluates regrip profile in three smooth stages: lift (0-28%), shift (28-72%), land (72-100%)', () => {
    expect(evaluateRegripProfile(0)).toMatchObject({stage: 'lift', liftAmount: 0, progress: 0});
    expect(evaluateRegripProfile(0.14).stage).toBe('lift');
    expect(evaluateRegripProfile(0.14).liftAmount).toBeGreaterThan(0);
    expect(evaluateRegripProfile(0.5)).toMatchObject({stage: 'shift', liftAmount: 1});
    expect(evaluateRegripProfile(0.86).stage).toBe('land');
    expect(evaluateRegripProfile(0.86).liftAmount).toBeLessThan(1);
    expect(evaluateRegripProfile(0.86).liftAmount).toBeGreaterThan(0);
    expect(evaluateRegripProfile(1)).toMatchObject({stage: 'land', liftAmount: 0, progress: 1});
    expect(evaluateMotionEasing('regrip', 0.5)).toBeCloseTo(evaluateRegripEasing(0.5), 6);
  });

  it('moves flick preload 4-6 px strictly toward the contact point across front, side, and top views', () => {
    const views: StudioCameraView[] = ['front', 'side', 'top'];
    const uTech = FINGER_TRICK_LIBRARY.find(t => t.id === 'u-r-index-flick')!;
    const grip = GRIP_BY_ID.home;

    for (const view of views) {
      const motion = uTech.motions[view];
      const rest: [number, number] = [...grip.frontAnchors.right.index];
      const offset = computePreloadOffset(rest, motion, 1, 5);
      const mag = Math.hypot(offset[0], offset[1]);
      const distBefore = Math.hypot(motion.contact[0] - rest[0], motion.contact[1] - rest[1]);
      const after: [number, number] = [rest[0] + offset[0], rest[1] + offset[1]];
      const distAfter = Math.hypot(motion.contact[0] - after[0], motion.contact[1] - after[1]);

      if (distBefore > 6) {
        expect(mag).toBeGreaterThanOrEqual(4 - 1e-4);
        expect(mag).toBeLessThanOrEqual(6 + 1e-4);
      }
      expect(distAfter).toBeLessThan(distBefore);
    }

    // Degenerate rest == contact never produces NaN
    const degenerate = computePreloadOffset(
      uTech.motions.front.contact,
      uTech.motions.front,
      1,
      5,
    );
    expect(Number.isFinite(degenerate[0])).toBe(true);
    expect(Number.isFinite(degenerate[1])).toBe(true);

    // Release offset returns smoothly toward rest anchor
    const rel = computeReleaseOffset(uTech.motions.front, grip.frontAnchors.right.index, 1, 4.5);
    expect(Math.hypot(rel[0], rel[1])).toBeLessThanOrEqual(4.5 + 1e-4);
  });

  it('holds layer stationary during preload, applies easing once, and preserves legacy cubic ease-out', () => {
    const flickAnim = makeAnim('U', 110, {easing: 'flick', preloadMs: 22});
    const p1 = stepTurnAnimation(flickAnim, 11);
    expect(p1.stage).toBe('preload');
    expect(p1.rotationRad).toBe(0);
    expect(p1.turnProgress).toBe(0);
    expect(p1.stageProgress).toBeCloseTo(0.5, 6);
    expect(p1.completed).toBe(false);

    const p2 = stepTurnAnimation(flickAnim, 66); // 22ms preload + 55ms active = 0.5 linear
    expect(p2.stage).toBe('active');
    expect(p2.linearProgress).toBeCloseTo(0.5, 6);
    expect(p2.turnProgress).toBeCloseTo(evaluateFlickEasing(0.5), 6);
    expect(p2.turnProgress).toBeCloseTo(Math.abs(p2.rotationRad / flickAnim.targetRad), 6);

    // Fingertip tracks turnProgress directly with zero double easing
    const uTech = FINGER_TRICK_LIBRARY.find(t => t.id === 'u-r-index-flick')!;
    const geo = computeFingertipGeometry(uTech.motions.front, {
      turnProgress: p2.turnProgress,
      movePhase: 0,
      enhancedRealism: true,
    });
    expect(geo.progressT).toBeCloseTo(p2.turnProgress, 6);

    // Legacy animation (no easing field) keeps original cubic ease-out
    const legacyAnim = makeAnim('U', 200);
    const lMid = stepTurnAnimation(legacyAnim, 100);
    expect(lMid.stage).toBe('active');
    expect(lMid.turnProgress).toBeCloseTo(1 - 0.5 ** 3, 6);
  });
});

describe('Phase 3: Playback Timing Model & Execution Estimate', () => {
  it('scales effectiveDurationMs inversely across all playback speed options', () => {
    expect([...PLAYBACK_SPEED_OPTIONS]).toEqual([0.25, 0.35, 0.5, 0.75, 1, 1.5, 2]);
    expect(SLOW_MO_SPEED_MULTIPLIER).toBe(0.35);

    const base = 160;
    expect(computeEffectiveDurationMs(base, 1)).toBeCloseTo(160, 6);
    expect(computeEffectiveDurationMs(base, 0.5)).toBeCloseTo(320, 6);
    expect(computeEffectiveDurationMs(base, 2)).toBeCloseTo(80, 6);
    expect(computeEffectiveDurationMs(base, 0.35)).toBeCloseTo(base / 0.35, 4);
    expect(computeEffectiveDurationMs(base, 0.25)).toBeCloseTo(640, 6);
    expect(computeEffectiveDurationMs(base, 0.75)).toBeCloseTo(base / 0.75, 4);
    expect(computeEffectiveDurationMs(base, 1.5)).toBeCloseTo(base / 1.5, 4);
  });

  it('estimates realistic 1x sequence execution time without double-counting preload', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const est = estimateSequenceExecutionMs(seq);

    const moveSum = seq.steps.reduce(
      (acc, s) => acc + resolveTechniqueTiming(s.technique, s.move).durationMs,
      0,
    );
    expect(est.moveMs).toBe(moveSum);
    expect(est.preloadMs).toBeGreaterThan(0);
    expect(est.preloadMs).toBeLessThan(
      seq.steps.reduce((acc, s) => acc + resolveTechniqueTiming(s.technique, s.move).preloadMs, 0),
    );
    expect(est.totalMs).toBe(est.moveMs + est.preloadMs + est.regripMs);
    expect(formatExecutionTimeSeconds(est.totalMs)).toMatch(/^\d+\.\d{2} s$/);

    // Explicitly flagged regrip step adds DEFAULT_REGRIP_DURATION_MS instead of preload
    const withRegrip = {
      steps: [
        {...seq.steps[0], regripKind: 'none' as const},
        {...seq.steps[1], regripKind: 'necessary' as const},
      ],
    };
    const regripEst = estimateSequenceExecutionMs(withRegrip);
    expect(regripEst.regripMs).toBe(DEFAULT_REGRIP_DURATION_MS);
  });

  it('renders estimated execution time and 3D Studio speed selector (0.2x–1.5x) in FingerTrickStage', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const est = estimateSequenceExecutionMs(seq);
    const markup = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        enhancedRealism: true,
      }),
    );
    expect(markup).toContain('Estimated execution time:');
    expect(markup).toContain(formatExecutionTimeSeconds(est.totalMs));
    for (const s of [0.2, 0.25, 0.35, 0.5, 0.75, 1, 1.25, 1.5]) {
      expect(markup).toContain(`<option value="${s}"`);
    }
    expect(markup).toContain('<option value="1" selected="">1×</option>');
  });
});

describe('Phase 3: Tangent Alignment, Audited Fallbacks & Compatibility', () => {
  it('computes safe tangent angles on curved, straight, and degenerate segments and unwraps jumps', () => {
    // Horizontal straight curve -> 0 deg
    expect(quadTangentAngleDegSafe([0, 0], [50, 0], [100, 0], 0.5)).toBeCloseTo(0, 6);
    // Vertical downward curve -> 90 deg
    expect(quadTangentAngleDegSafe([10, 10], [10, 50], [10, 90], 0.5)).toBeCloseTo(90, 6);
    // Degenerate zero-length segment returns fallback safely
    const deg = quadTangentAngleDegSafe([20, 30], [20, 30], [20, 30], 0.5, 42);
    expect(Number.isFinite(deg)).toBe(true);
    expect(deg).toBe(42);

    // Unwrapping avoids sudden 180° flips
    expect(unwrapAngleDeg(175, -175)).toBeCloseTo(185, 6);
    expect(unwrapAngleDeg(10, -170)).toBeCloseTo(10, 6);
    expect(unwrapAngleDeg(null, 35)).toBe(35);
  });

  it('has valid, distinct audited fallback motion vectors across front, side, and top views', () => {
    const requiredMoves = ['U', "U'", 'U2', 'R', "R'", 'R2', 'r', "r'", 'L', "L'", 'F', "F'", 'D', "D'"];
    const views: StudioCameraView[] = ['front', 'side', 'top'];

    for (const move of requiredMoves) {
      const matches = FINGER_TRICK_LIBRARY.filter(t => t.move === move);
      expect(matches.length, `No technique found for ${move}`).toBeGreaterThan(0);
      for (const tech of matches) {
        const signatures = new Set<string>();
        for (const view of views) {
          const mv = tech.motions[view];
          expect(isValidMotionVector(mv), `Invalid fallback for ${tech.id} (${view})`).toBe(true);
          signatures.add(`${Math.round(mv.start[0])},${Math.round(mv.start[1])}`);
        }
        // Views should not all share one identical unprojected fallback vector
        expect(signatures.size, `Views identical for ${tech.id}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
