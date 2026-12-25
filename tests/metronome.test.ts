import {describe, expect, it} from 'vitest';
import {
  bpmToIntervalMs,
  bpmToTps,
  clampBpm,
  computeTapTempoBpm,
  DEFAULT_BPM,
  DEFAULT_METRONOME_PREFS,
  formatTpsLabel,
  generateFullWcaScramble,
  loadMetronomePrefs,
  MAX_BPM,
  METRONOME_PREFS_KEY,
  METRONOME_PRESETS,
  MIN_BPM,
  normalizeMetronomePrefs,
  saveMetronomePrefs,
  SLIDER_MAX_BPM,
  TAP_RESET_MS,
} from '../src/domain/metronome';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('metronome domain helpers', () => {
  it('clamps BPM values within expanded lookahead bounds', () => {
    expect(SLIDER_MAX_BPM).toBe(600);
    expect(MAX_BPM).toBe(999);
    expect(clampBpm(10)).toBe(MIN_BPM);
    expect(clampBpm(360)).toBe(360);
    expect(clampBpm(750)).toBe(750);
    expect(clampBpm(1500)).toBe(MAX_BPM);
    expect(clampBpm(123.6)).toBe(124);
    expect(clampBpm(Number.NaN)).toBe(DEFAULT_BPM);
    expect(clampBpm('fast')).toBe(DEFAULT_BPM);
  });

  it('converts BPM to TPS and beat intervals accurately', () => {
    expect(bpmToTps(60)).toBe(1);
    expect(bpmToTps(120)).toBe(2);
    expect(bpmToTps(360)).toBe(6);
    expect(formatTpsLabel(90)).toBe('1.5 TPS');
    expect(bpmToIntervalMs(120)).toBe(500);
  });

  it('exposes ascending pause-free BPM presets inside bounds', () => {
    expect(METRONOME_PRESETS.length).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < METRONOME_PRESETS.length; i += 1) {
      expect(METRONOME_PRESETS[i].bpm).toBeGreaterThanOrEqual(MIN_BPM);
      expect(METRONOME_PRESETS[i].bpm).toBeLessThanOrEqual(SLIDER_MAX_BPM);
      if (i > 0) {
        expect(METRONOME_PRESETS[i].bpm).toBeGreaterThan(METRONOME_PRESETS[i - 1].bpm);
      }
    }
  });

  it('computes tap tempo from rolling intervals and resets after long pauses', () => {
    let state = computeTapTempoBpm([], 1000);
    expect(state.bpm).toBeNull();
    expect(state.taps).toEqual([1000]);

    state = computeTapTempoBpm(state.taps, 1500);
    expect(state.bpm).toBe(120);

    state = computeTapTempoBpm(state.taps, 2000);
    expect(state.bpm).toBe(120);

    // Pause longer than TAP_RESET_MS resets cleanly
    state = computeTapTempoBpm(state.taps, 2000 + TAP_RESET_MS + 100);
    expect(state.bpm).toBeNull();
    expect(state.taps).toHaveLength(1);
  });

  it('supports high tap tempo values above 240 BPM and clamps extremes', () => {
    const fast = computeTapTempoBpm([1000], 1100);
    expect(fast.bpm).toBe(600);

    const extreme = computeTapTempoBpm([1000], 1020);
    expect(extreme.bpm).toBe(MAX_BPM);

    const slow = computeTapTempoBpm([1000], 3000);
    expect(slow.bpm).toBe(MIN_BPM);
  });

  it('generates clean 18, 20, and 25-move WCA-style scrambles with no redundant consecutive turns', () => {
    const axis: Record<string, number> = {U: 0, D: 0, L: 1, R: 1, F: 2, B: 2};
    for (const length of [18, 20, 25] as const) {
      for (let i = 0; i < 80; i += 1) {
        const moves = generateFullWcaScramble(length).split(' ');
        expect(moves).toHaveLength(length);
        for (let m = 0; m < moves.length; m += 1) {
          expect(moves[m]).toMatch(/^[UDLRFB]['2]?$/);
          if (m > 0) {
            expect(moves[m][0]).not.toBe(moves[m - 1][0]);
          }
          if (m > 1) {
            const sameAxisTriple =
              axis[moves[m][0]] === axis[moves[m - 1][0]] &&
              axis[moves[m][0]] === axis[moves[m - 2][0]];
            expect(sameAxisTriple).toBe(false);
          }
        }
      }
    }
  });

  it('normalizes and persists metronome preferences safely including previewMode, scrambleLength, and high BPM', () => {
    expect(normalizeMetronomePrefs(null)).toEqual(DEFAULT_METRONOME_PREFS);
    expect(DEFAULT_METRONOME_PREFS.previewMode).toBe('net');
    expect(DEFAULT_METRONOME_PREFS.scrambleLength).toBe(20);

    expect(
      normalizeMetronomePrefs({
        bpm: 1500,
        sound: 'laser',
        haptic: 1,
        previewMode: 'cylinder',
        scrambleLength: 17,
      }),
    ).toEqual({
      bpm: MAX_BPM,
      sound: 'click',
      haptic: true,
      previewMode: 'net',
      scrambleLength: 20,
    });

    const storage = makeMemoryStorage();
    saveMetronomePrefs(
      {bpm: 380, sound: 'woodblock', haptic: true, previewMode: '3d', scrambleLength: 25},
      storage,
    );
    expect(loadMetronomePrefs(storage)).toEqual({
      bpm: 380,
      sound: 'woodblock',
      haptic: true,
      previewMode: '3d',
      scrambleLength: 25,
    });

    storage.setItem(METRONOME_PREFS_KEY, '{corrupt json');
    expect(loadMetronomePrefs(storage)).toEqual(DEFAULT_METRONOME_PREFS);
  });
});
