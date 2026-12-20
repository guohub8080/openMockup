/**
 * Precision Industrial-Design Parametric Electronic Devices (100% original, unbranded):
 *   1. `device-phone`   — Flagship Smartphone (CNC titanium/aluminum frame, rounded OLED screen,
 *                         selectable cutout pill/punch/notch/none, tactile side buttons, USB-C + speaker
 *                         perforations, frosted glass back & triple sapphire camera island).
 *   2. `device-tablet`  — Pro Aluminum Tablet (ultra-slim unibody, portrait/landscape orientation,
 *                         rounded display, rear dual-lens island, smart-connector pins & optional stand).
 *   3. `device-laptop`  — Slim Aluminum Laptop (CNC unibody deck, 75+ individual chiclet keycaps in 1 draw call,
 *                         recessed glass trackpad, thumb scoop, side ports, dark hinge barrel, and live
 *                         hinged lid opening 0°–145° with rounded 16:10 display).
 *   4. `device-monitor` — Studio Desktop Display (16:9 / 16:10 / 21:9 / 3:2 aspect ratios, ultra-slim CNC
 *                         shell, rear ventilation slot, tiltable L-shaped solid aluminum stand with cable slot).
 */
import * as THREE from 'three';
import { getAntiGlareNormalTex, StudioMaterialLibrary } from './materials';
import { finalizeModel, ModelBuildOutput, ModelSpec, ParamMap } from './types';

type ScreenFinishMode = 'glossy' | 'anti-glare' | 'matte-paper';
type PhoneStyleId =
  | 'pro-plateau'
  | 'pro-tri'
  | 'star-ring'
  | 'pura-triangle'
  | 'mate-octa'
  | 'quad-square'
  | 'circle-camera'
  | 'ultra-vertical'
  | 'visor-bar'
  | 'dual-vertical';

interface ChassisPalette {
  frameHex: number;
  backHex: number;
  metalness: number;
  roughness: number;
  backRoughness: number;
  backMetalness: number;
  keycapHex: number;
  accentHex: number;
}

const CHASSIS_PALETTES: Record<string, ChassisPalette> = {
  titanium: {
    frameHex: 0xc8c2b8,
    backHex: 0xb9b3a9,
    metalness: 0.9,
    roughness: 0.24,
    backRoughness: 0.42,
    backMetalness: 0.22,
    keycapHex: 0x1a1d24,
    accentHex: 0x8f8a80,
  },
  'space-black': {
    frameHex: 0x2a2e36,
    backHex: 0x1e2128,
    metalness: 0.88,
    roughness: 0.26,
    backRoughness: 0.44,
    backMetalness: 0.2,
    keycapHex: 0x14171d,
    accentHex: 0x191c22,
  },
  silver: {
    frameHex: 0xdde2e9,
    backHex: 0xe6eaf0,
    metalness: 0.93,
    roughness: 0.21,
    backRoughness: 0.36,
    backMetalness: 0.32,
    keycapHex: 0x1c2028,
    accentHex: 0xb8c0cc,
  },
  midnight: {
    frameHex: 0x222f44,
    backHex: 0x1a2436,
    metalness: 0.87,
    roughness: 0.25,
    backRoughness: 0.42,
    backMetalness: 0.22,
    keycapHex: 0x141a24,
    accentHex: 0x182130,
  },
  'sand-gold': {
    frameHex: 0xe1d1b7,
    backHex: 0xd6c6ac,
    metalness: 0.91,
    roughness: 0.22,
    backRoughness: 0.38,
    backMetalness: 0.26,
    keycapHex: 0x22201d,
    accentHex: 0xbda98d,
  },
  emerald: {
    frameHex: 0x2c3f36,
    backHex: 0x22322a,
    metalness: 0.86,
    roughness: 0.25,
    backRoughness: 0.42,
    backMetalness: 0.2,
    keycapHex: 0x151c18,
    accentHex: 0x4b6a5b,
  },
  'desert-bronze': {
    frameHex: 0xc9a88c,
    backHex: 0xd8bfa8,
    metalness: 0.89,
    roughness: 0.24,
    backRoughness: 0.4,
    backMetalness: 0.22,
    keycapHex: 0x241e1a,
    accentHex: 0xa68366,
  },
  'cosmic-orange': {
    frameHex: 0xd96b2b,
    backHex: 0xe37c3e,
    metalness: 0.85,
    roughness: 0.24,
    backRoughness: 0.4,
    backMetalness: 0.22,
    keycapHex: 0x231914,
    accentHex: 0xf09c65,
  },
};

const CHASSIS_COLOR_OPTIONS = [
  { value: 'titanium', label: 'Natural Titanium (原色钛金属)' },
  { value: 'space-black', label: 'Space Black (深空黑)' },
  { value: 'silver', label: 'Starlight Silver (星光银白)' },
  { value: 'midnight', label: 'Midnight Blue (午夜深蓝)' },
  { value: 'sand-gold', label: 'Champagne Gold (香槟浅金)' },
  { value: 'emerald', label: 'Alpine Emerald (苍岭深绿)' },
  { value: 'desert-bronze', label: 'Desert Titanium (沙漠钛金)' },
  { value: 'cosmic-orange', label: 'Cosmic Orange (星宇橙钛)' },
];

const SCREEN_FINISH_OPTIONS = [
  { value: 'glossy', label: 'Glossy Glass (高清镜面玻璃)' },
  { value: 'anti-glare', label: 'Anti-Glare Nano-Texture (防反光纳米蚀刻)' },
  { value: 'matte-paper', label: 'Matte Frosted / Paper-Feel (重度磨砂类纸膜)' },
];

const PHONE_STYLE_OPTIONS = [
  { value: 'pro-plateau', label: 'Pro Full-Width Plateau (新款全宽横向相机台)' },
  { value: 'pro-tri', label: 'Pro Tri-Lens Square (经典方岛三摄)' },
  { value: 'star-ring', label: 'Star-Ring Halo Quad (居中镂空星环 · 三孔屏)' },
  { value: 'pura-triangle', label: 'Wind-Vane Triangle (同心风向标三角三摄)' },
  { value: 'mate-octa', label: 'Octagonal Star-Cut Quad (八角星钻 · 三孔屏)' },
  { value: 'quad-square', label: 'Quad Square Matrix (方形矩阵全圆四摄)' },
  { value: 'circle-camera', label: 'Cosmos Ring Quad (居中寰宇大圆环四摄)' },
  { value: 'ultra-vertical', label: 'Ultra Boxy Vertical (方正商务竖排独立五孔)' },
  { value: 'visor-bar', label: 'Horizon Camera Visor (贯穿横条云台相机)' },
  { value: 'dual-vertical', label: 'Minimal Vertical Dual (极简胶囊竖排双摄)' },
];

/** Push unique CCW points into a deduplicated THREE.Shape (guarantees ZERO duplicate-vertex bevel glitches!) */
function buildDeduplicatedShape(pts: THREE.Vector2[]): THREE.Shape {
  const clean: THREE.Vector2[] = [];
  for (const p of pts) {
    const prev = clean[clean.length - 1];
    if (!prev || prev.distanceToSquared(p) > 1e-8) {
      clean.push(p);
    }
  }
  while (clean.length > 2 && clean[0].distanceToSquared(clean[clean.length - 1]) <= 1e-8) {
    clean.pop();
  }
  return new THREE.Shape(clean);
}

/** Exact circular-arc rounded rectangle 2D shape centered at (0, 0) with strictly deduplicated CCW vertices */
function makeRoundedRectShape(w: number, h: number, radius: number, arcSegs = 20): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const r = Math.max(0.01, Math.min(radius, hw * 0.95, hh * 0.95));
  const corners: Array<[number, number, number, number]> = [
    [hw - r, -hh + r, -Math.PI * 0.5, 0],
    [hw - r, hh - r, 0, Math.PI * 0.5],
    [-hw + r, hh - r, Math.PI * 0.5, Math.PI],
    [-hw + r, -hh + r, Math.PI, Math.PI * 1.5],
  ];
  const pts: THREE.Vector2[] = [];
  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= arcSegs; i++) {
      const a = a0 + ((a1 - a0) * i) / arcSegs;
      pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  }
  return buildDeduplicatedShape(pts);
}

/** Tangent-continuous rounded convex polygon shape (strictly CCW points, deduplicated vertices for zero bevel kinks) */
function makeRoundedPolygonShape(pts: Array<[number, number]>, cornerR: number, arcSegs = 12): THREE.Shape {
  const n = pts.length;
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const vx1 = prev[0] - curr[0];
    const vy1 = prev[1] - curr[1];
    const len1 = Math.hypot(vx1, vy1);
    const ux1 = vx1 / len1;
    const uy1 = vy1 / len1;
    const vx2 = next[0] - curr[0];
    const vy2 = next[1] - curr[1];
    const len2 = Math.hypot(vx2, vy2);
    const ux2 = vx2 / len2;
    const uy2 = vy2 / len2;

    const dot = THREE.MathUtils.clamp(ux1 * ux2 + uy1 * uy2, -0.999, 0.999);
    const halfA = 0.5 * Math.acos(dot);
    const tanH = Math.tan(halfA);
    const sinH = Math.sin(halfA);
    const d = Math.min(cornerR / Math.max(0.05, tanH), 0.44 * Math.min(len1, len2));
    const rEff = d * tanH;
    const t1x = curr[0] + ux1 * d;
    const t1y = curr[1] + uy1 * d;
    const t2x = curr[0] + ux2 * d;
    const t2y = curr[1] + uy2 * d;
    const bx = ux1 + ux2;
    const by = uy1 + uy2;
    const bLen = Math.hypot(bx, by) || 1;
    const distC = rEff / Math.max(0.05, sinH);
    const cx = curr[0] + (bx / bLen) * distC;
    const cy = curr[1] + (by / bLen) * distC;
    const a1 = Math.atan2(t1y - cy, t1x - cx);
    let a2 = Math.atan2(t2y - cy, t2x - cx);
    while (a2 <= a1) a2 += Math.PI * 2;
    for (let k = 0; k <= arcSegs; k++) {
      const a = a1 + ((a2 - a1) * k) / arcSegs;
      out.push(new THREE.Vector2(cx + Math.cos(a) * rEff, cy + Math.sin(a) * rEff));
    }
  }
  return buildDeduplicatedShape(out);
}

/**
 * Exact Minkowski-offset rounded triangle (convex hull of 3 uniform-radius circles centered on the 3 camera lenses).
 * Guarantees every circular lens sits 100% concentrically inside its rounded triangular corner with zero overhang!
 */
function makeConcentricTriangleShape(
  centers: [readonly [number, number], readonly [number, number], readonly [number, number]],
  radius: number,
  arcSegs = 18,
): THREE.Shape {
  const edgeNormalAngle = (i: number): number => {
    const a = centers[i];
    const b = centers[(i + 1) % 3];
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    // Outward normal of CCW edge (ux, uy) is (+uy, -ux)
    return Math.atan2(-ux, uy);
  };
  const outAngles = [edgeNormalAngle(0), edgeNormalAngle(1), edgeNormalAngle(2)];
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 3; i++) {
    const c = centers[i];
    const aStart = outAngles[(i + 2) % 3];
    let aEnd = outAngles[i];
    while (aEnd <= aStart) aEnd += Math.PI * 2;
    for (let k = 0; k <= arcSegs; k++) {
      const a = aStart + ((aEnd - aStart) * k) / arcSegs;
      pts.push(new THREE.Vector2(c[0] + Math.cos(a) * radius, c[1] + Math.sin(a) * radius));
    }
  }
  return buildDeduplicatedShape(pts);
}

/**
 * Blender-style Triangulation-Invariant Corner-Angle-Weighted Auto-Smooth Normal Solver:
 * - Keeps flat front/back extrusion caps strictly planar (|fn.z| > 0.9985) so flat metal backs never show wavy reflections.
 * - Smoothly averages normals across curved corner arcs & chamfer bevels within `creaseAngleDeg`, weighted by corner interior
 *   angle so diagonal quad splits never cause shading streaks — liquid-smooth CNC rounded corners!
 */
function applyWeightedAutoSmoothNormals(geo: THREE.BufferGeometry, creaseAngleDeg = 46): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const count = pos.count;
  const triCount = Math.floor(count / 3);
  if (triCount === 0) return g;

  const cosThresh = Math.cos(THREE.MathUtils.degToRad(creaseAngleDeg));
  const uNx = new Float32Array(triCount);
  const uNy = new Float32Array(triCount);
  const uNz = new Float32Array(triCount);
  const cornerWeights = new Float32Array(count);

  const buckets = new Map<string, number[]>();
  const quant = 2000;

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    const x0 = pos.getX(i0), y0 = pos.getY(i0), z0 = pos.getZ(i0);
    const x1 = pos.getX(i1), y1 = pos.getY(i1), z1 = pos.getZ(i1);
    const x2 = pos.getX(i2), y2 = pos.getY(i2), z2 = pos.getZ(i2);
    const e01x = x1 - x0, e01y = y1 - y0, e01z = z1 - z0;
    const e02x = x2 - x0, e02y = y2 - y0, e02z = z2 - z0;
    const e12x = x2 - x1, e12y = y2 - y1, e12z = z2 - z1;

    const nx = e01y * e02z - e01z * e02y;
    const ny = e01z * e02x - e01x * e02z;
    const nz = e01x * e02y - e01y * e02x;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      uNx[t] = nx / len;
      uNy[t] = ny / len;
      uNz[t] = nz / len;
    } else {
      uNz[t] = 1;
    }

    const l01 = Math.hypot(e01x, e01y, e01z) || 1;
    const l02 = Math.hypot(e02x, e02y, e02z) || 1;
    const l12 = Math.hypot(e12x, e12y, e12z) || 1;
    // Interior angles at vertices 0, 1, 2 (sum to π, triangulation-invariant!)
    cornerWeights[i0] = Math.acos(THREE.MathUtils.clamp((e01x * e02x + e01y * e02y + e01z * e02z) / (l01 * l02), -1, 1));
    cornerWeights[i1] = Math.acos(THREE.MathUtils.clamp((-e01x * e12x - e01y * e12y - e01z * e12z) / (l01 * l12), -1, 1));
    cornerWeights[i2] = Math.max(0.001, Math.PI - cornerWeights[i0] - cornerWeights[i1]);

    for (let k = 0; k < 3; k++) {
      const vi = i0 + k;
      const key = `${Math.round(pos.getX(vi) * quant)},${Math.round(pos.getY(vi) * quant)},${Math.round(pos.getZ(vi) * quant)}`;
      let arr = buckets.get(key);
      if (!arr) {
        arr = [];
        buckets.set(key, arr);
      }
      arr.push(vi);
    }
  }

  const outNormals = new Float32Array(count * 3);
  for (const verts of buckets.values()) {
    const m = verts.length;
    for (let a = 0; a < m; a++) {
      const vi = verts[a];
      const ta = Math.floor(vi / 3);
      const ax = uNx[ta], ay = uNy[ta], az = uNz[ta];
      if (Math.abs(az) > 0.9985) {
        outNormals[vi * 3] = 0;
        outNormals[vi * 3 + 1] = 0;
        outNormals[vi * 3 + 2] = az >= 0 ? 1 : -1;
        continue;
      }
      let sx = 0, sy = 0, sz = 0;
      for (let b = 0; b < m; b++) {
        const vj = verts[b];
        const tb = Math.floor(vj / 3);
        const dot = ax * uNx[tb] + ay * uNy[tb] + az * uNz[tb];
        if (dot >= cosThresh) {
          const w = cornerWeights[vj];
          sx += uNx[tb] * w;
          sy += uNy[tb] * w;
          sz += uNz[tb] * w;
        }
      }
      const sLen = Math.hypot(sx, sy, sz) || 1;
      outNormals[vi * 3] = sx / sLen;
      outNormals[vi * 3 + 1] = sy / sLen;
      outNormals[vi * 3 + 2] = sz / sLen;
    }
  }

  g.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
  return g;
}

/** Precision CNC rounded chassis extrusion centered on (0,0,0), total thickness = depth + 2*bevelThick, with Auto-Smooth normals */
function makeRoundedExtrude(
  w: number,
  h: number,
  totalDepth: number,
  cornerR: number,
  bevelSize = 0.08,
  bevelThick = 0.08,
  curveSegments = 20,
): THREE.BufferGeometry {
  const coreDepth = Math.max(0.02, totalDepth - bevelThick * 2);
  const shape = makeRoundedRectShape(
    Math.max(0.1, w - bevelSize * 2),
    Math.max(0.1, h - bevelSize * 2),
    Math.max(0.02, cornerR - bevelSize),
    Math.max(12, Math.min(24, curveSegments)),
  );
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: bevelSize > 0.001 && bevelThick > 0.001,
    bevelSize,
    bevelThickness: bevelThick,
    bevelSegments: 6,
    curveSegments: 1,
  });
  geo.center();
  return applyWeightedAutoSmoothNormals(geo, 48);
}

/** Distortion-free rounded-corner screen plane facing +Z with exact [0, 1] × [0, 1] planar UVs */
function makeRoundedScreenGeo(w: number, h: number, cornerR: number, curveSegments = 24): THREE.BufferGeometry {
  const shape = makeRoundedRectShape(w, h, cornerR);
  const geo = new THREE.ShapeGeometry(shape, curveSegments);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv[i * 2] = THREE.MathUtils.clamp(x / w + 0.5, 0, 1);
    uv[i * 2 + 1] = THREE.MathUtils.clamp(y / h + 0.5, 0, 1);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Evaluate exact Equal-Depth Quad-Curved (等深四微曲) Z-drop and analytical unit normal from rounded-rect SDF */
function evalQuadCurveZAndNormal(
  x: number,
  y: number,
  refW: number,
  refH: number,
  refR: number,
  band: number,
  curveDepth: number,
): { z: number; nx: number; ny: number; nz: number } {
  const bx = Math.max(0.01, refW * 0.5 - refR);
  const by = Math.max(0.01, refH * 0.5 - refR);
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const qx = ax - bx;
  const qy = ay - by;
  const sx = x >= 0 ? 1 : -1;
  const sy = y >= 0 ? 1 : -1;

  let sdf: number;
  let gx = 0;
  let gy = 0;
  if (qx > 0 && qy > 0) {
    const len = Math.hypot(qx, qy);
    sdf = len - refR;
    gx = sx * (qx / len);
    gy = sy * (qy / len);
  } else if (qx >= qy) {
    sdf = qx - refR;
    gx = sx;
    gy = 0;
  } else {
    sdf = qy - refR;
    gx = 0;
    gy = sy;
  }

  const dIn = Math.max(0, -sdf);
  if (dIn >= band || band <= 1e-4 || curveDepth <= 1e-5) {
    return { z: 0, nx: 0, ny: 0, nz: 1 };
  }
  const t = Math.max(0, Math.min(1, 1 - dIn / band));
  const power = 2.35;
  const z = -curveDepth * Math.pow(t, power);
  const slope = (curveDepth * power * Math.pow(t, power - 1)) / band;
  const nx = slope * gx;
  const ny = slope * gy;
  const inv = 1 / Math.hypot(nx, ny, 1);
  return { z, nx: nx * inv, ny: ny * inv, nz: inv };
}

/**
 * Build a true 3D Equal-Depth Quad-Curved (等深四微曲) panel facing +Z:
 * - Concentric offset rings along the curved outer perimeter (`band`) give pure perimeter-aligned quads with exact
 *   analytical normals -> liquid-smooth glass rim reflections around all 4 edges & all 4 rounded corners!
 * - Inner flat region sits strictly planar at z = 0 with exact [0, 1] × [0, 1] planar UVs (zero distortion!).
 * - Evaluates Z-drop against shared reference perimeter `(refW, refH, refR)` so inner OLED screen & outer black glass
 *   stay strictly parallel everywhere with ZERO clipping or Z-fighting.
 */
function makeQuadCurvedPanelGeo(
  w: number,
  h: number,
  cornerR: number,
  refW: number,
  refH: number,
  refR: number,
  band: number,
  curveDepth: number,
  arcSegs = 16,
  ringSteps = 12,
): THREE.BufferGeometry {
  const sampleRing = (rw: number, rh: number, rr: number): Array<[number, number]> => {
    const hw = rw * 0.5;
    const hh = rh * 0.5;
    const r = Math.max(0.03, Math.min(rr, hw * 0.94, hh * 0.94));
    const corners: Array<[number, number, number, number]> = [
      [hw - r, -hh + r, -Math.PI * 0.5, 0],
      [hw - r, hh - r, 0, Math.PI * 0.5],
      [-hw + r, hh - r, Math.PI * 0.5, Math.PI],
      [-hw + r, -hh + r, Math.PI, Math.PI * 1.5],
    ];
    const pts: Array<[number, number]> = [];
    for (const [cx, cy, a0, a1] of corners) {
      for (let i = 0; i <= arcSegs; i++) {
        const a = a0 + ((a1 - a0) * i) / arcSegs;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
    return pts;
  };

  // Max safe inward offset leaving a clean non-degenerate central flat rounded rectangle
  const maxInset = Math.min(band + 0.04, w * 0.38, h * 0.38);
  const ringCount = ringSteps + 1;
  const ringLen = 4 * (arcSegs + 1);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let rk = 0; rk < ringCount; rk++) {
    const inset = (rk / ringSteps) * maxInset;
    const rw = Math.max(0.2, w - inset * 2);
    const rh = Math.max(0.2, h - inset * 2);
    const rr = Math.max(0.04, cornerR - inset);
    const ringPts = sampleRing(rw, rh, rr);
    for (let j = 0; j < ringLen; j++) {
      const [x, y] = ringPts[j];
      const { z, nx, ny, nz } = evalQuadCurveZAndNormal(x, y, refW, refH, refR, band, curveDepth);
      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      uvs.push(THREE.MathUtils.clamp(x / w + 0.5, 0, 1), THREE.MathUtils.clamp(y / h + 0.5, 0, 1));
    }
  }

  // Stitch concentric skirt quads (CCW facing +Z)
  for (let rk = 0; rk < ringSteps; rk++) {
    const rowA = rk * ringLen;
    const rowB = (rk + 1) * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jNext = (j + 1) % ringLen;
      const a0 = rowA + j;
      const a1 = rowA + jNext;
      const b0 = rowB + j;
      const b1 = rowB + jNext;
      indices.push(a0, a1, b1, a0, b1, b0);
    }
  }

  // Cap inner flat rounded rectangle at center (z = 0, normal = +Z)
  const centerIdx = ringCount * ringLen;
  positions.push(0, 0, 0);
  normals.push(0, 0, 1);
  uvs.push(0.5, 0.5);
  const innerRow = ringSteps * ringLen;
  for (let j = 0; j < ringLen; j++) {
    const jNext = (j + 1) % ringLen;
    indices.push(centerIdx, innerRow + j, innerRow + jNext);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Build shared chassis, bezel, glass, and screen material instances respecting custom uploads & Anti-Glare coating */
function createDeviceMaterials(
  chassisKey: string,
  baseScreen: THREE.MeshPhysicalMaterial,
  screenBrightness: number,
  screenGloss: number,
  screenFinish: ScreenFinishMode,
  mats: StudioMaterialLibrary,
) {
  const pal = CHASSIS_PALETTES[chassisKey] ?? CHASSIS_PALETTES.titanium;
  const bodyCustom = Boolean(mats.deviceBody.userData?.isCustomPbr);

  const frameMat = mats.deviceBody.clone();
  if (!bodyCustom) {
    frameMat.color.setHex(pal.frameHex);
    frameMat.metalness = pal.metalness;
    frameMat.roughness = pal.roughness;
  }
  frameMat.needsUpdate = true;

  const backGlassMat = new THREE.MeshPhysicalMaterial({
    color: pal.backHex,
    metalness: pal.backMetalness,
    roughness: pal.backRoughness,
    clearcoat: 0.25,
    clearcoatRoughness: 0.38,
  });

  const isAntiGlare = screenFinish === 'anti-glare';
  const isMattePaper = screenFinish === 'matte-paper';
  const frostNormal = isAntiGlare || isMattePaper ? getAntiGlareNormalTex() : null;

  // Front edge-to-edge black glass bezel shares the same glossy / anti-glare / matte-frosted coating as the screen
  const bezelBlackMat = new THREE.MeshPhysicalMaterial({
    color: isMattePaper ? 0x1a1e28 : isAntiGlare ? 0x11151d : 0x07090d,
    metalness: isMattePaper ? 0.0 : isAntiGlare ? 0.02 : 0.08,
    roughness: isMattePaper ? 0.78 : isAntiGlare ? 0.42 : 0.04,
    clearcoat: isMattePaper ? 0.0 : isAntiGlare ? 0.1 : 1.0,
    clearcoatRoughness: isMattePaper ? 0.85 : isAntiGlare ? 0.52 : 0.025,
    sheen: isMattePaper ? 0.42 : isAntiGlare ? 0.16 : 0.0,
    sheenRoughness: isMattePaper ? 0.7 : 0.55,
    sheenColor: new THREE.Color(0xdbe4f0),
    envMapIntensity: isMattePaper ? 0.45 : isAntiGlare ? 0.62 : 1.65,
    normalMap: frostNormal,
    normalScale: new THREE.Vector2(isMattePaper ? 0.28 : 0.14, isMattePaper ? 0.28 : 0.14),
  });

  // Always deep satin-obsidian glass for rear camera visors & rings (stays deep obsidian-black at any tilt angle)
  const glossyObsidianMat = new THREE.MeshPhysicalMaterial({
    color: 0x070a10,
    metalness: 0.06,
    roughness: 0.24,
    clearcoat: 0.26,
    clearcoatRoughness: 0.22,
    reflectivity: 0.45,
    envMapIntensity: 0.34,
  });

  const darkRecessMat = new THREE.MeshStandardMaterial({
    color: 0x10131a,
    metalness: 0.25,
    roughness: 0.62,
  });

  const keycapMat = new THREE.MeshStandardMaterial({
    color: pal.keycapHex,
    metalness: 0.06,
    roughness: 0.52,
  });

  const lensGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a1326,
    metalness: 0.22,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 1.0,
  });

  const accentHaloMat = new THREE.MeshStandardMaterial({
    color: chassisKey === 'space-black' || chassisKey === 'midnight' || chassisKey === 'emerald' ? 0xd8be8c : pal.accentHex,
    metalness: 0.94,
    roughness: 0.2,
  });

  const screenCustomPbr = Boolean(baseScreen.userData?.isCustomPbr);
  const screenMat = baseScreen.clone();
  if (screenMat.map) {
    screenMat.emissiveMap = screenMat.map;
    screenMat.emissive.setHex(0xffffff);
  }
  if (!screenCustomPbr) {
    const clampedB = THREE.MathUtils.clamp(screenBrightness, 0, 1.8);
    if (isMattePaper) {
      // Heavy Matte Frosted / Paper-Feel film: zero mirror reflection, velvety diffuse sheen + visible tactile etched micro-grain
      screenMat.emissiveIntensity = clampedB * 0.46;
      screenMat.roughness = 0.8;
      screenMat.metalness = 0.0;
      screenMat.clearcoat = 0.0;
      screenMat.clearcoatRoughness = 0.85;
      screenMat.reflectivity = 0.08;
      screenMat.sheen = 0.48;
      screenMat.sheenRoughness = 0.72;
      screenMat.sheenColor = new THREE.Color(0xe6edf6);
      screenMat.envMapIntensity = 0.42;
      screenMat.normalMap = frostNormal;
      screenMat.normalScale = new THREE.Vector2(0.32, 0.32);
    } else if (isAntiGlare) {
      // Anti-Glare Nano-Texture glass: silky diffused reflection bloom, eliminates sharp studio glare hotspots
      screenMat.emissiveIntensity = clampedB * 0.52;
      screenMat.roughness = 0.42;
      screenMat.metalness = 0.01;
      screenMat.clearcoat = 0.1;
      screenMat.clearcoatRoughness = 0.52;
      screenMat.reflectivity = 0.28;
      screenMat.sheen = 0.18;
      screenMat.sheenRoughness = 0.55;
      screenMat.sheenColor = new THREE.Color(0xdbe6f2);
      screenMat.envMapIntensity = 0.62;
      screenMat.normalMap = frostNormal;
      screenMat.normalScale = new THREE.Vector2(0.15, 0.15);
    } else {
      // Classic Glossy optical display glass: crisp mirror-like studio reflections
      const g = THREE.MathUtils.clamp(screenGloss, 0, 1);
      screenMat.emissiveIntensity = clampedB * 0.52;
      screenMat.roughness = THREE.MathUtils.lerp(0.28, 0.035, g);
      screenMat.metalness = 0.04;
      screenMat.clearcoat = g;
      screenMat.clearcoatRoughness = THREE.MathUtils.lerp(0.22, 0.02, g);
      screenMat.reflectivity = THREE.MathUtils.lerp(0.45, 1.0, g);
      screenMat.sheen = 0.0;
      screenMat.envMapIntensity = THREE.MathUtils.lerp(0.75, 1.72, g);
      screenMat.normalMap = null;
    }
  }
  screenMat.needsUpdate = true;

  return {
    pal,
    frameMat,
    backGlassMat,
    bezelBlackMat,
    glossyObsidianMat,
    darkRecessMat,
    keycapMat,
    lensGlassMat,
    accentHaloMat,
    screenMat,
  };
}

/** Precision stadium-rounded CNC USB-C receptacle (facing +Z: metallic sleeve + recessed pill cavity + contact tongue) */
function buildUsbCPortUnit(
  w: number,
  h: number,
  frameMat: THREE.Material,
  darkMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const rim = new THREE.Mesh(makeRoundedScreenGeo(w + 0.09, h + 0.075, (h + 0.075) * 0.5, 16), frameMat);
  rim.position.z = 0.002;
  g.add(rim);

  const cavityMat = new THREE.MeshStandardMaterial({ color: 0x06080c, metalness: 0.15, roughness: 0.72 });
  const cavity = new THREE.Mesh(makeRoundedScreenGeo(w, h, h * 0.5, 16), cavityMat);
  cavity.position.z = 0.006;
  g.add(cavity);

  // Inner metallic USB-C contact tongue centered inside the stadium cavity
  const tongue = new THREE.Mesh(makeRoundedScreenGeo(w * 0.66, h * 0.26, h * 0.13, 12), darkMat);
  tongue.position.z = 0.011;
  g.add(tongue);
  return g;
}

/**
 * Build a precision CNC stadium-pill tactile side button facing +Z (length along Y, thickness along X,
 * extrusion/protrusion along Z) with full semicircular top/bottom pill caps and generous 6-segment smooth bevels.
 */
function buildSideButtonGeo(length: number, width: number, totalDepth = 0.14): THREE.BufferGeometry {
  const bevel = Math.min(0.044, width * 0.28, totalDepth * 0.36);
  const innerW = Math.max(0.04, width - bevel * 2);
  const innerH = Math.max(0.06, length - bevel * 2);
  const innerR = Math.min(innerW * 0.49, innerH * 0.49);
  const shape = makeRoundedRectShape(innerW, innerH, innerR, 14);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, totalDepth - bevel * 2),
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 6,
    curveSegments: 1,
  });
  geo.center();
  return applyWeightedAutoSmoothNormals(geo, 60);
}

/** Build a precision multi-layer rear camera barrel + anodized ring + sapphire lens dome facing -Z */
function buildCameraLensUnit(
  outerR: number,
  protrusion: number,
  frameMat: THREE.Material,
  darkMat: THREE.Material,
  lensGlassMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  // Outer machined anodized bezel ring
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(outerR, outerR * 1.04, protrusion, 32), frameMat);
  ring.rotation.x = Math.PI * 0.5;
  ring.position.z = -protrusion * 0.5;
  ring.castShadow = true;
  g.add(ring);

  // Dark optical barrel wall inside ring
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(outerR * 0.78, outerR * 0.78, protrusion * 1.02, 28), darkMat);
  barrel.rotation.x = Math.PI * 0.5;
  barrel.position.z = -protrusion * 0.51;
  g.add(barrel);

  // Deep inner optical pupil ring
  const pupil = new THREE.Mesh(new THREE.CylinderGeometry(outerR * 0.42, outerR * 0.42, protrusion * 1.05, 24), lensGlassMat);
  pupil.rotation.x = Math.PI * 0.5;
  pupil.position.z = -protrusion * 0.52;
  g.add(pupil);

  // Subtle sapphire front glass cover disc
  const glassCover = new THREE.Mesh(new THREE.CircleGeometry(outerR * 0.76, 28), lensGlassMat);
  glassCover.rotation.y = Math.PI;
  glassCover.position.z = -protrusion - 0.008;
  g.add(glassCover);

  return g;
}

/** Build a rectangular periscope telephoto optical window facing -Z */
function buildPeriscopeLensUnit(
  w: number,
  h: number,
  protrusion: number,
  frameMat: THREE.Material,
  darkMat: THREE.Material,
  lensGlassMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const bezel = new THREE.Mesh(makeRoundedExtrude(w, h, Math.max(0.04, protrusion), Math.min(w, h) * 0.22, 0.02, 0.02, 12), frameMat);
  bezel.position.z = -protrusion * 0.5;
  g.add(bezel);
  const inner = new THREE.Mesh(makeRoundedScreenGeo(w * 0.78, h * 0.76, Math.min(w, h) * 0.14, 10), darkMat);
  inner.rotation.y = Math.PI;
  inner.position.z = -protrusion - 0.004;
  g.add(inner);
  const prism = new THREE.Mesh(makeRoundedScreenGeo(w * 0.56, h * 0.54, Math.min(w, h) * 0.1, 10), lensGlassMat);
  prism.rotation.y = Math.PI;
  prism.position.z = -protrusion - 0.009;
  g.add(prism);
  return g;
}

/** Build an extruded hollow circular ring centered on Z = 0 (for Star-Ring flagship halo deco) */
function makeHollowRingExtrude(
  outerR: number,
  innerR: number,
  depth: number,
  bevel = 0.035,
  segments = 48,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, Math.max(0.05, outerR - bevel), 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, Math.max(0.03, innerR + bevel), 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - bevel * 2),
    bevelEnabled: bevel > 0.002,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 5,
    curveSegments: Math.max(48, segments),
  });
  geo.center();
  return applyWeightedAutoSmoothNormals(geo, 48);
}

/** Build merged single-draw-call chiclet keyboard geometry (75+ individual raised keycaps) in XZ plane on y = 0 */
function buildLaptopKeyboardGeo(kbW: number, kbD: number): THREE.BufferGeometry {
  // 6 authentic laptop key rows expressed in relative key-unit weights
  const rows: number[][] = [
    [1.3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.3], // Esc + F1..F12 + Power
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6], // ` 1..0 - = Backspace
    [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.1], // Tab Q..P [ ] \
    [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.85], // Caps A..L ; ' Return
    [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.35], // Shift Z..M , . / Shift
    [1.1, 1.1, 1.1, 1.35, 5.1, 1.35, 1.1, 1.1, 1.1, 1.1], // Fn Ctrl Opt Cmd Space Cmd Opt Arrows
  ];

  const rowWeights = [0.72, 1.0, 1.0, 1.0, 1.0, 1.05];
  const totalRowW = rowWeights.reduce((a, b) => a + b, 0);
  const gapX = 0.16;
  const gapZ = 0.16;
  const keyH = 0.085;

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const pushKeycap = (cx: number, cz: number, w: number, d: number, h: number) => {
    const hw = Math.max(0.15, w * 0.5);
    const hd = Math.max(0.15, d * 0.5);
    // Constant physical chamfer across 1u letters and 5u spacebar alike (zero stretched side ramps)
    const bevel = Math.min(0.08, hw * 0.16, hd * 0.16);
    const tw = hw - bevel;
    const td = hd - bevel;
    // 8-corner slightly tapered chiclet keycap (top face + 4 bevel flanks)
    const faces: Array<[number[], number[], number[], number[], [number, number, number]]> = [
      // Top (+Y)
      [[-tw, h, -td], [-tw, h, td], [tw, h, td], [tw, h, -td], [0, 1, 0]],
      // Front (+Z)
      [[-tw, h, td], [-hw, 0, hd], [hw, 0, hd], [tw, h, td], [0, 0.35, 0.94]],
      // Back (-Z)
      [[tw, h, -td], [hw, 0, -hd], [-hw, 0, -hd], [-tw, h, -td], [0, 0.35, -0.94]],
      // Right (+X)
      [[tw, h, td], [hw, 0, hd], [hw, 0, -hd], [tw, h, -td], [0.94, 0.35, 0]],
      // Left (-X)
      [[-tw, h, -td], [-hw, 0, -hd], [-hw, 0, hd], [-tw, h, td], [-0.94, 0.35, 0]],
    ];
    for (const [a, b, c, dd, n] of faces) {
      positions.push(
        cx + a[0], a[1], cz + a[2],
        cx + b[0], b[1], cz + b[2],
        cx + c[0], c[1], cz + c[2],
        cx + dd[0], dd[1], cz + dd[2],
      );
      for (let k = 0; k < 4; k++) normals.push(n[0], n[1], n[2]);
      indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset, vertOffset + 2, vertOffset + 3);
      vertOffset += 4;
    }
  };

  const usableD = kbD - gapZ * (rows.length - 1);
  let curZ = -kbD * 0.5;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const rowD = (rowWeights[r] / totalRowW) * usableD;
    const sumU = row.reduce((a, b) => a + b, 0);
    const usableW = kbW - gapX * (row.length - 1);
    let curX = -kbW * 0.5;

    for (let k = 0; k < row.length; k++) {
      const keyW = (row[k] / sumU) * usableW;
      const cx = curX + keyW * 0.5;
      const cz = curZ + rowD * 0.5;
      // Split Up/Down half-height arrows cleanly on the bottom row's second-to-last slot
      if (r === rows.length - 1 && k === row.length - 2) {
        const halfD = (rowD - gapZ * 0.65) * 0.5;
        pushKeycap(cx, curZ + halfD * 0.5, keyW, halfD, keyH);
        pushKeycap(cx, curZ + rowD - halfD * 0.5, keyW, halfD, keyH);
      } else {
        pushKeycap(cx, cz, keyW, rowD, keyH);
      }
      curX += keyW + gapX;
    }
    curZ += rowD + gapZ;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

// =============================================================================
// 1. Flagship Smartphone (`device-phone` · 现代旗舰手机)
// =============================================================================
function buildPhone(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();

  const phoneStyle = String(params.phoneStyle ?? 'pro-tri') as PhoneStyleId;
  const chassisKey = String(params.chassisColor ?? 'titanium');
  const rawCutout = String(params.cutoutStyle ?? 'auto') as
    | 'auto'
    | 'pill'
    | 'triple-punch'
    | 'punch'
    | 'notch'
    | 'none';
  const cutoutStyle: 'pill' | 'triple-punch' | 'punch' | 'notch' | 'none' =
    rawCutout === 'auto'
      ? phoneStyle === 'star-ring' || phoneStyle === 'mate-octa'
        ? 'triple-punch'
        : phoneStyle === 'ultra-vertical' ||
            phoneStyle === 'visor-bar' ||
            phoneStyle === 'circle-camera' ||
            phoneStyle === 'quad-square' ||
            phoneStyle === 'pura-triangle'
          ? 'punch'
          : 'pill'
      : rawCutout;
  const screenFinish = String(params.screenFinish ?? 'glossy') as ScreenFinishMode;
  const W = Math.max(5.8, Math.min(10.5, Number(params.width ?? 7.7)));
  const H = Math.max(11.5, Math.min(20.0, Number(params.height ?? 16.0)));
  const T = Math.max(0.55, Math.min(1.2, Number(params.thickness ?? 0.82)));
  const screenBrightness = Number(params.screenBrightness ?? 0.88);
  const screenGloss = Number(params.screenGloss ?? 0.92);

  const m = createDeviceMaterials(chassisKey, mats.phoneScreen, screenBrightness, screenGloss, screenFinish, mats);
  // Corner radius: follow archetype default OR freely override with sharp / standard / rounded / custom slider!
  const cornerStyle = String(params.cornerStyle ?? 'auto') as 'auto' | 'sharp' | 'standard' | 'rounded' | 'custom';
  const customCornerRadius = Number(params.cornerRadius ?? 1.15);
  const autoCornerRatio =
    phoneStyle === 'ultra-vertical'
      ? 0.048
      : phoneStyle === 'circle-camera'
        ? 0.14
        : phoneStyle === 'star-ring'
          ? 0.15
          : phoneStyle === 'visor-bar' || phoneStyle === 'dual-vertical'
            ? 0.168
            : 0.16;
  const rawCornerR =
    cornerStyle === 'sharp'
      ? Math.min(W, H) * 0.048
      : cornerStyle === 'standard'
        ? Math.min(W, H) * 0.145
        : cornerStyle === 'rounded'
          ? Math.min(W, H) * 0.2
          : cornerStyle === 'custom'
            ? customCornerRadius
            : Math.min(W, H) * autoCornerRatio;
  const cornerR = Math.max(0.2, Math.min(Math.min(W, H) * 0.28, rawCornerR));

  const body = new THREE.Group();
  body.name = 'smartphone-body';

  const rawScreenShape = String(params.screenShape ?? 'auto') as 'auto' | 'flat' | 'quad-curved';
  const isQuadCurved =
    rawScreenShape === 'quad-curved' ||
    (rawScreenShape === 'auto' &&
      (phoneStyle === 'star-ring' ||
        phoneStyle === 'pura-triangle' ||
        phoneStyle === 'mate-octa' ||
        phoneStyle === 'circle-camera'));

  // 1. CNC metallic mid-frame (pillowed soft-arc midframe on Quad-Curved flagships vs crisp flat rail on Flat flagships)
  const frameBevel = cornerR < 0.5 ? 0.065 : isQuadCurved ? Math.min(T * 0.24, 0.175) : 0.085;
  const frameGeo = makeRoundedExtrude(W, H, T, cornerR, frameBevel, frameBevel, 24);
  const frameMesh = new THREE.Mesh(frameGeo, m.frameMat);
  frameMesh.name = 'phoneFrame';
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  body.add(frameMesh);

  // 2. Front edge-to-edge black glass bezel sheet (true 3D Equal-Depth Quad-Curved dome OR dead-flat 2D glass)
  const frontInset = isQuadCurved ? 0.12 : 0.15;
  const frontGlassW = W - frontInset;
  const frontGlassH = H - frontInset;
  const frontGlassR = Math.max(0.14, cornerR - frontInset * 0.5);
  const quadBand = isQuadCurved ? Math.min(0.76, Math.min(W, H) * 0.1) : 0;
  const quadDepth = isQuadCurved ? Math.min(0.165, T * 0.21) : 0;
  // Base crown Z so the outer perimeter of the quad-curved glass kisses the rounded frame chamfer seamlessly!
  const frontCrownZ = isQuadCurved ? T * 0.5 + quadDepth * 0.42 : T * 0.5 + 0.005;

  const bezelGeo = isQuadCurved
    ? makeQuadCurvedPanelGeo(frontGlassW, frontGlassH, frontGlassR, frontGlassW, frontGlassH, frontGlassR, quadBand, quadDepth)
    : makeRoundedScreenGeo(frontGlassW, frontGlassH, frontGlassR, 24);
  const bezelMesh = new THREE.Mesh(bezelGeo, m.bezelBlackMat);
  bezelMesh.position.z = frontCrownZ;
  body.add(bezelMesh);

  // 3. Rounded OLED display screen (strictly co-curved parallel sheet on Quad-Curved -> ZERO Z-fighting & authentic curved rim sheen!)
  const defaultBezel = isQuadCurved ? 0.18 : 0.26;
  const bezelBorder = Math.max(0.12, Math.min(0.65, Number(params.bezelWidth ?? defaultBezel)));
  const scrW = frontGlassW - bezelBorder * 2;
  const scrH = frontGlassH - bezelBorder * 2;
  const scrR = Math.max(0.08, frontGlassR - bezelBorder);
  const screenGeo = isQuadCurved
    ? makeQuadCurvedPanelGeo(scrW, scrH, scrR, frontGlassW, frontGlassH, frontGlassR, quadBand, quadDepth)
    : makeRoundedScreenGeo(scrW, scrH, scrR, 24);
  const screenMesh = new THREE.Mesh(screenGeo, m.screenMat);
  screenMesh.name = 'deviceScreen';
  screenMesh.position.z = frontCrownZ + 0.008;
  body.add(screenMesh);

  // 4. Selectable top screen cutout (elevated precisely onto the flat or quad-curved front glass surface)
  const cutoutZAt = (cx: number, cy: number): number =>
    frontCrownZ +
    0.015 +
    (isQuadCurved ? evalQuadCurveZAndNormal(cx, cy, frontGlassW, frontGlassH, frontGlassR, quadBand, quadDepth).z : 0);
  if (cutoutStyle === 'pill') {
    const pillW = W * 0.245;
    const pillH = pillW * 0.32;
    const pillY = scrH * 0.5 - Math.max(pillH * 0.5 + 0.24, scrH * 0.048);
    const cz = cutoutZAt(0, pillY);
    const pill = new THREE.Mesh(makeRoundedScreenGeo(pillW, pillH, pillH * 0.5, 20), m.bezelBlackMat);
    pill.position.set(0, pillY, cz);
    body.add(pill);
    const camDot = new THREE.Mesh(new THREE.CircleGeometry(pillH * 0.23, 18), m.lensGlassMat);
    camDot.position.set(pillW * 0.26, pillY, cz + 0.004);
    body.add(camDot);
  } else if (cutoutStyle === 'triple-punch') {
    // Signature symmetrical centered triple punch-hole array (●  ●  ●) aligned cleanly with the status bar
    const punchY = scrH * 0.5 - Math.max(0.46, scrH * 0.049);
    const pitch = Math.min(0.56, W * 0.072);
    for (const dx of [-pitch, 0, pitch]) {
      const cz = cutoutZAt(dx, punchY);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.175, 22), m.bezelBlackMat);
      hole.position.set(dx, punchY, cz);
      body.add(hole);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 18), m.lensGlassMat);
      lens.position.set(dx, punchY, cz + 0.004);
      body.add(lens);
    }
  } else if (cutoutStyle === 'punch') {
    const punchY = scrH * 0.5 - Math.max(0.44, scrH * 0.047);
    const cz = cutoutZAt(0, punchY);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), m.bezelBlackMat);
    hole.position.set(0, punchY, cz);
    body.add(hole);
    const camDot = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), m.lensGlassMat);
    camDot.position.set(0, punchY, cz + 0.004);
    body.add(camDot);
  } else if (cutoutStyle === 'notch') {
    const notchW = W * 0.44;
    const notchH = 0.52;
    const ny = scrH * 0.5 - notchH * 0.35;
    const notch = new THREE.Mesh(makeRoundedScreenGeo(notchW, notchH, 0.22, 14), m.bezelBlackMat);
    notch.position.set(0, ny, cutoutZAt(0, ny));
    body.add(notch);
  }

  // 5. Rear frosted matte glass plate (symmetrically micro-curved on Quad-Curved flagships for pebble-ergonomic profile)
  const backQuadDepth = isQuadCurved ? quadDepth * 0.65 : 0;
  const backCrownZ = isQuadCurved ? -T * 0.5 - backQuadDepth * 0.35 : -T * 0.5 - 0.005;
  const backGeo = isQuadCurved
    ? makeQuadCurvedPanelGeo(frontGlassW, frontGlassH, frontGlassR, frontGlassW, frontGlassH, frontGlassR, quadBand, backQuadDepth)
    : makeRoundedScreenGeo(frontGlassW, frontGlassH, frontGlassR, 24);
  const backPlate = new THREE.Mesh(backGeo, m.backGlassMat);
  backPlate.rotation.y = Math.PI;
  backPlate.position.z = backCrownZ;
  backPlate.castShadow = true;
  backPlate.receiveShadow = true;
  body.add(backPlate);

  // 6. Flagship-Specific Rear Camera Module Architecture (+X is TOP-LEFT when viewing the back face -Z!)
  const backZ = isQuadCurved ? backCrownZ + 0.004 : -T * 0.5;
  const flashMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.2, metalness: 0.15 });
  const redDotMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.1 });

  if (phoneStyle === 'ultra-vertical') {
    // Boxy Ultra Monolith: island-less individual CNC metallic rings rising directly from matte rear glass
    const col1X = W * 0.5 - 1.32;
    const col2X = col1X - 1.4;
    const topY = H * 0.5 - 1.48;
    const pitchY = 1.72;
    for (let i = 0; i < 3; i++) {
      const lens = buildCameraLensUnit(0.66, 0.22, m.frameMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(col1X, topY - i * pitchY, backZ);
      body.add(lens);
    }
    // Right auxiliary telephoto + laser AF rings + center warm LED flash
    for (const iy of [0, 2]) {
      const auxLens = buildCameraLensUnit(0.42, 0.16, m.frameMat, m.darkRecessMat, m.lensGlassMat);
      auxLens.position.set(col2X, topY - iy * pitchY, backZ);
      body.add(auxLens);
    }
    const flash = new THREE.Mesh(new THREE.CircleGeometry(0.24, 18), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(col2X, topY - pitchY, backZ - 0.012);
    body.add(flash);
  } else if (phoneStyle === 'visor-bar') {
    // Full-width sculpted metallic horizontal camera capsule bar with glossy obsidian glass visor
    const barW = W * 0.88;
    const barH = 2.18;
    const barT = 0.34;
    const barY = H * 0.5 - 2.45;
    const barMesh = new THREE.Mesh(
      makeRoundedExtrude(barW, barH, barT, barH * 0.49, 0.06, 0.06, 24),
      m.frameMat,
    );
    barMesh.position.set(0, barY, backZ - barT * 0.5);
    barMesh.castShadow = true;
    body.add(barMesh);

    const visorW = barW * 0.68;
    const visorH = barH * 0.72;
    const visorX = barW * 0.08;
    const visorGlass = new THREE.Mesh(
      makeRoundedScreenGeo(visorW, visorH, visorH * 0.49, 20),
      m.glossyObsidianMat,
    );
    visorGlass.rotation.y = Math.PI;
    visorGlass.position.set(visorX, barY, backZ - barT - 0.008);
    body.add(visorGlass);

    // Wide + Ultrawide circular lenses + Rectangular periscope telephoto inside visor
    const mainL = buildCameraLensUnit(0.52, 0.06, m.darkRecessMat, m.darkRecessMat, m.lensGlassMat);
    mainL.position.set(visorX + visorW * 0.31, barY, backZ - barT - 0.005);
    body.add(mainL);
    const ultraL = buildCameraLensUnit(0.46, 0.06, m.darkRecessMat, m.darkRecessMat, m.lensGlassMat);
    ultraL.position.set(visorX + visorW * 0.01, barY, backZ - barT - 0.005);
    body.add(ultraL);
    const peri = buildPeriscopeLensUnit(0.92, 0.76, 0.06, m.darkRecessMat, m.darkRecessMat, m.lensGlassMat);
    peri.position.set(visorX - visorW * 0.29, barY, backZ - barT - 0.005);
    body.add(peri);

    // Warm LED flash + temp sensor on right aluminum side of the bar
    const rightX = -barW * 0.36;
    const flash = new THREE.Mesh(new THREE.CircleGeometry(0.24, 18), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(rightX, barY + 0.34, backZ - barT - 0.01);
    body.add(flash);
    const tempDot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), m.darkRecessMat);
    tempDot.rotation.y = Math.PI;
    tempDot.position.set(rightX, barY - 0.34, backZ - barT - 0.01);
    body.add(tempDot);
  } else if (phoneStyle === 'circle-camera') {
    // Centered giant circular imaging flagship module with chamfered metallic halo + quad lenses + periscope
    const outerR = W * 0.355;
    const islandT = 0.28;
    const cy = H * 0.5 - W * 0.48;
    const baseCyl = new THREE.Mesh(new THREE.CylinderGeometry(outerR, outerR * 1.04, islandT, 48), m.frameMat);
    baseCyl.rotation.x = Math.PI * 0.5;
    baseCyl.position.set(0, cy, backZ - islandT * 0.5);
    baseCyl.castShadow = true;
    body.add(baseCyl);

    // Chamfered metallic accent decorative halo ring around outer perimeter
    const haloRing = new THREE.Mesh(
      makeHollowRingExtrude(outerR + 0.02, outerR - 0.14, 0.07, 0.015, 56),
      m.accentHaloMat,
    );
    haloRing.position.set(0, cy, backZ - islandT - 0.015);
    body.add(haloRing);

    // Deep glossy black optical glass circular face
    const glassDisc = new THREE.Mesh(new THREE.CircleGeometry(outerR - 0.15, 48), m.glossyObsidianMat);
    glassDisc.rotation.y = Math.PI;
    glassDisc.position.set(0, cy, backZ - islandT - 0.012);
    body.add(glassDisc);

    // 4-lens symmetrical circular quad array
    const qOff = outerR * 0.4;
    const quadCircular: Array<[number, number, number]> = [
      [qOff, qOff * 0.92, 0.51],
      [-qOff, qOff * 0.92, 0.51],
      [qOff, -qOff * 0.92, 0.51],
      [-qOff, -qOff * 0.92, 0.51],
    ];
    for (const [lx, ly, lr] of quadCircular) {
      const lens = buildCameraLensUnit(lr, 0.06, m.accentHaloMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(lx, cy + ly, backZ - islandT - 0.01);
      body.add(lens);
    }

    // Dual-tone pill LED flash at 12 o'clock + subtle red imaging accent dot at center-right
    const flashPill = new THREE.Mesh(makeRoundedScreenGeo(0.54, 0.24, 0.12, 12), flashMat);
    flashPill.rotation.y = Math.PI;
    flashPill.position.set(0, cy + outerR * 0.72, backZ - islandT - 0.016);
    body.add(flashPill);
    const accentDot = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), redDotMat);
    accentDot.rotation.y = Math.PI;
    accentDot.position.set(0, cy, backZ - islandT - 0.016);
    body.add(accentDot);
  } else if (phoneStyle === 'dual-vertical') {
    // Minimalist pill-shaped vertical dual-lens island on top-left + flush standalone rear flash
    const pillW = 1.88;
    const pillH = 3.65;
    const pillT = 0.16;
    const pillX = W * 0.5 - pillW * 0.5 - 0.55;
    const pillY = H * 0.5 - pillH * 0.5 - 0.55;
    const pillIsland = new THREE.Mesh(
      makeRoundedExtrude(pillW, pillH, pillT, pillW * 0.49, 0.045, 0.045, 22),
      m.backGlassMat,
    );
    pillIsland.position.set(pillX, pillY, backZ - pillT * 0.5);
    pillIsland.castShadow = true;
    body.add(pillIsland);

    for (const dy of [0.85, -0.85]) {
      const lens = buildCameraLensUnit(0.66, 0.17, m.frameMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(pillX, pillY + dy, backZ - pillT);
      body.add(lens);
    }
    const flash = new THREE.Mesh(new THREE.CircleGeometry(0.26, 18), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(pillX - pillW * 0.5 - 0.52, pillY, backZ - 0.012);
    body.add(flash);
  } else if (phoneStyle === 'star-ring') {
    // Iconic centered hollow Star-Ring (星环) camera deco revealing frosted body glass inside the center hole
    const outerR = W * 0.35;
    const innerR = W * 0.16;
    const ringT = 0.24;
    const cy = H * 0.5 - W * 0.47;
    const metalRing = new THREE.Mesh(makeHollowRingExtrude(outerR, innerR, ringT, 0.035, 56), m.frameMat);
    metalRing.position.set(0, cy, backZ - ringT * 0.5);
    metalRing.castShadow = true;
    body.add(metalRing);

    const blackHalo = new THREE.Mesh(
      makeHollowRingExtrude(outerR - 0.09, innerR + 0.09, 0.05, 0.012, 56),
      m.glossyObsidianMat,
    );
    blackHalo.position.set(0, cy, backZ - ringT - 0.01);
    body.add(blackHalo);

    const midR = 0.5 * (outerR + innerR);
    const angles = [Math.PI * 0.22, Math.PI * 0.78, Math.PI * 1.22, Math.PI * 1.78];
    angles.forEach((ang) => {
      const lx = Math.cos(ang) * midR;
      const ly = cy + Math.sin(ang) * midR;
      const lens = buildCameraLensUnit(0.41, 0.06, m.accentHaloMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(lx, ly, backZ - ringT - 0.025);
      body.add(lens);
    });

    const flash = new THREE.Mesh(makeRoundedScreenGeo(0.56, 0.24, 0.12, 12), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(0, cy + midR, backZ - ringT - 0.038);
    body.add(flash);
  } else if (phoneStyle === 'quad-square') {
    // Square 2×2 Quad-Lens Matrix Plateau (top-left on backplate = +X in front coords, 3 round + 1 periscope)
    const islandSize = W * 0.48;
    const islandT = 0.2;
    const islandX = W * 0.5 - islandSize * 0.5 - 0.42;
    const islandY = H * 0.5 - islandSize * 0.5 - 0.42;

    // Chamfered CNC metallic outer bezel frame + recessed satin-obsidian glass face
    const islandFrame = new THREE.Mesh(
      makeRoundedExtrude(islandSize, islandSize, islandT, islandSize * 0.23, 0.05, 0.05, 22),
      m.frameMat,
    );
    islandFrame.position.set(islandX, islandY, backZ - islandT * 0.5);
    islandFrame.castShadow = true;
    body.add(islandFrame);

    const glassInset = 0.24;
    const glassSize = islandSize - glassInset;
    const glassPlate = new THREE.Mesh(
      makeRoundedScreenGeo(glassSize, glassSize, Math.max(0.2, islandSize * 0.23 - glassInset * 0.5), 22),
      m.glossyObsidianMat,
    );
    glassPlate.rotation.y = Math.PI;
    glassPlate.position.set(islandX, islandY, backZ - islandT - 0.008);
    body.add(glassPlate);

    // 4 well-separated symmetrical circular lenses in 2×2 matrix (zero overlap, generous 0.4+ cm gaps!)
    const qOff = islandSize * 0.23;
    const lensR = islandSize * 0.165;
    const quadRound: Array<[number, number]> = [
      [islandX + qOff, islandY + qOff], // Top-Left (rear view)
      [islandX - qOff, islandY + qOff], // Top-Right (rear view)
      [islandX + qOff, islandY - qOff], // Bottom-Left (rear view)
      [islandX - qOff, islandY - qOff], // Bottom-Right (rear view)
    ];
    for (const [lx, ly] of quadRound) {
      const lens = buildCameraLensUnit(lensR, 0.09, m.accentHaloMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(lx, ly, backZ - islandT - 0.006);
      body.add(lens);
    }

    // Subtle warm dual-tone LED flash pill + mic dot cleanly mounted on the backplate beside the square matrix
    const flash = new THREE.Mesh(makeRoundedScreenGeo(0.28, 0.62, 0.14, 12), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(islandX - islandSize * 0.5 - 0.46, islandY + 0.38, backZ - 0.012);
    body.add(flash);
    const micDot = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), m.darkRecessMat);
    micDot.rotation.y = Math.PI;
    micDot.position.set(islandX - islandSize * 0.5 - 0.46, islandY - 0.35, backZ - 0.012);
    body.add(micDot);
  } else if (phoneStyle === 'pro-plateau') {
    // Latest Full-Width Anodized Aluminum Camera Plateau + Two-Tone Ceramic Glass Inlay
    // Left side (rear view = +X): Triangular 3 Fusion lenses | Right side (-X): Flash + Mic + LiDAR
    const plateauW = W - 0.54;
    const plateauH = 3.56;
    const plateauT = 0.25;
    const plateauY = H * 0.5 - plateauH * 0.5 - 0.34;

    const plateauMesh = new THREE.Mesh(
      makeRoundedExtrude(plateauW, plateauH, plateauT, 0.88, 0.07, 0.07, 24),
      m.frameMat,
    );
    plateauMesh.position.set(0, plateauY, backZ - plateauT * 0.5);
    plateauMesh.castShadow = true;
    plateauMesh.receiveShadow = true;
    body.add(plateauMesh);

    // Signature subtle two-tone frosted lower ceramic glass inlay panel below the aluminum plateau
    const inlayW = W - 0.94;
    const inlayH = Math.max(4.0, H - plateauH - 1.32);
    const inlayY = -H * 0.5 + inlayH * 0.5 + 0.48;
    const twoToneMat = m.backGlassMat.clone();
    twoToneMat.color.offsetHSL(0, -0.02, 0.055);
    twoToneMat.roughness = Math.min(0.6, m.backGlassMat.roughness + 0.08);
    const inlayPlate = new THREE.Mesh(
      makeRoundedScreenGeo(inlayW, inlayH, Math.max(0.24, cornerR - 0.42), 24),
      twoToneMat,
    );
    inlayPlate.rotation.y = Math.PI;
    inlayPlate.position.set(0, inlayY, backZ - 0.013);
    body.add(inlayPlate);

    // Left-side triangular triple Fusion lenses (generous >0.32 cm spacing!)
    const lensR = 0.64;
    const leftX = plateauW * 0.5 - 1.15;
    const midX = leftX - 1.38;
    const triCoords: Array<[number, number]> = [
      [leftX, plateauY + 0.86],
      [leftX, plateauY - 0.86],
      [midX, plateauY],
    ];
    for (const [lx, ly] of triCoords) {
      const lens = buildCameraLensUnit(lensR, 0.19, m.frameMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(lx, ly, backZ - plateauT);
      body.add(lens);
    }

    // Right-aligned vertical column: Warm True-Tone LED Flash (top), Mic pinhole (mid), LiDAR scanner (bottom)
    const rightX = -plateauW * 0.5 + 1.05;
    const flash = new THREE.Mesh(new THREE.CircleGeometry(0.28, 20), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(rightX, plateauY + 0.92, backZ - plateauT - 0.01);
    body.add(flash);

    const mic = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), m.darkRecessMat);
    mic.rotation.y = Math.PI;
    mic.position.set(rightX, plateauY, backZ - plateauT - 0.01);
    body.add(mic);

    const lidar = new THREE.Mesh(new THREE.CircleGeometry(0.28, 20), m.darkRecessMat);
    lidar.rotation.y = Math.PI;
    lidar.position.set(rightX, plateauY - 0.92, backZ - plateauT - 0.01);
    body.add(lidar);
  } else if (phoneStyle === 'pura-triangle') {
    // Concentric 3-Circle Convex-Hull Wind-Vane Triangular Island (every corner arc is 100% concentric with its lens!)
    const triCx = W * 0.5 - 2.3;
    const triCy = H * 0.5 - 2.38;
    const islandT = 0.24;
    const triBevel = 0.065;
    // Strictly CCW lens centers (+X is left when viewing rear face -Z)
    const lensCenters: [readonly [number, number], readonly [number, number], readonly [number, number]] = [
      [0.72, 0.84], // Upper-Left main lens
      [-0.8, 0.0], // Forward Right-Apex telephoto lens
      [0.72, -0.84], // Lower-Left ultra-wide lens
    ];

    // Outer CNC metal rim (radius 1.00 cm around each lens center -> generous 0.42 cm border around 0.58 cm lenses!)
    const outerShape = makeConcentricTriangleShape(lensCenters, 0.98 - triBevel, 20);
    const triFrameGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: Math.max(0.04, islandT - triBevel * 2),
      bevelEnabled: true,
      bevelSize: triBevel,
      bevelThickness: triBevel,
      bevelSegments: 6,
      curveSegments: 1,
    });
    triFrameGeo.translate(0, 0, -islandT * 0.5 + triBevel);
    const triFrame = new THREE.Mesh(applyWeightedAutoSmoothNormals(triFrameGeo, 48), m.frameMat);
    triFrame.position.set(triCx, triCy, backZ - islandT * 0.5);
    triFrame.castShadow = true;
    body.add(triFrame);

    // Concentric recessed satin-obsidian glass face (radius 0.86 cm -> uniform 0.28 cm dark glass halo around every lens!)
    const glassShape = makeConcentricTriangleShape(lensCenters, 0.86, 20);
    const triGlassGeo = new THREE.ExtrudeGeometry(glassShape, {
      depth: 0.025,
      bevelEnabled: false,
      curveSegments: 1,
    });
    const triGlass = new THREE.Mesh(triGlassGeo, m.glossyObsidianMat);
    triGlass.position.set(triCx, triCy, backZ - islandT - 0.02);
    body.add(triGlass);

    // 3 hero concentric sapphire lenses completely nestled inside the triangular obsidian glass!
    const lensRadii = [0.58, 0.56, 0.54];
    lensCenters.forEach(([dx, dy], idx) => {
      const lens = buildCameraLensUnit(lensRadii[idx], 0.11, m.accentHaloMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(triCx + dx, triCy + dy, backZ - islandT - 0.014);
      body.add(lens);
    });

    // Sleek vertical capsule LED flash with crisp metallic collar tucked cleanly above the upper-right slope
    const flashRim = new THREE.Mesh(makeRoundedScreenGeo(0.34, 0.68, 0.17, 14), m.darkRecessMat);
    flashRim.rotation.y = Math.PI;
    flashRim.position.set(triCx - 1.18, triCy + 1.34, backZ - 0.01);
    body.add(flashRim);
    const flash = new THREE.Mesh(makeRoundedScreenGeo(0.26, 0.58, 0.13, 14), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(triCx - 1.18, triCy + 1.34, backZ - 0.014);
    body.add(flash);
  } else if (phoneStyle === 'mate-octa') {
    // Centered Chamfered Regular Octagon Star-Cut Quad Module (with Auto-Smooth CNC bevels)
    const octR = W * 0.375;
    const islandT = 0.27;
    const cy = H * 0.5 - W * 0.48;
    const makeOctPts = (radius: number): Array<[number, number]> => {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
      }
      return pts;
    };

    const octShape = makeRoundedPolygonShape(makeOctPts(octR), 0.28, 16);
    const octBevel = 0.055;
    const octGeo = new THREE.ExtrudeGeometry(octShape, {
      depth: Math.max(0.04, islandT - octBevel * 2),
      bevelEnabled: true,
      bevelSize: octBevel,
      bevelThickness: octBevel,
      bevelSegments: 6,
      curveSegments: 1,
    });
    octGeo.translate(0, 0, -islandT * 0.5 + octBevel);
    const octFrame = new THREE.Mesh(applyWeightedAutoSmoothNormals(octGeo, 48), m.frameMat);
    octFrame.position.set(0, cy, backZ - islandT * 0.5);
    octFrame.castShadow = true;
    body.add(octFrame);

    const innerOctShape = makeRoundedPolygonShape(makeOctPts(octR - 0.22), 0.2);
    const octGlassGeo = new THREE.ExtrudeGeometry(innerOctShape, {
      depth: 0.024,
      bevelEnabled: false,
      curveSegments: 16,
    });
    const octGlass = new THREE.Mesh(octGlassGeo, m.glossyObsidianMat);
    octGlass.position.set(0, cy, backZ - islandT - 0.02);
    body.add(octGlass);

    // 4 symmetrical circular sapphire lenses + top pill LED flash
    const qOff = octR * 0.37;
    for (const [lx, ly] of [
      [qOff, qOff],
      [-qOff, qOff],
      [qOff, -qOff],
      [-qOff, -qOff],
    ] as Array<[number, number]>) {
      const lens = buildCameraLensUnit(0.49, 0.06, m.accentHaloMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(lx, cy + ly, backZ - islandT - 0.015);
      body.add(lens);
    }
    const flash = new THREE.Mesh(makeRoundedScreenGeo(0.52, 0.22, 0.11, 12), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(0, cy + octR * 0.72, backZ - islandT - 0.026);
    body.add(flash);
  } else {
    // Classic Pro Tri-Lens Square Plateau (top-left on backplate = +X in front coords, strictly non-overlapping clearance)
    const islandSize = W * 0.47;
    const islandT = 0.15;
    const islandX = W * 0.5 - islandSize * 0.5 - 0.42;
    const islandY = H * 0.5 - islandSize * 0.5 - 0.42;
    const islandMesh = new THREE.Mesh(
      makeRoundedExtrude(islandSize, islandSize, islandT, islandSize * 0.23, 0.045, 0.045, 20),
      m.backGlassMat,
    );
    islandMesh.position.set(islandX, islandY, backZ - islandT * 0.5);
    islandMesh.castShadow = true;
    body.add(islandMesh);

    const lensR = islandSize * 0.188;
    const offX = islandSize * 0.245;
    const offY = islandSize * 0.255;
    const lensCoords: Array<[number, number]> = [
      [islandX + offX, islandY + offY],
      [islandX + offX, islandY - offY],
      [islandX - offX, islandY],
    ];
    for (const [lx, ly] of lensCoords) {
      const lens = buildCameraLensUnit(lensR, 0.17, m.frameMat, m.darkRecessMat, m.lensGlassMat);
      lens.position.set(lx, ly, backZ - islandT);
      body.add(lens);
    }

    // Flash & LiDAR placed strictly clear of the right-middle lens ring (clearance > 0.28 cm!)
    const auxR = islandSize * 0.068;
    const auxY = islandSize * 0.35;
    const flash = new THREE.Mesh(new THREE.CircleGeometry(auxR, 18), flashMat);
    flash.rotation.y = Math.PI;
    flash.position.set(islandX - offX, islandY + auxY, backZ - islandT - 0.01);
    body.add(flash);
    const lidar = new THREE.Mesh(new THREE.CircleGeometry(auxR, 18), m.darkRecessMat);
    lidar.rotation.y = Math.PI;
    lidar.position.set(islandX - offX, islandY - auxY, backZ - islandT - 0.01);
    body.add(lidar);
  }

  // 7. Tactile CNC side buttons (true stadium-pill capsules with full semicircular ends & smooth 6-seg CNC bevels)
  const addSideBtn = (side: -1 | 1, y: number, hBtn: number) => {
    const btnWidth = Math.max(0.22, T * 0.36);
    const btn = new THREE.Mesh(buildSideButtonGeo(hBtn, btnWidth, 0.14), m.frameMat);
    btn.rotation.y = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    btn.position.set(side * (W * 0.5 + 0.015), y, 0);
    btn.castShadow = true;
    btn.receiveShadow = true;
    body.add(btn);
  };
  const rawBtnLayout = String(params.buttonLayout ?? 'auto') as 'auto' | 'split' | 'right-all';
  const effectiveBtnLayout =
    rawBtnLayout === 'auto'
      ? phoneStyle === 'visor-bar'
        ? 'visor-right'
        : phoneStyle === 'ultra-vertical' ||
            phoneStyle === 'circle-camera' ||
            phoneStyle === 'star-ring' ||
            phoneStyle === 'pura-triangle' ||
            phoneStyle === 'quad-square' ||
            phoneStyle === 'mate-octa'
          ? 'right-all'
          : 'split'
      : rawBtnLayout;
  if (effectiveBtnLayout === 'right-all') {
    // Unified right-edge volume rocker + lower power button
    addSideBtn(1, H * 0.18, 2.3);
    addSideBtn(1, H * 0.0, 1.35);
  } else if (effectiveBtnLayout === 'visor-right') {
    // Upper power button + lower volume rocker on right edge
    addSideBtn(1, H * 0.19, 1.25);
    addSideBtn(1, H * 0.04, 2.3);
  } else {
    addSideBtn(-1, H * 0.25, 0.72); // Action button
    addSideBtn(-1, H * 0.14, 1.25); // Vol +
    addSideBtn(-1, H * 0.03, 1.25); // Vol -
    addSideBtn(1, H * 0.12, 1.85); // Power button
  }

  // 8. Bottom stadium-rounded CNC USB-C port (with metallic contact tongue), speaker grille dots & optional stylus dock
  const usbPort = buildUsbCPortUnit(0.86, 0.27, m.frameMat, m.accentHaloMat);
  usbPort.rotation.x = Math.PI * 0.5;
  usbPort.position.set(0, -H * 0.5 - 0.003, 0);
  body.add(usbPort);
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1] as const) {
      if (phoneStyle === 'ultra-vertical' && s === -1 && i >= 2) continue;
      const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.025, 16), m.darkRecessMat);
      dot.position.set(s * (1.08 + i * 0.26), -H * 0.5 - 0.004, 0);
      body.add(dot);
    }
  }
  if (phoneStyle === 'ultra-vertical') {
    const stylusCap = new THREE.Mesh(makeRoundedScreenGeo(0.68, 0.32, 0.14, 14), m.darkRecessMat);
    stylusCap.rotation.x = Math.PI * 0.5;
    stylusCap.position.set(-W * 0.35, -H * 0.5 - 0.006, 0);
    body.add(stylusCap);
  }

  // Canonical neutral upright portrait orientation (front screen facing +Z); pose & landscape live cleanly on item.transform!
  const root = new THREE.Group();
  root.name = 'device-phone-root';
  root.add(body);

  return finalizeModel(root, t0, [
    { label: 'Design', value: phoneStyle },
    { label: 'Body', value: `${W.toFixed(1)}×${H.toFixed(1)}×${T.toFixed(2)} cm` },
    { label: 'Screen', value: screenFinish },
    { label: 'Finish', value: chassisKey },
  ]);
}

// =============================================================================
// 2. Pro Aluminum Tablet (`device-tablet` · 全面屏平板电脑)
// =============================================================================
function buildTablet(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();

  const chassisKey = String(params.chassisColor ?? 'space-black');
  const W = Math.max(16, Math.min(34, Number(params.width ?? 24.8)));
  const H = Math.max(12, Math.min(26, Number(params.height ?? 17.8)));
  const T = Math.max(0.42, Math.min(0.95, Number(params.thickness ?? 0.58)));
  const tiltAngle = Math.max(20, Math.min(88, Number(params.tiltAngle ?? 72)));
  const showStand = Boolean(params.showStand);
  const screenFinish = String(params.screenFinish ?? 'glossy') as ScreenFinishMode;
  const screenBrightness = Number(params.screenBrightness ?? 0.85);
  const screenGloss = Number(params.screenGloss ?? 0.9);

  const m = createDeviceMaterials(chassisKey, mats.deviceScreen, screenBrightness, screenGloss, screenFinish, mats);
  const cornerR = 1.05;

  const body = new THREE.Group();
  body.name = 'tablet-body';

  // CNC flat-edge unibody aluminum shell
  const frameMesh = new THREE.Mesh(makeRoundedExtrude(W, H, T, cornerR, 0.06, 0.06, 24), m.frameMat);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  body.add(frameMesh);

  // Front glass bezel + rounded LCD/OLED screen
  const bezelW = W - 0.14;
  const bezelH = H - 0.14;
  const bezelMesh = new THREE.Mesh(makeRoundedScreenGeo(bezelW, bezelH, cornerR - 0.06, 24), m.bezelBlackMat);
  bezelMesh.position.z = T * 0.5 + 0.005;
  body.add(bezelMesh);

  const border = 0.68;
  const scrW = bezelW - border * 2;
  const scrH = bezelH - border * 2;
  const screenMesh = new THREE.Mesh(makeRoundedScreenGeo(scrW, scrH, Math.max(0.2, cornerR - border), 24), m.screenMat);
  screenMesh.name = 'deviceScreen';
  screenMesh.position.z = T * 0.5 + 0.012;
  body.add(screenMesh);

  // Subtle front landscape webcam lens centered on top bezel
  const frontCam = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), m.lensGlassMat);
  frontCam.position.set(0, H * 0.5 - border * 0.55, T * 0.5 + 0.018);
  body.add(frontCam);

  // Rear satin aluminum backplate + dual-lens camera island + 3-pin magnetic Smart Connector
  const backPlate = new THREE.Mesh(makeRoundedScreenGeo(bezelW, bezelH, cornerR - 0.06, 24), m.backGlassMat);
  backPlate.rotation.y = Math.PI;
  backPlate.position.z = -T * 0.5 - 0.005;
  body.add(backPlate);

  const islandSize = 2.6;
  const islandX = -W * 0.5 + islandSize * 0.5 + 0.85;
  const islandY = H * 0.5 - islandSize * 0.5 - 0.85;
  const islandMesh = new THREE.Mesh(
    makeRoundedExtrude(islandSize, islandSize, 0.12, 0.58, 0.03, 0.03, 16),
    m.frameMat,
  );
  islandMesh.position.set(islandX, islandY, -T * 0.5 - 0.06);
  body.add(islandMesh);

  for (const dy of [0.55, -0.55]) {
    const lens = buildCameraLensUnit(0.48, 0.14, m.frameMat, m.darkRecessMat, m.lensGlassMat);
    lens.position.set(islandX - 0.48, islandY + dy, -T * 0.5 - 0.12);
    body.add(lens);
  }

  for (const dx of [-0.55, 0, 0.55]) {
    const pin = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), m.frameMat);
    pin.rotation.y = Math.PI;
    pin.position.set(dx, -H * 0.5 + 1.25, -T * 0.5 - 0.009);
    body.add(pin);
  }

  // Top magnetic stylus charging strip + rounded volume buttons
  const magStrip = new THREE.Mesh(makeRoundedScreenGeo(4.6, T * 0.42, T * 0.21, 14), m.darkRecessMat);
  magStrip.rotation.x = -Math.PI * 0.5;
  magStrip.position.set(0, H * 0.5 + 0.006, 0);
  body.add(magStrip);
  for (const ox of [-W * 0.34, -W * 0.25]) {
    const vBtn = new THREE.Mesh(buildSideButtonGeo(1.05, Math.max(0.18, T * 0.36), 0.12), m.frameMat);
    vBtn.rotation.order = 'YXZ';
    vBtn.rotation.x = -Math.PI * 0.5;
    vBtn.rotation.z = Math.PI * 0.5;
    vBtn.position.set(ox, H * 0.5 + 0.01, 0);
    vBtn.castShadow = true;
    body.add(vBtn);
  }

  // Stadium-rounded CNC USB-C port on right edge
  const usbC = buildUsbCPortUnit(0.86, 0.25, m.frameMat, m.accentHaloMat);
  usbC.rotation.order = 'YXZ';
  usbC.rotation.y = Math.PI * 0.5;
  usbC.rotation.z = Math.PI * 0.5;
  usbC.position.set(W * 0.5 + 0.003, 0, 0);
  body.add(usbC);

  // Canonical neutral upright landscape tablet (front +Z); when Aluminum Display Stand is toggled ON,
  // tablet rests on its magnetic hinge above a horizontal desk foot; otherwise pose & rotation live on item.transform!
  const root = new THREE.Group();
  root.name = 'device-tablet-root';

  if (showStand) {
    const tiltRad = THREE.MathUtils.degToRad(90 - tiltAngle);
    const tilted = new THREE.Group();
    tilted.add(body);
    tilted.rotation.x = -tiltRad;
    root.add(tilted);

    const stand = new THREE.Group();
    const standW = Math.min(11.5, W * 0.46);
    const footY = -H * 0.5 - 1.1;
    const foot = new THREE.Mesh(makeRoundedExtrude(standW, 9.6, 0.3, 0.7, 0.04, 0.04, 16), m.frameMat);
    foot.rotation.x = Math.PI * 0.5;
    foot.position.set(0, footY, -2.0);
    foot.castShadow = true;
    foot.receiveShadow = true;
    stand.add(foot);

    const armH = Math.abs(footY) + 0.4;
    const arm = new THREE.Mesh(makeRoundedExtrude(standW * 0.44, armH, 0.34, 0.32, 0.04, 0.04, 14), m.frameMat);
    arm.position.set(0, footY + armH * 0.5, -2.75);
    arm.rotation.x = THREE.MathUtils.degToRad(13);
    arm.castShadow = true;
    stand.add(arm);

    const hub = new THREE.Mesh(makeRoundedExtrude(standW * 0.48, 2.2, 1.85, 0.3, 0.04, 0.04, 12), m.frameMat);
    hub.position.set(0, 0.15, -1.1 - Math.cos(tiltRad) * (T * 0.5));
    hub.rotation.x = -tiltRad;
    hub.castShadow = true;
    stand.add(hub);
    root.add(stand);
  } else {
    root.add(body);
  }

  return finalizeModel(root, t0, [
    { label: 'Body', value: `${W.toFixed(1)}×${H.toFixed(1)}×${T.toFixed(2)} cm` },
    { label: 'Finish', value: chassisKey },
    { label: 'Screen', value: screenFinish },
  ]);
}

// =============================================================================
// 3. Slim Aluminum Laptop (`device-laptop` · 轻薄铝合金笔记本)
// =============================================================================
function buildLaptop(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();

  const chassisKey = String(params.chassisColor ?? 'silver');
  const W = Math.max(24, Math.min(40, Number(params.width ?? 31.2)));
  const D = Math.max(16, Math.min(28, Number(params.depth ?? 21.8)));
  const baseT = Math.max(0.7, Math.min(1.8, Number(params.baseThickness ?? 1.05)));
  const lidAngle = Math.max(0, Math.min(145, Number(params.lidAngle ?? 108)));
  const showCameraNotch = params.showCameraNotch !== false;
  const screenFinish = String(params.screenFinish ?? 'glossy') as ScreenFinishMode;
  const screenBrightness = Number(params.screenBrightness ?? 0.88);
  const screenGloss = Number(params.screenGloss ?? 0.9);

  const m = createDeviceMaterials(chassisKey, mats.deviceScreen, screenBrightness, screenGloss, screenFinish, mats);
  const cornerR = 1.05;
  const footH = 0.16;

  const root = new THREE.Group();
  root.name = 'device-laptop-root';

  // 1. CNC Aluminum Unibody Base Deck (sitting on 4 rubber feet pads)
  const deckGeo = makeRoundedExtrude(W, D, baseT, cornerR, 0.08, 0.08, 24);
  deckGeo.rotateX(Math.PI * 0.5);
  const deckMesh = new THREE.Mesh(deckGeo, m.frameMat);
  deckMesh.position.set(0, footH + baseT * 0.5, 0);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  root.add(deckMesh);

  // 4 matte rubber feet on underside
  const footGeo = new THREE.CylinderGeometry(0.85, 0.95, footH, 20);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const f = new THREE.Mesh(footGeo, m.darkRecessMat);
      f.position.set(sx * (W * 0.5 - 2.6), footH * 0.5, sz * (D * 0.5 - 2.4));
      f.castShadow = true;
      root.add(f);
    }
  }

  // Front rounded thumb-opening scoop notch
  const scoop = new THREE.Mesh(makeRoundedExtrude(5.6, 0.24, 0.42, 0.11, 0.03, 0.03, 12), m.darkRecessMat);
  scoop.position.set(0, footH + baseT - 0.12, D * 0.5 - 0.14);
  root.add(scoop);

  // Recessed Matte Keyboard Well + 75+ Individual Chiclet Keycaps (1 draw call!)
  const kbW = W * 0.82;
  const kbD = D * 0.46;
  const kbZ = -D * 0.12;
  const deckTopY = footH + baseT;

  const kbWell = new THREE.Mesh(makeRoundedScreenGeo(kbW + 0.65, kbD + 0.55, 0.35, 16), m.darkRecessMat);
  kbWell.rotation.x = -Math.PI * 0.5;
  kbWell.position.set(0, deckTopY + 0.008, kbZ);
  root.add(kbWell);

  const keycapsMesh = new THREE.Mesh(buildLaptopKeyboardGeo(kbW, kbD), m.keycapMat);
  keycapsMesh.position.set(0, deckTopY + 0.01, kbZ);
  keycapsMesh.castShadow = true;
  keycapsMesh.receiveShadow = true;
  root.add(keycapsMesh);

  // Left & Right Subtle Speaker Perforation Strips flanking keyboard
  for (const s of [-1, 1] as const) {
    const spk = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.052, kbD * 0.92), m.darkRecessMat);
    spk.rotation.x = -Math.PI * 0.5;
    spk.position.set(s * (kbW * 0.5 + W * 0.05), deckTopY + 0.007, kbZ);
    root.add(spk);
  }

  // Large Recessed Glass Force Trackpad centered in palm rest
  const tpW = W * 0.38;
  const tpD = D * 0.31;
  const tpZ = D * 0.295;
  const tpRim = new THREE.Mesh(makeRoundedScreenGeo(tpW + 0.12, tpD + 0.12, 0.42, 16), m.darkRecessMat);
  tpRim.rotation.x = -Math.PI * 0.5;
  tpRim.position.set(0, deckTopY + 0.005, tpZ);
  root.add(tpRim);
  const tpSurface = new THREE.Mesh(makeRoundedScreenGeo(tpW, tpD, 0.38, 16), m.backGlassMat);
  tpSurface.rotation.x = -Math.PI * 0.5;
  tpSurface.position.set(0, deckTopY + 0.009, tpZ);
  root.add(tpSurface);

  // Side I/O Ports (stadium-rounded dual USB-C left, 3.5mm audio jack, stadium-rounded USB-C right)
  for (const pz of [-D * 0.3, -D * 0.19]) {
    const portL = buildUsbCPortUnit(0.86, 0.26, m.frameMat, m.accentHaloMat);
    portL.rotation.y = -Math.PI * 0.5;
    portL.position.set(-W * 0.5 - 0.003, footH + baseT * 0.52, pz);
    root.add(portL);
  }
  const audioJack = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 18), m.darkRecessMat);
  audioJack.rotation.z = Math.PI * 0.5;
  audioJack.position.set(-W * 0.5 - 0.004, footH + baseT * 0.52, -D * 0.09);
  root.add(audioJack);
  const portR = buildUsbCPortUnit(0.86, 0.26, m.frameMat, m.accentHaloMat);
  portR.rotation.y = Math.PI * 0.5;
  portR.position.set(W * 0.5 + 0.003, footH + baseT * 0.52, -D * 0.24);
  root.add(portR);

  // 2. Dark Anodized Clutch Hinge Barrel
  const hingeZ = -D * 0.5 + 0.55;
  const hingeW = W * 0.64;
  const hingeBar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, hingeW, 20), m.darkRecessMat);
  hingeBar.rotation.z = Math.PI * 0.5;
  hingeBar.position.set(0, deckTopY + 0.08, hingeZ);
  root.add(hingeBar);

  // 3. Hinged Display Lid pivoting accurately from 0° (closed flush) to 145° (wide open)
  const lidT = 0.4;
  const lidH = D - 0.45;
  const lidPivot = new THREE.Group();
  lidPivot.name = 'laptopLidPivot';
  lidPivot.position.set(0, deckTopY + lidT * 0.52, hingeZ);
  lidPivot.rotation.x = THREE.MathUtils.degToRad(90 - lidAngle);

  const lidShell = new THREE.Mesh(makeRoundedExtrude(W, lidH, lidT, cornerR, 0.05, 0.05, 24), m.frameMat);
  lidShell.position.set(0, lidH * 0.5, 0);
  lidShell.castShadow = true;
  lidShell.receiveShadow = true;
  lidPivot.add(lidShell);

  // Glossy black front glass panel
  const lidGlassW = W - 0.18;
  const lidGlassH = lidH - 0.18;
  const lidBezel = new THREE.Mesh(makeRoundedScreenGeo(lidGlassW, lidGlassH, cornerR - 0.08, 24), m.bezelBlackMat);
  lidBezel.position.set(0, lidH * 0.5, lidT * 0.5 + 0.006);
  lidPivot.add(lidBezel);

  // Slim-bezel rounded 16:10 display screen
  const sideBorder = 0.58;
  const topBorder = 0.58;
  const chinBorder = 1.05;
  const scrW = lidGlassW - sideBorder * 2;
  const scrH = lidGlassH - topBorder - chinBorder;
  const scrCenterY = lidH * 0.5 + (chinBorder - topBorder) * 0.5;
  const screenMesh = new THREE.Mesh(makeRoundedScreenGeo(scrW, scrH, 0.36, 20), m.screenMat);
  screenMesh.name = 'deviceScreen';
  screenMesh.position.set(0, scrCenterY, lidT * 0.5 + 0.013);
  lidPivot.add(screenMesh);

  // Subtle webcam notch or flush top-bezel webcam dot
  if (showCameraNotch) {
    const nW = 2.8;
    const nH = 0.52;
    const notch = new THREE.Mesh(makeRoundedScreenGeo(nW, nH, 0.16, 12), m.bezelBlackMat);
    notch.position.set(0, scrCenterY + scrH * 0.5 - nH * 0.42, lidT * 0.5 + 0.019);
    lidPivot.add(notch);
    const cam = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), m.lensGlassMat);
    cam.position.set(0, scrCenterY + scrH * 0.5 - nH * 0.42, lidT * 0.5 + 0.024);
    lidPivot.add(cam);
  } else {
    const cam = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), m.lensGlassMat);
    cam.position.set(0, lidH - topBorder * 0.55, lidT * 0.5 + 0.016);
    lidPivot.add(cam);
  }

  root.add(lidPivot);

  return finalizeModel(root, t0, [
    { label: 'Footprint', value: `${W.toFixed(1)}×${D.toFixed(1)} cm` },
    { label: 'Lid Angle', value: `${lidAngle.toFixed(0)}°` },
    { label: 'Finish', value: chassisKey },
    { label: 'Keycaps', value: '75+ 3D Chiclet' },
  ]);
}

// =============================================================================
// 4. Studio Desktop Display (`device-monitor` · 影棚桌面显示器)
// =============================================================================
function buildMonitor(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();

  const chassisKey = String(params.chassisColor ?? 'silver');
  const aspect = String(params.aspect ?? '16:9') as '16:9' | '16:10' | '21:9' | '3:2';
  const W = Math.max(22, Math.min(54, Number(params.width ?? 36.0)));
  const standHeight = Math.max(4.5, Math.min(15.0, Number(params.standHeight ?? 8.2)));
  const tiltAngle = Math.max(-10, Math.min(25, Number(params.tiltAngle ?? 5)));
  const screenFinish = String(params.screenFinish ?? 'glossy') as ScreenFinishMode;
  const screenBrightness = Number(params.screenBrightness ?? 0.88);
  const screenGloss = Number(params.screenGloss ?? 0.86);

  const aspectRatio = aspect === '21:9' ? 21 / 9 : aspect === '16:10' ? 16 / 10 : aspect === '3:2' ? 3 / 2 : 16 / 9;
  const H = W / aspectRatio;
  const panelT = 0.88;

  const m = createDeviceMaterials(chassisKey, mats.deviceScreen, screenBrightness, screenGloss, screenFinish, mats);

  const root = new THREE.Group();
  root.name = 'device-monitor-root';

  // 1. Solid Anodized Aluminum L-Stand Base & Tapered Neck
  const footW = Math.min(16, Math.max(10.5, W * 0.34));
  const footD = 10.2;
  const footT = 0.36;
  const foot = new THREE.Mesh(makeRoundedExtrude(footW, footD, footT, 0.7, 0.05, 0.05, 18), m.frameMat);
  foot.rotation.x = Math.PI * 0.5;
  foot.position.set(0, footT * 0.5, -1.2);
  foot.castShadow = true;
  foot.receiveShadow = true;
  root.add(foot);

  const hingeY = standHeight + H * 0.48;
  const neckH = Math.max(4.0, hingeY - footT - 0.3);
  const neckW = Math.min(5.8, footW * 0.44);
  const neckBevel = 0.05;
  const neckShape = makeRoundedRectShape(neckW - neckBevel * 2, neckH - neckBevel * 2, 0.3);

  // True CNC pass-through oval cable management hole carved directly through the aluminum neck
  const holeW = neckW * 0.36;
  const holeH = Math.min(2.5, neckH * 0.24);
  const holeR = Math.min(holeW * 0.48, holeH * 0.48);
  const holeCy = -neckH * 0.5 + Math.min(3.5, neckH * 0.28);
  const holePath = new THREE.Path();
  holePath.moveTo(-holeW * 0.5 + holeR, holeCy - holeH * 0.5);
  holePath.absarc(-holeW * 0.5 + holeR, holeCy - holeH * 0.5 + holeR, holeR, Math.PI * 1.5, Math.PI, true);
  holePath.lineTo(-holeW * 0.5, holeCy + holeH * 0.5 - holeR);
  holePath.absarc(-holeW * 0.5 + holeR, holeCy + holeH * 0.5 - holeR, holeR, Math.PI, Math.PI * 0.5, true);
  holePath.lineTo(holeW * 0.5 - holeR, holeCy + holeH * 0.5);
  holePath.absarc(holeW * 0.5 - holeR, holeCy + holeH * 0.5 - holeR, holeR, Math.PI * 0.5, 0, true);
  holePath.lineTo(holeW * 0.5, holeCy - holeH * 0.5 + holeR);
  holePath.absarc(holeW * 0.5 - holeR, holeCy - holeH * 0.5 + holeR, holeR, 0, -Math.PI * 0.5, true);
  holePath.closePath();
  neckShape.holes.push(holePath);

  const neckGeo = new THREE.ExtrudeGeometry(neckShape, {
    depth: 0.36,
    bevelEnabled: true,
    bevelSize: neckBevel,
    bevelThickness: neckBevel,
    bevelSegments: 5,
    curveSegments: 18,
  });
  neckGeo.center();
  const neck = new THREE.Mesh(applyWeightedAutoSmoothNormals(neckGeo, 48), m.frameMat);
  neck.position.set(0, footT + neckH * 0.5, -2.5);
  neck.rotation.x = THREE.MathUtils.degToRad(9);
  neck.castShadow = true;
  neck.receiveShadow = true;
  root.add(neck);

  // Machined aluminum rear hinge bracket cleanly enveloping the top of the stand neck
  const bracket = new THREE.Mesh(makeRoundedExtrude(neckW * 0.88, 2.3, 2.25, 0.32, 0.05, 0.05, 14), m.frameMat);
  bracket.position.set(0, hingeY, -1.25);
  bracket.castShadow = true;
  root.add(bracket);

  // 2. Tiltable CNC Display Head
  const headPivot = new THREE.Group();
  headPivot.name = 'monitorHeadPivot';
  headPivot.position.set(0, hingeY, 0);
  headPivot.rotation.x = -THREE.MathUtils.degToRad(tiltAngle);

  const cornerR = 0.65;
  const chassis = new THREE.Mesh(makeRoundedExtrude(W, H, panelT, cornerR, 0.07, 0.07, 20), m.frameMat);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  headPivot.add(chassis);

  // Rear cooling vent slot along upper rear edge
  const vent = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, 0.18, 0.05), m.darkRecessMat);
  vent.position.set(0, H * 0.5 - 0.65, -panelT * 0.5 - 0.005);
  headPivot.add(vent);

  // Front edge-to-edge black glass bezel + screen
  const glassW = W - 0.16;
  const glassH = H - 0.16;
  const bezel = new THREE.Mesh(makeRoundedScreenGeo(glassW, glassH, cornerR - 0.06, 20), m.bezelBlackMat);
  bezel.position.z = panelT * 0.5 + 0.006;
  headPivot.add(bezel);

  const border = 0.72;
  const scrW = glassW - border * 2;
  const scrH = glassH - border * 2;
  const screenMesh = new THREE.Mesh(makeRoundedScreenGeo(scrW, scrH, 0.22, 16), m.screenMat);
  screenMesh.name = 'deviceScreen';
  screenMesh.position.z = panelT * 0.5 + 0.014;
  headPivot.add(screenMesh);

  // Built-in studio webcam dot centered on top bezel
  const webcam = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), m.lensGlassMat);
  webcam.position.set(0, H * 0.5 - border * 0.54, panelT * 0.5 + 0.018);
  headPivot.add(webcam);

  root.add(headPivot);

  return finalizeModel(root, t0, [
    { label: 'Display', value: `${W.toFixed(1)}×${H.toFixed(1)} cm (${aspect})` },
    { label: 'Tilt', value: `${tiltAngle > 0 ? '+' : ''}${tiltAngle.toFixed(0)}°` },
    { label: 'Finish', value: chassisKey },
  ]);
}

// =============================================================================
// Exported ModelSpecs
// =============================================================================
export const DEVICE_PHONE_SPEC: ModelSpec = {
  id: 'device-phone',
  category: 'media',
  name: 'Flagship Smartphone (现代旗舰手机)',
  pluginTag: 'Devices · Smartphone',
  defaultParams: () => ({
    phoneStyle: 'pro-tri',
    chassisColor: 'titanium',
    cutoutStyle: 'auto',
    screenShape: 'auto',
    cornerStyle: 'auto',
    cornerRadius: 1.15,
    bezelWidth: 0.26,
    buttonLayout: 'auto',
    width: 7.7,
    height: 16.0,
    thickness: 0.82,
    screenFinish: 'glossy',
    screenBrightness: 0.88,
    screenGloss: 0.92,
  }),
  controls: [
    {
      kind: 'action-row',
      key: 'quickPose',
      label: 'Quick Pose (一键摆放姿态)',
      group: 'Phone Style',
      buttons: [
        { action: 'pose:angled', label: 'Angled (斜立)' },
        { action: 'pose:upright', label: 'Upright (直立)' },
        { action: 'pose:flat', label: 'Flat (平放)' },
        { action: 'pose:back', label: 'Back (背面)' },
      ],
    },
    {
      kind: 'action-row',
      key: 'quickOrientation',
      label: 'Quick Orientation (横竖屏旋转)',
      group: 'Phone Style',
      buttons: [
        { action: 'orient:portrait', label: 'Portrait (竖屏)' },
        { action: 'orient:landscape', label: 'Landscape (横屏)' },
      ],
    },
    {
      kind: 'segmented',
      key: 'screenShape',
      label: 'Screen Glass Profile (屏幕玻璃形态)',
      group: 'Phone Style',
      options: [
        { value: 'auto', label: 'Auto (自动)' },
        { value: 'flat', label: 'Flat (纯直屏)' },
        { value: 'quad-curved', label: 'Quad-Curved (等深四微曲)' },
      ],
    },
    { kind: 'select', key: 'phoneStyle', label: 'Rear Camera Module (背部镜头模组)', group: 'Phone Style', options: PHONE_STYLE_OPTIONS },
    { kind: 'select', key: 'chassisColor', label: 'Metal Finish (机身金属色)', group: 'Phone Style', options: CHASSIS_COLOR_OPTIONS },
    {
      kind: 'select',
      key: 'cutoutStyle',
      label: 'Screen Cutout (前屏开孔)',
      group: 'Phone Style',
      options: [
        { value: 'auto', label: 'Auto by Model (随机型自动匹配)' },
        { value: 'pill', label: 'Dynamic Pill (胶囊灵动岛)' },
        { value: 'triple-punch', label: 'Triple Punch-Hole (居中三挖孔 ●●●)' },
        { value: 'punch', label: 'Center Punch-Hole (居中单挖孔)' },
        { value: 'notch', label: 'Classic Notch (经典刘海)' },
        { value: 'none', label: 'Pure Fullscreen (无孔全面屏)' },
      ],
    },
    {
      kind: 'select',
      key: 'cornerStyle',
      label: 'Corner Profile (机身圆角形态)',
      group: 'Phone Style',
      options: [
        { value: 'auto', label: 'Auto by Model (随机型自动匹配)' },
        { value: 'sharp', label: 'Sharp Square (硬朗商务直角)' },
        { value: 'standard', label: 'Classic Curved (经典微圆角)' },
        { value: 'rounded', label: 'Soft Pill-Round (大 R 圆润弧角)' },
        { value: 'custom', label: 'Custom Radius (自定义圆角滑条)' },
      ],
    },
    {
      kind: 'slider',
      key: 'cornerRadius',
      label: 'Corner Radius (自定义圆角半径)',
      min: 0.2,
      max: 1.9,
      step: 0.05,
      unit: 'cm',
      group: 'Phone Style',
      showIf: (p) => p.cornerStyle === 'custom',
    },
    {
      kind: 'select',
      key: 'buttonLayout',
      label: 'Side Buttons (侧边按键布局)',
      group: 'Phone Style',
      options: [
        { value: 'auto', label: 'Auto by Model (随机型自动)' },
        { value: 'split', label: 'Split Sides (左音量 / 右电源)' },
        { value: 'right-all', label: 'Unified Right (全右侧一体键)' },
      ],
    },
    { kind: 'slider', key: 'width', label: 'Width (宽度)', min: 6.0, max: 10.0, step: 0.1, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'height', label: 'Height (高度)', min: 12.0, max: 19.5, step: 0.1, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'thickness', label: 'Thickness (厚度)', min: 0.6, max: 1.15, step: 0.02, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'bezelWidth', label: 'Screen Bezel (屏幕黑边宽度)', min: 0.14, max: 0.55, step: 0.02, unit: 'cm', group: 'Dimensions' },
    { kind: 'select', key: 'screenFinish', label: 'Screen Coating (屏幕镀膜 / 防反光)', group: 'Display Glass', options: SCREEN_FINISH_OPTIONS },
    { kind: 'slider', key: 'screenBrightness', label: 'Screen Luminance (屏幕自发光亮度)', min: 0, max: 1.6, step: 0.05, group: 'Display Glass' },
    {
      kind: 'slider',
      key: 'screenGloss',
      label: 'Glass Reflection (玻璃反光强度)',
      min: 0,
      max: 1,
      step: 0.05,
      group: 'Display Glass',
      showIf: (p) => (p.screenFinish ?? 'glossy') === 'glossy',
    },
  ],
  build: buildPhone,
};

export const DEVICE_TABLET_SPEC: ModelSpec = {
  id: 'device-tablet',
  category: 'media',
  name: 'Pro Aluminum Tablet (全面屏平板电脑)',
  pluginTag: 'Devices · Tablet',
  defaultParams: () => ({
    chassisColor: 'space-black',
    width: 24.8,
    height: 17.8,
    thickness: 0.58,
    tiltAngle: 72,
    showStand: false,
    screenFinish: 'glossy',
    screenBrightness: 0.88,
    screenGloss: 0.9,
  }),
  controls: [
    {
      kind: 'action-row',
      key: 'quickPose',
      label: 'Quick Pose (一键摆放姿态)',
      group: 'Tablet Style',
      buttons: [
        { action: 'pose:angled', label: 'Angled (斜立)' },
        { action: 'pose:upright', label: 'Upright (直立)' },
        { action: 'pose:flat', label: 'Flat (平放)' },
        { action: 'pose:back', label: 'Back (背面)' },
      ],
    },
    {
      kind: 'action-row',
      key: 'quickOrientation',
      label: 'Quick Orientation (横竖屏旋转)',
      group: 'Tablet Style',
      buttons: [
        { action: 'orient:landscape', label: 'Landscape (横屏)' },
        { action: 'orient:portrait', label: 'Portrait (竖屏)' },
      ],
    },
    { kind: 'select', key: 'chassisColor', label: 'Metal Finish (机身金属色)', group: 'Tablet Style', options: CHASSIS_COLOR_OPTIONS },
    {
      kind: 'checkbox',
      key: 'showStand',
      label: 'Aluminum Display Stand (铝合金桌架)',
      group: 'Tablet Style',
    },
    { kind: 'slider', key: 'width', label: 'Width (宽度)', min: 16.0, max: 33.0, step: 0.2, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'height', label: 'Height (高度)', min: 12.0, max: 25.0, step: 0.2, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'thickness', label: 'Thickness (厚度)', min: 0.45, max: 0.9, step: 0.02, unit: 'cm', group: 'Dimensions' },
    {
      kind: 'slider',
      key: 'tiltAngle',
      label: 'Stand Tilt Angle (桌架倾角)',
      min: 35,
      max: 86,
      step: 1,
      unit: '°',
      group: 'Dimensions',
      showIf: (p) => Boolean(p.showStand),
    },
    { kind: 'select', key: 'screenFinish', label: 'Screen Coating (屏幕镀膜 / 防反光)', group: 'Display Glass', options: SCREEN_FINISH_OPTIONS },
    { kind: 'slider', key: 'screenBrightness', label: 'Screen Luminance (屏幕自发光亮度)', min: 0, max: 1.6, step: 0.05, group: 'Display Glass' },
    {
      kind: 'slider',
      key: 'screenGloss',
      label: 'Glass Reflection (玻璃反光强度)',
      min: 0,
      max: 1,
      step: 0.05,
      group: 'Display Glass',
      showIf: (p) => (p.screenFinish ?? 'glossy') === 'glossy',
    },
  ],
  build: buildTablet,
};

export const DEVICE_LAPTOP_SPEC: ModelSpec = {
  id: 'device-laptop',
  category: 'media',
  name: 'Slim Aluminum Laptop (轻薄铝合金笔记本)',
  pluginTag: 'Devices · Laptop',
  defaultParams: () => ({
    chassisColor: 'silver',
    lidAngle: 108,
    width: 31.2,
    depth: 21.8,
    baseThickness: 1.05,
    showCameraNotch: true,
    screenFinish: 'glossy',
    screenBrightness: 0.88,
    screenGloss: 0.9,
  }),
  controls: [
    { kind: 'select', key: 'chassisColor', label: 'Metal Finish (机身金属色)', group: 'Laptop Style', options: CHASSIS_COLOR_OPTIONS },
    { kind: 'slider', key: 'lidAngle', label: 'Lid Open Angle (屏幕开合角)', min: 0, max: 145, step: 1, unit: '°', group: 'Laptop Style' },
    { kind: 'checkbox', key: 'showCameraNotch', label: 'Top Camera Notch (顶部摄像头刘海)', group: 'Laptop Style' },
    { kind: 'slider', key: 'width', label: 'Width (机身宽度)', min: 24.0, max: 39.0, step: 0.2, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'depth', label: 'Depth (机身纵深)', min: 16.5, max: 27.0, step: 0.2, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'baseThickness', label: 'Base Thickness (机身厚度)', min: 0.72, max: 1.7, step: 0.04, unit: 'cm', group: 'Dimensions' },
    { kind: 'select', key: 'screenFinish', label: 'Screen Coating (屏幕镀膜 / 防反光)', group: 'Display Glass', options: SCREEN_FINISH_OPTIONS },
    { kind: 'slider', key: 'screenBrightness', label: 'Screen Luminance (屏幕自发光亮度)', min: 0, max: 1.6, step: 0.05, group: 'Display Glass' },
    {
      kind: 'slider',
      key: 'screenGloss',
      label: 'Glass Reflection (玻璃反光强度)',
      min: 0,
      max: 1,
      step: 0.05,
      group: 'Display Glass',
      showIf: (p) => (p.screenFinish ?? 'glossy') === 'glossy',
    },
  ],
  build: buildLaptop,
};

export const DEVICE_MONITOR_SPEC: ModelSpec = {
  id: 'device-monitor',
  category: 'media',
  name: 'Studio Desktop Display (影棚桌面显示器)',
  pluginTag: 'Devices · Monitor',
  defaultParams: () => ({
    chassisColor: 'silver',
    aspect: '16:9',
    width: 36.0,
    standHeight: 8.2,
    tiltAngle: 5,
    screenFinish: 'glossy',
    screenBrightness: 0.88,
    screenGloss: 0.86,
  }),
  controls: [
    { kind: 'select', key: 'chassisColor', label: 'Metal Finish (机身金属色)', group: 'Display Style', options: CHASSIS_COLOR_OPTIONS },
    {
      kind: 'select',
      key: 'aspect',
      label: 'Aspect Ratio (屏幕比例)',
      group: 'Display Style',
      options: [
        { value: '16:9', label: '16:9 Widescreen (经典宽屏)' },
        { value: '16:10', label: '16:10 Creator (专业创作屏)' },
        { value: '21:9', label: '21:9 Ultrawide (超宽带鱼屏)' },
        { value: '3:2', label: '3:2 Studio (设计师方屏)' },
      ],
    },
    { kind: 'slider', key: 'width', label: 'Screen Width (屏幕宽度)', min: 22.0, max: 52.0, step: 0.5, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'standHeight', label: 'Stand Height (支架高度)', min: 4.5, max: 14.0, step: 0.2, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'tiltAngle', label: 'Screen Tilt (屏幕俯仰角)', min: -10, max: 25, step: 1, unit: '°', group: 'Dimensions' },
    { kind: 'select', key: 'screenFinish', label: 'Screen Coating (屏幕镀膜 / 防反光)', group: 'Display Glass', options: SCREEN_FINISH_OPTIONS },
    { kind: 'slider', key: 'screenBrightness', label: 'Screen Luminance (屏幕自发光亮度)', min: 0, max: 1.6, step: 0.05, group: 'Display Glass' },
    {
      kind: 'slider',
      key: 'screenGloss',
      label: 'Glass Reflection (玻璃反光强度)',
      min: 0,
      max: 1,
      step: 0.05,
      group: 'Display Glass',
      showIf: (p) => (p.screenFinish ?? 'glossy') === 'glossy',
    },
  ],
  build: buildMonitor,
};

export const DEVICE_MODEL_SPECS: ModelSpec[] = [
  DEVICE_PHONE_SPEC,
  DEVICE_TABLET_SPEC,
  DEVICE_LAPTOP_SPEC,
  DEVICE_MONITOR_SPEC,
];
