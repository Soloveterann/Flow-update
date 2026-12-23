/**
 * Verbatim procedural rigged hand & forearm ported from:
 * https://github.com/Soloveterann/Arm-rig (fork of apekshik/procedural-arm-rig)
 *
 * MIT License
 * Copyright (c) 2026 apekshik
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * Adaptations for Flow Finger Trick Studio (per confirmed design decisions):
 *  - Bundled offline with Flow's local `three` (zero CDN URLs or external HDR fetches).
 *  - Trimmed cleanly to hand + tapered forearm (upper arm & shoulder omitted).
 *  - Mirrored across the anatomical Y=0 plane into matching left & right SkinnedMeshes
 *    with positive-determinant winding (no negative scale artifacts).
 *  - Exposes verbatim `skin`, `xray`, and `weights` view modes.
 *  - Adds a pure deterministic FK/IK solver against the exact verbatim `FINGERS` bones
 *    so fingertips physically contact Flow's rotating ±1.5 Rubik's cube stickers with
 *    exact forward/reverse/scrub seek invariance.
 */
import * as THREE from 'three';
import type {TimelineFrameSample} from '../../domain/fingerTrickTimeline';
import {rotatePointAroundAxis} from '../../domain/fingerIK3D';
import {swapHandSide} from '../../domain/handDepthAndHandedness';
import type {FingerId, GripId, HandDominance, HandSide} from '../../types/fingerTricks';

export type ArmRigViewMode = 'skin' | 'xray' | 'weights';

const V3 = THREE.Vector3;
const Quat = THREE.Quaternion;
const AX = new V3(1, 0, 0);
const AY = new V3(0, 1, 0);
const AZ = new V3(0, 0, 1);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = (x: number, c: number, s: number): number => Math.exp(-(((x - c) / s) ** 2));
const PI = Math.PI;

/* ───────────────────────── proportions (metres, verbatim) ───────────────────────── */
export const ARM_RIG_L1 = 0.30;
export const ARM_RIG_L2 = 0.26;
export const ARM_RIG_WX = ARM_RIG_L1 + ARM_RIG_L2; // 0.56
export const ARM_RIG_PE = ARM_RIG_WX + 0.083; // 0.643

/**
 * Forearm trim boundary (hand + tapered forearm only, zero upper arm / shoulder).
 * `FOREARM_START_X - FOREARM_CAP_START = 0.386 > L1 + 0.075 (0.375)`, so every single
 * vertex uses verbatim `fore -> tw1 -> tw2 -> tw3 -> hand` weights exclusively.
 */
export const ARM_RIG_FOREARM_START_X = 0.422;
export const ARM_RIG_FOREARM_CAP_START = 0.034;

/**
 * Scale mapping Arm-rig metres into Flow's ±1.5 Rubik's cube world coordinates.
 * At 32 u/m, index→pinky span is ~1.90 units (centered cleanly across the 3 sticker columns),
 * middle finger length matches the cube height (~2.98 units), and fingertips kiss U/B/F/D stickers cleanly.
 */
export const ARM_RIG_TO_CUBE_SCALE = 30;

export const ARM_RIG_BONE_INDICES = {
  root: 0,
  upper: 1,
  half: 2,
  fore: 3,
  tw1: 4,
  tw2: 5,
  tw3: 6,
  hand: 7,
} as const;
const B = ARM_RIG_BONE_INDICES;

export interface ArmRigFingerDef {
  id: 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
  name: string;
  base: [number, number, number];
  quat: THREE.Quaternion;
  fanFix: number;
  len: [number, number, number];
  r: number;
  thumb?: boolean;
  spreadSign: number;
  rk: Array<[number, number]>;
  tipR: number;
  sr: [number, number, number];
  L: number;
  bi: [number, number, number];
  hi: [number, number, number];
}

// Verbatim Hermite key interpolation
function key(T: Array<[number, number]>, x: number): number {
  const n = T.length;
  if (x <= T[0][0]) return T[0][1];
  if (x >= T[n - 1][0]) return T[n - 1][1];
  let i = 1;
  while (x > T[i][0]) i++;
  const [x0, v0] = T[i - 1];
  const [x1, v1] = T[i];
  const h = x1 - x0;
  const t = (x - x0) / h;
  const m0 = i > 1 ? (v1 - T[i - 2][1]) / (x1 - T[i - 2][0]) : (v1 - v0) / h;
  const m1 = i < n - 1 ? (T[i + 1][1] - v0) / (T[i + 1][0] - x0) : (v1 - v0) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * h * m1;
}

interface TubeStation {
  x: number;
  xe: number;
  k: number;
  end: -1 | 0 | 1;
}

function stations(
  x0: number,
  x1: number,
  n: number,
  {capStart = 0, capEnd = 0, capN = 6}: {capStart?: number; capEnd?: number; capN?: number} = {},
): TubeStation[] {
  const s: TubeStation[] = [];
  if (capStart) {
    for (let i = capN; i >= 1; i--) {
      const t = (i / capN) * (PI / 2);
      s.push({x: x0 - capStart * Math.sin(t), xe: x0, k: Math.cos(t), end: -1});
    }
  }
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    s.push({x, xe: x, k: 1, end: 0});
  }
  if (capEnd) {
    for (let i = 1; i <= capN; i++) {
      const t = (i / capN) * (PI / 2);
      s.push({x: x1 + capEnd * Math.sin(t), xe: x1, k: Math.cos(t), end: 1});
    }
  }
  return s;
}

// Verbatim anatomical thumb basis quaternion
function createThumbQuat(): THREE.Quaternion {
  const x = new V3(0.80, -0.06, 0.60).normalize();
  const c = new V3(0.10, -0.25, -0.95);
  const y = c.addScaledVector(x, -c.dot(x)).normalize().negate();
  const z = new V3().crossVectors(x, y);
  return new Quat().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

const yaw = (a: number) => new Quat().setFromAxisAngle(AY, -a);

// Verbatim arm + palm cross-section tables
const HY: Array<[number, number]> = [
  [-0.03, 0.050], [0.05, 0.052], [0.13, 0.044], [0.22, 0.039], [0.28, 0.037],
  [0.30, 0.0375], [0.36, 0.038], [0.45, 0.029], [0.52, 0.0205], [0.548, 0.0185],
  [0.59, 0.0145], [0.63, 0.0124], [0.643, 0.0115],
];
const HZ: Array<[number, number]> = [
  [-0.03, 0.049], [0.05, 0.050], [0.13, 0.046], [0.22, 0.042], [0.28, 0.039],
  [0.30, 0.038], [0.36, 0.037], [0.45, 0.030], [0.52, 0.0260], [0.548, 0.0262],
  [0.59, 0.0368], [0.63, 0.0405], [0.643, 0.0400],
];
const NN: Array<[number, number]> = [
  [0.45, 2], [0.548, 2.3], [0.59, 2.8], [0.63, 3.2], [0.643, 3.0],
];
const BUMPS = [
  {x: 0.05, s: 0.070, th: 0, a: 0.10}, // deltoid
  {x: 0.15, s: 0.065, th: PI / 2, a: 0.15}, // biceps
  {x: 0.13, s: 0.080, th: (3 * PI) / 2, a: 0.10}, // triceps
  {x: 0.302, s: 0.018, th: (3 * PI) / 2, a: 0.08}, // olecranon
  {x: 0.36, s: 0.050, th: PI / 2 - 0.6, a: 0.07}, // brachioradialis
  {x: 0.37, s: 0.060, th: PI + 0.5, a: 0.05}, // flexor mass
  {x: ARM_RIG_WX - 0.012, s: 0.016, th: -0.8, a: 0.025}, // smooth ulna transition
  {x: ARM_RIG_WX + 0.034, s: 0.030, th: PI - 0.8, a: 0.13}, // thenar (slimmer natural pad)
  {x: ARM_RIG_WX + 0.035, s: 0.030, th: PI + 0.8, a: 0.08}, // hypothenar (slimmer natural pad)
];

function createFingerDefs(): ArmRigFingerDef[] {
  const thumbQuat = createThumbQuat();
  const defs: Array<{
    id: ArmRigFingerDef['id'];
    name: string;
    base: [number, number, number];
    quat: THREE.Quaternion;
    fanFix: number;
    len: [number, number, number];
    r: number;
    thumb?: boolean;
  }> = [
    {id: 'thumb', name: 'thumb', base: [0.016, -0.010, 0.022], quat: thumbQuat, fanFix: 0, len: [0.032, 0.028, 0.023], r: 0.0080, thumb: true},
    {id: 'index', name: 'index', base: [0.086, 0, 0.0290], quat: yaw(0.14), fanFix: 0.07, len: [0.042, 0.026, 0.022], r: 0.0073},
    {id: 'middle', name: 'middle', base: [0.089, 0, 0.0092], quat: yaw(0.03), fanFix: 0.03, len: [0.046, 0.029, 0.023], r: 0.0075},
    {id: 'ring', name: 'ring', base: [0.084, 0, -0.0102], quat: yaw(-0.07), fanFix: 0.00, len: [0.042, 0.026, 0.022], r: 0.0071},
    {id: 'pinky', name: 'pinky', base: [0.075, 0, -0.0285], quat: yaw(-0.20), fanFix: -0.05, len: [0.033, 0.021, 0.019], r: 0.0062},
  ];

  // Exact bone index layout matching Soloveterann/Arm-rig (0..7 arm/hand, then 6 bones per finger = 38 total)
  const qSpread = new Quat().setFromAxisAngle(AY, 0.3).premultiply(thumbQuat);
  const d0 = new V3(1, 0, 0).applyQuaternion(thumbQuat);
  const d1 = new V3(1, 0, 0).applyQuaternion(qSpread);
  const thumbSpreadSign = d1.x < d0.x ? 1 : -1;
  const spreadSigns = [thumbSpreadSign, -1, -0.15, 0.9, 1.2];

  return defs.map((d, f) => {
    const L = d.len[0] + d.len[1] + d.len[2];
    const r = d.r;
    const rk: Array<[number, number]> = d.thumb
      ? [
          [-0.012, 0.0106], [0, 0.0120], [0.016, 0.0110], [0.026, 0.0094],
          [d.len[0], 0.0085], [d.len[0] + 0.012, 0.0074], [d.len[0] + d.len[1], 0.0074],
          [d.len[0] + d.len[1] + 0.010, 0.0068], [L, 0.0062],
        ]
      : [[-0.012, r * 1.03], [0, r * 1.02], [d.len[0], r * 0.90], [d.len[0] + d.len[1], r * 0.80], [L, r * 0.72]];
    const startIdx = 8 + f * 6;
    return {
      ...d,
      spreadSign: spreadSigns[f],
      rk,
      tipR: key(rk, L),
      sr: [key(rk, d.len[0] / 2), key(rk, d.len[0] + d.len[1] / 2), key(rk, d.len[0] + d.len[1] + d.len[2] * 0.6)],
      L,
      bi: [startIdx, startIdx + 1, startIdx + 2] as [number, number, number],
      hi: [startIdx + 3, startIdx + 4, startIdx + 5] as [number, number, number],
    };
  });
}

// Module-scope shared finger definitions (verbatim left-hand basis)
export const ARM_RIG_FINGERS: ArmRigFingerDef[] = createFingerDefs();
export const ARM_RIG_BONE_COUNT = 8 + ARM_RIG_FINGERS.length * 6; // 38

/** Reflects a quaternion across the Y=0 plane: (x, y, z) -> (x, -y, z). */
function mirrorQuatY(q: THREE.Quaternion): THREE.Quaternion {
  return new Quat(-q.x, q.y, -q.z, q.w);
}

interface SkeletonBuild {
  root: THREE.Bone;
  upper: THREE.Bone;
  half: THREE.Bone;
  fore: THREE.Bone;
  tw1: THREE.Bone;
  tw2: THREE.Bone;
  tw3: THREE.Bone;
  hand: THREE.Bone;
  bones: THREE.Bone[];
  fingers: Array<{
    def: ArmRigFingerDef;
    bones: [THREE.Bone, THREE.Bone, THREE.Bone];
    helpers: [THREE.Bone, THREE.Bone, THREE.Bone];
  }>;
}

function buildSkeleton(side: 'left' | 'right'): SkeletonBuild {
  const mirror = side === 'right';
  const bones: THREE.Bone[] = [];
  const mkBone = (
    name: string,
    parent: THREE.Bone | null,
    pos: [number, number, number],
    quat: THREE.Quaternion | null,
    len: number,
  ): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(pos[0], mirror ? -pos[1] : pos[1], pos[2]);
    if (quat) b.quaternion.copy(mirror ? mirrorQuatY(quat) : quat);
    if (parent) parent.add(b);
    b.userData = {rest: b.quaternion.clone(), len, index: bones.length, helper: false};
    bones.push(b);
    return b;
  };

  const L1 = ARM_RIG_L1;
  const L2 = ARM_RIG_L2;
  const root = mkBone('shoulder', null, [0, 0, 0], null, 0);
  const upper = mkBone('upperArm', root, [0, 0, 0], null, L1);
  const half = mkBone('elbowHalf', upper, [L1, 0, 0], null, 0);
  const fore = mkBone('forearm', upper, [L1, 0, 0], null, L2 / 3);
  const tw1 = mkBone('twist1', fore, [L2 / 3, 0, 0], null, L2 / 3);
  const tw2 = mkBone('twist2', tw1, [L2 / 3, 0, 0], null, L2 / 3);
  const tw3 = mkBone('twist3', tw2, [L2 / 3, 0, 0], null, 0);
  const hand = mkBone('hand', tw3, [0, 0, 0], null, 0.086);

  const fingers = ARM_RIG_FINGERS.map(def => {
    const b0 = mkBone(def.name + '1', hand, def.base, def.quat, def.len[0]);
    const b1 = mkBone(def.name + '2', b0, [def.len[0], 0, 0], null, def.len[1]);
    const b2 = mkBone(def.name + '3', b1, [def.len[1], 0, 0], null, def.len[2]);
    const h0 = mkBone(def.name + 'H1', hand, def.base, def.quat, 0);
    const h1 = mkBone(def.name + 'H2', b0, [def.len[0], 0, 0], null, 0);
    const h2 = mkBone(def.name + 'H3', b1, [def.len[1], 0, 0], null, 0);
    h0.userData.helper = true;
    h1.userData.helper = true;
    h2.userData.helper = true;
    return {
      def,
      bones: [b0, b1, b2] as [THREE.Bone, THREE.Bone, THREE.Bone],
      helpers: [h0, h1, h2] as [THREE.Bone, THREE.Bone, THREE.Bone],
    };
  });

  root.updateMatrixWorld(true);
  return {root, upper, half, fore, tw1, tw2, tw3, hand, bones, fingers};
}

interface RawArmRigBuffers {
  pos: Float32Array;
  idx: Uint32Array;
  si: Uint16Array;
  sw: Float32Array;
  col: Float32Array;
  m0: Float32Array;
  m1: Float32Array;
  buildMs: number;
}

export interface ArmRigGeometryStats {
  vertexCount: number;
  triangleCount: number;
  boneCount: number;
  buildMs: number;
  forearmStartX: number;
  upperArmVertices: number;
}

let cachedRaw: RawArmRigBuffers | null = null;
let cachedLeftGeo: THREE.BufferGeometry | null = null;
let cachedRightGeo: THREE.BufferGeometry | null = null;
let cachedBoneGeo: THREE.BufferGeometry | null = null;
let cachedBoneEdgesGeo: THREE.EdgesGeometry | null = null;
let cachedJointGeo: THREE.SphereGeometry | null = null;
let cachedNailGeo: THREE.SphereGeometry | null = null;
let cachedGlowGeo: THREE.SphereGeometry | null = null;
let cachedStats: ArmRigGeometryStats | null = null;

/**
 * Generates the verbatim Soloveterann/Arm-rig tapered forearm + Surface Nets SDF hand
 * geometry ONCE at module scope and caches both left (native) and right (Y-mirrored)
 * BufferGeometries across remounts.
 */
function ensureVerbatimRawBuffers(): RawArmRigBuffers {
  if (cachedRaw) return cachedRaw;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const WX = ARM_RIG_WX;
  const PE = ARM_RIG_PE;
  const FINGERS = ARM_RIG_FINGERS;
  const bindSkel = buildSkeleton('left');
  const boneColor = Array.from({length: ARM_RIG_BONE_COUNT}, (_, i) =>
    new THREE.Color().setHSL((i * 0.61803) % 1, 0.75, 0.55),
  );

  const G_pos: number[] = [];
  const G_idx: number[] = [];
  const G_si: number[] = [];
  const G_sw: number[] = [];
  const G_m0: number[] = [];
  const G_m1: number[] = [];
  const G_col: number[] = [];

  function armSection(s: TubeStation, th: number): [number, number, number] {
    const x = s.xe;
    const e = 2 / key(NN, x);
    const c = Math.cos(th);
    const sn = Math.sin(th);
    let y = key(HY, x) * Math.sign(c) * Math.abs(c) ** e;
    let z = key(HZ, x) * Math.sign(sn) * Math.abs(sn) ** e;
    let m = 1;
    for (const b of BUMPS) m += b.a * gauss(x, b.x, b.s) * Math.max(0, Math.cos(th - b.th)) ** 2;
    y *= m;
    z *= m;
    if (s.end === 1) {
      y *= s.k;
      z *= 0.72 + 0.28 * s.k;
    } else if (s.end === -1) {
      y *= s.k;
      z *= s.k;
    }
    const t = smooth(WX + 0.03, PE, s.x);
    const dx = t * (0.2 * z - 3.0 * z * z);
    if (c > 0 && x > WX + 0.04) {
      for (let f = 1; f < 5; f++) {
        const b = FINGERS[f].base;
        y += 0.0022 * s.k * gauss(s.x + dx - WX, b[0] - 0.005, 0.009) * gauss(z, b[2], 0.0075);
      }
    }
    return [dx, y, z];
  }

  function armWeights(x: number, th: number): Array<[number, number]> {
    if (x < ARM_RIG_L1 + 0.075) {
      const wr = 1 - smooth(-0.035, 0.07, x);
      const k = (1 - Math.sin(th)) / 2;
      const w = lerp(0.010, 0.075, k * k * (3 - 2 * k));
      const eu = 1 - smooth(ARM_RIG_L1 - w, ARM_RIG_L1, x);
      const ef = smooth(ARM_RIG_L1, ARM_RIG_L1 + w, x);
      return [[B.root, eu * wr], [B.upper, eu * (1 - wr)], [B.half, 1 - eu - ef], [B.fore, ef]];
    }
    const N: Array<[number, number]> = [
      [ARM_RIG_L1 + 0.075, B.fore],
      [ARM_RIG_L1 + 0.13, B.tw1],
      [ARM_RIG_L1 + 0.19, B.tw2],
      [WX - 0.022, B.tw3],
    ];
    let out: Array<[number, number]> = [[B.tw3, 1]];
    for (let i = 0; i < 3; i++) {
      if (x < N[i + 1][0]) {
        const t = smooth(N[i][0], N[i + 1][0], x);
        out = [[N[i][1], 1 - t], [N[i + 1][1], t]];
        break;
      }
    }
    const hw = smooth(WX - 0.022, WX + 0.022, x);
    out = out.map(([b, w]) => [b, w * (1 - hw)]);
    out.push([B.hand, hw]);
    return out;
  }

  function addTube(st: TubeStation[], radial: number) {
    const base = G_pos.length / 3;
    const c = new THREE.Color();
    for (const s of st) {
      for (let j = 0; j < radial; j++) {
        const th = (j / radial) * PI * 2;
        const p = armSection(s, th);
        const w = armWeights(s.x, th)
          .filter(e => e[1] > 1e-4)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4);
        const sum = w.reduce((a, e) => a + e[1], 0) || 1;
        c.setRGB(0, 0, 0);
        for (const [bi, bw] of w) {
          const k = boneColor[bi];
          c.r += (k.r * bw) / sum;
          c.g += (k.g * bw) / sum;
          c.b += (k.b * bw) / sum;
        }
        G_pos.push(s.x + p[0], p[1], p[2]);
        for (let k = 0; k < 4; k++) {
          G_si.push(w[k] ? w[k][0] : 0);
          G_sw.push(w[k] ? w[k][1] / sum : 0);
        }
        G_col.push(c.r, c.g, c.b);
        // Morph target 0: biceps (zero on forearm), morph target 1: forearm tension
        if (s.end) {
          G_m0.push(0, 0, 0);
          G_m1.push(0, 0, 0);
        } else {
          const l = Math.hypot(p[1], p[2]) || 1;
          const ny = p[1] / l;
          const nz = p[2] / l;
          const a = 0.014 * gauss(s.xe, 0.165, 0.055) * Math.max(0, Math.cos(th - PI / 2)) ** 1.5;
          const b = 0.0085 * gauss(s.xe, 0.375, 0.06);
          G_m0.push(0, ny * a, nz * a);
          G_m1.push(0, ny * b, nz * b);
        }
      }
    }
    for (let i = 0; i < st.length - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const jn = (j + 1) % radial;
        const a = base + i * radial + j;
        const b = a + radial;
        const d = base + i * radial + jn;
        const cc = d + radial;
        G_idx.push(a, cc, b, a, d, cc);
      }
    }
  }

  // Tapered forearm tube only (omits shoulder & upper arm per confirmed design).
  // Ends at WX - 0.048 (4mm seal inside palmSDF at WX - 0.052) for a smooth wrist lighting join.
  addTube(
    stations(ARM_RIG_FOREARM_START_X, ARM_RIG_WX - 0.048, 40, {
      capStart: ARM_RIG_FOREARM_CAP_START,
      capN: 7,
    }),
    36,
  );

  // Verbatim finger weight blending
  function fingerWeights(F: ArmRigFingerDef, x: number): Array<[number, number]> {
    const l0 = F.len[0];
    const l1 = F.len[1];
    const bi = F.bi;
    const hi = F.hi;
    const w0 = F.thumb ? 0.016 : 0.010;
    const bw = Math.min(0.008, l1 * 0.45);
    const hat = (cc: number, w: number): [number, number] => {
      const up = 1 - smooth(cc - w, cc, x);
      const af = smooth(cc, cc + w, x);
      return [af, 1 - up - af];
    };
    const [a0, m0] = hat(0, w0);
    const [a1, m1] = hat(l0, bw);
    const [a2, m2] = hat(l0 + l1, bw);
    return [
      [B.hand, 1 - a0 - m0],
      [hi[0], m0],
      [bi[0], a0 * (1 - a1 - m1)],
      [hi[1], m1],
      [bi[1], a1 * (1 - a2 - m2)],
      [hi[2], m2],
      [bi[2], a2],
    ];
  }

  // Verbatim seamless Surface Nets SDF hand
  const smin = (a: number, b: number, k: number) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  };
  const fInv = bindSkel.fingers.map(f => f.bones[0].matrixWorld.clone().invert().elements);
  const df = new Float64Array(5);
  const fx = new Float64Array(5);
  let dpalm = 0;

  function fingerSDF(f: number, x: number, y: number, z: number): number {
    const F = FINGERS[f];
    const m = fInv[f];
    const lpx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const lpy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const lpz = m[2] * x + m[6] * y + m[10] * z + m[14];
    fx[f] = lpx;
    const L = F.L;
    if (lpx < -0.04 || lpx > L + 0.03 || lpy * lpy + lpz * lpz > 0.0016) return 0.05;
    const l0 = F.len[0];
    const l1 = F.len[1];
    const tipR = F.tipR * 0.96;
    const xa = clamp(lpx, -0.014, L - tipR);
    const yy = lpy / 0.94;
    const invLen = Math.hypot(lpy, lpz);
    const c = invLen > 1e-12 ? lpy / invLen : 1;
    const kb = F.thumb ? 1.5 : 1;
    let mm =
      1 +
      Math.max(0, c) *
        kb *
        (0.08 * gauss(xa, l0, 0.0055) +
          0.07 * gauss(xa, l0 + l1, 0.005) +
          (F.thumb ? 0 : 0.10 * gauss(xa, 0.001, 0.007)));
    mm += 0.04 * Math.max(0, -c) * gauss(xa, L - 0.012, 0.008);
    return Math.hypot(lpx - xa, yy, lpz) - key(F.rk, xa) * mm;
  }

  function palmSDF(x: number, y: number, z: number): number {
    const xs = x - smooth(WX + 0.03, PE, x) * (0.2 * z - 3.0 * z * z);
    const xc = clamp(xs, WX - 0.06, PE);
    const hy = key(HY, xc);
    const hz = key(HZ, xc);
    const ay = Math.abs(y) / hy;
    const az = Math.abs(z) / hz;
    // Fast conservative reject far from palm surface (zero visual difference)
    if (ay > 1.9 || az > 1.9) {
      return (Math.max(ay, az) - 1.35) * Math.min(hy, hz);
    }
    const n = key(NN, xc);
    const rho = Math.pow(Math.pow(ay, n) + Math.pow(az, n), 1 / n);
    let mm = 1;
    if (rho < 1.8) {
      const th = Math.atan2(
        Math.sign(z) * Math.pow(az, n / 2),
        Math.sign(y) * Math.pow(ay, n / 2),
      );
      for (let bi = 0; bi < BUMPS.length; bi++) {
        const b = BUMPS[bi];
        const dxB = xc - b.x;
        if (Math.abs(dxB) > b.s * 3.0) continue;
        const g = Math.exp(-((dxB / b.s) ** 2));
        const ct = Math.cos(th - b.th);
        if (ct > 0) mm += b.a * g * ct * ct;
      }
    }
    let d = (rho / mm - 1) * Math.min(hy, hz);
    if (y > 0 && xc > WX + 0.04) {
      for (let f = 1; f < 5; f++) {
        const b = FINGERS[f].base;
        const dxs = xs - WX - (b[0] - 0.005);
        const dzb = z - b[2];
        if (Math.abs(dxs) < 0.027 && Math.abs(dzb) < 0.0225) {
          d -= 0.0022 * Math.exp(-((dxs / 0.009) ** 2)) * Math.exp(-((dzb / 0.0075) ** 2));
        }
      }
    }
    const rr = 0.007;
    const u = d + rr;
    const v = xs - (PE + 0.005) + rr;
    d = Math.min(Math.max(u, v), 0) + Math.hypot(Math.max(u, 0), Math.max(v, 0)) - rr;
    return Math.max(d, WX - 0.052 - x);
  }

  function handSDF(x: number, y: number, z: number): number {
    dpalm = palmSDF(x, y, z) + 0.0002 * (1 - smooth(WX - 0.051, WX - 0.044, x));
    let d = dpalm;
    for (let f = 0; f < 5; f++) {
      df[f] = fingerSDF(f, x, y, z);
      d = Math.min(d, smin(dpalm, df[f], f === 0 ? 0.011 : 0.007));
    }
    return d;
  }

  // Exact verbatim Surface Nets grid constants from Soloveterann/Arm-rig
  const h = 0.0013;
  const ox = WX - 0.056;
  const oy = -0.064;
  const oz = -0.060;
  const nx = 202;
  const ny = 78;
  const nz = 122;
  const val = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) {
    const z = oz + k * h;
    const kOff = ny * k;
    for (let j = 0; j < ny; j++) {
      const y = oy + j * h;
      const jkOff = nx * (j + kOff);
      for (let i = 0; i < nx; i++) {
        val[i + jkOff] = handSDF(ox + i * h, y, z);
      }
    }
  }

  const cx = nx - 1;
  const cy = ny - 1;
  const cell = new Int32Array(cx * cy * (nz - 1)).fill(-1);
  const base = G_pos.length / 3;
  const EDGES: ReadonlyArray<[number, number]> = [
    [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3],
    [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cvv = new Float32Array(8);
  const col = new THREE.Color();
  const weightAcc = new Float32Array(ARM_RIG_BONE_COUNT);
  let nv = 0;

  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < cy; j++) {
      for (let i = 0; i < cx; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = val[i + (c & 1) + nx * (j + ((c >> 1) & 1) + ny * (k + ((c >> 2) & 1)))];
          cvv[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let cnt = 0;
        for (let ei = 0; ei < 12; ei++) {
          const [a, b] = EDGES[ei];
          const va = cvv[a];
          const vb = cvv[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          sx += (a & 1) + t * ((b & 1) - (a & 1));
          sy += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
          sz += ((a >> 2) & 1) + t * (((b >> 2) & 1) - ((a >> 2) & 1));
          cnt++;
        }
        const px = ox + (i + sx / cnt) * h;
        const py = oy + (j + sy / cnt) * h;
        const pz = oz + (k + sz / cnt) * h;
        cell[i + cx * (j + cy * k)] = base + nv++;

        handSDF(px, py, pz);
        weightAcc.fill(0);
        const addW = (list: Array<[number, number]>, mm: number) => {
          for (let li = 0; li < list.length; li++) {
            const [bi, bw] = list[li];
            const contrib = bw * mm;
            if (contrib > 1e-5) weightAcc[bi] += contrib;
          }
        };
        // Gate palm weight strictly out of finger/thumb shafts so distal tips never get pulled toward the palm.
        let shaftMask = 1;
        for (let f = 0; f < 5; f++) {
          if (df[f] < 0.006 && fx[f] > 0.012) {
            shaftMask *= 1 - smooth(0.012, 0.026, fx[f]) * (1 - smooth(0.001, 0.006, df[f]));
          }
        }
        addW(armWeights(px, 0), Math.exp(-Math.max(dpalm, 0) / 0.0035) * shaftMask);
        for (let f = 0; f < 5; f++) {
          if (df[f] < 0.03) addW(fingerWeights(FINGERS[f], fx[f]), Math.exp(-Math.max(df[f], 0) / 0.0035));
        }
        // Top 4 bone weights sorted descending (zero Map allocations)
        const topIdx = [0, 0, 0, 0];
        const topVal = [0, 0, 0, 0];
        for (let bi = 0; bi < ARM_RIG_BONE_COUNT; bi++) {
          const wv = weightAcc[bi];
          if (wv <= topVal[3]) continue;
          let slot = 3;
          while (slot > 0 && wv > topVal[slot - 1]) {
            topVal[slot] = topVal[slot - 1];
            topIdx[slot] = topIdx[slot - 1];
            slot--;
          }
          topVal[slot] = wv;
          topIdx[slot] = bi;
        }
        const sum = topVal[0] + topVal[1] + topVal[2] + topVal[3] || 1;
        col.setRGB(0, 0, 0);
        for (let q = 0; q < 4; q++) {
          const wn = topVal[q] / sum;
          const kc = boneColor[topIdx[q]];
          col.r += kc.r * wn;
          col.g += kc.g * wn;
          col.b += kc.b * wn;
          G_si.push(topVal[q] > 0 ? topIdx[q] : 0);
          G_sw.push(wn);
        }
        G_pos.push(px, py, pz);
        G_col.push(col.r, col.g, col.b);
        G_m0.push(0, 0, 0);
        G_m1.push(0, 0, 0);
      }
    }
  }

  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) G_idx.push(a, c, b, a, d, c);
    else G_idx.push(a, b, c, a, c, d);
  };
  const C = (i: number, j: number, k: number) => cell[i + cx * (j + cy * k)];
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const a = val[i + nx * (j + ny * k)] < 0;
        if (a !== val[i + 1 + nx * (j + ny * k)] < 0) {
          quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k), !a);
        }
        if (a !== val[i + nx * (j + 1 + ny * k)] < 0) {
          quad(C(i - 1, j, k - 1), C(i - 1, j, k), C(i, j, k), C(i, j, k - 1), !a);
        }
        if (a !== val[i + nx * (j + ny * (k + 1))] < 0) {
          quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k), !a);
        }
      }
    }
  }

  // Count any upper-arm vertices (guaranteed 0 by forearm trim)
  let upperArmVertices = 0;
  for (let v = 0; v < G_pos.length / 3; v++) {
    for (let q = 0; q < 4; q++) {
      const bi = G_si[v * 4 + q];
      const bw = G_sw[v * 4 + q];
      if (bi <= B.half && bw > 1e-4) {
        upperArmVertices++;
        break;
      }
    }
  }

  const buildMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  cachedRaw = {
    pos: new Float32Array(G_pos),
    idx: new Uint32Array(G_idx),
    si: new Uint16Array(G_si),
    sw: new Float32Array(G_sw),
    col: new Float32Array(G_col),
    m0: new Float32Array(G_m0),
    m1: new Float32Array(G_m1),
    buildMs,
  };
  cachedStats = {
    vertexCount: G_pos.length / 3,
    triangleCount: G_idx.length / 3,
    boneCount: ARM_RIG_BONE_COUNT,
    buildMs,
    forearmStartX: ARM_RIG_FOREARM_START_X,
    upperArmVertices,
  };
  return cachedRaw;
}

function getSharedArmRigGeometry(side: 'left' | 'right'): THREE.BufferGeometry {
  const raw = ensureVerbatimRawBuffers();
  if (side === 'left' && cachedLeftGeo) return cachedLeftGeo;
  if (side === 'right' && cachedRightGeo) return cachedRightGeo;

  const geo = new THREE.BufferGeometry();
  const mirror = side === 'right';
  const pos = mirror ? new Float32Array(raw.pos) : raw.pos;
  const idx = mirror ? new Uint32Array(raw.idx) : raw.idx;
  const m0 = mirror ? new Float32Array(raw.m0) : raw.m0;
  const m1 = mirror ? new Float32Array(raw.m1) : raw.m1;

  if (mirror) {
    for (let i = 1; i < pos.length; i += 3) pos[i] = -pos[i];
    for (let i = 1; i < m0.length; i += 3) m0[i] = -m0[i];
    for (let i = 1; i < m1.length; i += 3) m1[i] = -m1[i];
    for (let i = 0; i < idx.length; i += 3) {
      const tmp = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = tmp;
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(raw.col, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(raw.si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(raw.sw, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.morphAttributes.position = [
    new THREE.BufferAttribute(m0, 3),
    new THREE.BufferAttribute(m1, 3),
  ];
  geo.morphTargetsRelative = true;

  if (side === 'left') cachedLeftGeo = geo;
  else cachedRightGeo = geo;
  return geo;
}

function getSharedOverlayGeometries() {
  if (!cachedBoneGeo) {
    const P = [[0, 0, 0], [0.15, 0.09, 0], [0.15, 0, 0.09], [0.15, -0.09, 0], [0.15, 0, -0.09], [1, 0, 0]];
    const T = [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]];
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(T.flat().flatMap(i => P[i]), 3));
    bg.computeVertexNormals();
    cachedBoneGeo = bg;
    cachedBoneEdgesGeo = new THREE.EdgesGeometry(bg);
    cachedJointGeo = new THREE.SphereGeometry(1, 14, 10);
    cachedNailGeo = new THREE.SphereGeometry(1, 14, 10);
    cachedGlowGeo = new THREE.SphereGeometry(1, 14, 10);
  }
  return {
    boneGeo: cachedBoneGeo,
    boneEdgesGeo: cachedBoneEdgesGeo!,
    jointGeo: cachedJointGeo!,
    nailGeo: cachedNailGeo!,
    glowGeo: cachedGlowGeo!,
  };
}

export function getArmRigGeometryStats(): ArmRigGeometryStats {
  ensureVerbatimRawBuffers();
  return {...cachedStats!};
}

/* ───────────────────────── pure pose & FK/IK types ───────────────────────── */

export interface ArmRigFingerPose {
  /** [MCP curl, PIP curl, DIP curl] in radians (positive curls inward toward palm) */
  curl: [number, number, number];
  /** Signed spread scalar scaled by `F.spreadSign` */
  spread: number;
}

export interface ArmRigSinglePose {
  /** Wrist pivot position in Flow cube world coords (cube faces at ±1.5) */
  wristPos: [number, number, number];
  /** Wrist rotation Euler XYZ in radians (applied around cube frame) */
  wristRot: [number, number, number];
  /** Forearm pronation/supination twist distributed evenly over twist1/twist2/twist3 */
  forearmTwist: number;
  /** Thumb opposition roll about its metacarpal length */
  thumbRoll: number;
  /** Forearm tension morph target influence [0..1] */
  forearmTension: number;
  /** 5 independent finger poses: [thumb, index, middle, ring, pinky] */
  fingers: [
    ArmRigFingerPose,
    ArmRigFingerPose,
    ArmRigFingerPose,
    ArmRigFingerPose,
    ArmRigFingerPose,
  ];
}

export interface ArmRigPairPose {
  right: ArmRigSinglePose;
  left: ArmRigSinglePose;
}

// Finger index map
const FINGER_TO_IDX: Partial<Record<FingerId, number>> = {
  thumb: 0,
  index: 1,
  middle: 2,
  ring: 3,
  pinky: 4,
};

// Scratch math (zero per-frame heap churn)
const _m4 = new THREE.Matrix4();
const _q1 = new Quat();
const _q2 = new Quat();
const _qMount = new Quat().setFromAxisAngle(AZ, PI / 2); // Arm-rig +X->+Y, thumb +Z->+Z
const _qWrist = new Quat();
const _qWristInv = new Quat();
const _eWrist = new THREE.Euler(0, 0, 0, 'XYZ');
const _vLocal = new V3();
const _vTmp = new V3();
const _vTmp2 = new V3();
const _vBase = new V3();

/**
 * Evaluates a finger's fingertip pad position in `wristMount`-local metres (pre-scale)
 * matching the exact bone transforms applied to `SkinnedMesh` for left (`sideSign = +1`)
 * and Y-mirrored right (`sideSign = -1`).
 */
function evalFingerTipHandSpace(
  def: ArmRigFingerDef,
  c0: number,
  c1: number,
  c2: number,
  spread: number,
  thumbRoll: number,
  mirrorY: boolean,
  out: THREE.Vector3,
): THREE.Vector3 {
  const curlSign = mirrorY ? 1 : -1;
  const rollSign = mirrorY ? -1 : 1;
  _vBase.set(def.base[0], mirrorY ? -def.base[1] : def.base[1], def.base[2]);
  _q1.copy(def.quat);
  if (mirrorY) {
    _q1.x = -_q1.x;
    _q1.z = -_q1.z;
  }
  _q2.setFromAxisAngle(AY, spread * def.spreadSign + def.fanFix);
  _q1.multiply(_q2);
  if (def.thumb && thumbRoll !== 0) {
    _q2.setFromAxisAngle(AX, thumbRoll * rollSign);
    _q1.multiply(_q2);
  }
  const l0 = def.len[0];
  const l1 = def.len[1];
  const l2 = def.len[2];
  const a1 = c0 + c1;
  const a2 = a1 + c2;
  const sx = l0 * Math.cos(c0) + l1 * Math.cos(a1) + l2 * Math.cos(a2);
  const sy = curlSign * (l0 * Math.sin(c0) + l1 * Math.sin(a1) + l2 * Math.sin(a2));
  // Distal palmar pad normal: (-sin(a2), curlSign * cos(a2)) verified for both hands
  const nx = -Math.sin(a2);
  const ny = curlSign * Math.cos(a2);
  out.set(sx + nx * def.tipR * 0.78, sy + ny * def.tipR * 0.78, 0);
  return out.applyQuaternion(_q1).add(_vBase);
}

/**
 * Evaluates a finger's 4 joint positions (base, PIP, DIP, tip) in Flow cube world coordinates
 * so both IK and automated non-penetration tests share a single source of truth.
 */
export function computeArmRigFingerChainWorld(
  pose: ArmRigSinglePose,
  fingerIdx: number,
  side: 'left' | 'right',
): Array<[number, number, number]> {
  const def = ARM_RIG_FINGERS[fingerIdx];
  const fp = pose.fingers[fingerIdx];
  const mirrorY = side === 'right';
  const curlSign = mirrorY ? 1 : -1;
  const rollSign = mirrorY ? -1 : 1;

  _eWrist.set(pose.wristRot[0], pose.wristRot[1], pose.wristRot[2], 'XYZ');
  _qWrist.setFromEuler(_eWrist).multiply(_qMount);

  const qF = new Quat().copy(def.quat);
  if (mirrorY) {
    qF.x = -qF.x;
    qF.z = -qF.z;
  }
  qF.multiply(_q2.setFromAxisAngle(AY, fp.spread * def.spreadSign + def.fanFix));
  if (def.thumb && pose.thumbRoll !== 0) {
    qF.multiply(_q2.setFromAxisAngle(AX, pose.thumbRoll * rollSign));
  }

  const base = new V3(def.base[0], mirrorY ? -def.base[1] : def.base[1], def.base[2]);
  const [c0, c1, c2] = fp.curl;
  const l = def.len;
  const a1 = c0 + c1;
  const a2 = a1 + c2;
  const pts = [
    base.clone(),
    new V3(l[0] * Math.cos(c0), curlSign * l[0] * Math.sin(c0), 0).applyQuaternion(qF).add(base),
    new V3(
      l[0] * Math.cos(c0) + l[1] * Math.cos(a1),
      curlSign * (l[0] * Math.sin(c0) + l[1] * Math.sin(a1)),
      0,
    ).applyQuaternion(qF).add(base),
    new V3(
      l[0] * Math.cos(c0) + l[1] * Math.cos(a1) + l[2] * Math.cos(a2),
      curlSign * (l[0] * Math.sin(c0) + l[1] * Math.sin(a1) + l[2] * Math.sin(a2)),
      0,
    ).applyQuaternion(qF).add(base),
  ];

  return pts.map(p => {
    p.multiplyScalar(ARM_RIG_TO_CUBE_SCALE).applyQuaternion(_qWrist);
    return [p.x + pose.wristPos[0], p.y + pose.wristPos[1], p.z + pose.wristPos[2]];
  });
}

export function computeArmRigFingerTipWorldPos(
  pose: ArmRigSinglePose,
  fingerIdx: number,
  side: 'left' | 'right',
): [number, number, number] {
  const def = ARM_RIG_FINGERS[fingerIdx];
  const fp = pose.fingers[fingerIdx];
  const mirrorY = side === 'right';
  _eWrist.set(pose.wristRot[0], pose.wristRot[1], pose.wristRot[2], 'XYZ');
  _qWrist.setFromEuler(_eWrist).multiply(_qMount);
  evalFingerTipHandSpace(def, fp.curl[0], fp.curl[1], fp.curl[2], fp.spread, pose.thumbRoll, mirrorY, _vTmp);
  _vTmp.multiplyScalar(ARM_RIG_TO_CUBE_SCALE).applyQuaternion(_qWrist);
  return [_vTmp.x + pose.wristPos[0], _vTmp.y + pose.wristPos[1], _vTmp.z + pose.wristPos[2]];
}

/**
 * Fast deterministic damped cyclic-coordinate-descent IK solver mapping a world-space
 * target on a rotating ±1.5 cube sticker directly onto `Arm-rig`'s verbatim joint limits.
 */
function solveArmRigFingerIK(
  hand: ArmRigSinglePose,
  fingerIdx: number,
  side: 'left' | 'right',
  targetWorld: [number, number, number],
  opts?: {maxIters?: number; lockSpread?: boolean},
): ArmRigFingerPose {
  const def = ARM_RIG_FINGERS[fingerIdx];
  const mirrorY = side === 'right';
  const prev = hand.fingers[fingerIdx];
  let c0 = prev.curl[0];
  let c1 = prev.curl[1];
  let c2 = prev.curl[2];
  let sp = prev.spread;

  // Transform world target into Arm-rig hand-local metres
  _eWrist.set(hand.wristRot[0], hand.wristRot[1], hand.wristRot[2], 'XYZ');
  _qWrist.setFromEuler(_eWrist).multiply(_qMount);
  _qWristInv.copy(_qWrist).invert();
  _vLocal
    .set(
      targetWorld[0] - hand.wristPos[0],
      targetWorld[1] - hand.wristPos[1],
      targetWorld[2] - hand.wristPos[2],
    )
    .applyQuaternion(_qWristInv)
    .divideScalar(ARM_RIG_TO_CUBE_SCALE);

  // Verbatim anatomical joint limits from Soloveterann/Arm-rig
  const lim: ReadonlyArray<[number, number]> = def.thumb
    ? [[-0.55, 1.25], [-0.08, 1.38], [-0.08, 1.38]]
    : [[-0.28, 1.55], [0.02, 1.82], [0.02, 1.42]];
  const spLim: [number, number] = def.thumb ? [-0.35, 1.05] : [-0.65, 0.65];

  const evalErr = (a0: number, a1: number, a2: number, as: number): number => {
    evalFingerTipHandSpace(def, a0, a1, a2, as, hand.thumbRoll, mirrorY, _vTmp2);
    const dx = _vTmp2.x - _vLocal.x;
    const dy = _vTmp2.y - _vLocal.y;
    const dz = _vTmp2.z - _vLocal.z;
    // Slight natural curl preference regularizer so solutions look organically curved
    const reg = def.thumb ? 0 : 0.00004 * ((a1 - a2 * 1.3) ** 2 + (a0 - 0.55) ** 2);
    return dx * dx + dy * dy + dz * dz + reg;
  };

  const iters = opts?.maxIters ?? 26;
  let step = 0.34;
  let best = evalErr(c0, c1, c2, sp);

  for (let it = 0; it < iters; it++) {
    let improved = false;
    // Coordinate search with shrinking step: fast, deterministic, zero singularities
    for (const dir of [1, -1]) {
      const n0 = clamp(c0 + dir * step, lim[0][0], lim[0][1]);
      const e0 = evalErr(n0, c1, c2, sp);
      if (e0 < best) { c0 = n0; best = e0; improved = true; }

      const n1 = clamp(c1 + dir * step, lim[1][0], lim[1][1]);
      const e1 = evalErr(c0, n1, c2, sp);
      if (e1 < best) { c1 = n1; best = e1; improved = true; }

      const n2 = clamp(c2 + dir * step, lim[2][0], lim[2][1]);
      const e2 = evalErr(c0, c1, n2, sp);
      if (e2 < best) { c2 = n2; best = e2; improved = true; }

      if (!opts?.lockSpread) {
        const ns = clamp(sp + dir * step * 0.75, spLim[0], spLim[1]);
        const es = evalErr(c0, c1, c2, ns);
        if (es < best) { sp = ns; best = es; improved = true; }
      }
    }
    if (!improved) step *= 0.52;
    if (best < 1e-6 || step < 0.004) break;
  }

  return {curl: [c0, c1, c2], spread: sp};
}

/* ───────────────────────── speedcubing grip poses ───────────────────────── */

const fp = (c0: number, c1: number, c2: number, spread = 0): ArmRigFingerPose => ({
  curl: [c0, c1, c2],
  spread,
});

function cloneSinglePose(p: ArmRigSinglePose): ArmRigSinglePose {
  return {
    wristPos: [p.wristPos[0], p.wristPos[1], p.wristPos[2]],
    wristRot: [p.wristRot[0], p.wristRot[1], p.wristRot[2]],
    forearmTwist: p.forearmTwist,
    thumbRoll: p.thumbRoll,
    forearmTension: p.forearmTension,
    fingers: [
      {curl: [...p.fingers[0].curl] as [number, number, number], spread: p.fingers[0].spread},
      {curl: [...p.fingers[1].curl] as [number, number, number], spread: p.fingers[1].spread},
      {curl: [...p.fingers[2].curl] as [number, number, number], spread: p.fingers[2].spread},
      {curl: [...p.fingers[3].curl] as [number, number, number], spread: p.fingers[3].spread},
      {curl: [...p.fingers[4].curl] as [number, number, number], spread: p.fingers[4].spread},
    ],
  };
}

function mirrorPoseToLeft(r: ArmRigSinglePose): ArmRigSinglePose {
  return {
    wristPos: [-r.wristPos[0], r.wristPos[1], r.wristPos[2]],
    wristRot: [r.wristRot[0], -r.wristRot[1], -r.wristRot[2]],
    forearmTwist: -r.forearmTwist,
    thumbRoll: r.thumbRoll,
    forearmTension: r.forearmTension,
    fingers: [
      {curl: [...r.fingers[0].curl] as [number, number, number], spread: r.fingers[0].spread},
      {curl: [...r.fingers[1].curl] as [number, number, number], spread: r.fingers[1].spread},
      {curl: [...r.fingers[2].curl] as [number, number, number], spread: r.fingers[2].spread},
      {curl: [...r.fingers[3].curl] as [number, number, number], spread: r.fingers[3].spread},
      {curl: [...r.fingers[4].curl] as [number, number, number], spread: r.fingers[4].spread},
    ],
  };
}

function lerpFingerPose(a: ArmRigFingerPose, b: ArmRigFingerPose, u: number): ArmRigFingerPose {
  return {
    curl: [lerp(a.curl[0], b.curl[0], u), lerp(a.curl[1], b.curl[1], u), lerp(a.curl[2], b.curl[2], u)],
    spread: lerp(a.spread, b.spread, u),
  };
}

function lerpSinglePose(a: ArmRigSinglePose, b: ArmRigSinglePose, u: number): ArmRigSinglePose {
  return {
    wristPos: [lerp(a.wristPos[0], b.wristPos[0], u), lerp(a.wristPos[1], b.wristPos[1], u), lerp(a.wristPos[2], b.wristPos[2], u)],
    wristRot: [lerp(a.wristRot[0], b.wristRot[0], u), lerp(a.wristRot[1], b.wristRot[1], u), lerp(a.wristRot[2], b.wristRot[2], u)],
    forearmTwist: lerp(a.forearmTwist, b.forearmTwist, u),
    thumbRoll: lerp(a.thumbRoll, b.thumbRoll, u),
    forearmTension: lerp(a.forearmTension, b.forearmTension, u),
    fingers: [
      lerpFingerPose(a.fingers[0], b.fingers[0], u),
      lerpFingerPose(a.fingers[1], b.fingers[1], u),
      lerpFingerPose(a.fingers[2], b.fingers[2], u),
      lerpFingerPose(a.fingers[3], b.fingers[3], u),
      lerpFingerPose(a.fingers[4], b.fingers[4], u),
    ],
  };
}

// Guide-calibrated right-hand speedcubing home grip around ±1.5 cube using slenderized Arm-rig:
// Forearm sweeps gently forward-inward from lower-right; palm cradles x=+2.28 clear outside R face;
// thumb rests cleanly on front face (F) lower center-right seam; index arches clear above UBR corner;
// middle rests on back face (B) middle row outer column; ring rests on back face (B) bottom row outer column;
// pinky supports cleanly along lower-outer back edge. Left hand mirrors symmetrically.
const ARM_RIG_HOME_RIGHT: ArmRigSinglePose = {
  wristPos: [2.38, -1.75, 2.45],
  wristRot: [-1.36, 0.38, 0.04],
  forearmTwist: 0.0,
  thumbRoll: -0.35,
  forearmTension: 0.14,
  fingers: [
    fp(0.22, 0.45, 0.35, 0.95), // thumb: smooth natural forward arc onto front lower-center seam
    fp(0.42, 0.34, 0.18, 0.45), // index: smooth arch clear above UBR ready for U flick
    fp(0.05, 0.87, 0.61, 0.13), // middle: back face middle row outer col (flush outside -Z)
    fp(-0.09, 0.88, 0.68, 0.06), // ring: back face bottom row outer col (flush outside -Z)
    fp(-0.05, 0.49, 0.34, -0.16), // pinky: lower-outer back edge support (flush outside -Z)
  ],
};

function withRightArmPatch(base: ArmRigSinglePose, patch: Partial<ArmRigSinglePose>): ArmRigSinglePose {
  const out = cloneSinglePose(base);
  if (patch.wristPos) out.wristPos = [...patch.wristPos] as [number, number, number];
  if (patch.wristRot) out.wristRot = [...patch.wristRot] as [number, number, number];
  if (patch.forearmTwist !== undefined) out.forearmTwist = patch.forearmTwist;
  if (patch.thumbRoll !== undefined) out.thumbRoll = patch.thumbRoll;
  if (patch.forearmTension !== undefined) out.forearmTension = patch.forearmTension;
  if (patch.fingers) out.fingers = patch.fingers;
  return out;
}

export const ARM_RIG_GRIP_POSES: Record<GripId, ArmRigPairPose> = {
  home: {
    right: cloneSinglePose(ARM_RIG_HOME_RIGHT),
    left: mirrorPoseToLeft(ARM_RIG_HOME_RIGHT),
  },
  'home-front-thumb-up': {
    right: withRightArmPatch(ARM_RIG_HOME_RIGHT, {
      wristPos: [2.40, -1.42, 2.66],
      wristRot: [-1.08, 0.36, 0.04],
      forearmTension: 0.22,
    }),
    left: mirrorPoseToLeft(ARM_RIG_HOME_RIGHT),
  },
  'home-front-thumb-down': {
    right: withRightArmPatch(ARM_RIG_HOME_RIGHT, {
      wristPos: [2.42, -2.08, 2.12],
      wristRot: [-1.62, 0.34, 0.04],
      forearmTension: 0.20,
    }),
    left: mirrorPoseToLeft(ARM_RIG_HOME_RIGHT),
  },
  'front-push': (() => {
    const r = withRightArmPatch(ARM_RIG_HOME_RIGHT, {
      wristPos: [2.40, -1.62, 2.58],
      wristRot: [-1.24, 0.32, 0.04],
      forearmTwist: 0.08,
    });
    return {right: r, left: mirrorPoseToLeft(r)};
  })(),
  'back-slot-right': {
    right: withRightArmPatch(ARM_RIG_HOME_RIGHT, {
      wristPos: [2.42, -1.92, 2.24],
      wristRot: [-1.52, 0.34, 0.04],
    }),
    left: mirrorPoseToLeft(ARM_RIG_HOME_RIGHT),
  },
  'back-slot-left': {
    right: cloneSinglePose(ARM_RIG_HOME_RIGHT),
    left: mirrorPoseToLeft(
      withRightArmPatch(ARM_RIG_HOME_RIGHT, {
        wristPos: [2.42, -1.92, 2.24],
        wristRot: [-1.52, 0.34, 0.04],
      }),
    ),
  },
  'slice-m': (() => {
    const r = withRightArmPatch(ARM_RIG_HOME_RIGHT, {
      wristPos: [2.40, -1.80, 2.34],
      wristRot: [-1.42, 0.36, 0.04],
      fingers: [
        fp(0.20, 0.42, 0.32, 0.92),
        fp(0.40, 0.34, 0.18, 0.42),
        fp(0.04, 0.85, 0.58, 0.22),
        fp(-0.08, 0.84, 0.62, 0.22),
        fp(-0.05, 0.48, 0.32, -0.06),
      ],
    });
    return {right: r, left: mirrorPoseToLeft(r)};
  })(),
  'regrip-neutral': (() => {
    const r = withRightArmPatch(ARM_RIG_HOME_RIGHT, {
      wristPos: [2.66, -1.88, 2.52],
      wristRot: [-1.30, 0.32, 0.08],
      forearmTension: 0.06,
      fingers: [
        fp(0.14, 0.30, 0.22, 0.85),
        fp(0.26, 0.24, 0.14, 0.35),
        fp(-0.02, 0.56, 0.42, 0.04),
        fp(-0.08, 0.60, 0.40, 0.12),
        fp(-0.04, 0.34, 0.24, -0.06),
      ],
    });
    return {right: r, left: mirrorPoseToLeft(r)};
  })(),
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function getStageEnvelope(sample: TimelineFrameSample) {
  const p = clamp01(sample.phaseProgress);
  switch (sample.phase) {
    case 'idle':
      return {engage: 0, normalOffset: 0.42, sweep: 0, forceLoad: 0};
    case 'approach': {
      const s = smooth(0, 1, p);
      return {engage: s, normalOffset: lerp(0.42, 0.12, s), sweep: 0, forceLoad: 0};
    }
    case 'contact': {
      const s = smooth(0, 1, p);
      return {engage: 1, normalOffset: lerp(0.12, 0.04, s), sweep: 0, forceLoad: 0.18 * s};
    }
    case 'force': {
      const s = smooth(0, 1, sample.forceProgress || p);
      return {engage: 1, normalOffset: lerp(0.04, 0.02, s), sweep: 0, forceLoad: 0.18 + 0.82 * s};
    }
    case 'turn':
      return {
        engage: 1,
        normalOffset: 0.035,
        sweep: sample.activeMove ? sample.activeMove.easedProgress : smooth(0, 1, p),
        forceLoad: 0.72 * Math.sin(p * PI),
      };
    case 'release': {
      const s = smooth(0, 1, p);
      return {engage: 1 - 0.18 * s, normalOffset: lerp(0.035, 0.38, s), sweep: 1, forceLoad: 0};
    }
    case 'return': {
      const s = smooth(0, 1, p);
      return {engage: 0.82 * (1 - s), normalOffset: 0.42, sweep: 1, forceLoad: 0};
    }
    case 'regrip':
      return {engage: 0, normalOffset: 0.42, sweep: 0, forceLoad: 0};
  }
}

function applyArmRigMoveChoreography(
  pair: ArmRigPairPose,
  token: string,
  activeHand: HandSide | null,
  sample: TimelineFrameSample,
): void {
  const env = getStageEnvelope(sample);
  if (env.engage <= 1e-4) return;

  const norm = token.replace(/[′’`]/g, "'");
  const isRightPrimary = activeHand !== 'left';
  const side: 'left' | 'right' = isRightPrimary ? 'right' : 'left';
  const hand = isRightPrimary ? pair.right : pair.left;
  const sideSign = isRightPrimary ? 1 : -1;

  hand.forearmTension = clamp01(hand.forearmTension + 0.45 * env.forceLoad);

  // Whole-cube rotations (x, y, z)
  if (/^[xyz]2?'?$/.test(norm)) {
    const dir = norm.includes("'") ? -1 : 1;
    const mag = norm.includes('2') ? 0.52 : 0.32;
    const amp = Math.sin(env.sweep * PI) * env.engage;
    if (norm.startsWith('x')) {
      pair.right.wristRot[0] += dir * mag * amp;
      pair.left.wristRot[0] += dir * mag * amp;
    } else if (norm.startsWith('y')) {
      pair.right.wristPos[2] -= dir * 0.24 * amp;
      pair.left.wristPos[2] += dir * 0.24 * amp;
    } else {
      pair.right.wristPos[1] += dir * 0.26 * amp;
      pair.left.wristPos[1] -= dir * 0.26 * amp;
    }
    return;
  }

  // R / L wrist turns (opposite hand firmly braces cube)
  if (norm === 'R' || norm === 'r' || norm === 'R2' || norm === "L'" || norm === "l'") {
    const swing = norm === 'R2' ? -0.78 : -0.44;
    const turnAngle = env.sweep;
    hand.wristRot[0] += swing * turnAngle * env.engage;
    hand.wristPos[0] += sideSign * 0.14 * Math.sin(turnAngle * PI) * env.engage;
    hand.wristPos[2] -= 0.14 * turnAngle * env.engage;
    hand.wristPos[1] += 0.16 * Math.sin(turnAngle * PI) * env.engage;
    hand.forearmTwist += sideSign * 0.18 * turnAngle * env.engage;
    hand.fingers[0].curl[1] += 0.06 * env.forceLoad;
    return;
  }
  if (norm === "R'" || norm === "r'" || norm === 'L' || norm === 'l' || norm === 'L2') {
    const swing = norm === 'L2' ? 0.78 : 0.44;
    const turnAngle = env.sweep;
    hand.wristRot[0] += swing * turnAngle * env.engage;
    hand.wristPos[0] += sideSign * (0.22 * turnAngle * env.engage + 0.1 * Math.sin(turnAngle * PI) * env.engage);
    hand.wristPos[2] += 0.12 * turnAngle * env.engage;
    hand.wristPos[1] += 0.16 * turnAngle * env.engage;
    hand.forearmTwist -= sideSign * 0.18 * turnAngle * env.engage;
    hand.fingers[1].curl[1] = Math.max(0.24, hand.fingers[1].curl[1] - 0.14 * turnAngle * env.engage);
    hand.fingers[0].curl[1] += 0.05 * env.forceLoad;
    return;
  }

  // Exact rotating sticker contact geometry from deterministic timeline
  const axis: 'x' | 'y' | 'z' =
    sample.activeMove?.axis ?? sample.segment?.parsedMove?.axis ?? 'y';
  const targetRad = sample.segment?.targetRad ?? 0;
  const activeAngleRad = sample.activeMove
    ? sample.activeMove.angleRad
    : sample.phase === 'release' || sample.phase === 'return'
      ? targetRad
      : 0;
  const baseContact: [number, number, number] =
    sample.contactPoint3D ??
    (norm.startsWith('U')
      ? [1.18 * sideSign, 1.5, -1.18]
      : norm.startsWith('D')
        ? [1.15 * sideSign, -1.5, -1.18]
        : norm.startsWith('M')
          ? [0.0, -1.15, -1.5]
          : [1.15 * sideSign, 1.15, 1.5]);
  const baseNormal: [number, number, number] =
    sample.contactNormal3D ?? (norm.startsWith('U') ? [0, 1, 0] : norm.startsWith('D') ? [0, -1, 0] : [0, 0, -1]);

  // Subtle wrist shift for reach ergonomics (relative to guide-calibrated home grip)
  if (norm === 'U' || norm === "U'" || norm === 'U2') {
    const wantsBack = baseContact[2] < -0.4;
    if (wantsBack) {
      hand.wristPos[2] = lerp(hand.wristPos[2], 2.52, 0.72 * env.engage);
      hand.wristRot[0] = lerp(hand.wristRot[0], -1.08, 0.80 * env.engage);
    } else {
      hand.wristPos[2] = lerp(hand.wristPos[2], 2.74, 0.55 * env.engage);
      hand.wristRot[0] = lerp(hand.wristRot[0], -0.96, 0.65 * env.engage);
    }
    hand.wristPos[1] = lerp(hand.wristPos[1], -1.16, 0.75 * env.engage);
    hand.wristRot[1] += 0.04 * sideSign * env.forceLoad;
  } else if (norm === 'D' || norm === "D'" || norm === 'D2') {
    hand.wristPos[1] = lerp(hand.wristPos[1], -1.78, 0.85 * env.engage);
    hand.wristPos[2] = lerp(hand.wristPos[2], 2.18, 0.85 * env.engage);
    hand.wristRot[0] = lerp(hand.wristRot[0], -1.72, 0.88 * env.engage);
    hand.forearmTwist -= sideSign * 0.14 * env.engage;
  } else if (norm === 'M' || norm === "M'" || norm === 'M2') {
    if (baseContact[1] < 0) {
      hand.wristPos[1] = lerp(hand.wristPos[1], -1.62, 0.85 * env.engage);
      hand.wristPos[2] = lerp(hand.wristPos[2], 2.26, 0.82 * env.engage);
      hand.wristRot[0] = lerp(hand.wristRot[0], -1.60, 0.88 * env.engage);
    } else {
      hand.wristPos[2] = lerp(hand.wristPos[2], 2.08, 0.70 * env.engage);
      hand.wristRot[0] = lerp(hand.wristRot[0], -1.46, 0.65 * env.engage);
    }
  } else if (norm === 'F' || norm === "F'" || norm === 'F2') {
    hand.wristPos[2] += 0.20 * env.engage;
    hand.wristRot[1] -= 0.08 * sideSign * env.engage;
  } else if (norm === 'B' || norm === "B'" || norm === 'B2') {
    hand.wristPos[2] -= 0.22 * env.engage;
  } else if (norm === 'E' || norm === "E'" || norm === 'E2') {
    hand.wristPos[1] -= 0.08 * env.engage;
  }

  const driveFinger = (fingerIdx: number, angleRad: number, lift: number, engage: number) => {
    if (engage <= 0.01) return;
    const rest = {
      curl: [...hand.fingers[fingerIdx].curl] as [number, number, number],
      spread: hand.fingers[fingerIdx].spread,
    };
    const rotPt = rotatePointAroundAxis(baseContact, axis, angleRad);
    const rotN = rotatePointAroundAxis(baseNormal, axis, angleRad);
    const target: [number, number, number] = [
      rotPt[0] + rotN[0] * lift,
      rotPt[1] + rotN[1] * lift,
      rotPt[2] + rotN[2] * lift,
    ];
    const solved = solveArmRigFingerIK(hand, fingerIdx, side, target);
    hand.fingers[fingerIdx] = lerpFingerPose(rest, solved, engage);
  };

  switch (norm) {
    case 'U':
    case 'u':
    case "U'":
    case "u'":
      driveFinger(1, activeAngleRad, env.normalOffset, env.engage);
      break;
    case 'U2': {
      const pTurn = sample.activeMove?.easedProgress ?? (sample.phase === 'release' || sample.phase === 'return' ? 1 : 0);
      const f1Angle = targetRad * clamp01(activeAngleRad / (targetRad || 1) / 0.56) * 0.56;
      const f1Eng = sample.phase === 'turn' ? 1 - smooth(0, 1, clamp01((pTurn - 0.5) / 0.28)) : sample.phase === 'release' || sample.phase === 'return' ? 0 : env.engage;
      const f2Eng = sample.phase === 'turn' ? smooth(0, 1, clamp01((pTurn - 0.36) / 0.22)) : sample.phase === 'release' || sample.phase === 'return' ? env.engage : 0;
      driveFinger(1, f1Angle, sample.phase === 'turn' ? lerp(env.normalOffset, 0.34, 1 - f1Eng) : env.normalOffset, f1Eng);
      driveFinger(2, activeAngleRad, sample.phase === 'turn' ? lerp(0.34, env.normalOffset, f2Eng) : env.normalOffset, f2Eng);
      break;
    }
    case 'D':
    case 'd':
    case "D'":
    case "d'":
      driveFinger(3, activeAngleRad, env.normalOffset, env.engage);
      break;
    case 'D2': {
      const pTurn = sample.activeMove?.easedProgress ?? (sample.phase === 'release' || sample.phase === 'return' ? 1 : 0);
      const rEng = sample.phase === 'turn' ? 1 - smooth(0, 1, clamp01((pTurn - 0.48) / 0.28)) : sample.phase === 'release' || sample.phase === 'return' ? 0 : env.engage;
      const kEng = sample.phase === 'turn' ? smooth(0, 1, clamp01((pTurn - 0.38) / 0.22)) : sample.phase === 'release' || sample.phase === 'return' ? env.engage : 0;
      driveFinger(3, activeAngleRad * 0.52, env.normalOffset, rEng);
      driveFinger(4, activeAngleRad, env.normalOffset, kEng);
      break;
    }
    case 'F':
    case 'f':
    case "F'":
    case "f'":
      driveFinger(sample.activeFinger === 'thumb' ? 0 : 1, activeAngleRad, env.normalOffset + 0.04, env.engage);
      break;
    case 'F2': {
      const pTurn = sample.activeMove?.easedProgress ?? (sample.phase === 'release' || sample.phase === 'return' ? 1 : 0);
      const iEng = sample.phase === 'turn' ? 1 - smooth(0, 1, clamp01((pTurn - 0.5) / 0.28)) : sample.phase === 'release' || sample.phase === 'return' ? 0 : env.engage;
      const mEng = sample.phase === 'turn' ? smooth(0, 1, clamp01((pTurn - 0.38) / 0.22)) : sample.phase === 'release' || sample.phase === 'return' ? env.engage : 0;
      driveFinger(1, activeAngleRad * 0.52, env.normalOffset + 0.02, iEng);
      driveFinger(2, activeAngleRad, env.normalOffset + 0.02, mEng);
      break;
    }
    case 'B':
    case "B'":
    case 'B2':
      driveFinger(1, activeAngleRad, env.normalOffset + 0.02, env.engage);
      break;
    case 'M':
    case "M'":
      driveFinger(3, activeAngleRad, env.normalOffset + 0.04, env.engage);
      break;
    case 'M2': {
      const pTurn = sample.activeMove?.easedProgress ?? (sample.phase === 'release' || sample.phase === 'return' ? 1 : 0);
      const rEng = sample.phase === 'turn' ? 1 - smooth(0, 1, clamp01((pTurn - 0.48) / 0.28)) : sample.phase === 'release' || sample.phase === 'return' ? 0 : env.engage;
      const mEng = sample.phase === 'turn' ? smooth(0, 1, clamp01((pTurn - 0.36) / 0.22)) : sample.phase === 'release' || sample.phase === 'return' ? env.engage : 0;
      driveFinger(3, activeAngleRad * 0.5, env.normalOffset + 0.04, rEng);
      driveFinger(2, activeAngleRad, env.normalOffset + 0.04, mEng);
      break;
    }
    case 'E':
    case "E'":
    case 'E2':
      driveFinger(3, activeAngleRad, env.normalOffset + 0.02, env.engage);
      break;
    case 'S':
    case "S'":
    case 'S2':
      driveFinger(1, activeAngleRad, env.normalOffset + 0.02, env.engage);
      break;
  }

  // Opposite hand stabilizing brace
  if (activeHand !== 'both') {
    const brace = isRightPrimary ? pair.left : pair.right;
    const braceAmp = 0.03 * env.engage * Math.max(env.forceLoad, Math.sin(env.sweep * PI));
    brace.fingers[0].curl[1] += braceAmp;
    brace.forearmTension = clamp01(brace.forearmTension + 0.14 * env.forceLoad);
  }
}

// Exact analytical cube-surface collision resolution for palms + all 5 finger capsules.
const CUBE_HALF_COLLISION = 1.50;
const SKIN_CLEAR_MARGIN = 0.072;

interface PalmProbe {
  x: number;
  y: number;
  z: number;
  r: number;
}

// Palm volume probes in wrist-relative hand metres (pre-scale), covering wrist, palm center,
// radial/ulnar borders, thenar/hypothenar pads, and the 4 MCP knuckles with real scaled HY radii.
const PALM_PROBES: ReadonlyArray<PalmProbe> = [
  {x: 0.005, y: 0.0, z: 0.0, r: 0.0195},
  {x: 0.035, y: 0.0, z: 0.0, r: 0.0175},
  {x: 0.036, y: -0.004, z: 0.024, r: 0.0170},
  {x: 0.036, y: -0.002, z: -0.024, r: 0.0150},
  {x: 0.068, y: 0.0, z: 0.0, r: 0.0145},
  {x: 0.082, y: 0.0, z: 0.028, r: 0.0130},
  {x: 0.086, y: 0.0, z: 0.009, r: 0.0130},
  {x: 0.081, y: 0.0, z: -0.010, r: 0.0125},
  {x: 0.073, y: 0.0, z: -0.028, r: 0.0118},
];

// Writes the signed penetration depth (> 0 means inside cube + radius) and minimal outward normal.
function boxPenetration(
  wx: number,
  wy: number,
  wz: number,
  padR: number,
  outNormal: [number, number, number],
): number {
  const lim = CUBE_HALF_COLLISION + padR;
  const dx = lim - Math.abs(wx);
  const dy = lim - Math.abs(wy);
  const dz = lim - Math.abs(wz);
  if (dx <= 0 || dy <= 0 || dz <= 0) {
    outNormal[0] = 0;
    outNormal[1] = 0;
    outNormal[2] = 0;
    return -1;
  }
  if (dx <= dy && dx <= dz) {
    outNormal[0] = wx >= 0 ? 1 : -1;
    outNormal[1] = 0;
    outNormal[2] = 0;
    return dx;
  }
  if (dy <= dz) {
    outNormal[0] = 0;
    outNormal[1] = wy >= 0 ? 1 : -1;
    outNormal[2] = 0;
    return dy;
  }
  outNormal[0] = 0;
  outNormal[1] = 0;
  outNormal[2] = wz >= 0 ? 1 : -1;
  return dz;
}

function evalFingerSampleWorld(
  pose: ArmRigSinglePose,
  def: ArmRigFingerDef,
  c0: number,
  c1: number,
  c2: number,
  spread: number,
  segIdx: 0 | 1 | 2,
  segT: number,
  mirrorY: boolean,
  qWrist: THREE.Quaternion,
  out: THREE.Vector3,
): THREE.Vector3 {
  const curlSign = mirrorY ? 1 : -1;
  const rollSign = mirrorY ? -1 : 1;
  _vBase.set(def.base[0], mirrorY ? -def.base[1] : def.base[1], def.base[2]);
  _q1.copy(def.quat);
  if (mirrorY) {
    _q1.x = -_q1.x;
    _q1.z = -_q1.z;
  }
  _q2.setFromAxisAngle(AY, spread * def.spreadSign + def.fanFix);
  _q1.multiply(_q2);
  if (def.thumb && pose.thumbRoll !== 0) {
    _q2.setFromAxisAngle(AX, pose.thumbRoll * rollSign);
    _q1.multiply(_q2);
  }
  const l0 = def.len[0];
  const l1 = def.len[1];
  const l2 = def.len[2];
  let lx = 0;
  let ly = 0;
  if (segIdx === 0) {
    const s = l0 * segT;
    lx = s * Math.cos(c0);
    ly = curlSign * s * Math.sin(c0);
  } else if (segIdx === 1) {
    const a1 = c0 + c1;
    const s = l1 * segT;
    lx = l0 * Math.cos(c0) + s * Math.cos(a1);
    ly = curlSign * (l0 * Math.sin(c0) + s * Math.sin(a1));
  } else {
    const a1 = c0 + c1;
    const a2 = a1 + c2;
    const s = l2 * segT;
    lx = l0 * Math.cos(c0) + l1 * Math.cos(a1) + s * Math.cos(a2);
    ly = curlSign * (l0 * Math.sin(c0) + l1 * Math.sin(a1) + s * Math.sin(a2));
  }
  out.set(lx, ly, 0).applyQuaternion(_q1).add(_vBase).multiplyScalar(ARM_RIG_TO_CUBE_SCALE).applyQuaternion(qWrist);
  out.x += pose.wristPos[0];
  out.y += pose.wristPos[1];
  out.z += pose.wristPos[2];
  return out;
}

const _colNormal: [number, number, number] = [0, 0, 0];
const _colSamples: ReadonlyArray<[0 | 1 | 2, number, 0 | 1 | 2]> = [
  [0, 0.40, 0],
  [0, 0.75, 0],
  [0, 1.0, 0],
  [1, 0.5, 1],
  [1, 1.0, 1],
  [2, 0.5, 2],
  [2, 0.96, 2],
];

function resolveSingleHandCubeClearance(pose: ArmRigSinglePose, side: 'left' | 'right'): void {
  const mirrorY = side === 'right';
  const sideSign = mirrorY ? 1 : -1;
  _eWrist.set(pose.wristRot[0], pose.wristRot[1], pose.wristRot[2], 'XYZ');
  _qWrist.setFromEuler(_eWrist).multiply(_qMount);

  for (let outer = 0; outer < 2; outer++) {
    let anyAdjust = false;

    // Pass 1: Keep palm, wrist, and MCP knuckle ridge completely outside the cube surface.
    for (let pass = 0; pass < 4; pass++) {
      let maxPen = 0;
      let pushX = 0;
      let pushY = 0;
      let pushZ = 0;
      for (let i = 0; i < PALM_PROBES.length; i++) {
        const pr = PALM_PROBES[i];
        _vTmp.set(pr.x, mirrorY ? -pr.y : pr.y, pr.z).multiplyScalar(ARM_RIG_TO_CUBE_SCALE).applyQuaternion(_qWrist);
        const pen = boxPenetration(
          _vTmp.x + pose.wristPos[0],
          _vTmp.y + pose.wristPos[1],
          _vTmp.z + pose.wristPos[2],
          pr.r * ARM_RIG_TO_CUBE_SCALE + SKIN_CLEAR_MARGIN,
          _colNormal,
        );
        if (pen > maxPen) {
          maxPen = pen;
          pushX = _colNormal[0] * pen;
          pushY = _colNormal[1] * pen;
          pushZ = _colNormal[2] * pen;
        }
      }
      if (maxPen <= 0.002) break;
      pose.wristPos[0] += pushX;
      pose.wristPos[1] += pushY;
      pose.wristPos[2] += pushZ;
      anyAdjust = true;
    }

    // Pass 2: Iteratively resolve every finger phalanx & tip pad by uncurling/opening along
    // the local clearance gradient so fingers drape cleanly over stickers instead of clipping.
    const eps = 0.04;
    for (let f = 0; f < 5; f++) {
      const def = ARM_RIG_FINGERS[f];
      const fpVal = pose.fingers[f];
      const lim: ReadonlyArray<[number, number]> = def.thumb
        ? [[-0.65, 1.25], [-0.16, 1.38], [-0.12, 1.38]]
        : [[-0.36, 1.55], [-0.04, 1.82], [-0.02, 1.42]];

      for (let iter = 0; iter < 8; iter++) {
        let worstPen = 0;
        let worstSampleIdx = -1;
        for (let si = 0; si < _colSamples.length; si++) {
          const [segIdx, segT, rIdx] = _colSamples[si];
          const padR =
          (si === 6 ? def.tipR * (def.thumb ? 1.45 : 1.15) : def.sr[rIdx] * (def.thumb ? 1.25 : 1.12)) *
            ARM_RIG_TO_CUBE_SCALE +
          SKIN_CLEAR_MARGIN;
          evalFingerSampleWorld(
            pose,
            def,
            fpVal.curl[0],
            fpVal.curl[1],
            fpVal.curl[2],
            fpVal.spread,
            segIdx,
            segT,
            mirrorY,
            _qWrist,
            _vTmp,
          );
          const pen = boxPenetration(_vTmp.x, _vTmp.y, _vTmp.z, padR, _colNormal);
          if (pen > worstPen) {
            worstPen = pen;
            worstSampleIdx = si;
          }
        }
        if (worstPen <= 0.002 || worstSampleIdx < 0) break;

        anyAdjust = true;
        const [segIdx, segT, rIdx] = _colSamples[worstSampleIdx];
        const padR =
          (worstSampleIdx === 6 ? def.tipR * 1.15 : def.sr[rIdx] * 1.12) * ARM_RIG_TO_CUBE_SCALE + SKIN_CLEAR_MARGIN;
        const curPen = worstPen;
        let bestGrad = 0;
        let bestJoint = 0;
        let bestSign = -1;
        for (let j = 0; j <= segIdx; j++) {
          for (const dir of [-1, 1] as const) {
            const cand = clamp(fpVal.curl[j] + dir * eps, lim[j][0], lim[j][1]);
            if (Math.abs(cand - fpVal.curl[j]) < 1e-4) continue;
            const nc0 = j === 0 ? cand : fpVal.curl[0];
            const nc1 = j === 1 ? cand : fpVal.curl[1];
            const nc2 = j === 2 ? cand : fpVal.curl[2];
            evalFingerSampleWorld(pose, def, nc0, nc1, nc2, fpVal.spread, segIdx, segT, mirrorY, _qWrist, _vTmp2);
            const np = boxPenetration(_vTmp2.x, _vTmp2.y, _vTmp2.z, padR, _colNormal);
            const gain = curPen - np;
            if (gain > bestGrad) {
              bestGrad = gain;
              bestJoint = j;
              bestSign = dir;
            }
          }
        }
        if (bestGrad > 1e-4) {
          const step = Math.min(0.24, Math.max(0.03, (curPen / bestGrad) * eps * 0.85));
          fpVal.curl[bestJoint] = clamp(fpVal.curl[bestJoint] + bestSign * step, lim[bestJoint][0], lim[bestJoint][1]);
        } else {
          // Fallback: gently shift wrist outward along cube normal (never push palm inward)
          evalFingerSampleWorld(
            pose,
            def,
            fpVal.curl[0],
            fpVal.curl[1],
            fpVal.curl[2],
            fpVal.spread,
            segIdx,
            segT,
            mirrorY,
            _qWrist,
            _vTmp,
          );
          const pen = boxPenetration(_vTmp.x, _vTmp.y, _vTmp.z, padR, _colNormal);
          if (pen > 0) {
            pose.wristPos[0] += _colNormal[0] * pen * 0.65;
            pose.wristPos[1] += _colNormal[1] * pen * 0.65;
            pose.wristPos[2] += _colNormal[2] * pen * 0.65;
          }
          break;
        }
      }
    }

    // Pass 3: Final safety push if any finger still clips past joint limits (keeps wrist on its own side).
    for (let f = 0; f < 5; f++) {
      const def = ARM_RIG_FINGERS[f];
      const fpVal = pose.fingers[f];
      for (let si = 0; si < _colSamples.length; si++) {
        const [segIdx, segT, rIdx] = _colSamples[si];
        const padR =
          (si === 6 ? def.tipR * (def.thumb ? 1.45 : 1.15) : def.sr[rIdx] * (def.thumb ? 1.25 : 1.12)) *
            ARM_RIG_TO_CUBE_SCALE +
          SKIN_CLEAR_MARGIN;
        evalFingerSampleWorld(
          pose,
          def,
          fpVal.curl[0],
          fpVal.curl[1],
          fpVal.curl[2],
          fpVal.spread,
          segIdx,
          segT,
          mirrorY,
          _qWrist,
          _vTmp,
        );
        const pen = boxPenetration(_vTmp.x, _vTmp.y, _vTmp.z, padR, _colNormal);
        if (pen > 0.004) {
          anyAdjust = true;
          // Favor lateral X if normal points outward on the hand's side, otherwise follow face normal
          if (_colNormal[0] * sideSign >= 0) {
            pose.wristPos[0] += _colNormal[0] * pen;
            pose.wristPos[1] += _colNormal[1] * pen;
            pose.wristPos[2] += _colNormal[2] * pen;
          } else {
            pose.wristPos[0] += sideSign * pen * 0.5;
            pose.wristPos[1] += _colNormal[1] * pen;
            pose.wristPos[2] += _colNormal[2] * pen;
          }
        }
      }
    }
    if (!anyAdjust) break;
  }
}

export function enforceArmRigCubeClearance(pair: ArmRigPairPose): ArmRigPairPose {
  resolveSingleHandCubeClearance(pair.right, 'right');
  resolveSingleHandCubeClearance(pair.left, 'left');
  return pair;
}

export function solveArmRigPairPose(
  sample: TimelineFrameSample | null,
  dominantHand: HandDominance,
  previewGripId?: GripId | null,
): ArmRigPairPose {
  let pair: ArmRigPairPose;
  if (previewGripId) {
    const g = ARM_RIG_GRIP_POSES[previewGripId] ?? ARM_RIG_GRIP_POSES.home;
    pair = {right: cloneSinglePose(g.right), left: cloneSinglePose(g.left)};
  } else if (!sample || !sample.step) {
    pair = {
      right: cloneSinglePose(ARM_RIG_GRIP_POSES.home.right),
      left: cloneSinglePose(ARM_RIG_GRIP_POSES.home.left),
    };
  } else {
    const fromPose = ARM_RIG_GRIP_POSES[sample.gripBefore] ?? ARM_RIG_GRIP_POSES.home;
    const toPose = ARM_RIG_GRIP_POSES[sample.gripAfter] ?? ARM_RIG_GRIP_POSES.home;
    pair = {
      right: lerpSinglePose(fromPose.right, toPose.right, sample.gripBlend),
      left: lerpSinglePose(fromPose.left, toPose.left, sample.gripBlend),
    };
    if (sample.phase === 'regrip') {
      const lift = sample.regripLift * 0.44;
      pair.right.wristPos[0] += lift;
      pair.left.wristPos[0] -= lift;
      pair.right.wristPos[1] -= lift * 0.16;
      pair.left.wristPos[1] -= lift * 0.16;
      const relax = sample.regripLift * 0.20;
      for (const h of [pair.right, pair.left]) {
        for (let fi = 1; fi < 5; fi++) {
          h.fingers[fi].curl[0] = Math.max(0.04, h.fingers[fi].curl[0] - relax);
        }
      }
    } else if (sample.step.move) {
      applyArmRigMoveChoreography(pair, sample.step.move, sample.activeHand, sample);
    }
  }

  enforceArmRigCubeClearance(pair);
  if (dominantHand === 'left') {
    return {
      right: mirrorPoseToLeft(pair.left),
      left: mirrorPoseToLeft(pair.right),
    };
  }
  return pair;
}

/* ───────────────────────── Three.js Arm-rig pair builder ───────────────────────── */

export interface ArmRigSingleHandle {
  root: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  bones: THREE.Bone[];
  applyPose: (pose: ArmRigSinglePose) => void;
  setHighlight: (
    primary: FingerId | null | undefined,
    secondary: FingerId | undefined,
    strength: number,
    accentHex: string,
  ) => void;
  setOpacity: (opacity: number) => void;
  setViewMode: (mode: ArmRigViewMode) => void;
  dispose: () => void;
}

export interface ArmRigPairHandle {
  right: ArmRigSingleHandle;
  left: ArmRigSingleHandle;
  setOpacity: (opacity: number) => void;
  setViewMode: (mode: ArmRigViewMode) => void;
  getViewMode: () => ArmRigViewMode;
  applyTimelineSample: (
    sample: TimelineFrameSample | null,
    dominantHand: HandDominance,
    previewGripId: GripId | null,
    accentHex: string,
  ) => void;
  dispose: () => void;
}

export function createArmRigPair3D(options?: {
  castShadow?: boolean;
  simplifiedMaterials?: boolean;
  initialViewMode?: ArmRigViewMode;
}): ArmRigPairHandle {
  const castShadow = Boolean(options?.castShadow);
  const simplified = Boolean(options?.simplifiedMaterials);
  let currentView: ArmRigViewMode = options?.initialViewMode ?? 'skin';
  let currentOpacity = 1;

  const {boneGeo, boneEdgesGeo, jointGeo, nailGeo, glowGeo} = getSharedOverlayGeometries();

  // Shared Blender-style bone overlay materials (verbatim colors from Soloveterann/Arm-rig)
  const boneMeshMat = new THREE.MeshStandardMaterial({
    color: 0xf3f6fb,
    roughness: 0.55,
    flatShading: true,
  });
  const boneEdgeMat = new THREE.LineBasicMaterial({color: 0x11141b});
  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x7fd4ff,
    roughness: 0.4,
    emissive: 0x1a4a66,
  });
  const linkMat = new THREE.LineBasicMaterial({
    color: 0x7fd4ff,
    transparent: true,
    opacity: 0.55,
  });

  const buildHand = (side: 'left' | 'right'): ArmRigSingleHandle => {
    const mirror = side === 'right';
    const curlSign = mirror ? 1 : -1;
    const rollSign = mirror ? -1 : 1;

    const skel = buildSkeleton(side);
    const geo = getSharedArmRigGeometry(side);

    // Verbatim materials from Soloveterann/Arm-rig
    const skinMat = simplified
      ? new THREE.MeshStandardMaterial({color: 0xd79f7e, roughness: 0.58, metalness: 0.0})
      : new THREE.MeshPhysicalMaterial({
          color: 0xd79f7e,
          roughness: 0.52,
          sheen: 0.5,
          sheenColor: new THREE.Color(0xff8f70),
          sheenRoughness: 0.45,
          clearcoat: 0.06,
          clearcoatRoughness: 0.6,
        });
    const xrayMat = simplified
      ? new THREE.MeshStandardMaterial({
          color: 0xd79f7e,
          roughness: 0.5,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xd79f7e,
          roughness: 0.5,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        });
    const weightMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
    });
    const nailMat = simplified
      ? new THREE.MeshStandardMaterial({color: 0xe6bba6, roughness: 0.32})
      : new THREE.MeshPhysicalMaterial({color: 0xe6bba6, roughness: 0.28, clearcoat: 0.45});

    const glowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    const mesh = new THREE.SkinnedMesh(geo, skinMat);
    mesh.name = `arm-rig-${side}-skin`;
    mesh.add(skel.root);
    mesh.bind(new THREE.Skeleton(skel.bones));
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    // Position Arm-rig wrist (`WX = 0.56`) cleanly at wristMount origin and rotate +90° Z
    const armScaleGroup = new THREE.Group();
    armScaleGroup.scale.setScalar(ARM_RIG_TO_CUBE_SCALE);
    armScaleGroup.rotation.z = PI / 2;
    mesh.position.set(-ARM_RIG_WX, 0, 0);
    armScaleGroup.add(mesh);

    const root = new THREE.Group();
    root.name = `arm-rig-${side}-hand`;
    root.add(armScaleGroup);

    // Verbatim curved dorsal fingernails riding on the distal bones
    const nails: THREE.Mesh[] = [];
    const glowBeads: THREE.Mesh[] = [];
    const nailMats: THREE.Material[] = [nailMat];
    const fingerNailMats: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> = [];
    for (const F of skel.fingers) {
      const def = F.def;
      const r = key(def.rk, def.len[0] + def.len[1] + def.len[2] * 0.6);
      const fm = nailMat.clone();
      fingerNailMats.push(fm);
      nailMats.push(fm);
      const n = new THREE.Mesh(nailGeo, fm);
      n.scale.set(def.len[2] * 0.25, 0.0009, r * 0.56);
      n.position.set(def.len[2] * 0.62, mirror ? -r * 0.78 : r * 0.78, 0);
      F.bones[2].add(n);
      nails.push(n);

      // Subtle fingertip highlight halo (visible only in Skin view during active turns)
      const gMat = glowMat.clone();
      const bead = new THREE.Mesh(glowGeo, gMat);
      bead.scale.set(def.tipR * 1.18, def.tipR * 1.08, def.tipR * 1.14);
      bead.position.set(def.len[2] * 0.74, mirror ? def.tipR * 0.12 : -def.tipR * 0.12, 0);
      bead.visible = false;
      bead.renderOrder = 4;
      F.bones[2].add(bead);
      glowBeads.push(bead);
    }

    // Verbatim Blender-style bone overlay (forearm + twist + hand + fingers, NO upper arm/helpers)
    const boneViz: THREE.Object3D[] = [];
    for (const b of skel.bones) {
      const idx = b.userData.index as number;
      if (idx <= B.half || b.userData.helper) continue;
      const len = b.userData.len as number;
      const g = new THREE.Group();
      if (len > 0) {
        const w = Math.min(len * 0.11, 0.012) / 0.09;
        const m = new THREE.Mesh(boneGeo, boneMeshMat);
        m.scale.set(len, w, w);
        g.add(m);
        const e = new THREE.LineSegments(boneEdgesGeo, boneEdgeMat);
        e.scale.copy(m.scale);
        g.add(e);
      }
      const j = new THREE.Mesh(jointGeo, jointMat);
      j.scale.setScalar(len > 0 ? Math.min(Math.max(len * 0.09, 0.0028), 0.012) : 0.006);
      g.add(j);
      g.visible = false;
      b.add(g);
      boneViz.push(g);
    }
    const lp: number[] = [];
    for (const F of skel.fingers) {
      lp.push(0, 0, 0, F.def.base[0], mirror ? -F.def.base[1] : F.def.base[1], F.def.base[2]);
    }
    const linkGeo = new THREE.BufferGeometry();
    linkGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    const links = new THREE.LineSegments(linkGeo, linkMat);
    links.visible = false;
    skel.hand.add(links);
    boneViz.push(links);

    const localQ1 = new Quat();
    const localQ2 = new Quat();
    const twistQ = new Quat();
    const baseNailColor = new THREE.Color(0xe6bba6);
    const accentColor = new THREE.Color('#38bdf8');
    const tmpColor = new THREE.Color();

    const syncVisualState = () => {
      const v = currentView;
      const isTrans = currentOpacity < 0.999;

      mesh.material = v === 'xray' ? xrayMat : v === 'weights' ? weightMat : skinMat;
      mesh.castShadow = castShadow && v !== 'xray';
      // Keep depthWrite: true on translucent Skin so fingers render cleanly with zero internal bubble artifacts
      skinMat.transparent = isTrans;
      skinMat.opacity = currentOpacity;
      skinMat.depthWrite = true;
      weightMat.transparent = isTrans;
      weightMat.opacity = currentOpacity;
      weightMat.depthWrite = true;
      xrayMat.opacity = 0.26 * Math.max(0.42, currentOpacity);
      xrayMat.depthWrite = false;
      mesh.renderOrder = v === 'xray' ? 3 : isTrans ? 2 : 0;
      skinMat.needsUpdate = true;
      weightMat.needsUpdate = true;

      for (const g of boneViz) g.visible = v === 'xray';
      for (const nl of nails) nl.visible = v === 'skin';
      for (const fm of fingerNailMats) {
        fm.transparent = isTrans;
        fm.opacity = currentOpacity;
      }
      if (v !== 'skin') {
        for (const bead of glowBeads) bead.visible = false;
      }
    };

    const applyPose = (pose: ArmRigSinglePose) => {
      root.position.set(pose.wristPos[0], pose.wristPos[1], pose.wristPos[2]);
      root.rotation.set(pose.wristRot[0], pose.wristRot[1], pose.wristRot[2], 'XYZ');

      // Distribute forearm pronation/supination across the 3 twist bones verbatim
      twistQ.setFromAxisAngle(AX, (pose.forearmTwist * rollSign) / 3);
      skel.tw1.quaternion.copy(twistQ);
      skel.tw2.quaternion.copy(twistQ);
      skel.tw3.quaternion.copy(twistQ);

      if (mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences[0] = 0;
        mesh.morphTargetInfluences[1] = clamp01(pose.forearmTension);
      }

      // Apply all 5 independent finger chains + verbatim half-angle volume helpers (0.5x)
      for (let f = 0; f < 5; f++) {
        const F = skel.fingers[f];
        const def = F.def;
        const fpVal = pose.fingers[f];
        const [c0, c1, c2] = fpVal.curl;
        localQ1.setFromAxisAngle(AY, fpVal.spread * def.spreadSign + def.fanFix);
        if (def.thumb) localQ1.multiply(localQ2.setFromAxisAngle(AX, pose.thumbRoll * rollSign));

        F.bones[0].quaternion
          .copy(F.bones[0].userData.rest as THREE.Quaternion)
          .multiply(localQ1)
          .multiply(localQ2.setFromAxisAngle(AZ, curlSign * c0));
        F.bones[1].quaternion.setFromAxisAngle(AZ, curlSign * c1);
        F.bones[2].quaternion.setFromAxisAngle(AZ, curlSign * c2);

        F.helpers[0].quaternion
          .copy(F.helpers[0].userData.rest as THREE.Quaternion)
          .multiply(localQ1)
          .multiply(localQ2.setFromAxisAngle(AZ, curlSign * c0 * 0.5));
        F.helpers[1].quaternion.setFromAxisAngle(AZ, curlSign * c1 * 0.5);
        F.helpers[2].quaternion.setFromAxisAngle(AZ, curlSign * c2 * 0.5);
      }
    };

    const setHighlight = (
      primary: FingerId | null | undefined,
      secondary: FingerId | undefined,
      strength: number,
      accentHex: string,
    ) => {
      accentColor.set(accentHex);
      const pIdx = primary ? (FINGER_TO_IDX[primary] ?? -1) : -1;
      const sIdx = secondary ? (FINGER_TO_IDX[secondary] ?? -1) : -1;
      const show = currentView === 'skin' && strength > 0.02;

      for (let f = 0; f < 5; f++) {
        const isPrimary = f === pIdx;
        const isSecondary = f === sIdx;
        const amt = isPrimary ? strength : isSecondary ? strength * 0.55 : 0;
        const bead = glowBeads[f];
        const bMat = bead.material as THREE.MeshBasicMaterial;
        if (show && amt > 0.02) {
          bead.visible = true;
          bMat.color.copy(accentColor);
          bMat.opacity = 0.20 * amt * Math.max(0.4, currentOpacity);
        } else {
          bead.visible = false;
        }
        const fm = fingerNailMats[f];
        tmpColor.copy(baseNailColor).lerp(accentColor, show ? amt * 0.45 : 0);
        fm.color.copy(tmpColor);
        if ('emissive' in fm) {
          fm.emissive.copy(accentColor);
          fm.emissiveIntensity = show ? amt * 0.16 : 0;
        }
      }
    };

    syncVisualState();

    const dispose = () => {
      skinMat.dispose();
      xrayMat.dispose();
      weightMat.dispose();
      glowMat.dispose();
      for (const fm of fingerNailMats) fm.dispose();
      nailMat.dispose();
      for (const bead of glowBeads) (bead.material as THREE.Material).dispose();
      linkGeo.dispose();
    };

    return {
      root,
      skinnedMesh: mesh,
      bones: skel.bones,
      applyPose,
      setHighlight,
      setOpacity: (opacity: number) => {
        currentOpacity = clamp(opacity, 0.18, 1);
        syncVisualState();
      },
      setViewMode: (mode: ArmRigViewMode) => {
        currentView = mode;
        syncVisualState();
      },
      dispose,
    };
  };

  const right = buildHand('right');
  const left = buildHand('left');

  const setViewMode = (mode: ArmRigViewMode) => {
    currentView = mode;
    right.setViewMode(mode);
    left.setViewMode(mode);
  };

  const setOpacity = (opacity: number) => {
    currentOpacity = clamp(opacity, 0.18, 1);
    right.setOpacity(currentOpacity);
    left.setOpacity(currentOpacity);
  };

  const applyTimelineSample = (
    sample: TimelineFrameSample | null,
    dominantHand: HandDominance,
    previewGripId: GripId | null,
    accentHex: string,
  ) => {
    const pair = solveArmRigPairPose(sample, dominantHand, previewGripId);
    right.applyPose(pair.right);
    left.applyPose(pair.left);

    if (previewGripId || !sample || sample.phase === 'idle') {
      right.setHighlight(null, undefined, 0, accentHex);
      left.setHighlight(null, undefined, 0, accentHex);
    } else {
      const effectiveHand =
        dominantHand === 'left' && sample.activeHand ? swapHandSide(sample.activeHand) : sample.activeHand;
      const highlightR = effectiveHand === 'right' || effectiveHand === 'both';
      const highlightL = effectiveHand === 'left' || effectiveHand === 'both';
      right.setHighlight(
        highlightR ? sample.activeFinger : null,
        highlightR ? sample.secondaryFinger : undefined,
        highlightR ? sample.highlightStrength : 0,
        accentHex,
      );
      left.setHighlight(
        highlightL ? sample.activeFinger : null,
        highlightL ? sample.secondaryFinger : undefined,
        highlightL ? sample.highlightStrength : 0,
        accentHex,
      );
    }
  };

  return {
    right,
    left,
    setOpacity,
    setViewMode,
    getViewMode: () => currentView,
    applyTimelineSample,
    dispose: () => {
      right.dispose();
      left.dispose();
      boneMeshMat.dispose();
      boneEdgeMat.dispose();
      jointMat.dispose();
      linkMat.dispose();
    },
  };
}

// Keep unused matrix scratch referenced if extended later
void _m4;
