import {describe, expect, it} from 'vitest';
import {buildBackupPayload, parseBackupJson} from '../src/domain/backup';
import {
  SORTED_THEMES,
  THEMES,
  getLockedColorMode,
  resolveEffectiveColorMode,
  resolveThemeAndMode,
} from '../src/data/themes';
import {countMoveMetrics, countMoves, tokenizeMoves} from '../src/domain/cube';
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
  DEFAULT_SLOW_SOLVE_MS,
  getCaseRecentTimedAverageMs,
  getCaseSlowThresholdMs,
  qualityFromAttempt,
} from '../src/domain/srs';
import type {HistoryEntry} from '../src/types';
import {
  clearAllStoredData,
  CURRENT_SCHEMA_VERSION,
  EXTRA_STORAGE_KEYS,
  getDefaultState,
  migrateState,
  normalizeState,
  STORAGE_KEYS,
} from '../src/domain/storage';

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
  it('exposes the 8 curated themes in order and keeps SORTED_THEMES alphabetical', () => {
    expect(THEMES.map(t => t.id)).toEqual([
      'studio',
      'hardware',
      'crimson-velvet',
      'digital-nostalgia',
      'pitch-obsidian',
      'rpg-quest',
      'sakura-ink',
      'brick-studio',
    ]);
    expect(SORTED_THEMES.length).toBe(THEMES.length);
    const names = SORTED_THEMES.map(t => t.name);
    const sorted = [...names].sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sorted);
  });

  it('falls back cleanly to Studio dark mode for removed or unknown theme IDs', () => {
    expect(resolveThemeAndMode('comic-book', 'light')).toEqual({
      theme: 'studio',
      colorMode: 'dark',
    });
    expect(resolveThemeAndMode('pixel-cabin', 'light')).toEqual({
      theme: 'studio',
      colorMode: 'dark',
    });
    expect(resolveThemeAndMode('unknown-theme', 'light')).toEqual({
      theme: 'studio',
      colorMode: 'dark',
    });
    const normalized = normalizeState({theme: 'retro-os', colorMode: 'light'});
    expect(normalized.theme).toBe('studio');
    expect(normalized.colorMode).toBe('dark');
  });

  it('allows both light and dark modes on every theme and defaults cubeStyle to realistic', () => {
    for (const item of THEMES) {
      expect(getLockedColorMode(item.id)).toBeNull();
      expect(resolveEffectiveColorMode(item.id, 'light')).toBe('light');
      expect(resolveEffectiveColorMode(item.id, 'dark')).toBe('dark');
      expect(resolveThemeAndMode(item.id, 'light')).toEqual({theme: item.id, colorMode: 'light'});
      expect(resolveThemeAndMode(item.id, 'dark')).toEqual({theme: item.id, colorMode: 'dark'});
    }
    expect(normalizeState({theme: 'digital-nostalgia', colorMode: 'dark'}).colorMode).toBe('dark');
    expect(normalizeState({theme: 'rpg-quest', colorMode: 'light'}).colorMode).toBe('light');
    expect(normalizeState({theme: 'brick-studio', colorMode: 'dark'}).theme).toBe('brick-studio');
    expect(getDefaultState().cubeStyle).toBe('realistic');
    expect(normalizeState({}).cubeStyle).toBe('realistic');
    expect(normalizeState({cubeStyle: 'flat'}).cubeStyle).toBe('flat');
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
      fingerTrickPrefs: {dominantHand: 'left'},
      enhancedFingerTrickRealism: false,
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
    expect('fingerTrickPrefs' in cleaned).toBe(false);
    expect('enhancedFingerTrickRealism' in cleaned).toBe(false);
    expect(Object.keys(cleaned.algMeta || {})).toEqual(["std-1|Front Right|R U R'"]);
    expect('fingerTrick' in (cleaned.algMeta?.["std-1|Front Right|R U R'"] || {})).toBe(false);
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

describe('adaptive review speed threshold and recognition timing persistence', () => {
  const makeEntry = (
    caseNo: number,
    durationMs: number | null,
    result: HistoryEntry['result'] = 'correct',
    revealed?: boolean,
  ): HistoryEntry => ({
    case: caseNo,
    slot: 'Front Right',
    result,
    durationMs,
    ...(revealed !== undefined ? {revealed} : {}),
    at: '2026-12-26T10:00:00.000Z',
  });

  it('uses 6000ms fallback until 5 qualifying solves exist, then averages up to the last 12 correct, unassisted, unrevealed solves', () => {
    const fourQualifying: HistoryEntry[] = [
      makeEntry(7, 2000), // legacy entry (revealed undefined) counts
      makeEntry(7, 2200, 'correct', false),
      makeEntry(7, 1800, 'correct', false),
      makeEntry(7, 2000, 'correct', false),
      makeEntry(7, 5000, 'incorrect', false), // ignored: incorrect
      makeEntry(7, 4500, 'assisted', false), // ignored: assisted
      makeEntry(7, 4000, 'correct', true), // ignored: revealed
      makeEntry(8, 1000, 'correct', false), // ignored: different case
      makeEntry(7, null, 'correct', false), // ignored: untimed
    ];
    expect(getCaseRecentTimedAverageMs(fourQualifying, 7)).toBeNull();
    expect(getCaseSlowThresholdMs(fourQualifying, 7)).toBe(DEFAULT_SLOW_SOLVE_MS);
    expect(qualityFromAttempt(true, false, 5500, getCaseSlowThresholdMs(fourQualifying, 7))).toBe(5);
    expect(qualityFromAttempt(true, false, 6500, getCaseSlowThresholdMs(fourQualifying, 7))).toBe(4);

    // Between 5 and 12 qualifying solves: averages all qualifying solves (e.g., 6)
    const sixQualifying: HistoryEntry[] = [
      ...fourQualifying,
      makeEntry(7, 2400, 'correct', false),
      makeEntry(7, 1600), // legacy unrevealed
    ];
    expect(getCaseRecentTimedAverageMs(sixQualifying, 7)).toBe(2000);
    expect(getCaseSlowThresholdMs(sixQualifying, 7)).toBe(2500);

    // More than 12 qualifying solves: only the last 12 qualifying solves count
    const fourteenQualifying: HistoryEntry[] = [
      makeEntry(7, 10000, 'correct', false), // dropped (>12th)
      makeEntry(7, 9000, 'correct', false), // dropped (>12th)
      ...Array.from({length: 12}, () => makeEntry(7, 2000, 'correct', false)),
      makeEntry(7, 8000, 'correct', true), // ignored: revealed
      makeEntry(7, 7000, 'assisted', false), // ignored: assisted
      makeEntry(7, 6000, 'incorrect', false), // ignored: incorrect
    ];
    expect(getCaseRecentTimedAverageMs(fourteenQualifying, 7)).toBe(2000);
    const threshold = getCaseSlowThresholdMs(fourteenQualifying, 7);
    expect(threshold).toBe(2500);
    expect(qualityFromAttempt(true, false, 2400, threshold)).toBe(5);
    expect(qualityFromAttempt(true, false, 2500, threshold)).toBe(5);
    expect(qualityFromAttempt(true, false, 2600, threshold)).toBe(4);
    expect(qualityFromAttempt(true, true, 1200, threshold)).toBe(3);
    expect(qualityFromAttempt(false, false, 1200, threshold)).toBe(1);
  });

  it('defaults recognitionTiming to false on legacy saves and preserves split times and revealed flag in backups', () => {
    const legacy = normalizeState({
      practice: {timer: true},
      history: [{case: 1, slot: 'Front Right', result: 'correct', durationMs: 2400, at: '2026-12-20T10:00:00.000Z'}],
    });
    expect(legacy.practice.recognitionTiming).toBe(false);
    expect(legacy.history[0].revealed).toBeUndefined();

    const base = getDefaultState();
    base.practice.recognitionTiming = true;
    base.history = [
      {
        case: 3,
        slot: 'Front Right',
        result: 'correct',
        durationMs: 2150,
        recognitionMs: 850,
        executionMs: 1300,
        revealed: false,
        at: '2026-12-26T10:05:00.000Z',
      },
      {
        case: 3,
        slot: 'Front Right',
        result: 'assisted',
        durationMs: 3100,
        revealed: true,
        at: '2026-12-26T10:06:00.000Z',
      },
    ];
    const parsed = parseBackupJson(JSON.stringify(buildBackupPayload(base)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.state.practice.recognitionTiming).toBe(true);
    expect(parsed.state.history[0].recognitionMs).toBe(850);
    expect(parsed.state.history[0].executionMs).toBe(1300);
    expect(parsed.state.history[0].revealed).toBe(false);
    expect(parsed.state.history[1].revealed).toBe(true);
  });
});
