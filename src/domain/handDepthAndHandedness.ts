import {formatFingerLabel} from './fingerTricks';
import type {AnatomyFingerId} from './handAnatomy';
import {
  OVERLAY_VIEWBOX_WIDTH,
  buildCameraPoseForOrbit,
  sampleTurnArc3D,
} from './motionProjection';
import type {
  CubeProjectionSnapshot,
  FingerDepth,
  FingerId,
  GripAnchorPos,
  GripDefinition,
  HandDominance,
  HandSide,
  MotionVector,
  ResolvedExecutionStep,
  StudioCameraView,
} from '../types/fingerTricks';

/** Default finger depth when a grip does not declare an explicit depth entry */
export const DEFAULT_FINGER_DEPTH: FingerDepth = 'front';
/** Horizontal reflection axis for the 400x300 overlay viewBox */
export const VIEWBOX_CENTER_X = OVERLAY_VIEWBOX_WIDTH / 2;
/** Normalized depth deadband preventing flickering across the z = 0 occlusion plane */
export const DEPTH_HYSTERESIS_BAND = 0.08;
/** Subtle peak opacity for the stationary starting-grip regrip ghost */
export const REGRIP_GHOST_MAX_OPACITY = 0.38;

const ALL_ANATOMY_FINGERS: AnatomyFingerId[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Resolves a finger's assigned depth ('front' | 'back') for a grip and hand side.
 * Defaults cleanly to 'front' for backward compatibility.
 */
export function getAnchorDepth(
  grip: GripDefinition | null | undefined,
  side: 'left' | 'right',
  finger: AnatomyFingerId,
): FingerDepth {
  return grip?.frontAnchorDepth?.[side]?.[finger] ?? DEFAULT_FINGER_DEPTH;
}

/**
 * Returns the full per-finger depth map for one hand, defaulting missing entries to 'front'.
 */
export function getGripDepthMap(
  grip: GripDefinition | null | undefined,
  side: 'left' | 'right',
): Record<AnatomyFingerId, FingerDepth> {
  return {
    thumb: getAnchorDepth(grip, side, 'thumb'),
    index: getAnchorDepth(grip, side, 'index'),
    middle: getAnchorDepth(grip, side, 'middle'),
    ring: getAnchorDepth(grip, side, 'ring'),
    pinky: getAnchorDepth(grip, side, 'pinky'),
  };
}

/**
 * Computes signed normalized camera-facing depth (-1 behind cube center, +1 toward camera)
 * along a move's actual 3D circular arc using the shared motion-projection helpers.
 */
export function sampleArcCameraDepths(
  contactPoint3D: [number, number, number],
  moveToken: string,
  projection: CubeProjectionSnapshot | null | undefined,
  options?: {samples?: number; reverse?: boolean; cameraView?: StudioCameraView},
): number[] {
  const effectiveProj =
    projection ??
    buildCameraPoseForOrbit(
      options?.cameraView === 'top'
        ? {theta: 0.0, phi: 0.32}
        : options?.cameraView === 'side'
          ? {theta: 0.92, phi: 1.12}
          : {theta: 0.42, phi: 1.05},
      OVERLAY_VIEWBOX_WIDTH,
      300,
    );

  const arc3D = sampleTurnArc3D(contactPoint3D, moveToken, {
    samples: options?.samples ?? 16,
    reverse: options?.reverse,
    cubeScale: effectiveProj.cubeScale ?? 1,
  });
  if (arc3D.length === 0) return [];

  // Camera-facing vector points from cube lookAt toward cameraPos
  const vx = effectiveProj.cameraPos[0] - effectiveProj.lookAt[0];
  const vy = effectiveProj.cameraPos[1] - effectiveProj.lookAt[1];
  const vz = effectiveProj.cameraPos[2] - effectiveProj.lookAt[2];
  const vLen = Math.hypot(vx, vy, vz);
  if (vLen < 1e-6) return [];
  const nx = vx / vLen;
  const ny = vy / vLen;
  const nz = vz / vLen;

  // Normalize signed depth against approximate cube corner radius (~2.1)
  const scale = effectiveProj.cubeScale ?? 1;
  const normRadius = Math.max(0.5, 2.0 * scale);
  return arc3D.map(pt => {
    const dx = pt[0] - effectiveProj.lookAt[0];
    const dy = pt[1] - effectiveProj.lookAt[1];
    const dz = pt[2] - effectiveProj.lookAt[2];
    const signed = (dx * nx + dy * ny + dz * nz) / normRadius;
    return Math.max(-1, Math.min(1, Number.isFinite(signed) ? signed : 0));
  });
}

/**
 * Linearly interpolates signed camera-facing depth along sampled arc depths at progress 0..1.
 */
export function interpolateCameraDepth(
  depths: ReadonlyArray<number>,
  progress: number,
): number | null {
  if (!depths || depths.length === 0) return null;
  if (depths.length === 1) return Number.isFinite(depths[0]) ? depths[0] : null;
  const p = clamp01(progress);
  const scaled = p * (depths.length - 1);
  const idx = Math.min(depths.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = depths[idx];
  const b = depths[idx + 1];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return a + (b - a) * frac;
}

export interface DynamicDepthParams {
  baseDepth: FingerDepth;
  currentDepth?: FingerDepth;
  zDepth: number | null | undefined;
  progress: number;
  hysteresisBand?: number;
  isRegrip?: boolean;
  toDepth?: FingerDepth;
}

/**
 * Stable depth-layer transition resolver with hysteresis.
 * Prevents flickering or rapid repeated layer switching near the z = 0 plane.
 */
export function evaluateDynamicFingerDepth({
  baseDepth,
  currentDepth,
  zDepth,
  progress,
  hysteresisBand = DEPTH_HYSTERESIS_BAND,
  isRegrip = false,
  toDepth,
}: DynamicDepthParams): FingerDepth {
  const prev: FingerDepth = currentDepth ?? baseDepth;
  const p = clamp01(progress);

  if (isRegrip) {
    const dest = toDepth ?? baseDepth;
    if (dest === baseDepth) return baseDepth;
    // Switch cleanly at the midpoint of the shift stage with a small deadband
    if (p >= 0.52) return dest;
    if (p <= 0.48) return baseDepth;
    return prev;
  }

  if (zDepth === null || zDepth === undefined || !Number.isFinite(zDepth)) {
    return prev;
  }

  const band = Math.max(0.01, Math.min(0.45, Math.abs(hysteresisBand)));
  if (prev === 'front' && zDepth < -band) {
    return 'back';
  }
  if (prev === 'back' && zDepth > band) {
    return 'front';
  }
  return prev;
}

export interface DepthTransitionTracker {
  getDepth: () => FingerDepth;
  getSwitchCount: () => number;
  update: (zDepth: number | null | undefined, progress: number) => FingerDepth;
  reset: (nextDepth: FingerDepth) => void;
}

/**
 * Stateful hysteresis tracker keeping per-finger depth layer stable across rapid frames.
 */
export function createDepthTransitionTracker(
  initialDepth: FingerDepth,
  hysteresisBand = DEPTH_HYSTERESIS_BAND,
): DepthTransitionTracker {
  let depth: FingerDepth = initialDepth;
  let base: FingerDepth = initialDepth;
  let switches = 0;

  return {
    getDepth: () => depth,
    getSwitchCount: () => switches,
    update(zDepth, progress) {
      const next = evaluateDynamicFingerDepth({
        baseDepth: base,
        currentDepth: depth,
        zDepth,
        progress,
        hysteresisBand,
      });
      if (next !== depth) {
        depth = next;
        switches += 1;
      }
      return depth;
    },
    reset(nextDepth) {
      depth = nextDepth;
      base = nextDepth;
      switches = 0;
    },
  };
}

// =====================================================================
// DOMINANT-HAND MIRRORING (viewBox center axis x = 200; cube unchanged)
// =====================================================================

export function mirrorX(x: number): number {
  if (!Number.isFinite(x)) return VIEWBOX_CENTER_X;
  return VIEWBOX_CENTER_X * 2 - x;
}

export function mirrorPoint(pt: [number, number]): [number, number] {
  return [mirrorX(pt[0]), Number.isFinite(pt[1]) ? pt[1] : 0];
}

export function mirrorMotionVector(mv: MotionVector): MotionVector {
  return {
    start: mirrorPoint(mv.start),
    control: mirrorPoint(mv.control),
    end: mirrorPoint(mv.end),
    contact: mirrorPoint(mv.contact),
  };
}

export function swapHandSide(side: HandSide): HandSide {
  if (side === 'right') return 'left';
  if (side === 'left') return 'right';
  return 'both';
}

export function mirrorAnchorPos(pos: GripAnchorPos): GripAnchorPos {
  return {
    thumb: mirrorPoint(pos.thumb),
    index: mirrorPoint(pos.index),
    middle: mirrorPoint(pos.middle),
    ring: mirrorPoint(pos.ring),
    pinky: mirrorPoint(pos.pinky),
  };
}

/**
 * Swaps left/right anchors and mirrors X coordinates around x = 200 for left-handed mode.
 * Returns the original object untouched in right-handed mode.
 */
export function swapAnchorMapForDominantHand(
  anchors: {right: GripAnchorPos; left: GripAnchorPos},
  dominantHand: HandDominance,
): {right: GripAnchorPos; left: GripAnchorPos} {
  if (dominantHand !== 'left') return anchors;
  return {
    right: mirrorAnchorPos(anchors.left),
    left: mirrorAnchorPos(anchors.right),
  };
}

/**
 * Swaps left/right depth maps for left-handed mode while keeping missing entries defaulted to 'front'.
 */
export function swapDepthMapForDominantHand(
  grip: GripDefinition | null | undefined,
  dominantHand: HandDominance,
): {right: Record<AnatomyFingerId, FingerDepth>; left: Record<AnatomyFingerId, FingerDepth>} {
  const rightOrig = getGripDepthMap(grip, 'right');
  const leftOrig = getGripDepthMap(grip, 'left');
  if (dominantHand !== 'left') {
    return {right: rightOrig, left: leftOrig};
  }
  return {
    right: leftOrig,
    left: rightOrig,
  };
}

/**
 * Returns effective non-mutating anchor coordinates and depth maps for a grip and handedness.
 */
export function getEffectiveGripForHand(
  grip: GripDefinition,
  dominantHand: HandDominance,
): {
  anchors: {right: GripAnchorPos; left: GripAnchorPos};
  depths: {right: Record<AnatomyFingerId, FingerDepth>; left: Record<AnatomyFingerId, FingerDepth>};
} {
  return {
    anchors: swapAnchorMapForDominantHand(grip.frontAnchors, dominantHand),
    depths: swapDepthMapForDominantHand(grip, dominantHand),
  };
}

/**
 * Single-pass word-boundary swap of 'Right' <-> 'Left' in hand-specific coaching copy.
 * Leaves cube notation tokens (R, R', L, L', FR, FL, BR, BL, U, F, B) strictly untouched.
 */
export function mirrorHandInstructionText(text: string, dominantHand: HandDominance): string {
  if (dominantHand !== 'left' || !text) return text;
  return text.replace(
    /\b(Right|Left|right|left)(?=-handed\b|-hand\b|\s+(?:thumb|index|middle|ring|pinky|wrist|forearm|hand|side))/gi,
    word => {
      switch (word) {
        case 'Right':
          return 'Left';
        case 'Left':
          return 'Right';
        case 'right':
          return 'left';
        case 'left':
          return 'right';
        default:
          return word;
      }
    },
  );
}

/**
 * Formats a finger label with handedness mirroring applied in left-handed mode.
 */
export function formatMirroredFingerLabel(
  hand: HandSide,
  finger: FingerId,
  secondaryFinger: FingerId | undefined,
  dominantHand: HandDominance,
): string {
  const displayHand = dominantHand === 'left' ? swapHandSide(hand) : hand;
  return formatFingerLabel(displayHand, finger, secondaryFinger);
}

/**
 * Transforms hand-specific presentation metadata of a ResolvedExecutionStep for left-handed mode.
 * Never mutates cube move notation, algorithm text, or underlying cube state.
 */
export function mirrorStepPresentationForHand(
  step: ResolvedExecutionStep,
  dominantHand: HandDominance,
): ResolvedExecutionStep {
  if (dominantHand !== 'left') return step;
  const mirroredHand = swapHandSide(step.hand);
  return {
    ...step,
    hand: mirroredHand,
    note: mirrorHandInstructionText(step.note, 'left'),
    nextMovePrep: mirrorHandInstructionText(step.nextMovePrep, 'left'),
    technique: {
      ...step.technique,
      hand: mirroredHand,
      name: mirrorHandInstructionText(step.technique.name, 'left'),
      instructions: mirrorHandInstructionText(step.technique.instructions, 'left'),
    },
  };
}

/**
 * Computes the subtle fade-out opacity for the stationary regrip starting-grip ghost.
 * Fades from REGRIP_GHOST_MAX_OPACITY (0.38) down to exact 0 at completion.
 */
export function computeRegripGhostOpacity(
  regripProgress: number,
  reducedMotion = false,
): number {
  if (reducedMotion || !Number.isFinite(regripProgress)) return 0;
  const p = clamp01(regripProgress);
  if (p >= 1) return 0;
  const fade = Math.pow(1 - p, 1.15);
  return Number((REGRIP_GHOST_MAX_OPACITY * fade).toFixed(3));
}

export {ALL_ANATOMY_FINGERS};
