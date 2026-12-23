import type {SlotName} from './index';

export type HandDominance = 'right' | 'left';

export type HandSide = 'right' | 'left' | 'both';

export type FingerId = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky' | 'wrist' | 'forearm';

export type GripId =
  | 'home'
  | 'home-front-thumb-up'
  | 'home-front-thumb-down'
  | 'front-push'
  | 'back-slot-right'
  | 'back-slot-left'
  | 'slice-m'
  | 'regrip-neutral';

export type FingerTrickCategory =
  | 'Upper'
  | 'Right'
  | 'Left'
  | 'Front'
  | 'Bottom'
  | 'Back'
  | 'Slices'
  | 'Rotations';

export type FingerTrickDifficulty = 'foundation' | 'intermediate' | 'advanced';

export type ExecutionVariantId =
  | 'recommended'
  | 'beginner'
  | 'advanced'
  | 'minimal-regrips'
  | 'right-handed'
  | 'left-handed';

export type SequenceProvenance = 'curated' | 'trigger-composed' | 'move-fallback';

export type RegripKind = 'none' | 'necessary' | 'avoidable';

export type GripTransitionKind =
  | 'none'
  | 'follow-through'
  | 'regrip-necessary'
  | 'regrip-avoidable';

export type StudioCameraView = 'front' | 'side' | 'top';

export type MotionEasingKind = 'flick' | 'wrist' | 'double' | 'regrip';

export interface FingerTrickTiming {
  /** Realistic single-move execution duration in milliseconds at 1x speed */
  durationMs: number;
  /** Physical motion profile used to drive the turn and finger animation */
  easing: MotionEasingKind;
  /** Optional pre-turn approach duration in milliseconds */
  preloadMs?: number;
  /** Optional subtle post-turn release/recoil distance in viewBox pixels */
  recoilPx?: number;
}

export interface FingerTrickSource {
  id: string;
  author: string;
  title: string;
  url: string;
  notes: string;
}

export type FingerDepth = 'front' | 'back';

export interface GripAnchorPos {
  thumb: [number, number];
  index: [number, number];
  middle: [number, number];
  ring: [number, number];
  pinky: [number, number];
}

export type GripAnchorDepthMap = Partial<Record<keyof GripAnchorPos, FingerDepth>>;

export interface GripDefinition {
  id: GripId;
  name: string;
  shortName: string;
  description: string;
  whenToUse: string;
  fingerPlacement: {
    right: string;
    left: string;
  };
  nextMoveAdvantage: string;
  sourceIds: string[];
  /** Normalized SVG viewBox (0..400 x 0..300) rest anchor positions for Front view */
  frontAnchors: {
    right: GripAnchorPos;
    left: GripAnchorPos;
  };
  /** Optional per-hand per-finger depth layering ('front' | 'back'); missing entries default to 'front' */
  frontAnchorDepth?: {
    right?: GripAnchorDepthMap;
    left?: GripAnchorDepthMap;
  };
  /** Optional grip-specific 3D contact point overrides keyed by technique ID or move token */
  contactPointOverrides?: Partial<Record<string, [number, number, number]>>;
}

export interface MotionVector {
  /** Normalized SVG coordinates (viewBox 400 x 300) */
  start: [number, number];
  control: [number, number];
  end: [number, number];
  contact: [number, number];
}

export interface CubeProjectionSnapshot {
  /** World-space camera position matching the 3D cube renderer */
  cameraPos: [number, number, number];
  /** World-space camera look-at target matching the 3D cube renderer */
  lookAt: [number, number, number];
  /** Vertical field of view in degrees */
  fovDeg: number;
  near: number;
  far: number;
  /** Rendered stage viewport dimensions in CSS pixels */
  width: number;
  height: number;
  /** Uniform cube scale factor (defaults to 1) */
  cubeScale?: number;
  /** Optional orbit angles that produced this camera pose */
  orbit?: {theta: number; phi: number};
}

export interface FingerTrickDefinition {
  id: string;
  move: string;
  name: string;
  category: FingerTrickCategory;
  hand: HandSide;
  finger: FingerId;
  secondaryFinger?: FingerId;
  startGrip: GripId;
  endGrip: GripId;
  difficulty: FingerTrickDifficulty;
  instructions: string;
  commonMistakes: string[];
  practiceTips: string[];
  nextMoveHint: string;
  sourceIds: string[];
  isPrimaryForMove?: boolean;
  /** Motion paths for the active finger per preset camera view (offline fallback) */
  motions: Record<StudioCameraView, MotionVector>;
  /** Optional explicit 3D contact point in cube-local space (outer faces at +/-1.5, slices at 0) */
  contactPoint3D?: [number, number, number];
  /** Optional human-readable contact location label (e.g. "UBR", "DBR", "DB") */
  contactLabel?: string;
  /** Optional per-grip 3D contact point overrides */
  gripContactPoints?: Partial<Record<GripId, [number, number, number]>>;
  /** Optional realistic timing and motion profile metadata */
  timing?: FingerTrickTiming;
}

export interface CuratedStepSpec {
  move: string;
  techniqueId: string;
  note?: string;
  nextMovePrep?: string;
  regripOverride?: RegripKind;
}

export interface CuratedSequenceDef {
  id: string;
  name: string;
  algorithm: string;
  slot?: SlotName;
  category: 'trigger' | 'f2l-insert' | 'f2l-case' | 'advanced';
  variant: ExecutionVariantId;
  dominantHand?: HandDominance | 'any';
  provenance: 'curated';
  whyRecommended: string;
  steps: CuratedStepSpec[];
  sourceIds: string[];
}

export interface ResolvedExecutionStep {
  index: number;
  move: string;
  technique: FingerTrickDefinition;
  hand: HandSide;
  finger: FingerId;
  gripBefore: GripId;
  gripAfter: GripId;
  regripKind: RegripKind;
  nextMovePrep: string;
  note: string;
  sourceKind: 'curated' | 'trigger' | 'fallback';
  /** Present on explicit synthetic regrip steps inserted between incompatible moves */
  regrip?: {
    fromGripId: GripId;
    toGripId: GripId;
    durationMs: number;
  };
}

export interface ResolvedExecutionSequence {
  algorithm: string;
  normalizedAlg: string;
  variant: ExecutionVariantId;
  provenance: SequenceProvenance;
  sequenceName: string;
  whyRecommended: string;
  steps: ResolvedExecutionStep[];
  regripCount: number;
  necessaryRegrips: number;
  avoidableRegrips: number;
  handAlternations: number;
  notationValid: boolean;
  unmatchedMoves: string[];
  sourceIds: string[];
  /** Count of actual cube moves excluding synthetic regrip steps */
  moveCount?: number;
}

export interface FingerTrickDrill {
  id: string;
  title: string;
  category: string;
  difficulty: FingerTrickDifficulty;
  focus: string;
  sequence: string;
  suggestedBpm: number;
  targetReps: string;
  instructions: string[];
  commonErrors: string[];
  sourceIds: string[];
}

export interface FingerTrickUserPrefs {
  dominantHand: HandDominance;
  preferredVariantByAlg: Record<string, ExecutionVariantId>;
  favoriteTechniqueIds: string[];
  comfortById: Record<string, 1 | 2 | 3 | 4 | 5>;
  difficultTransitionsByAlg: Record<string, string[]>;
  notesById: Record<string, string>;
  completedDrillIds: string[];
}
