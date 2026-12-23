import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';
import {FingerTrickStage} from '../src/components/fingerTricks/FingerTrickStage';
import {F2L_CASES} from '../src/data/cases';
import {
  FINGER_TRICK_LIBRARY,
  GRIP_DEFINITIONS,
  GRIP_TRANSITIONS,
  getTechniquesForMove,
} from '../src/data/fingerTricks';
import {parseBackupJson} from '../src/domain/backup';
import {applyMoves, createSolvedCube, isValidNotation, tokenizeMoves} from '../src/domain/cube';
import {
  isRegripStep,
  resolveExecutionSequence,
  sanitizeFingerTrickPrefs,
} from '../src/domain/fingerTricks';
import {mirrorHandInstructionText} from '../src/domain/handDepthAndHandedness';
import {resolveTechniqueTiming} from '../src/domain/motionProfiles';
import {migrateState} from '../src/domain/storage';
import type {SlotName} from '../src/types';

function sequenceSignature(alg: string, opts: Parameters<typeof resolveExecutionSequence>[1]): string {
  const seq = resolveExecutionSequence(alg, opts);
  return seq.steps
    .map(st =>
      isRegripStep(st)
        ? `REG:${st.gripBefore}->${st.gripAfter}:${st.regripKind}`
        : `${st.move}:${st.technique.id}:${st.gripBefore}->${st.gripAfter}`,
    )
    .join('|');
}

describe('Phase 7: Complete 41-Case F2L Algorithm Audit', () => {
  it('audits all 41 cases, all 4 slots, every primary and alternative algorithm, and all 164 setups with zero generic fallbacks and unchanged cube states', () => {
    expect(F2L_CASES).toHaveLength(41);
    expect(GRIP_DEFINITIONS).toHaveLength(8);
    expect(Object.keys(GRIP_TRANSITIONS)).toHaveLength(64);

    let primaryCount = 0;
    let altCount = 0;
    let setupCount = 0;
    let totalMoves = 0;
    let consecutiveRegrips = 0;
    const genericFallbacks: string[] = [];

    for (const f2lCase of F2L_CASES) {
      for (const [slotName, slotData] of Object.entries(f2lCase.slots) as Array<
        [SlotName, (typeof f2lCase.slots)['Front Right']]
      >) {
        setupCount += 1;
        expect(isValidNotation(slotData.setup)).toBe(true);

        const algorithms = [
          slotData.algorithm,
          ...(slotData.alternatives ?? []),
        ];
        primaryCount += 1;
        altCount += slotData.alternatives?.length ?? 0;

        for (const alg of algorithms) {
          expect(isValidNotation(alg)).toBe(true);
          const origTokens = tokenizeMoves(alg);

          const seq = resolveExecutionSequence(alg, {slot: slotName, enhancedRealism: true});
          const seqMoves = seq.steps.filter(s => !isRegripStep(s)).map(s => s.move);

          // Notation and resulting cube state must be strictly preserved
          expect(seqMoves).toEqual(origTokens);
          expect(applyMoves(createSolvedCube(), seqMoves)).toEqual(
            applyMoves(createSolvedCube(), origTokens),
          );
          expect(seq.unmatchedMoves).toEqual([]);

          let prevWasRegrip = false;
          for (const step of seq.steps) {
            if (isRegripStep(step)) {
              if (prevWasRegrip) consecutiveRegrips += 1;
              prevWasRegrip = true;
              expect(step.gripBefore).not.toBe(step.gripAfter);
              continue;
            }
            prevWasRegrip = false;
            totalMoves += 1;
            if (step.technique.id.startsWith('fallback-')) {
              genericFallbacks.push(`Case ${f2lCase.case} ${slotName}: ${step.move}`);
            }
            const timing = resolveTechniqueTiming(step.technique, step.move);
            expect(timing.durationMs).toBeGreaterThan(0);
            expect(Number.isFinite(timing.durationMs)).toBe(true);
          }
        }
      }
    }

    expect(primaryCount).toBe(164);
    expect(setupCount).toBe(164);
    expect(altCount).toBeGreaterThanOrEqual(180);
    expect(totalMoves).toBeGreaterThan(2800);
    expect(consecutiveRegrips).toBe(0);
    expect(genericFallbacks).toEqual([]);
  });

  it('produces identical deterministic sequences across repeated resolutions and preserves timing metadata on every library technique', () => {
    for (const tech of FINGER_TRICK_LIBRARY) {
      expect(tech.timing).toBeDefined();
      expect(tech.timing!.durationMs).toBeGreaterThan(0);
      expect(tech.timing!.preloadMs ?? 0).toBeGreaterThanOrEqual(0);
    }

    expect(getTechniquesForMove('Uw').length).toBeGreaterThan(0);
    expect(getTechniquesForMove('Dw').length).toBeGreaterThan(0);
    expect(getTechniquesForMove('u').map(t => t.id)).toContain('u-wide');
    expect(getTechniquesForMove("u'").map(t => t.id)).toContain('uprime-wide');
    expect(getTechniquesForMove('d').map(t => t.id)).toContain('d-wide');
    expect(getTechniquesForMove("d'").map(t => t.id)).toContain('dprime-wide');

    const sampleAlgs = [
      "R U R' U'",
      "R' F R F' R U R' U'",
      "M' U' M U2 r U' r'",
      "F' L2 u' L' u L2 F",
      'd R U\' R\'',
      'R R U U2 R2',
    ];
    for (const alg of sampleAlgs) {
      for (const dominantHand of ['right', 'left'] as const) {
        const s1 = sequenceSignature(alg, {dominantHand, enhancedRealism: true});
        const s2 = sequenceSignature(alg, {dominantHand, enhancedRealism: true});
        expect(s2).toBe(s1);
      }
    }
  });
});

describe('Phase 7: Edge Cases, Invalid Notation & Settings Sanitization', () => {
  it('handles empty, whitespace, invalid, and unsupported notation gracefully without throwing', () => {
    for (const input of ['', '   ', 'R Z9 Q2', 'invalid!!!', "R (U R') X2"]) {
      expect(() => resolveExecutionSequence(input)).not.toThrow();
      const res = resolveExecutionSequence(input);
      expect(res.notationValid).toBe(false);
    }
  });

  it('supports wide, slice, double-turn, rotation, and repeated consecutive move sequences', () => {
    const alg = "r U r' M' U2 S y R R R2";
    const res = resolveExecutionSequence(alg, {enhancedRealism: true});
    expect(res.notationValid).toBe(true);
    expect(res.unmatchedMoves).toEqual([]);
    const moves = res.steps.filter(s => !isRegripStep(s)).map(s => s.move);
    expect(moves).toEqual(tokenizeMoves(alg));
  });

  it('sanitizes invalid/missing stored preferences and accepts backups containing enhancedFingerTrickRealism', () => {
    expect(sanitizeFingerTrickPrefs(null).dominantHand).toBe('right');
    expect(sanitizeFingerTrickPrefs({dominantHand: 'ambidextrous'}).dominantHand).toBe('right');
    expect(sanitizeFingerTrickPrefs({dominantHand: 'left'}).dominantHand).toBe('left');

    const migrated = migrateState({
      enhancedFingerTrickRealism: 'invalid' as unknown as boolean,
      fingerTrickPrefs: {dominantHand: 'bad' as unknown as 'right'},
    });
    expect(migrated.enhancedFingerTrickRealism).toBe(true);
    expect(migrated.fingerTrickPrefs?.dominantHand).toBe('right');

    const backup = parseBackupJson(JSON.stringify({enhancedFingerTrickRealism: false}));
    expect(backup.ok).toBe(true);
    if (backup.ok) {
      expect(backup.state.enhancedFingerTrickRealism).toBe(false);
    }
  });

  it('mirrors grip full names and renders left-handed FingerTrickStage without mutating cube moves', () => {
    expect(mirrorHandInstructionText('Right Wrist Up (Thumb on Top)', 'left')).toBe(
      'Left Wrist Up (Thumb on Top)',
    );
    const seq = resolveExecutionSequence("R U R' U'", {enhancedRealism: true});
    const markup = renderToStaticMarkup(
      createElement(FingerTrickStage, {
        sequence: seq,
        crossColor: 'white',
        enhancedRealism: true,
        dominantHand: 'left',
      }),
    );
    expect(markup).toContain('data-ft-studio-mode="3d"');
    expect(markup).toContain('data-ft-handedness="left"');
    expect(markup).not.toContain('data-ft-layer="back"');
    expect(markup).not.toContain('data-ft-layer="front"');
    expect(markup).toContain('Left Index');
  });
});
