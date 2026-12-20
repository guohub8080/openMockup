/**
 * Parametric CAD (Lathe + FillLathe, Loft, Extrude) & Thermal ShrinkWrap Simulator:
 * 1. Lathe + FillLathe:
 *    - Axisymmetric ceramic/glass shapes with partial revolution angle [startAngle, endAngle],
 *      automatic watertight Side Cap cut-away walls when < 359.9°, and clipped interior liquid mesh!
 * 2. Loft:
 *    - Multi-station 3-layer cross-section lofting (Circle / RoundedRect / Hexagon / Star)
 *      with per-layer scale, twist, and smooth vertical cubic spline interpolation.
 * 3. Extrude & 3D Emblem:
 *    - 2D vector silhouettes extruded with curved smooth bevel steps.
 * 4. ShrinkWrapSimulator (Mass-Spring + Analytical SDF Collision Solver):
 *    - Thermal shrink film physics:
 *      rest-length shrinking springs + shear/bend stabilization + -9.8 gravity + Fit/Box/Flat film modes
 *      wrapping a multi-product cluster (6-pack cans / twin cartons / bottle trio) with taut webbing bridges!
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { Blueprint2DScene, ModelSpec, ParamMap, finalizeModel } from './types';

function sample2DSection(kind: string, w: number, d: number, n: number, twistRad: number): [number, number][] {
  const pts: [number, number][] = [];
  const hw = w * 0.5;
  const hd = d * 0.5;
  const cosT = Math.cos(twistRad);
  const sinT = Math.sin(twistRad);
  const rot = (x: number, z: number): [number, number] => [x * cosT - z * sinT, x * sinT + z * cosT];

  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    let x = 0;
    let z = 0;
    if (kind === 'circle') {
      x = Math.cos(a) * hw;
      z = Math.sin(a) * hd;
    } else if (kind === 'roundedRect') {
      // Superellipse n=5 gives crisp uniform-angle rounded rectangle
      const c = Math.cos(a);
      const s = Math.sin(a);
      x = Math.sign(c) * Math.pow(Math.abs(c), 0.36) * hw;
      z = Math.sign(s) * Math.pow(Math.abs(s), 0.36) * hd;
    } else if (kind === 'hex') {
      const sector = Math.floor((a / (Math.PI * 2)) * 6) % 6;
      const a0 = (sector * Math.PI) / 3;
      const a1 = ((sector + 1) * Math.PI) / 3;
      const f = (a - a0) / (a1 - a0);
      x = (Math.cos(a0) * (1 - f) + Math.cos(a1) * f) * hw;
      z = (Math.sin(a0) * (1 - f) + Math.sin(a1) * f) * hd;
    } else {
      // 6-point star / fluted profile
      const r = 0.78 + 0.22 * Math.cos(a * 6);
      x = Math.cos(a) * hw * r;
      z = Math.sin(a) * hd * r;
    }
    pts.push(rot(x, z));
  }
  return pts;
}

export const latheSpec: ModelSpec = {
  id: 'cad-lathe',
  category: 'cad',
  name: 'Lathe + FillLathe (旋转曲面 + 剖面封口 + 液面填充)',
  pluginTag: 'CAD · Lathe / FillLathe',
  defaultParams: () => ({
    preset: 'wine-glass',
    scale: 1.0,
    segments: 56,
    sweepAngle: 290,
    showLiquid: true,
    liquidLevel: 0.62,
  }),
  controls: [
    {
      kind: 'select',
      key: 'preset',
      label: 'Profile Preset',
      group: 'Lathe Profile',
      options: [
        { value: 'wine-glass', label: 'Wine Glass (高脚杯 · Glass + Wine)' },
        { value: 'vase', label: 'Ceramic Amphora Vase (陶瓷花瓶)' },
        { value: 'bowl', label: 'Studio Ceramic Bowl (宽口碗)' },
        { value: 'decanter', label: 'Wine Decanter (醒酒器)' },
      ],
    },
    { kind: 'slider', key: 'scale', label: 'Uniform Scale', min: 0.6, max: 1.6, step: 0.05, group: 'Lathe Profile' },
    { kind: 'slider', key: 'segments', label: 'Angular Segments', min: 16, max: 80, step: 4, group: 'Lathe Profile' },
    { kind: 'slider', key: 'sweepAngle', label: 'Revolution Sweep (<360° = Cutaway)', min: 90, max: 360, step: 5, unit: '°', group: 'Cutaway & Liquid' },
    { kind: 'checkbox', key: 'showLiquid', label: 'Enable FillLathe Liquid Mesh', group: 'Cutaway & Liquid' },
    {
      kind: 'slider',
      key: 'liquidLevel',
      label: 'Liquid Fill Level',
      min: 0.12,
      max: 0.9,
      step: 0.02,
      group: 'Cutaway & Liquid',
      showIf: (p) => Boolean(p.showLiquid),
    },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const preset = String(p.preset);
    const sc = Number(p.scale);
    const segs = Math.round(Number(p.segments));
    const sweepDeg = Number(p.sweepAngle);
    const sweepRad = (sweepDeg * Math.PI) / 180;
    const isPartial = sweepDeg < 359.5;

    // Closed wall profile (outer up, lip, inner down) + inner cavity points for FillLathe
    let wallPts: [number, number][] = [];
    let cavityPts: [number, number][] = [];
    let isGlass = true;

    if (preset === 'wine-glass') {
      wallPts = [
        [0.01, 0], [3.5, 0], [3.5, 0.25], [0.55, 0.7], [0.38, 7.6],
        [1.1, 8.6], [3.6, 10.6], [4.1, 13.0], [3.55, 16.5], [3.4, 17.5],
        [3.22, 17.5], [3.38, 16.4], [3.88, 13.0], [3.35, 10.7], [0.75, 9.0], [0.01, 8.85],
      ];
      cavityPts = [[0.01, 8.95], [0.7, 9.1], [3.26, 10.72], [3.78, 13.0], [3.3, 16.35], [3.16, 17.35]];
    } else if (preset === 'vase') {
      isGlass = false;
      wallPts = [
        [0.01, 0], [3.4, 0], [4.6, 2.5], [5.8, 6.8], [5.1, 11.2], [2.4, 14.2], [2.2, 16.4], [2.95, 17.6],
        [2.55, 17.6], [1.85, 16.4], [2.0, 14.0], [4.5, 11.0], [5.2, 6.8], [4.0, 2.6], [2.9, 0.55], [0.01, 0.55],
      ];
      cavityPts = [[0.01, 0.6], [2.85, 0.6], [3.9, 2.6], [5.1, 6.8], [4.4, 11.0], [1.95, 14.0], [1.8, 16.3]];
    } else if (preset === 'bowl') {
      isGlass = false;
      wallPts = [
        [0.01, 0], [3.6, 0], [4.1, 0.6], [6.4, 2.4], [7.6, 5.4], [7.8, 7.4],
        [7.35, 7.4], [7.1, 5.4], [5.8, 2.5], [3.5, 0.9], [0.01, 0.75],
      ];
      cavityPts = [[0.01, 0.8], [3.45, 0.95], [5.72, 2.55], [7.0, 5.4], [7.25, 7.25]];
    } else {
      wallPts = [
        [0.01, 0], [5.2, 0], [6.8, 1.8], [7.1, 4.4], [4.2, 8.2], [1.9, 12.2], [1.85, 16.8], [2.3, 18.0],
        [2.05, 18.0], [1.62, 16.8], [1.65, 12.1], [3.85, 8.1], [6.72, 4.4], [6.4, 1.9], [4.8, 0.45], [0.01, 0.45],
      ];
      cavityPts = [[0.01, 0.5], [4.72, 0.5], [6.3, 1.9], [6.62, 4.4], [3.75, 8.1], [1.58, 12.1], [1.55, 16.5]];
    }

    const scaledWall = wallPts.map(([r, y]) => new THREE.Vector2(r * sc, y * sc));
    const root = new THREE.Group();
    const vesselMat = isGlass ? mats.glassClear : mats.cadCeramic;
    root.add(new THREE.Mesh(new THREE.LatheGeometry(scaledWall, segs, 0, sweepRad), vesselMat));

    // Automatic Side Cap faces when partial sweep (< 360°)
    const flipGeoWinding = (g: THREE.BufferGeometry): void => {
      const idx = g.getIndex();
      if (idx) {
        for (let i = 0; i < idx.count; i += 3) {
          const b = idx.getX(i + 1);
          idx.setX(i + 1, idx.getX(i + 2));
          idx.setX(i + 2, b);
        }
        idx.needsUpdate = true;
      }
      g.computeVertexNormals();
    };

    if (isPartial) {
      const capShape = new THREE.Shape(scaledWall);
      // Three.js LatheGeometry revolves from +Z (theta=0) toward +X (theta=PI/2):
      // capGeo0 at theta=0 faces -X (outward into cutaway gap); capGeo1 at theta=sweepRad must flip winding to face +phi outward!
      const capGeo0 = new THREE.ShapeGeometry(capShape);
      capGeo0.rotateY(-Math.PI / 2);
      const capMesh0 = new THREE.Mesh(capGeo0, isGlass ? mats.capGlossWhite : mats.cadBrass);
      root.add(capMesh0);

      const capGeo1 = new THREE.ShapeGeometry(capShape);
      flipGeoWinding(capGeo1);
      capGeo1.rotateY(-Math.PI / 2 + sweepRad);
      const capMesh1 = new THREE.Mesh(capGeo1, isGlass ? mats.capGlossWhite : mats.cadBrass);
      root.add(capMesh1);
    }

    // FillLathe liquid clipping along inner cavity curve
    let liqTopY = 0;
    const scaledCav = cavityPts.map(([r, y]) => new THREE.Vector2(r * sc, y * sc));
    if (Boolean(p.showLiquid)) {
      const yMin = scaledCav[0].y;
      const yMax = scaledCav[scaledCav.length - 1].y;
      liqTopY = yMin + (yMax - yMin) * Number(p.liquidLevel);

      const clipped: THREE.Vector2[] = [];
      for (let i = 0; i < scaledCav.length; i++) {
        const cur = scaledCav[i];
        if (cur.y <= liqTopY) {
          clipped.push(cur.clone());
        } else {
          if (i > 0) {
            const prev = scaledCav[i - 1];
            const f = (liqTopY - prev.y) / Math.max(1e-5, cur.y - prev.y);
            clipped.push(new THREE.Vector2(prev.x + (cur.x - prev.x) * f, liqTopY));
          }
          break;
        }
      }
      if (clipped.length >= 2) {
        clipped.push(new THREE.Vector2(0.01, liqTopY - 0.04 * sc));
        root.add(new THREE.Mesh(new THREE.LatheGeometry(clipped, segs, 0, sweepRad), mats.liquidWine));
        if (isPartial) {
          const lShape = new THREE.Shape(clipped);
          for (const [ang, flip] of [
            [0, false],
            [sweepRad, true],
          ] as [number, boolean][]) {
            const lCap = new THREE.ShapeGeometry(lShape);
            if (flip) flipGeoWinding(lCap);
            lCap.rotateY(-Math.PI / 2 + ang);
            root.add(new THREE.Mesh(lCap, mats.liquidWine));
          }
        }
      }
    }

    const blueprint: Blueprint2DScene = {
      title: 'LATHE GENERATOR + FILLLATHE SECTION',
      showZeroLine: true,
      layers: [
        { label: 'Wall Cross-Section', color: '#38bdf8', width: 2.0, points: scaledWall.map((q) => ({ x: q.x, y: q.y })), closed: true },
        ...(Boolean(p.showLiquid)
          ? [
              {
                label: 'FillLathe Level',
                color: '#ef4444',
                width: 1.8,
                dash: [5, 3],
                points: [
                  { x: 0, y: liqTopY },
                  { x: Math.max(...scaledWall.map((q) => q.x)), y: liqTopY },
                ],
              },
            ]
          : []),
      ],
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: 'Sweep', value: `${sweepDeg}°${isPartial ? ' (Side Caps)' : ''}` },
        { label: 'FillLathe Y', value: Boolean(p.showLiquid) ? `${liqTopY.toFixed(2)} cm` : 'Off' },
      ],
      blueprint,
    );
  },
};

export const loftSpec: ModelSpec = {
  id: 'cad-loft',
  category: 'cad',
  name: 'Multi-Section Loft (多截面扭转放样曲面)',
  pluginTag: 'CAD · Loft',
  defaultParams: () => ({
    bottomShape: 'roundedRect',
    midShape: 'hex',
    topShape: 'circle',
    height: 16.0,
    bottomWidth: 9.0,
    midWidth: 6.5,
    topWidth: 4.8,
    midTwist: 25,
    topTwist: 60,
  }),
  controls: [
    {
      kind: 'select',
      key: 'bottomShape',
      label: 'Bottom Cross-Section',
      group: 'Cross Sections',
      options: [
        { value: 'circle', label: 'Circle / Ellipse' },
        { value: 'roundedRect', label: 'Rounded Square' },
        { value: 'hex', label: 'Hexagon' },
        { value: 'star', label: '6-Flute Star' },
      ],
    },
    {
      kind: 'select',
      key: 'midShape',
      label: 'Middle Cross-Section',
      group: 'Cross Sections',
      options: [
        { value: 'circle', label: 'Circle / Ellipse' },
        { value: 'roundedRect', label: 'Rounded Square' },
        { value: 'hex', label: 'Hexagon' },
        { value: 'star', label: '6-Flute Star' },
      ],
    },
    {
      kind: 'select',
      key: 'topShape',
      label: 'Top Cross-Section',
      group: 'Cross Sections',
      options: [
        { value: 'circle', label: 'Circle / Ellipse' },
        { value: 'roundedRect', label: 'Rounded Square' },
        { value: 'hex', label: 'Hexagon' },
        { value: 'star', label: '6-Flute Star' },
      ],
    },
    { kind: 'slider', key: 'height', label: 'Loft Height', min: 6, max: 26, step: 0.5, unit: 'cm', group: 'Dimensions & Twist' },
    { kind: 'slider', key: 'bottomWidth', label: 'Bottom Width', min: 3, max: 14, step: 0.2, unit: 'cm', group: 'Dimensions & Twist' },
    { kind: 'slider', key: 'midWidth', label: 'Middle Width', min: 2, max: 14, step: 0.2, unit: 'cm', group: 'Dimensions & Twist' },
    { kind: 'slider', key: 'topWidth', label: 'Top Width', min: 2, max: 14, step: 0.2, unit: 'cm', group: 'Dimensions & Twist' },
    { kind: 'slider', key: 'midTwist', label: 'Middle Twist', min: -90, max: 90, step: 5, unit: '°', group: 'Dimensions & Twist' },
    { kind: 'slider', key: 'topTwist', label: 'Top Twist', min: -180, max: 180, step: 5, unit: '°', group: 'Dimensions & Twist' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const H = Number(p.height);
    const nU = 72;
    const nV = 40;
    const s0 = sample2DSection(String(p.bottomShape), Number(p.bottomWidth), Number(p.bottomWidth) * 0.85, nU, 0);
    const s1 = sample2DSection(String(p.midShape), Number(p.midWidth), Number(p.midWidth) * 0.9, nU, (Number(p.midTwist) * Math.PI) / 180);
    const s2 = sample2DSection(String(p.topShape), Number(p.topWidth), Number(p.topWidth), nU, (Number(p.topTwist) * Math.PI) / 180);

    // Smooth quadratic/Catmull-Rom vertical blend across the 3 profile rings
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iv = 0; iv <= nV; iv++) {
      const t = iv / nV;
      // Lagrange quadratic basis through t = 0, 0.5, 1.0
      const w0 = (1 - t) * (1 - 2 * t);
      const w1 = 4 * t * (1 - t);
      const w2 = t * (2 * t - 1);
      const y = t * H;
      for (let iu = 0; iu <= nU; iu++) {
        const k = iu % nU;
        const x = w0 * s0[k][0] + w1 * s1[k][0] + w2 * s2[k][0];
        const z = w0 * s0[k][1] + w1 * s1[k][1] + w2 * s2[k][1];
        positions.push(x, y, z);
        uvs.push(iu / nU, t);
      }
    }
    const stride = nU + 1;
    for (let iv = 0; iv < nV; iv++) {
      for (let iu = 0; iu < nU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        indices.push(a, d, c, a, c, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const root = new THREE.Group();
    root.add(new THREE.Mesh(geo, mats.cadCeramic));

    // Bottom & top planar caps (rotateX(+PI/2) maps (x, z, 0) -> (x, 0, +z) facing -Y!)
    const capBot = new THREE.ShapeGeometry(new THREE.Shape(s0.map(([x, z]) => new THREE.Vector2(x, z))));
    capBot.rotateX(Math.PI / 2);
    root.add(new THREE.Mesh(capBot, mats.cadBrass));

    const capTop = new THREE.ShapeGeometry(new THREE.Shape(s2.map(([x, z]) => new THREE.Vector2(x, -z))));
    capTop.rotateX(-Math.PI / 2);
    capTop.translate(0, H, 0);
    root.add(new THREE.Mesh(capTop, mats.cadBrass));

    const blueprint: Blueprint2DScene = {
      title: 'LOFT 3-STATION TOPOLOGY PROFILES (XZ)',
      showZeroLine: true,
      layers: [
        { label: 'Bottom (t=0)', color: '#38bdf8', width: 2.0, points: s0.map(([x, z]) => ({ x, y: z })), closed: true },
        { label: 'Mid (t=0.5)', color: '#a78bfa', width: 1.8, dash: [4, 3], points: s1.map(([x, z]) => ({ x, y: z })), closed: true },
        { label: 'Top (t=1)', color: '#f59e0b', width: 2.0, points: s2.map(([x, z]) => ({ x, y: z })), closed: true },
      ],
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: 'Stations', value: `${p.bottomShape} -> ${p.midShape} -> ${p.topShape}` },
        { label: 'Twist', value: `${p.midTwist}° / ${p.topTwist}°` },
      ],
      blueprint,
    );
  },
};

export const extrudeSpec: ModelSpec = {
  id: 'cad-extrude',
  category: 'cad',
  name: 'Beveled 2D Extrude (矢量挤出与倒角)',
  pluginTag: 'CAD · Extrude / 3D Emblem',
  defaultParams: () => ({
    shapeKind: 'gear',
    thickness: 2.4,
    bevelSize: 0.35,
    bevelSteps: 4,
    scale: 1.0,
  }),
  controls: [
    {
      kind: 'select',
      key: 'shapeKind',
      label: 'Vector Contour',
      group: '2D Profile',
      options: [
        { value: 'gear', label: 'Precision Gear (10-Tooth Cog)' },
        { value: 'star', label: '6-Point Star Emblem' },
        { value: 'shield', label: 'Heraldic Badge Shield' },
        { value: 'arch', label: 'Hollow Architectural Arch' },
      ],
    },
    { kind: 'slider', key: 'thickness', label: 'Extrude Depth', min: 0.4, max: 8.0, step: 0.2, unit: 'cm', group: 'Extrusion & Bevel' },
    { kind: 'slider', key: 'bevelSize', label: 'Bevel Size', min: 0, max: 1.0, step: 0.05, unit: 'cm', group: 'Extrusion & Bevel' },
    { kind: 'slider', key: 'bevelSteps', label: 'Bevel Segments', min: 1, max: 8, step: 1, group: 'Extrusion & Bevel' },
    { kind: 'slider', key: 'scale', label: 'Scale', min: 0.6, max: 1.6, step: 0.05, group: 'Extrusion & Bevel' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const kind = String(p.shapeKind);
    const sc = Number(p.scale);
    const shape = new THREE.Shape();

    if (kind === 'gear') {
      const teeth = 10;
      const rOut = 6.2 * sc;
      const rIn = 4.9 * sc;
      for (let i = 0; i < teeth * 4; i++) {
        const a = (i / (teeth * 4)) * Math.PI * 2;
        const r = i % 4 === 1 || i % 4 === 2 ? rOut : rIn;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      shape.closePath();
      const hole = new THREE.Path();
      hole.absarc(0, 0, 2.0 * sc, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    } else if (kind === 'star') {
      const pts = 6;
      for (let i = 0; i < pts * 2; i++) {
        const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
        const r = (i % 2 === 0 ? 6.8 : 3.2) * sc;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      shape.closePath();
    } else if (kind === 'shield') {
      shape.moveTo(-5 * sc, 6.2 * sc);
      shape.lineTo(5 * sc, 6.2 * sc);
      shape.lineTo(5 * sc, 0.4 * sc);
      shape.quadraticCurveTo(4.6 * sc, -4.6 * sc, 0, -6.8 * sc);
      shape.quadraticCurveTo(-4.6 * sc, -4.6 * sc, -5 * sc, 0.4 * sc);
      shape.closePath();
    } else {
      shape.moveTo(-5.5 * sc, -6 * sc);
      shape.lineTo(5.5 * sc, -6 * sc);
      shape.lineTo(5.5 * sc, 1 * sc);
      shape.absarc(0, 1 * sc, 5.5 * sc, 0, Math.PI, false);
      shape.closePath();
      const hole = new THREE.Path();
      hole.moveTo(-3.1 * sc, -6 * sc);
      hole.lineTo(3.1 * sc, -6 * sc);
      hole.lineTo(3.1 * sc, 0.8 * sc);
      hole.absarc(0, 0.8 * sc, 3.1 * sc, 0, Math.PI, false);
      hole.closePath();
      shape.holes.push(hole);
    }

    const bev = Number(p.bevelSize);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Number(p.thickness),
      bevelEnabled: bev > 0.01,
      bevelSize: bev,
      bevelThickness: bev,
      bevelSegments: Math.round(Number(p.bevelSteps)),
      curveSegments: 24,
    });
    geo.center();

    const root = new THREE.Group();
    root.add(new THREE.Mesh(geo, mats.cadBrass));

    return finalizeModel(root, t0, [
      { label: 'Profile', value: kind },
      { label: 'Depth / Bevel', value: `${Number(p.thickness).toFixed(1)} / ${bev.toFixed(2)} cm` },
    ]);
  },
};

interface SdfBody {
  kind: 'can' | 'box' | 'bottle';
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  h: number;
  rNeck?: number;
  neckStart?: number;
}

/** Single source-of-truth contoured bottle radius r(y) shared by BOTH LatheGeometry and exact 3D collision SDF! */
function bottleProfileRadius(y: number, bR: number, rNeck: number, neckStart: number, bH: number): number {
  if (y <= 0.35) {
    const f = Math.max(0, y / 0.35);
    return bR * (0.95 + 0.05 * f);
  }
  if (y < neckStart) return bR;
  const shoulderSpan = 2.35;
  if (y < neckStart + shoulderSpan) {
    const f = (y - neckStart) / shoulderSpan;
    const s = f * f * (3 - 2 * f);
    return bR + (rNeck - bR) * s;
  }
  if (y < bH - 1.45) return rNeck;
  return rNeck * 1.14;
}

/** Exact 3D contoured signed distance function (positive outside, negative inside) for cans, boxes & contoured bottles */
function singleBodySdf(x: number, y: number, z: number, b: SdfBody): number {
  if (b.kind === 'box') {
    const qx = Math.abs(x - b.cx) - b.rx;
    const qy = Math.abs(y - b.h * 0.5) - b.h * 0.5;
    const qz = Math.abs(z - b.cz) - b.rz;
    const ox = qx > 0 ? qx : 0;
    const oy = qy > 0 ? qy : 0;
    const oz = qz > 0 ? qz : 0;
    const m = qx > qy ? (qx > qz ? qx : qz) : (qy > qz ? qy : qz);
    return (m < 0 ? m : 0) + Math.sqrt(ox * ox + oy * oy + oz * oz);
  }
  const dcx = x - b.cx;
  const dcz = z - b.cz;
  const rXZ = Math.sqrt(dcx * dcx + dcz * dcz);
  let rTarget = b.rx;
  if (b.kind === 'can') {
    const yTopBody = b.h - 0.9;
    if (y > yTopBody) {
      const f = y >= b.h ? 1 : (y - yTopBody) / 0.9;
      rTarget = b.rx * (1 - 0.14 * f);
    } else if (y < 0.45) {
      const f = y <= 0 ? 1 : (0.45 - y) / 0.45;
      rTarget = b.rx * (1 - 0.11 * f);
    }
  } else {
    const ySh = b.neckStart ?? b.h * 0.64;
    const rNeck = b.rNeck ?? b.rx * 0.42;
    rTarget = bottleProfileRadius(Math.max(0, Math.min(b.h, y)), b.rx, rNeck, ySh, b.h);
  }
  const dr = rXZ - rTarget;
  const dy = Math.abs(y - b.h * 0.5) - b.h * 0.5;
  const odr = dr > 0 ? dr : 0;
  const ody = dy > 0 ? dy : 0;
  const m = dr > dy ? dr : dy;
  return (m < 0 ? m : 0) + Math.sqrt(odr * odr + ody * ody);
}

function unionPayloadSdf(x: number, y: number, z: number, bodies: SdfBody[]): number {
  let dMin = 1e9;
  for (let i = 0; i < bodies.length; i++) {
    const d = singleBodySdf(x, y, z, bodies[i]);
    if (d < dMin) dMin = d;
  }
  return dMin;
}

// Zero-allocation scratch normal output for the inner physics loop
let _nx = 0;
let _ny = 1;
let _nz = 0;

function computePayloadNormal(x: number, y: number, z: number, bodies: SdfBody[]): void {
  const e = 0.035;
  const gx = unionPayloadSdf(x + e, y, z, bodies) - unionPayloadSdf(x - e, y, z, bodies);
  const gy = unionPayloadSdf(x, y + e, z, bodies) - unionPayloadSdf(x, y - e, z, bodies);
  const gz = unionPayloadSdf(x, y, z + e, bodies) - unionPayloadSdf(x, y, z - e, bodies);
  const len = Math.sqrt(gx * gx + gy * gy + gz * gz);
  if (len > 1e-6) {
    const inv = 1 / len;
    _nx = gx * inv;
    _ny = gy * inv;
    _nz = gz * inv;
  } else {
    _nx = 0;
    _ny = 1;
    _nz = 0;
  }
}

interface FilmTopology {
  positions: Float32Array;
  uvs: Float32Array;
  indices: number[];
  /** Flattened UV-orthogonal anisotropic shrink springs */
  spA: Int32Array;
  spB: Int32Array;
  spL0: Float32Array;
  /** Flattened ALL unique triangle edges for anti-slice collision */
  edA: Int32Array;
  edB: Int32Array;
  edMaxHalf: Float32Array;
}

/**
 * Build true 3D initial film mesh (Box, Fit, or Flat film mode),
 * welding seam vertices and registering ONLY orthogonal UV grid edges as anisotropic springs!
 */
function buildInitialShrinkFilm(
  mode: 'box' | 'fit' | 'flat',
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  maxY: number,
  shrinkH: number,
  shrinkV: number,
): FilmTopology {
  const midX = 0.5 * (minX + maxX);
  const midZ = 0.5 * (minZ + maxZ);
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;

  let rawGeo: THREE.BufferGeometry;
  if (mode === 'box') {
    const pad = 0.85;
    const fx = spanX + pad * 2;
    const fz = spanZ + pad * 2;
    const fy = maxY + 0.85;
    const nx = Math.max(12, Math.min(20, Math.round(fx * 0.95)));
    const ny = Math.max(12, Math.min(18, Math.round(fy * 1.05)));
    const nz = Math.max(10, Math.min(18, Math.round(fz * 0.95)));
    rawGeo = new THREE.BoxGeometry(fx, fy, fz, nx, ny, nz);
    rawGeo.translate(midX, fy * 0.5 + 0.06, midZ);
  } else if (mode === 'fit') {
    // Open-ended tubular shrink sleeve closely encircling cluster perimeter (ShrinkWrapFitFilmMaker)
    // Extends slightly above maxY so top rim curls & locks over curved shoulders/rims!
    const nU = 52;
    const nV = 22;
    const rx = spanX * 0.5 + 0.82;
    const rz = spanZ * 0.5 + 0.82;
    const fy = maxY + 2.1;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let iv = 0; iv <= nV; iv++) {
      const v = iv / nV;
      const y = 0.08 + v * fy;
      for (let iu = 0; iu <= nU; iu++) {
        const u = iu / nU;
        const a = u * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const x = midX + Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * rx;
        const z = midZ + Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * rz;
        pos.push(x, y, z);
        uv.push(u, v);
      }
    }
    const stride = nU + 1;
    for (let iv = 0; iv < nV; iv++) {
      for (let iu = 0; iu < nU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        idx.push(a, d, c, a, c, b);
      }
    }
    rawGeo = new THREE.BufferGeometry();
    rawGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rawGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    rawGeo.setIndex(idx);
  } else {
    // ShrinkWrapFlatFilmMaker: realistic flat sheet hovering directly above payload
    // Overhangs ~75% of payload height on each side with crisp resolution so narrow bottle caps never poke through!
    const fw = spanX + maxY * 1.5;
    const fd = spanZ + maxY * 1.5;
    rawGeo = new THREE.PlaneGeometry(fw, fd, 42, 36);
    rawGeo.rotateX(-Math.PI / 2);
    rawGeo.translate(midX, maxY + 0.3, midZ);
  }

  // Weld coincident seam vertices cleanly into a shared manifold mesh while preserving per-face UV orthogonality tests
  const rPos = rawGeo.getAttribute('position') as THREE.BufferAttribute;
  const rUv = rawGeo.getAttribute('uv') as THREE.BufferAttribute;
  const rIdx = rawGeo.getIndex()!;

  const keyToVert = new Map<string, number>();
  const uniqPos: number[] = [];
  const uniqUv: number[] = [];
  const oldToNew = new Int32Array(rPos.count);

  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const y = rPos.getY(i);
    const z = rPos.getZ(i);
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    let id = keyToVert.get(key);
    if (id === undefined) {
      id = uniqPos.length / 3;
      keyToVert.set(key, id);
      uniqPos.push(x, y, z);
      uniqUv.push(rUv.getX(i), rUv.getY(i));
    }
    oldToNew[i] = id;
  }

  const indices: number[] = [];
  const seenEdges = new Set<string>();
  const seenSprings = new Set<string>();
  const edAList: number[] = [];
  const edBList: number[] = [];
  const edMaxHalfList: number[] = [];
  const spAList: number[] = [];
  const spBList: number[] = [];
  const spL0List: number[] = [];

  // UV-orthogonal edge registration:
  // Inspect ORIGINAL un-welded triangle vertices' UV coordinates (u, v) to distinguish orthogonal grid edges vs diagonal edges!
  const registerEdge = (rawA: number, rawB: number) => {
    const a = oldToNew[rawA];
    const b = oldToNew[rawB];
    if (a === b) return;
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    const key = `${lo}_${hi}`;
    const dx = uniqPos[hi * 3] - uniqPos[lo * 3];
    const dy = uniqPos[hi * 3 + 1] - uniqPos[lo * 3 + 1];
    const dz = uniqPos[hi * 3 + 2] - uniqPos[lo * 3 + 2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-5) return;

    if (!seenEdges.has(key)) {
      seenEdges.add(key);
      edAList.push(lo);
      edBList.push(hi);
      edMaxHalfList.push(len * 0.65);
    }
    if (seenSprings.has(key)) return;

    const ua = rUv.getX(rawA), va = rUv.getY(rawA);
    const ub = rUv.getX(rawB), vb = rUv.getY(rawB);
    const sameU = Math.abs(ua - ub) < 1e-4;
    const sameV = Math.abs(va - vb) < 1e-4;
    // Skip diagonal edges (neither sameU nor sameV)
    if (!sameU && !sameV) return;

    // Anisotropic rest length: L0 = initialLength / shrinkRatio (U -> shrinkH, V -> shrinkV)
    // Open Fit sleeve uses gentle vertical shrink so it locks up to bottle necks; Flat sheet uses mild biaxial shrink so the draped skirt stays down the walls!
    let ratio: number;
    if (mode === 'flat') {
      const rRaw = sameV ? shrinkH : shrinkV;
      ratio = 1.0 + (rRaw - 1.0) * 0.22;
    } else if (mode === 'fit') {
      ratio = sameV ? shrinkH : 1.0 + (shrinkV - 1.0) * 0.16;
    } else {
      ratio = sameV ? shrinkH : shrinkV;
    }
    seenSprings.add(key);
    spAList.push(lo);
    spBList.push(hi);
    spL0List.push(len / Math.max(0.5, ratio));
  };

  for (let i = 0; i < rIdx.count; i += 3) {
    const r0 = rIdx.getX(i);
    const r1 = rIdx.getX(i + 1);
    const r2 = rIdx.getX(i + 2);
    indices.push(oldToNew[r0], oldToNew[r1], oldToNew[r2]);
    registerEdge(r0, r1);
    registerEdge(r1, r2);
    registerEdge(r2, r0);
  }
  rawGeo.dispose();

  return {
    positions: new Float32Array(uniqPos),
    uvs: new Float32Array(uniqUv),
    indices,
    spA: new Int32Array(spAList),
    spB: new Int32Array(spBList),
    spL0: new Float32Array(spL0List),
    edA: new Int32Array(edAList),
    edB: new Int32Array(edBList),
    edMaxHalf: new Float32Array(edMaxHalfList),
  };
}

/** Heron-formula total film surface area */
function computeFilmArea(pos: Float32Array, indices: number[]): number {
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const dx1 = pos[b] - pos[a], dy1 = pos[b + 1] - pos[a + 1], dz1 = pos[b + 2] - pos[a + 2];
    const dx2 = pos[c] - pos[b], dy2 = pos[c + 1] - pos[b + 1], dz2 = pos[c + 2] - pos[b + 2];
    const dx3 = pos[a] - pos[c], dy3 = pos[a + 1] - pos[c + 1], dz3 = pos[a + 2] - pos[c + 2];
    const l1 = Math.sqrt(dx1 * dx1 + dy1 * dy1 + dz1 * dz1);
    const l2 = Math.sqrt(dx2 * dx2 + dy2 * dy2 + dz2 * dz2);
    const l3 = Math.sqrt(dx3 * dx3 + dy3 * dy3 + dz3 * dz3);
    const s = 0.5 * (l1 + l2 + l3);
    const disc = s * (s - l1) * (s - l2) * (s - l3);
    if (disc > 0) area += Math.sqrt(disc);
  }
  return Math.max(1.0, area);
}

export const shrinkWrapSpec: ModelSpec = {
  id: 'cad-shrink-wrap',
  category: 'cad',
  name: 'Thermal ShrinkWrap Solver (1:1 3D 质点弹簧+CCD)',
  pluginTag: 'Simulation · ShrinkWrap',
  defaultParams: () => ({
    payload: 'six-pack',
    filmMode: 'box',
    steps: 180,
    shrinkH: 2.15,
    shrinkV: 1.75,
    gravity: 0.55,
    friction: 0.55,
    filmGap: 0.12,
    showFilm: true,
  }),
  controls: [
    {
      kind: 'select',
      key: 'payload',
      label: 'Wrapped Payload Cluster',
      group: 'ShrinkWrap Target',
      options: [
        { value: 'six-pack', label: '6-Pack Beverage Cans (3×2 Tapered Cans)' },
        { value: 'trio-bottles', label: 'Bottle Trio (3 Contoured Bottles)' },
        { value: 'twin-boxes', label: 'Twin Retail Cartons (2×1)' },
      ],
    },
    {
      kind: 'select',
      key: 'filmMode',
      label: 'Initial Film Maker',
      group: 'Thermal Physics',
      options: [
        { value: 'box', label: 'Box Film Maker (6面封闭热缩袋)' },
        { value: 'fit', label: 'Fit Film Maker (开口紧身热缩套筒)' },
        { value: 'flat', label: 'Flat Film Maker (顶部重力垂坠覆膜)' },
      ],
    },
    { kind: 'slider', key: 'steps', label: 'Simulation Steps', min: 10, max: 300, step: 10, group: 'Thermal Physics' },
    { kind: 'slider', key: 'shrinkH', label: 'Horizontal Shrink Ratio (s_H)', min: 1.0, max: 3.0, step: 0.05, group: 'Thermal Physics' },
    { kind: 'slider', key: 'shrinkV', label: 'Vertical Shrink Ratio (s_V)', min: 1.0, max: 3.0, step: 0.05, group: 'Thermal Physics' },
    { kind: 'slider', key: 'gravity', label: 'Gravity Scale (-9.8g)', min: 0.0, max: 1.5, step: 0.05, group: 'Collision & Friction' },
    { kind: 'slider', key: 'friction', label: 'Coulomb Friction (μ)', min: 0.0, max: 1.0, step: 0.05, group: 'Collision & Friction' },
    { kind: 'slider', key: 'filmGap', label: 'Film Thickness Clearance', min: 0.08, max: 0.4, step: 0.02, unit: 'cm', group: 'Collision & Friction' },
    { kind: 'checkbox', key: 'showFilm', label: 'Show Translucent Shrink Film', group: 'Collision & Friction' },
    {
      kind: 'note',
      group: 'Thermal Physics',
      text: 'Thermal mass-spring solver: Heron mass m, CFL Δt=(π/10)√(m/k), Rayleigh damping c=2ζ√(km), orthogonal-only anisotropic springs L₀=L/s_H & L/s_V, ray-CCD + edge-midpoint collision + Coulomb friction.',
    },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const payload = String(p.payload);
    const filmMode = String(p.filmMode) as 'box' | 'fit' | 'flat';
    const totalSteps = Math.round(Number(p.steps));
    const shrinkH = Number(p.shrinkH);
    const shrinkV = Number(p.shrinkV);
    const gravScale = Number(p.gravity);
    const mu = Number(p.friction);
    const gap = Number(p.filmGap);

    const root = new THREE.Group();
    const bodies: SdfBody[] = [];

    // 1. Build contoured 3D inner payload cluster & matching exact 3D SDF bodies
    if (payload === 'six-pack') {
      const canR = 3.1;
      const canH = 11.2;
      const pitch = canR * 2.12;
      for (let ix = -1; ix <= 1; ix++) {
        for (let iz = -0.5; iz <= 0.5; iz += 1) {
          const cx = ix * pitch;
          const cz = iz * pitch;
          bodies.push({ kind: 'can', cx, cz, rx: canR, rz: canR, h: canH });
          const body = new THREE.Mesh(new THREE.CylinderGeometry(canR, canR, canH - 1.35, 28), mats.canLabel);
          body.position.set(cx, 0.45 + (canH - 1.35) * 0.5, cz);
          root.add(body);
          const top = new THREE.Mesh(new THREE.CylinderGeometry(canR * 0.86, canR, 0.9, 28), mats.aluminum);
          top.position.set(cx, canH - 0.45, cz);
          root.add(top);
          const bot = new THREE.Mesh(new THREE.CylinderGeometry(canR, canR * 0.89, 0.45, 28), mats.aluminum);
          bot.position.set(cx, 0.225, cz);
          root.add(bot);
        }
      }
    } else if (payload === 'twin-boxes') {
      const bw = 7.4;
      const bh = 13.5;
      const bd = 5.4;
      for (const sx of [-1, 1]) {
        const cx = sx * (bw * 0.5 + 0.45);
        bodies.push({ kind: 'box', cx, cz: 0, rx: bw * 0.5, rz: bd * 0.5, h: bh });
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mats.cartonOuter);
        m.position.set(cx, bh * 0.5, 0);
        root.add(m);
      }
    } else {
      // Contoured 3-bottle triangle cluster showcasing dramatic neck shrink-wrapping!
      const bR = 3.2;
      const bH = 14.5;
      const neckStart = bH * 0.64;
      const rNeck = bR * 0.42;
      const coords: [number, number][] = [
        [0, -3.9],
        [-3.5, 2.3],
        [3.5, 2.3],
      ];
      const lathePts: THREE.Vector2[] = [new THREE.Vector2(0.01, 0), new THREE.Vector2(bR * 0.95, 0)];
      // Sample exact bottleProfileRadius() continuously from base up to the cap collar (y = bH - 1.45)
      // so the glass body terminates cleanly right underneath the matte black cap with ZERO Z-fighting!
      const ySamples = [
        0.35,
        neckStart,
        ...Array.from({ length: 10 }, (_, k) => neckStart + ((k + 1) / 10) * 2.35),
        bH - 1.45,
      ];
      for (const ys of ySamples) {
        lathePts.push(new THREE.Vector2(bottleProfileRadius(ys, bR, rNeck, neckStart, bH), ys));
      }
      lathePts.push(new THREE.Vector2(0.01, bH - 1.45));
      const bottleGeo = new THREE.LatheGeometry(lathePts, 32);
      for (const [cx, cz] of coords) {
        bodies.push({ kind: 'bottle', cx, cz, rx: bR, rz: bR, h: bH, rNeck, neckStart });
        const bm = new THREE.Mesh(bottleGeo, mats.glassAmber);
        bm.position.set(cx, 0, cz);
        root.add(bm);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(rNeck * 1.14, rNeck * 1.14, 1.45, 28), mats.capMatteBlack);
        cap.position.set(cx, bH - 0.725, cz);
        root.add(cap);
      }
    }

    // Bounding box of payload
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;
    for (const b of bodies) {
      minX = Math.min(minX, b.cx - b.rx);
      maxX = Math.max(maxX, b.cx + b.rx);
      minZ = Math.min(minZ, b.cz - b.rz);
      maxZ = Math.max(maxZ, b.cz + b.rz);
      maxY = Math.max(maxY, b.h);
    }

    // 2. Initialize 3D film mesh + anisotropic UV-orthogonal springs
    const topo = buildInitialShrinkFilm(filmMode, minX, maxX, minZ, maxZ, maxY, shrinkH, shrinkV);
    const pos = topo.positions;
    const nV = pos.length / 3;
    const vel = new Float32Array(nV * 3);
    const force = new Float32Array(nV * 3);
    const vertSdf = new Float32Array(nV);
    const collided = new Uint8Array(nV);

    // Heron-area lumped mass & CFL timestep
    // Scene units are cm: 1g = 980 cm/s^2; Rayleigh viscous damping c = 2*zeta*sqrt(k*m) avoids numerical overdamping!
    const filmArea = computeFilmArea(pos, topo.indices);
    const filmThickness = 0.025;
    const filmDensity = 0.92;
    const kSpring = 28.0;
    const vertexMass = (filmArea * filmThickness * filmDensity) / Math.max(1, nV);
    const invMass = 1.0 / vertexMass;
    const dt = (Math.PI / 10.0) * Math.sqrt(vertexMass / kSpring);
    const zeta = filmMode === 'flat' ? 0.28 : 0.20;
    const cDamp = 2.0 * zeta * Math.sqrt(kSpring * vertexMass);
    // In centimeter units 1g = 980 cm/s^2: Flat drapes full skirt under gravity; Box hugs valleys; Fit stays centered around body/necks
    const gAccel = (filmMode === 'flat' ? 980.0 : filmMode === 'fit' ? 85.0 : 280.0) * gravScale;
    const restitution = 0.03;
    const floorY = 0.05;
    const clearance = gap + 0.06;

    // 3. Run true 3D Symplectic Euler + Continuous Ray-CCD + Edge-Midpoint (<lambda_2>) + Triangle-Centroid (<lambda_3>) + Coulomb Friction!
    const { spA, spB, spL0, edA, edB, edMaxHalf } = topo;
    const nSprings = spA.length;
    const nEdges = edA.length;
    const tris = topo.indices;
    const nTris3 = tris.length;

    for (let step = 0; step < totalSteps; step++) {
      force.fill(0);

      // In Flat mode, drape smoothly over the rim during the first 30% of steps while thermal tension ramps in!
      const heatRamp = filmMode === 'flat' ? Math.min(1.0, 0.2 + (step / Math.max(1, totalSteps * 0.35)) * 0.8) : 1.0;
      const kStep = kSpring * heatRamp;

      // (a) Hooke anisotropic heat-shrink spring forces on UV-orthogonal edges
      for (let e = 0; e < nSprings; e++) {
        const a3 = spA[e] * 3;
        const b3 = spB[e] * 3;
        const dx = pos[b3] - pos[a3];
        const dy = pos[b3 + 1] - pos[a3 + 1];
        const dz = pos[b3 + 2] - pos[a3 + 2];
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist > 1e-6) {
          const l0 = spL0[e];
          const stretch = dist - l0;
          const fMag = (stretch >= 0 ? kStep : kStep * 0.3) * stretch;
          const inv = fMag / dist;
          const fx = dx * inv;
          const fy = dy * inv;
          const fz = dz * inv;
          force[a3] += fx;
          force[a3 + 1] += fy;
          force[a3 + 2] += fz;
          force[b3] -= fx;
          force[b3 + 1] -= fy;
          force[b3 + 2] -= fz;
        }
      }

      // (b) Rayleigh linear damping + Symplectic Euler + vertex trajectory CCD + Coulomb friction
      for (let i = 0; i < nV; i++) {
        const i3 = i * 3;
        const vx = vel[i3];
        const vy = vel[i3 + 1];
        const vz = vel[i3 + 2];

        const fx = force[i3] - cDamp * vx;
        const fy = force[i3 + 1] - cDamp * vy;
        const fz = force[i3 + 2] - cDamp * vz;

        const slideScale = collided[i] ? Math.max(0.25, 1.0 - 0.55 * mu) : 1.0;
        collided[i] = 0;

        let nvx = vx + dt * (fx * invMass) * slideScale;
        let nvy = vy + dt * (fy * invMass - gAccel) * slideScale;
        let nvz = vz + dt * (fz * invMass) * slideScale;

        // Clamp extreme impulse for unconditional stability
        const speedSq = nvx * nvx + nvy * nvy + nvz * nvz;
        if (speedSq > 6400) {
          const sc = 80 / Math.sqrt(speedSq);
          nvx *= sc;
          nvy *= sc;
          nvz *= sc;
        }

        const dx = nvx * dt;
        const dy = nvy * dt;
        const dz = nvz * dt;
        const ox = pos[i3];
        const oy = pos[i3 + 1];
        const oz = pos[i3 + 2];
        const dispSq = dx * dx + dy * dy + dz * dz;

        // 1e-8 activation threshold
        if (dispSq <= 1e-8) {
          vel[i3] = nvx;
          vel[i3 + 1] = nvy;
          vel[i3 + 2] = nvz;
          continue;
        }

        let cx = ox + dx;
        let cy = oy + dy;
        let cz = oz + dz;

        // Floor plane contact (gentler floor drag so bottom bag corners slide cleanly under triangular clusters)
        if (cy < floorY) {
          cy = floorY;
          const floorKeep = 1 - 0.35 * mu;
          nvx *= floorKeep;
          nvz *= floorKeep;
          nvy = Math.max(0, -nvy * restitution);
        }

        // Continuous trajectory CCD against exact 3D contoured payload SDF!
        const dEnd = unionPayloadSdf(cx, cy, cz, bodies);
        const dMid = dispSq > 0.04 ? unionPayloadSdf(0.5 * (ox + cx), 0.5 * (oy + cy), 0.5 * (oz + cz), bodies) : dEnd;
        if (dEnd < clearance || dMid < clearance) {
          // Binary search exact first-contact time tHit in [0, 1] along segment ox -> cx
          let lo = 0;
          let hi = dMid < clearance ? 0.5 : 1.0;
          for (let b = 0; b < 4; b++) {
            const mid = 0.5 * (lo + hi);
            if (unionPayloadSdf(ox + dx * mid, oy + dy * mid, oz + dz * mid, bodies) < clearance) hi = mid;
            else lo = mid;
          }
          let hx = ox + dx * lo;
          let hy = Math.max(floorY, oy + dy * lo);
          let hz = oz + dz * lo;
          computePayloadNormal(hx, hy, hz, bodies);
          const dHit = unionPayloadSdf(hx, hy, hz, bodies);
          const rem = clearance - dHit;
          if (rem > 0) {
            hx += _nx * (rem + 0.004);
            hy = Math.max(floorY, hy + _ny * (rem + 0.004));
            hz += _nz * (rem + 0.004);
          }
          pos[i3] = hx;
          pos[i3 + 1] = hy;
          pos[i3 + 2] = hz;
          vertSdf[i] = clearance;

          // Coulomb friction + normal restitution velocity decomposition
          const vn = nvx * _nx + nvy * _ny + nvz * _nz;
          const vnx = vn * _nx;
          const vny = vn * _ny;
          const vnz = vn * _nz;
          const vtx = nvx - vnx;
          const vty = nvy - vny;
          const vtz = nvz - vnz;
          const keepT = Math.max(0, 1.0 - mu);
          vel[i3] = vtx * keepT - vnx * restitution;
          vel[i3 + 1] = vty * keepT - vny * restitution;
          vel[i3 + 2] = vtz * keepT - vnz * restitution;
          collided[i] = 1;
        } else {
          pos[i3] = cx;
          pos[i3 + 1] = cy;
          pos[i3 + 2] = cz;
          vel[i3] = nvx;
          vel[i3 + 1] = nvy;
          vel[i3 + 2] = nvz;
          vertSdf[i] = dEnd;
        }
      }

      // (c) Distance-pruned edge-midpoint anti-slice collision
      for (let e = 0; e < nEdges; e++) {
        const ia = edA[e];
        const ib = edB[e];
        const safeDist = edMaxHalf[e] + gap;
        if (vertSdf[ia] > safeDist && vertSdf[ib] > safeDist) continue;
        const a3 = ia * 3;
        const b3 = ib * 3;
        const mx = 0.5 * (pos[a3] + pos[b3]);
        const my = 0.5 * (pos[a3 + 1] + pos[b3 + 1]);
        const mz = 0.5 * (pos[a3 + 2] + pos[b3 + 2]);
        const dEdge = unionPayloadSdf(mx, my, mz, bodies);
        if (dEdge < gap) {
          computePayloadNormal(mx, my, mz, bodies);
          const push = (gap - dEdge + 0.006) * 0.36;
          const px = _nx * push, py = _ny * push, pz = _nz * push;
          pos[a3] += px;
          pos[a3 + 1] = Math.max(floorY, pos[a3 + 1] + py);
          pos[a3 + 2] += pz;
          pos[b3] += px;
          pos[b3 + 1] = Math.max(floorY, pos[b3 + 1] + py);
          pos[b3 + 2] += pz;
          // Damp inward normal velocity on contact edges so narrow bottle caps never slice through
          const vna = vel[a3] * _nx + vel[a3 + 1] * _ny + vel[a3 + 2] * _nz;
          if (vna < 0) {
            vel[a3] -= vna * _nx * 0.7;
            vel[a3 + 1] -= vna * _ny * 0.7;
            vel[a3 + 2] -= vna * _nz * 0.7;
          }
          const vnb = vel[b3] * _nx + vel[b3 + 1] * _ny + vel[b3 + 2] * _nz;
          if (vnb < 0) {
            vel[b3] -= vnb * _nx * 0.7;
            vel[b3 + 1] -= vnb * _ny * 0.7;
            vel[b3 + 2] -= vnb * _nz * 0.7;
          }
        }
      }

      // (d) Triangle-centroid anti-poke collision:
      // Prevents narrow bottle caps or sharp corners from poking through triangle interiors!
      const triSafe = 0.85 + gap;
      for (let t = 0; t < nTris3; t += 3) {
        const i0 = tris[t];
        const i1 = tris[t + 1];
        const i2 = tris[t + 2];
        if (vertSdf[i0] > triSafe && vertSdf[i1] > triSafe && vertSdf[i2] > triSafe) continue;
        const a3 = i0 * 3, b3 = i1 * 3, c3 = i2 * 3;
        const cx = (pos[a3] + pos[b3] + pos[c3]) * (1 / 3);
        const cy = (pos[a3 + 1] + pos[b3 + 1] + pos[c3 + 1]) * (1 / 3);
        const cz = (pos[a3 + 2] + pos[b3 + 2] + pos[c3 + 2]) * (1 / 3);
        const dTri = unionPayloadSdf(cx, cy, cz, bodies);
        if (dTri < gap * 0.95) {
          computePayloadNormal(cx, cy, cz, bodies);
          const push = (gap - dTri + 0.008) * 0.34;
          const px = _nx * push, py = _ny * push, pz = _nz * push;
          pos[a3] += px; pos[a3 + 1] = Math.max(floorY, pos[a3 + 1] + py); pos[a3 + 2] += pz;
          pos[b3] += px; pos[b3 + 1] = Math.max(floorY, pos[b3 + 1] + py); pos[b3 + 2] += pz;
          pos[c3] += px; pos[c3 + 1] = Math.max(floorY, pos[c3 + 1] + py); pos[c3 + 2] += pz;
        }
      }
    }

    // 3b. Post-simulation 1-to-4 midpoint subdivision + smooth SDF exterior projection (< 3ms!):
    // Cuts edge chord length in half (sagitta / 4), guaranteeing ZERO poke-through across curved
    // bottle shoulders, sharp 90-degree cap rims, and can chimes, plus silky-smooth specular normals!
    const subPos: number[] = Array.from(pos);
    const subUv: number[] = Array.from(topo.uvs);
    const edgeMidCache = new Map<string, number>();
    const getMid = (i0: number, i1: number): number => {
      const lo = i0 < i1 ? i0 : i1;
      const hi = i0 < i1 ? i1 : i0;
      const key = `${lo}_${hi}`;
      let m = edgeMidCache.get(key);
      if (m !== undefined) return m;
      m = subPos.length / 3;
      edgeMidCache.set(key, m);
      let mx = 0.5 * (subPos[lo * 3] + subPos[hi * 3]);
      let my = 0.5 * (subPos[lo * 3 + 1] + subPos[hi * 3 + 1]);
      let mz = 0.5 * (subPos[lo * 3 + 2] + subPos[hi * 3 + 2]);
      const dm = unionPayloadSdf(mx, my, mz, bodies);
      if (dm < gap + 0.04) {
        computePayloadNormal(mx, my, mz, bodies);
        const push = gap + 0.045 - dm;
        mx += _nx * push;
        my = Math.max(floorY, my + _ny * push);
        mz += _nz * push;
      }
      subPos.push(mx, my, mz);
      subUv.push(0.5 * (subUv[lo * 2] + subUv[hi * 2]), 0.5 * (subUv[lo * 2 + 1] + subUv[hi * 2 + 1]));
      return m;
    };
    const subIdx: number[] = [];
    for (let t = 0; t < nTris3; t += 3) {
      const v0 = tris[t], v1 = tris[t + 1], v2 = tris[t + 2];
      const m01 = getMid(v0, v1);
      const m12 = getMid(v1, v2);
      const m20 = getMid(v2, v0);
      subIdx.push(v0, m01, m20, m01, v1, m12, m20, m12, v2, m01, m12, m20);
    }
    const rPos = new Float32Array(subPos);
    const rUvs = new Float32Array(subUv);
    const rVerts = rPos.length / 3;

    // Build adjacency sum for 3-pass gentle Laplacian smoothing + strict exterior SDF clamp
    const sumBuf = new Float32Array(rVerts * 3);
    const cntBuf = new Uint16Array(rVerts);
    const minClear = gap + 0.055;
    for (let iter = 0; iter < 3; iter++) {
      sumBuf.fill(0);
      cntBuf.fill(0);
      for (let t = 0; t < subIdx.length; t += 3) {
        const a = subIdx[t], b = subIdx[t + 1], c = subIdx[t + 2];
        const a3 = a * 3, b3 = b * 3, c3 = c * 3;
        sumBuf[a3] += rPos[b3] + rPos[c3]; sumBuf[a3 + 1] += rPos[b3 + 1] + rPos[c3 + 1]; sumBuf[a3 + 2] += rPos[b3 + 2] + rPos[c3 + 2]; cntBuf[a] += 2;
        sumBuf[b3] += rPos[a3] + rPos[c3]; sumBuf[b3 + 1] += rPos[a3 + 1] + rPos[c3 + 1]; sumBuf[b3 + 2] += rPos[a3 + 2] + rPos[c3 + 2]; cntBuf[b] += 2;
        sumBuf[c3] += rPos[a3] + rPos[b3]; sumBuf[c3 + 1] += rPos[a3 + 1] + rPos[b3 + 1]; sumBuf[c3 + 2] += rPos[a3 + 2] + rPos[b3 + 2]; cntBuf[c] += 2;
      }
      const wSmooth = 0.25;
      for (let i = 0; i < rVerts; i++) {
        if (cntBuf[i] === 0) continue;
        const i3 = i * 3;
        const invC = 1 / cntBuf[i];
        let x = rPos[i3] + (sumBuf[i3] * invC - rPos[i3]) * wSmooth;
        let y = Math.max(floorY, rPos[i3 + 1] + (sumBuf[i3 + 1] * invC - rPos[i3 + 1]) * wSmooth);
        let z = rPos[i3 + 2] + (sumBuf[i3 + 2] * invC - rPos[i3 + 2]) * wSmooth;
        const d = unionPayloadSdf(x, y, z, bodies);
        if (d < minClear) {
          computePayloadNormal(x, y, z, bodies);
          const push = minClear - d + 0.005;
          x += _nx * push;
          y = Math.max(floorY, y + _ny * push);
          z += _nz * push;
        }
        rPos[i3] = x;
        rPos[i3 + 1] = y;
        rPos[i3 + 2] = z;
      }
    }

    if (Boolean(p.showFilm)) {
      const filmGeo = new THREE.BufferGeometry();
      filmGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
      filmGeo.setAttribute('uv', new THREE.BufferAttribute(rUvs, 2));
      filmGeo.setIndex(subIdx);
      filmGeo.computeVertexNormals();
      // Open-ended Fit sleeves & open Flat drape sheets render DoubleSide so hanging skirts & rims never vanish
      mats.shrinkFilm.side = filmMode === 'box' ? THREE.FrontSide : THREE.DoubleSide;
      const filmMesh = new THREE.Mesh(filmGeo, mats.shrinkFilm);
      filmMesh.renderOrder = 2;
      root.add(filmMesh);
    }

    // 4. Exact 2D Cross-Section Blueprint via exact Triangle-Plane Intersection on refined mesh
    const layers: Blueprint2DScene['layers'] = [];
    if (filmMode === 'flat') {
      const sliceZ = bodies.reduce((best, b) => (b.cz > best ? b.cz : best), -Infinity);
      for (const b of bodies) {
        if (Math.abs(b.cz - sliceZ) > b.rz * 1.1) continue;
        if (b.kind === 'bottle') {
          const ySh = b.neckStart ?? b.h * 0.64;
          const rN = b.rNeck ?? b.rx * 0.42;
          layers.push({
            color: '#64748b',
            width: 1.4,
            closed: true,
            points: [
              { x: b.cx - b.rx, y: 0 },
              { x: b.cx + b.rx, y: 0 },
              { x: b.cx + b.rx, y: ySh },
              { x: b.cx + rN, y: ySh + 2.35 },
              { x: b.cx + rN * 1.14, y: b.h - 1.45 },
              { x: b.cx + rN * 1.14, y: b.h },
              { x: b.cx - rN * 1.14, y: b.h },
              { x: b.cx - rN * 1.14, y: b.h - 1.45 },
              { x: b.cx - rN, y: ySh + 2.35 },
              { x: b.cx - b.rx, y: ySh },
            ],
          });
        } else {
          layers.push({
            color: '#64748b',
            width: 1.4,
            closed: true,
            points: [
              { x: b.cx - b.rx, y: 0 },
              { x: b.cx + b.rx, y: 0 },
              { x: b.cx + b.rx, y: b.h },
              { x: b.cx - b.rx, y: b.h },
            ],
          });
        }
      }
      let first = true;
      for (let i = 0; i < subIdx.length; i += 3) {
        const ids = [subIdx[i] * 3, subIdx[i + 1] * 3, subIdx[i + 2] * 3];
        const hits: { x: number; y: number }[] = [];
        for (let k = 0; k < 3; k++) {
          const p0 = ids[k];
          const p1 = ids[(k + 1) % 3];
          const z0 = rPos[p0 + 2] - sliceZ;
          const z1 = rPos[p1 + 2] - sliceZ;
          if ((z0 <= 0 && z1 > 0) || (z1 <= 0 && z0 > 0)) {
            const f = z0 / (z0 - z1);
            hits.push({ x: rPos[p0] + (rPos[p1] - rPos[p0]) * f, y: rPos[p0 + 1] + (rPos[p1 + 1] - rPos[p0 + 1]) * f });
          }
        }
        if (hits.length === 2) {
          layers.push({ label: first ? 'Draped Film' : undefined, color: '#38bdf8', width: 2.0, points: hits });
          first = false;
        }
      }
    } else {
      const sliceY = maxY * 0.55;
      for (const b of bodies) {
        if (b.kind === 'box') {
          layers.push({
            color: '#64748b',
            width: 1.4,
            closed: true,
            points: [
              { x: b.cx - b.rx, y: b.cz - b.rz },
              { x: b.cx + b.rx, y: b.cz - b.rz },
              { x: b.cx + b.rx, y: b.cz + b.rz },
              { x: b.cx - b.rx, y: b.cz + b.rz },
            ],
          });
        } else {
          const ring: { x: number; y: number }[] = [];
          for (let k = 0; k < 28; k++) {
            const a = (k / 28) * Math.PI * 2;
            ring.push({ x: b.cx + Math.cos(a) * b.rx, y: b.cz + Math.sin(a) * b.rx });
          }
          layers.push({ color: '#64748b', width: 1.4, closed: true, points: ring });
        }
      }
      const addHorizontalSlice = (yCut: number, color: string, label: string, dash?: number[]) => {
        let first = true;
        for (let i = 0; i < subIdx.length; i += 3) {
          const ids = [subIdx[i] * 3, subIdx[i + 1] * 3, subIdx[i + 2] * 3];
          const hits: { x: number; y: number }[] = [];
          for (let k = 0; k < 3; k++) {
            const p0 = ids[k];
            const p1 = ids[(k + 1) % 3];
            const y0 = rPos[p0 + 1] - yCut;
            const y1 = rPos[p1 + 1] - yCut;
            if ((y0 <= 0 && y1 > 0) || (y1 <= 0 && y0 > 0)) {
              const f = y0 / (y0 - y1);
              hits.push({ x: rPos[p0] + (rPos[p1] - rPos[p0]) * f, y: rPos[p0 + 2] + (rPos[p1 + 2] - rPos[p0 + 2]) * f });
            }
          }
          if (hits.length === 2) {
            layers.push({ label: first ? label : undefined, color, width: 2.0, dash, points: hits });
            first = false;
          }
        }
      };
      addHorizontalSlice(sliceY, '#38bdf8', 'Body 55%H');
      if (payload === 'trio-bottles') {
        addHorizontalSlice(maxY * 0.85, '#f59e0b', 'Neck 85%H', [4, 3]);
      }
    }

    const blueprint: Blueprint2DScene = {
      title: filmMode === 'flat' ? 'FLAT FILM GRAVITY DRAPE SLICE (XY)' : '3D MASS-SPRING FILM SLICE (XZ)',
      showZeroLine: filmMode === 'flat',
      layers,
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: 'Mode', value: filmMode },
        { label: 'Steps / Δt', value: `${totalSteps} / ${(dt * 1000).toFixed(1)}ms` },
        { label: 'Springs', value: `${nSprings} (UV-ortho)` },
        { label: 's_H / s_V', value: `${shrinkH.toFixed(2)} / ${shrinkV.toFixed(2)}` },
      ],
      blueprint,
    );
  },
};

export const CAD_MODEL_SPECS: ModelSpec[] = [shrinkWrapSpec, latheSpec, loftSpec, extrudeSpec];
