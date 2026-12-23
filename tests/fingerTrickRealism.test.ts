import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {stepTurnAnimation, type TurnAnimState} from '../src/components/three/cubeStageRuntime';
import {FingerTrickStage} from '../src/components/fingerTricks/FingerTrickStage';
import {exportBackupJson, parseBackupJson} from '../src/domain/backup';
import {parseMove} from '../src/domain/cube';
import {
  clampTurnProgress,
  computeFingertipGeometry,
  computeFingertipProgressT,
  computeLegacyMovePhaseT,
  computeTurnProgress,
  quadPoint,
  resolveExecutionSequence,
} from '../src/domain/fingerTricks';
import {
  CURRENT_SCHEMA_VERSION,
  getDefaultState,
  loadInitialState,
  migrateState,
  saveState,
  STORAGE_KEYS,
} from '../src/domain/storage';
import {SettingsPage} from '../src/pages/SettingsPage';
import {SmartCubeProvider} from '../src/state/SmartCubeContext';

function makeAnim(token: string, durationMs = 400, reverse = false): TurnAnimState {
  const parsed = parseMove(token);
  if (!parsed) throw new Error(`Failed to parse move: ${token}`);
  const deg = reverse ? -parsed.degrees : parsed.degrees;
  return {
    token,
    axis: parsed.axis,
    layers: parsed.layers,
    targetRad: (deg * Math.PI) / 180,
    elapsedMs: 0,
    durationMs,
    onComplete: vi.fn(),
  };
}

describe('Phase 1: Turn Progress Calculation & Clamping', () => {
  it('clamps progress values strictly within 0..1 and rejects non-finite numbers', () => {
    expect(clampTurnProgress(-0.5)).toBe(0);
    expect(clampTurnProgress(0)).toBe(0);
    expect(clampTurnProgress(0.42)).toBe(0.42);
    expect(clampTurnProgress(1)).toBe(1);
    expect(clampTurnProgress(1.8)).toBe(1);
    expect(clampTurnProgress(Number.NaN)).toBe(0);
    expect(clampTurnProgress(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampTurnProgress(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('computes normalized angular progress from currentRad and targetRad across signs and magnitudes', () => {
    expect(computeTurnProgress(0, Math.PI / 2)).toBe(0);
    expect(computeTurnProgress(Math.PI / 4, Math.PI / 2)).toBeCloseTo(0.5, 6);
    expect(computeTurnProgress(-Math.PI / 4, -Math.PI / 2)).toBeCloseTo(0.5, 6);
    expect(computeTurnProgress(Math.PI / 2, Math.PI)).toBeCloseTo(0.5, 6);
    expect(computeTurnProgress(-Math.PI, -Math.PI)).toBe(1);
    expect(computeTurnProgress(Math.PI * 2, Math.PI)).toBe(1);
    expect(computeTurnProgress(0.5, 0)).toBe(0);
    expect(computeTurnProgress(Number.NaN, Math.PI / 2)).toBe(0);
  });
});

describe('Phase 1: Cube Animation Engine Turn Progress', () => {
  it('tracks clockwise quarter turns continuously from 0 to 1 matching actual pivot easing', () => {
    const anim = makeAnim('U', 400);
    const seen: number[] = [];
    let completed = false;

    for (let i = 0; i < 8; i++) {
      const res = stepTurnAnimation(anim, 50);
      expect(res.turnProgress).toBeGreaterThanOrEqual(0);
      expect(res.turnProgress).toBeLessThanOrEqual(1);
      expect(res.turnProgress).toBeCloseTo(Math.abs(res.rotationRad / anim.targetRad), 6);
      const expectedEased = 1 - (1 - res.linearProgress) ** 3;
      expect(res.turnProgress).toBeCloseTo(expectedEased, 6);
      seen.push(res.turnProgress);
      completed = res.completed;
    }

    expect(seen[0]).toBeGreaterThan(0);
    expect(seen[seen.length - 1]).toBe(1);
    expect(completed).toBe(true);
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    }
  });

  it('handles counterclockwise turns identically in normalized 0..1 progress space', () => {
    const cw = makeAnim('R', 300);
    const ccw = makeAnim("R'", 300);
    const cwStep = stepTurnAnimation(cw, 150);
    const ccwStep = stepTurnAnimation(ccw, 150);

    expect(cwStep.rotationRad).toBe(-ccwStep.rotationRad);
    expect(cwStep.turnProgress).toBeCloseTo(ccwStep.turnProgress, 6);
    expect(ccwStep.turnProgress).toBeGreaterThan(0);
    expect(ccwStep.turnProgress).toBeLessThan(1);
  });

  it('handles double turns (180 degrees) including U2 and U2\' accurately', () => {
    const u2 = makeAnim('U2', 400);
    const u2Prime = makeAnim("U2'", 400);
    expect(Math.abs(u2.targetRad)).toBeCloseTo(Math.PI, 6);
    expect(Math.abs(u2Prime.targetRad)).toBeCloseTo(Math.PI, 6);

    const mid = stepTurnAnimation(u2, 200);
    expect(mid.turnProgress).toBeCloseTo(1 - 0.5 ** 3, 6);
    expect(Math.abs(mid.rotationRad)).toBeCloseTo(Math.PI * mid.turnProgress, 6);

    const midPrime = stepTurnAnimation(u2Prime, 200);
    expect(midPrime.turnProgress).toBeCloseTo(mid.turnProgress, 6);

    const end = stepTurnAnimation(u2, 250);
    expect(end.turnProgress).toBe(1);
    expect(end.completed).toBe(true);
  });

  it('handles reverse step turns and guards zero/negative duration safely', () => {
    const forward = makeAnim('U', 200, false);
    const reversed = makeAnim('U', 200, true);
    expect(reversed.targetRad).toBe(-forward.targetRad);

    const stepRev = stepTurnAnimation(reversed, 100);
    expect(stepRev.turnProgress).toBeGreaterThan(0);
    expect(stepRev.turnProgress).toBeLessThan(1);

    const zeroDur = makeAnim('R', 0);
    const zeroRes = stepTurnAnimation(zeroDur, 16);
    expect(zeroRes.turnProgress).toBe(1);
    expect(zeroRes.completed).toBe(true);
  });

  it('resets progress cleanly between sequential moves without leaking stale values', () => {
    const first = makeAnim('R', 200);
    const emitted: number[] = [];
    first.onTurnProgress = p => emitted.push(p);

    const r1 = stepTurnAnimation(first, 100);
    first.onTurnProgress(r1.turnProgress);
    const r2 = stepTurnAnimation(first, 120);
    first.onTurnProgress(r2.turnProgress);
    // Simulate engine completion reset before next move begins
    first.onTurnProgress(0);

    const second = makeAnim('U', 200);
    second.onTurnProgress = p => emitted.push(p);
    const s1 = stepTurnAnimation(second, 20);
    second.onTurnProgress(s1.turnProgress);

    expect(emitted[0]).toBeGreaterThan(0.5);
    expect(emitted[1]).toBe(1);
    expect(emitted[2]).toBe(0);
    expect(emitted[3]).toBeLessThan(emitted[0]);
  });
});

describe('Phase 1: Fingertip Synchronisation & Fallback Behaviour', () => {
  const seq = resolveExecutionSequence("R U R' U'");
  const uStep = seq.steps[1];
  const motion = uStep.technique.motions.front;

  it('uses real turn progress directly when enhanced realism is enabled and progress is available', () => {
    const t = computeFingertipProgressT({
      turnProgress: 0.4,
      movePhase: 0.9,
      enhancedRealism: true,
      reducedMotion: false,
    });
    expect(t).toBeCloseTo(0.4, 6);

    const geo = computeFingertipGeometry(motion, {
      turnProgress: 0.4,
      movePhase: 0.9,
      enhancedRealism: true,
    });
    expect(geo.usingRealProgress).toBe(true);
    expect(geo.fingerPos).toEqual(quadPoint(motion.start, motion.control, motion.end, 0.4));
  });

  it('falls back to legacy movePhase curve when turn progress is unavailable', () => {
    for (const missing of [null, undefined, Number.NaN] as Array<number | null | undefined>) {
      const geo = computeFingertipGeometry(motion, {
        turnProgress: missing,
        movePhase: 0.48,
        enhancedRealism: true,
      });
      expect(geo.usingRealProgress).toBe(false);
      expect(geo.progressT).toBeCloseTo(computeLegacyMovePhaseT(0.48), 6);
    }
  });

  it('restores legacy wind-up/flick/settle animation when enhanced realism is disabled', () => {
    const geo = computeFingertipGeometry(motion, {
      turnProgress: 0.95,
      movePhase: 0,
      enhancedRealism: false,
    });
    expect(geo.usingRealProgress).toBe(false);
    expect(geo.progressT).toBeCloseTo(computeLegacyMovePhaseT(0), 6);
    expect(geo.fingerPos).toEqual(quadPoint(motion.start, motion.control, motion.end, computeLegacyMovePhaseT(0)));
  });

  it('respects reduced motion by keeping fingertip at static midpoint regardless of mode', () => {
    const enhanced = computeFingertipGeometry(motion, {
      turnProgress: 0.9,
      movePhase: 0.9,
      enhancedRealism: true,
      reducedMotion: true,
    });
    const legacy = computeFingertipGeometry(motion, {
      turnProgress: null,
      movePhase: 0.1,
      enhancedRealism: false,
      reducedMotion: true,
    });
    expect(enhanced.progressT).toBe(0.45);
    expect(legacy.progressT).toBe(0.45);
    expect(enhanced.usingRealProgress).toBe(false);
  });

  it('propagates turnProgress and enhancedRealism cleanly through fingertip geometry (2.5D overlay replaced by 3D Studio)', () => {
    // The 2.5D SVG overlay (HandsOverlay25D) was deleted in eabb3ad when the
    // procedural 3D hand rig replaced it. Its progress-source contract now
    // lives in the domain geometry helpers, which the 3D timeline consumes.
    const synced = computeFingertipGeometry(motion, {
      turnProgress: 0.35,
      movePhase: 0.9,
      enhancedRealism: true,
    });
    expect(synced.usingRealProgress).toBe(true);
    expect(synced.progressT).toBeCloseTo(0.35, 6);
    expect(synced.fingerPos).toEqual(quadPoint(motion.start, motion.control, motion.end, 0.35));

    const legacy = computeFingertipGeometry(motion, {
      turnProgress: 0.35,
      movePhase: 0.48,
      enhancedRealism: false,
    });
    expect(legacy.usingRealProgress).toBe(false);
    expect(legacy.progressT).toBeCloseTo(computeLegacyMovePhaseT(0.48), 6);
    expect(legacy.fingerPos).toEqual(
      quadPoint(motion.start, motion.control, motion.end, computeLegacyMovePhaseT(0.48)),
    );

    const fallback = computeFingertipGeometry(motion, {
      turnProgress: null,
      movePhase: 0.48,
      enhancedRealism: true,
    });
    expect(fallback.usingRealProgress).toBe(false);
    expect(fallback.progressT).toBeCloseTo(computeLegacyMovePhaseT(0.48), 6);
  });

  it('renders FingerTrickStage in unified 3D Studio mode without 2.5D hand SVG', () => {
    const enabledMarkup = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        enhancedRealism: true,
      }),
    );
    expect(enabledMarkup).toContain('data-ft-studio-mode="3d"');
    expect(enabledMarkup).not.toContain('data-ft-finger-outer');

    const disabledMarkup = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        enhancedRealism: false,
      }),
    );
    expect(disabledMarkup).toContain('data-ft-studio-mode="3d"');
    expect(disabledMarkup).not.toContain('data-ft-finger-outer');
  });
});

describe('Phase 1: Enhanced Finger-Trick Realism Setting & Persistence', () => {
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
    return store;
  }

  it('defaults enhancedFingerTrickRealism to true for new users', () => {
    const defaults = getDefaultState();
    expect(defaults.enhancedFingerTrickRealism).toBe(true);
  });

  it('defaults legacy saved states without the field to true while keeping schema v3 intact', () => {
    const legacy = {...getDefaultState(), learnStatus: {1: 'Learned' as const}};
    delete (legacy as Partial<typeof legacy>).enhancedFingerTrickRealism;
    const migrated = migrateState(legacy);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.learnStatus[1]).toBe('Learned');
    expect(migrated.enhancedFingerTrickRealism).toBe(true);
  });

  it('preserves explicit false preference across saveState, loadInitialState, and backup export/import', () => {
    const store = installMockStorage();
    const disabled = {...getDefaultState(), enhancedFingerTrickRealism: false};
    saveState(disabled);
    expect(store.has(STORAGE_KEYS.STATE)).toBe(true);

    const loaded = loadInitialState();
    expect(loaded.enhancedFingerTrickRealism).toBe(false);

    const backupJson = exportBackupJson(disabled);
    const parsed = parseBackupJson(backupJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.enhancedFingerTrickRealism).toBe(false);
    }
  });

  it('renders the Enhanced finger-trick realism toggle with exact label, description, and aria-checked state', () => {
    const onMarkup = renderToStaticMarkup(
      createElement(
        SmartCubeProvider,
        null,
        createElement(SettingsPage, {
          state: getDefaultState(),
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
        }),
      ),
    );
    expect(onMarkup).toContain('Enhanced finger-trick realism');
    expect(onMarkup).toContain(
      'Synchronises finger movements with the cube and enables more realistic hand animations.',
    );
    expect(onMarkup).toMatch(/role="switch" aria-checked="true"[^>]*><div><div[^>]*>Enhanced finger-trick realism/);

    const offMarkup = renderToStaticMarkup(
      createElement(
        SmartCubeProvider,
        null,
        createElement(SettingsPage, {
          state: {...getDefaultState(), enhancedFingerTrickRealism: false},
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
        }),
      ),
    );
    expect(offMarkup).toMatch(/role="switch" aria-checked="false"[^>]*><div><div[^>]*>Enhanced finger-trick realism/);
  });
});
