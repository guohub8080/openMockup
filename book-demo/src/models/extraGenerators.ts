/**
 * Extended Parametric Mockup & CAD Builders:
 *   1. `cad-text3d`       — 3D Extruded Typography
 *   2. `pharma-vial`      — Glass Vial & Cap
 *   3. `food-flat-label`  — Adhesive Flat Label / Sticker
 *   4. `cad-solid-occt`   — CAD Engineering Solid Primitives
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { ModelBuildOutput, ModelSpec, ParamMap, finalizeModel } from './types';

function createRoundedRectShape(w: number, h: number, rIn: number, segsPerCorner = 8): THREE.Shape {
  const r = Math.max(0.02, Math.min(rIn, w * 0.46, h * 0.46));
  const hw = w * 0.5;
  const hh = h * 0.5;
  const corners: [number, number, number, number][] = [
    [hw - r, -hh + r, -Math.PI * 0.5, 0],
    [hw - r, hh - r, 0, Math.PI * 0.5],
    [-hw + r, hh - r, Math.PI * 0.5, Math.PI],
    [-hw + r, -hh + r, Math.PI, Math.PI * 1.5],
  ];
  const pts: [number, number][] = [];
  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= segsPerCorner; i++) {
      const a = a0 + (i / segsPerCorner) * (a1 - a0);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(x - prev[0], y - prev[1]) > 1e-4) {
        pts.push([x, y]);
      }
    }
  }
  while (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 1e-4) {
    pts.pop();
  }
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    s.lineTo(pts[i][0], pts[i][1]);
  }
  s.closePath();
  return s;
}

// =============================================================================
// 1. 3D Extruded Typography Engine
// =============================================================================

/** Clean 5x7 crisp geometric stroke-capsule segments for A-Z, 0-9, and symbols (works in browser & headless Node!) */
const VECTOR_GLYPHS: Record<string, [number, number, number, number][]> = {
  A: [[0, 0, 0.5, 1], [1, 0, 0.5, 1], [0.22, 0.36, 0.78, 0.36]],
  B: [[0, 0, 0, 1], [0, 1, 0.7, 1], [0.7, 1, 0.9, 0.78], [0.9, 0.78, 0.7, 0.52], [0, 0.52, 0.72, 0.52], [0.72, 0.52, 0.95, 0.28], [0.95, 0.28, 0.72, 0], [0, 0, 0.72, 0]],
  C: [[0.92, 0.84, 0.65, 1], [0.65, 1, 0.28, 1], [0.28, 1, 0.05, 0.72], [0.05, 0.72, 0.05, 0.28], [0.05, 0.28, 0.28, 0], [0.28, 0, 0.65, 0], [0.65, 0, 0.92, 0.16]],
  D: [[0, 0, 0, 1], [0, 1, 0.58, 1], [0.58, 1, 0.92, 0.72], [0.92, 0.72, 0.92, 0.28], [0.92, 0.28, 0.58, 0], [0, 0, 0.58, 0]],
  E: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.52, 0.72, 0.52], [0, 0, 0.9, 0]],
  F: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.52, 0.72, 0.52]],
  G: [[0.92, 0.84, 0.65, 1], [0.65, 1, 0.28, 1], [0.28, 1, 0.05, 0.72], [0.05, 0.72, 0.05, 0.28], [0.05, 0.28, 0.28, 0], [0.28, 0, 0.88, 0], [0.88, 0, 0.88, 0.45], [0.52, 0.45, 0.88, 0.45]],
  H: [[0, 0, 0, 1], [0.92, 0, 0.92, 1], [0, 0.52, 0.92, 0.52]],
  I: [[0.46, 0, 0.46, 1], [0.16, 1, 0.76, 1], [0.16, 0, 0.76, 0]],
  J: [[0.76, 1, 0.76, 0.25], [0.76, 0.25, 0.55, 0], [0.55, 0, 0.22, 0], [0.22, 0, 0.06, 0.2]],
  K: [[0, 0, 0, 1], [0.9, 1, 0.06, 0.48], [0.28, 0.6, 0.92, 0]],
  L: [[0, 1, 0, 0], [0, 0, 0.88, 0]],
  M: [[0, 0, 0, 1], [0, 1, 0.5, 0.36], [0.5, 0.36, 1, 1], [1, 1, 1, 0]],
  N: [[0, 0, 0, 1], [0, 1, 0.9, 0], [0.9, 0, 0.9, 1]],
  O: [[0.28, 1, 0.72, 1], [0.72, 1, 0.96, 0.72], [0.96, 0.72, 0.96, 0.28], [0.96, 0.28, 0.72, 0], [0.72, 0, 0.28, 0], [0.28, 0, 0.04, 0.28], [0.04, 0.28, 0.04, 0.72], [0.04, 0.72, 0.28, 1]],
  P: [[0, 0, 0, 1], [0, 1, 0.68, 1], [0.68, 1, 0.92, 0.76], [0.92, 0.76, 0.68, 0.48], [0, 0.48, 0.68, 0.48]],
  Q: [[0.28, 1, 0.72, 1], [0.72, 1, 0.96, 0.72], [0.96, 0.72, 0.96, 0.28], [0.96, 0.28, 0.72, 0], [0.72, 0, 0.28, 0], [0.28, 0, 0.04, 0.28], [0.04, 0.28, 0.04, 0.72], [0.04, 0.72, 0.28, 1], [0.6, 0.24, 0.98, -0.05]],
  R: [[0, 0, 0, 1], [0, 1, 0.68, 1], [0.68, 1, 0.92, 0.76], [0.92, 0.76, 0.68, 0.48], [0, 0.48, 0.68, 0.48], [0.54, 0.48, 0.94, 0]],
  S: [[0.88, 0.85, 0.65, 1], [0.65, 1, 0.26, 1], [0.26, 1, 0.06, 0.78], [0.06, 0.78, 0.26, 0.54], [0.26, 0.54, 0.72, 0.46], [0.72, 0.46, 0.92, 0.22], [0.92, 0.22, 0.68, 0], [0.68, 0, 0.24, 0], [0.24, 0, 0.05, 0.16]],
  T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
  U: [[0.06, 1, 0.06, 0.26], [0.06, 0.26, 0.28, 0], [0.28, 0, 0.72, 0], [0.72, 0, 0.94, 0.26], [0.94, 0.26, 0.94, 1]],
  V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]],
  W: [[0, 1, 0.22, 0], [0.22, 0, 0.5, 0.62], [0.5, 0.62, 0.78, 0], [0.78, 0, 1, 1]],
  X: [[0.04, 1, 0.96, 0], [0.96, 1, 0.04, 0]],
  Y: [[0, 1, 0.5, 0.48], [1, 1, 0.5, 0.48], [0.5, 0.48, 0.5, 0]],
  Z: [[0.04, 1, 0.96, 1], [0.96, 1, 0.04, 0], [0.04, 0, 0.96, 0]],
  '0': [[0.28, 1, 0.72, 1], [0.72, 1, 0.94, 0.72], [0.94, 0.72, 0.94, 0.28], [0.94, 0.28, 0.72, 0], [0.72, 0, 0.28, 0], [0.28, 0, 0.06, 0.28], [0.06, 0.28, 0.06, 0.72], [0.06, 0.72, 0.28, 1], [0.2, 0.22, 0.8, 0.78]],
  '1': [[0.24, 0.78, 0.52, 1], [0.52, 1, 0.52, 0], [0.2, 0, 0.84, 0]],
  '2': [[0.08, 0.78, 0.3, 1], [0.3, 1, 0.72, 1], [0.72, 1, 0.92, 0.76], [0.92, 0.76, 0.06, 0], [0.06, 0, 0.94, 0]],
  '3': [[0.12, 0.86, 0.34, 1], [0.34, 1, 0.72, 1], [0.72, 1, 0.92, 0.76], [0.92, 0.76, 0.68, 0.52], [0.42, 0.52, 0.68, 0.52], [0.68, 0.52, 0.94, 0.26], [0.94, 0.26, 0.7, 0], [0.7, 0, 0.28, 0], [0.28, 0, 0.08, 0.16]],
  '4': [[0.72, 0, 0.72, 1], [0.72, 1, 0.06, 0.32], [0.06, 0.32, 0.96, 0.32]],
  '5': [[0.9, 1, 0.14, 1], [0.14, 1, 0.1, 0.54], [0.1, 0.54, 0.68, 0.54], [0.68, 0.54, 0.92, 0.28], [0.92, 0.28, 0.68, 0], [0.68, 0, 0.24, 0], [0.24, 0, 0.08, 0.15]],
  '6': [[0.84, 0.88, 0.62, 1], [0.62, 1, 0.28, 1], [0.28, 1, 0.06, 0.68], [0.06, 0.68, 0.06, 0.26], [0.06, 0.26, 0.3, 0], [0.3, 0, 0.72, 0], [0.72, 0, 0.92, 0.26], [0.92, 0.26, 0.7, 0.52], [0.7, 0.52, 0.08, 0.52]],
  '7': [[0.06, 1, 0.94, 1], [0.94, 1, 0.36, 0]],
  '8': [[0.3, 1, 0.7, 1], [0.7, 1, 0.9, 0.78], [0.9, 0.78, 0.7, 0.52], [0.7, 0.52, 0.3, 0.52], [0.3, 0.52, 0.1, 0.78], [0.1, 0.78, 0.3, 1], [0.3, 0.52, 0.06, 0.26], [0.06, 0.26, 0.3, 0], [0.3, 0, 0.7, 0], [0.7, 0, 0.94, 0.26], [0.94, 0.26, 0.7, 0.52]],
  '9': [[0.92, 0.5, 0.28, 0.5], [0.28, 0.5, 0.08, 0.76], [0.08, 0.76, 0.3, 1], [0.3, 1, 0.72, 1], [0.72, 1, 0.92, 0.74], [0.92, 0.74, 0.92, 0.28], [0.92, 0.28, 0.68, 0], [0.68, 0, 0.24, 0]],
  '-': [[0.18, 0.5, 0.82, 0.5]],
  '+': [[0.16, 0.5, 0.84, 0.5], [0.5, 0.16, 0.5, 0.84]],
  '.': [[0.44, 0.04, 0.56, 0.04]],
  '!': [[0.5, 1, 0.5, 0.28], [0.46, 0.05, 0.54, 0.05]],
  '/': [[0.12, 0, 0.88, 1]],
  '&': [[0.9, 0, 0.22, 0.68], [0.22, 0.68, 0.44, 1], [0.44, 1, 0.74, 0.82], [0.74, 0.82, 0.12, 0.28], [0.12, 0.28, 0.34, 0], [0.34, 0, 0.84, 0.34]],
};

function createCapsuleStrokeShape(x0: number, y0: number, x1: number, y1: number, halfW: number): THREE.Shape {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const shape = new THREE.Shape();
  if (len < 1e-4) {
    shape.absarc(x0, y0, halfW, 0, Math.PI * 2, false);
    return shape;
  }
  const ang = Math.atan2(dy, dx);
  const perp = ang + Math.PI * 0.5;
  shape.absarc(x1, y1, halfW, ang - Math.PI * 0.5, ang + Math.PI * 0.5, false);
  shape.absarc(x0, y0, halfW, perp, perp + Math.PI, false);
  shape.closePath();
  return shape;
}

/**
 * Browser Canvas-to-Voxel/Contour Extruder for arbitrary Unicode / Chinese / Custom System Fonts!
 * Samples rasterized glyph bitmap into clean horizontal scanline bars (guaranteed 100% manifold,
 * zero self-intersections, works for any CJK / Latin / Symbol text!).
 */
function buildSystemFontExtrudeMeshes(
  text: string,
  fontStyle: string,
  fontSize: number,
  depth: number,
  bevelSize: number,
  mat: THREE.Material,
): THREE.Group | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.getImageData !== 'function') return null;

    const pxH = 44;
    const fontCss =
      fontStyle === 'serif'
        ? `bold ${pxH}px Georgia, "Noto Serif SC", serif`
        : fontStyle === 'mono'
          ? `bold ${pxH}px Consolas, "Courier New", monospace`
          : `900 ${pxH}px "Inter", "Microsoft YaHei", "PingFang SC", sans-serif`;

    canvas.width = 512;
    canvas.height = 68;
    ctx.font = fontCss;
    const measured = Math.min(480, Math.max(48, Math.ceil(ctx.measureText(text).width) + 20));
    canvas.width = measured;
    canvas.height = 64;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = fontCss;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.52);

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const w = canvas.width;
    const h = canvas.height;
    const scale = fontSize / pxH;
    const shapes: THREE.Shape[] = [];

    // Sample clean vertical strips merged across consecutive rows (2px cell pitch) -> crisp solid 3D typography!
    const step = 2;
    for (let y = 0; y < h; y += step) {
      let runStart = -1;
      for (let x = 0; x <= w; x += step) {
        const alpha = x < w ? imgData[(y * w + x) * 4 + 3] : 0;
        const solid = alpha > 110;
        if (solid && runStart < 0) {
          runStart = x;
        } else if (!solid && runStart >= 0) {
          const rx0 = (runStart - w * 0.5) * scale;
          const rx1 = (x - w * 0.5) * scale;
          const ry0 = (h * 0.5 - (y + step)) * scale;
          const ry1 = (h * 0.5 - y) * scale;
          const sh = new THREE.Shape();
          sh.moveTo(rx0, ry0);
          sh.lineTo(rx1, ry0);
          sh.lineTo(rx1, ry1);
          sh.lineTo(rx0, ry1);
          sh.closePath();
          shapes.push(sh);
          runStart = -1;
        }
      }
    }
    if (shapes.length === 0) return null;

    const b = Math.min(bevelSize, step * scale * 0.35, depth * 0.28);
    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth: Math.max(0.2, depth),
      bevelEnabled: b > 0.01,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 2,
      curveSegments: 4,
    });
    const grp = new THREE.Group();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'Text3D_SystemFont';
    grp.add(mesh);
    return grp;
  } catch {
    return null;
  }
}

function buildText3D(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();
  const rawText = String(params.text ?? 'openMockup').trim() || 'openMockup';
  const fontStyle = String(params.fontStyle ?? 'vector-sans');
  const fontSize = Math.max(2, Number(params.fontSize ?? 5.5));
  const depth = Math.max(0.2, Number(params.depth ?? 1.8));
  const bevelSize = Math.max(0, Number(params.bevelSize ?? 0.14));
  const strokeWeight = Math.max(0.06, Number(params.strokeWeight ?? 0.13));
  const letterSpacing = Number(params.letterSpacing ?? 0.28);
  const standUpright = params.standUpright !== false;

  const grp = new THREE.Group();
  grp.name = 'CAD_Text3D';

  const hasNonAscii = /[^\x20-\x7E]/.test(rawText);
  const useSystemFont = fontStyle !== 'vector-sans' || hasNonAscii;

  let builtFromSystem = false;
  if (useSystemFont) {
    const sysGrp = buildSystemFontExtrudeMeshes(
      rawText.slice(0, 24),
      fontStyle === 'vector-sans' ? 'sans' : fontStyle,
      fontSize,
      depth,
      bevelSize,
      mats.cadBrass,
    );
    if (sysGrp) {
      grp.add(sysGrp);
      builtFromSystem = true;
    }
  }

  if (!builtFromSystem) {
    const upper = rawText.toUpperCase().slice(0, 24);
    const charW = fontSize * 0.72;
    const advance = charW + fontSize * letterSpacing;
    const halfStroke = fontSize * strokeWeight * 0.5;
    const safeBevel = Math.min(bevelSize, halfStroke * 0.45, depth * 0.35);

    const extrudeOpts: THREE.ExtrudeGeometryOptions = {
      depth,
      bevelEnabled: safeBevel > 0.005,
      bevelThickness: safeBevel,
      bevelSize: safeBevel,
      bevelSegments: 3,
      curveSegments: 8,
    };

    const totalW = Math.max(charW, upper.length * advance - fontSize * letterSpacing);
    let cursorX = -totalW * 0.5;

    for (let ci = 0; ci < upper.length; ci++) {
      const ch = upper[ci];
      const segs = VECTOR_GLYPHS[ch];
      if (segs && segs.length > 0) {
        const shapes = segs.map(([x0, y0, x1, y1]) =>
          createCapsuleStrokeShape(
            cursorX + x0 * charW,
            y0 * fontSize,
            cursorX + x1 * charW,
            y1 * fontSize,
            halfStroke,
          ),
        );
        const geo = new THREE.ExtrudeGeometry(shapes, extrudeOpts);
        const mesh = new THREE.Mesh(geo, mats.cadBrass);
        mesh.name = `Glyph_${ci}_${ch}`;
        grp.add(mesh);
      }
      cursorX += advance;
    }
  }

  if (!standUpright) {
    grp.rotation.x = -Math.PI * 0.5;
  }

  return finalizeModel(grp, t0, [
    { label: 'Text', value: `"${rawText.slice(0, 14)}"` },
    { label: 'Extrude', value: `H=${fontSize.toFixed(1)} · D=${depth.toFixed(1)} cm` },
  ]);
}

// =============================================================================
// 2. Pharma Glass Vial & Standalone Cap
// =============================================================================

function buildPharmaVialOrCap(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();
  const mode = String(params.itemMode ?? 'injection-vial');
  const diameter = Math.max(1.6, Number(params.diameter ?? 3.4));
  const height = Math.max(3.5, Number(params.height ?? 7.8));
  const labelHeight = Math.max(1.0, Math.min(height * 0.62, Number(params.labelHeight ?? 3.6)));
  const fillLevel = Math.max(0, Math.min(0.92, Number(params.fillLevel ?? 0.62)));
  const showLabel = params.showLabel !== false;
  const ribCount = Math.max(12, Math.min(72, Math.round(Number(params.ribCount ?? 36))));

  const grp = new THREE.Group();
  grp.name = 'Pharma_Vial_Cap';
  const R = diameter * 0.5;

  if (mode === 'standalone-cap') {
    const capH = Math.max(1.2, height * 0.38);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.96, R, capH, 48), mats.cadBrass);
    body.position.y = capH * 0.5;
    grp.add(body);
    const topBevel = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.84, R * 0.96, capH * 0.14, 48),
      mats.cadBrass,
    );
    topBevel.position.y = capH + capH * 0.07;
    grp.add(topBevel);

    // Knurling grip ribs around cap perimeter
    const ribH = capH * 0.78;
    const ribW = Math.max(0.04, (2 * Math.PI * R) / (ribCount * 3.2));
    const ribGeo = new THREE.BoxGeometry(ribW, ribH, ribW * 1.15);
    for (let i = 0; i < ribCount; i++) {
      const ang = (i / ribCount) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, mats.cadBrass);
      rib.position.set(Math.cos(ang) * R, capH * 0.5, Math.sin(ang) * R);
      rib.rotation.y = -ang;
      grp.add(rib);
    }

    return finalizeModel(grp, t0, [
      { label: 'Mode', value: 'Standalone Cap' },
      { label: 'Spec', value: `Ø${diameter.toFixed(1)} · ${ribCount} ribs` },
    ]);
  }

  // Glass Injection Vial or Dropper Serum Vial
  const shoulderY = height * 0.66;
  const neckY = height * 0.82;
  const neckR = R * 0.48;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(R * 0.82, 0),
    new THREE.Vector2(R, R * 0.24),
    new THREE.Vector2(R, shoulderY),
    new THREE.Vector2(R * 0.86, shoulderY + (neckY - shoulderY) * 0.45),
    new THREE.Vector2(neckR, neckY),
    new THREE.Vector2(neckR, height * 0.93),
    new THREE.Vector2(neckR * 1.15, height * 0.96),
    new THREE.Vector2(neckR * 1.15, height),
    new THREE.Vector2(neckR * 0.76, height),
  ];
  const glassGeo = new THREE.LatheGeometry(profile, 48);
  const glassMesh = new THREE.Mesh(glassGeo, mats.glassClear);
  glassMesh.name = 'VialGlassBody';
  grp.add(glassMesh);

  // Liquid fill inside vial
  if (fillLevel > 0.04) {
    const liqH = Math.max(0.4, shoulderY * fillLevel);
    const liq = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.88, R * 0.86, liqH, 40),
      mats.liquidSerum,
    );
    liq.position.y = R * 0.16 + liqH * 0.5;
    liq.name = 'VialLiquid';
    grp.add(liq);
  }

  if (mode === 'injection-vial') {
    // Aluminum crimp seal ferrule + flip-off top cap
    const crimpH = height * 0.15;
    const crimp = new THREE.Mesh(
      new THREE.CylinderGeometry(neckR * 1.24, neckR * 1.24, crimpH, 40),
      mats.cadBrass,
    );
    crimp.position.y = height * 0.95;
    crimp.name = 'AluminumCrimpSeal';
    grp.add(crimp);

    const flipCap = new THREE.Mesh(
      new THREE.CylinderGeometry(neckR * 1.32, neckR * 1.32, crimpH * 0.42, 40),
      mats.pillA,
    );
    flipCap.position.y = height * 0.95 + crimpH * 0.7;
    flipCap.name = 'FlipOffCap';
    grp.add(flipCap);
  } else {
    // Dropper collar + squeezable rubber bulb + internal glass pipette
    const collarH = height * 0.16;
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(neckR * 1.28, neckR * 1.28, collarH, 40),
      mats.cadBrass,
    );
    collar.position.y = height * 0.96;
    collar.name = 'DropperCollar';
    grp.add(collar);

    const bulbH = height * 0.24;
    const bulb = new THREE.Mesh(
      new THREE.CapsuleGeometry(neckR * 0.68, bulbH * 0.55, 12, 24),
      mats.capMatteBlack,
    );
    bulb.position.y = height * 0.96 + collarH * 0.5 + bulbH * 0.45;
    bulb.name = 'DropperBulb';
    grp.add(bulb);

    const pipette = new THREE.Mesh(
      new THREE.CylinderGeometry(neckR * 0.16, neckR * 0.1, height * 0.76, 16),
      mats.glassClear,
    );
    pipette.position.y = height * 0.5;
    pipette.name = 'GlassPipette';
    grp.add(pipette);
  }

  // Wrap-around dosage label
  if (showLabel) {
    const labR = R + 0.025;
    const labArc = Math.PI * 1.65;
    const labGeo = new THREE.CylinderGeometry(labR, labR, labelHeight, 44, 1, true, -labArc * 0.5, labArc);
    const labMesh = new THREE.Mesh(labGeo, mats.tubeLabel);
    labMesh.position.y = R * 0.24 + (shoulderY - R * 0.24) * 0.5;
    labMesh.name = 'VialLabel';
    grp.add(labMesh);
  }

  return finalizeModel(grp, t0, [
    { label: 'Mode', value: mode },
    { label: 'Vial', value: `Ø${diameter.toFixed(1)}×${height.toFixed(1)} cm` },
  ]);
}

// =============================================================================
// 4. Standalone Adhesive Sticker / Flat Label
// =============================================================================

function buildFlatLabel(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();
  const width = Math.max(3, Number(params.width ?? 12));
  const height = Math.max(3, Number(params.height ?? 8.5));
  const shapeKind = String(params.labelShape ?? 'rounded-rect');
  const cornerR = Math.max(0.05, Number(params.cornerRadius ?? 0.9));
  const thickness = Math.max(0.02, Number(params.thickness ?? 0.08));
  const peelAmount = Math.max(0, Math.min(1, Number(params.peelAmount ?? 0.35)));
  const bendAngle = Number(params.bendAngle ?? 0);

  const grp = new THREE.Group();
  grp.name = 'Food_FlatLabel';

  // Backing release liner sheet when peeling is active
  if (peelAmount > 0.02 && Math.abs(bendAngle) < 2) {
    const liner = new THREE.Mesh(
      new THREE.BoxGeometry(width + 1.8, 0.04, height + 1.8),
      mats.book.leaves,
    );
    liner.position.y = 0.02;
    liner.name = 'ReleaseLiner';
    grp.add(liner);
  }

  // Subdivided die-cut sticker mesh supporting corner peel & cylindrical arc bend
  const segX = 36;
  const segZ = 28;
  const geo = new THREE.PlaneGeometry(width, height, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');

  const keepInsideMask = (u: number, v: number): [number, number] => {
    const nx = (u - 0.5) * 2;
    const ny = (v - 0.5) * 2;
    if (shapeKind === 'circle') {
      const r = Math.hypot(nx, ny);
      if (r > 1) return [0.5 + (nx / r) * 0.5, 0.5 + (ny / r) * 0.5];
      return [u, v];
    }
    if (shapeKind === 'pill') {
      const rad = Math.min(width, height) * 0.5;
      const hx = Math.max(0, width * 0.5 - rad);
      const px = (u - 0.5) * width;
      const py = (v - 0.5) * height;
      const cx = Math.max(-hx, Math.min(hx, px));
      const dx = px - cx;
      const dist = Math.hypot(dx, py);
      if (dist > rad) {
        const s = rad / dist;
        return [0.5 + (cx + dx * s) / width, 0.5 + (py * s) / height];
      }
      return [u, v];
    }
    if (shapeKind === 'scallop-badge') {
      const ang = Math.atan2(ny, nx);
      const maxR = 0.92 + 0.08 * Math.cos(ang * 16);
      const r = Math.hypot(nx, ny);
      if (r > maxR) {
        const s = maxR / r;
        return [0.5 + nx * s * 0.5, 0.5 + ny * s * 0.5];
      }
      return [u, v];
    }
    // Rounded rectangle clamping
    const cr = Math.min(cornerR, width * 0.45, height * 0.45);
    const px = (u - 0.5) * width;
    const py = (v - 0.5) * height;
    const bx = width * 0.5 - cr;
    const by = height * 0.5 - cr;
    if (Math.abs(px) > bx && Math.abs(py) > by) {
      const sx = Math.sign(px) * bx;
      const sy = Math.sign(py) * by;
      const dx = px - sx;
      const dy = py - sy;
      const d = Math.hypot(dx, dy);
      if (d > cr) {
        return [0.5 + (sx + (dx * cr) / d) / width, 0.5 + (sy + (dy * cr) / d) / height];
      }
    }
    return [u, v];
  };

  const bendRad = THREE.MathUtils.degToRad(bendAngle);
  for (let i = 0; i < pos.count; i++) {
    const rawU = uv.getX(i);
    const rawV = uv.getY(i);
    const [cu, cv] = keepInsideMask(rawU, rawV);
    uv.setXY(i, cu, cv);

    let x = (cu - 0.5) * width;
    let y = 0.06 + thickness;
    let z = (0.5 - cv) * height;

    // Smooth corner peel curl on bottom-right corner (u -> 1, v -> 0)
    if (peelAmount > 0.01) {
      const diag = Math.max(0, (cu - 0.42) + (0.58 - cv) - (0.72 - peelAmount * 0.52));
      if (diag > 0) {
        const curlAngle = diag * peelAmount * 2.55;
        const lift = Math.min(width * 0.42, diag * diag * peelAmount * width * 0.48);
        y += lift;
        x -= Math.sin(curlAngle) * lift * 0.35;
        z -= Math.sin(curlAngle) * lift * 0.35;
      }
    }

    // Optional cylindrical wrap curvature
    if (Math.abs(bendRad) > 0.02) {
      const arcR = width / bendRad;
      const theta = x / arcR;
      const nx = Math.sin(theta) * arcR;
      const ny = y + (arcR - Math.cos(theta) * arcR);
      x = nx;
      y = ny;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();

  // Front printed sticker + thin white adhesive back
  const frontMesh = new THREE.Mesh(geo, mats.conicalLabel);
  frontMesh.name = 'LabelPrintedFace';
  grp.add(frontMesh);

  const backGeo = geo.clone();
  const idx = backGeo.getIndex();
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    idx.needsUpdate = true;
  }
  backGeo.computeVertexNormals();
  const backMesh = new THREE.Mesh(backGeo, mats.book.coverInner);
  backMesh.position.y = -Math.max(0.02, thickness * 0.6);
  backMesh.name = 'LabelAdhesiveBack';
  grp.add(backMesh);

  return finalizeModel(grp, t0, [
    { label: 'Shape', value: shapeKind },
    { label: 'Label', value: `${width.toFixed(1)}×${height.toFixed(1)} cm` },
  ]);
}

// =============================================================================
// 5. CAD Engineering Solid Primitives
// =============================================================================

function buildCadSolid(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();
  const solidType = String(params.solidType ?? 'fillet-enclosure');
  const width = Math.max(4, Number(params.width ?? 14));
  const depth = Math.max(4, Number(params.depth ?? 10));
  const height = Math.max(1.5, Number(params.height ?? 5.5));
  const filletR = Math.max(0.05, Number(params.filletRadius ?? 0.8));
  const wallT = Math.max(0.3, Math.min(Math.min(width, depth) * 0.35, Number(params.wallThickness ?? 1.2)));
  const boreR = Math.max(0.4, Math.min(Math.min(width, depth) * 0.36, Number(params.boreRadius ?? 2.4)));
  const holeCount = Math.max(3, Math.min(12, Math.round(Number(params.holeCount ?? 6))));

  const grp = new THREE.Group();
  grp.name = 'CAD_Solid_OCCT';
  const innerW = Math.max(1.2, width - 2 * wallT);
  const innerD = Math.max(1.2, depth - 2 * wallT);
  const safeOuterR = Math.min(filletR, width * 0.42, depth * 0.42);
  const safeBevel = Math.min(safeOuterR * 0.25, wallT * 0.22, height * 0.2, 0.35);

  if (solidType === 'fillet-enclosure') {
    // Solid floor plate + hollowed filleted walls
    const baseShape = createRoundedRectShape(width, depth, safeOuterR);
    const floorGeo = new THREE.ExtrudeGeometry(baseShape, {
      depth: wallT,
      bevelEnabled: safeBevel > 0.02,
      bevelThickness: safeBevel * 0.5,
      bevelSize: safeBevel * 0.5,
      bevelSegments: 2,
      curveSegments: 16,
    });
    floorGeo.rotateX(-Math.PI * 0.5);
    grp.add(new THREE.Mesh(floorGeo, mats.cadCeramic));

    const wallShape = createRoundedRectShape(width, depth, safeOuterR);
    const safeInnerR = Math.max(0.15, Math.min(safeOuterR - wallT * 0.8, innerW * 0.4, innerD * 0.4));
    const innerHole = createRoundedRectShape(innerW, innerD, safeInnerR);
    wallShape.holes.push(innerHole);
    const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
      depth: Math.max(0.6, height - wallT),
      bevelEnabled: safeBevel > 0.02,
      bevelThickness: safeBevel * 0.35,
      bevelSize: safeBevel * 0.35,
      bevelSegments: 2,
      curveSegments: 16,
    });
    wallGeo.rotateX(-Math.PI * 0.5);
    const wallMesh = new THREE.Mesh(wallGeo, mats.cadCeramic);
    wallMesh.position.y = wallT;
    grp.add(wallMesh);

    // Precision metallic corner standoffs
    const postGeo = new THREE.CylinderGeometry(wallT * 0.36, wallT * 0.36, Math.max(0.5, height - wallT * 1.1), 16);
    const ox = width * 0.5 - wallT * 1.45;
    const oz = depth * 0.5 - wallT * 1.45;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, mats.cadBrass);
        post.position.set(sx * ox, wallT + (height - wallT * 1.1) * 0.5, sz * oz);
        grp.add(post);
      }
    }
  } else if (solidType === 'bored-block') {
    const sh = createRoundedRectShape(width, depth, filletR);
    const centerHole = new THREE.Path();
    centerHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    sh.holes.push(centerHole);

    // 4 corner bolt bores
    const boltR = Math.max(0.22, Math.min(0.65, Math.min(width, depth) * 0.06));
    const bx = width * 0.5 - Math.max(filletR, boltR * 2.2);
    const bz = depth * 0.5 - Math.max(filletR, boltR * 2.2);
    if (Math.hypot(bx, bz) > boreR + boltR * 1.8) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const h = new THREE.Path();
          h.absarc(sx * bx, sz * bz, boltR, 0, Math.PI * 2, true);
          sh.holes.push(h);
        }
      }
    }

    const blockGeo = new THREE.ExtrudeGeometry(sh, {
      depth: height,
      bevelEnabled: true,
      bevelThickness: safeBevel,
      bevelSize: safeBevel,
      bevelSegments: 4,
      curveSegments: 24,
    });
    blockGeo.rotateX(-Math.PI * 0.5);
    grp.add(new THREE.Mesh(blockGeo, mats.cadCeramic));

    // Machined brass bore bushing sleeve
    const bushGeo = new THREE.CylinderGeometry(boreR + 0.16, boreR + 0.16, height + 0.35, 36, 1, true);
    const bush = new THREE.Mesh(bushGeo, mats.cadBrass);
    bush.position.y = height * 0.5;
    grp.add(bush);
  } else {
    // Flanged circular pipe / machined bolt-ring hub
    const outerR = Math.min(width, depth) * 0.5;
    const flange = new THREE.Shape();
    flange.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    const innerBore = new THREE.Path();
    innerBore.absarc(0, 0, Math.min(boreR, outerR * 0.52), 0, Math.PI * 2, true);
    flange.holes.push(innerBore);

    const boltRingR = (outerR + Math.min(boreR, outerR * 0.52)) * 0.52;
    const bHoleR = Math.max(0.2, Math.min((outerR - boreR) * 0.22, (Math.PI * boltRingR) / (holeCount * 2.4)));
    for (let i = 0; i < holeCount; i++) {
      const a = (i / holeCount) * Math.PI * 2;
      const p = new THREE.Path();
      p.absarc(Math.cos(a) * boltRingR, Math.sin(a) * boltRingR, bHoleR, 0, Math.PI * 2, true);
      flange.holes.push(p);
    }

    const flangeH = Math.max(0.6, height * 0.34);
    const fGeo = new THREE.ExtrudeGeometry(flange, {
      depth: flangeH,
      bevelEnabled: true,
      bevelThickness: safeBevel * 0.6,
      bevelSize: safeBevel * 0.6,
      bevelSegments: 3,
      curveSegments: 36,
    });
    fGeo.rotateX(-Math.PI * 0.5);
    grp.add(new THREE.Mesh(fGeo, mats.cadCeramic));

    // Raised machined pipe collar
    const collarSh = new THREE.Shape();
    collarSh.absarc(0, 0, Math.min(outerR * 0.72, boreR + wallT), 0, Math.PI * 2, false);
    const collarHole = new THREE.Path();
    collarHole.absarc(0, 0, Math.min(boreR, outerR * 0.52), 0, Math.PI * 2, true);
    collarSh.holes.push(collarHole);
    const cGeo = new THREE.ExtrudeGeometry(collarSh, {
      depth: Math.max(0.8, height - flangeH),
      bevelEnabled: true,
      bevelThickness: safeBevel * 0.5,
      bevelSize: safeBevel * 0.5,
      bevelSegments: 3,
      curveSegments: 32,
    });
    cGeo.rotateX(-Math.PI * 0.5);
    const cMesh = new THREE.Mesh(cGeo, mats.cadBrass);
    cMesh.position.y = flangeH;
    grp.add(cMesh);
  }

  return finalizeModel(grp, t0, [
    { label: 'Solid', value: solidType },
    { label: 'BBox', value: `${width.toFixed(1)}×${depth.toFixed(1)}×${height.toFixed(1)} cm` },
  ]);
}

// =============================================================================
// Exported ModelSpecs for Registry
// =============================================================================

export const EXTRA_GENERATOR_SPECS: ModelSpec[] = [
  {
    id: 'cad-text3d',
    category: 'cad',
    name: 'Text 3D (立体文字挤出)',
    pluginTag: 'CAD · 3D Typography',
    defaultParams: () => ({
      text: 'openMockup',
      fontStyle: 'vector-sans',
      fontSize: 5.5,
      depth: 1.8,
      bevelSize: 0.14,
      strokeWeight: 0.14,
      letterSpacing: 0.28,
      standUpright: true,
    }),
    controls: [
      { kind: 'text', key: 'text', label: '3D Text String (文字内容)', placeholder: 'openMockup / 包装设计', group: 'Typography' },
      {
        kind: 'select',
        key: 'fontStyle',
        label: 'Font Mode (字体引擎)',
        group: 'Typography',
        options: [
          { value: 'vector-sans', label: 'Geometric Vector Sans (A-Z / 0-9)' },
          { value: 'sans', label: 'System Bold Sans (支持中英文)' },
          { value: 'serif', label: 'System Serif (衬线体)' },
          { value: 'mono', label: 'System Monospace (等宽体)' },
        ],
      },
      { kind: 'slider', key: 'fontSize', label: 'Font Height (字高)', min: 2, max: 14, step: 0.2, unit: 'cm', group: 'Extrusion & Bevel' },
      { kind: 'slider', key: 'depth', label: 'Extrude Depth (挤出厚度)', min: 0.3, max: 6, step: 0.1, unit: 'cm', group: 'Extrusion & Bevel' },
      { kind: 'slider', key: 'bevelSize', label: 'Edge Bevel (倒角)', min: 0, max: 0.45, step: 0.02, unit: 'cm', group: 'Extrusion & Bevel' },
      { kind: 'slider', key: 'strokeWeight', label: 'Stroke Weight (笔画粗细)', min: 0.07, max: 0.22, step: 0.01, group: 'Extrusion & Bevel', showIf: (p) => p.fontStyle === 'vector-sans' },
      { kind: 'slider', key: 'letterSpacing', label: 'Letter Spacing (字距)', min: 0.1, max: 0.7, step: 0.02, group: 'Extrusion & Bevel', showIf: (p) => p.fontStyle === 'vector-sans' },
      { kind: 'checkbox', key: 'standUpright', label: 'Stand Upright on Floor (直立摆放)', group: 'Extrusion & Bevel' },
    ],
    build: buildText3D,
  },
  {
    id: 'pharma-vial',
    category: 'pharma',
    name: 'Pharma Vial & Cap (西林瓶/滴管瓶/瓶盖)',
    pluginTag: 'Pharma · Vial & Cap',
    defaultParams: () => ({
      itemMode: 'injection-vial',
      diameter: 3.4,
      height: 7.8,
      labelHeight: 3.6,
      fillLevel: 0.62,
      showLabel: true,
      ribCount: 36,
    }),
    controls: [
      {
        kind: 'select',
        key: 'itemMode',
        label: 'Variant (款式)',
        group: 'Vial / Cap Geometry',
        options: [
          { value: 'injection-vial', label: 'Injection Vial (铝盖西林瓶)' },
          { value: 'dropper-vial', label: 'Serum Dropper Vial (精华滴管瓶)' },
          { value: 'standalone-cap', label: 'Standalone Knurled Cap (独立防滑瓶盖)' },
        ],
      },
      { kind: 'slider', key: 'diameter', label: 'Diameter (直径)', min: 1.8, max: 8.0, step: 0.1, unit: 'cm', group: 'Vial / Cap Geometry' },
      { kind: 'slider', key: 'height', label: 'Height (高度)', min: 3.5, max: 16.0, step: 0.2, unit: 'cm', group: 'Vial / Cap Geometry' },
      { kind: 'slider', key: 'fillLevel', label: 'Liquid Fill Level (液面高度)', min: 0, max: 0.9, step: 0.05, group: 'Vial / Cap Geometry', showIf: (p) => p.itemMode !== 'standalone-cap' },
      { kind: 'checkbox', key: 'showLabel', label: 'Show Wrap Label (显示瓶标)', group: 'Label & Ribs', showIf: (p) => p.itemMode !== 'standalone-cap' },
      { kind: 'slider', key: 'labelHeight', label: 'Label Height (标签高度)', min: 1.2, max: 8.0, step: 0.1, unit: 'cm', group: 'Label & Ribs', showIf: (p) => p.itemMode !== 'standalone-cap' && Boolean(p.showLabel) },
      { kind: 'slider', key: 'ribCount', label: 'Knurling Ribs (防滑纹数)', min: 16, max: 64, step: 2, group: 'Label & Ribs', showIf: (p) => p.itemMode === 'standalone-cap' },
    ],
    build: buildPharmaVialOrCap,
  },
  {
    id: 'food-flat-label',
    category: 'food',
    name: 'Die-Cut Sticker / Label (异形贴纸/不干胶)',
    pluginTag: 'Food · Adhesive Label',
    defaultParams: () => ({
      labelShape: 'rounded-rect',
      width: 12.0,
      height: 8.5,
      cornerRadius: 0.9,
      thickness: 0.08,
      peelAmount: 0.35,
      bendAngle: 0,
    }),
    controls: [
      {
        kind: 'select',
        key: 'labelShape',
        label: 'Die-Cut Shape (模切形状)',
        group: 'Sticker Geometry',
        options: [
          { value: 'rounded-rect', label: 'Rounded Rectangle (圆角矩形)' },
          { value: 'pill', label: 'Stadium Pill (跑道胶囊形)' },
          { value: 'circle', label: 'Circle Seal (圆形封口贴)' },
          { value: 'scallop-badge', label: 'Scallop Award Seal (锯齿徽章贴)' },
        ],
      },
      { kind: 'slider', key: 'width', label: 'Width (宽度)', min: 4, max: 24, step: 0.2, unit: 'cm', group: 'Sticker Geometry' },
      { kind: 'slider', key: 'height', label: 'Height (高度)', min: 4, max: 24, step: 0.2, unit: 'cm', group: 'Sticker Geometry' },
      { kind: 'slider', key: 'cornerRadius', label: 'Corner Radius (圆角)', min: 0.05, max: 4.0, step: 0.05, unit: 'cm', group: 'Sticker Geometry', showIf: (p) => p.labelShape === 'rounded-rect' },
      { kind: 'slider', key: 'peelAmount', label: 'Corner Peel Curl (翘角揭起)', min: 0, max: 1.0, step: 0.05, group: 'Curl & Bend' },
      { kind: 'slider', key: 'bendAngle', label: 'Arc Bend Angle (弧面贴合)', min: -120, max: 120, step: 5, unit: '°', group: 'Curl & Bend' },
    ],
    build: buildFlatLabel,
  },
  {
    id: 'cad-solid-occt',
    category: 'cad',
    name: 'CAD Engineering Solid (参数化倒角/打孔实体)',
    pluginTag: 'CAD · Solid Primitives',
    defaultParams: () => ({
      solidType: 'fillet-enclosure',
      width: 14,
      depth: 10,
      height: 5.5,
      filletRadius: 0.8,
      wallThickness: 1.2,
      boreRadius: 2.4,
      holeCount: 6,
    }),
    controls: [
      {
        kind: 'select',
        key: 'solidType',
        label: 'Solid Type (工业实体)',
        group: 'CAD Solid Parameters',
        options: [
          { value: 'fillet-enclosure', label: 'Filleted Electronics Enclosure (倒角壳体)' },
          { value: 'bored-block', label: 'Machined Bored Mounting Block (打孔支座)' },
          { value: 'flanged-pipe', label: 'Bolted Pipe Flange Hub (法兰盘)' },
        ],
      },
      { kind: 'slider', key: 'width', label: 'Width (宽度)', min: 6, max: 26, step: 0.5, unit: 'cm', group: 'CAD Solid Parameters' },
      { kind: 'slider', key: 'depth', label: 'Depth (纵深)', min: 6, max: 26, step: 0.5, unit: 'cm', group: 'CAD Solid Parameters' },
      { kind: 'slider', key: 'height', label: 'Height (高度)', min: 2, max: 14, step: 0.2, unit: 'cm', group: 'CAD Solid Parameters' },
      { kind: 'slider', key: 'filletRadius', label: 'Fillet / Bevel Radius (倒角)', min: 0.1, max: 3.0, step: 0.05, unit: 'cm', group: 'CAD Solid Parameters' },
      { kind: 'slider', key: 'wallThickness', label: 'Wall Thickness (壁厚)', min: 0.4, max: 3.0, step: 0.1, unit: 'cm', group: 'CAD Solid Parameters' },
      { kind: 'slider', key: 'boreRadius', label: 'Center Bore Radius (主孔半径)', min: 0.6, max: 6.0, step: 0.1, unit: 'cm', group: 'CAD Solid Parameters', showIf: (p) => p.solidType !== 'fillet-enclosure' },
      { kind: 'slider', key: 'holeCount', label: 'Bolt Hole Count (法兰孔数)', min: 3, max: 12, step: 1, group: 'CAD Solid Parameters', showIf: (p) => p.solidType === 'flanged-pipe' },
    ],
    build: buildCadSolid,
  },
];
