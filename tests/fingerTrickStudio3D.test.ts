import {describe, expect, it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {resolveExecutionSequence} from '../src/domain/fingerTricks';
import {
  STUDIO_3D_MAX_SPEED,
  STUDIO_3D_MIN_SPEED,
  STUDIO_3D_SPEED_PRESETS,
  compileFingerTrickTimeline,
  describeContactPoint,
  getSegmentStartMsForStep,
  sampleTimelineAt,
} from '../src/domain/fingerTrickTimeline';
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

describe('Timeline motion and contact readout', () => {

  it('includes force application phase between contact and layer turn', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const tl = compileFingerTrickTimeline(seq);
    const seg = tl.segments[1]; // U
    const atForce = sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.28);
    expect(atForce.phase).toBe('force');
    expect(atForce.forceProgress).toBeGreaterThan(0);
    expect(atForce.activeMove).toBeNull();
  });

  it('mirrors contact point readout labels cleanly for left-handed dominance', () => {
    const rh = describeContactPoint('U', 'right', 'index', [1.25, 1.5, -1.25], 'right');
    const lh = describeContactPoint('U', 'right', 'index', [1.25, 1.5, -1.25], 'left');
    expect(rh).toContain('UBR');
    expect(lh).toContain('UBL');
    expect(lh).toContain('back-left');
  });
});
