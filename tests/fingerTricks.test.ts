import {describe, expect, it} from 'vitest';
import {FINGER_TRICK_DRILLS} from '../src/data/fingerTrickDrills';
import {CURATED_FINGER_TRICK_SEQUENCES} from '../src/data/fingerTrickSequences';
import {
  FINGER_TRICK_LIBRARY,
  FINGER_TRICK_SOURCES,
  GRIP_BY_ID,
  SOURCE_BY_ID,
  TECHNIQUE_BY_ID,
} from '../src/data/fingerTricks';
import {exportBackupJson, parseBackupJson} from '../src/domain/backup';
import {isValidNotation} from '../src/domain/cube';
import {
  formatFingerLabel,
  formatProvenanceLabel,
  getAvailableVariants,
  getDefaultFingerTrickPrefs,
  normalizeAlgForLookup,
  resolveExecutionSequence,
  sanitizeFingerTrickPrefs,
} from '../src/domain/fingerTricks';
import {CURRENT_SCHEMA_VERSION, getDefaultState, migrateState} from '../src/domain/storage';

describe('Finger Trick Library Integrity', () => {
  it('defines verified source URLs with https protocol', () => {
    expect(FINGER_TRICK_SOURCES.length).toBeGreaterThanOrEqual(5);
    for (const src of FINGER_TRICK_SOURCES) {
      expect(src.url.startsWith('https://')).toBe(true);
      expect(src.author.trim().length).toBeGreaterThan(0);
      expect(src.title.trim().length).toBeGreaterThan(0);
    }
  });

  it('has valid moves, grips, sources, and non-empty instructions for every library entry', () => {
    expect(FINGER_TRICK_LIBRARY.length).toBeGreaterThan(25);
    for (const tech of FINGER_TRICK_LIBRARY) {
      expect(isValidNotation(tech.move), `Invalid move notation: ${tech.move}`).toBe(true);
      expect(GRIP_BY_ID[tech.startGrip], `Unknown startGrip ${tech.startGrip} on ${tech.id}`).toBeDefined();
      expect(GRIP_BY_ID[tech.endGrip], `Unknown endGrip ${tech.endGrip} on ${tech.id}`).toBeDefined();
      expect(tech.instructions.trim().length).toBeGreaterThan(10);
      expect(tech.commonMistakes.length).toBeGreaterThan(0);
      expect(tech.practiceTips.length).toBeGreaterThan(0);
      expect(tech.sourceIds.length).toBeGreaterThan(0);
      for (const sid of tech.sourceIds) {
        expect(SOURCE_BY_ID[sid], `Unknown sourceId ${sid} on ${tech.id}`).toBeDefined();
      }
      for (const view of ['front', 'side', 'top'] as const) {
        expect(tech.motions[view].start).toHaveLength(2);
        expect(tech.motions[view].control).toHaveLength(2);
        expect(tech.motions[view].end).toHaveLength(2);
        expect(tech.motions[view].contact).toHaveLength(2);
      }
    }
  });

  it('validates every curated sequence and references existing techniques', () => {
    expect(CURATED_FINGER_TRICK_SEQUENCES.length).toBeGreaterThan(15);
    for (const seq of CURATED_FINGER_TRICK_SEQUENCES) {
      expect(isValidNotation(normalizeAlgForLookup(seq.algorithm)), `Invalid alg: ${seq.algorithm}`).toBe(true);
      expect(seq.steps.length).toBeGreaterThan(0);
      for (const step of seq.steps) {
        expect(TECHNIQUE_BY_ID[step.techniqueId], `Missing technique ${step.techniqueId} in ${seq.id}`).toBeDefined();
      }
      for (const sid of seq.sourceIds) {
        expect(SOURCE_BY_ID[sid], `Unknown source ${sid} in ${seq.id}`).toBeDefined();
      }
    }
  });

  it('includes all 10 coaching drills with valid move sequences', () => {
    expect(FINGER_TRICK_DRILLS).toHaveLength(10);
    for (const drill of FINGER_TRICK_DRILLS) {
      expect(isValidNotation(drill.sequence), `Invalid drill sequence: ${drill.sequence}`).toBe(true);
      expect(drill.instructions.length).toBeGreaterThanOrEqual(2);
      expect(drill.commonErrors.length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('Execution Sequence Resolver', () => {
  it('resolves exact curated triggers with provenance curated and preserves original notation', () => {
    const alg = "R U R' U'";
    const resolved = resolveExecutionSequence(alg);
    expect(resolved.algorithm).toBe(alg);
    expect(resolved.provenance).toBe('curated');
    expect(resolved.notationValid).toBe(true);
    expect(resolved.steps).toHaveLength(4);
    expect(resolved.regripCount).toBe(0);
    expect(resolved.handAlternations).toBeGreaterThan(0);
    expect(formatProvenanceLabel(resolved.provenance)).toBe('Curated sequence');
  });

  it('exposes beginner and recommended variants for Sexy Move', () => {
    const variants = getAvailableVariants("R U R' U'");
    expect(variants).toContain('recommended');
    expect(variants).toContain('beginner');
    const beg = resolveExecutionSequence("R U R' U'", {variant: 'beginner'});
    expect(beg.variant).toBe('beginner');
    expect(beg.provenance).toBe('curated');
  });

  it('classifies composite algorithms with known triggers as trigger-composed', () => {
    const alg = "y' R U R' U' F' U' F";
    const resolved = resolveExecutionSequence(alg);
    expect(resolved.algorithm).toBe(alg);
    expect(resolved.provenance).toBe('trigger-composed');
    expect(resolved.steps).toHaveLength(8);
    expect(resolved.notationValid).toBe(true);
  });

  it('classifies single uncurated move strings as move-fallback', () => {
    const alg = 'B D2 B';
    const resolved = resolveExecutionSequence(alg);
    expect(resolved.provenance).toBe('move-fallback');
    expect(resolved.steps).toHaveLength(4);
    expect(resolved.steps.filter(s => !s.regrip)).toHaveLength(3);
    expect(resolved.steps.filter(s => Boolean(s.regrip))).toHaveLength(1);
    expect(resolved.moveCount).toBe(3);
    expect(resolved.regripCount).toBeGreaterThan(0);
    expect(resolved.necessaryRegrips).toBeGreaterThan(0);
  });

  it('respects left-handed preference on compatible fallback moves', () => {
    const right = resolveExecutionSequence('U2', {dominantHand: 'right'});
    const left = resolveExecutionSequence('U2', {dominantHand: 'left'});
    expect(right.steps[0].hand).toBe('right');
    expect(left.steps[0].hand).toBe('left');
  });

  it('formats finger labels clearly', () => {
    expect(formatFingerLabel('right', 'index')).toBe('Right Index');
    expect(formatFingerLabel('right', 'index', 'middle')).toBe('Right Index + Middle');
    expect(formatFingerLabel('both', 'forearm')).toBe('Both Forearms');
  });
});

describe('Schema v3 Migration & Preferences Persistence', () => {
  it('migrates v2 state to v3 preserving existing progress and adding default fingerTrickPrefs', () => {
    const v2 = {
      ...getDefaultState(),
      schemaVersion: 2,
      learnStatus: {1: 'Learned' as const},
    };
    delete (v2 as Partial<typeof v2>).fingerTrickPrefs;
    const migrated = migrateState(v2);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(CURRENT_SCHEMA_VERSION).toBe(3);
    expect(migrated.learnStatus[1]).toBe('Learned');
    expect(migrated.fingerTrickPrefs).toEqual(getDefaultFingerTrickPrefs());
  });

  it('sanitizes invalid fingerTrickPrefs payloads safely', () => {
    const clean = sanitizeFingerTrickPrefs({
      dominantHand: 'invalid',
      preferredVariantByAlg: {"R U R' U'": 'beginner', bad: 'not-a-variant'},
      comfortById: {a: 5, b: 99, c: '3'},
      favoriteTechniqueIds: ['u-r-index-flick', '', 123, 'u-r-index-flick'],
      completedDrillIds: ['drill-u-flicks', 'drill-u-flicks'],
    });
    expect(clean.dominantHand).toBe('right');
    expect(clean.preferredVariantByAlg).toEqual({"R U R' U'": 'beginner'});
    expect(clean.comfortById).toEqual({a: 5});
    expect(clean.favoriteTechniqueIds).toEqual(['u-r-index-flick']);
    expect(clean.completedDrillIds).toEqual(['drill-u-flicks']);
  });

  it('round-trips fingerTrickPrefs through JSON backup export/import', () => {
    const state = getDefaultState();
    state.fingerTrickPrefs = {
      dominantHand: 'left',
      preferredVariantByAlg: {"R U2 R'": 'right-handed'},
      favoriteTechniqueIds: ['tech:u-r-index-flick'],
      comfortById: {"alg:R U R' U'": 4},
      difficultTransitionsByAlg: {"R' F R F'": ["R'→F"]},
      notesById: {"alg:R U R' U'": 'Keep thumb light'},
      completedDrillIds: ['drill-u-flicks'],
    };
    const json = exportBackupJson(state);
    const parsed = parseBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.fingerTrickPrefs).toEqual(state.fingerTrickPrefs);
    }
  });
});
