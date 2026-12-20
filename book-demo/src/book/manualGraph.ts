/**
 * Editable Multi-Segment Cubic Bezier Book Graph (Hardcover / Paperback / Magazine):
 *   - Page block splitting: MultiCurve.mix(c0, c1, 0.5), weight *= 0.5
 *   - Rigid hardcover board rotation constraint: |B' - A| = L
 *   - Free Bezier handle editing with locked spine anchor index 0
 *   - addHandler / deleteHandler: De Casteljau Curve.split(0.5) & segment merge for S-curves
 */
import { Curve, MultiCurve, Vec2, add2, dist2, lerp2, norm2, scale2, sub2, v2 } from './bezier';
import type { PageFaceRole } from './presets';
import type { BookType } from './types';

export interface SerializedCurveSeg {
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
  p4: Vec2;
}

export interface ManualBlockData {
  id: string;
  weight: number;
  face0: PageFaceRole;
  face1: PageFaceRole;
  curve0: SerializedCurveSeg[];
  curve1: SerializedCurveSeg[];
}

export interface ManualBookGraph {
  version: 1;
  bookType: BookType;
  spine: SerializedCurveSeg[];
  headband?: SerializedCurveSeg[];
  frontCover: SerializedCurveSeg[];
  backCover: SerializedCurveSeg[];
  blocks: ManualBlockData[];
}

export type CurveTargetId =
  | { kind: 'frontCover' }
  | { kind: 'backCover' }
  | { kind: 'spine' }
  | { kind: 'blockCurve'; blockIndex: number; side: 0 | 1 };

export interface CurveHandleInfo {
  index: number; // 0 .. 3*S
  kind: 'anchor' | 'tangent';
  pos: Vec2;
  anchorPos?: Vec2;
  locked: boolean;
  hidden?: boolean;
  segIndex: number;
  field: 'p1' | 'p2' | 'p3' | 'p4';
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function rPt(p: Vec2): Vec2 {
  return { x: round4(p.x), y: round4(p.y) };
}

/** Serialize MultiCurve to compact JSON-safe cubic segments, unfolding degenerate straight lines so tangent handles are grabbable */
export function serializeMultiCurve(mc: MultiCurve): SerializedCurveSeg[] {
  return mc.segments.map((s) => {
    const p1 = rPt(s.p1);
    const p4 = rPt(s.p4);
    const segLen = dist2(p1, p4);
    let p2 = rPt(s.p2);
    let p3 = rPt(s.p3);
    if (segLen > 1e-4) {
      if (dist2(p1, p2) < 1e-4) p2 = rPt(lerp2(p1, p4, 1 / 3));
      if (dist2(p4, p3) < 1e-4) p3 = rPt(lerp2(p1, p4, 2 / 3));
    }
    return { p1, p2, p3, p4 };
  });
}

export function deserializeMultiCurve(segs: SerializedCurveSeg[]): MultiCurve {
  if (!segs || segs.length === 0) {
    return MultiCurve.line(v2(0, 0), v2(1, 0));
  }
  return new MultiCurve(segs.map((s) => new Curve(s.p1, s.p2, s.p3, s.p4)));
}

export function cloneManualBookGraph(graph: ManualBookGraph): ManualBookGraph {
  return JSON.parse(JSON.stringify(graph)) as ManualBookGraph;
}

export function stringifyManualBookGraph(graph: ManualBookGraph): string {
  return JSON.stringify(graph);
}

export function parseManualBookGraph(json: string | undefined, expectedType?: BookType): ManualBookGraph | null {
  if (!json || typeof json !== 'string' || json.trim().length < 2) return null;
  try {
    const parsed = JSON.parse(json) as ManualBookGraph;
    if (!parsed || parsed.version !== 1) return null;
    if (expectedType && parsed.bookType !== expectedType) return null;
    if (!Array.isArray(parsed.blocks) || parsed.blocks.length === 0) return null;
    if (!Array.isArray(parsed.frontCover) || parsed.frontCover.length === 0) return null;
    if (!Array.isArray(parsed.backCover) || parsed.backCover.length === 0) return null;
    if (!Array.isArray(parsed.spine) || parsed.spine.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isRigidHardCoverTarget(graph: ManualBookGraph, target: CurveTargetId): boolean {
  return graph.bookType === 'hardcover' && (target.kind === 'frontCover' || target.kind === 'backCover');
}

export function getTargetSegments(graph: ManualBookGraph, target: CurveTargetId): SerializedCurveSeg[] | null {
  if (target.kind === 'frontCover') return graph.frontCover;
  if (target.kind === 'backCover') return graph.backCover;
  if (target.kind === 'spine') return graph.spine;
  const blk = graph.blocks[target.blockIndex];
  if (!blk) return null;
  return target.side === 0 ? blk.curve0 : blk.curve1;
}

export function setTargetSegments(graph: ManualBookGraph, target: CurveTargetId, segs: SerializedCurveSeg[]): void {
  if (target.kind === 'frontCover') {
    graph.frontCover = segs;
  } else if (target.kind === 'backCover') {
    graph.backCover = segs;
  } else if (target.kind === 'spine') {
    graph.spine = segs;
  } else {
    const blk = graph.blocks[target.blockIndex];
    if (!blk) return;
    if (target.side === 0) blk.curve0 = segs;
    else blk.curve1 = segs;
  }
}

/** Extract all 3*S + 1 Bezier handles for rendering and hit-testing on the 2D Blueprint Editor */
export function getCurveHandles(graph: ManualBookGraph, target: CurveTargetId): CurveHandleInfo[] {
  const segs = getTargetSegments(graph, target);
  if (!segs || segs.length === 0) return [];
  const rigidHC = isRigidHardCoverTarget(graph, target);
  const lockStart = target.kind !== 'spine';
  const handles: CurveHandleInfo[] = [];

  for (let s = 0; s < segs.length; s++) {
    const seg = segs[s];
    handles.push({
      index: s * 3,
      kind: 'anchor',
      pos: seg.p1,
      locked: s === 0 && lockStart,
      segIndex: s,
      field: 'p1',
    });
    handles.push({
      index: s * 3 + 1,
      kind: 'tangent',
      pos: seg.p2,
      anchorPos: seg.p1,
      locked: rigidHC,
      hidden: rigidHC,
      segIndex: s,
      field: 'p2',
    });
    handles.push({
      index: s * 3 + 2,
      kind: 'tangent',
      pos: seg.p3,
      anchorPos: seg.p4,
      locked: rigidHC,
      hidden: rigidHC,
      segIndex: s,
      field: 'p3',
    });
  }
  const last = segs[segs.length - 1];
  handles.push({
    index: segs.length * 3,
    kind: 'anchor',
    pos: last.p4,
    locked: false,
    segIndex: segs.length - 1,
    field: 'p4',
  });
  return handles;
}

function offsetSegs(segs: SerializedCurveSeg[], dx: number, dy: number): void {
  for (const s of segs) {
    s.p1 = rPt(v2(s.p1.x + dx, s.p1.y + dy));
    s.p2 = rPt(v2(s.p2.x + dx, s.p2.y + dy));
    s.p3 = rPt(v2(s.p3.x + dx, s.p3.y + dy));
    s.p4 = rPt(v2(s.p4.x + dx, s.p4.y + dy));
  }
}

/**
 * Move a Bezier control handle in world XY coordinates.
 * - Enforces exact circle projection |B' - A| = rigidBoardLen when dragging a HardCover board tip.
 * - Locks spine anchor index 0 on page blocks and covers so nothing detaches from the spine.
 * - Translates adjacent tangent handles cleanly when dragging interior anchors (smooth wave/S-curve sculpting).
 */
export function moveGraphHandle(
  graphIn: ManualBookGraph,
  target: CurveTargetId,
  handleIdx: number,
  nextWorldPos: Vec2,
  rigidBoardLen?: number,
): ManualBookGraph {
  const graph = cloneManualBookGraph(graphIn);
  const segs = getTargetSegments(graph, target);
  if (!segs || segs.length === 0) return graph;
  const maxIdx = segs.length * 3;
  if (handleIdx < 0 || handleIdx > maxIdx) return graph;

  // HardCover rigid board constraint: B' = A + L * normalize(target - A)
  if (isRigidHardCoverTarget(graph, target)) {
    if (handleIdx !== maxIdx) return graph;
    const first = segs[0].p1;
    const prevEnd = segs[segs.length - 1].p4;
    const targetLen = rigidBoardLen && rigidBoardLen > 0.5 ? rigidBoardLen : Math.max(0.5, dist2(first, prevEnd));
    const dir = norm2(sub2(nextWorldPos, first));
    const newEnd = rPt(add2(first, scale2(dir, targetLen)));
    const newP2 = rPt(lerp2(first, newEnd, 1 / 3));
    const newP3 = rPt(lerp2(first, newEnd, 2 / 3));
    setTargetSegments(graph, target, [{ p1: rPt(first), p2: newP2, p3: newP3, p4: newEnd }]);
    return graph;
  }

  // Lock start anchor (index 0) on covers & page blocks so they stay attached to the spine
  if (handleIdx === 0 && target.kind !== 'spine') {
    return graph;
  }

  const pos = rPt(nextWorldPos);

  if (handleIdx === 0) {
    // Moving Spine start (Front hinge): carry frontCover & headband start along with it!
    const oldP = segs[0].p1;
    const dx = pos.x - oldP.x;
    const dy = pos.y - oldP.y;
    segs[0].p1 = pos;
    segs[0].p2 = rPt(v2(segs[0].p2.x + dx, segs[0].p2.y + dy));
    offsetSegs(graph.frontCover, dx, dy);
    if (graph.headband && graph.headband.length > 0) {
      graph.headband[0].p1 = pos;
      graph.headband[0].p2 = rPt(v2(graph.headband[0].p2.x + dx, graph.headband[0].p2.y + dy));
    }
    return graph;
  }

  if (handleIdx === maxIdx) {
    const lastSeg = segs[segs.length - 1];
    const oldP = lastSeg.p4;
    const dx = pos.x - oldP.x;
    const dy = pos.y - oldP.y;
    lastSeg.p4 = pos;
    if (target.kind === 'spine') {
      // Moving Spine end (Back hinge): carry backCover & headband end along with it!
      lastSeg.p3 = rPt(v2(lastSeg.p3.x + dx, lastSeg.p3.y + dy));
      offsetSegs(graph.backCover, dx, dy);
      if (graph.headband && graph.headband.length > 0) {
        const hbLast = graph.headband[graph.headband.length - 1];
        hbLast.p4 = pos;
        hbLast.p3 = rPt(v2(hbLast.p3.x + dx, hbLast.p3.y + dy));
      }
    } else {
      // Gentle tangent follow when moving a page/cover fore-edge tip
      lastSeg.p3 = rPt(v2(lastSeg.p3.x + dx * 0.5, lastSeg.p3.y + dy * 0.5));
    }
    return graph;
  }

  const rem = handleIdx % 3;
  const segIdx = Math.floor(handleIdx / 3);

  if (rem === 0) {
    // Shared interior anchor between segs[segIdx - 1].p4 and segs[segIdx].p1
    const prevSeg = segs[segIdx - 1];
    const curSeg = segs[segIdx];
    const oldP = curSeg.p1;
    const dx = pos.x - oldP.x;
    const dy = pos.y - oldP.y;
    prevSeg.p4 = pos;
    curSeg.p1 = pos;
    // Carry both adjacent tangent handles smoothly with the interior node
    prevSeg.p3 = rPt(v2(prevSeg.p3.x + dx, prevSeg.p3.y + dy));
    curSeg.p2 = rPt(v2(curSeg.p2.x + dx, curSeg.p2.y + dy));
  } else if (rem === 1) {
    segs[segIdx].p2 = pos;
    // G1 collinear tangent coupling across shared interior anchors:
    // H2' = P + |H2 - P| * normalize(P - H1)
    if (segIdx > 0) {
      const anchor = segs[segIdx].p1;
      const opp = segs[segIdx - 1].p3;
      const oppLen = dist2(opp, anchor);
      const fromH1 = sub2(anchor, pos);
      if (oppLen > 1e-4 && Math.hypot(fromH1.x, fromH1.y) > 1e-4) {
        segs[segIdx - 1].p3 = rPt(add2(anchor, scale2(norm2(fromH1), oppLen)));
      }
    }
  } else {
    segs[segIdx].p3 = pos;
    if (segIdx < segs.length - 1) {
      const anchor = segs[segIdx].p4;
      const opp = segs[segIdx + 1].p2;
      const oppLen = dist2(opp, anchor);
      const fromH1 = sub2(anchor, pos);
      if (oppLen > 1e-4 && Math.hypot(fromH1.x, fromH1.y) > 1e-4) {
        segs[segIdx + 1].p2 = rPt(add2(anchor, scale2(norm2(fromH1), oppLen)));
      }
    }
  }

  return graph;
}

/**
 * Split a page block in two:
 * Splits graph.blocks[blockIdx] into two independent blocks at mid = MultiCurve.mix(c0, c1, 0.5)
 * with half weights and exposed page1/page2 spread faces!
 */
export function splitBlockInGraph(graphIn: ManualBookGraph, blockIdx: number): { graph: ManualBookGraph; newBlockIdx: number } {
  const graph = cloneManualBookGraph(graphIn);
  if (blockIdx < 0 || blockIdx >= graph.blocks.length) {
    return { graph, newBlockIdx: Math.max(0, graph.blocks.length - 1) };
  }
  const src = graph.blocks[blockIdx];
  const mc0 = deserializeMultiCurve(src.curve0);
  const mc1 = deserializeMultiCurve(src.curve1);
  const mid = MultiCurve.mix(mc0, mc1, 0.5);
  const midSegs = serializeMultiCurve(mid);
  const halfW = Math.max(2, round4(src.weight * 0.5));

  const uid = Math.random().toString(36).slice(2, 6);
  const leftBlk: ManualBlockData = {
    id: `${src.id}_a_${uid}`,
    weight: halfW,
    face0: src.face0,
    face1: 'page1',
    curve0: src.curve0,
    curve1: midSegs,
  };
  const rightBlk: ManualBlockData = {
    id: `${src.id}_b_${uid}`,
    weight: halfW,
    face0: 'page2',
    face1: src.face1,
    curve0: JSON.parse(JSON.stringify(midSegs)) as SerializedCurveSeg[],
    curve1: src.curve1,
  };

  graph.blocks.splice(blockIdx, 1, leftBlk, rightBlk);
  return { graph, newBlockIdx: blockIdx + 1 };
}

/** Merge blockIdx with its adjacent block (combining weights and outer boundary curves) */
export function mergeBlockInGraph(graphIn: ManualBookGraph, blockIdx: number): { graph: ManualBookGraph; mergedIdx: number } {
  const graph = cloneManualBookGraph(graphIn);
  if (graph.blocks.length <= 1) return { graph, mergedIdx: 0 };
  const idxA = blockIdx >= graph.blocks.length - 1 ? graph.blocks.length - 2 : Math.max(0, blockIdx);
  const a = graph.blocks[idxA];
  const b = graph.blocks[idxA + 1];
  const merged: ManualBlockData = {
    id: `blk_${idxA}`,
    weight: round4(a.weight + b.weight),
    face0: a.face0,
    face1: b.face1,
    curve0: a.curve0,
    curve1: b.curve1,
  };
  graph.blocks.splice(idxA, 2, merged);
  return { graph, mergedIdx: idxA };
}

/** Delete a page block (keeps at least 1 block so the book remains valid) */
export function deleteBlockInGraph(graphIn: ManualBookGraph, blockIdx: number): { graph: ManualBookGraph; nextIdx: number } {
  const graph = cloneManualBookGraph(graphIn);
  if (graph.blocks.length <= 1) return { graph, nextIdx: 0 };
  const clamped = Math.max(0, Math.min(graph.blocks.length - 1, blockIdx));
  graph.blocks.splice(clamped, 1);
  return { graph, nextIdx: Math.min(clamped, graph.blocks.length - 1) };
}

/** Adjust a page block's spine weight (controls relative stack thickness) */
export function setBlockWeightInGraph(graphIn: ManualBookGraph, blockIdx: number, weight: number): ManualBookGraph {
  const graph = cloneManualBookGraph(graphIn);
  const blk = graph.blocks[blockIdx];
  if (!blk) return graph;
  blk.weight = round4(Math.max(2, Math.min(300, weight)));
  return graph;
}

/**
 * addHandler (Exact De Casteljau Curve.split(0.5)):
 * Subdivides the longest segment (or requested segIdx) into 2 seamless cubic segments,
 * inserting a live interior Bezier node + 2 tangent handles for arbitrary S-curves and waves!
 */
export function addNodeToTarget(
  graphIn: ManualBookGraph,
  target: CurveTargetId,
  segIdx?: number,
): { graph: ManualBookGraph; insertedHandleIndex: number | null } {
  const graph = cloneManualBookGraph(graphIn);
  if (isRigidHardCoverTarget(graph, target)) {
    return { graph, insertedHandleIndex: null };
  }
  const segs = getTargetSegments(graph, target);
  if (!segs || segs.length === 0 || segs.length >= 8) {
    return { graph, insertedHandleIndex: null };
  }

  let pick = segIdx !== undefined && segIdx >= 0 && segIdx < segs.length ? segIdx : 0;
  if (segIdx === undefined) {
    let bestLen = -1;
    for (let i = 0; i < segs.length; i++) {
      const len = new Curve(segs[i].p1, segs[i].p2, segs[i].p3, segs[i].p4).length();
      if (len > bestLen) {
        bestLen = len;
        pick = i;
      }
    }
  }

  const c = new Curve(segs[pick].p1, segs[pick].p2, segs[pick].p3, segs[pick].p4);
  const [left, right] = c.split(0.5);
  const sL: SerializedCurveSeg = { p1: rPt(left.p1), p2: rPt(left.p2), p3: rPt(left.p3), p4: rPt(left.p4) };
  const sR: SerializedCurveSeg = { p1: rPt(right.p1), p2: rPt(right.p2), p3: rPt(right.p3), p4: rPt(right.p4) };
  segs.splice(pick, 1, sL, sR);
  return { graph, insertedHandleIndex: (pick + 1) * 3 };
}

/**
 * deleteHandler:
 * Removes an interior node by merging its two adjacent cubic Bezier segments back into one.
 */
export function deleteNodeFromTarget(
  graphIn: ManualBookGraph,
  target: CurveTargetId,
  interiorHandleIdx?: number,
): { graph: ManualBookGraph; removed: boolean } {
  const graph = cloneManualBookGraph(graphIn);
  if (isRigidHardCoverTarget(graph, target)) {
    return { graph, removed: false };
  }
  const segs = getTargetSegments(graph, target);
  if (!segs || segs.length <= 1) {
    return { graph, removed: false };
  }

  let junction = segs.length - 1;
  if (interiorHandleIdx !== undefined) {
    const candidate = Math.round(interiorHandleIdx / 3);
    if (candidate >= 1 && candidate <= segs.length - 1) {
      junction = candidate;
    }
  }

  const a = segs[junction - 1];
  const b = segs[junction];
  const merged: SerializedCurveSeg = { p1: a.p1, p2: a.p2, p3: b.p3, p4: b.p4 };
  segs.splice(junction - 1, 2, merged);
  return { graph, removed: true };
}

/** Ensure a ManualBookGraph curve target is still valid after deleting/merging blocks */
export function clampCurveTarget(graph: ManualBookGraph, target: CurveTargetId): CurveTargetId {
  if (target.kind !== 'blockCurve') return target;
  if (graph.blocks.length === 0) return { kind: 'frontCover' };
  const idx = Math.max(0, Math.min(graph.blocks.length - 1, target.blockIndex));
  return { kind: 'blockCurve', blockIndex: idx, side: target.side };
}

/**
 * Spine thickness adaptation:
 * When the user changes `thickness` while preserving a hand-drawn 2D ManualBookGraph,
 * stretches the spine chord vector along vHat = normalize(pEnd - pStart) by Δ = (pStart + T_new*vHat) - pEnd,
 * shifting spine/headband tails, the entire Back cover, and intermediate page blocks proportionally!
 */
export function adaptGraphToThickness(graphIn: ManualBookGraph, newThickness: number): ManualBookGraph {
  const graph = cloneManualBookGraph(graphIn);
  if (graph.spine.length === 0) return graph;
  const pStart = graph.spine[0].p1;
  const lastSp = graph.spine[graph.spine.length - 1];
  const pEnd = lastSp.p4;
  const chord = sub2(pEnd, pStart);
  const curDist = Math.hypot(chord.x, chord.y);
  if (curDist < 0.05 || Math.abs(curDist - newThickness) < 0.01) {
    return graph;
  }

  const vHat = scale2(chord, 1 / curDist);
  const targetEnd = add2(pStart, scale2(vHat, Math.max(0.2, newThickness)));
  const dx = targetEnd.x - pEnd.x;
  const dy = targetEnd.y - pEnd.y;

  const stretchChain = (segs: SerializedCurveSeg[]): void => {
    const n = segs.length;
    for (let i = 0; i < n; i++) {
      const f0 = i / n;
      const f1 = (i + 1) / n;
      const fA = (i + 1 / 3) / n;
      const fB = (i + 2 / 3) / n;
      segs[i].p1 = rPt(v2(segs[i].p1.x + dx * f0, segs[i].p1.y + dy * f0));
      segs[i].p2 = rPt(v2(segs[i].p2.x + dx * fA, segs[i].p2.y + dy * fA));
      segs[i].p3 = rPt(v2(segs[i].p3.x + dx * fB, segs[i].p3.y + dy * fB));
      segs[i].p4 = rPt(v2(segs[i].p4.x + dx * f1, segs[i].p4.y + dy * f1));
    }
  };

  stretchChain(graph.spine);
  if (graph.headband && graph.headband.length > 0) {
    stretchChain(graph.headband);
  }
  offsetSegs(graph.backCover, dx, dy);

  const totalW = Math.max(1e-4, graph.blocks.reduce((acc, b) => acc + Math.max(1, b.weight), 0));
  let accW = 0;
  for (const blk of graph.blocks) {
    const f0 = accW / totalW;
    accW += Math.max(1, blk.weight);
    const f1 = accW / totalW;
    offsetSegs(blk.curve0, dx * f0, dy * f0);
    offsetSegs(blk.curve1, dx * f1, dy * f1);
  }
  return graph;
}

/** Re-project cover & page curves cleanly when Width changes on an active hand-drawn ManualBookGraph (preserving overhang/stepback deltas) */
export function adaptGraphToWidth(
  graphIn: ManualBookGraph,
  newWidth: number,
  oldWidth?: number,
): ManualBookGraph {
  const graph = cloneManualBookGraph(graphIn);
  const rescaleCurve = (segs: SerializedCurveSeg[], targetLen: number): SerializedCurveSeg[] => {
    if (segs.length === 0) return segs;
    const mc = deserializeMultiCurve(segs);
    const curLen = mc.length();
    const clampedTarget = Math.max(0.5, targetLen);
    if (curLen < 0.1 || Math.abs(curLen - clampedTarget) < 0.02) return segs;
    const ratio = clampedTarget / curLen;
    const orig = segs[0].p1;
    return segs.map((s) => ({
      p1: rPt(v2(orig.x + (s.p1.x - orig.x) * ratio, orig.y + (s.p1.y - orig.y) * ratio)),
      p2: rPt(v2(orig.x + (s.p2.x - orig.x) * ratio, orig.y + (s.p2.y - orig.y) * ratio)),
      p3: rPt(v2(orig.x + (s.p3.x - orig.x) * ratio, orig.y + (s.p3.y - orig.y) * ratio)),
      p4: rPt(v2(orig.x + (s.p4.x - orig.x) * ratio, orig.y + (s.p4.y - orig.y) * ratio)),
    }));
  };
  const deltaW = oldWidth !== undefined && Number.isFinite(oldWidth) ? newWidth - oldWidth : null;
  const frontTarget =
    deltaW !== null && graph.frontCover.length > 0
      ? deserializeMultiCurve(graph.frontCover).length() + deltaW
      : newWidth;
  const backTarget =
    deltaW !== null && graph.backCover.length > 0
      ? deserializeMultiCurve(graph.backCover).length() + deltaW
      : newWidth;
  graph.frontCover = rescaleCurve(graph.frontCover, frontTarget);
  graph.backCover = rescaleCurve(graph.backCover, backTarget);
  for (const blk of graph.blocks) {
    blk.curve0 = rescaleCurve(blk.curve0, newWidth);
    blk.curve1 = rescaleCurve(blk.curve1, newWidth);
  }
  return graph;
}
