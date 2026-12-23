import * as THREE from 'three';
import type {AnatomyFingerId} from '../../domain/handAnatomy';
import type {FingerId} from '../../types/fingerTricks';

export interface FingerJointAngles {
  /** Base knuckle bend inward toward palm (radians, >=0 curls inward) */
  mcpCurl: number;
  /** Base knuckle front/back splay along Z (radians) */
  mcpSplay: number;
  /** Proximal interphalangeal joint curl (radians) */
  pipCurl: number;
  /** Distal interphalangeal joint curl (radians) */
  dipCurl: number;
}

export interface ThumbJointAngles {
  /** CMC base twist/opposition around Y (radians) */
  cmcYaw: number;
  /** CMC elevation/spread around X (radians) */
  cmcPitch: number;
  /** CMC inward fold toward front face around Z (radians) */
  cmcRoll: number;
  /** MCP bend inward (radians) */
  mcpCurl: number;
  /** IP distal bend inward (radians) */
  ipCurl: number;
}

export interface SingleHandPose3D {
  /** Wrist pivot position in cube world coordinates (cube faces at ±1.5) */
  wristPos: [number, number, number];
  /** Wrist Euler rotation XYZ (radians) */
  wristRot: [number, number, number];
  /** Thumb articulated joint angles */
  thumb: ThumbJointAngles;
  /** Four fingers articulated joint angles */
  index: FingerJointAngles;
  middle: FingerJointAngles;
  ring: FingerJointAngles;
  pinky: FingerJointAngles;
}

export interface HandPairPose3D {
  right: SingleHandPose3D;
  left: SingleHandPose3D;
}

/**
 * Single source of truth for articulated hand bone anchors and segment lengths
 * shared by both procedural 3D geometry and the pure analytical IK solver.
 * Coordinates are in right-hand local space (palm faces -X, fingers +Y, thumb +Z).
 */
export interface FingerBoneSpec {
  id: Exclude<AnatomyFingerId, 'thumb'>;
  anchor: [number, number, number];
  proxLen: number;
  midLen: number;
  distLen: number;
  rBase: number;
  rMid: number;
  rTip: number;
  tipPadOffsetX: number;
  tipPadOffsetY: number;
}

export const HAND_RIG_DIMENSIONS = {
  palmHeight: 2.08,
  palmWidth: 1.98,
  palmDepth: 0.56,
  fingers: {
    index: {
      id: 'index',
      anchor: [0.02, 1.94, 0.66] as [number, number, number],
      proxLen: 0.96,
      midLen: 0.62,
      distLen: 0.52,
      rBase: 0.228,
      rMid: 0.198,
      rTip: 0.166,
      tipPadOffsetX: -0.095,
      tipPadOffsetY: 0.49,
    },
    middle: {
      id: 'middle',
      anchor: [0.0, 2.04, 0.2] as [number, number, number],
      proxLen: 1.06,
      midLen: 0.68,
      distLen: 0.55,
      rBase: 0.236,
      rMid: 0.205,
      rTip: 0.172,
      tipPadOffsetX: -0.098,
      tipPadOffsetY: 0.52,
    },
    ring: {
      id: 'ring',
      anchor: [0.02, 1.95, -0.26] as [number, number, number],
      proxLen: 0.98,
      midLen: 0.63,
      distLen: 0.52,
      rBase: 0.224,
      rMid: 0.194,
      rTip: 0.162,
      tipPadOffsetX: -0.092,
      tipPadOffsetY: 0.49,
    },
    pinky: {
      id: 'pinky',
      anchor: [0.05, 1.78, -0.7] as [number, number, number],
      proxLen: 0.78,
      midLen: 0.5,
      distLen: 0.44,
      rBase: 0.196,
      rMid: 0.17,
      rTip: 0.144,
      tipPadOffsetX: -0.082,
      tipPadOffsetY: 0.41,
    },
  } satisfies Record<Exclude<AnatomyFingerId, 'thumb'>, FingerBoneSpec>,
  thumb: {
    anchor: [-0.14, 0.7, 0.8] as [number, number, number],
    metaLen: 0.78,
    proxLen: 0.58,
    distLen: 0.52,
    rBase: 0.285,
    rMid: 0.242,
    rTip: 0.212,
    tipPadOffsetX: -0.115,
    tipPadOffsetY: 0.48,
  },
} as const;

export interface HandFingerRig {
  id: AnatomyFingerId;
  mcp: THREE.Group;
  pip: THREE.Group;
  dip: THREE.Group;
  tipAnchor: THREE.Object3D;
  proximalMats: THREE.MeshStandardMaterial[];
  distalMats: THREE.MeshStandardMaterial[];
}

export interface ArticulatedHandHandle {
  side: 'left' | 'right';
  root: THREE.Group;
  wristPivot: THREE.Group;
  palmGroup: THREE.Group;
  fingers: Record<AnatomyFingerId, HandFingerRig>;
  applyPose: (pose: SingleHandPose3D) => void;
  setHighlight: (
    activeFinger: FingerId | null,
    secondaryFinger: FingerId | undefined,
    strength: number,
    accentHex: string,
  ) => void;
  setOpacity: (opacity: number) => void;
  dispose: () => void;
}

interface ProceduralSkinTextures {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  nailAlbedo: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function createProceduralSkinTextures(): ProceduralSkinTextures {
  const size = 256;

  const albCanvas = document.createElement('canvas');
  albCanvas.width = size;
  albCanvas.height = size;
  const aCtx = albCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (aCtx && rCtx && bCtx) {
    // Warm neutral skin base with gentle organic vertical tone shift
    const baseGrad = aCtx.createLinearGradient(0, 0, 0, size);
    baseGrad.addColorStop(0.0, '#ddb394');
    baseGrad.addColorStop(0.5, '#e2baa0');
    baseGrad.addColorStop(1.0, '#d8ac8e');
    aCtx.fillStyle = baseGrad;
    aCtx.fillRect(0, 0, size, size);

    // Subtle subcutaneous warmth patches (natural rosy undertone)
    for (let i = 0; i < 48; i++) {
      const cx = hash2(i, 1.3) * size;
      const cy = hash2(i, 7.9) * size;
      const rad = 20 + hash2(i, 3.1) * 56;
      const warm = hash2(i, 9.2) > 0.42;
      const grad = aCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grad.addColorStop(0, warm ? 'rgba(214, 144, 118, 0.13)' : 'rgba(238, 210, 186, 0.11)');
      grad.addColorStop(1, 'rgba(224, 185, 158, 0)');
      aCtx.fillStyle = grad;
      aCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }

    // Natural matte dermal roughness range (~0.62 - 0.78) to avoid plastic glare
    rCtx.fillStyle = 'rgb(174, 174, 174)';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(128, 128, 128)';
    bCtx.fillRect(0, 0, size, size);

    // Fine organic micro-pores & dermal grain
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const n = hash2(x * 0.43, y * 0.39);
        const shade = Math.round((n - 0.5) * 12);
        if (Math.abs(shade) > 3) {
          aCtx.fillStyle = shade > 0 ? 'rgba(255,240,228,0.045)' : 'rgba(150,98,76,0.048)';
          aCtx.fillRect(x, y, 2, 2);
        }
        const rv = 160 + Math.round(n * 38);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x, y, 2, 2);
        const bv = 116 + Math.round(n * 24);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x, y, 2, 2);
      }
    }

    // Delicate transverse joint/skin crease lines
    bCtx.strokeStyle = 'rgba(88, 88, 88, 0.22)';
    bCtx.lineWidth = 1.1;
    for (let i = 0; i < 12; i++) {
      const y = (i / 12) * size + 6;
      bCtx.beginPath();
      bCtx.moveTo(0, y);
      bCtx.bezierCurveTo(
        size * 0.33,
        y + (hash2(i, 2.1) - 0.5) * 5,
        size * 0.66,
        y + (hash2(i, 5.4) - 0.5) * 5,
        size,
        y,
      );
      bCtx.stroke();
    }
  }

  // Nail albedo with soft pink bed, delicate lunula crescent, and translucent free edge
  const nailCanvas = document.createElement('canvas');
  nailCanvas.width = 128;
  nailCanvas.height = 128;
  const nCtx = nailCanvas.getContext('2d');
  if (nCtx) {
    const grad = nCtx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, '#f3ebe3');
    grad.addColorStop(0.16, '#edd0c4');
    grad.addColorStop(0.76, '#e2b5a4');
    grad.addColorStop(1.0, '#efdcd0');
    nCtx.fillStyle = grad;
    nCtx.fillRect(0, 0, 128, 128);
    const lunula = nCtx.createRadialGradient(64, 118, 4, 64, 118, 36);
    lunula.addColorStop(0, 'rgba(255, 250, 244, 0.62)');
    lunula.addColorStop(1, 'rgba(255, 250, 244, 0)');
    nCtx.fillStyle = lunula;
    nCtx.fillRect(0, 74, 128, 54);
  }

  const mkTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const albedo = mkTex(albCanvas, true);
  const roughness = mkTex(roughCanvas, false);
  const bump = mkTex(bumpCanvas, false);
  const nailAlbedo = new THREE.CanvasTexture(nailCanvas);
  nailAlbedo.colorSpace = THREE.SRGBColorSpace;
  nailAlbedo.needsUpdate = true;

  return {
    albedo,
    roughness,
    bump,
    nailAlbedo,
    dispose: () => {
      albedo.dispose();
      roughness.dispose();
      bump.dispose();
      nailAlbedo.dispose();
    },
  };
}

/**
 * Smooth organic phalanx with generous overlapping spherical joint hemispheres
 * and subtle fleshy mid-shaft fullness so bent joints transition cleanly without gaps.
 */
function createPhalanxGeometry(
  length: number,
  radiusBase: number,
  radiusTip: number,
  isDistal: boolean,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const capSteps = 7;

  // Slightly deeper overlapping base dome so flexing up to 100° never exposes a flat gap
  for (let i = 0; i <= capSteps; i++) {
    const a = -Math.PI * 0.5 + (i / capSteps) * (Math.PI * 0.5);
    const r = Math.max(0.004, Math.cos(a) * radiusBase);
    const y = Math.sin(a) * radiusBase * 0.96;
    pts.push(new THREE.Vector2(r, y));
  }

  // Organic contoured shaft: slight joint necking + gentle fleshy mid-phalanx belly + subtle condyle flare
  const midSteps = 10;
  for (let i = 1; i < midSteps; i++) {
    const t = i / midSteps;
    const baseR = radiusBase + (radiusTip - radiusBase) * t;
    const belly = Math.sin(t * Math.PI) * (radiusBase * 0.085);
    const condyleEnd = isDistal ? 0 : Math.pow(Math.max(0, t - 0.72) / 0.28, 2) * (radiusTip * 0.075);
    const condyleStart = Math.pow(Math.max(0, 0.24 - t) / 0.24, 2) * (radiusBase * 0.055);
    pts.push(new THREE.Vector2(Math.max(0.004, baseR + belly + condyleEnd + condyleStart), t * length));
  }

  // Rounded fleshy tip dome (elongated pad profile for distal phalanges)
  const tipCapScale = isDistal ? 1.18 : 0.96;
  for (let i = 0; i <= capSteps; i++) {
    const a = (i / capSteps) * (Math.PI * 0.5);
    const r = Math.max(0.002, Math.cos(a) * radiusTip);
    const y = length + Math.sin(a) * radiusTip * tipCapScale;
    pts.push(new THREE.Vector2(r, y));
  }

  const geo = new THREE.LatheGeometry(pts, 20);
  // Subtle natural dorso-palmar oval flattening
  geo.scale(0.91, 1, 1.07);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Higher-resolution sculpted human palm with rounded edges, smooth palmar cupping,
 * gentle metacarpal dorsal ridges, curved knuckle arch, and tapered wrist flare.
 */
function createSculptedPalmGeometry(sideSign: 1 | -1): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(
    HAND_RIG_DIMENSIONS.palmDepth,
    HAND_RIG_DIMENSIONS.palmHeight,
    HAND_RIG_DIMENSIONS.palmWidth,
    12,
    16,
    16,
  );
  const halfH = HAND_RIG_DIMENSIONS.palmHeight * 0.5;
  const halfW = HAND_RIG_DIMENSIONS.palmWidth * 0.5;
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i); // dorsal = +sideSign, palmar = -sideSign
    let y = pos.getY(i);
    let z = pos.getZ(i); // +radial (thumb), -ulnar (pinky)

    const yn = Math.max(0, Math.min(1, (y + halfH) / HAND_RIG_DIMENSIONS.palmHeight));
    const zn = Math.max(-1, Math.min(1, z / halfW));

    // Organic flare from slimmer oval wrist up to wide curved knuckle bridge
    const widthScale = 0.68 + 0.34 * Math.pow(yn, 0.62);
    z *= widthScale;

    // Anatomical knuckle bridge slope: middle highest, index/ring medium, pinky lowest
    const archDrop = -0.22 * (zn * zn) + (zn < 0 ? 0.19 * zn : -0.04 * zn);
    y += Math.pow(yn, 0.85) * archDrop;

    // Pillow-rounded organic cross-section (eliminates boxy palm sides & corners)
    const radialCurve = 1 - Math.pow(Math.abs(zn), 2.15) * 0.44;
    const topCurve = 1 - Math.pow(Math.max(0, yn - 0.7) / 0.3, 2) * 0.32;
    const botCurve = 1 - Math.pow(Math.max(0, 0.24 - yn) / 0.24, 2) * 0.24;
    const taper = (1.06 - 0.22 * yn) * radialCurve * topCurve * botCurve;
    x *= Math.max(0.42, taper);

    // Subtle palmar cupping (hollow toward cube) + gentle dorsal tendon ridges
    const cup = (1 - zn * zn) * Math.sin(yn * Math.PI) * 0.095;
    x += sideSign * cup;
    if (x * sideSign > 0.05) {
      const tendonWave = Math.cos(zn * Math.PI * 3.8) * 0.018 * Math.sin(yn * Math.PI) * yn;
      x += sideSign * tendonWave;
    }

    pos.setXYZ(i, x, y + halfH, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth continuous wrist-to-forearm loft bridging organically out of the palm base.
 */
function createWristForearmGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.56, 0.0),
    new THREE.Vector2(0.62, -0.18),
    new THREE.Vector2(0.57, -0.52),
    new THREE.Vector2(0.56, -0.84),
    new THREE.Vector2(0.58, -1.16),
    new THREE.Vector2(0.62, -1.48),
    new THREE.Vector2(0.64, -1.78),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.scale(0.62, 1, 1.18);
  geo.computeVertexNormals();
  return geo;
}

function createFingernailGeometry(width: number, length: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  geo.scale(0.052, length, width);
  geo.rotateZ(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shared factory creating sculpted, smoothly blended left and right articulated 3D hands
 * with zero external assets. Both hands share procedural skin/nail PBR textures and dispose cleanly.
 */
export function createHandPair3D(options?: {
  castShadow?: boolean;
  simplifiedMaterials?: boolean;
}): {
  right: ArticulatedHandHandle;
  left: ArticulatedHandHandle;
  setOpacity: (opacity: number) => void;
  dispose: () => void;
} {
  const sharedTextures = createProceduralSkinTextures();
  const castShadow = Boolean(options?.castShadow);
  const simplifiedMaterials = Boolean(options?.simplifiedMaterials);

  const buildHand = (side: 'left' | 'right'): ArticulatedHandHandle => {
    const sideSign: 1 | -1 = side === 'right' ? 1 : -1;
    const root = new THREE.Group();
    root.name = `hand-root-${side}`;

    const wristPivot = new THREE.Group();
    wristPivot.name = `hand-wrist-${side}`;
    root.add(wristPivot);

    const palmGroup = new THREE.Group();
    palmGroup.name = `hand-palm-${side}`;
    wristPivot.add(palmGroup);

    const disposablesGeo: THREE.BufferGeometry[] = [];
    const disposablesMat: THREE.Material[] = [];
    const allSkinMats: THREE.MeshStandardMaterial[] = [];
    const allNailMats: THREE.MeshStandardMaterial[] = [];
    const allCuffMats: THREE.MeshStandardMaterial[] = [];

    const makeSkinMat = (tint = '#e4bfa1', roughness = 0.68): THREE.MeshStandardMaterial => {
      const mat = simplifiedMaterials
        ? new THREE.MeshStandardMaterial({
            color: new THREE.Color(tint),
            map: sharedTextures.albedo,
            roughnessMap: sharedTextures.roughness,
            roughness,
            metalness: 0.0,
            emissive: new THREE.Color('#000000'),
            emissiveIntensity: 0,
          })
        : new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(tint),
            map: sharedTextures.albedo,
            roughnessMap: sharedTextures.roughness,
            bumpMap: sharedTextures.bump,
            bumpScale: 0.01,
            roughness,
            metalness: 0.0,
            sheen: 0.34,
            sheenRoughness: 0.72,
            sheenColor: new THREE.Color('#f4cbb4'),
            emissive: new THREE.Color('#000000'),
            emissiveIntensity: 0,
          });
      disposablesMat.push(mat);
      allSkinMats.push(mat);
      return mat;
    };

    const makeNailMat = (): THREE.MeshStandardMaterial => {
      const mat = simplifiedMaterials
        ? new THREE.MeshStandardMaterial({
            color: new THREE.Color('#f2dad0'),
            map: sharedTextures.nailAlbedo,
            roughness: 0.28,
            metalness: 0.02,
          })
        : new THREE.MeshPhysicalMaterial({
            color: new THREE.Color('#f2dad0'),
            map: sharedTextures.nailAlbedo,
            roughness: 0.24,
            metalness: 0.02,
            clearcoat: 0.45,
            clearcoatRoughness: 0.22,
          });
      disposablesMat.push(mat);
      allNailMats.push(mat);
      return mat;
    };

    const palmMat = makeSkinMat('#e3bda0', 0.68);
    const padMat = makeSkinMat('#ddb194', 0.72);
    const knuckleTint = '#e6c2a5';
    const tipTint = '#e4b89a';

    // 1. Continuous sculpted palm
    const palmGeo = createSculptedPalmGeometry(sideSign);
    disposablesGeo.push(palmGeo);
    const palmMesh = new THREE.Mesh(palmGeo, palmMat);
    palmMesh.castShadow = castShadow;
    palmMesh.receiveShadow = true;
    palmGroup.add(palmMesh);

    // 2. Blended thenar eminence (organic thumb muscle bridge enveloping thumb base)
    const thenarGeo = new THREE.SphereGeometry(0.48, 18, 14);
    thenarGeo.scale(0.56, 1.38, 0.92);
    disposablesGeo.push(thenarGeo);
    const thenarMesh = new THREE.Mesh(thenarGeo, padMat);
    thenarMesh.position.set(-sideSign * 0.14, 0.72, 0.56);
    thenarMesh.rotation.set(0.32, 0, sideSign * 0.14);
    thenarMesh.castShadow = castShadow;
    thenarMesh.receiveShadow = true;
    palmGroup.add(thenarMesh);

    // 3. Hypothenar pad (pinky side cushion)
    const hypoGeo = new THREE.SphereGeometry(0.4, 16, 12);
    hypoGeo.scale(0.52, 1.34, 0.68);
    disposablesGeo.push(hypoGeo);
    const hypoMesh = new THREE.Mesh(hypoGeo, padMat);
    hypoMesh.position.set(-sideSign * 0.1, 0.8, -0.62);
    hypoMesh.rotation.set(-0.08, 0, sideSign * 0.08);
    hypoMesh.castShadow = castShadow;
    hypoMesh.receiveShadow = true;
    palmGroup.add(hypoMesh);

    // 4. Rounded knuckle bridge cushion across MCP line (eliminates abrupt cylinder-on-slab junction)
    const bridgeGeo = new THREE.CapsuleGeometry(0.24, 1.36, 8, 16);
    bridgeGeo.rotateX(Math.PI * 0.5);
    bridgeGeo.scale(0.92, 0.96, 1.0);
    disposablesGeo.push(bridgeGeo);
    const bridgeMesh = new THREE.Mesh(bridgeGeo, palmMat);
    bridgeMesh.position.set(0.02, 1.9, -0.02);
    bridgeMesh.rotation.set(-0.09, 0, 0);
    bridgeMesh.castShadow = castShadow;
    bridgeMesh.receiveShadow = true;
    palmGroup.add(bridgeMesh);

    // 5. Smooth interdigital webbing fillets between adjacent finger bases
    const webGeo = new THREE.SphereGeometry(0.2, 12, 10);
    webGeo.scale(0.68, 1.25, 0.88);
    disposablesGeo.push(webGeo);
    const webPositions: Array<[number, number, number]> = [
      [0.01, 1.94, 0.43],
      [0.01, 1.96, -0.03],
      [0.03, 1.84, -0.48],
    ];
    for (const [wx, wy, wz] of webPositions) {
      const wm = new THREE.Mesh(webGeo, padMat);
      wm.position.set(wx, wy, wz);
      palmGroup.add(wm);
    }

    // 6. Seamless tapered wrist-to-forearm blend + tailored studio cuff with L/R piping
    const wristGeo = createWristForearmGeometry();
    disposablesGeo.push(wristGeo);
    const wristMesh = new THREE.Mesh(wristGeo, palmMat);
    wristMesh.position.set(0, 0.28, 0.0);
    wristMesh.castShadow = castShadow;
    wristMesh.receiveShadow = true;
    palmGroup.add(wristMesh);

    const cuffGeo = new THREE.CylinderGeometry(0.58, 0.65, 0.74, 24, 1, false);
    cuffGeo.scale(0.66, 1, 1.22);
    disposablesGeo.push(cuffGeo);
    const cuffMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(side === 'right' ? '#2e333c' : '#2c323b'),
      roughness: 0.88,
      metalness: 0.04,
    });
    disposablesMat.push(cuffMat);
    allCuffMats.push(cuffMat);
    const cuffMesh = new THREE.Mesh(cuffGeo, cuffMat);
    cuffMesh.position.set(0, -1.16, 0.0);
    cuffMesh.castShadow = castShadow;
    palmGroup.add(cuffMesh);

    const pipeGeo = new THREE.TorusGeometry(0.585, 0.032, 10, 28);
    pipeGeo.rotateX(Math.PI / 2);
    pipeGeo.scale(0.66, 1, 1.22);
    disposablesGeo.push(pipeGeo);
    const pipeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(side === 'right' ? '#d98a4a' : '#58a6d6'),
      roughness: 0.44,
      metalness: 0.16,
    });
    disposablesMat.push(pipeMat);
    allCuffMats.push(pipeMat);
    const pipeMesh = new THREE.Mesh(pipeGeo, pipeMat);
    pipeMesh.position.set(0, -0.79, 0.0);
    palmGroup.add(pipeMesh);

    // 7. Four seamlessly blended anatomical fingers driven from HAND_RIG_DIMENSIONS
    const fingers = {} as Record<AnatomyFingerId, HandFingerRig>;
    const jointSphereGeo = new THREE.SphereGeometry(1, 16, 12);
    disposablesGeo.push(jointSphereGeo);

    for (const fid of ['index', 'middle', 'ring', 'pinky'] as const) {
      const spec = HAND_RIG_DIMENSIONS.fingers[fid];
      const proxMat = makeSkinMat(knuckleTint, 0.66);
      const distMat = makeSkinMat(tipTint, 0.64);
      const nailMat = makeNailMat();

      const mcp = new THREE.Group();
      mcp.name = `${side}-${fid}-mcp`;
      mcp.position.set(spec.anchor[0], spec.anchor[1], spec.anchor[2]);
      palmGroup.add(mcp);

      // Soft blended MCP knuckle cushion
      const mcpJoint = new THREE.Mesh(jointSphereGeo, proxMat);
      mcpJoint.scale.set(spec.rBase * 0.96, spec.rBase * 0.94, spec.rBase * 1.05);
      mcpJoint.position.set(sideSign * 0.02, 0.0, 0);
      mcpJoint.castShadow = castShadow;
      mcp.add(mcpJoint);

      const proxGeo = createPhalanxGeometry(spec.proxLen, spec.rBase, spec.rMid, false);
      disposablesGeo.push(proxGeo);
      const proxMesh = new THREE.Mesh(proxGeo, proxMat);
      proxMesh.castShadow = castShadow;
      proxMesh.receiveShadow = true;
      mcp.add(proxMesh);

      const pip = new THREE.Group();
      pip.name = `${side}-${fid}-pip`;
      pip.position.set(0, spec.proxLen, 0);
      mcp.add(pip);

      // Subtle continuous PIP joint sleeve so full flick curl looks completely fleshy
      const pipJoint = new THREE.Mesh(jointSphereGeo, proxMat);
      pipJoint.scale.set(spec.rMid * 0.95, spec.rMid * 0.98, spec.rMid * 1.04);
      pip.add(pipJoint);

      const midGeo = createPhalanxGeometry(spec.midLen, spec.rMid, spec.rTip * 1.04, false);
      disposablesGeo.push(midGeo);
      const midMesh = new THREE.Mesh(midGeo, proxMat);
      midMesh.castShadow = castShadow;
      midMesh.receiveShadow = true;
      pip.add(midMesh);

      const dip = new THREE.Group();
      dip.name = `${side}-${fid}-dip`;
      dip.position.set(0, spec.midLen, 0);
      pip.add(dip);

      const dipJoint = new THREE.Mesh(jointSphereGeo, distMat);
      dipJoint.scale.set(spec.rTip * 0.95, spec.rTip * 0.96, spec.rTip * 1.02);
      dip.add(dipJoint);

      const distGeo = createPhalanxGeometry(spec.distLen, spec.rTip * 1.03, spec.rTip * 0.9, true);
      disposablesGeo.push(distGeo);
      const distMesh = new THREE.Mesh(distGeo, distMat);
      distMesh.castShadow = castShadow;
      distMesh.receiveShadow = true;
      dip.add(distMesh);

      // Flush dorsal fingernail plate
      const nailGeo = createFingernailGeometry(spec.rTip * 1.32, spec.distLen * 0.62);
      disposablesGeo.push(nailGeo);
      const nailMesh = new THREE.Mesh(nailGeo, nailMat);
      nailMesh.position.set(sideSign * spec.rTip * 0.72, spec.distLen * 0.64, 0);
      if (sideSign < 0) nailMesh.rotation.y = Math.PI;
      dip.add(nailMesh);

      const tipAnchor = new THREE.Object3D();
      tipAnchor.position.set(sideSign * spec.tipPadOffsetX, spec.tipPadOffsetY, 0);
      dip.add(tipAnchor);

      fingers[fid] = {
        id: fid,
        mcp,
        pip,
        dip,
        tipAnchor,
        proximalMats: [proxMat],
        distalMats: [distMat],
      };
    }

    // 8. Anatomical blended Thumb driven from HAND_RIG_DIMENSIONS
    const th = HAND_RIG_DIMENSIONS.thumb;
    const tProxMat = makeSkinMat(knuckleTint, 0.66);
    const tDistMat = makeSkinMat(tipTint, 0.64);
    const tNailMat = makeNailMat();

    const thumbMcp = new THREE.Group();
    thumbMcp.name = `${side}-thumb-cmc`;
    thumbMcp.position.set(sideSign * th.anchor[0], th.anchor[1], th.anchor[2]);
    palmGroup.add(thumbMcp);

    const tMetaGeo = createPhalanxGeometry(th.metaLen, th.rBase, th.rMid, false);
    disposablesGeo.push(tMetaGeo);
    const tMetaMesh = new THREE.Mesh(tMetaGeo, tProxMat);
    tMetaMesh.castShadow = castShadow;
    tMetaMesh.receiveShadow = true;
    thumbMcp.add(tMetaMesh);

    const thumbPip = new THREE.Group();
    thumbPip.name = `${side}-thumb-mcp`;
    thumbPip.position.set(0, th.metaLen, 0);
    thumbMcp.add(thumbPip);

    const tMcpJoint = new THREE.Mesh(jointSphereGeo, tProxMat);
    tMcpJoint.scale.set(th.rMid * 0.94, th.rMid * 0.96, th.rMid * 1.04);
    thumbPip.add(tMcpJoint);

    const tProxGeo = createPhalanxGeometry(th.proxLen, th.rMid, th.rTip * 1.04, false);
    disposablesGeo.push(tProxGeo);
    const tProxMesh = new THREE.Mesh(tProxGeo, tProxMat);
    tProxMesh.castShadow = castShadow;
    tProxMesh.receiveShadow = true;
    thumbPip.add(tProxMesh);

    const thumbDip = new THREE.Group();
    thumbDip.name = `${side}-thumb-ip`;
    thumbDip.position.set(0, th.proxLen, 0);
    thumbPip.add(thumbDip);

    const tIpJoint = new THREE.Mesh(jointSphereGeo, tDistMat);
    tIpJoint.scale.set(th.rTip * 0.94, th.rTip * 0.95, th.rTip * 1.02);
    thumbDip.add(tIpJoint);

    const tDistGeo = createPhalanxGeometry(th.distLen, th.rTip * 1.03, th.rTip * 0.9, true);
    disposablesGeo.push(tDistGeo);
    const tDistMesh = new THREE.Mesh(tDistGeo, tDistMat);
    tDistMesh.castShadow = castShadow;
    tDistMesh.receiveShadow = true;
    thumbDip.add(tDistMesh);

    const tNailGeo = createFingernailGeometry(th.rTip * 1.28, th.distLen * 0.62);
    disposablesGeo.push(tNailGeo);
    const tNailMesh = new THREE.Mesh(tNailGeo, tNailMat);
    tNailMesh.position.set(sideSign * th.rTip * 0.72, th.distLen * 0.62, 0);
    if (sideSign < 0) tNailMesh.rotation.y = Math.PI;
    thumbDip.add(tNailMesh);

    const tTipAnchor = new THREE.Object3D();
    tTipAnchor.position.set(sideSign * th.tipPadOffsetX, th.tipPadOffsetY, 0);
    thumbDip.add(tTipAnchor);

    fingers.thumb = {
      id: 'thumb',
      mcp: thumbMcp,
      pip: thumbPip,
      dip: thumbDip,
      tipAnchor: tTipAnchor,
      proximalMats: [tProxMat],
      distalMats: [tDistMat],
    };

    const accentColor = new THREE.Color();
    const zeroColor = new THREE.Color(0x000000);
    const allFingerIds: AnatomyFingerId[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

    const applyPose = (pose: SingleHandPose3D) => {
      wristPivot.position.set(pose.wristPos[0], pose.wristPos[1], pose.wristPos[2]);
      wristPivot.rotation.set(pose.wristRot[0], pose.wristRot[1], pose.wristRot[2], 'XYZ');

      fingers.thumb.mcp.rotation.set(pose.thumb.cmcPitch, pose.thumb.cmcYaw, sideSign * pose.thumb.cmcRoll, 'YXZ');
      fingers.thumb.pip.rotation.set(0, 0, sideSign * pose.thumb.mcpCurl);
      fingers.thumb.dip.rotation.set(0, 0, sideSign * pose.thumb.ipCurl);

      for (const fid of ['index', 'middle', 'ring', 'pinky'] as const) {
        const fPose = pose[fid];
        const rig = fingers[fid];
        rig.mcp.rotation.set(fPose.mcpSplay, 0, sideSign * fPose.mcpCurl, 'XZY');
        rig.pip.rotation.set(0, 0, sideSign * fPose.pipCurl);
        rig.dip.rotation.set(0, 0, sideSign * fPose.dipCurl);
      }
    };

    const setHighlight = (
      activeFinger: FingerId | null,
      secondaryFinger: FingerId | undefined,
      strength: number,
      accentHex: string,
    ) => {
      accentColor.set(accentHex);
      const s = Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 0));
      const wristHighlight = activeFinger === 'wrist' || activeFinger === 'forearm' ? s * 0.2 : 0;

      palmMat.emissive.copy(wristHighlight > 0.01 ? accentColor : zeroColor);
      palmMat.emissiveIntensity = wristHighlight;

      for (const fid of allFingerIds) {
        const rig = fingers[fid];
        const isPrimary = activeFinger === fid;
        const isSecondary = !isPrimary && secondaryFinger === fid;
        const distGlow = isPrimary ? s * 0.48 : isSecondary ? s * 0.28 : wristHighlight * 0.45;
        const proxGlow = isPrimary ? s * 0.16 : isSecondary ? s * 0.09 : wristHighlight * 0.3;

        for (const m of rig.distalMats) {
          m.emissive.copy(distGlow > 0.005 ? accentColor : zeroColor);
          m.emissiveIntensity = distGlow;
        }
        for (const m of rig.proximalMats) {
          m.emissive.copy(proxGlow > 0.005 ? accentColor : zeroColor);
          m.emissiveIntensity = proxGlow;
        }
      }
    };

    const setOpacity = (rawOpacity: number) => {
      const alpha = Math.max(0.18, Math.min(1, Number.isFinite(rawOpacity) ? rawOpacity : 1));
      const isTransparent = alpha < 0.995;
      // Keeping depthWrite = true prevents overlapping joint/knuckle spheres from double-blending
      // like X-ray bubbles when the user lowers opacity for D/M slice inspection.
      const writeDepth = true;

      const updateMat = (m: THREE.Material & {opacity: number}, targetAlpha: number) => {
        const flagChanged = m.transparent !== isTransparent || m.depthWrite !== writeDepth;
        m.opacity = targetAlpha;
        m.transparent = isTransparent;
        m.depthWrite = writeDepth;
        if (flagChanged) m.needsUpdate = true;
      };

      for (const m of allSkinMats) updateMat(m, alpha);
      for (const m of allNailMats) updateMat(m, alpha);
      for (const m of allCuffMats) updateMat(m, Math.min(1, alpha * (isTransparent ? 0.92 : 1)));
      root.traverse(obj => {
        if (obj instanceof THREE.Mesh) obj.renderOrder = isTransparent ? 2 : 0;
      });
    };

    const dispose = () => {
      for (const g of disposablesGeo) g.dispose();
      for (const m of disposablesMat) m.dispose();
    };

    return {
      side,
      root,
      wristPivot,
      palmGroup,
      fingers,
      applyPose,
      setHighlight,
      setOpacity,
      dispose,
    };
  };

  const right = buildHand('right');
  const left = buildHand('left');

  return {
    right,
    left,
    setOpacity: (opacity: number) => {
      right.setOpacity(opacity);
      left.setOpacity(opacity);
    },
    dispose: () => {
      right.dispose();
      left.dispose();
      sharedTextures.dispose();
    },
  };
}
