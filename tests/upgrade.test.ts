import {describe, expect, it} from 'vitest';
import {ADVANCED_LESSONS} from '../src/data/lessons';
import {buildBackupPayload, parseBackupJson} from '../src/domain/backup';
import {generateHiddenPieceQuestion, locateStickerZone} from '../src/domain/coachingDrills';
import {SORTED_THEMES, THEMES} from '../src/data/themes';
import {applyMoves, countMoveMetrics, countMoves, createSolvedCube, isValidNotation, stickerToGrid, tokenizeMoves} from '../src/domain/cube';
import {
  computeCoachingActivitySummary,
  computeSolveConsistency,
  generateCoachingInsights,
} from '../src/domain/insights';
import {
  checkLiveMovesSolveF2L,
  clearSavedMacAddress,
  computeLiveTps,
  computeSplitFromMoves,
  detectSmartCubeSupport,
  getSavedMacAddress,
  normalizeMacAddress,
  saveMacAddress,
} from '../src/domain/smartCube';
import {formatBluetoothError} from '../src/domain/smartCubeClient';
import {
  clearAllStoredData,
  CURRENT_SCHEMA_VERSION,
  EXTRA_STORAGE_KEYS,
  getDefaultState,
  migrateState,
  normalizeState,
  STORAGE_KEYS,
} from '../src/domain/storage';
import type {HistoryEntry} from '../src/types';

describe('countMoveMetrics (HTM, QTM, STM)', () => {
  it('computes outer, double-prime, slice, and rotation moves accurately', () => {
    expect(countMoveMetrics(tokenizeMoves("R U R' U'"))).toEqual({htm: 4, qtm: 4, stm: 4});
    expect(countMoveMetrics(tokenizeMoves("L U2' L'"))).toEqual({htm: 3, qtm: 4, stm: 3});
    expect(countMoveMetrics(tokenizeMoves("M' U2 M"))).toEqual({htm: 5, qtm: 6, stm: 3});
    expect(countMoveMetrics(tokenizeMoves("M2 E S"))).toEqual({htm: 6, qtm: 8, stm: 3});
    expect(countMoveMetrics(tokenizeMoves("y x' R U R'"))).toEqual({htm: 3, qtm: 3, stm: 3});
  });
});

describe('countMoves (simple move count)', () => {
  it('counts U2 as 2, M as 1, M2 as 2, and ignores x/y/z rotations', () => {
    expect(countMoves(tokenizeMoves("R U R' U'"))).toBe(4);
    expect(countMoves(tokenizeMoves("L U2' L'"))).toBe(4);
    expect(countMoves(tokenizeMoves('U2'))).toBe(2);
    expect(countMoves(tokenizeMoves("M' U2 M"))).toBe(4);
    expect(countMoves(tokenizeMoves('M2 E S'))).toBe(4);
    expect(countMoves(tokenizeMoves("y x' z2 R U2 R'"))).toBe(4);
  });
});

describe('unified themes, compact layout persistence, and full reset', () => {
  it('exposes all 22 themes in one alphabetically sorted list', () => {
    expect(SORTED_THEMES.length).toBe(THEMES.length);
    const names = SORTED_THEMES.map(t => t.name);
    const sorted = [...names].sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sorted);
  });

  it('persists compactLayout inside normalized viewState and resets it on default state', () => {
    const normalized = normalizeState({
      viewState: {scrollBySection: {}, compactLayout: true},
    });
    expect(normalized.viewState?.compactLayout).toBe(true);
    expect(getDefaultState().viewState?.compactLayout).toBe(false);
  });

  it('clears all tracked app localStorage keys on full reset', () => {
    const store = new Map<string, string>();
    const prev = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    try {
      const allKeys = [...Object.values(STORAGE_KEYS), ...EXTRA_STORAGE_KEYS];
      allKeys.forEach(k => store.set(k, 'saved'));
      clearAllStoredData();
      allKeys.forEach(k => expect(store.has(k)).toBe(false));
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: prev});
    }
  });
});

describe('schema versioning, migration, and backup v2', () => {
  it('migrates legacy unversioned state to v2 preserving progress and adding safe defaults', () => {
    const legacy = {
      page: 'learn',
      learnDetail: true,
      learnStatus: {1: 'Learned', 2: 'Learning'},
      preferred: {'1|Front Right': "R U R'"},
      theme: 'studio',
      practice: {mastered: {'1|Front Right': true}, streaks: {'1|Front Right': 3}},
    };
    const migrated = migrateState(legacy);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.operatingMode).toBe('standard');
    expect(migrated.page).toBe('cases');
    expect(migrated.caseDetail).toBe(true);
    expect(migrated.learnStatus[1]).toBe('Learned');
    expect(migrated.preferred['1|Front Right']).toBe("R U R'");
    expect(migrated.practice.mastered['1|Front Right']).toBe(true);
    expect(migrated.algMeta).toEqual({});
    expect(migrated.coachingLog).toEqual([]);
    expect(migrated.completedLessons).toEqual([]);
    expect(migrated.inspectionEnabled).toBe(false);
  });

  it('sanitizes invalid algMeta, coachingLog, and completedLessons entries', () => {
    const cleaned = normalizeState({
      operatingMode: 'invalid-mode',
      algMeta: {
        'std-1|Front Right|R U R\'': {favorite: true, comfort: 5, note: 'Smooth', fingerTrick: 'Index push'},
        'bad-empty': {comfort: 9, note: '   '},
      },
      coachingLog: [
        {id: '1', kind: 'deduction', at: '2026-12-01T10:00:00.000Z', success: true},
        {id: '2', kind: 'fake-kind', at: '2026-12-01T10:00:00.000Z'},
      ],
      completedLessons: ['keyhole', 'keyhole', '', 42],
    });
    expect(cleaned.operatingMode).toBe('standard');
    expect(Object.keys(cleaned.algMeta || {})).toEqual(["std-1|Front Right|R U R'"]);
    expect(cleaned.coachingLog).toHaveLength(1);
    expect(cleaned.completedLessons).toEqual(['keyhole']);
  });

  it('round-trips new v2 fields cleanly through backup JSON export/import', () => {
    const base = getDefaultState();
    base.operatingMode = 'standard';
    base.inspectionEnabled = true;
    base.algMeta = {"std-1|Front Right|R U R'": {favorite: true, comfort: 4, note: 'Fast'}};
    base.completedLessons = ['keyhole', 'pair-preservation'];
    base.coachingLog = [
      {id: 'c1', kind: 'cross-plus-1', at: '2026-12-10T12:00:00.000Z', paused: false, success: true},
    ];
    const payload = buildBackupPayload(base, new Date('2026-12-10T12:05:00.000Z'));
    expect(payload.version).toBe(CURRENT_SCHEMA_VERSION);
    const parsed = parseBackupJson(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.summary.lessonsCompleted).toBe(2);
    expect(parsed.summary.coachingEntries).toBe(1);
    expect(parsed.state.inspectionEnabled).toBe(true);
    expect(parsed.state.algMeta?.["std-1|Front Right|R U R'"]?.favorite).toBe(true);
    expect(parsed.state.completedLessons).toEqual(['keyhole', 'pair-preservation']);
  });
});

describe('Smart Cube capability detection', () => {
  it('reports iOS Web Bluetooth limitation honestly', () => {
    const cap = detectSmartCubeSupport(
      {userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'},
      {isSecureContext: true},
    );
    expect(cap.status).toBe('ios-unsupported');
    expect(cap.supported).toBe(false);
    expect(cap.isIos).toBe(true);
  });

  it('reports unsupported browser when navigator.bluetooth is missing', () => {
    const cap = detectSmartCubeSupport(
      {userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/130.0'},
      {isSecureContext: true},
    );
    expect(cap.status).toBe('browser-unsupported');
    expect(cap.supported).toBe(false);
  });

  it('detects insecure context before checking Bluetooth', () => {
    const cap = detectSmartCubeSupport(
      {userAgent: 'Chrome/130.0'},
      {isSecureContext: false},
    );
    expect(cap.status).toBe('insecure-context');
    expect(cap.supported).toBe(false);
  });

  it('detects Web Bluetooth when present on HTTPS and enables real pairing', () => {
    const cap = detectSmartCubeSupport(
      {userAgent: 'Chrome/130.0', bluetooth: {}},
      {isSecureContext: true},
    );
    expect(cap.status).toBe('supported');
    expect(cap.supported).toBe(true);
    expect(cap.summary.toLowerCase()).toContain('supports web bluetooth');
  });

  it('normalizes and validates 48-bit Bluetooth MAC addresses', () => {
    expect(normalizeMacAddress('ab:cd:ef:12:34:56')).toBe('AB:CD:EF:12:34:56');
    expect(normalizeMacAddress('ab-cd-ef-12-34-56')).toBe('AB:CD:EF:12:34:56');
    expect(normalizeMacAddress('abcdef123456')).toBe('AB:CD:EF:12:34:56');
    expect(normalizeMacAddress('  11 22 33 44 55 66  ')).toBe('11:22:33:44:55:66');
    expect(normalizeMacAddress('not-a-mac')).toBeNull();
    expect(normalizeMacAddress('AB:CD:EF:12:34')).toBeNull();
    expect(normalizeMacAddress('GG:CD:EF:12:34:56')).toBeNull();
  });

  it('persists, reads, and clears saved MAC address safely', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    };
    expect(getSavedMacAddress(storage)).toBe('');
    expect(saveMacAddress('invalid', storage)).toBeNull();
    expect(saveMacAddress('aa-bb-cc-dd-ee-ff', storage)).toBe('AA:BB:CC:DD:EE:FF');
    expect(getSavedMacAddress(storage)).toBe('AA:BB:CC:DD:EE:FF');
    clearSavedMacAddress(storage);
    expect(getSavedMacAddress(storage)).toBe('');
  });

  it('computes real TPS and recognition/execution splits from move timestamps', () => {
    expect(computeLiveTps([])).toBeNull();
    expect(computeLiveTps([1000])).toBeNull();
    expect(computeLiveTps([1000, 1000])).toBeNull();
    expect(computeLiveTps([1000, 1250, 1500, 1750, 2000])).toBe(5);

    expect(computeSplitFromMoves(1000, [])).toEqual({
      recognitionMs: null,
      executionMs: null,
      totalMs: null,
    });
    expect(computeSplitFromMoves(1000, [1800, 2050, 2300])).toEqual({
      recognitionMs: 800,
      executionMs: 500,
      totalMs: 1300,
    });
  });

  it('verifies live captured moves against setup via cube engine', () => {
    expect(checkLiveMovesSolveF2L("R U R'", [])).toBe('invalid');
    expect(checkLiveMovesSolveF2L("R U R'", ['R', "U'", "R'"])).toBe('full');
    expect(checkLiveMovesSolveF2L("R U R'", ['U'])).toBe('invalid');
  });

  it('formats common Bluetooth errors into plain language', () => {
    const cancelErr = Object.assign(new Error('User cancelled the requestDevice() chooser.'), {name: 'NotFoundError'});
    expect(formatBluetoothError(cancelErr).toLowerCase()).toContain('cancelled');
    expect(formatBluetoothError(new Error('Failed to decrypt payload')).toLowerCase()).toContain('mac address');
  });
});

describe('Advanced F2L lessons integrity', () => {
  it('contains all 7 structured lessons with valid notation examples', () => {
    expect(ADVANCED_LESSONS).toHaveLength(7);
    const ids = ADVANCED_LESSONS.map(l => l.id);
    expect(ids).toEqual([
      'keyhole',
      'pseudoslotting',
      'multislotting',
      'pair-preservation',
      'efficient-insertion',
      'edge-orientation-awareness',
      'eo-zbls-concepts',
    ]);
    for (const lesson of ADVANCED_LESSONS) {
      expect(isValidNotation(lesson.visualExample.setup), `${lesson.id} setup`).toBe(true);
      expect(isValidNotation(lesson.visualExample.sequence), `${lesson.id} sequence`).toBe(true);
      expect(lesson.howItWorks.length).toBeGreaterThan(0);
      expect(lesson.commonMistakes.length).toBeGreaterThan(0);
      expect(lesson.whenNotToUse.length).toBeGreaterThan(10);
    }
    expect(ADVANCED_LESSONS.find(l => l.id === 'eo-zbls-concepts')?.kind).toBe('conceptual');
  });
});

describe('Hidden-Piece Deduction engine verification', () => {
  it('computes piece zones matching real cube.ts applyMoves state', () => {
    // R lifts FR corner (D:2) to the U layer
    expect(locateStickerZone('R', 'D:2')).toBe('U layer');
    // R U' R' moves D:2 to U layer as well; verify exact match against applyMoves manually
    const seq = "R U R'";
    const after = applyMoves(createSolvedCube(), tokenizeMoves(seq));
    const entry = Object.entries(after).find(([, v]) => v.homeFace === 'D' && v.homeIndex === 2)!;
    const [face, idx] = entry[0].split(':');
    const grid = stickerToGrid(face as 'U' | 'D' | 'F' | 'B' | 'L' | 'R', Number(idx));
    const expectedZone =
      grid.p[1] === 1
        ? 'U layer'
        : grid.p[0] === 1 && grid.p[2] === 1
          ? 'Front Right'
          : grid.p[0] === -1 && grid.p[2] === 1
            ? 'Front Left'
            : grid.p[0] === 1 && grid.p[2] === -1
              ? 'Back Right'
              : 'Back Left';
    expect(locateStickerZone(seq, 'D:2')).toBe(expectedZone);

    for (let i = 0; i < 6; i += 1) {
      const q = generateHiddenPieceQuestion(i);
      expect(q.options).toContain(q.correctZone);
      expect(isValidNotation(q.sequence)).toBe(true);
    }
  });
});

describe('Coaching insights and solve consistency', () => {
  it('emits zero insights and null averages on blank state', () => {
    const empty = getDefaultState();
    expect(generateCoachingInsights(empty)).toEqual([]);
    expect(computeSolveConsistency([])).toEqual({
      count: 0,
      bestMs: null,
      worstMs: null,
      meanMs: null,
      medianMs: null,
      stdDevMs: null,
      ao5Ms: null,
      ao12Ms: null,
    });
  });

  it('computes mean, median, stdDev, Ao5, and Ao12 accurately', () => {
    const times = [1000, 2000, 3000, 4000, 10000];
    const history: HistoryEntry[] = times.map((durationMs, idx) => ({
      case: 1,
      slot: 'Front Right',
      result: 'correct',
      durationMs,
      at: new Date(2026, 11, 1, 12, idx).toISOString(),
    }));
    const stats = computeSolveConsistency(history);
    expect(stats.count).toBe(5);
    expect(stats.bestMs).toBe(1000);
    expect(stats.worstMs).toBe(10000);
    expect(stats.meanMs).toBe(4000);
    expect(stats.medianMs).toBe(3000);
    // Ao5 drops 1000 and 10000 -> mean of 2000, 3000, 4000 = 3000
    expect(stats.ao5Ms).toBe(3000);
    expect(stats.ao12Ms).toBeNull();
    expect(stats.stdDevMs).toBeGreaterThan(0);
  });

  it('generates real data-backed insights when history shows a dip or slow case', () => {
    const state = getDefaultState();
    const now = new Date('2026-12-20T12:00:00.000Z');
    const history: HistoryEntry[] = [];
    // 10 strong earlier attempts
    for (let i = 0; i < 10; i += 1) {
      history.push({
        case: 1,
        slot: 'Front Right',
        result: 'correct',
        durationMs: 1800,
        rotations: 1,
        at: '2026-12-19T12:00:00.000Z',
      });
    }
    // 10 weak recent attempts on Back Left
    for (let i = 0; i < 10; i += 1) {
      history.push({
        case: 12,
        slot: 'Back Left',
        result: i < 2 ? 'correct' : 'incorrect',
        durationMs: 4500,
        rotations: 1,
        at: '2026-12-20T10:00:00.000Z',
      });
    }
    state.history = history;
    const insights = generateCoachingInsights(state, now);
    expect(insights.some(i => i.id === 'declining-accuracy')).toBe(true);
    expect(insights.some(i => i.id === 'weak-slot')).toBe(true);
    expect(insights.some(i => i.id === 'compare-slowest-case')).toBe(true);
    expect(insights.some(i => i.id === 'high-rotations')).toBe(true);
  });

  it('summarizes coaching activity without counting revealed recalls as clean success', () => {
    const summary = computeCoachingActivitySummary(
      [
        {id: '1', kind: 'cross-plus-1', at: '2026-12-20T00:00:00Z', paused: false, success: true},
        {id: '2', kind: 'cross-plus-1', at: '2026-12-20T00:01:00Z', paused: true, success: false},
        {id: '3', kind: 'recall', at: '2026-12-20T00:02:00Z', revealed: true, success: true},
        {id: '4', kind: 'recall', at: '2026-12-20T00:03:00Z', revealed: false, success: true},
      ],
      ['keyhole'],
    );
    expect(summary.lessonsCompletedCount).toBe(1);
    expect(summary.crossPlus1Count).toBe(2);
    expect(summary.crossPlus1NoPausePct).toBe(50);
    expect(summary.recallCount).toBe(2);
    expect(summary.recallSuccessPct).toBe(50);
  });
});
