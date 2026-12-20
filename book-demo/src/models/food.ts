/**
 * Food, Beverage Can, Bucket & Pallet Builders:
 * 1. ConicalLabel:
 *    - Exact frustum cone wrap: Ls = sqrt(H^2 + (Rt - Rb)^2)
 *    - Live 2D unfolded fan-arc blueprint + cut-ready SVG 1.1 arc template export (`A R R 0 ...`)!
 * 2. YogurtPack:
 *    - rows × cols cluster of tapered rounded-rect cups, shared embossed aluminum foil lid & snap grooves.
 * 3. BeverageCan:
 *    - 250ml Slim / 330ml Standard / 500ml Tall aluminum soda can with concave punt, double-seam lip & pull-tab.
 * 4. Bucket:
 *    - Tapered pail with snap lid, label wrap, and bail handle pivoted cleanly around HandleAxis!
 * 5. WoodenPallet:
 *    - Euro (1200×800) & ISO (1200×1000) modular timber pallet.
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { Blueprint2DScene, ModelSpec, ParamMap, finalizeModel } from './types';

function roundedRectRing(w: number, d: number, r: number, segsPerCorner = 6): [number, number][] {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const rr = Math.min(r, hw * 0.95, hd * 0.95);
  const corners: [number, number, number][] = [
    [hw - rr, hd - rr, 0],
    [-hw + rr, hd - rr, Math.PI * 0.5],
    [-hw + rr, -hd + rr, Math.PI],
    [hw - rr, -hd + rr, Math.PI * 1.5],
  ];
  const pts: [number, number][] = [];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= segsPerCorner; i++) {
      const a = a0 + (i / segsPerCorner) * (Math.PI * 0.5);
      pts.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]);
    }
  }
  return pts;
}

export const conicalLabelSpec: ModelSpec = {
  id: 'food-conical-label',
  category: 'food',
  name: 'Conical Label Wrap (锥面无畸变贴标 + SVG扇形刀模)',
  pluginTag: 'Food · ConicalLabel',
  defaultParams: () => ({
    topDiameter: 9.2,
    bottomDiameter: 6.4,
    coneHeight: 11.5,
    labelWidth: 20.5,
    labelHeight: 7.2,
    offsetY: 2.0,
    offsetX: 0,
    segments: 56,
    showConeGhost: true,
  }),
  controls: [
    { kind: 'slider', key: 'topDiameter', label: 'Top Diameter (Dt)', min: 3, max: 16, step: 0.2, unit: 'cm', group: 'Frustum Cone' },
    { kind: 'slider', key: 'bottomDiameter', label: 'Bottom Diameter (Db)', min: 3, max: 16, step: 0.2, unit: 'cm', group: 'Frustum Cone' },
    { kind: 'slider', key: 'coneHeight', label: 'Cone Height (H)', min: 4, max: 22, step: 0.5, unit: 'cm', group: 'Frustum Cone' },
    { kind: 'slider', key: 'labelWidth', label: 'Label Arc Width', min: 4, max: 36, step: 0.5, unit: 'cm', group: 'Label Placement' },
    { kind: 'slider', key: 'labelHeight', label: 'Label Slant Height', min: 1.5, max: 16, step: 0.2, unit: 'cm', group: 'Label Placement' },
    { kind: 'slider', key: 'offsetY', label: 'Vertical Offset (Y)', min: 0, max: 10, step: 0.2, unit: 'cm', group: 'Label Placement' },
    { kind: 'slider', key: 'offsetX', label: 'Angular Shift', min: -180, max: 180, step: 5, unit: '°', group: 'Label Placement' },
    { kind: 'slider', key: 'segments', label: 'Circumferential Segments', min: 16, max: 96, step: 4, group: 'Label Placement' },
    { kind: 'checkbox', key: 'showConeGhost', label: 'Show Reference Cup Frustum', group: 'Label Placement' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const Rt = Number(p.topDiameter) * 0.5;
    const Rb = Number(p.bottomDiameter) * 0.5;
    const H = Number(p.coneHeight);
    const LsTotal = Math.hypot(H, Rt - Rb);
    const labH = Math.min(LsTotal - 0.1, Number(p.labelHeight));
    const s0 = Math.min(Math.max(0, Number(p.offsetY)), Math.max(0, LsTotal - labH));
    const s1 = s0 + labH;

    // Interpolated radii & heights of the label band along slant generator
    const f0 = s0 / LsTotal;
    const f1 = s1 / LsTotal;
    const r0 = Rb + (Rt - Rb) * f0;
    const r1 = Rb + (Rt - Rb) * f1;
    const y0 = H * f0;
    const y1 = H * f1;
    const rMid = 0.5 * (r0 + r1);

    const labW = Math.min(2 * Math.PI * rMid * 0.995, Number(p.labelWidth));
    const dTheta = labW / Math.max(0.1, rMid);
    const thetaCenter = (Number(p.offsetX) * Math.PI) / 180;
    const segs = Math.round(Number(p.segments));

    const root = new THREE.Group();

    // Optional reference cup frustum inside the label
    if (Boolean(p.showConeGhost)) {
      const cupGeo = new THREE.CylinderGeometry(Rt - 0.04, Rb - 0.04, H, segs, 1, false);
      const cupMesh = new THREE.Mesh(cupGeo, mats.yogurtCup);
      cupMesh.position.set(0, H * 0.5, 0);
      root.add(cupMesh);
    }

    // Build curved label mesh wrapped strictly along the cone surface with exact UV
    const nV = 8;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let iv = 0; iv <= nV; iv++) {
      const v = iv / nV;
      const r = r0 + (r1 - r0) * v + 0.04;
      const y = y0 + (y1 - y0) * v;
      for (let iu = 0; iu <= segs; iu++) {
        const u = iu / segs;
        const ang = thetaCenter + (u - 0.5) * dTheta;
        positions.push(Math.sin(ang) * r, y, Math.cos(ang) * r);
        uvs.push(u, v);
      }
    }
    const stride = segs + 1;
    for (let iv = 0; iv < nV; iv++) {
      for (let iu = 0; iu < segs; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        indices.push(a, b, c, a, c, d);
      }
    }
    const labGeo = new THREE.BufferGeometry();
    labGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    labGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    labGeo.setIndex(indices);
    labGeo.computeVertexNormals();
    root.add(new THREE.Mesh(labGeo, mats.conicalLabel));

    // Exact 2D flat fan-arc unfolding (unrolled frustum!) + SVG 1.1 Tiny export
    const dr = Rt - Rb;
    const isCyl = Math.abs(dr) < 0.02;
    const fanPts: { x: number; y: number }[] = [];
    let svgContent = '';
    let fanAngleDeg = 0;
    let R_inner = 0;
    let R_outer = 0;

    if (isCyl) {
      fanPts.push(
        { x: -labW * 0.5, y: 0 },
        { x: +labW * 0.5, y: 0 },
        { x: +labW * 0.5, y: labH },
        { x: -labW * 0.5, y: labH },
      );
      const mmW = (labW * 10).toFixed(2);
      const mmH = (labH * 10).toFixed(2);
      svgContent = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${mmW}mm" height="${mmH}mm" viewBox="0 0 ${mmW} ${mmH}">\n  <rect x="0" y="0" width="${mmW}" height="${mmH}" fill="none" stroke="#000" stroke-width="0.4"/>\n</svg>`;
    } else {
      const sinGamma = Math.abs(dr) / LsTotal;
      const rNearApex = Math.min(r0, r1) / sinGamma;
      R_inner = rNearApex;
      R_outer = rNearApex + labH;
      const sweepRad = dTheta * sinGamma;
      fanAngleDeg = (sweepRad * 180) / Math.PI;
      const dir = dr > 0 ? 1 : -1; // flips fan curve cleanly when top > bottom vs bottom > top
      const steps2D = 48;
      // Outer arc
      for (let i = 0; i <= steps2D; i++) {
        const a = -sweepRad * 0.5 + (i / steps2D) * sweepRad;
        fanPts.push({ x: Math.sin(a) * R_outer, y: dir * (Math.cos(a) * R_outer - R_inner) });
      }
      // Inner arc back
      for (let i = steps2D; i >= 0; i--) {
        const a = -sweepRad * 0.5 + (i / steps2D) * sweepRad;
        fanPts.push({ x: Math.sin(a) * R_inner, y: dir * (Math.cos(a) * R_inner - R_inner) });
      }

      // Compute SVG bounds in mm (1 cm = 10 mm)
      const xs = fanPts.map((q) => q.x * 10);
      const ys = fanPts.map((q) => -q.y * 10);
      const minX = Math.min(...xs) - 5;
      const maxX = Math.max(...xs) + 5;
      const minY = Math.min(...ys) - 5;
      const maxY = Math.max(...ys) + 5;
      const pOuterL = { x: Math.sin(-sweepRad * 0.5) * R_outer * 10, y: -dir * (Math.cos(-sweepRad * 0.5) * R_outer - R_inner) * 10 };
      const pOuterR = { x: Math.sin(+sweepRad * 0.5) * R_outer * 10, y: -dir * (Math.cos(+sweepRad * 0.5) * R_outer - R_inner) * 10 };
      const pInnerR = { x: Math.sin(+sweepRad * 0.5) * R_inner * 10, y: -dir * (Math.cos(+sweepRad * 0.5) * R_inner - R_inner) * 10 };
      const pInnerL = { x: Math.sin(-sweepRad * 0.5) * R_inner * 10, y: -dir * (Math.cos(-sweepRad * 0.5) * R_inner - R_inner) * 10 };
      const largeArc = sweepRad > Math.PI ? 1 : 0;
      const sweepOuter = dir > 0 ? 1 : 0;
      const sweepInner = dir > 0 ? 0 : 1;
      const ro = (R_outer * 10).toFixed(3);
      const ri = (R_inner * 10).toFixed(3);
      const dPath = `M ${pOuterL.x.toFixed(3)} ${pOuterL.y.toFixed(3)} A ${ro} ${ro} 0 ${largeArc} ${sweepOuter} ${pOuterR.x.toFixed(3)} ${pOuterR.y.toFixed(3)} L ${pInnerR.x.toFixed(3)} ${pInnerR.y.toFixed(3)} A ${ri} ${ri} 0 ${largeArc} ${sweepInner} ${pInnerL.x.toFixed(3)} ${pInnerL.y.toFixed(3)} Z`;
      svgContent = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${(maxX - minX).toFixed(2)}mm" height="${(maxY - minY).toFixed(2)}mm" viewBox="${minX.toFixed(2)} ${minY.toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}">\n  <!-- openMockup ConicalLabel Frustum Unwrap (Ls=${LsTotal.toFixed(2)}cm, Fan=${fanAngleDeg.toFixed(1)}deg) -->\n  <path d="${dPath}" fill="none" stroke="#111827" stroke-width="0.45"/>\n</svg>`;
    }

    const blueprint: Blueprint2DScene = {
      title: 'CONICAL LABEL 2D FAN-ARC DIE-CUT (SVG READY)',
      layers: [{ label: 'Cut Fan Contour', color: '#f59e0b', width: 2.2, points: fanPts, closed: true }],
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: 'Slant Ls', value: `${LsTotal.toFixed(2)} cm` },
        { label: 'Fan Angle', value: isCyl ? '0° (Cyl)' : `${fanAngleDeg.toFixed(1)}°` },
        { label: 'R_in / R_out', value: isCyl ? '∞' : `${R_inner.toFixed(1)} / ${R_outer.toFixed(1)} cm` },
      ],
      blueprint,
      { filename: `conical-label-${(Rt * 2).toFixed(0)}x${(Rb * 2).toFixed(0)}.svg`, content: svgContent },
    );
  },
};

export const yogurtPackSpec: ModelSpec = {
  id: 'food-yogurt-pack',
  category: 'food',
  name: 'Yogurt Multi-Pack (酸奶联杯阵列)',
  pluginTag: 'Food · YogurtPack',
  defaultParams: () => ({
    cupsInRow: 2,
    numberOfRows: 2,
    cupWidth: 6.2,
    cupLength: 6.2,
    cupHeight: 5.8,
    bottomScale: 0.76,
    cupCurve: 1.1,
    foilBump: 0.25,
    labelHeight: 3.4,
  }),
  controls: [
    { kind: 'slider', key: 'cupsInRow', label: 'Cups In Row (X)', min: 1, max: 4, step: 1, group: 'Cluster Grid' },
    { kind: 'slider', key: 'numberOfRows', label: 'Number of Rows (Z)', min: 1, max: 3, step: 1, group: 'Cluster Grid' },
    { kind: 'slider', key: 'cupWidth', label: 'Cup Top Width', min: 4, max: 9, step: 0.2, unit: 'cm', group: 'Cup Geometry' },
    { kind: 'slider', key: 'cupLength', label: 'Cup Top Length', min: 4, max: 9, step: 0.2, unit: 'cm', group: 'Cup Geometry' },
    { kind: 'slider', key: 'cupHeight', label: 'Cup Height', min: 3.5, max: 10, step: 0.2, unit: 'cm', group: 'Cup Geometry' },
    { kind: 'slider', key: 'bottomScale', label: 'Bottom Taper Ratio', min: 0.55, max: 0.95, step: 0.02, group: 'Cup Geometry' },
    { kind: 'slider', key: 'cupCurve', label: 'Corner Radius', min: 0.3, max: 2.6, step: 0.1, unit: 'cm', group: 'Cup Geometry' },
    { kind: 'slider', key: 'foilBump', label: 'Foil Lid Pillow Bump', min: 0, max: 0.6, step: 0.05, unit: 'cm', group: 'Foil & Label' },
    { kind: 'slider', key: 'labelHeight', label: 'Band Label Height', min: 1.2, max: 6.5, step: 0.2, unit: 'cm', group: 'Foil & Label' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const nx = Math.round(Number(p.cupsInRow));
    const nz = Math.round(Number(p.numberOfRows));
    const cw = Number(p.cupWidth);
    const cl = Number(p.cupLength);
    const ch = Number(p.cupHeight);
    const taper = Number(p.bottomScale);
    const cr = Number(p.cupCurve);
    const foilBump = Number(p.foilBump);
    const labH = Math.min(ch * 0.78, Number(p.labelHeight));

    const pitchX = cw + 0.55;
    const pitchZ = cl + 0.55;
    const root = new THREE.Group();

    // Shared top deck plate joining all cups
    const deckW = nx * pitchX + 0.4;
    const deckD = nz * pitchZ + 0.4;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.14, deckD), mats.yogurtCup);
    deck.position.set(0, ch, 0);
    root.add(deck);

    // Embossed heat-sealed aluminum foil sheet on top with gentle per-cup pillowing
    const foilGeo = new THREE.PlaneGeometry(deckW - 0.16, deckD - 0.16, nx * 12, nz * 12);
    foilGeo.rotateX(-Math.PI / 2);
    const fPos = foilGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < fPos.count; i++) {
      const x = fPos.getX(i);
      const z = fPos.getZ(i);
      let bump = 0;
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          const cx = (ix - (nx - 1) * 0.5) * pitchX;
          const cz = (iz - (nz - 1) * 0.5) * pitchZ;
          const dx = (x - cx) / (cw * 0.46);
          const dz = (z - cz) / (cl * 0.46);
          const r2 = dx * dx + dz * dz;
          if (r2 < 1.0) bump = Math.max(bump, Math.cos(Math.sqrt(r2) * Math.PI * 0.5) * foilBump);
        }
      }
      fPos.setY(i, ch + 0.08 + bump);
    }
    fPos.needsUpdate = true;
    foilGeo.computeVertexNormals();
    root.add(new THREE.Mesh(foilGeo, mats.yogurtFoil));

    // Build each tapered rounded-rect cup & wrap band
    const topRing = roundedRectRing(cw, cl, cr, 5);
    const botRing = roundedRectRing(cw * taper, cl * taper, cr * taper, 5);
    const nPts = topRing.length;

    const makeLoftedCup = (yBot: number, yTop: number, rScale: number): THREE.BufferGeometry => {
      const fBot = yBot / ch;
      const fTop = yTop / ch;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const nV = 6;
      for (let iv = 0; iv <= nV; iv++) {
        const tv = iv / nV;
        const fy = fBot + (fTop - fBot) * tv;
        const y = fy * ch;
        for (let k = 0; k <= nPts; k++) {
          const i = k % nPts;
          const x = (botRing[i][0] + (topRing[i][0] - botRing[i][0]) * fy) * rScale;
          const z = (botRing[i][1] + (topRing[i][1] - botRing[i][1]) * fy) * rScale;
          pos.push(x, y, z);
          uv.push(k / nPts, tv);
        }
      }
      const stride = nPts + 1;
      for (let iv = 0; iv < nV; iv++) {
        for (let k = 0; k < nPts; k++) {
          const a = iv * stride + k;
          const b = a + 1;
          const c = a + stride + 1;
          const d = a + stride;
          idx.push(a, d, c, a, c, b);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };

    const cupGeo = makeLoftedCup(0, ch, 1.0);
    const labGeo = makeLoftedCup((ch - labH) * 0.5, (ch + labH) * 0.5, 1.012);
    const botShape = new THREE.Shape(botRing.map(([x, z]) => new THREE.Vector2(x, z)));
    const botCapGeo = new THREE.ShapeGeometry(botShape);
    botCapGeo.rotateX(Math.PI / 2);

    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const cx = (ix - (nx - 1) * 0.5) * pitchX;
        const cz = (iz - (nz - 1) * 0.5) * pitchZ;
        const cup = new THREE.Group();
        cup.position.set(cx, 0, cz);
        cup.add(new THREE.Mesh(cupGeo, mats.yogurtCup));
        cup.add(new THREE.Mesh(botCapGeo, mats.yogurtCup));
        cup.add(new THREE.Mesh(labGeo, mats.conicalLabel));
        root.add(cup);
      }
    }

    return finalizeModel(root, t0, [
      { label: 'Cluster', value: `${nx} × ${nz} (${nx * nz} cups)` },
      { label: 'Deck', value: `${deckW.toFixed(1)} × ${deckD.toFixed(1)} cm` },
    ]);
  },
};

export const beverageCanSpec: ModelSpec = {
  id: 'food-beverage-can',
  category: 'food',
  name: 'Aluminum Beverage Can (易拉罐 · 双卷边拉环)',
  pluginTag: 'Beverage · Can',
  defaultParams: () => ({
    format: '330ml',
    segments: 56,
    tabOpenAngle: 0,
  }),
  controls: [
    {
      kind: 'select',
      key: 'format',
      label: 'Can Standard Format',
      group: 'Can Dimensions',
      options: [
        { value: '250ml', label: '250 ml Slim (5.3 × 13.4 cm)' },
        { value: '330ml', label: '330 ml Standard (6.6 × 11.5 cm)' },
        { value: '500ml', label: '500 ml Tallboy (6.6 × 16.8 cm)' },
      ],
    },
    { kind: 'slider', key: 'segments', label: 'Radial Resolution', min: 24, max: 80, step: 4, group: 'Can Dimensions' },
    { kind: 'slider', key: 'tabOpenAngle', label: 'Pull-Tab Lift Angle', min: 0, max: 85, step: 5, unit: '°', group: 'Lid & Pull-Tab' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const fmt = String(p.format);
    const D = fmt === '250ml' ? 5.3 : 6.6;
    const H = fmt === '250ml' ? 13.4 : fmt === '500ml' ? 16.8 : 11.5;
    const R = D * 0.5;
    const rNeck = R * 0.835;
    const segs = Math.round(Number(p.segments));
    const tabAngle = (Number(p.tabOpenAngle) * Math.PI) / 180;

    const root = new THREE.Group();
    const yBotBody = 0.72;
    const yTopBody = H - 1.15;

    // 1. Aluminum bottom dome punt + bottom chime
    const botPts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, 0.42),
      new THREE.Vector2(R * 0.56, 0.3),
      new THREE.Vector2(R * 0.74, 0.0),
      new THREE.Vector2(R * 0.82, 0.02),
      new THREE.Vector2(R, yBotBody),
    ];
    root.add(new THREE.Mesh(new THREE.LatheGeometry(botPts, segs), mats.aluminum));

    // 2. Printed cylindrical body label
    const bodyGeo = new THREE.CylinderGeometry(R, R, yTopBody - yBotBody, segs, 1, true);
    const bodyMesh = new THREE.Mesh(bodyGeo, mats.canLabel);
    bodyMesh.position.set(0, 0.5 * (yBotBody + yTopBody), 0);
    root.add(bodyMesh);

    // 3. Necked-in shoulder + double-seam lip + recessed lid deck
    const topPts: THREE.Vector2[] = [
      new THREE.Vector2(R, yTopBody),
      new THREE.Vector2(R * 0.96, yTopBody + 0.35),
      new THREE.Vector2(rNeck, H - 0.32),
      new THREE.Vector2(rNeck * 1.055, H - 0.14),
      new THREE.Vector2(rNeck * 1.04, H),
      new THREE.Vector2(rNeck * 0.95, H),
      new THREE.Vector2(rNeck * 0.92, H - 0.24),
      new THREE.Vector2(0.001, H - 0.24),
    ];
    root.add(new THREE.Mesh(new THREE.LatheGeometry(topPts, segs), mats.aluminum));

    // 4. Scored tear opening + riveted stay-on pull-tab
    const score = new THREE.Mesh(new THREE.CylinderGeometry(rNeck * 0.34, rNeck * 0.34, 0.04, 24), mats.capMatteBlack);
    score.scale.set(0.75, 1, 1.15);
    score.position.set(0, H - 0.245, rNeck * 0.38);
    root.add(score);

    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.12, 16), mats.aluminum);
    rivet.position.set(0, H - 0.2, 0);
    root.add(rivet);

    const tabPivot = new THREE.Group();
    tabPivot.position.set(0, H - 0.19, 0.05);
    tabPivot.rotation.x = -tabAngle;
    const tabLoop = new THREE.Mesh(new THREE.TorusGeometry(rNeck * 0.24, 0.08, 8, 20), mats.aluminum);
    tabLoop.rotation.x = Math.PI / 2;
    tabLoop.scale.set(0.85, 1.45, 0.45);
    tabLoop.position.set(0, 0.03, -rNeck * 0.34);
    tabPivot.add(tabLoop);
    const tabNose = new THREE.Mesh(new THREE.BoxGeometry(rNeck * 0.36, 0.06, rNeck * 0.48), mats.aluminum);
    tabNose.position.set(0, 0.03, rNeck * 0.14);
    tabPivot.add(tabNose);
    root.add(tabPivot);

    return finalizeModel(root, t0, [
      { label: 'Format', value: fmt },
      { label: 'D × H', value: `${D.toFixed(1)} × ${H.toFixed(1)} cm` },
      { label: 'Neck D', value: `${(2 * rNeck).toFixed(2)} cm` },
    ]);
  },
};

export const bucketSpec: ModelSpec = {
  id: 'food-bucket',
  category: 'food',
  name: 'Plastic Pail / Bucket (带提手塑料桶)',
  pluginTag: 'Food · Bucket',
  defaultParams: () => ({
    topSize: 16.0,
    bottomSize: 12.6,
    height: 16.5,
    labelHeight: 10.5,
    showLid: true,
    showHandle: true,
    handleAngle: 55,
  }),
  controls: [
    { kind: 'slider', key: 'topSize', label: 'Top Diameter', min: 8, max: 26, step: 0.5, unit: 'cm', group: 'Bucket Body' },
    { kind: 'slider', key: 'bottomSize', label: 'Bottom Diameter', min: 6, max: 24, step: 0.5, unit: 'cm', group: 'Bucket Body' },
    { kind: 'slider', key: 'height', label: 'Height', min: 8, max: 28, step: 0.5, unit: 'cm', group: 'Bucket Body' },
    { kind: 'slider', key: 'labelHeight', label: 'Label Height', min: 3, max: 20, step: 0.5, unit: 'cm', group: 'Bucket Body' },
    { kind: 'checkbox', key: 'showLid', label: 'Show Tamper-Evident Lid', group: 'Lid & Bail Handle' },
    { kind: 'checkbox', key: 'showHandle', label: 'Show Bail Handle', group: 'Lid & Bail Handle' },
    {
      kind: 'slider',
      key: 'handleAngle',
      label: 'Handle Pivot Angle (HandleAxis)',
      min: -95,
      max: 95,
      step: 5,
      unit: '°',
      group: 'Lid & Bail Handle',
      showIf: (p) => Boolean(p.showHandle),
    },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const Rt = Number(p.topSize) * 0.5;
    const Rb = Number(p.bottomSize) * 0.5;
    const H = Number(p.height);
    const labH = Math.min(H - 2.4, Number(p.labelHeight));
    const root = new THREE.Group();

    // Bucket vessel with reinforcing collar ribs near top
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(Rb, 0),
      new THREE.Vector2(Rt * 0.96, H - 1.5),
      new THREE.Vector2(Rt * 1.03, H - 1.4),
      new THREE.Vector2(Rt * 1.03, H - 0.95),
      new THREE.Vector2(Rt * 0.985, H - 0.9),
      new THREE.Vector2(Rt * 1.05, H - 0.3),
      new THREE.Vector2(Rt * 1.05, H),
      new THREE.Vector2(Rt * 0.94, H),
      new THREE.Vector2(Rb * 0.94, 0.25),
      new THREE.Vector2(0.001, 0.25),
    ];
    root.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 56), mats.bucketWhite));

    // Conical label band matching exact outer wall taper from (Rb, 0) to (Rt * 0.96, H - 1.5)
    const wallH = Math.max(0.5, H - 1.5);
    const y0 = 1.0;
    const y1 = Math.min(H - 1.7, y0 + labH);
    const f0 = y0 / wallH;
    const f1 = y1 / wallH;
    const r0 = Rb + (Rt * 0.96 - Rb) * f0 + 0.04;
    const r1 = Rb + (Rt * 0.96 - Rb) * f1 + 0.04;
    const lab = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 56, 1, true), mats.conicalLabel);
    lab.position.set(0, 0.5 * (y0 + y1), 0);
    root.add(lab);

    if (Boolean(p.showLid)) {
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(Rt * 1.07, Rt * 1.08, 0.72, 56), mats.bucketWhite);
      lid.position.set(0, H + 0.25, 0);
      root.add(lid);
    }

    if (Boolean(p.showHandle)) {
      const axisY = H - 1.15;
      const earX = Rt * 1.05;
      // Mounting ears on ±X
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.55, 16), mats.bucketWhite);
        ear.rotation.z = Math.PI / 2;
        ear.position.set(sx * earX, axisY, 0);
        root.add(ear);
      }
      // HandleAxis pivot group
      const pivot = new THREE.Group();
      pivot.position.set(0, axisY, 0);
      pivot.rotation.x = (Number(p.handleAngle) * Math.PI) / 180;
      const arcPts: THREE.Vector3[] = [];
      const hR = earX + 0.45;
      for (let i = 0; i <= 32; i++) {
        const a = (i / 32) * Math.PI;
        arcPts.push(new THREE.Vector3(Math.cos(a) * hR, Math.sin(a) * hR, 0));
      }
      const bailCurve = new THREE.CatmullRomCurve3(arcPts);
      pivot.add(new THREE.Mesh(new THREE.TubeGeometry(bailCurve, 36, 0.16, 10, false), mats.aluminum));
      // Molded grip sleeve at top of bail
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, hR * 0.46, 16), mats.capMatteBlack);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(0, hR, 0);
      pivot.add(grip);
      root.add(pivot);
    }

    return finalizeModel(root, t0, [
      { label: 'Top/Bot D', value: `${(2 * Rt).toFixed(1)} / ${(2 * Rb).toFixed(1)} cm` },
      { label: 'HandleAxis', value: `${Number(p.handleAngle)}°` },
    ]);
  },
};

export const palletSpec: ModelSpec = {
  id: 'food-pallet',
  category: 'food',
  name: 'Euro / ISO Wooden Pallet (木托盘)',
  pluginTag: 'Logistics · Pallet',
  defaultParams: () => ({
    standard: 'euro',
    deckBoards: 7,
  }),
  controls: [
    {
      kind: 'select',
      key: 'standard',
      label: 'Pallet Standard',
      group: 'Standard',
      options: [
        { value: 'euro', label: 'EUR / EPAL 1 (1200 × 800 × 144 mm)' },
        { value: 'iso', label: 'ISO / GMA (1200 × 1000 × 144 mm)' },
      ],
    },
    { kind: 'slider', key: 'deckBoards', label: 'Top Deck Boards', min: 5, max: 9, step: 1, group: 'Standard' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    // Scaled at 1:5 (dm-friendly studio units) so 1200mm -> 24cm studio width
    const isEuro = p.standard === 'euro';
    const L = 24.0;
    const W = isEuro ? 16.0 : 20.0;
    const boardT = 0.44;
    const blockH = 1.56;
    const blockL = 2.9;
    const blockW = isEuro ? 2.0 : 2.4;
    const nTop = Math.round(Number(p.deckBoards));

    const root = new THREE.Group();
    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.woodPallet);
      m.position.set(x, y, z);
      root.add(m);
    };

    const xs = [-L * 0.5 + blockL * 0.5, 0, L * 0.5 - blockL * 0.5];
    const zs = [-W * 0.5 + blockW * 0.5, 0, W * 0.5 - blockW * 0.5];

    // 3 bottom runners along X
    for (const z of zs) addBox(L, boardT, blockW, 0, boardT * 0.5, z);
    // 9 corner/center blocks
    for (const x of xs) {
      for (const z of zs) addBox(blockL, blockH, blockW, x, boardT + blockH * 0.5, z);
    }
    // 3 transverse stringer boards along Z
    for (const x of xs) addBox(blockL, boardT, W, x, boardT + blockH + boardT * 0.5, 0);
    // Top deck boards along X
    const topBW = (W * 0.72) / nTop;
    for (let i = 0; i < nTop; i++) {
      const frac = nTop === 1 ? 0.5 : i / (nTop - 1);
      const z = -W * 0.5 + topBW * 0.5 + frac * (W - topBW);
      addBox(L, boardT, topBW, 0, boardT * 2 + blockH + boardT * 0.5, z);
    }

    return finalizeModel(root, t0, [
      { label: 'Standard', value: isEuro ? 'EPAL 1200×800' : 'ISO 1200×1000' },
      { label: 'Deck Planks', value: String(nTop) },
      { label: 'Blocks', value: '9 (4-Way Entry)' },
    ]);
  },
};

export const FOOD_MODEL_SPECS: ModelSpec[] = [conicalLabelSpec, yogurtPackSpec, beverageCanSpec, bucketSpec, palletSpec];
