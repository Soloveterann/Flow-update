import {describe, expect, it} from 'vitest';
import {FINGER_TRICK_LIBRARY, GRIP_BY_ID} from '../src/data/fingerTricks';
import {resolveExecutionSequence} from '../src/domain/fingerTricks';
import {
  CONTACT_HOLD_MS,
  CONTACT_RESTORE_MS,
  CONTACT_SQUASH_SCALE,
  CONTACT_THRESHOLD,
  DEFAULT_RECOIL_PX,
  MOTION_STREAK_MAX_OPACITY,
  MOTION_STREAK_MIN_VELOCITY,
  MOTION_STREAK_TRAIL_MS,
  MOTION_TRAIL_MAX_SAMPLES,
  RECOIL_SETTLE_MS,
  computeMotionStreakSample,
  computeSupportingFingerOffset,
  computeTwoSegmentFingerGeometry,
  createContactPressureState,
  createMotionTrailBuffer,
  createRecoilState,
  resetContactPressureState,
  resetRecoilState,
  resolveFingerJointMode,
  shouldShowMotionStreak,
  stepContactPressure,
  stepRecoil,
  triggerRecoil,
} from '../src/domain/handAnatomy';
import type {MotionVector} from '../src/types/fingerTricks';

function parsePathEnd(d: string): [number, number] | null {
  const nums = d.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;
  return [Number(nums[nums.length - 2]), Number(nums[nums.length - 1])];
}

function parsePathStart(d: string): [number, number] | null {
  const m = d.match(/^M\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

describe('Phase 5: Supporting-Finger Animation', () => {
  const uTech = FINGER_TRICK_LIBRARY.find(t => t.id === 'u-r-index-flick')!;
  const uPrimeTech = FINGER_TRICK_LIBRARY.find(t => t.id === 'uprime-l-index-flick')!;

  it('curls non-thumb supporting fingers 3-5 px toward palm during flicks with varied magnitudes and returns to rest', () => {
    const middle = computeSupportingFingerOffset({
      finger: 'middle',
      activeFinger: 'index',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
      motion: uTech.motions.front,
      view: 'front',
    });
    const ring = computeSupportingFingerOffset({
      finger: 'ring',
      activeFinger: 'index',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
      motion: uTech.motions.front,
      view: 'front',
    });
    const pinky = computeSupportingFingerOffset({
      finger: 'pinky',
      activeFinger: 'index',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
      motion: uTech.motions.front,
      view: 'front',
    });

    const mMag = Math.hypot(middle[0], middle[1]);
    const rMag = Math.hypot(ring[0], ring[1]);
    const pMag = Math.hypot(pinky[0], pinky[1]);

    // All within 3-5 px toward palm (+x, +y for right hand)
    expect(mMag).toBeGreaterThanOrEqual(3);
    expect(mMag).toBeLessThanOrEqual(5);
    expect(rMag).toBeGreaterThanOrEqual(3);
    expect(rMag).toBeLessThanOrEqual(5);
    expect(pMag).toBeGreaterThanOrEqual(3);
    expect(pMag).toBeLessThanOrEqual(5);
    expect(middle[0]).toBeGreaterThan(0);
    expect(middle[1]).toBeGreaterThan(0);

    // Distinct movement per finger
    expect(mMag).not.toBeCloseTo(rMag, 3);
    expect(rMag).not.toBeCloseTo(pMag, 3);

    // Smooth return to resting anchor after release
    const released = computeSupportingFingerOffset({
      finger: 'middle',
      activeFinger: 'index',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'flick',
      progress: 1,
      stage: 'complete',
      motion: uTech.motions.front,
      view: 'front',
    });
    expect(released).toEqual([0, 0]);
  });

  it('spreads supporting fingers subtly during wrist turns and keeps active finger at [0, 0]', () => {
    const active = computeSupportingFingerOffset({
      finger: 'index',
      activeFinger: 'index',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
    });
    expect(active).toEqual([0, 0]);

    const idxSpread = computeSupportingFingerOffset({
      finger: 'index',
      activeFinger: 'wrist',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'wrist',
      progress: 0.5,
      stage: 'active',
    });
    const pinkySpread = computeSupportingFingerOffset({
      finger: 'pinky',
      activeFinger: 'wrist',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'wrist',
      progress: 0.5,
      stage: 'active',
    });
    expect(idxSpread[1]).toBeLessThan(0);
    expect(pinkySpread[1]).toBeGreaterThan(0);
    expect(Math.hypot(idxSpread[0], idxSpread[1])).toBeLessThan(3);
    expect(Math.hypot(pinkySpread[0], pinkySpread[1])).toBeLessThan(3);
  });

  it('counter-presses the thumb 2-3 px opposite active travel direction for both CW and CCW moves', () => {
    const cwMotion: MotionVector = {
      start: [260, 80],
      control: [200, 74],
      end: [140, 80],
      contact: [240, 80],
    };
    const ccwMotion: MotionVector = {
      start: [140, 80],
      control: [200, 74],
      end: [260, 80],
      contact: [160, 80],
    };

    const cwThumb = computeSupportingFingerOffset({
      finger: 'thumb',
      activeFinger: 'index',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
      motion: cwMotion,
    });
    const ccwThumb = computeSupportingFingerOffset({
      finger: 'thumb',
      activeFinger: 'index',
      activeHand: 'left',
      side: 'left',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
      motion: ccwMotion,
    });

    const cwMag = Math.hypot(cwThumb[0], cwThumb[1]);
    const ccwMag = Math.hypot(ccwThumb[0], ccwThumb[1]);
    expect(cwMag).toBeGreaterThanOrEqual(2);
    expect(cwMag).toBeLessThanOrEqual(3);
    expect(ccwMag).toBeGreaterThanOrEqual(2);
    expect(ccwMag).toBeLessThanOrEqual(3);

    // Opposite to travel direction
    expect(cwThumb[0]).toBeGreaterThan(0);
    expect(ccwThumb[0]).toBeLessThan(0);

    // Also verify real CCW technique produces finite opposite counter-pressure
    const realCcw = computeSupportingFingerOffset({
      finger: 'thumb',
      activeFinger: 'index',
      activeHand: 'left',
      side: 'left',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
      motion: uPrimeTech.motions.front,
    });
    expect(Number.isFinite(realCcw[0])).toBe(true);
    expect(Number.isFinite(realCcw[1])).toBe(true);
  });

  it('applies half-strength bracing on the inactive hand and never mutates GRIP_BY_ID anchors', () => {
    const before = JSON.stringify(GRIP_BY_ID.home.frontAnchors);
    const activeHandRing = computeSupportingFingerOffset({
      finger: 'ring',
      activeFinger: 'index',
      activeHand: 'right',
      side: 'right',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
    });
    const inactiveHandRing = computeSupportingFingerOffset({
      finger: 'ring',
      activeFinger: 'index',
      activeHand: 'right',
      side: 'left',
      gripId: 'home',
      easing: 'flick',
      progress: 0.5,
      stage: 'active',
    });

    const activeMag = Math.hypot(activeHandRing[0], activeHandRing[1]);
    const inactiveMag = Math.hypot(inactiveHandRing[0], inactiveHandRing[1]);
    expect(inactiveMag).toBeCloseTo(activeMag * 0.5, 5);
    expect(JSON.stringify(GRIP_BY_ID.home.frontAnchors)).toBe(before);
  });
});

describe('Phase 5: Two-Segment Finger Geometry', () => {
  it('connects proximal and distal segments at the exact middleJoint and keeps tip attached', () => {
    const tip: [number, number] = [242, 92];
    const seg = computeTwoSegmentFingerGeometry({
      side: 'right',
      finger: 'index',
      knuckle: [316, 162],
      tip,
      mode: 'flick',
      progress: 0.5,
      stage: 'active',
    });

    const proxEnd = parsePathEnd(seg.proximalPathD);
    const distStart = parsePathStart(seg.distalPathD);
    const distEnd = parsePathEnd(seg.distalPathD);

    expect(proxEnd?.[0]).toBeCloseTo(seg.middleJoint[0], 2);
    expect(proxEnd?.[1]).toBeCloseTo(seg.middleJoint[1], 2);
    expect(distStart?.[0]).toBeCloseTo(seg.middleJoint[0], 2);
    expect(distStart?.[1]).toBeCloseTo(seg.middleJoint[1], 2);
    expect(distEnd?.[0]).toBeCloseTo(tip[0], 2);
    expect(distEnd?.[1]).toBeCloseTo(tip[1], 2);
  });

  it('curls flicks 15-25 deg during snap, extends pushes, keeps wrist neutral, and handles degenerate length', () => {
    const kn: [number, number] = [316, 162];
    const tip: [number, number] = [248, 86];

    const flickRest = computeTwoSegmentFingerGeometry({
      side: 'right',
      finger: 'index',
      knuckle: kn,
      tip,
      mode: 'flick',
      progress: 0,
      stage: 'active',
    });
    const flickSnap = computeTwoSegmentFingerGeometry({
      side: 'right',
      finger: 'index',
      knuckle: kn,
      tip,
      mode: 'flick',
      progress: 0.5,
      stage: 'active',
    });
    const curlDelta = flickSnap.curlAngleDeg - flickRest.curlAngleDeg;
    expect(curlDelta).toBeGreaterThanOrEqual(15);
    expect(curlDelta).toBeLessThanOrEqual(25);

    const pushPeak = computeTwoSegmentFingerGeometry({
      side: 'right',
      finger: 'index',
      knuckle: kn,
      tip,
      mode: 'push',
      progress: 0.5,
      stage: 'active',
    });
    expect(pushPeak.curlAngleDeg).toBeLessThan(flickRest.curlAngleDeg);

    const wristPeak = computeTwoSegmentFingerGeometry({
      side: 'right',
      finger: 'index',
      knuckle: kn,
      tip,
      mode: 'wrist',
      progress: 0.5,
      stage: 'active',
    });
    expect(Math.abs(wristPeak.curlAngleDeg - flickRest.curlAngleDeg)).toBeLessThanOrEqual(3);

    const degen = computeTwoSegmentFingerGeometry({
      side: 'right',
      finger: 'index',
      knuckle: [200, 100],
      tip: [200, 100],
      mode: 'flick',
      progress: 0.5,
      stage: 'active',
    });
    expect(degen.proximalPathD).not.toContain('NaN');
    expect(degen.distalPathD).not.toContain('NaN');

    // Mode classifier maps push vs flick correctly
    expect(resolveFingerJointMode({id: 'u-l-index-push', name: 'Left Index Push'}, 'flick')).toBe('push');
    expect(resolveFingerJointMode({id: 'u-r-index-flick', name: 'Right Index Flick'}, 'flick')).toBe('flick');
    expect(resolveFingerJointMode({id: 'r-wrist', name: 'Right Wrist'}, 'wrist')).toBe('wrist');
    expect(resolveFingerJointMode({id: 'u2-r-index-middle', name: 'Double Flick'}, 'double')).toBe('double');
    expect(resolveFingerJointMode({id: 'regrip', name: 'Regrip'}, 'regrip')).toBe('regrip');
  });
});

describe('Phase 5: Contact Pressure Squash & Post-Completion Recoil', () => {
  it('triggers squash once at 0.08, holds 0.85 for 50 ms, restores over 70 ms, and freezes while paused', () => {
    let s = createContactPressureState();
    // Before threshold: unchanged
    s = stepContactPressure(s, {progress: CONTACT_THRESHOLD - 0.01, dtMs: 16, stage: 'active', playing: true});
    expect(s.triggered).toBe(false);
    expect(s.scale).toBe(1);

    // Crossing threshold triggers once
    s = stepContactPressure(s, {progress: CONTACT_THRESHOLD, dtMs: 16, stage: 'active', playing: true});
    expect(s.triggered).toBe(true);
    expect(s.phase).toBe('hold');
    expect(s.scale).toBeCloseTo(CONTACT_SQUASH_SCALE, 5);

    // Pause freezes elapsed time and scale
    const paused = stepContactPressure(s, {progress: 0.4, dtMs: 40, stage: 'active', playing: false});
    expect(paused).toEqual(s);

    // Resume holds through 49 ms
    s = stepContactPressure(paused, {progress: 0.4, dtMs: CONTACT_HOLD_MS - 10, stage: 'active', playing: true});
    expect(s.phase).toBe('hold');
    expect(s.scale).toBeCloseTo(CONTACT_SQUASH_SCALE, 5);

    // Cross into restore phase (~halfway through 70 ms restore)
    s = stepContactPressure(s, {progress: 0.6, dtMs: 10 + CONTACT_RESTORE_MS / 2, stage: 'active', playing: true});
    expect(s.phase).toBe('restore');
    expect(s.scale).toBeGreaterThan(CONTACT_SQUASH_SCALE);
    expect(s.scale).toBeLessThan(1);

    // Complete restore back to 1.0 and never re-trigger while past threshold
    s = stepContactPressure(s, {progress: 0.9, dtMs: CONTACT_RESTORE_MS, stage: 'active', playing: true});
    expect(s.phase).toBe('done');
    expect(s.scale).toBe(1);

    const noRetrigger = stepContactPressure(s, {progress: 0.95, dtMs: 16, stage: 'active', playing: true});
    expect(noRetrigger.phase).toBe('done');
    expect(noRetrigger.scale).toBe(1);

    // Reset allows triggering cleanly on replay
    expect(resetContactPressureState()).toMatchObject({triggered: false, phase: 'idle', scale: 1});
  });

  it('triggers recoil only on completion, defaults to 6 px, respects recoilPx, suppresses wrist/regrip, and scales settle duration by speed', () => {
    const motion: MotionVector = {
      start: [260, 80],
      control: [200, 72],
      end: [140, 80],
      contact: [240, 80],
    };

    // Never triggers before stage === 'complete'
    const during = triggerRecoil(createRecoilState(), {
      motion,
      easing: 'flick',
      stage: 'active',
      speed: 1,
    });
    expect(during.active).toBe(false);

    // Suppressed for wrist and regrip
    expect(triggerRecoil(createRecoilState(), {motion, easing: 'wrist', stage: 'complete'}).active).toBe(false);
    expect(triggerRecoil(createRecoilState(), {motion, easing: 'regrip', stage: 'complete'}).active).toBe(false);

    // Default 6 px amplitude along travel direction (-x)
    const fired = triggerRecoil(createRecoilState(), {
      motion,
      easing: 'flick',
      stage: 'complete',
      speed: 1,
    });
    expect(fired.active).toBe(true);
    expect(fired.durationMs).toBeCloseTo(RECOIL_SETTLE_MS, 5);
    expect(fired.offsetX).toBeCloseTo(-DEFAULT_RECOIL_PX, 5);
    expect(fired.offsetY).toBeCloseTo(0, 5);

    // No duplicate trigger
    const duplicate = triggerRecoil(fired, {motion, easing: 'flick', stage: 'complete', speed: 1});
    expect(duplicate).toBe(fired);

    // Custom recoilPx and speed scaling (0.5x doubles duration)
    const slow = triggerRecoil(createRecoilState(), {
      motion,
      easing: 'flick',
      recoilPx: 4.5,
      stage: 'complete',
      speed: 0.5,
    });
    expect(slow.amplitudePx).toBe(4.5);
    expect(slow.durationMs).toBeCloseTo(RECOIL_SETTLE_MS * 2, 5);

    // Spring settles back to exact [0, 0]
    let cur = fired;
    cur = stepRecoil(cur, 40);
    expect(cur.active).toBe(true);
    cur = stepRecoil(cur, 100);
    expect(cur.active).toBe(false);
    expect(cur.offsetX).toBe(0);
    expect(cur.offsetY).toBe(0);
    expect(resetRecoilState().active).toBe(false);
  });
});

describe('Phase 5: Motion Streaks & Overlay Compatibility', () => {
  it('shows subtle trailing motion streak (<= 0.40 opacity) along real projected trajectory during fast flicks only', () => {
    const buffer = createMotionTrailBuffer(MOTION_TRAIL_MAX_SAMPLES);
    // Simulate fast flick trajectory curving upward along arc
    buffer.push({x: 260, y: 86, ts: 0, progress: 0.2, stage: 'active'});
    buffer.push({x: 235, y: 78, ts: 20, progress: 0.45, stage: 'active'});
    buffer.push({x: 205, y: 74, ts: 40, progress: 0.7, stage: 'active'});

    expect(buffer.getSamples().length).toBeLessThanOrEqual(MOTION_TRAIL_MAX_SAMPLES);

    const streak = computeMotionStreakSample(buffer, {
      nowTs: 40,
      stage: 'active',
      easing: 'flick',
      progress: 0.7,
      trailMs: MOTION_STREAK_TRAIL_MS,
    });
    expect(streak).not.toBeNull();
    expect(streak!.opacity).toBeGreaterThan(0);
    expect(streak!.opacity).toBeLessThanOrEqual(MOTION_STREAK_MAX_OPACITY);
    // Trailing position sits behind live fingertip along real curve (x > 205, y > 74)
    expect(streak!.x).toBeGreaterThan(205);
    expect(streak!.y).toBeGreaterThan(74);

    // Strictly hidden during preload, slow movement, release, wrist, regrip, and reduced motion
    expect(shouldShowMotionStreak({stage: 'preload', easing: 'flick', velocityPxPerMs: 1.0, progress: 0.5})).toBe(false);
    expect(shouldShowMotionStreak({stage: 'complete', easing: 'flick', velocityPxPerMs: 1.0, progress: 1.0})).toBe(false);
    expect(shouldShowMotionStreak({stage: 'active', easing: 'wrist', velocityPxPerMs: 1.0, progress: 0.5})).toBe(false);
    expect(shouldShowMotionStreak({stage: 'active', easing: 'regrip', velocityPxPerMs: 1.0, progress: 0.5})).toBe(false);
    expect(
      shouldShowMotionStreak({
        stage: 'active',
        easing: 'flick',
        velocityPxPerMs: MOTION_STREAK_MIN_VELOCITY * 0.5,
        progress: 0.5,
      }),
    ).toBe(false);
    expect(
      shouldShowMotionStreak({
        stage: 'active',
        easing: 'flick',
        velocityPxPerMs: 1.0,
        progress: 0.5,
        reducedMotion: true,
      }),
    ).toBe(false);

    buffer.clear();
    expect(buffer.getSamples().length).toBe(0);
  });
});
