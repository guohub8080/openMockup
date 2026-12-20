/**
 * Parametric Packaging Boxes & Folding Dieline Builders:
 *
 * 1. DielineBox (`dielines::*`):
 *    - `ecma-a20200103` (Reverse Tuck) & `ecma-a20200301` (Straight Tuck):
 *      * Proportions: w_glue = 0.1*L (taper 0.05*H), l_tuck = min(0.1*H, 0.3*W), h_dust = min(0.4*L, 0.8*W)
 *      * 7-vertex notched locking dust flaps
 *      * Cubic Bézier rounded tuck tongue with r = 0.5*l_tuck and kappa = 0.5522848 -> real SVG `C` paths
 *      * ±t_p paper-thickness panel nesting (panel 2/4 width W - t_p, lid depth W - t_p)
 *      * 12.1s anti-collision folding timeline:
 *        glue(90°) -> body(90°) -> bottomSide(90°) -> bottomTuck(120° pre-bend) -> bottomLid(90°) -> bottomTuck(120°->90°)
 *        -> topSide/topLid(-60° pre-open) & topTuck(90°) -> topSide(90°) -> topLid(90°) & topTuck(90°->110°->90°)
 *      * Cylindrical crease fillets N_bend = max(2, floor(32 * theta / 2pi))
 *    - `rigid-box` (Rigid Box):
 *      * 6 parameters (L, W, H, flap, sideFlap, wallThickness) + Inner/Outer dimension conversion
 *      * 4 feasibility clamps: flap <= min(H-2tp, (W-5tp)/2, (L-4tp)/2), sideFlap <= (L-1.5tp)/2
 *      * Square Double-Wall (wallT <= 2tp) AND Multi-Segment Rolled Hollow Rim (wallT > 2tp):
 *        N_seg = min(16, floor(wallT / max(0.01, tp))),
 *        bridgeWidth = sin(pi/(2*N_seg+2)) * (N_seg+1) * wallT + 2*tp, each rim crease folds 180° / (N_seg+1)
 *      * 5-step folding sequence (h1 -> h2 corner tabs -> h3/h3_int inner side walls -> v1 -> v2/v2_int inner front/back walls)
 * 2. RoundedBox:
 *    - Clamping `min/2 - 0.01` & `-0.001` anti-singularity nudge
 *    - 6 planar cores + 12 cylindrical edge fillets (16 segs/quarter-arc)
 *    - 8 variable-radius corners:
 *      * rV >= rTB -> Quarter-Torus patch
 *      * rTB > rV  -> Mitered-Sweep variable-radius patch
 *    - Optional inverted-normal `+0.0001 cm` Inside shell
 * 3. SlidingBox & TaggedBox: Parametric sliding drawer and retail hang-tab boxes.
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { Blueprint2DLayer, Blueprint2DScene, ModelSpec, ParamMap, finalizeModel } from './types';

const BEZIER_KAPPA = 0.5522848; // Quarter-circle cubic Bezier constant: 4*(sqrt(2)-1)/3

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Piece-wise linear keyframe track evaluator for dieline folding animation */
function evalTrack(t: number, keys: [number, number][]): number {
  if (keys.length === 0) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      const f = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
      return v0 + (v1 - v0) * f;
    }
  }
  return keys[keys.length - 1][1];
}

/** 2D contour command supporting exact straight lines and cubic Béziers (for both 3D mesh & SVG `C` export!) */
type ContourCmd =
  | { kind: 'M'; x: number; z: number }
  | { kind: 'L'; x: number; z: number }
  | { kind: 'C'; x1: number; z1: number; x2: number; z2: number; x: number; z: number };

function polyCmds(pts: [number, number][]): ContourCmd[] {
  const out: ContourCmd[] = [{ kind: 'M', x: pts[0][0], z: pts[0][1] }];
  for (let i = 1; i < pts.length; i++) {
    out.push({ kind: 'L', x: pts[i][0], z: pts[i][1] });
  }
  return out;
}

function sampleCmds2D(cmds: ContourCmd[], curveSegs = 12): [number, number][] {
  const pts: [number, number][] = [];
  let cx = 0;
  let cz = 0;
  for (const c of cmds) {
    if (c.kind === 'M' || c.kind === 'L') {
      pts.push([c.x, c.z]);
      cx = c.x;
      cz = c.z;
    } else {
      for (let i = 1; i <= curveSegs; i++) {
        const t = i / curveSegs;
        const u = 1 - t;
        const x = u * u * u * cx + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x;
        const z = u * u * u * cz + 3 * u * u * t * c.z1 + 3 * u * t * t * c.z2 + t * t * t * c.z;
        pts.push([x, z]);
      }
      cx = c.x;
      cz = c.z;
    }
  }
  return pts;
}

function offsetCmds(cmds: ContourCmd[], ox: number, oz: number): ContourCmd[] {
  return cmds.map((c) => {
    if (c.kind === 'C') {
      return { kind: 'C', x1: c.x1 + ox, z1: c.z1 + oz, x2: c.x2 + ox, z2: c.z2 + oz, x: c.x + ox, z: c.z + oz };
    }
    return { kind: c.kind, x: c.x + ox, z: c.z + oz };
  });
}

/**
 * Extrude an arbitrary 2D cardboard panel (with straight edges and/or cubic Bézier curves)
 * in local XZ plane from y = 0 (printed outer surface, facing -Y) to y = tp (inner liner, facing +Y).
 */
function makeCardboardPanelFromCmds(
  cmds: ContourCmd[],
  tp: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  edgeMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  for (const c of cmds) {
    if (c.kind === 'M') shape.moveTo(c.x, c.z);
    else if (c.kind === 'L') shape.lineTo(c.x, c.z);
    else shape.bezierCurveTo(c.x1, c.z1, c.x2, c.z2, c.x, c.z);
  }
  shape.closePath();

  const sampled = sampleCmds2D(cmds, 10);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of sampled) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const dx = Math.max(1e-4, maxX - minX);
  const dz = Math.max(1e-4, maxZ - minZ);

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: tp,
    bevelEnabled: false,
    curveSegments: 12,
  });

  // Map shape (x, z) -> 3D (x, y_extrude - tp, z):
  // Inner liner sits cleanly at y = 0 (so EVERY fold crease hinges at y = 0 with zero stair-stepping when flat!),
  // and outer printed face sits at y = -tp facing -Y.
  const pos = extrudeGeo.getAttribute('position');
  const uv = extrudeGeo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i);
    const sz = pos.getY(i);
    const sy = pos.getZ(i) - tp;
    pos.setXYZ(i, sx, sy, sz);
    // Outer face at y=-tp faces -Y (up = -Z, viewer right = (-Z) x (-Y) = -X)
    uv.setXY(i, 1 - (sx - minX) / dx, 1 - (sz - minZ) / dz);
  }
  const idx = extrudeGeo.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
      const x2 = pos.getX(i + 2), y2 = pos.getY(i + 2), z2 = pos.getZ(i + 2);
      pos.setXYZ(i + 1, x2, y2, z2);
      pos.setXYZ(i + 2, x1, y1, z1);
      const u1 = uv.getX(i + 1), v1 = uv.getY(i + 1);
      const u2 = uv.getX(i + 2), v2 = uv.getY(i + 2);
      uv.setXY(i + 1, u2, v2);
      uv.setXY(i + 2, u1, v1);
    }
  }
  extrudeGeo.computeVertexNormals();
  g.add(new THREE.Mesh(extrudeGeo, [outerMat, edgeMat]));

  // Inner white/kraft liner plane at y = +0.006 facing strictly +Y (handles both CW & CCW 2D panel contours cleanly!)
  const innerGeo = new THREE.ShapeGeometry(shape, 12);
  const ipos = innerGeo.getAttribute('position');
  for (let i = 0; i < ipos.count; i++) {
    ipos.setXYZ(i, ipos.getX(i), 0.006, ipos.getY(i));
  }
  const iidx = innerGeo.index;
  if (iidx) {
    // Verify triangle normal Y sign after (x, z) -> (x, 0.006, z) mapping; ensure strictly +Y outward!
    const ia = iidx.getX(0), ib = iidx.getX(1), ic = iidx.getX(2);
    const ux = ipos.getX(ib) - ipos.getX(ia), uz = ipos.getZ(ib) - ipos.getZ(ia);
    const vx = ipos.getX(ic) - ipos.getX(ia), vz = ipos.getZ(ic) - ipos.getZ(ia);
    const ny = uz * vx - ux * vz;
    if (ny < 0) {
      for (let i = 0; i < iidx.count; i += 3) {
        const b = iidx.getX(i + 1);
        iidx.setX(i + 1, iidx.getX(i + 2));
        iidx.setX(i + 2, b);
      }
    }
  }
  innerGeo.computeVertexNormals();
  g.add(new THREE.Mesh(innerGeo, innerMat));
  return g;
}

function makeCardboardPanel(
  pts: [number, number][],
  tp: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  edgeMat: THREE.Material,
): THREE.Group {
  return makeCardboardPanelFromCmds(polyCmds(pts), tp, outerMat, innerMat, edgeMat);
}

/**
 * Cylindrical crease fillet:
 * N_bend = max(2, floor(32 * theta / (2*pi))), outer bend radius = paperThickness!
 */
function makeCreaseFillet(
  axis: 'x' | 'z',
  spanStart: number,
  spanEnd: number,
  angleRad: number,
  tp: number,
  mat: THREE.Material,
): THREE.Mesh | null {
  const absA = Math.abs(angleRad);
  if (absA < 0.03) return null;
  const nBend = Math.max(2, Math.floor((32 * absA) / (2 * Math.PI)));
  const len = Math.abs(spanEnd - spanStart);
  const mid = 0.5 * (spanStart + spanEnd);
  const geo = new THREE.CylinderGeometry(tp * 0.55, tp * 0.55, len, nBend, 1, false);
  if (axis === 'x') {
    geo.rotateZ(Math.PI * 0.5);
    geo.translate(mid, -tp * 0.5, 0);
  } else {
    geo.rotateX(Math.PI * 0.5);
    geo.translate(0, -tp * 0.5, mid);
  }
  return new THREE.Mesh(geo, mat);
}

/**
 * ECMA Cubic-Bézier Rounded Tuck Flap Contour:
 * r = 0.5 * lTuck, kappa = 0.5522848 (quarter-circle Bézier control arm = 0.5522848 * r).
 * Spans x in [x0, x1], extends along `dirZ` (+1 or -1) by `lTuck` from z = 0.
 */
function buildEcmaTuckCmds(x0: number, x1: number, lTuck: number, dirZ: 1 | -1): ContourCmd[] {
  const w = Math.abs(x1 - x0);
  const r = Math.min(lTuck * 0.5, w * 0.45);
  const straight = lTuck - r;
  const c = r * BEZIER_KAPPA;
  const s = dirZ;

  // Trace around tuck flap perimeter: (x0,0) -> (x1,0) -> (x1, s*straight) -> Bézier -> (x1-r, s*lTuck) -> (x0+r, s*lTuck) -> Bézier -> (x0, s*straight)
  return [
    { kind: 'M', x: x0, z: 0 },
    { kind: 'L', x: x1, z: 0 },
    { kind: 'L', x: x1, z: s * straight },
    { kind: 'C', x1: x1, z1: s * (straight + c), x2: x1 - r + c, z2: s * lTuck, x: x1 - r, z: s * lTuck },
    { kind: 'L', x: x0 + r, z: s * lTuck },
    { kind: 'C', x1: x0 + r - c, z1: s * lTuck, x2: x0, z2: s * (straight + c), x: x0, z: s * straight },
  ];
}

/**
 * ECMA 7-Vertex Asymmetric Notched Locking Dust Flap:
 * - Hinge side near lid = xNear (shoulder 0.2*h -> notch (0.1*w, 0.25*h) -> slant (0.2*w, h))
 * - Far side away from lid = xFar (flat top to xFar - tp -> vertical drop to tp -> end at (xFar, 0))
 */
function buildEcmaDustFlapPts(
  xNear: number,
  xFar: number,
  hDust: number,
  tp: number,
  dirZ: 1 | -1,
): [number, number][] {
  const dirX = xFar >= xNear ? 1 : -1;
  const w = Math.abs(xFar - xNear);
  const s = dirZ;
  const farInset = Math.min(tp, w * 0.15);
  return [
    [xNear, 0],
    [xNear, s * hDust * 0.2],
    [xNear + dirX * (w * 0.1), s * hDust * 0.25],
    [xNear + dirX * (w * 0.2), s * hDust],
    [xFar - dirX * farInset, s * hDust],
    [xFar - dirX * farInset, s * farInset],
    [xFar, 0],
  ];
}

/** Export SVG 1.1 Tiny die-cut template with genuine `L` and `C` cubic Bézier paths */
function buildDielineSvg(
  cutCmdList: ContourCmd[][],
  creaseLines: [[number, number], [number, number]][],
  padding: number,
): string {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const cmds of cutCmdList) {
    for (const [x, y] of sampleCmds2D(cmds, 10)) expand(x, y);
  }
  const vx = minX - padding;
  const vy = minY - padding;
  const vw = maxX - minX + padding * 2;
  const vh = maxY - minY + padding * 2;

  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:openmockup="https://openmockup.dev/ns/dieline" version="1.1" baseProfile="tiny" width="${(vw * 10).toFixed(2)}mm" height="${(vh * 10).toFixed(2)}mm" viewBox="${vx.toFixed(3)} ${vy.toFixed(3)} ${vw.toFixed(3)} ${vh.toFixed(3)}">`,
    `  <!-- openMockup Parametric Dieline Export (1 unit = 1 cm, cubic Bezier kappa = 0.5522848) -->`,
    `  <g id="cut-lines" fill="none" stroke="#111827" stroke-width="0.06">`,
  ];
  for (const cmds of cutCmdList) {
    const dParts = cmds.map((c) => {
      if (c.kind === 'M') return `M ${c.x.toFixed(3)} ${c.z.toFixed(3)}`;
      if (c.kind === 'L') return `L ${c.x.toFixed(3)} ${c.z.toFixed(3)}`;
      return `C ${c.x1.toFixed(3)} ${c.z1.toFixed(3)} ${c.x2.toFixed(3)} ${c.z2.toFixed(3)} ${c.x.toFixed(3)} ${c.z.toFixed(3)}`;
    });
    lines.push(`    <path d="${dParts.join(' ')} Z" />`);
  }
  lines.push(`  </g>`);
  lines.push(`  <g id="crease-lines" fill="none" stroke="#d97706" stroke-width="0.05" stroke-dasharray="0.3 0.2">`);
  for (const [[x0, y0], [x1, y1]] of creaseLines) {
    lines.push(`    <path d="M ${x0.toFixed(3)} ${y0.toFixed(3)} L ${x1.toFixed(3)} ${y1.toFixed(3)}" />`);
  }
  lines.push(`  </g>`);
  lines.push(`</svg>`);
  return lines.join('\n');
}

export const dielineBoxSpec: ModelSpec = {
  id: 'dieline-box',
  category: 'boxes',
  name: 'Dieline Box (ECMA 对插/顺插 & RigidBox 1:1)',
  pluginTag: 'Boxes · Parametric Dielines',
  defaultParams: () => ({
    boxType: 'ecma-a20200103',
    dimensions: 'outer',
    length: 12.0,
    width: 7.0,
    height: 16.0,
    paperThickness: 0.12,
    progress: 0.88,
    flap: 3.0,
    sideFlap: 2.2,
    wallThickness: 0.6,
    templatePadding: 1.0,
    fluteDirection: 'horizontal',
  }),
  controls: [
    {
      kind: 'select',
      key: 'boxType',
      label: 'ECMA / Box Standard',
      group: 'Dieline Specification',
      options: [
        { value: 'ecma-a20200103', label: 'ECMA A20200103 (Reverse Tuck 对插盒)' },
        { value: 'ecma-a20200301', label: 'ECMA A20200301 (Straight Tuck 顺插盒)' },
        { value: 'rigid-box', label: 'RigidBox (空心/卷边双壁精品硬盒)' },
      ],
    },
    { kind: 'slider', key: 'progress', label: 'Fold Timeline Progress', min: 0, max: 1, step: 0.005, group: 'Dieline Specification' },
    {
      kind: 'select',
      key: 'dimensions',
      label: 'Dimension Reference',
      group: 'Dimensions',
      options: [
        { value: 'outer', label: 'Outer Dimensions (外径)' },
        { value: 'inner', label: 'Inner Dimensions (内径自动加板厚)' },
      ],
    },
    { kind: 'slider', key: 'length', label: 'Length (L)', min: 4, max: 26, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'width', label: 'Width / Depth (W)', min: 3, max: 20, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'height', label: 'Height (H)', min: 3, max: 30, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'paperThickness', label: 'Paper Thickness (t_p)', min: 0.03, max: 0.45, step: 0.01, unit: 'cm', group: 'Dimensions' },
    {
      kind: 'slider',
      key: 'flap',
      label: 'Rigid Inner Wall Depth (flap)',
      min: 0.8,
      max: 8.0,
      step: 0.1,
      unit: 'cm',
      group: 'RigidBox Double-Wall',
      showIf: (p) => p.boxType === 'rigid-box',
    },
    {
      kind: 'slider',
      key: 'sideFlap',
      label: 'Corner Glue Tab (side-flap)',
      min: 0.5,
      max: 6.0,
      step: 0.1,
      unit: 'cm',
      group: 'RigidBox Double-Wall',
      showIf: (p) => p.boxType === 'rigid-box',
    },
    {
      kind: 'slider',
      key: 'wallThickness',
      label: 'Hollow Rim Wall Thickness (>2tp = Rolled)',
      min: 0.05,
      max: 1.6,
      step: 0.05,
      unit: 'cm',
      group: 'RigidBox Double-Wall',
      showIf: (p) => p.boxType === 'rigid-box',
    },
    {
      kind: 'select',
      key: 'fluteDirection',
      label: 'Flute Edge (瓦楞纹理)',
      group: 'Dimensions',
      options: [
        { value: 'horizontal', label: 'Horizontal Corrugated' },
        { value: 'vertical', label: 'Vertical Corrugated' },
        { value: 'off', label: 'Solid Paperboard' },
      ],
    },
    {
      kind: 'note',
      group: 'Dieline Specification',
      text: 'ECMA Folding Carton: w_glue=0.1L, l_tuck=min(0.1H,0.3W) w/ κ=0.5522848 Bézier, h_dust=min(0.4L,0.8W) 7-pt notched flap, 12.1s timeline (120°/-60°/110° over-bend). RigidBox: 4 clamps + square/rolled hollow wall.',
    },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const boxType = String(p.boxType);
    const dimMode = String(p.dimensions);
    let L = Number(p.length);
    let W = Number(p.width);
    let H = Number(p.height);
    const tp = Number(p.paperThickness);
    const prog = Number(p.progress);
    const pad = Number(p.templatePadding ?? 1.0);
    const edgeMat =
      p.fluteDirection === 'off'
        ? mats.cartonInner
        : p.fluteDirection === 'vertical'
          ? mats.cartonFluteVertical
          : mats.cartonFlute;

    const root = new THREE.Group();
    const cutCmds: ContourCmd[][] = [];
    const creaseLines: [[number, number], [number, number]][] = [];
    const metrics: { label: string; value: string }[] = [];

    if (boxType === 'rigid-box') {
      // === RigidBox ===
      const wallT = Number(p.wallThickness);
      let flap = Number(p.flap);
      let sideFlap = Number(p.sideFlap);

      // 4 feasibility clamps
      flap = Math.max(0.2, Math.min(flap, H - 2 * tp, (W - 5 * tp) * 0.5, (L - 4 * tp) * 0.5));
      sideFlap = Math.max(0.2, Math.min(sideFlap, (L - 1.5 * tp) * 0.5));

      // Inner / Outer dimension conversion
      if (dimMode === 'inner') {
        const add = 2 * wallT + 5 * tp;
        L += add;
        W += add;
      } else {
        L = Math.max(2, L - tp);
        W = Math.max(2, W - tp);
        H = Math.max(1.5, H - tp);
      }

      // Square double-wall (wallT <= 2*tp) vs Multi-Segment Rolled Hollow Rim (wallT > 2*tp)!
      const isRolled = wallT > 2 * tp;
      const nSeg = isRolled ? Math.min(16, Math.max(1, Math.floor(wallT / Math.max(0.01, tp)))) : 0;
      const rimArcTotal = isRolled
        ? Math.sin(Math.PI / (2 * nSeg + 2)) * (nSeg + 1) * wallT
        : wallT;
      const bridgeTotal = rimArcTotal + 2 * tp;

      // Exact 5-step RigidBox timeline (t in [0, 5]):
      // h1 (left1/right1) [0..1] -> h2 (corner tabs) [1..2] -> h3/h3_int (left/right inner wall) [2..3]
      // -> v1 (top1/bottom1) [3..4] -> v2/v2_int (top/bottom inner wall) [4..5]
      const t = prog * 5.0;
      const aH1 = (evalTrack(t, [[0, 0], [1, 90]]) * Math.PI) / 180;
      const aH2 = (evalTrack(t, [[1, 0], [2, 90]]) * Math.PI) / 180;
      const rimStepDeg = isRolled ? 180.0 / (nSeg + 1) : 90.0;
      const aH3Step = (evalTrack(t, [[2, 0], [3, rimStepDeg]]) * Math.PI) / 180;
      const aV1 = (evalTrack(t, [[3, 0], [4, 90]]) * Math.PI) / 180;
      const aV2Step = (evalTrack(t, [[4, 0], [5, rimStepDeg]]) * Math.PI) / 180;

      // Base panel: [0..L, 0..W]
      root.add(makeCardboardPanel([[0, 0], [L, 0], [L, W], [0, W]], tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      cutCmds.push(polyCmds([[0, 0], [L, 0], [L, W], [0, W]]));

      // Helper: build an articulated Square (1 bridge + 2 creases of 90°) OR Rolled (nSeg bridges + nSeg+1 creases of 180°/(nSeg+1)) top rim + inner flap!
      const attachDoubleWallChain = (
        parent: THREE.Group,
        hingePos: [number, number],
        rotAxis: 'x' | 'z',
        sign: 1 | -1,
        outerSpan0: number,
        outerSpan1: number,
        innerInset: number,
        stepAngle: number,
        flatOrigin: [number, number],
        flatDir: [number, number],
      ): void => {
        const segments = isRolled ? nSeg : 1;
        const segLen = bridgeTotal / segments;
        const innerSpan0 = outerSpan0 + innerInset;
        const innerSpan1 = outerSpan1 - innerInset;
        let curParent = parent;
        let curX = hingePos[0];
        let curZ = hingePos[1];
        let fx = flatOrigin[0];
        let fz = flatOrigin[1];

        for (let k = 0; k < segments; k++) {
          const piv = new THREE.Group();
          piv.position.set(curX, 0, curZ);
          if (rotAxis === 'x') piv.rotation.x = sign * stepAngle;
          else piv.rotation.z = sign * stepAngle;

          // Linearly taper bridge width slightly toward inner wall inset on last segment
          const s0 = k === 0 ? outerSpan0 : innerSpan0;
          const s1 = k === 0 ? outerSpan1 : innerSpan1;
          const e0 = innerSpan0;
          const e1 = innerSpan1;

          const pts: [number, number][] =
            rotAxis === 'x'
              ? [
                  [s0, 0],
                  [s1, 0],
                  [e1, flatDir[1] * segLen],
                  [e0, flatDir[1] * segLen],
                ]
              : [
                  [0, s0],
                  [flatDir[0] * segLen, e0],
                  [flatDir[0] * segLen, e1],
                  [0, s1],
                ];
          piv.add(makeCardboardPanel(pts, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
          curParent.add(piv);

          // Record 2D flat cut & crease
          const fPts: [number, number][] =
            rotAxis === 'x'
              ? [
                  [s0, fz],
                  [s1, fz],
                  [e1, fz + flatDir[1] * segLen],
                  [e0, fz + flatDir[1] * segLen],
                ]
              : [
                  [fx, s0],
                  [fx + flatDir[0] * segLen, e0],
                  [fx + flatDir[0] * segLen, e1],
                  [fx, s1],
                ];
          cutCmds.push(polyCmds(fPts));
          creaseLines.push(rotAxis === 'x' ? [[s0, fz], [s1, fz]] : [[fx, s0], [fx, s1]]);

          curParent = piv;
          curX = flatDir[0] * segLen;
          curZ = flatDir[1] * segLen;
          fx += flatDir[0] * segLen;
          fz += flatDir[1] * segLen;
        }

        // Final crease into inner tuck wall (`left3/right3/top3/bottom3`, depth = `flap`)
        const innerPiv = new THREE.Group();
        innerPiv.position.set(curX, 0, curZ);
        if (rotAxis === 'x') innerPiv.rotation.x = sign * stepAngle;
        else innerPiv.rotation.z = sign * stepAngle;
        const innerPts: [number, number][] =
          rotAxis === 'x'
            ? [
                [innerSpan0, 0],
                [innerSpan1, 0],
                [innerSpan1, flatDir[1] * flap],
                [innerSpan0, flatDir[1] * flap],
              ]
            : [
                [0, innerSpan0],
                [flatDir[0] * flap, innerSpan0],
                [flatDir[0] * flap, innerSpan1],
                [0, innerSpan1],
              ];
        innerPiv.add(makeCardboardPanel(innerPts, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
        curParent.add(innerPiv);

        const fInner: [number, number][] =
          rotAxis === 'x'
            ? [
                [innerSpan0, fz],
                [innerSpan1, fz],
                [innerSpan1, fz + flatDir[1] * flap],
                [innerSpan0, fz + flatDir[1] * flap],
              ]
            : [
                [fx, innerSpan0],
                [fx + flatDir[0] * flap, innerSpan0],
                [fx + flatDir[0] * flap, innerSpan1],
                [fx, innerSpan1],
              ];
        cutCmds.push(polyCmds(fInner));
        creaseLines.push(rotAxis === 'x' ? [[innerSpan0, fz], [innerSpan1, fz]] : [[fx, innerSpan0], [fx, innerSpan1]]);
      };

      // 1. Left & Right Outer Walls (`left1`, `right1`, width = W - 2*tp, height = H) + tapered corner tabs (`sideFlap`, taper 0.1*H)
      for (const side of [-1, +1] as const) {
        const isRight = side > 0;
        const xBase = isRight ? L : 0;
        const z0 = tp;
        const z1 = W - tp;
        const sign: 1 | -1 = isRight ? +1 : -1;
        const piv = new THREE.Group();
        piv.position.set(xBase, 0, 0);
        piv.rotation.z = sign * aH1;

        const wPts: [number, number][] = [
          [0, z0],
          [side * H, z0],
          [side * H, z1],
          [0, z1],
        ];
        piv.add(makeCardboardPanel(wPts, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
        const fil = makeCreaseFillet('z', z0, z1, aH1, tp, mats.cartonAccent);
        if (fil) piv.add(fil);

        cutCmds.push(polyCmds([[xBase, z0], [xBase + side * H, z0], [xBase + side * H, z1], [xBase, z1]]));
        creaseLines.push([[xBase, z0], [xBase, z1]]);

        // Corner glue tabs (0.1*H trapezoid taper)
        const tabTaper = 0.1 * H;
        for (const zSide of [-1, +1] as const) {
          const zEdge = zSide < 0 ? z0 : z1;
          const tabPiv = new THREE.Group();
          tabPiv.position.set(0, 0, zEdge);
          tabPiv.rotation.x = zSide < 0 ? +aH2 : -aH2;
          const tPts: [number, number][] = [
            [0, 0],
            [side * H, 0],
            [side * (H - tabTaper), zSide * sideFlap],
            [side * tabTaper, zSide * sideFlap],
          ];
          tabPiv.add(makeCardboardPanel(tPts, tp * 0.9, mats.cartonInner, mats.cartonInner, edgeMat));
          piv.add(tabPiv);

          cutCmds.push(
            polyCmds([
              [xBase, zEdge],
              [xBase + side * H, zEdge],
              [xBase + side * (H - tabTaper), zEdge + zSide * sideFlap],
              [xBase + side * tabTaper, zEdge + zSide * sideFlap],
            ]),
          );
          creaseLines.push([[xBase, zEdge], [xBase + side * H, zEdge]]);
        }

        // Left/Right rim bridge (`left2/right2`) + inner wall (`left3/right3`, inset = wallT + tp)
        attachDoubleWallChain(
          piv,
          [side * H, 0],
          'z',
          sign,
          z0,
          z1,
          Math.min(wallT + tp, (z1 - z0) * 0.35),
          aH3Step,
          [xBase + side * H, 0],
          [side, 0],
        );
        root.add(piv);
      }

      // 2. Top (-Z) & Bottom (+Z) Outer Walls (`top1`, `bottom1`, width = L, height = H) + bridge + inner wall (inset = wallT + 2.5*tp)
      for (const zSide of [-1, +1] as const) {
        const zBase = zSide < 0 ? 0 : W;
        const sign: 1 | -1 = zSide < 0 ? +1 : -1;
        const piv = new THREE.Group();
        piv.position.set(0, 0, zBase);
        piv.rotation.x = sign * aV1;

        const wPts: [number, number][] = [
          [0, 0],
          [L, 0],
          [L, zSide * H],
          [0, zSide * H],
        ];
        piv.add(makeCardboardPanel(wPts, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
        const fil = makeCreaseFillet('x', 0, L, aV1, tp, mats.cartonAccent);
        if (fil) piv.add(fil);

        cutCmds.push(polyCmds([[0, zBase], [L, zBase], [L, zBase + zSide * H], [0, zBase + zSide * H]]));
        creaseLines.push([[0, zBase], [L, zBase]]);

        attachDoubleWallChain(
          piv,
          [0, zSide * H],
          'x',
          sign,
          0,
          L,
          Math.min(wallT + 2.5 * tp, L * 0.35),
          aV2Step,
          [0, zBase + zSide * H],
          [0, zSide],
        );
        root.add(piv);
      }

      metrics.push(
        { label: 'Rim Mode', value: isRolled ? `Rolled (${nSeg} seg)` : 'Square 2-Wall' },
        { label: 'Bridge W', value: `${bridgeTotal.toFixed(2)} cm` },
        { label: 'Clamped Flap', value: `${flap.toFixed(2)} cm` },
        { label: 'Timeline', value: `t=${t.toFixed(2)}/5.0` },
      );
    } else {
      // === ECMA A20200103 (Reverse Tuck) & A20200301 (Straight Tuck) ===
      if (dimMode === 'inner') {
        L += 2 * tp;
        W += 2 * tp;
        H += 2 * tp;
      }
      const isStraight = boxType === 'ecma-a20200301';

      // Dieline proportion formulas:
      const wGlue = 0.1 * L;
      const glueTaper = 0.05 * H;
      const lTuck = Math.min(0.1 * H, 0.3 * W);
      const hDust = Math.min(0.4 * L, 0.8 * W);
      const wSide = Math.max(0.5, W - tp); // exact fVar10 = W - t_p board nesting!

      // 12.1-second anti-collision folding timeline
      const t = prog * 12.1;
      const deg = (v: number) => (v * Math.PI) / 180;
      const aGlue = deg(evalTrack(t, [[0, 0], [1, 90]]));
      const aBody = deg(evalTrack(t, [[1, 0], [2, 90]]));
      const aBotSide = deg(evalTrack(t, [[3, 0], [4, 90]]));
      const aBotTuck = deg(evalTrack(t, [[4, 0], [5, 120], [6, 120], [7, 90]]));
      const aBotLid = deg(evalTrack(t, [[5, 0], [6, 90]]));
      const aTopSide = deg(evalTrack(t, [[8, 0], [9, -60], [10, -60], [11, 90]]));
      const aTopLid = deg(evalTrack(t, [[8, 0], [9, -60], [11, -60], [12, 90]]));
      const aTopTuck = deg(evalTrack(t, [[8, 0], [9, 90], [11, 90], [12, 110], [12.1, 90]]));
      const nBend90 = Math.max(2, Math.floor((32 * aBody) / (2 * Math.PI)));

      // Panel 1 (Stationary Back Reference): x in [0, L], z in [0, H]
      const p1 = new THREE.Group();
      p1.add(makeCardboardPanel([[0, 0], [L, 0], [L, H], [0, H]], tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      root.add(p1);
      cutCmds.push(polyCmds([[0, 0], [L, 0], [L, H], [0, H]]));

      // Glue Flap on Panel 1 left edge (x in [-wGlue, 0], vertical taper = 0.05 * H!)
      const gluePivot = new THREE.Group();
      gluePivot.position.set(0, 0, 0);
      gluePivot.rotation.z = -aGlue;
      const gluePts: [number, number][] = [
        [-wGlue, glueTaper],
        [0, 0],
        [0, H],
        [-wGlue, H - glueTaper],
      ];
      gluePivot.add(makeCardboardPanel(gluePts, tp * 0.9, mats.cartonInner, mats.cartonInner, edgeMat));
      p1.add(gluePivot);
      cutCmds.push(polyCmds(gluePts));
      creaseLines.push([[0, 0], [0, H]]);

      // Panel 2 (Right Side): width = W - t_p, hinged at x = L of Panel 1
      const p2Pivot = new THREE.Group();
      p2Pivot.position.set(L, 0, 0);
      p2Pivot.rotation.z = +aBody;
      p2Pivot.add(makeCardboardPanel([[0, 0], [wSide, 0], [wSide, H], [0, H]], tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      const f12 = makeCreaseFillet('z', 0, H, aBody, tp, mats.cartonAccent);
      if (f12) p2Pivot.add(f12);

      // 7-vertex asymmetric dust flaps on Panel 2:
      const p2TopNear = isStraight ? 0 : wSide;
      const p2TopFar = isStraight ? wSide : 0;
      const d2TopPts = buildEcmaDustFlapPts(p2TopNear, p2TopFar, hDust, tp, -1);
      const d2Top = new THREE.Group();
      d2Top.position.set(0, 0, 0);
      d2Top.rotation.x = +aTopSide;
      d2Top.add(makeCardboardPanel(d2TopPts, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      p2Pivot.add(d2Top);

      const d2BotPts = buildEcmaDustFlapPts(0, wSide, hDust, tp, +1);
      const d2Bot = new THREE.Group();
      d2Bot.position.set(0, 0, H);
      d2Bot.rotation.x = -aBotSide;
      d2Bot.add(makeCardboardPanel(d2BotPts, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      p2Pivot.add(d2Bot);

      p1.add(p2Pivot);
      cutCmds.push(polyCmds([[L, 0], [L + wSide, 0], [L + wSide, H], [L, H]]));
      cutCmds.push(offsetCmds(polyCmds(d2TopPts), L, 0));
      cutCmds.push(offsetCmds(polyCmds(d2BotPts), L, H));
      creaseLines.push([[L, 0], [L, H]], [[L, 0], [L + wSide, 0]], [[L, H], [L + wSide, H]]);

      // Panel 3 (Front): width = L, hinged at x = wSide of Panel 2
      const p3Pivot = new THREE.Group();
      p3Pivot.position.set(wSide, 0, 0);
      p3Pivot.rotation.z = +aBody;
      p3Pivot.add(makeCardboardPanel([[0, 0], [L, 0], [L, H], [0, H]], tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      const f23 = makeCreaseFillet('z', 0, H, aBody, tp, mats.cartonAccent);
      if (f23) p3Pivot.add(f23);
      p2Pivot.add(p3Pivot);
      cutCmds.push(polyCmds([[L + wSide, 0], [2 * L + wSide, 0], [2 * L + wSide, H], [L + wSide, H]]));
      creaseLines.push([[L + wSide, 0], [L + wSide, H]]);

      // Panel 4 (Left Side): width = W - t_p, hinged at x = L of Panel 3 (panel chain 1->2->3->4)
      const p4Pivot = new THREE.Group();
      p4Pivot.position.set(L, 0, 0);
      p4Pivot.rotation.z = +aBody;
      p4Pivot.add(makeCardboardPanel([[0, 0], [wSide, 0], [wSide, H], [0, H]], tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      const f34 = makeCreaseFillet('z', 0, H, aBody, tp, mats.cartonAccent);
      if (f34) p4Pivot.add(f34);

      const p4TopNear = isStraight ? wSide : 0;
      const p4TopFar = isStraight ? 0 : wSide;
      const d4TopPts = buildEcmaDustFlapPts(p4TopNear, p4TopFar, hDust, tp, -1);
      const d4Top = new THREE.Group();
      d4Top.position.set(0, 0, 0);
      d4Top.rotation.x = +aTopSide;
      d4Top.add(makeCardboardPanel(d4TopPts, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      p4Pivot.add(d4Top);

      const d4BotPts = buildEcmaDustFlapPts(wSide, 0, hDust, tp, +1);
      const d4Bot = new THREE.Group();
      d4Bot.position.set(0, 0, H);
      d4Bot.rotation.x = -aBotSide;
      d4Bot.add(makeCardboardPanel(d4BotPts, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      p4Pivot.add(d4Bot);

      p3Pivot.add(p4Pivot);
      const x4 = 2 * L + wSide;
      cutCmds.push(polyCmds([[x4, 0], [x4 + wSide, 0], [x4 + wSide, H], [x4, H]]));
      cutCmds.push(offsetCmds(polyCmds(d4TopPts), x4, 0));
      cutCmds.push(offsetCmds(polyCmds(d4BotPts), x4, H));
      creaseLines.push([[x4, 0], [x4, H]], [[x4, 0], [x4 + wSide, 0]], [[x4, H], [x4 + wSide, H]]);

      // Bottom Lid (`bottom1`) + Cubic-Bézier Rounded Bottom Tuck (`bottom2`) on Panel 1 (z >= H)
      const botLidPivot = new THREE.Group();
      botLidPivot.position.set(0, 0, H);
      botLidPivot.rotation.x = -aBotLid;
      botLidPivot.add(makeCardboardPanel([[0, 0], [L, 0], [L, wSide], [0, wSide]], tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      const fBot = makeCreaseFillet('x', 0, L, aBotLid, tp, mats.cartonAccent);
      if (fBot) botLidPivot.add(fBot);

      const botTuckCmds = buildEcmaTuckCmds(0, L, lTuck, +1);
      const botTuckPivot = new THREE.Group();
      botTuckPivot.position.set(0, 0, wSide);
      botTuckPivot.rotation.x = -aBotTuck;
      botTuckPivot.add(makeCardboardPanelFromCmds(botTuckCmds, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      botLidPivot.add(botTuckPivot);
      p1.add(botLidPivot);

      cutCmds.push(polyCmds([[0, H], [L, H], [L, H + wSide], [0, H + wSide]]));
      cutCmds.push(offsetCmds(botTuckCmds, 0, H + wSide));
      creaseLines.push([[0, H], [L, H]], [[0, H + wSide], [L, H + wSide]]);

      // Top Lid (`top1`) + Cubic-Bézier Rounded Top Tuck (`top2`):
      // On Panel 3 for Reverse Tuck (A20200103), OR on Panel 1 for Straight Tuck (A20200301)!
      const topParent = isStraight ? p1 : p3Pivot;
      const topFlatX = isStraight ? 0 : L + wSide;
      const topLidPivot = new THREE.Group();
      topLidPivot.position.set(0, 0, 0);
      topLidPivot.rotation.x = +aTopLid;
      topLidPivot.add(makeCardboardPanel([[0, -wSide], [L, -wSide], [L, 0], [0, 0]], tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      const fTop = makeCreaseFillet('x', 0, L, aTopLid, tp, mats.cartonAccent);
      if (fTop) topLidPivot.add(fTop);

      const topTuckCmds = buildEcmaTuckCmds(0, L, lTuck, -1);
      const topTuckPivot = new THREE.Group();
      topTuckPivot.position.set(0, 0, -wSide);
      topTuckPivot.rotation.x = +aTopTuck;
      topTuckPivot.add(makeCardboardPanelFromCmds(topTuckCmds, tp, mats.cartonOuter, mats.cartonInner, edgeMat));
      topLidPivot.add(topTuckPivot);
      topParent.add(topLidPivot);

      cutCmds.push(polyCmds([[topFlatX, -wSide], [topFlatX + L, -wSide], [topFlatX + L, 0], [topFlatX, 0]]));
      cutCmds.push(offsetCmds(topTuckCmds, topFlatX, -wSide));
      creaseLines.push([[topFlatX, 0], [topFlatX + L, 0]], [[topFlatX, -wSide], [topFlatX + L, -wSide]]);

      // Smoothly stand carton UPRIGHT (+PI/2 maps z=0 Top -> +Y Top and z=H Bottom -> Y=0 Floor!) once body & bottom fold (t > 6.5)
      if (t > 6.5) {
        const standT = smoothstep((t - 6.5) / 2.5);
        root.rotation.x = +Math.PI * 0.5 * standT;
      }

      metrics.push(
        { label: 'Timeline', value: `t=${t.toFixed(2)}/12.1` },
        { label: 'w_glue', value: `${wGlue.toFixed(2)} cm` },
        { label: 'l_tuck', value: `${lTuck.toFixed(2)} cm` },
        { label: 'h_dust', value: `${hDust.toFixed(2)} cm` },
        { label: 'N_bend', value: String(nBend90) },
      );
    }

    // Build 2D Blueprint layers (flip Y for blueprint +Y up)
    const layers: Blueprint2DLayer[] = [];
    for (let i = 0; i < cutCmds.length; i++) {
      layers.push({
        label: i === 0 ? 'Cut (L+C)' : undefined,
        color: '#38bdf8',
        width: 1.7,
        closed: true,
        points: sampleCmds2D(cutCmds[i], 10).map(([x, y]) => ({ x, y: -y })),
      });
    }
    for (let i = 0; i < creaseLines.length; i++) {
      layers.push({
        label: i === 0 ? 'Crease' : undefined,
        color: '#f59e0b',
        width: 1.4,
        dash: [4, 3],
        points: creaseLines[i].map(([x, y]) => ({ x, y: -y })),
      });
    }
    const blueprint: Blueprint2DScene = {
      title: `2D DIELINE · ${boxType.toUpperCase()} (${Math.round(prog * 100)}%)`,
      layers,
      showZeroLine: false,
    };

    const svgContent = buildDielineSvg(cutCmds, creaseLines, pad);

    return finalizeModel(
      root,
      t0,
      metrics,
      blueprint,
      { filename: `${boxType}-${L.toFixed(1)}x${W.toFixed(1)}x${H.toFixed(1)}.svg`, content: svgContent },
    );
  },
};

/**
 * 6-Face Variable-Radius RoundedBox Builder:
 * Combines:
 * - 6 planar face cores with independent per-face UVs,
 * - 12 cylindrical edge fillets (16 segs per quarter-arc),
 * - 8 variable-radius corner patches:
 *   * rV >= rTB -> Quarter-Torus patch
 *   * rTB > rV  -> Mitered-Sweep variable-radius patch
 * - Clamping `min/2 - 0.01` & `-0.001` anti-singularity nudge
 * - Optional `+0.0001 cm` inverted-normal Inside shell
 */
function buildExactRoundedBoxGeometry(
  W: number,
  H: number,
  L: number,
  rV: [number, number, number, number], // [0:(+X,+Z), 1:(-X,+Z), 2:(-X,-Z), 3:(+X,-Z)]
  rTop: number,
  rBot: number,
  segs = 16,
): THREE.BufferGeometry {
  const hx = W * 0.5;
  const hy = H * 0.5;
  const hz = L * 0.5;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushGrid = (
    rows: number,
    cols: number,
    evalPt: (ir: number, ic: number) => { p: [number, number, number]; n: [number, number, number]; uv: [number, number] },
    flipWinding: boolean,
  ): void => {
    const base = positions.length / 3;
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const v = evalPt(r, c);
        positions.push(v.p[0], v.p[1], v.p[2]);
        normals.push(v.n[0], v.n[1], v.n[2]);
        uvs.push(v.uv[0], v.uv[1]);
      }
    }
    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = base + r * stride + c;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        if (flipWinding) indices.push(a, e, b, a, d, e);
        else indices.push(a, b, e, a, e, d);
      }
    }
  };

  // Precompute quarter-circle trig lookup table (16-segment table)
  const cosT = new Float64Array(segs + 1);
  const sinT = new Float64Array(segs + 1);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * (Math.PI * 0.5);
    cosT[i] = Math.cos(a);
    sinT[i] = Math.sin(a);
  }

  // Per-corner metadata: [sx, sz, rV_i]
  const cornerDefs: [1 | -1, 1 | -1, number][] = [
    [+1, +1, rV[0]],
    [-1, +1, rV[1]],
    [-1, -1, rV[2]],
    [+1, -1, rV[3]],
  ];

  // 1. 8 Exact Variable-Radius Corners (Top +1 & Bottom -1)
  for (const sy of [+1, -1] as const) {
    const rTB = sy > 0 ? rTop : rBot;
    for (const [sx, sz, rv] of cornerDefs) {
      // Orientation parity: sx * sy * sz decides outward winding sign!
      const flip = sx * sy * sz < 0;

      if (rv >= rTB) {
        // Quarter-Torus Corner Patch
        const cx = sx * (hx - rv);
        const cy = sy * (hy - rTB);
        const cz = sz * (hz - rv);
        const diff = rv - rTB;
        pushGrid(
          segs,
          segs,
          (it, ip) => {
            const ct = cosT[it]; // 1 at top/bottom pole -> 0 at equator
            const st = sinT[it]; // 0 at top/bottom pole -> 1 at equator
            const cp = cosT[ip]; // 1 at X face -> 0 at Z face
            const sp = sinT[ip]; // 0 at X face -> 1 at Z face
            const rho = diff + rTB * st;
            const px = cx + sx * rho * cp;
            const py = cy + sy * rTB * ct;
            const pz = cz + sz * rho * sp;
            const nx = sx * st * cp;
            const ny = sy * ct;
            const nz = sz * st * sp;
            return { p: [px, py, pz], n: [nx, ny, nz], uv: [(px + hx) / W, (py + hy) / H] };
          },
          flip,
        );
      } else {
        // Mitered-Sweep Variable-Radius Corner Patch (rTB > rv)
        const cx0 = sx * (hx - rTB);
        const cy0 = sy * (hy - rTB);
        const cz0 = sz * (hz - rTB);
        const d = rv - rTB; // negative!
        pushGrid(
          segs,
          segs,
          (it, ip) => {
            const t = it / segs; // 0 at top/bottom -> 1 at vertical cylinder
            const ct = cosT[it];
            const st = sinT[it];
            const cp = cosT[ip];
            const sp = sinT[ip];
            const td = t * d;
            const rho = rTB * st + td;
            const px = cx0 - sx * td + sx * rho * cp;
            const py = cy0 + sy * rTB * ct;
            const pz = cz0 - sz * td + sz * rho * sp;
            const nx = sx * st * cp;
            const ny = sy * ct;
            const nz = sz * st * sp;
            return { p: [px, py, pz], n: [nx, ny, nz], uv: [(px + hx) / W, (py + hy) / H] };
          },
          flip,
        );
      }
    }
  }

  // 2. 4 Vertical Cylindrical Edge Fillets (radius = rV[i], y in [-hy + rBot, +hy - rTop])
  const yBot = -hy + rBot;
  const yTop = +hy - rTop;
  for (const [sx, sz, rv] of cornerDefs) {
    const cx = sx * (hx - rv);
    const cz = sz * (hz - rv);
    const flip = sx * sz < 0;
    pushGrid(
      1,
      segs,
      (iy, ip) => {
        const y = iy === 0 ? yTop : yBot;
        const cp = cosT[ip];
        const sp = sinT[ip];
        const px = cx + sx * rv * cp;
        const pz = cz + sz * rv * sp;
        return { p: [px, y, pz], n: [sx * cp, 0, sz * sp], uv: [(px + hx) / W, (y + hy) / H] };
      },
      flip,
    );
  }

  // 3. 8 Horizontal Cylindrical Edge Fillets (4 along X, 4 along Z) with exact per-row boundary match for BOTH rV >= rTB and rTB > rV!
  for (const sy of [+1, -1] as const) {
    const rTB = sy > 0 ? rTop : rBot;
    const cy = sy * (hy - rTB);
    // +Z edge (corners 1:-X and 0:+X) & -Z edge (corners 2:-X and 3:+X)
    for (const [sz, rL, rR] of [
      [+1 as const, rV[1], rV[0]],
      [-1 as const, rV[2], rV[3]],
    ]) {
      const cz = sz * (hz - rTB);
      const flip = sy * sz > 0;
      pushGrid(
        segs,
        1,
        (it, ix) => {
          const t = it / segs;
          const x0 = -hx + (rL >= rTB ? rL : rTB - t * (rTB - rL));
          const x1 = +hx - (rR >= rTB ? rR : rTB - t * (rTB - rR));
          const x = ix === 0 ? x0 : x1;
          const ct = cosT[it];
          const st = sinT[it];
          const py = cy + sy * rTB * ct;
          const pz = cz + sz * rTB * st;
          return { p: [x, py, pz], n: [0, sy * ct, sz * st], uv: [(x + hx) / W, (py + hy) / H] };
        },
        flip,
      );
    }
    // +X edge (corners 3:-Z and 0:+Z) & -X edge (corners 2:-Z and 1:+Z)
    for (const [sx, rBack, rFront] of [
      [+1 as const, rV[3], rV[0]],
      [-1 as const, rV[2], rV[1]],
    ]) {
      const cx = sx * (hx - rTB);
      const flip = sx * sy < 0;
      pushGrid(
        segs,
        1,
        (it, iz) => {
          const t = it / segs;
          const z0 = -hz + (rBack >= rTB ? rBack : rTB - t * (rTB - rBack));
          const z1 = +hz - (rFront >= rTB ? rFront : rTB - t * (rTB - rFront));
          const z = iz === 0 ? z0 : z1;
          const ct = cosT[it];
          const st = sinT[it];
          const px = cx + sx * rTB * st;
          const py = cy + sy * rTB * ct;
          return { p: [px, py, z], n: [sx * st, sy * ct, 0], uv: [(z + hz) / L, (py + hy) / H] };
        },
        flip,
      );
    }
  }

  // 4. 4 Side Planar Face Cores (+Z, -Z, +X, -X)
  // Note: when rTB > rV at a corner, the mitered corner boundary runs linearly from (hx - rTB) at yTop/yBot to (hx - rV) at y = ±(hy - rTB),
  // which lies strictly ON the vertical face plane x = ±hx or z = ±hz! Wait: at yTop/yBot, the vertical face meets the corner at z = ±(hz - rV) and
  // horizontally meets the horizontal cylinder at z = ±(hz - max(rV, rTB)). So each vertical face's flat polygon simply spans y in [yBot, yTop]
  // between its two vertical corner radii rV_left and rV_right, PLUS tiny filler wedges if rTB > rV!
  const addFlatQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number],
    uvs4: [[number, number], [number, number], [number, number], [number, number]],
  ): void => {
    const b = positions.length / 3;
    for (const p of [p0, p1, p2, p3]) {
      positions.push(p[0], p[1], p[2]);
      normals.push(n[0], n[1], n[2]);
    }
    for (const u of uvs4) uvs.push(u[0], u[1]);
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };

  // Front (+Z) & Back (-Z) flat cores
  const addZFace = (sz: 1 | -1, rNegX: number, rPosX: number): void => {
    const xL = -hx + rNegX;
    const xR = +hx - rPosX;
    const z = sz * hz;
    if (sz > 0) {
      addFlatQuad([xL, yBot, z], [xR, yBot, z], [xR, yTop, z], [xL, yTop, z], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    } else {
      addFlatQuad([xR, yBot, z], [xL, yBot, z], [xL, yTop, z], [xR, yTop, z], [0, 0, -1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
  };
  addZFace(+1, rV[1], rV[0]);
  addZFace(-1, rV[2], rV[3]);

  // Right (+X) & Left (-X) flat cores
  const addXFace = (sx: 1 | -1, rNegZ: number, rPosZ: number): void => {
    const zB = -hz + rNegZ;
    const zF = +hz - rPosZ;
    const x = sx * hx;
    if (sx > 0) {
      addFlatQuad([x, yBot, zF], [x, yBot, zB], [x, yTop, zB], [x, yTop, zF], [1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    } else {
      addFlatQuad([x, yBot, zB], [x, yBot, zF], [x, yTop, zF], [x, yTop, zB], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
  };
  addXFace(+1, rV[3], rV[0]);
  addXFace(-1, rV[2], rV[1]);

  // 5. Top (+Y) & Bottom (-Y) Exact Rounded Planar Cap Shapes (meeting every corner's top boundary seamlessly!)
  for (const sy of [+1, -1] as const) {
    const rTB = sy > 0 ? rTop : rBot;
    const y = sy * hy;
    // Build exact top/bottom inner boundary loop tracing all 4 corners (arc of radius max(0, rV_i - rTB) centered at (sx*(hx-rV), sz*(hz-rV)))
    const ring: [number, number][] = [];
    const order: [1 | -1, 1 | -1, number, number][] = [
      [+1, +1, rV[0], 0],
      [-1, +1, rV[1], Math.PI * 0.5],
      [-1, -1, rV[2], Math.PI],
      [+1, -1, rV[3], Math.PI * 1.5],
    ];
    for (const [sx, sz, rv, a0] of order) {
      if (rv > rTB + 1e-4) {
        const rad = rv - rTB;
        const cx = sx * (hx - rv);
        const cz = sz * (hz - rv);
        for (let k = 0; k <= segs; k++) {
          const a = a0 + (k / segs) * (Math.PI * 0.5);
          ring.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad]);
        }
      } else {
        ring.push([sx * (hx - rTB), sz * (hz - rTB)]);
      }
    }
    // Fan triangulate convex rounded top/bottom cap around centroid (0, y, 0)
    const centerIdx = positions.length / 3;
    positions.push(0, y, 0);
    normals.push(0, sy, 0);
    uvs.push(0.5, 0.5);
    const startIdx = positions.length / 3;
    for (const [px, pz] of ring) {
      positions.push(px, y, pz);
      normals.push(0, sy, 0);
      uvs.push((px + hx) / W, sy > 0 ? 1 - (pz + hz) / L : (pz + hz) / L);
    }
    const nR = ring.length;
    for (let k = 0; k < nR; k++) {
      const a = startIdx + k;
      const b = startIdx + ((k + 1) % nR);
      if (sy > 0) indices.push(centerIdx, b, a);
      else indices.push(centerIdx, a, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export const roundedBoxSpec: ModelSpec = {
  id: 'rounded-box',
  category: 'boxes',
  name: 'Rounded Box (6 独立圆角 + 环面角隅 1:1)',
  pluginTag: 'Boxes · RoundedBox',
  defaultParams: () => ({
    width: 14.0,
    height: 16.0,
    length: 10.0,
    radiusV1: 2.4,
    radiusV2: 0.7,
    radiusV3: 2.4,
    radiusV4: 0.7,
    radiusTop: 1.3,
    radiusBottom: 0.6,
    splitInside: false,
  }),
  controls: [
    { kind: 'slider', key: 'width', label: 'Width (W)', min: 4, max: 30, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'height', label: 'Height (H)', min: 4, max: 30, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'length', label: 'Length (L)', min: 4, max: 30, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'radiusV1', label: 'Vertical Corner 1 (r_V1)', min: 0.05, max: 6, step: 0.1, unit: 'cm', group: '6 Independent Radii' },
    { kind: 'slider', key: 'radiusV2', label: 'Vertical Corner 2 (r_V2)', min: 0.05, max: 6, step: 0.1, unit: 'cm', group: '6 Independent Radii' },
    { kind: 'slider', key: 'radiusV3', label: 'Vertical Corner 3 (r_V3)', min: 0.05, max: 6, step: 0.1, unit: 'cm', group: '6 Independent Radii' },
    { kind: 'slider', key: 'radiusV4', label: 'Vertical Corner 4 (r_V4)', min: 0.05, max: 6, step: 0.1, unit: 'cm', group: '6 Independent Radii' },
    { kind: 'slider', key: 'radiusTop', label: 'Top Ring Radius (r_top)', min: 0.05, max: 5, step: 0.1, unit: 'cm', group: '6 Independent Radii' },
    { kind: 'slider', key: 'radiusBottom', label: 'Bottom Ring Radius (r_bot)', min: 0.05, max: 5, step: 0.1, unit: 'cm', group: '6 Independent Radii' },
    { kind: 'checkbox', key: 'splitInside', label: 'Generate Inside Shell (+0.0001)', group: '6 Independent Radii' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const W = Number(p.width);
    const H = Number(p.height);
    const L = Number(p.length);
    const maxV = Math.min(W, L) * 0.5 - 0.01;
    const maxTB = Math.min(W, H, L) * 0.5 - 0.01;
    const rTop = clamp(Number(p.radiusTop), 0.02, maxTB);
    const rBot = clamp(Number(p.radiusBottom), 0.02, maxTB);

    // Anti-singularity nudge: if rV_i == rTop or rBot, subtract 0.001
    const clampV = (r: number) => {
      let rv = clamp(r, 0.02, maxV);
      if (Math.abs(rv - rTop) < 1e-4) rv = Math.max(0.01, rv - 0.001);
      if (Math.abs(rv - rBot) < 1e-4) rv = Math.max(0.01, rv - 0.001);
      return rv;
    };
    const rV: [number, number, number, number] = [
      clampV(Number(p.radiusV1)),
      clampV(Number(p.radiusV2)),
      clampV(Number(p.radiusV3)),
      clampV(Number(p.radiusV4)),
    ];

    const outerGeo = buildExactRoundedBoxGeometry(W, H, L, rV, rTop, rBot, 16);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(outerGeo, mats.cartonOuter));

    // Inside shell: flip normals & offset +0.0001 cm along inverted normal
    if (Boolean(p.splitInside)) {
      const inGeo = outerGeo.clone();
      const pos = inGeo.getAttribute('position') as THREE.BufferAttribute;
      const nrm = inGeo.getAttribute('normal') as THREE.BufferAttribute;
      const idx = inGeo.getIndex()!;
      for (let i = 0; i < pos.count; i++) {
        const nx = -nrm.getX(i);
        const ny = -nrm.getY(i);
        const nz = -nrm.getZ(i);
        pos.setXYZ(i, pos.getX(i) + nx * 0.0001, pos.getY(i) + ny * 0.0001, pos.getZ(i) + nz * 0.0001);
        nrm.setXYZ(i, nx, ny, nz);
      }
      for (let i = 0; i < idx.count; i += 3) {
        const tmp = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, tmp);
      }
      root.add(new THREE.Mesh(inGeo, mats.cartonInner));
    }

    // 2D XZ cross-section blueprint showing the 4 independent vertical corner radii
    const bpPts: { x: number; y: number }[] = [];
    const hx = W * 0.5;
    const hz = L * 0.5;
    const cornerMeta: [number, number, number, number][] = [
      [+1, +1, rV[0], 0],
      [-1, +1, rV[1], Math.PI * 0.5],
      [-1, -1, rV[2], Math.PI],
      [+1, -1, rV[3], Math.PI * 1.5],
    ];
    for (const [sx, sz, rad, a0] of cornerMeta) {
      const cx = sx * (hx - rad);
      const cz = sz * (hz - rad);
      for (let k = 0; k <= 8; k++) {
        const a = a0 + (k / 8) * (Math.PI * 0.5);
        bpPts.push({ x: cx + Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
      }
    }

    const blueprint: Blueprint2DScene = {
      title: 'ROUNDED BOX XZ SECTION (r_V1..V4 · 16 SEGS/ARC)',
      layers: [{ label: 'Outer Profile', color: '#38bdf8', width: 2.0, closed: true, points: bpPts }],
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: 'r_V1..V4', value: rV.map((v) => v.toFixed(2)).join('/') },
        { label: 'r_T / r_B', value: `${rTop.toFixed(2)} / ${rBot.toFixed(2)}` },
        { label: 'Corner Mode', value: rV.some((v) => v < rTop || v < rBot) ? 'Torus+Sweep' : 'Quarter-Torus' },
      ],
      blueprint,
    );
  },
};

export const slidingBoxSpec: ModelSpec = {
  id: 'sliding-box',
  category: 'boxes',
  name: 'Sliding Box (抽屉礼盒)',
  pluginTag: 'Boxes · SlidingBox',
  defaultParams: () => ({
    width: 14.0,
    height: 4.5,
    length: 18.0,
    innerBox: 0.45,
    roundCorner: true,
  }),
  controls: [
    { kind: 'slider', key: 'width', label: 'Width (W)', min: 6, max: 28, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'height', label: 'Height (H)', min: 2, max: 14, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'length', label: 'Length (L)', min: 6, max: 32, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'innerBox', label: 'Drawer Slide Out (innerBox)', min: 0, max: 1, step: 0.02, group: 'Animation' },
    { kind: 'checkbox', key: 'roundCorner', label: 'Round Corner Sleeve', group: 'Style' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const W = Number(p.width);
    const H = Number(p.height);
    const L = Number(p.length);
    const slide = Number(p.innerBox);
    const round = Boolean(p.roundCorner);
    const wall = Math.min(0.28, Math.min(W, H) * 0.08);
    const cr = round ? Math.min(0.55, H * 0.16) : 0.05;

    const root = new THREE.Group();

    // 1. Hollow outer sleeve (4 rounded walls open along ±Z)
    const sleeveShape = new THREE.Shape();
    const hw = W * 0.5;
    const hh = H * 0.5;
    sleeveShape.moveTo(-hw + cr, -hh);
    sleeveShape.lineTo(hw - cr, -hh);
    sleeveShape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
    sleeveShape.lineTo(hw, hh - cr);
    sleeveShape.quadraticCurveTo(hw, hh, hw - cr, hh);
    sleeveShape.lineTo(-hw + cr, hh);
    sleeveShape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
    sleeveShape.lineTo(-hw, -hh + cr);
    sleeveShape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);

    const hole = new THREE.Path();
    const iw = hw - wall;
    const ih = hh - wall;
    const icr = Math.max(0.02, cr - wall * 0.7);
    hole.moveTo(-iw + icr, -ih);
    hole.lineTo(iw - icr, -ih);
    hole.quadraticCurveTo(iw, -ih, iw, -ih + icr);
    hole.lineTo(iw, ih - icr);
    hole.quadraticCurveTo(iw, ih, iw - icr, ih);
    hole.lineTo(-iw + icr, ih);
    hole.quadraticCurveTo(-iw, ih, -iw, ih - icr);
    hole.lineTo(-iw, -ih + icr);
    hole.quadraticCurveTo(-iw, -ih, -iw + icr, -ih);
    sleeveShape.holes.push(hole);

    const sleeveGeo = new THREE.ExtrudeGeometry(sleeveShape, { depth: L, bevelEnabled: false, curveSegments: 8 });
    sleeveGeo.translate(0, H * 0.5, -L * 0.5);
    root.add(new THREE.Mesh(sleeveGeo, mats.cartonOuter));

    // 2. Sliding inner tray (clears sleeve interior by 0.08 cm)
    const tW = W - wall * 2 - 0.14;
    const tH = H - wall * 2 - 0.12;
    const tL = L - 0.12;
    const tWall = wall * 0.9;
    const trayGroup = new THREE.Group();
    trayGroup.position.set(0, wall + 0.06, slide * L * 0.72);

    const addPart = (bw: number, bh: number, bd: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
      m.position.set(x, y, z);
      trayGroup.add(m);
    };
    addPart(tW, tWall, tL, 0, tWall * 0.5, 0, mats.cartonInner);
    addPart(tWall, tH, tL, -tW * 0.5 + tWall * 0.5, tH * 0.5, 0, mats.cartonInner);
    addPart(tWall, tH, tL, +tW * 0.5 - tWall * 0.5, tH * 0.5, 0, mats.cartonInner);
    addPart(tW - tWall * 2, tH, tWall, 0, tH * 0.5, -tL * 0.5 + tWall * 0.5, mats.cartonInner);
    addPart(tW - tWall * 2, tH, tWall, 0, tH * 0.5, +tL * 0.5 - tWall * 0.5, mats.cartonAccent);

    // Thumb ribbon pull loop on front wall
    const rib = new THREE.Mesh(new THREE.TorusGeometry(Math.min(0.9, tH * 0.25), 0.12, 8, 18, Math.PI), mats.cadBrass);
    rib.rotation.x = Math.PI * 0.5;
    rib.position.set(0, tH * 0.5, tL * 0.5);
    trayGroup.add(rib);

    root.add(trayGroup);

    return finalizeModel(root, t0, [
      { label: 'Slide', value: `${Math.round(slide * 100)}%` },
      { label: 'Corner', value: round ? 'Rounded' : 'Square' },
    ]);
  },
};

export const taggedBoxSpec: ModelSpec = {
  id: 'tagged-box',
  category: 'boxes',
  name: 'Tagged Retail Box (挂卡陈列盒)',
  pluginTag: 'Boxes · TaggedBox',
  defaultParams: () => ({
    width: 11.0,
    height: 15.0,
    length: 5.0,
    tagPosition: 0.0,
  }),
  controls: [
    { kind: 'slider', key: 'width', label: 'Width (W)', min: 5, max: 22, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'height', label: 'Box Height (H)', min: 6, max: 28, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'length', label: 'Depth (L)', min: 2.5, max: 14, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'tagPosition', label: 'Hang Tab Fold (tagPosition)', min: 0, max: 1, step: 0.02, group: 'Hang Tag' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const W = Number(p.width);
    const H = Number(p.height);
    const L = Number(p.length);
    const fold = Number(p.tagPosition);

    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, L), mats.cartonOuter);
    body.position.set(0, H * 0.5, 0);
    root.add(body);

    // Punched Euro-slot hanging header tab hinged on rear top edge
    const tagH = Math.min(4.8, Math.max(2.6, H * 0.28));
    const tagT = 0.14;
    const hw = W * 0.5;
    const r = Math.min(0.65, tagH * 0.25);

    const tabShape = new THREE.Shape();
    tabShape.moveTo(-hw, 0);
    tabShape.lineTo(hw, 0);
    tabShape.lineTo(hw, tagH - r);
    tabShape.quadraticCurveTo(hw, tagH, hw - r, tagH);
    tabShape.lineTo(-hw + r, tagH);
    tabShape.quadraticCurveTo(-hw, tagH, -hw, tagH - r);
    tabShape.closePath();

    // Standard Euro-slot cutout hole
    const slotW = Math.min(W * 0.36, 3.2);
    const slotY = tagH * 0.56;
    const slotH = 0.72;
    const hole = new THREE.Path();
    hole.moveTo(-slotW * 0.5, slotY - slotH * 0.45);
    hole.lineTo(slotW * 0.5, slotY - slotH * 0.45);
    hole.lineTo(slotW * 0.5, slotY + slotH * 0.25);
    hole.lineTo(0.65, slotY + slotH * 0.25);
    hole.absarc(0, slotY + slotH * 0.25, 0.65, 0, Math.PI, false);
    hole.lineTo(-slotW * 0.5, slotY + slotH * 0.25);
    hole.closePath();
    tabShape.holes.push(hole);

    const tabGeo = new THREE.ExtrudeGeometry(tabShape, { depth: tagT, bevelEnabled: false, curveSegments: 12 });
    const tabPivot = new THREE.Group();
    tabPivot.position.set(0, H, -L * 0.5);
    tabPivot.rotation.x = fold * Math.PI * 0.5;
    tabPivot.add(new THREE.Mesh(tabGeo, mats.cartonAccent));
    root.add(tabPivot);

    return finalizeModel(root, t0, [
      { label: 'Tab Fold', value: `${Math.round(fold * 90)}°` },
      { label: 'Euro-Slot', value: `${slotW.toFixed(1)} cm` },
    ]);
  },
};

export const BOX_MODEL_SPECS: ModelSpec[] = [dielineBoxSpec, roundedBoxSpec, slidingBoxSpec, taggedBoxSpec];
