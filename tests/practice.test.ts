import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import {
  ALL_SUBGROUPS_LABEL,
  buildPracticeDeckItems,
  buildShuffleOrder,
  computePracticeSessionStats,
  DEFAULT_PRACTICE_FILTER,
  filterPracticeItems,
  formatDurationMs,
  getSubgroupOptions,
  mergeAufOntoScramble,
  pickPrebakedScramble,
  resolvePracticeSolution,
  type PracticeAttemptItem,
  type PrebakedScramblePayload,
  type RawPracticeScramblePayload,
} from '../src/domain/practiceScrambles';
import {CURRENT_SCHEMA_VERSION, getDefaultState, normalizeState} from '../src/domain/storage';
import {makeAdvancedSlotKey, makeSlotKey} from '../src/data/slots';

const SCRAMBLES_PATH = resolve(process.cwd(), 'public/assets/aistudio/f2l-case-scrambles_32dbcfff.json');

function loadDataset(): RawPracticeScramblePayload {
  return JSON.parse(readFileSync(SCRAMBLES_PATH, 'utf8')) as RawPracticeScramblePayload;
}

describe('practiceScrambles dataset & helpers', () => {
  it('parses all 380 records (164 standard + 216 advanced) verbatim', () => {
    const payload = loadDataset();
    const items = buildPracticeDeckItems(payload);

    expect(items).toHaveLength(380);
    expect(items.filter(i => i.kind === 'core')).toHaveLength(164);
    expect(items.filter(i => i.kind === 'advanced')).toHaveLength(216);

    const firstCore = items.find(i => i.kind === 'core' && i.caseNo === 1 && i.slot === 'Front Right');
    expect(firstCore).toBeDefined();
    expect(firstCore?.scrambleSetup).not.toBe("R U R' U'");
    expect(firstCore?.solvingAlgorithm).toBe("U R U' R'");
    expect(firstCore?.key).toBe(makeSlotKey(1, 'Front Right'));

    const firstAdv = items.find(i => i.kind === 'advanced' && i.caseId === '1' && i.slot === 'Front Right');
    expect(firstAdv).toBeDefined();
    expect(firstAdv?.key).toBe(makeAdvancedSlotKey('1', 'Front Right'));
    expect(firstAdv?.scrambleSetup.length).toBeGreaterThan(0);
    expect(firstAdv?.solvingAlgorithm.length).toBeGreaterThan(0);
  });

  it('filters by scope, subgroup, slots, and status accurately', () => {
    const items = buildPracticeDeckItems(loadDataset());
    const state = getDefaultState();
    state.learnStatus = {1: 'Learning', 2: 'Learned'};
    state.advancedLearnStatus = {'1': 'Learning'};
    state.srs = {
      [makeSlotKey(3, 'Front Right')]: {
        reps: 1,
        intervalDays: 1,
        ease: 2.5,
        dueAt: new Date(Date.now() - 86_400_000).toISOString(),
        lastReviewedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      },
    };
    state.history = [
      {
        case: 4,
        slot: 'Back Left',
        result: 'incorrect',
        durationMs: 4200,
        at: new Date().toISOString(),
      },
    ];

    // Scope
    expect(filterPracticeItems(items, {...DEFAULT_PRACTICE_FILTER, scope: 'core'}, state)).toHaveLength(164);
    expect(filterPracticeItems(items, {...DEFAULT_PRACTICE_FILTER, scope: 'advanced'}, state)).toHaveLength(216);

    // Slots
    expect(
      filterPracticeItems(items, {...DEFAULT_PRACTICE_FILTER, scope: 'core', slots: ['Front Right']}, state),
    ).toHaveLength(41);

    // Subgroup options
    const coreGroups = getSubgroupOptions(items, 'core');
    const advGroups = getSubgroupOptions(items, 'advanced');
    expect(coreGroups[0]).toBe(ALL_SUBGROUPS_LABEL);
    expect(advGroups).toContain('Trapped Corner');
    expect(advGroups).toContain('Trapped Edge');
    expect(advGroups).toContain('Both Pieces Trapped');

    const trappedCorner = filterPracticeItems(
      items,
      {...DEFAULT_PRACTICE_FILTER, scope: 'advanced', subgroup: 'Trapped Corner'},
      state,
    );
    expect(trappedCorner.length).toBeGreaterThan(0);
    expect(trappedCorner.every(i => i.subgroup === 'Trapped Corner')).toBe(true);

    // Status: learning
    const learningAll = filterPracticeItems(items, {...DEFAULT_PRACTICE_FILTER, status: 'learning'}, state);
    expect(learningAll).toHaveLength(8); // 4 slots for core case 1 + 4 slots for adv case 1

    // Status: unlearned excludes learned & learning
    const unlearnedCore = filterPracticeItems(
      items,
      {...DEFAULT_PRACTICE_FILTER, scope: 'core', status: 'unlearned'},
      state,
    );
    expect(unlearnedCore).toHaveLength(164 - 8);

    // Status: weak includes SRS due, latest missed, and unmastered Learning
    const weakCore = filterPracticeItems(
      items,
      {...DEFAULT_PRACTICE_FILTER, scope: 'core', status: 'weak'},
      state,
    );
    const weakKeys = new Set(weakCore.map(i => i.key));
    expect(weakKeys.has(makeSlotKey(3, 'Front Right'))).toBe(true);
    expect(weakKeys.has(makeSlotKey(4, 'Back Left'))).toBe(true);
    expect(weakKeys.has(makeSlotKey(1, 'Front Right'))).toBe(true);
    expect(weakKeys.has(makeSlotKey(2, 'Front Right'))).toBe(false);
  });

  it('resolves favorite first, then preferred, then default solving_algorithm for Core and Advanced cases', () => {
    const items = buildPracticeDeckItems(loadDataset());
    const core = items.find(i => i.kind === 'core' && i.caseNo === 1 && i.slot === 'Front Right')!;
    const adv = items.find(i => i.kind === 'advanced' && i.caseId === '1' && i.slot === 'Front Right')!;
    const state = getDefaultState();

    // Default when neither preferred nor favorite is set
    expect(resolvePracticeSolution(core, state)).toBe(core.solvingAlgorithm);
    expect(resolvePracticeSolution(adv, state)).toBe(adv.solvingAlgorithm);

    // Preferred beats default
    state.preferred[core.key] = "y' U R' U' R";
    state.preferred[adv.key] = "R U2 R'";
    expect(resolvePracticeSolution(core, state)).toBe("y' U R' U' R");
    expect(resolvePracticeSolution(adv, state)).toBe("R U2 R'");

    // Favorite beats preferred
    state.algMeta = {
      [`std-${core.caseNo}|${core.slot}|R' F R F'`]: {favorite: true},
      [`adv-${adv.caseId}|${adv.slot}|U' F' U F`]: {favorite: true},
    };
    expect(resolvePracticeSolution(core, state)).toBe("R' F R F'");
    expect(resolvePracticeSolution(adv, state)).toBe("U' F' U F");

    // When multiple favorites exist, the preferred one wins
    state.algMeta[`std-${core.caseNo}|${core.slot}|y' U R' U' R`] = {favorite: true};
    expect(resolvePracticeSolution(core, state)).toBe("y' U R' U' R");

    // Unfavorited meta entry does not override preferred
    state.algMeta[`adv-${adv.caseId}|${adv.slot}|U' F' U F`] = {favorite: false};
    expect(resolvePracticeSolution(adv, state)).toBe("R U2 R'");
  });

  it('shuffles without mutating input and preserves sequential order when fixed', () => {
    const src = [1, 2, 3, 4, 5, 6];
    expect(buildShuffleOrder(src, 'fixed')).toEqual([1, 2, 3, 4, 5, 6]);
    const shuffled = buildShuffleOrder(src, 'random', () => 0.25);
    expect(shuffled).toHaveLength(6);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(src);
    expect(src).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('formats durations and computes accuracy, best, avg, and Ao5 accurately', () => {
    expect(formatDurationMs(null)).toBe('—');
    expect(formatDurationMs(0)).toBe('0.00s');
    expect(formatDurationMs(2345)).toBe('2.34s');
    expect(formatDurationMs(65432)).toBe('1:05.43');

    const attempts: PracticeAttemptItem[] = [
      {itemKey: '1|Front Right', label: 'F2L-1', kind: 'core', caseId: '1', slot: 'Front Right', auf: '', result: 'correct', durationMs: 1000, revealed: false, at: 1},
      {itemKey: '2|Front Right', label: 'F2L-2', kind: 'core', caseId: '2', slot: 'Front Right', auf: '', result: 'correct', durationMs: 2000, revealed: false, at: 2},
      {itemKey: '3|Front Right', label: 'F2L-3', kind: 'core', caseId: '3', slot: 'Front Right', auf: '', result: 'assisted', durationMs: 3000, revealed: true, at: 3},
      {itemKey: '4|Front Right', label: 'F2L-4', kind: 'core', caseId: '4', slot: 'Front Right', auf: '', result: 'incorrect', durationMs: 4000, revealed: true, at: 4},
      {itemKey: '5|Front Right', label: 'F2L-5', kind: 'core', caseId: '5', slot: 'Front Right', auf: '', result: 'correct', durationMs: 5000, revealed: false, at: 5},
    ];

    const stats = computePracticeSessionStats(attempts);
    expect(stats.total).toBe(5);
    expect(stats.correct).toBe(3);
    expect(stats.assisted).toBe(1);
    expect(stats.incorrect).toBe(1);
    expect(stats.accuracyPct).toBe(60);
    expect(stats.bestMs).toBe(1000);
    expect(stats.avgMs).toBe(3000);
    expect(stats.lastMs).toBe(5000);
    expect(stats.ao5Ms).toBe(3000);
  });

  it('preserves practice page across state normalization instead of redirecting to Home', () => {
    const normalized = normalizeState({page: 'practice'});
    expect(normalized.page).toBe('practice');
  });

  it('defaults practice timer to on and migrates pre-v4 sessions once while preserving explicit Off at v4', () => {
    expect(getDefaultState().practice.timer).toBe(true);
    const migratedFromV3 = normalizeState({schemaVersion: 3, practice: {timer: false}});
    expect(migratedFromV3.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedFromV3.practice.timer).toBe(true);

    const explicitOffV4 = normalizeState({schemaVersion: 4, practice: {timer: false}});
    expect(explicitOffV4.practice.timer).toBe(false);
  });
});

describe('disguisedScramble generator', () => {
  it('detects direct and AUF-shifted inverse sequences accurately', async () => {
    const {invertSequence, isInverseSequence} = await import('../src/domain/disguisedScramble');
    expect(invertSequence("U R U' R'")).toBe("R U R' U'");
    expect(isInverseSequence("R U R' U'", "U R U' R'")).toBe(true);
    expect(isInverseSequence("U2 R U R' U'", "U R U' R'")).toBe(true);
    expect(isInverseSequence("R U' R' U2 F' U' F", "U R U' R'")).toBe(false);
  });

  it('randomizes only free Last-Layer pieces while preserving F2L, cross, and solvability across all 380 setups', async () => {
    const {cube3x3x3} = await import('cubing/puzzles');
    const {findCenterResetRotation, randomizeFreeLastLayer} = await import('../src/domain/disguisedScramble');
    const kp = await cube3x3x3.kpuzzle();
    const items = buildPracticeDeckItems(loadDataset());

    const invCount = (arr: number[]) => {
      let c = 0;
      for (let i = 0; i < arr.length; i += 1) {
        for (let j = i + 1; j < arr.length; j += 1) {
          if (arr[i] > arr[j]) c += 1;
        }
      }
      return c;
    };

    for (const item of items) {
      const base = kp.defaultPattern().applyAlg(item.scrambleSetup);
      const resetRot = findCenterResetRotation(base.patternData.CENTERS.pieces);
      const canonical = resetRot
        ? kp.defaultPattern().applyAlg(`${resetRot} ${item.scrambleSetup}`)
        : base;

      expect(canonical.patternData.CENTERS.pieces).toEqual([0, 1, 2, 3, 4, 5]);

      const before = canonical.patternData;
      const after = randomizeFreeLastLayer(
        {
          CORNERS: {pieces: [...before.CORNERS.pieces], orientation: [...before.CORNERS.orientation]},
          EDGES: {pieces: [...before.EDGES.pieces], orientation: [...before.EDGES.orientation]},
          CENTERS: {pieces: [...before.CENTERS.pieces], orientation: [...before.CENTERS.orientation]},
        },
        () => 0.37,
      );

      // Every non-LL piece (cross + F2L corners/edges) must remain at its EXACT original slot & orientation
      for (let pos = 0; pos < 8; pos += 1) {
        const piece = before.CORNERS.pieces[pos];
        if (piece >= 4 || pos >= 4) {
          expect(after.CORNERS.pieces[pos]).toBe(piece);
          expect(after.CORNERS.orientation[pos]).toBe(before.CORNERS.orientation[pos]);
        }
      }
      for (let pos = 0; pos < 12; pos += 1) {
        const piece = before.EDGES.pieces[pos];
        if (piece >= 4 || pos >= 4) {
          expect(after.EDGES.pieces[pos]).toBe(piece);
          expect(after.EDGES.orientation[pos]).toBe(before.EDGES.orientation[pos]);
        }
      }

      // Solvability invariants: even parity, corner twist sum mod 3 === 0, edge flip sum mod 2 === 0
      const cParity = invCount(after.CORNERS.pieces) % 2;
      const eParity = invCount(after.EDGES.pieces) % 2;
      expect(cParity).toBe(eParity);
      expect(after.CORNERS.orientation.reduce((a, b) => a + b, 0) % 3).toBe(0);
      expect(after.EDGES.orientation.reduce((a, b) => a + b, 0) % 2).toBe(0);
    }
  });

  it('fallback disguise avoids direct inverses while preserving a valid F2L solve', async () => {
    const {buildFallbackDisguisedScramble, isInverseSequence} = await import('../src/domain/disguisedScramble');
    const {verifyF2LStatus} = await import('../src/domain/cube');
    const items = buildPracticeDeckItems(loadDataset());
    const sample = items.slice(0, 20);

    for (const item of sample) {
      const disguised = buildFallbackDisguisedScramble(item.scrambleSetup, item.solvingAlgorithm, () => 0.1);
      expect(isInverseSequence(disguised, item.solvingAlgorithm)).toBe(false);
      expect(verifyF2LStatus(disguised, item.solvingAlgorithm)).not.toBe('invalid');
    }
  });

  it('never mutates kpuzzle.defaultPattern() across consecutive isolated patterns and preserves unaffected F2L slots', async () => {
    const {cube3x3x3} = await import('cubing/puzzles');
    const {KPattern} = await import('cubing/kpuzzle');
    const {
      buildIsolatedPattern,
      findCenterResetRotation,
      preservesUnaffectedF2LAndCross,
      randomizeFreeLastLayer,
    } = await import('../src/domain/disguisedScramble');

    const kpuzzle = await cube3x3x3.kpuzzle();
    const solvedSnapshot = JSON.stringify(kpuzzle.defaultPattern().patternData);
    const items = buildPracticeDeckItems(loadDataset()).slice(0, 12);

    for (const item of items) {
      const base = kpuzzle.defaultPattern().applyAlg(item.scrambleSetup);
      const resetRot = findCenterResetRotation(base.patternData.CENTERS.pieces);
      const canonical = resetRot
        ? kpuzzle.defaultPattern().applyAlg(`${resetRot} ${item.scrambleSetup}`)
        : base;
      const canonData = canonical.patternData as any;
      const randomized = randomizeFreeLastLayer(canonData);
      const isolated = buildIsolatedPattern(kpuzzle, KPattern, randomized);

      expect(preservesUnaffectedF2LAndCross(canonData, isolated.patternData as any)).toBe(true);
      expect(JSON.stringify(kpuzzle.defaultPattern().patternData)).toBe(solvedSnapshot);
    }

    // Sanity check: disturbing a cross edge must be rejected by preservesUnaffectedF2LAndCross.
    const solvedData = kpuzzle.defaultPattern().patternData as any;
    const broken = kpuzzle.defaultPattern().applyAlg('D').patternData as any;
    expect(preservesUnaffectedF2LAndCross(solvedData, broken)).toBe(false);
  });

  it("normalizes double-prime moves like r2' and R2' to standard double turns", async () => {
    const {normalizeMoveSeq} = await import('../src/domain/disguisedScramble');
    expect(normalizeMoveSeq("r2' U2' R2' F2' M2' D2' L2' B2'")).toBe('r2 U2 R2 F2 M2 D2 L2 B2');
    expect(normalizeMoveSeq("R U' r2' F' R2' U2")).toBe("R U' r2 F' R2 U2");
  });
});

describe('pre-baked rotationless practice scrambles', () => {
  const PREBAKED_PATH = resolve(process.cwd(), 'public/assets/aistudio/f2l-prebaked-scrambles.json');

  it('merges and cancels trailing U turns for all AUF options cleanly', () => {
    expect(mergeAufOntoScramble("R U R' U", '')).toBe("R U R' U");
    expect(mergeAufOntoScramble("R U R' U", 'U')).toBe("R U R' U2");
    expect(mergeAufOntoScramble("R U R' U", "U'")).toBe("R U R'");
    expect(mergeAufOntoScramble("R U R' U", 'U2')).toBe("R U R' U'");
    expect(mergeAufOntoScramble("R U R' U2", 'U')).toBe("R U R' U'");
    expect(mergeAufOntoScramble("R U R' U'", "U'")).toBe("R U R' U2");
    expect(mergeAufOntoScramble("R U R'", 'U2')).toBe("R U R' U2");
  });

  it('skips variants that match the inverse of the user preferred algorithm', () => {
    const variants = ["R U R' U'", "F' U' F U", "L U2 L'"];
    expect(pickPrebakedScramble(variants, "U R U' R'", '', 0)).toBe("F' U' F U");
    expect(pickPrebakedScramble(variants, "U R U' R'", '', 1)).toBe("L U2 L'");
    expect(pickPrebakedScramble(variants, "U R U' R'", 'U', 0)).toBe("F' U' F U2");
  });

  it('ships 3 unique verified <U,R,F,D,L,B> scrambles with zero rotations for all 380 setups', async () => {
    const {cube3x3x3} = await import('cubing/puzzles');
    const {findCenterResetRotation, isInverseSequence, preservesUnaffectedF2LAndCross} = await import(
      '../src/domain/disguisedScramble'
    );

    const payload = JSON.parse(readFileSync(PREBAKED_PATH, 'utf8')) as PrebakedScramblePayload;
    const items = buildPracticeDeckItems(loadDataset());
    const kpuzzle = await cube3x3x3.kpuzzle();
    const allowedRe = /^[URFDLB](?:2|')?$/;

    const archive = JSON.parse(readFileSync('public/assets/aistudio/f2l-algorithms_10f4da0c.json', 'utf8'));
    expect(Object.keys(payload.scrambles)).toHaveLength(380);

    for (const item of items) {
      const variants = payload.scrambles[item.key];
      expect(variants, `missing variants for ${item.key}`).toBeDefined();
      expect(variants).toHaveLength(3);
      expect(new Set([...variants, item.scrambleSetup]).size).toBe(4);
      const setup = archive.records.find((r: {category: string; case: string; slot: string}) =>
        r.slot === item.slot && (item.kind === 'core'
          ? r.category === 'F2L' && Number(r.case) === item.caseNo
          : r.category === 'Advanced F2L' && r.case === item.caseId)).setup;

      const base = kpuzzle.defaultPattern().applyAlg(setup);
      const resetRot = findCenterResetRotation(base.patternData.CENTERS.pieces);
      const canonical = resetRot
        ? kpuzzle.defaultPattern().applyAlg(`${resetRot} ${setup}`)
        : base;
      const canonData = canonical.patternData as any;

      for (const scramble of [...variants, item.scrambleSetup]) {
        const tokens = scramble.split(/\s+/).filter(Boolean);
        expect(tokens.length).toBeGreaterThan(0);
        for (const tok of tokens) {
          expect(allowedRe.test(tok), `disallowed move ${tok} in ${item.key}: ${scramble}`).toBe(true);
        }
        expect(isInverseSequence(scramble, item.solvingAlgorithm)).toBe(false);

        const applied = kpuzzle.defaultPattern().applyAlg(scramble).patternData as any;
        expect(applied.CENTERS.pieces).toEqual([0, 1, 2, 3, 4, 5]);
        expect(preservesUnaffectedF2LAndCross(canonData, applied)).toBe(true);
      }
    }
  });
});
