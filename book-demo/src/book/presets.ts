/**
 * All 21 built-in parametric presets across HardCover (7), Paperback (9), and Magazine (5),
 * Analytical parametric book pose presets for Hardcover, Paperback, and Magazine.
 *
 * Unified coordinate convention (+Y = UP, studio floor near Y = 0, Z in [-H/2, +H/2]):
 * - Spine ALWAYS runs from Front hinge (t = 0) to Back hinge (t = 1).
 * - spine.normalAt(t) ALWAYS points INWARD into the book core.
 * - Front cover runs from spine.firstPoint() outward; +front.normalAt(t) points OUTWARD.
 * - Back cover runs from spine.lastPoint() outward; -back.normalAt(t) points OUTWARD.
 */
import {
  Curve,
  MultiCurve,
  Vec2,
  add2,
  norm2,
  scale2,
  sub2,
  v2,
} from './bezier';
import {
  BaseBoardFrame,
  applyJointGroove,
  buildDustJacketSide,
  computePadWeight,
  landCurveOnHeight,
  partitionSpine,
  shortenBothEnds,
  trimToLength,
  trimToX,
} from './solvers';
import { AnyPresetId, BookParams, BookType } from './types';
import {
  ManualBookGraph,
  deserializeMultiCurve,
  parseManualBookGraph,
  serializeMultiCurve,
} from './manualGraph';

export type PageFaceRole = 'invisible' | 'page' | 'page1' | 'page2' | 'stepback';

export interface PageBlockSpec {
  id: string;
  curve0: MultiCurve; // at spinePart.get(0) (Front-facing side of block)
  curve1: MultiCurve; // at spinePart.get(1) (Back-facing side of block)
  spinePart: MultiCurve;
  weight: number;
  face0: PageFaceRole;
  face1: PageFaceRole;
  /** Optional guillotine fore-edge X clip (Magazine Closed / Spread stack) */
  guillotineX?: number;
  /** Sign multiplier for spine normal when offsetting leavesLengthAdjustment */
  spineNormalSign?: number;
}

export interface StapleSpec {
  /** Position on fold crease in 2D XY */
  pos: Vec2;
  /** Direction pointing outward/upward from staple crown */
  normal: Vec2;
  /** Staple crown length along Z (cm) */
  crownLength: number;
  /** Staple wire radius (cm) */
  wireRadius: number;
}

export interface BookDiagnostics {
  spineLength: number;
  pageWidth: number;
  pageHeight: number;
  coverWidth: number;
  weights: number[];
  flapLength?: number;
  archHeight?: number;
  dampingS1?: number;
  dampingS2?: number;
  xTransition?: number;
  guillotineX?: number;
}

export interface BookSkeleton2D {
  bookType: BookType;
  preset: AnyPresetId;
  spine: MultiCurve;
  frontCover: MultiCurve;
  backCover: MultiCurve;
  frontBaseBoard?: BaseBoardFrame;
  backBaseBoard?: BaseBoardFrame;
  headband?: MultiCurve;
  dustJacket?: MultiCurve;
  blocks: PageBlockSpec[];
  staples?: StapleSpec[];
  pageWidth: number;
  pageHeight: number;
  coverWidth: number;
  diagnostics: BookDiagnostics;
  /** Exact editable multi-segment Bezier graph for the live 2D Blueprint Editor */
  editableGraph?: ManualBookGraph;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Physical safety clamp so thick covers never cross through each other when T is very thin */
export function safeCoverThickness(params: BookParams): number {
  return clamp(params.coverThickness, 0.008, Math.max(0.012, params.thickness * 0.35));
}

/** Offset a MultiCurve by a fixed distance along its sampled normal (approximate Bezier control shift) */
function offsetCurveAlongNormal(curve: MultiCurve, dist: number): MultiCurve {
  const segs = curve.segments.map((s) => {
    const t0 = norm2(sub2(s.p2.x === s.p1.x && s.p2.y === s.p1.y ? s.p4 : s.p2, s.p1));
    const t1 = norm2(sub2(s.p4, s.p3.x === s.p4.x && s.p3.y === s.p4.y ? s.p1 : s.p3));
    const n0 = v2(-t0.y, t0.x);
    const n1 = v2(-t1.y, t1.x);
    return new Curve(
      add2(s.p1, scale2(n0, dist)),
      add2(s.p2, scale2(n0, dist)),
      add2(s.p3, scale2(n1, dist)),
      add2(s.p4, scale2(n1, dist)),
    );
  });
  return new MultiCurve(segs);
}

/** Build a 7-segment Dust Jacket around HardCover outer profile (Solver F) */
function buildHardCoverDustJacket(
  spine: MultiCurve,
  frontCover: MultiCurve,
  backCover: MultiCurve,
  params: BookParams,
): { dustJacket: MultiCurve; flapLength: number } {
  const clearance = Math.max(0.012, params.dustJacketThickness * 0.6);
  const spineLen = spine.length();
  const frontLen = frontCover.length();
  const backLen = backCover.length();
  const tc = params.coverThickness;

  // Perimeter conservation (Solver F)
  const rawFlap = (params.dustJacketWidth - spineLen - frontLen - backLen) * 0.5;
  const maxFlap = Math.min(frontLen, backLen) * 0.85;
  const flapLen = clamp(rawFlap, 1.0, Math.max(1.2, maxFlap));

  // Front wrap: outward normal = +frontCover.normalAt(0.5)
  const frontOut = frontCover.normalAt(0.5);
  const frontSegs = buildDustJacketSide(
    frontCover.firstPoint(),
    frontCover.lastPoint(),
    frontOut,
    tc,
    flapLen,
    clearance,
  );

  // Back wrap: outward normal = -backCover.normalAt(0.5)
  const backOut = scale2(backCover.normalAt(0.5), -1);
  const backSegs = buildDustJacketSide(
    backCover.firstPoint(),
    backCover.lastPoint(),
    backOut,
    tc,
    flapLen,
    clearance,
  );

  // Spine outer offset (outward normal = -spine.normalAt)
  const spineOuter = offsetCurveAlongNormal(spine, -clearance);

  // Continuous 7-segment MultiCurve: Front inner flap -> Front wrap -> Front outer -> Spine outer -> Back outer -> Back wrap -> Back inner flap
  const djSegs: Curve[] = [
    frontSegs[2].flipped(),
    frontSegs[1].flipped(),
    frontSegs[0].flipped(),
    ...spineOuter.segments,
    backSegs[0],
    backSegs[1],
    backSegs[2],
  ];

  // Snap connecting endpoints to ensure C0 watertight continuity across all 7 segments
  for (let i = 0; i < djSegs.length - 1; i++) {
    const cur = djSegs[i];
    const nxt = djSegs[i + 1];
    const mid = v2(0.5 * (cur.p4.x + nxt.p1.x), 0.5 * (cur.p4.y + nxt.p1.y));
    cur.set(cur.p1, cur.p2, cur.p3, mid);
    nxt.set(mid, nxt.p2, nxt.p3, nxt.p4);
  }

  return { dustJacket: new MultiCurve(djSegs), flapLength: flapLen };
}

/** Snap a page block boundary curve's start to spinePt (preserving p2-p1) and trim to visible pageWidth for 2D editor snapshotting */
function snapAndTrimForEditor(curve: MultiCurve, spinePt: Vec2, targetLen: number): MultiCurve {
  const c = curve.clone();
  if (c.segments.length > 0) {
    const s0 = c.segments[0];
    const dx = spinePt.x - s0.p1.x;
    const dy = spinePt.y - s0.p1.y;
    s0.set(v2(s0.p1.x + dx, s0.p1.y + dy), v2(s0.p2.x + dx, s0.p2.y + dy), s0.p3, s0.p4);
  }
  return trimToLength(c, targetLen);
}

/** Finalize HardCover skeleton: joint grooves, trim covers, headband padding, spine partition, dust jacket */
function finalizeHardCover(
  params: BookParams,
  spine: MultiCurve,
  rawHeadband: MultiCurve,
  rawFront: MultiCurve,
  rawBack: MultiCurve,
  rawBlocks: {
    id: string;
    curve0: MultiCurve;
    curve1: MultiCurve;
    weight: number;
    face0: PageFaceRole;
    face1: PageFaceRole;
  }[],
  preservedGraph?: ManualBookGraph,
): BookSkeleton2D {
  const W = params.width;
  const H = params.height;
  const tc = safeCoverThickness(params);
  const gap = clamp(params.leavesCoverGap, 0, Math.min(W, H) * 0.25);
  const pageW = Math.max(0.5, W - gap);
  const pageH = Math.max(0.5, H - 2 * gap);

  // Solver E: Joint grooves + arc-length compensation on Front & Back covers
  const frontGrooved = applyJointGroove(
    rawFront,
    spine,
    'front',
    params.jointOffset,
    params.jointWidth,
    params.jointDepth,
    W,
  );
  const backGrooved = applyJointGroove(
    rawBack,
    spine,
    'back',
    params.jointOffset,
    params.jointWidth,
    params.jointDepth,
    W,
  );
  const frontCover = trimToLength(frontGrooved.curve, frontGrooved.compensatedWidth);
  const backCover = trimToLength(backGrooved.curve, backGrooved.compensatedWidth);

  // Headband shifted inward past spine thickness + shortened symmetrically by headbandPadding
  const hbShift = tc + Math.max(0, params.headbandAdjustment) * params.headbandThickness;
  const hbInner = offsetCurveAlongNormal(rawHeadband, hbShift);
  const headband = shortenBothEnds(hbInner, params.headbandPadding);

  // Partition spine/headband with headbandPadding weights at both ends
  const innerWeightSum = rawBlocks.reduce((acc, b) => acc + b.weight, 0);
  const spineLen = rawHeadband.length();
  const tMinCloth = Math.min(0.025, tc * 0.28);
  const extraGrooveBulge = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
  const padDist = clamp(params.headbandPadding + tc * 0.5 + extraGrooveBulge * 0.75, 0.02, spineLen * 0.4);
  const wPad = computePadWeight(spineLen, innerWeightSum, padDist);
  const allWeights = [wPad, ...rawBlocks.map((b) => b.weight), wPad];

  // Leaves anchor along the inner surface of the headband!
  const leavesSpine = offsetCurveAlongNormal(rawHeadband, hbShift + params.headbandThickness * 0.5);
  const parts = partitionSpine(leavesSpine, allWeights);

  const blocks: PageBlockSpec[] = rawBlocks.map((b, idx) => ({
    id: b.id,
    curve0: b.curve0,
    curve1: b.curve1,
    spinePart: parts[idx + 1],
    weight: b.weight,
    face0: b.face0,
    face1: b.face1,
    spineNormalSign: 1,
  }));

  let dustJacket: MultiCurve | undefined;
  let flapLength: number | undefined;
  if (params.showDustJacket) {
    const dj = buildHardCoverDustJacket(spine, frontCover, backCover, params);
    dustJacket = dj.dustJacket;
    flapLength = dj.flapLength;
  }

  // Build lossless editable Bezier graph (un-grooved rigid boards of exact length W + trimmed page curves)
  const frontUnGrooved = frontGrooved.baseBoard
    ? MultiCurve.line(
        frontGrooved.baseBoard.origin,
        add2(frontGrooved.baseBoard.origin, scale2(frontGrooved.baseBoard.u, W)),
      )
    : trimToLength(rawFront, W);
  const backUnGrooved = backGrooved.baseBoard
    ? MultiCurve.line(
        backGrooved.baseBoard.origin,
        add2(backGrooved.baseBoard.origin, scale2(backGrooved.baseBoard.u, W)),
      )
    : trimToLength(rawBack, W);

  const editableGraph: ManualBookGraph = preservedGraph ?? {
    version: 1,
    bookType: 'hardcover',
    spine: serializeMultiCurve(spine),
    headband: serializeMultiCurve(rawHeadband),
    frontCover: serializeMultiCurve(frontUnGrooved),
    backCover: serializeMultiCurve(backUnGrooved),
    blocks: blocks.map((b) => ({
      id: b.id,
      weight: b.weight,
      face0: b.face0,
      face1: b.face1,
      curve0: serializeMultiCurve(snapAndTrimForEditor(b.curve0, b.spinePart.get(0), pageW)),
      curve1: serializeMultiCurve(snapAndTrimForEditor(b.curve1, b.spinePart.get(1), pageW)),
    })),
  };

  return {
    bookType: 'hardcover',
    preset: params.preset,
    spine,
    frontCover,
    backCover,
    frontBaseBoard: frontGrooved.baseBoard,
    backBaseBoard: backGrooved.baseBoard,
    headband,
    dustJacket,
    blocks,
    pageWidth: pageW,
    pageHeight: pageH,
    coverWidth: W,
    diagnostics: {
      spineLength: spine.length(),
      pageWidth: pageW,
      pageHeight: pageH,
      coverWidth: W,
      weights: rawBlocks.map((b) => b.weight),
      flapLength,
    },
    editableGraph,
  };
}

/** Smooth partial-open / arched page ray exiting from `origin` along `angleRad` with natural spine arch & gravity curl */
function makeManualPageCurve(
  origin: Vec2,
  angleRad: number,
  archNormal: Vec2,
  archLift: number,
  endCurlOffset: number,
  rawLen: number,
): MultiCurve {
  const dir = v2(Math.cos(angleRad), Math.sin(angleRad));
  const p1 = origin;
  const p2 = add2(add2(origin, scale2(dir, rawLen * 0.24)), scale2(archNormal, archLift));
  const p3 = add2(add2(origin, scale2(dir, rawLen * 0.68)), scale2(archNormal, archLift * 0.35 + endCurlOffset * 0.5));
  const p4 = add2(add2(origin, scale2(dir, rawLen)), scale2(archNormal, endCurlOffset));
  return MultiCurve.single(p1, p2, p3, p4);
}

function buildHardCoverPreset(params: BookParams): BookSkeleton2D {
  const W = params.width;
  const T = params.thickness;
  const tc = safeCoverThickness(params);
  const hT = T * 0.5;
  const kappa = params.flatSpine ? 0.0 : T / 15.0;
  const gap = clamp(params.leavesCoverGap, 0, Math.min(W, params.height) * 0.25);
  const pageW = Math.max(0.5, W - gap);

  // Common Closed Spine & Headband (Front at +hT -> Back at -hT, bulging -X)
  const closedSpine = MultiCurve.single(
    v2(0, +hT),
    v2(-2 * kappa, +hT),
    v2(-2 * kappa, -hT),
    v2(0, -hT),
  );
  const closedHeadband = MultiCurve.single(
    v2(0, +hT),
    v2(-0.5 * kappa, +hT),
    v2(-0.5 * kappa, -hT),
    v2(0, -hT),
  );

  switch (params.preset) {
    case 'Closed': {
      const front = MultiCurve.line(v2(0, +hT), v2(1.3 * W, +hT));
      const back = MultiCurve.line(v2(0, -hT), v2(1.3 * W, -hT));
      const tMinCloth = Math.min(0.025, tc * 0.28);
      const extraIndent = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
      const pageInset = Math.min(hT * 0.45, tc + extraIndent + (extraIndent > 0 ? 0.015 : 0));
      const c0 = MultiCurve.single(
        v2(0, +hT - pageInset),
        v2(0.2, +hT - pageInset),
        v2(1.1 * W, +hT - pageInset),
        v2(1.3 * W, +hT - pageInset),
      );
      const c1 = MultiCurve.single(
        v2(0, -hT + pageInset),
        v2(0.2, -hT + pageInset),
        v2(1.1 * W, -hT + pageInset),
        v2(1.3 * W, -hT + pageInset),
      );
      return finalizeHardCover(params, closedSpine, closedHeadband, front, back, [
        { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'invisible', face1: 'invisible' },
      ]);
    }

    case 'CoverOpenABit': {
      const front = MultiCurve.line(v2(0, +hT), v2(1.3 * W, +hT + 2 * T));
      const back = MultiCurve.line(v2(0, -hT), v2(1.3 * W, -hT));
      const tMinCloth = Math.min(0.025, tc * 0.28);
      const extraIndent = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
      const pageInset = Math.min(hT * 0.45, tc + extraIndent + (extraIndent > 0 ? 0.015 : 0));
      const c0 = MultiCurve.single(
        v2(0, +hT - pageInset),
        v2(0.2, +hT - pageInset),
        v2(1.1 * W, +hT - pageInset),
        v2(1.3 * W, +hT - pageInset),
      );
      const c1 = MultiCurve.single(
        v2(0, -hT + pageInset),
        v2(0.2, -hT + pageInset),
        v2(1.1 * W, -hT + pageInset),
        v2(1.3 * W, -hT + pageInset),
      );
      return finalizeHardCover(params, closedSpine, closedHeadband, front, back, [
        { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
      ]);
    }

    case 'OpenABit': {
      const frontEnd = v2(1.3 * W, +hT + T);
      const backEnd = v2(1.3 * W, -hT - T);
      const front = MultiCurve.line(v2(0, +hT), frontEnd);
      const back = MultiCurve.line(v2(0, -hT), backEnd);

      const tMinCloth = Math.min(0.025, tc * 0.28);
      const extraIndent = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
      const safeTc = Math.min(hT * 0.48, tc + extraIndent + (extraIndent > 0 ? 0.015 : 0));

      const dF = norm2(sub2(frontEnd, v2(0, +hT)));
      const nFIn = v2(dF.y, -dF.x); // inward normal (down-right)
      const c0 = MultiCurve.single(
        add2(v2(0, +hT), scale2(nFIn, safeTc)),
        add2(add2(v2(0, +hT), scale2(dF, 0.1 * W)), scale2(nFIn, safeTc)),
        add2(add2(v2(0, +hT), scale2(dF, 1.2 * W)), scale2(nFIn, safeTc)),
        add2(add2(v2(0, +hT), scale2(dF, 1.3 * W)), scale2(nFIn, safeTc)),
      );

      const dB = norm2(sub2(backEnd, v2(0, -hT)));
      const nBIn = v2(-dB.y, dB.x); // inward normal (up-right)
      const c1 = MultiCurve.single(
        add2(v2(0, -hT), scale2(nBIn, safeTc)),
        add2(add2(v2(0, -hT), scale2(dB, 0.1 * W)), scale2(nBIn, safeTc)),
        add2(add2(v2(0, -hT), scale2(dB, 1.2 * W)), scale2(nBIn, safeTc)),
        add2(add2(v2(0, -hT), scale2(dB, 1.3 * W)), scale2(nBIn, safeTc)),
      );

      return finalizeHardCover(params, closedSpine, closedHeadband, front, back, [
        { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
      ]);
    }

    case 'SpreadFirstPage':
    case 'SpreadBeginning': {
      // Exact 20° tilt (0.34906584 rad)
      const theta = 0.34906584;
      const sBack = v2(+hT, 0);
      const sFront = v2(hT - T * Math.sin(theta), T * Math.cos(theta));

      const spine = MultiCurve.single(
        sFront,
        v2(sFront.x + 3 * kappa, sFront.y),
        v2(sBack.x - 6 * kappa, 0),
        sBack,
      );
      const headband = MultiCurve.single(
        sFront,
        v2(sFront.x + 6 * kappa, sFront.y),
        v2(sBack.x - 3 * kappa, 0),
        sBack,
      );

      const back = MultiCurve.line(sBack, v2(sBack.x + W + 3, 0));

      // Front Pythagorean landing onto y = 0
      const frontDir =
        W > sFront.y
          ? v2(-Math.sqrt(W * W - sFront.y * sFront.y) / W, -sFront.y / W)
          : v2(-1, 0);
      const front = MultiCurve.line(sFront, add2(sFront, scale2(frontDir, W + 3)));

      if (params.preset === 'SpreadFirstPage') {
        const tMinCloth = Math.min(0.025, tc * 0.28);
        const extraIndent = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
        const safeTc = tc + extraIndent + (extraIndent > 0 ? 0.015 : 0);
        const topY = Math.max(safeTc + 0.15, sFront.y - tc * 0.5);
        const c0 = MultiCurve.single(
          v2(sFront.x + tc, topY),
          v2(sFront.x + tc + 0.25 * T, topY + 0.08 * T),
          v2(sBack.x + 0.5 * W, topY),
          v2(sBack.x + W + 3, topY),
        );
        const c1 = MultiCurve.single(
          v2(sBack.x, safeTc),
          v2(sBack.x + 0.2 * W, safeTc),
          v2(sBack.x + 0.8 * W, safeTc),
          v2(sBack.x + W + 3, safeTc),
        );
        return finalizeHardCover(params, spine, headband, front, back, [
          { id: 'right', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
        ]);
      }

      // SpreadBeginning: 30% Left thin block + 70% Right thick block
      const splitPt = headband.get(0.32);
      const tMinCloth = Math.min(0.025, tc * 0.28);
      const extraGrooveBulge = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
      const safeTc = tc + extraGrooveBulge + (extraGrooveBulge > 0 ? 0.02 : 0);

      // Left thin block (30%): curve0 exits vertically up out of gutter to clear hinge groove, then lands onto Front cover
      const frontInward = v2(frontDir.y, -frontDir.x);
      const leftC0Raw = MultiCurve.single(
        sFront,
        add2(sFront, v2(0.0, 0.52 * T + extraGrooveBulge * 4.0)),
        add2(add2(sFront, scale2(frontDir, 0.55 * W)), scale2(frontInward, safeTc * 1.32)),
        add2(add2(sFront, scale2(frontDir, W + 3)), scale2(frontInward, safeTc * 1.32)),
      );
      const leftC0 = landCurveOnHeight(leftC0Raw, pageW, Math.max(1.45 * tc, safeTc + 0.12), -W * 0.5, W * 0.5);

      const leftC1 = MultiCurve.single(
        splitPt,
        v2(splitPt.x - 0.08 * T, splitPt.y + 0.96 * T + extraGrooveBulge * 2.2),
        v2(sFront.x - 0.5 * W, 0.3 * T + safeTc),
        v2(sFront.x - (W + 3), 0.28 * T + safeTc),
      );

      // Right thick block (70%): curve0 top Page 2 at ~0.7*T, curve1 bottom at safeTc
      const rightC0 = MultiCurve.single(
        splitPt,
        v2(splitPt.x + 0.15 * T, splitPt.y + 0.65 * T),
        v2(sBack.x + 0.45 * W, 0.7 * T + safeTc),
        v2(sBack.x + W + 3, 0.68 * T + safeTc),
      );
      const rightC1 = MultiCurve.single(
        v2(sBack.x, safeTc),
        v2(sBack.x + 0.2 * W, safeTc),
        v2(sBack.x + 0.8 * W, safeTc),
        v2(sBack.x + W + 3, safeTc),
      );

      return finalizeHardCover(params, spine, headband, front, back, [
        { id: 'left', curve0: leftC0, curve1: leftC1, weight: 30, face0: 'invisible', face1: 'page1' },
        { id: 'right', curve0: rightC0, curve1: rightC1, weight: 70, face0: 'page2', face1: 'invisible' },
      ]);
    }

    case 'SpreadEnd': {
      // Exact horizontal mirror of SpreadBeginning (-20° tilt, Front on left y=0, Back Pythagorean landing, [70, 30])
      const theta = 0.34906584;
      const sFront = v2(-hT, 0);
      const sBack = v2(-hT + T * Math.sin(theta), T * Math.cos(theta));

      const spine = MultiCurve.single(
        sFront,
        v2(sFront.x + 6 * kappa, 0),
        v2(sBack.x - 3 * kappa, sBack.y),
        sBack,
      );
      const headband = MultiCurve.single(
        sFront,
        v2(sFront.x + 3 * kappa, 0),
        v2(sBack.x - 6 * kappa, sBack.y),
        sBack,
      );

      const front = MultiCurve.line(sFront, v2(sFront.x - (W + 3), 0));
      const backDir =
        W > sBack.y
          ? v2(Math.sqrt(W * W - sBack.y * sBack.y) / W, -sBack.y / W)
          : v2(1, 0);
      const back = MultiCurve.line(sBack, add2(sBack, scale2(backDir, W + 3)));

      const splitPt = headband.get(0.68);
      const tMinCloth = Math.min(0.025, tc * 0.28);
      const extraGrooveBulge = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
      const safeTc = tc + extraGrooveBulge + (extraGrooveBulge > 0 ? 0.02 : 0);

      // Left thick block (70%) resting on horizontal Front cover
      const leftC0 = MultiCurve.single(
        v2(sFront.x, safeTc),
        v2(sFront.x - 0.2 * W, safeTc),
        v2(sFront.x - 0.8 * W, safeTc),
        v2(sFront.x - (W + 3), safeTc),
      );
      const leftC1 = MultiCurve.single(
        splitPt,
        v2(splitPt.x - 0.15 * T, splitPt.y + 0.65 * T),
        v2(sFront.x - 0.45 * W, 0.7 * T + safeTc),
        v2(sFront.x - (W + 3), 0.68 * T + safeTc),
      );

      // Right thin block (30%) arching onto tilted Back cover
      const backInward = v2(-backDir.y, backDir.x); // upward inward normal
      const rightC0 = MultiCurve.single(
        splitPt,
        v2(splitPt.x + 0.08 * T, splitPt.y + 0.96 * T + extraGrooveBulge * 2.2),
        v2(sBack.x + 0.5 * W, 0.3 * T + safeTc),
        v2(sBack.x + (W + 3), 0.28 * T + safeTc),
      );
      const rightC1Raw = MultiCurve.single(
        sBack,
        add2(sBack, v2(0.0, 0.52 * T + extraGrooveBulge * 4.0)),
        add2(add2(sBack, scale2(backDir, 0.55 * W)), scale2(backInward, safeTc * 1.32)),
        add2(add2(sBack, scale2(backDir, W + 3)), scale2(backInward, safeTc * 1.32)),
      );
      const rightC1 = landCurveOnHeight(rightC1Raw, pageW, Math.max(1.45 * tc, safeTc + 0.12), -W * 0.5, W * 0.5);

      return finalizeHardCover(params, spine, headband, front, back, [
        { id: 'left', curve0: leftC0, curve1: leftC1, weight: 70, face0: 'invisible', face1: 'page1' },
        { id: 'right', curve0: rightC0, curve1: rightC1, weight: 30, face0: 'page2', face1: 'invisible' },
      ]);
    }

    case 'SpreadMiddle':
    default: {
      // Iconic hollow-back SpreadMiddle
      const spine = MultiCurve.single(
        v2(-hT, kappa),
        v2(-hT, 0),
        v2(+hT, 0),
        v2(+hT, kappa),
      );
      const headband = MultiCurve.single(
        v2(-hT, kappa),
        v2(0, 4 * kappa),
        v2(0, 4 * kappa),
        v2(+hT, kappa),
      );

      const dx = W > kappa ? Math.sqrt(W * W - kappa * kappa) : W;
      const dirL = v2(-dx / W, -kappa / W);
      const dirR = v2(+dx / W, -kappa / W);
      const front = MultiCurve.line(v2(-hT, kappa), add2(v2(-hT, kappa), scale2(dirL, W + 3)));
      const back = MultiCurve.line(v2(+hT, kappa), add2(v2(+hT, kappa), scale2(dirR, W + 3)));

      // Solver B: Bottom page curve0 landed onto targetY = 1.1 * tc
      // Ensure clearance above any deep groove indentation near the spine hinge!
      const tMinCloth = Math.min(0.025, tc * 0.25);
      const extraGrooveBulge = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
      const p3Base = add2(v2(-hT, kappa), scale2(dirL, W + 2));
      const p4Base = add2(v2(-hT, kappa), scale2(dirL, W + 3));
      const rawLeftC0 = MultiCurve.single(
        v2(-hT, kappa),
        v2(-hT, kappa + Math.max(T / 3.0, tc + extraGrooveBulge + 0.25)),
        p3Base,
        p4Base,
      );
      const leftC0 = landCurveOnHeight(rawLeftC0, pageW, Math.max(1.1 * tc, tc + extraGrooveBulge + 0.04));

      // Exposed top spread page curve1 anchored at Headband peak H_top
      const hTop = headband.get(0.5);
      const leftC1 = MultiCurve.single(
        hTop,
        v2(hTop.x, hTop.y + T),
        v2(-hT - 0.35 * W, 0.25 * T + tc),
        v2(-hT - (W + 3), 0.25 * T + tc),
      );

      // Right half: exact horizontal mirror M(-1, 1)
      const rightC0 = leftC1.scale(-1, 1); // Top exposed Page 2 (at spinePart1 t = 0)
      const rightC1 = leftC0.scale(-1, 1); // Bottom page (at spinePart1 t = 1)

      return finalizeHardCover(params, spine, headband, front, back, [
        { id: 'left', curve0: leftC0, curve1: leftC1, weight: 50, face0: 'invisible', face1: 'page1' },
        { id: 'right', curve0: rightC0, curve1: rightC1, weight: 50, face0: 'page2', face1: 'invisible' },
      ]);
    }

    case 'Manual': {
      // Interactive Manual Partial-Open & Multi-Block Split
      const deg = Math.PI / 180;
      const splitCount = Math.max(1, Math.min(3, Math.round(Number(params.splitCount ?? 2))));
      const backDeg = clamp(params.backCoverAngle ?? 0, 0, 55);
      const frontDeg = clamp(params.frontCoverAngle ?? 115, backDeg + 2, 180);
      const splitRatio = clamp(params.openSplitRatio ?? 0.35, 0.05, 0.95);
      const curl = clamp(params.pageArchCurl ?? 0.45, 0, 1);

      const effBackRad = backDeg * deg;
      const effFrontRad = frontDeg * deg;
      const openFrac = clamp((frontDeg - backDeg) / 180, 0, 1);
      const liftDegRaw = clamp(params.liftedPagesAngle ?? 102, backDeg, Math.max(backDeg, frontDeg - 2));
      const spineOpenFactor =
        splitCount === 1
          ? openFrac * 0.24
          : openFrac * (0.28 + 0.72 * clamp((liftDegRaw - backDeg) / 155, 0, 1));

      // Smooth spine hinge rotation from upright (90°, Closed) -> flat (-X, 180°, Spread)
      const spineAngle = Math.PI * 0.5 + Math.PI * 0.5 * spineOpenFactor;
      const sBack = v2(0, 0);
      const sFront = v2(T * Math.cos(spineAngle), T * Math.sin(spineAngle));
      const tSp = norm2(sub2(sBack, sFront)); // Front -> Back
      const nSpOut = v2(tSp.y, -tSp.x); // Outward spine bulge normal
      const nSpIn = scale2(nSpOut, -1); // Inward toward book core
      const kappaEff = params.flatSpine ? 0.0 : (T / 15.0) * (1.0 - 0.45 * spineOpenFactor);

      const spine = MultiCurve.single(
        sFront,
        add2(sFront, scale2(nSpOut, 2.0 * kappaEff)),
        add2(sBack, scale2(nSpOut, 2.0 * kappaEff)),
        sBack,
      );
      const hbArch = params.flatSpine ? 0.0 : (T / 15.0) * (0.5 + 1.8 * spineOpenFactor);
      const hbShiftDir = spineOpenFactor > 0.35 ? nSpIn : nSpOut;
      const headband = MultiCurve.single(
        sFront,
        add2(sFront, scale2(hbShiftDir, hbArch)),
        add2(sBack, scale2(hbShiftDir, hbArch)),
        sBack,
      );

      // Rigid board rotation around hinges (|B' - A| = W)
      const uFront = v2(Math.cos(effFrontRad), Math.sin(effFrontRad));
      const uBack = v2(Math.cos(effBackRad), Math.sin(effBackRad));
      const nFrontIn = v2(uFront.y, -uFront.x);
      const nBackIn = v2(-uBack.y, uBack.x);
      const front = MultiCurve.line(sFront, add2(sFront, scale2(uFront, W + 3)));
      const back = MultiCurve.line(sBack, add2(sBack, scale2(uBack, W + 3)));

      // Strict cover & groove clearance bounds
      const tMinCloth = Math.min(0.025, tc * 0.28);
      const extraIndent = Math.max(0, Math.min(params.jointDepth, 0.3) - (tc - tMinCloth));
      const safeTc = tc + extraIndent + (extraIndent > 0 ? 0.025 : 0.01);
      const rawLen = W + 3;

      const backClearRad = Math.atan2(safeTc + 0.08, Math.max(4, pageW * 0.6));
      const frontClearRad = Math.atan2(safeTc + 0.08, Math.max(4, pageW * 0.6));
      const aBackSafe = effBackRad + backClearRad;
      const aFrontSafe = Math.max(aBackSafe + 0.02, effFrontRad - frontClearRad);

      const archScale = curl * Math.min(T * 0.55, 2.2) * Math.sin(Math.min(Math.PI, effFrontRad - effBackRad));

      if (splitCount === 1) {
        // Cover partially opened while entire page block remains stacked cleanly on Back Cover
        const topOrigin = add2(sFront, scale2(nFrontIn, safeTc));
        const botOrigin = add2(sBack, scale2(nBackIn, safeTc));
        const c1 = makeManualPageCurve(botOrigin, effBackRad, nBackIn, 0.0, 0.0, rawLen);
        const topAngle = clamp(effBackRad + Math.min(0.14, (aFrontSafe - effBackRad) * 0.18), effBackRad, aFrontSafe);
        const c0 = makeManualPageCurve(topOrigin, topAngle, nBackIn, archScale * 0.25, 0.0, rawLen);
        return finalizeHardCover(params, spine, headband, front, back, [
          { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
        ]);
      }

      const aLeft = clamp(liftDegRaw * deg, aBackSafe + 0.05, aFrontSafe);
      const leftFan = Math.min(0.12, (aLeft - aBackSafe) * 0.18) * (0.35 + 0.65 * curl);
      const rightFan = Math.min(0.16, (aLeft - aBackSafe) * 0.22) * (0.35 + 0.65 * curl);

      const uLeft = v2(Math.cos(aLeft), Math.sin(aLeft));
      const nLeftIn = v2(uLeft.y, -uLeft.x); // points toward right stack

      // Front/Left lifted page stack
      const leftC0 = makeManualPageCurve(
        add2(sFront, scale2(nFrontIn, safeTc)),
        aLeft,
        nLeftIn,
        archScale * 0.35,
        0,
        rawLen,
      );
      const leftC1 = makeManualPageCurve(
        headband.get(splitRatio),
        Math.max(aBackSafe + 0.04, aLeft - leftFan),
        nLeftIn,
        archScale * 0.85,
        -archScale * 0.15,
        rawLen,
      );

      // Back/Right resting page stack
      const rightC0 = makeManualPageCurve(
        headband.get(splitRatio),
        Math.min(aLeft - 0.04, aBackSafe + rightFan),
        nBackIn,
        archScale * 0.9,
        -archScale * 0.12,
        rawLen,
      );
      const rightC1 = makeManualPageCurve(
        add2(sBack, scale2(nBackIn, safeTc)),
        effBackRad,
        nBackIn,
        0,
        0,
        rawLen,
      );

      if (splitCount === 2) {
        return finalizeHardCover(params, spine, headband, front, back, [
          { id: 'left', curve0: leftC0, curve1: leftC1, weight: splitRatio * 100, face0: 'invisible', face1: 'page1' },
          { id: 'right', curve0: rightC0, curve1: rightC1, weight: (1 - splitRatio) * 100, face0: 'page2', face1: 'invisible' },
        ]);
      }

      // splitCount === 3: Double BlockOfPages::split -> Floating mid-turn leaf block suspended between left & right stacks!
      const floatDeg = clamp(params.floatingPageAngle ?? 56, backDeg + 6, Math.max(backDeg + 8, liftDegRaw - 6));
      const aMid = clamp(floatDeg * deg, aBackSafe + 0.07, Math.max(aBackSafe + 0.08, aLeft - 0.07));
      const uMid = v2(Math.cos(aMid), Math.sin(aMid));
      const nMidUp = v2(-uMid.y, uMid.x);
      const midW = 6;
      const wLeft = Math.max(4, splitRatio * 100 - midW * 0.5);
      const wRight = Math.max(4, (1 - splitRatio) * 100 - midW * 0.5);

      const midAnchor = headband.get(splitRatio);
      const midC0 = makeManualPageCurve(midAnchor, aMid + 0.025, nMidUp, archScale * 0.75, -archScale * 0.45, rawLen);
      const midC1 = makeManualPageCurve(midAnchor, aMid - 0.015, nMidUp, archScale * 0.65, -archScale * 0.35, rawLen);

      return finalizeHardCover(params, spine, headband, front, back, [
        { id: 'left', curve0: leftC0, curve1: leftC1, weight: wLeft, face0: 'invisible', face1: 'page1' },
        { id: 'mid-turn', curve0: midC0, curve1: midC1, weight: midW, face0: 'page1', face1: 'page2' },
        { id: 'right', curve0: rightC0, curve1: rightC1, weight: wRight, face0: 'page2', face1: 'invisible' },
      ]);
    }
  }
}

/** Finalize Paperback / Stepback / PaperbackRoundCorners skeleton */
function finalizePaperback(
  params: BookParams,
  spine: MultiCurve,
  rawFront: MultiCurve,
  rawBack: MultiCurve,
  rawBlocks: {
    id: string;
    curve0: MultiCurve;
    curve1: MultiCurve;
    weight: number;
    face0: PageFaceRole;
    face1: PageFaceRole;
  }[],
  extraDiag?: Partial<BookDiagnostics>,
  preservedGraph?: ManualBookGraph,
): BookSkeleton2D {
  const W = params.width;
  const H = params.height;
  const tc = safeCoverThickness(params);
  const isStepback = params.bookType === 'stepback';
  const frontTargetW = isStepback ? clamp(params.stepbackWidth ?? W * 0.76, W * 0.25, W * 0.94) : W;

  const frontCover = trimToLength(rawFront, frontTargetW);
  const backCover = trimToLength(rawBack, W);

  // Paperback leavesAdjustment in [-1, 1] -> d = (a + 1) * tc
  const padDist = Math.max(0.005, (params.leavesAdjustment + 1.0) * tc);
  const innerWeightSum = rawBlocks.reduce((acc, b) => acc + b.weight, 0);
  const wEnd = computePadWeight(spine.length(), innerWeightSum, padDist);
  const allWeights = [wEnd, ...rawBlocks.map((b) => b.weight), wEnd];

  const innerSpine = offsetCurveAlongNormal(spine, tc);
  const parts = partitionSpine(innerSpine, allWeights);

  const blocks: PageBlockSpec[] = rawBlocks.map((b, idx) => {
    // On Stepback Book, the top face of block 0 is exposed beside the trimmed front cover — render the vibrant Stepback Plate!
    let face0 = b.face0;
    if (isStepback && idx === 0 && (face0 === 'invisible' || face0 === 'page')) {
      face0 = 'stepback';
    }
    return {
      id: b.id,
      curve0: b.curve0,
      curve1: b.curve1,
      spinePart: parts[idx + 1],
      weight: b.weight,
      face0,
      face1: b.face1,
      spineNormalSign: 1,
    };
  });

  const editableGraph: ManualBookGraph = preservedGraph ?? {
    version: 1,
    bookType: params.bookType,
    spine: serializeMultiCurve(spine),
    frontCover: serializeMultiCurve(frontCover),
    backCover: serializeMultiCurve(backCover),
    blocks: blocks.map((b) => ({
      id: b.id,
      weight: b.weight,
      face0: b.face0,
      face1: b.face1,
      curve0: serializeMultiCurve(snapAndTrimForEditor(b.curve0, b.spinePart.get(0), W)),
      curve1: serializeMultiCurve(snapAndTrimForEditor(b.curve1, b.spinePart.get(1), W)),
    })),
  };

  return {
    bookType: params.bookType,
    preset: params.preset,
    spine,
    frontCover,
    backCover,
    blocks,
    pageWidth: W,
    pageHeight: H,
    coverWidth: frontTargetW,
    diagnostics: {
      spineLength: spine.length(),
      pageWidth: W,
      pageHeight: H,
      coverWidth: frontTargetW,
      weights: rawBlocks.map((b) => b.weight),
      ...extraDiag,
    },
    editableGraph,
  };
}

function buildPaperbackPreset(params: BookParams): BookSkeleton2D {
  const W = params.width;
  const T = params.thickness;
  const tc = safeCoverThickness(params);
  const hT = T * 0.5;
  const kappa = T / 15.0;
  const yBack = -hT + 0.5 * kappa;

  // Common 2-segment soft spine for closed/semi-open Paperback presets
  const softSpine = new MultiCurve([
    new Curve(v2(0, +hT), v2(-kappa, +hT), v2(-kappa, +kappa), v2(-kappa, 0)),
    new Curve(v2(-kappa, 0), v2(-kappa, -kappa), v2(-kappa, yBack), v2(0, yBack)),
  ]);

  switch (params.preset) {
    case 'Closed': {
      const front = MultiCurve.single(v2(0, +hT), v2(0.2, +hT), v2(1.2 * W, +hT), v2(1.3 * W, +hT));
      const back = MultiCurve.single(v2(0, yBack), v2(0.2, yBack), v2(1.2 * W, yBack), v2(1.3 * W, yBack));
      const c0 = front.offset(0, -tc);
      const c1 = back.offset(0, +tc);
      return finalizePaperback(params, softSpine, front, back, [
        { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'invisible', face1: 'invisible' },
      ]);
    }

    case 'CoverOpenABit': {
      const front = MultiCurve.single(
        v2(0, +hT),
        v2(0.25 * W, +hT),
        v2(0.85 * W, +hT + 0.8 * T),
        v2(1.15 * W, +hT + 2.2 * T),
      );
      const back = MultiCurve.single(v2(0, yBack), v2(0.2, yBack), v2(1.2 * W, yBack), v2(1.3 * W, yBack));
      const c0 = MultiCurve.single(
        v2(0, +hT - tc),
        v2(0.2, +hT - tc),
        v2(1.2 * W, +hT - tc),
        v2(1.3 * W, +hT - tc),
      );
      const c1 = back.offset(0, +tc);
      return finalizePaperback(params, softSpine, front, back, [
        { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
      ]);
    }

    case 'OpenABit': {
      const front = MultiCurve.single(
        v2(0, +hT),
        v2(0.2, +hT),
        v2(W - 0.9 * T, +hT + 0.1 * T),
        v2(1.2 * W, +hT + T),
      );
      const back = MultiCurve.single(
        v2(0, yBack),
        v2(0.2, yBack),
        v2(W - 0.9 * T, yBack - 0.1 * T),
        v2(1.2 * W, yBack - T),
      );
      const c0 = offsetCurveAlongNormal(front, -tc);
      const c1 = offsetCurveAlongNormal(back, +tc);
      return finalizePaperback(params, softSpine, front, back, [
        { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
      ]);
    }

    case 'OpenFlatSides': {
      const ang = 0.08726646; // ±5°
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const L = 1.25 * W;
      const front = MultiCurve.single(
        v2(0, +hT),
        v2(0.1 * L * ca, +hT + 0.1 * L * sa),
        v2(0.9 * L * ca, +hT + 0.9 * L * sa),
        v2(L * ca, +hT + L * sa),
      );
      const back = MultiCurve.single(
        v2(0, yBack),
        v2(0.1 * L * ca, yBack - 0.1 * L * sa),
        v2(0.9 * L * ca, yBack - 0.9 * L * sa),
        v2(L * ca, yBack - L * sa),
      );
      const c0 = offsetCurveAlongNormal(front, -tc);
      const c1 = offsetCurveAlongNormal(back, +tc);
      return finalizePaperback(params, softSpine, front, back, [
        { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
      ]);
    }

    case 'OpenInTheMiddle': {
      const front = MultiCurve.single(
        v2(0, +hT),
        v2(0.2, +hT),
        v2(W - 0.9 * T, +hT + 1.1 * T),
        v2(1.25 * W, +hT + 2.0 * T),
      );
      const back = MultiCurve.single(v2(0, yBack), v2(0.2, yBack), v2(1.2 * W, yBack), v2(1.3 * W, yBack));

      const topC0 = offsetCurveAlongNormal(front, -tc);
      const topC1 = MultiCurve.single(
        v2(-kappa, 0),
        v2(0.3, 0.05 * T),
        v2(W - 0.9 * T, +0.9 * T),
        v2(1.25 * W, +1.55 * T),
      );
      const botC0 = MultiCurve.single(
        v2(-kappa, 0),
        v2(0.2, 0),
        v2(1.1 * W, 0),
        v2(1.3 * W, 0),
      );
      const botC1 = back.offset(0, +tc);

      return finalizePaperback(params, softSpine, front, back, [
        { id: 'top', curve0: topC0, curve1: topC1, weight: 50, face0: 'invisible', face1: 'page1' },
        { id: 'bottom', curve0: botC0, curve1: botC1, weight: 50, face0: 'page2', face1: 'invisible' },
      ]);
    }

    case 'SpreadFirstPage': {
      // Front curls open to the left; Back & full block lie flat on the right
      const front = MultiCurve.single(
        v2(0, +hT),
        v2(-2.0, +hT + 2.0),
        v2(-0.65 * W, yBack + Math.min(1.5, 0.35 * T)),
        v2(-1.3 * W, yBack),
      );
      const back = MultiCurve.single(v2(0, yBack), v2(0.2, yBack), v2(1.2 * W, yBack), v2(1.3 * W, yBack));
      const c0 = MultiCurve.single(
        v2(0, +hT - tc),
        v2(0.2, +hT - tc),
        v2(1.1 * W, +hT - tc),
        v2(1.3 * W, +hT - tc),
      );
      const c1 = back.offset(0, +tc);
      return finalizePaperback(params, softSpine, front, back, [
        { id: 'right', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
      ]);
    }

    case 'SpreadBeginning':
    case 'SpreadEnd': {
      // Symmetrical concave 2-segment soft spine with 30/70 or 70/30 weights
      const concaveSpine = new MultiCurve([
        new Curve(v2(-hT, kappa), v2(-hT, 0), v2(-kappa, 0), v2(0, 0)),
        new Curve(v2(0, 0), v2(+kappa, 0), v2(+hT - 0.5 * kappa, 0), v2(+hT - 0.5 * kappa, kappa)),
      ]);
      const ang5 = 0.08726646;
      const rawFront = MultiCurve.single(
        v2(-hT, kappa),
        v2(-hT - 0.15 * W, kappa),
        v2(-hT - 0.9 * W, 0.15 * W * Math.sin(ang5)),
        v2(-hT - 1.3 * W, 0.3 * W * Math.sin(ang5)),
      );
      const front = landCurveOnHeight(rawFront, W, 0.0);
      const backRaw = MultiCurve.single(
        v2(+hT - 0.5 * kappa, kappa),
        v2(+hT + 0.15 * W, kappa),
        v2(+hT + 0.9 * W, 0.15 * W * Math.sin(ang5)),
        v2(+hT + 1.3 * W, 0.3 * W * Math.sin(ang5)),
      );
      const back = landCurveOnHeight(backRaw, W, 0.0);

      const isEnd = params.preset === 'SpreadEnd';
      const wL = isEnd ? 70 : 30;
      const wR = isEnd ? 30 : 70;
      const thinLift = 0.15 * T;
      const thickLift = 0.7 * T;

      const leftBotRaw = MultiCurve.single(
        v2(-hT, kappa + tc),
        v2(-hT, kappa + 0.3 * T),
        v2(-hT - 0.5 * W, tc + 0.2 * T),
        v2(-hT - 1.3 * W, tc + 0.2 * T),
      );
      const leftC0 = landCurveOnHeight(leftBotRaw, W, 1.15 * tc);
      const leftTopLift = isEnd ? thickLift : thinLift;
      const leftC1 = MultiCurve.single(
        concaveSpine.get(wL / 100),
        v2(concaveSpine.get(wL / 100).x - 0.08 * T, tc + leftTopLift + 0.85 * T),
        v2(-hT - 0.4 * W, tc + leftTopLift),
        v2(-hT - 1.3 * W, tc + leftTopLift),
      );

      const rightBotRaw = MultiCurve.single(
        v2(+hT - 0.5 * kappa, kappa + tc),
        v2(+hT - 0.5 * kappa, kappa + 0.3 * T),
        v2(+hT + 0.5 * W, tc + 0.2 * T),
        v2(+hT + 1.3 * W, tc + 0.2 * T),
      );
      const rightC1 = landCurveOnHeight(rightBotRaw, W, 1.15 * tc);
      const rightTopLift = isEnd ? thinLift : thickLift;
      const rightC0 = MultiCurve.single(
        concaveSpine.get(wL / 100),
        v2(concaveSpine.get(wL / 100).x + 0.08 * T, tc + rightTopLift + 0.85 * T),
        v2(+hT + 0.4 * W, tc + rightTopLift),
        v2(+hT + 1.3 * W, tc + rightTopLift),
      );

      return finalizePaperback(params, concaveSpine, front, back, [
        { id: 'left', curve0: leftC0, curve1: leftC1, weight: wL, face0: 'invisible', face1: 'page1' },
        { id: 'right', curve0: rightC0, curve1: rightC1, weight: wR, face0: 'page2', face1: 'invisible' },
      ]);
    }

    case 'SpreadMiddle':
    default: {
      // 2-segment concave soft spine + piecewise linear thick-book damping s1 & s2
      const concaveSpine = new MultiCurve([
        new Curve(v2(-hT, kappa), v2(-hT, 0), v2(-kappa, 0), v2(0, 0)),
        new Curve(v2(0, 0), v2(+kappa, 0), v2(+hT - 0.5 * kappa, 0), v2(+hT - 0.5 * kappa, kappa)),
      ]);

      // Soft cover with 5° tail angle landed onto y = 0 via Solver B
      const ang5 = 0.08726646;
      const rawFront = MultiCurve.single(
        v2(-hT, kappa),
        v2(-hT - 0.15 * W, kappa),
        v2(-hT - 0.9 * W, 0.2 * W * Math.sin(ang5)),
        v2(-hT - 1.3 * W, 0.35 * W * Math.sin(ang5)),
      );
      const front = landCurveOnHeight(rawFront, W, 0.0);
      const back = front.scale(-1, 1);
      // Snap Back start cleanly to spine end (+hT - 0.5*kappa, kappa)
      const b0 = back.segments[0];
      const dxB = +hT - 0.5 * kappa - b0.p1.x;
      b0.set(v2(b0.p1.x + dxB, b0.p1.y), v2(b0.p2.x + dxB, b0.p2.y), b0.p3, b0.p4);

      // Thick-book piecewise damping 1: gutter retraction s1 = clamp((T - 2) / 3, 0, 1)
      const s1 = clamp((T - 2.0) / 3.0, 0.0, 1.0);
      // Thick-book piecewise damping 2: arch compression s2 = clamp((T - 3) / 7, 0, 1)
      const s2 = clamp((T - 3.0) / 7.0, 0.0, 1.0);

      // Bottom page curve0 with s1 handle retraction, landed onto 1.15 * tc via Solver B
      const rawLeftC0 = MultiCurve.single(
        v2(-hT, kappa + tc),
        v2(-hT + 0.375 * T * s1, kappa + tc + 0.15 + 0.25 * T),
        v2(-hT - 0.45 * W, 0.3 * T),
        v2(-hT - 1.3 * W, 0.3 * T),
      );
      const leftC0 = landCurveOnHeight(rawLeftC0, W, 1.15 * tc);

      // Exposed top spread page curve1 with s2 arch height compression
      const archH = 0.1 * T + (1.0 - 0.25 * s2) * T;
      const leftC1 = MultiCurve.single(
        v2(0, tc),
        v2(-0.375 * T * s1, tc + archH),
        v2(-hT - 0.38 * W, tc + 0.28 * T),
        v2(-hT - 1.3 * W, tc + 0.25 * T),
      );

      // Right half mirrored
      const rightC0 = leftC1.scale(-1, 1);
      const rightC1 = leftC0.scale(-1, 1);

      return finalizePaperback(
        params,
        concaveSpine,
        front,
        back,
        [
          { id: 'left', curve0: leftC0, curve1: leftC1, weight: 50, face0: 'invisible', face1: 'page1' },
          { id: 'right', curve0: rightC0, curve1: rightC1, weight: 50, face0: 'page2', face1: 'invisible' },
        ],
        {
          dampingS1: s1,
          dampingS2: s2,
          archHeight: archH,
        },
      );
    }

    case 'Manual': {
      // Paperback Interactive Partial Open & Multi-Block Split
      const deg = Math.PI / 180;
      const splitCount = Math.max(1, Math.min(3, Math.round(Number(params.splitCount ?? 2))));
      const backDeg = clamp(params.backCoverAngle ?? 0, 0, 55);
      const frontDeg = clamp(params.frontCoverAngle ?? 115, backDeg + 2, 180);
      const splitRatio = clamp(params.openSplitRatio ?? 0.35, 0.05, 0.95);
      const curl = clamp(params.pageArchCurl ?? 0.45, 0, 1);

      const effBackRad = backDeg * deg;
      const effFrontRad = frontDeg * deg;
      const openFrac = clamp((frontDeg - backDeg) / 180, 0, 1);
      const liftDegRaw = clamp(params.liftedPagesAngle ?? 102, backDeg, Math.max(backDeg, frontDeg - 2));
      const spineOpenFactor =
        splitCount === 1
          ? openFrac * 0.25
          : openFrac * (0.3 + 0.7 * clamp((liftDegRaw - backDeg) / 155, 0, 1));

      const spineAngle = Math.PI * 0.5 + Math.PI * 0.5 * spineOpenFactor;
      const sBack = v2(0, 0);
      const sFront = v2(T * Math.cos(spineAngle), T * Math.sin(spineAngle));
      const tSp = norm2(sub2(sBack, sFront));
      const nSpIn = v2(-tSp.y, tSp.x);
      const spineBend = T * 0.14 * spineOpenFactor;
      const spine = MultiCurve.single(
        sFront,
        add2(add2(sFront, scale2(tSp, T * 0.33)), scale2(nSpIn, spineBend)),
        add2(add2(sBack, scale2(tSp, -T * 0.33)), scale2(nSpIn, spineBend)),
        sBack,
      );

      const uFront = v2(Math.cos(effFrontRad), Math.sin(effFrontRad));
      const uBack = v2(Math.cos(effBackRad), Math.sin(effBackRad));
      const nFrontIn = v2(uFront.y, -uFront.x);
      const nBackIn = v2(-uBack.y, uBack.x);
      const rawLen = W + 3;
      const archScale = curl * Math.min(T * 0.65, 2.0) * Math.sin(Math.min(Math.PI, effFrontRad - effBackRad));

      // Soft paperback cover bends subtly with pageArchCurl
      const front = makeManualPageCurve(sFront, effFrontRad, nFrontIn, archScale * 0.18, 0, rawLen);
      const back = MultiCurve.line(sBack, add2(sBack, scale2(uBack, rawLen)));

      const aBackSafe = effBackRad + 0.025;
      const aFrontSafe = Math.max(aBackSafe + 0.02, effFrontRad - 0.025);

      if (splitCount === 1) {
        const c0 = makeManualPageCurve(add2(sFront, scale2(nFrontIn, tc)), effBackRad + 0.04, nBackIn, archScale * 0.2, 0, rawLen);
        const c1 = makeManualPageCurve(add2(sBack, scale2(nBackIn, tc)), effBackRad, nBackIn, 0, 0, rawLen);
        return finalizePaperback(params, spine, front, back, [
          { id: 'main', curve0: c0, curve1: c1, weight: 100, face0: 'page', face1: 'invisible' },
        ]);
      }

      const aLeft = clamp(liftDegRaw * deg, aBackSafe + 0.04, aFrontSafe);
      const uLeft = v2(Math.cos(aLeft), Math.sin(aLeft));
      const nLeftIn = v2(uLeft.y, -uLeft.x);
      const leftC0 = makeManualPageCurve(add2(sFront, scale2(nFrontIn, tc)), aLeft, nLeftIn, archScale * 0.3, 0, rawLen);
      const leftC1 = makeManualPageCurve(spine.get(splitRatio), Math.max(aBackSafe + 0.03, aLeft - 0.08 * curl), nLeftIn, archScale * 0.85, -archScale * 0.12, rawLen);
      const rightC0 = makeManualPageCurve(spine.get(splitRatio), Math.min(aLeft - 0.03, aBackSafe + 0.1 * curl), nBackIn, archScale * 0.85, -archScale * 0.1, rawLen);
      const rightC1 = makeManualPageCurve(add2(sBack, scale2(nBackIn, tc)), effBackRad, nBackIn, 0, 0, rawLen);

      if (splitCount === 2) {
        return finalizePaperback(params, spine, front, back, [
          { id: 'left', curve0: leftC0, curve1: leftC1, weight: splitRatio * 100, face0: 'invisible', face1: 'page1' },
          { id: 'right', curve0: rightC0, curve1: rightC1, weight: (1 - splitRatio) * 100, face0: 'page2', face1: 'invisible' },
        ]);
      }

      const floatDeg = clamp(params.floatingPageAngle ?? 56, backDeg + 6, Math.max(backDeg + 8, liftDegRaw - 6));
      const aMid = clamp(floatDeg * deg, aBackSafe + 0.06, Math.max(aBackSafe + 0.07, aLeft - 0.06));
      const uMid = v2(Math.cos(aMid), Math.sin(aMid));
      const nMidUp = v2(-uMid.y, uMid.x);
      const midW = 6;
      const midC0 = makeManualPageCurve(spine.get(splitRatio), aMid + 0.025, nMidUp, archScale * 0.72, -archScale * 0.42, rawLen);
      const midC1 = makeManualPageCurve(spine.get(splitRatio), aMid - 0.015, nMidUp, archScale * 0.62, -archScale * 0.32, rawLen);

      return finalizePaperback(params, spine, front, back, [
        { id: 'left', curve0: leftC0, curve1: leftC1, weight: Math.max(4, splitRatio * 100 - midW * 0.5), face0: 'invisible', face1: 'page1' },
        { id: 'mid-turn', curve0: midC0, curve1: midC1, weight: midW, face0: 'page1', face1: 'page2' },
        { id: 'right', curve0: rightC0, curve1: rightC1, weight: Math.max(4, (1 - splitRatio) * 100 - midW * 0.5), face0: 'page2', face1: 'invisible' },
      ]);
    }
  }
}

function buildMagazinePreset(params: BookParams): BookSkeleton2D {
  const W = params.width;
  const H = params.height;
  const T = params.thickness;
  const tc = safeCoverThickness(params);
  const hT = T * 0.5;
  const lFold = hT + tc;
  const hIn = Math.max(0.02, hT - tc);

  switch (params.preset) {
    case 'Closed':
    case 'CoverOpenABit': {
      // Horizontal inner saddle fold axis (-hIn, 0) -> (0, 0) so pages stay inside cover fold
      const innerFoldAxis = MultiCurve.single(
        v2(-hIn, 0),
        v2((-5 / 6) * hIn, 0),
        v2((-1 / 6) * hIn, 0),
        v2(0, 0),
      );
      // Spine dummy curve at fold outer edge (for blueprint / metadata)
      const closedFrontRaw = MultiCurve.single(
        v2(-lFold, 0),
        v2(-lFold, +(1.5 * hIn + 2.5 * tc)),
        v2(0.2 * W, +hT),
        v2(1.2 * W, +hT),
      );
      const closedFront = trimToLength(closedFrontRaw, W);
      const xTrim = closedFront.lastPoint().x;

      const backRaw = closedFrontRaw.scale(1, -1);
      const backCover = trimToX(backRaw, xTrim);

      let frontCover = closedFront;
      let topFace: PageFaceRole = 'invisible';
      if (params.preset === 'CoverOpenABit') {
        const liftY = Math.min(6 * (T + tc), 0.72 * W);
        const openFrontRaw = MultiCurve.single(
          v2(-lFold, 0),
          v2(-lFold, +2 * (T - tc) + tc),
          v2(0.45 * W, liftY * 0.45),
          v2(1.2 * W, liftY),
        );
        frontCover = trimToLength(openFrontRaw, W);
        topFace = 'page';
      }

      // Upper folded half-block (curve0 = just under front cover, curve1 = centerfold)
      const upperC0 = trimToX(
        MultiCurve.single(
          v2(-hIn, 0),
          v2(-hIn, +1.5 * hIn),
          v2(0.2 * W, +hIn),
          v2(1.2 * W, +hIn),
        ),
        xTrim,
      );
      const upperC1 = trimToX(
        MultiCurve.single(
          v2(0, 0),
          v2(T, +hIn / 5.0),
          v2(0.2 * W, +0.01),
          v2(1.2 * W, +0.01),
        ),
        xTrim,
      );

      // Lower folded half-block (vertical mirror)
      const lowerC0 = upperC1.scale(1, -1);
      const lowerC1 = upperC0.scale(1, -1);

      const spineVisual = MultiCurve.single(
        v2(-lFold, +0.001),
        v2(-lFold, 0),
        v2(-lFold, 0),
        v2(-lFold, -0.001),
      );

      return {
        bookType: 'magazine',
        preset: params.preset,
        spine: spineVisual,
        frontCover,
        backCover,
        blocks: [
          {
            id: 'upper',
            curve0: upperC0,
            curve1: upperC1,
            spinePart: innerFoldAxis,
            weight: 50,
            face0: topFace,
            face1: 'invisible',
            guillotineX: xTrim,
          },
          {
            id: 'lower',
            curve0: lowerC0,
            curve1: lowerC1,
            spinePart: innerFoldAxis.flipped(),
            weight: 50,
            face0: 'invisible',
            face1: 'invisible',
            guillotineX: xTrim,
          },
        ],
        staples: [
          {
            pos: v2(-lFold - tc * 0.35, 0),
            normal: v2(-1, 0),
            crownLength: Math.min(1.4, H * 0.08),
            wireRadius: 0.022,
          },
        ],
        pageWidth: W,
        pageHeight: H,
        coverWidth: W,
        diagnostics: {
          spineLength: lFold,
          pageWidth: W,
          pageHeight: H,
          coverWidth: W,
          weights: [50, 50],
          guillotineX: xTrim,
        },
      };
    }

    case 'SpreadBeginning':
    case 'SpreadEnd': {
      // Shared asymmetric spread solver: thick guillotine stack on one side, sprung thin side on the other
      const isEnd = params.preset === 'SpreadEnd';
      const xT = Math.max(T + tc, 0.1 * W);
      const hArch = Math.min(1.0, 2.0 / Math.max(0.04, T * T));
      const thinCompress = Math.min(1.5 * hIn, hIn * hIn);

      // Build canonical SpreadBeginning (Left flipped 30%, Right thick stack 70%), mirror if SpreadEnd
      const foldAxis = MultiCurve.single(
        v2(0, 0),
        v2(0, (1 / 6) * lFold),
        v2(0, (5 / 6) * lFold),
        v2(0, lFold),
      );

      const leftCoverRaw = MultiCurve.single(
        v2(0, 0),
        v2(-xT, hArch * 0.85),
        v2(-xT, 0),
        v2(-1.25 * W, 0),
      );
      const rightCoverRaw = MultiCurve.single(
        v2(0, 0),
        v2(+xT * 0.6, 0.15 * hArch),
        v2(+xT, 0),
        v2(+1.25 * W, 0),
      );

      let frontCover = trimToLength(leftCoverRaw, W);
      let backCover = trimToLength(rightCoverRaw, W);
      const xTrimRight = backCover.lastPoint().x;

      // Left thin flipped stack (30% thickness)
      const leftH = Math.max(0.03, 0.3 * (T - 2 * tc));
      let leftC0 = MultiCurve.single(
        v2(0, tc),
        v2(-xT, tc + hArch * 0.85 + thinCompress),
        v2(-xT, tc),
        v2(-1.25 * W, tc),
      );
      let leftC1 = MultiCurve.single(
        v2(0, tc + leftH),
        v2(-xT, tc + leftH + hArch + thinCompress),
        v2(-xT, tc + leftH),
        v2(-1.25 * W, tc + leftH),
      );

      // Right thicker stack (70% thickness)
      const rightH = Math.max(0.05, 0.7 * (T - 2 * tc));
      let rightC0 = trimToX(
        MultiCurve.single(
          v2(0, tc + rightH),
          v2(+xT, tc + rightH + hArch * 0.7),
          v2(+xT, tc + rightH),
          v2(+1.25 * W, tc + rightH),
        ),
        xTrimRight,
      );
      let rightC1 = trimToX(
        MultiCurve.single(
          v2(0, tc),
          v2(+xT * 0.6, tc + 0.15 * hArch),
          v2(+xT, tc),
          v2(+1.25 * W, tc),
        ),
        xTrimRight,
      );

      const leftSpine = MultiCurve.line(v2(0, tc), v2(0, tc + leftH));
      const rightSpine = MultiCurve.line(v2(0, tc + rightH), v2(0, tc));

      if (isEnd) {
        // Horizontal mirror: swap front/back and left/right blocks cleanly
        const mFront = backCover.scale(-1, 1);
        const mBack = frontCover.scale(-1, 1);
        frontCover = mFront;
        backCover = mBack;

        const mLeftC0 = rightC1.scale(-1, 1);
        const mLeftC1 = rightC0.scale(-1, 1);
        const mRightC0 = leftC1.scale(-1, 1);
        const mRightC1 = leftC0.scale(-1, 1);

        return {
          bookType: 'magazine',
          preset: params.preset,
          spine: foldAxis,
          frontCover,
          backCover,
          blocks: [
            {
              id: 'left',
              curve0: mLeftC0,
              curve1: mLeftC1,
              spinePart: MultiCurve.line(v2(0, tc), v2(0, tc + rightH)),
              weight: 70,
              face0: 'invisible',
              face1: 'page1',
              guillotineX: -xTrimRight,
            },
            {
              id: 'right',
              curve0: mRightC0,
              curve1: mRightC1,
              spinePart: MultiCurve.line(v2(0, tc + leftH), v2(0, tc)),
              weight: 30,
              face0: 'page2',
              face1: 'invisible',
            },
          ],
          staples: [
            {
              pos: v2(0, tc + Math.min(leftH, rightH) + 0.01),
              normal: v2(0, 1),
              crownLength: Math.min(1.4, H * 0.08),
              wireRadius: 0.022,
            },
          ],
          pageWidth: W,
          pageHeight: H,
          coverWidth: W,
          diagnostics: {
            spineLength: lFold,
            pageWidth: W,
            pageHeight: H,
            coverWidth: W,
            weights: [70, 30],
            archHeight: hArch,
            xTransition: xT,
            guillotineX: -xTrimRight,
          },
        };
      }

      return {
        bookType: 'magazine',
        preset: params.preset,
        spine: foldAxis,
        frontCover,
        backCover,
        blocks: [
          {
            id: 'left',
            curve0: leftC0,
            curve1: leftC1,
            spinePart: leftSpine,
            weight: 30,
            face0: 'invisible',
            face1: 'page1',
          },
          {
            id: 'right',
            curve0: rightC0,
            curve1: rightC1,
            spinePart: rightSpine,
            weight: 70,
            face0: 'page2',
            face1: 'invisible',
            guillotineX: xTrimRight,
          },
        ],
        staples: [
          {
            pos: v2(0, tc + Math.min(leftH, rightH) + 0.01),
            normal: v2(0, 1),
            crownLength: Math.min(1.4, H * 0.08),
            wireRadius: 0.022,
          },
        ],
        pageWidth: W,
        pageHeight: H,
        coverWidth: W,
        diagnostics: {
          spineLength: lFold,
          pageWidth: W,
          pageHeight: H,
          coverWidth: W,
          weights: [30, 70],
          archHeight: hArch,
          xTransition: xT,
          guillotineX: xTrimRight,
        },
      };
    }

    case 'SpreadMiddle':
    default: {
      // Magazine SpreadMiddle inverse-square springback
      const foldAxis = MultiCurve.single(
        v2(0, 0),
        v2(0, (1 / 6) * lFold),
        v2(0, (5 / 6) * lFold),
        v2(0, lFold),
      );
      const xT = Math.max(T + tc, 0.1 * W);
      const hArch = Math.min(1.0, 2.0 / Math.max(0.04, T * T));

      const rightCoverRaw = MultiCurve.single(
        v2(0, 0),
        v2(+xT, hArch),
        v2(+xT, 0),
        v2(+1.25 * W, 0),
      );
      const leftCoverRaw = MultiCurve.single(
        v2(0, 0),
        v2(-xT, hArch),
        v2(-xT, 0),
        v2(-1.25 * W, 0),
      );

      const frontCover = trimToLength(leftCoverRaw, W);
      const backCover = trimToLength(rightCoverRaw, W);

      // Left block: curve0 at y = tc (bottom), curve1 at y = lFold = tc + hIn (top exposed Page 1)
      const leftC0 = MultiCurve.single(
        v2(0, tc),
        v2(-xT, tc + hArch),
        v2(-xT, tc),
        v2(-1.25 * W, tc),
      );
      const leftC1 = MultiCurve.single(
        v2(0, tc + hIn),
        v2(-xT, tc + hIn + hArch * 1.15),
        v2(-xT, tc + hIn),
        v2(-1.25 * W, tc + hIn),
      );

      // Right block: mirrored; curve0 = top exposed Page 2, curve1 = bottom
      const rightC0 = leftC1.scale(-1, 1);
      const rightC1 = leftC0.scale(-1, 1);

      const leftSpine = MultiCurve.line(v2(0, tc), v2(0, tc + hIn));
      const rightSpine = MultiCurve.line(v2(0, tc + hIn), v2(0, tc));

      return {
        bookType: 'magazine',
        preset: params.preset,
        spine: foldAxis,
        frontCover,
        backCover,
        blocks: [
          {
            id: 'left',
            curve0: leftC0,
            curve1: leftC1,
            spinePart: leftSpine,
            weight: 50,
            face0: 'invisible',
            face1: 'page1',
          },
          {
            id: 'right',
            curve0: rightC0,
            curve1: rightC1,
            spinePart: rightSpine,
            weight: 50,
            face0: 'page2',
            face1: 'invisible',
          },
        ],
        staples: [
          {
            pos: v2(0, tc + hIn + 0.015),
            normal: v2(0, 1),
            crownLength: Math.min(1.4, H * 0.08),
            wireRadius: 0.022,
          },
        ],
        pageWidth: W,
        pageHeight: H,
        coverWidth: W,
        diagnostics: {
          spineLength: lFold,
          pageWidth: W,
          pageHeight: H,
          coverWidth: W,
          weights: [50, 50],
          archHeight: hArch,
          xTransition: xT,
        },
      };
    }

    case 'Manual': {
      // Magazine Interactive Partial Open & Multi-Block Split (MagazinePresetManual)
      const deg = Math.PI / 180;
      const splitCount = Math.max(1, Math.min(3, Math.round(Number(params.splitCount ?? 2))));
      const backDeg = clamp(params.backCoverAngle ?? 0, 0, 50);
      const frontDeg = clamp(params.frontCoverAngle ?? 120, backDeg + 4, 180);
      const splitRatio = clamp(params.openSplitRatio ?? 0.4, 0.08, 0.92);
      const curl = clamp(params.pageArchCurl ?? 0.42, 0, 1);

      const effBackRad = backDeg * deg;
      const effFrontRad = frontDeg * deg;
      const liftDegRaw = clamp(params.liftedPagesAngle ?? 108, backDeg, Math.max(backDeg, frontDeg - 2));

      const foldAxis = MultiCurve.line(v2(0, 0), v2(0, lFold));
      const uFront = v2(Math.cos(effFrontRad), Math.sin(effFrontRad));
      const uBack = v2(Math.cos(effBackRad), Math.sin(effBackRad));
      const nFrontIn = v2(uFront.y, -uFront.x);
      const nBackIn = v2(-uBack.y, uBack.x);
      const rawLen = W + 2;
      const archScale = curl * Math.min(1.6, 0.35 + hIn * 1.4) * Math.sin(Math.min(Math.PI, effFrontRad - effBackRad));

      const frontCover = trimToLength(makeManualPageCurve(v2(0, 0), effFrontRad, nFrontIn, archScale * 0.25, 0, rawLen), W);
      const backCover = trimToLength(MultiCurve.line(v2(0, 0), scale2(uBack, rawLen)), W);

      const aBackSafe = effBackRad + 0.025;
      const aFrontSafe = Math.max(aBackSafe + 0.02, effFrontRad - 0.025);
      const aLeft = clamp(liftDegRaw * deg, aBackSafe + 0.04, aFrontSafe);
      const uLeft = v2(Math.cos(aLeft), Math.sin(aLeft));
      const nLeftIn = v2(uLeft.y, -uLeft.x);

      const leftSpine = MultiCurve.line(v2(0, tc), v2(0, tc + hIn));
      const rightSpine = MultiCurve.line(v2(0, tc + hIn), v2(0, tc));

      const leftC0 = makeManualPageCurve(v2(0, tc), splitCount === 1 ? effBackRad + 0.04 : aLeft, nLeftIn, archScale * 0.35, 0, rawLen);
      const leftC1 = makeManualPageCurve(v2(0, tc + hIn), splitCount === 1 ? effBackRad + 0.02 : Math.max(aBackSafe + 0.03, aLeft - 0.08 * curl), nLeftIn, archScale * 0.8, 0, rawLen);
      const rightC0 = makeManualPageCurve(v2(0, tc + hIn), Math.min(aLeft - 0.03, aBackSafe + 0.08 * curl), nBackIn, archScale * 0.8, 0, rawLen);
      const rightC1 = makeManualPageCurve(v2(0, tc), effBackRad, nBackIn, 0, 0, rawLen);

      const blocks: PageBlockSpec[] =
        splitCount === 1
          ? [{ id: 'main', curve0: leftC0, curve1: rightC1, spinePart: leftSpine, weight: 100, face0: 'page', face1: 'invisible' }]
          : splitCount === 2
            ? [
                { id: 'left', curve0: leftC0, curve1: leftC1, spinePart: leftSpine, weight: splitRatio * 100, face0: 'invisible', face1: 'page1' },
                { id: 'right', curve0: rightC0, curve1: rightC1, spinePart: rightSpine, weight: (1 - splitRatio) * 100, face0: 'page2', face1: 'invisible' },
              ]
            : (() => {
                const floatDeg = clamp(params.floatingPageAngle ?? 60, backDeg + 6, Math.max(backDeg + 8, liftDegRaw - 6));
                const aMid = clamp(floatDeg * deg, aBackSafe + 0.06, Math.max(aBackSafe + 0.07, aLeft - 0.06));
                const uMid = v2(Math.cos(aMid), Math.sin(aMid));
                const nMidUp = v2(-uMid.y, uMid.x);
                const midC0 = makeManualPageCurve(v2(0, tc + hIn), aMid + 0.02, nMidUp, archScale * 0.7, -archScale * 0.35, rawLen);
                const midC1 = makeManualPageCurve(v2(0, tc + hIn), aMid - 0.015, nMidUp, archScale * 0.6, -archScale * 0.28, rawLen);
                const midSpine = MultiCurve.line(v2(0, tc + hIn * 0.92), v2(0, tc + hIn));
                return [
                  { id: 'left', curve0: leftC0, curve1: leftC1, spinePart: leftSpine, weight: Math.max(6, splitRatio * 100 - 4), face0: 'invisible' as PageFaceRole, face1: 'page1' as PageFaceRole },
                  { id: 'mid-turn', curve0: midC0, curve1: midC1, spinePart: midSpine, weight: 8, face0: 'page1' as PageFaceRole, face1: 'page2' as PageFaceRole },
                  { id: 'right', curve0: rightC0, curve1: rightC1, spinePart: rightSpine, weight: Math.max(6, (1 - splitRatio) * 100 - 4), face0: 'page2' as PageFaceRole, face1: 'invisible' as PageFaceRole },
                ];
              })();

      return {
        bookType: 'magazine',
        preset: params.preset,
        spine: foldAxis,
        frontCover,
        backCover,
        blocks,
        staples: [
          {
            pos: v2(0, tc + hIn + 0.015),
            normal: v2(0, 1),
            crownLength: Math.min(1.4, H * 0.08),
            wireRadius: 0.022,
          },
        ],
        pageWidth: W,
        pageHeight: H,
        coverWidth: W,
        diagnostics: {
          spineLength: lFold,
          pageWidth: W,
          pageHeight: H,
          coverWidth: W,
          weights: blocks.map((b) => b.weight),
          archHeight: archScale,
        },
      };
    }
  }
}

function attachMagazineEditableGraph(sk: BookSkeleton2D): BookSkeleton2D {
  if (sk.editableGraph) return sk;
  const foldSpan =
    sk.blocks.length === 2 && sk.preset !== 'Manual' && sk.spine.length() <= 0.04
      ? sk.blocks[0].spinePart
      : sk.spine;
  sk.editableGraph = {
    version: 1,
    bookType: 'magazine',
    spine: serializeMultiCurve(sk.spine),
    headband: serializeMultiCurve(foldSpan),
    frontCover: serializeMultiCurve(sk.frontCover),
    backCover: serializeMultiCurve(sk.backCover),
    blocks: sk.blocks.map((b) => ({
      id: b.id,
      weight: b.weight,
      face0: b.face0,
      face1: b.face1,
      curve0: serializeMultiCurve(snapAndTrimForEditor(b.curve0, b.spinePart.get(0), sk.pageWidth)),
      curve1: serializeMultiCurve(snapAndTrimForEditor(b.curve1, b.spinePart.get(1), sk.pageWidth)),
    })),
  };
  return sk;
}

/** Extend a straight HardCover board slightly past p4 so applyJointGroove can compensate groove arc-length cleanly */
function extendBoardForGroove(mc: MultiCurve, extraLen: number): MultiCurve {
  const p1 = mc.firstPoint();
  const p4 = mc.lastPoint();
  const dir = norm2(sub2(p4, p1));
  return MultiCurve.line(p1, add2(p4, scale2(dir, extraLen)));
}

/** Reconstruct any book type directly from a user-edited 2D Blueprint ManualBookGraph */
function buildFromManualGraph(graph: ManualBookGraph, params: BookParams): BookSkeleton2D {
  const spine = deserializeMultiCurve(graph.spine);
  const rawFront = deserializeMultiCurve(graph.frontCover);
  const rawBack = deserializeMultiCurve(graph.backCover);
  const rawBlocks = graph.blocks.map((b) => ({
    id: b.id,
    weight: Math.max(2, b.weight),
    face0: b.face0,
    face1: b.face1,
    curve0: deserializeMultiCurve(b.curve0),
    curve1: deserializeMultiCurve(b.curve1),
  }));

  if (params.bookType === 'hardcover') {
    const rawHb = graph.headband && graph.headband.length > 0 ? deserializeMultiCurve(graph.headband) : spine.clone();
    return finalizeHardCover(
      params,
      spine,
      rawHb,
      extendBoardForGroove(rawFront, 2.5),
      extendBoardForGroove(rawBack, 2.5),
      rawBlocks,
      graph,
    );
  }

  if (params.bookType === 'magazine') {
    const W = params.width;
    const H = params.height;
    const T = params.thickness;
    const tc = safeCoverThickness(params);
    const hIn = Math.max(0.02, T * 0.5 - tc);
    const frontCover = trimToLength(rawFront, W);
    const backCover = trimToLength(rawBack, W);
    const savedFold = graph.headband && graph.headband.length > 0 ? deserializeMultiCurve(graph.headband) : null;
    const foldInner =
      savedFold && savedFold.length() > 0.01
        ? savedFold
        : spine.length() > 0.04
          ? spine
          : MultiCurve.line(v2(0, tc), v2(0, tc + hIn));
    const parts = partitionSpine(foldInner, rawBlocks.map((b) => b.weight));
    const blocks: PageBlockSpec[] = rawBlocks.map((b, idx) => ({
      id: b.id,
      curve0: b.curve0,
      curve1: b.curve1,
      spinePart: parts[idx],
      weight: b.weight,
      face0: b.face0,
      face1: b.face1,
    }));
    const stapleAnchor = foldInner.get(0.5);
    return {
      bookType: 'magazine',
      preset: 'Manual',
      spine,
      frontCover,
      backCover,
      blocks,
      staples: [
        {
          pos: v2(stapleAnchor.x, stapleAnchor.y + 0.015),
          normal: v2(0, 1),
          crownLength: Math.min(1.4, H * 0.08),
          wireRadius: 0.022,
        },
      ],
      pageWidth: W,
      pageHeight: H,
      coverWidth: W,
      diagnostics: {
        spineLength: spine.length(),
        pageWidth: W,
        pageHeight: H,
        coverWidth: W,
        weights: blocks.map((b) => b.weight),
      },
      editableGraph: graph,
    };
  }

  return finalizePaperback(params, spine, rawFront, rawBack, rawBlocks, undefined, graph);
}

export function buildBookSkeleton(params: BookParams): BookSkeleton2D {
  if (params.preset === 'Manual' && params.manualGraphJson) {
    const parsed = parseManualBookGraph(params.manualGraphJson, params.bookType);
    if (parsed) {
      return buildFromManualGraph(parsed, params);
    }
  }

  switch (params.bookType) {
    case 'hardcover':
      return buildHardCoverPreset(params);
    case 'paperback':
    case 'stepback':
    case 'paperback-round':
      return buildPaperbackPreset(params);
    case 'magazine':
      return attachMagazineEditableGraph(buildMagazinePreset(params));
  }
}
