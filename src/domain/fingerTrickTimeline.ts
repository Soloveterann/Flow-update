import * as THREE from 'three';
import {GRIP_BY_ID} from '../data/fingerTricks';
import {applyMove, applyMoves, createSolvedCube, parseMove, tokenizeMoves, type CubeStickerMap, type ParsedMove} from './cube';
import {isRegripStep} from './fingerTricks';
import {mirrorHandInstructionText} from './handDepthAndHandedness';
import {evaluateMotionEasing, evaluateRegripProfile, resolveTechniqueTiming} from './motionProfiles';
import {resolveContactPoint3D} from './motionProjection';
import type {
  FingerId,
  GripId,
  HandDominance,
  HandSide,
  MotionEasingKind,
  ResolvedExecutionSequence,
  ResolvedExecutionStep,
} from '../types/fingerTricks';

/**
 * Scales physical 1x TPS durations into clear coaching cadence at 1.0x speed
 * while keeping authentic relative timing between flicks, wrist turns, double flicks, and regrips.
 */
export const STUDIO_TEACHING_TIME_SCALE = 2.6;

/** Continuous speed bounds requested for the 3D Finger Trick Studio */
export const STUDIO_3D_MIN_SPEED = 0.2;
export const STUDIO_3D_MAX_SPEED = 1.5;
export const STUDIO_3D_SPEED_PRESETS = [0.2, 0.25, 0.35, 0.5, 0.75, 1, 1.25, 1.5] as const;

export type Studio3DCameraMode = 'tutor' | 'pov' | 'inspect' | 'free';

export type StudioTimelinePhase =
  | 'idle'
  | 'approach'
  | 'contact'
  | 'force'
  | 'turn'
  | 'release'
  | 'return'
  | 'regrip';

export interface MovePhaseFractions {
  approachEnd: number;
  contactEnd: number;
  forceEnd: number;
  turnEnd: number;
  releaseEnd: number;
}

export const DEFAULT_MOVE_PHASE_FRACTIONS: MovePhaseFractions = {
  approachEnd: 0.16, // Preparation: finger moves from grip to hover right outside target sticker
  contactEnd: 0.24,  // Contact: fingertip lands squarely on target sticker
  forceEnd: 0.32,    // Force application: brief press/preload before layer breaks loose
  turnEnd: 0.78,     // Cube layer rotation: fingertip tracks exact rotated sticker 90°/180°
  releaseEnd: 0.90,  // Release: fingertip lifts clear of finished sticker
};

export interface TimelineSegment {
  index: number;
  kind: 'move' | 'regrip';
  stepIndex: number;
  step: ResolvedExecutionStep;
  moveIndexBefore: number;
  moveIndexAfter: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  easing: MotionEasingKind;
  phases: MovePhaseFractions;
  parsedMove: ParsedMove | null;
  targetRad: number;
  contactPoint3D: [number, number, number];
  contactNormal3D: [number, number, number];
  contactLabel: string;
  cubeStateBefore: CubeStickerMap;
  cubeStateAfter: CubeStickerMap;
}

export interface CompiledFingerTrickTimeline {
  algorithm: string;
  normalizedAlg: string;
  sequence: ResolvedExecutionSequence;
  setupBase: string;
  baseState: CubeStickerMap;
  finalState: CubeStickerMap;
  segments: TimelineSegment[];
  totalMs: number;
  moveCount: number;
  regripCount: number;
}

export interface TimelineActiveMove {
  token: string;
  axis: 'x' | 'y' | 'z';
  layers: number[];
  targetRad: number;
  angleRad: number;
  linearProgress: number;
  easedProgress: number;
}

export interface TimelineFrameSample {
  tMs: number;
  normalizedT: number;
  segmentIndex: number;
  segment: TimelineSegment | null;
  stepIndex: number;
  step: ResolvedExecutionStep | null;
  segmentProgress: number;
  phase: StudioTimelinePhase;
  phaseProgress: number;
  /** 0..1 preload press intensity during force application right before breakaway */
  forceProgress: number;
  /** Exact discrete sticker state for the currently rendered cube */
  cubeState: CubeStickerMap;
  /** Populated only while a layer is actively rotating */
  activeMove: TimelineActiveMove | null;
  /** Canonical resting sticker contact point on the ±1.5 cube before active layer rotation */
  contactPoint3D: [number, number, number] | null;
  /** Outward unit normal at the sticker contact point */
  contactNormal3D: [number, number, number] | null;
  /** Plain-English contact spot description for visual coaching bar */
  contactLabel: string;
  gripBefore: GripId;
  gripAfter: GripId;
  gripBlend: number;
  activeHand: HandSide | null;
  activeFinger: FingerId | null;
  secondaryFinger?: FingerId;
  /** 0..1 vertical/radial lift factor during synthetic regrips */
  regripLift: number;
  /** 0..1 normalized active-finger highlight strength */
  highlightStrength: number;
  completed: boolean;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

/**
 * Resolves the outward unit face normal closest to a sticker contact point in cube-local space.
 */
export function resolveStickerNormal3D(point: [number, number, number]): [number, number, number] {
  const ax = Math.abs(point[0]);
  const ay = Math.abs(point[1]);
  const az = Math.abs(point[2]);
  if (ay >= ax && ay >= az) return [0, point[1] >= 0 ? 1 : -1, 0];
  if (az >= ax && az >= ay) return [0, 0, point[2] >= 0 ? 1 : -1];
  return [point[0] >= 0 ? 1 : -1, 0, 0];
}

/**
 * Converts a canonical contact point + move token into a clear coaching description.
 */
export function describeContactPoint(
  moveToken: string,
  hand: HandSide,
  finger: FingerId,
  point: [number, number, number],
  dominantHand: HandDominance = 'right',
): string {
  const norm = moveToken.replace(/[′’`]/g, "'");
  const isRight = hand === 'right';
  const baseLabel = (() => {
    switch (norm) {
      case 'U':
        return isRight ? 'UBR corner · back-right top' : 'UFL corner · front-left top';
      case "U'":
        return isRight ? 'UFR corner · front-right top' : 'UBL corner · back-left top';
      case 'U2':
        return isRight ? 'UBR corner · back-right top (double)' : 'UBL corner · back-left top (double)';
      case 'R':
      case 'r':
        return 'FR edge & corner · right wrist roll up';
      case "R'":
      case "r'":
        return 'UFR corner · right wrist roll down';
      case 'R2':
        return 'DFR corner · right wrist half-turn';
      case 'L':
      case 'l':
        return 'UFL corner · left wrist roll down';
      case "L'":
      case "l'":
        return 'FL edge & corner · left wrist roll up';
      case 'L2':
        return 'DFL corner · left wrist half-turn';
      case 'F':
      case 'f':
        return isRight ? 'UFR front sticker · push down' : 'DFL front sticker · push up';
      case "F'":
      case "f'":
        return finger === 'thumb'
          ? isRight
            ? 'DFR front sticker · thumb push up'
            : 'DFL front sticker · thumb push up'
          : isRight
            ? 'DFR front sticker · index push up'
            : 'UFL front sticker · index push down';
      case 'F2':
        return isRight ? 'UFR front sticker · double flick' : 'UFL front sticker · double flick';
      case 'D':
      case 'd':
        return isRight ? 'DFR bottom corner · ring push' : 'DBL bottom corner · ring push';
      case "D'":
      case "d'":
        return isRight ? 'DBR bottom corner · ring pull' : 'DFL bottom corner · ring push';
      case 'D2':
        return isRight ? 'DBR bottom corner · double ring flick' : 'DBL bottom corner · double ring flick';
      case 'B':
        return 'UBR back sticker';
      case "B'":
        return 'DBR back sticker';
      case 'B2':
        return 'UBR back sticker (double)';
      case 'M':
        return 'UB back-middle edge · slice push';
      case "M'":
      case 'M2':
        return 'DB back-middle edge · slice flick';
      case 'E':
      case "E'":
      case 'E2':
        return 'Middle-layer back edge';
      case 'S':
      case "S'":
      case 'S2':
        return 'Upper side edge · slice flick';
      default: {
        const horiz = point[0] > 0.4 ? 'right' : point[0] < -0.4 ? 'left' : 'center';
        const vert = point[1] > 0.4 ? 'top' : point[1] < -0.4 ? 'bottom' : 'middle';
        const depth = point[2] > 0.4 ? 'front' : point[2] < -0.4 ? 'back' : 'mid';
        return `${vert}-${depth}-${horiz} sticker`;
      }
    }
  })();

  if (dominantHand !== 'left') return baseLabel;
  const mirrored = baseLabel
    .replace(/\b([UDFB]{1,2})([RL])\b/g, (_m, prefix: string, side: string) =>
      `${prefix}${side === 'R' ? 'L' : 'R'}`,
    )
    .replace(/\b(back|front|top|bottom|middle)-?(right|left)\b/gi, (_m, v: string, h: string) =>
      `${v}-${h.toLowerCase() === 'right' ? 'left' : 'right'}`,
    );
  return mirrorHandInstructionText(mirrored, 'left');
}

/**
 * Compiles any resolved finger-trick sequence into a single immutable, deterministic
 * timeline shared by both the 3D cube and analytical IK 3D hands.
 */
export function compileFingerTrickTimeline(
  sequence: ResolvedExecutionSequence,
  setupBase = '',
  opts?: {teachingTimeScale?: number},
): CompiledFingerTrickTimeline {
  const scale =
    opts?.teachingTimeScale !== undefined && Number.isFinite(opts.teachingTimeScale) && opts.teachingTimeScale > 0
      ? opts.teachingTimeScale
      : STUDIO_TEACHING_TIME_SCALE;

  const baseTokens = tokenizeMoves(setupBase);
  const baseState = applyMoves(createSolvedCube(), baseTokens);

  const segments: TimelineSegment[] = [];
  let cursorMs = 0;
  let runningState = baseState;
  let moveIdx = 0;
  let regripCount = 0;

  for (let i = 0; i < sequence.steps.length; i++) {
    const step = sequence.steps[i];
    const stepIsRegrip = isRegripStep(step);

    if (stepIsRegrip) {
      const rawDur = step.regrip?.durationMs ?? 250;
      const dur = Math.max(240, Math.round(rawDur * scale));
      regripCount += 1;
      segments.push({
        index: segments.length,
        kind: 'regrip',
        stepIndex: i,
        step,
        moveIndexBefore: moveIdx,
        moveIndexAfter: moveIdx,
        startMs: cursorMs,
        endMs: cursorMs + dur,
        durationMs: dur,
        easing: 'regrip',
        phases: DEFAULT_MOVE_PHASE_FRACTIONS,
        parsedMove: null,
        targetRad: 0,
        contactPoint3D: [0, 0, 1.5],
        contactNormal3D: [0, 0, 1],
        contactLabel: 'Re-seat grip clear of cube',
        cubeStateBefore: runningState,
        cubeStateAfter: runningState,
      });
      cursorMs += dur;
      continue;
    }

    const timing = resolveTechniqueTiming(step.technique, step.move);
    const rawMoveDur = timing.durationMs + timing.preloadMs;
    const dur = Math.max(240, Math.round(rawMoveDur * scale));
    const normMove = step.move.replace(/[′’`]/g, "'");
    const parsedMove = parseMove(normMove);
    const targetRad = parsedMove ? THREE.MathUtils.degToRad(parsedMove.degrees) : 0;
    const nextState = parsedMove ? applyMove(runningState, normMove) : runningState;
    const gripBefore = GRIP_BY_ID[step.gripBefore] ?? GRIP_BY_ID.home;
    const contactPoint3D = resolveContactPoint3D(step.technique, gripBefore, step.move);
    const contactNormal3D = resolveStickerNormal3D(contactPoint3D);
    const contactLabel = describeContactPoint(step.move, step.hand, step.finger, contactPoint3D, 'right');

    segments.push({
      index: segments.length,
      kind: 'move',
      stepIndex: i,
      step,
      moveIndexBefore: moveIdx,
      moveIndexAfter: moveIdx + 1,
      startMs: cursorMs,
      endMs: cursorMs + dur,
      durationMs: dur,
      easing: timing.easing,
      phases: DEFAULT_MOVE_PHASE_FRACTIONS,
      parsedMove,
      targetRad,
      contactPoint3D,
      contactNormal3D,
      contactLabel,
      cubeStateBefore: runningState,
      cubeStateAfter: nextState,
    });
    runningState = nextState;
    moveIdx += 1;
    cursorMs += dur;
  }

  return {
    algorithm: sequence.algorithm,
    normalizedAlg: sequence.normalizedAlg,
    sequence,
    setupBase,
    baseState,
    finalState: runningState,
    segments,
    totalMs: cursorMs,
    moveCount: moveIdx,
    regripCount,
  };
}

/**
 * Pure deterministic sampler mapping any timestamp `tMs` onto exact cube state,
 * active layer rotation angle, sticker contact metadata, hand-pose weights, and coaching stage.
 * Bit-identical whether playing forward, playing in reverse, or scrubbing arbitrarily.
 */
export function sampleTimelineAt(
  timeline: CompiledFingerTrickTimeline,
  rawTMs: number,
  opts?: {reducedMotion?: boolean},
): TimelineFrameSample {
  const {segments, totalMs} = timeline;
  if (segments.length === 0 || totalMs <= 0) {
    return {
      tMs: 0,
      normalizedT: 0,
      segmentIndex: -1,
      segment: null,
      stepIndex: 0,
      step: null,
      segmentProgress: 0,
      phase: 'idle',
      phaseProgress: 0,
      forceProgress: 0,
      cubeState: timeline.baseState,
      activeMove: null,
      contactPoint3D: null,
      contactNormal3D: null,
      contactLabel: '',
      gripBefore: 'home',
      gripAfter: 'home',
      gripBlend: 0,
      activeHand: null,
      activeFinger: null,
      regripLift: 0,
      highlightStrength: 0,
      completed: true,
    };
  }

  const tMs = clamp(rawTMs, 0, totalMs);
  const normalizedT = clamp01(tMs / totalMs);
  const completed = tMs >= totalMs;

  let lo = 0;
  let hi = segments.length - 1;
  let segIdx = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segments[mid];
    if (tMs < s.startMs) {
      hi = mid - 1;
    } else if (tMs >= s.endMs && mid < segments.length - 1) {
      lo = mid + 1;
    } else {
      segIdx = mid;
      break;
    }
  }

  const segment = segments[segIdx];
  const segU = segment.durationMs > 0 ? clamp01((tMs - segment.startMs) / segment.durationMs) : 1;
  const reducedMotion = Boolean(opts?.reducedMotion);

  if (segment.kind === 'regrip') {
    const profile = evaluateRegripProfile(segU);
    return {
      tMs,
      normalizedT,
      segmentIndex: segIdx,
      segment,
      stepIndex: segment.stepIndex,
      step: segment.step,
      segmentProgress: segU,
      phase: 'regrip',
      phaseProgress: segU,
      forceProgress: 0,
      cubeState: segment.cubeStateBefore,
      activeMove: null,
      contactPoint3D: null,
      contactNormal3D: null,
      contactLabel: segment.contactLabel,
      gripBefore: segment.step.regrip?.fromGripId ?? segment.step.gripBefore,
      gripAfter: segment.step.regrip?.toGripId ?? segment.step.gripAfter,
      gripBlend: reducedMotion ? (segU >= 0.5 ? 1 : 0) : profile.progress,
      activeHand: 'both',
      activeFinger: 'wrist',
      regripLift: reducedMotion ? 0 : profile.liftAmount,
      highlightStrength: 0.72,
      completed,
    };
  }

  const {approachEnd, contactEnd, forceEnd, turnEnd, releaseEnd} = segment.phases;

  if (tMs === 0) {
    return {
      tMs: 0,
      normalizedT: 0,
      segmentIndex: 0,
      segment,
      stepIndex: segment.stepIndex,
      step: segment.step,
      segmentProgress: 0,
      phase: 'idle',
      phaseProgress: 0,
      forceProgress: 0,
      cubeState: segment.cubeStateBefore,
      activeMove: null,
      contactPoint3D: segment.contactPoint3D,
      contactNormal3D: segment.contactNormal3D,
      contactLabel: segment.contactLabel,
      gripBefore: segment.step.gripBefore,
      gripAfter: segment.step.gripAfter,
      gripBlend: 0,
      activeHand: segment.step.hand,
      activeFinger: segment.step.finger,
      secondaryFinger: segment.step.technique.secondaryFinger,
      regripLift: 0,
      highlightStrength: 0.6,
      completed: false,
    };
  }

  if (completed) {
    return {
      tMs: totalMs,
      normalizedT: 1,
      segmentIndex: segIdx,
      segment,
      stepIndex: segment.stepIndex,
      step: segment.step,
      segmentProgress: 1,
      phase: 'return',
      phaseProgress: 1,
      forceProgress: 0,
      cubeState: segment.cubeStateAfter,
      activeMove: null,
      contactPoint3D: segment.contactPoint3D,
      contactNormal3D: segment.contactNormal3D,
      contactLabel: segment.contactLabel,
      gripBefore: segment.step.gripBefore,
      gripAfter: segment.step.gripAfter,
      gripBlend: 1,
      activeHand: segment.step.hand,
      activeFinger: segment.step.finger,
      secondaryFinger: segment.step.technique.secondaryFinger,
      regripLift: 0,
      highlightStrength: 0.25,
      completed: true,
    };
  }

  if (reducedMotion) {
    const pastTurn = segU >= 0.5;
    return {
      tMs,
      normalizedT,
      segmentIndex: segIdx,
      segment,
      stepIndex: segment.stepIndex,
      step: segment.step,
      segmentProgress: segU,
      phase: pastTurn ? 'return' : 'contact',
      phaseProgress: pastTurn ? (segU - 0.5) * 2 : segU * 2,
      forceProgress: pastTurn ? 0 : 1,
      cubeState: pastTurn ? segment.cubeStateAfter : segment.cubeStateBefore,
      activeMove: null,
      contactPoint3D: segment.contactPoint3D,
      contactNormal3D: segment.contactNormal3D,
      contactLabel: segment.contactLabel,
      gripBefore: segment.step.gripBefore,
      gripAfter: segment.step.gripAfter,
      gripBlend: pastTurn ? 1 : 0,
      activeHand: segment.step.hand,
      activeFinger: segment.step.finger,
      secondaryFinger: segment.step.technique.secondaryFinger,
      regripLift: 0,
      highlightStrength: 0.85,
      completed: false,
    };
  }

  let phase: StudioTimelinePhase;
  let phaseProgress: number;
  let forceProgress = 0;
  let cubeState = segment.cubeStateBefore;
  let activeMove: TimelineActiveMove | null = null;
  let gripBlend = 0;
  let highlightStrength = 0.85;

  if (segU < approachEnd) {
    phase = 'approach';
    phaseProgress = clamp01(segU / Math.max(1e-4, approachEnd));
    gripBlend = 0;
    highlightStrength = 0.55 + 0.35 * phaseProgress;
  } else if (segU < contactEnd) {
    phase = 'contact';
    phaseProgress = clamp01((segU - approachEnd) / Math.max(1e-4, contactEnd - approachEnd));
    gripBlend = 0;
    highlightStrength = 1;
  } else if (segU < forceEnd) {
    phase = 'force';
    phaseProgress = clamp01((segU - contactEnd) / Math.max(1e-4, forceEnd - contactEnd));
    forceProgress = Math.sin(phaseProgress * Math.PI * 0.5);
    gripBlend = 0;
    highlightStrength = 1;
  } else if (segU < turnEnd) {
    phase = 'turn';
    phaseProgress = clamp01((segU - forceEnd) / Math.max(1e-4, turnEnd - forceEnd));
    forceProgress = 1 - phaseProgress * 0.25;
    const eased = evaluateMotionEasing(segment.easing, phaseProgress);
    gripBlend = eased;
    highlightStrength = 1;
    if (segment.parsedMove) {
      activeMove = {
        token: segment.step.move,
        axis: segment.parsedMove.axis,
        layers: segment.parsedMove.layers,
        targetRad: segment.targetRad,
        angleRad: segment.targetRad * eased,
        linearProgress: phaseProgress,
        easedProgress: eased,
      };
    }
  } else if (segU < releaseEnd) {
    phase = 'release';
    phaseProgress = clamp01((segU - turnEnd) / Math.max(1e-4, releaseEnd - turnEnd));
    cubeState = segment.cubeStateAfter;
    gripBlend = 1;
    highlightStrength = 1 - 0.35 * phaseProgress;
  } else {
    phase = 'return';
    phaseProgress = clamp01((segU - releaseEnd) / Math.max(1e-4, 1 - releaseEnd));
    cubeState = segment.cubeStateAfter;
    gripBlend = 1;
    highlightStrength = 0.65 - 0.3 * phaseProgress;
  }

  return {
    tMs,
    normalizedT,
    segmentIndex: segIdx,
    segment,
    stepIndex: segment.stepIndex,
    step: segment.step,
    segmentProgress: segU,
    phase,
    phaseProgress,
    forceProgress,
    cubeState,
    activeMove,
    contactPoint3D: segment.contactPoint3D,
    contactNormal3D: segment.contactNormal3D,
    contactLabel: segment.contactLabel,
    gripBefore: segment.step.gripBefore,
    gripAfter: segment.step.gripAfter,
    gripBlend,
    activeHand: segment.step.hand,
    activeFinger: segment.step.finger,
    secondaryFinger: segment.step.technique.secondaryFinger,
    regripLift: 0,
    highlightStrength,
    completed: false,
  };
}

export function getSegmentStartMsForStep(
  timeline: CompiledFingerTrickTimeline,
  stepIndex: number,
): number {
  const seg = timeline.segments.find(s => s.stepIndex === stepIndex);
  if (seg) return seg.startMs;
  if (stepIndex <= 0) return 0;
  return timeline.totalMs;
}

export function getSegmentAtTimeMs(
  timeline: CompiledFingerTrickTimeline,
  tMs: number,
): TimelineSegment | null {
  return sampleTimelineAt(timeline, tMs).segment;
}

export function formatPhaseLabel(phase: StudioTimelinePhase): string {
  switch (phase) {
    case 'idle':
      return 'Ready';
    case 'approach':
      return 'Preparation';
    case 'contact':
      return 'Contact';
    case 'force':
      return 'Force';
    case 'turn':
      return 'Layer turn';
    case 'release':
      return 'Release';
    case 'return':
      return 'Recovery';
    case 'regrip':
      return 'Regrip';
  }
}

export function formatTimelineClock(ms: number): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0);
  return `${(safe / 1000).toFixed(2)}s`;
}
