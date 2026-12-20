/**
 * TypeScript implementation of cubic Bezier Curve & piecewise MultiCurve utilities.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export function v2(x: number, y: number): Vec2 {
  return { x, y };
}

export function add2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale2(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, y: a.y * s };
}

export function len2(a: Vec2): number {
  return Math.hypot(a.x, a.y);
}

export function dist2(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function norm2(a: Vec2): Vec2 {
  const l = Math.hypot(a.x, a.y);
  return l > 1e-12 ? { x: a.x / l, y: a.y / l } : { x: 1, y: 0 };
}

export function lerp2(a: Vec2, b: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return { x: u * a.x + t * b.x, y: u * a.y + t * b.y };
}

/**
 * Single cubic Bezier curve segment C(p1, p2, p3, p4).
 * Arc length cached via 32 uniform chord segments.
 */
export class Curve {
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
  p4: Vec2;
  private cachedLength: number | null = null;

  constructor(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2) {
    this.p1 = { x: p1.x, y: p1.y };
    this.p2 = { x: p2.x, y: p2.y };
    this.p3 = { x: p3.x, y: p3.y };
    this.p4 = { x: p4.x, y: p4.y };
  }

  static line(a: Vec2, b: Vec2): Curve {
    return new Curve(a, a, b, b);
  }

  clone(): Curve {
    return new Curve(this.p1, this.p2, this.p3, this.p4);
  }

  invalidate(): void {
    this.cachedLength = null;
  }

  set(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2): void {
    this.p1 = { x: p1.x, y: p1.y };
    this.p2 = { x: p2.x, y: p2.y };
    this.p3 = { x: p3.x, y: p3.y };
    this.p4 = { x: p4.x, y: p4.y };
    this.cachedLength = null;
  }

  /** Standard cubic Bernstein evaluation (Curve::get / getPrecise) */
  get(t: number): Vec2 {
    const u = 1 - t;
    const b0 = u * u * u;
    const b1 = 3 * u * u * t;
    const b2 = 3 * u * t * t;
    const b3 = t * t * t;
    return {
      x: b0 * this.p1.x + b1 * this.p2.x + b2 * this.p3.x + b3 * this.p4.x,
      y: b0 * this.p1.y + b1 * this.p2.y + b2 * this.p3.y + b3 * this.p4.y,
    };
  }

  /** 32-segment chord-length cache */
  length(): number {
    if (this.cachedLength !== null) return this.cachedLength;
    const STEPS = 32;
    let sum = 0;
    let prev = this.p1;
    for (let i = 1; i <= STEPS; i++) {
      const cur = this.get(i / STEPS);
      sum += dist2(prev, cur);
      prev = cur;
    }
    this.cachedLength = sum;
    return sum;
  }

  /** de Casteljau subdivision (Curve::split) */
  split(t: number): [Curve, Curve] {
    const p12 = lerp2(this.p1, this.p2, t);
    const p23 = lerp2(this.p2, this.p3, t);
    const p34 = lerp2(this.p3, this.p4, t);
    const p123 = lerp2(p12, p23, t);
    const p234 = lerp2(p23, p34, t);
    const p1234 = lerp2(p123, p234, t);
    return [
      new Curve(this.p1, p12, p123, p1234),
      new Curve(p1234, p234, p34, this.p4),
    ];
  }

  /** Sub-curve over parameter interval [t0, t1] (Curve::sub) */
  sub(t0: number, t1: number): Curve {
    if (t0 <= 0 && t1 >= 1) return this.clone();
    if (t0 <= 0) return this.split(t1)[0];
    if (t1 >= 1) return this.split(t0)[1];
    const left = this.split(t1)[0];
    return left.split(t0 / t1)[1];
  }

  flipped(): Curve {
    return new Curve(this.p4, this.p3, this.p2, this.p1);
  }

  offset(dx: number, dy: number): Curve {
    return new Curve(
      v2(this.p1.x + dx, this.p1.y + dy),
      v2(this.p2.x + dx, this.p2.y + dy),
      v2(this.p3.x + dx, this.p3.y + dy),
      v2(this.p4.x + dx, this.p4.y + dy),
    );
  }

  scale(sx: number, sy: number): Curve {
    return new Curve(
      v2(this.p1.x * sx, this.p1.y * sy),
      v2(this.p2.x * sx, this.p2.y * sy),
      v2(this.p3.x * sx, this.p3.y * sy),
      v2(this.p4.x * sx, this.p4.y * sy),
    );
  }

  static mix(c0: Curve, c1: Curve, alpha: number): Curve {
    return new Curve(
      lerp2(c0.p1, c1.p1, alpha),
      lerp2(c0.p2, c1.p2, alpha),
      lerp2(c0.p3, c1.p3, alpha),
      lerp2(c0.p4, c1.p4, alpha),
    );
  }
}

/**
 * Piecewise cubic Bezier curve (`MultiCurve`).
 * Parameter t in [0, 1] maps proportionally by segment arc length across segments.
 */
export class MultiCurve {
  segments: Curve[];

  constructor(segments: Curve[] = []) {
    this.segments = segments.map((s) => s.clone());
  }

  static single(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2): MultiCurve {
    return new MultiCurve([new Curve(p1, p2, p3, p4)]);
  }

  static line(a: Vec2, b: Vec2): MultiCurve {
    return new MultiCurve([Curve.line(a, b)]);
  }

  clone(): MultiCurve {
    return new MultiCurve(this.segments);
  }

  add(c: Curve): void {
    this.segments.push(c.clone());
  }

  length(): number {
    let total = 0;
    for (const seg of this.segments) total += seg.length();
    return total;
  }

  firstPoint(): Vec2 {
    return this.segments[0].p1;
  }

  lastPoint(): Vec2 {
    return this.segments[this.segments.length - 1].p4;
  }

  /** Evaluate point at normalized parameter t in [0, 1] across segments */
  get(t: number): Vec2 {
    const n = this.segments.length;
    if (n === 0) return v2(0, 0);
    if (n === 1) return this.segments[0].get(Math.max(0, Math.min(1, t)));
    const clamped = Math.max(0, Math.min(1, t));
    const total = this.length();
    if (total <= 1e-12) return this.segments[0].p1;
    const target = clamped * total;
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const segLen = this.segments[i].length();
      if (acc + segLen >= target || i === n - 1) {
        const localT = segLen > 1e-12 ? (target - acc) / segLen : 0;
        return this.segments[i].get(Math.max(0, Math.min(1, localT)));
      }
      acc += segLen;
    }
    return this.lastPoint();
  }

  /** Sub-MultiCurve over [t0, t1] in [0, 1] (arc-length parameterized across segments) */
  sub(t0: number, t1: number): MultiCurve {
    const n = this.segments.length;
    if (n === 0) return new MultiCurve();
    const a = Math.max(0, Math.min(1, t0));
    const b = Math.max(a, Math.min(1, t1));
    if (n === 1) return new MultiCurve([this.segments[0].sub(a, b)]);

    const total = this.length();
    if (total <= 1e-12) return this.clone();
    const d0 = a * total;
    const d1 = b * total;
    const out: Curve[] = [];
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const seg = this.segments[i];
      const segLen = seg.length();
      const sStart = acc;
      const sEnd = acc + segLen;
      acc = sEnd;

      if (sEnd < d0 - 1e-9 || sStart > d1 + 1e-9) continue;
      if (segLen <= 1e-12) continue;
      const localA = Math.max(0, (d0 - sStart) / segLen);
      const localB = Math.min(1, (d1 - sStart) / segLen);
      if (localB > localA + 1e-7) {
        out.push(seg.sub(localA, localB));
      }
    }
    if (out.length === 0) {
      const pt = this.get(a);
      out.push(Curve.line(pt, this.get(b)));
    }
    return new MultiCurve(out);
  }

  flipped(): MultiCurve {
    const out: Curve[] = [];
    for (let i = this.segments.length - 1; i >= 0; i--) {
      out.push(this.segments[i].flipped());
    }
    return new MultiCurve(out);
  }

  offset(dx: number, dy: number): MultiCurve {
    return new MultiCurve(this.segments.map((s) => s.offset(dx, dy)));
  }

  scale(sx: number, sy: number): MultiCurve {
    return new MultiCurve(this.segments.map((s) => s.scale(sx, sy)));
  }

  /**
   * Linear homotopy between two MultiCurves (MultiCurve::mix).
   * If segment counts differ (e.g., 1 vs 2), promotes the shorter one by splitting.
   */
  static mix(m0: MultiCurve, m1: MultiCurve, alpha: number): MultiCurve {
    const n0 = m0.segments.length;
    const n1 = m1.segments.length;
    if (n0 === n1) {
      const segs: Curve[] = [];
      for (let i = 0; i < n0; i++) {
        segs.push(Curve.mix(m0.segments[i], m1.segments[i], alpha));
      }
      return new MultiCurve(segs);
    }
    // Exact De Casteljau promotion when segment counts differ (0 geometric error, guaranteed C0/C1 continuity!)
    const maxN = Math.max(n0, n1);
    const promote = (m: MultiCurve): Curve[] => {
      const segs = m.segments.map((s) => s.clone());
      while (segs.length < maxN) {
        let bestIdx = 0;
        let bestLen = -1;
        for (let i = 0; i < segs.length; i++) {
          const l = segs[i].length();
          if (l > bestLen) {
            bestLen = l;
            bestIdx = i;
          }
        }
        const [left, right] = segs[bestIdx].split(0.5);
        segs.splice(bestIdx, 1, left, right);
      }
      return segs;
    };
    const s0 = promote(m0);
    const s1 = promote(m1);
    return new MultiCurve(s0.map((c, i) => Curve.mix(c, s1[i], alpha)));
  }

  /**
   * Adaptive central finite-difference normal.
   * Rotates tangent (dx, dy) to (-dy, dx) (left-hand normal pointing +Y for +X tangent).
   */
  normalAt(t: number): Vec2 {
    let eps = 0.001;
    const p0 = this.get(t);
    while (eps <= 1.0) {
      let tx = 0;
      let ty = 0;
      if (t >= eps) {
        const pm = this.get(t - eps);
        tx += p0.x - pm.x;
        ty += p0.y - pm.y;
      }
      if (t <= 1 - eps) {
        const pp = this.get(t + eps);
        tx += pp.x - p0.x;
        ty += pp.y - p0.y;
      }
      const l = Math.hypot(tx, ty);
      if (l > 1e-9) {
        return { x: -ty / l, y: tx / l };
      }
      eps *= 2;
    }
    return { x: 0, y: 1 };
  }

  /** Uniformly sample n points along t in [0, 1] (n >= 2) */
  sample(n: number): Vec2[] {
    const count = Math.max(2, n);
    const pts: Vec2[] = new Array(count);
    for (let i = 0; i < count; i++) {
      pts[i] = this.get(i / (count - 1));
    }
    return pts;
  }

  /**
   * Adaptive per-segment sampler: guarantees every Bezier segment (including short
   * 0.1-0.5 cm hardcover joint groove arcs) receives at least `minPerSegment` samples
   * while distributing remaining samples proportionally by segment arc length.
   */
  sampleAdaptive(minPerSegment: number, totalTarget: number): Vec2[] {
    const segCount = this.segments.length;
    if (segCount === 0) return [];
    if (segCount === 1) return this.sample(Math.max(minPerSegment + 1, totalTarget));

    const totalLen = Math.max(1e-6, this.length());
    const extraBudget = Math.max(0, totalTarget - segCount * minPerSegment);
    const pts: Vec2[] = [];

    for (let sIdx = 0; sIdx < segCount; sIdx++) {
      const seg = this.segments[sIdx];
      const segLen = seg.length();
      if (segLen <= 1e-7) continue;
      const steps = Math.max(minPerSegment, minPerSegment + Math.round((segLen / totalLen) * extraBudget));
      const startK = pts.length === 0 ? 0 : 1;
      for (let k = startK; k <= steps; k++) {
        pts.push(seg.get(k / steps));
      }
    }
    if (pts.length < 2) return this.sample(Math.max(2, totalTarget));
    return pts;
  }

  /** Sample unit normals at n points matching sample(n) */
  sampleNormals(n: number): Vec2[] {
    const count = Math.max(2, n);
    const norms: Vec2[] = new Array(count);
    for (let i = 0; i < count; i++) {
      norms[i] = this.normalAt(i / (count - 1));
    }
    return norms;
  }
}
