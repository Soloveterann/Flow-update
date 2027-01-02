export interface Vec4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Canonical 16 vertices of a 4D hypercube (tesseract) centered at the origin. */
export const TESSERACT_VERTICES: readonly Vec4[] = (() => {
  const verts: Vec4[] = [];
  for (let i = 0; i < 16; i += 1) {
    verts.push({
      x: i & 1 ? 1 : -1,
      y: i & 2 ? 1 : -1,
      z: i & 4 ? 1 : -1,
      w: i & 8 ? 1 : -1,
    });
  }
  return verts;
})();

/** Canonical 32 edges connecting vertices that differ in exactly one 4D coordinate. */
export const TESSERACT_EDGES: readonly (readonly [number, number])[] = (() => {
  const edges: Array<readonly [number, number]> = [];
  for (let i = 0; i < 16; i += 1) {
    for (let j = i + 1; j < 16; j += 1) {
      const diff = i ^ j;
      if (diff && (diff & (diff - 1)) === 0) {
        edges.push([i, j]);
      }
    }
  }
  return edges;
})();

/** Generates `count` evenly distributed unit-radius points using a Fibonacci sphere. */
export function buildFibonacciSphere(count: number): Vec3[] {
  const pts: Vec3[] = [];
  if (count <= 0) return pts;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / Math.max(1, count - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    pts.push({
      x: Math.cos(theta) * radius,
      y,
      z: Math.sin(theta) * radius,
    });
  }
  return pts;
}

/**
 * Rotates a 4D vertex in the XW, YZ, and XY planes and projects stereographically
 * into 3D space. Writes directly into `out` to avoid per-frame allocations.
 */
export function projectTesseractVertex(
  v: Vec4,
  angleXW: number,
  angleYZ: number,
  angleXY: number,
  cameraW: number,
  scale: number,
  out: {x: number; y: number; z: number; wDepth: number},
): void {
  const cxw = Math.cos(angleXW);
  const sxw = Math.sin(angleXW);
  const x1 = v.x * cxw - v.w * sxw;
  const w1 = v.x * sxw + v.w * cxw;

  const cyz = Math.cos(angleYZ);
  const syz = Math.sin(angleYZ);
  const y1 = v.y * cyz - v.z * syz;
  const z1 = v.y * syz + v.z * cyz;

  const cxy = Math.cos(angleXY);
  const sxy = Math.sin(angleXY);
  const x2 = x1 * cxy - y1 * sxy;
  const y2 = x1 * sxy + y1 * cxy;

  const denom = Math.max(0.45, cameraW - w1);
  const factor = (cameraW / denom) * scale;
  out.x = x2 * factor;
  out.y = y2 * factor;
  out.z = z1 * factor;
  // Normalized 0..1 depth hint for fading inner vs outer hypercube faces
  out.wDepth = Math.max(0, Math.min(1, (w1 + 1.45) / 2.9));
}

export interface CoreThemePalette {
  accent: string;
  text: string;
  border: string;
  learned: string;
  learning: string;
  notLearned: string;
  isLight: boolean;
}

export function readCoreThemePalette(): CoreThemePalette {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      accent: '#10b981',
      text: '#f8fafc',
      border: '#334155',
      learned: '#10b981',
      learning: '#f59e0b',
      notLearned: '#64748b',
      isLight: false,
    };
  }
  const root = document.documentElement;
  const cs = window.getComputedStyle(root);
  const pick = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  const isLight = root.getAttribute('data-mode') === 'light';
  return {
    accent: pick('--t-accent', isLight ? '#059669' : '#10b981'),
    text: pick('--t-text', isLight ? '#0f172a' : '#f8fafc'),
    border: pick('--t-border', isLight ? '#94a3b8' : '#334155'),
    learned: pick('--st-learned-line', isLight ? '#059669' : '#10b981'),
    learning: pick('--st-learning-line', isLight ? '#d97706' : '#f59e0b'),
    notLearned: pick('--st-not-learned-line', isLight ? '#64748b' : '#475569'),
    isLight,
  };
}
