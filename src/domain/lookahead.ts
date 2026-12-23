export const MIN_BPM = 1;
export const MAX_BPM = 999;
export const SLIDER_MIN = 1;
export const SLIDER_MAX = 999;
export const STEP_BPM = 5;
export const DEFAULT_BPM = 90;
export const SCRAMBLE_LEN = 20;

export const FACES = ['U', 'D', 'R', 'L', 'F', 'B'] as const;
export type NetFace = (typeof FACES)[number];

const AXIS: Record<NetFace, number> = {U: 0, D: 0, R: 1, L: 1, F: 2, B: 2};
const MODS = ['', "'", '2'] as const;

export const WCA_COLORS: Record<NetFace, string> = {
  U: '#FFFFFF',
  L: '#F46F10',
  F: '#44DA24',
  R: '#DE2224',
  B: '#1878E8',
  D: '#F4E416',
};

export const FACE_OFF: Record<NetFace, number> = {U: 0, L: 9, F: 18, R: 27, B: 36, D: 45};

const FACE_CW: Record<NetFace, number[][]> = {
  U: [
    [18, 9, 36, 27],
    [19, 10, 37, 28],
    [20, 11, 38, 29],
  ],
  D: [
    [24, 33, 42, 15],
    [25, 34, 43, 16],
    [26, 35, 44, 17],
  ],
  F: [
    [6, 27, 47, 17],
    [7, 30, 46, 14],
    [8, 33, 45, 11],
  ],
  B: [
    [2, 9, 51, 35],
    [1, 12, 52, 32],
    [0, 15, 53, 29],
  ],
  R: [
    [26, 8, 36, 53],
    [23, 5, 39, 50],
    [20, 2, 42, 47],
  ],
  L: [
    [0, 18, 45, 44],
    [3, 21, 48, 41],
    [6, 24, 51, 38],
  ],
};

function cycle4(s: NetFace[], a: number, b: number, c: number, d: number): void {
  const t = s[d];
  s[d] = s[c];
  s[c] = s[b];
  s[b] = s[a];
  s[a] = t;
}

function turnCW(s: NetFace[], face: NetFace): void {
  const o = FACE_OFF[face];
  cycle4(s, o + 0, o + 2, o + 8, o + 6);
  cycle4(s, o + 1, o + 5, o + 7, o + 3);
  const strips = FACE_CW[face];
  for (let i = 0; i < 3; i++) {
    cycle4(s, strips[i][0], strips[i][1], strips[i][2], strips[i][3]);
  }
}

export function applyScramble(seq: string): NetFace[] {
  const s: NetFace[] = [];
  for (const f of ['U', 'L', 'F', 'R', 'B', 'D'] as const) {
    for (let i = 0; i < 9; i++) s.push(f);
  }
  const tokens = (seq || '').trim().split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    const face = tok[0] as NetFace;
    if (!FACE_CW[face]) continue;
    const mod = tok.slice(1);
    const reps = mod === '2' ? 2 : mod === "'" ? 3 : 1;
    for (let k = 0; k < reps; k++) turnCW(s, face);
  }
  return s;
}

export function florianRadii(rw: number, cl: number): [number, number, number, number] {
  const ev = 0.4;
  const cv = 0.14;
  if (rw === 1 && cl === 1) return [0.24, 0.24, 0.24, 0.24];
  if (rw === 0 && cl === 1) return [0, 0, ev, ev];
  if (rw === 2 && cl === 1) return [ev, ev, 0, 0];
  if (rw === 1 && cl === 0) return [0, ev, ev, 0];
  if (rw === 1 && cl === 2) return [ev, 0, 0, ev];
  if (rw === 0 && cl === 0) return [0, 0, cv, 0];
  if (rw === 0 && cl === 2) return [0, 0, 0, cv];
  if (rw === 2 && cl === 0) return [0, cv, 0, 0];
  return [cv, 0, 0, 0];
}

export function roundedTilePath(x: number, y: number, size: number, radii: number[]): string {
  const [tl, tr, br, bl] = radii.map(v => +(v * size).toFixed(3));
  const x2 = +(x + size).toFixed(3);
  const y2 = +(y + size).toFixed(3);
  return [
    'M',
    +(x + tl).toFixed(3),
    +y.toFixed(3),
    'L',
    +(x2 - tr).toFixed(3),
    +y.toFixed(3),
    ...(tr > 0 ? ['A', tr, tr, 0, 0, 1, x2, +(y + tr).toFixed(3)] : []),
    'L',
    x2,
    +(y2 - br).toFixed(3),
    ...(br > 0 ? ['A', br, br, 0, 0, 1, +(x2 - br).toFixed(3), y2] : []),
    'L',
    +(x + bl).toFixed(3),
    y2,
    ...(bl > 0 ? ['A', bl, bl, 0, 0, 1, +x.toFixed(3), +(y2 - bl).toFixed(3)] : []),
    'L',
    +x.toFixed(3),
    +(y + tl).toFixed(3),
    ...(tl > 0 ? ['A', tl, tl, 0, 0, 1, +(x + tl).toFixed(3), +y.toFixed(3)] : []),
    'Z',
  ].join(' ');
}

export function clampBpm(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : DEFAULT_BPM;
  return Math.max(MIN_BPM, Math.min(MAX_BPM, n));
}

export function makeScramble(prev: string): string {
  for (let attempt = 0; attempt < 5; attempt++) {
    const moves: string[] = [];
    let lastFace: NetFace | null = null;
    let prevFace: NetFace | null = null;
    while (moves.length < SCRAMBLE_LEN) {
      const face = FACES[Math.floor(Math.random() * FACES.length)];
      if (face === lastFace) continue;
      if (lastFace && prevFace && AXIS[face] === AXIS[lastFace] && AXIS[face] === AXIS[prevFace]) continue;
      moves.push(face + MODS[Math.floor(Math.random() * MODS.length)]);
      prevFace = lastFace;
      lastFace = face;
    }
    const text = moves.join(' ');
    if (text !== prev) return text;
  }
  return FACES.map((f, i) => f + MODS[i % 3]).join(' ');
}
