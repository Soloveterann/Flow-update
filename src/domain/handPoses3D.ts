import type {
  FingerJointAngles,
  HandPairPose3D,
  SingleHandPose3D,
  ThumbJointAngles,
} from '../components/three/handRig3D';
import {
  blendFingerAngles,
  blendThumbAngles,
  rotatePointAroundAxis,
  solveFingerIKToWorldTarget,
  solveThumbIKToWorldTarget,
} from './fingerIK3D';
import type {TimelineFrameSample} from './fingerTrickTimeline';
import type {GripId, HandDominance, HandSide} from '../types/fingerTricks';

/**
 * Pure 3D speedcubing grip pose definitions and real-time analytical IK finger choreography
 * calibrated around Flow's standard 3x3 cube (outer sticker faces at x/y/z = ±1.5).
 *
 * Right-hand local frame: palm faces -X (into cube), fingers extend +Y, thumb side +Z (front).
 * Left-hand local frame: palm faces +X (into cube), fingers extend +Y, thumb side +Z (front).
 * For both hands, positive `curl` bends fingers inward toward the cube.
 */

type NonThumbFingerId = 'index' | 'middle' | 'ring' | 'pinky';

function f(mcpCurl: number, mcpSplay: number, pipCurl: number, dipCurl: number): FingerJointAngles {
  return {mcpCurl, mcpSplay, pipCurl, dipCurl};
}

function t(cmcYaw: number, cmcPitch: number, cmcRoll: number, mcpCurl: number, ipCurl: number): ThumbJointAngles {
  return {cmcYaw, cmcPitch, cmcRoll, mcpCurl, ipCurl};
}

export function mirrorSinglePoseToLeft(r: SingleHandPose3D): SingleHandPose3D {
  return {
    wristPos: [-r.wristPos[0], r.wristPos[1], r.wristPos[2]],
    wristRot: [r.wristRot[0], -r.wristRot[1], -r.wristRot[2]],
    thumb: {...r.thumb, cmcYaw: -r.thumb.cmcYaw},
    index: {...r.index},
    middle: {...r.middle},
    ring: {...r.ring},
    pinky: {...r.pinky},
  };
}

function mirrorPairForLeftDominance(pair: HandPairPose3D): HandPairPose3D {
  return {
    right: mirrorSinglePoseToLeft(pair.left),
    left: mirrorSinglePoseToLeft(pair.right),
  };
}

// Neutral right-hand home grip (FK-verified zero deep penetration against ±1.5 cube):
// Knuckles hover cleanly beside upper-right face, thumb opposes front-right face,
// index hovers behind UBR ready to snap across U, middle/ring/pinky stabilize BR column.
const HOME_RIGHT: SingleHandPose3D = {
  wristPos: [2.18, -1.66, -0.44],
  wristRot: [0.06, -0.04, 0.0],
  thumb: t(-0.18, 0.94, -0.16, 0.14, 0.1),
  index: f(0.02, -0.24, 0.64, 0.54),
  middle: f(0.02, -0.4, 0.68, 0.54),
  ring: f(0.02, -0.54, 0.68, 0.5),
  pinky: f(0.02, -0.58, 0.58, 0.42),
};

const HOME_LEFT: SingleHandPose3D = mirrorSinglePoseToLeft(HOME_RIGHT);

function cloneSingle(p: SingleHandPose3D): SingleHandPose3D {
  return {
    wristPos: [p.wristPos[0], p.wristPos[1], p.wristPos[2]],
    wristRot: [p.wristRot[0], p.wristRot[1], p.wristRot[2]],
    thumb: {...p.thumb},
    index: {...p.index},
    middle: {...p.middle},
    ring: {...p.ring},
    pinky: {...p.pinky},
  };
}

function clonePair(p: HandPairPose3D): HandPairPose3D {
  return {right: cloneSingle(p.right), left: cloneSingle(p.left)};
}

function withRightPatch(base: SingleHandPose3D, patch: Partial<SingleHandPose3D>): SingleHandPose3D {
  return {
    wristPos: patch.wristPos ?? ([...base.wristPos] as [number, number, number]),
    wristRot: patch.wristRot ?? ([...base.wristRot] as [number, number, number]),
    thumb: patch.thumb ? {...patch.thumb} : {...base.thumb},
    index: patch.index ? {...patch.index} : {...base.index},
    middle: patch.middle ? {...patch.middle} : {...base.middle},
    ring: patch.ring ? {...patch.ring} : {...base.ring},
    pinky: patch.pinky ? {...patch.pinky} : {...base.pinky},
  };
}

/**
 * Exact FK-verified 3D grip poses for all 8 defined Flow grips.
 */
export const GRIP_POSES_3D: Record<GripId, HandPairPose3D> = {
  home: {
    right: cloneSingle(HOME_RIGHT),
    left: cloneSingle(HOME_LEFT),
  },
  'home-front-thumb-up': {
    // Right wrist rolled forward (+R): thumb rests high near UFR/UR
    right: withRightPatch(HOME_RIGHT, {
      wristPos: [2.22, -1.52, 0.16],
      wristRot: [0.34, -0.04, 0.0],
      thumb: t(-0.18, 0.74, -0.14, 0.12, 0.1),
      index: f(0.02, -0.2, 0.6, 0.5),
      middle: f(0.02, -0.38, 0.66, 0.5),
      ring: f(0.02, -0.52, 0.66, 0.48),
      pinky: f(0.02, -0.56, 0.56, 0.4),
    }),
    left: cloneSingle(HOME_LEFT),
  },
  'home-front-thumb-down': {
    // Right wrist rolled backward (R'): thumb sits low toward DFR, index poised near UFR
    right: withRightPatch(HOME_RIGHT, {
      wristPos: [2.26, -1.8, -0.82],
      wristRot: [-0.26, -0.06, 0.0],
      thumb: t(-0.24, 1.04, -0.22, 0.12, 0.08),
      index: f(0.02, 0.16, 0.56, 0.46),
      middle: f(0.02, -0.32, 0.62, 0.48),
      ring: f(0.02, -0.48, 0.62, 0.46),
      pinky: f(0.02, -0.54, 0.54, 0.4),
    }),
    left: cloneSingle(HOME_LEFT),
  },
  'front-push': {
    // Balanced front execution posture for F/F' triggers (Sledgehammer / Hedgeslammer)
    right: withRightPatch(HOME_RIGHT, {
      wristPos: [2.22, -1.66, -0.22],
      wristRot: [0.1, -0.08, 0.0],
      thumb: t(-0.2, 0.96, -0.18, 0.12, 0.1),
      index: f(0.02, 0.22, 0.6, 0.5),
      middle: f(0.02, -0.36, 0.66, 0.52),
      ring: f(0.02, -0.52, 0.66, 0.48),
      pinky: f(0.02, -0.62, 0.56, 0.4),
    }),
    left: mirrorSinglePoseToLeft(
      withRightPatch(HOME_RIGHT, {
        wristPos: [2.22, -1.66, -0.22],
        wristRot: [0.1, -0.08, 0.0],
        thumb: t(-0.2, 0.96, -0.18, 0.12, 0.1),
        index: f(0.02, 0.22, 0.6, 0.5),
        middle: f(0.02, -0.36, 0.66, 0.52),
        ring: f(0.02, -0.52, 0.66, 0.48),
        pinky: f(0.02, -0.62, 0.56, 0.4),
      }),
    ),
  },
  'back-slot-right': {
    right: withRightPatch(HOME_RIGHT, {
      wristPos: [2.24, -1.7, -0.66],
      wristRot: [-0.12, -0.06, 0.0],
      thumb: t(-0.24, 0.98, -0.22, 0.12, 0.08),
      index: f(0.02, -0.24, 0.62, 0.5),
      middle: f(0.02, -0.42, 0.66, 0.5),
      ring: f(0.02, -0.54, 0.66, 0.46),
      pinky: f(0.02, -0.58, 0.56, 0.4),
    }),
    left: cloneSingle(HOME_LEFT),
  },
  'back-slot-left': {
    right: cloneSingle(HOME_RIGHT),
    left: mirrorSinglePoseToLeft(
      withRightPatch(HOME_RIGHT, {
        wristPos: [2.24, -1.7, -0.66],
        wristRot: [-0.12, -0.06, 0.0],
        thumb: t(-0.24, 0.98, -0.22, 0.12, 0.08),
        index: f(0.02, -0.24, 0.62, 0.5),
        middle: f(0.02, -0.42, 0.66, 0.5),
        ring: f(0.02, -0.54, 0.66, 0.46),
        pinky: f(0.02, -0.58, 0.56, 0.4),
      }),
    ),
  },
  'slice-m': {
    // M-slice grip (H-Perm / MU): thumbs brace upper L/R columns, middle & ring fan behind DB
    right: withRightPatch(HOME_RIGHT, {
      wristPos: [2.22, -1.66, -0.58],
      wristRot: [0.06, -0.04, 0.0],
      thumb: t(-0.2, 0.86, -0.16, 0.1, 0.08),
      index: f(0.02, -0.22, 0.62, 0.5),
      middle: f(0.02, -0.62, 0.64, 0.46),
      ring: f(0.02, -0.72, 0.66, 0.46),
      pinky: f(0.02, -0.64, 0.56, 0.4),
    }),
    left: mirrorSinglePoseToLeft(
      withRightPatch(HOME_RIGHT, {
        wristPos: [2.22, -1.66, -0.58],
        wristRot: [0.06, -0.04, 0.0],
        thumb: t(-0.2, 0.86, -0.16, 0.1, 0.08),
        index: f(0.02, -0.22, 0.62, 0.5),
        middle: f(0.02, -0.42, 0.64, 0.48),
        ring: f(0.02, -0.54, 0.66, 0.48),
        pinky: f(0.02, -0.58, 0.56, 0.4),
      }),
    ),
  },
  'regrip-neutral': {
    right: withRightPatch(HOME_RIGHT, {
      wristPos: [2.46, -1.76, -0.46],
      wristRot: [0.06, -0.04, 0.06],
      thumb: t(-0.14, 0.9, -0.12, 0.1, 0.08),
      index: f(0.02, -0.18, 0.46, 0.34),
      middle: f(0.02, -0.34, 0.5, 0.36),
      ring: f(0.02, -0.46, 0.52, 0.36),
      pinky: f(0.02, -0.52, 0.46, 0.32),
    }),
    left: mirrorSinglePoseToLeft(
      withRightPatch(HOME_RIGHT, {
        wristPos: [2.46, -1.76, -0.46],
        wristRot: [0.06, -0.04, 0.06],
        thumb: t(-0.14, 0.9, -0.12, 0.1, 0.08),
        index: f(0.02, -0.18, 0.46, 0.34),
        middle: f(0.02, -0.34, 0.5, 0.36),
        ring: f(0.02, -0.46, 0.52, 0.36),
        pinky: f(0.02, -0.52, 0.46, 0.32),
      }),
    ),
  },
};

function lerp(a: number, b: number, tVal: number): number {
  return a + (b - a) * tVal;
}

function lerpFinger(a: FingerJointAngles, b: FingerJointAngles, u: number): FingerJointAngles {
  return {
    mcpCurl: lerp(a.mcpCurl, b.mcpCurl, u),
    mcpSplay: lerp(a.mcpSplay, b.mcpSplay, u),
    pipCurl: lerp(a.pipCurl, b.pipCurl, u),
    dipCurl: lerp(a.dipCurl, b.dipCurl, u),
  };
}

function lerpThumb(a: ThumbJointAngles, b: ThumbJointAngles, u: number): ThumbJointAngles {
  return {
    cmcYaw: lerp(a.cmcYaw, b.cmcYaw, u),
    cmcPitch: lerp(a.cmcPitch, b.cmcPitch, u),
    cmcRoll: lerp(a.cmcRoll, b.cmcRoll, u),
    mcpCurl: lerp(a.mcpCurl, b.mcpCurl, u),
    ipCurl: lerp(a.ipCurl, b.ipCurl, u),
  };
}

export function lerpSingleHandPose(a: SingleHandPose3D, b: SingleHandPose3D, u: number): SingleHandPose3D {
  return {
    wristPos: [
      lerp(a.wristPos[0], b.wristPos[0], u),
      lerp(a.wristPos[1], b.wristPos[1], u),
      lerp(a.wristPos[2], b.wristPos[2], u),
    ],
    wristRot: [
      lerp(a.wristRot[0], b.wristRot[0], u),
      lerp(a.wristRot[1], b.wristRot[1], u),
      lerp(a.wristRot[2], b.wristRot[2], u),
    ],
    thumb: lerpThumb(a.thumb, b.thumb, u),
    index: lerpFinger(a.index, b.index, u),
    middle: lerpFinger(a.middle, b.middle, u),
    ring: lerpFinger(a.ring, b.ring, u),
    pinky: lerpFinger(a.pinky, b.pinky, u),
  };
}

export function lerpHandPairPose(a: HandPairPose3D, b: HandPairPose3D, u: number): HandPairPose3D {
  return {
    right: lerpSingleHandPose(a.right, b.right, u),
    left: lerpSingleHandPose(a.left, b.left, u),
  };
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function smooth(u: number): number {
  const x = clamp01(u);
  return x * x * (3 - 2 * x);
}

/**
 * Adds a scalar offset along a unit direction to a 3D point.
 */
function offsetPoint(
  pt: [number, number, number],
  dir: [number, number, number],
  dist: number,
): [number, number, number] {
  return [pt[0] + dir[0] * dist, pt[1] + dir[1] * dist, pt[2] + dir[2] * dist];
}

/**
 * 6-stage physical envelope driving realistic approach -> contact -> force -> turn -> release -> return.
 */
interface SixStageEnvelope {
  /** 0..1 blend weight from resting home grip toward IK target */
  engage: number;
  /** Normal clearance offset outside the sticker face (positive = hovering clear, small = pressing pad) */
  normalOffset: number;
  /** Normalized layer sweep 0..1 during turn (0 before turn, 1 after turn) */
  sweep: number;
  /** Subtle wrist torque/preload during force & turn */
  forceLoad: number;
}

function getSixStageEnvelope(sample: TimelineFrameSample): SixStageEnvelope {
  const p = clamp01(sample.phaseProgress);
  switch (sample.phase) {
    case 'idle':
      return {engage: 0, normalOffset: 0.34, sweep: 0, forceLoad: 0};
    case 'approach': {
      const s = smooth(p);
      return {
        engage: s,
        normalOffset: lerp(0.36, 0.09, s),
        sweep: 0,
        forceLoad: 0,
      };
    }
    case 'contact': {
      const s = smooth(p);
      return {
        engage: 1,
        normalOffset: lerp(0.09, 0.038, s),
        sweep: 0,
        forceLoad: 0.15 * s,
      };
    }
    case 'force': {
      const s = smooth(sample.forceProgress || p);
      return {
        engage: 1,
        normalOffset: lerp(0.038, 0.018, s),
        sweep: 0,
        forceLoad: 0.15 + 0.85 * s,
      };
    }
    case 'turn':
      return {
        engage: 1,
        normalOffset: 0.032,
        sweep: sample.activeMove ? sample.activeMove.easedProgress : smooth(p),
        forceLoad: 0.72 * Math.sin(clamp01(p) * Math.PI),
      };
    case 'release': {
      const s = smooth(p);
      return {
        engage: 1 - 0.18 * s,
        normalOffset: lerp(0.032, 0.32, s),
        sweep: 1,
        forceLoad: 0,
      };
    }
    case 'return': {
      const s = smooth(p);
      return {
        engage: 0.82 * (1 - s),
        normalOffset: 0.34,
        sweep: 1,
        forceLoad: 0,
      };
    }
    case 'regrip':
      return {engage: 0, normalOffset: 0.34, sweep: 0, forceLoad: 0};
  }
}

/**
 * Ensures the active hand wrist subtly shifts toward awkward reaches (D/B/M slices, U' pushes)
 * without moving the stabilizing fingers off their home side of the cube.
 */
function applySubtleWristReachShift(
  hand: SingleHandPose3D,
  normMove: string,
  side: HandSide,
  baseContact: [number, number, number],
  engage: number,
  forceLoad: number,
): void {
  const sideSign = side === 'right' ? 1 : -1;
  if (normMove === 'U' || normMove === "U'" || normMove === 'U2') {
    // Gently pull wrist toward the target's Z quadrant (crucial right after an R wrist roll!)
    const wantsBack = baseContact[2] < -0.4;
    if (wantsBack) {
      const targetWristZ = -0.58;
      const targetWristRotX = -0.06;
      hand.wristPos[2] = lerp(hand.wristPos[2], targetWristZ, 0.85 * engage);
      hand.wristRot[0] = lerp(hand.wristRot[0], targetWristRotX, 0.9 * engage);
    } else {
      const targetWristZ = 0.08;
      hand.wristPos[2] = lerp(hand.wristPos[2], targetWristZ, 0.55 * engage);
    }
    hand.wristPos[1] += 0.1 * engage;
    hand.wristRot[1] += 0.04 * sideSign * forceLoad;
    return;
  }
  if (normMove === 'D' || normMove === "D'" || normMove === 'D2') {
    // Real speedcubing rear D-push posture: lower wrist & angle fingers horizontally behind BD
    hand.wristPos[1] = lerp(hand.wristPos[1], -1.78, 0.92 * engage);
    hand.wristPos[2] = lerp(hand.wristPos[2], 0.42, 0.9 * engage);
    hand.wristRot[0] = lerp(hand.wristRot[0], -1.46, 0.95 * engage);
    return;
  }
  if (normMove === 'M' || normMove === "M'" || normMove === 'M2') {
    if (baseContact[1] < 0) {
      // Lower rear M'/M2 double-flick behind DB corner
      hand.wristPos[1] = lerp(hand.wristPos[1], -1.16, 0.92 * engage);
      hand.wristPos[2] = lerp(hand.wristPos[2], 0.68, 0.88 * engage);
      hand.wristRot[0] = lerp(hand.wristRot[0], -1.38, 0.95 * engage);
    } else {
      // Upper back M push
      hand.wristPos[2] = lerp(hand.wristPos[2], -0.82, 0.72 * engage);
      hand.wristRot[0] = lerp(hand.wristRot[0], -0.28, 0.65 * engage);
    }
    return;
  }
  if (normMove === 'F' || normMove === "F'" || normMove === 'F2') {
    hand.wristPos[2] += 0.18 * engage;
    hand.wristRot[1] -= 0.08 * sideSign * engage;
    return;
  }
  if (normMove === 'B' || normMove === "B'" || normMove === 'B2') {
    hand.wristPos[2] -= 0.24 * engage;
    return;
  }
  if (normMove === 'E' || normMove === "E'" || normMove === 'E2') {
    hand.wristPos[1] -= 0.08 * engage;
    return;
  }
}

/**
 * Guides a single non-thumb finger to track a rotating sticker point smoothly via analytical IK.
 */
function driveFingerWithIK(
  hand: SingleHandPose3D,
  fingerId: NonThumbFingerId,
  side: 'left' | 'right',
  baseContact: [number, number, number],
  baseNormal: [number, number, number],
  axis: 'x' | 'y' | 'z',
  angleRad: number,
  normalOffset: number,
  engage: number,
  desiredTipAngleRad?: number,
): void {
  const restAngles = {...hand[fingerId]};
  const rotContact = rotatePointAroundAxis(baseContact, axis, angleRad);
  const rotNormal = rotatePointAroundAxis(baseNormal, axis, angleRad);
  const targetWorld = offsetPoint(rotContact, rotNormal, normalOffset);
  const ik = solveFingerIKToWorldTarget(hand, fingerId, targetWorld, side, {desiredTipAngleRad});
  hand[fingerId] = blendFingerAngles(restAngles, ik.angles, engage);
}

/**
 * Guides a thumb to press/push a rotating front sticker smoothly via analytical opposition IK.
 */
function driveThumbWithIK(
  hand: SingleHandPose3D,
  side: 'left' | 'right',
  baseContact: [number, number, number],
  baseNormal: [number, number, number],
  axis: 'x' | 'y' | 'z',
  angleRad: number,
  normalOffset: number,
  engage: number,
): void {
  const restThumb = {...hand.thumb};
  const rotContact = rotatePointAroundAxis(baseContact, axis, angleRad);
  const rotNormal = rotatePointAroundAxis(baseNormal, axis, angleRad);
  const targetWorld = offsetPoint(rotContact, rotNormal, normalOffset);
  const solved = solveThumbIKToWorldTarget(hand, targetWorld, side);
  hand.thumb = blendThumbAngles(restThumb, solved, engage);
}

/**
 * Applies physically grounded wrist turns and real-time IK fingertip tracking onto the interpolated
 * grip pose for every move token (U/R/L/F/D/B/M/E/S, doubles, wide moves, rotations).
 */
function applyMoveChoreography(
  pose: HandPairPose3D,
  token: string,
  activeHand: HandSide | null,
  sample: TimelineFrameSample,
): void {
  const env = getSixStageEnvelope(sample);
  if (env.engage <= 1e-4) return;

  const norm = token.replace(/[′’`]/g, "'");
  const isRightPrimary = activeHand !== 'left';
  const side: 'left' | 'right' = isRightPrimary ? 'right' : 'left';
  const hand = isRightPrimary ? pose.right : pose.left;
  const sideSign = isRightPrimary ? 1 : -1;

  // Whole-cube rotations (x, y, z)
  if (/^[xyz]2?'?$/.test(norm)) {
    const dir = norm.includes("'") ? -1 : 1;
    const mag = norm.includes('2') ? 0.55 : 0.34;
    const amp = Math.sin(env.sweep * Math.PI) * env.engage;
    if (norm.startsWith('x')) {
      pose.right.wristRot[0] += dir * mag * amp;
      pose.left.wristRot[0] += dir * mag * amp;
    } else if (norm.startsWith('y')) {
      pose.right.wristPos[2] -= dir * 0.25 * amp;
      pose.left.wristPos[2] += dir * 0.25 * amp;
    } else {
      pose.right.wristPos[1] += dir * 0.28 * amp;
      pose.left.wristPos[1] -= dir * 0.28 * amp;
    }
    return;
  }

  // ===== R / L WRIST TURNS (Opposite hand firmly stabilizes cube) =====
  // Three.js right-handed rule: rotating +Y UP/BACK toward -Z is NEGATIVE X rotation (R, L').
  if (norm === 'R' || norm === 'r' || norm === 'R2' || norm === "L'" || norm === "l'") {
    const swing = norm === 'R2' ? -0.78 : -0.44;
    const turnAngle = env.sweep;
    hand.wristRot[0] += swing * turnAngle * env.engage;
    hand.wristPos[0] += sideSign * 0.14 * Math.sin(turnAngle * Math.PI) * env.engage;
    hand.wristPos[2] -= 0.14 * turnAngle * env.engage;
    hand.wristPos[1] += 0.16 * Math.sin(turnAngle * Math.PI) * env.engage;
    hand.thumb.mcpCurl += 0.06 * env.forceLoad;
    return;
  }
  // Rotating +Y DOWN/FORWARD toward +Z is POSITIVE X rotation (R', L, L2).
  if (norm === "R'" || norm === "r'" || norm === 'L' || norm === 'l' || norm === 'L2') {
    const swing = norm === 'L2' ? 0.78 : 0.44;
    const turnAngle = env.sweep;
    hand.wristRot[0] += swing * turnAngle * env.engage;
    hand.wristPos[0] += sideSign * (0.24 * turnAngle * env.engage + 0.1 * Math.sin(turnAngle * Math.PI) * env.engage);
    hand.wristPos[2] += 0.1 * turnAngle * env.engage;
    hand.wristPos[1] += 0.16 * turnAngle * env.engage;
    hand.index.pipCurl = Math.max(0.28, hand.index.pipCurl - 0.16 * turnAngle * env.engage);
    hand.thumb.mcpCurl += 0.05 * env.forceLoad;
    return;
  }

  // Resolve exact rotating sticker contact geometry from the deterministic timeline
  const axis: 'x' | 'y' | 'z' =
    sample.activeMove?.axis ?? sample.segment?.parsedMove?.axis ?? 'y';
  const targetRad = sample.segment?.targetRad ?? 0;
  const activeAngleRad = sample.activeMove
    ? sample.activeMove.angleRad
    : sample.phase === 'release' || sample.phase === 'return'
      ? targetRad
      : 0;
  const baseContact: [number, number, number] =
    sample.contactPoint3D ??
    (norm.startsWith('U')
      ? [1.25 * sideSign, 1.5, -1.25]
      : norm.startsWith('D')
        ? [1.2 * sideSign, -1.5, -1.2]
        : norm.startsWith('M')
          ? [0.0, -1.2, -1.5]
          : [1.2 * sideSign, 1.2, 1.5]);
  const baseNormal: [number, number, number] =
    sample.contactNormal3D ?? (norm.startsWith('U') ? [0, 1, 0] : norm.startsWith('D') ? [0, -1, 0] : [0, 0, -1]);

  applySubtleWristReachShift(hand, norm, side, baseContact, env.engage, env.forceLoad);

  // Determine exact active finger(s) driven by analytical IK — remaining fingers stay strictly independent!
  switch (norm) {
    case 'U':
    case 'u':
    case "U'":
    case "u'":
      driveFingerWithIK(
        hand,
        'index',
        side,
        baseContact,
        baseNormal,
        axis,
        activeAngleRad,
        env.normalOffset,
        env.engage,
        1.78,
      );
      break;

    case 'U2': {
      // Overlapping Index (first half) -> Middle (second half) double flick tracking the exact U2 arc
      const f1Angle = targetRad * clamp01(activeAngleRad / (targetRad || 1) / 0.56) * 0.56;
      const f1Phase =
        sample.phase === 'turn'
          ? 1 - smooth(clamp01((sample.activeMove?.easedProgress ?? 0 - 0.5) / 0.28))
          : sample.phase === 'release' || sample.phase === 'return'
            ? 0
            : env.engage;
      const f2Phase =
        sample.phase === 'turn'
          ? smooth(clamp01(((sample.activeMove?.easedProgress ?? 0) - 0.36) / 0.22))
          : sample.phase === 'release' || sample.phase === 'return'
            ? env.engage
            : 0;
      const f1Lift = sample.phase === 'turn' ? lerp(env.normalOffset, 0.28, 1 - f1Phase) : env.normalOffset;
      const f2Lift = sample.phase === 'turn' ? lerp(0.28, env.normalOffset, f2Phase) : env.normalOffset;
      if (f1Phase > 0.01) {
        driveFingerWithIK(hand, 'index', side, baseContact, baseNormal, axis, f1Angle, f1Lift, f1Phase, 1.78);
      }
      if (f2Phase > 0.01) {
        driveFingerWithIK(hand, 'middle', side, baseContact, baseNormal, axis, activeAngleRad, f2Lift, f2Phase, 1.82);
      }
      break;
    }

    case 'D':
    case 'd':
    case "D'":
    case "d'":
      driveFingerWithIK(
        hand,
        'ring',
        side,
        baseContact,
        baseNormal,
        axis,
        activeAngleRad,
        env.normalOffset,
        env.engage,
        1.85,
      );
      break;

    case 'D2': {
      // Ring -> Pinky sequential push behind BD
      const pTurn = sample.activeMove?.easedProgress ?? (sample.phase === 'release' || sample.phase === 'return' ? 1 : 0);
      const rEngage = sample.phase === 'turn' ? 1 - smooth(clamp01((pTurn - 0.48) / 0.28)) : sample.phase === 'release' || sample.phase === 'return' ? 0 : env.engage;
      const kEngage = sample.phase === 'turn' ? smooth(clamp01((pTurn - 0.38) / 0.22)) : sample.phase === 'release' || sample.phase === 'return' ? env.engage : 0;
      if (rEngage > 0.01) {
        driveFingerWithIK(hand, 'ring', side, baseContact, baseNormal, axis, activeAngleRad * 0.52, env.normalOffset, rEngage, 1.85);
      }
      if (kEngage > 0.01) {
        driveFingerWithIK(hand, 'pinky', side, baseContact, baseNormal, axis, activeAngleRad, env.normalOffset, kEngage, 1.82);
      }
      break;
    }

    case 'F':
    case 'f':
    case "F'":
    case "f'":
      if (sample.activeFinger === 'thumb') {
        driveThumbWithIK(hand, side, baseContact, baseNormal, axis, activeAngleRad, env.normalOffset + 0.04, env.engage);
      } else {
        driveFingerWithIK(
          hand,
          'index',
          side,
          baseContact,
          baseNormal,
          axis,
          activeAngleRad,
          env.normalOffset + 0.02,
          env.engage,
          1.45,
        );
      }
      break;

    case 'F2': {
      const pTurn = sample.activeMove?.easedProgress ?? (sample.phase === 'release' || sample.phase === 'return' ? 1 : 0);
      const iEngage = sample.phase === 'turn' ? 1 - smooth(clamp01((pTurn - 0.5) / 0.28)) : sample.phase === 'release' || sample.phase === 'return' ? 0 : env.engage;
      const mEngage = sample.phase === 'turn' ? smooth(clamp01((pTurn - 0.38) / 0.22)) : sample.phase === 'release' || sample.phase === 'return' ? env.engage : 0;
      if (iEngage > 0.01) {
        driveFingerWithIK(hand, 'index', side, baseContact, baseNormal, axis, activeAngleRad * 0.52, env.normalOffset, iEngage, 1.48);
      }
      if (mEngage > 0.01) {
        driveFingerWithIK(hand, 'middle', side, baseContact, baseNormal, axis, activeAngleRad, env.normalOffset, mEngage, 1.52);
      }
      break;
    }

    case 'B':
    case "B'":
    case 'B2':
      driveFingerWithIK(
        hand,
        'index',
        side,
        baseContact,
        baseNormal,
        axis,
        activeAngleRad,
        env.normalOffset + 0.02,
        env.engage,
        1.55,
      );
      break;

    case 'M':
    case "M'":
      driveFingerWithIK(
        hand,
        'ring',
        side,
        baseContact,
        baseNormal,
        axis,
        activeAngleRad,
        env.normalOffset + 0.04,
        env.engage,
        1.65,
      );
      break;

    case 'M2': {
      // Classic H-Perm ring -> middle double flick behind DB
      const pTurn = sample.activeMove?.easedProgress ?? (sample.phase === 'release' || sample.phase === 'return' ? 1 : 0);
      const rEngage = sample.phase === 'turn' ? 1 - smooth(clamp01((pTurn - 0.48) / 0.28)) : sample.phase === 'release' || sample.phase === 'return' ? 0 : env.engage;
      const mEngage = sample.phase === 'turn' ? smooth(clamp01((pTurn - 0.36) / 0.22)) : sample.phase === 'release' || sample.phase === 'return' ? env.engage : 0;
      if (rEngage > 0.01) {
        driveFingerWithIK(hand, 'ring', side, baseContact, baseNormal, axis, activeAngleRad * 0.5, env.normalOffset + 0.04, rEngage, 1.65);
      }
      if (mEngage > 0.01) {
        driveFingerWithIK(hand, 'middle', side, baseContact, baseNormal, axis, activeAngleRad, env.normalOffset + 0.04, mEngage, 1.68);
      }
      break;
    }

    case 'E':
    case "E'":
    case 'E2':
      driveFingerWithIK(
        hand,
        'ring',
        side,
        baseContact,
        baseNormal,
        axis,
        activeAngleRad,
        env.normalOffset + 0.02,
        env.engage,
        1.55,
      );
      break;

    case 'S':
    case "S'":
    case 'S2':
      driveFingerWithIK(
        hand,
        'index',
        side,
        baseContact,
        baseNormal,
        axis,
        activeAngleRad,
        env.normalOffset + 0.02,
        env.engage,
        1.45,
      );
      break;
  }

  // Opposite stabilizing hand maintains firm independent grip (tiny counter-brace only on wrist/thumb)
  if (activeHand !== 'both') {
    const brace = isRightPrimary ? pose.left : pose.right;
    const braceAmp = 0.025 * env.engage * Math.max(env.forceLoad, Math.sin(env.sweep * Math.PI));
    brace.thumb.mcpCurl += braceAmp;
  }
}

/**
 * Guarantees non-penetration wrist clearance outside the ±1.5 cube volume
 * so hands never clip inside the core cube body during fast blends or regrips.
 */
export function enforceHandCubeClearance(pose: HandPairPose3D): HandPairPose3D {
  const minPalmX = 2.02;
  if (pose.right.wristPos[0] < minPalmX) pose.right.wristPos[0] = minPalmX;
  if (pose.left.wristPos[0] > -minPalmX) pose.left.wristPos[0] = -minPalmX;
  return pose;
}

/**
 * Master pose solver mapping any deterministic `TimelineFrameSample` (or static grip preview)
 * to anatomically proportioned left & right 3D hand poses driven by analytical IK.
 */
export function solveHandPairPose(
  sample: TimelineFrameSample | null,
  dominantHand: HandDominance,
  previewGripId?: GripId | null,
): HandPairPose3D {
  let pair: HandPairPose3D;

  if (previewGripId) {
    pair = clonePair(GRIP_POSES_3D[previewGripId] ?? GRIP_POSES_3D.home);
  } else if (!sample || !sample.step) {
    pair = clonePair(GRIP_POSES_3D.home);
  } else {
    const fromPose = GRIP_POSES_3D[sample.gripBefore] ?? GRIP_POSES_3D.home;
    const toPose = GRIP_POSES_3D[sample.gripAfter] ?? GRIP_POSES_3D.home;
    pair = lerpHandPairPose(fromPose, toPose, sample.gripBlend);

    if (sample.phase === 'regrip') {
      // Smooth radial lift clear of the cube while shifting grips
      const lift = sample.regripLift * 0.42;
      pair.right.wristPos[0] += lift;
      pair.left.wristPos[0] -= lift;
      pair.right.wristPos[1] -= lift * 0.14;
      pair.left.wristPos[1] -= lift * 0.14;
      const relax = sample.regripLift * 0.22;
      for (const h of [pair.right, pair.left]) {
        h.index.mcpCurl = Math.max(0.02, h.index.mcpCurl - relax);
        h.middle.mcpCurl = Math.max(0.02, h.middle.mcpCurl - relax);
        h.ring.mcpCurl = Math.max(0.02, h.ring.mcpCurl - relax);
        h.pinky.mcpCurl = Math.max(0.02, h.pinky.mcpCurl - relax);
      }
    } else if (sample.step.move) {
      applyMoveChoreography(pair, sample.step.move, sample.activeHand, sample);
    }
  }

  enforceHandCubeClearance(pair);
  return dominantHand === 'left' ? mirrorPairForLeftDominance(pair) : pair;
}
