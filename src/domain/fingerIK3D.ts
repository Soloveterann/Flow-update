import * as THREE from 'three';
import {
  HAND_RIG_DIMENSIONS,
  type FingerJointAngles,
  type SingleHandPose3D,
  type ThumbJointAngles,
} from '../components/three/handRig3D';
import type {AnatomyFingerId} from './handAnatomy';

/**
 * Pure deterministic analytical 3-link finger IK solver coupled directly to
 * HAND_RIG_DIMENSIONS so fingertips physically track moving Rubik's cube stickers
 * with anatomical joint limits and zero external dependencies.
 */

export interface FingerIKResult {
  angles: FingerJointAngles;
  /** Achieved tip position in cube world coordinates (for verification/tests) */
  achievedWorldPos: [number, number, number];
  /** Distance between achieved fingertip pad and requested world target */
  error: number;
}

const _wristQuat = new THREE.Quaternion();
const _wristEuler = new THREE.Euler();
const _wristQuatInv = new THREE.Quaternion();
const _localTarget = new THREE.Vector3();
const _rotAxis = new THREE.Vector3();
const _rotQuat = new THREE.Quaternion();
const _worldTmp = new THREE.Vector3();

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/**
 * Rotates a cube-local contact point around an active slice axis by `angleRad`
 * (pure math, matching Three.js turnPivot rotation around x/y/z exactly).
 */
export function rotatePointAroundAxis(
  point: [number, number, number],
  axis: 'x' | 'y' | 'z',
  angleRad: number,
): [number, number, number] {
  if (!angleRad) return [point[0], point[1], point[2]];
  _rotAxis.set(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
  _rotQuat.setFromAxisAngle(_rotAxis, angleRad);
  _worldTmp.set(point[0], point[1], point[2]).applyQuaternion(_rotQuat);
  return [_worldTmp.x, _worldTmp.y, _worldTmp.z];
}

/**
 * Computes the exact world-space position of any finger's fleshy fingertip pad
 * (`tipAnchor`) given a `SingleHandPose3D`, matching `handRig3D.ts` transforms identically.
 */
export function computeFingerTipWorldPos(
  pose: SingleHandPose3D,
  fingerId: AnatomyFingerId,
  side: 'left' | 'right',
): [number, number, number] {
  const sideSign: 1 | -1 = side === 'right' ? 1 : -1;
  const wrist = new THREE.Group();
  wrist.position.set(pose.wristPos[0], pose.wristPos[1], pose.wristPos[2]);
  wrist.rotation.set(pose.wristRot[0], pose.wristRot[1], pose.wristRot[2], 'XYZ');

  if (fingerId === 'thumb') {
    const th = HAND_RIG_DIMENSIONS.thumb;
    const mcp = new THREE.Group();
    mcp.position.set(sideSign * th.anchor[0], th.anchor[1], th.anchor[2]);
    mcp.rotation.set(pose.thumb.cmcPitch, pose.thumb.cmcYaw, sideSign * pose.thumb.cmcRoll, 'YXZ');
    const pip = new THREE.Group();
    pip.position.set(0, th.metaLen, 0);
    pip.rotation.set(0, 0, sideSign * pose.thumb.mcpCurl);
    const dip = new THREE.Group();
    dip.position.set(0, th.proxLen, 0);
    dip.rotation.set(0, 0, sideSign * pose.thumb.ipCurl);
    const tip = new THREE.Object3D();
    tip.position.set(sideSign * th.tipPadOffsetX, th.tipPadOffsetY, 0);
    wrist.add(mcp);
    mcp.add(pip);
    pip.add(dip);
    dip.add(tip);
    wrist.updateMatrixWorld(true);
    tip.getWorldPosition(_worldTmp);
    return [_worldTmp.x, _worldTmp.y, _worldTmp.z];
  }

  const spec = HAND_RIG_DIMENSIONS.fingers[fingerId];
  const fp = pose[fingerId];
  const mcp = new THREE.Group();
  mcp.position.set(spec.anchor[0], spec.anchor[1], spec.anchor[2]);
  mcp.rotation.set(fp.mcpSplay, 0, sideSign * fp.mcpCurl, 'XZY');
  const pip = new THREE.Group();
  pip.position.set(0, spec.proxLen, 0);
  pip.rotation.set(0, 0, sideSign * fp.pipCurl);
  const dip = new THREE.Group();
  dip.position.set(0, spec.midLen, 0);
  dip.rotation.set(0, 0, sideSign * fp.dipCurl);
  const tip = new THREE.Object3D();
  tip.position.set(sideSign * spec.tipPadOffsetX, spec.tipPadOffsetY, 0);
  wrist.add(mcp);
  mcp.add(pip);
  pip.add(dip);
  dip.add(tip);
  wrist.updateMatrixWorld(true);
  tip.getWorldPosition(_worldTmp);
  return [_worldTmp.x, _worldTmp.y, _worldTmp.z];
}

/**
 * Evaluates a 3-bone planar forward kinematics point for the given finger curl angles.
 * `u` = inward distance toward cube (`-sideSign * x`), `v` = height along palm axis.
 */
function evalPlanarTip(
  proxLen: number,
  midLen: number,
  distLen: number,
  padX: number,
  mcpCurl: number,
  pipCurl: number,
  dipCurl: number,
): [number, number] {
  const a1 = mcpCurl;
  const a2 = a1 + pipCurl;
  const a3 = a2 + dipCurl;
  // Positive curl rotates +Y toward +u (inward); padOffsetX is negative in right-hand local space -> +|padX| inward
  const padIn = -padX;
  const u =
    proxLen * Math.sin(a1) +
    midLen * Math.sin(a2) +
    distLen * Math.sin(a3) +
    padIn * Math.cos(a3);
  const v =
    proxLen * Math.cos(a1) +
    midLen * Math.cos(a2) +
    distLen * Math.cos(a3) -
    padIn * Math.sin(a3);
  return [u, v];
}

/**
 * Analytical closed-form 3-link finger IK targeting an exact world-space cube sticker point.
 * Works identically for right (`side = 'right'`) and left (`side = 'left'`) hands.
 */
export function solveFingerIKToWorldTarget(
  pose: SingleHandPose3D,
  fingerId: Exclude<AnatomyFingerId, 'thumb'>,
  targetWorld: [number, number, number],
  side: 'left' | 'right',
  opts?: {
    /** Desired total distal approach angle in radians (~1.65 curves nicely onto the top U face) */
    desiredTipAngleRad?: number;
    /** Optional max reach scale to avoid hyper-straight locking (default 0.992) */
    maxReachScale?: number;
  },
): FingerIKResult {
  const sideSign: 1 | -1 = side === 'right' ? 1 : -1;
  const spec = HAND_RIG_DIMENSIONS.fingers[fingerId];

  // Transform world target into hand wrist-local space
  _wristEuler.set(pose.wristRot[0], pose.wristRot[1], pose.wristRot[2], 'XYZ');
  _wristQuat.setFromEuler(_wristEuler);
  _wristQuatInv.copy(_wristQuat).invert();

  _localTarget
    .set(
      targetWorld[0] - pose.wristPos[0],
      targetWorld[1] - pose.wristPos[1],
      targetWorld[2] - pose.wristPos[2],
    )
    .applyQuaternion(_wristQuatInv);

  const px = _localTarget.x - spec.anchor[0];
  const py = _localTarget.y - spec.anchor[1];
  const pz = _localTarget.z - spec.anchor[2];

  // Splay around X aligns the curl plane with the target's Z offset cleanly (supports full behind-cube reach)
  const rawSplay = Math.atan2(pz, Math.abs(py) < 0.08 ? (py >= 0 ? 0.08 : -0.08) : py);
  const mcpSplay = clamp(rawSplay, -1.25, 1.05);

  // Project remaining vector into the finger's curl plane (u = inward toward cube, v = along finger axis)
  const uTarget = -sideSign * px;
  const vTarget = Math.hypot(py, pz) * (py >= -0.35 ? 1 : -1);

  // Analytical 2-bone solve for proximal + middle segments after placing distal segment
  const L1 = spec.proxLen;
  const L2 = spec.midLen;
  const L3 = spec.tipPadOffsetY;
  const padIn = -spec.tipPadOffsetX;

  // Choose natural distal curl orientation scaled smoothly by how far inward the target is
  const totalDist = Math.hypot(uTarget, vTarget);
  const inwardRatio = clamp(uTarget / Math.max(0.4, totalDist), -0.3, 1.0);
  const defaultTipAngle = clamp(0.85 + inwardRatio * 1.15, 0.55, 2.25);
  const tipAngle = opts?.desiredTipAngleRad ?? defaultTipAngle;

  // Candidate distal angles (tries preferred angle first, softly widens if target is close to max reach)
  const candidates = [tipAngle, tipAngle * 0.72, tipAngle * 1.18, 0.85, 1.45, 2.05];
  let bestAngles: FingerJointAngles = {...pose[fingerId], mcpSplay};
  let bestErr = Infinity;

  for (const a3 of candidates) {
    const uWrist = uTarget - (L3 * Math.sin(a3) + padIn * Math.cos(a3));
    const vWrist = vTarget - (L3 * Math.cos(a3) - padIn * Math.sin(a3));
    const maxR = (L1 + L2) * (opts?.maxReachScale ?? 0.992);
    const minR = Math.abs(L1 - L2) + 0.04;
    const dist = clamp(Math.hypot(uWrist, vWrist), minR, maxR);

    const cosElbow = clamp((dist * dist - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
    const pipCurl = clamp(Math.acos(cosElbow), 0.06, 1.62);

    const baseDir = Math.atan2(uWrist, vWrist);
    const beta = Math.atan2(L2 * Math.sin(pipCurl), L1 + L2 * Math.cos(pipCurl));
    const mcpCurl = clamp(baseDir - beta, -0.36, 1.38);
    const dipCurl = clamp(a3 - (mcpCurl + pipCurl), 0.04, 1.28);

    const [eu, ev] = evalPlanarTip(L1, L2, L3, spec.tipPadOffsetX, mcpCurl, pipCurl, dipCurl);
    const err = Math.hypot(eu - uTarget, ev - vTarget);
    if (err < bestErr) {
      bestErr = err;
      bestAngles = {mcpCurl, mcpSplay, pipCurl, dipCurl};
    }
    if (err < 0.025) break;
  }

  // Smooth 1-pass finite polish on mcpCurl if error exceeds ~4cm equivalent
  if (bestErr > 0.04) {
    const [u0, v0] = evalPlanarTip(
      L1,
      L2,
      L3,
      spec.tipPadOffsetX,
      bestAngles.mcpCurl,
      bestAngles.pipCurl,
      bestAngles.dipCurl,
    );
    const targetAng = Math.atan2(uTarget, vTarget);
    const curAng = Math.atan2(u0, v0);
    const delta = clamp(targetAng - curAng, -0.25, 0.25);
    const nudged: FingerJointAngles = {
      ...bestAngles,
      mcpCurl: clamp(bestAngles.mcpCurl + delta, -0.36, 1.38),
    };
    const [un, vn] = evalPlanarTip(L1, L2, L3, spec.tipPadOffsetX, nudged.mcpCurl, nudged.pipCurl, nudged.dipCurl);
    if (Math.hypot(un - uTarget, vn - vTarget) < bestErr) {
      bestAngles = nudged;
    }
  }

  const probePose: SingleHandPose3D = {...pose, [fingerId]: bestAngles};
  const achievedWorldPos = computeFingerTipWorldPos(probePose, fingerId, side);
  const worldErr = Math.hypot(
    achievedWorldPos[0] - targetWorld[0],
    achievedWorldPos[1] - targetWorld[1],
    achievedWorldPos[2] - targetWorld[2],
  );

  return {angles: bestAngles, achievedWorldPos, error: worldErr};
}

/**
 * Smooth thumb opposition IK targeting a cube front-face contact point without piercing.
 */
export function solveThumbIKToWorldTarget(
  pose: SingleHandPose3D,
  targetWorld: [number, number, number],
  side: 'left' | 'right',
): ThumbJointAngles {
  const sideSign: 1 | -1 = side === 'right' ? 1 : -1;
  const th = HAND_RIG_DIMENSIONS.thumb;

  _wristEuler.set(pose.wristRot[0], pose.wristRot[1], pose.wristRot[2], 'XYZ');
  _wristQuat.setFromEuler(_wristEuler);
  _wristQuatInv.copy(_wristQuat).invert();

  _localTarget
    .set(
      targetWorld[0] - pose.wristPos[0],
      targetWorld[1] - pose.wristPos[1],
      targetWorld[2] - pose.wristPos[2],
    )
    .applyQuaternion(_wristQuatInv);

  const px = _localTarget.x - sideSign * th.anchor[0];
  const py = _localTarget.y - th.anchor[1];
  const pz = _localTarget.z - th.anchor[2];

  const cmcPitch = clamp(Math.atan2(pz, Math.max(0.15, py)), 0.42, 1.32);
  const inX = -sideSign * px;
  const lenYZ = Math.max(0.25, Math.hypot(py, pz));
  const rawFold = Math.atan2(inX, lenYZ);
  const cmcRoll = clamp(rawFold * 0.42 - 0.14, -0.32, 0.24);
  const totalLen = th.metaLen + th.proxLen + th.tipPadOffsetY;
  const reachRatio = clamp(Math.hypot(px, py, pz) / totalLen, 0.65, 1.0);
  const curlBudget = (1 - reachRatio) * 1.1;

  return {
    cmcYaw: clamp(pose.thumb.cmcYaw, -0.35, 0.35),
    cmcPitch,
    cmcRoll,
    mcpCurl: clamp(0.08 + curlBudget * 0.55, 0.04, 0.55),
    ipCurl: clamp(0.06 + curlBudget * 0.45, 0.04, 0.48),
  };
}

export function blendFingerAngles(a: FingerJointAngles, b: FingerJointAngles, u: number): FingerJointAngles {
  const t = clamp(u, 0, 1);
  return {
    mcpCurl: a.mcpCurl + (b.mcpCurl - a.mcpCurl) * t,
    mcpSplay: a.mcpSplay + (b.mcpSplay - a.mcpSplay) * t,
    pipCurl: a.pipCurl + (b.pipCurl - a.pipCurl) * t,
    dipCurl: a.dipCurl + (b.dipCurl - a.dipCurl) * t,
  };
}

export function blendThumbAngles(a: ThumbJointAngles, b: ThumbJointAngles, u: number): ThumbJointAngles {
  const t = clamp(u, 0, 1);
  return {
    cmcYaw: a.cmcYaw + (b.cmcYaw - a.cmcYaw) * t,
    cmcPitch: a.cmcPitch + (b.cmcPitch - a.cmcPitch) * t,
    cmcRoll: a.cmcRoll + (b.cmcRoll - a.cmcRoll) * t,
    mcpCurl: a.mcpCurl + (b.mcpCurl - a.mcpCurl) * t,
    ipCurl: a.ipCurl + (b.ipCurl - a.ipCurl) * t,
  };
}
