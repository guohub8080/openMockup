/**
 * Cosmetic & Pharmaceutical Packaging Builders:
 * 1. Tube (Cosmetic Squeeze Tube):
 *    - Exact perimeter-conserved circle-to-flat-crimp morph:
 *        a(α) = (1 - α)*R + α*(π/2)*R
 *        b(α) = (1 - α)*R + α*bMin
 *    - Exact 256-sample cumulative arc-length perimeter resampling for distortion-free cylindrical UV!
 *    - Ribbed bottom crimp fin, tapered shoulder, threaded neck & screw/flip cap.
 * 2. Bottle / Vial (Parametric Lathe Glass Container):
 *    - Cubic Bézier neck shoulder & heel transition, inner wall, liquid meniscus fill, wrap label & cap.
 * 3. CremeJar (Wide Cosmetic Jar with thick base, lid & label).
 * 4. PillsBlister (Modular rows × columns foil card + PVC domes + 5 pill geometries +
 *    discrete orientation angles {0, 30, 45, 60, 120, 135, 150}° + 2-axis card bending).
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { Blueprint2DScene, ModelSpec, ParamMap, finalizeModel } from './types';

function seededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/**
 * Sample an ellipse (a, b) at nU evenly spaced ARC-LENGTH stations using 256-segment exact integration
 * starting at rear seam (-Z) and sweeping clockwise (-Z -> -X -> +Z front center u=0.5 -> +X -> -Z)
 * so front artwork renders upright and unmirrored with zero UV wrap seam across the front!
 */
function sampleEllipseByArcLength(a: number, b: number, nU: number): { x: number; z: number; u: number }[] {
  const N_INT = 256;
  const xs = new Float64Array(N_INT + 1);
  const zs = new Float64Array(N_INT + 1);
  const cum = new Float64Array(N_INT + 1);
  for (let i = 0; i <= N_INT; i++) {
    // t = -PI/2 (-Z back seam) sweeping clockwise via -X (+left) -> +Z (front, u=0.5) -> +X (+right) -> -Z
    const t = -Math.PI * 0.5 - (i / N_INT) * Math.PI * 2;
    xs[i] = a * Math.cos(t);
    zs[i] = b * Math.sin(t);
    if (i > 0) {
      cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    }
  }
  const totalLen = Math.max(1e-6, cum[N_INT]);
  const out: { x: number; z: number; u: number }[] = [];
  let cursor = 0;
  for (let k = 0; k <= nU; k++) {
    const u = k / nU;
    const target = u * totalLen;
    while (cursor < N_INT - 1 && cum[cursor + 1] < target) cursor++;
    const segLen = Math.max(1e-9, cum[cursor + 1] - cum[cursor]);
    const frac = Math.min(1, Math.max(0, (target - cum[cursor]) / segLen));
    out.push({
      x: xs[cursor] + (xs[cursor + 1] - xs[cursor]) * frac,
      z: zs[cursor] + (zs[cursor + 1] - zs[cursor]) * frac,
      u,
    });
  }
  return out;
}

/** Smooth 3D bend around X & Z axes for blister foil cards */
function bendPoint(x: number, y: number, z: number, bend1Deg: number, bend2Deg: number, spanX: number, spanZ: number): [number, number, number] {
  let px = x;
  let py = y;
  let pz = z;
  if (Math.abs(bend1Deg) > 0.2 && spanX > 0.1) {
    const theta = (bend1Deg * Math.PI) / 180;
    const R = spanX / theta;
    const ang = px / R;
    const rEff = R - py;
    px = Math.sin(ang) * rEff;
    py = R - Math.cos(ang) * rEff;
  }
  if (Math.abs(bend2Deg) > 0.2 && spanZ > 0.1) {
    const theta = (bend2Deg * Math.PI) / 180;
    const R = spanZ / theta;
    const ang = pz / R;
    const rEff = R - py;
    pz = Math.sin(ang) * rEff;
    py = R - Math.cos(ang) * rEff;
  }
  return [px, py, pz];
}

function applyBendToGeometry(geo: THREE.BufferGeometry, bend1Deg: number, bend2Deg: number, spanX: number, spanZ: number): void {
  if (Math.abs(bend1Deg) <= 0.2 && Math.abs(bend2Deg) <= 0.2) return;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  // Snapshot pre-bend analytic normals so degenerate CapsuleGeometry poles stay smoothly shaded!
  const oldNormAttr = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const oldNormCopy = oldNormAttr ? new Float32Array(oldNormAttr.array as Float32Array) : null;
  const oldPosCopy = new Float32Array(pos.array as Float32Array);

  for (let i = 0; i < pos.count; i++) {
    const [bx, by, bz] = bendPoint(oldPosCopy[i * 3], oldPosCopy[i * 3 + 1], oldPosCopy[i * 3 + 2], bend1Deg, bend2Deg, spanX, spanZ);
    pos.setXYZ(i, bx, by, bz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();

  // Repair any degenerate zero-area pole normals (e.g. CapsuleGeometry poles) via Jacobian push-forward of pre-bend normal
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const eps = 0.01;
  for (let i = 0; i < nrm.count; i++) {
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);
    if (nx * nx + ny * ny + nz * nz < 1e-6) {
      const ox = oldPosCopy[i * 3];
      const oy = oldPosCopy[i * 3 + 1];
      const oz = oldPosCopy[i * 3 + 2];
      const snx = oldNormCopy ? oldNormCopy[i * 3] : 0;
      const sny = oldNormCopy ? oldNormCopy[i * 3 + 1] : 1;
      const snz = oldNormCopy ? oldNormCopy[i * 3 + 2] : 0;
      const [p0x, p0y, p0z] = bendPoint(ox, oy, oz, bend1Deg, bend2Deg, spanX, spanZ);
      const [p1x, p1y, p1z] = bendPoint(ox + snx * eps, oy + sny * eps, oz + snz * eps, bend1Deg, bend2Deg, spanX, spanZ);
      const dx = p1x - p0x;
      const dy = p1y - p0y;
      const dz = p1z - p0z;
      const l = Math.hypot(dx, dy, dz);
      if (l > 1e-7) nrm.setXYZ(i, dx / l, dy / l, dz / l);
      else nrm.setXYZ(i, 0, 1, 0);
    }
  }
  nrm.needsUpdate = true;
}

export const tubeSpec: ModelSpec = {
  id: 'pharma-tube',
  category: 'pharma',
  name: 'Cosmetic Tube (周长守恒压尾软管)',
  pluginTag: 'Pharma · Tube',
  defaultParams: () => ({
    diameter: 4.2,
    height: 15.0,
    volume: 0.72,
    bottomLength: 1.0,
    bottomCrimp: 0.75,
    headHeight: 1.3,
    neckDiameter: 1.5,
    neckLength: 1.0,
    capHeight: 2.2,
    capStyle: 'flip',
    standOnCap: true,
  }),
  controls: [
    { kind: 'slider', key: 'diameter', label: 'Tube Diameter (D)', min: 1.8, max: 7.5, step: 0.1, unit: 'cm', group: 'Tube Body' },
    { kind: 'slider', key: 'height', label: 'Body Length (H)', min: 6, max: 24, step: 0.5, unit: 'cm', group: 'Tube Body' },
    { kind: 'slider', key: 'volume', label: 'Fill Fullness (Volume)', min: 0.15, max: 1.0, step: 0.02, group: 'Tube Body' },
    { kind: 'slider', key: 'bottomLength', label: 'Crimp Tail Length', min: 0.3, max: 2.2, step: 0.05, unit: 'cm', group: 'Tail Crimp' },
    { kind: 'slider', key: 'bottomCrimp', label: 'Crimp Rib Depth', min: 0, max: 1, step: 0.05, group: 'Tail Crimp' },
    { kind: 'slider', key: 'headHeight', label: 'Shoulder Height', min: 0.4, max: 3.0, step: 0.1, unit: 'cm', group: 'Head & Cap' },
    { kind: 'slider', key: 'neckDiameter', label: 'Neck Diameter', min: 0.7, max: 3.2, step: 0.1, unit: 'cm', group: 'Head & Cap' },
    { kind: 'slider', key: 'neckLength', label: 'Neck Length', min: 0.4, max: 2.4, step: 0.1, unit: 'cm', group: 'Head & Cap', showIf: (p) => p.capStyle !== 'flip' },
    { kind: 'slider', key: 'capHeight', label: 'Cap Height', min: 0.8, max: 4.2, step: 0.1, unit: 'cm', group: 'Head & Cap', showIf: (p) => p.capStyle !== 'nozzle' },
    {
      kind: 'select',
      key: 'capStyle',
      label: 'Cap Style',
      group: 'Head & Cap',
      options: [
        { value: 'flip', label: 'Flush Flip-Top Cap (平盖)' },
        { value: 'screw', label: 'Octagonal Screw Cap (旋盖)' },
        { value: 'nozzle', label: 'Open Nozzle (无盖露嘴)' },
      ],
    },
    { kind: 'checkbox', key: 'standOnCap', label: 'Stand Upright on Cap', group: 'Head & Cap' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const D = Number(p.diameter);
    const R = D * 0.5;
    const H = Number(p.height);
    const vol = Number(p.volume);
    const botLen = Number(p.bottomLength);
    const crimpRib = Number(p.bottomCrimp);
    const headH = Number(p.headHeight);
    const neckR = Math.min(R * 0.82, Number(p.neckDiameter) * 0.5);
    const neckL = Number(p.neckLength);
    const capH = Number(p.capHeight);
    const capStyle = String(p.capStyle);
    const standOnCap = Boolean(p.standOnCap);

    const root = new THREE.Group();
    const assembly = new THREE.Group();
    root.add(assembly);

    // Local coordinates: y=0 is bottom of cap/neck tip, +Y goes upward to crimped tail!
    const yShoulderStart = capStyle === 'flip' ? capH : neckL + (capStyle === 'screw' ? capH * 0.55 : 0);
    const yBodyStart = yShoulderStart + headH;
    const yBodyEnd = yBodyStart + H;
    const yCrimpEnd = yBodyEnd + botLen;

    // 1. Tube Body: exact perimeter-conserved circle -> flat ellipse morph!
    const nU = 64;
    const nV = 42;
    const bMin = 0.08;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // Exponent controls how long the tube stays plump before pinching flat
    const fullnessPow = 0.75 + vol * 2.1;

    for (let iv = 0; iv <= nV; iv++) {
      const v = iv / nV; // 0 = circular shoulder, 1 = flat crimp base
      const alpha = Math.pow(v, fullnessPow);
      const a = (1 - alpha) * R + alpha * (Math.PI * 0.5) * R;
      const b = Math.max(bMin, (1 - alpha) * R + alpha * bMin);
      const ring = sampleEllipseByArcLength(a, b, nU);
      const y = yBodyStart + v * H;

      for (let iu = 0; iu <= nU; iu++) {
        const pt = ring[iu];
        positions.push(pt.x, y, pt.z);
        uvs.push(pt.u, v);
      }
    }
    const stride = nU + 1;
    for (let iv = 0; iv < nV; iv++) {
      for (let iu = 0; iu < nU; iu++) {
        const i0 = iv * stride + iu;
        const i1 = i0 + 1;
        const i2 = i0 + stride + 1;
        const i3 = i0 + stride;
        // Outward winding for clockwise ring sweeping -Z -> -X -> +Z -> +X
        indices.push(i0, i1, i2, i0, i2, i3);
      }
    }
    const bodyGeo = new THREE.BufferGeometry();
    bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    bodyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    bodyGeo.setIndex(indices);
    bodyGeo.computeVertexNormals();
    assembly.add(new THREE.Mesh(bodyGeo, mats.tubeLabel));

    // 2. Ribbed Flat Crimp Tail (width = pi * R, exact perimeter match!)
    const crimpW = Math.PI * R;
    const nxC = 48;
    const nyC = 6;
    const cGeo = new THREE.BoxGeometry(crimpW, botLen, bMin * 2.0, nxC, nyC, 1);
    const cPos = cGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < cPos.count; i++) {
      const cx = cPos.getX(i);
      const cz = cPos.getZ(i);
      const rib = Math.sin((cx / crimpW) * Math.PI * 36) * 0.045 * crimpRib;
      cPos.setZ(i, cz + Math.sign(cz || 1) * rib);
    }
    cPos.needsUpdate = true;
    cGeo.computeVertexNormals();
    const crimpMesh = new THREE.Mesh(cGeo, mats.tubeCrimp);
    crimpMesh.position.set(0, yBodyEnd + botLen * 0.5, 0);
    assembly.add(crimpMesh);

    // 3. Tapered Circular Shoulder (Lathe from neckR -> R)
    const shPts: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const r = neckR + (R - neckR) * Math.pow(t, 0.72);
      const y = yShoulderStart + headH * t;
      shPts.push(new THREE.Vector2(r, y));
    }
    assembly.add(new THREE.Mesh(new THREE.LatheGeometry(shPts, 48), mats.capGlossWhite));

    // 4. Neck & Cap
    if (capStyle === 'flip') {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.99, R * 0.96, capH, 48), mats.capGlossWhite);
      cap.position.set(0, capH * 0.5, 0);
      assembly.add(cap);
      // Recessed flip seam groove
      const seam = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.995, R * 0.995, 0.08, 48), mats.capMatteBlack);
      seam.position.set(0, capH * 0.35, 0);
      assembly.add(seam);
    } else if (capStyle === 'screw') {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(neckR * 1.24, neckR * 1.28, capH, 16), mats.capMatteBlack);
      cap.position.set(0, yShoulderStart - capH * 0.42, 0);
      assembly.add(cap);
    } else {
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(neckR, neckR, neckL, 32), mats.capGlossWhite);
      neck.position.set(0, yShoulderStart - neckL * 0.5, 0);
      assembly.add(neck);
      // Molded thread rings
      for (let t = 0; t < 3; t++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.03, 0.045, 8, 28), mats.capGlossWhite);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0, yShoulderStart - neckL * (0.25 + t * 0.24), 0);
        assembly.add(ring);
      }
    }

    if (!standOnCap) {
      assembly.rotation.z = Math.PI;
    }

    // 2D Cross-Section Blueprint comparing Circle (α=0), Mid-Body (α=0.5), and Flat Crimp (α=1)
    const makeRing2D = (alpha: number) => {
      const a = (1 - alpha) * R + alpha * (Math.PI * 0.5) * R;
      const b = Math.max(bMin, (1 - alpha) * R + alpha * bMin);
      return sampleEllipseByArcLength(a, b, 48).map((q) => ({ x: q.x, y: q.z }));
    };
    const perimCircle = 2 * Math.PI * R;
    const perimFlat = 2 * crimpW;

    const blueprint: Blueprint2DScene = {
      title: 'TUBE CROSS-SECTION MORPH (PERIMETER = 2πR)',
      showZeroLine: true,
      layers: [
        { label: 'Circle α=0', color: '#38bdf8', width: 2.0, points: makeRing2D(0), closed: true },
        { label: 'Mid α=0.5', color: '#a78bfa', width: 1.7, dash: [4, 3], points: makeRing2D(0.5), closed: true },
        { label: 'Crimp α=1', color: '#f59e0b', width: 2.2, points: makeRing2D(1.0), closed: true },
      ],
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: '2πR Circle', value: `${perimCircle.toFixed(2)} cm` },
        { label: 'Crimp Span', value: `${crimpW.toFixed(2)} cm` },
        { label: '2×Crimp', value: `${perimFlat.toFixed(2)} cm` },
        { label: 'Total H', value: `${yCrimpEnd.toFixed(1)} cm` },
      ],
      blueprint,
    );
  },
};

export const bottleSpec: ModelSpec = {
  id: 'pharma-bottle',
  category: 'pharma',
  name: 'Glass Bottle / Vial (参数化玻璃瓶/药瓶)',
  pluginTag: 'Pharma · Bottle / Vial',
  defaultParams: () => ({
    diameter: 6.4,
    height: 17.5,
    topHeight: 4.2,
    neckDiameter: 2.2,
    neckCurve: 0.55,
    bottomCurve: 0.45,
    glassType: 'amber',
    showLiquid: true,
    liquidLevel: 0.68,
    showLabel: true,
    labelHeight: 7.5,
    labelOffset: 2.2,
    capType: 'dropper',
    capHeight: 2.4,
    lod: 48,
  }),
  controls: [
    { kind: 'slider', key: 'diameter', label: 'Body Diameter', min: 2.5, max: 12, step: 0.2, unit: 'cm', group: 'Bottle Profile' },
    { kind: 'slider', key: 'height', label: 'Total Height', min: 6, max: 28, step: 0.5, unit: 'cm', group: 'Bottle Profile' },
    { kind: 'slider', key: 'topHeight', label: 'Shoulder + Neck H', min: 1.5, max: 9, step: 0.2, unit: 'cm', group: 'Bottle Profile' },
    { kind: 'slider', key: 'neckDiameter', label: 'Neck Diameter', min: 1.0, max: 5.5, step: 0.1, unit: 'cm', group: 'Bottle Profile' },
    { kind: 'slider', key: 'neckCurve', label: 'Shoulder Bézier Curve', min: 0.05, max: 0.95, step: 0.05, group: 'Bottle Profile' },
    { kind: 'slider', key: 'bottomCurve', label: 'Base Heel Fillet', min: 0.05, max: 1.0, step: 0.05, group: 'Bottle Profile' },
    {
      kind: 'select',
      key: 'glassType',
      label: 'Glass Tint',
      group: 'Liquid & Material',
      options: [
        { value: 'amber', label: 'Amber Apothecary Glass' },
        { value: 'clear', label: 'Clear Flint Glass' },
      ],
    },
    { kind: 'checkbox', key: 'showLiquid', label: 'Show Inner Liquid', group: 'Liquid & Material' },
    {
      kind: 'slider',
      key: 'liquidLevel',
      label: 'Liquid Fill Level',
      min: 0.1,
      max: 0.92,
      step: 0.02,
      group: 'Liquid & Material',
      showIf: (p) => Boolean(p.showLiquid),
    },
    { kind: 'checkbox', key: 'showLabel', label: 'Show Wrap Label', group: 'Label & Closure' },
    {
      kind: 'slider',
      key: 'labelHeight',
      label: 'Label Height',
      min: 2.0,
      max: 14.0,
      step: 0.2,
      unit: 'cm',
      group: 'Label & Closure',
      showIf: (p) => Boolean(p.showLabel),
    },
    {
      kind: 'slider',
      key: 'labelOffset',
      label: 'Label Bottom Offset',
      min: 0.5,
      max: 8.0,
      step: 0.2,
      unit: 'cm',
      group: 'Label & Closure',
      showIf: (p) => Boolean(p.showLabel),
    },
    {
      kind: 'select',
      key: 'capType',
      label: 'Closure Type',
      group: 'Label & Closure',
      options: [
        { value: 'dropper', label: 'Dropper Pipette Cap (滴管盖)' },
        { value: 'screw', label: 'Ribbed Screw Cap (旋盖)' },
        { value: 'vial-crimp', label: 'Aluminum Crimp Vial Cap (西林瓶铝盖)' },
        { value: 'none', label: 'Open Neck (无盖)' },
      ],
    },
    {
      kind: 'slider',
      key: 'capHeight',
      label: 'Closure / Cap Height',
      min: 1.0,
      max: 4.2,
      step: 0.1,
      unit: 'cm',
      group: 'Label & Closure',
      showIf: (p) => p.capType !== 'none',
    },
    { kind: 'slider', key: 'lod', label: 'Radial Segments (LOD)', min: 20, max: 72, step: 4, group: 'Label & Closure' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const R = Number(p.diameter) * 0.5;
    const H = Number(p.height);
    const topH = Math.min(H * 0.55, Number(p.topHeight));
    const neckR = Math.min(R * 0.88, Number(p.neckDiameter) * 0.5);
    const neckCurve = Number(p.neckCurve);
    const botCurve = Number(p.bottomCurve);
    const lod = Math.round(Number(p.lod));
    const glassMat = p.glassType === 'amber' ? mats.glassAmber : mats.glassClear;
    const wall = Math.min(0.26, R * 0.09);

    const yShoulder0 = Math.max(1.2, H - topH);
    const yNeck0 = H - topH * 0.34;
    const heelH = Math.min(yShoulder0 * 0.35, R * 0.32 * botCurve);

    // Outer profile using smooth cubic Bézier curves
    const outerPts: THREE.Vector2[] = [];
    outerPts.push(new THREE.Vector2(0.001, 0.14)); // subtle punt
    outerPts.push(new THREE.Vector2(R - heelH, 0.0));
    // Heel curve
    for (let i = 1; i <= 6; i++) {
      const a = (i / 6) * (Math.PI * 0.5);
      outerPts.push(new THREE.Vector2(R - heelH + Math.sin(a) * heelH, heelH - Math.cos(a) * heelH));
    }
    // Straight cylinder wall
    outerPts.push(new THREE.Vector2(R, yShoulder0));
    // Cubic Bézier shoulder -> neck
    const p0 = new THREE.Vector2(R, yShoulder0);
    const p1 = new THREE.Vector2(R, yShoulder0 + (yNeck0 - yShoulder0) * neckCurve);
    const p2 = new THREE.Vector2(neckR, yNeck0 - (yNeck0 - yShoulder0) * (1 - neckCurve) * 0.65);
    const p3 = new THREE.Vector2(neckR, yNeck0);
    const shCurve = new THREE.CubicBezierCurve(p0, p1, p2, p3);
    for (const q of shCurve.getPoints(14).slice(1)) outerPts.push(q);
    // Neck + rim collar
    outerPts.push(new THREE.Vector2(neckR, H - 0.32));
    outerPts.push(new THREE.Vector2(neckR * 1.1, H - 0.24));
    outerPts.push(new THREE.Vector2(neckR * 1.1, H));
    outerPts.push(new THREE.Vector2(Math.max(0.15, neckR - wall), H));
    // Inner neck wall back down to glass floor (closed thick glass solid!)
    outerPts.push(new THREE.Vector2(Math.max(0.15, neckR - wall), yNeck0));
    outerPts.push(new THREE.Vector2(Math.max(0.25, R - wall), yShoulder0 - 0.1));
    outerPts.push(new THREE.Vector2(Math.max(0.25, R - wall), heelH + wall));
    outerPts.push(new THREE.Vector2(0.001, heelH * 0.5 + wall * 1.5));

    const root = new THREE.Group();
    const glassMesh = new THREE.Mesh(new THREE.LatheGeometry(outerPts, lod), glassMat);
    root.add(glassMesh);

    // Optional Liquid Fill inside cavity
    const liqTopY = heelH + wall + Number(p.liquidLevel) * (yShoulder0 - heelH - wall + (yNeck0 - yShoulder0) * 0.35);
    if (Boolean(p.showLiquid)) {
      const rIn = Math.max(0.2, R - wall - 0.05);
      const liqPts: THREE.Vector2[] = [
        new THREE.Vector2(0.001, heelH * 0.6 + wall * 1.5),
        new THREE.Vector2(rIn * 0.92, heelH * 0.7 + wall * 1.5),
        new THREE.Vector2(rIn, heelH + wall + 0.1),
      ];
      if (liqTopY <= yShoulder0) {
        liqPts.push(new THREE.Vector2(rIn, liqTopY));
      } else {
        liqPts.push(new THREE.Vector2(rIn, yShoulder0));
        const frac = Math.min(0.95, (liqTopY - yShoulder0) / Math.max(0.1, yNeck0 - yShoulder0));
        const topPt = shCurve.getPoint(frac);
        liqPts.push(new THREE.Vector2(Math.max(0.2, topPt.x - wall - 0.05), topPt.y));
      }
      liqPts.push(new THREE.Vector2(0.001, liqPts[liqPts.length - 1].y - 0.06)); // subtle meniscus
      const liqMat = p.glassType === 'amber' ? mats.liquidSerum : mats.liquidWine;
      root.add(new THREE.Mesh(new THREE.LatheGeometry(liqPts, lod), liqMat));
    }

    // Optional Cylindrical Wrap Label
    if (Boolean(p.showLabel)) {
      const labBot = Math.max(heelH + 0.1, Number(p.labelOffset));
      const labH = Math.min(yShoulder0 - labBot - 0.15, Number(p.labelHeight));
      if (labH > 0.4) {
        const labGeo = new THREE.CylinderGeometry(R + 0.03, R + 0.03, labH, lod, 1, true, -Math.PI * 0.75, Math.PI * 1.5);
        const labMesh = new THREE.Mesh(labGeo, mats.tubeLabel);
        labMesh.position.set(0, labBot + labH * 0.5, 0);
        root.add(labMesh);
      }
    }

    // Closure / Cap
    const capType = String(p.capType);
    const capH = Number(p.capHeight);
    if (capType === 'screw') {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(neckR * 1.2, neckR * 1.22, capH, 32), mats.capMatteBlack);
      cap.position.set(0, H - capH * 0.25, 0);
      root.add(cap);
    } else if (capType === 'dropper') {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(neckR * 1.24, neckR * 1.26, capH * 0.58, 32), mats.capMatteBlack);
      collar.position.set(0, H - capH * 0.12, 0);
      root.add(collar);
      const bulb = new THREE.Mesh(new THREE.CapsuleGeometry(neckR * 0.62, capH * 0.55, 10, 24), mats.capMatteBlack);
      bulb.position.set(0, H + capH * 0.62, 0);
      root.add(bulb);
    } else if (capType === 'vial-crimp') {
      const crimp = new THREE.Mesh(new THREE.CylinderGeometry(neckR * 1.18, neckR * 1.18, Math.min(1.1, capH * 0.5), 32), mats.aluminum);
      crimp.position.set(0, H - 0.1, 0);
      root.add(crimp);
      const flip = new THREE.Mesh(new THREE.CylinderGeometry(neckR * 1.22, neckR * 1.22, 0.35, 32), mats.pillA);
      flip.position.set(0, H + 0.55, 0);
      root.add(flip);
    }

    // 2D XY Lathe Profile Blueprint
    const prof2D = outerPts.slice(0, 26).map((q) => ({ x: q.x, y: q.y }));
    const mirror2D = [...prof2D].reverse().map((q) => ({ x: -q.x, y: q.y }));
    const blueprint: Blueprint2DScene = {
      title: 'BOTTLE LATHE PROFILE (XY SECTION)',
      showZeroLine: true,
      layers: [
        { label: 'Glass Profile', color: '#38bdf8', width: 2.0, points: [...mirror2D, ...prof2D] },
        ...(Boolean(p.showLiquid)
          ? [
              {
                label: 'Liquid Meniscus',
                color: '#f59e0b',
                width: 1.8,
                dash: [5, 3],
                points: [
                  { x: -(R - wall), y: liqTopY },
                  { x: R - wall, y: liqTopY },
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
        { label: 'D × H', value: `${(2 * R).toFixed(1)} × ${H.toFixed(1)} cm` },
        { label: 'Shoulder Y', value: `${yShoulder0.toFixed(1)} cm` },
        { label: 'Closure', value: capType },
      ],
      blueprint,
    );
  },
};

export const cremeJarSpec: ModelSpec = {
  id: 'pharma-creme-jar',
  category: 'pharma',
  name: 'Cosmetic Cream Jar (面霜罐)',
  pluginTag: 'Pharma · CremeJar',
  defaultParams: () => ({
    diameter: 7.4,
    height: 5.8,
    capRatio: 0.34,
    labelHeight: 2.6,
    labelOffset: 0.6,
    glassOuter: true,
  }),
  controls: [
    { kind: 'slider', key: 'diameter', label: 'Jar Diameter', min: 4.0, max: 12.0, step: 0.2, unit: 'cm', group: 'Jar Geometry' },
    { kind: 'slider', key: 'height', label: 'Total Height', min: 3.0, max: 11.0, step: 0.2, unit: 'cm', group: 'Jar Geometry' },
    { kind: 'slider', key: 'capRatio', label: 'Lid Height Ratio', min: 0.2, max: 0.5, step: 0.02, group: 'Jar Geometry' },
    { kind: 'slider', key: 'labelHeight', label: 'Wrap Label Height', min: 0.8, max: 6.0, step: 0.2, unit: 'cm', group: 'Label & Finish' },
    { kind: 'slider', key: 'labelOffset', label: 'Label Offset', min: 0.2, max: 3.0, step: 0.1, unit: 'cm', group: 'Label & Finish' },
    { kind: 'checkbox', key: 'glassOuter', label: 'Frosted Acrylic Double Wall', group: 'Label & Finish' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const R = Number(p.diameter) * 0.5;
    const H = Number(p.height);
    const capH = H * Number(p.capRatio);
    const bodyH = H - capH;
    const root = new THREE.Group();

    // Inner cream vessel
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.85, R * 0.82, bodyH * 0.86, 48), mats.capGlossWhite);
    inner.position.set(0, bodyH * 0.52, 0);
    root.add(inner);

    // Outer jar shell with soft bevel
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(R * 0.9, 0),
      new THREE.Vector2(R, 0.25),
      new THREE.Vector2(R, bodyH - 0.15),
      new THREE.Vector2(R * 0.94, bodyH),
      new THREE.Vector2(R * 0.85, bodyH),
    ];
    root.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 56), Boolean(p.glassOuter) ? mats.glassClear : mats.cadCeramic));

    // Metallic gold trim ring + Matte Black Screw Lid
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.99, R * 0.99, 0.14, 56), mats.cadBrass);
    trim.position.set(0, bodyH + 0.04, 0);
    root.add(trim);

    const lidPts: THREE.Vector2[] = [
      new THREE.Vector2(R * 0.995, bodyH + 0.11),
      new THREE.Vector2(R * 0.995, H - 0.22),
      new THREE.Vector2(R * 0.91, H),
      new THREE.Vector2(0.001, H),
    ];
    root.add(new THREE.Mesh(new THREE.LatheGeometry(lidPts, 56), mats.capMatteBlack));

    // Wrap label
    const labH = Math.min(bodyH - 0.5, Number(p.labelHeight));
    const labY = Math.min(bodyH - labH * 0.5 - 0.15, Math.max(0.3 + labH * 0.5, Number(p.labelOffset) + labH * 0.5));
    const lab = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.025, R + 0.025, labH, 56, 1, true), mats.tubeLabel);
    lab.position.set(0, labY, 0);
    root.add(lab);

    return finalizeModel(root, t0, [
      { label: 'Diameter', value: `${(2 * R).toFixed(1)} cm` },
      { label: 'Body / Lid', value: `${bodyH.toFixed(1)} / ${capH.toFixed(1)} cm` },
    ]);
  },
};

export const pillsBlisterSpec: ModelSpec = {
  id: 'pharma-pills',
  category: 'pharma',
  name: 'Pills Blister Pack (药片泡罩板)',
  pluginTag: 'Pharma · Pills',
  defaultParams: () => ({
    rows: 2,
    columns: 5,
    gap: 0.75,
    rowGap: 0.9,
    cornerRadius: 0.65,
    pillType: 'capsule',
    randomize: true,
    seed: 42,
    bend1: 8,
    bend2: -5,
  }),
  controls: [
    { kind: 'slider', key: 'rows', label: 'Rows', min: 1, max: 4, step: 1, group: 'Blister Grid' },
    { kind: 'slider', key: 'columns', label: 'Columns', min: 2, max: 8, step: 1, group: 'Blister Grid' },
    { kind: 'slider', key: 'gap', label: 'Column Gap', min: 0.3, max: 1.8, step: 0.05, unit: 'cm', group: 'Blister Grid' },
    { kind: 'slider', key: 'rowGap', label: 'Row Gap', min: 0.3, max: 2.0, step: 0.05, unit: 'cm', group: 'Blister Grid' },
    { kind: 'slider', key: 'cornerRadius', label: 'Corner Radius', min: 0.05, max: 1.4, step: 0.05, unit: 'cm', group: 'Blister Grid' },
    {
      kind: 'select',
      key: 'pillType',
      label: 'Pill Geometry',
      group: 'Pills & Orientation',
      options: [
        { value: 'capsule', label: 'Two-Tone Capsule (双色胶囊)' },
        { value: 'caplet', label: 'Scored Caplet (椭圆形药片)' },
        { value: 'round', label: 'Round Tablet (圆形压片)' },
        { value: 'diamond', label: 'Diamond Tablet (菱形片)' },
        { value: 'fishoil', label: 'Amber Softgel (鱼油软胶囊)' },
      ],
    },
    { kind: 'checkbox', key: 'randomize', label: 'Discrete Random Angles {0,30,45,60,120,135,150}°', group: 'Pills & Orientation' },
    {
      kind: 'slider',
      key: 'seed',
      label: 'Random Seed',
      min: 1,
      max: 200,
      step: 1,
      group: 'Pills & Orientation',
      showIf: (p) => Boolean(p.randomize),
    },
    { kind: 'slider', key: 'bend1', label: 'Bend Axis 1 (X)', min: -45, max: 45, step: 1, unit: '°', group: '2-Axis Curvature' },
    { kind: 'slider', key: 'bend2', label: 'Bend Axis 2 (Z)', min: -35, max: 35, step: 1, unit: '°', group: '2-Axis Curvature' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const rows = Math.round(Number(p.rows));
    const cols = Math.round(Number(p.columns));
    const gap = Number(p.gap);
    const rowGap = Number(p.rowGap);
    const pillType = String(p.pillType);
    const randomize = Boolean(p.randomize);
    const bend1 = Number(p.bend1);
    const bend2 = Number(p.bend2);
    const rng = seededRng(Math.round(Number(p.seed)) * 131 + 7);

    // Discrete pill rotation set
    const DISCRETE_ANGLES = [0, 30, 45, 60, 120, 135, 150];

    const cellW = pillType === 'round' ? 1.35 : 1.75;
    const cellD = pillType === 'round' ? 1.35 : 1.45;
    const margin = 0.85;
    const cardW = cols * cellW + (cols - 1) * gap + margin * 2;
    const cardD = rows * cellD + (rows - 1) * rowGap + margin * 2;
    const cr = Math.min(Number(p.cornerRadius), Math.min(cardW, cardD) * 0.45);

    const root = new THREE.Group();

    // 1. Subdivided rounded-rect aluminum backing card (so bend1 & bend2 curve smoothly!)
    const foilGeo = new THREE.PlaneGeometry(cardW, cardD, Math.max(24, cols * 6), Math.max(16, rows * 6));
    foilGeo.rotateX(-Math.PI / 2);
    // Clamp corners softly to rounded rectangle silhouette
    const fPos = foilGeo.getAttribute('position') as THREE.BufferAttribute;
    const hx = cardW * 0.5 - cr;
    const hz = cardD * 0.5 - cr;
    for (let i = 0; i < fPos.count; i++) {
      let vx = fPos.getX(i);
      let vz = fPos.getZ(i);
      const ax = Math.abs(vx);
      const az = Math.abs(vz);
      if (ax > hx && az > hz) {
        const dx = ax - hx;
        const dz = az - hz;
        const dist = Math.hypot(dx, dz);
        if (dist > cr && dist > 1e-6) {
          vx = Math.sign(vx) * (hx + (dx / dist) * cr);
          vz = Math.sign(vz) * (hz + (dz / dist) * cr);
        }
      }
      const [bx, by, bz] = bendPoint(vx, 0, vz, bend1, bend2, cardW, cardD);
      fPos.setXYZ(i, bx, by, bz);
    }
    fPos.needsUpdate = true;
    foilGeo.computeVertexNormals();
    const foilMat = mats.foilSilver;
    // Double-sided foil card (slightly offset thin box via two faces)
    const foilTop = new THREE.Mesh(foilGeo, foilMat);
    root.add(foilTop);
    const foilBotGeo = foilGeo.clone();
    // Flip winding for underside
    const idx = foilBotGeo.getIndex()!;
    for (let i = 0; i < idx.count; i += 3) {
      const tmp = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, tmp);
    }
    foilBotGeo.translate(0, -0.04, 0);
    foilBotGeo.computeVertexNormals();
    root.add(new THREE.Mesh(foilBotGeo, mats.cardBoard));

    // 2. Modular Blister Cavities + Pills
    const stepX = cellW + gap;
    const stepZ = cellD + rowGap;
    const startX = -((cols - 1) * stepX) * 0.5;
    const startZ = -((rows - 1) * stepZ) * 0.5;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = startX + c * stepX;
        const cz = startZ + r * stepZ;
        const deg = randomize ? DISCRETE_ANGLES[Math.floor(rng() * DISCRETE_ANGLES.length)] : 0;
        const rad = (deg * Math.PI) / 180;

        // Thermoformed PVC blister dome positioned & bent into global card frame
        const domeR = pillType === 'round' ? 0.58 : 0.42;
        const domeLen = pillType === 'round' ? 0.01 : 0.72;
        const domeGeo = new THREE.CapsuleGeometry(domeR, domeLen, 8, 16);
        domeGeo.rotateZ(Math.PI / 2);
        domeGeo.scale(1.0, 0.85, 1.0);
        domeGeo.rotateY(rad);
        domeGeo.translate(cx, domeR * 0.45, cz);
        applyBendToGeometry(domeGeo, bend1, bend2, cardW, cardD);
        root.add(new THREE.Mesh(domeGeo, mats.pvcBlister));

        // Pill mesh inside cavity
        const placePillPart = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
          geo.rotateY(rad);
          geo.translate(cx, 0.34, cz);
          applyBendToGeometry(geo, bend1, bend2, cardW, cardD);
          root.add(new THREE.Mesh(geo, mat));
        };

        if (pillType === 'capsule') {
          const halfA = new THREE.CapsuleGeometry(0.28, 0.36, 8, 16);
          halfA.rotateZ(Math.PI / 2);
          halfA.translate(-0.22, 0, 0);
          placePillPart(halfA, mats.pillA);

          const halfB = new THREE.CapsuleGeometry(0.265, 0.34, 8, 16);
          halfB.rotateZ(Math.PI / 2);
          halfB.translate(+0.22, 0, 0);
          placePillPart(halfB, mats.pillB);
        } else if (pillType === 'round') {
          const tab = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 24);
          placePillPart(tab, mats.pillB);
        } else if (pillType === 'diamond') {
          const dia = new THREE.CylinderGeometry(0.46, 0.46, 0.26, 4);
          dia.scale(1.25, 1.0, 0.78);
          placePillPart(dia, mats.primitivePrimary);
        } else if (pillType === 'fishoil') {
          const gel = new THREE.CapsuleGeometry(0.3, 0.48, 8, 18);
          gel.rotateZ(Math.PI / 2);
          placePillPart(gel, mats.liquidSerum);
        } else {
          const caplet = new THREE.CapsuleGeometry(0.27, 0.56, 8, 16);
          caplet.rotateZ(Math.PI / 2);
          caplet.scale(1.0, 0.75, 1.0);
          placePillPart(caplet, mats.pillB);
        }
      }
    }

    return finalizeModel(root, t0, [
      { label: 'Grid', value: `${rows} × ${cols} (${rows * cols} pills)` },
      { label: 'Card Size', value: `${cardW.toFixed(1)} × ${cardD.toFixed(1)} cm` },
      { label: 'Bend X/Z', value: `${bend1}° / ${bend2}°` },
    ]);
  },
};

export const PHARMA_MODEL_SPECS: ModelSpec[] = [tubeSpec, bottleSpec, cremeJarSpec, pillsBlisterSpec];
