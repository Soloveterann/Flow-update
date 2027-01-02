export type SlotName = 'Front Right' | 'Front Left' | 'Back Right' | 'Back Left';

export type FaceId = 'U' | 'R' | 'F' | 'D' | 'L' | 'B';

export type LearnStatus = 'Not Learned' | 'Learning' | 'Learned';

export type PageId = 'home' | 'cases' | 'practice' | 'settings' | 'guide';

export type CasesTabId = 'hub' | 'library' | 'advanced' | 'guide';

export type LearnSortId = 'number' | 'unlearned' | 'learned' | 'category';

export type AdvancedSortId = 'order' | 'unlearned' | 'learned' | 'subgroup';

export type AdvancedSubgroup = 'Trapped Corner' | 'Trapped Edge' | 'Both Pieces Trapped';

export type PracticeOrder = 'fixed' | 'random';

export type PracticeSessionMode = 'all' | 'random' | 'selected';

export type ColorMode = 'light' | 'dark';

export type MaskingMode = 'f2l-focus' | 'dim-ll' | 'full';

export type CrossColor = 'white' | 'yellow' | 'green' | 'blue' | 'red' | 'orange';

export type OperatingMode = 'standard' | 'smart';

export type CoachingActivityKind = 'cross-plus-1' | 'pair-planning' | 'deduction' | 'recall' | 'lesson';

export interface AlgUserMeta {
  favorite?: boolean;
  note?: string;
  comfort?: 1 | 2 | 3 | 4 | 5;
}

export interface CoachingLogEntry {
  id: string;
  kind: CoachingActivityKind;
  at: string;
  success?: boolean;
  paused?: boolean;
  selfRating?: 1 | 2 | 3 | 4 | 5;
  revealed?: boolean;
  detail?: string;
}

export type ThemeGroup = 'original' | 'new';

export type ThemeId =
  | 'studio'
  | 'hardware'
  | 'crimson-velvet'
  | 'digital-nostalgia'
  | 'pitch-obsidian'
  | 'rpg-quest'
  | 'sakura-ink'
  | 'brick-studio';

export type CubeStyle = 'realistic' | 'flat';

export interface SlotAlgorithmData {
  algorithm: string;
  alternatives: string[];
  setup: string;
}

export interface F2LCase {
  case: number;
  name: string;
  group: string;
  slots: Record<SlotName, SlotAlgorithmData>;
}

export interface AdvancedF2LCase {
  id: string;
  name: string;
  subgroup: AdvancedSubgroup;
  slots: Record<SlotName, SlotAlgorithmData>;
}

export interface NotationGroup {
  title: string;
  moves: string[];
  description: string;
}

export interface ThemePalette {
  canvas: string;
  canvasPreviewBg?: string;
  canvasPreviewSize?: string;
  surface: string;
  surfacePreview?: string;
  well: string;
  border: string;
  borderWidth?: string;
  borderStyle?: 'solid' | 'dashed' | 'double';
  text: string;
  accent: string;
  ctaBg: string;
  ctaText: string;
  ctaRadius?: string;
  radius: string;
  shadow?: string;
  titleBar?: string;
  titleBarText?: string;
  fontDisplayPreview?: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  tagline: string;
  group: ThemeGroup;
  defaultMode: ColorMode;
  lockedMode?: ColorMode;
  palettes: Record<ColorMode, ThemePalette>;
}

export interface GlassPreset {
  id: 'off' | 'matte' | 'glass' | 'clear';
  label: string;
  value: number;
}

export interface PracticeSession {
  mode: PracticeSessionMode;
  cases: number[];
  allowedSlots?: SlotName[];
  startedAt: number;
  attempts: number;
  correct: number;
  incorrect: number;
  reveals: number;
  reviewMode: boolean;
  reviewStreaks: Record<string, number>;
  reviewMastered: Record<string, boolean>;
}

export interface SessionSummary {
  mode: PracticeSessionMode;
  cases: number[];
  allowedSlots?: SlotName[];
  attempts: number;
  correct: number;
  incorrect: number;
  reveals: number;
  bestAttemptMs?: number | null;
  ao5Ms?: number | null;
  avgRotations?: number | null;
  rotationlessPct?: number | null;
  startedAt: number;
  completedAt: number;
}

export interface PracticeState {
  caseNo: number;
  slotIndex: number;
  streaks: Record<string, number>;
  mastered: Record<string, boolean>;
  order: PracticeOrder;
  timer: boolean;
  splitTimer: boolean;
  paceEnabled: boolean;
  paceBpm: number;
  randomAuf: boolean;
  strictBlind: boolean;
  solutionLock: boolean;
  recognitionTiming?: boolean;
  startedAt: number | null;
  attemptStarted: number | null;
  assisted: boolean;
  pausedAt: number | null;
  active: boolean;
  paused: boolean;
  session: PracticeSession | null;
  lastSummary: SessionSummary | null;
  pick: number[];
}

export type AttemptResult = 'correct' | 'incorrect' | 'assisted';

export interface HistoryEntry {
  case: number;
  slot: SlotName;
  result: AttemptResult;
  durationMs: number | null;
  recognitionMs?: number | null;
  executionMs?: number | null;
  revealed?: boolean;
  rotations?: number;
  at: string;
}

export type SrsQuality = 1 | 3 | 4 | 5;

export interface SrsCardState {
  reps: number;
  intervalDays: number;
  ease: number;
  dueAt: string;
  lastReviewedAt: string;
}

export type MilestoneId = 'first_mastered' | 'streak_7' | 'all_41_learned' | 'all_164_mastered';

export interface MilestoneDef {
  id: MilestoneId;
  title: string;
  subtitle: string;
  badge: string;
}

export interface RecognitionStats {
  totalAnswered: number;
  totalCorrect: number;
  bestReactionMs: number | null;
  recentReactionsMs: number[];
  caseBestMs: Record<number, number>;
}

export interface AppState {
  training?: import('../training/model').Preferences;
  advancedHistory?: import('../training/model').Trial[];
  collections?: import('../training/model').Collection[];
  notes?: Record<string,string>;
  dailySet?: {date:string;keys:string[];score?:number};
  survivalBest?: number;
  challenges?: {mode:string;at:string;score:number;total:number;ms:number|null}[];

  page: PageId;
  caseNo: number;
  slot: SlotName;
  caseDetail: boolean;
  casesTab: CasesTabId;
  learnGroup: string;
  learnSearch: string;
  learnSort: LearnSortId;
  learnStatus: Record<number, LearnStatus>;
  learnSlots?: Record<string, boolean>;
  advancedDetail: boolean;
  advancedCaseId: string;
  advancedGroup: string;
  advancedSearch: string;
  advancedSort: AdvancedSortId;
  advancedLearnStatus: Record<string, LearnStatus>;
  advancedLearnSlots?: Record<string, boolean>;
  preferred: Record<string, string>;
  custom: Record<string, string[]>;
  practice: PracticeState;
  history: HistoryEntry[];
  srs: Record<string, SrsCardState>;
  recognitionStats: RecognitionStats;
  dailyGoal: number;
  onboardingCompleted: boolean;
  milestonesSeen: MilestoneId[];
  soundFeedback: boolean;
  hapticFeedback: boolean;
  showAdvancedCases?: boolean;
  starterTrackSkipped?: boolean;
  viewState?: SectionViewState;
  attempts: number;
  correct: number;
  incorrect: number;
  reveals: number;
  elapsed: number[];
  completedAt: string | null;
  theme: ThemeId;
  colorMode: ColorMode;
  glassLevel: number;
  crossColor: CrossColor;
  maskingMode: MaskingMode;
  cubeStyle?: CubeStyle;
  cubeInternalsColor?: string;
  cubeMagnetColor?: string;
  schemaVersion?: number;
  operatingMode?: OperatingMode;
  algMeta?: Record<string, AlgUserMeta>;
  coachingLog?: CoachingLogEntry[];
  completedLessons?: string[];
  inspectionEnabled?: boolean;
  favoriteCases?: string[];
  recognitionMode?: boolean;
  advancedReviews?: Record<string, {at: string; missed: boolean; ms: number | null}>;
  recentCases?: RecentCaseEntry[];
  drillBestSpeeds?: Record<string, number>;
  drillTotalReps?: Record<string, number>;
  drillRepsByDay?: Record<string, number>;
  drillPrefs?: DrillPrefs;
  drillQueue?: DrillQueueItem[];
}

export interface DrillPrefs {
  speed: number;
  pushMyLimit: boolean;
  ghostMode?: boolean;
  reviewKeys?: string[];
  loopSets: boolean;
  tickSound: boolean;
}

export interface DrillQueueItem {
  id: string;
  itemKey: string;
  label: string;
  slot: SlotName;
  alg: string;
}

export interface RecentCaseEntry {
  kind: 'core' | 'advanced';
  id: string;
  slot: SlotName;
  viewedAt: string;
}

export interface SectionViewState {
  scrollBySection: Record<string, number>;
  casesLastView?: 'list' | 'detail' | 'advanced-detail';
  compactLayout?: boolean;
}

export type DialogConfig =
  | {
      kind: 'confirm';
      title: string;
      message: string;
      confirmLabel?: string;
      tone?: 'danger' | 'default';
      onConfirm: () => void;
    }
  | {
      kind: 'prompt';
      title: string;
      label: string;
      initialValue: string;
      confirmLabel?: string;
      validate?: (value: string) => string | null;
      onConfirm: (value: string) => void;
    };

export interface ToastState {
  id: number;
  text: string;
  tone: 'neutral' | 'success' | 'error';
}

export interface CubeSequence {
  id: number;
  base: string;
  moves: string[];
  autoPlay?: boolean;
}

export interface MoveTriggerChunk {
  id: string;
  label: string;
  kind: 'sexy' | 'sledge' | 'setup' | 'insert' | 'move';
  moves: string[];
  startIndex: number;
  endIndex: number;
}

export interface StageStepRequest {
  id: number;
  dir: -1 | 1;
}

export interface StageJumpRequest {
  id: number;
  index: number;
}

export interface SlotBadgeInfo {
  label?: string;
  mastered?: boolean;
}

export interface TimingBreakdown {
  recognitionMs?: number;
  executionMs?: number;
}
