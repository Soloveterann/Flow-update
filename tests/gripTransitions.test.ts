import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';
import {FingerTrickStage} from '../src/components/fingerTricks/FingerTrickStage';
import {solveHandRigTargets} from '../src/domain/handPoseAdapter';
import {F2L_CASES} from '../src/data/cases';
import {CURATED_FINGER_TRICK_SEQUENCES} from '../src/data/fingerTrickSequences';
import {GRIP_DEFINITIONS, GRIP_TRANSITIONS, TECHNIQUE_BY_ID} from '../src/data/fingerTricks';
import {
  GRIP_TRANSITION_COSTS,
  classifyGripTransition,
  classifyRegrip,
  computeMetrics,
  isRegripStep,
  resolveExecutionSequence,
} from '../src/domain/fingerTricks';
import {
  DEFAULT_REGRIP_DURATION_MS,
  computeEffectiveDurationMs,
  estimateSequenceExecutionMs,
  formatExecutionTimeSeconds,
} from '../src/domain/motionProfiles';
import type {GripId, GripTransitionKind} from '../src/types/fingerTricks';

const ALL_GRIP_IDS: GripId[] = GRIP_DEFINITIONS.map(g => g.id);
const VALID_KINDS = new Set<GripTransitionKind>([
  'none',
  'follow-through',
  'regrip-necessary',
  'regrip-avoidable',
]);

describe('Phase 4: Explicit Directed Grip-Transition Graph', () => {
  it('contains all 64 ordered pairs of the 8 existing grips with valid classifications', () => {
    expect(ALL_GRIP_IDS).toHaveLength(8);
    expect(Object.keys(GRIP_TRANSITIONS)).toHaveLength(64);
    for (const from of ALL_GRIP_IDS) {
      for (const to of ALL_GRIP_IDS) {
        const key = `${from}->${to}`;
        expect(GRIP_TRANSITIONS[key], `Missing transition ${key}`).toBeDefined();
        expect(VALID_KINDS.has(GRIP_TRANSITIONS[key]), `Invalid kind for ${key}`).toBe(true);
      }
    }
  });

  it('classifies all required distinct ordered transition pairs accurately', () => {
    // Same-grip transitions always return 'none'
    for (const g of ALL_GRIP_IDS) {
      expect(classifyGripTransition(g, g)).toBe('none');
    }

    // Home <-> direct ergonomic follow-throughs
    expect(classifyGripTransition('home', 'home-front-thumb-up')).toBe('follow-through');
    expect(classifyGripTransition('home-front-thumb-up', 'home')).toBe('follow-through');
    expect(classifyGripTransition('home', 'home-front-thumb-down')).toBe('follow-through');
    expect(classifyGripTransition('home-front-thumb-down', 'home')).toBe('follow-through');
    expect(classifyGripTransition('home', 'front-push')).toBe('follow-through');
    expect(classifyGripTransition('front-push', 'home')).toBe('follow-through');
    expect(classifyGripTransition('home', 'back-slot-right')).toBe('follow-through');
    expect(classifyGripTransition('home', 'back-slot-left')).toBe('follow-through');

    // Opposite thumb extremes
    expect(classifyGripTransition('home-front-thumb-up', 'home-front-thumb-down')).toBe('regrip-avoidable');
    expect(classifyGripTransition('home-front-thumb-down', 'home-front-thumb-up')).toBe('regrip-avoidable');

    // Slice-M and regrip-neutral always necessary (except self)
    expect(classifyGripTransition('home', 'slice-m')).toBe('regrip-necessary');
    expect(classifyGripTransition('slice-m', 'home')).toBe('regrip-necessary');
    expect(classifyGripTransition('home-front-thumb-up', 'slice-m')).toBe('regrip-necessary');
    expect(classifyGripTransition('home', 'regrip-neutral')).toBe('regrip-necessary');
    expect(classifyGripTransition('regrip-neutral', 'home')).toBe('regrip-necessary');
    expect(classifyGripTransition('slice-m', 'regrip-neutral')).toBe('regrip-necessary');

    // Ergonomic cross-grip
    expect(classifyGripTransition('back-slot-right', 'front-push')).toBe('regrip-avoidable');
  });

  it('respects directed asymmetry in transitions', () => {
    expect(classifyGripTransition('home-front-thumb-up', 'front-push')).toBe('follow-through');
    expect(classifyGripTransition('front-push', 'home-front-thumb-up')).toBe('regrip-avoidable');

    expect(classifyGripTransition('home-front-thumb-down', 'front-push')).toBe('follow-through');
    expect(classifyGripTransition('front-push', 'home-front-thumb-down')).toBe('regrip-avoidable');

    expect(classifyGripTransition('home-front-thumb-up', 'back-slot-right')).toBe('follow-through');
    expect(classifyGripTransition('back-slot-right', 'home-front-thumb-up')).toBe('regrip-avoidable');
  });

  it('uses cost-aware Dijkstra search when a direct edge is missing and prefers lower regrip cost over fewer hops', () => {
    const customGraph: Record<string, GripTransitionKind> = {
      // 1-hop expensive path via regrip-necessary
      'home->slice-m': 'regrip-necessary',
      'slice-m->front-push': 'regrip-necessary',
      // 2-hop cheaper avoidable path
      'home->back-slot-right': 'follow-through',
      'back-slot-right->front-push': 'regrip-avoidable',
      // 3-hop zero-cost follow-through path to back-slot-left
      'back-slot-right->home-front-thumb-down': 'follow-through',
      'home-front-thumb-down->back-slot-left': 'follow-through',
    };
    expect(GRIP_TRANSITION_COSTS['regrip-avoidable']).toBeLessThan(GRIP_TRANSITION_COSTS['regrip-necessary']);
    expect(classifyGripTransition('home', 'front-push', customGraph)).toBe('regrip-avoidable');
    expect(classifyGripTransition('home', 'back-slot-left', customGraph)).toBe('none');
  });

  it('handles cycles, missing grip IDs, and unreachable destinations safely without hanging or falsely returning natural', () => {
    const cyclicGraph: Record<string, GripTransitionKind> = {
      'home->front-push': 'follow-through',
      'front-push->home': 'follow-through',
      'back-slot-left->back-slot-right': 'regrip-avoidable',
    };
    expect(classifyGripTransition('home', 'back-slot-right', cyclicGraph)).toBe('regrip-necessary');
    expect(classifyGripTransition('home', 'nonexistent-grip' as GripId, cyclicGraph)).toBe('regrip-necessary');
    expect(classifyGripTransition(null, 'home', cyclicGraph)).toBe('regrip-necessary');
    expect(classifyGripTransition('home', undefined, cyclicGraph)).toBe('regrip-necessary');
  });

  it('preserves classifyRegrip public API using the explicit graph', () => {
    expect(classifyRegrip(null, TECHNIQUE_BY_ID['u-r-index-flick'])).toBe('none');
    expect(
      classifyRegrip({gripAfter: 'home'}, {startGrip: 'home-front-thumb-up'}),
    ).toBe('none');
    expect(
      classifyRegrip({gripAfter: 'home-front-thumb-up'}, {startGrip: 'home-front-thumb-down'}),
    ).toBe('avoidable');
    expect(
      classifyRegrip({gripAfter: 'home'}, {startGrip: 'slice-m'}),
    ).toBe('necessary');
    expect(
      classifyRegrip({gripAfter: 'home'}, {startGrip: 'slice-m'}, 'none'),
    ).toBe('none');
  });
});

describe('Phase 4: Explicit Synthetic Regrip Steps & Metrics', () => {
  it('inserts synthetic necessary regrip step between moves without altering notation or move count', () => {
    const seq = resolveExecutionSequence("r' U' R U M'", {enhancedRealism: true});
    expect(seq.algorithm).toBe("r' U' R U M'");
    expect(seq.moveCount).toBe(5);
    const movesOnly = seq.steps.filter(s => !isRegripStep(s));
    const regrips = seq.steps.filter(isRegripStep);
    expect(movesOnly).toHaveLength(5);
    expect(movesOnly.map(s => s.move)).toEqual(["r'", "U'", 'R', 'U', "M'"]);
    expect(regrips).toHaveLength(1);
    expect(regrips[0].move).toBe('');
    expect(regrips[0].regrip).toEqual({
      fromGripId: 'home',
      toGripId: 'slice-m',
      durationMs: DEFAULT_REGRIP_DURATION_MS,
    });
    expect(regrips[0].regripKind).toBe('necessary');
    expect(seq.regripCount).toBe(1);
    expect(seq.necessaryRegrips).toBe(1);
    expect(seq.avoidableRegrips).toBe(0);
    // Placed immediately before M'
    const regripIdx = seq.steps.indexOf(regrips[0]);
    expect(seq.steps[regripIdx - 1].move).toBe('U');
    expect(seq.steps[regripIdx + 1].move).toBe("M'");
    // No duplicate regrip steps and no initial/final regrip
    expect(isRegripStep(seq.steps[0])).toBe(false);
    expect(isRegripStep(seq.steps[seq.steps.length - 1])).toBe(false);
    // Next move inherits destination grip with no double-counted flag
    expect(seq.steps[regripIdx + 1].gripBefore).toBe('slice-m');
    expect(seq.steps[regripIdx + 1].regripKind).toBe('none');
  });

  it('inserts synthetic avoidable regrip step for thumb-up -> thumb-down (R R2)', () => {
    const seq = resolveExecutionSequence('R R2', {enhancedRealism: true});
    const regrips = seq.steps.filter(isRegripStep);
    expect(regrips).toHaveLength(1);
    expect(regrips[0].regripKind).toBe('avoidable');
    expect(regrips[0].regrip).toEqual({
      fromGripId: 'home-front-thumb-up',
      toGripId: 'home-front-thumb-down',
      durationMs: DEFAULT_REGRIP_DURATION_MS,
    });
    expect(seq.moveCount).toBe(2);
    expect(seq.regripCount).toBe(1);
    expect(seq.avoidableRegrips).toBe(1);
    expect(seq.necessaryRegrips).toBe(0);
  });

  it('inserts zero synthetic regrips for natural follow-through sequences like Sexy Move and Sledgehammer', () => {
    for (const alg of ["R U R' U'", "R' F R F'", "U R U' R'", "F R' F' R"]) {
      const seq = resolveExecutionSequence(alg, {enhancedRealism: true});
      expect(seq.steps.filter(isRegripStep), `Unexpected regrip in ${alg}`).toHaveLength(0);
      expect(seq.regripCount).toBe(0);
      expect(seq.moveCount).toBe(4);
    }
  });

  it('counts each synthetic regrip exactly once and includes its duration in execution estimate', () => {
    const seq = resolveExecutionSequence("M' U' R U R' U2 R U' r'", {enhancedRealism: true});
    const recomputed = computeMetrics(seq.steps);
    expect(recomputed.regripCount).toBe(1);
    expect(recomputed.necessaryRegrips).toBe(1);
    expect(recomputed.moveCount).toBe(9);

    const est = estimateSequenceExecutionMs(seq);
    expect(est.stepCount).toBe(9);
    expect(est.regripMs).toBe(DEFAULT_REGRIP_DURATION_MS);
    expect(est.totalMs).toBe(est.moveMs + est.preloadMs + DEFAULT_REGRIP_DURATION_MS);
    expect(computeEffectiveDurationMs(DEFAULT_REGRIP_DURATION_MS, 0.5)).toBe(500);
    expect(computeEffectiveDurationMs(DEFAULT_REGRIP_DURATION_MS, 2)).toBe(125);
  });
});

describe('Phase 4: 41 Curated F2L Audit & Enhanced Realism Toggle', () => {
  it('resolves all 41 F2L primary algorithms with total regrips <= baseline (1)', () => {
    let totalRegrips = 0;
    let totalNec = 0;
    let totalAvoid = 0;
    for (const c of F2L_CASES) {
      const alg = c.slots['Front Right'].algorithm;
      const r = resolveExecutionSequence(alg, {slot: 'Front Right', enhancedRealism: true});
      expect(r.notationValid, `Invalid notation on Case ${c.case}`).toBe(true);
      expect(r.steps.filter(s => !isRegripStep(s)).length).toBe(r.moveCount);
      totalRegrips += r.regripCount;
      totalNec += r.necessaryRegrips;
      totalAvoid += r.avoidableRegrips;
    }
    expect(totalRegrips).toBe(1);
    expect(totalNec).toBe(1);
    expect(totalAvoid).toBe(0);
  });

  it('resolves all curated finger-trick sequences cleanly with zero avoidable regrips', () => {
    let totalRegrips = 0;
    let totalAvoidable = 0;
    for (const s of CURATED_FINGER_TRICK_SEQUENCES) {
      const r = resolveExecutionSequence(s.algorithm, {variant: s.variant, enhancedRealism: true});
      expect(r.notationValid, `Invalid notation on ${s.id}`).toBe(true);
      totalRegrips += r.regripCount;
      totalAvoidable += r.avoidableRegrips;
    }
    expect(totalAvoidable).toBe(0);
    // 1 necessary regrip in f2l-1-br-m + 6 necessary home<->slice-m shifts in H-Perm
    expect(totalRegrips).toBe(7);
  });

  it('omits synthetic regrip steps in legacy mode (enhancedRealism: false) while keeping accurate metrics', () => {
    const enhanced = resolveExecutionSequence("r' U' R U M'", {enhancedRealism: true});
    const legacy = resolveExecutionSequence("r' U' R U M'", {enhancedRealism: false});

    expect(enhanced.steps.filter(isRegripStep)).toHaveLength(1);
    expect(legacy.steps.filter(isRegripStep)).toHaveLength(0);
    expect(legacy.steps).toHaveLength(5);
    expect(legacy.moveCount).toBe(5);
    expect(legacy.regripCount).toBe(1);
    expect(legacy.necessaryRegrips).toBe(1);
    expect(estimateSequenceExecutionMs(legacy).regripMs).toBe(DEFAULT_REGRIP_DURATION_MS);
  });

  it('interpolates synthetic regrip transitions in the 3D hand rig and renders regrip chips in FingerTrickStage', () => {
    const seq = resolveExecutionSequence("r' U' R U M'", {enhancedRealism: true});
    const regripStep = seq.steps.find(isRegripStep)!;

    const baseInput = {
      step: regripStep,
      previewGripId: null,
      turnProgress: 0,
      motionStage: 'idle' as const,
      dominantHand: 'right' as const,
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#2563eb',
      isDark: false,
    };
    const liftPose = solveHandRigTargets({...baseInput, regripProgress: 0.14});
    const shiftPose = solveHandRigTargets({...baseInput, regripProgress: 0.5});
    const landPose = solveHandRigTargets({...baseInput, regripProgress: 0.9});

    // Mid-regrip wrist lifts further out from the cube than start or finish
    expect(shiftPose.right.wristPos[0]).toBeGreaterThan(liftPose.right.wristPos[0]);
    expect(shiftPose.right.wristPos[0]).toBeGreaterThan(landPose.right.wristPos[0]);

    const stageMarkup = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        enhancedRealism: true,
      }),
    );
    expect(stageMarkup).toContain('data-ft-studio-mode="3d"');
    expect(stageMarkup).toContain('data-ft-chip-kind="regrip"');
    expect(stageMarkup).toContain('Regrip from Home to Slice Grip');
    expect(stageMarkup).toContain(formatExecutionTimeSeconds(estimateSequenceExecutionMs(seq).totalMs));
  });
});
