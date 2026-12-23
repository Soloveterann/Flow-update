import * as THREE from 'three';
import {parseMove, type OrbitAngles} from './cube';
import type {
  CubeProjectionSnapshot,
  FingerTrickDefinition,
  GripDefinition,
  MotionVector,
  StudioCameraView,
} from '../types/fingerTricks';

export const OVERLAY_VIEWBOX_WIDTH = 400;
export const OVERLAY_VIEWBOX_HEIGHT = 300;
export const CUBE_CAMERA_FOV_DEG = 34;
export const CUBE_CAMERA_NEAR = 0.1;
export const CUBE_CAMERA_FAR = 50;
export const CUBE_CAMERA_LOOK_AT: [number, number, number] = [0, -0.04, 0];
export const CUBE_FACE_OFFSET = 1.5;
export const DEFAULT_PROJECTION_CACHE_SIZE = 256;

const EPS = 1e-6;

function isFiniteVec3(v: unknown): v is [number, number, number] {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2])
  );
}

function isFiniteVec2(v: unknown): v is [number, number] {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1])
  );
}

function roundTo(val: number, digits = 2): number {
  const factor = 10 ** digits;
  const r = Math.round(val * factor) / factor;
  return Object.is(r, -0) ? 0 : r;
}

export function isValidMotionVector(mv: unknown): mv is MotionVector {
  if (!mv || typeof mv !== 'object') return false;
  const m = mv as Partial<MotionVector>;
  return (
    isFiniteVec2(m.start) &&
    isFiniteVec2(m.control) &&
    isFiniteVec2(m.end) &&
    isFiniteVec2(m.contact)
  );
}

/**
 * Single source of truth for the cube renderer's camera pose math.
 * Shared by cubeStageRuntime.ts and the 3D motion projection engine.
 */
export function buildCameraPoseForOrbit(
  orbit: OrbitAngles,
  width: number,
  height: number,
  cubeScale = 1,
  distanceScale = 1,
): CubeProjectionSnapshot {
  const safeW = Number.isFinite(width) && width > 0 ? width : OVERLAY_VIEWBOX_WIDTH;
  const safeH = Number.isFinite(height) && height > 0 ? height : OVERLAY_VIEWBOX_HEIGHT;
  const safeDistScale = Number.isFinite(distanceScale) && distanceScale > 0 ? distanceScale : 1;
  const aspect = safeW / safeH;
  const aspectClamped = Math.max(0.45, Math.min(2.5, aspect || 1));
  const dist =
    (Math.max(6.4, 6.6 / aspectClamped) * safeDistScale) /
    (2 * Math.tan(THREE.MathUtils.degToRad(CUBE_CAMERA_FOV_DEG * 0.5)));
  const sinPhi = Math.sin(orbit.phi);
  return {
    cameraPos: [
      dist * sinPhi * Math.sin(orbit.theta),
      dist * Math.cos(orbit.phi),
      dist * sinPhi * Math.cos(orbit.theta),
    ],
    lookAt: [...CUBE_CAMERA_LOOK_AT] as [number, number, number],
    fovDeg: CUBE_CAMERA_FOV_DEG,
    near: CUBE_CAMERA_NEAR,
    far: CUBE_CAMERA_FAR,
    width: safeW,
    height: safeH,
    cubeScale: Number.isFinite(cubeScale) && cubeScale > 0 ? cubeScale : 1,
    orbit: {theta: orbit.theta, phi: orbit.phi},
  };
}

export function isValidProjectionSnapshot(
  projection: CubeProjectionSnapshot | null | undefined,
): projection is CubeProjectionSnapshot {
  if (!projection) return false;
  return (
    isFiniteVec3(projection.cameraPos) &&
    isFiniteVec3(projection.lookAt) &&
    Number.isFinite(projection.fovDeg) &&
    projection.fovDeg > 0 &&
    projection.fovDeg < 179 &&
    Number.isFinite(projection.near) &&
    projection.near > 0 &&
    Number.isFinite(projection.far) &&
    projection.far > projection.near &&
    Number.isFinite(projection.width) &&
    projection.width > 0 &&
    Number.isFinite(projection.height) &&
    projection.height > 0 &&
    (projection.cubeScale === undefined || (Number.isFinite(projection.cubeScale) && projection.cubeScale > 0))
  );
}

/**
 * Builds a deterministic THREE.PerspectiveCamera matching cubeStageRuntime.ts exactly.
 */
export function createCubeCamera(projection: CubeProjectionSnapshot): THREE.PerspectiveCamera | null {
  if (!isValidProjectionSnapshot(projection)) return null;
  const aspect = projection.width / projection.height;
  const camera = new THREE.PerspectiveCamera(
    projection.fovDeg,
    aspect,
    projection.near,
    projection.far,
  );
  camera.position.set(projection.cameraPos[0], projection.cameraPos[1], projection.cameraPos[2]);
  camera.lookAt(projection.lookAt[0], projection.lookAt[1], projection.lookAt[2]);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

/**
 * Canonical 3D contact point lookup when a technique does not declare an explicit contactPoint3D.
 * Coordinates live in cube-local space where cubie centers are in {-1, 0, 1} and outer faces are at +/-1.5.
 */
function inferDefaultContactPoint3D(
  technique: FingerTrickDefinition,
  moveToken: string,
): [number, number, number] {
  const normMove = moveToken.replace(/[′’`]/g, "'").replace(/^Rw/, 'r').replace(/^Lw/, 'l').replace(/^Fw/, 'f').replace("2'", '2');
  const isRight = technique.hand === 'right';
  const isLeft = technique.hand === 'left';

  switch (normMove) {
    case 'U':
      return isLeft ? [-1.25, 1.5, 1.25] : [1.25, 1.5, -1.25];
    case "U'":
      return isRight ? [1.25, 1.5, 1.25] : [-1.25, 1.5, -1.25];
    case 'U2':
      return isLeft ? [-1.25, 1.5, -1.25] : [1.25, 1.5, -1.25];

    case 'R':
      return [1.5, -0.5, 1.25];
    case "R'":
      return [1.5, 0.85, 1.25];
    case 'R2':
      return [1.5, -1.1, 1.25];
    case 'r':
    case 'u':
      return normMove === 'r' ? [0.5, -0.5, 1.5] : [1.25, 0.5, -1.25];
    case "r'":
      return [0.5, 0.85, 1.5];

    case 'L':
      return [-1.5, 0.85, 1.25];
    case "L'":
      return [-1.5, -0.5, 1.25];
    case 'L2':
      return [-1.5, -1.1, 1.25];
    case 'l':
      return [-0.5, 0.85, 1.5];
    case "l'":
      return [-0.5, -0.5, 1.5];

    case 'F':
      return isLeft ? [-1.15, -0.85, 1.5] : [1.15, 1.15, 1.5];
    case "F'":
      return isLeft ? [-1.15, 1.15, 1.5] : [1.15, -0.85, 1.5];
    case 'F2':
      return isLeft ? [-1.15, 1.15, 1.5] : [1.15, 1.15, 1.5];
    case 'f':
      return isLeft ? [-1.15, -0.85, 0.5] : [1.15, 1.15, 0.5];
    case "f'":
      return isLeft ? [-1.15, 1.15, 0.5] : [1.15, -0.85, 0.5];

    case 'D':
      return isRight ? [1.25, -1.5, 1.25] : [-1.25, -1.5, -1.25];
    case "D'":
      return isLeft ? [-1.25, -1.5, 1.25] : [1.25, -1.5, -1.25];
    case 'D2':
      return isLeft ? [-1.25, -1.5, -1.25] : [1.25, -1.5, -1.25];

    case 'B':
      return isLeft ? [-1.15, -1.15, -1.5] : [1.15, 1.15, -1.5];
    case "B'":
      return isRight ? [1.15, -1.15, -1.5] : [-1.15, 1.15, -1.5];
    case 'B2':
      return isLeft ? [-1.15, 1.15, -1.5] : [1.15, 1.15, -1.5];

    case 'M':
      return [0, 1.15, -1.5];
    case "M'":
    case 'M2':
      return [0, -1.25, -1.5];

    case 'E':
      return [-1.25, 0, -1.5];
    case "E'":
    case 'E2':
      return [1.25, 0, -1.5];

    case 'S':
      return [1.25, 1.5, 0];
    case "S'":
      return [-1.25, 1.5, 0];
    case 'S2':
      return isLeft ? [-1.25, 1.5, 0] : [1.25, 1.5, 0];

    case 'x':
    case 'x2':
      return [0, -0.85, 1.5];
    case "x'":
      return [0, 0.85, 1.5];

    case 'y':
    case 'y2':
      return [1.25, 0, -1.25];
    case "y'":
      return [-1.25, 0, -1.25];

    case 'z':
    case 'z2':
      return [-1.25, 1.25, 1.5];
    case "z'":
      return [1.25, 1.25, 1.5];

    default: {
      const parsed = parseMove(normMove);
      if (!parsed) return [0, 0, CUBE_FACE_OFFSET];
      const layerCoord = parsed.layers[parsed.layers.length - 1] ?? 0;
      const offset = layerCoord === 0 ? 0 : layerCoord * CUBE_FACE_OFFSET;
      if (parsed.axis === 'y') return [isLeft ? -1.25 : 1.25, offset, -1.25];
      if (parsed.axis === 'x') return [offset, 0.5, 1.25];
      return [isLeft ? -1.15 : 1.15, 1.15, offset];
    }
  }
}

/**
 * Resolves the 3D contact point on the moving layer for a technique + grip combination.
 * Priority:
 *  1. Grip's technique-specific override
 *  2. Technique's grip-specific override
 *  3. Technique's explicit contactPoint3D
 *  4. Grip's move-token override
 *  5. Canonical move/category/hand fallback
 */
export function resolveContactPoint3D(
  technique: FingerTrickDefinition,
  grip?: GripDefinition | null,
  moveOverride?: string,
): [number, number, number] {
  const moveToken = moveOverride || technique.move;
  const normMove = moveToken.replace(/[′’`]/g, "'");

  const gripTechOverride = grip?.contactPointOverrides?.[technique.id];
  if (isFiniteVec3(gripTechOverride)) return [gripTechOverride[0], gripTechOverride[1], gripTechOverride[2]];

  if (grip && technique.gripContactPoints?.[grip.id]) {
    const gcp = technique.gripContactPoints[grip.id];
    if (isFiniteVec3(gcp)) return [gcp[0], gcp[1], gcp[2]];
  }

  if (isFiniteVec3(technique.contactPoint3D)) {
    return [technique.contactPoint3D[0], technique.contactPoint3D[1], technique.contactPoint3D[2]];
  }

  const gripMoveOverride =
    grip?.contactPointOverrides?.[moveToken] ?? grip?.contactPointOverrides?.[normMove];
  if (isFiniteVec3(gripMoveOverride)) return [gripMoveOverride[0], gripMoveOverride[1], gripMoveOverride[2]];

  return inferDefaultContactPoint3D(technique, moveToken);
}

export interface SampleTurnArcOptions {
  /** Number of sampled points along the arc (inclusive of start and end) */
  samples?: number;
  /** When true, reverses rotation direction (matching backward step playback) */
  reverse?: boolean;
  /** Uniform cube scale factor applied to the sampled world coordinates */
  cubeScale?: number;
}

/**
 * Samples the exact 3D circular arc traced by a contact point during a cube turn,
 * using the same axis and signed angle as parseMove() and the Three.js turnPivot.
 */
export function sampleTurnArc3D(
  contactPoint: [number, number, number],
  moveToken: string,
  options: SampleTurnArcOptions = {},
): Array<[number, number, number]> {
  if (!isFiniteVec3(contactPoint)) return [];
  const normalizedToken = String(moveToken || '').replace(/[′’`]/g, "'");
  const parsed = parseMove(normalizedToken);
  if (!parsed) return [];

  const totalDeg = options.reverse ? -parsed.degrees : parsed.degrees;
  const totalRad = THREE.MathUtils.degToRad(totalDeg);
  const isHalfTurn = Math.abs(totalDeg) >= 179;
  const defaultSamples = isHalfTurn ? 24 : 16;
  const sampleCount = Math.max(
    2,
    Math.min(64, Math.floor(options.samples ?? defaultSamples)),
  );
  const scale =
    Number.isFinite(options.cubeScale) && (options.cubeScale ?? 0) > 0
      ? (options.cubeScale as number)
      : 1;

  const axisVec =
    parsed.axis === 'x'
      ? new THREE.Vector3(1, 0, 0)
      : parsed.axis === 'y'
        ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(0, 0, 1);

  const base = new THREE.Vector3(contactPoint[0], contactPoint[1], contactPoint[2]);
  const points: Array<[number, number, number]> = [];
  const tmp = new THREE.Vector3();

  for (let i = 0; i < sampleCount; i++) {
    const t = i / (sampleCount - 1);
    tmp.copy(base).applyAxisAngle(axisVec, totalRad * t).multiplyScalar(scale);
    if (!Number.isFinite(tmp.x) || !Number.isFinite(tmp.y) || !Number.isFinite(tmp.z)) {
      return [];
    }
    points.push([tmp.x, tmp.y, tmp.z]);
  }
  return points;
}

/**
 * Projects a single world-space 3D point into the overlay's 400x300 SVG viewBox,
 * matching preserveAspectRatio="xMidYMid meet" for any stage width/height.
 */
export function projectPointToViewBox(
  point3D: [number, number, number],
  projection: CubeProjectionSnapshot,
  cameraOverride?: THREE.PerspectiveCamera,
): [number, number] | null {
  if (!isFiniteVec3(point3D) || !isValidProjectionSnapshot(projection)) return null;
  const camera = cameraOverride ?? createCubeCamera(projection);
  if (!camera) return null;

  // Reject points behind or too close to the camera plane to prevent inverted projections
  const camSpace = new THREE.Vector3(point3D[0], point3D[1], point3D[2]).applyMatrix4(
    camera.matrixWorldInverse,
  );
  if (!Number.isFinite(camSpace.z) || camSpace.z >= -projection.near * 0.5) {
    return null;
  }

  const ndc = new THREE.Vector3(point3D[0], point3D[1], point3D[2]).project(camera);
  if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y) || !Number.isFinite(ndc.z)) {
    return null;
  }

  const px = (ndc.x + 1) * 0.5 * projection.width;
  const py = (1 - ndc.y) * 0.5 * projection.height;
  const scale = Math.min(
    projection.width / OVERLAY_VIEWBOX_WIDTH,
    projection.height / OVERLAY_VIEWBOX_HEIGHT,
  );
  if (!Number.isFinite(scale) || scale <= EPS) return null;

  const offsetX = (projection.width - OVERLAY_VIEWBOX_WIDTH * scale) * 0.5;
  const offsetY = (projection.height - OVERLAY_VIEWBOX_HEIGHT * scale) * 0.5;
  const vx = (px - offsetX) / scale;
  const vy = (py - offsetY) / scale;
  if (!Number.isFinite(vx) || !Number.isFinite(vy)) return null;

  return [vx, vy];
}

export interface QuadraticBezierFitResult {
  start: [number, number];
  control: [number, number];
  end: [number, number];
  maxError: number;
}

/**
 * Fits an endpoint-preserving quadratic Bézier curve to ordered 2D samples via closed-form
 * least squares on the control point P1:
 *   min_P1 sum || S_i - ((1-t_i)^2 P0 + 2(1-t_i)t_i P1 + t_i^2 P2) ||^2
 */
export function fitQuadraticBezier(
  samples: Array<[number, number]>,
): QuadraticBezierFitResult | null {
  const valid = samples.filter(isFiniteVec2);
  if (valid.length < 2) return null;

  const p0: [number, number] = [valid[0][0], valid[0][1]];
  const p2: [number, number] = [valid[valid.length - 1][0], valid[valid.length - 1][1]];

  const mid: [number, number] = [(p0[0] + p2[0]) * 0.5, (p0[1] + p2[1]) * 0.5];
  if (valid.length === 2) {
    return {start: p0, control: mid, end: p2, maxError: 0};
  }

  let denom = 0;
  let numX = 0;
  let numY = 0;
  const lastIdx = valid.length - 1;

  for (let i = 1; i < lastIdx; i++) {
    const t = i / lastIdx;
    const mt = 1 - t;
    const b0 = mt * mt;
    const b1 = 2 * mt * t;
    const b2 = t * t;
    const rx = valid[i][0] - b0 * p0[0] - b2 * p2[0];
    const ry = valid[i][1] - b0 * p0[1] - b2 * p2[1];
    numX += b1 * rx;
    numY += b1 * ry;
    denom += b1 * b1;
  }

  let p1: [number, number];
  if (denom < EPS) {
    p1 = mid;
  } else {
    const cx = numX / denom;
    const cy = numY / denom;
    p1 = Number.isFinite(cx) && Number.isFinite(cy) ? [cx, cy] : mid;
  }

  // Clamp extreme overshoot when a projected arc is nearly edge-on / degenerate
  const chordLen = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]);
  const maxHandle = Math.max(24, chordLen * 2.5, 220);
  const handleDist = Math.hypot(p1[0] - mid[0], p1[1] - mid[1]);
  if (!Number.isFinite(handleDist) || handleDist > maxHandle) {
    const k = handleDist > EPS && Number.isFinite(handleDist) ? maxHandle / handleDist : 0;
    p1 = [mid[0] + (p1[0] - mid[0]) * k, mid[1] + (p1[1] - mid[1]) * k];
  }

  let maxError = 0;
  for (let i = 0; i <= lastIdx; i++) {
    const t = i / lastIdx;
    const mt = 1 - t;
    const bx = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
    const by = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
    const err = Math.hypot(valid[i][0] - bx, valid[i][1] - by);
    if (Number.isFinite(err) && err > maxError) maxError = err;
  }

  return {start: p0, control: p1, end: p2, maxError};
}

/**
 * Checks whether a 3D contact point lies on the hemisphere facing the camera.
 * Diagnostic helper (note: back-face flicks like UBR remain valid projected arcs even when
 * starting behind the cube center).
 */
export function isContactPointFacingCamera(
  point3D: [number, number, number],
  cameraPos: [number, number, number],
): boolean {
  if (!isFiniteVec3(point3D) || !isFiniteVec3(cameraPos)) return false;
  return point3D[0] * cameraPos[0] + point3D[1] * cameraPos[1] + point3D[2] * cameraPos[2] > 0;
}

export interface MotionProjectionCache {
  get: (key: string) => MotionVector | undefined;
  set: (key: string, value: MotionVector) => void;
  clear: () => void;
  size: () => number;
  readonly maxEntries: number;
}

/**
 * Deterministic bounded LRU cache for projected MotionVector curves.
 */
export function createMotionProjectionCache(
  maxEntries = DEFAULT_PROJECTION_CACHE_SIZE,
): MotionProjectionCache {
  const cap = Math.max(1, Math.floor(maxEntries));
  const map = new Map<string, MotionVector>();

  return {
    get(key: string): MotionVector | undefined {
      const hit = map.get(key);
      if (!hit) return undefined;
      // Refresh insertion order for LRU eviction
      map.delete(key);
      map.set(key, hit);
      return hit;
    },
    set(key: string, value: MotionVector): void {
      if (map.has(key)) map.delete(key);
      else if (map.size >= cap) {
        const oldestKey = map.keys().next().value;
        if (oldestKey !== undefined) map.delete(oldestKey);
      }
      map.set(key, value);
    },
    clear(): void {
      map.clear();
    },
    size(): number {
      return map.size;
    },
    maxEntries: cap,
  };
}

const defaultProjectionCache = createMotionProjectionCache(DEFAULT_PROJECTION_CACHE_SIZE);

export function clearMotionProjectionCache(): void {
  defaultProjectionCache.clear();
}

export function getMotionProjectionCacheSize(): number {
  return defaultProjectionCache.size();
}

export function buildProjectionSnapshotKey(projection: CubeProjectionSnapshot): string {
  const scale = projection.cubeScale ?? 1;
  return [
    roundTo(projection.cameraPos[0], 3),
    roundTo(projection.cameraPos[1], 3),
    roundTo(projection.cameraPos[2], 3),
    roundTo(projection.lookAt[0], 3),
    roundTo(projection.lookAt[1], 3),
    roundTo(projection.lookAt[2], 3),
    roundTo(projection.fovDeg, 2),
    roundTo(projection.near, 3),
    roundTo(projection.far, 2),
    roundTo(projection.width, 1),
    roundTo(projection.height, 1),
    roundTo(scale, 3),
  ].join(',');
}

export function buildProjectionCacheKey(params: {
  techniqueId: string;
  gripId: string;
  cameraView: StudioCameraView | 'free';
  projection: CubeProjectionSnapshot;
  moveToken: string;
  reverse: boolean;
  contactPoint: [number, number, number];
}): string {
  return [
    params.techniqueId,
    params.gripId,
    params.cameraView,
    params.moveToken,
    params.reverse ? 'rev' : 'fwd',
    roundTo(params.contactPoint[0], 3),
    roundTo(params.contactPoint[1], 3),
    roundTo(params.contactPoint[2], 3),
    buildProjectionSnapshotKey(params.projection),
  ].join('|');
}

export interface ProjectTechniqueMotionParams {
  grip: GripDefinition;
  technique: FingerTrickDefinition;
  cameraView: StudioCameraView | 'free';
  projection: CubeProjectionSnapshot | null | undefined;
  /** Actual move token being played (e.g. step.move) */
  moveToken?: string;
  /** True when projecting a backward step animation */
  reverse?: boolean;
  /** Optional custom cache (defaults to bounded module cache; pass null to bypass cache) */
  cache?: MotionProjectionCache | null;
  /** Optional override for number of 3D arc samples */
  samples?: number;
}

/**
 * Projects a technique's real 3D cubie-contact turn arc through the cube renderer's
 * camera & viewport into the overlay's 400x300 SVG viewBox as a quadratic Bézier MotionVector.
 * Returns null if projection data is missing/invalid so callers safely fall back to offline vectors.
 */
export function projectTechniqueMotionVector({
  grip,
  technique,
  cameraView,
  projection,
  moveToken,
  reverse = false,
  cache = defaultProjectionCache,
  samples,
}: ProjectTechniqueMotionParams): MotionVector | null {
  if (!grip || !technique || !isValidProjectionSnapshot(projection)) return null;

  const effectiveMove = (moveToken || technique.move || '').replace(/[′’`]/g, "'");
  if (!parseMove(effectiveMove)) return null;

  const contactPoint = resolveContactPoint3D(technique, grip, effectiveMove);
  const cacheKey = cache
    ? buildProjectionCacheKey({
        techniqueId: technique.id,
        gripId: grip.id,
        cameraView,
        projection,
        moveToken: effectiveMove,
        reverse,
        contactPoint,
      })
    : null;

  if (cache && cacheKey) {
    const cached = cache.get(cacheKey);
    if (cached) return cached;
  }

  const arc3D = sampleTurnArc3D(contactPoint, effectiveMove, {
    samples,
    reverse,
    cubeScale: projection.cubeScale,
  });
  if (arc3D.length < 2) return null;

  const camera = createCubeCamera(projection);
  if (!camera) return null;

  const projected2D: Array<[number, number]> = [];
  for (const pt of arc3D) {
    const projected = projectPointToViewBox(pt, projection, camera);
    if (projected) projected2D.push(projected);
  }
  if (projected2D.length < 2) return null;

  const fitted = fitQuadraticBezier(projected2D);
  if (!fitted) return null;

  const result: MotionVector = {
    start: [roundTo(fitted.start[0], 2), roundTo(fitted.start[1], 2)],
    control: [roundTo(fitted.control[0], 2), roundTo(fitted.control[1], 2)],
    end: [roundTo(fitted.end[0], 2), roundTo(fitted.end[1], 2)],
    contact: [roundTo(fitted.start[0], 2), roundTo(fitted.start[1], 2)],
  };

  if (!isValidMotionVector(result)) return null;
  if (cache && cacheKey) cache.set(cacheKey, result);
  return result;
}
