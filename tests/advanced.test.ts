import {applyCoreStatusToSlots, applyAdvancedStatusToSlots} from '../src/domain/learnProgress';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import {buildAlgorithmArchive, type RawArchivePayload} from '../src/domain/algorithmArchive';
import {exportBackupJson, parseBackupJson} from '../src/domain/backup';
import {
  applyMoves,
  customAlgorithmError,
  isRotationless,
  withoutCubeRotations,
  countMoveMetrics,
  createSolvedCube,
  getF2LVerificationData,
  getInvolvedSlots,
  getTargetSolveSlot,
  isValidNotation,
  parseMove,
  resolveStickerVisual,
  tokenizeMoves,
  verifyF2LStatus,
} from '../src/domain/cube';
import {F2L_CASES} from '../src/data/cases';
import {SLOTS} from '../src/data/slots';
import {getDefaultState, normalizeState} from '../src/domain/storage';
import {makeAdvancedSlotKey, makeSlotKey} from '../src/data/slots';

const hasArchive = existsSync('public/assets/aistudio/f2l-algorithms_10f4da0c.json');
const rawJson = !hasArchive ? {records: []} : JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/assets/aistudio/f2l-algorithms_10f4da0c.json'), 'utf8'),
) as RawArchivePayload;

describe('double-prime flick notation (2\')', () => {
  it('parses, tokenizes, validates, and counts U2\', R2\', and L2\' as half-turns', () => {
    expect(parseMove("U2'")?.degrees).toBe(180);
    expect(parseMove("R2'")?.degrees).toBe(180);
    expect(parseMove("L2'")?.degrees).toBe(180);
    expect(tokenizeMoves("L U2' L' R U R'")).toEqual(['L', "U2'", "L'", 'R', 'U', "R'"]);
    expect(isValidNotation("R' U2' R2' U' R' U'")).toBe(true);
    expect(countMoveMetrics(tokenizeMoves("L U2' L'"))).toEqual({htm: 3, qtm: 4, stm: 3});
  });
});

describe('rotation-free algorithms', () => {
  it('rejects new rotations and converts legacy moves without changing the solve', () => {
    const seq = "x R U r M y' Fw E2 z2 L S' R' x' B";
    expect(customAlgorithmError(seq)).toMatch(/rotation/);
    expect(customAlgorithmError("r U2 M'")).toBeNull();
    const converted = withoutCubeRotations(seq);
    expect(isRotationless(converted)).toBe(true);
    const rotations = tokenizeMoves(seq).filter(t => /^[xyz]/.test(t));
    expect(applyMoves(createSolvedCube(), [...tokenizeMoves(converted), ...rotations]))
      .toEqual(applyMoves(createSolvedCube(), tokenizeMoves(seq)));
    const migrated = normalizeState({custom: {a: [seq]}, preferred: {a: seq, b: "y R"}});
    expect(migrated.custom.a).toEqual([converted]);
    expect(migrated.preferred).toEqual({a: converted});
  });

  it('keeps every curated and archived case covered without rotations', () => {
    for (const c of F2L_CASES) {
      for (const slot of SLOTS) {
        const data = c.slots[slot];
        for (const alg of [data.algorithm, ...data.alternatives]) {
          expect(isRotationless(alg), alg).toBe(true);
          expect(verifyF2LStatus(data.setup, alg), alg).toBe('full');
        }
      }
    }
    for (const rec of rawJson.records) {
      for (const {algorithm} of [rec, ...(rec.alternatives || [])]) {
        expect(isRotationless(algorithm), algorithm).toBe(true);
        if (rec.category === 'F2L') expect(verifyF2LStatus(rec.setup, algorithm), algorithm).toBe('full');
      }
    }
  }, 30000);
});

describe.runIf(hasArchive)('rotation-free algorithm archive ingestion', () => {
  const archive = buildAlgorithmArchive(rawJson);

  it('preserves exact counts across all 2,295 sequences in the attached JSON', () => {
    expect(archive.standardRecordCount).toBe(164);
    expect(archive.standardAlternativeCount).toBe(1454);
    expect(archive.advancedRecordCount).toBe(216);
    expect(archive.advancedAlternativeCount).toBe(461);
    expect(archive.totalSequences).toBe(2295);
    expect(archive.advancedCases).toHaveLength(54);
  });

  it('keeps F2L-1 Front Right extras verbatim and includes all Advanced F2L subgroups', () => {
    expect(archive.standardRawCount[makeSlotKey(1, 'Front Right')]).toBe(27);
    expect(archive.standardExtras[makeSlotKey(1, 'Front Right')].length).toBe(25);

    const bySubgroup = archive.advancedCases.reduce<Record<string, number>>((acc, c) => {
      acc[c.subgroup] = (acc[c.subgroup] || 0) + 1;
      return acc;
    }, {});
    expect(bySubgroup).toEqual({
      'Trapped Corner': 18,
      'Trapped Edge': 18,
      'Both Pieces Trapped': 18,
    });
    expect(archive.advancedById['1a']?.name).toBe('AF2L-1a');
  });

  it('validates every move token in all 2,295 sequences with zero unrecognized tokens', () => {
    const invalid: string[] = [];
    for (const rec of rawJson.records) {
      const seqs = [rec.algorithm, rec.setup, ...(rec.alternatives || []).map(a => a.algorithm)];
      for (const seq of seqs) {
        if (!isValidNotation(seq)) invalid.push(seq);
      }
    }
    expect(invalid).toEqual([]);
  });

  it('identifies both involved home slots for all 216 Advanced F2L setups and highlights every disturbed piece in F2L Focus', () => {
    const {rotations, f2lKeys} = getF2LVerificationData();
    const solved = createSolvedCube();

    for (const c of archive.advancedCases) {
      for (const slot of SLOTS) {
        const setup = c.slots[slot].setup;
        const involved = getInvolvedSlots(setup, slot);
        expect(involved, `${c.name} ${slot}`).toHaveLength(2);

        const afterSetup = applyMoves(solved, tokenizeMoves(setup));
        let bestBad = Number.POSITIVE_INFINITY;
        let bestDisturbed: string[] = [];
        for (const rot of rotations) {
          let bad = 0;
          const disturbed: string[] = [];
          for (const k of f2lKeys) {
            if (afterSetup[k].homeFace !== rot[k].homeFace) {
              bad += 1;
              disturbed.push(`${rot[k].homeFace}:${rot[k].homeIndex}`);
            }
          }
          if (bad < bestBad) {
            bestBad = bad;
            bestDisturbed = disturbed;
          }
        }
        for (const id of bestDisturbed) {
          const [hf, hi] = id.split(':');
          const vis = resolveStickerVisual(
            {homeFace: hf as 'U' | 'D' | 'F' | 'B' | 'L' | 'R', homeIndex: Number(hi)},
            slot,
            'white',
            'f2l-focus',
            involved,
          );
          expect(vis.dimmed, `${c.name} ${slot} ${id}`).toBe(false);
          expect(vis.highlighted, `${c.name} ${slot} ${id}`).toBe(true);
        }
      }
    }

    // AF2L-1 FR involves Front Right + Back Right (trapped corner in BR)
    const frBr = getInvolvedSlots(archive.advancedById['1'].slots['Front Right'].setup, 'Front Right');
    expect(new Set(frBr)).toEqual(new Set(['Front Right', 'Back Right']));

    // AF2L-2 Front Left ends in trailing y, so its disturbed home slots are Back Left + Front Right
    const adv2Fl = getInvolvedSlots(archive.advancedById['2'].slots['Front Left'].setup, 'Front Left');
    expect(new Set(adv2Fl)).toEqual(new Set(['Back Left', 'Front Right']));

    // AF2L-25 Back Right ends in trailing y' and still resolves exact home slots
    const adv25Br = getInvolvedSlots(archive.advancedById['25'].slots['Back Right'].setup, 'Back Right');
    expect(new Set(adv25Br)).toEqual(new Set(['Front Right', 'Back Right']));

    // In f2l-focus mode, focusing strictly on the solved pair (BR) highlights BR and dims the loose FR pair
    const brCornerSticker = {homeFace: 'R' as const, homeIndex: 8};
    const frCornerSticker = {homeFace: 'F' as const, homeIndex: 8};
    const visSingle = resolveStickerVisual(brCornerSticker, 'Front Right', 'white', 'f2l-focus');
    const visMulti = resolveStickerVisual(brCornerSticker, 'Front Right', 'white', 'f2l-focus', frBr);
    expect(visSingle.dimmed).toBe(true);
    expect(visMulti.dimmed).toBe(false);
    expect(visMulti.highlighted).toBe(true);

    const targetOnly = getTargetSolveSlot(archive.advancedById['1'].slots['Front Right'].setup, 'Front Right');
    expect(targetOnly).toEqual(['Back Right']);
    const visTargetBr = resolveStickerVisual(brCornerSticker, 'Front Right', 'white', 'f2l-focus', targetOnly);
    const visTargetFr = resolveStickerVisual(frCornerSticker, 'Front Right', 'white', 'f2l-focus', targetOnly);
    expect(visTargetBr.dimmed).toBe(false);
    expect(visTargetBr.highlighted).toBe(true);
    expect(visTargetFr.dimmed).toBe(true);
    expect(visTargetFr.highlighted).toBe(false);
  });

  it('focuses strictly on the single pair being solved across all 216 Advanced F2L setups and all 1-pair algorithms', () => {
    const {rotations, f2lKeys} = getF2LVerificationData();
    const solved = createSolvedCube();
    const slotCoords: Record<string, {x: number; z: number}> = {
      'Front Right': {x: 1, z: 1},
      'Front Left': {x: -1, z: 1},
      'Back Right': {x: 1, z: -1},
      'Back Left': {x: -1, z: -1},
    };
    const getSlot = (p: [number, number, number]) => {
      const dist = Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]);
      if (p[1] === 1 || dist === 1 || (p[1] === -1 && (p[0] === 0 || p[2] === 0))) return null;
      return Object.keys(slotCoords).find(s => slotCoords[s].x === p[0] && slotCoords[s].z === p[2] && p[1] <= 0) || null;
    };

    const getBadHome = (st: ReturnType<typeof createSolvedCube>) => {
      let best: {crossOk: boolean; bad: number; homes: string[]} | null = null;
      for (const rot of rotations) {
        let crossOk = true;
        let bad = 0;
        const homes = new Set<string>();
        for (const k of f2lKeys) {
          if (st[k].homeFace !== rot[k].homeFace) {
            bad += 1;
            const [f, i] = k.split(':');
            const [x, y, z] = (() => {
              const r = Math.floor(Number(i) / 3);
              const c = Number(i) % 3;
              if (f === 'D') return [c - 1, -1, 1 - r];
              if (f === 'F') return [c - 1, 1 - r, 1];
              if (f === 'B') return [1 - c, 1 - r, -1];
              if (f === 'R') return [1, 1 - r, 1 - c];
              return [-1, 1 - r, c - 1];
            })();
            if (getSlot([x, y, z]) === null) crossOk = false;
            const rf = rot[k].homeFace;
            const ri = rot[k].homeIndex;
            const rr = Math.floor(ri / 3);
            const rc = ri % 3;
            const hp: [number, number, number] =
              rf === 'U' ? [rc - 1, 1, rr - 1]
              : rf === 'D' ? [rc - 1, -1, 1 - rr]
              : rf === 'F' ? [rc - 1, 1 - rr, 1]
              : rf === 'B' ? [1 - rc, 1 - rr, -1]
              : rf === 'R' ? [1, 1 - rr, 1 - rc]
              : [-1, 1 - rr, rc - 1];
            const hs = getSlot(hp);
            if (hs) homes.add(hs);
          }
        }
        if (!best || (crossOk && !best.crossOk) || (crossOk === best.crossOk && bad < best.bad)) {
          best = {crossOk, bad, homes: Array.from(homes)};
        }
      }
      return best!;
    };

    expect(getTargetSolveSlot(archive.advancedById['2'].slots['Front Right'].setup, 'Front Right', archive.advancedById['2'].slots['Front Right'].algorithm)).toEqual(['Back Left']);
    expect(getTargetSolveSlot(archive.advancedById['25'].slots['Front Right'].setup, 'Front Right', archive.advancedById['25'].slots['Front Right'].algorithm)).toEqual(['Back Right']);
    expect(getTargetSolveSlot(archive.advancedById['26'].slots['Front Right'].setup, 'Front Right', archive.advancedById['26'].slots['Front Right'].algorithm)).toEqual(['Back Left']);

    for (const c of archive.advancedCases) {
      for (const slot of SLOTS) {
        const d = c.slots[slot];
        const st = applyMoves(solved, tokenizeMoves(d.setup));
        const startHome = getBadHome(st).homes;
        const fromSetup = getTargetSolveSlot(d.setup, slot);
        expect(fromSetup, `${c.name} ${slot}`).toHaveLength(1);
        expect(startHome, `${c.name} ${slot}`).toContain(fromSetup[0]);

        for (const alg of [d.algorithm, ...d.alternatives]) {
          const focus = getTargetSolveSlot(d.setup, slot, alg);
          expect(focus, `${c.name} ${slot} ${alg}`).toHaveLength(1);
          if (verifyF2LStatus(d.setup, alg) === 'partial') {
            const endHome = new Set(getBadHome(applyMoves(st, tokenizeMoves(alg))).homes);
            const actuallySolved = startHome.filter(h => !endHome.has(h));
            if (actuallySolved.length === 1) {
              expect(focus[0], `${c.name} ${slot} ${alg}`).toBe(actuallySolved[0]);
            }
          }
        }
      }
    }
  });

  it('verifies all 677 Advanced F2L sequences as full or valid 1-pair solves with zero invalid failures', () => {
    expect(verifyF2LStatus("L U L' U' R' U R", "M' f' E")).toBe('partial');

    let full = 0;
    let partial = 0;
    let invalid = 0;
    for (const c of archive.advancedCases) {
      for (const slot of SLOTS) {
        const data = c.slots[slot];
        for (const alg of [data.algorithm, ...data.alternatives]) {
          const st = verifyF2LStatus(data.setup, alg);
          if (st === 'full') full += 1;
          else if (st === 'partial') partial += 1;
          else invalid += 1;
        }
      }
    }
    expect(full).toBe(304);
    expect(partial).toBe(373);
    expect(invalid).toBe(0);
  });

  it('continues to flag the 5 genuinely broken upstream Standard F2L sequences as invalid', () => {
    expect(verifyF2LStatus("R U R' U'", "y2 r' U r f'")).toBe('invalid');
    expect(verifyF2LStatus("R U R' U'", "y x U' L U L'")).toBe('invalid');
    expect(verifyF2LStatus("R U R' U'", "x R' U R U'")).toBe('invalid');
    expect(verifyF2LStatus("L U L' U'", "r' U r f'")).toBe('invalid');
    expect(verifyF2LStatus("R' U' R d", "f U' f' r")).toBe('invalid');
  });

  it('checks all 380 generated practice positions against the intended solution', () => {
    const deck = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/assets/aistudio/f2l-case-scrambles_32dbcfff.json'), 'utf8'),
    ) as import('../src/domain/practiceScrambles').RawPracticeScramblePayload;
    expect(deck.records).toHaveLength(380);
    for (const rec of deck.records) {
      const ref = rawJson.records.find(r => r.category === rec.category && r.case === rec.case && r.slot === rec.slot)!;
      expect(rec.solving_algorithm).toBe(ref.algorithm);
      expect(verifyF2LStatus(rec.scramble_setup, ref.algorithm)).toBe(verifyF2LStatus(ref.setup, ref.algorithm));
    }
  });
});

describe('Advanced F2L state isolation and backups', () => {
  it('round-trips advancedLearnStatus and adv: preferred/custom keys without colliding with Standard state', () => {
    const base = getDefaultState();
    const advKey = makeAdvancedSlotKey('1', 'Front Right');
    const stdKey = makeSlotKey(1, 'Front Right');
    const state = {
      ...base,
      learnSlots: applyCoreStatusToSlots({}, 1, 'Learning'),
      advancedLearnSlots: applyAdvancedStatusToSlots(applyAdvancedStatusToSlots({}, '1', 'Learned'), '1a', 'Learning'),
      learnStatus: {1: 'Learning' as const},
      advancedLearnStatus: {'1': 'Learned' as const, '1a': 'Learning' as const},
      learnSearch: 'private text',
      advancedSearch: 'private text',
      preferred: {
        [stdKey]: "R' F R F'",
        [advKey]: "S R' S'",
      },
      custom: {
        [advKey]: ["R U' R' y R U' R'"],
      },
    };

    const json = exportBackupJson(state);
    expect(json).not.toContain('private text');
    const parsed = parseBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.summary.casesLearned).toBe(0);
    expect(parsed.summary.advancedCasesLearned).toBe(1);
    expect(parsed.state.learnStatus[1]).toBe('Learning');
    expect(parsed.state.advancedLearnStatus['1']).toBe('Learned');
    expect(parsed.state.advancedLearnStatus['1a']).toBe('Learning');
    expect(parsed.state.preferred[stdKey]).toBe("R' F R F'");
    expect(parsed.state.preferred[advKey]).toBe("S R' S'");
    expect(parsed.state.custom[advKey]).toEqual(["R U' R' B U' B'"]);
  });

  it('normalizes legacy saved states lacking Advanced F2L fields cleanly', () => {
    const legacy = normalizeState({learnStatus: {1: 'Learned'}, theme: 'studio'});
    expect(legacy.advancedLearnStatus).toEqual({});
    expect(legacy.advancedDetail).toBe(false);
    expect(legacy.advancedCaseId).toBe('1');
    expect(legacy.advancedSort).toBe('order');
  });
});
