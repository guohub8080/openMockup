/**
 * Parametric Single Paper Sheet (`paper-sheet` · 一页纸):
 *  - Simplified single-leaf book / archival print sheet with true developable cylindrical 4-corner curl!
 *  - Independent Top-Left, Top-Right, Bottom-Left, and Bottom-Right corner curl controls (-1..+1),
 *    adjustable curl zone radius, diagonal fold angle, gentle table arch, optional corner rounding,
 *    and flat vs. upright standing posture.
 *  - Watertight 2-sided solid geometry with finite physical thickness (`FrontSide` front mesh,
 *    separate `FrontSide` back mesh, and 4 closed cut-paper perimeter strips):
 *    the back face uses its own independent blank matte paper material (`paperSheetBack`),
 *    guaranteeing the front artwork NEVER bleeds or mirrors onto the back!
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { ControlDef, ModelBuildOutput, ModelSpec, ParamMap } from './types';

interface CurlArcTable {
  readonly steps: number;
  readonly xArc: Float32Array;
  readonly yArc: Float32Array;
}

/** Precompute arclength-exact cylindrical curl profile for smooth C² paper bending */
function buildCurlTable(curlAmount: number, steps = 128): CurlArcTable {
  const xArc = new Float32Array(steps + 1);
  const yArc = new Float32Array(steps + 1);
  const sign = curlAmount >= 0 ? 1 : -1;
  // Max bend angle ~129° at |curl| = 1.0 so corners genuinely curl over and reveal the blank underside
  const thetaMax = Math.abs(curlAmount) * 2.25;
  const dq = 1 / steps;

  let cx = 0;
  let cy = 0;
  for (let i = 1; i <= steps; i++) {
    const qMid = (i - 0.5) * dq;
    // C² smooth hinge ramp (zero curvature at q=0, increasing organically toward corner tip)
    const theta = sign * thetaMax * Math.pow(qMid, 1.55);
    cx += Math.cos(theta) * dq;
    cy += Math.sin(theta) * dq;
    xArc[i] = cx;
    yArc[i] = cy;
  }
  return { steps, xArc, yArc };
}

function sampleCurlTable(tbl: CurlArcTable, q: number): [number, number] {
  const clamped = q <= 0 ? 0 : q >= 1 ? 1 : q;
  const f = clamped * tbl.steps;
  const i0 = Math.min(tbl.steps - 1, Math.floor(f));
  const t = f - i0;
  const x = tbl.xArc[i0] + (tbl.xArc[i0 + 1] - tbl.xArc[i0]) * t;
  const y = tbl.yArc[i0] + (tbl.yArc[i0 + 1] - tbl.yArc[i0]) * t;
  return [x, y];
}

interface CornerCurlDef {
  cx: number;
  cz: number;
  sx: number; // +1 or -1 pointing inward along X
  sz: number; // +1 or -1 pointing inward along Z
  table: CurlArcTable;
}

function buildPaperSheet(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();

  const W = Math.max(4, Number(params.width ?? 21.0));
  const H = Math.max(4, Number(params.height ?? 29.7));
  const T = Math.max(0.01, Math.min(0.25, Number(params.thickness ?? 0.03)));
  const cornerRound = Math.max(0, Math.min(Math.min(W, H) * 0.35, Number(params.cornerRound ?? 0.0)));

  const curlTL = Math.max(-1, Math.min(1, Number(params.curlTopLeft ?? 0.08)));
  const curlTR = Math.max(-1, Math.min(1, Number(params.curlTopRight ?? 0.18)));
  const curlBL = Math.max(-1, Math.min(1, Number(params.curlBottomLeft ?? 0.04)));
  const curlBR = Math.max(-1, Math.min(1, Number(params.curlBottomRight ?? 0.46)));
  const curlRadiusFrac = Math.max(0.15, Math.min(0.82, Number(params.curlRadius ?? 0.44)));
  const curlAngleDeg = Math.max(15, Math.min(75, Number(params.curlAngle ?? 45)));
  const archWave = Math.max(-0.6, Math.min(0.6, Number(params.archWave ?? 0.04)));

  const nx = 48;
  const ny = 64;
  const cols = nx + 1;
  const rows = ny + 1;
  const gridCount = cols * rows;

  const halfW = W * 0.5;
  const halfH = H * 0.5;
  const halfT = T * 0.5;
  const innerW = Math.max(0, halfW - cornerRound);
  const innerH = Math.max(0, halfH - cornerRound);

  const alpha = THREE.MathUtils.degToRad(curlAngleDeg);
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);
  const hingeReach = Math.max(1.5, curlRadiusFrac * Math.min(W, H));

  // Active curled corners (TL = (-W/2, -H/2), TR = (+W/2, -H/2), BL = (-W/2, +H/2), BR = (+W/2, +H/2))
  const corners: CornerCurlDef[] = [];
  if (Math.abs(curlTL) > 0.002) {
    corners.push({ cx: -halfW, cz: -halfH, sx: 1, sz: 1, table: buildCurlTable(curlTL) });
  }
  if (Math.abs(curlTR) > 0.002) {
    corners.push({ cx: halfW, cz: -halfH, sx: -1, sz: 1, table: buildCurlTable(curlTR) });
  }
  if (Math.abs(curlBL) > 0.002) {
    corners.push({ cx: -halfW, cz: halfH, sx: 1, sz: -1, table: buildCurlTable(curlBL) });
  }
  if (Math.abs(curlBR) > 0.002) {
    corners.push({ cx: halfW, cz: halfH, sx: -1, sz: -1, table: buildCurlTable(curlBR) });
  }

  // 1. Evaluate deformed mid-surface positions & planar UVs
  const midPos = new Float32Array(gridCount * 3);
  const uvFront = new Float32Array(gridCount * 2);
  const uvBack = new Float32Array(gridCount * 2);

  for (let j = 0; j < rows; j++) {
    const vRaw = j / ny;
    for (let i = 0; i < cols; i++) {
      const uRaw = i / nx;
      const idx = j * cols + i;

      let x0 = (uRaw - 0.5) * W;
      let z0 = (0.5 - vRaw) * H;

      // Smooth bijection onto rounded corner quadrants without pinching UVs
      if (cornerRound > 0.001) {
        const ax = Math.abs(x0);
        const az = Math.abs(z0);
        if (ax > innerW && az > innerH) {
          const dx = ax - innerW;
          const dz = az - innerH;
          const dist = Math.hypot(dx, dz);
          if (dist > 1e-6) {
            const scale = Math.max(dx, dz) / dist;
            x0 = Math.sign(x0) * (innerW + dx * scale);
            z0 = Math.sign(z0) * (innerH + dz * scale);
          }
        }
      }

      const u = THREE.MathUtils.clamp(x0 / W + 0.5, 0, 1);
      const v = THREE.MathUtils.clamp(0.5 - z0 / H, 0, 1);
      uvFront[idx * 2] = u;
      uvFront[idx * 2 + 1] = v;
      // Mirror U horizontally on the back so back-side artwork reads un-mirrored when flipped around Y!
      uvBack[idx * 2] = 1 - u;
      uvBack[idx * 2 + 1] = v;

      let px = x0;
      let py = archWave * 2.2 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      let pz = z0;

      // Superpose arclength-exact cylindrical curl from each active corner
      for (const c of corners) {
        const dxIn = (x0 - c.cx) * c.sx;
        const dzIn = (z0 - c.cz) * c.sz;
        const s = dxIn * cosA + dzIn * sinA;
        if (s < hingeReach) {
          const tDist = hingeReach - s;
          const q = tDist / hingeReach;
          const [xA, yA] = sampleCurlTable(c.table, q);
          const pullIn = hingeReach * (q - xA);
          px += c.sx * cosA * pullIn;
          pz += c.sz * sinA * pullIn;
          py += hingeReach * yA;
        }
      }

      midPos[idx * 3] = px;
      midPos[idx * 3 + 1] = py;
      midPos[idx * 3 + 2] = pz;
    }
  }

  // 2. Compute smooth analytical finite-difference vertex normals across the deformed mid-surface
  const normals = new Float32Array(gridCount * 3);
  const duVec = new THREE.Vector3();
  const dvVec = new THREE.Vector3();
  const nVec = new THREE.Vector3();

  for (let j = 0; j < rows; j++) {
    const jPrev = Math.max(0, j - 1);
    const jNext = Math.min(rows - 1, j + 1);
    for (let i = 0; i < cols; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(cols - 1, i + 1);

      const idxL = (j * cols + iPrev) * 3;
      const idxR = (j * cols + iNext) * 3;
      const idxD = (jPrev * cols + i) * 3;
      const idxU = (jNext * cols + i) * 3;

      duVec.set(midPos[idxR] - midPos[idxL], midPos[idxR + 1] - midPos[idxL + 1], midPos[idxR + 2] - midPos[idxL + 2]);
      dvVec.set(midPos[idxU] - midPos[idxD], midPos[idxU + 1] - midPos[idxD + 1], midPos[idxU + 2] - midPos[idxD + 2]);
      nVec.crossVectors(duVec, dvVec);
      if (nVec.lengthSq() < 1e-10) {
        nVec.set(0, 1, 0);
      } else {
        nVec.normalize();
      }

      const idx = (j * cols + i) * 3;
      normals[idx] = nVec.x;
      normals[idx + 1] = nVec.y;
      normals[idx + 2] = nVec.z;
    }
  }

  // 3. Offset front (+halfT * N) and back (-halfT * N) faces, and ground exact minY onto Y = 0
  const frontPos = new Float32Array(gridCount * 3);
  const backPos = new Float32Array(gridCount * 3);
  const backNormals = new Float32Array(gridCount * 3);
  let minY = Infinity;

  for (let k = 0; k < gridCount; k++) {
    const o = k * 3;
    const nxv = normals[o];
    const nyv = normals[o + 1];
    const nzv = normals[o + 2];

    const fx = midPos[o] + nxv * halfT;
    const fy = midPos[o + 1] + nyv * halfT;
    const fz = midPos[o + 2] + nzv * halfT;

    const bx = midPos[o] - nxv * halfT;
    const by = midPos[o + 1] - nyv * halfT;
    const bz = midPos[o + 2] - nzv * halfT;

    frontPos[o] = fx;
    frontPos[o + 1] = fy;
    frontPos[o + 2] = fz;

    backPos[o] = bx;
    backPos[o + 1] = by;
    backPos[o + 2] = bz;

    backNormals[o] = -nxv;
    backNormals[o + 1] = -nyv;
    backNormals[o + 2] = -nzv;

    if (fy < minY) minY = fy;
    if (by < minY) minY = by;
  }

  if (Number.isFinite(minY)) {
    for (let k = 0; k < gridCount; k++) {
      frontPos[k * 3 + 1] -= minY;
      backPos[k * 3 + 1] -= minY;
    }
  }

  // 4. Build Front & Back indexed BufferGeometries (strictly FrontSide — ZERO bleed-through!)
  const frontIndices: number[] = [];
  const backIndices: number[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const v00 = j * cols + i;
      const v10 = v00 + 1;
      const v01 = v00 + cols;
      const v11 = v01 + 1;
      // Front CCW (+N)
      frontIndices.push(v00, v10, v11, v00, v11, v01);
      // Back CCW (-N)
      backIndices.push(v00, v11, v10, v00, v01, v11);
    }
  }

  const frontGeo = new THREE.BufferGeometry();
  frontGeo.setAttribute('position', new THREE.BufferAttribute(frontPos, 3));
  frontGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  frontGeo.setAttribute('uv', new THREE.BufferAttribute(uvFront, 2));
  frontGeo.setIndex(frontIndices);

  const backGeo = new THREE.BufferGeometry();
  backGeo.setAttribute('position', new THREE.BufferAttribute(backPos, 3));
  backGeo.setAttribute('normal', new THREE.BufferAttribute(backNormals, 3));
  backGeo.setAttribute('uv', new THREE.BufferAttribute(uvBack, 2));
  backGeo.setIndex(backIndices);

  // 5. Build 4 closed cut-paper perimeter edge strips around the sheet for a watertight 2-manifold solid
  const edgePositions: number[] = [];
  const edgeUvs: number[] = [];
  const edgeIndices: number[] = [];

  const pushEdgeStrip = (ringIndices: number[]) => {
    const baseVert = edgePositions.length / 3;
    const count = ringIndices.length;
    for (let s = 0; s < count; s++) {
      const gIdx = ringIndices[s] * 3;
      const uFrac = s / Math.max(1, count - 1);
      // Front perimeter vertex
      edgePositions.push(frontPos[gIdx], frontPos[gIdx + 1], frontPos[gIdx + 2]);
      edgeUvs.push(uFrac, 1);
      // Back perimeter vertex
      edgePositions.push(backPos[gIdx], backPos[gIdx + 1], backPos[gIdx + 2]);
      edgeUvs.push(uFrac, 0);
    }
    for (let s = 0; s < count - 1; s++) {
      const f0 = baseVert + s * 2;
      const b0 = f0 + 1;
      const f1 = f0 + 2;
      const b1 = f0 + 3;
      edgeIndices.push(f0, b0, b1, f0, b1, f1);
    }
  };

  // Perimeter traversal ordered so cross((b0-f0), (b1-f0)) points cleanly OUTWARD on all 4 edges:
  // Bottom edge (j = 0, i = 0 -> nx)
  const bottomRing: number[] = [];
  for (let i = 0; i <= nx; i++) bottomRing.push(i);
  pushEdgeStrip(bottomRing);

  // Right edge (i = nx, j = 0 -> ny)
  const rightRing: number[] = [];
  for (let j = 0; j <= ny; j++) rightRing.push(j * cols + nx);
  pushEdgeStrip(rightRing);

  // Top edge (j = ny, i = nx -> 0)
  const topRing: number[] = [];
  for (let i = nx; i >= 0; i--) topRing.push(ny * cols + i);
  pushEdgeStrip(topRing);

  // Left edge (i = 0, j = ny -> 0)
  const leftRing: number[] = [];
  for (let j = ny; j >= 0; j--) leftRing.push(j * cols);
  pushEdgeStrip(leftRing);

  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
  edgeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(edgeUvs, 2));
  edgeGeo.setIndex(edgeIndices);
  edgeGeo.computeVertexNormals();

  const group = new THREE.Group();
  group.name = 'PaperSheetGroup';

  const frontMesh = new THREE.Mesh(frontGeo, mats.paperSheetFront);
  frontMesh.name = 'PaperSheetFront';
  frontMesh.castShadow = true;
  frontMesh.receiveShadow = true;
  group.add(frontMesh);

  const backMesh = new THREE.Mesh(backGeo, mats.paperSheetBack);
  backMesh.name = 'PaperSheetBack';
  backMesh.castShadow = true;
  backMesh.receiveShadow = true;
  group.add(backMesh);

  const edgeMesh = new THREE.Mesh(edgeGeo, mats.paperSheetEdge);
  edgeMesh.name = 'PaperSheetEdges';
  edgeMesh.castShadow = true;
  edgeMesh.receiveShadow = true;
  group.add(edgeMesh);

  group.updateMatrixWorld(true);
  const boundingBox = new THREE.Box3().setFromObject(group);

  let vertices = 0;
  let triangles = 0;
  for (const m of [frontMesh, backMesh, edgeMesh]) {
    const g = m.geometry;
    vertices += g.attributes.position.count;
    triangles += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  }

  return {
    group,
    boundingBox,
    stats: {
      vertices,
      triangles,
      buildMs: performance.now() - t0,
      metrics: [
        { label: 'Sheet Size', value: `${W.toFixed(1)} × ${H.toFixed(1)} cm` },
        { label: 'Thickness', value: `${(T * 10).toFixed(2)} mm` },
        { label: 'Back Face', value: 'Independent Blank Matte' },
      ],
    },
  };
}

const PAPER_SHEET_CONTROLS: ControlDef[] = [
  { kind: 'slider', key: 'width', label: '宽度 (Width)', min: 6, max: 42, step: 0.1, unit: 'cm', group: '纸张尺寸 (Paper Size)' },
  { kind: 'slider', key: 'height', label: '高度 (Height)', min: 6, max: 45, step: 0.1, unit: 'cm', group: '纸张尺寸 (Paper Size)' },
  { kind: 'slider', key: 'thickness', label: '纸张厚度 (Thickness)', min: 0.01, max: 0.15, step: 0.01, unit: 'cm', group: '纸张尺寸 (Paper Size)' },
  { kind: 'slider', key: 'cornerRound', label: '四角圆角 (Corner Radius)', min: 0, max: 2.5, step: 0.05, unit: 'cm', group: '纸张尺寸 (Paper Size)' },

  { kind: 'slider', key: 'curlTopLeft', label: '左上角卷曲 (Top-Left)', min: -1.0, max: 1.0, step: 0.02, group: '四角卷曲 (Corner Curl)' },
  { kind: 'slider', key: 'curlTopRight', label: '右上角卷曲 (Top-Right)', min: -1.0, max: 1.0, step: 0.02, group: '四角卷曲 (Corner Curl)' },
  { kind: 'slider', key: 'curlBottomLeft', label: '左下角卷曲 (Bottom-Left)', min: -1.0, max: 1.0, step: 0.02, group: '四角卷曲 (Corner Curl)' },
  { kind: 'slider', key: 'curlBottomRight', label: '右下角卷曲 (Bottom-Right)', min: -1.0, max: 1.0, step: 0.02, group: '四角卷曲 (Corner Curl)' },
  { kind: 'slider', key: 'curlRadius', label: '卷曲影响范围 (Curl Radius)', min: 0.15, max: 0.8, step: 0.02, group: '四角卷曲 (Corner Curl)' },
  { kind: 'slider', key: 'curlAngle', label: '卷曲折角方向 (Fold Angle)', min: 15, max: 75, step: 1, unit: '°', group: '四角卷曲 (Corner Curl)' },

  { kind: 'slider', key: 'archWave', label: '纸面整体微拱 (Gentle Arch)', min: -0.6, max: 0.6, step: 0.02, group: '姿态与摆放 (Posture)' },
  {
    kind: 'action-row',
    key: 'quickPosture',
    label: '一键摆放姿态 (Quick Posture)',
    group: '姿态与摆放 (Posture)',
    buttons: [
      { action: 'sheet:flat', label: '平放 (Flat)' },
      { action: 'sheet:angled', label: '斜立 (Angled)' },
      { action: 'sheet:upright', label: '竖立 (Upright)' },
    ],
  },
];

export const PAPER_SHEET_MODEL_SPEC: ModelSpec = {
  id: 'paper-sheet',
  category: 'books',
  name: 'Single Paper Sheet (一页纸 · 四角卷曲)',
  pluginTag: 'SingleSheet',
  defaultParams: () => ({
    width: 21.0,
    height: 29.7,
    thickness: 0.03,
    cornerRound: 0.0,
    curlTopLeft: 0.08,
    curlTopRight: 0.18,
    curlBottomLeft: 0.04,
    curlBottomRight: 0.46,
    curlRadius: 0.44,
    curlAngle: 45,
    archWave: 0.04,
  }),
  controls: PAPER_SHEET_CONTROLS,
  build: buildPaperSheet,
};
