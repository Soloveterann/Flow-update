import * as THREE from 'three';
import {FACES} from '../../data/slots';
import {
  classifyStickerRole,
  DIMMED_STICKER_COLOR,
  gridToStickerKey,
  resolveStickerVisual,
  type CubeStickerMap,
} from '../../domain/cube';
import {
  DEFAULT_INTERNALS_COLOR,
  DEFAULT_MAGNET_COLOR,
  deriveSpiderCoreColor,
  hexToRgb,
  normalizeHexColor,
  shiftHexBrightness,
} from '../../domain/cubeAppearance';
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

/**
 * Generates a bright, warm champagne-and-amber studio environment cubemap tailored
 * specifically for high-metalness 24k gold so metallic tiles reflect gleaming warm
 * ivory/gold highlights with crisp dark-bronze contrast ribbons instead of looking dark.
 */
export function createGoldStudioEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#8f6923');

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

  // Broad warm-ivory overhead softbox canopy
  addPanel(18.0, 14.0, 0xfff8e6, 2.8, [0, 10.0, 2.0]);
  // Bright champagne key window (front-right)
  addPanel(11.0, 9.0, 0xfff4d4, 2.6, [9.5, 4.0, 7.0]);
  // Warm golden fill bounce (front-left)
  addPanel(10.0, 8.0, 0xffe4a0, 2.1, [-9.5, 3.0, 6.0]);
  // Bright lower bounce card so bottom/cross bevels gleam
  addPanel(14.0, 9.0, 0xffd97d, 1.9, [0, -8.5, 5.5]);
  // Back warm rim bounce
  addPanel(12.0, 7.0, 0xffecc0, 2.0, [0, 3.5, -10.0]);
  // Crisp narrow dark-bronze horizon ribbons for authentic mirror-gold contrast
  addPanel(16.0, 1.4, 0x261704, 0.5, [0, 0.1, 10.5]);
  addPanel(14.0, 1.3, 0x261704, 0.5, [10.5, -0.2, 0]);
  addPanel(14.0, 1.3, 0x261704, 0.5, [-10.5, -0.2, 0]);
  // High-intensity specular sparkle strips for bright 24k glints
  addPanel(6.0, 1.8, 0xffffff, 5.2, [4.5, 9.2, 4.2]);
  addPanel(4.5, 1.4, 0xffffff, 4.2, [-5.5, 7.8, 3.8]);
  addPanel(3.5, 7.5, 0xfffbf0, 3.6, [9.8, 2.5, 3.5]);

  const target = pmrem.fromScene(envScene, 0.035);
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

const CAP_INSET = 0.022;
const STICKER_HALF = 0.497;

const REALISTIC_CAP_RINGS = [
  {scale: 1.0, z: 0.5008},
  {scale: 0.975, z: 0.5092},
  {scale: 0.936, z: 0.517},
  {scale: 0.878, z: 0.5214},
] as const;
const REALISTIC_CAP_APEX_Z = 0.5228;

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
  const outerHalf = realisticCap ? STICKER_HALF : STICKER_HALF - 0.002;
  const innerHalf = STICKER_HALF - CAP_INSET;
  const outerPts = buildRoundedContour(-outerHalf, -outerHalf, outerHalf, outerHalf, outerRadii, outerRadii);
  const innerPts = buildRoundedContour(-innerHalf, -innerHalf, innerHalf, innerHalf, innerRadii, outerRadii);

  const bezelPos: number[] = [];
  const bezelNorm: number[] = [];
  const bezelCol: number[] = [];
  const capPos: number[] = [];
  const capNorm: number[] = [];
  const capCol: number[] = [];
  const sidePos: number[] = [];
  const sideNorm: number[] = [];
  const sideCol: number[] = [];

  const pushTri = (
    pArr: number[],
    nArr: number[],
    cArr: number[],
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    n: [number, number, number],
    ca = 1,
    cb = 1,
    cc = 1,
  ) => {
    pArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    nArr.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
    if (!realisticCap) {
      cArr.push(ca, ca, ca, cb, cb, cb, cc, cc, cc);
    }
  };

  const pushTriSmooth = (
    pArr: number[],
    nArr: number[],
    cArr: number[],
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    na: [number, number, number],
    nb: [number, number, number],
    nc: [number, number, number],
    ca = 1,
    cb = 1,
    cc = 1,
  ) => {
    pArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    nArr.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
    if (!realisticCap) {
      cArr.push(ca, ca, ca, cb, cb, cb, cc, cc, cc);
    }
  };

  const zBase = STICKER_HALF;
  const zFlatCap = 0.5065;
  const zSideShort = 0.405;
  const zSideOuter = realisticCap ? 0.448 : 0.456;
  const count = outerPts.length;

  const isOuterBoundary = (p1: {x: number; y: number}, p2: {x: number; y: number}) => {
    const eps = 1e-4;
    return (
      (cl === 0 && Math.abs(p1.x + outerHalf) < eps && Math.abs(p2.x + outerHalf) < eps) ||
      (cl === 2 && Math.abs(p1.x - outerHalf) < eps && Math.abs(p2.x - outerHalf) < eps) ||
      (rw === 0 && Math.abs(p1.y - outerHalf) < eps && Math.abs(p2.y - outerHalf) < eps) ||
      (rw === 2 && Math.abs(p1.y + outerHalf) < eps && Math.abs(p2.y + outerHalf) < eps)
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

    const dx = o2.x - o1.x;
    const dy = o2.y - o1.y;
    const len = Math.hypot(dx, dy);
    const nx = len > 1e-6 ? dy / len : 0;
    const ny = len > 1e-6 ? -dx / len : 0;

    if (realisticCap) {
      pushTri(bezelPos, bezelNorm, bezelCol, [o1.x, o1.y, zBase], [o2.x, o2.y, zBase], [i2.x, i2.y, zBase], [0, 0, 1]);
      pushTri(bezelPos, bezelNorm, bezelCol, [o1.x, o1.y, zBase], [i2.x, i2.y, zBase], [i1.x, i1.y, zBase], [0, 0, 1]);
    } else {
      // Flat mode: crisp flat top face at exact base color (vertex color 1.0)
      pushTri(capPos, capNorm, capCol, [0, 0, zFlatCap], [i1.x, i1.y, zFlatCap], [i2.x, i2.y, zFlatCap], [0, 0, 1], 1, 1, 1);

      // Architectural micro-bevel ramp with delicate border tint for sharp tile separation (especially dimmed stickers)
      const bnLen = Math.hypot(nx * 0.7, ny * 0.7, 0.714);
      const bn: [number, number, number] = bnLen > 1e-6
        ? [(nx * 0.7) / bnLen, (ny * 0.7) / bnLen, 0.714 / bnLen]
        : [0, 0, 1];
      const outerShade = 0.8;
      const innerShade = 0.985;
      pushTriSmooth(
        bezelPos,
        bezelNorm,
        bezelCol,
        [o1.x, o1.y, zBase],
        [o2.x, o2.y, zBase],
        [i2.x, i2.y, zFlatCap],
        bn,
        bn,
        bn,
        outerShade,
        outerShade,
        innerShade,
      );
      pushTriSmooth(
        bezelPos,
        bezelNorm,
        bezelCol,
        [o1.x, o1.y, zBase],
        [i2.x, i2.y, zFlatCap],
        [i1.x, i1.y, zFlatCap],
        bn,
        bn,
        bn,
        outerShade,
        innerShade,
        innerShade,
      );
    }

    if (len > 1e-6) {
      if (isOuterBoundary(o1, o2)) {
        if (realisticCap) {
          pushTri(bezelPos, bezelNorm, bezelCol, [o1.x, o1.y, zBase], [o1.x, o1.y, zSideOuter], [o2.x, o2.y, zSideOuter], [nx, ny, 0]);
          pushTri(bezelPos, bezelNorm, bezelCol, [o1.x, o1.y, zBase], [o2.x, o2.y, zSideOuter], [o2.x, o2.y, zBase], [nx, ny, 0]);
        } else {
          // Tuck outer skirt slightly inward in Flat mode so adjacent faces never Z-fight along corner seams
          const s1x = o1.x - nx * 0.0028;
          const s1y = o1.y - ny * 0.0028;
          const s2x = o2.x - nx * 0.0028;
          const s2y = o2.y - ny * 0.0028;
          pushTri(bezelPos, bezelNorm, bezelCol, [s1x, s1y, zBase], [s1x, s1y, zSideOuter], [s2x, s2y, zSideOuter], [nx, ny, 0], 0.88, 0.8, 0.8);
          pushTri(bezelPos, bezelNorm, bezelCol, [s1x, s1y, zBase], [s2x, s2y, zSideOuter], [s2x, s2y, zBase], [nx, ny, 0], 0.88, 0.8, 0.88);
        }
      } else {
        pushTri(sidePos, sideNorm, sideCol, [o1.x, o1.y, zBase], [o1.x, o1.y, zSideShort], [o2.x, o2.y, zSideShort], [nx, ny, 0], 1, 1, 1);
        pushTri(sidePos, sideNorm, sideCol, [o1.x, o1.y, zBase], [o2.x, o2.y, zSideShort], [o2.x, o2.y, zBase], [nx, ny, 0], 1, 1, 1);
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
  if (!realisticCap) {
    const col = new Float32Array(bezelCol.length + capCol.length + sideCol.length);
    col.set(bezelCol, 0);
    col.set(capCol, bezelCol.length);
    col.set(sideCol, bezelCol.length + capCol.length);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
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

export type CubeStickerTheme = 'standard' | 'gold-f2l';

export interface CubeModelHandle {
  cubeRoot: THREE.Group;
  turnPivot: THREE.Group;
  cubies: CubieEntry[];
  syncState: (
    state: CubeStickerMap,
    activeSlot: SlotName,
    crossColor: CrossColor,
    maskingMode: MaskingMode,
    focusSlots?: SlotName[],
    stickerTheme?: CubeStickerTheme,
  ) => void;
  setAppearance: (appearance: CubeModelAppearance) => void;
  resetCubieTransforms: () => void;
  dispose: () => void;
}

export interface CubeModelAppearance {
  internalsColor?: string;
  magnetColor?: string;
}

const magnetTextureCache = new Map<string, THREE.CanvasTexture>();
const MAX_MAGNET_TEXTURES = 24;

function mixRgb(
  a: {r: number; g: number; b: number},
  b: {r: number; g: number; b: number},
  t: number,
): string {
  const lerp = (x: number, y: number) => Math.max(0, Math.min(255, Math.round(x + (y - x) * t)));
  return `rgb(${lerp(a.r, b.r)}, ${lerp(a.g, b.g)}, ${lerp(a.b, b.b)})`;
}

function getMagnetCapsuleTexture(rawHex: string = DEFAULT_MAGNET_COLOR): THREE.CanvasTexture {
  const hex = normalizeHexColor(rawHex, DEFAULT_MAGNET_COLOR);
  const existing = magnetTextureCache.get(hex);
  if (existing) {
    // Refresh insertion order for simple LRU
    magnetTextureCache.delete(hex);
    magnetTextureCache.set(hex, existing);
    return existing;
  }

  const isDefault = hex === DEFAULT_MAGNET_COLOR;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Subtle recessed pocket shadow in the primary internal plastic
    const pocket = ctx.createRadialGradient(c, c, size * 0.34, c, c, size * 0.5);
    pocket.addColorStop(0, 'rgba(60, 62, 68, 0.38)');
    pocket.addColorStop(0.6, 'rgba(90, 92, 98, 0.18)');
    pocket.addColorStop(1, 'rgba(90, 92, 98, 0)');
    ctx.fillStyle = pocket;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.5, 0, Math.PI * 2);
    ctx.fill();

    // Translucent outer capsule ring
    const baseRgb = hexToRgb(hex);
    const whiteRgb = {r: 255, g: 255, b: 255};
    const outerRing = ctx.createRadialGradient(c - size * 0.06, c - size * 0.06, size * 0.14, c, c, size * 0.44);
    if (isDefault) {
      outerRing.addColorStop(0, '#ebf045');
      outerRing.addColorStop(0.55, '#d4d91d');
      outerRing.addColorStop(0.88, '#a8b016');
      outerRing.addColorStop(1, '#7a8218');
    } else {
      outerRing.addColorStop(0, mixRgb(baseRgb, whiteRgb, 0.28));
      outerRing.addColorStop(0.55, hex);
      outerRing.addColorStop(0.88, shiftHexBrightness(hex, 0.78));
      outerRing.addColorStop(1, shiftHexBrightness(hex, 0.56));
    }
    ctx.fillStyle = outerRing;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.43, 0, Math.PI * 2);
    ctx.fill();

    // Inner clear chamber ring
    const chamberRgb = hexToRgb(isDefault ? '#826008' : shiftHexBrightness(hex, 0.48));
    ctx.strokeStyle = `rgba(${chamberRgb.r}, ${chamberRgb.g}, ${chamberRgb.b}, 0.55)`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.29, 0, Math.PI * 2);
    ctx.stroke();

    // Bright inner magnet core
    const innerCore = ctx.createRadialGradient(c - size * 0.05, c - size * 0.06, size * 0.02, c, c, size * 0.28);
    if (isDefault) {
      innerCore.addColorStop(0, '#fff4a3');
      innerCore.addColorStop(0.42, '#f5cc1b');
      innerCore.addColorStop(0.86, '#d99a0b');
      innerCore.addColorStop(1, '#a97406');
    } else {
      const warmCore = isDefault ? baseRgb : {
        r: Math.min(255, Math.round(baseRgb.r * 1.05 + 14)),
        g: Math.min(255, Math.round(baseRgb.g * 0.96 + 8)),
        b: Math.max(0, Math.round(baseRgb.b * 0.92)),
      };
      innerCore.addColorStop(0, mixRgb(warmCore, whiteRgb, 0.65));
      innerCore.addColorStop(0.42, mixRgb(warmCore, whiteRgb, 0.14));
      innerCore.addColorStop(0.86, shiftHexBrightness(hex, 0.85));
      innerCore.addColorStop(1, shiftHexBrightness(hex, 0.62));
    }
    ctx.fillStyle = innerCore;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.275, 0, Math.PI * 2);
    ctx.fill();

    // Crisp translucent plastic specular crescent
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c, c, size * 0.34, Math.PI * 1.08, Math.PI * 1.56);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  if (magnetTextureCache.size >= MAX_MAGNET_TEXTURES) {
    const oldestKey = magnetTextureCache.keys().next().value;
    if (oldestKey && oldestKey !== DEFAULT_MAGNET_COLOR) {
      magnetTextureCache.get(oldestKey)?.dispose();
      magnetTextureCache.delete(oldestKey);
    }
  }
  magnetTextureCache.set(hex, tex);
  return tex;
}

const BODY_HALF = 0.484;
const BODY_INSET = STICKER_HALF - BODY_HALF;
const DEFAULT_CUBIE_BODY_HEX = '#d8d6ce';
const DEFAULT_SPIDER_CORE_HEX = '#bec3cb';

/** Builds a smooth sample array from -(c + r) through -c (cosine-bunched along the arc) plus +BODY_HALF. */
function buildArcAxisSamples(c: number, r: number, segs: number): number[] {
  const pts: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const ang = (Math.PI * 0.5 * i) / segs;
    pts.push(-c - r * Math.cos(ang));
  }
  pts.push(BODY_HALF);
  return pts;
}

/** Appends a single parametric grid face whose (u, v) tangent cross product points outward. */
function appendParametricFace(
  positions: number[],
  indices: number[],
  nU: number,
  nV: number,
  evalPoint: (iu: number, iv: number) => [number, number, number],
): void {
  const base = positions.length / 3;
  const stride = nU + 1;
  for (let iv = 0; iv <= nV; iv++) {
    for (let iu = 0; iu <= nU; iu++) {
      const p = evalPoint(iu, iv);
      positions.push(p[0], p[1], p[2]);
    }
  }
  for (let iv = 0; iv < nV; iv++) {
    for (let iu = 0; iu < nU; iu++) {
      const a = base + iv * stride + iu;
      const b = a + 1;
      const c = a + stride + 1;
      const d = a + stride;
      indices.push(a, b, c, a, c, d);
    }
  }
}

/** Center body (canonical +Z exterior): rounded-square prism matching the r=0.24 center tile curve. */
function createCenterBodyGeometry(): THREE.BufferGeometry {
  const rc = Math.max(0.05, 0.24 - BODY_INSET);
  const contour = buildRoundedContour(
    -BODY_HALF,
    -BODY_HALF,
    BODY_HALF,
    BODY_HALF,
    [rc, rc, rc, rc],
    [1, 1, 1, 1],
    8,
  );
  const shape = new THREE.Shape();
  contour.forEach((pt, idx) => {
    if (idx === 0) shape.moveTo(pt.x, pt.y);
    else shape.lineTo(pt.x, pt.y);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: BODY_HALF * 2,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.translate(0, 0, -BODY_HALF);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Edge body (canonical +Y and +Z exterior faces, ±X flat magnet-mating walls):
 * intersects both Florian r=0.40 inner arcs so no square corner peeks behind either tile
 * while keeping the ±X interior walls completely flat around (y=+0.26, z=+0.26).
 */
function createEdgeBodyGeometry(): THREE.BufferGeometry {
  const c = STICKER_HALF - 0.4;
  const r = 0.4 - BODY_INSET;
  const samples = buildArcAxisSamples(c, r, 8);
  const n = samples.length - 1;

  const axisLimit = (t: number) => {
    if (t >= -c) return BODY_HALF;
    const d = t + c;
    return c + Math.sqrt(Math.max(0, r * r - d * d));
  };
  const maxX = (y: number, z: number) => Math.min(axisLimit(y), axisLimit(z));

  const positions: number[] = [];
  const indices: number[] = [];

  // +Z (u = sign x, v = y)
  appendParametricFace(positions, indices, 1, n, (iu, iv) => {
    const y = samples[iv];
    const x = (iu === 0 ? -1 : 1) * maxX(y, BODY_HALF);
    return [x, y, BODY_HALF];
  });
  // -Z (u = -sign x, v = y)
  appendParametricFace(positions, indices, 1, n, (iu, iv) => {
    const y = samples[iv];
    const x = (iu === 0 ? 1 : -1) * maxX(y, -BODY_HALF);
    return [x, y, -BODY_HALF];
  });
  // +Y (u = sign x, v = -z)
  appendParametricFace(positions, indices, 1, n, (iu, iv) => {
    const z = samples[n - iv];
    const x = (iu === 0 ? -1 : 1) * maxX(BODY_HALF, z);
    return [x, BODY_HALF, z];
  });
  // -Y (u = sign x, v = z)
  appendParametricFace(positions, indices, 1, n, (iu, iv) => {
    const z = samples[iv];
    const x = (iu === 0 ? -1 : 1) * maxX(-BODY_HALF, z);
    return [x, -BODY_HALF, z];
  });
  // +X (u = -z, v = y) — flat for y >= -c && z >= -c, sculpted along both Florian curves
  appendParametricFace(positions, indices, n, n, (iu, iv) => {
    const z = samples[n - iu];
    const y = samples[iv];
    return [maxX(y, z), y, z];
  });
  // -X (u = z, v = y)
  appendParametricFace(positions, indices, n, n, (iu, iv) => {
    const z = samples[iu];
    const y = samples[iv];
    return [-maxX(y, z), y, z];
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Corner body (canonical +X, +Y, +Z exterior faces, -X/-Y/-Z flat magnet-mating walls):
 * fillets the three inner-center-facing edges (r=0.14 minus inset) while leaving the
 * three interior magnet-mating faces completely flat around (+0.26, +0.26).
 */
function createCornerBodyGeometry(): THREE.BufferGeometry {
  const c = STICKER_HALF - 0.14;
  const r = 0.14 - BODY_INSET;
  const samples = buildArcAxisSamples(c, r, 6);
  const n = samples.length - 1;

  const clampPair = (a: number, b: number): [number, number] => {
    if (a < -c && b < -c) {
      const da = a + c;
      const db = b + c;
      const dist = Math.hypot(da, db);
      if (dist > r) {
        const s = r / dist;
        return [-c + da * s, -c + db * s];
      }
    }
    return [a, b];
  };

  const sculpt = (ix: number, iy: number, iz: number): [number, number, number] => {
    let x = ix;
    let y = iy;
    let z = iz;
    for (let iter = 0; iter < 3; iter++) {
      [x, y] = clampPair(x, y);
      [x, z] = clampPair(x, z);
      [y, z] = clampPair(y, z);
    }
    return [x, y, z];
  };

  const positions: number[] = [];
  const indices: number[] = [];

  // +Z (u = x, v = y)
  appendParametricFace(positions, indices, n, n, (iu, iv) =>
    sculpt(samples[iu], samples[iv], BODY_HALF),
  );
  // -Z (u = -x, v = y)
  appendParametricFace(positions, indices, n, n, (iu, iv) =>
    sculpt(samples[n - iu], samples[iv], -BODY_HALF),
  );
  // +X (u = -z, v = y)
  appendParametricFace(positions, indices, n, n, (iu, iv) =>
    sculpt(BODY_HALF, samples[iv], samples[n - iu]),
  );
  // -X (u = z, v = y)
  appendParametricFace(positions, indices, n, n, (iu, iv) =>
    sculpt(-BODY_HALF, samples[iv], samples[iu]),
  );
  // +Y (u = x, v = -z)
  appendParametricFace(positions, indices, n, n, (iu, iv) =>
    sculpt(samples[iu], BODY_HALF, samples[n - iv]),
  );
  // -Y (u = x, v = z)
  appendParametricFace(positions, indices, n, n, (iu, iv) =>
    sculpt(samples[iu], -BODY_HALF, samples[iv]),
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface SharedCubeGeometries {
  centerBodyGeo: THREE.BufferGeometry;
  edgeBodyGeo: THREE.BufferGeometry;
  cornerBodyGeo: THREE.BufferGeometry;
  sphereGeo: THREE.SphereGeometry;
  magnetDiscGeo: THREE.CircleGeometry;
  realisticStickerGeometries: THREE.BufferGeometry[];
  flatStickerGeometries: THREE.BufferGeometry[];
}

let sharedCubeGeometries: SharedCubeGeometries | null = null;

function getSharedCubeGeometries(): SharedCubeGeometries {
  if (sharedCubeGeometries) return sharedCubeGeometries;
  // Sculpted Center, Edge, and Corner piece bodies match Florian tile curves identically
  // across both hardware and software WebGL with zero square backing peeking behind tiles.
  const centerBodyGeo = createCenterBodyGeometry();
  const edgeBodyGeo = createEdgeBodyGeometry();
  const cornerBodyGeo = createCornerBodyGeometry();
  const sphereGeo = new THREE.SphereGeometry(0.78, 18, 18);
  const magnetDiscGeo = new THREE.CircleGeometry(0.132, 20);
  const realisticStickerGeometries: THREE.BufferGeometry[] = [];
  const flatStickerGeometries: THREE.BufferGeometry[] = [];
  for (let rw = 0; rw < 3; rw++) {
    for (let cl = 0; cl < 3; cl++) {
      realisticStickerGeometries.push(createStickerGeometry(rw, cl, true));
      flatStickerGeometries.push(createStickerGeometry(rw, cl, false));
    }
  }
  sharedCubeGeometries = {
    centerBodyGeo,
    edgeBodyGeo,
    cornerBodyGeo,
    sphereGeo,
    magnetDiscGeo,
    realisticStickerGeometries,
    flatStickerGeometries,
  };
  return sharedCubeGeometries;
}

const MAGNET_OFFSET_FACE = 0.4865;
const MAGNET_OFFSET_EDGE = 0.26;

export function createCubeModel(
  style: CubeStyle = 'realistic',
  appearance?: CubeModelAppearance,
): CubeModelHandle {
  const isRealistic = style === 'realistic';
  const cubeRoot = new THREE.Group();
  const turnPivot = new THREE.Group();
  cubeRoot.add(turnPivot);

  const {
    centerBodyGeo,
    edgeBodyGeo,
    cornerBodyGeo,
    sphereGeo,
    magnetDiscGeo,
    realisticStickerGeometries,
    flatStickerGeometries,
  } = getSharedCubeGeometries();

  const initialInternalsHex = normalizeHexColor(appearance?.internalsColor, DEFAULT_INTERNALS_COLOR);
  const initialMagnetHex = normalizeHexColor(appearance?.magnetColor, DEFAULT_MAGNET_COLOR);
  // Realistic and Flat share the exact same base internals plastic and spider core colors.
  const resolveCubieBodyHex = (hex: string) =>
    hex !== DEFAULT_INTERNALS_COLOR ? hex : DEFAULT_CUBIE_BODY_HEX;
  const resolveSpiderCoreHex = (hex: string) =>
    hex === DEFAULT_INTERNALS_COLOR ? DEFAULT_SPIDER_CORE_HEX : deriveSpiderCoreColor(hex);
  const resolveFlatSeamWallHex = (hex: string) => shiftHexBrightness(resolveCubieBodyHex(hex), 0.84);
  const resolveFlatSphereHex = (hex: string) => shiftHexBrightness(resolveSpiderCoreHex(hex), 0.72);
  const cubieBodyColor = new THREE.Color(resolveCubieBodyHex(initialInternalsHex));
  const spiderCoreColor = new THREE.Color(
    isRealistic ? resolveSpiderCoreHex(initialInternalsHex) : resolveFlatSphereHex(initialInternalsHex),
  );

  const coreMat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial = isRealistic
    ? new THREE.MeshPhysicalMaterial({
        color: cubieBodyColor,
        roughness: 0.42,
        metalness: 0.0,
        clearcoat: 0.18,
        clearcoatRoughness: 0.36,
        envMapIntensity: 0.48,
      })
    : new THREE.MeshStandardMaterial({
        color: cubieBodyColor,
        roughness: 0.72,
        metalness: 0.0,
        envMapIntensity: 0,
      });

  const flatSeamWallMat = isRealistic
    ? null
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(resolveFlatSeamWallHex(initialInternalsHex)),
        roughness: 0.84,
        metalness: 0.0,
        envMapIntensity: 0,
      });

  const sphereMat = isRealistic
    ? new THREE.MeshStandardMaterial({
        color: spiderCoreColor,
        roughness: 0.72,
        metalness: 0.0,
        envMapIntensity: 0.28,
      })
    : new THREE.MeshStandardMaterial({
        color: spiderCoreColor,
        roughness: 0.9,
        metalness: 0.0,
        envMapIntensity: 0,
      });

  const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
  cubeRoot.add(sphereMesh);

  const initialMagnetTex = getMagnetCapsuleTexture(initialMagnetHex);
  const magnetMat = isRealistic
    ? new THREE.MeshStandardMaterial({
        map: initialMagnetTex,
        transparent: true,
        roughness: 0.22,
        metalness: 0.04,
        envMapIntensity: 0.55,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    : new THREE.MeshStandardMaterial({
        map: initialMagnetTex,
        transparent: true,
        roughness: 0.55,
        metalness: 0.0,
        envMapIntensity: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });

  let currentInternalsHex = initialInternalsHex;
  let currentMagnetHex = initialMagnetHex;

  const cubies: CubieEntry[] = [];
  const disposableMats: THREE.Material[] = [];

  const rotMat = new THREE.Matrix4();
  const vecE3 = new THREE.Vector3();
  const vecV1 = new THREE.Vector3();
  const vecV2 = new THREE.Vector3();

  for (let gx = -1; gx <= 1; gx++) {
    for (let gy = -1; gy <= 1; gy++) {
      for (let gz = -1; gz <= 1; gz++) {
        if (gx === 0 && gy === 0 && gz === 0) continue;
        const group = new THREE.Group();
        group.position.set(gx * CUBIE_STEP, gy * CUBIE_STEP, gz * CUBIE_STEP);

        // Recessed translucent magnet capsules matching a 48-magnet flagship speedcube:
        // 3 internal faces on each of the 8 corners (24) + 2 internal mating faces on each of the 12 edges (24).
        const axisCount = (gx !== 0 ? 1 : 0) + (gy !== 0 ? 1 : 0) + (gz !== 0 ? 1 : 0);
        const body = new THREE.Mesh(
          axisCount === 1 ? centerBodyGeo : axisCount === 2 ? edgeBodyGeo : cornerBodyGeo,
          coreMat,
        );
        if (axisCount === 1) {
          // Canonical Center body faces +Z
          if (gz === -1) body.rotation.set(0, Math.PI, 0);
          else if (gx === 1) body.rotation.set(0, Math.PI / 2, 0);
          else if (gx === -1) body.rotation.set(0, -Math.PI / 2, 0);
          else if (gy === 1) body.rotation.set(-Math.PI / 2, 0, 0);
          else if (gy === -1) body.rotation.set(Math.PI / 2, 0, 0);
        } else if (axisCount === 2) {
          // Canonical Edge body has exterior faces +Y and +Z; proper right-handed basis maps all 12 edges
          if (gx === 0) {
            vecV1.set(0, gy, 0);
            vecV2.set(0, 0, gz);
          } else if (gy === 0) {
            vecV1.set(gx, 0, 0);
            vecV2.set(0, 0, gz);
          } else {
            vecV1.set(gx, 0, 0);
            vecV2.set(0, gy, 0);
          }
          vecE3.crossVectors(vecV1, vecV2);
          rotMat.makeBasis(vecE3, vecV1, vecV2);
          body.quaternion.setFromRotationMatrix(rotMat);
        } else {
          // Canonical Corner body is (+1, +1, +1) with 3-fold symmetry; swap X/Y on odd parity so det = +1
          if (gx * gy * gz === 1) {
            vecE3.set(gx, 0, 0);
            vecV1.set(0, gy, 0);
          } else {
            vecE3.set(0, gy, 0);
            vecV1.set(gx, 0, 0);
          }
          vecV2.set(0, 0, gz);
          rotMat.makeBasis(vecE3, vecV1, vecV2);
          body.quaternion.setFromRotationMatrix(rotMat);
        }
        group.add(body);
        if (axisCount === 3) {
          const capX = new THREE.Mesh(magnetDiscGeo, magnetMat);
          capX.position.set(-gx * MAGNET_OFFSET_FACE, gy * MAGNET_OFFSET_EDGE, gz * MAGNET_OFFSET_EDGE);
          capX.rotation.y = -gx > 0 ? Math.PI / 2 : -Math.PI / 2;
          group.add(capX);

          const capY = new THREE.Mesh(magnetDiscGeo, magnetMat);
          capY.position.set(gx * MAGNET_OFFSET_EDGE, -gy * MAGNET_OFFSET_FACE, gz * MAGNET_OFFSET_EDGE);
          capY.rotation.x = -gy > 0 ? -Math.PI / 2 : Math.PI / 2;
          group.add(capY);

          const capZ = new THREE.Mesh(magnetDiscGeo, magnetMat);
          capZ.position.set(gx * MAGNET_OFFSET_EDGE, gy * MAGNET_OFFSET_EDGE, -gz * MAGNET_OFFSET_FACE);
          capZ.rotation.y = -gz > 0 ? 0 : Math.PI;
          group.add(capZ);
        } else if (axisCount === 2) {
          if (gx === 0) {
            for (const dir of [-1, 1] as const) {
              const cap = new THREE.Mesh(magnetDiscGeo, magnetMat);
              cap.position.set(dir * MAGNET_OFFSET_FACE, gy * MAGNET_OFFSET_EDGE, gz * MAGNET_OFFSET_EDGE);
              cap.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
              group.add(cap);
            }
          } else if (gy === 0) {
            for (const dir of [-1, 1] as const) {
              const cap = new THREE.Mesh(magnetDiscGeo, magnetMat);
              cap.position.set(gx * MAGNET_OFFSET_EDGE, dir * MAGNET_OFFSET_FACE, gz * MAGNET_OFFSET_EDGE);
              cap.rotation.x = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
              group.add(cap);
            }
          } else {
            for (const dir of [-1, 1] as const) {
              const cap = new THREE.Mesh(magnetDiscGeo, magnetMat);
              cap.position.set(gx * MAGNET_OFFSET_EDGE, gy * MAGNET_OFFSET_EDGE, dir * MAGNET_OFFSET_FACE);
              cap.rotation.y = dir > 0 ? 0 : Math.PI;
              group.add(cap);
            }
          }
        }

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
            // Stickerless: colored outer collar & exterior wraparound skirt use capMat; inner seam walls use frosted white coreMat
            const mesh = new THREE.Mesh(geo, [capMat, capMat, coreMat]);
            orientStickerMesh(mesh, face);
            group.add(mesh);
            stickers.push({homeKey, mesh, capMat});
          } else {
            const geo = flatStickerGeometries[rw * 3 + cl];
            const capMat = new THREE.MeshStandardMaterial({
              color: new THREE.Color('#ffffff'),
              vertexColors: true,
              roughness: 0.68,
              metalness: 0.0,
              envMapIntensity: 0,
            });
            disposableMats.push(capMat);
            const mesh = new THREE.Mesh(geo, [capMat, capMat, flatSeamWallMat ?? coreMat]);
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
    stickerTheme: CubeStickerTheme = 'standard',
  ) => {
    const isGoldTheme = stickerTheme === 'gold-f2l';
    for (const cubie of cubies) {
      for (const sticker of cubie.stickers) {
        const identity = state[sticker.homeKey];
        if (!identity) continue;
        if (isGoldTheme) {
          const role = classifyStickerRole(identity, activeSlot, focusSlots);
          const dimmed = role === 'last-layer';
          if (dimmed) {
            tempColor.set('#20252d');
            sticker.capMat.color.copy(tempColor);
            if ('metalness' in sticker.capMat) {
              sticker.capMat.metalness = 0;
            }
            if (isRealistic && 'clearcoat' in sticker.capMat) {
              sticker.capMat.clearcoat = 0.04;
              sticker.capMat.clearcoatRoughness = 0.72;
              sticker.capMat.roughness = 0.85;
              sticker.capMat.envMapIntensity = 0.06;
            } else if ('roughness' in sticker.capMat) {
              sticker.capMat.roughness = 0.85;
            }
            sticker.capMat.emissive.setHex(0);
            sticker.capMat.emissiveIntensity = 0;
          } else {
            const isCross = role === 'cross';
            const goldHex = isCross ? (isRealistic ? '#f0a818' : '#e6a014') : isRealistic ? '#ffd84d' : '#ffcf38';
            tempColor.set(goldHex);
            sticker.capMat.color.copy(tempColor);
            if ('metalness' in sticker.capMat) {
              sticker.capMat.metalness = isRealistic ? 0.94 : 0.35;
            }
            if (isRealistic && 'clearcoat' in sticker.capMat) {
              sticker.capMat.clearcoat = 0.72;
              sticker.capMat.clearcoatRoughness = 0.045;
              sticker.capMat.roughness = isCross ? 0.16 : 0.1;
              sticker.capMat.envMapIntensity = 1.85;
            } else if ('roughness' in sticker.capMat) {
              sticker.capMat.roughness = isCross ? 0.32 : 0.25;
            }
            sticker.capMat.emissive.setHex(0);
            sticker.capMat.emissiveIntensity = 0;
          }
          continue;
        }
        const vis = resolveStickerVisual(identity, activeSlot, crossColor, maskingMode, focusSlots);
        tempColor.set(vis.color);
        sticker.capMat.color.copy(tempColor);
        if ('metalness' in sticker.capMat && sticker.capMat.metalness !== 0) {
          sticker.capMat.metalness = 0;
        }
        if (isRealistic && 'clearcoat' in sticker.capMat) {
          sticker.capMat.clearcoat = vis.dimmed ? 0.08 : 1.0;
          sticker.capMat.clearcoatRoughness = vis.dimmed ? 0.55 : 0.055;
          sticker.capMat.roughness = vis.dimmed ? 0.68 : 0.14;
          sticker.capMat.envMapIntensity = vis.dimmed ? 0.24 : 0.72;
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

  const setAppearance = (next: CubeModelAppearance) => {
    const nextInternalsHex = normalizeHexColor(next.internalsColor, DEFAULT_INTERNALS_COLOR);
    const nextMagnetHex = normalizeHexColor(next.magnetColor, DEFAULT_MAGNET_COLOR);
    if (nextInternalsHex !== currentInternalsHex) {
      currentInternalsHex = nextInternalsHex;
      coreMat.color.set(resolveCubieBodyHex(nextInternalsHex));
      sphereMat.color.set(
        isRealistic ? resolveSpiderCoreHex(nextInternalsHex) : resolveFlatSphereHex(nextInternalsHex),
      );
      if (flatSeamWallMat) {
        flatSeamWallMat.color.set(resolveFlatSeamWallHex(nextInternalsHex));
        flatSeamWallMat.needsUpdate = true;
      }
      coreMat.needsUpdate = true;
      sphereMat.needsUpdate = true;
    }
    if (nextMagnetHex !== currentMagnetHex) {
      currentMagnetHex = nextMagnetHex;
      magnetMat.map = getMagnetCapsuleTexture(nextMagnetHex);
      magnetMat.needsUpdate = true;
    }
  };

  const dispose = () => {
    coreMat.dispose();
    flatSeamWallMat?.dispose();
    sphereMat.dispose();
    magnetMat.dispose();
    for (const mat of disposableMats) mat.dispose();
  };

  return {
    cubeRoot,
    turnPivot,
    cubies,
    syncState,
    setAppearance,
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
    // Crisp 3-value graphic diagram rig: U brightest, F clean true midtone, R cool soft shadow
    const ambient = new THREE.AmbientLight(0xffffff, 1.15);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.55);
    const key = new THREE.DirectionalLight(0xffffff, 1.65);
    key.position.set(-2.6, 6.8, 5.6);
    const fill = new THREE.DirectionalLight(0xf1f5f9, 0.52);
    fill.position.set(6.0, 1.8, 2.0);
    const rim = new THREE.DirectionalLight(0xe2e8f0, 0.42);
    rim.position.set(0.5, 1.5, -6.0);
    scene.add(ambient, hemi, key, fill, rim);
    return () => {
      scene.remove(ambient, hemi, key, fill, rim);
    };
  }

  let envTarget: THREE.WebGLRenderTarget | null = null;
  const prevEnv = scene.environment;
  if (renderer) {
    envTarget = createStudioSoftboxEnv(renderer);
    scene.environment = envTarget.texture;
  }

  // Balanced photographic studio rig — bright soft fill keeps frosted white internals clean & outer shells vivid
  const ambient = new THREE.AmbientLight(0xffffff, 0.34);
  const hemi = new THREE.HemisphereLight(0xf8fafc, 0x64748b, 0.58);
  const key = new THREE.DirectionalLight(0xffffff, 2.15);
  key.position.set(4.5, 6.8, 5.2);
  const fill = new THREE.DirectionalLight(0xe4eeff, 0.82);
  fill.position.set(-5.2, 2.2, 3.2);
  const rim = new THREE.DirectionalLight(0xfff8eb, 0.88);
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
