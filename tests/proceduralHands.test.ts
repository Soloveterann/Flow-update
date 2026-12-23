import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {
  FINGER_KEYS,
  HAND_BONE_DEFS,
  HAND_BONE_MAP,
  HAND_FINGER_SPECS,
  HAND_FOREARM_HALF_WIDTH,
  HAND_PALM_WIDTH,
  getFingerPalmarThickness,
  getFingerTipLocalOffset,
  getHandGeometry,
  isValidHandGeometry,
} from '../src/components/three/handGeometry';
import {ProceduralHandsController, SpringScalar, SpringVec3} from '../src/components/three/handRig';
import {GRIP_DEFINITIONS} from '../src/data/fingerTricks';
import {isRegripStep, resolveExecutionSequence} from '../src/domain/fingerTricks';
import {
  RIGHT_GRIP_POSES,
  applyTendonCoupling,
  clampPointOutsideCube,
  pushStickerPointOutward,
  solveHandRigTargets,
} from '../src/domain/handPoseAdapter';

describe('Procedural 3D Hand Geometry (Exact IMG_7333 Reference Proportions)', () => {
  it('builds valid right and mirrored left BufferGeometries matching exact photo sticker ratios', () => {
    const rightGeo = getHandGeometry('right');
    const leftGeo = getHandGeometry('left');

    const rightCheck = isValidHandGeometry(rightGeo);
    const leftCheck = isValidHandGeometry(leftGeo);

    expect(rightCheck.valid, rightCheck.reason).toBe(true);
    expect(leftCheck.valid, leftCheck.reason).toBe(true);
    expect(rightCheck.vertexCount).toBeGreaterThan(1000);
    expect(rightCheck.triangleCount).toBeGreaterThan(2000);
    expect(leftCheck.vertexCount).toBe(rightCheck.vertexCount);
    expect(leftCheck.triangleCount).toBe(rightCheck.triangleCount);

    const rPos = rightGeo.getAttribute('position');
    const lPos = leftGeo.getAttribute('position');
    expect(lPos.getX(0)).toBeCloseTo(-rPos.getX(0), 5);
    expect(lPos.getY(0)).toBeCloseTo(rPos.getY(0), 5);
    expect(lPos.getZ(0)).toBeCloseTo(rPos.getZ(0), 5);
    expect(rightGeo.getAttribute('aFingerW0')).toBeDefined();
    expect(rightGeo.getAttribute('aFingerW1')).toBeDefined();
    expect(rightGeo.getAttribute('aCreaseMask')).toBeDefined();
    expect(leftGeo.getAttribute('aFingerW0')).toBeDefined();
    expect(leftGeo.getAttribute('aFingerW1')).toBeDefined();
    expect(leftGeo.getAttribute('aCreaseMask')).toBeDefined();

    // Exact sticker-unit proportions from reference photo (1 unit = 1 sticker; cube = 3.0 x 3.0 x 3.0)
    const thumbTipWidth = HAND_FINGER_SPECS.thumb.radii[3] * 2;
    const indexMidWidth = HAND_FINGER_SPECS.index.radii[1] * 2;
    const middleMidWidth = HAND_FINGER_SPECS.middle.radii[1] * 2;
    const pinkyMidWidth = HAND_FINGER_SPECS.pinky.radii[1] * 2;
    const forearmWidth = HAND_FOREARM_HALF_WIDTH * 2;

    expect(thumbTipWidth).toBeGreaterThanOrEqual(0.84);
    expect(thumbTipWidth).toBeLessThanOrEqual(0.96);
    expect(indexMidWidth).toBeGreaterThanOrEqual(0.66);
    expect(indexMidWidth).toBeLessThanOrEqual(0.76);
    expect(middleMidWidth).toBeGreaterThanOrEqual(0.62);
    expect(middleMidWidth).toBeLessThanOrEqual(0.72);
    expect(pinkyMidWidth).toBeGreaterThanOrEqual(0.48);
    expect(pinkyMidWidth).toBeLessThanOrEqual(0.58);
    expect(HAND_PALM_WIDTH).toBeGreaterThanOrEqual(3.1);
    expect(HAND_PALM_WIDTH).toBeLessThanOrEqual(3.4);
    expect(forearmWidth).toBeGreaterThanOrEqual(2.4);
    expect(forearmWidth).toBeLessThanOrEqual(2.65);

    // Flattened palmar depth ratios so broad pads sit flush instead of ballooning
    expect(HAND_FINGER_SPECS.thumb.depthRatio).toBeLessThan(0.60);
    expect(HAND_FINGER_SPECS.index.depthRatio).toBeLessThan(0.68);
  });

  it('defines a valid skeletal hierarchy with half-angle helper bones tracking primary joints', () => {
    expect(HAND_BONE_DEFS[0].parent).toBe(-1);
    const helpers = HAND_BONE_DEFS.filter(b => b.isHelper);
    expect(helpers.length).toBeGreaterThanOrEqual(10);
    for (const h of helpers) {
      expect(h.tracksBone).toBeDefined();
      expect(h.tracksBone!).toBeGreaterThanOrEqual(0);
      expect(h.tracksBone!).toBeLessThan(HAND_BONE_DEFS.length);
    }
    expect(HAND_BONE_MAP.fingers.index.j0).toBeGreaterThan(HAND_BONE_MAP.palm);
    expect(HAND_BONE_DEFS[HAND_BONE_MAP.forearm0].name).toBe('forearm_0');
    expect(HAND_BONE_DEFS[HAND_BONE_MAP.forearm1].name).toBe('forearm_1');
    expect(HAND_BONE_DEFS[HAND_BONE_MAP.forearm2].name).toBe('forearm_2');
  });

  it('orients palms inward with snug front thumbs (~0.34w gap) and wrapped back fingers across all 8 grips', () => {
    const baseInput = {
      step: null,
      turnProgress: 0,
      motionStage: 'idle' as const,
      regripProgress: 0,
      dominantHand: 'right' as const,
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#10b981',
      isDark: true,
    };

    for (const grip of GRIP_DEFINITIONS) {
      const targets = solveHandRigTargets({...baseInput, previewGripId: grip.id});
      const rPose = RIGHT_GRIP_POSES[grip.id];
      expect(rPose, `Missing 3D pose for ${grip.id}`).toBeDefined();

      const rQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...targets.right.wristRot, 'XYZ'));
      const rPalmNormal = new THREE.Vector3(0, 0, -1).applyQuaternion(rQuat);
      expect(rPalmNormal.x, `${grip.id} right palm normal must face -X`).toBeLessThan(-0.40);

      const lQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...targets.left.wristRot, 'XYZ'));
      const lPalmNormal = new THREE.Vector3(0, 0, -1).applyQuaternion(lQuat);
      expect(lPalmNormal.x, `${grip.id} left palm normal must face +X`).toBeGreaterThan(0.40);

      // Exact-scale palms sit beside the cube faces without clipping
      expect(Math.abs(targets.right.wristPos[0])).toBeGreaterThanOrEqual(3.3);
      expect(Math.abs(targets.right.wristPos[0])).toBeLessThan(4.2);

      // Thumbs sit prominently on front face (+Z) with tight reference gap; middle wraps behind center (-Z)
      expect(targets.right.fingerTargets.thumb[2], `${grip.id} thumb front`).toBeGreaterThan(1.60);
      expect(targets.left.fingerTargets.thumb[2], `${grip.id} left thumb front`).toBeGreaterThan(1.60);
      expect(targets.right.fingerTargets.middle[2], `${grip.id} middle behind center`).toBeLessThan(-0.65);
    }

    // Home grip front thumb center-to-center spacing leaves a ~0.25-0.50 sticker gap
    const home = solveHandRigTargets({...baseInput, previewGripId: 'home'});
    const thumbGap =
      home.right.fingerTargets.thumb[0] -
      home.left.fingerTargets.thumb[0] -
      HAND_FINGER_SPECS.thumb.radii[3] * 2;
    expect(thumbGap).toBeGreaterThanOrEqual(0.2);
    expect(thumbGap).toBeLessThanOrEqual(0.6);
  });
});

describe('Speedcuber Grip Interaction, Double Flicks, Pushes & Zero-Clip IK', () => {
  it('enforces radius-aware cube clearance and pushes sticker points flush outside +/-1.5', () => {
    const inside = clampPointOutsideCube([0.2, 0.1, 0.3], 0.21);
    expect(Math.max(Math.abs(inside[0]), Math.abs(inside[1]), Math.abs(inside[2]))).toBeCloseTo(1.71, 2);

    const sticker = pushStickerPointOutward([1.25, 1.5, -1.25], 0.21);
    expect(sticker[1]).toBeCloseTo(1.71, 2);
  });

  it('applies tendon coupling to adjacent fingers when ring or middle flexes', () => {
    const base = {
      thumb: {curl: 0.25, splay: 0.1},
      index: {curl: 0.35, splay: 0},
      middle: {curl: 0.40, splay: 0},
      ring: {curl: 0.85, splay: 0},
      pinky: {curl: 0.40, splay: 0},
    };
    const coupled = applyTendonCoupling(base, 'ring');
    expect(coupled.pinky.curl).toBeGreaterThan(base.pinky.curl);
    expect(coupled.middle.curl).toBeGreaterThan(base.middle.curl);
  });

  it('locks the acting hand to the turning cube layer during wrist turns (R / R\') while stabilizing the opposite hand', () => {
    const seq = resolveExecutionSequence("R U R' U'", {enhancedRealism: true});
    const rStep = seq.steps[0];

    const targets = solveHandRigTargets({
      step: rStep,
      previewGripId: null,
      turnProgress: 0.5,
      motionStage: 'active',
      regripProgress: 0,
      dominantHand: 'right',
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#10b981',
      isDark: true,
    });

    expect(targets.right.layerLock).not.toBeNull();
    expect(targets.right.layerLock?.axis).toBe('x');
    expect(Math.abs(targets.right.layerLock?.rad ?? 0)).toBeCloseTo(Math.PI / 4, 2);
    expect(targets.left.layerLock).toBeNull();
  });

  it('runs sequential two-stage primary -> secondary handoff on U2 double flicks', () => {
    const seq = resolveExecutionSequence('U2', {enhancedRealism: true});
    const u2Step = seq.steps.find(s => s.move.includes('U2'))!;
    expect(u2Step).toBeDefined();

    const early = solveHandRigTargets({
      step: u2Step,
      previewGripId: null,
      turnProgress: 0.2,
      motionStage: 'active',
      regripProgress: 0,
      dominantHand: 'right',
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#10b981',
      isDark: true,
    });
    const late = solveHandRigTargets({
      step: u2Step,
      previewGripId: null,
      turnProgress: 0.78,
      motionStage: 'active',
      regripProgress: 0,
      dominantHand: 'right',
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#10b981',
      isDark: true,
    });

    // Primary finger leads early stage, secondary finger takes over late stage
    expect(early.right.activeFingerIndex).toBe(2); // index
    expect(early.right.secondaryFingerIndex).toBe(3); // middle
    expect(early.right.activeIntensity).toBeGreaterThan(early.right.secondaryIntensity);
    expect(late.right.secondaryIntensity).toBeGreaterThan(late.right.activeIntensity);
  });

  it('keeps supporting fingers planted while driving the active flick finger along the moving sticker arc', () => {
    const seq = resolveExecutionSequence("R U R' U'", {enhancedRealism: true});
    const uStep = seq.steps[1];

    const idle = solveHandRigTargets({
      step: uStep,
      previewGripId: null,
      turnProgress: 0,
      motionStage: 'idle',
      regripProgress: 0,
      dominantHand: 'right',
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#10b981',
      isDark: true,
    });
    const mid = solveHandRigTargets({
      step: uStep,
      previewGripId: null,
      turnProgress: 0.5,
      motionStage: 'active',
      regripProgress: 0,
      dominantHand: 'right',
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#10b981',
      isDark: true,
    });
    const leftMid = solveHandRigTargets({
      step: uStep,
      previewGripId: null,
      turnProgress: 0.5,
      motionStage: 'active',
      regripProgress: 0,
      dominantHand: 'left',
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#10b981',
      isDark: true,
    });

    expect(mid.right.fingerTargets.thumb).toEqual(idle.right.fingerTargets.thumb);
    expect(mid.right.fingerTargets.middle).toEqual(idle.right.fingerTargets.middle);

    const moveDist = new THREE.Vector3(...mid.right.fingerTargets.index).distanceTo(
      new THREE.Vector3(...idle.right.fingerTargets.index),
    );
    expect(moveDist).toBeGreaterThan(0.5);
    expect(mid.right.activeFingerIndex).toBe(2);
    expect(leftMid.left.activeFingerIndex).toBe(2);
    expect(leftMid.left.wristPos[0]).toBeCloseTo(-mid.right.wristPos[0], 3);
  });

  it('lifts wrists smoothly along an outward arc during synthetic regrip steps', () => {
    const seq = resolveExecutionSequence("r' U' R U M'", {enhancedRealism: true});
    const regripStep = seq.steps.find(isRegripStep)!;
    const base = {
      step: regripStep,
      previewGripId: null,
      turnProgress: 0,
      motionStage: 'idle' as const,
      dominantHand: 'right' as const,
      handsVisible: true,
      enhancedRealism: true,
      accentColor: '#10b981',
      isDark: true,
    };

    const start = solveHandRigTargets({...base, regripProgress: 0});
    const peak = solveHandRigTargets({...base, regripProgress: 0.5});
    const end = solveHandRigTargets({...base, regripProgress: 1});

    expect(peak.right.wristPos[0]).toBeGreaterThan(start.right.wristPos[0]);
    expect(peak.right.wristPos[0]).toBeGreaterThan(end.right.wristPos[0]);
  });

  it('settles damped springs smoothly and snaps immediately when requested', () => {
    const s = new SpringScalar(0);
    let moving = true;
    for (let i = 0; i < 120 && moving; i++) {
      moving = s.step(1, 0.016);
    }
    expect(moving).toBe(false);
    expect(s.value).toBeCloseTo(1, 2);

    const v = new SpringVec3(0, 0, 0);
    v.snap(3.65, -1.62, 1.56);
    expect(v.x.value).toBe(3.65);
    expect(v.y.value).toBe(-1.62);
    expect(v.z.value).toBe(1.56);
  });

  it('keeps every phalanx joint and segment midpoint strictly outside the cube across all 8 grips, both hands, and CubeHead mid-turn frames', () => {
    const controller = new ProceduralHandsController();

    const assertNoPenetration = (side: 'right' | 'left', label: string) => {
      const hand = controller.group.getObjectByName(`procedural_hand_${side}`)!;
      const skinMesh = hand.getObjectByName(`hand_skin_${side}`) as THREE.SkinnedMesh;
      const skinMat = skinMesh.material as THREE.MeshStandardMaterial;
      expect(skinMat.transparent, `${label} ${side} skin must be solid opaque`).toBe(false);
      expect(skinMat.depthWrite, `${label} ${side} skin must write depth`).toBe(true);
      expect(hand.getObjectByName(`hand_forearm_${side}`)).toBeDefined();
      expect(hand.getObjectByName(`${side}_forearm_0`)).toBeDefined();
      expect(hand.getObjectByName(`${side}_forearm_1`)).toBeDefined();
      expect(hand.getObjectByName(`${side}_forearm_2`)).toBeDefined();
      for (const nailKey of FINGER_KEYS) {
        expect(hand.getObjectByName(`hand_nail_${side}_${nailKey}`), `${label} ${side} nail ${nailKey}`).toBeDefined();
      }

      for (const key of FINGER_KEYS) {
        const j0 = hand.getObjectByName(`${side}_${key}_0`)!;
        const j1 = hand.getObjectByName(`${side}_${key}_1`)!;
        const j2 = hand.getObjectByName(`${side}_${key}_2`)!;
        const p0 = new THREE.Vector3();
        const p1 = new THREE.Vector3();
        const p2 = new THREE.Vector3();
        j0.getWorldPosition(p0);
        j1.getWorldPosition(p1);
        j2.getWorldPosition(p2);
        const p3 = new THREE.Vector3(...getFingerTipLocalOffset(key, side)).applyMatrix4(j2.matrixWorld);
        const pts = [p0, p1, p2, p3];

        for (let s = 0; s < 3; s++) {
          for (let k = 0; k <= 4; k++) {
            const t = k * 0.25;
            const sample = new THREE.Vector3().lerpVectors(pts[s], pts[s + 1], t);
            const padThick = getFingerPalmarThickness(key, s, t);
            const boxDist = Math.max(
              Math.abs(sample.x) - 1.5,
              Math.abs(sample.y) - 1.5,
              Math.abs(sample.z) - 1.5,
            );
            expect(
              boxDist - padThick * 0.78,
              `${label} ${side} ${key} seg${s}@${t} clips cube (${sample.toArray().map(n => n.toFixed(2)).join(',')})`,
            ).toBeGreaterThanOrEqual(-0.005);
          }
        }
      }
    };

    for (const grip of GRIP_DEFINITIONS) {
      controller.update(
        {
          step: null,
          previewGripId: grip.id,
          turnProgress: 0,
          motionStage: 'idle',
          regripProgress: 0,
          dominantHand: 'right',
          handsVisible: true,
          enhancedRealism: true,
          accentColor: '#10b981',
          isDark: true,
        },
        0.016,
        true,
      );
      controller.group.updateMatrixWorld(true);
      assertNoPenetration('right', grip.id);
      assertNoPenetration('left', grip.id);
    }

    for (const alg of ["R U R' U'", 'U2', "F'", "M'"]) {
      const seq = resolveExecutionSequence(alg, {enhancedRealism: true});
      const targetStep = seq.steps.find(s => !isRegripStep(s) && s.finger !== 'wrist') ?? seq.steps[0];
      for (const tp of [0.22, 0.5, 0.78]) {
        controller.update(
          {
            step: targetStep,
            previewGripId: null,
            turnProgress: tp,
            motionStage: 'active',
            regripProgress: 0,
            dominantHand: 'right',
            handsVisible: true,
            enhancedRealism: true,
            accentColor: '#10b981',
            isDark: true,
          },
          0.016,
          true,
        );
        controller.group.updateMatrixWorld(true);
        assertNoPenetration('right', `${alg}@${tp}`);
        assertNoPenetration('left', `${alg}@${tp}`);
      }
    }

    controller.dispose();
  });
});
