import {beforeEach, describe, expect, it} from 'vitest';
import {FINGER_TRICK_LIBRARY, GRIP_BY_ID, TECHNIQUE_BY_ID} from '../src/data/fingerTricks';
import {DEFAULT_ORBIT, parseMove} from '../src/domain/cube';
import {quadPoint, resolveExecutionSequence} from '../src/domain/fingerTricks';
import {
  OVERLAY_VIEWBOX_HEIGHT,
  OVERLAY_VIEWBOX_WIDTH,
  buildCameraPoseForOrbit,
  clearMotionProjectionCache,
  createMotionProjectionCache,
  fitQuadraticBezier,
  getMotionProjectionCacheSize,
  isContactPointFacingCamera,
  isValidMotionVector,
  projectPointToViewBox,
  projectTechniqueMotionVector,
  resolveContactPoint3D,
  sampleTurnArc3D,
} from '../src/domain/motionProjection';
import type {CubeProjectionSnapshot, GripDefinition, MotionVector} from '../src/types/fingerTricks';

const CAMERA_PRESET_ORBITS = {
  front: {theta: 0.42, phi: 1.08},
  side: {theta: Math.PI / 2 + 0.35, phi: 1.08},
  top: {theta: DEFAULT_ORBIT.theta, phi: 0.32},
};

function approxVec3(a: [number, number, number], b: [number, number, number], eps = 1e-4) {
  expect(Math.abs(a[0] - b[0])).toBeLessThanOrEqual(eps);
  expect(Math.abs(a[1] - b[1])).toBeLessThanOrEqual(eps);
  expect(Math.abs(a[2] - b[2])).toBeLessThanOrEqual(eps);
}

describe('Phase 2: 3D Motion Projection Engine', () => {
  beforeEach(() => {
    clearMotionProjectionCache();
  });

  describe('Contact-point selection', () => {
    it('assigns explicit finite 3D contact points to every technique in the library', () => {
      for (const tech of FINGER_TRICK_LIBRARY) {
        const pt = resolveContactPoint3D(tech, GRIP_BY_ID[tech.startGrip]);
        expect(pt).toHaveLength(3);
        expect(pt.every(Number.isFinite)).toBe(true);
        // Point must lie inside or on the cube bounding surface (+/-1.5)
        expect(Math.abs(pt[0])).toBeLessThanOrEqual(1.5001);
        expect(Math.abs(pt[1])).toBeLessThanOrEqual(1.5001);
        expect(Math.abs(pt[2])).toBeLessThanOrEqual(1.5001);
      }
    });

    it('uses expected corners and layers for canonical techniques', () => {
      approxVec3(resolveContactPoint3D(TECHNIQUE_BY_ID['u-r-index-flick'], GRIP_BY_ID.home), [1.25, 1.5, -1.25]);
      approxVec3(resolveContactPoint3D(TECHNIQUE_BY_ID['u-l-index-push'], GRIP_BY_ID.home), [-1.25, 1.5, 1.25]);
      approxVec3(resolveContactPoint3D(TECHNIQUE_BY_ID['uprime-l-index-flick'], GRIP_BY_ID.home), [-1.25, 1.5, -1.25]);
      approxVec3(resolveContactPoint3D(TECHNIQUE_BY_ID['dprime-r-ring'], GRIP_BY_ID.home), [1.25, -1.5, -1.25]);
      approxVec3(resolveContactPoint3D(TECHNIQUE_BY_ID['d-l-ring'], GRIP_BY_ID.home), [-1.25, -1.5, -1.25]);
      approxVec3(resolveContactPoint3D(TECHNIQUE_BY_ID['f-r-index'], GRIP_BY_ID['front-push']), [1.15, 1.15, 1.5]);
      approxVec3(resolveContactPoint3D(TECHNIQUE_BY_ID['b-r-index'], GRIP_BY_ID['regrip-neutral']), [1.15, 1.15, -1.5]);
      // Slice moves sit on the moving inner plane (x=0, y=0, z=0)
      expect(resolveContactPoint3D(TECHNIQUE_BY_ID['m-r-ring-push'], GRIP_BY_ID['slice-m'])[0]).toBe(0);
      expect(resolveContactPoint3D(TECHNIQUE_BY_ID['e-l-ring'], GRIP_BY_ID.home)[1]).toBe(0);
      expect(resolveContactPoint3D(TECHNIQUE_BY_ID['s-r-index-push'], GRIP_BY_ID['front-push'])[2]).toBe(0);
      // Wide moves sit on the moving 2-layer seam (+/-0.5)
      expect(resolveContactPoint3D(TECHNIQUE_BY_ID['r-wide'], GRIP_BY_ID.home)[0]).toBe(0.5);
      expect(resolveContactPoint3D(TECHNIQUE_BY_ID['l-wide'], GRIP_BY_ID.home)[0]).toBe(-0.5);
      expect(resolveContactPoint3D(TECHNIQUE_BY_ID['f-wide'], GRIP_BY_ID['front-push'])[2]).toBe(0.5);
    });

    it('supports grip-dependent contact overrides from both technique and grip definitions', () => {
      const rTech = TECHNIQUE_BY_ID['r-wrist'];
      const ptHome = resolveContactPoint3D(rTech, GRIP_BY_ID.home);
      const ptThumbUp = resolveContactPoint3D(rTech, GRIP_BY_ID['home-front-thumb-up']);
      const ptThumbDown = resolveContactPoint3D(rTech, GRIP_BY_ID['home-front-thumb-down']);
      expect(ptThumbUp[1]).toBeGreaterThan(ptHome[1]);
      expect(ptThumbDown[1]).toBeLessThan(ptHome[1]);

      const customGrip: GripDefinition = {
        ...GRIP_BY_ID.home,
        contactPointOverrides: {'u-r-index-flick': [1.0, 1.5, -1.0]},
      };
      approxVec3(resolveContactPoint3D(TECHNIQUE_BY_ID['u-r-index-flick'], customGrip), [1.0, 1.5, -1.0]);
    });
  });

  describe('3D arc generation', () => {
    it('samples exact circular arcs matching parseMove axis and CW/CCW direction', () => {
      // U: axis=y, degrees=-90 => UBR (1.25, 1.5, -1.25) -> UFR (1.25, 1.5, 1.25)
      const uArc = sampleTurnArc3D([1.25, 1.5, -1.25], 'U', {samples: 17});
      expect(uArc).toHaveLength(17);
      approxVec3(uArc[0], [1.25, 1.5, -1.25]);
      approxVec3(uArc[16], [1.25, 1.5, 1.25]);
      // Constant radius in XZ plane and constant Y
      const radius = Math.hypot(1.25, -1.25);
      for (const p of uArc) {
        expect(p[1]).toBeCloseTo(1.5, 4);
        expect(Math.hypot(p[0], p[2])).toBeCloseTo(radius, 4);
      }

      // U': opposite direction => UBL (-1.25, 1.5, -1.25) -> UFL (-1.25, 1.5, 1.25)
      const uPrimeArc = sampleTurnArc3D([-1.25, 1.5, -1.25], "U'", {samples: 17});
      approxVec3(uPrimeArc[16], [-1.25, 1.5, 1.25]);

      // Reverse flag negates rotation exactly
      const uRev = sampleTurnArc3D([1.25, 1.5, -1.25], 'U', {samples: 17, reverse: true});
      approxVec3(uRev[16], [-1.25, 1.5, -1.25]);
    });

    it('samples accurate 180° double-turn arcs and respects cubeScale', () => {
      const u2Arc = sampleTurnArc3D([1.25, 1.5, -1.25], 'U2', {samples: 25, cubeScale: 1.2});
      expect(u2Arc).toHaveLength(25);
      approxVec3(u2Arc[0], [1.5, 1.8, -1.5]);
      approxVec3(u2Arc[24], [-1.5, 1.8, 1.5]);

      // Verify M2 rotates around X axis by 180°
      const m2Parsed = parseMove('M2');
      expect(m2Parsed?.axis).toBe('x');
      const m2Arc = sampleTurnArc3D([0, -1.25, -1.5], 'M2', {samples: 25});
      approxVec3(m2Arc[24], [0, 1.25, 1.5]);
    });

    it('returns empty array for invalid move tokens or non-finite points', () => {
      expect(sampleTurnArc3D([1, 1.5, -1], 'INVALID')).toEqual([]);
      expect(sampleTurnArc3D([NaN, 1.5, -1], 'U')).toEqual([]);
    });
  });

  describe('Camera projection into 400x300 SVG viewBox', () => {
    it('projects origin near viewBox center across front, side, and top views', () => {
      for (const view of ['front', 'side', 'top'] as const) {
        const pose = buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS[view], 800, 600);
        const projected = projectPointToViewBox([0, -0.04, 0], pose);
        expect(projected).not.toBeNull();
        expect(projected![0]).toBeCloseTo(OVERLAY_VIEWBOX_WIDTH / 2, 1);
        expect(projected![1]).toBeCloseTo(OVERLAY_VIEWBOX_HEIGHT / 2, 1);
      }
    });

    it('accounts for non-4:3 stage dimensions matching preserveAspectRatio="xMidYMid meet"', () => {
      const pose43 = buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.front, 400, 300);
      const poseWide = buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.front, 800, 300);
      const pt43 = projectPointToViewBox([1.5, 1.5, 1.5], pose43);
      const ptWide = projectPointToViewBox([1.5, 1.5, 1.5], poseWide);
      expect(pt43).not.toBeNull();
      expect(ptWide).not.toBeNull();
      // Both remain centered horizontally with finite coordinates
      expect(ptWide![0]).toBeGreaterThan(0);
      expect(ptWide![0]).toBeLessThan(OVERLAY_VIEWBOX_WIDTH);
      expect(ptWide![1]).toBeGreaterThan(0);
      expect(ptWide![1]).toBeLessThan(OVERLAY_VIEWBOX_HEIGHT);
      // Center stays at (200, 150) regardless of letterboxing
      const cWide = projectPointToViewBox([0, -0.04, 0], poseWide);
      expect(cWide![0]).toBeCloseTo(200, 1);
      expect(cWide![1]).toBeCloseTo(150, 1);
    });

    it('generates distinct projected curves for front, side, and top camera views', () => {
      const tech = TECHNIQUE_BY_ID['u-r-index-flick'];
      const grip = GRIP_BY_ID.home;
      const front = projectTechniqueMotionVector({
        grip,
        technique: tech,
        cameraView: 'front',
        projection: buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.front, 640, 480),
        cache: null,
      })!;
      const side = projectTechniqueMotionVector({
        grip,
        technique: tech,
        cameraView: 'side',
        projection: buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.side, 640, 480),
        cache: null,
      })!;
      const top = projectTechniqueMotionVector({
        grip,
        technique: tech,
        cameraView: 'top',
        projection: buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.top, 640, 480),
        cache: null,
      })!;

      expect(isValidMotionVector(front)).toBe(true);
      expect(isValidMotionVector(side)).toBe(true);
      expect(isValidMotionVector(top)).toBe(true);
      expect(front.start).not.toEqual(side.start);
      expect(front.start).not.toEqual(top.start);
      expect(side.start).not.toEqual(top.start);
    });

    it('safely returns null for invalid projections or points behind the camera', () => {
      const invalidPose: CubeProjectionSnapshot = {
        cameraPos: [NaN, 0, 5],
        lookAt: [0, 0, 0],
        fovDeg: 34,
        near: 0.1,
        far: 50,
        width: 400,
        height: 300,
      };
      expect(projectPointToViewBox([0, 0, 0], invalidPose)).toBeNull();
      expect(
        projectTechniqueMotionVector({
          grip: GRIP_BY_ID.home,
          technique: TECHNIQUE_BY_ID['u-r-index-flick'],
          cameraView: 'front',
          projection: invalidPose,
        }),
      ).toBeNull();

      // Point far behind camera returns null instead of flipping through infinity
      const pose = buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.front, 400, 300);
      const behindPt: [number, number, number] = [
        pose.cameraPos[0] * 2,
        pose.cameraPos[1] * 2,
        pose.cameraPos[2] * 2,
      ];
      expect(projectPointToViewBox(behindPt, pose)).toBeNull();
      expect(isContactPointFacingCamera([1.25, 1.5, 1.25], pose.cameraPos)).toBe(true);
      expect(isContactPointFacingCamera([-1.25, -1.5, -1.25], pose.cameraPos)).toBe(false);
    });
  });

  describe('Quadratic Bézier fitting', () => {
    it('preserves exact endpoints and achieves tight fit error on 90° projected arcs', () => {
      const pose = buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.front, 600, 450);
      const arc3D = sampleTurnArc3D([1.25, 1.5, -1.25], 'U', {samples: 17});
      const samples2D = arc3D.map(pt => projectPointToViewBox(pt, pose)!);
      const fit = fitQuadraticBezier(samples2D)!;
      expect(fit.start[0]).toBeCloseTo(samples2D[0][0], 5);
      expect(fit.start[1]).toBeCloseTo(samples2D[0][1], 5);
      expect(fit.end[0]).toBeCloseTo(samples2D[samples2D.length - 1][0], 5);
      expect(fit.end[1]).toBeCloseTo(samples2D[samples2D.length - 1][1], 5);
      // Sub-pixel / tight visual tolerance on 400x300 viewBox for 90° circular arc
      expect(fit.maxError).toBeLessThan(2.5);
    });

    it('handles collinear, degenerate, and nearly zero-length paths without NaN/Infinity', () => {
      const lineFit = fitQuadraticBezier([
        [100, 100],
        [150, 100],
        [200, 100],
      ])!;
      expect(lineFit.control[0]).toBeCloseTo(150, 4);
      expect(lineFit.control[1]).toBeCloseTo(100, 4);
      expect(lineFit.maxError).toBeCloseTo(0, 4);

      const zeroFit = fitQuadraticBezier([
        [200, 150],
        [200, 150],
        [200, 150],
      ])!;
      expect(Number.isFinite(zeroFit.control[0])).toBe(true);
      expect(Number.isFinite(zeroFit.control[1])).toBe(true);
      expect(fitQuadraticBezier([[100, 100]])).toBeNull();
    });
  });

  describe('Projection caching and invalidation', () => {
    it('reuses cached curves and invalidates on camera, size, technique, grip, or direction changes', () => {
      const cache = createMotionProjectionCache(16);
      const tech = TECHNIQUE_BY_ID['r-wrist'];
      const grip = GRIP_BY_ID.home;
      const frontPose = buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.front, 640, 480);

      const first = projectTechniqueMotionVector({
        grip,
        technique: tech,
        cameraView: 'front',
        projection: frontPose,
        cache,
      });
      expect(cache.size()).toBe(1);

      // Identical call hits cache (returns same object reference)
      const second = projectTechniqueMotionVector({
        grip,
        technique: tech,
        cameraView: 'front',
        projection: frontPose,
        cache,
      });
      expect(second).toBe(first);
      expect(cache.size()).toBe(1);

      // Camera change produces new cache entry
      projectTechniqueMotionVector({
        grip,
        technique: tech,
        cameraView: 'side',
        projection: buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.side, 640, 480),
        cache,
      });
      expect(cache.size()).toBe(2);

      // Stage resize produces new cache entry
      projectTechniqueMotionVector({
        grip,
        technique: tech,
        cameraView: 'front',
        projection: buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.front, 900, 500),
        cache,
      });
      expect(cache.size()).toBe(3);

      // Grip change isolates cache entry
      projectTechniqueMotionVector({
        grip: GRIP_BY_ID['home-front-thumb-up'],
        technique: tech,
        cameraView: 'front',
        projection: frontPose,
        cache,
      });
      expect(cache.size()).toBe(4);

      // Reverse flag isolates cache entry
      projectTechniqueMotionVector({
        grip,
        technique: tech,
        cameraView: 'front',
        projection: frontPose,
        reverse: true,
        cache,
      });
      expect(cache.size()).toBe(5);

      // Technique change isolates cache entry
      projectTechniqueMotionVector({
        grip,
        technique: TECHNIQUE_BY_ID['u-r-index-flick'],
        cameraView: 'front',
        projection: frontPose,
        cache,
      });
      expect(cache.size()).toBe(6);
    });

    it('enforces bounded LRU cache eviction', () => {
      const cache = createMotionProjectionCache(3);
      const pose = buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS.front, 400, 300);
      for (let i = 0; i < 6; i++) {
        projectTechniqueMotionVector({
          grip: GRIP_BY_ID.home,
          technique: FINGER_TRICK_LIBRARY[i],
          cameraView: 'front',
          projection: pose,
          cache,
        });
      }
      expect(cache.size()).toBe(3);

      // Module default cache helper works cleanly
      projectTechniqueMotionVector({
        grip: GRIP_BY_ID.home,
        technique: FINGER_TRICK_LIBRARY[0],
        cameraView: 'front',
        projection: pose,
      });
      expect(getMotionProjectionCacheSize()).toBe(1);
      clearMotionProjectionCache();
      expect(getMotionProjectionCacheSize()).toBe(0);
    });
  });

  describe('Projection sweep across library', () => {
    it('produces valid finite projected curves across every technique and all three preset views', () => {
      for (const tech of FINGER_TRICK_LIBRARY) {
        for (const view of ['front', 'side', 'top'] as const) {
          const mv = projectTechniqueMotionVector({
            grip: GRIP_BY_ID[tech.startGrip],
            technique: tech,
            cameraView: view,
            projection: buildCameraPoseForOrbit(CAMERA_PRESET_ORBITS[view], 640, 480),
          });
          expect(mv, `${tech.id} (${view})`).not.toBeNull();
          expect(isValidMotionVector(mv), `${tech.id} (${view})`).toBe(true);
        }
      }
    });
  });
});
