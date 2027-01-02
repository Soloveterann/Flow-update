export const METRONOME_PREFS_KEY = 'f2lMetronomePrefs';
export const MIN_BPM = 30;
export const SLIDER_MAX_BPM = 600;
export const MAX_BPM = 999;
export const DEFAULT_BPM = 90;
export const TAP_RESET_MS = 2000;
export const MAX_TAP_SAMPLES = 7;

export type MetronomeSound = 'click' | 'woodblock' | 'beep' | 'silent';
export type MetronomePreviewMode = '3d' | 'net';
export type ScrambleLength = 18 | 20 | 25;

export const SCRAMBLE_LENGTH_OPTIONS: ReadonlyArray<ScrambleLength> = [18, 20, 25];

export interface MetronomePrefs {
  bpm: number;
  sound: MetronomeSound;
  haptic: boolean;
  previewMode: MetronomePreviewMode;
  scrambleLength: ScrambleLength;
}

export interface MetronomePreset {
  bpm: number;
  label: string;
}

export const METRONOME_SOUNDS: ReadonlyArray<{id: MetronomeSound; label: string}> = [
  {id: 'click', label: 'Click'},
  {id: 'woodblock', label: 'Wood'},
  {id: 'beep', label: 'Beep'},
  {id: 'silent', label: 'Silent'},
];

/** Clean pause-free lookahead presets tailored to real F2L turning paces (1 move per beat). */
export const METRONOME_PRESETS: ReadonlyArray<MetronomePreset> = [
  {bpm: 60, label: 'Slow'},
  {bpm: 90, label: 'Steady'},
  {bpm: 120, label: 'Smooth'},
  {bpm: 150, label: 'Flow'},
  {bpm: 180, label: 'Fast'},
];

export const DEFAULT_METRONOME_PREFS: MetronomePrefs = {
  bpm: DEFAULT_BPM,
  sound: 'click',
  haptic: false,
  previewMode: 'net',
  scrambleLength: 20,
};

const VALID_SOUNDS = new Set<MetronomeSound>(['click', 'woodblock', 'beep', 'silent']);
const VALID_PREVIEW_MODES = new Set<MetronomePreviewMode>(['3d', 'net']);
const VALID_SCRAMBLE_LENGTHS = new Set<ScrambleLength>([18, 20, 25]);

export function clampBpm(value: unknown, fallback: number = DEFAULT_BPM): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(value)));
}

export function bpmToTps(bpm: number): number {
  return clampBpm(bpm) / 60;
}

export function formatTpsLabel(bpm: number): string {
  return `${bpmToTps(bpm).toFixed(1)} TPS`;
}

export function bpmToIntervalMs(bpm: number): number {
  return 60_000 / clampBpm(bpm);
}

const WCA_FACES = ['U', 'D', 'L', 'R', 'F', 'B'] as const;
const WCA_MODIFIERS = ['', "'", '2'] as const;
const WCA_AXIS: Record<(typeof WCA_FACES)[number], number> = {
  U: 0,
  D: 0,
  L: 1,
  R: 1,
  F: 2,
  B: 2,
};

/**
 * Generates an instant WCA-style random-move 3x3 scramble without redundant
 * consecutive same-face moves (e.g. `R R'`) or opposite-axis triplets (e.g. `R L R`).
 */
export function generateFullWcaScramble(
  length = 20,
  rng: () => number = Math.random,
): string {
  const moves: string[] = [];
  let prevFace: (typeof WCA_FACES)[number] | null = null;
  let prev2Face: (typeof WCA_FACES)[number] | null = null;

  for (let i = 0; i < length; i += 1) {
    const candidates = WCA_FACES.filter(face => {
      if (face === prevFace) return false;
      if (prevFace && prev2Face && WCA_AXIS[face] === WCA_AXIS[prevFace] && WCA_AXIS[face] === WCA_AXIS[prev2Face]) {
        return false;
      }
      return true;
    });
    const face = candidates[Math.floor(rng() * candidates.length)];
    const mod = WCA_MODIFIERS[Math.floor(rng() * WCA_MODIFIERS.length)];
    moves.push(`${face}${mod}`);
    prev2Face = prevFace;
    prevFace = face;
  }

  return moves.join(' ');
}

/**
 * Computes average BPM from tap timestamps in milliseconds.
 * Resets automatically if the latest tap is more than `TAP_RESET_MS` after the previous tap.
 */
export function computeTapTempoBpm(
  prevTaps: number[],
  tapMs: number,
): {taps: number[]; bpm: number | null} {
  if (!Number.isFinite(tapMs)) return {taps: prevTaps, bpm: null};
  const last = prevTaps.length > 0 ? prevTaps[prevTaps.length - 1] : null;
  if (last === null || tapMs - last > TAP_RESET_MS || tapMs < last) {
    return {taps: [tapMs], bpm: null};
  }
  const next = [...prevTaps, tapMs].slice(-MAX_TAP_SAMPLES);
  if (next.length < 2) return {taps: next, bpm: null};

  let totalGap = 0;
  for (let i = 1; i < next.length; i += 1) {
    totalGap += next[i] - next[i - 1];
  }
  const avgGap = totalGap / (next.length - 1);
  if (avgGap <= 0) return {taps: [tapMs], bpm: null};
  return {taps: next, bpm: clampBpm(60_000 / avgGap)};
}

export function normalizeMetronomePrefs(raw: unknown): MetronomePrefs {
  if (!raw || typeof raw !== 'object') return {...DEFAULT_METRONOME_PREFS};
  const input = raw as Partial<MetronomePrefs>;
  const sound: MetronomeSound =
    typeof input.sound === 'string' && VALID_SOUNDS.has(input.sound as MetronomeSound)
      ? (input.sound as MetronomeSound)
      : DEFAULT_METRONOME_PREFS.sound;
  const previewMode: MetronomePreviewMode =
    typeof input.previewMode === 'string' && VALID_PREVIEW_MODES.has(input.previewMode as MetronomePreviewMode)
      ? (input.previewMode as MetronomePreviewMode)
      : DEFAULT_METRONOME_PREFS.previewMode;
  const scrambleLength: ScrambleLength =
    typeof input.scrambleLength === 'number' && VALID_SCRAMBLE_LENGTHS.has(input.scrambleLength as ScrambleLength)
      ? (input.scrambleLength as ScrambleLength)
      : DEFAULT_METRONOME_PREFS.scrambleLength;
  return {
    bpm: clampBpm(input.bpm, DEFAULT_METRONOME_PREFS.bpm),
    sound,
    haptic: Boolean(input.haptic),
    previewMode,
    scrambleLength,
  };
}

export function loadMetronomePrefs(storage?: Pick<Storage, 'getItem'>): MetronomePrefs {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    const raw = store?.getItem(METRONOME_PREFS_KEY);
    if (!raw) return {...DEFAULT_METRONOME_PREFS};
    return normalizeMetronomePrefs(JSON.parse(raw));
  } catch {
    return {...DEFAULT_METRONOME_PREFS};
  }
}

export function saveMetronomePrefs(
  prefs: MetronomePrefs,
  storage?: Pick<Storage, 'setItem'>,
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    store?.setItem(METRONOME_PREFS_KEY, JSON.stringify(normalizeMetronomePrefs(prefs)));
  } catch {
    // Ignore storage quota or privacy-mode failures
  }
}

let cachedNoiseBuffer: AudioBuffer | null = null;
let cachedNoiseCtx: AudioContext | null = null;

function getShortNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseCtx === ctx) return cachedNoiseBuffer;
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.025));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    // Fast decaying white noise burst for a crisp mechanical click transient
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.2);
  }
  cachedNoiseBuffer = buffer;
  cachedNoiseCtx = ctx;
  return buffer;
}

/** Schedules a synthesized metronome tick directly on the Web Audio hardware clock. */
export function scheduleMetronomeTick(
  ctx: AudioContext,
  when: number,
  sound: MetronomeSound,
): void {
  if (sound === 'silent') return;
  const start = Math.max(when, ctx.currentTime);

  if (sound === 'click') {
    const src = ctx.createBufferSource();
    src.buffer = getShortNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1600, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.022);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(start);
    src.stop(start + 0.03);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1250, start);
    osc.frequency.exponentialRampToValueAtTime(520, start + 0.018);
    oscGain.gain.setValueAtTime(0.08, start);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.02);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.026);
    return;
  }

  if (sound === 'woodblock') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(780, start);
    osc.frequency.exponentialRampToValueAtTime(340, start + 0.045);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.22, start + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.065);
    return;
  }

  // 'beep'
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(880, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(0.14, start + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.05);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + 0.06);
}
