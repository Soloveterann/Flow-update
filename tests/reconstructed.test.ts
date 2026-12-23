import {describe, expect, it} from 'vitest';
import {F2L_CASES} from '../src/data/cases.ts';
import {NOTATION_GROUPS} from '../src/data/notation.ts';
import {SLOTS} from '../src/data/slots.ts';
import {THEMES} from '../src/data/themes.ts';
import {verifyF2LSolved} from '../src/domain/cube.ts';
import {generateDisguisedScramble, generateFull3x3Scramble} from '../src/domain/scramble.ts';
import {getDefaultState, loadInitialState, normalizeState, STORAGE_KEYS} from '../src/domain/storage.ts';

describe('reconstructed F2L Flow data and domain logic', () => {
  it('checks all 41 canonical cases, 4 slots, 164 main algs, alternatives, and setups', () => {
    expect(F2L_CASES).toHaveLength(41);
    expect(F2L_CASES.map(c => c.case)).toEqual(Array.from({length: 41}, (_, index) => index + 1));
    expect(SLOTS).toEqual(['Front Right', 'Front Left', 'Back Right', 'Back Left']);

    let mainCount = 0;
    let setupCount = 0;
    let altArrays = 0;
    for (const c of F2L_CASES) {
      for (const slot of SLOTS) {
        const info = c.slots[slot];
        expect(info.algorithm.length).toBeGreaterThan(0);
        expect(info.setup.length).toBeGreaterThan(0);
        expect(Array.isArray(info.alternatives)).toBe(true);
        mainCount++;
        setupCount++;
        altArrays++;
      }
    }
    expect(mainCount).toBe(164);
    expect(setupCount).toBe(164);
    expect(altArrays).toBe(164);
  });

  it('preserves all 12 original themes, 10 new themes, and 6 notation groups', () => {
    expect(THEMES).toHaveLength(22);
    expect(THEMES.map(t => t.name)).toEqual([
      'Studio',
      'Pitch Obsidian',
      'Retro 90s OS',
      'Violet Brutalist',
      'Hardware Telemetry',
      'Crimson Velvet',
      'Pixel Cabin',
      'Arctic Cobalt',
      'Matcha Paper',
      'Solar Amber',
      'Sakura Ink',
      'Nordic Slate',
      'Comic Book',
      'Street Cartoon',
      'Y2K Chrome',
      'Digital Nostalgia',
      'RPG Quest',
      'Japanese Editorial',
      'Sketchbook',
      'Blueprint Studio',
      'Industrial',
      'Risograph',
    ]);
    for (const theme of THEMES) {
      expect(theme.palettes.light).toBeTruthy();
      expect(theme.palettes.dark).toBeTruthy();
    }
    expect(NOTATION_GROUPS).toHaveLength(6);
  });

  it('verifies all 164 canonical setup + algorithm pairs solve the first two layers', () => {
    for (const c of F2L_CASES) {
      for (const slot of SLOTS) {
        const info = c.slots[slot];
        expect(verifyF2LSolved(info.setup, info.algorithm), `F2L-${c.case} ${slot}`).toBe(true);
      }
    }
  });

  it('generates short disguised scrambles across all 164 case-slot pairs', () => {
    for (const c of F2L_CASES) {
      for (const slot of SLOTS) {
        const info = c.slots[slot];
        const scramble = generateDisguisedScramble(info, slot, '', info.algorithm, '');
        expect(scramble.length).toBeGreaterThan(0);
        expect(scramble).not.toBe(info.setup);
        expect(verifyF2LSolved(scramble, info.algorithm), `scramble F2L-${c.case} ${slot}`).toBe(true);
      }
    }
  });

  it('generates valid 20-move 3x3 scrambles without same-face repetition', () => {
    const scramble = generateFull3x3Scramble('');
    const moves = scramble.split(/\s+/);
    expect(moves).toHaveLength(20);
    for (let i = 0; i < moves.length; i++) {
      expect(moves[i]).toMatch(/^[URFDLB](2|')?$/);
      if (i > 0) expect(moves[i][0]).not.toBe(moves[i - 1][0]);
    }
  });

  it('normalizes legacy and partial localStorage state without discarding progress', () => {
    const legacy = normalizeState({
      page: 'guide',
      learnStatus: {1: 'Learned', 2: 'Learning'},
      practice: {paceBpm: 1500, streaks: {'1|Front Right': 2}, mastered: {'1|Front Left': true}},
      theme: 'pixel-cabin',
      colorMode: 'light',
    });
    expect(legacy.page).toBe('cases');
    expect(legacy.casesTab).toBe('guide');
    expect(legacy.caseDetail).toBe(false);
    expect(legacy.learnStatus[1]).toBe('Learned');
    expect(legacy.practice.paceBpm).toBe(999);
    expect(legacy.practice.streaks['1|Front Right']).toBe(2);
    expect(legacy.practice.mastered['1|Front Left']).toBe(true);

    const legacyLearn = normalizeState({
      page: 'learn',
      learnTab: 'advanced',
      learnDetail: true,
      viewState: {scrollBySection: {'learn-library': 320}},
    });
    expect(legacyLearn.page).toBe('cases');
    expect(legacyLearn.casesTab).toBe('advanced');
    expect(legacyLearn.caseDetail).toBe(true);
    expect(legacyLearn.viewState?.scrollBySection['cases-library']).toBe(320);

    const store = new Map<string, string>();
    store.set(STORAGE_KEYS.STATE, JSON.stringify({learnStatus: {5: 'Learned'}}));
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: {
        __F2L_SEED_STATE__: {seedId: 'seed-1', state: {learnStatus: {}}},
      },
      configurable: true,
    });

    const loaded = loadInitialState();
    expect(loaded.learnStatus[5]).toBe('Learned');
    expect(getDefaultState().theme).toBe('studio');
  });
});
