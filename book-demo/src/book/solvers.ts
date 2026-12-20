/**
 * The 6 geometric constraint solvers for parametric book deformation & binding geometry.
 */
import { Curve, MultiCurve, Vec2, add2, dist2, norm2, scale2, sub2, v2 } from './bezier';

/**
 * Solver A: Physical arc-length bisection trimmer (tol = 1e-4).
 * Guarantees inextensible paper conservation and automatically produces open-book fore-edge creep!
 */
export function trimToLength(curve: MultiCurve, targetLength: number): MultiCurve {
  const target = Math.max(1e-4, targetLength);
  if (curve.length() <= target) return curve.clone();
  let lo = 0.0;
  let hi = 1.0;
  while (hi - lo > 0.0001) {
    const mid = 0.5 * (lo + hi);
    const len = curve.sub(0, mid).length();
    if (len < target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return curve.sub(0, hi);
}

/**
 * Guillotine fore-edge X-coordinate trimmer (Magazine Closed / SpreadBeginning).
 * Trims a right-going curve so its endpoint lands at exact X coordinate xTrim.
 */
export function trimToX(curve: MultiCurve, xTrim: number): MultiCurve {
  const startX = curve.firstPoint().x;
  const endX = curve.lastPoint().x;
  const dir = endX >= startX ? 1 : -1;
  if ((endX - xTrim) * dir <= 0) return curve.clone();
  let lo = 0.0;
  let hi = 1.0;
  while (hi - lo > 0.0001) {
    const mid = 0.5 * (lo + hi);
    const px = curve.get(mid).x;
    if ((px - xTrim) * dir < 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return curve.sub(0, hi);
}

/**
 * Restricted 1D deformation operator D(M, dy):
 * Locks segment 0's spine anchor p1 and exit tangent p2; shifts p3, p4 (and all subsequent segments) by +dy.
 */
export function deformTailY(curve: MultiCurve, dy: number): MultiCurve {
  const out = curve.clone();
  if (out.segments.length === 0) return out;
  const s0 = out.segments[0];
  s0.set(s0.p1, s0.p2, v2(s0.p3.x, s0.p3.y + dy), v2(s0.p4.x, s0.p4.y + dy));
  for (let i = 1; i < out.segments.length; i++) {
    const s = out.segments[i];
    s.set(
      v2(s.p1.x, s.p1.y + dy),
      v2(s.p2.x, s.p2.y + dy),
      v2(s.p3.x, s.p3.y + dy),
      v2(s.p4.x, s.p4.y + dy),
    );
  }
  return out;
}

/**
 * Solver B: 1D vertical-shift monotone bisection landing solver.
 * Finds scalar dy in [dyMin, dyMax] such that trimToLength(deformTailY(curve, dy), width).lastPoint().y == targetY.
 */
export function landCurveOnHeight(
  curve: MultiCurve,
  width: number,
  targetY: number,
  dyMin = -width,
  dyMax = width,
): MultiCurve {
  const yLow = trimToLength(deformTailY(curve, dyMin), width).lastPoint().y;
  const yHigh = trimToLength(deformTailY(curve, dyMax), width).lastPoint().y;
  if (!(yLow < targetY && targetY < yHigh)) {
    return curve.clone();
  }
  let lo = dyMin;
  let hi = dyMax;
  let best = curve.clone();
  while (hi - lo > 0.0001) {
    const mid = 0.5 * (lo + hi);
    best = deformTailY(curve, mid);
    const trimmed = trimToLength(best, width);
    const endY = trimmed.lastPoint().y;
    if (endY > targetY) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return best;
}

/**
 * Solver C: Spine arc-length weight partitioner (tol = 1e-4).
 * Splits spine MultiCurve into sub-curves proportional to weights[j] / sum(weights).
 */
export function partitionSpine(spine: MultiCurve, weights: number[]): MultiCurve[] {
  if (weights.length <= 1) return [spine.clone()];
  const totalLen = spine.length();
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  if (totalWeight <= 1e-9 || totalLen <= 1e-9) {
    return weights.map(() => spine.clone());
  }

  const parts: MultiCurve[] = [];
  let tStart = 0.0;
  for (let i = 0; i < weights.length; i++) {
    const targetLen = (weights[i] * totalLen) / totalWeight;
    if (i === weights.length - 1 || 1.0 - tStart <= 0.0001) {
      parts.push(spine.sub(tStart, 1.0));
      tStart = 1.0;
      continue;
    }
    let lo = tStart;
    let hi = 1.0;
    let tEnd = 1.0;
    while (hi - lo > 0.0001) {
      tEnd = 0.5 * (lo + hi);
      const len = spine.sub(tStart, tEnd).length();
      if (len < targetLen) {
        lo = tEnd;
      } else {
        hi = tEnd;
      }
    }
    parts.push(spine.sub(tStart, tEnd));
    tStart = tEnd;
  }
  return parts;
}

/**
 * Solver D: Per-leaf mix + curved-spine anchor/tangent snapping + physical arc-length trimming.
 * Produces the N_leaves x N_samples 2D polyline matrix.
 */
export function generateLeafGrid(
  curve0: MultiCurve,
  curve1: MultiCurve,
  spine: MultiCurve,
  pageWidth: number,
  lengthAdj: number,
  nLeaves: number,
  nSamples: number,
  _spineNormalSign = 1,
): Vec2[][] {
  const leaves: Vec2[][] = new Array(nLeaves);
  // Block width formula: W_block = max(0.5, W - gap + leavesLengthAdjustment)
  // Spine anchor stays strictly glued to spine curve sPt so negative lengthAdj trims the fore-edge
  // cleanly without EVER pushing pages backward through the spine board!
  const effectiveLen = Math.max(0.5, pageWidth + lengthAdj);

  for (let i = 0; i < nLeaves; i++) {
    const t = nLeaves > 1 ? i / (nLeaves - 1) : 0;
    const mixed = MultiCurve.mix(curve0, curve1, t);

    // Hard spine-binding anchor + exit-tangent translation (preserves p2 - p1!)
    const sPt = spine.get(t);
    const seg0 = mixed.segments[0];
    const dx = sPt.x - seg0.p1.x;
    const dy = sPt.y - seg0.p1.y;
    seg0.set(
      v2(seg0.p1.x + dx, seg0.p1.y + dy),
      v2(seg0.p2.x + dx, seg0.p2.y + dy),
      seg0.p3,
      seg0.p4,
    );

    const trimmed = trimToLength(mixed, effectiveLen);
    leaves[i] = trimmed.sample(nSamples);
  }
  return leaves;
}

export interface BaseBoardFrame {
  origin: Vec2;
  u: Vec2;
  /** Outward unit normal of the un-grooved flat board */
  nOut: Vec2;
  grooveStart: number;
  grooveEnd: number;
  jointDepth: number;
}

/**
 * Solver E: Hardcover joint groove builder & arc-length compensation.
 * Carves the signature hardcover hinge groove into Front or Back board and returns
 * the compensated target width plus the un-grooved base board frame for non-self-intersecting thickening.
 */
export function applyJointGroove(
  coverCurve: MultiCurve,
  spineCurve: MultiCurve,
  side: 'front' | 'back',
  jointOffset: number,
  jointWidth: number,
  jointDepth: number,
  targetWidth: number,
): { curve: MultiCurve; compensatedWidth: number; baseBoard?: BaseBoardFrame } {
  if (coverCurve.segments.length === 0) {
    return { curve: coverCurve.clone(), compensatedWidth: targetWidth };
  }

  const seg0 = coverCurve.segments[0];
  const p1 = seg0.p1;
  const p4 = coverCurve.lastPoint();
  const boardVec = sub2(p4, p1);
  const boardLen = Math.hypot(boardVec.x, boardVec.y);
  if (boardLen < 1e-4) {
    return { curve: coverCurve.clone(), compensatedWidth: targetWidth };
  }

  const u = scale2(boardVec, 1 / boardLen);
  // Signed inward normal (+1 for Front, -1 for Back):
  // In our +Y-up coordinate convention:
  //   Front outward normal = (-u.y, +u.x) -> inward nIn = (+u.y, -u.x)
  //   Back  outward normal = (+u.y, -u.x) -> inward nIn = (-u.y, +u.x)
  // Matches Closed, CoverOpenABit, OpenABit, SpreadFirstPage, SpreadBeginning, SpreadMiddle, SpreadEnd identically!
  const nIn = side === 'front' ? v2(u.y, -u.x) : v2(-u.y, u.x);
  const nOut = scale2(nIn, -1);

  const clampedWidth = Math.max(0.05, Math.min(jointWidth, Math.max(0.1, targetWidth * 0.4)));
  const clampedOffset = Math.max(0, Math.min(jointOffset, Math.max(0, targetWidth - clampedWidth - 0.1)));
  const clampedDepth = Math.max(0, Math.min(jointDepth, 0.3));

  const baseBoard: BaseBoardFrame = {
    origin: p1,
    u,
    nOut,
    grooveStart: clampedOffset,
    grooveEnd: clampedOffset + clampedWidth,
    jointDepth: clampedDepth,
  };

  if (clampedDepth <= 0.0005 || boardLen < clampedOffset + clampedWidth + 0.05) {
    return { curve: coverCurve.clone(), compensatedWidth: targetWidth, baseBoard };
  }

  const spFirst = spineCurve.segments[0];
  const spLast = spineCurve.segments[spineCurve.segments.length - 1];
  const spineEnd = side === 'front' ? spFirst.p1 : spLast.p4;
  const spineCtrl = side === 'front' ? spFirst.p2 : spLast.p3;
  const spineTan = norm2(sub2(spineEnd, spineCtrl));

  const d = clampedWidth / 6.0;
  let h0 = clampedOffset > 0 ? Math.min(d * 0.5, clampedOffset / 3.0) : d * 0.5;
  const h1 = Math.min(d, clampedOffset > 0 ? clampedOffset / 3.0 : d);

  // When spine exits nearly perpendicular to the board (e.g. SpreadMiddle where spineTan is +Y),
  // keep p1Handle from overshooting above groove bottom V when jointWidth >> jointDepth!
  const tanAlongNIn = spineTan.x * nIn.x + spineTan.y * nIn.y;
  if (tanAlongNIn > 0.35) {
    h0 = Math.min(h0, clampedDepth / Math.max(0.5, tanAlongNIn));
  }

  const p1Handle = add2(p1, scale2(spineTan, h0));
  const A = add2(p1, scale2(u, clampedOffset));
  const A_in = sub2(A, scale2(u, Math.min(h0, clampedOffset / 3.0)));
  const A_out = add2(A, scale2(u, h1));
  const V = add2(add2(A, scale2(u, clampedWidth * 0.5)), scale2(nIn, clampedDepth));
  const V_in = sub2(V, scale2(u, d * 0.5));
  const V_out = add2(V, scale2(u, d * 0.5));
  const B = add2(A, scale2(u, clampedWidth));
  const B_in = sub2(B, scale2(u, d));
  const B_out = add2(B, scale2(u, d));

  const segs: Curve[] = [];
  if (clampedOffset <= 0.0001) {
    segs.push(new Curve(p1, p1Handle, V_in, V));
  } else {
    segs.push(new Curve(p1, p1Handle, A_in, A));
    segs.push(new Curve(A, A_out, V_in, V));
  }
  segs.push(new Curve(V, V_out, B_in, B));
  segs.push(new Curve(B, B_out, p4, p4));

  const grooveLen = segs.slice(0, segs.length - 1).reduce((acc, s) => acc + s.length(), 0);
  const chordLen = dist2(B, p1);
  const compensatedWidth = targetWidth + Math.max(0, grooveLen - chordLen);

  return { curve: new MultiCurve(segs), compensatedWidth, baseBoard };
}

/**
 * Solver F: Dust Jacket 10-point wrap & flap curve builder around one cover edge.
 * Clearance = 0.001 cm prevents z-fighting; flap length derived from perimeter conservation.
 */
export function buildDustJacketSide(
  pSpine: Vec2,
  pOuter: Vec2,
  outwardNormal: Vec2,
  coverThickness: number,
  flapLen: number,
  clearance = 0.012,
): Curve[] {
  const dir = sub2(pOuter, pSpine);
  const len = Math.hypot(dir.x, dir.y);
  const u = scale2(dir, 1 / Math.max(1e-6, len));
  const n = norm2(outwardNormal);

  const qOut = add2(pOuter, scale2(n, clearance));
  const qPre = sub2(qOut, scale2(u, len * 0.1));
  const qBack = sub2(qOut, scale2(n, coverThickness + 2 * clearance));
  const qEnd = sub2(qBack, scale2(u, flapLen));

  const qOutCtrl = add2(qOut, scale2(u, coverThickness));
  const qBackCtrl = add2(qBack, scale2(u, coverThickness));
  const qFlap1 = add2(scale2(qBack, 0.9), scale2(qEnd, 0.1));
  const qFlap2 = add2(scale2(qBack, 0.1), scale2(qEnd, 0.9));

  // Segments ordered from outer cover approach -> wrap around edge -> inner flap end
  return [
    new Curve(add2(pSpine, scale2(n, clearance)), add2(add2(pSpine, scale2(n, clearance)), scale2(u, len * 0.1)), qPre, qOut),
    new Curve(qOut, qOutCtrl, qBackCtrl, qBack),
    new Curve(qBack, qFlap1, qFlap2, qEnd),
  ];
}

/**
 * Symmetric headband shortening:
 * Flips headband curve, trims `amount` from one end, flips back, trims `amount` from the other end.
 */
export function shortenBothEnds(curve: MultiCurve, amount: number): MultiCurve {
  const len = curve.length();
  if (amount <= 1e-5 || len <= 2 * amount + 0.02) return curve.clone();
  const c1 = trimToLength(curve.flipped(), len - amount);
  const c2 = trimToLength(c1.flipped(), Math.max(0.02, c1.length() - amount));
  return c2;
}

/**
 * Compute end-padding weight for headbandPadding or Paperback leavesAdjustment.
 */
export function computePadWeight(spineLen: number, innerWeightSum: number, padDist: number): number {
  const denom = spineLen - 2 * padDist;
  if (denom <= 0.01) return 0.1;
  return Math.max(0.1, (innerWeightSum * padDist) / denom);
}
