import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {FACES} from '../../data/slots';
import {gridToStickerKey, resolveStickerVisual, type CubeStickerMap} from '../../domain/cube';
import type {CrossColor, CubeStyle, FaceId, MaskingMode, SlotName} from '../../types';

let cachedSoftwareGl: boolean | null = null;

export function isSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const param = dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 20.48, 128, 128, 122.88);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a high-contrast dark-room softbox reflection cubemap so glossy clearcoat
 * speedcube tiles catch crisp white specular streaks WITHOUT milky all-white glare washout.
 */
export function createStudioSoftboxEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#07090e');

  const disposables: Array<{dispose: () => void}> = [];
  const addPanel = (
    w: number,
    h: number,
    colorHex: number,
    intensity: number,
    pos: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0],
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const col = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({color: col, side: THREE.DoubleSide});
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  // Tight overhead key softbox strip (creates sleek glossy highlight ribbons)
  addPanel(7.5, 1.9, 0xffffff, 4.2, [4.2, 8.2, 5.5]);
  // Crisp front-right vertical edge accent strip
  addPanel(1.3, 6.2, 0xe8f1ff, 2.8, [9.0, 2.2, 3.8]);
  // Narrow back-left warm rim strip for silhouette separation
  addPanel(1.8, 5.4, 0xfff5e0, 2.2, [-8.5, 3.4, -4.5]);
  // Subtle cool low fill band so lower beveled faces retain crisp dark molding detail
  addPanel(10.0, 1.8, 0x64748b, 0.9, [0, -7.5, 5.0]);
  // Tight diagonal zenith glint strip
  addPanel(4.2, 0.9, 0xffffff, 3.4, [-3.0, 9.2, -1.5]);

  const target = pmrem.fromScene(envScene, 0.02);
  for (const d of disposables) d.dispose();
  pmrem.dispose();
  return target;
}

function getFlatCornerRadii(rw: number, cl: number): [number, number, number, number] {
  const edgeRadius = 0.4;
  const centerRadius = 0.14;
  if (rw === 1 && cl === 1) return [0.24, 0.24, 0.24, 0.24];
  const r: [number, number, number, number] = [0, 0, 0, 0];
  if (rw === 1 || cl === 1) {
    if (rw === 0) {
      r[2] = edgeRadius;
      r[3] = edgeRadius;
    } else if (rw === 2) {
      r[0] = edgeRadius;
      r[1] = edgeRadius;
    } else if (cl === 0) {
      r[1] = edgeRadius;
      r[2] = edgeRadius;
    } else {
      r[0] = edgeRadius;
      r[3] = edgeRadius;
    }
  } else if (rw === 0 && cl === 0) {
    r[2] = centerRadius;
  } else if (rw === 0 && cl === 2) {
    r[3] = centerRadius;
  } else if (rw === 2 && cl === 0) {
    r[1] = centerRadius;
  } else {
    r[0] = centerRadius;
  }
  return r;
}

function buildRoundedContour(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radii: [number, number, number, number],
  active: [number, number, number, number],
  segs = 10,
): Array<{x: number; y: number}> {
  const pts: Array<{x: number; y: number}> = [];
  const arc = (
    cx: number,
    cy: number,
    rad: number,
    act: number,
    startAng: number,
    endAng: number,
    fx: number,
    fy: number,
  ) => {
    if (act <= 0) {
      pts.push({x: fx, y: fy});
    } else {
      for (let i = 0; i <= segs; i++) {
        const ang = startAng + ((endAng - startAng) * i) / segs;
        pts.push({x: cx + rad * Math.cos(ang), y: cy + rad * Math.sin(ang)});
      }
    }
  };
  const [tl, tr, br, bl] = radii;
  const [aTl, aTr, aBr, aBl] = active;
  arc(x0 + tl, y1 - tl, tl, aTl, 0.5 * Math.PI, Math.PI, x0, y1);
  arc(x0 + bl, y0 + bl, bl, aBl, Math.PI, 1.5 * Math.PI, x0, y0);
  arc(x1 - br, y0 + br, br, aBr, 1.5 * Math.PI, 2 * Math.PI, x1, y0);
  arc(x1 - tr, y1 - tr, tr, aTr, 0, 0.5 * Math.PI, x1, y1);
  return pts;
}

const CAP_INSET = 0.042;
const STICKER_HALF = 0.5;

const REALISTIC_CAP_RINGS = [
  {scale: 1.0, z: 0.5012},
  {scale: 0.972, z: 0.5098},
  {scale: 0.932, z: 0.5175},
  {scale: 0.875, z: 0.5218},
] as const;
const REALISTIC_CAP_APEX_Z = 0.5232;

function buildSmoothBeveledCap(
  innerPts: Array<{x: number; y: number}>,
  capPos: number[],
  capNorm: number[],
): void {
  const count = innerPts.length;
  const ringCount = REALISTIC_CAP_RINGS.length;
  const verts: Array<[number, number, number]> = [];
  const normAcc: Array<[number, number, number]> = [];

  for (let r = 0; r < ringCount; r++) {
    const {scale, z} = REALISTIC_CAP_RINGS[r];
    for (let i = 0; i < count; i++) {
      verts.push([innerPts[i].x * scale, innerPts[i].y * scale, z]);
      normAcc.push([0, 0, 0]);
    }
  }
  const apexIdx = verts.length;
  verts.push([0, 0, REALISTIC_CAP_APEX_Z]);
  normAcc.push([0, 0, 1]);

  const tris: Array<[number, number, number]> = [];
  const addTri = (ia: number, ib: number, ic: number, accumulate = true) => {
    tris.push([ia, ib, ic]);
    if (!accumulate) return;
    const a = verts[ia];
    const b = verts[ib];
    const c = verts[ic];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    normAcc[ia][0] += nx;
    normAcc[ia][1] += ny;
    normAcc[ia][2] += nz;
    normAcc[ib][0] += nx;
    normAcc[ib][1] += ny;
    normAcc[ib][2] += nz;
    normAcc[ic][0] += nx;
    normAcc[ic][1] += ny;
    normAcc[ic][2] += nz;
  };

  for (let r = 0; r < ringCount - 1; r++) {
    const baseA = r * count;
    const baseB = (r + 1) * count;
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      addTri(baseA + i, baseA + next, baseB + next);
      addTri(baseA + i, baseB + next, baseB + i);
    }
  }
  const lastBase = (ringCount - 1) * count;
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    addTri(apexIdx, lastBase + i, lastBase + next);
  }

  for (let k = 0; k < normAcc.length; k++) {
    if (k === apexIdx) continue;
    const n = normAcc[k];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len > 1e-8) {
      n[0] /= len;
      n[1] /= len;
      n[2] /= len;
    } else {
      n[0] = 0;
      n[1] = 0;
      n[2] = 1;
    }
  }

  for (const [ia, ib, ic] of tris) {
    const a = verts[ia];
    const b = verts[ib];
    const c = verts[ic];
    const na = normAcc[ia];
    const nb = normAcc[ib];
    const nc = normAcc[ic];
    capPos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    capNorm.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
  }
}

function createStickerGeometry(rw: number, cl: number, realisticCap: boolean): THREE.BufferGeometry {
  const outerRadii = getFlatCornerRadii(rw, cl);
  const innerRadii: [number, number, number, number] = [
    Math.max(0, outerRadii[0] - CAP_INSET),
    Math.max(0, outerRadii[1] - CAP_INSET),
    Math.max(0, outerRadii[2] - CAP_INSET),
    Math.max(0, outerRadii[3] - CAP_INSET),
  ];
  const outerPts = buildRoundedContour(-0.5, -0.5, 0.5, 0.5, outerRadii, outerRadii);
  const innerPts = buildRoundedContour(-0.458, -0.458, 0.458, 0.458, innerRadii, outerRadii);

  const bezelPos: number[] = [];
  const bezelNorm: number[] = [];
  const capPos: number[] = [];
  const capNorm: number[] = [];
  const sidePos: number[] = [];
  const sideNorm: number[] = [];

  const pushTri = (
    pArr: number[],
    nArr: number[],
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    n: [number, number, number],
  ) => {
    pArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    nArr.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  };

  const zBase = STICKER_HALF;
  const zCap = 0.5012;
  const zSideShort = 0.405;
  const zSideOuter = 0.455;
  const count = outerPts.length;

  const isOuterBoundary = (p1: {x: number; y: number}, p2: {x: number; y: number}) => {
    const eps = 1e-4;
    return (
      (cl === 0 && Math.abs(p1.x + 0.5) < eps && Math.abs(p2.x + 0.5) < eps) ||
      (cl === 2 && Math.abs(p1.x - 0.5) < eps && Math.abs(p2.x - 0.5) < eps) ||
      (rw === 0 && Math.abs(p1.y - 0.5) < eps && Math.abs(p2.y - 0.5) < eps) ||
      (rw === 2 && Math.abs(p1.y + 0.5) < eps && Math.abs(p2.y + 0.5) < eps)
    );
  };

  if (realisticCap) {
    buildSmoothBeveledCap(innerPts, capPos, capNorm);
  }

  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const o1 = outerPts[i];
    const o2 = outerPts[next];
    const i1 = innerPts[i];
    const i2 = innerPts[next];

    if (!realisticCap) {
      pushTri(capPos, capNorm, [0, 0, zCap], [i1.x, i1.y, zCap], [i2.x, i2.y, zCap], [0, 0, 1]);
    }
    pushTri(bezelPos, bezelNorm, [o1.x, o1.y, zBase], [o2.x, o2.y, zBase], [i2.x, i2.y, zBase], [0, 0, 1]);
    pushTri(bezelPos, bezelNorm, [o1.x, o1.y, zBase], [i2.x, i2.y, zBase], [i1.x, i1.y, zBase], [0, 0, 1]);

    const dx = o2.x - o1.x;
    const dy = o2.y - o1.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      const nx = dy / len;
      const ny = -dx / len;
      if (isOuterBoundary(o1, o2)) {
        pushTri(bezelPos, bezelNorm, [o1.x, o1.y, zBase], [o1.x, o1.y, zSideOuter], [o2.x, o2.y, zSideOuter], [nx, ny, 0]);
        pushTri(bezelPos, bezelNorm, [o1.x, o1.y, zBase], [o2.x, o2.y, zSideOuter], [o2.x, o2.y, zBase], [nx, ny, 0]);
      } else {
        pushTri(sidePos, sideNorm, [o1.x, o1.y, zBase], [o1.x, o1.y, zSideShort], [o2.x, o2.y, zSideShort], [nx, ny, 0]);
        pushTri(sidePos, sideNorm, [o1.x, o1.y, zBase], [o2.x, o2.y, zSideShort], [o2.x, o2.y, zBase], [nx, ny, 0]);
      }
    }
  }

  const pos = new Float32Array(bezelPos.length + capPos.length + sidePos.length);
  const norm = new Float32Array(bezelNorm.length + capNorm.length + sideNorm.length);
  let offset = 0;
  pos.set(bezelPos, offset);
  norm.set(bezelNorm, offset);
  const bezelCount = bezelPos.length / 3;
  offset += bezelPos.length;

  pos.set(capPos, offset);
  norm.set(capNorm, offset);
  const capCount = capPos.length / 3;
  offset += capPos.length;

  pos.set(sidePos, offset);
  norm.set(sideNorm, offset);
  const sideCount = sidePos.length / 3;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.addGroup(0, bezelCount, 0);
  geo.addGroup(bezelCount, capCount, 1);
  geo.addGroup(bezelCount + capCount, sideCount, 2);
  return geo;
}

const CUBIE_STEP = 1;
const FACE_NORMALS: Record<FaceId, [number, number, number]> = {
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
  R: [1, 0, 0],
  L: [-1, 0, 0],
};

function getStickerGridIndices(face: FaceId, gx: number, gy: number, gz: number): {rw: number; cl: number} {
  switch (face) {
    case 'U':
      return {cl: gx + 1, rw: gz + 1};
    case 'D':
      return {cl: gx + 1, rw: 1 - gz};
    case 'F':
      return {cl: gx + 1, rw: 1 - gy};
    case 'B':
      return {cl: 1 - gx, rw: 1 - gy};
    case 'R':
      return {cl: 1 - gz, rw: 1 - gy};
    case 'L':
      return {cl: gz + 1, rw: 1 - gy};
  }
}

function orientStickerMesh(mesh: THREE.Mesh, face: FaceId): void {
  switch (face) {
    case 'F':
      mesh.rotation.set(0, 0, 0);
      break;
    case 'B':
      mesh.rotation.set(0, Math.PI, 0);
      break;
    case 'R':
      mesh.rotation.set(0, Math.PI / 2, 0);
      break;
    case 'L':
      mesh.rotation.set(0, -Math.PI / 2, 0);
      break;
    case 'U':
      mesh.rotation.set(-Math.PI / 2, 0, 0);
      break;
    case 'D':
      mesh.rotation.set(Math.PI / 2, 0, 0);
      break;
  }
}

type StickerSurfaceMat = THREE.MeshLambertMaterial | THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;

export interface CubieStickerMesh {
  homeKey: string;
  mesh: THREE.Mesh;
  capMat: StickerSurfaceMat;
}

export interface CubieEntry {
  gx: number;
  gy: number;
  gz: number;
  group: THREE.Group;
  stickers: CubieStickerMesh[];
}

export interface CubeModelHandle {
  cubeRoot: THREE.Group;
  turnPivot: THREE.Group;
  cubies: CubieEntry[];
  syncState: (state: CubeStickerMap, activeSlot: SlotName, crossColor: CrossColor, maskingMode: MaskingMode, focusSlots?: SlotName[]) => void;
  resetCubieTransforms: () => void;
  dispose: () => void;
}

interface SharedCubeGeometries {
  coreGeo: THREE.BufferGeometry;
  sphereGeo: THREE.SphereGeometry;
  realisticStickerGeometries: THREE.BufferGeometry[];
  flatStickerGeometries: THREE.BufferGeometry[];
}

let sharedCubeGeometries: SharedCubeGeometries | null = null;

function getSharedCubeGeometries(): SharedCubeGeometries {
  if (sharedCubeGeometries) return sharedCubeGeometries;
  // Individual dark ABS cubie blocks + compact center spider core keep turning layers crisply separated.
  // Use lightweight BoxGeometry on software WebGL (SwiftShader) and 1-segment RoundedBoxGeometry on hardware GPUs.
  const coreGeo = isSoftwareGl()
    ? new THREE.BoxGeometry(0.968, 0.968, 0.968)
    : new RoundedBoxGeometry(0.968, 0.968, 0.968, 1, 0.065);
  const sphereGeo = new THREE.SphereGeometry(0.86, 18, 18);
  const realisticStickerGeometries: THREE.BufferGeometry[] = [];
  const flatStickerGeometries: THREE.BufferGeometry[] = [];
  for (let rw = 0; rw < 3; rw++) {
    for (let cl = 0; cl < 3; cl++) {
      realisticStickerGeometries.push(createStickerGeometry(rw, cl, true));
      flatStickerGeometries.push(createStickerGeometry(rw, cl, false));
    }
  }
  sharedCubeGeometries = {
    coreGeo,
    sphereGeo,
    realisticStickerGeometries,
    flatStickerGeometries,
  };
  return sharedCubeGeometries;
}

const _hsl = {h: 0, s: 0, l: 0};

/** Jewel-vivid calibration for UV-coated ABS speedcube tiles under dark-room softboxes. */
function tuneRealisticStickerColor(source: THREE.Color, dimmed: boolean): void {
  source.getHSL(_hsl);
  if (dimmed) {
    source.setHSL(_hsl.h, Math.min(1, _hsl.s * 0.85), Math.max(0.05, _hsl.l * 0.65));
    return;
  }
  if (_hsl.s < 0.1) {
    // Crisp pearl white & rich dark neutrals
    const targetL = _hsl.l > 0.65 ? 0.93 : _hsl.l * 0.82;
    source.setHSL(_hsl.h, _hsl.s, targetL);
    return;
  }
  // Keep every primary rich, deep, and jewel-toned instead of washed-out pastel
  const nextS = Math.min(1, Math.max(_hsl.s, 0.88));
  const nextL = Math.max(0.22, Math.min(0.49, _hsl.l * 0.88));
  source.setHSL(_hsl.h, nextS, nextL);
}

export function createCubeModel(style: CubeStyle = 'realistic'): CubeModelHandle {
  const isRealistic = style === 'realistic';
  const cubeRoot = new THREE.Group();
  const turnPivot = new THREE.Group();
  cubeRoot.add(turnPivot);

  const {coreGeo, sphereGeo, realisticStickerGeometries, flatStickerGeometries} = getSharedCubeGeometries();

  // Dark matte ABS internals keep every rotating cubie block crisply separated with deep seam contrast
  const cubieBodyColor = new THREE.Color(isRealistic ? '#151922' : '#0e1219');
  const spiderCoreColor = new THREE.Color('#07090d');

  const coreMat: THREE.Material = isRealistic
    ? new THREE.MeshPhysicalMaterial({
        color: cubieBodyColor,
        roughness: 0.56,
        metalness: 0.04,
        clearcoat: 0.16,
        clearcoatRoughness: 0.44,
        envMapIntensity: 0.55,
      })
    : new THREE.MeshLambertMaterial({color: cubieBodyColor});

  const sphereMat: THREE.Material = isRealistic
    ? new THREE.MeshStandardMaterial({
        color: spiderCoreColor,
        roughness: 0.86,
        metalness: 0.0,
        envMapIntensity: 0.22,
      })
    : new THREE.MeshBasicMaterial({color: spiderCoreColor});

  const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
  cubeRoot.add(sphereMesh);

  const bezelMat: THREE.Material = isRealistic
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color('#080a0f'),
        roughness: 0.28,
        metalness: 0.08,
        envMapIntensity: 0.62,
      })
    : new THREE.MeshBasicMaterial({color: new THREE.Color('#05070b')});

  const cubies: CubieEntry[] = [];
  const disposableMats: THREE.Material[] = [];

  for (let gx = -1; gx <= 1; gx++) {
    for (let gy = -1; gy <= 1; gy++) {
      for (let gz = -1; gz <= 1; gz++) {
        if (gx === 0 && gy === 0 && gz === 0) continue;
        const group = new THREE.Group();
        group.position.set(gx * CUBIE_STEP, gy * CUBIE_STEP, gz * CUBIE_STEP);
        const body = new THREE.Mesh(coreGeo, coreMat);
        group.add(body);

        const stickers: CubieStickerMesh[] = [];
        for (const face of FACES) {
          const n = FACE_NORMALS[face];
          const isExterior =
            (n[0] !== 0 && gx === n[0]) || (n[1] !== 0 && gy === n[1]) || (n[2] !== 0 && gz === n[2]);
          if (!isExterior) continue;

          const homeKey = gridToStickerKey([gx, gy, gz], n);
          const {rw, cl} = getStickerGridIndices(face, gx, gy, gz);

          if (isRealistic) {
            const geo = realisticStickerGeometries[rw * 3 + cl];
            const capMat = new THREE.MeshPhysicalMaterial({
              color: new THREE.Color('#ffffff'),
              roughness: 0.14,
              metalness: 0.0,
              clearcoat: 1.0,
              clearcoatRoughness: 0.055,
              ior: 1.54,
              reflectivity: 0.88,
              envMapIntensity: 0.72,
            });
            disposableMats.push(capMat);
            const mesh = new THREE.Mesh(geo, [bezelMat, capMat, coreMat]);
            orientStickerMesh(mesh, face);
            group.add(mesh);
            stickers.push({homeKey, mesh, capMat});
          } else {
            const geo = flatStickerGeometries[rw * 3 + cl];
            const capMat = new THREE.MeshLambertMaterial({color: new THREE.Color('#ffffff')});
            disposableMats.push(capMat);
            const mesh = new THREE.Mesh(geo, [bezelMat, capMat, coreMat]);
            orientStickerMesh(mesh, face);
            group.add(mesh);
            stickers.push({homeKey, mesh, capMat});
          }
        }

        cubeRoot.add(group);
        cubies.push({gx, gy, gz, group, stickers});
      }
    }
  }

  const resetCubieTransforms = () => {
    turnPivot.rotation.set(0, 0, 0);
    for (const cubie of cubies) {
      if (cubie.group.parent !== cubeRoot) {
        cubeRoot.attach(cubie.group);
      }
      cubie.group.position.set(cubie.gx * CUBIE_STEP, cubie.gy * CUBIE_STEP, cubie.gz * CUBIE_STEP);
      cubie.group.rotation.set(0, 0, 0);
      cubie.group.quaternion.identity();
    }
  };

  const tempColor = new THREE.Color();

  const syncState = (
    state: CubeStickerMap,
    activeSlot: SlotName,
    crossColor: CrossColor,
    maskingMode: MaskingMode,
    focusSlots?: SlotName[],
  ) => {
    for (const cubie of cubies) {
      for (const sticker of cubie.stickers) {
        const identity = state[sticker.homeKey];
        if (!identity) continue;
        const vis = resolveStickerVisual(identity, activeSlot, crossColor, maskingMode, focusSlots);
        tempColor.set(vis.color);
        if (isRealistic) {
          tuneRealisticStickerColor(tempColor, Boolean(vis.dimmed));
        }
        sticker.capMat.color.copy(tempColor);
        if (isRealistic && 'clearcoat' in sticker.capMat) {
          sticker.capMat.clearcoat = vis.dimmed ? 0.25 : 1.0;
          sticker.capMat.clearcoatRoughness = vis.dimmed ? 0.35 : 0.055;
          sticker.capMat.roughness = vis.dimmed ? 0.62 : 0.14;
        }
        if (vis.dimmed) {
          sticker.capMat.emissive.setHex(0);
          sticker.capMat.emissiveIntensity = 0;
        } else if (vis.highlighted) {
          sticker.capMat.emissive.set(vis.color);
          sticker.capMat.emissiveIntensity = isRealistic ? 0.04 : 0.08;
        } else {
          sticker.capMat.emissive.setHex(0);
          sticker.capMat.emissiveIntensity = 0;
        }
      }
    }
  };

  const dispose = () => {
    coreMat.dispose();
    sphereMat.dispose();
    bezelMat.dispose();
    for (const mat of disposableMats) mat.dispose();
  };

  return {
    cubeRoot,
    turnPivot,
    cubies,
    syncState,
    resetCubieTransforms,
    dispose,
  };
}

export function setupLighting(
  scene: THREE.Scene,
  style: CubeStyle = 'realistic',
  renderer?: THREE.WebGLRenderer,
): () => void {
  if (style === 'flat') {
    const ambient = new THREE.AmbientLight(0xffffff, 2.35);
    const hemi = new THREE.HemisphereLight(0xffffff, 0xdbe3ee, 0.45);
    const key = new THREE.DirectionalLight(0xffffff, 0.75);
    key.position.set(3.8, 5.5, 4.8);
    const rim = new THREE.DirectionalLight(0xf1f5f9, 0.25);
    rim.position.set(-4, -2, -3.5);
    scene.add(ambient, hemi, key, rim);
    return () => {
      scene.remove(ambient, hemi, key, rim);
    };
  }

  let envTarget: THREE.WebGLRenderTarget | null = null;
  const prevEnv = scene.environment;
  if (renderer) {
    envTarget = createStudioSoftboxEnv(renderer);
    scene.environment = envTarget.texture;
  }

  // Balanced photographic studio rig — strong key + subtle fill keeps dark bevels crisp & colors vivid
  const ambient = new THREE.AmbientLight(0xffffff, 0.24);
  const hemi = new THREE.HemisphereLight(0xf8fafc, 0x0f172a, 0.42);
  const key = new THREE.DirectionalLight(0xffffff, 2.25);
  key.position.set(4.5, 6.8, 5.2);
  const fill = new THREE.DirectionalLight(0xdce8ff, 0.72);
  fill.position.set(-5.2, 2.2, 3.2);
  const rim = new THREE.DirectionalLight(0xfff8eb, 0.85);
  rim.position.set(-2.5, -2.8, -5.0);
  scene.add(ambient, hemi, key, fill, rim);
  return () => {
    scene.remove(ambient, hemi, key, fill, rim);
    if (envTarget) {
      scene.environment = prevEnv;
      envTarget.dispose();
    }
  };
}
