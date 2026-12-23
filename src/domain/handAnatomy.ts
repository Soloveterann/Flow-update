import type {CubeTurnMotionFrame} from '../components/three/cubeStageRuntime';
import {computeEffectiveDurationMs} from './motionProfiles';
import type {
  FingerId,
  FingerTrickDefinition,
  GripId,
  HandSide,
  MotionEasingKind,
  MotionVector,
  StudioCameraView,
} from '../types/fingerTricks';

export type CubeTurnStage = CubeTurnMotionFrame['stage'];
export type AnatomyFingerId = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
export type FingerJointMode = 'flick' | 'push' | 'wrist' | 'double' | 'regrip';

/** Default post-completion fingertip recoil distance in SVG viewBox pixels */
export const DEFAULT_RECOIL_PX = 6;
/** Base spring-settle duration for fingertip recoil at 1x playback speed */
export const RECOIL_SETTLE_MS = 120;
/** Normalized turn-progress threshold at which initial fingertip contact squash fires */
export const CONTACT_THRESHOLD = 0.08;
/** Fingertip pad squash scale along its local compression axis (~85%) */
export const CONTACT_SQUASH_SCALE = 0.85;
/** Hold duration for contact pressure squash in milliseconds (~3 frames at 60 Hz) */
export const CONTACT_HOLD_MS = 50;
/** Smooth recovery duration from squashed pad back to 1.0 in milliseconds */
export const CONTACT_RESTORE_MS = 70;
/** Target trailing delay for motion streak ghost along the projected trajectory */
export const MOTION_STREAK_TRAIL_MS = 25;
/** Maximum opacity of the subtle fingertip motion streak */
export const MOTION_STREAK_MAX_OPACITY = 0.4;
/** Minimum active fingertip velocity (viewBox px / ms) required to show a motion streak */
export const MOTION_STREAK_MIN_VELOCITY = 0.28;
/** Upper bound on retained motion-history samples for streak interpolation */
export const MOTION_TRAIL_MAX_SAMPLES = 16;

const FLICK_CURL_MAGNITUDE_BY_FINGER: Record<Exclude<AnatomyFingerId, 'thumb'>, number> = {
  index: 4.8,
  middle: 4.2,
  ring: 3.6,
  pinky: 3.1,
};

const WRIST_SPREAD_BY_FINGER: Record<AnatomyFingerId, [number, number]> = {
  thumb: [-1.4, -0.8],
  index: [1.1, -1.6],
  middle: [0.6, -0.4],
  ring: [0.9, 1.0],
  pinky: [1.5, 2.0],
};

const RESTING_JOINT_BEND_DEG: Record<AnatomyFingerId, number> = {
  thumb: 10,
  index: 16,
  middle: 18,
  ring: 16,
  pinky: 14,
};

const THUMB_COUNTER_PRESSURE_PX = 2.5;
const INACTIVE_HAND_BRACE_SCALE = 0.5;
const PROXIMAL_SEGMENT_RATIO = 0.55;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function normalizeVec(dx: number, dy: number): [number, number] | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return null;
  return [dx / len, dy / len];
}

function gripCurlMultiplier(gripId: GripId | undefined, view: StudioCameraView): number {
  let factor = 1;
  if (gripId === 'home-front-thumb-up' || gripId === 'home-front-thumb-down') {
    factor = 0.94;
  } else if (gripId === 'back-slot-right' || gripId === 'back-slot-left') {
    factor = 0.96;
  } else if (gripId === 'slice-m') {
    factor = 0.92;
  }
  if (view === 'top') factor *= 0.95;
  return factor;
}

/**
 * Classifies a technique's joint articulation mode so flicks curl, pushes extend,
 * wrist turns stay relatively neutral, double turns coordinate overlap, and regrips lift cleanly.
 */
export function resolveFingerJointMode(
  technique: Pick<FingerTrickDefinition, 'id' | 'name'> | null | undefined,
  easing: MotionEasingKind,
): FingerJointMode {
  if (easing === 'regrip') return 'regrip';
  if (easing === 'wrist') return 'wrist';
  if (easing === 'double') return 'double';
  const idLower = technique?.id?.toLowerCase() ?? '';
  const nameLower = technique?.name?.toLowerCase() ?? '';
  if (idLower.includes('push') || nameLower.includes('push')) {
    return 'push';
  }
  return 'flick';
}

export interface SupportingFingerOffsetParams {
  finger: AnatomyFingerId;
  activeFinger: FingerId | null;
  activeHand: HandSide | null;
  side: 'left' | 'right';
  gripId?: GripId;
  easing: MotionEasingKind;
  progress: number;
  stage?: CubeTurnStage;
  motion?: MotionVector | null;
  view?: StudioCameraView;
}

/**
 * Computes a pure, non-mutating [dx, dy] offset for a supporting finger in 400x300 viewBox space.
 * Never mutates GripDefinition anchors.
 */
export function computeSupportingFingerOffset({
  finger,
  activeFinger,
  activeHand,
  side,
  gripId,
  easing,
  progress,
  stage = 'active',
  motion = null,
  view = 'front',
}: SupportingFingerOffsetParams): [number, number] {
  if (!activeHand || !activeFinger || easing === 'regrip') {
    return [0, 0];
  }

  const handActive = activeHand === 'both' || activeHand === side;
  // Primary active finger on an active hand is driven by the projected motion curve
  if (handActive && finger === activeFinger) {
    return [0, 0];
  }

  const p = clamp01(progress);
  let envelope = 0;
  if (stage === 'preload') {
    envelope = 0.22 * p;
  } else if (stage === 'active') {
    if (easing === 'flick' || easing === 'double') {
      // Follows snap smoothly and relaxes toward rest after peak
      envelope = Math.pow(Math.sin(Math.PI * p), 0.65);
    } else {
      envelope = Math.sin(Math.PI * p);
    }
  } else if (stage === 'complete') {
    // Release/settle phase returns smoothly to resting anchor
    envelope = 0;
  } else {
    envelope = 0;
  }

  if (envelope <= 1e-4) {
    return [0, 0];
  }

  const strength = handActive ? 1 : INACTIVE_HAND_BRACE_SCALE;
  const gripFactor = gripCurlMultiplier(gripId, view);
  const palmDir = normalizeVec(side === 'right' ? 1 : -1, 0.72) ?? [side === 'right' ? 0.81 : -0.81, 0.58];

  // Wrist turns spread supporting fingers gently while maintaining cube contact
  if (easing === 'wrist' || activeFinger === 'wrist' || activeFinger === 'forearm') {
    const [spreadOutX, spreadY] = WRIST_SPREAD_BY_FINGER[finger];
    const dirX = side === 'right' ? spreadOutX : -spreadOutX;
    const dx = dirX * envelope * strength * gripFactor;
    const dy = spreadY * envelope * strength * gripFactor;
    return [Number.isFinite(dx) ? dx : 0, Number.isFinite(dy) ? dy : 0];
  }

  // Thumb counter-presses 2-3 px opposite the active motion's travel direction
  if (finger === 'thumb') {
    const travel = motion
      ? normalizeVec(motion.end[0] - motion.start[0], motion.end[1] - motion.start[1])
      : null;
    if (travel) {
      const mag = THUMB_COUNTER_PRESSURE_PX * envelope * strength;
      return [-travel[0] * mag, -travel[1] * mag];
    }
    // Safe fallback if motion vector is unavailable or degenerate
    const mag = THUMB_COUNTER_PRESSURE_PX * 0.75 * envelope * strength;
    return [-palmDir[0] * mag, -palmDir[1] * mag];
  }

  // Non-thumb supporting fingers curl 3-5 px toward palm during flicks (varied per finger)
  const baseMag = FLICK_CURL_MAGNITUDE_BY_FINGER[finger];
  const mag = baseMag * envelope * strength * gripFactor;
  const dx = palmDir[0] * mag;
  const dy = palmDir[1] * mag;
  return [Number.isFinite(dx) ? dx : 0, Number.isFinite(dy) ? dy : 0];
}

export interface TwoSegmentFingerParams {
  side: 'left' | 'right';
  finger: AnatomyFingerId;
  knuckle: [number, number];
  tip: [number, number];
  mode: FingerJointMode;
  progress: number;
  stage?: CubeTurnStage;
  liftAmount?: number;
}

export interface TwoSegmentFingerGeometry {
  knuckle: [number, number];
  middleJoint: [number, number];
  tip: [number, number];
  proximalPathD: string;
  distalPathD: string;
  curlAngleDeg: number;
}

/**
 * Computes anatomically connected proximal (knuckle -> middleJoint) and distal
 * (middleJoint -> tip) quadratic Bezier segments sharing the exact middleJoint coordinate.
 */
export function computeTwoSegmentFingerGeometry({
  side,
  finger,
  knuckle,
  tip,
  mode,
  progress,
  stage = 'active',
  liftAmount,
}: TwoSegmentFingerParams): TwoSegmentFingerGeometry {
  const kx = Number.isFinite(knuckle[0]) ? knuckle[0] : 0;
  const ky = Number.isFinite(knuckle[1]) ? knuckle[1] : 0;
  const tx = Number.isFinite(tip[0]) ? tip[0] : kx;
  const ty = Number.isFinite(tip[1]) ? tip[1] : ky;

  const dx = tx - kx;
  const dy = ty - ky;
  const len = Math.hypot(dx, dy);

  const p = clamp01(progress);
  const env = stage === 'active' ? Math.sin(Math.PI * p) : stage === 'preload' ? 0.15 * p : 0;

  const baseBend = RESTING_JOINT_BEND_DEG[finger];
  let modeDeltaDeg = 0;
  if (mode === 'flick') {
    // Increase distal curl by ~20 deg (15-25 deg range) during snap, then relax
    modeDeltaDeg = 20 * env;
  } else if (mode === 'push') {
    // Smooth distal extension during push
    modeDeltaDeg = -14 * env;
  } else if (mode === 'wrist') {
    // Relatively neutral with subtle grip pressure
    modeDeltaDeg = 2.5 * env;
  } else if (mode === 'double') {
    // Coordinated curl across overlapping actions
    modeDeltaDeg = 18 * env;
  } else if (mode === 'regrip') {
    const lift = clamp01(liftAmount ?? env);
    modeDeltaDeg = -6 * lift;
  }

  const curlAngleDeg = Math.max(2, Math.min(46, baseBend + modeDeltaDeg));

  if (len < 1e-3) {
    const degenerateD = `M ${kx.toFixed(2)} ${ky.toFixed(2)} Q ${kx.toFixed(2)} ${ky.toFixed(2)} ${tx.toFixed(2)} ${ty.toFixed(2)}`;
    return {
      knuckle: [kx, ky],
      middleJoint: [tx, ty],
      tip: [tx, ty],
      proximalPathD: degenerateD,
      distalPathD: degenerateD,
      curlAngleDeg,
    };
  }

  const ux = dx / len;
  const uy = dy / len;

  // Outward perpendicular normal oriented away from the cube centerline
  let nx = side === 'right' ? -uy : uy;
  let ny = side === 'right' ? ux : -ux;
  // Bias fingers gently upward/outward on front silhouettes so joints bend naturally
  if (finger !== 'thumb' && ny > 0.35) {
    nx = -nx;
    ny = -ny;
  }

  const bendRad = (curlAngleDeg * Math.PI) / 180;
  const maxOffset = len * 0.42;
  const bendOffset = Math.min(maxOffset, Math.tan(bendRad) * len * (1 - PROXIMAL_SEGMENT_RATIO));

  const midX = kx + dx * PROXIMAL_SEGMENT_RATIO + nx * bendOffset;
  const midY = ky + dy * PROXIMAL_SEGMENT_RATIO + ny * bendOffset;

  // Subtle quadratic curvature on each phalanx while preserving exact shared joint
  const proxCurve = bendOffset * 0.22;
  const distCurve = bendOffset * 0.14;
  const pCtrlX = (kx + midX) * 0.5 + nx * proxCurve;
  const pCtrlY = (ky + midY) * 0.5 + ny * proxCurve;
  const dCtrlX = (midX + tx) * 0.5 + nx * distCurve;
  const dCtrlY = (midY + ty) * 0.5 + ny * distCurve;

  const proximalPathD = `M ${kx.toFixed(2)} ${ky.toFixed(2)} Q ${pCtrlX.toFixed(2)} ${pCtrlY.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  const distalPathD = `M ${midX.toFixed(2)} ${midY.toFixed(2)} Q ${dCtrlX.toFixed(2)} ${dCtrlY.toFixed(2)} ${tx.toFixed(2)} ${ty.toFixed(2)}`;

  return {
    knuckle: [kx, ky],
    middleJoint: [midX, midY],
    tip: [tx, ty],
    proximalPathD,
    distalPathD,
    curlAngleDeg,
  };
}

export interface ContactPressureState {
  triggered: boolean;
  elapsedMs: number;
  scale: number;
  phase: 'idle' | 'hold' | 'restore' | 'done';
}

export function createContactPressureState(): ContactPressureState {
  return {
    triggered: false,
    elapsedMs: 0,
    scale: 1,
    phase: 'idle',
  };
}

export function resetContactPressureState(): ContactPressureState {
  return createContactPressureState();
}

export interface StepContactPressureParams {
  progress: number;
  dtMs: number;
  stage?: CubeTurnStage;
  playing?: boolean;
  reducedMotion?: boolean;
}

/**
 * Elapsed-time driven contact squash state machine.
 * Triggers exactly once per contact event on crossing CONTACT_THRESHOLD (0.08),
 * holds at CONTACT_SQUASH_SCALE (0.85) for CONTACT_HOLD_MS (50 ms),
 * and smoothly restores to 1.0 over CONTACT_RESTORE_MS (70 ms).
 */
export function stepContactPressure(
  prev: ContactPressureState,
  {
    progress,
    dtMs,
    stage = 'active',
    playing = true,
    reducedMotion = false,
  }: StepContactPressureParams,
): ContactPressureState {
  if (reducedMotion) {
    return {
      triggered: prev.triggered,
      elapsedMs: prev.elapsedMs,
      scale: 1,
      phase: 'idle',
    };
  }

  // Freeze accurately while paused
  if (!playing) {
    return prev;
  }

  const safeDt = Number.isFinite(dtMs) ? Math.max(0, Math.min(100, dtMs)) : 0;

  // Trigger exactly once when crossing contact threshold during active turn
  if (!prev.triggered) {
    if (stage === 'active' && clamp01(progress) >= CONTACT_THRESHOLD) {
      return {
        triggered: true,
        elapsedMs: 0,
        scale: CONTACT_SQUASH_SCALE,
        phase: 'hold',
      };
    }
    return prev;
  }

  if (prev.phase === 'done') {
    return prev;
  }

  const nextElapsed = prev.elapsedMs + safeDt;
  if (nextElapsed < CONTACT_HOLD_MS) {
    return {
      triggered: true,
      elapsedMs: nextElapsed,
      scale: CONTACT_SQUASH_SCALE,
      phase: 'hold',
    };
  }

  const restoreElapsed = nextElapsed - CONTACT_HOLD_MS;
  if (restoreElapsed >= CONTACT_RESTORE_MS) {
    return {
      triggered: true,
      elapsedMs: CONTACT_HOLD_MS + CONTACT_RESTORE_MS,
      scale: 1,
      phase: 'done',
    };
  }

  const t = clamp01(restoreElapsed / CONTACT_RESTORE_MS);
  const eased = 1 - (1 - t) * (1 - t);
  return {
    triggered: true,
    elapsedMs: nextElapsed,
    scale: CONTACT_SQUASH_SCALE + (1 - CONTACT_SQUASH_SCALE) * eased,
    phase: 'restore',
  };
}

export interface RecoilState {
  active: boolean;
  triggered: boolean;
  elapsedMs: number;
  durationMs: number;
  dirX: number;
  dirY: number;
  amplitudePx: number;
  offsetX: number;
  offsetY: number;
}

export function createRecoilState(): RecoilState {
  return {
    active: false,
    triggered: false,
    elapsedMs: 0,
    durationMs: RECOIL_SETTLE_MS,
    dirX: 0,
    dirY: 0,
    amplitudePx: 0,
    offsetX: 0,
    offsetY: 0,
  };
}

export function resetRecoilState(): RecoilState {
  return createRecoilState();
}

export interface TriggerRecoilParams {
  motion: MotionVector;
  easing: MotionEasingKind;
  recoilPx?: number;
  speed?: number;
  stage: CubeTurnStage;
  reducedMotion?: boolean;
}

/**
 * Fires a single post-completion recoil overshoot along the projected motion's travel direction.
 * Suppressed before stage === 'complete', during wrist/regrip moves, or when reduced motion is active.
 */
export function triggerRecoil(
  prev: RecoilState,
  {motion, easing, recoilPx, speed = 1, stage, reducedMotion = false}: TriggerRecoilParams,
): RecoilState {
  if (prev.triggered || stage !== 'complete' || reducedMotion) {
    return prev;
  }
  if (easing === 'wrist' || easing === 'regrip') {
    return prev;
  }
  const amp = Number.isFinite(recoilPx) && (recoilPx as number) > 0 ? (recoilPx as number) : DEFAULT_RECOIL_PX;
  const dir = normalizeVec(motion.end[0] - motion.start[0], motion.end[1] - motion.start[1]);
  if (!dir) {
    return prev;
  }
  const durationMs = computeEffectiveDurationMs(RECOIL_SETTLE_MS, Math.max(0.1, speed));
  return {
    active: true,
    triggered: true,
    elapsedMs: 0,
    durationMs: Math.max(1, durationMs),
    dirX: dir[0],
    dirY: dir[1],
    amplitudePx: amp,
    offsetX: dir[0] * amp,
    offsetY: dir[1] * amp,
  };
}

/**
 * Advances the post-completion damped spring settle back to exact [0, 0].
 */
export function stepRecoil(prev: RecoilState, dtMs: number): RecoilState {
  if (!prev.active) {
    return prev;
  }
  const safeDt = Number.isFinite(dtMs) ? Math.max(0, Math.min(100, dtMs)) : 0;
  const nextElapsed = prev.elapsedMs + safeDt;
  const t = clamp01(nextElapsed / Math.max(1, prev.durationMs));
  if (t >= 1) {
    return {
      ...prev,
      active: false,
      elapsedMs: prev.durationMs,
      offsetX: 0,
      offsetY: 0,
    };
  }
  // Exact 1.0 at t=0, subtle damped bounce, exact 0.0 at t=1
  const springFactor = Math.exp(-4.8 * t) * Math.cos(Math.PI * 1.5 * t) * (1 - t);
  const mag = prev.amplitudePx * springFactor;
  return {
    ...prev,
    elapsedMs: nextElapsed,
    offsetX: prev.dirX * mag,
    offsetY: prev.dirY * mag,
  };
}

export interface MotionTrailSample {
  x: number;
  y: number;
  ts: number;
  progress: number;
  stage: CubeTurnStage;
  velocityPxPerMs: number;
}

export interface MotionTrailBuffer {
  push: (sample: Omit<MotionTrailSample, 'velocityPxPerMs'>) => MotionTrailSample;
  clear: () => void;
  getSamples: () => ReadonlyArray<MotionTrailSample>;
  findTrailingSample: (nowTs: number, trailMs?: number) => {x: number; y: number; ts: number} | null;
}

/**
 * Bounded history ring buffer storing projected fingertip samples so motion streaks
 * always trail along the actual projected curve rather than a fixed screen offset.
 */
export function createMotionTrailBuffer(maxSamples = MOTION_TRAIL_MAX_SAMPLES): MotionTrailBuffer {
  const limit = Math.max(2, Math.floor(maxSamples));
  let samples: MotionTrailSample[] = [];

  return {
    push(input) {
      const prev = samples.length > 0 ? samples[samples.length - 1] : null;
      let velocityPxPerMs = 0;
      if (prev) {
        const dt = input.ts - prev.ts;
        if (dt > 0.5) {
          const dist = Math.hypot(input.x - prev.x, input.y - prev.y);
          const v = dist / dt;
          velocityPxPerMs = Number.isFinite(v) ? v : 0;
        } else {
          velocityPxPerMs = prev.velocityPxPerMs;
        }
      }
      const next: MotionTrailSample = {
        x: Number.isFinite(input.x) ? input.x : 0,
        y: Number.isFinite(input.y) ? input.y : 0,
        ts: Number.isFinite(input.ts) ? input.ts : 0,
        progress: clamp01(input.progress),
        stage: input.stage,
        velocityPxPerMs,
      };
      samples.push(next);
      if (samples.length > limit) {
        samples = samples.slice(samples.length - limit);
      }
      return next;
    },
    clear() {
      samples = [];
    },
    getSamples() {
      return samples;
    },
    findTrailingSample(nowTs: number, trailMs = MOTION_STREAK_TRAIL_MS) {
      if (samples.length === 0) return null;
      const targetTs = nowTs - Math.max(0, trailMs);
      // If buffer starts after targetTs, clamp cleanly to oldest retained sample
      if (samples[0].ts >= targetTs) {
        return {x: samples[0].x, y: samples[0].y, ts: samples[0].ts};
      }
      for (let i = samples.length - 1; i > 0; i--) {
        const b = samples[i];
        const a = samples[i - 1];
        if (a.ts <= targetTs && b.ts >= targetTs) {
          const span = b.ts - a.ts;
          const t = span > 1e-4 ? clamp01((targetTs - a.ts) / span) : 1;
          return {
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            ts: targetTs,
          };
        }
      }
      const oldest = samples[0];
      return {x: oldest.x, y: oldest.y, ts: oldest.ts};
    },
  };
}

export interface ShouldShowMotionStreakParams {
  stage: CubeTurnStage;
  easing: MotionEasingKind;
  velocityPxPerMs: number;
  progress: number;
  reducedMotion?: boolean;
}

/**
 * Gates motion streaks strictly to fast active flick movement.
 * Hidden during preload, slow movement, release, settling, wrist turns, and regrips.
 */
export function shouldShowMotionStreak({
  stage,
  easing,
  velocityPxPerMs,
  progress,
  reducedMotion = false,
}: ShouldShowMotionStreakParams): boolean {
  if (reducedMotion) return false;
  if (stage !== 'active') return false;
  if (easing !== 'flick' && easing !== 'double') return false;
  const p = clamp01(progress);
  if (p < 0.12 || p > 0.88) return false;
  if (!Number.isFinite(velocityPxPerMs) || velocityPxPerMs < MOTION_STREAK_MIN_VELOCITY) {
    return false;
  }
  return true;
}

export interface MotionStreakResult {
  x: number;
  y: number;
  opacity: number;
}

/**
 * Returns the trailing streak position and opacity (capped at MOTION_STREAK_MAX_OPACITY = 0.40)
 * interpolated along the real projected fingertip trajectory.
 */
export function computeMotionStreakSample(
  buffer: MotionTrailBuffer,
  params: {
    nowTs: number;
    stage: CubeTurnStage;
    easing: MotionEasingKind;
    progress: number;
    reducedMotion?: boolean;
    trailMs?: number;
  },
): MotionStreakResult | null {
  const samples = buffer.getSamples();
  if (samples.length < 2) return null;
  const latest = samples[samples.length - 1];
  if (
    !shouldShowMotionStreak({
      stage: params.stage,
      easing: params.easing,
      velocityPxPerMs: latest.velocityPxPerMs,
      progress: params.progress,
      reducedMotion: params.reducedMotion,
    })
  ) {
    return null;
  }
  const trailing = buffer.findTrailingSample(params.nowTs, params.trailMs ?? MOTION_STREAK_TRAIL_MS);
  if (!trailing) return null;
  // Require meaningful visible separation from the live fingertip
  if (Math.hypot(latest.x - trailing.x, latest.y - trailing.y) < 1.2) {
    return null;
  }
  const speedRatio = clamp01(
    (latest.velocityPxPerMs - MOTION_STREAK_MIN_VELOCITY) / (MOTION_STREAK_MIN_VELOCITY * 2.2) + 0.35,
  );
  const opacity = Number((MOTION_STREAK_MAX_OPACITY * speedRatio).toFixed(3));
  return {
    x: trailing.x,
    y: trailing.y,
    opacity: Math.min(MOTION_STREAK_MAX_OPACITY, Math.max(0, opacity)),
  };
}
