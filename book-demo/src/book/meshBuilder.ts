/**
 * Parametric 3D Book Mesh Builder for Three.js.
 * Implements:
 * - Thick page block discretization + Solver D leaf grid
 * - Deterministic MT19937(seed=100) randomized leaves
 * - Arc-length UV + 3-side continuous leavesWrapMapping
 * - Hardcover NLERP rounded board & headband bevels + inner recess
 * - Continuous wrapCover UV matrix
 * - Thin watertight soft covers, Dust Jacket, and Magazine metallic staples
 */
import * as THREE from 'three';
import { MultiCurve, Vec2, add2, dist2, norm2, scale2, sub2, v2 } from './bezier';
import { MT19937 } from './mt19937';
import { BookDiagnostics, BookSkeleton2D, PageBlockSpec, PageFaceRole, StapleSpec, buildBookSkeleton, safeCoverThickness } from './presets';
import { ManualBookGraph } from './manualGraph';
import { BaseBoardFrame, generateLeafGrid, trimToX } from './solvers';
import { BookParams } from './types';

export interface BookMaterialSet {
  frontCover: THREE.MeshStandardMaterial;
  backCover: THREE.MeshStandardMaterial;
  spine: THREE.MeshStandardMaterial;
  wrapCover: THREE.MeshStandardMaterial;
  coverInner: THREE.MeshStandardMaterial;
  coverEdge: THREE.MeshStandardMaterial;
  headband: THREE.MeshStandardMaterial;
  dustJacket: THREE.MeshStandardMaterial;
  dustJacketInner: THREE.MeshStandardMaterial;
  page1: THREE.MeshStandardMaterial;
  page2: THREE.MeshStandardMaterial;
  stepbackFront: THREE.MeshStandardMaterial;
  invisiblePage: THREE.MeshStandardMaterial;
  leaves: THREE.MeshStandardMaterial;
  staple: THREE.MeshStandardMaterial;
}

export interface BlueprintBlockData {
  id: string;
  curve0: Vec2[];
  curve1: Vec2[];
  spinePart: Vec2[];
  sampledLeaves: Vec2[][];
}

export interface BlueprintData {
  bookType: BookParams['bookType'];
  preset: BookParams['preset'];
  spine: Vec2[];
  frontCover: Vec2[];
  backCover: Vec2[];
  headband?: Vec2[];
  dustJacket?: Vec2[];
  blocks: BlueprintBlockData[];
  staples?: StapleSpec[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  editableGraph?: ManualBookGraph;
}

export interface BuildStats {
  vertices: number;
  triangles: number;
  rawNLeaves: number;
  renderedLeaves: number;
  nSamples: number;
  buildMs: number;
  diagnostics: BookDiagnostics;
}

export interface BookBuildResult {
  group: THREE.Group;
  blueprint: BlueprintData;
  stats: BuildStats;
  boundingBox: THREE.Box3;
}

const MAX_COMPLEX_LEAVES_PER_BLOCK = 260;

/** Lightweight geometry accumulator for crisp indexed/non-indexed BufferGeometry construction */
class GeoBuilder {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];

  addVertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    return idx;
  }

  addTri(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  addQuad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  /** Add a flat quad with auto-computed outward normal from cross((p1-p0), (p2-p0)) */
  addFlatQuad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    uv3: [number, number],
  ): void {
    const ax = p1[0] - p0[0];
    const ay = p1[1] - p0[1];
    const az = p1[2] - p0[2];
    const bx = p2[0] - p0[0];
    const by = p2[1] - p0[1];
    const bz = p2[2] - p0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz);
    if (l > 1e-12) {
      nx /= l;
      ny /= l;
      nz /= l;
    } else {
      nx = 0;
      ny = 1;
      nz = 0;
    }
    const i0 = this.addVertex(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
    const i1 = this.addVertex(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
    const i2 = this.addVertex(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
    const i3 = this.addVertex(p3[0], p3[1], p3[2], nx, ny, nz, uv3[0], uv3[1]);
    this.addQuad(i0, i1, i2, i3);
  }

  build(recomputeNormals = false): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setIndex(this.indices);
    if (recomputeNormals) {
      geo.computeVertexNormals();
    }
    return geo;
  }
}

function cumulativeLengths(pts: Vec2[]): number[] {
  const out = new Array<number>(pts.length);
  out[0] = 0;
  for (let i = 1; i < pts.length; i++) {
    out[i] = out[i - 1] + dist2(pts[i - 1], pts[i]);
  }
  return out;
}

/** Sample tangent normals along a 2D polyline (returns (-dy, +dx) normalized) */
function polylineNormals(pts: Vec2[]): Vec2[] {
  const n = pts.length;
  const norms = new Array<Vec2>(n);
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const l = Math.hypot(dx, dy);
    norms[i] = l > 1e-12 ? { x: -dy / l, y: dx / l } : { x: 0, y: 1 };
  }
  return norms;
}

/** Quarter-circle Z half-height at arc-length s along a sheet of length totalLen with rounded outer fore-edge corners */
function zHalfAtS(sVal: number, totalLen: number, height: number, cornerRadius: number): number {
  const hH = height * 0.5;
  const R = Math.max(0, Math.min(cornerRadius, totalLen * 0.42, hH * 0.84));
  if (R <= 1e-4) return hH;
  const cornerStart = totalLen - R;
  if (sVal <= cornerStart) return hH;
  const u = Math.min(R, Math.max(0, sVal - cornerStart));
  return hH - R + Math.sqrt(Math.max(0, R * R - u * u));
}

/** Sample a polyline at exact arc-length sVal via linear interpolation */
function samplePolylineAtS(pts: Vec2[], cumS: number[], sVal: number): Vec2 {
  const n = pts.length;
  if (sVal <= 0) return pts[0];
  const total = cumS[n - 1];
  if (sVal >= total) return pts[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cumS[mid] <= sVal) lo = mid;
    else hi = mid;
  }
  const segL = Math.max(1e-9, cumS[hi] - cumS[lo]);
  const alpha = (sVal - cumS[lo]) / segL;
  return {
    x: pts[lo].x + alpha * (pts[hi].x - pts[lo].x),
    y: pts[lo].y + alpha * (pts[hi].y - pts[lo].y),
  };
}

/**
 * Resample a polyline with exact equal-angle cosine spacing in the outer corner zone [L - R, L]
 * so every 3D quarter-circle rounded corner is razor-smooth from 0° to 90°!
 */
function resamplePolylineWithRoundedCorner(pts: Vec2[], cornerRadius: number, height: number, nCornerArc = 10): Vec2[] {
  const cumS = cumulativeLengths(pts);
  const totalLen = cumS[pts.length - 1];
  const R = Math.max(0, Math.min(cornerRadius, totalLen * 0.42, height * 0.42));
  if (R <= 0.01) return pts;

  const cornerStart = totalLen - R;
  const bodySteps = Math.max(8, pts.length - 1);
  const out: Vec2[] = [];
  for (let i = 0; i < bodySteps; i++) {
    out.push(samplePolylineAtS(pts, cumS, (i / bodySteps) * cornerStart));
  }
  for (let k = 0; k <= nCornerArc; k++) {
    const theta = (Math.PI * 0.5 * k) / nCornerArc;
    const sAt = cornerStart + R * Math.sin(theta);
    out.push(samplePolylineAtS(pts, cumS, sAt));
  }
  return out;
}

/** Add a flat quad oriented so its cross-product normal has positive dot product with targetDir */
function addOriented3DQuad(
  gb: GeoBuilder,
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  targetDir: [number, number, number],
  uvA: [number, number],
  uvB: [number, number],
  uvC: [number, number],
  uvD: [number, number],
): void {
  const e1x = b[0] - a[0];
  const e1y = b[1] - a[1];
  const e1z = b[2] - a[2];
  const e2x = c[0] - a[0];
  const e2y = c[1] - a[1];
  const e2z = c[2] - a[2];
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const dot = nx * targetDir[0] + ny * targetDir[1] + nz * targetDir[2];
  if (dot >= 0) {
    gb.addFlatQuad(a, b, c, d, uvA, uvB, uvC, uvD);
  } else {
    gb.addFlatQuad(a, d, c, b, uvA, uvD, uvC, uvB);
  }
}

/**
 * Generate a leaf polyline matrix supporting both physical arc-length trimming (Solver D)
 * and guillotine X-coordinate trimming (Magazine Closed / Spread stacks),
 * plus optional cosine-spaced rounded outer fore-edge corner resampling!
 */
function buildLeafPolylines(
  block: PageBlockSpec,
  pageWidth: number,
  pageHeight: number,
  lengthAdj: number,
  nLeaves: number,
  nSamples: number,
  cornerRadius = 0,
): Vec2[][] {
  let leaves: Vec2[][];
  if (block.guillotineX === undefined) {
    leaves = generateLeafGrid(
      block.curve0,
      block.curve1,
      block.spinePart,
      pageWidth,
      lengthAdj,
      nLeaves,
      nSamples,
      block.spineNormalSign ?? 1,
    );
  } else {
    // Guillotine X-trimmed leaf grid (Magazine Closed / SpreadBeginning right stack)
    leaves = new Array(nLeaves);
    for (let i = 0; i < nLeaves; i++) {
      const t = nLeaves > 1 ? i / (nLeaves - 1) : 0;
      const mixed = MultiCurve.mix(block.curve0, block.curve1, t);
      const sPt = block.spinePart.get(t);
      const seg0 = mixed.segments[0];
      const dx = sPt.x - seg0.p1.x;
      const dy = sPt.y - seg0.p1.y;
      seg0.set(
        v2(seg0.p1.x + dx, seg0.p1.y + dy),
        v2(seg0.p2.x + dx, seg0.p2.y + dy),
        seg0.p3,
        seg0.p4,
      );
      const trimmed = trimToX(mixed, block.guillotineX);
      leaves[i] = trimmed.sample(nSamples);
    }
  }

  if (cornerRadius > 0.01) {
    for (let i = 0; i < leaves.length; i++) {
      leaves[i] = resamplePolylineWithRoundedCorner(leaves[i], cornerRadius, pageHeight, 10);
    }
  }
  return leaves;
}

/**
 * Build an extruded printed page surface along a 2D polyline.
 * Auto-orients triangle winding so outward normal points away from `interiorRef` polyline,
 * and auto-orients horizontal U so printed text ALWAYS reads left-to-right!
 */
function buildPrintedPageMesh(
  pts: Vec2[],
  interiorRef: Vec2[],
  height: number,
  material: THREE.Material,
  name: string,
  cornerRadius = 0,
): THREE.Mesh {
  const n = pts.length;
  const s = cumulativeLengths(pts);
  const totalLen = Math.max(1e-6, s[n - 1]);
  const rawNorms = polylineNormals(pts);

  // Determine outward normal sign using midpoint comparison against interior neighbor leaf
  const mid = Math.floor(n * 0.5);
  const away = sub2(pts[mid], interiorRef[mid]);
  const dot = rawNorms[mid].x * away.x + rawNorms[mid].y * away.y;
  const flipWinding = dot < 0;

  // Determine U direction for right-reading text (viewed from outward normal side, -Z is top v=1)
  const outNorm = flipWinding ? scale2(rawNorms[mid], -1) : rawNorms[mid];
  const travel = sub2(pts[n - 1], pts[0]);
  const screenRightX = outNorm.y;
  const screenRightY = -outNorm.x;
  const mirrorU = travel.x * screenRightX + travel.y * screenRightY < 0;

  const gb = new GeoBuilder();

  for (let j = 0; j < n; j++) {
    const p = pts[j];
    const nrm = flipWinding ? scale2(rawNorms[j], -1) : rawNorms[j];
    const uRaw = s[j] / totalLen;
    const u = mirrorU ? 1 - uRaw : uRaw;
    const zh = zHalfAtS(s[j], totalLen, height, cornerRadius);
    const vTop = 0.5 + zh / height;
    const vBot = 0.5 - zh / height;
    // top vertex (z = -zh, v = vTop), bottom vertex (z = +zh, v = vBot)
    gb.addVertex(p.x, p.y, -zh, nrm.x, nrm.y, 0, u, vTop);
    gb.addVertex(p.x, p.y, +zh, nrm.x, nrm.y, 0, u, vBot);
  }

  for (let j = 0; j < n - 1; j++) {
    const t0 = j * 2;
    const b0 = t0 + 1;
    const t1 = t0 + 2;
    const b1 = t0 + 3;
    // Cross((t1-t0), (b0-t0)) = (dx, dy, 0) x (0, 0, +H) = (+dy*H, -dx*H, 0) = -rawNorm
    // Cross((b0-t0), (t1-t0)) = (+rawNorm)!
    if (!flipWinding) {
      gb.addQuad(t0, b0, b1, t1);
    } else {
      gb.addQuad(t0, t1, b1, b0);
    }
  }

  const mesh = new THREE.Mesh(gb.build(), material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Build book block paper edges (Top, Bottom, Fore-edge):
 * - Simple smooth mode or
 * - Deterministic MT19937(100) randomized stepped complexLeaves mode
 * with exact arc-length UV & optional 3-side leavesWrapMapping.
 */
function buildLeavesEdgeMesh(
  leaves: Vec2[][],
  height: number,
  params: BookParams,
  material: THREE.Material,
  name: string,
  cornerRadius = 0,
): THREE.Mesh {
  const nLeaves = leaves.length;
  const nSamples = leaves[0].length;
  const hasRoundCorner = cornerRadius > 0.01;

  // Fore-edge cumulative thickness arc-length e_i for U coordinate
  const eLen = new Array<number>(nLeaves);
  eLen[0] = 0;
  for (let i = 1; i < nLeaves; i++) {
    eLen[i] = eLen[i - 1] + dist2(leaves[i - 1][nSamples - 1], leaves[i][nSamples - 1]);
  }
  const totalE = Math.max(1e-6, eLen[nLeaves - 1]);

  // Representative page length L for wrap UV
  const midS = cumulativeLengths(leaves[Math.floor(nLeaves * 0.5)]);
  const avgL = Math.max(1e-6, midS[nSamples - 1]);
  const wrapS = 2 * avgL + height;

  const vTopAt = (sVal: number, leafLen: number): number =>
    params.leavesWrapMapping ? sVal / wrapS : sVal / Math.max(1e-6, leafLen);
  const vBotAt = (sVal: number, leafLen: number): number =>
    params.leavesWrapMapping ? 1 - sVal / wrapS : sVal / Math.max(1e-6, leafLen);
  const vForeTop = params.leavesWrapMapping ? avgL / wrapS : 1.0;
  const vForeBot = params.leavesWrapMapping ? (avgL + height) / wrapS : 0.0;

  // Helper: orient a 2D XY quad at fixed Z so its normal points strictly (0, 0, targetNz)
  const addOrientedZQuad = (
    gb: GeoBuilder,
    p00: Vec2,
    p10: Vec2,
    p11: Vec2,
    p01: Vec2,
    z: number,
    targetNz: 1 | -1,
    u0: number,
    u1: number,
    v0: number,
    v1: number,
  ): void => {
    const crossZ = (p10.x - p00.x) * (p01.y - p00.y) - (p10.y - p00.y) * (p01.x - p00.x);
    const i00 = gb.addVertex(p00.x, p00.y, z, 0, 0, targetNz, u0, v0);
    const i10 = gb.addVertex(p10.x, p10.y, z, 0, 0, targetNz, u0, v1);
    const i11 = gb.addVertex(p11.x, p11.y, z, 0, 0, targetNz, u1, v1);
    const i01 = gb.addVertex(p01.x, p01.y, z, 0, 0, targetNz, u1, v0);
    if (crossZ * targetNz >= 0) {
      gb.addQuad(i00, i10, i11, i01);
    } else {
      gb.addQuad(i00, i01, i11, i10);
    }
  };

  // Determine fore-edge outward normal orientation (away from j = nSamples - 2)
  const midI = Math.floor(nLeaves * 0.5);
  const foreOutDir = sub2(leaves[midI][nSamples - 1], leaves[midI][nSamples - 2]);
  const foreStepDir = sub2(leaves[Math.min(nLeaves - 1, midI + 1)][nSamples - 1], leaves[Math.max(0, midI - 1)][nSamples - 1]);
  const foreNaturalDot = -foreStepDir.y * foreOutDir.x + foreStepDir.x * foreOutDir.y;
  const flipFore = foreNaturalDot < 0;

  const gb = new GeoBuilder();
  const useComplex = params.complexLeaves && (params.leavesOffsetH > 1e-4 || params.leavesOffsetV > 1e-4);

  const leafS = leaves.map((pts) => cumulativeLengths(pts));
  const leafZHalf = leaves.map((_, i) => {
    const sArr = leafS[i];
    const len = sArr[nSamples - 1];
    const zh = new Float32Array(nSamples);
    for (let j = 0; j < nSamples; j++) {
      zh[j] = zHalfAtS(sArr[j], len, height, cornerRadius);
    }
    return zh;
  });

  if (!useComplex) {
    // --- SIMPLE SMOOTH MODE ---
    for (let i = 0; i < nLeaves - 1; i++) {
      const u0 = eLen[i] / totalE;
      const u1 = eLen[i + 1] / totalE;
      const l0 = leaves[i];
      const l1 = leaves[i + 1];
      const s0 = leafS[i];
      const s1 = leafS[i + 1];
      const zh0 = leafZHalf[i];
      const zh1 = leafZHalf[i + 1];
      const len0 = s0[nSamples - 1];
      const len1 = s1[nSamples - 1];

      for (let j = 0; j < nSamples - 1; j++) {
        const vt0 = vTopAt(0.5 * (s0[j] + s1[j]), 0.5 * (len0 + len1));
        const vt1 = vTopAt(0.5 * (s0[j + 1] + s1[j + 1]), 0.5 * (len0 + len1));
        const vb0 = vBotAt(0.5 * (s0[j] + s1[j]), 0.5 * (len0 + len1));
        const vb1 = vBotAt(0.5 * (s0[j + 1] + s1[j + 1]), 0.5 * (len0 + len1));

        if (!hasRoundCorner || (zh0[j] === zh0[j + 1] && zh1[j] === zh1[j + 1])) {
          addOrientedZQuad(gb, l0[j], l0[j + 1], l1[j + 1], l1[j], -zh0[j], -1, u0, u1, vt0, vt1);
          addOrientedZQuad(gb, l0[j], l0[j + 1], l1[j + 1], l1[j], +zh0[j], +1, u0, u1, vb0, vb1);
        } else {
          const tDir = norm2(sub2(l0[j + 1], l0[j]));
          addOriented3DQuad(
            gb,
            [l0[j].x, l0[j].y, -zh0[j]],
            [l0[j + 1].x, l0[j + 1].y, -zh0[j + 1]],
            [l1[j + 1].x, l1[j + 1].y, -zh1[j + 1]],
            [l1[j].x, l1[j].y, -zh1[j]],
            [tDir.x, tDir.y, -1],
            [u0, vt0],
            [u0, vt1],
            [u1, vt1],
            [u1, vt0],
          );
          addOriented3DQuad(
            gb,
            [l0[j].x, l0[j].y, +zh0[j]],
            [l0[j + 1].x, l0[j + 1].y, +zh0[j + 1]],
            [l1[j + 1].x, l1[j + 1].y, +zh1[j + 1]],
            [l1[j].x, l1[j].y, +zh1[j]],
            [tDir.x, tDir.y, +1],
            [u0, vb0],
            [u0, vb1],
            [u1, vb1],
            [u1, vb0],
          );
        }
      }

      // Fore-edge quad between leaf i and i+1 (joins rounded corners seamlessly at ±zhEnd!)
      const pA = l0[nSamples - 1];
      const pB = l1[nSamples - 1];
      const zEndA = zh0[nSamples - 1];
      const zEndB = zh1[nSamples - 1];
      const tEdge = sub2(pB, pA);
      const lEdge = Math.hypot(tEdge.x, tEdge.y);
      let fnx = lEdge > 1e-9 ? -tEdge.y / lEdge : 1;
      let fny = lEdge > 1e-9 ? tEdge.x / lEdge : 0;
      if (flipFore) {
        fnx = -fnx;
        fny = -fny;
      }
      const v0 = gb.addVertex(pA.x, pA.y, -zEndA, fnx, fny, 0, u0, vForeTop);
      const v1 = gb.addVertex(pA.x, pA.y, +zEndA, fnx, fny, 0, u0, vForeBot);
      const v2 = gb.addVertex(pB.x, pB.y, +zEndB, fnx, fny, 0, u1, vForeBot);
      const v3 = gb.addVertex(pB.x, pB.y, -zEndB, fnx, fny, 0, u1, vForeTop);
      if (!flipFore) {
        gb.addQuad(v0, v1, v2, v3);
      } else {
        gb.addQuad(v0, v3, v2, v1);
      }
    }
  } else {
    // --- DETERMINISTIC MT19937(seed=100) RANDOMIZED LEAVES MODE ---
    const rng = new MT19937(100);
    const nSlabs = nLeaves - 1;
    const dhArr = new Float32Array(nSlabs);
    const dvArr = new Float32Array(nSlabs);

    for (let i = 0; i < nSlabs; i++) {
      const r1 = rng.nextFloat();
      const r2 = rng.nextFloat();
      if (i === 0 || i === nSlabs - 1) {
        dhArr[i] = 0;
        dvArr[i] = 0;
      } else {
        dhArr[i] = r2 * params.leavesOffsetH;
        dvArr[i] = (r1 - 0.5) * params.leavesOffsetV;
      }
    }

    for (let i = 0; i < nSlabs; i++) {
      const u0 = eLen[i] / totalE;
      const u1 = eLen[i + 1] / totalE;
      const l0 = leaves[i];
      const l1 = leaves[i + 1];
      const s0 = leafS[i];
      const zh0 = leafZHalf[i];
      const zh1 = leafZHalf[i + 1];
      const len0 = s0[nSamples - 1];
      const dh = dhArr[i];
      const dv = dvArr[i];
      const zTopEnd = -zh0[nSamples - 1] + dv;
      const zBotEnd = +zh0[nSamples - 1] + dv;

      // Fore-edge tangent direction for horizontal leaf extension
      const t0 = norm2(sub2(l0[nSamples - 1], l0[nSamples - 2]));
      const t1 = norm2(sub2(l1[nSamples - 1], l1[nSamples - 2]));
      const p0Ext = add2(l0[nSamples - 1], scale2(t0, dh));
      const p1Ext = add2(l1[nSamples - 1], scale2(t1, dh));

      // 1. Top & Bottom leaf faces along j = 0..nSamples-1 (including rounded outer corner arc!)
      for (let j = 0; j < nSamples - 1; j++) {
        const vt0 = vTopAt(s0[j], len0);
        const vt1 = vTopAt(s0[j + 1], len0);
        const vb0 = vBotAt(s0[j], len0);
        const vb1 = vBotAt(s0[j + 1], len0);

        if (!hasRoundCorner || (zh0[j] === zh0[j + 1] && zh1[j] === zh1[j + 1])) {
          addOrientedZQuad(gb, l0[j], l0[j + 1], l1[j + 1], l1[j], -zh0[j] + dv, -1, u0, u1, vt0, vt1);
          addOrientedZQuad(gb, l0[j], l0[j + 1], l1[j + 1], l1[j], +zh0[j] + dv, +1, u0, u1, vb0, vb1);
        } else {
          const tDir = norm2(sub2(l0[j + 1], l0[j]));
          addOriented3DQuad(
            gb,
            [l0[j].x, l0[j].y, -zh0[j] + dv],
            [l0[j + 1].x, l0[j + 1].y, -zh0[j + 1] + dv],
            [l1[j + 1].x, l1[j + 1].y, -zh1[j + 1] + dv],
            [l1[j].x, l1[j].y, -zh1[j] + dv],
            [tDir.x, tDir.y, -1],
            [u0, vt0],
            [u0, vt1],
            [u1, vt1],
            [u1, vt0],
          );
          addOriented3DQuad(
            gb,
            [l0[j].x, l0[j].y, +zh0[j] + dv],
            [l0[j + 1].x, l0[j + 1].y, +zh0[j + 1] + dv],
            [l1[j + 1].x, l1[j + 1].y, +zh1[j + 1] + dv],
            [l1[j].x, l1[j].y, +zh1[j] + dv],
            [tDir.x, tDir.y, +1],
            [u0, vb0],
            [u0, vb1],
            [u1, vb1],
            [u1, vb0],
          );
        }
      }

      // 2. Fore-edge extension cap on Top & Bottom + side micro-walls when dh > 0
      if (dh > 1e-5) {
        const vtLast = vTopAt(len0, len0);
        const vbLast = vBotAt(len0, len0);
        addOrientedZQuad(gb, l0[nSamples - 1], p0Ext, p1Ext, l1[nSamples - 1], zTopEnd, -1, u0, u1, vtLast, vForeTop);
        addOrientedZQuad(gb, l0[nSamples - 1], p0Ext, p1Ext, l1[nSamples - 1], zBotEnd, +1, u0, u1, vbLast, vForeBot);

        const base0 = l0[nSamples - 1];
        const base1 = l1[nSamples - 1];
        if (!flipFore) {
          gb.addFlatQuad(
            [base0.x, base0.y, zTopEnd],
            [p0Ext.x, p0Ext.y, zTopEnd],
            [p0Ext.x, p0Ext.y, zBotEnd],
            [base0.x, base0.y, zBotEnd],
            [u0, vForeTop],
            [u0, vForeTop],
            [u0, vForeBot],
            [u0, vForeBot],
          );
          gb.addFlatQuad(
            [base1.x, base1.y, zTopEnd],
            [base1.x, base1.y, zBotEnd],
            [p1Ext.x, p1Ext.y, zBotEnd],
            [p1Ext.x, p1Ext.y, zTopEnd],
            [u1, vForeTop],
            [u1, vForeBot],
            [u1, vForeBot],
            [u1, vForeTop],
          );
        } else {
          gb.addFlatQuad(
            [base0.x, base0.y, zTopEnd],
            [base0.x, base0.y, zBotEnd],
            [p0Ext.x, p0Ext.y, zBotEnd],
            [p0Ext.x, p0Ext.y, zTopEnd],
            [u0, vForeTop],
            [u0, vForeBot],
            [u0, vForeBot],
            [u0, vForeTop],
          );
          gb.addFlatQuad(
            [base1.x, base1.y, zTopEnd],
            [p1Ext.x, p1Ext.y, zTopEnd],
            [p1Ext.x, p1Ext.y, zBotEnd],
            [base1.x, base1.y, zBotEnd],
            [u1, vForeTop],
            [u1, vForeTop],
            [u1, vForeBot],
            [u1, vForeBot],
          );
        }
      }

      // 3. Fore-edge strip at extended endpoint
      const tEdge = sub2(p1Ext, p0Ext);
      const lEdge = Math.hypot(tEdge.x, tEdge.y);
      let fnx = lEdge > 1e-9 ? -tEdge.y / lEdge : 1;
      let fny = lEdge > 1e-9 ? tEdge.x / lEdge : 0;
      if (flipFore) {
        fnx = -fnx;
        fny = -fny;
      }
      const v0 = gb.addVertex(p0Ext.x, p0Ext.y, zTopEnd, fnx, fny, 0, u0, vForeTop);
      const v1 = gb.addVertex(p0Ext.x, p0Ext.y, zBotEnd, fnx, fny, 0, u0, vForeBot);
      const v2 = gb.addVertex(p1Ext.x, p1Ext.y, zBotEnd, fnx, fny, 0, u1, vForeBot);
      const v3 = gb.addVertex(p1Ext.x, p1Ext.y, zTopEnd, fnx, fny, 0, u1, vForeTop);
      if (!flipFore) {
        gb.addQuad(v0, v1, v2, v3);
      } else {
        gb.addQuad(v0, v3, v2, v1);
      }

      // 4. Vertical Z-step connector strip between slab i and i+1
      if (i < nSlabs - 1) {
        const dvNext = dvArr[i + 1];
        if (Math.abs(dvNext - dv) > 1e-5) {
          const stepStride = Math.max(1, Math.floor(nSamples / 24));
          for (let j = 0; j < nSamples - 1; j += stepStride) {
            const j2 = Math.min(nSamples - 1, j + stepStride);
            const pA = l1[j];
            const pB = l1[j2];
            const vtA = vTopAt(s0[j], len0);
            const vtB = vTopAt(s0[j2], len0);
            gb.addFlatQuad(
              [pA.x, pA.y, -zh1[j] + dv],
              [pB.x, pB.y, -zh1[j2] + dv],
              [pB.x, pB.y, -zh1[j2] + dvNext],
              [pA.x, pA.y, -zh1[j] + dvNext],
              [u1, vtA],
              [u1, vtB],
              [u1, vtB],
              [u1, vtA],
            );
            const vbA = vBotAt(s0[j], len0);
            const vbB = vBotAt(s0[j2], len0);
            gb.addFlatQuad(
              [pA.x, pA.y, +zh1[j] + dv],
              [pA.x, pA.y, +zh1[j] + dvNext],
              [pB.x, pB.y, +zh1[j2] + dvNext],
              [pB.x, pB.y, +zh1[j2] + dv],
              [u1, vbA],
              [u1, vbA],
              [u1, vbB],
              [u1, vbB],
            );
          }
        }
      }
    }
  }

  const mesh = new THREE.Mesh(gb.build(), material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

interface CoverUVRange {
  uStart: number;
  uEnd: number;
  /** Flip local U along curve before mapping into [uStart, uEnd] */
  invertLocalU: boolean;
}

/**
 * Hardcover rounded board / spine / headband builder with NLERP quarter-circle bevels.
 * Thickens INWARD from outer surface (d = 0) to inner surface (d = -localThick).
 * When `baseBoard` is provided (grooved Front/Back hardcover boards), samples groove segments adaptively
 * and thickens monotonically along the flat board base normal with realistic pressed-groove hinge thinning,
 * preventing concave-curvature bowtie self-intersections, spine penetration, and page-block clipping!
 */
function buildRoundedBoard(
  curve: MultiCurve,
  thickness: number,
  height: number,
  radiusIn: number,
  outNormalSign: 1 | -1,
  lod: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  uvRange: CoverUVRange,
  name: string,
  useInnerRecess = true,
  baseBoard?: BaseBoardFrame,
  wrappedArtwork = 0,
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = name;

  const curveLen = Math.max(0.05, curve.length());
  const targetSamples = Math.max(16, Math.floor(curveLen * 8.0 * lod));
  const pts = baseBoard ? curve.sampleAdaptive(10, targetSamples) : curve.sample(targetSamples);
  const nSamples = pts.length;
  const rawNorms = polylineNormals(pts);
  const outNorms = rawNorms.map((n) => scale2(n, outNormalSign));
  const s = cumulativeLengths(pts);
  const totalLen = Math.max(1e-6, s[nSamples - 1]);

  // Compute per-station safe thickening direction & local thickness
  const offsetDirs: Vec2[] = new Array(nSamples);
  const localThicks: number[] = new Array(nSamples);
  const innerPts: Vec2[] = new Array(nSamples);
  const tMinCloth = Math.min(0.025, thickness * 0.28);

  if (baseBoard) {
    const bOrig = baseBoard.origin;
    const bOut = baseBoard.nOut;
    for (let j = 0; j < nSamples; j++) {
      const p = pts[j];
      // Signed indentation INWARD from the un-grooved outer board plane (positive inside groove)
      const indent = Math.max(0, -((p.x - bOrig.x) * bOut.x + (p.y - bOrig.y) * bOut.y));
      // Real pressed hardcover joint groove thins the board/cloth hinge instead of punching rigid board thickness through pages!
      const lt = Math.max(tMinCloth, thickness - indent);
      offsetDirs[j] = bOut;
      localThicks[j] = lt;
      innerPts[j] = add2(p, scale2(bOut, -lt));
    }
  } else {
    for (let j = 0; j < nSamples; j++) {
      offsetDirs[j] = outNorms[j];
      localThicks[j] = thickness;
      innerPts[j] = add2(pts[j], scale2(outNorms[j], -thickness));
    }
  }

  // Smooth inner-surface normals computed directly from the actual inner polyline
  const rawInnerNorms = polylineNormals(innerPts);
  const innerInNorms = rawInnerNorms.map((n) => scale2(n, -outNormalSign));

  // Bevel radius, N_arc & wrappedArtwork bleed turn-in
  const rBase = Math.max(0.002, Math.min(radiusIn, thickness * 0.46, height * 0.15));
  const nArc = Math.max(2, Math.min(10, Math.floor(20 * Math.PI * rBase * lod + 1)));
  const hH = height * 0.5;
  const recess = useInnerRecess ? Math.min(0.005, 0.75 * thickness) : 0;
  const wBleed = useInnerRecess
    ? Math.max(0, Math.min(wrappedArtwork, totalLen * 0.42, Math.max(0, hH - rBase - 0.15)))
    : 0;
  const hTotalUV = height + 2 * wBleed;
  const vFaceTop = wBleed > 1e-4 ? 1.0 - wBleed / hTotalUV : 0.99;
  const vFaceBot = wBleed > 1e-4 ? wBleed / hTotalUV : 0.01;
  const pEdgeBase = Math.PI * rBase + Math.max(0, thickness - 2 * rBase);
  const wBackTurnIn = wBleed > pEdgeBase + 0.01 ? Math.min(wBleed - pEdgeBase, hH - rBase - 0.15) : 0;

  interface ProfilePt {
    d: number; // offset along offsetDir (0 = outer, -lt = inner)
    z: number; // [-hH, +hH]
    nd: number; // normal component along surface normal
    nz: number; // normal component along Z
    v: number; // UV v
    useOuterNorm: boolean;
  }

  // Build station-adaptive profile (same vertex count m across all stations so quad topology stays manifold!)
  const makeStationProfiles = (lt: number): { outer: ProfilePt[]; inner: ProfilePt[] } => {
    const r = Math.max(0.0015, Math.min(rBase, lt * 0.46, height * 0.15));
    const rec = Math.min(recess, lt * 0.25);

    const addQuarterArc = (
      arr: ProfilePt[],
      cd: number,
      cz: number,
      nAd: number,
      nAz: number,
      nBd: number,
      nBz: number,
      vA: number,
      vB: number,
      skipFirst: boolean,
      useOuterNorm: boolean,
    ): void => {
      for (let k = skipFirst ? 1 : 0; k <= nArc; k++) {
        const alpha = k / nArc;
        const rx = (1 - alpha) * nAd + alpha * nBd;
        const ry = (1 - alpha) * nAz + alpha * nBz;
        const rl = Math.hypot(rx, ry);
        const nd = rx / rl;
        const nz = ry / rl;
        arr.push({
          d: cd + r * nd,
          z: cz + r * nz,
          nd,
          nz,
          v: vA + alpha * (vB - vA),
          useOuterNorm,
        });
      }
    };

    const arcLen = Math.PI * 0.5 * r;
    const flatEdge = Math.max(0, lt - 2 * r);
    const vTopOuterBevelEnd = wBleed > 1e-4 ? Math.min(1.0, vFaceTop + arcLen / hTotalUV) : 1.0;
    const vTopEdgeEnd = wBleed > 1e-4 ? Math.min(1.0, vTopOuterBevelEnd + flatEdge / hTotalUV) : 1.0;
    const vTopInnerBevelEnd = wBleed > 1e-4 ? Math.min(1.0, vTopEdgeEnd + arcLen / hTotalUV) : 1.0;

    const vBotOuterBevelEnd = wBleed > 1e-4 ? Math.max(0.0, vFaceBot - arcLen / hTotalUV) : 0.0;
    const vBotEdgeEnd = wBleed > 1e-4 ? Math.max(0.0, vBotOuterBevelEnd - flatEdge / hTotalUV) : 0.0;
    const vBotInnerBevelEnd = wBleed > 1e-4 ? Math.max(0.0, vBotEdgeEnd - arcLen / hTotalUV) : 0.0;

    const outer: ProfilePt[] = [];
    if (wBackTurnIn > 0.005) {
      // Wrapped cloth turn-in flap folding continuously onto the inner board margin
      outer.push({ d: -lt, z: -hH + r + wBackTurnIn, nd: -1, nz: 0, v: 1.0, useOuterNorm: false });
      addQuarterArc(outer, -lt + r, -hH + r, -1, 0, 0, -1, vTopInnerBevelEnd, vTopEdgeEnd, false, false);
    } else {
      outer.push({ d: -lt + r, z: -hH, nd: 0, nz: -1, v: vTopEdgeEnd, useOuterNorm: true });
    }
    outer.push({ d: -r, z: -hH, nd: 0, nz: -1, v: vTopOuterBevelEnd, useOuterNorm: true });
    addQuarterArc(outer, -r, -hH + r, 0, -1, 1, 0, vTopOuterBevelEnd, vFaceTop, true, true);
    addQuarterArc(outer, -r, +hH - r, 1, 0, 0, 1, vFaceBot, vBotOuterBevelEnd, false, true);
    outer.push({ d: -lt + r, z: +hH, nd: 0, nz: 1, v: vBotEdgeEnd, useOuterNorm: true });
    if (wBackTurnIn > 0.005) {
      addQuarterArc(outer, -lt + r, +hH - r, 0, 1, -1, 0, vBotEdgeEnd, vBotInnerBevelEnd, true, false);
      outer.push({ d: -lt, z: +hH - r - wBackTurnIn, nd: -1, nz: 0, v: 0.0, useOuterNorm: false });
    }

    const inner: ProfilePt[] = [];
    if (wBackTurnIn > 0.005) {
      // Recessed center endpaper sits cleanly between the top & bottom cloth turn-in margins (zero Z-fighting!)
      const zInTop = -hH + r + wBackTurnIn;
      const zInBot = +hH - r - wBackTurnIn;
      inner.push({ d: -lt + rec, z: zInBot, nd: -1, nz: 0, v: 0.02, useOuterNorm: false });
      inner.push({ d: -lt + rec, z: zInTop, nd: -1, nz: 0, v: 0.98, useOuterNorm: false });
    } else {
      addQuarterArc(inner, -lt + r, +hH - r, 0, 1, -1, 0, 0.0, 0.02, false, false);
      inner.push({ d: -lt + rec, z: +hH - r, nd: -1, nz: 0, v: 0.02, useOuterNorm: false });
      inner.push({ d: -lt + rec, z: -hH + r, nd: -1, nz: 0, v: 0.98, useOuterNorm: false });
      addQuarterArc(inner, -lt + r, -hH + r, -1, 0, 0, -1, 0.98, 1.0, true, false);
    }

    return { outer, inner };
  };

  const sweepProfile = (which: 'outer' | 'inner', mat: THREE.Material, mapCoverU: boolean, suffix: string): THREE.Mesh => {
    const gb = new GeoBuilder();
    const m = makeStationProfiles(thickness)[which].length;
    for (let j = 0; j < nSamples; j++) {
      const p = pts[j];
      const oDir = offsetDirs[j];
      const nOut = outNorms[j];
      const nIn = innerInNorms[j];
      const prof = makeStationProfiles(localThicks[j])[which];
      const uLoc = uvRange.invertLocalU ? 1 - s[j] / totalLen : s[j] / totalLen;
      const u = mapCoverU ? uvRange.uStart + uLoc * (uvRange.uEnd - uvRange.uStart) : uLoc;

      for (let k = 0; k < m; k++) {
        const pr = prof[k];
        const vx = p.x + oDir.x * pr.d;
        const vy = p.y + oDir.y * pr.d;
        const vz = pr.z;
        const nx = pr.useOuterNorm ? nOut.x * pr.nd : -nIn.x * pr.nd;
        const ny = pr.useOuterNorm ? nOut.y * pr.nd : -nIn.y * pr.nd;
        const nz = pr.nz;
        gb.addVertex(vx, vy, vz, nx, ny, nz, u, pr.v);
      }
    }
    for (let j = 0; j < nSamples - 1; j++) {
      for (let k = 0; k < m - 1; k++) {
        const a = j * m + k;
        const b = a + 1;
        const c = (j + 1) * m + k + 1;
        const d = (j + 1) * m + k;
        if (outNormalSign > 0) {
          gb.addQuad(a, b, c, d);
        } else {
          gb.addQuad(a, d, c, b);
        }
      }
    }
    const mesh = new THREE.Mesh(gb.build(), mat);
    mesh.name = `${name}_${suffix}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  grp.add(sweepProfile('outer', outerMat, true, 'outer'));
  grp.add(sweepProfile('inner', innerMat, false, 'inner'));

  // Endcaps at j = 0 (hinge) and j = nSamples - 1 (fore-edge)
  const capGb = new GeoBuilder();
  const addEndCap = (idx: number, isEnd: boolean): void => {
    const p = pts[idx];
    const oDir = offsetDirs[idx];
    const lt = localThicks[idx];
    const tDir = isEnd
      ? norm2(sub2(pts[idx], pts[idx - 1]))
      : norm2(sub2(pts[idx], pts[idx + 1]));
    const pOutTop = [p.x, p.y, -hH] as [number, number, number];
    const pOutBot = [p.x, p.y, +hH] as [number, number, number];
    const pInBot = [p.x - oDir.x * lt, p.y - oDir.y * lt, +hH] as [number, number, number];
    const pInTop = [p.x - oDir.x * lt, p.y - oDir.y * lt, -hH] as [number, number, number];

    const e1 = [pOutBot[0] - pOutTop[0], pOutBot[1] - pOutTop[1], pOutBot[2] - pOutTop[2]];
    const e2 = [pInBot[0] - pOutTop[0], pInBot[1] - pOutTop[1], pInBot[2] - pOutTop[2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1];
    const cy = e1[2] * e2[0] - e1[0] * e2[2];
    const uCap = isEnd
      ? (uvRange.invertLocalU ? uvRange.uStart : uvRange.uEnd)
      : (uvRange.invertLocalU ? uvRange.uEnd : uvRange.uStart);

    if (cx * tDir.x + cy * tDir.y >= 0) {
      capGb.addFlatQuad(pOutTop, pOutBot, pInBot, pInTop, [uCap, 1], [uCap, 0], [uCap, 0], [uCap, 1]);
    } else {
      capGb.addFlatQuad(pOutTop, pInTop, pInBot, pOutBot, [uCap, 1], [uCap, 1], [uCap, 0], [uCap, 0]);
    }
  };
  addEndCap(0, false);
  addEndCap(nSamples - 1, true);
  const capMesh = new THREE.Mesh(capGb.build(), outerMat);
  capMesh.name = `${name}_caps`;
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  grp.add(capMesh);

  return grp;
}

/**
 * Watertight thin extruded sheet builder for Paperback/Stepback/RoundCorners/Magazine covers and HardCover Dust Jacket.
 * Thickens INWARD from outer surface (d = 0) by thickness along -outNormal.
 * Supports smooth 3D quarter-circle rounded outer fore-edge corners when cornerRadius > 0.01!
 */
function buildThinSheet(
  curve: MultiCurve,
  thickness: number,
  height: number,
  outNormalSign: 1 | -1,
  lod: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  uvRange: CoverUVRange,
  name: string,
  cornerRadius = 0,
  edgeMat?: THREE.Material,
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = name;

  const curveLen = Math.max(0.05, curve.length());
  const rawSamples = Math.max(20, Math.floor(curveLen * 8.0 * lod));
  const rawPts = curve.sample(rawSamples);
  const pts = cornerRadius > 0.01 ? resamplePolylineWithRoundedCorner(rawPts, cornerRadius, height, 10) : rawPts;
  const nSamples = pts.length;
  const rawNorms = polylineNormals(pts);
  const outNorms = rawNorms.map((n) => scale2(n, outNormalSign));
  const s = cumulativeLengths(pts);
  const totalLen = Math.max(1e-6, s[nSamples - 1]);
  const zhArr = s.map((sv) => zHalfAtS(sv, totalLen, height, cornerRadius));

  const outerGb = new GeoBuilder();
  const innerGb = new GeoBuilder();

  for (let j = 0; j < nSamples; j++) {
    const p = pts[j];
    const nOut = outNorms[j];
    const uLoc = uvRange.invertLocalU ? 1 - s[j] / totalLen : s[j] / totalLen;
    const u = uvRange.uStart + uLoc * (uvRange.uEnd - uvRange.uStart);
    const zh = zhArr[j];
    const vTop = 0.5 + zh / height;
    const vBot = 0.5 - zh / height;

    // Outer surface (d = 0)
    outerGb.addVertex(p.x, p.y, -zh, nOut.x, nOut.y, 0, u, vTop);
    outerGb.addVertex(p.x, p.y, +zh, nOut.x, nOut.y, 0, u, vBot);

    // Inner surface (d = -thickness)
    const ix = p.x - nOut.x * thickness;
    const iy = p.y - nOut.y * thickness;
    innerGb.addVertex(ix, iy, -zh, -nOut.x, -nOut.y, 0, 1 - uLoc, vTop);
    innerGb.addVertex(ix, iy, +zh, -nOut.x, -nOut.y, 0, 1 - uLoc, vBot);
  }

  for (let j = 0; j < nSamples - 1; j++) {
    const t0 = j * 2;
    const b0 = t0 + 1;
    const t1 = t0 + 2;
    const b1 = t0 + 3;
    if (outNormalSign > 0) {
      outerGb.addQuad(t0, b0, b1, t1);
      innerGb.addQuad(t0, t1, b1, b0);
    } else {
      outerGb.addQuad(t0, t1, b1, b0);
      innerGb.addQuad(t0, b0, b1, t1);
    }
  }

  // Seal top, bottom (including curved corner rim!), start, and fore-edge rims
  const rimGb = new GeoBuilder();
  for (let j = 0; j < nSamples - 1; j++) {
    const p0 = pts[j];
    const p1 = pts[j + 1];
    const n0 = outNorms[j];
    const n1 = outNorms[j + 1];
    const i0 = sub2(p0, scale2(n0, thickness));
    const i1 = sub2(p1, scale2(n1, thickness));
    const zh0 = zhArr[j];
    const zh1 = zhArr[j + 1];
    const uLoc0 = uvRange.invertLocalU ? 1 - s[j] / totalLen : s[j] / totalLen;
    const uLoc1 = uvRange.invertLocalU ? 1 - s[j + 1] / totalLen : s[j + 1] / totalLen;
    const u0 = uvRange.uStart + uLoc0 * (uvRange.uEnd - uvRange.uStart);
    const u1 = uvRange.uStart + uLoc1 * (uvRange.uEnd - uvRange.uStart);
    const vt0 = 0.5 + zh0 / height;
    const vt1 = 0.5 + zh1 / height;
    const vb0 = 0.5 - zh0 / height;
    const vb1 = 0.5 - zh1 / height;

    if (outNormalSign > 0) {
      rimGb.addFlatQuad([p0.x, p0.y, -zh0], [p1.x, p1.y, -zh1], [i1.x, i1.y, -zh1], [i0.x, i0.y, -zh0], [u0, vt0], [u1, vt1], [u1, vt1], [u0, vt0]);
      rimGb.addFlatQuad([p0.x, p0.y, +zh0], [i0.x, i0.y, +zh0], [i1.x, i1.y, +zh1], [p1.x, p1.y, +zh1], [u0, vb0], [u0, vb0], [u1, vb1], [u1, vb1]);
    } else {
      rimGb.addFlatQuad([p0.x, p0.y, -zh0], [i0.x, i0.y, -zh0], [i1.x, i1.y, -zh1], [p1.x, p1.y, -zh1], [u0, vt0], [u0, vt0], [u1, vt1], [u1, vt1]);
      rimGb.addFlatQuad([p0.x, p0.y, +zh0], [p1.x, p1.y, +zh1], [i1.x, i1.y, +zh1], [i0.x, i0.y, +zh0], [u0, vb0], [u1, vb1], [u1, vb1], [u0, vb0]);
    }
  }

  // Seal fore-edge vertical cap (critical for Stepback trimmed edge & RoundCorners!) and spine cap
  const addSheetEndCap = (idx: number, isEnd: boolean): void => {
    const p = pts[idx];
    const nOut = outNorms[idx];
    const zh = zhArr[idx];
    if (zh < 1e-4) return;
    const ip = sub2(p, scale2(nOut, thickness));
    const tDir = isEnd
      ? norm2(sub2(pts[idx], pts[idx - 1]))
      : norm2(sub2(pts[idx], pts[idx + 1]));
    const uCap = isEnd
      ? (uvRange.invertLocalU ? uvRange.uStart : uvRange.uEnd)
      : (uvRange.invertLocalU ? uvRange.uEnd : uvRange.uStart);
    const vTop = 0.5 + zh / height;
    const vBot = 0.5 - zh / height;
    addOriented3DQuad(
      rimGb,
      [p.x, p.y, -zh],
      [p.x, p.y, +zh],
      [ip.x, ip.y, +zh],
      [ip.x, ip.y, -zh],
      [tDir.x, tDir.y, 0],
      [uCap, vTop],
      [uCap, vBot],
      [uCap, vBot],
      [uCap, vTop],
    );
  };
  addSheetEndCap(0, false);
  addSheetEndCap(nSamples - 1, true);

  const mOuter = new THREE.Mesh(outerGb.build(), outerMat);
  mOuter.name = `${name}_outer`;
  mOuter.castShadow = true;
  mOuter.receiveShadow = true;

  const mInner = new THREE.Mesh(innerGb.build(), innerMat);
  mInner.name = `${name}_inner`;
  mInner.castShadow = true;
  mInner.receiveShadow = true;

  const mRim = new THREE.Mesh(rimGb.build(), edgeMat ?? outerMat);
  mRim.name = `${name}_rim`;
  mRim.castShadow = true;
  mRim.receiveShadow = true;

  grp.add(mOuter, mInner, mRim);
  return grp;
}

/** Build two metallic saddle-stitch staples for Magazine presets */
function buildStaples(staples: StapleSpec[], height: number, mat: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'magazine_staples';
  const zOffsets = [-0.24 * height, +0.24 * height];

  for (const st of staples) {
    const crownGeo = new THREE.CylinderGeometry(st.wireRadius, st.wireRadius, st.crownLength, 10);
    // Align cylinder (Y-axis) along Z-axis
    crownGeo.rotateX(Math.PI * 0.5);

    const endCapGeo = new THREE.SphereGeometry(st.wireRadius * 1.05, 8, 8);

    for (const zOff of zOffsets) {
      const m = new THREE.Mesh(crownGeo, mat);
      m.position.set(st.pos.x, st.pos.y, zOff);
      m.castShadow = true;
      grp.add(m);

      const c1 = new THREE.Mesh(endCapGeo, mat);
      c1.position.set(st.pos.x, st.pos.y, zOff - st.crownLength * 0.5);
      const c2 = new THREE.Mesh(endCapGeo, mat);
      c2.position.set(st.pos.x, st.pos.y, zOff + st.crownLength * 0.5);
      grp.add(c1, c2);
    }
  }
  return grp;
}

function resolveFaceMaterial(role: PageFaceRole, mats: BookMaterialSet): THREE.Material {
  switch (role) {
    case 'page1':
      return mats.page1;
    case 'page2':
    case 'page':
      return mats.page2;
    case 'stepback':
      return mats.stepbackFront;
    case 'invisible':
    default:
      return mats.invisiblePage;
  }
}

/**
 * Main entry point: solves 2D skeleton for any of the 21 presets, builds watertight 3D book Group,
 * grounds bottom onto Y = 0, centers horizontally in X, and returns blueprint & formula stats.
 */
export function buildBook(params: BookParams, materials: BookMaterialSet): BookBuildResult {
  const tStart = performance.now();
  const skeleton: BookSkeleton2D = buildBookSkeleton(params);

  const root = new THREE.Group();
  root.name = `book_${params.bookType}_${params.preset}`;

  const W = params.width;
  const H = params.height;
  const T = params.thickness;
  const tc = safeCoverThickness(params);
  const frontW = params.bookType === 'stepback' ? skeleton.coverWidth : W;
  const totalWrapWidth = W + T + frontW;
  const effCornerR =
    params.bookType === 'paperback-round' || params.bookType === 'paperback' || params.bookType === 'stepback'
      ? Math.max(0, params.cornerRadius ?? 0)
      : 0;

  // Continuous wrapCover UV matrix:
  // Back: [0, W/S_c], Spine: [W/S_c, (W+T)/S_c], Front: [(W+T)/S_c, 1.0]
  const frontUV: CoverUVRange = params.wrapCover
    ? { uStart: (W + T) / totalWrapWidth, uEnd: 1.0, invertLocalU: false }
    : { uStart: 0.0, uEnd: 1.0, invertLocalU: false };
  const spineUV: CoverUVRange = params.wrapCover
    ? { uStart: W / totalWrapWidth, uEnd: (W + T) / totalWrapWidth, invertLocalU: true }
    : { uStart: 0.0, uEnd: 1.0, invertLocalU: true };
  const backUV: CoverUVRange = params.wrapCover
    ? { uStart: 0.0, uEnd: W / totalWrapWidth, invertLocalU: true }
    : { uStart: 0.0, uEnd: 1.0, invertLocalU: true };

  const frontMat = params.wrapCover ? materials.wrapCover : materials.frontCover;
  const spineMat = params.wrapCover ? materials.wrapCover : materials.spine;
  const backMat = params.wrapCover ? materials.wrapCover : materials.backCover;

  // 1. Covers, Spine, Headband, Dust Jacket
  if (params.bookType === 'hardcover') {
    const hcBleed = Math.max(0, params.wrappedArtwork ?? 0);
    root.add(
      buildRoundedBoard(
        skeleton.frontCover,
        tc,
        H,
        params.coverRadius,
        +1,
        params.lod,
        frontMat,
        materials.coverInner,
        frontUV,
        'front_cover',
        true,
        skeleton.frontBaseBoard,
        hcBleed,
      ),
    );
    root.add(
      buildRoundedBoard(
        skeleton.backCover,
        tc,
        H,
        params.coverRadius,
        -1,
        params.lod,
        backMat,
        materials.coverInner,
        backUV,
        'back_cover',
        true,
        skeleton.backBaseBoard,
        hcBleed,
      ),
    );
    root.add(
      buildRoundedBoard(
        skeleton.spine,
        tc,
        H,
        params.coverRadius * 0.75,
        -1,
        params.lod,
        spineMat,
        materials.coverInner,
        spineUV,
        'spine_board',
        true,
        undefined,
        hcBleed,
      ),
    );

    if (skeleton.headband) {
      // Headband height & bevel safety clamps:
      // prevents headband from ever protruding above/below hardcover boards when leavesCoverGap is small!
      const rEff = Math.min(params.coverRadius, 0.5 * tc);
      const maxHbH = Math.max(0.001, params.leavesCoverGap - rEff);
      const clampedHbH = Math.max(0.001, Math.min(params.headbandHeight, maxHbH));
      const clampedHbR = Math.max(0.001, Math.min(params.headbandEdgeRadius, clampedHbH));
      const hbH = skeleton.pageHeight + 2 * clampedHbH;
      root.add(
        buildRoundedBoard(
          skeleton.headband,
          params.headbandThickness,
          hbH,
          clampedHbR,
          -1,
          params.lod,
          materials.headband,
          materials.headband,
          { uStart: 0, uEnd: 1, invertLocalU: false },
          'headband',
          false,
        ),
      );
    }

    if (skeleton.dustJacket) {
      const djEdgeMat = params.wrapArtworkToDustJacketEdge ? materials.dustJacket : materials.dustJacketInner;
      root.add(
        buildThinSheet(
          skeleton.dustJacket,
          Math.max(0.012, params.dustJacketThickness),
          H + 0.04,
          -1,
          params.lod,
          materials.dustJacket,
          materials.dustJacketInner,
          { uStart: 0, uEnd: 1, invertLocalU: true },
          'dust_jacket',
          0,
          djEdgeMat,
        ),
      );
    }
  } else if (
    params.bookType === 'paperback' ||
    params.bookType === 'stepback' ||
    params.bookType === 'paperback-round'
  ) {
    const frontEdgeMat = params.wrapArtworkToCoverEdge ? frontMat : materials.coverEdge;
    const backEdgeMat = params.wrapArtworkToCoverEdge ? backMat : materials.coverEdge;
    const spineEdgeMat = params.wrapArtworkToCoverEdge ? spineMat : materials.coverEdge;
    root.add(
      buildThinSheet(
        skeleton.frontCover,
        tc,
        H,
        +1,
        params.lod,
        frontMat,
        materials.coverInner,
        frontUV,
        'front_cover',
        effCornerR,
        frontEdgeMat,
      ),
    );
    root.add(
      buildThinSheet(
        skeleton.backCover,
        tc,
        H,
        -1,
        params.lod,
        backMat,
        materials.coverInner,
        backUV,
        'back_cover',
        effCornerR,
        backEdgeMat,
      ),
    );
    root.add(
      buildThinSheet(
        skeleton.spine,
        tc,
        H,
        -1,
        params.lod,
        spineMat,
        materials.coverInner,
        spineUV,
        'soft_spine',
        0,
        spineEdgeMat,
      ),
    );
  } else {
    // Magazine: continuous saddle-stitched Front & Back covers meeting at fold crease (no separate spine board)
    const magFrontUV: CoverUVRange = params.wrapCover
      ? { uStart: 0.5, uEnd: 1.0, invertLocalU: false }
      : { uStart: 0.0, uEnd: 1.0, invertLocalU: false };
    const magBackUV: CoverUVRange = params.wrapCover
      ? { uStart: 0.0, uEnd: 0.5, invertLocalU: true }
      : { uStart: 0.0, uEnd: 1.0, invertLocalU: true };
    const magFrontEdgeMat = params.wrapArtworkToCoverEdge ? frontMat : materials.coverEdge;
    const magBackEdgeMat = params.wrapArtworkToCoverEdge ? backMat : materials.coverEdge;

    root.add(
      buildThinSheet(
        skeleton.frontCover,
        tc,
        H,
        +1,
        params.lod,
        frontMat,
        materials.coverInner,
        magFrontUV,
        'magazine_front',
        0,
        magFrontEdgeMat,
      ),
    );
    root.add(
      buildThinSheet(
        skeleton.backCover,
        tc,
        H,
        -1,
        params.lod,
        backMat,
        materials.coverInner,
        magBackUV,
        'magazine_back',
        0,
        magBackEdgeMat,
      ),
    );
    if (skeleton.staples && skeleton.staples.length > 0) {
      root.add(buildStaples(skeleton.staples, H, materials.staple));
    }
  }

  // 2. Page Blocks (Solver D + printed faces + smooth/complexLeaves edges)
  const nSamples = Math.max(16, Math.floor(skeleton.pageWidth * 4.0 * params.lod));
  let totalRawLeaves = 0;
  let totalRenderedLeaves = 0;
  const bpBlocks: BlueprintBlockData[] = [];

  for (const block of skeleton.blocks) {
    const spineBlockLen = Math.max(0.05, block.spinePart.length());
    const rawNLeaves = Math.max(16, Math.floor(spineBlockLen * params.leavesPerCm));
    const renderedNLeaves = params.complexLeaves
      ? Math.min(rawNLeaves, MAX_COMPLEX_LEAVES_PER_BLOCK)
      : Math.min(rawNLeaves, 64);

    totalRawLeaves += rawNLeaves;
    totalRenderedLeaves += renderedNLeaves;

    const lengthAdj = params.bookType === 'hardcover' ? params.leavesLengthAdjustment : 0;
    const leaves = buildLeafPolylines(
      block,
      skeleton.pageWidth,
      skeleton.pageHeight,
      lengthAdj,
      renderedNLeaves,
      nSamples,
      effCornerR,
    );

    // Printed faces: leaf[0] (face0) and leaf[last] (face1)
    root.add(
      buildPrintedPageMesh(
        leaves[0],
        leaves[1],
        skeleton.pageHeight,
        resolveFaceMaterial(block.face0, materials),
        `block_${block.id}_face0`,
        effCornerR,
      ),
    );
    root.add(
      buildPrintedPageMesh(
        leaves[leaves.length - 1],
        leaves[leaves.length - 2],
        skeleton.pageHeight,
        resolveFaceMaterial(block.face1, materials),
        `block_${block.id}_face1`,
        effCornerR,
      ),
    );

    // Paper leaf edges (Top, Bottom, Fore-edge + rounded outer corners)
    root.add(
      buildLeavesEdgeMesh(
        leaves,
        skeleton.pageHeight,
        params,
        materials.leaves,
        `block_${block.id}_leaves`,
        effCornerR,
      ),
    );

    // Collect thinned leaf subset (up to 14 curves) for 2D XY Cross-Section Blueprint Canvas
    const bpLeaves: Vec2[][] = [];
    const maxPreview = 14;
    for (let k = 0; k < maxPreview; k++) {
      const idx = Math.round((k / (maxPreview - 1)) * (leaves.length - 1));
      bpLeaves.push(leaves[idx]);
    }

    bpBlocks.push({
      id: block.id,
      curve0: leaves[0],
      curve1: leaves[leaves.length - 1],
      spinePart: block.spinePart.sample(24),
      sampledLeaves: bpLeaves,
    });
  }

  // 3. Auto-ground onto studio floor Y = 0 and center horizontally in X
  const rawBox = new THREE.Box3().setFromObject(root);
  const centerX = 0.5 * (rawBox.min.x + rawBox.max.x);
  root.position.set(-centerX, -rawBox.min.y, 0);
  root.updateMatrixWorld(true);
  const groundedBox = new THREE.Box3().setFromObject(root);

  // 4. Tally geometry statistics
  let vertices = 0;
  let triangles = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geo = obj.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      if (pos) vertices += pos.count;
      if (geo.index) {
        triangles += geo.index.count / 3;
      } else if (pos) {
        triangles += pos.count / 3;
      }
    }
  });

  // 5. Build 2D Blueprint data & bounds (adaptive sampling so narrow 0.1 cm joint grooves render crisply!)
  const bpFront = skeleton.frontCover.sampleAdaptive(8, 56);
  const bpBack = skeleton.backCover.sampleAdaptive(8, 56);
  const bpSpine = skeleton.spine.sample(32);
  const bpHeadband = skeleton.headband?.sample(32);
  const bpDustJacket = skeleton.dustJacket?.sample(80);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const expandPts = (pts?: Vec2[]): void => {
    if (!pts) return;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  };
  expandPts(bpFront);
  expandPts(bpBack);
  expandPts(bpSpine);
  expandPts(bpHeadband);
  expandPts(bpDustJacket);
  for (const b of bpBlocks) {
    expandPts(b.curve0);
    expandPts(b.curve1);
  }

  const blueprint: BlueprintData = {
    bookType: params.bookType,
    preset: params.preset,
    spine: bpSpine,
    frontCover: bpFront,
    backCover: bpBack,
    headband: bpHeadband,
    dustJacket: bpDustJacket,
    blocks: bpBlocks,
    staples: skeleton.staples,
    bounds: { minX, maxX, minY, maxY },
    editableGraph: skeleton.editableGraph,
  };

  return {
    group: root,
    blueprint,
    stats: {
      vertices,
      triangles: Math.round(triangles),
      rawNLeaves: totalRawLeaves,
      renderedLeaves: totalRenderedLeaves,
      nSamples,
      buildMs: performance.now() - tStart,
      diagnostics: skeleton.diagnostics,
    },
    boundingBox: groundedBox,
  };
}
