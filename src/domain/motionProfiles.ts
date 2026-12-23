import type {
  FingerTrickDefinition,
  FingerTrickTiming,
  MotionEasingKind,
  MotionVector,
  ResolvedExecutionSequence,
} from '../types/fingerTricks';

export const DEFAULT_REGRIP_DURATION_MS = 250;
export const SLOW_MO_SPEED_MULTIPLIER = 0.35;
export const PLAYBACK_SPEED_OPTIONS = [0.25, 0.35, 0.5, 0.75, 1, 1.5, 2] as const;

export const DEFAULT_TECHNIQUE_TIMING: Required<FingerTrickTiming> = {
  durationMs: 160,
  easing: 'wrist',
  preloadMs: 22,
  recoilPx: 4,
};

const VALID_EASINGS: ReadonlySet<MotionEasingKind> = new Set([
  'flick',
  'wrist',
  'double',
  'regrip',
]);

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function isValidEasingKind(value: unknown): value is MotionEasingKind {
  return typeof value === 'string' && VALID_EASINGS.has(value as MotionEasingKind);
}

/**
 * Resolves a finite, positive timing definition for any technique,
 * providing safe category/move defaults if timing metadata is omitted or invalid.
 */
export function resolveTechniqueTiming(
  technique?: Partial<FingerTrickDefinition> | null,
  moveOverride?: string,
): Required<FingerTrickTiming> {
  const raw = technique?.timing;
  if (
    raw &&
    Number.isFinite(raw.durationMs) &&
    raw.durationMs > 0 &&
    isValidEasingKind(raw.easing)
  ) {
    const preloadMs =
      raw.preloadMs !== undefined && Number.isFinite(raw.preloadMs) && raw.preloadMs >= 0
        ? raw.preloadMs
        : DEFAULT_TECHNIQUE_TIMING.preloadMs;
    const recoilPx =
      raw.recoilPx !== undefined && Number.isFinite(raw.recoilPx) && raw.recoilPx >= 0
        ? raw.recoilPx
        : DEFAULT_TECHNIQUE_TIMING.recoilPx;
    return {
      durationMs: raw.durationMs,
      easing: raw.easing,
      preloadMs,
      recoilPx,
    };
  }

  const move = (moveOverride || technique?.move || '').replace(/[′’`]/g, "'");
  if (/2'?$/.test(move)) {
    const base = move[0];
    if (base === 'U') return {durationMs: 220, easing: 'double', preloadMs: 24, recoilPx: 5.5};
    if (base === 'B') return {durationMs: 280, easing: 'double', preloadMs: 34, recoilPx: 5};
    if (base === 'R' || base === 'L') return {durationMs: 240, easing: 'double', preloadMs: 22, recoilPx: 4.5};
    return {durationMs: 230, easing: 'double', preloadMs: 26, recoilPx: 5};
  }
  if (/^[xyz]'?$/.test(move)) {
    return {durationMs: 250, easing: 'wrist', preloadMs: 28, recoilPx: 3};
  }
  if (/^[rlfudb]'?$/.test(move)) {
    return {durationMs: 180, easing: 'wrist', preloadMs: 22, recoilPx: 4};
  }
  if (/^U'?$/.test(move)) return {durationMs: 110, easing: 'flick', preloadMs: 22, recoilPx: 5};
  if (/^[DF]'?$/.test(move)) return {durationMs: 140, easing: 'flick', preloadMs: 24, recoilPx: 5};
  if (/^[MES]'?$/.test(move)) return {durationMs: 180, easing: 'flick', preloadMs: 24, recoilPx: 5};
  if (/^B'?$/.test(move)) return {durationMs: 220, easing: 'wrist', preloadMs: 32, recoilPx: 4.5};
  if (/^[RL]'?$/.test(move)) return {durationMs: 160, easing: 'wrist', preloadMs: 18, recoilPx: 3.5};

  return {...DEFAULT_TECHNIQUE_TIMING};
}

/**
 * Evaluates a CSS-style cubic Bézier curve (P0=(0,0), P1=(x1,y1), P2=(x2,y2), P3=(1,1))
 * using binary search for X inversion. Strictly bounded to [0, 1].
 */
export function evaluateCubicBezier(
  x: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const tTarget = clamp01(x);
  if (tTarget === 0) return 0;
  if (tTarget === 1) return 1;

  const sampleX = (u: number) => {
    const mu = 1 - u;
    return 3 * mu * mu * u * x1 + 3 * mu * u * u * x2 + u * u * u;
  };
  const sampleY = (u: number) => {
    const mu = 1 - u;
    return 3 * mu * mu * u * y1 + 3 * mu * u * u * y2 + u * u * u;
  };

  let lo = 0;
  let hi = 1;
  let u = tTarget;
  for (let i = 0; i < 20; i++) {
    u = 0.5 * (lo + hi);
    const sx = sampleX(u);
    if (Math.abs(sx - tTarget) < 1e-5) break;
    if (sx < tTarget) lo = u;
    else hi = u;
  }
  return clamp01(sampleY(u));
}

/**
 * Explosive snap easing for finger flicks (~cubic-bezier(0.6, 0, 0.2, 1)).
 */
export function evaluateFlickEasing(t: number): number {
  return evaluateCubicBezier(t, 0.6, 0, 0.2, 1);
}

/**
 * Smooth sine-based ease-in-out timing for wrist turns (R, R', L, L', wide, rotations).
 */
export function evaluateWristEasing(t: number): number {
  const x = clamp01(t);
  return 0.5 * (1 - Math.cos(Math.PI * x));
}

/**
 * Two-action overlapping double-turn profile:
 * - First finger action spans 0..60% of travel.
 * - Second finger action spans 40..100% of travel.
 * Blended smoothly with no pause between the two actions.
 */
export function evaluateDoubleTurnActions(t: number): {
  primary: number;
  secondary: number;
  combined: number;
} {
  const x = clamp01(t);
  const u1 = clamp01(x / 0.6);
  const u2 = clamp01((x - 0.4) / 0.6);
  const primary = evaluateCubicBezier(u1, 0.45, 0, 0.25, 1);
  const secondary = evaluateCubicBezier(u2, 0.45, 0, 0.25, 1);
  const combined = clamp01(0.5 * primary + 0.5 * secondary);
  return {primary, secondary, combined};
}

export function evaluateDoubleTurnEasing(t: number): number {
  return evaluateDoubleTurnActions(t).combined;
}

export interface RegripProfileSample {
  progress: number;
  stage: 'lift' | 'shift' | 'land';
  /** Normalized hand lift factor (0 = resting on cube, 1 = lifted clear) */
  liftAmount: number;
}

/**
 * Smooth 3-stage regrip motion profile: Lift (0–28%), Shift (28–72%), Land (72–100%).
 * No explosive snapping.
 */
export function evaluateRegripProfile(t: number): RegripProfileSample {
  const x = clamp01(t);
  if (x < 0.28) {
    const u = x / 0.28;
    const ease = evaluateWristEasing(u);
    return {progress: 0.1 * ease, stage: 'lift', liftAmount: ease};
  }
  if (x < 0.72) {
    const u = (x - 0.28) / 0.44;
    const ease = evaluateWristEasing(u);
    return {progress: 0.1 + 0.8 * ease, stage: 'shift', liftAmount: 1};
  }
  const u = (x - 0.72) / 0.28;
  const ease = evaluateWristEasing(u);
  return {progress: 0.9 + 0.1 * ease, stage: 'land', liftAmount: 1 - ease};
}

export function evaluateRegripEasing(t: number): number {
  return evaluateRegripProfile(t).progress;
}

/**
 * Single dispatcher mapping a physical easing kind to its normalized [0, 1] curve.
 * Called once inside the cube animation engine so cube and fingertip stay strictly locked.
 */
export function evaluateMotionEasing(easing: MotionEasingKind, linearProgress: number): number {
  switch (easing) {
    case 'flick':
      return evaluateFlickEasing(linearProgress);
    case 'wrist':
      return evaluateWristEasing(linearProgress);
    case 'double':
      return evaluateDoubleTurnEasing(linearProgress);
    case 'regrip':
      return evaluateRegripEasing(linearProgress);
  }
}

/**
 * Computes effective playback duration in milliseconds under the target-TPS model:
 *   effectiveDurationMs = baseDurationMs / speedMultiplier
 */
export function computeEffectiveDurationMs(
  baseDurationMs: number,
  speedMultiplier: number,
): number {
  const safeBase = Number.isFinite(baseDurationMs) && baseDurationMs > 0 ? baseDurationMs : DEFAULT_TECHNIQUE_TIMING.durationMs;
  const safeSpeed = Number.isFinite(speedMultiplier) && speedMultiplier > 0 ? speedMultiplier : 1;
  return safeBase / safeSpeed;
}

/**
 * Computes the subtle preload approach offset (4–6 px toward the contact point on the cube).
 * Direction is derived strictly from the active contact geometry, never moving away from the cube.
 */
export function computePreloadOffset(
  restAnchor: [number, number],
  motion: MotionVector,
  preloadProgress: number,
  targetDistancePx = 5,
): [number, number] {
  const p = clamp01(preloadProgress);
  if (p <= 0) return [0, 0];

  const desiredPx = Math.min(6, Math.max(4, Number.isFinite(targetDistancePx) ? targetDistancePx : 5));
  let dx = motion.contact[0] - restAnchor[0];
  let dy = motion.contact[1] - restAnchor[1];
  let dist = Math.hypot(dx, dy);

  if (!Number.isFinite(dist) || dist < 1e-3) {
    // Fallback toward the curve's incoming tangent or cube center (200, 150)
    dx = motion.control[0] - motion.start[0];
    dy = motion.control[1] - motion.start[1];
    dist = Math.hypot(dx, dy);
  }
  if (!Number.isFinite(dist) || dist < 1e-3) {
    dx = 200 - motion.contact[0];
    dy = 150 - motion.contact[1];
    dist = Math.hypot(dx, dy);
  }
  if (!Number.isFinite(dist) || dist < 1e-3) return [0, 0];

  // Never overshoot past the contact point
  const clampedStep = Math.min(desiredPx, dist);
  return [(dx / dist) * clampedStep * p, (dy / dist) * clampedStep * p];
}

/**
 * Subtle post-turn release offset returning naturally toward the resting anchor position.
 */
export function computeReleaseOffset(
  motion: MotionVector,
  restAnchor: [number, number],
  releaseProgress: number,
  maxRecoilPx = 4.5,
): [number, number] {
  const p = clamp01(releaseProgress);
  if (p <= 0) return [0, 0];
  const dx = restAnchor[0] - motion.end[0];
  const dy = restAnchor[1] - motion.end[1];
  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist) || dist < 1e-3) return [0, 0];
  const mag = Math.min(Math.max(0, maxRecoilPx), dist) * evaluateWristEasing(p);
  return [(dx / dist) * mag, (dy / dist) * mag];
}

/**
 * Computes instantaneous tangent angle (degrees) along a quadratic Bézier curve,
 * safely handling straight/degenerate segments and preventing NaN/Infinity.
 */
export function quadTangentAngleDegSafe(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  t: number,
  fallbackDeg = 0,
): number {
  const x = clamp01(t);
  let dx = 2 * (1 - x) * (p1[0] - p0[0]) + 2 * x * (p2[0] - p1[0]);
  let dy = 2 * (1 - x) * (p1[1] - p0[1]) + 2 * x * (p2[1] - p1[1]);
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1e-3) {
    dx = p2[0] - p0[0];
    dy = p2[1] - p0[1];
  }
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1e-3) {
    return Number.isFinite(fallbackDeg) ? fallbackDeg : 0;
  }
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return Number.isFinite(deg) ? deg : Number.isFinite(fallbackDeg) ? fallbackDeg : 0;
}

/**
 * Unwraps a target angle in degrees relative to the previous angle so rotation
 * never jumps discontinuously by +/-180 or +/-360 degrees.
 */
export function unwrapAngleDeg(prevDeg: number | null | undefined, nextDeg: number): number {
  if (!Number.isFinite(nextDeg)) return Number.isFinite(prevDeg ?? NaN) ? (prevDeg as number) : 0;
  if (prevDeg === null || prevDeg === undefined || !Number.isFinite(prevDeg)) return nextDeg;
  let delta = ((nextDeg - prevDeg) % 360 + 540) % 360 - 180;
  if (Math.abs(delta) > 135) {
    // Flip pad symmetry (180° symmetric ellipse) rather than spinning abruptly
    const flipped = delta > 0 ? delta - 180 : delta + 180;
    if (Math.abs(flipped) < Math.abs(delta)) delta = flipped;
  }
  return prevDeg + delta;
}

export interface ExecutionTimeBreakdown {
  totalMs: number;
  moveMs: number;
  preloadMs: number;
  regripMs: number;
  stepCount: number;
}

/**
 * Estimates realistic 1x execution time for a resolved sequence:
 * - Sums each technique's realistic execution durationMs.
 * - Includes preload durations once without double-counting overlapping transitions.
 * - Includes regrip duration (DEFAULT_REGRIP_DURATION_MS) for flagged regrip steps.
 * Independent of the user's selected playback speed multiplier.
 */
export function estimateSequenceExecutionMs(
  sequence: Pick<ResolvedExecutionSequence, 'steps'> | null | undefined,
): ExecutionTimeBreakdown {
  if (!sequence || !Array.isArray(sequence.steps) || sequence.steps.length === 0) {
    return {totalMs: 0, moveMs: 0, preloadMs: 0, regripMs: 0, stepCount: 0};
  }

  let moveMs = 0;
  let preloadMs = 0;
  let regripMs = 0;
  let moveCount = 0;

  for (let i = 0; i < sequence.steps.length; i++) {
    const step = sequence.steps[i];
    if (step.regrip) {
      const dur =
        Number.isFinite(step.regrip.durationMs) && step.regrip.durationMs > 0
          ? step.regrip.durationMs
          : DEFAULT_REGRIP_DURATION_MS;
      regripMs += dur;
      continue;
    }

    moveCount += 1;
    const timing = resolveTechniqueTiming(step.technique, step.move);
    moveMs += timing.durationMs;

    const prev = i > 0 ? sequence.steps[i - 1] : null;
    if (step.regripKind !== 'none') {
      // Legacy non-synthetic flagged regrip transition includes its own preparation
      regripMs += DEFAULT_REGRIP_DURATION_MS;
    } else if (prev?.regrip) {
      // Preparation already covered by the preceding explicit synthetic regrip step
      continue;
    } else if (i === 0) {
      preloadMs += timing.preloadMs;
    } else if (prev) {
      // Consecutive turns overlap finger preparation with the previous turn's follow-through;
      // count only the net non-overlapped preload when the same hand executes back-to-back.
      const sameHand = prev.hand === step.hand && step.hand !== 'both';
      if (sameHand) {
        preloadMs += Math.round(timing.preloadMs * 0.5);
      }
    }
  }

  return {
    totalMs: moveMs + preloadMs + regripMs,
    moveMs,
    preloadMs,
    regripMs,
    stepCount: moveCount,
  };
}

export function formatExecutionTimeSeconds(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0.00 s';
  return `${(ms / 1000).toFixed(2)} s`;
}
