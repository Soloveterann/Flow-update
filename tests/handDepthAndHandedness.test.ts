import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach, describe, expect, it} from 'vitest';
import {FingerTrickStage} from '../src/components/fingerTricks/FingerTrickStage';
import {FINGER_TRICK_LIBRARY, GRIP_BY_ID, GRIP_DEFINITIONS, GRIP_TRANSITIONS} from '../src/data/fingerTricks';
import {applyMoves, createSolvedCube} from '../src/domain/cube';
import {
  getDefaultFingerTrickPrefs,
  isRegripStep,
  resolveExecutionSequence,
} from '../src/domain/fingerTricks';
import {
  ALL_ANATOMY_FINGERS,
  DEPTH_HYSTERESIS_BAND,
  REGRIP_GHOST_MAX_OPACITY,
  VIEWBOX_CENTER_X,
  computeRegripGhostOpacity,
  createDepthTransitionTracker,
  evaluateDynamicFingerDepth,
  formatMirroredFingerLabel,
  getAnchorDepth,
  getEffectiveGripForHand,
  getGripDepthMap,
  interpolateCameraDepth,
  mirrorHandInstructionText,
  mirrorMotionVector,
  mirrorPoint,
  mirrorStepPresentationForHand,
  mirrorX,
  sampleArcCameraDepths,
  swapAnchorMapForDominantHand,
  swapDepthMapForDominantHand,
  swapHandSide,
} from '../src/domain/handDepthAndHandedness';
import {resolveContactPoint3D} from '../src/domain/motionProjection';
import {compileFingerTrickTimeline, sampleTimelineAt} from '../src/domain/fingerTrickTimeline';
import {
  getDefaultState,
  loadInitialState,
  migrateState,
  saveState,
  STORAGE_KEYS,
} from '../src/domain/storage';
import {SettingsPage} from '../src/pages/SettingsPage';
import {SmartCubeProvider} from '../src/state/SmartCubeContext';
import type {GripDefinition, ResolvedExecutionStep} from '../src/types/fingerTricks';

function makeSettingsProps(state = getDefaultState()) {
  return {
    state,
    onChangeTheme: () => {},
    onChangeColorMode: () => {},
    onChangeGlassLevel: () => {},
    onChangeCrossColor: () => {},
    onChangeMasking: () => {},
    onToggleSound: () => {},
    onToggleHaptic: () => {},
    onImportBackup: () => {},
    onOpenShortcuts: () => {},
    onReopenOnboarding: () => {},
    onResetJourney: () => {},
    onConfirmDialog: () => {},
    onToast: () => {},
  };
}

function findRegripStep(): ResolvedExecutionStep {
  const candidates = [
    "R' F R F' R U R' U'",
    "B R U R' U' B'",
    "R U2 R' U' R U' R' F R U R' U' F'",
    "L' U' L B' R U R'",
    "R' U' R' D' R U R' D R2",
  ];
  for (const alg of candidates) {
    const seq = resolveExecutionSequence(alg, {enhancedRealism: true});
    const found = seq.steps.find(isRegripStep);
    if (found) return found;
  }
  // Fallback: build directly via resolver if none of the short algs triggered one
  const seq = resolveExecutionSequence("B' U R' F R F' B", {enhancedRealism: true});
  const found = seq.steps.find(isRegripStep);
  if (!found) {
    throw new Error('Expected at least one synthetic regrip step in test fixture');
  }
  return found;
}

describe('Phase 6: Depth Layering & Finger Occlusion', () => {
  it('defaults missing frontAnchorDepth entries cleanly to front for backward compatibility', () => {
    const minimalGrip: GripDefinition = {
      ...GRIP_BY_ID.home,
      frontAnchorDepth: undefined,
    };
    for (const side of ['left', 'right'] as const) {
      for (const finger of ALL_ANATOMY_FINGERS) {
        expect(getAnchorDepth(minimalGrip, side, finger)).toBe('front');
      }
      const map = getGripDepthMap(minimalGrip, side);
      expect(map).toEqual({
        thumb: 'front',
        index: 'front',
        middle: 'front',
        ring: 'front',
        pinky: 'front',
      });
    }
    expect(getAnchorDepth(null, 'right', 'index')).toBe('front');
  });

  it('assigns physically believable front/back depths to every existing grip', () => {
    expect(GRIP_DEFINITIONS).toHaveLength(8);
    for (const grip of GRIP_DEFINITIONS) {
      expect(grip.frontAnchorDepth).toBeDefined();
      expect(getAnchorDepth(grip, 'right', 'thumb')).toBe('front');
      expect(getAnchorDepth(grip, 'left', 'thumb')).toBe('front');
      for (const backFinger of ['middle', 'ring', 'pinky'] as const) {
        expect(getAnchorDepth(grip, 'right', backFinger)).toBe('back');
        expect(getAnchorDepth(grip, 'left', backFinger)).toBe('back');
      }
    }
    // Front-face pushes place the index finger in front of the cube
    expect(getAnchorDepth(GRIP_BY_ID['home-front-thumb-down'], 'right', 'index')).toBe('front');
    expect(getAnchorDepth(GRIP_BY_ID['front-push'], 'right', 'index')).toBe('front');
    expect(getAnchorDepth(GRIP_BY_ID['front-push'], 'left', 'index')).toBe('front');
    // Home grip keeps index at back-top corner behind the front face
    expect(getAnchorDepth(GRIP_BY_ID.home, 'right', 'index')).toBe('back');
    expect(getAnchorDepth(GRIP_BY_ID.home, 'left', 'index')).toBe('back');
  });

  it('renders unified 3D Studio viewport without split 2.5D SVG hand layers', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const markup = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        enhancedRealism: true,
      }),
    );

    expect(markup).toContain('data-ft-studio-mode="3d"');
    expect(markup).toContain('3D Hands');
    expect(markup).not.toContain('data-ft-layer="back"');
    expect(markup).not.toContain('data-ft-layer="front"');
    expect(markup).not.toContain('data-ft-finger-outer');
  });

  it('splits supporting fingers strictly into their assigned back/front depth without duplication (domain contract behind the 3D rig)', () => {
    // The 2.5D split-layer SVG (HandsOverlay25D renderLayer) was deleted in
    // eabb3ad; depth ordering is now resolved in 3D by the hand rig. The
    // underlying per-finger depth assignment it rendered is still pinned here.
    for (const side of ['left', 'right'] as const) {
      const depths = getGripDepthMap(GRIP_BY_ID.home, side);
      // Home grip: only the thumb is front; index/middle/ring/pinky are back
      expect(depths.thumb).toBe('front');
      expect(depths.index).toBe('back');
      expect(depths.middle).toBe('back');
      expect(depths.ring).toBe('back');
      expect(depths.pinky).toBe('back');
      expect(Object.values(depths).filter(d => d === 'back')).toHaveLength(4);
      expect(Object.values(depths).filter(d => d === 'front')).toHaveLength(1);
    }
  });
});

describe('Phase 6: Dynamic Depth Switching & Hysteresis', () => {
  it('samples finite normalized camera-facing depths along real 3D move arcs', () => {
    for (const token of ['U', 'R', 'B', 'F', 'U2']) {
      const tech = FINGER_TRICK_LIBRARY.find(t => t.move === token) ?? FINGER_TRICK_LIBRARY[0];
      const contact = resolveContactPoint3D(tech, GRIP_BY_ID.home, token);
      const depths = sampleArcCameraDepths(contact, token, null, {samples: 12, cameraView: 'front'});
      expect(depths.length).toBeGreaterThanOrEqual(2);
      for (const z of depths) {
        expect(Number.isFinite(z)).toBe(true);
        expect(z).toBeGreaterThanOrEqual(-1);
        expect(z).toBeLessThanOrEqual(1);
      }
      expect(interpolateCameraDepth(depths, 0)).toBeCloseTo(depths[0], 6);
      expect(interpolateCameraDepth(depths, 1)).toBeCloseTo(depths[depths.length - 1], 6);
    }
    expect(interpolateCameraDepth([], 0.5)).toBeNull();
  });

  it('prevents flickering near z=0 using hysteresis deadband and switches cleanly once crossed', () => {
    expect(DEPTH_HYSTERESIS_BAND).toBe(0.08);
    const tracker = createDepthTransitionTracker('front');

    // Oscillating inside [-0.08, +0.08] must never trigger a switch
    const jitter = [-0.05, 0.04, -0.07, 0.06, -0.02, 0.01];
    for (let i = 0; i < jitter.length; i++) {
      expect(tracker.update(jitter[i], i / jitter.length)).toBe('front');
    }
    expect(tracker.getSwitchCount()).toBe(0);

    // Crossing below -0.08 switches to 'back' once
    expect(tracker.update(-0.15, 0.6)).toBe('back');
    expect(tracker.getSwitchCount()).toBe(1);

    // Oscillating near 0 stays 'back'
    expect(tracker.update(0.05, 0.7)).toBe('back');
    expect(tracker.getSwitchCount()).toBe(1);

    // Crossing above +0.08 switches back to 'front'
    expect(tracker.update(0.22, 0.9)).toBe('front');
    expect(tracker.getSwitchCount()).toBe(2);
  });

  it('switches synthetic regrip depth cleanly across the 0.48..0.52 deadband without rapid oscillation', () => {
    expect(
      evaluateDynamicFingerDepth({
        baseDepth: 'back',
        currentDepth: 'back',
        zDepth: null,
        progress: 0.45,
        isRegrip: true,
        toDepth: 'front',
      }),
    ).toBe('back');
    expect(
      evaluateDynamicFingerDepth({
        baseDepth: 'back',
        currentDepth: 'back',
        zDepth: null,
        progress: 0.5,
        isRegrip: true,
        toDepth: 'front',
      }),
    ).toBe('back');
    expect(
      evaluateDynamicFingerDepth({
        baseDepth: 'back',
        currentDepth: 'back',
        zDepth: null,
        progress: 0.55,
        isRegrip: true,
        toDepth: 'front',
      }),
    ).toBe('front');
    expect(
      evaluateDynamicFingerDepth({
        baseDepth: 'back',
        currentDepth: 'front',
        zDepth: null,
        progress: 0.5,
        isRegrip: true,
        toDepth: 'front',
      }),
    ).toBe('front');
  });
});

describe('Phase 6: Dominant-Hand Mirroring & Labels', () => {
  it('defaults dominantHand preference to right-handed', () => {
    expect(getDefaultFingerTrickPrefs().dominantHand).toBe('right');
    expect(getDefaultState().fingerTrickPrefs?.dominantHand).toBe('right');
  });

  it('mirrors coordinates and motion vectors horizontally around x = 200', () => {
    expect(VIEWBOX_CENTER_X).toBe(200);
    expect(mirrorX(200)).toBe(200);
    expect(mirrorX(260)).toBe(140);
    expect(mirrorX(120)).toBe(280);
    expect(mirrorPoint([272, 108])).toEqual([128, 108]);

    const mv = mirrorMotionVector({
      start: [260, 80],
      control: [210, 70],
      end: [150, 82],
      contact: [248, 84],
    });
    expect(mv).toEqual({
      start: [140, 80],
      control: [190, 70],
      end: [250, 82],
      contact: [152, 84],
    });
    expect(swapHandSide('right')).toBe('left');
    expect(swapHandSide('left')).toBe('right');
    expect(swapHandSide('both')).toBe('both');
  });

  it('swaps left/right anchors and depth maps for asymmetric grips without mutating source grips', () => {
    const thumbDown = GRIP_BY_ID['home-front-thumb-down'];
    const before = JSON.stringify(thumbDown);

    const rightMode = getEffectiveGripForHand(thumbDown, 'right');
    expect(rightMode.depths.right.index).toBe('front');
    expect(rightMode.depths.left.index).toBe('back');

    const leftModeAnchors = swapAnchorMapForDominantHand(thumbDown.frontAnchors, 'left');
    const leftModeDepths = swapDepthMapForDominantHand(thumbDown, 'left');
    expect(leftModeDepths.left.index).toBe('front');
    expect(leftModeDepths.right.index).toBe('back');
    expect(leftModeAnchors.left.thumb).toEqual(mirrorPoint(thumbDown.frontAnchors.right.thumb));
    expect(leftModeAnchors.right.thumb).toEqual(mirrorPoint(thumbDown.frontAnchors.left.thumb));

    expect(JSON.stringify(thumbDown)).toBe(before);
  });

  it('mirrors hand labels and coaching copy while leaving cube notation and cube state strictly unchanged', () => {
    expect(mirrorHandInstructionText('Right index flicks U while Left thumb supports FR', 'left')).toBe(
      'Left index flicks U while Right thumb supports FR',
    );
    expect(mirrorHandInstructionText("R U R' U' L' B FR FL BR BL", 'left')).toBe(
      "R U R' U' L' B FR FL BR BL",
    );
    expect(formatMirroredFingerLabel('right', 'index', undefined, 'right')).toContain('Right');
    expect(formatMirroredFingerLabel('right', 'index', undefined, 'left')).toContain('Left');

    const alg = "R U R' U'";
    const seq = resolveExecutionSequence(alg);
    const uStep = seq.steps[1];
    const mirrored = mirrorStepPresentationForHand(uStep, 'left');

    expect(mirrored.hand).toBe(swapHandSide(uStep.hand));
    expect(mirrored.move).toBe(uStep.move);
    expect(mirrored.technique.name).not.toBe('');

    const solvedBefore = applyMoves(createSolvedCube(), [uStep.move]);
    const solvedAfter = applyMoves(createSolvedCube(), [mirrored.move]);
    expect(solvedAfter).toEqual(solvedBefore);
  });

  it('mirrors active-hand presentation in FingerTrickStage in left-handed mode', () => {
    // The 2.5D overlay mirrored SVG tip x-coordinates around x = 200. In the
    // 3D Studio that mirroring happens in the rig (setDominantHand) and in
    // mirrored coaching labels; the stage stamps the active handedness.
    const seq = resolveExecutionSequence("R U R' U'");
    const rightMarkup = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        dominantHand: 'right',
      }),
    );
    const leftMarkup = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        dominantHand: 'left',
      }),
    );

    expect(rightMarkup).toContain('data-ft-handedness="right"');
    expect(leftMarkup).toContain('data-ft-handedness="left"');
    expect(leftMarkup).not.toContain('data-ft-handedness="right"');

    // Domain-level mirroring the 3D rig relies on: anchors/depths swap sides.
    const rightGrip = getEffectiveGripForHand(GRIP_BY_ID.home, 'right');
    const leftGrip = getEffectiveGripForHand(GRIP_BY_ID.home, 'left');
    expect(leftGrip.anchors.left.thumb).toEqual(mirrorPoint(rightGrip.anchors.right.thumb));
    expect(leftGrip.depths.left).toEqual(rightGrip.depths.right);
  });
});

describe('Phase 6: Dominant-Hand Settings & Persistence', () => {
  const originalLocalStorage = globalThis.localStorage;

  afterEach(() => {
    if (originalLocalStorage === undefined) {
      delete (globalThis as {localStorage?: Storage}).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {value: originalLocalStorage, configurable: true});
    }
  });

  function installMockStorage() {
    const store = new Map<string, string>();
    const mock: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: key => store.get(key) ?? null,
      key: idx => Array.from(store.keys())[idx] ?? null,
      removeItem: key => {
        store.delete(key);
      },
      setItem: (key, val) => {
        store.set(key, val);
      },
    };
    Object.defineProperty(globalThis, 'localStorage', {value: mock, configurable: true});
  }

  it('renders Dominant Hand selector with Right-handed and Left-handed states in SettingsPage', () => {
    const rightState = getDefaultState();
    const rightMarkup = renderToStaticMarkup(
      createElement(SmartCubeProvider, null, createElement(SettingsPage, makeSettingsProps(rightState))),
    );
    expect(rightMarkup).toContain('Dominant Hand');
    expect(rightMarkup).toMatch(/aria-pressed="true"[^>]*>Right-handed<\/button>/);
    expect(rightMarkup).toMatch(/aria-pressed="false"[^>]*>Left-handed<\/button>/);

    const leftState = {
      ...rightState,
      fingerTrickPrefs: {
        ...getDefaultFingerTrickPrefs(),
        ...rightState.fingerTrickPrefs,
        dominantHand: 'left' as const,
      },
    };
    const leftMarkup = renderToStaticMarkup(
      createElement(SmartCubeProvider, null, createElement(SettingsPage, makeSettingsProps(leftState))),
    );
    expect(leftMarkup).toMatch(/aria-pressed="false"[^>]*>Right-handed<\/button>/);
    expect(leftMarkup).toMatch(/aria-pressed="true"[^>]*>Left-handed<\/button>/);
    // Existing realism toggle remains intact alongside Dominant Hand
    expect(leftMarkup).toContain('Enhanced finger-trick realism');
  });

  it('persists fingerTrickPrefs.dominantHand across saveState, loadInitialState, and migrateState', () => {
    installMockStorage();
    const saved = {
      ...getDefaultState(),
      fingerTrickPrefs: {
        ...getDefaultFingerTrickPrefs(),
        dominantHand: 'left' as const,
      },
    };
    saveState(saved);
    const loaded = loadInitialState();
    expect(loaded.fingerTrickPrefs?.dominantHand).toBe('left');
    expect(migrateState(saved).fingerTrickPrefs?.dominantHand).toBe('left');
    expect(localStorage.getItem(STORAGE_KEYS.STATE)).toContain('"dominantHand":"left"');
  });
});

describe('Phase 6: Regrip Ghost Trails', () => {
  it('fades ghost opacity strictly monotonically from 0.38 to 0 and hides under reduced motion', () => {
    expect(computeRegripGhostOpacity(0)).toBeCloseTo(REGRIP_GHOST_MAX_OPACITY, 3);
    const q1 = computeRegripGhostOpacity(0.25);
    const q2 = computeRegripGhostOpacity(0.5);
    const q3 = computeRegripGhostOpacity(0.75);
    expect(q1).toBeLessThan(REGRIP_GHOST_MAX_OPACITY);
    expect(q2).toBeLessThan(q1);
    expect(q3).toBeLessThan(q2);
    expect(q3).toBeGreaterThan(0);
    expect(computeRegripGhostOpacity(1)).toBe(0);
    expect(computeRegripGhostOpacity(0.2, true)).toBe(0);
  });

  it('keeps the cube stationary with a lifted regrip through the 3D timeline, and never on ordinary moves', () => {
    // The 2.5D overlay drew a stationary dashed ghost at fromGrip during
    // regrips. In the 3D Studio the same contract is a dedicated regrip
    // timeline segment: cube frozen, hands lifted (regripLift > 0), and the
    // ghost fade itself is still pinned by computeRegripGhostOpacity above.
    const regripStep = findRegripStep();
    const seq = resolveExecutionSequence(regripStep.move ? `${regripStep.move}` : "R U R' U'");
    // Compile the full fixture sequence that contains this regrip step.
    const candidates = [
      "R' F R F' R U R' U'",
      "B R U R' U' B'",
      "R U2 R' U' R U' R' F R U R' U' F'",
      "L' U' L B' R U R'",
      "R' U' R' D' R U R' D R2",
      "B' U R' F R F' B",
    ];
    let regripSegment: ReturnType<typeof compileFingerTrickTimeline>['segments'][number] | undefined;
    let regripTimeline: ReturnType<typeof compileFingerTrickTimeline> | undefined;
    for (const alg of candidates) {
      const tl = compileFingerTrickTimeline(resolveExecutionSequence(alg, {enhancedRealism: true}));
      const seg = tl.segments.find(s => s.kind === 'regrip');
      if (seg) {
        regripSegment = seg;
        regripTimeline = tl;
        break;
      }
    }
    expect(regripTimeline).toBeDefined();
    expect(regripSegment).toBeDefined();
    void seq;

    const tl = regripTimeline!;
    const seg = regripSegment!;
    const early = sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.1);
    const mid = sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.6);
    expect(early.phase).toBe('regrip');
    expect(mid.phase).toBe('regrip');
    expect(early.activeMove).toBeNull();
    expect(mid.activeMove).toBeNull();
    expect(early.cubeState).toEqual(seg.cubeStateBefore);
    expect(mid.cubeState).toEqual(seg.cubeStateBefore);
    expect(early.regripLift).toBeGreaterThan(0);
    expect(mid.regripLift).toBeGreaterThan(0);

    // Ghost fade tied to regrip progress still decays monotonically to zero.
    expect(computeRegripGhostOpacity(0.1)).toBeGreaterThan(computeRegripGhostOpacity(0.6));
    expect(computeRegripGhostOpacity(1)).toBe(0);

    // Ordinary moves must never enter a regrip segment.
    const normalTl = compileFingerTrickTimeline(resolveExecutionSequence("R U R' U'"));
    expect(normalTl.segments.some(s => s.kind === 'regrip')).toBe(false);
    expect(normalTl.regripCount).toBe(0);
  });
});

describe('Phase 6: Legacy Compatibility & Preserved Phase 1-5 Contracts', () => {
  it('keeps 3D Studio active regardless of legacy enhancedRealism flag and preserves all 64 grip transitions', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const legacyStage = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        enhancedRealism: false,
      }),
    );
    expect(legacyStage).toContain('data-ft-studio-mode="3d"');
    expect(legacyStage).not.toContain('data-ft-layer="back"');
    expect(legacyStage).not.toContain('data-ft-layer="all"');
    expect(Object.keys(GRIP_TRANSITIONS)).toHaveLength(64);
  });
});
