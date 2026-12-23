import {
  CURATED_FINGER_TRICK_SEQUENCES,
} from '../data/fingerTrickSequences';
import {
  FINGER_TRICK_LIBRARY,
  GRIP_BY_ID,
  GRIP_TRANSITIONS,
  SOURCE_BY_ID,
  TECHNIQUE_BY_ID,
  getTechniquesForMove,
} from '../data/fingerTricks';
import type {SlotName} from '../types';
import type {
  CuratedSequenceDef,
  ExecutionVariantId,
  FingerId,
  FingerTrickDefinition,
  FingerTrickSource,
  FingerTrickUserPrefs,
  GripId,
  GripTransitionKind,
  HandDominance,
  HandSide,
  MotionVector,
  RegripKind,
  ResolvedExecutionSequence,
  ResolvedExecutionStep,
  SequenceProvenance,
} from '../types/fingerTricks';
import {isValidNotation, tokenizeMoves} from './cube';
import {DEFAULT_REGRIP_DURATION_MS} from './motionProfiles';

const VALID_VARIANTS: ExecutionVariantId[] = [
  'recommended',
  'beginner',
  'advanced',
  'minimal-regrips',
  'right-handed',
  'left-handed',
];

const FINGER_LABELS: Record<FingerId, string> = {
  thumb: 'Thumb',
  index: 'Index',
  middle: 'Middle',
  ring: 'Ring',
  pinky: 'Pinky',
  wrist: 'Wrist',
  forearm: 'Forearm',
};

const HAND_LABELS: Record<HandSide, string> = {
  right: 'Right',
  left: 'Left',
  both: 'Both',
};

const VARIANT_LABELS: Record<ExecutionVariantId, string> = {
  recommended: 'Recommended',
  beginner: 'Beginner',
  advanced: 'Advanced',
  'minimal-regrips': 'Minimal regrips',
  'right-handed': 'Right-handed',
  'left-handed': 'Left-handed',
};

export function formatVariantLabel(variant: ExecutionVariantId): string {
  return VARIANT_LABELS[variant] || 'Recommended';
}

export function formatProvenanceLabel(provenance: SequenceProvenance): string {
  switch (provenance) {
    case 'curated':
      return 'Curated sequence';
    case 'trigger-composed':
      return 'Trigger-composed';
    case 'move-fallback':
      return 'Move-by-move guide';
  }
}

export function formatFingerLabel(hand: HandSide, finger: FingerId, secondaryFinger?: FingerId): string {
  if (hand === 'both') {
    return finger === 'forearm' ? 'Both Forearms' : 'Both Wrists';
  }
  const base = `${HAND_LABELS[hand]} ${FINGER_LABELS[finger]}`;
  return secondaryFinger ? `${base} + ${FINGER_LABELS[secondaryFinger]}` : base;
}

export function getSourcesByIds(sourceIds: string[]): FingerTrickSource[] {
  const seen = new Set<string>();
  const out: FingerTrickSource[] = [];
  for (const id of sourceIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const found = SOURCE_BY_ID[id];
    if (found) out.push(found);
  }
  return out;
}

export function getDefaultFingerTrickPrefs(): FingerTrickUserPrefs {
  return {
    dominantHand: 'right',
    preferredVariantByAlg: {},
    favoriteTechniqueIds: [],
    comfortById: {},
    difficultTransitionsByAlg: {},
    notesById: {},
    completedDrillIds: [],
  };
}

export function sanitizeFingerTrickPrefs(raw: unknown): FingerTrickUserPrefs {
  const defaults = getDefaultFingerTrickPrefs();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const input = raw as Record<string, unknown>;

  const dominantHand: HandDominance = input.dominantHand === 'left' ? 'left' : 'right';

  const preferredVariantByAlg: Record<string, ExecutionVariantId> = {};
  if (input.preferredVariantByAlg && typeof input.preferredVariantByAlg === 'object' && !Array.isArray(input.preferredVariantByAlg)) {
    for (const [k, v] of Object.entries(input.preferredVariantByAlg as Record<string, unknown>)) {
      if (k.trim() && VALID_VARIANTS.includes(v as ExecutionVariantId)) {
        preferredVariantByAlg[k.slice(0, 120)] = v as ExecutionVariantId;
      }
    }
  }

  const favoriteTechniqueIds = Array.isArray(input.favoriteTechniqueIds)
    ? Array.from(new Set(input.favoriteTechniqueIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))).slice(0, 300)
    : [];

  const comfortById: Record<string, 1 | 2 | 3 | 4 | 5> = {};
  if (input.comfortById && typeof input.comfortById === 'object' && !Array.isArray(input.comfortById)) {
    for (const [k, v] of Object.entries(input.comfortById as Record<string, unknown>)) {
      if (k.trim() && typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5) {
        comfortById[k.slice(0, 120)] = v as 1 | 2 | 3 | 4 | 5;
      }
    }
  }

  const difficultTransitionsByAlg: Record<string, string[]> = {};
  if (input.difficultTransitionsByAlg && typeof input.difficultTransitionsByAlg === 'object' && !Array.isArray(input.difficultTransitionsByAlg)) {
    for (const [k, v] of Object.entries(input.difficultTransitionsByAlg as Record<string, unknown>)) {
      if (!k.trim() || !Array.isArray(v)) continue;
      const list = Array.from(
        new Set(v.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map(s => s.slice(0, 40))),
      ).slice(0, 30);
      if (list.length > 0) difficultTransitionsByAlg[k.slice(0, 120)] = list;
    }
  }

  const notesById: Record<string, string> = {};
  if (input.notesById && typeof input.notesById === 'object' && !Array.isArray(input.notesById)) {
    for (const [k, v] of Object.entries(input.notesById as Record<string, unknown>)) {
      if (k.trim() && typeof v === 'string' && v.trim()) {
        notesById[k.slice(0, 120)] = v.slice(0, 500);
      }
    }
  }

  const completedDrillIds = Array.isArray(input.completedDrillIds)
    ? Array.from(new Set(input.completedDrillIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))).slice(0, 100)
    : [];

  return {
    dominantHand,
    preferredVariantByAlg,
    favoriteTechniqueIds,
    comfortById,
    difficultTransitionsByAlg,
    notesById,
    completedDrillIds,
  };
}

/**
 * Normalizes spacing/apostrophes/aliases strictly for dictionary lookup.
 * Never mutates the original algorithm displayed to the user or executed on the cube.
 */
export function normalizeAlgForLookup(alg: string): string {
  return String(alg || '')
    .replace(/[′’`]/g, "'")
    .replace(/\bRw/g, 'r')
    .replace(/\bLw/g, 'l')
    .replace(/\bFw/g, 'f')
    .replace(/\bUw/g, 'u')
    .replace(/\bDw/g, 'd')
    .replace(/\bBw/g, 'b')
    .replace(/\(/g, ' ')
    .replace(/\)/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(tok => tok.replace("2'", '2'))
    .join(' ');
}

function normalizeSingleToken(token: string): string {
  return token
    .replace(/[′’`]/g, "'")
    .replace(/^Rw/, 'r')
    .replace(/^Lw/, 'l')
    .replace(/^Fw/, 'f')
    .replace(/^Uw/, 'u')
    .replace(/^Dw/, 'd')
    .replace(/^Bw/, 'b')
    .replace("2'", '2');
}

function pickFallbackTechnique(token: string, dominantHand: HandDominance): FingerTrickDefinition | null {
  const candidates = getTechniquesForMove(normalizeSingleToken(token));
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  // Prefer dominant-hand match when a move has symmetrical options (e.g. U2 / F / F')
  const handMatch = candidates.find(c => c.hand === dominantHand && c.isPrimaryForMove);
  if (handMatch) return handMatch;
  const anyPrimary = candidates.find(c => c.isPrimaryForMove);
  if (dominantHand === 'left') {
    const leftAlt = candidates.find(c => c.hand === 'left');
    // For U and U' keep natural alternating flicks (U -> right index, U' -> left index)
    if (normalizeSingleToken(token) === 'U' || normalizeSingleToken(token) === "U'") {
      return anyPrimary || candidates[0];
    }
    if (leftAlt) return leftAlt;
  }
  return anyPrimary || candidates[0];
}

function buildGenericFallbackTechnique(token: string): FingerTrickDefinition {
  return {
    id: `fallback-${normalizeSingleToken(token)}`,
    move: token,
    name: `Turn ${token}`,
    category: 'Upper',
    hand: 'both',
    finger: 'wrist',
    startGrip: 'home',
    endGrip: 'home',
    difficulty: 'foundation',
    instructions: `Execute ${token} smoothly while keeping your opposing hand stabilized on the cube.`,
    commonMistakes: ['Over-gripping between turns.'],
    practiceTips: ['Keep wrists relaxed and stay close to neutral home grip.'],
    nextMoveHint: 'Return toward home grip for the following move.',
    sourceIds: ['speedsolving-finger-tricks'],
    motions: {
      front: {start: [180, 150], control: [200, 130], end: [220, 150], contact: [200, 140]},
      side: {start: [180, 150], control: [200, 130], end: [220, 150], contact: [200, 140]},
      top: {start: [180, 150], control: [200, 130], end: [220, 150], contact: [200, 140]},
    },
  };
}

function chooseCuratedSequence(
  normalizedAlg: string,
  variant: ExecutionVariantId | undefined,
  dominantHand: HandDominance,
  slot?: SlotName,
): CuratedSequenceDef | null {
  const matches = CURATED_FINGER_TRICK_SEQUENCES.filter(
    seq => normalizeAlgForLookup(seq.algorithm) === normalizedAlg,
  );
  if (matches.length === 0) return null;

  if (variant) {
    const exactVariant = matches.find(m => m.variant === variant);
    if (exactVariant) return exactVariant;
  }

  // Prefer slot match, then dominant-hand preference, then 'recommended'
  if (slot) {
    const slotMatch = matches.find(m => m.slot === slot);
    if (slotMatch && (!variant || slotMatch.variant === variant)) return slotMatch;
  }
  const handMatch = matches.find(m => m.dominantHand === dominantHand);
  if (handMatch && variant === (dominantHand === 'left' ? 'left-handed' : 'right-handed')) {
    return handMatch;
  }
  return matches.find(m => m.variant === 'recommended') || matches[0];
}

export function getAvailableVariants(alg: string, dominantHand: HandDominance = 'right'): ExecutionVariantId[] {
  const norm = normalizeAlgForLookup(alg);
  const curated = CURATED_FINGER_TRICK_SEQUENCES.filter(
    seq => normalizeAlgForLookup(seq.algorithm) === norm,
  );
  const set = new Set<ExecutionVariantId>();
  for (const seq of curated) set.add(seq.variant);
  if (set.size === 0) {
    set.add('recommended');
    set.add(dominantHand === 'left' ? 'left-handed' : 'right-handed');
  }
  return Array.from(set);
}

export function getCuratedVariantsForAlg(alg: string): CuratedSequenceDef[] {
  const norm = normalizeAlgForLookup(alg);
  return CURATED_FINGER_TRICK_SEQUENCES.filter(seq => normalizeAlgForLookup(seq.algorithm) === norm);
}

export const GRIP_TRANSITION_COSTS: Record<GripTransitionKind, number> = {
  none: 0,
  'follow-through': 0,
  'regrip-avoidable': 1,
  'regrip-necessary': 100,
};

export function isRegripStep(step: Pick<ResolvedExecutionStep, 'regrip'> | null | undefined): boolean {
  return Boolean(step?.regrip);
}

export function mapTransitionToRegripKind(kind: GripTransitionKind): RegripKind {
  switch (kind) {
    case 'none':
    case 'follow-through':
      return 'none';
    case 'regrip-avoidable':
      return 'avoidable';
    case 'regrip-necessary':
      return 'necessary';
  }
}

/**
 * Classifies the directed transition from `fromGripId` to `toGripId`:
 * 1. Direct lookup in `graph` (defaults to explicit 64-edge `GRIP_TRANSITIONS`).
 * 2. If missing, runs Dijkstra's cost-aware search across directed edges using
 *    `GRIP_TRANSITION_COSTS` (preferring lowest regrip severity/cost over hop count).
 * 3. If grip IDs are missing/invalid or no path exists, returns conservative
 *    documented fallback `'regrip-necessary'`.
 */
export function classifyGripTransition(
  fromGripId: GripId | string | null | undefined,
  toGripId: GripId | string | null | undefined,
  graph: Record<string, GripTransitionKind> = GRIP_TRANSITIONS,
): GripTransitionKind {
  if (!fromGripId || !toGripId) return 'regrip-necessary';
  if (fromGripId === toGripId) return 'none';

  const directKey = `${fromGripId}->${toGripId}`;
  if (Object.prototype.hasOwnProperty.call(graph, directKey)) {
    const direct = graph[directKey];
    if (direct && Object.prototype.hasOwnProperty.call(GRIP_TRANSITION_COSTS, direct)) {
      return direct;
    }
  }

  // Build directed adjacency list from graph entries (cycle-safe)
  const adj = new Map<string, Array<{to: string; kind: GripTransitionKind; cost: number}>>();
  for (const [edgeKey, kind] of Object.entries(graph)) {
    const sep = edgeKey.indexOf('->');
    if (sep <= 0 || sep + 2 >= edgeKey.length) continue;
    if (!Object.prototype.hasOwnProperty.call(GRIP_TRANSITION_COSTS, kind)) continue;
    const from = edgeKey.slice(0, sep);
    const to = edgeKey.slice(sep + 2);
    const list = adj.get(from);
    const edge = {to, kind, cost: GRIP_TRANSITION_COSTS[kind]};
    if (list) list.push(edge);
    else adj.set(from, [edge]);
  }

  if (!adj.has(fromGripId)) return 'regrip-necessary';

  // Cost-aware Dijkstra search tracking cumulative regrip cost
  const dist = new Map<string, number>();
  const visited = new Set<string>();
  dist.set(fromGripId, 0);

  while (true) {
    let current: string | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const [node, cost] of dist) {
      if (visited.has(node)) continue;
      if (cost < bestCost) {
        bestCost = cost;
        current = node;
      }
    }
    if (current === null || !Number.isFinite(bestCost)) break;
    if (current === toGripId) {
      if (bestCost === 0) return 'none';
      if (bestCost < GRIP_TRANSITION_COSTS['regrip-necessary']) return 'regrip-avoidable';
      return 'regrip-necessary';
    }
    visited.add(current);
    const neighbors = adj.get(current);
    if (!neighbors) continue;
    for (const edge of neighbors) {
      if (visited.has(edge.to)) continue;
      const nextCost = bestCost + edge.cost;
      const prevBest = dist.get(edge.to) ?? Number.POSITIVE_INFINITY;
      if (nextCost < prevBest) {
        dist.set(edge.to, nextCost);
      }
    }
  }

  // Unreachable destination or unknown transition: conservative documented fallback
  return 'regrip-necessary';
}

export function classifyRegrip(
  prev: {gripAfter: GripId; technique?: FingerTrickDefinition} | null,
  next: FingerTrickDefinition | {startGrip: GripId},
  override?: RegripKind,
): RegripKind {
  if (override) return override;
  if (!prev) return 'none';
  if (prev.gripAfter === next.startGrip) return 'none';
  return mapTransitionToRegripKind(classifyGripTransition(prev.gripAfter, next.startGrip));
}

function createSyntheticRegripStep(
  fromGripId: GripId,
  toGripId: GripId,
  regripKind: Exclude<RegripKind, 'none'>,
  index: number,
  durationMs = DEFAULT_REGRIP_DURATION_MS,
): ResolvedExecutionStep {
  const fromName = GRIP_BY_ID[fromGripId]?.shortName ?? fromGripId;
  const toName = GRIP_BY_ID[toGripId]?.shortName ?? toGripId;
  const safeDuration = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : DEFAULT_REGRIP_DURATION_MS;
  const regripTechnique: FingerTrickDefinition = {
    id: `regrip-${fromGripId}-to-${toGripId}`,
    move: '',
    name: `Regrip (${fromName} → ${toName})`,
    category: 'Rotations',
    hand: 'both',
    finger: 'wrist',
    startGrip: fromGripId,
    endGrip: toGripId,
    difficulty: 'foundation',
    instructions: `Lift lightly and shift hands from ${fromName} into ${toName} grip without turning the cube.`,
    commonMistakes: ['Holding too tightly and tilting the cube while repositioning.'],
    practiceTips: ['Keep the lift compact so your eyes stay locked on the active F2L pair.'],
    nextMoveHint: `Ready in ${toName} grip for the next turn.`,
    sourceIds: ['cubeskills-feliks', 'speedsolving-finger-tricks'],
    motions: {
      front: {start: [200, 150], control: [200, 140], end: [200, 150], contact: [200, 150]},
      side: {start: [200, 150], control: [200, 140], end: [200, 150], contact: [200, 150]},
      top: {start: [200, 150], control: [200, 140], end: [200, 150], contact: [200, 150]},
    },
    timing: {
      durationMs: safeDuration,
      easing: 'regrip',
      preloadMs: 0,
      recoilPx: 0,
    },
  };

  return {
    index,
    move: '',
    technique: regripTechnique,
    hand: 'both',
    finger: 'wrist',
    gripBefore: fromGripId,
    gripAfter: toGripId,
    regripKind,
    nextMovePrep: `Settle into ${toName} grip before turning.`,
    note:
      regripKind === 'necessary'
        ? `Regrip required: shift hands from ${fromName} to ${toName} grip while keeping the cube still.`
        : `Avoidable regrip: shift hands from ${fromName} to ${toName} grip. An alternative sequence or grip prep may eliminate this pause.`,
    sourceKind: 'fallback',
    regrip: {
      fromGripId,
      toGripId,
      durationMs: safeDuration,
    },
  };
}

// Pre-sorted longest-first trigger table for greedy trigger-composed resolution
const TRIGGER_TABLE: Array<{tokens: string[]; seq: CuratedSequenceDef}> = CURATED_FINGER_TRICK_SEQUENCES
  .filter(seq => seq.variant === 'recommended')
  .map(seq => ({tokens: tokenizeMoves(normalizeAlgForLookup(seq.algorithm)), seq}))
  .filter(entry => entry.tokens.length >= 2)
  .sort((a, b) => b.tokens.length - a.tokens.length);

export function computeMetrics(steps: ResolvedExecutionStep[]) {
  let regripCount = 0;
  let necessaryRegrips = 0;
  let avoidableRegrips = 0;
  let handAlternations = 0;
  let moveCount = 0;
  const hasSyntheticRegrips = steps.some(isRegripStep);

  let prevMoveStep: ResolvedExecutionStep | null = null;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (isRegripStep(step)) {
      if (step.regripKind !== 'none') {
        regripCount += 1;
        if (step.regripKind === 'necessary') necessaryRegrips += 1;
        else avoidableRegrips += 1;
      }
      continue;
    }

    moveCount += 1;
    // Avoid double counting: when synthetic regrip steps are present, count only the synthetic steps.
    if (!hasSyntheticRegrips && step.regripKind !== 'none') {
      regripCount += 1;
      if (step.regripKind === 'necessary') necessaryRegrips += 1;
      else avoidableRegrips += 1;
    }
    if (prevMoveStep) {
      if (prevMoveStep.hand !== 'both' && step.hand !== 'both' && prevMoveStep.hand !== step.hand) {
        handAlternations += 1;
      }
    }
    prevMoveStep = step;
  }
  return {regripCount, necessaryRegrips, avoidableRegrips, handAlternations, moveCount};
}

function collectSourceIds(steps: ResolvedExecutionStep[], extra: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of extra) {
    if (SOURCE_BY_ID[id] && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  for (const s of steps) {
    for (const id of s.technique.sourceIds) {
      if (SOURCE_BY_ID[id] && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

export function resolveExecutionSequence(
  alg: string,
  opts: {
    variant?: ExecutionVariantId;
    dominantHand?: HandDominance;
    slot?: SlotName;
    /** When true (default), inserts explicit synthetic regrip steps for necessary/avoidable transitions */
    enhancedRealism?: boolean;
  } = {},
): ResolvedExecutionSequence {
  const enhancedRealism = opts.enhancedRealism ?? true;
  const dominantHand: HandDominance = opts.dominantHand === 'left' ? 'left' : 'right';
  const normalizedAlg = normalizeAlgForLookup(alg);
  const displayTokens = tokenizeMoves(alg.replace(/[′’`]/g, "'"));
  const normTokens = displayTokens.map(normalizeSingleToken);
  const notationValid = isValidNotation(normalizedAlg);
  const unmatchedMoves: string[] = [];

  const appendMoveStep = (
    steps: ResolvedExecutionStep[],
    move: string,
    tech: FingerTrickDefinition,
    meta: {
      nextMovePrep: string;
      note: string;
      sourceKind: 'curated' | 'trigger' | 'fallback';
      regripOverride?: RegripKind;
    },
  ) => {
    const prev = steps.length > 0 ? steps[steps.length - 1] : null;
    const rawRegripKind = classifyRegrip(prev, tech, meta.regripOverride);
    const shouldInsertRegrip =
      enhancedRealism &&
      prev !== null &&
      !isRegripStep(prev) &&
      (rawRegripKind === 'necessary' || rawRegripKind === 'avoidable');

    if (shouldInsertRegrip) {
      const regripStep = createSyntheticRegripStep(
        prev.gripAfter,
        tech.startGrip,
        rawRegripKind,
        steps.length,
        DEFAULT_REGRIP_DURATION_MS,
      );
      regripStep.sourceKind = meta.sourceKind;
      steps.push(regripStep);
    }

    steps.push({
      index: steps.length,
      move,
      technique: tech,
      hand: tech.hand,
      finger: tech.finger,
      gripBefore: shouldInsertRegrip ? tech.startGrip : prev ? prev.gripAfter : tech.startGrip,
      gripAfter: tech.endGrip,
      // When a synthetic regrip step precedes this move, the regrip is owned by that step (no double-counting).
      regripKind: shouldInsertRegrip ? 'none' : rawRegripKind,
      nextMovePrep: meta.nextMovePrep,
      note: meta.note,
      sourceKind: meta.sourceKind,
    });
  };

  // 1. Exact curated match
  const curated = chooseCuratedSequence(normalizedAlg, opts.variant, dominantHand, opts.slot);
  if (curated) {
    const steps: ResolvedExecutionStep[] = [];
    for (let i = 0; i < curated.steps.length; i++) {
      const spec = curated.steps[i];
      const tech = TECHNIQUE_BY_ID[spec.techniqueId] || pickFallbackTechnique(spec.move, dominantHand) || buildGenericFallbackTechnique(spec.move);
      appendMoveStep(steps, displayTokens[i] ?? spec.move, tech, {
        nextMovePrep: spec.nextMovePrep ?? tech.nextMoveHint,
        note: spec.note ?? tech.instructions,
        sourceKind: 'curated',
        regripOverride: spec.regripOverride,
      });
    }
    return {
      algorithm: alg,
      normalizedAlg,
      variant: curated.variant,
      provenance: 'curated',
      sequenceName: curated.name,
      whyRecommended: curated.whyRecommended,
      steps,
      ...computeMetrics(steps),
      notationValid,
      unmatchedMoves,
      sourceIds: collectSourceIds(steps, curated.sourceIds),
    };
  }

  // 2. Greedy trigger-composed match + 3. Single-move fallback
  const steps: ResolvedExecutionStep[] = [];
  let matchedTriggerCount = 0;
  let i = 0;
  const preferredSide: HandDominance =
    opts.variant === 'left-handed' ? 'left' : opts.variant === 'right-handed' ? 'right' : dominantHand;

  while (i < normTokens.length) {
    let matched: (typeof TRIGGER_TABLE)[number] | null = null;
    for (const candidate of TRIGGER_TABLE) {
      if (candidate.tokens.length <= normTokens.length - i) {
        let allEqual = true;
        for (let k = 0; k < candidate.tokens.length; k++) {
          if (candidate.tokens[k] !== normTokens[i + k]) {
            allEqual = false;
            break;
          }
        }
        if (allEqual) {
          matched = candidate;
          break;
        }
      }
    }

    if (matched) {
      matchedTriggerCount += 1;
      for (let k = 0; k < matched.seq.steps.length; k++) {
        const spec = matched.seq.steps[k];
        const tech = TECHNIQUE_BY_ID[spec.techniqueId] || pickFallbackTechnique(spec.move, preferredSide) || buildGenericFallbackTechnique(spec.move);
        appendMoveStep(steps, displayTokens[i + k] ?? spec.move, tech, {
          nextMovePrep: spec.nextMovePrep ?? tech.nextMoveHint,
          note: spec.note ?? tech.instructions,
          sourceKind: 'trigger',
          regripOverride: spec.regripOverride,
        });
      }
      i += matched.tokens.length;
    } else {
      const moveTok = displayTokens[i];
      const tech = pickFallbackTechnique(moveTok, preferredSide);
      if (!tech) unmatchedMoves.push(moveTok);
      const resolvedTech = tech || buildGenericFallbackTechnique(moveTok);
      appendMoveStep(steps, moveTok, resolvedTech, {
        nextMovePrep: resolvedTech.nextMoveHint,
        note: resolvedTech.instructions,
        sourceKind: 'fallback',
      });
      i += 1;
    }
  }

  const provenance: SequenceProvenance = matchedTriggerCount > 0 ? 'trigger-composed' : 'move-fallback';
  const metrics = computeMetrics(steps);

  return {
    algorithm: alg,
    normalizedAlg,
    variant: opts.variant || (preferredSide === 'left' ? 'left-handed' : 'recommended'),
    provenance,
    sequenceName: provenance === 'trigger-composed' ? 'Trigger-Composed Breakdown' : 'Move-by-Move Guide',
    whyRecommended:
      provenance === 'trigger-composed'
        ? `Built automatically by pairing recognized trigger blocks with foundational move techniques (${metrics.regripCount} regrip${metrics.regripCount === 1 ? '' : 's'} detected).`
        : 'Mapped move-by-move using foundational grip and finger-trick rules. Customize comfort notes or compare alternatives anytime.',
    steps,
    ...metrics,
    notationValid,
    unmatchedMoves,
    sourceIds: collectSourceIds(steps),
  };
}

/** Convenience helper validating every grip ID referenced in the library. */
export function getGripName(gripId: GripId): string {
  return GRIP_BY_ID[gripId]?.name ?? 'Home Grip';
}

export function getLibraryCategories() {
  return Array.from(new Set(FINGER_TRICK_LIBRARY.map(t => t.category)));
}

export function clampTurnProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.min(1, Math.max(0, progress));
}

export function computeTurnProgress(currentRad: number, targetRad: number): number {
  if (!Number.isFinite(currentRad) || !Number.isFinite(targetRad) || targetRad === 0) {
    return 0;
  }
  return clampTurnProgress(Math.abs(currentRad / targetRad));
}

export function quadPoint(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  t: number,
): [number, number] {
  const mt = 1 - t;
  return [
    mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0],
    mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1],
  ];
}

export function computeLegacyMovePhaseT(movePhase: number): number {
  const safePhase = Number.isFinite(movePhase) ? movePhase : 0;
  const activeT =
    safePhase <= 0
      ? 0.1
      : safePhase < 0.18
        ? 0.1 * (1 - safePhase / 0.18)
        : safePhase < 0.78
          ? (safePhase - 0.18) / 0.6
          : 1;
  return 1 - (1 - activeT) ** 2;
}

export interface FingertipProgressOptions {
  turnProgress?: number | null;
  movePhase: number;
  enhancedRealism?: boolean;
  reducedMotion?: boolean;
}

export function computeFingertipProgressT({
  turnProgress,
  movePhase,
  enhancedRealism = true,
  reducedMotion = false,
}: FingertipProgressOptions): number {
  if (reducedMotion) return 0.45;
  const hasRealProgress =
    enhancedRealism && typeof turnProgress === 'number' && Number.isFinite(turnProgress);
  if (hasRealProgress) {
    return clampTurnProgress(turnProgress);
  }
  return computeLegacyMovePhaseT(movePhase);
}

export interface FingertipGeometry {
  progressT: number;
  fingerPos: [number, number];
  wristShift: [number, number];
  usingRealProgress: boolean;
}

export function computeFingertipGeometry(
  motion: MotionVector,
  options: FingertipProgressOptions,
): FingertipGeometry {
  const enhancedRealism = options.enhancedRealism ?? true;
  const usingRealProgress =
    !options.reducedMotion &&
    enhancedRealism &&
    typeof options.turnProgress === 'number' &&
    Number.isFinite(options.turnProgress);
  const progressT = computeFingertipProgressT(options);
  const fingerPos = quadPoint(motion.start, motion.control, motion.end, progressT);
  const wristShift: [number, number] = [
    (fingerPos[0] - motion.start[0]) * 0.22,
    (fingerPos[1] - motion.start[1]) * 0.22,
  ];
  return {progressT, fingerPos, wristShift, usingRealProgress};
}

