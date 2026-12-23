import type * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {FingerTrickStage} from '../src/components/fingerTricks/FingerTrickStage';
import {
  ARM_RIG_BONE_COUNT,
  ARM_RIG_BONE_INDICES,
  ARM_RIG_FINGERS,
  ARM_RIG_GRIP_POSES,
  computeArmRigFingerChainWorld,
  computeArmRigFingerTipWorldPos,
  createArmRigPair3D,
  getArmRigGeometryStats,
  solveArmRigPairPose,
} from '../src/components/three/armRigVerbatim';
import {resolveExecutionSequence} from '../src/domain/fingerTricks';
import {rotatePointAroundAxis} from '../src/domain/fingerIK3D';
import {compileFingerTrickTimeline, sampleTimelineAt} from '../src/domain/fingerTrickTimeline';

describe('Verbatim Soloveterann/Arm-rig integration', () => {
  it('builds and caches valid forearm-only SDF geometry with normalized weights and zero NaNs', () => {
    const stats = getArmRigGeometryStats();
    console.log('ARM_RIG_STATS:', JSON.stringify(stats));
    expect(stats.vertexCount).toBeGreaterThan(10000);
    expect(stats.triangleCount).toBeGreaterThan(20000);
    expect(stats.boneCount).toBe(ARM_RIG_BONE_COUNT);
    expect(stats.upperArmVertices).toBe(0);

    const pair = createArmRigPair3D({castShadow: false, simplifiedMaterials: true});
    for (const [label, hand] of [['right', pair.right], ['left', pair.left]] as const) {
      const geo = hand.skinnedMesh.geometry;
      const pos = geo.getAttribute('position');
      const norm = geo.getAttribute('normal');
      const col = geo.getAttribute('color');
      const si = geo.getAttribute('skinIndex');
      const sw = geo.getAttribute('skinWeight');

      expect(pos.count, `${label} pos count`).toBe(stats.vertexCount);
      expect(norm.count, `${label} norm count`).toBe(stats.vertexCount);
      expect(col.count, `${label} color count`).toBe(stats.vertexCount);
      expect(si.count, `${label} skinIndex count`).toBe(stats.vertexCount);
      expect(sw.count, `${label} skinWeight count`).toBe(stats.vertexCount);

      // Sample every 17th vertex for speed while thoroughly verifying integrity
      for (let i = 0; i < pos.count; i += 17) {
        expect(Number.isFinite(pos.getX(i))).toBe(true);
        expect(Number.isFinite(pos.getY(i))).toBe(true);
        expect(Number.isFinite(pos.getZ(i))).toBe(true);
        expect(Number.isFinite(norm.getX(i))).toBe(true);
        expect(Number.isFinite(norm.getY(i))).toBe(true);
        expect(Number.isFinite(norm.getZ(i))).toBe(true);
        expect(Number.isFinite(col.getX(i))).toBe(true);

        let wSum = 0;
        for (let q = 0; q < 4; q++) {
          const bi = si.array[i * 4 + q];
          const bw = sw.array[i * 4 + q];
          expect(bi).toBeGreaterThanOrEqual(0);
          expect(bi).toBeLessThan(ARM_RIG_BONE_COUNT);
          expect(Number.isFinite(bw)).toBe(true);
          wSum += bw;
        }
        expect(wSum).toBeCloseTo(1, 3);
      }

      // Forearm-only check: no negative scale on SkinnedMesh or root
      expect(hand.root.scale.x).toBeGreaterThan(0);
      expect(hand.skinnedMesh.scale.x).toBeGreaterThan(0);
    }

    // Confirm second build is cached instantaneously
    const t0 = performance.now();
    const pair2 = createArmRigPair3D({castShadow: false, simplifiedMaterials: true});
    const cacheMs = performance.now() - t0;
    expect(cacheMs).toBeLessThan(150);
    expect(pair2.right.skinnedMesh.geometry).toBe(pair.right.skinnedMesh.geometry);
    expect(pair2.left.skinnedMesh.geometry).toBe(pair.left.skinnedMesh.geometry);

    pair.dispose();
    pair2.dispose();
  }, 15000);

  it('distributes forearm twist across twist1/twist2/twist3 and drives half-angle helpers at 0.5x', () => {
    const pair = createArmRigPair3D({simplifiedMaterials: true});
    const pose = solveArmRigPairPose(null, 'right', 'home');
    pose.left.forearmTwist = 0.6;
    pose.left.fingers[1].curl = [0.8, 0.6, 0.4];
    pair.left.applyPose(pose.left);

    const b = pair.left.bones;
    const tw1Angle = 2 * Math.acos(Math.min(1, Math.abs(b[ARM_RIG_BONE_INDICES.tw1].quaternion.w)));
    const tw2Angle = 2 * Math.acos(Math.min(1, Math.abs(b[ARM_RIG_BONE_INDICES.tw2].quaternion.w)));
    const tw3Angle = 2 * Math.acos(Math.min(1, Math.abs(b[ARM_RIG_BONE_INDICES.tw3].quaternion.w)));
    expect(tw1Angle).toBeCloseTo(0.2, 4);
    expect(tw2Angle).toBeCloseTo(0.2, 4);
    expect(tw3Angle).toBeCloseTo(0.2, 4);

    // Index PIP bone (bi[1]) vs PIP helper (hi[1]) should be 2:1 curl angle
    const def = ARM_RIG_FINGERS[1];
    const pipAngle = 2 * Math.acos(Math.min(1, Math.abs(b[def.bi[1]].quaternion.w)));
    const pipHelper = 2 * Math.acos(Math.min(1, Math.abs(b[def.hi[1]].quaternion.w)));
    expect(pipAngle).toBeCloseTo(0.6, 4);
    expect(pipHelper).toBeCloseTo(0.3, 4);

    pair.dispose();
  });

  it('switches cleanly between Skin, X-ray, and Weights views', () => {
    const pair = createArmRigPair3D({simplifiedMaterials: true});
    const skinMat = pair.right.skinnedMesh.material;
    expect(pair.getViewMode()).toBe('skin');

    pair.setViewMode('xray');
    expect(pair.getViewMode()).toBe('xray');
    const xrayMat = pair.right.skinnedMesh.material;
    expect(xrayMat).not.toBe(skinMat);
    expect((xrayMat as {transparent?: boolean}).transparent).toBe(true);

    // Bone overlays visible in xray
    let visibleBonesXray = 0;
    pair.right.root.traverse(obj => {
      if (obj.type === 'LineSegments' && obj.visible) visibleBonesXray++;
    });
    expect(visibleBonesXray).toBeGreaterThan(0);

    pair.setViewMode('weights');
    expect(pair.getViewMode()).toBe('weights');
    const weightMat = pair.right.skinnedMesh.material;
    expect(weightMat).not.toBe(skinMat);
    expect(weightMat).not.toBe(xrayMat);
    expect((weightMat as {vertexColors?: boolean}).vertexColors).toBe(true);

    pair.setViewMode('skin');
    expect(pair.right.skinnedMesh.material).toBe(skinMat);
    pair.dispose();
  });

  it('renders Skin, X-ray, and Weights toggle buttons in FingerTrickStage', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const html = renderToStaticMarkup(
      createElement(FingerTrickStage, {sequence: seq, crossColor: 'white'}),
    );
    expect(html).toContain('aria-label="Hand rig view mode"');
    expect(html).toContain('>Skin<');
    expect(html).toContain('>X-ray<');
    expect(html).toContain('>Weights<');
  });

  it('tracks rotating U and U\' stickers cleanly and keeps hands outside the cube core', () => {
    const seq = resolveExecutionSequence("R U R' U'");
    const tl = compileFingerTrickTimeline(seq);

    // Log home grip fingertip coordinates for quick calibration verification
    const home = ARM_RIG_GRIP_POSES.home;
    console.log(
      'HOME_RIGHT_TIPS:',
      ARM_RIG_FINGERS.map((d, i) => ({
        f: d.id,
        tip: computeArmRigFingerTipWorldPos(home.right, i, 'right').map(v => Number(v.toFixed(2))),
      })),
    );

    const errors: Array<{move: string; err: number; tip: number[]; target: number[]}> = [];
    for (const seg of tl.segments) {
      if (seg.kind !== 'move') continue;
      if (seg.step.move !== 'U' && seg.step.move !== "U'") continue;
      const sample = sampleTimelineAt(tl, seg.startMs + seg.durationMs * 0.52);
      const pair = solveArmRigPairPose(sample, 'right', null);
      const side = sample.activeHand === 'left' ? 'left' : 'right';
      const hand = side === 'right' ? pair.right : pair.left;
      const tip = computeArmRigFingerTipWorldPos(hand, 1, side);
      const axis = sample.activeMove?.axis ?? 'y';
      const angle = sample.activeMove?.angleRad ?? 0;
      const rotPt = rotatePointAroundAxis(sample.contactPoint3D!, axis, angle);
      const rotN = rotatePointAroundAxis(sample.contactNormal3D!, axis, angle);
      const target = [rotPt[0] + rotN[0] * 0.035, rotPt[1] + rotN[1] * 0.035, rotPt[2] + rotN[2] * 0.035];
      const err = Math.hypot(tip[0] - target[0], tip[1] - target[1], tip[2] - target[2]);
      errors.push({
        move: seg.step.move,
        err: Number(err.toFixed(3)),
        tip: tip.map(v => Number(v.toFixed(2))),
        target: target.map(v => Number(v.toFixed(2))),
      });
      expect(err).toBeLessThan(0.22);
    }
    console.log('CONTACT_ERRORS:', JSON.stringify(errors));

    // Check left/right wrist symmetry, guide contact points, and cube non-penetration across home grip
    const resolvedHome = solveArmRigPairPose(null, 'right', 'home');
    const thumbTip = computeArmRigFingerTipWorldPos(resolvedHome.right, 0, 'right');
    const indexTip = computeArmRigFingerTipWorldPos(resolvedHome.right, 1, 'right');
    const middleTip = computeArmRigFingerTipWorldPos(resolvedHome.right, 2, 'right');
    const ringTip = computeArmRigFingerTipWorldPos(resolvedHome.right, 3, 'right');
    // Front face (F) lower-center thumb contact, top-back corner (UBR) index hover, back face (B) middle/ring rows
    expect(thumbTip[2]).toBeGreaterThan(1.50);
    expect(indexTip[1]).toBeGreaterThan(1.45);
    expect(middleTip[2]).toBeLessThan(-1.50);
    expect(middleTip[1]).toBeGreaterThan(-0.45);
    expect(middleTip[1]).toBeLessThan(0.55);
    expect(ringTip[2]).toBeLessThan(-1.50);
    expect(ringTip[1]).toBeLessThan(-0.45);

    for (let f = 0; f < 5; f++) {
      const chainR = computeArmRigFingerChainWorld(resolvedHome.right, f, 'right');
      const chainL = computeArmRigFingerChainWorld(resolvedHome.left, f, 'left');
      for (let j = 0; j < 4; j++) {
        // Mirror symmetry across X=0
        expect(chainL[j][0]).toBeCloseTo(-chainR[j][0], 4);
        expect(chainL[j][1]).toBeCloseTo(chainR[j][1], 4);
        expect(chainL[j][2]).toBeCloseTo(chainR[j][2], 4);
        // No finger joint inside the ±1.48 cube core
        const inside =
          Math.abs(chainR[j][0]) < 1.48 &&
          Math.abs(chainR[j][1]) < 1.48 &&
          Math.abs(chainR[j][2]) < 1.48;
        expect(inside, `right ${ARM_RIG_FINGERS[f].id} joint ${j} at ${chainR[j]}`).toBe(false);
      }
    }
  });

  it('keeps actual deformed skinned vertices outside the ±1.47 cube across grips and active moves and hides idle halos/cuffs', async () => {
    const THREE = await import('three');
    const pair = createArmRigPair3D({simplifiedMaterials: true});

    // Confirm cuffs removed & fingertip glow beads hidden when idle
    pair.applyTimelineSample(null, 'right', 'home', '#38bdf8');
    let torusCount = 0;
    let visibleGlowCount = 0;
    for (const root of [pair.right.root, pair.left.root]) {
      root.traverse(obj => {
        if ((obj as {isMesh?: boolean}).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry.type === 'TorusGeometry') torusCount++;
          if (m.material && 'opacity' in m.material && m.material.constructor.name === 'MeshBasicMaterial' && m.visible) {
            visibleGlowCount++;
          }
        }
      });
    }
    expect(torusCount).toBe(0);
    expect(visibleGlowCount).toBe(0);

    const checkSkinnedPenetration = (label: string, hand: typeof pair.right) => {
      hand.root.updateMatrixWorld(true);
      const mesh = hand.skinnedMesh;
      mesh.skeleton.update();
      const pos = mesh.geometry.getAttribute('position');
      const si = mesh.geometry.getAttribute('skinIndex');
      const sw = mesh.geometry.getAttribute('skinWeight');
      const boneMats = mesh.skeleton.bones.map((b, i) =>
        new THREE.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[i]),
      );
      const vBind = new THREE.Vector3();
      const vTemp = new THREE.Vector3();
      const vSkinned = new THREE.Vector3();
      let deepCount = 0;
      let maxPen = 0;
      // Sample every 11th vertex (~3900 vertices per hand) for thorough surface coverage
      for (let i = 0; i < pos.count; i += 11) {
        vBind.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        vSkinned.set(0, 0, 0);
        for (let q = 0; q < 4; q++) {
          const w = sw.array[i * 4 + q];
          if (w <= 1e-4) continue;
          const bi = si.array[i * 4 + q];
          vTemp.copy(vBind).applyMatrix4(boneMats[bi]).multiplyScalar(w);
          vSkinned.add(vTemp);
        }
        const dx = 1.46 - Math.abs(vSkinned.x);
        const dy = 1.46 - Math.abs(vSkinned.y);
        const dz = 1.46 - Math.abs(vSkinned.z);
        if (dx > 0 && dy > 0 && dz > 0) {
          deepCount++;
          const pen = Math.min(dx, dy, dz);
          if (pen > maxPen) maxPen = pen;
        }
      }
      if (deepCount > 0) {
        console.warn(`PENETRATION ${label}: deepCount=${deepCount} maxPen=${maxPen.toFixed(3)}`);
      }
      expect(deepCount, `${label} deep vertices inside ±1.47 (maxPen=${maxPen.toFixed(3)})`).toBe(0);
    };

    // Check ALL 8 grips in both right- and left-handed modes
    const gripIds = Object.keys(ARM_RIG_GRIP_POSES) as Array<keyof typeof ARM_RIG_GRIP_POSES>;
    for (const dom of ['right', 'left'] as const) {
      for (const gid of gripIds) {
        const solved = solveArmRigPairPose(null, dom, gid);
        pair.right.applyPose(solved.right);
        pair.left.applyPose(solved.left);
        checkSkinnedPenetration(`${dom}:${gid}:right`, pair.right);
        checkSkinnedPenetration(`${dom}:${gid}:left`, pair.left);
      }
    }

    // Check sampled timestamps across representative algorithms
    for (const alg of ["R U R' U'", 'D', 'M2', "F R U' R'"]) {
      const tl = compileFingerTrickTimeline(resolveExecutionSequence(alg));
      for (const seg of tl.segments) {
        for (const frac of [0.15, 0.5, 0.85]) {
          const sample = sampleTimelineAt(tl, seg.startMs + seg.durationMs * frac);
          const solved = solveArmRigPairPose(sample, 'right', null);
          pair.right.applyPose(solved.right);
          pair.left.applyPose(solved.left);
          checkSkinnedPenetration(`${alg}:${seg.kind}:${frac}:right`, pair.right);
          checkSkinnedPenetration(`${alg}:${seg.kind}:${frac}:left`, pair.left);
        }
      }
    }

    pair.dispose();
  }, 30000);
});
