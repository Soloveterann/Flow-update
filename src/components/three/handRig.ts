import * as THREE from 'three';
import {
  FINGER_KEYS,
  HAND_BONE_DEFS,
  HAND_BONE_MAP,
  HAND_FINGER_SPECS,
  buildFingernailGeometry,
  buildForearmTubeGeometry,
  getFingerPalmarThickness,
  getFingerTipLocalOffset,
  getHandGeometry,
  type HandFingerKey,
  type HandRigSide,
} from './handGeometry';
import {CUBE_FACE_OFFSET} from '../../domain/motionProjection';
import {
  solveHandRigTargets,
  type HandRigFrameInput,
  type SingleHandTarget,
} from '../../domain/handPoseAdapter';

// --- Second-Order Damped Spring Solver (apekshik/procedural-arm-rig style) ---

export class SpringScalar {
  value: number;
  velocity = 0;

  constructor(initial = 0) {
    this.value = initial;
  }

  snap(target: number): void {
    this.value = target;
    this.velocity = 0;
  }

  step(target: number, dt: number, stiffness = 280, damping = 28): boolean {
    const safeDt = Math.min(0.05, Math.max(0.0005, dt));
    const force = (target - this.value) * stiffness - this.velocity * damping;
    this.velocity += force * safeDt;
    this.value += this.velocity * safeDt;
    if (Math.abs(target - this.value) < 0.0012 && Math.abs(this.velocity) < 0.008) {
      this.value = target;
      this.velocity = 0;
      return false;
    }
    return true;
  }
}

export class SpringVec3 {
  x: SpringScalar;
  y: SpringScalar;
  z: SpringScalar;

  constructor(x = 0, y = 0, z = 0) {
    this.x = new SpringScalar(x);
    this.y = new SpringScalar(y);
    this.z = new SpringScalar(z);
  }

  snap(tx: number, ty: number, tz: number): void {
    this.x.snap(tx);
    this.y.snap(ty);
    this.z.snap(tz);
  }

  step(tx: number, ty: number, tz: number, dt: number, stiffness = 260, damping = 27): boolean {
    const mx = this.x.step(tx, dt, stiffness, damping);
    const my = this.y.step(ty, dt, stiffness, damping);
    const mz = this.z.step(tz, dt, stiffness, damping);
    return mx || my || mz;
  }
}

interface HandShaderUniforms {
  uAccentColor: {value: THREE.Color};
  uActiveWeights0: {value: THREE.Vector4}; // thumb, index, middle, ring
  uActiveWeight1: {value: number}; // pinky
  uRimColor: {value: THREE.Color};
  uWarmTint: {value: THREE.Color};
}

interface ProceduralHandInstance {
  side: HandRigSide;
  root: THREE.Group;
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  handMesh: THREE.SkinnedMesh;
  forearmMesh: THREE.SkinnedMesh;
  nailMeshes: THREE.Mesh[];
  nailGeos: THREE.BufferGeometry[];
  forearmGeo: THREE.BufferGeometry;
  skinMat: THREE.MeshStandardMaterial;
  forearmMat: THREE.MeshStandardMaterial;
  nailMat: THREE.MeshPhysicalMaterial;
  uniforms: HandShaderUniforms;
  tipLocalOffsets: Record<HandFingerKey, THREE.Vector3>;
  wristPosSpring: SpringVec3;
  wristRotSpring: SpringVec3;
  fingerTargetSprings: Record<HandFingerKey, SpringVec3>;
  activeIntensitySpring: SpringScalar;
  secondaryIntensitySpring: SpringScalar;
  initialized: boolean;
}

const DEFAULT_ACCENT_HEX = '#10b981';
// Soft warm peach skin tones calibrated directly to IMG_7333
const LIGHT_SKIN_HEX = '#e7b394';
const DARK_SKIN_HEX = '#eec0a3';
const LIGHT_RIM_HEX = '#fff7f0';
const DARK_RIM_HEX = '#ffefe2';
const LIGHT_WARM_TINT = '#c9846d';
const DARK_WARM_TINT = '#d08d76';

// Pre-allocated scratch math objects (zero per-frame allocations)
const SCRATCH_COLOR = new THREE.Color();
const SCRATCH_PIVOT_QUAT = new THREE.Quaternion();
const SCRATCH_INV_PIVOT_QUAT = new THREE.Quaternion();
const SCRATCH_BASE_QUAT = new THREE.Quaternion();
const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'XYZ');
const SCRATCH_AXIS_X = new THREE.Vector3(1, 0, 0);
const SCRATCH_AXIS_Y = new THREE.Vector3(0, 1, 0);
const SCRATCH_AXIS_Z = new THREE.Vector3(0, 0, 1);
const SCRATCH_ROOT_POS = new THREE.Vector3();
const SCRATCH_WORLD_TARGET = new THREE.Vector3();
const SCRATCH_JOINT_POS = new THREE.Vector3();
const SCRATCH_TIP_POS = new THREE.Vector3();
const SCRATCH_TO_TIP = new THREE.Vector3();
const SCRATCH_TO_TARGET = new THREE.Vector3();
const SCRATCH_ROT_AXIS = new THREE.Vector3();
const SCRATCH_DELTA_QUAT = new THREE.Quaternion();
const SCRATCH_PARENT_WORLD_QUAT = new THREE.Quaternion();
const SCRATCH_WORLD_QUAT = new THREE.Quaternion();
const SCRATCH_SAVED_QUAT = new THREE.Quaternion();
const SCRATCH_CLAMP_EULER = new THREE.Euler(0, 0, 0, 'XYZ');
const SCRATCH_P0 = new THREE.Vector3();
const SCRATCH_P1 = new THREE.Vector3();
const SCRATCH_P2 = new THREE.Vector3();
const SCRATCH_P3 = new THREE.Vector3();
const SCRATCH_SAMPLE = new THREE.Vector3();

/**
 * Clean warm solid skin material using smooth 5-channel vertex weights (aFingerW0 / aFingerW1).
 * Zero jagged triangle cutoffs, zero blotchy nail masks, and zero muddy albedo mixing.
 */
function createSolidSkinMaterial(
  isDark: boolean,
  accentHex: string,
): {material: THREE.MeshStandardMaterial; uniforms: HandShaderUniforms} {
  const uniforms: HandShaderUniforms = {
    uAccentColor: {value: new THREE.Color(accentHex || DEFAULT_ACCENT_HEX)},
    uActiveWeights0: {value: new THREE.Vector4(0, 0, 0, 0)},
    uActiveWeight1: {value: 0},
    uRimColor: {value: new THREE.Color(isDark ? DARK_RIM_HEX : LIGHT_RIM_HEX)},
    uWarmTint: {value: new THREE.Color(isDark ? DARK_WARM_TINT : LIGHT_WARM_TINT)},
  };

  const material = new THREE.MeshStandardMaterial({
    color: isDark ? DARK_SKIN_HEX : LIGHT_SKIN_HEX,
    roughness: 0.62,
    metalness: 0.0,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
  });

  material.onBeforeCompile = shader => {
    shader.uniforms.uAccentColor = uniforms.uAccentColor;
    shader.uniforms.uActiveWeights0 = uniforms.uActiveWeights0;
    shader.uniforms.uActiveWeight1 = uniforms.uActiveWeight1;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uWarmTint = uniforms.uWarmTint;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aFingerW0;
attribute float aFingerW1;
attribute float aCreaseMask;
varying vec4 vFingerW0;
varying float vFingerW1;
varying float vCreaseMask;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFingerW0 = aFingerW0;
vFingerW1 = aFingerW1;
vCreaseMask = aCreaseMask;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uAccentColor;
uniform vec4 uActiveWeights0;
uniform float uActiveWeight1;
uniform vec3 uRimColor;
uniform vec3 uWarmTint;
varying vec4 vFingerW0;
varying float vFingerW1;
varying float vCreaseMask;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 handN = normalize(geometryNormal);
vec3 handV = normalize(geometryViewDir);
float handNdotV = clamp(abs(dot(handN, handV)), 0.0, 1.0);
float handFresnel = pow(1.0 - handNdotV, 2.4);
float handSubsurface = pow(1.0 - handNdotV, 1.55) * 0.28;

// Smooth multi-channel finger glow (zero aliasing seam, zero muddy olive darkening!)
float handActiveGlow = clamp(
  dot(vFingerW0, uActiveWeights0) + vFingerW1 * uActiveWeight1,
  0.0,
  1.0
);

// Gentle warm pink-rose subsurface scatter & soft anatomical joint creases
outgoingLight = mix(outgoingLight, uWarmTint, handSubsurface * 0.36);
outgoingLight = mix(outgoingLight, outgoingLight * 0.80 + vec3(0.05, 0.02, 0.015), clamp(vCreaseMask, 0.0, 1.0) * 0.38);
// Soft studio fill rim so back & side angles stay naturally sculpted like IMG_7333
outgoingLight = mix(outgoingLight, uRimColor, handFresnel * 0.22);
// Clean restrained accent rim/glow only on active turning finger
vec3 cleanGlow = mix(uAccentColor, uRimColor, 0.32);
outgoingLight += cleanGlow * handActiveGlow * (0.14 + 0.30 * handFresnel);

#include <opaque_fragment>`,
      );
  };

  material.customProgramCacheKey = () => 'procedural-arm-rig-skin-v6';
  return {material, uniforms};
}

function createForearmMaterial(isDark: boolean): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: isDark ? DARK_SKIN_HEX : LIGHT_SKIN_HEX,
    roughness: 0.62,
    metalness: 0.0,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
  });

  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aFadeAlpha;
varying float vFadeAlpha;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFadeAlpha = aFadeAlpha;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vFadeAlpha;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `diffuseColor.a = vFadeAlpha;
#include <opaque_fragment>`,
      );
  };

  material.customProgramCacheKey = () => 'procedural-arm-rig-forearm-v2';
  return material;
}

function createNailMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: '#f2d3ca',
    roughness: 0.28,
    metalness: 0.0,
    clearcoat: 0.65,
    clearcoatRoughness: 0.22,
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide,
  });
}

function buildHandSkeleton(side: HandRigSide): {bones: THREE.Bone[]; rootBone: THREE.Bone; skeleton: THREE.Skeleton} {
  const mirrorX = side === 'left' ? -1 : 1;
  const bones: THREE.Bone[] = HAND_BONE_DEFS.map(def => {
    const bone = new THREE.Bone();
    bone.name = `${side}_${def.name}`;
    return bone;
  });

  for (let i = 0; i < HAND_BONE_DEFS.length; i++) {
    const def = HAND_BONE_DEFS[i];
    const bone = bones[i];
    if (def.parent < 0) {
      bone.position.set(def.restPos[0] * mirrorX, def.restPos[1], def.restPos[2]);
    } else {
      const parentDef = HAND_BONE_DEFS[def.parent];
      bone.position.set(
        (def.restPos[0] - parentDef.restPos[0]) * mirrorX,
        def.restPos[1] - parentDef.restPos[1],
        def.restPos[2] - parentDef.restPos[2],
      );
      bones[def.parent].add(bone);
    }
  }

  bones[0].updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  return {bones, rootBone: bones[0], skeleton};
}

/**
 * Mounts 5 separate curved 3D fingernail plates rigidly onto each distal bone (j2),
 * oriented cleanly along the dorsal surface so they stay razor-sharp from every angle.
 */
function attachFingernails(
  side: HandRigSide,
  bones: THREE.Bone[],
  nailMat: THREE.MeshPhysicalMaterial,
): {meshes: THREE.Mesh[]; geos: THREE.BufferGeometry[]} {
  const mirrorX = side === 'left' ? -1 : 1;
  const meshes: THREE.Mesh[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const upY = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  for (const key of FINGER_KEYS) {
    const spec = HAND_FINGER_SPECS[key];
    const [w, l, t] = spec.nailSize;
    const geo = buildFingernailGeometry(w, l, t);
    geos.push(geo);

    const mesh = new THREE.Mesh(geo, nailMat);
    mesh.name = `hand_nail_${side}_${key}`;
    mesh.renderOrder = 3;

    // Position centered ~58% along the distal phalanx (j2 -> tip), lifted cleanly onto dorsal (+Z) surface
    const dx = (spec.tip[0] - spec.mid2[0]) * mirrorX;
    const dy = spec.tip[1] - spec.mid2[1];
    const dz = spec.tip[2] - spec.mid2[2];
    const dLen = Math.hypot(dx, dy, dz) || 1;
    dir.set(dx / dLen, dy / dLen, dz / dLen);
    quat.setFromUnitVectors(upY, dir);
    mesh.quaternion.copy(quat);

    const u = key === 'thumb' ? 0.56 : 0.62;
    const surfR = getFingerPalmarThickness(key, 2, u);
    mesh.position.set(
      dx * u,
      dy * u,
      dz * u + surfR - t * 0.65,
    );

    bones[HAND_BONE_MAP.fingers[key].j2].add(mesh);
    meshes.push(mesh);
  }

  return {meshes, geos};
}

function createProceduralHand(side: HandRigSide): ProceduralHandInstance {
  const handGeo = getHandGeometry(side);
  const forearmGeo = buildForearmTubeGeometry();
  const {bones, rootBone, skeleton} = buildHandSkeleton(side);

  const root = new THREE.Group();
  root.name = `procedural_hand_${side}`;
  root.add(rootBone);

  // 1) Pure fine SDF hand + wrist collar (100% solid opaque, realistic occlusion)
  const {material: skinMat, uniforms} = createSolidSkinMaterial(true, DEFAULT_ACCENT_HEX);
  const handMesh = new THREE.SkinnedMesh(handGeo, skinMat);
  handMesh.name = `hand_skin_${side}`;
  handMesh.renderOrder = 2;
  handMesh.frustumCulled = false;
  handMesh.bind(skeleton);
  root.add(handMesh);

  // 2) Separate smooth weighted elliptical forearm tube spanning 3 twist bones
  const forearmMat = createForearmMaterial(true);
  const forearmMesh = new THREE.SkinnedMesh(forearmGeo, forearmMat);
  forearmMesh.name = `hand_forearm_${side}`;
  forearmMesh.renderOrder = 1;
  forearmMesh.frustumCulled = false;
  forearmMesh.bind(skeleton);
  root.add(forearmMesh);

  // 3) 5 separate curved 3D fingernail plates mounted cleanly on distal bones
  const nailMat = createNailMaterial();
  const {meshes: nailMeshes, geos: nailGeos} = attachFingernails(side, bones, nailMat);

  const tipLocalOffsets = {} as Record<HandFingerKey, THREE.Vector3>;
  const fingerTargetSprings = {} as Record<HandFingerKey, SpringVec3>;
  for (const key of FINGER_KEYS) {
    const off = getFingerTipLocalOffset(key, side);
    tipLocalOffsets[key] = new THREE.Vector3(off[0], off[1], off[2]);
    fingerTargetSprings[key] = new SpringVec3(side === 'right' ? 1.5 : -1.5, 0, key === 'thumb' ? 1.73 : -1.0);
  }

  return {
    side,
    root,
    bones,
    skeleton,
    handMesh,
    forearmMesh,
    nailMeshes,
    nailGeos,
    forearmGeo,
    skinMat,
    forearmMat,
    nailMat,
    uniforms,
    tipLocalOffsets,
    wristPosSpring: new SpringVec3(side === 'right' ? 3.84 : -3.84, -1.74, 1.56),
    wristRotSpring: new SpringVec3(
      -0.74,
      side === 'right' ? 0.50 : -0.50,
      side === 'right' ? 0.34 : -0.34,
    ),
    fingerTargetSprings,
    activeIntensitySpring: new SpringScalar(0),
    secondaryIntensitySpring: new SpringScalar(0),
    initialized: false,
  };
}

/**
 * Signed distance from a point to the axis-aligned Rubik's Cube box [-half, +half]^3.
 */
function boxPenetrationDepth(pt: THREE.Vector3, margin: number): number {
  const half = CUBE_FACE_OFFSET + margin;
  const dx = Math.abs(pt.x) - half;
  const dy = Math.abs(pt.y) - half;
  const dz = Math.abs(pt.z) - half;
  return Math.max(dx, dy, dz);
}

/**
 * Capsule-vs-cube clearance test across all 3 phalanx segments using flattened palmar half-thickness.
 */
function computeFingerChainClearance(
  hand: ProceduralHandInstance,
  key: HandFingerKey,
  invPivotQuat: THREE.Quaternion | null,
): number {
  const bm = HAND_BONE_MAP.fingers[key];
  hand.bones[bm.j0].getWorldPosition(SCRATCH_P0);
  hand.bones[bm.j1].getWorldPosition(SCRATCH_P1);
  hand.bones[bm.j2].getWorldPosition(SCRATCH_P2);
  SCRATCH_P3.copy(hand.tipLocalOffsets[key]).applyMatrix4(hand.bones[bm.j2].matrixWorld);

  if (invPivotQuat) {
    SCRATCH_P0.applyQuaternion(invPivotQuat);
    SCRATCH_P1.applyQuaternion(invPivotQuat);
    SCRATCH_P2.applyQuaternion(invPivotQuat);
    SCRATCH_P3.applyQuaternion(invPivotQuat);
  }

  let worst = Infinity;
  const pts = [SCRATCH_P0, SCRATCH_P1, SCRATCH_P2, SCRATCH_P3];
  for (let s = 0; s < 3; s++) {
    const a = pts[s];
    const b = pts[s + 1];
    for (let k = 1; k <= 4; k++) {
      const t = k * 0.25;
      SCRATCH_SAMPLE.lerpVectors(a, b, t);
      const padHalfThick = getFingerPalmarThickness(key, s, t);
      const clearance = boxPenetrationDepth(SCRATCH_SAMPLE, padHalfThick * 0.90);
      if (clearance < worst) worst = clearance;
    }
  }
  return worst;
}

/**
 * Knuckle-first capsule-wrap solver adapted from apekshik/procedural-arm-rig:
 *  1. Starts each finger in its graceful natural open C-arch resting pose.
 *  2. Closes knuckle-first (MCP -> PIP -> DIP) toward the sticker target with capsule-vs-cube
 *     collision guarding at every step (no backward hyper-extension or pinched corners).
 *  3. Updates half-angle helper bones at 0.5x primary rotation to preserve full rounded knuckles.
 */
function solveFingerCapsuleWrap(
  hand: ProceduralHandInstance,
  key: HandFingerKey,
  worldTarget: THREE.Vector3,
  curlSeed: number,
  splaySeed: number,
  invPivotQuat: THREE.Quaternion | null,
): void {
  const bm = HAND_BONE_MAP.fingers[key];
  const j0 = hand.bones[bm.j0];
  const j1 = hand.bones[bm.j1];
  const j2 = hand.bones[bm.j2];
  const tipOffset = hand.tipLocalOffsets[key];
  const isThumb = key === 'thumb';
  const mirrorSign = hand.side === 'left' ? -1 : 1;

  // Natural open C-arch starting curve
  if (isThumb) {
    j0.rotation.set(0.05, 0.08 * mirrorSign, -splaySeed * 0.16 * mirrorSign);
    j1.rotation.set(-0.18, 0, 0);
    j2.rotation.set(-0.16, 0, 0);
  } else {
    j0.rotation.set(-Math.min(0.22, Math.max(0.06, curlSeed * 0.34)), 0, -splaySeed * mirrorSign);
    j1.rotation.set(-0.36, 0, 0);
    j2.rotation.set(-0.24, 0, 0);
  }
  j0.updateMatrixWorld(true);

  for (let lift = 0; lift < 12; lift++) {
    if (computeFingerChainClearance(hand, key, invPivotQuat) >= 0) break;
    if (isThumb) {
      j0.rotation.x -= 0.09;
    } else {
      j0.rotation.x += 0.09;
    }
    j0.updateMatrixWorld(true);
  }

  // Knuckle-first closing passes (MCP -> PIP -> DIP, just like procedural-arm-rig!)
  const chain = [j0, j1, j2];
  const maxPasses = 12;

  for (let pass = 0; pass < maxPasses; pass++) {
    SCRATCH_TIP_POS.copy(tipOffset).applyMatrix4(j2.matrixWorld);
    if (SCRATCH_TIP_POS.distanceToSquared(worldTarget) < 0.0006) break;

    for (let ci = 0; ci < chain.length; ci++) {
      const bone = chain[ci];
      const isBase = ci === 0;
      bone.getWorldPosition(SCRATCH_JOINT_POS);
      SCRATCH_TIP_POS.copy(tipOffset).applyMatrix4(j2.matrixWorld);

      SCRATCH_TO_TIP.subVectors(SCRATCH_TIP_POS, SCRATCH_JOINT_POS);
      SCRATCH_TO_TARGET.subVectors(worldTarget, SCRATCH_JOINT_POS);

      const lenA = SCRATCH_TO_TIP.length();
      const lenB = SCRATCH_TO_TARGET.length();
      if (lenA < 1e-4 || lenB < 1e-4) continue;

      SCRATCH_TO_TIP.multiplyScalar(1 / lenA);
      SCRATCH_TO_TARGET.multiplyScalar(1 / lenB);

      const dot = Math.max(-1, Math.min(1, SCRATCH_TO_TIP.dot(SCRATCH_TO_TARGET)));
      if (dot > 0.9996) continue;

      // Gentler per-pass steps at base knuckle produce natural rounded human C-curves
      const maxStep = isBase ? 0.36 : 0.48;
      const fullAngle = Math.min(maxStep, Math.acos(dot));
      SCRATCH_ROT_AXIS.crossVectors(SCRATCH_TO_TIP, SCRATCH_TO_TARGET);
      if (SCRATCH_ROT_AXIS.lengthSq() < 1e-7) continue;
      SCRATCH_ROT_AXIS.normalize();

      SCRATCH_SAVED_QUAT.copy(bone.quaternion);
      bone.getWorldQuaternion(SCRATCH_WORLD_QUAT);
      const hasParent = Boolean(bone.parent);
      if (hasParent) {
        bone.parent!.getWorldQuaternion(SCRATCH_PARENT_WORLD_QUAT);
        SCRATCH_PARENT_WORLD_QUAT.invert();
      }

      const prevClearance = computeFingerChainClearance(hand, key, invPivotQuat);

      let accepted = false;
      for (const scale of [1, 0.5, 0.25]) {
        SCRATCH_DELTA_QUAT.setFromAxisAngle(SCRATCH_ROT_AXIS, fullAngle * scale);
        bone.quaternion.copy(SCRATCH_SAVED_QUAT);
        bone.updateMatrixWorld(true);
        bone.getWorldQuaternion(SCRATCH_WORLD_QUAT);
        SCRATCH_WORLD_QUAT.premultiply(SCRATCH_DELTA_QUAT);

        if (hasParent) {
          bone.quaternion.multiplyQuaternions(SCRATCH_PARENT_WORLD_QUAT, SCRATCH_WORLD_QUAT);
        } else {
          bone.quaternion.copy(SCRATCH_WORLD_QUAT);
        }

        SCRATCH_CLAMP_EULER.setFromQuaternion(bone.quaternion, 'XYZ');
        if (isThumb) {
          SCRATCH_CLAMP_EULER.x = Math.max(-1.35, Math.min(0.68, SCRATCH_CLAMP_EULER.x));
          SCRATCH_CLAMP_EULER.y = Math.max(-0.95, Math.min(0.95, SCRATCH_CLAMP_EULER.y));
          SCRATCH_CLAMP_EULER.z = Math.max(-0.78, Math.min(0.78, SCRATCH_CLAMP_EULER.z));
        } else {
          const minX = ci === 1 ? -1.68 : -1.45;
          const limZ = isBase ? 0.42 : 0.02;
          SCRATCH_CLAMP_EULER.x = Math.max(minX, Math.min(0.32, SCRATCH_CLAMP_EULER.x));
          SCRATCH_CLAMP_EULER.y = 0;
          SCRATCH_CLAMP_EULER.z = Math.max(-limZ, Math.min(limZ, SCRATCH_CLAMP_EULER.z));
        }
        bone.quaternion.setFromEuler(SCRATCH_CLAMP_EULER);
        bone.updateMatrixWorld(true);

        const nextClearance = computeFingerChainClearance(hand, key, invPivotQuat);
        if (nextClearance >= 0 || nextClearance >= prevClearance - 0.002) {
          accepted = true;
          break;
        }
      }

      if (!accepted) {
        bone.quaternion.copy(SCRATCH_SAVED_QUAT);
        bone.updateMatrixWorld(true);
      }
    }
  }

  // Strict final capsule safety sweep
  for (let guard = 0; guard < 26; guard++) {
    if (computeFingerChainClearance(hand, key, invPivotQuat) >= 0) break;
    if (isThumb) {
      if (guard % 2 === 0) j0.rotation.x = Math.max(-1.35, j0.rotation.x - 0.08);
      else j1.rotation.x = Math.max(-1.35, j1.rotation.x - 0.08);
    } else if (guard % 2 === 0) {
      j0.rotation.x = Math.min(0.50, j0.rotation.x + 0.08);
    } else {
      j1.rotation.x = Math.min(0.20, j1.rotation.x + 0.08);
    }
    j0.updateMatrixWorld(true);
  }

  // Volume-preserving half-angle helper bones
  for (const hIdx of bm.helpers) {
    const def = HAND_BONE_DEFS[hIdx];
    if (def.tracksBone === undefined) continue;
    const primary = hand.bones[def.tracksBone];
    const helper = hand.bones[hIdx];
    helper.rotation.set(
      primary.rotation.x * 0.5,
      primary.rotation.y * 0.5,
      primary.rotation.z * 0.5,
    );
  }
}

function getPivotAxisVec(axis: 'x' | 'y' | 'z'): THREE.Vector3 {
  if (axis === 'x') return SCRATCH_AXIS_X;
  if (axis === 'y') return SCRATCH_AXIS_Y;
  return SCRATCH_AXIS_Z;
}

function updateActiveWeightUniforms(hand: ProceduralHandInstance, target: SingleHandTarget): void {
  const weights = [0, 0, 0, 0, 0];
  const p = target.activeFingerIndex;
  const s = target.secondaryFingerIndex;
  if (p >= 1 && p <= 5) {
    weights[p - 1] = Math.max(weights[p - 1], hand.activeIntensitySpring.value);
  }
  if (s >= 1 && s <= 5) {
    weights[s - 1] = Math.max(weights[s - 1], hand.secondaryIntensitySpring.value);
  }
  hand.uniforms.uActiveWeights0.value.set(weights[0], weights[1], weights[2], weights[3]);
  hand.uniforms.uActiveWeight1.value = weights[4];
}

function applySingleHandPose(
  hand: ProceduralHandInstance,
  target: SingleHandTarget,
  dt: number,
  snap: boolean,
): boolean {
  let moving = false;

  if (!hand.initialized || snap) {
    hand.wristPosSpring.snap(target.wristPos[0], target.wristPos[1], target.wristPos[2]);
    hand.wristRotSpring.snap(target.wristRot[0], target.wristRot[1], target.wristRot[2]);
    for (const key of FINGER_KEYS) {
      const pt = target.fingerTargets[key];
      hand.fingerTargetSprings[key].snap(pt[0], pt[1], pt[2]);
    }
    hand.activeIntensitySpring.snap(target.activeIntensity);
    hand.secondaryIntensitySpring.snap(target.secondaryIntensity);
    hand.initialized = true;
  } else {
    moving =
      hand.wristPosSpring.step(target.wristPos[0], target.wristPos[1], target.wristPos[2], dt, 260, 28) ||
      moving;
    moving =
      hand.wristRotSpring.step(target.wristRot[0], target.wristRot[1], target.wristRot[2], dt, 260, 28) ||
      moving;
    for (const key of FINGER_KEYS) {
      const pt = target.fingerTargets[key];
      moving = hand.fingerTargetSprings[key].step(pt[0], pt[1], pt[2], dt, 340, 30) || moving;
    }
    moving = hand.activeIntensitySpring.step(target.activeIntensity, dt, 260, 26) || moving;
    moving = hand.secondaryIntensitySpring.step(target.secondaryIntensity, dt, 260, 26) || moving;
  }

  // Distribute subtle forearm twist smoothly across the 3 twist bones (zero pinched wrists!)
  const sideSign = hand.side === 'right' ? 1 : -1;
  const rollDelta = hand.wristRotSpring.y.value - sideSign * 0.50;
  const twistAngle = Math.max(-0.55, Math.min(0.55, rollDelta * 0.72));
  hand.bones[HAND_BONE_MAP.forearm0].rotation.set(0, 0, 0);
  hand.bones[HAND_BONE_MAP.forearm1].rotation.set(0, twistAngle * 0.33, 0);
  hand.bones[HAND_BONE_MAP.forearm2].rotation.set(0, twistAngle * 0.33, 0);
  hand.bones[HAND_BONE_MAP.wrist].rotation.set(0, twistAngle * 0.34, 0);

  // Keep broad palm base cleanly outside cube side faces
  const minPalmX = CUBE_FACE_OFFSET + 1.05;
  const safeX = sideSign * Math.max(Math.abs(hand.wristPosSpring.x.value), minPalmX);
  SCRATCH_ROOT_POS.set(safeX, hand.wristPosSpring.y.value, hand.wristPosSpring.z.value);

  SCRATCH_EULER.set(
    hand.wristRotSpring.x.value,
    hand.wristRotSpring.y.value - twistAngle,
    hand.wristRotSpring.z.value,
    'XYZ',
  );
  SCRATCH_BASE_QUAT.setFromEuler(SCRATCH_EULER);

  let invPivotQuat: THREE.Quaternion | null = null;
  if (target.layerLock) {
    SCRATCH_PIVOT_QUAT.setFromAxisAngle(getPivotAxisVec(target.layerLock.axis), target.layerLock.rad);
    SCRATCH_INV_PIVOT_QUAT.copy(SCRATCH_PIVOT_QUAT).invert();
    invPivotQuat = SCRATCH_INV_PIVOT_QUAT;
    SCRATCH_ROOT_POS.applyQuaternion(SCRATCH_PIVOT_QUAT);
    SCRATCH_BASE_QUAT.premultiply(SCRATCH_PIVOT_QUAT);
  }

  hand.root.position.copy(SCRATCH_ROOT_POS);
  hand.root.quaternion.copy(SCRATCH_BASE_QUAT);
  hand.root.updateMatrixWorld(true);

  for (const key of FINGER_KEYS) {
    const sp = hand.fingerTargetSprings[key];
    SCRATCH_WORLD_TARGET.set(sp.x.value, sp.y.value, sp.z.value);
    if (target.layerLock) {
      SCRATCH_WORLD_TARGET.applyQuaternion(SCRATCH_PIVOT_QUAT);
    }
    const hint = target.fingers[key];
    solveFingerCapsuleWrap(hand, key, SCRATCH_WORLD_TARGET, hint.curl, hint.splay, invPivotQuat);
  }

  updateActiveWeightUniforms(hand, target);
  return moving;
}

/**
 * Manages both procedural solid 3D hands (adapted from apekshik/procedural-arm-rig)
 * mounted inside the Rubik's Cube scene. Zero per-frame allocations.
 */
export class ProceduralHandsController {
  readonly group: THREE.Group;
  private readonly right: ProceduralHandInstance;
  private readonly left: ProceduralHandInstance;
  private lastAccent = '';
  private lastIsDark: boolean | null = null;
  private disposed = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'procedural_hands_root';
    this.right = createProceduralHand('right');
    this.left = createProceduralHand('left');
    this.group.add(this.right.root);
    this.group.add(this.left.root);
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  private syncTheme(accentHex: string, isDark: boolean): void {
    if (accentHex && accentHex !== this.lastAccent) {
      this.lastAccent = accentHex;
      try {
        SCRATCH_COLOR.set(accentHex);
      } catch {
        SCRATCH_COLOR.set(DEFAULT_ACCENT_HEX);
      }
      this.right.uniforms.uAccentColor.value.copy(SCRATCH_COLOR);
      this.left.uniforms.uAccentColor.value.copy(SCRATCH_COLOR);
    }

    if (this.lastIsDark !== isDark) {
      this.lastIsDark = isDark;
      const skinHex = isDark ? DARK_SKIN_HEX : LIGHT_SKIN_HEX;
      const rimHex = isDark ? DARK_RIM_HEX : LIGHT_RIM_HEX;
      const warmHex = isDark ? DARK_WARM_TINT : LIGHT_WARM_TINT;

      for (const h of [this.right, this.left]) {
        h.skinMat.color.set(skinHex);
        h.forearmMat.color.set(skinHex);
        h.uniforms.uRimColor.value.set(rimHex);
        h.uniforms.uWarmTint.value.set(warmHex);
      }
    }
  }

  update(input: HandRigFrameInput | null, dt: number, reducedMotion: boolean): boolean {
    if (this.disposed) return false;
    if (!input || !input.handsVisible) {
      this.group.visible = false;
      return false;
    }

    this.group.visible = true;
    this.syncTheme(input.accentColor, input.isDark);

    const targets = solveHandRigTargets(input);
    const snap = reducedMotion || !input.enhancedRealism;
    const rightMoving = applySingleHandPose(this.right, targets.right, dt, snap);
    const leftMoving = applySingleHandPose(this.left, targets.left, dt, snap);
    return rightMoving || leftMoving;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const h of [this.right, this.left]) {
      h.skeleton.dispose();
      h.forearmGeo.dispose();
      for (const g of h.nailGeos) g.dispose();
      h.forearmMat.dispose();
      h.nailMat.dispose();
      h.skinMat.dispose();
    }
  }
}
