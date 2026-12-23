import {GRIP_BY_ID} from '../data/fingerTricks';
import {parseMove} from './cube';
import {isRegripStep} from './fingerTricks';
import {CUBE_FACE_OFFSET, resolveContactPoint3D} from './motionProjection';
import type {
  FingerId,
  GripId,
  HandDominance,
  ResolvedExecutionStep,
} from '../types/fingerTricks';
import type {HandFingerKey} from '../components/three/handGeometry';

export interface FingerPoseTarget {
  /** Fallback curl 0 (straight) .. 1 (bent toward palm) used as IK seed */
  curl: number;
  /** Splay angle in radians */
  splay: number;
  /** Secondary joint curl offset relative to primary curl */
  tipBend?: number;
}

export type HandFingersPose = Record<HandFingerKey, FingerPoseTarget>;
export type HandFingerTargets3D = Record<HandFingerKey, [number, number, number]>;

export interface LayerLockRotation {
  axis: 'x' | 'y' | 'z';
  rad: number;
}

export interface SingleHandTarget {
  wristPos: [number, number, number];
  /**
   * Euler XYZ angles in radians calibrated to the exact reference diagonal open-cup grip:
   *  - Right palm normal (local -Z) points inward toward the cube (-X) and slightly forward/down
   *  - Fingers (+Y local) arch up & back over the side edge toward back stickers (-Z)
   *  - Broad thumb (-X local) sweeps inward-front across the lower-front stickers (+Z)
   */
  wristRot: [number, number, number];
  /** Exact 3D world-space sticker targets each fingertip pad aims to touch via CCD IK */
  fingerTargets: HandFingerTargets3D;
  /** Curl/splay seed hint for IK and tendon coupling */
  fingers: HandFingersPose;
  /** Optional cube-pivot lock applied during wrist turns so hand rotates glued to the layer */
  layerLock: LayerLockRotation | null;
  /** Highlighted primary finger index (0=none, 1=thumb, 2=index, 3=middle, 4=ring, 5=pinky) */
  activeFingerIndex: number;
  /** Highlight strength 0..1 for the primary finger */
  activeIntensity: number;
  /** Optional secondary finger index for sequential double flicks (e.g. U2 index -> middle) */
  secondaryFingerIndex: number;
  /** Highlight strength 0..1 for the secondary finger */
  secondaryIntensity: number;
}

export interface DualHandTargets {
  right: SingleHandTarget;
  left: SingleHandTarget;
}

export interface HandRigFrameInput {
  step: ResolvedExecutionStep | null;
  previewGripId: GripId | null;
  turnProgress: number | null;
  motionStage: 'preload' | 'active' | 'complete' | 'idle';
  regripProgress: number;
  dominantHand: HandDominance;
  handsVisible: boolean;
  enhancedRealism: boolean;
  accentColor: string;
  isDark: boolean;
  reverse?: boolean;
}

export interface CanonicalGripSpec {
  wristPos: [number, number, number];
  wristRot: [number, number, number];
  /** Exact cube-surface sticker pad contact coordinates for the right hand */
  fingerTargets: HandFingerTargets3D;
  fingers: HandFingersPose;
}

const FINGER_TO_SHADER_INDEX: Record<HandFingerKey, number> = {
  thumb: 1,
  index: 2,
  middle: 3,
  ring: 4,
  pinky: 5,
};

const FINGER_TIP_KEYS: readonly HandFingerKey[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

/**
 * Exact palmar half-thickness offsets (1 unit = 1 sticker) so broad flattened
 * thumbs (~0.90w, ~0.46 thick) and fingers (~0.70w, ~0.42 thick) sit snugly flush
 * on the cube stickers without floating or clipping.
 */
const DEFAULT_PAD_CLEARANCE: Record<HandFingerKey, number> = {
  thumb: 0.23,
  index: 0.21,
  middle: 0.21,
  ring: 0.20,
  pinky: 0.17,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function smoothstep01(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function cloneFingers(src: HandFingersPose): HandFingersPose {
  return {
    thumb: {...src.thumb},
    index: {...src.index},
    middle: {...src.middle},
    ring: {...src.ring},
    pinky: {...src.pinky},
  };
}

function cloneFingerTargets(src: HandFingerTargets3D): HandFingerTargets3D {
  return {
    thumb: [...src.thumb],
    index: [...src.index],
    middle: [...src.middle],
    ring: [...src.ring],
    pinky: [...src.pinky],
  };
}

export function rotatePointAroundAxis(
  pt: [number, number, number],
  axis: 'x' | 'y' | 'z',
  rad: number,
): [number, number, number] {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const [x, y, z] = pt;
  if (axis === 'x') return [x, c * y - s * z, s * y + c * z];
  if (axis === 'y') return [c * x + s * z, y, -s * x + c * z];
  return [c * x - s * y, s * x + c * y, z];
}

/**
 * Open C-arch speedcuber posture calibrated directly to IMG_7333:
 *  - Right palm sits lower-outward (+3.85, -1.78, +1.62) opening clean side viewing pockets
 *  - Gentle diagonal roll (-0.74, +0.46, +0.34) aims dorsal thumbnails squarely toward camera
 *  - Broad flat right thumb sweeps diagonally UP-INWARD across lower-front stickers (~0.34w gap)
 *  - Index arches high & wide over the top-right edge with clear negative space inside the C-curve
 *  - Middle/ring/pinky wrap snugly behind the right-side edge, visibly peeking through the side gap
 */
const OPEN_CUP_BASE_POS: [number, number, number] = [3.84, -1.74, 1.56];
const OPEN_CUP_BASE_ROT: [number, number, number] = [-0.74, 0.50, 0.34];

const HOME_RIGHT_TARGETS: HandFingerTargets3D = {
  thumb: [0.64, -0.34, 1.73],   // broad front sticker pad, angled upward-inward (~0.34w gap)
  index: [1.56, 2.02, -0.18],   // tall graceful open C-arch over top-right corner
  middle: [1.82, 0.68, -0.82],  // peeking cleanly behind right side gap
  ring: [1.80, -0.26, -1.04],   // lower-back cradle behind right side edge
  pinky: [1.84, -0.96, -0.96],  // lower right anchor
};

function buildPitchedHomeGrip(pitchRadX: number, fingerOverrides?: Partial<HandFingerTargets3D>): CanonicalGripSpec {
  const rotatedPos = rotatePointAroundAxis(OPEN_CUP_BASE_POS, 'x', pitchRadX * 0.36);
  const rotTargets: HandFingerTargets3D = {
    thumb: rotatePointAroundAxis(HOME_RIGHT_TARGETS.thumb, 'x', pitchRadX * 0.62),
    index: rotatePointAroundAxis(HOME_RIGHT_TARGETS.index, 'x', pitchRadX * 0.34),
    middle: rotatePointAroundAxis(HOME_RIGHT_TARGETS.middle, 'x', pitchRadX * 0.34),
    ring: rotatePointAroundAxis(HOME_RIGHT_TARGETS.ring, 'x', pitchRadX * 0.34),
    pinky: rotatePointAroundAxis(HOME_RIGHT_TARGETS.pinky, 'x', pitchRadX * 0.34),
  };
  if (fingerOverrides) {
    for (const k of FINGER_TIP_KEYS) {
      if (fingerOverrides[k]) rotTargets[k] = fingerOverrides[k]!;
    }
  }
  return {
    wristPos: clampPointOutsideCube(rotatedPos, 0.72),
    wristRot: [OPEN_CUP_BASE_ROT[0] + pitchRadX * 0.45, OPEN_CUP_BASE_ROT[1], OPEN_CUP_BASE_ROT[2]],
    fingerTargets: {
      thumb: pushStickerPointOutward(rotTargets.thumb, DEFAULT_PAD_CLEARANCE.thumb),
      index: pushStickerPointOutward(rotTargets.index, DEFAULT_PAD_CLEARANCE.index),
      middle: pushStickerPointOutward(rotTargets.middle, DEFAULT_PAD_CLEARANCE.middle),
      ring: pushStickerPointOutward(rotTargets.ring, DEFAULT_PAD_CLEARANCE.ring),
      pinky: pushStickerPointOutward(rotTargets.pinky, DEFAULT_PAD_CLEARANCE.pinky),
    },
    fingers: {
      thumb: {curl: 0.24, splay: 0.06, tipBend: 0.08},
      index: {curl: 0.48, splay: -0.06, tipBend: 0.16},
      middle: {curl: 0.52, splay: 0.26, tipBend: 0.16},
      ring: {curl: 0.54, splay: 0.04, tipBend: 0.16},
      pinky: {curl: 0.56, splay: 0.04, tipBend: 0.16},
    },
  };
}

/**
 * Authentic exact-scale speedcuber right-hand grip table in Rubik's Cube world space (outer faces at +/-1.5).
 */
export const RIGHT_GRIP_POSES: Record<GripId, CanonicalGripSpec> = {
  home: {
    wristPos: [...OPEN_CUP_BASE_POS],
    wristRot: [...OPEN_CUP_BASE_ROT],
    fingerTargets: cloneFingerTargets(HOME_RIGHT_TARGETS),
    fingers: {
      thumb: {curl: 0.24, splay: 0.06, tipBend: 0.08},
      index: {curl: 0.48, splay: -0.06, tipBend: 0.16},
      middle: {curl: 0.52, splay: 0.26, tipBend: 0.16},
      ring: {curl: 0.54, splay: 0.04, tipBend: 0.16},
      pinky: {curl: 0.56, splay: 0.04, tipBend: 0.16},
    },
  },
  // After R clockwise (front rolled upward toward top)
  'home-front-thumb-up': buildPitchedHomeGrip(-0.32, {thumb: [0.68, 0.28, 1.73]}),
  // After R' counter-clockwise (front rolled downward toward bottom)
  'home-front-thumb-down': buildPitchedHomeGrip(0.32, {thumb: [0.68, -0.74, 1.73]}),
  'front-push': {
    wristPos: [3.88, -1.66, 1.72],
    wristRot: [OPEN_CUP_BASE_ROT[0] - 0.10, OPEN_CUP_BASE_ROT[1] + 0.04, OPEN_CUP_BASE_ROT[2]],
    fingerTargets: {
      thumb: [0.66, -0.34, 1.73],
      index: [1.34, 1.90, 0.88],
      middle: [1.80, 0.62, -0.90],
      ring: [1.80, -0.26, -1.04],
      pinky: [1.84, -0.94, -0.96],
    },
    fingers: {
      thumb: {curl: 0.24, splay: 0.06, tipBend: 0.08},
      index: {curl: 0.34, splay: -0.08, tipBend: 0.10},
      middle: {curl: 0.52, splay: 0.26, tipBend: 0.16},
      ring: {curl: 0.54, splay: 0.04, tipBend: 0.16},
      pinky: {curl: 0.56, splay: 0.04, tipBend: 0.16},
    },
  },
  'back-slot-right': {
    wristPos: [3.82, -1.80, 1.56],
    wristRot: [OPEN_CUP_BASE_ROT[0] - 0.04, OPEN_CUP_BASE_ROT[1] - 0.06, OPEN_CUP_BASE_ROT[2]],
    fingerTargets: {
      thumb: [0.70, -0.26, 1.73],
      index: [1.48, 1.96, -0.42],
      middle: [1.80, 0.56, -1.02],
      ring: [1.80, -0.32, -1.10],
      pinky: [1.84, -0.98, -1.02],
    },
    fingers: {
      thumb: {curl: 0.24, splay: 0.06, tipBend: 0.08},
      index: {curl: 0.48, splay: -0.06, tipBend: 0.16},
      middle: {curl: 0.52, splay: 0.26, tipBend: 0.16},
      ring: {curl: 0.54, splay: 0.04, tipBend: 0.16},
      pinky: {curl: 0.56, splay: 0.04, tipBend: 0.16},
    },
  },
  'back-slot-left': {
    wristPos: [3.84, -1.78, 1.62],
    wristRot: [...OPEN_CUP_BASE_ROT],
    fingerTargets: {
      thumb: [0.64, -0.32, 1.73],
      index: [1.54, 1.98, -0.30],
      middle: [1.80, 0.62, -0.94],
      ring: [1.80, -0.28, -1.06],
      pinky: [1.84, -0.96, -0.96],
    },
    fingers: {
      thumb: {curl: 0.24, splay: 0.06, tipBend: 0.08},
      index: {curl: 0.48, splay: -0.06, tipBend: 0.16},
      middle: {curl: 0.52, splay: 0.26, tipBend: 0.16},
      ring: {curl: 0.54, splay: 0.04, tipBend: 0.16},
      pinky: {curl: 0.56, splay: 0.04, tipBend: 0.16},
    },
  },
  'slice-m': {
    wristPos: [3.88, -1.92, 1.54],
    wristRot: [OPEN_CUP_BASE_ROT[0] + 0.08, OPEN_CUP_BASE_ROT[1] - 0.06, OPEN_CUP_BASE_ROT[2]],
    fingerTargets: {
      thumb: [0.74, -0.34, 1.73],
      index: [1.52, 1.92, -0.34],
      middle: [1.80, 0.54, -1.02],
      ring: [1.08, -1.06, -1.72],
      pinky: [1.82, -1.08, -0.98],
    },
    fingers: {
      thumb: {curl: 0.24, splay: 0.06, tipBend: 0.08},
      index: {curl: 0.48, splay: -0.06, tipBend: 0.16},
      middle: {curl: 0.50, splay: 0.26, tipBend: 0.14},
      ring: {curl: 0.36, splay: 0.10, tipBend: 0.12},
      pinky: {curl: 0.52, splay: 0.04, tipBend: 0.14},
    },
  },
  'regrip-neutral': {
    wristPos: [4.10, -1.74, 1.88],
    wristRot: [...OPEN_CUP_BASE_ROT],
    fingerTargets: {
      thumb: [0.98, -0.26, 2.08],
      index: [1.86, 2.12, -0.52],
      middle: [2.14, 0.62, -0.96],
      ring: [2.14, -0.30, -1.06],
      pinky: [2.18, -0.96, -0.98],
    },
    fingers: {
      thumb: {curl: 0.14, splay: 0.10, tipBend: 0.06},
      index: {curl: 0.30, splay: -0.06, tipBend: 0.08},
      middle: {curl: 0.34, splay: 0.26, tipBend: 0.08},
      ring: {curl: 0.36, splay: 0.04, tipBend: 0.08},
      pinky: {curl: 0.38, splay: 0.04, tipBend: 0.08},
    },
  },
};

function mirrorVec3X(v: [number, number, number]): [number, number, number] {
  return [-v[0], v[1], v[2]];
}

function mirrorPoseForLeft(pose: CanonicalGripSpec): CanonicalGripSpec {
  return {
    wristPos: mirrorVec3X(pose.wristPos),
    wristRot: [pose.wristRot[0], -pose.wristRot[1], -pose.wristRot[2]],
    fingerTargets: {
      thumb: mirrorVec3X(pose.fingerTargets.thumb),
      index: mirrorVec3X(pose.fingerTargets.index),
      middle: mirrorVec3X(pose.fingerTargets.middle),
      ring: mirrorVec3X(pose.fingerTargets.ring),
      pinky: mirrorVec3X(pose.fingerTargets.pinky),
    },
    fingers: cloneFingers(pose.fingers),
  };
}

/**
 * Radius-aware cube surface clamp: keeps wrist centers & flattened fingertip pads
 * strictly outside the cube volume (+/-1.5 + margin).
 */
export function clampPointOutsideCube(
  pt: [number, number, number],
  margin = 0.21,
): [number, number, number] {
  const bound = CUBE_FACE_OFFSET + margin;
  const x = pt[0];
  const y = pt[1];
  const z = pt[2];
  if (Math.abs(x) >= bound || Math.abs(y) >= bound || Math.abs(z) >= bound) {
    return [x, y, z];
  }
  const dx = bound - Math.abs(x);
  const dy = bound - Math.abs(y);
  const dz = bound - Math.abs(z);
  if (dx <= dy && dx <= dz) {
    return [Math.sign(x || 1) * bound, y, z];
  }
  if (dy <= dz) {
    return [x, Math.sign(y || 1) * bound, z];
  }
  return [x, y, Math.sign(z || 1) * bound];
}

/**
 * Shifts a sticker coordinate slightly outward along its dominant cube face normal
 * so a broad flattened fingertip pad sits flush on top of the colored tile.
 */
export function pushStickerPointOutward(
  pt: [number, number, number],
  skinRadius = 0.21,
): [number, number, number] {
  const out: [number, number, number] = [pt[0], pt[1], pt[2]];
  const eps = 1.45;
  if (Math.abs(out[0]) >= eps) out[0] = Math.sign(out[0]) * (CUBE_FACE_OFFSET + skinRadius);
  if (Math.abs(out[1]) >= eps) out[1] = Math.sign(out[1]) * (CUBE_FACE_OFFSET + skinRadius);
  if (Math.abs(out[2]) >= eps) out[2] = Math.sign(out[2]) * (CUBE_FACE_OFFSET + skinRadius);
  return clampPointOutsideCube(out, skinRadius);
}

/**
 * Applies human tendon coupling so flexing a ring or middle finger gently pulls
 * its immediate neighbors along for a natural silhouette.
 */
export function applyTendonCoupling(
  fingers: HandFingersPose,
  activeKey: HandFingerKey | null,
): HandFingersPose {
  const out = cloneFingers(fingers);
  if (!activeKey) return out;

  const ringFlex = Math.max(0, out.ring.curl - 0.38);
  const middleFlex = Math.max(0, out.middle.curl - 0.38);
  const pinkyFlex = Math.max(0, out.pinky.curl - 0.38);

  if (activeKey === 'ring') {
    out.pinky.curl = clamp(out.pinky.curl + ringFlex * 0.42, 0.04, 0.96);
    out.middle.curl = clamp(out.middle.curl + ringFlex * 0.24, 0.04, 0.96);
  } else if (activeKey === 'middle') {
    out.ring.curl = clamp(out.ring.curl + middleFlex * 0.30, 0.04, 0.96);
    out.index.curl = clamp(out.index.curl + middleFlex * 0.14, 0.04, 0.96);
  } else if (activeKey === 'pinky') {
    out.ring.curl = clamp(out.ring.curl + pinkyFlex * 0.32, 0.04, 0.96);
  }
  return out;
}

function fingerIdToKey(finger: FingerId | undefined): HandFingerKey | null {
  if (
    finger === 'thumb' ||
    finger === 'index' ||
    finger === 'middle' ||
    finger === 'ring' ||
    finger === 'pinky'
  ) {
    return finger;
  }
  return null;
}

function interpolateHandPose(
  fromId: GripId,
  toId: GripId,
  t: number,
  side: 'right' | 'left',
): CanonicalGripSpec {
  const aRaw = RIGHT_GRIP_POSES[fromId] ?? RIGHT_GRIP_POSES.home;
  const bRaw = RIGHT_GRIP_POSES[toId] ?? RIGHT_GRIP_POSES.home;
  const a = side === 'right' ? aRaw : mirrorPoseForLeft(aRaw);
  const b = side === 'right' ? bRaw : mirrorPoseForLeft(bRaw);

  const smooth = smoothstep01(t);
  const liftArc = Math.sin(clamp(t, 0, 1) * Math.PI);
  const sideSign = side === 'right' ? 1 : -1;

  const wristPos = lerpVec3(a.wristPos, b.wristPos, smooth);
  wristPos[0] += sideSign * 0.42 * liftArc;

  const wristRot: [number, number, number] = [
    lerp(a.wristRot[0], b.wristRot[0], smooth),
    lerp(a.wristRot[1], b.wristRot[1], smooth),
    lerp(a.wristRot[2], b.wristRot[2], smooth),
  ];

  const fingerTargets = {} as HandFingerTargets3D;
  for (const key of FINGER_TIP_KEYS) {
    const pt = lerpVec3(a.fingerTargets[key], b.fingerTargets[key], smooth);
    pt[0] += sideSign * 0.36 * liftArc;
    if (Math.abs(pt[2]) > 1.0) {
      pt[2] += Math.sign(pt[2]) * 0.22 * liftArc;
    }
    fingerTargets[key] = clampPointOutsideCube(pt, DEFAULT_PAD_CLEARANCE[key]);
  }

  const unclamp = 0.20 * liftArc;
  const lerpFinger = (fa: FingerPoseTarget, fb: FingerPoseTarget): FingerPoseTarget => ({
    curl: clamp(lerp(fa.curl, fb.curl, smooth) - unclamp, 0.04, 0.96),
    splay: lerp(fa.splay, fb.splay, smooth),
    tipBend: lerp(fa.tipBend ?? 0.1, fb.tipBend ?? 0.1, smooth),
  });

  return {
    wristPos: clampPointOutsideCube(wristPos, 0.72),
    wristRot,
    fingerTargets,
    fingers: {
      thumb: lerpFinger(a.fingers.thumb, b.fingers.thumb),
      index: lerpFinger(a.fingers.index, b.fingers.index),
      middle: lerpFinger(a.fingers.middle, b.fingers.middle),
      ring: lerpFinger(a.fingers.ring, b.fingers.ring),
      pinky: lerpFinger(a.fingers.pinky, b.fingers.pinky),
    },
  };
}

function applyMoveArticulation(
  target: SingleHandTarget,
  oppositeTarget: SingleHandTarget,
  side: 'right' | 'left',
  step: ResolvedExecutionStep,
  turnProgress: number,
  motionStage: HandRigFrameInput['motionStage'],
  enhancedRealism: boolean,
  reverse: boolean,
  mirrored: boolean,
): void {
  const fingerKey = fingerIdToKey(step.finger);
  const secondaryKey = fingerIdToKey(step.technique.secondaryFinger);
  const isWristMove = step.finger === 'wrist' || step.finger === 'forearm';
  const progress = clamp(turnProgress, 0, 1);
  const techId = (step.technique.id || '').toLowerCase();
  const isPushTrick = techId.includes('push');
  const isDoubleFlick = Boolean(
    secondaryKey &&
      secondaryKey !== fingerKey &&
      (step.technique.timing?.easing === 'double' || step.move.includes('2')),
  );
  const isFrontOrPinch = step.technique.category === 'Front' || techId.includes('thumb');

  if (fingerKey) {
    target.activeFingerIndex = FINGER_TO_SHADER_INDEX[fingerKey];
    target.activeIntensity = motionStage === 'idle' ? 0.54 : 0.96;
  } else {
    target.activeFingerIndex = 0;
    target.activeIntensity = motionStage === 'idle' ? 0.28 : 0.62;
  }
  target.secondaryFingerIndex = secondaryKey ? FINGER_TO_SHADER_INDEX[secondaryKey] : 0;
  target.secondaryIntensity = 0;

  const grip = GRIP_BY_ID[step.gripBefore] ?? GRIP_BY_ID.home;
  const rawContact = resolveContactPoint3D(step.technique, grip, step.move);
  const contact: [number, number, number] = [
    mirrored ? -rawContact[0] : rawContact[0],
    rawContact[1],
    rawContact[2],
  ];
  const parsed = parseMove(step.move.replace(/[′’`]/g, "'"));

  if (!enhancedRealism) {
    if (fingerKey) {
      target.fingerTargets[fingerKey] = pushStickerPointOutward(contact, DEFAULT_PAD_CLEARANCE[fingerKey]);
      target.fingers[fingerKey].curl = clamp(target.fingers[fingerKey].curl + 0.30 * progress, 0.06, 0.95);
    }
    return;
  }

  const isPreload = motionStage === 'preload';
  const isActive = motionStage === 'active' || progress > 0.001;
  const xMirror = mirrored ? -1 : 1;
  const sideSign = side === 'right' ? 1 : -1;

  // 1) Wrist / wide turns: lock the acting hand directly onto the cube's turning pivot
  if (isWristMove && parsed) {
    const deg = (reverse ? -parsed.degrees : parsed.degrees) * (parsed.axis === 'x' ? 1 : xMirror);
    const rad = ((deg * Math.PI) / 180) * progress;
    if (progress > 0.0005 || isActive) {
      target.layerLock = {axis: parsed.axis, rad};
    }
    // Opposite hand stabilizes firmly on the fixed side
    if (isActive && oppositeTarget.activeFingerIndex === 0) {
      oppositeTarget.activeIntensity = 0.16;
    }
    return;
  }

  if (!fingerKey || !parsed) return;

  const primaryPad = DEFAULT_PAD_CLEARANCE[fingerKey];
  const surfaceStart = pushStickerPointOutward(contact, primaryPad);
  const totalRad = ((reverse ? -parsed.degrees : parsed.degrees) * Math.PI) / 180 * (parsed.axis === 'x' ? 1 : xMirror);

  // 2) Sequential two-stage CubeHead double flicks (U2, D2, F2, B2, M2, E2, S2)
  if (isDoubleFlick && secondaryKey) {
    const secondaryPad = DEFAULT_PAD_CLEARANCE[secondaryKey];
    const halfRad = totalRad * 0.5;
    const secondaryStart = pushStickerPointOutward(contact, secondaryPad);

    if (isPreload) {
      const cockPrimary: [number, number, number] = [
        surfaceStart[0] + sideSign * 0.18,
        surfaceStart[1] + 0.06,
        surfaceStart[2] + Math.sign(surfaceStart[2] || -1) * 0.22,
      ];
      const cockSecondary: [number, number, number] = [
        secondaryStart[0] + sideSign * 0.28,
        secondaryStart[1],
        secondaryStart[2] + Math.sign(secondaryStart[2] || -1) * 0.34,
      ];
      target.fingerTargets[fingerKey] = clampPointOutsideCube(cockPrimary, primaryPad);
      target.fingerTargets[secondaryKey] = clampPointOutsideCube(cockSecondary, secondaryPad);
      target.fingers[fingerKey].curl = clamp(target.fingers[fingerKey].curl - 0.16, 0.04, 0.96);
      target.fingers[secondaryKey].curl = clamp(target.fingers[secondaryKey].curl - 0.18, 0.04, 0.96);
      target.activeIntensity = 0.85;
      target.secondaryIntensity = 0.22;
    } else if (isActive) {
      // Stage 1 (0.00 -> 0.52): primary finger sweeps first 90°, then lifts/resets cleanly
      const p1 = clamp(progress / 0.52, 0, 1);
      const p1Lift = smoothstep01(clamp((progress - 0.44) / 0.34, 0, 1));
      const p1Arc = rotatePointAroundAxis(surfaceStart, parsed.axis, halfRad * p1);
      p1Arc[0] += sideSign * 0.30 * p1Lift;
      p1Arc[1] += (parsed.axis === 'y' ? 0.18 : 0.12) * p1Lift;
      target.fingerTargets[fingerKey] = clampPointOutsideCube(p1Arc, primaryPad);
      target.fingers[fingerKey].curl = clamp(
        target.fingers[fingerKey].curl + 0.34 * Math.sin(p1 * Math.PI) - 0.14 * p1Lift,
        0.04,
        0.96,
      );

      // Stage 2 (0.38 -> 0.96): secondary finger engages right behind it and sweeps the second 90°
      const p2 = clamp((progress - 0.38) / 0.58, 0, 1);
      const p2Engage = smoothstep01(clamp(progress / 0.38, 0, 1));
      const p2Arc = rotatePointAroundAxis(secondaryStart, parsed.axis, halfRad * p2);
      p2Arc[0] += sideSign * 0.24 * (1 - p2Engage);
      target.fingerTargets[secondaryKey] = clampPointOutsideCube(p2Arc, secondaryPad);
      target.fingers[secondaryKey].curl = clamp(
        target.fingers[secondaryKey].curl + 0.36 * Math.sin(p2 * Math.PI),
        0.04,
        0.96,
      );

      // Synchronized accent handoff from primary -> secondary finger
      const handoff = smoothstep01(clamp((progress - 0.36) / 0.24, 0, 1));
      target.activeIntensity = lerp(0.98, 0.12, handoff);
      target.secondaryIntensity = lerp(0.14, 0.98, handoff);
    } else {
      target.fingerTargets[fingerKey] = surfaceStart;
      target.activeIntensity = 0.58;
      target.secondaryIntensity = 0.26;
    }

    target.fingers = applyTendonCoupling(target.fingers, progress > 0.45 ? secondaryKey : fingerKey);
    return;
  }

  // 3) Single flicks, front-corner push tricks (U/U' push, S/S'), thumb pinches (F/F'), M'/B reaches
  if (isPreload) {
    const cocked: [number, number, number] = isPushTrick
      ? [
          surfaceStart[0] + sideSign * 0.16,
          surfaceStart[1] + 0.10,
          surfaceStart[2] + 0.24, // approach slightly ahead on front corner before pushing back
        ]
      : [
          surfaceStart[0] + sideSign * 0.14,
          surfaceStart[1],
          surfaceStart[2] + Math.sign(surfaceStart[2] || -1) * 0.20,
        ];
    target.fingerTargets[fingerKey] = clampPointOutsideCube(cocked, primaryPad);
    target.fingers[fingerKey].curl = clamp(
      target.fingers[fingerKey].curl + (isPushTrick ? -0.22 : -0.14),
      0.04,
      0.96,
    );
  } else if (isActive) {
    const arcPt = rotatePointAroundAxis(surfaceStart, parsed.axis, totalRad * progress);
    if (isPushTrick) {
      // Push tricks subtly extend through the turn rather than curling sharply inward
      arcPt[0] += sideSign * 0.10 * Math.sin(progress * Math.PI);
      target.fingers[fingerKey].curl = clamp(
        target.fingers[fingerKey].curl - 0.16 * Math.sin(progress * Math.PI),
        0.04,
        0.96,
      );
    } else {
      const flickWave = Math.sin(progress * Math.PI);
      target.fingers[fingerKey].curl = clamp(target.fingers[fingerKey].curl + 0.34 * flickWave, 0.04, 0.96);
    }
    target.fingerTargets[fingerKey] = clampPointOutsideCube(arcPt, primaryPad);

    // Subtle counter-pinch stabilization from opposite thumb on Front / F / F' tricks
    if (isFrontOrPinch) {
      const oppThumb = oppositeTarget.fingerTargets.thumb;
      oppositeTarget.fingerTargets.thumb = [
        oppThumb[0],
        oppThumb[1] + 0.06 * Math.sin(progress * Math.PI),
        oppThumb[2],
      ];
      oppositeTarget.activeIntensity = Math.max(oppositeTarget.activeIntensity, 0.18);
    }
  } else {
    target.fingerTargets[fingerKey] = surfaceStart;
  }

  target.fingers = applyTendonCoupling(target.fingers, fingerKey);
}

/**
 * Computes world-space target poses, sticker contact coordinates, dual-finger
 * accent weights, and optional layer-lock rotations for both procedural 3D hands.
 */
export function solveHandRigTargets(input: HandRigFrameInput): DualHandTargets {
  const isLeftDom = input.dominantHand === 'left';

  const makeStatic = (pose: CanonicalGripSpec): SingleHandTarget => ({
    wristPos: clampPointOutsideCube([...pose.wristPos], 0.72),
    wristRot: [...pose.wristRot],
    fingerTargets: cloneFingerTargets(pose.fingerTargets),
    fingers: cloneFingers(pose.fingers),
    layerLock: null,
    activeFingerIndex: 0,
    activeIntensity: 0,
    secondaryFingerIndex: 0,
    secondaryIntensity: 0,
  });

  if (input.previewGripId) {
    const gripId = RIGHT_GRIP_POSES[input.previewGripId] ? input.previewGripId : 'home';
    const rPose = RIGHT_GRIP_POSES[gripId];
    return {
      right: makeStatic(rPose),
      left: makeStatic(mirrorPoseForLeft(rPose)),
    };
  }

  const step = input.step;
  if (!step) {
    const rPose = RIGHT_GRIP_POSES.home;
    return {
      right: makeStatic(rPose),
      left: makeStatic(mirrorPoseForLeft(rPose)),
    };
  }

  if (isRegripStep(step)) {
    const fromId = step.regrip?.fromGripId ?? step.gripBefore ?? 'home';
    const toId = step.regrip?.toGripId ?? step.gripAfter ?? 'home';
    const rPose = interpolateHandPose(fromId, toId, input.regripProgress, 'right');
    const lPose = interpolateHandPose(fromId, toId, input.regripProgress, 'left');
    return {
      right: {...makeStatic(rPose), activeIntensity: 0.34},
      left: {...makeStatic(lPose), activeIntensity: 0.34},
    };
  }

  const gripBefore: GripId = RIGHT_GRIP_POSES[step.gripBefore] ? step.gripBefore : 'home';
  const rBase = RIGHT_GRIP_POSES[gripBefore];
  const rightTarget = makeStatic(rBase);
  const leftTarget = makeStatic(mirrorPoseForLeft(rBase));

  let actRight = step.hand === 'right' || step.hand === 'both';
  let actLeft = step.hand === 'left' || step.hand === 'both';
  if (isLeftDom && step.hand !== 'both') {
    const tmp = actRight;
    actRight = actLeft;
    actLeft = tmp;
  }

  const tp = input.turnProgress !== null && Number.isFinite(input.turnProgress) ? input.turnProgress : 0;
  const isMirrored = isLeftDom && step.hand !== 'both';

  if (actRight) {
    applyMoveArticulation(
      rightTarget,
      leftTarget,
      'right',
      step,
      tp,
      input.motionStage,
      input.enhancedRealism,
      Boolean(input.reverse),
      isMirrored,
    );
  }
  if (actLeft) {
    applyMoveArticulation(
      leftTarget,
      rightTarget,
      'left',
      step,
      tp,
      input.motionStage,
      input.enhancedRealism,
      Boolean(input.reverse),
      isMirrored,
    );
  }

  return {right: rightTarget, left: leftTarget};
}
