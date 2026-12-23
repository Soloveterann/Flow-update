import * as THREE from 'three';

export type HandRigSide = 'right' | 'left';
export type HandFingerKey = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

export const FINGER_KEYS: readonly HandFingerKey[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

export const FINGER_SHADER_INDEX: Record<HandFingerKey | 'palm', number> = {
  palm: 0,
  thumb: 1,
  index: 2,
  middle: 3,
  ring: 4,
  pinky: 5,
};

export interface HandBoneDef {
  name: string;
  parent: number; // -1 for root
  /** Rest position in right-hand-local space */
  restPos: [number, number, number];
  /** Optional finger owner for weighting */
  finger?: HandFingerKey;
  /** True for volume-preserving half-angle helper bones */
  isHelper?: boolean;
  /** Index of the primary joint bone whose rotation this helper tracks at 0.5x */
  tracksBone?: number;
}

export interface FingerSegmentSpec {
  finger: HandFingerKey;
  shaderIndex: number;
  base: [number, number, number];
  mid1: [number, number, number];
  mid2: [number, number, number];
  tip: [number, number, number];
  /** Lateral half-widths (X/radial) at base, mid1, mid2, tip — 1.0 unit = 1 cube sticker */
  radii: [number, number, number, number];
  /** Dorsal-palmar flattening ratio (thickness / width) so broad pads sit flush on stickers */
  depthRatio: number;
  /** Curved 3D fingernail dimensions (width, length, thickness) in cube units */
  nailSize: [number, number, number];
}

/**
 * Right-hand canonical anatomy in hand-local space (1.0 unit = 1 sticker width; cube is 3.0 x 3.0 x 3.0):
 *  +Y: distal (forearm -> wrist -> palm -> fingertips)
 *  +Z: dorsal (back of hand, 3D fingernails)
 *  -Z: palmar (flattened palm face & pads contacting the cube)
 *  -X: radial (thumb side on right hand)
 *  +X: ulnar (pinky side on right hand)
 *
 * Adapted directly from apekshik/procedural-arm-rig:
 *  - Pure high-detail SDF hand + wrist collar (NO forearm inside voxel grid)
 *  - Separate smooth weighted elliptical tube forearm across 3 twist bones
 *  - Half-angle helper bones at every knuckle joint for volume preservation
 *  - Separate curved 3D fingernail plates mounted on each distal bone
 *  - Exact IMG_7333 sticker-ratio proportions (thumb ~0.88w, index ~0.70w, palm ~3.2w)
 */
export const HAND_FINGER_SPECS: Record<HandFingerKey, FingerSegmentSpec> = {
  thumb: {
    finger: 'thumb',
    shaderIndex: 1,
    base: [-1.06, -0.06, 0.0],
    mid1: [-1.86, 0.56, -0.02],
    mid2: [-2.48, 1.12, -0.05],
    tip: [-3.04, 1.56, -0.08],
    radii: [0.49, 0.46, 0.44, 0.42],
    depthRatio: 0.52,
    nailSize: [0.64, 0.56, 0.032],
  },
  index: {
    finger: 'index',
    shaderIndex: 2,
    base: [-1.14, 2.08, 0.02],
    mid1: [-1.18, 3.36, 0.02],
    mid2: [-1.20, 4.32, 0.02],
    tip: [-1.22, 5.10, 0.02],
    radii: [0.38, 0.35, 0.33, 0.30],
    depthRatio: 0.62,
    nailSize: [0.42, 0.44, 0.026],
  },
  middle: {
    finger: 'middle',
    shaderIndex: 3,
    base: [-0.36, 2.22, 0.02],
    mid1: [-0.36, 3.58, 0.02],
    mid2: [-0.36, 4.60, 0.02],
    tip: [-0.36, 5.42, 0.02],
    radii: [0.37, 0.34, 0.31, 0.28],
    depthRatio: 0.62,
    nailSize: [0.40, 0.45, 0.026],
  },
  ring: {
    finger: 'ring',
    shaderIndex: 4,
    base: [0.38, 2.12, 0.02],
    mid1: [0.40, 3.40, 0.02],
    mid2: [0.42, 4.34, 0.02],
    tip: [0.44, 5.08, 0.02],
    radii: [0.35, 0.32, 0.29, 0.26],
    depthRatio: 0.62,
    nailSize: [0.38, 0.42, 0.025],
  },
  pinky: {
    finger: 'pinky',
    shaderIndex: 5,
    base: [1.06, 1.88, 0.02],
    mid1: [1.10, 2.94, 0.02],
    mid2: [1.14, 3.72, 0.02],
    tip: [1.16, 4.34, 0.02],
    radii: [0.29, 0.26, 0.24, 0.21],
    depthRatio: 0.64,
    nailSize: [0.31, 0.34, 0.022],
  },
};

export function getFingerPalmarThickness(key: HandFingerKey, segIdx: number, t: number): number {
  const s = HAND_FINGER_SPECS[key];
  const i0 = Math.max(0, Math.min(2, segIdx));
  const latR = s.radii[i0] + (s.radii[i0 + 1] - s.radii[i0]) * t;
  return latR * s.depthRatio;
}

export const HAND_PALM_WIDTH = 3.24;
export const HAND_FOREARM_START_Y = -2.28; // fades out higher so bottom stage labels remain clear
export const HAND_FOREARM_END_Y = HAND_FOREARM_START_Y;
export const HAND_FOREARM_HALF_WIDTH = 1.24;
export const HAND_FOREARM_HALF_DEPTH = 0.72;

export interface HandBoneIndexMap {
  forearm0: number;
  forearm1: number;
  forearm2: number;
  wrist: number;
  palm: number;
  fingers: Record<HandFingerKey, {j0: number; j1: number; j2: number; helpers: number[]}>;
}

function buildBoneDefsAndMap(): {defs: HandBoneDef[]; map: HandBoneIndexMap} {
  const defs: HandBoneDef[] = [];
  const push = (def: HandBoneDef): number => {
    const idx = defs.length;
    defs.push(def);
    return idx;
  };

  // 3-bone forearm twist chain (apekshik/procedural-arm-rig style)
  const forearm0 = push({name: 'forearm_0', parent: -1, restPos: [0, HAND_FOREARM_START_Y, 0.06]});
  const forearm1 = push({name: 'forearm_1', parent: forearm0, restPos: [0, -1.68, 0.05]});
  const forearm2 = push({name: 'forearm_2', parent: forearm1, restPos: [0, -0.92, 0.04]});
  const wrist = push({name: 'wrist', parent: forearm2, restPos: [0, -0.34, 0.03]});
  const palm = push({name: 'palm', parent: wrist, restPos: [0, 0.0, 0.0]});

  const fingers = {} as HandBoneIndexMap['fingers'];

  for (const key of FINGER_KEYS) {
    const spec = HAND_FINGER_SPECS[key];
    const j0 = push({name: `${key}_0`, parent: palm, restPos: [...spec.base], finger: key});
    const j1 = push({name: `${key}_1`, parent: j0, restPos: [...spec.mid1], finger: key});
    const j2 = push({name: `${key}_2`, parent: j1, restPos: [...spec.mid2], finger: key});

    const helpers: number[] = [];
    helpers.push(
      push({
        name: `${key}_h0`,
        parent: palm,
        restPos: [...spec.base],
        finger: key,
        isHelper: true,
        tracksBone: j0,
      }),
    );
    helpers.push(
      push({
        name: `${key}_h1`,
        parent: j0,
        restPos: [...spec.mid1],
        finger: key,
        isHelper: true,
        tracksBone: j1,
      }),
    );
    if (key !== 'thumb') {
      helpers.push(
        push({
          name: `${key}_h2`,
          parent: j1,
          restPos: [...spec.mid2],
          finger: key,
          isHelper: true,
          tracksBone: j2,
        }),
      );
    }

    fingers[key] = {j0, j1, j2, helpers};
  }

  return {defs, map: {forearm0, forearm1, forearm2, wrist, palm, fingers}};
}

const BUILT_BONES = buildBoneDefsAndMap();
export const HAND_BONE_DEFS: readonly HandBoneDef[] = BUILT_BONES.defs;
export const HAND_BONE_MAP: HandBoneIndexMap = BUILT_BONES.map;

/** Tip position in the local frame of bone j2 */
export function getFingerTipLocalOffset(key: HandFingerKey, side: HandRigSide): [number, number, number] {
  const s = HAND_FINGER_SPECS[key];
  const mirrorX = side === 'left' ? -1 : 1;
  return [
    (s.tip[0] - s.mid2[0]) * mirrorX,
    s.tip[1] - s.mid2[1],
    s.tip[2] - s.mid2[2],
  ];
}

// --- SDF Primitives (pure hand + wrist collar only) ---

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdCapsuleFlattened(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  ra: number,
  rb: number,
  depthRatio: number,
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const baDot = bax * bax + bay * bay + baz * baz;
  const h = baDot > 1e-8 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / baDot)) : 0;
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = (paz - baz * h) / depthRatio;
  const r = ra + (rb - ra) * h;
  return (Math.sqrt(dx * dx + dy * dy + dz * dz) - r) * depthRatio;
}

function sdRoundBox(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
  r: number,
): number {
  const qx = Math.abs(px - cx) - hx;
  const qy = Math.abs(py - cy) - hy;
  const qz = Math.abs(pz - cz) - hz;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, Math.max(qy, qz)), 0) - r;
}

function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): number {
  const x = (px - cx) / rx;
  const y = (py - cy) / ry;
  const z = (pz - cz) / rz;
  const k0 = Math.sqrt(x * x + y * y + z * z);
  if (k0 < 1e-6) return -Math.min(rx, Math.min(ry, rz));
  const x2 = x / rx;
  const y2 = y / ry;
  const z2 = z / rz;
  const k1 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2);
  return (k0 * (k0 - 1)) / Math.max(k1, 1e-6);
}

/**
 * Evaluates the smooth signed distance field for the pure hand + wrist collar.
 * Forearm is built as a separate weighted elliptical tube so hand SDF resolution stays crisp.
 */
export function evaluateRightHandSdf(x: number, y: number, z: number): number {
  // Smooth wrist collar overlapping cleanly with the separate forearm tube at y = -0.34..-0.75
  const wrist = sdCapsuleFlattened(x, y, z, 0, -0.78, 0.04, 0, 0.24, 0.04, 1.06, 1.24, 0.56);
  const wristFlat = sdRoundBox(x, y, z, 0, -0.26, 0.04, 0.96, 0.50, 0.20, 0.24);
  let d = smin(wrist, wristFlat, 0.28);

  // Sculpted broad palm plate (~3.24 stickers wide)
  const palmPlate = sdRoundBox(x, y, z, -0.02, 1.00, 0.04, 1.36, 0.92, 0.16, 0.24);
  d = smin(d, palmPlate, 0.30);

  // Organic thenar (thumb pad), hypothenar (ulnar edge), dorsal arch & rounded knuckle ridge
  const thenar = sdEllipsoid(x, y, z, -0.96, 0.44, -0.02, 0.78, 0.86, 0.38);
  const hypothenar = sdEllipsoid(x, y, z, 0.94, 0.62, 0.01, 0.58, 0.84, 0.32);
  const dorsalArch = sdEllipsoid(x, y, z, -0.04, 1.04, 0.18, 1.24, 0.94, 0.26);
  const knuckleRidge = sdCapsuleFlattened(x, y, z, -1.16, 2.02, 0.09, 1.08, 1.84, 0.09, 0.34, 0.28, 0.72);
  d = smin(d, thenar, 0.30);
  d = smin(d, hypothenar, 0.26);
  d = smin(d, dorsalArch, 0.26);
  d = smin(d, knuckleRidge, 0.22);

  // Broad anatomically flattened fingers + full diagonal speedcuber thumb
  for (const key of FINGER_KEYS) {
    const s = HAND_FINGER_SPECS[key];
    const [r0, r1, r2, r3] = s.radii;
    const f0 = sdCapsuleFlattened(
      x, y, z,
      s.base[0], s.base[1], s.base[2],
      s.mid1[0], s.mid1[1], s.mid1[2],
      r0, r1, s.depthRatio,
    );
    const f1 = sdCapsuleFlattened(
      x, y, z,
      s.mid1[0], s.mid1[1], s.mid1[2],
      s.mid2[0], s.mid2[1], s.mid2[2],
      r1, r2, s.depthRatio,
    );
    const f2 = sdCapsuleFlattened(
      x, y, z,
      s.mid2[0], s.mid2[1], s.mid2[2],
      s.tip[0], s.tip[1], s.tip[2],
      r2, r3, s.depthRatio,
    );
    let fd = smin(f0, f1, key === 'thumb' ? 0.12 : 0.09);
    fd = smin(fd, f2, key === 'thumb' ? 0.11 : 0.08);
    d = smin(d, fd, key === 'thumb' ? 0.24 : 0.14);
  }

  // Smooth cuff overlap bottom plane at y = -0.80 (inside the forearm tube)
  const bottomPlane = -(y + 0.80);
  if (bottomPlane > d - 0.08) {
    d = Math.max(d, bottomPlane);
  }

  return d;
}

function evaluateGradient(x: number, y: number, z: number): [number, number, number] {
  const e = 0.010;
  const gx = evaluateRightHandSdf(x + e, y, z) - evaluateRightHandSdf(x - e, y, z);
  const gy = evaluateRightHandSdf(x, y + e, z) - evaluateRightHandSdf(x, y - e, z);
  const gz = evaluateRightHandSdf(x, y, z + e) - evaluateRightHandSdf(x, y, z - e);
  const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  return [gx / len, gy / len, gz / len];
}

function distSqToSegment(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const baDot = bax * bax + bay * bay + baz * baz;
  const h = baDot > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * bax + (py - ay) * bay + (pz - az) * baz) / baDot)) : 0;
  const dx = px - (ax + bax * h);
  const dy = py - (ay + bay * h);
  const dz = pz - (az + baz * h);
  return dx * dx + dy * dy + dz * dz;
}

interface SkinWeightResult {
  indices: [number, number, number, number];
  weights: [number, number, number, number];
  fingerIndex: number;
  /** Smooth normalized 5-channel finger influence weights (thumb, index, middle, ring, pinky) */
  fingerW0: [number, number, number, number];
  fingerW1: number;
}

function computeVertexSkinningAndFinger(px: number, py: number, pz: number): SkinWeightResult {
  const raw: Array<{bone: number; w: number}> = [];
  const add = (bone: number, w: number) => {
    if (w > 1e-4) raw.push({bone, w});
  };

  const wristDist = distSqToSegment(px, py, pz, 0, -0.85, 0.04, 0, -0.1, 0.02);
  const palmDist = distSqToSegment(px, py, pz, 0, 0.2, 0, 0, 1.8, 0);
  const wristT = Math.max(0, Math.min(1, (-py + 0.12) / 0.65));
  add(HAND_BONE_MAP.wrist, Math.exp(-wristDist * 1.4) * (0.45 + 2.2 * wristT));
  add(HAND_BONE_MAP.palm, Math.exp(-palmDist * 0.36) * (1.45 - 0.65 * wristT));

  const fw = [0, 0, 0, 0, 0];
  let closestFingerIdx = 0;
  let closestFingerDist = 0.42;

  for (let fi = 0; fi < FINGER_KEYS.length; fi++) {
    const key = FINGER_KEYS[fi];
    const spec = HAND_FINGER_SPECS[key];
    const bm = HAND_BONE_MAP.fingers[key];

    const d0 = distSqToSegment(px, py, pz, spec.base[0], spec.base[1], spec.base[2], spec.mid1[0], spec.mid1[1], spec.mid1[2]);
    const d1 = distSqToSegment(px, py, pz, spec.mid1[0], spec.mid1[1], spec.mid1[2], spec.mid2[0], spec.mid2[1], spec.mid2[2]);
    const d2 = distSqToSegment(px, py, pz, spec.mid2[0], spec.mid2[1], spec.mid2[2], spec.tip[0], spec.tip[1], spec.tip[2]);

    const minD = Math.min(d0, d1, d2);
    const maxAllowed = (spec.radii[0] * 1.25) ** 2;
    if (minD < closestFingerDist && minD < maxAllowed) {
      closestFingerDist = minD;
      closestFingerIdx = spec.shaderIndex;
    }

    const sharp = key === 'thumb' ? 4.4 : 6.4;
    const isAboveBase = key === 'thumb' ? px < -0.92 && py > 0.08 : py > spec.base[1] - 0.38;
    const gate = isAboveBase ? 1.0 : 0.06;

    // Smooth non-aliasing glow weight fades organically to 0 across the knuckle web
    const baseFade =
      key === 'thumb'
        ? Math.max(0, Math.min(1, (-px - 0.90) / 0.55)) * Math.max(0, Math.min(1, (py - 0.04) / 0.45))
        : Math.max(0, Math.min(1, (py - (spec.base[1] - 0.25)) / 0.60));
    fw[fi] = baseFade * Math.exp(-minD * (key === 'thumb' ? 3.2 : 4.2));

    add(bm.j0, gate * Math.exp(-d0 * sharp));
    add(bm.j1, gate * Math.exp(-d1 * sharp));
    add(bm.j2, gate * Math.exp(-d2 * sharp));

    // Half-angle helper bones preserve rounded knuckle volume across deep bends
    const dH0 = (px - spec.base[0]) ** 2 + (py - spec.base[1]) ** 2 + (pz - spec.base[2]) ** 2;
    const dH1 = (px - spec.mid1[0]) ** 2 + (py - spec.mid1[1]) ** 2 + (pz - spec.mid1[2]) ** 2;
    add(bm.helpers[0], gate * 0.45 * Math.exp(-dH0 * 5.2));
    add(bm.helpers[1], gate * 0.52 * Math.exp(-dH1 * 6.8));
    if (bm.helpers[2] !== undefined) {
      const dH2 = (px - spec.mid2[0]) ** 2 + (py - spec.mid2[1]) ** 2 + (pz - spec.mid2[2]) ** 2;
      add(bm.helpers[2], gate * 0.50 * Math.exp(-dH2 * 7.8));
    }
  }

  raw.sort((a, b) => b.w - a.w);
  const top = raw.slice(0, 4);
  while (top.length < 4) top.push({bone: HAND_BONE_MAP.palm, w: 0});
  const sum = top[0].w + top[1].w + top[2].w + top[3].w;
  const norm = (v: number) => (sum > 1e-6 ? v / sum : 0);

  // Normalize soft finger channels only if sum > 1 so edges fade gently to 0
  const fwSum = fw[0] + fw[1] + fw[2] + fw[3] + fw[4];
  const fwScale = fwSum > 1 ? 1 / fwSum : 1;

  if (sum <= 1e-6) {
    return {
      indices: [HAND_BONE_MAP.palm, 0, 0, 0],
      weights: [1, 0, 0, 0],
      fingerIndex: closestFingerIdx,
      fingerW0: [0, 0, 0, 0],
      fingerW1: 0,
    };
  }
  const w0 = norm(top[0].w);
  const w1 = norm(top[1].w);
  const w2 = norm(top[2].w);
  const w3 = Math.max(0, 1 - w0 - w1 - w2);
  return {
    indices: [top[0].bone, top[1].bone, top[2].bone, top[3].bone],
    weights: [w0, w1, w2, w3],
    fingerIndex: closestFingerIdx,
    fingerW0: [fw[0] * fwScale, fw[1] * fwScale, fw[2] * fwScale, fw[3] * fwScale],
    fingerW1: fw[4] * fwScale,
  };
}

// --- Surface Nets Isosurface Extraction + Smoothing ---

const CUBE_CORNERS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
];

const CUBE_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

function laplacianSmooth(positions: Float32Array, indices: number[], iterations = 2, factor = 0.36): void {
  const count = positions.length / 3;
  const sumX = new Float32Array(count);
  const sumY = new Float32Array(count);
  const sumZ = new Float32Array(count);
  const deg = new Uint16Array(count);

  const addEdge = (a: number, b: number) => {
    sumX[a] += positions[b * 3];
    sumY[a] += positions[b * 3 + 1];
    sumZ[a] += positions[b * 3 + 2];
    deg[a]++;
    sumX[b] += positions[a * 3];
    sumY[b] += positions[a * 3 + 1];
    sumZ[b] += positions[a * 3 + 2];
    deg[b]++;
  };

  for (let iter = 0; iter < iterations; iter++) {
    sumX.fill(0);
    sumY.fill(0);
    sumZ.fill(0);
    deg.fill(0);

    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i];
      const b = indices[i + 1];
      const c = indices[i + 2];
      addEdge(a, b);
      addEdge(b, c);
      addEdge(c, a);
    }

    for (let v = 0; v < count; v++) {
      if (deg[v] === 0) continue;
      const inv = 1 / deg[v];
      positions[v * 3] += (sumX[v] * inv - positions[v * 3]) * factor;
      positions[v * 3 + 1] += (sumY[v] * inv - positions[v * 3 + 1]) * factor;
      positions[v * 3 + 2] += (sumZ[v] * inv - positions[v * 3 + 2]) * factor;
    }
  }
}

function buildCanonicalRightHandGeometry(): THREE.BufferGeometry {
  // Tight bounds around pure hand + wrist collar allow crisp 0.11 voxel resolution
  const minX = -3.65;
  const maxX = 1.80;
  const minY = -1.00;
  const maxY = 5.82;
  const minZ = -0.88;
  const maxZ = 0.96;
  const step = 0.115;

  const nx = Math.ceil((maxX - minX) / step) + 1;
  const ny = Math.ceil((maxY - minY) / step) + 1;
  const nz = Math.ceil((maxZ - minZ) / step) + 1;
  const strideY = nx;
  const strideZ = nx * ny;

  const field = new Float32Array(nx * ny * nz);
  for (let z = 0; z < nz; z++) {
    const wz = minZ + z * step;
    for (let y = 0; y < ny; y++) {
      const wy = minY + y * step;
      const base = z * strideZ + y * strideY;
      for (let x = 0; x < nx; x++) {
        field[base + x] = evaluateRightHandSdf(minX + x * step, wy, wz);
      }
    }
  }

  const cellToVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1));
  cellToVert.fill(-1);
  const cellIndex = (x: number, y: number, z: number) => x + y * (nx - 1) + z * (nx - 1) * (ny - 1);

  const positions: number[] = [];
  const vals = new Float32Array(8);

  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        let insideMask = 0;
        for (let c = 0; c < 8; c++) {
          const [cx, cy, cz] = CUBE_CORNERS[c];
          const v = field[(z + cz) * strideZ + (y + cy) * strideY + (x + cx)];
          vals[c] = v;
          if (v < 0) insideMask |= 1 << c;
        }
        if (insideMask === 0 || insideMask === 255) continue;

        let sx = 0;
        let sy = 0;
        let sz = 0;
        let hits = 0;
        for (let e = 0; e < 12; e++) {
          const [a, b] = CUBE_EDGES[e];
          const va = vals[a];
          const vb = vals[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = va / (va - vb);
          const ca = CUBE_CORNERS[a];
          const cb = CUBE_CORNERS[b];
          sx += ca[0] + (cb[0] - ca[0]) * t;
          sy += ca[1] + (cb[1] - ca[1]) * t;
          sz += ca[2] + (cb[2] - ca[2]) * t;
          hits++;
        }
        if (hits === 0) continue;

        cellToVert[cellIndex(x, y, z)] = positions.length / 3;
        positions.push(minX + (x + sx / hits) * step, minY + (y + sy / hits) * step, minZ + (z + sz / hits) * step);
      }
    }
  }

  const indices: number[] = [];
  const emitQuad = (i0: number, i1: number, i2: number, i3: number) => {
    if (i0 < 0 || i1 < 0 || i2 < 0 || i3 < 0) return;
    const cx = (positions[i0 * 3] + positions[i1 * 3] + positions[i2 * 3] + positions[i3 * 3]) * 0.25;
    const cy = (positions[i0 * 3 + 1] + positions[i1 * 3 + 1] + positions[i2 * 3 + 1] + positions[i3 * 3 + 1]) * 0.25;
    const cz = (positions[i0 * 3 + 2] + positions[i1 * 3 + 2] + positions[i2 * 3 + 2] + positions[i3 * 3 + 2]) * 0.25;
    const [gx, gy, gz] = evaluateGradient(cx, cy, cz);

    const ax = positions[i1 * 3] - positions[i0 * 3];
    const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1];
    const az = positions[i1 * 3 + 2] - positions[i0 * 3 + 2];
    const bx = positions[i2 * 3] - positions[i0 * 3];
    const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
    const bz = positions[i2 * 3 + 2] - positions[i0 * 3 + 2];
    const nxv = ay * bz - az * by;
    const nyv = az * bx - ax * bz;
    const nzv = ax * by - ay * bx;

    if (nxv * gx + nyv * gy + nzv * gz >= 0) {
      indices.push(i0, i1, i2, i0, i2, i3);
    } else {
      indices.push(i0, i2, i1, i0, i3, i2);
    }
  };

  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const v0 = field[z * strideZ + y * strideY + x];
        if (x < nx - 1 && (v0 < 0) !== (field[z * strideZ + y * strideY + (x + 1)] < 0)) {
          emitQuad(
            cellToVert[cellIndex(x, y - 1, z - 1)],
            cellToVert[cellIndex(x, y, z - 1)],
            cellToVert[cellIndex(x, y, z)],
            cellToVert[cellIndex(x, y - 1, z)],
          );
        }
        if (y < ny - 1 && (v0 < 0) !== (field[z * strideZ + (y + 1) * strideY + x] < 0)) {
          emitQuad(
            cellToVert[cellIndex(x - 1, y, z - 1)],
            cellToVert[cellIndex(x, y, z - 1)],
            cellToVert[cellIndex(x, y, z)],
            cellToVert[cellIndex(x - 1, y, z)],
          );
        }
        if (z < nz - 1 && (v0 < 0) !== (field[(z + 1) * strideZ + y * strideY + x] < 0)) {
          emitQuad(
            cellToVert[cellIndex(x - 1, y - 1, z)],
            cellToVert[cellIndex(x, y - 1, z)],
            cellToVert[cellIndex(x, y, z)],
            cellToVert[cellIndex(x - 1, y, z)],
          );
        }
      }
    }
  }

  const posArr = new Float32Array(positions);
  laplacianSmooth(posArr, indices, 3, 0.36);

  const vertCount = posArr.length / 3;
  const normArr = new Float32Array(vertCount * 3);
  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);
  const fingerIdxArr = new Float32Array(vertCount);
  const fingerW0Arr = new Float32Array(vertCount * 4);
  const fingerW1Arr = new Float32Array(vertCount);
  const localYArr = new Float32Array(vertCount);
  const creaseMaskArr = new Float32Array(vertCount);

  for (let i = 0; i < vertCount; i++) {
    let px = posArr[i * 3];
    let py = posArr[i * 3 + 1];
    let pz = posArr[i * 3 + 2];

    for (let iter = 0; iter < 2; iter++) {
      const f = evaluateRightHandSdf(px, py, pz);
      const [gx, gy, gz] = evaluateGradient(px, py, pz);
      px -= f * gx * 0.85;
      py -= f * gy * 0.85;
      pz -= f * gz * 0.85;
    }

    posArr[i * 3] = px;
    posArr[i * 3 + 1] = py;
    posArr[i * 3 + 2] = pz;
    localYArr[i] = py;

    const [gx, gy, gz] = evaluateGradient(px, py, pz);
    normArr[i * 3] = gx;
    normArr[i * 3 + 1] = gy;
    normArr[i * 3 + 2] = gz;

    const skin = computeVertexSkinningAndFinger(px, py, pz);
    skinIndices[i * 4] = skin.indices[0];
    skinIndices[i * 4 + 1] = skin.indices[1];
    skinIndices[i * 4 + 2] = skin.indices[2];
    skinIndices[i * 4 + 3] = skin.indices[3];
    skinWeights[i * 4] = skin.weights[0];
    skinWeights[i * 4 + 1] = skin.weights[1];
    skinWeights[i * 4 + 2] = skin.weights[2];
    skinWeights[i * 4 + 3] = skin.weights[3];
    fingerIdxArr[i] = skin.fingerIndex;
    fingerW0Arr[i * 4] = skin.fingerW0[0];
    fingerW0Arr[i * 4 + 1] = skin.fingerW0[1];
    fingerW0Arr[i * 4 + 2] = skin.fingerW0[2];
    fingerW0Arr[i * 4 + 3] = skin.fingerW0[3];
    fingerW1Arr[i] = skin.fingerW1;

    // Subtle soft anatomical creases only (nails are now crisp separate 3D meshes!)
    let crease = 0;
    if (skin.fingerIndex >= 1) {
      const fKey = FINGER_KEYS[skin.fingerIndex - 1];
      const spec = HAND_FINGER_SPECS[fKey];
      const segDx1 = spec.mid2[0] - spec.base[0];
      const segDy1 = spec.mid2[1] - spec.base[1];
      const dx = spec.tip[0] - spec.mid2[0];
      const dy = spec.tip[1] - spec.mid2[1];
      const dMid1 = Math.hypot(px - spec.mid1[0], py - spec.mid1[1]);
      const dMid2 = Math.hypot(px - spec.mid2[0], py - spec.mid2[1]);
      const along1 = Math.abs((px - spec.mid1[0]) * segDx1 + (py - spec.mid1[1]) * segDy1) / (Math.hypot(segDx1, segDy1) || 1);
      const along2 = Math.abs((px - spec.mid2[0]) * dx + (py - spec.mid2[1]) * dy) / (Math.hypot(dx, dy) || 1);
      if (dMid1 < spec.radii[1] * 1.15) {
        crease = Math.max(crease, Math.exp(-(along1 * along1) / 0.018) * (fKey === 'thumb' ? 0.38 : 0.48));
      }
      if (dMid2 < spec.radii[2] * 1.15) {
        crease = Math.max(crease, Math.exp(-(along2 * along2) / 0.015) * (fKey === 'thumb' ? 0.40 : 0.44));
      }
    } else if (py > 0.1 && py < 1.8 && pz < 0.02) {
      const palmCrease = Math.exp(-(((px + 0.42) * 0.72 + (py - 0.68) * 0.68) ** 2) / 0.018);
      crease = Math.max(crease, palmCrease * 0.28);
    }
    creaseMaskArr[i] = crease;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
  geo.setAttribute('aFingerIndex', new THREE.BufferAttribute(fingerIdxArr, 1));
  geo.setAttribute('aFingerW0', new THREE.BufferAttribute(fingerW0Arr, 4));
  geo.setAttribute('aFingerW1', new THREE.BufferAttribute(fingerW1Arr, 1));
  geo.setAttribute('aLocalY', new THREE.BufferAttribute(localYArr, 1));
  geo.setAttribute('aCreaseMask', new THREE.BufferAttribute(creaseMaskArr, 1));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildMirroredLeftHandGeometry(rightGeo: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = rightGeo.clone();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i));
    norm.setX(i, -norm.getX(i));
  }
  pos.needsUpdate = true;
  norm.needsUpdate = true;

  const idx = geo.getIndex();
  if (idx) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    idx.needsUpdate = true;
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Separate smooth weighted elliptical forearm tube spanning forearm_0 -> forearm_1 -> forearm_2 -> wrist.
 * Fades gently higher above the bottom viewport edge so Drag to orbit / Front Right stay legible.
 */
export function buildForearmTubeGeometry(): THREE.BufferGeometry {
  const segs = 28;
  const rings = 16;
  const yStart = HAND_FOREARM_START_Y; // -2.45 (smooth fade end)
  const yEnd = -0.14; // overlaps cleanly into wrist collar

  const positions: number[] = [];
  const normals: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const alphas: number[] = [];
  const indices: number[] = [];

  const smooth01 = (t: number) => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  };

  for (let r = 0; r <= rings; r++) {
    const t = r / rings; // 0 = far faded bottom end, 1 = inside wrist collar
    const y = yStart + (yEnd - yStart) * t;
    const rx = HAND_FOREARM_HALF_WIDTH + (1.06 - HAND_FOREARM_HALF_WIDTH) * t;
    const rz = HAND_FOREARM_HALF_DEPTH + (0.60 - HAND_FOREARM_HALF_DEPTH) * t;
    const zCenter = 0.06 + (0.04 - 0.06) * t;

    // Fade cleanly over the lower ~56% of the tube so bottom stage labels remain crisp
    const alpha = smooth01(t / 0.56);

    // Smoothly distribute skin weights across the 3 forearm twist bones + wrist
    const b0 = Math.max(0, 1 - t * 2.6);
    const b1 = Math.max(0, 1 - Math.abs(t - 0.36) * 2.8);
    const b2 = Math.max(0, 1 - Math.abs(t - 0.72) * 2.8);
    const bw = Math.max(0, (t - 0.66) * 3.0);
    const wSum = b0 + b1 + b2 + bw || 1;

    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      positions.push(cx * rx, y, cz * rz + zCenter);

      const nx = cx / rx;
      const nz = cz / rz;
      const nLen = Math.hypot(nx, nz) || 1;
      normals.push(nx / nLen, 0.08, nz / nLen);

      skinIndices.push(
        HAND_BONE_MAP.forearm0,
        HAND_BONE_MAP.forearm1,
        HAND_BONE_MAP.forearm2,
        HAND_BONE_MAP.wrist,
      );
      skinWeights.push(b0 / wSum, b1 / wSum, b2 / wSum, bw / wSum);
      alphas.push(alpha);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const i0 = r * stride + s;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setAttribute('aFadeAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a clean arched rounded-square 3D fingernail plate in local space:
 *  +X: lateral width, +Y: distal toward fingertip, +Z: dorsal outward normal.
 */
export function buildFingernailGeometry(width: number, length: number, thickness: number): THREE.BufferGeometry {
  const segX = 8;
  const segY = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY; // 0 = cuticle base, 1 = free edge tip
    // Rounded-square taper: gently narrower at base cuticle, clean curved arc at free tip
    const baseRound = v < 0.25 ? Math.sqrt(Math.max(0.18, 1 - ((0.25 - v) / 0.25) ** 2 * 0.38)) : 1;
    const tipRound = v > 0.72 ? Math.sqrt(Math.max(0.15, 1 - ((v - 0.72) / 0.28) ** 2 * 0.72)) : 1;
    const rowScale = Math.min(baseRound, tipRound);

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX; // 0..1 across nail width
      const nu = (u - 0.5) * 2; // -1..+1
      const x = nu * width * 0.5 * rowScale;
      const y = (v - 0.5) * length;
      // Gentle convex arch matching the rounded dorsal fingertip surface
      const arch = (1 - nu * nu) * thickness * 2.1;
      const lenCurve = Math.sin(v * Math.PI) * thickness * 0.65;
      const z = arch + lenCurve;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const i0 = iy * stride + ix;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;
      indices.push(i0, i1, i2, i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

let cachedRightGeo: THREE.BufferGeometry | null = null;
let cachedLeftGeo: THREE.BufferGeometry | null = null;

/**
 * Returns the shared cached procedural SDF hand geometry for the given side.
 * Geometry is created once per side and reused across mounts; callers must NOT
 * dispose the returned BufferGeometry directly.
 */
export function getHandGeometry(side: HandRigSide): THREE.BufferGeometry {
  if (!cachedRightGeo) {
    cachedRightGeo = buildCanonicalRightHandGeometry();
  }
  if (side === 'right') return cachedRightGeo;
  if (!cachedLeftGeo) {
    cachedLeftGeo = buildMirroredLeftHandGeometry(cachedRightGeo);
  }
  return cachedLeftGeo;
}

/**
 * Structural validation helper used in unit tests and sanity checks.
 */
export function isValidHandGeometry(geo: THREE.BufferGeometry): {
  valid: boolean;
  vertexCount: number;
  triangleCount: number;
  reason?: string;
} {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const skinIdx = geo.getAttribute('skinIndex');
  const skinWt = geo.getAttribute('skinWeight');
  const fingerIdx = geo.getAttribute('aFingerIndex');
  const fingerW0 = geo.getAttribute('aFingerW0');
  const fingerW1 = geo.getAttribute('aFingerW1');
  const localY = geo.getAttribute('aLocalY');
  const index = geo.getIndex();

  if (!pos || !norm || !skinIdx || !skinWt || !fingerIdx || !fingerW0 || !fingerW1 || !localY || !index) {
    return {valid: false, vertexCount: 0, triangleCount: 0, reason: 'Missing required vertex attributes'};
  }
  if (pos.count === 0 || index.count === 0 || index.count % 3 !== 0) {
    return {valid: false, vertexCount: pos.count, triangleCount: index.count / 3, reason: 'Empty or non-triangular index buffer'};
  }

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
      return {valid: false, vertexCount: pos.count, triangleCount: index.count / 3, reason: `Non-finite position at ${i}`};
    }
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
      return {valid: false, vertexCount: pos.count, triangleCount: index.count / 3, reason: `Non-finite normal at ${i}`};
    }
    const wSum = skinWt.getX(i) + skinWt.getY(i) + skinWt.getZ(i) + skinWt.getW(i);
    if (!Number.isFinite(wSum) || Math.abs(wSum - 1) > 1e-3) {
      return {valid: false, vertexCount: pos.count, triangleCount: index.count / 3, reason: `Skin weights at ${i} sum to ${wSum}`};
    }
  }

  return {
    valid: true,
    vertexCount: pos.count,
    triangleCount: index.count / 3,
  };
}
