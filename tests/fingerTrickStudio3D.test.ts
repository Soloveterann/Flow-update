import {describe, expect, it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {GRIP_DEFINITIONS} from '../src/data/fingerTricks';
import {resolveExecutionSequence} from '../src/domain/fingerTricks';
import {computeFingerTipWorldPos, rotatePointAroundAxis} from '../src/domain/fingerIK3D';
import {
  STUDIO_3D_MAX_SPEED,
  STUDIO_3D_MIN_SPEED,
  STUDIO_3D_SPEED_PRESETS,
  compileFingerTrickTimeline,
  describeContactPoint,
  getSegmentStartMsForStep,
  sampleTimelineAt,
} from '../src/domain/fingerTrickTimeline';
import {
  GRIP_POSES_3D,
  enforceHandCubeClearance,
  solveHandPairPose,
} from '../src/domain/handPoses3D';
import {FingerTrickStage} from '../src/components/fingerTricks/FingerTrickStage';

describe('3D Finger Trick Studio presets & timeline engine', () => {
  it('resolves T-Perm and H-Perm as curated sequences with exact notation preserved', () => {
    const tPermAlg = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const tPerm = resolveExecutionSequence(tPermAlg, {variant: 'recommended'});
    expect(tPerm.provenance).toBe('curated');
    expect(tPerm.notationValid).toBe(true);
    expect(tPerm.unmatchedMoves).toEqual([]);
    expect(tPerm.moveCount).toBe(14);
    expect(tPerm.algorithm).toBe(tPermAlg);

    const hPermAlg = 'M2 U M2 U2 M2 U M2';
    const hPerm = resolveExecutionSequence(hPermAlg, {variant: 'recommended'});
    expect(hPerm.provenance).toBe('curated');
    expect(hPerm.notationValid).toBe(true);
    expect(hPerm.unmatchedMoves).toEqual([]);
    expect(hPerm.moveCount).toBe(7);
    expect(hPerm.algorithm).toBe(hPermAlg);
  });

  it('compiles a deterministic timeline with exact seek invariance forward/backward/random', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const tl = compileFingerTrickTimeline(seq);
    expect(tl.moveCount).toBe(4);
    expect(tl.segments.length).toBeGreaterThanOrEqual(4);
    expect(tl.totalMs).toBeGreaterThan(0);

    const timestamps = [
      0,
      tl.totalMs * 0.1,
      tl.totalMs * 0.25,
      tl.totalMs * 0.5,
      tl.totalMs * 0.78,
      tl.totalMs,
    ];

    const forward = timestamps.map(t => sampleTimelineAt(tl, t));
    const backward = [...timestamps].reverse().map(t => sampleTimelineAt(tl, t)).reverse();

    for (let i = 0; i < timestamps.length; i++) {
      expect(backward[i].stepIndex).toBe(forward[i].stepIndex);
      expect(backward[i].phase).toBe(forward[i].phase);
      expect(backward[i].cubeState).toEqual(forward[i].cubeState);
      expect(backward[i].activeMove?.angleRad ?? 0).toBeCloseTo(
        forward[i].activeMove?.angleRad ?? 0,
        8,
      );
      expect(backward[i].gripBlend).toBeCloseTo(forward[i].gripBlend, 8);
    }
  });

  it('walks through approach -> contact -> turn -> release -> return inside a move segment', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const tl = compileFingerTrickTimeline(seq);
    const first = tl.segments[0];
    expect(first.kind).toBe('move');

    const atStart = sampleTimelineAt(tl, 0);
    expect(atStart.phase).toBe('idle');
    expect(atStart.activeMove).toBeNull();

    const atApproach = sampleTimelineAt(tl, first.startMs + first.durationMs * 0.08);
    expect(atApproach.phase).toBe('approach');
    expect(atApproach.activeMove).toBeNull();

    const atContact = sampleTimelineAt(tl, first.startMs + first.durationMs * 0.2);
    expect(atContact.phase).toBe('contact');
    expect(atContact.activeMove).toBeNull();

    const atTurn = sampleTimelineAt(tl, first.startMs + first.durationMs * 0.5);
    expect(atTurn.phase).toBe('turn');
    expect(atTurn.activeMove).not.toBeNull();
    expect(Math.abs(atTurn.activeMove!.angleRad)).toBeGreaterThan(0);

    const atRelease = sampleTimelineAt(tl, first.startMs + first.durationMs * 0.82);
    expect(atRelease.phase).toBe('release');
    expect(atRelease.cubeState).toEqual(first.cubeStateAfter);
    expect(atRelease.activeMove).toBeNull();

    const atReturn = sampleTimelineAt(tl, first.startMs + first.durationMs * 0.94);
    expect(atReturn.phase).toBe('return');
    expect(atReturn.cubeState).toEqual(first.cubeStateAfter);
  });

  it('keeps the cube stationary during synthetic regrip segments', () => {
    // Sequence forcing a grip transition across incompatible grips
    const seq = resolveExecutionSequence("B' M' D2 B");
    const tl = compileFingerTrickTimeline(seq);
    const regripSeg = tl.segments.find(s => s.kind === 'regrip');
    if (regripSeg) {
      const mid = sampleTimelineAt(tl, regripSeg.startMs + regripSeg.durationMs * 0.5);
      expect(mid.phase).toBe('regrip');
      expect(mid.activeMove).toBeNull();
      expect(mid.cubeState).toEqual(regripSeg.cubeStateBefore);
      expect(mid.cubeState).toEqual(regripSeg.cubeStateAfter);
      expect(mid.regripLift).toBeGreaterThan(0);
    }
    expect(getSegmentStartMsForStep(tl, 0)).toBe(0);
  });

  it('exposes speed presets strictly covering 0.2x to 1.5x', () => {
    expect(STUDIO_3D_MIN_SPEED).toBe(0.2);
    expect(STUDIO_3D_MAX_SPEED).toBe(1.5);
    expect(STUDIO_3D_SPEED_PRESETS[0]).toBe(0.2);
    expect(STUDIO_3D_SPEED_PRESETS[STUDIO_3D_SPEED_PRESETS.length - 1]).toBe(1.5);
  });

  it('handles reduced-motion mode cleanly without active rotation angles', () => {
    const seq = resolveExecutionSequence("R' F R F'");
    const tl = compileFingerTrickTimeline(seq);
    const seg = tl.segments[0];
    const sample = sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.5, {reducedMotion: true});
    expect(sample.activeMove).toBeNull();
    expect(sample.cubeState).toEqual(seg.cubeStateAfter);
  });
});

describe('3D articulated hand pose solver', () => {
  it('defines finite, cube-clearing poses for all 8 grips', () => {
    for (const grip of GRIP_DEFINITIONS) {
      const raw = GRIP_POSES_3D[grip.id];
      expect(raw).toBeDefined();
      const cleared = enforceHandCubeClearance({
        right: {...raw.right, wristPos: [...raw.right.wristPos] as [number, number, number]},
        left: {...raw.left, wristPos: [...raw.left.wristPos] as [number, number, number]},
      });
      expect(cleared.right.wristPos[0]).toBeGreaterThanOrEqual(2.0);
      expect(cleared.left.wristPos[0]).toBeLessThanOrEqual(-2.0);
      for (const h of [cleared.right, cleared.left]) {
        for (const v of [...h.wristPos, ...h.wristRot]) {
          expect(Number.isFinite(v)).toBe(true);
        }
        for (const fid of ['index', 'middle', 'ring', 'pinky'] as const) {
          expect(Number.isFinite(h[fid].mcpCurl)).toBe(true);
          expect(Number.isFinite(h[fid].pipCurl)).toBe(true);
          expect(Number.isFinite(h[fid].dipCurl)).toBe(true);
        }
      }
    }
  });

  it('mirrors left-handed poses symmetrically without altering cube notation', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const tl = compileFingerTrickTimeline(seq);
    const sample = sampleTimelineAt(tl, tl.segments[0].startMs + tl.segments[0].durationMs * 0.5);

    const rh = solveHandPairPose(sample, 'right');
    const lh = solveHandPairPose(sample, 'left');

    expect(lh.left.wristPos[0]).toBeCloseTo(-rh.right.wristPos[0], 5);
    expect(lh.right.wristPos[0]).toBeCloseTo(-rh.left.wristPos[0], 5);
    expect(sample.step?.move).toBe('R');
  });

  it('renders FingerTrickStage with 3D controls, opacity slider, scrubber, and no 2.5D hand SVG', () => {
    const seq = resolveExecutionSequence("R U R' U' R' F R2 U' R' U' R U R' F'");
    const html = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
      }),
    );

    expect(html).toContain('3D Hands');
    expect(html).toContain('Tutor');
    expect(html).toContain('POV');
    expect(html).toContain('Inspect');
    expect(html).toContain('Free');
    expect(html).toContain('3D hand opacity');
    expect(html).toContain('Animation timeline scrubber');
    expect(html).toContain('0.2×');
    expect(html).toContain('1.5×');
    expect(html).toContain('Contact point:');
    expect(html).toContain('Toggle reverse playback');
    expect(html).not.toContain('data-ft-finger-outer');
  });
});

describe('Physical realism, analytical IK & contact tracking', () => {
  const insideCube = (p: [number, number, number]) =>
    Math.abs(p[0]) < 1.44 && Math.abs(p[1]) < 1.44 && Math.abs(p[2]) < 1.44;
  const dist = (a: [number, number, number], b: [number, number, number]) =>
    Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  it('includes force application phase between contact and layer turn', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const tl = compileFingerTrickTimeline(seq);
    const seg = tl.segments[1]; // U
    const atForce = sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.28);
    expect(atForce.phase).toBe('force');
    expect(atForce.forceProgress).toBeGreaterThan(0);
    expect(atForce.activeMove).toBeNull();
  });

  it("validates R U R' U': zero regrips, exact layers, tight IK tracking, and zero cube penetration", () => {
    const seq = resolveExecutionSequence("R U R' U'", {variant: 'recommended'});
    expect(seq.regripCount).toBe(0);
    const tl = compileFingerTrickTimeline(seq);

    const expectedLayers = [
      {move: 'R', axis: 'x', layers: [1]},
      {move: 'U', axis: 'y', layers: [1]},
      {move: "R'", axis: 'x', layers: [1]},
      {move: "U'", axis: 'y', layers: [1]},
    ];

    for (let i = 0; i < 4; i++) {
      const seg = tl.segments[i];
      expect(seg.step.move).toBe(expectedLayers[i].move);

      // Only the requested face layer rotates during turn — never the whole cube
      const midTurn = sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.52);
      expect(midTurn.activeMove?.axis).toBe(expectedLayers[i].axis);
      expect(midTurn.activeMove?.layers).toEqual(expectedLayers[i].layers);

      // Verify zero deep cube penetration across all 10 fingertips and all 6 stages
      for (const frac of [0.1, 0.2, 0.28, 0.45, 0.65, 0.84, 0.94]) {
        const s = sampleTimelineAt(tl, seg.startMs + seg.durationMs * frac);
        const pair = solveHandPairPose(s, 'right');
        for (const side of ['right', 'left'] as const) {
          for (const fid of ['thumb', 'index', 'middle', 'ring', 'pinky'] as const) {
            const tip = computeFingerTipWorldPos(pair[side], fid, side);
            expect(insideCube(tip)).toBe(false);
          }
        }
      }

      // Tight fingertip-to-moving-sticker IK tracking on U (right index) and U' (left index)
      if (seg.step.move === 'U' || seg.step.move === "U'") {
        const activeSide: 'right' | 'left' = seg.step.move === 'U' ? 'right' : 'left';
        const restPose = solveHandPairPose(
          sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.001),
          'right',
        )[activeSide];

        for (const frac of [0.2, 0.28, 0.45, 0.65]) {
          const s = sampleTimelineAt(tl, seg.startMs + seg.durationMs * frac);
          const pair = solveHandPairPose(s, 'right');
          const tip = computeFingerTipWorldPos(pair[activeSide], 'index', activeSide);
          const target =
            s.activeMove && s.contactPoint3D
              ? rotatePointAroundAxis(s.contactPoint3D, s.activeMove.axis, s.activeMove.angleRad)
              : s.contactPoint3D!;
          expect(dist(tip, target)).toBeLessThan(0.085);

          // Stabilizing middle/ring/pinky stay independent of index flick curls
          if (frac === 0.65) {
            expect(Math.abs(pair[activeSide].middle.pipCurl - restPose.middle.pipCurl)).toBeLessThan(0.08);
            expect(Math.abs(pair[activeSide].ring.pipCurl - restPose.ring.pipCurl)).toBeLessThan(0.08);
            expect(Math.abs(pair[activeSide].pinky.pipCurl - restPose.pinky.pipCurl)).toBeLessThan(0.08);
          }
        }
      }
    }
  });

  it('produces finite IK solutions and contact labels for D, M, and M2 slices', () => {
    for (const alg of ['D', "D'", 'M', "M'", 'M2']) {
      const seq = resolveExecutionSequence(alg, {variant: 'recommended'});
      const tl = compileFingerTrickTimeline(seq);
      const seg = tl.segments[0];
      expect(seg.contactLabel.length).toBeGreaterThan(0);

      const s = sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.28);
      const pair = solveHandPairPose(s, 'right');
      const hand = s.activeHand === 'left' ? 'left' : 'right';
      const finger = (s.activeFinger && s.activeFinger !== 'wrist' ? s.activeFinger : 'ring') as
        | 'index'
        | 'middle'
        | 'ring'
        | 'pinky'
        | 'thumb';
      const tip = computeFingerTipWorldPos(pair[hand], finger, hand);
      for (const coord of tip) {
        expect(Number.isFinite(coord)).toBe(true);
      }
      if (alg.startsWith('M')) {
        expect(dist(tip, s.contactPoint3D!)).toBeLessThan(0.45);
      } else {
        expect(dist(tip, s.contactPoint3D!)).toBeLessThan(0.75);
      }
    }
  });

  it('mirrors contact point readout labels cleanly for left-handed dominance', () => {
    const rh = describeContactPoint('U', 'right', 'index', [1.25, 1.5, -1.25], 'right');
    const lh = describeContactPoint('U', 'right', 'index', [1.25, 1.5, -1.25], 'left');
    expect(rh).toContain('UBR');
    expect(lh).toContain('UBL');
    expect(lh).toContain('back-left');
  });
});
