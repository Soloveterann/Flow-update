import * as THREE from 'three';
import {FACES} from '../../data/slots';
import {gridToStickerKey, resolveStickerVisual, type CubeStickerMap} from '../../domain/cube';
import type {CrossColor, FaceId, MaskingMode, SlotName} from '../../types';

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

function getCornerRadii(rw: number, cl: number): [number, number, number, number] {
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
      for (let i = 0; i <= 10; i++) {
        const ang = startAng + ((endAng - startAng) * i) / 10;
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

function createStickerGeometry(rw: number, cl: number): THREE.BufferGeometry {
  const outerRadii = getCornerRadii(rw, cl);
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

  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const o1 = outerPts[i];
    const o2 = outerPts[next];
    const i1 = innerPts[i];
    const i2 = innerPts[next];

    pushTri(capPos, capNorm, [0, 0, zCap], [i1.x, i1.y, zCap], [i2.x, i2.y, zCap], [0, 0, 1]);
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

export interface CubieStickerMesh {
  homeKey: string;
  mesh: THREE.Mesh;
  capMat: THREE.MeshLambertMaterial;
  sideMat: THREE.MeshLambertMaterial;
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
  coreGeo: THREE.BoxGeometry;
  sphereGeo: THREE.SphereGeometry;
  stickerGeometries: THREE.BufferGeometry[];
}

let sharedCubeGeometries: SharedCubeGeometries | null = null;

function getSharedCubeGeometries(): SharedCubeGeometries {
  if (sharedCubeGeometries) return sharedCubeGeometries;
  const coreGeo = new THREE.BoxGeometry(0.815, 0.815, 0.815);
  const sphereGeo = new THREE.SphereGeometry(1.32, 20, 20);
  const stickerGeometries: THREE.BufferGeometry[] = [];
  for (let rw = 0; rw < 3; rw++) {
    for (let cl = 0; cl < 3; cl++) {
      stickerGeometries.push(createStickerGeometry(rw, cl));
    }
  }
  sharedCubeGeometries = {coreGeo, sphereGeo, stickerGeometries};
  return sharedCubeGeometries;
}

export function createCubeModel(): CubeModelHandle {
  const cubeRoot = new THREE.Group();
  const turnPivot = new THREE.Group();
  cubeRoot.add(turnPivot);

  const {coreGeo, sphereGeo, stickerGeometries} = getSharedCubeGeometries();
  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#090B10'),
    roughness: 0.78,
    metalness: 0.04,
  });
  const sphereMesh = new THREE.Mesh(sphereGeo, coreMat);
  cubeRoot.add(sphereMesh);

  const bezelMat = new THREE.MeshBasicMaterial({color: new THREE.Color('#05070B')});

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
          const geo = stickerGeometries[rw * 3 + cl];
          const capMat = new THREE.MeshLambertMaterial({color: new THREE.Color('#ffffff')});
          const sideMat = new THREE.MeshLambertMaterial({color: new THREE.Color('#666666')});
          disposableMats.push(capMat, sideMat);

          const mesh = new THREE.Mesh(geo, [bezelMat, capMat, sideMat]);
          orientStickerMesh(mesh, face);
          group.add(mesh);
          stickers.push({homeKey, mesh, capMat, sideMat});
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
        sticker.capMat.color.set(vis.color);
        tempColor.set(vis.color).multiplyScalar(0.38);
        sticker.sideMat.color.copy(tempColor);
        if (vis.dimmed) {
          sticker.capMat.emissive.setHex(0);
          sticker.capMat.emissiveIntensity = 0;
        } else if (vis.highlighted) {
          sticker.capMat.emissive.set(vis.color);
          sticker.capMat.emissiveIntensity = 0.08;
        } else {
          sticker.capMat.emissive.setHex(0);
          sticker.capMat.emissiveIntensity = 0;
        }
      }
    }
  };

  const dispose = () => {
    coreMat.dispose();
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

export function setupLighting(scene: THREE.Scene): () => void {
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
