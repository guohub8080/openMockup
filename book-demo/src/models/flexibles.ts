/**
 * Parametric Flexible Pouches & Paper Bag Builders:
 * 1. FlexiblePouch (Doypack 4-patch, GussetedBag 6-patch, PillowBag 2-patch, SachetBag 2-patch):
 *    - Zero-gravity soft-body pressure inflation solver
 *    - volume in [0, 1] maps directly to simulation time / inflation step count
 *    - Deterministic seed-based wrinkle & asymmetry perturbation (asymmetry, deformation, seed)
 *    - Midpoint heat-seal seam welding 0.5*(vA + vB) + sharp heat-seal crimp fins
 * 2. PaperBag:
 *    - Pleated V-fold side gussets, spread opening (1 - spread), 4 handle modes, exact floor grounding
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
 * Soft-body pressure-inflated flexible pouch builder:
 * Runs iterative zero-gravity membrane inflation (normal gas pressure + Hooke stretch kLST=0.5 + bend kBend=0.1)
 * with fixed heat-seal boundaries and deterministic wrinkle perturbation!
 */
function buildInflatedPouch(
  bagKind: 'doypack' | 'gusseted' | 'pillow' | 'sachet',
  W: number,
  H: number,
  T: number,
  topSeal: number,
  botSeal: number,
  sideSeal: number,
  volume: number,
  asymmetry: number,
  deformation: number,
  seed: number,
  mats: StudioMaterialLibrary,
): { group: THREE.Group; blueprint: Blueprint2DScene; simSteps: number; maxDepth: number } {
  const rng = seededRng(Math.round(seed) * 97 + 13);
  const nx = 34;
  const ny = 42;
  const simSteps = Math.max(4, Math.round(volume * 44));

  // Precompute deterministic low-frequency wrinkle harmonic phases from seed
  const phases = Array.from({ length: 6 }, () => rng() * Math.PI * 2);
  const asymShift = (rng() - 0.5) * 2.0 * asymmetry;

  // Height field Z(u, v) for Front (+Z) and Back (-Z) membranes on grid (nx+1) x (ny+1)
  const cols = nx + 1;
  const rows = ny + 1;
  const count = cols * rows;
  const zFront = new Float32Array(count);
  const zBack = new Float32Array(count);
  const pinned = new Uint8Array(count);
  const gussetPin = new Float32Array(count); // target minimum thickness for bottom/side gussets

  const topFrac = Math.min(0.28, topSeal / H);
  const botFrac = bagKind === 'doypack' ? 0.02 : Math.min(0.28, botSeal / H);
  const sideFrac = bagKind === 'pillow' ? 0.0 : Math.min(0.22, sideSeal / W);

  // Target half-thickness scale determined by pouch geometry + volume
  const maxHalfT =
    bagKind === 'sachet'
      ? Math.min(W, H) * 0.14 * (0.15 + 0.85 * volume)
      : bagKind === 'pillow'
        ? Math.min(W, H) * 0.24 * (0.2 + 0.8 * volume)
        : bagKind === 'doypack'
          ? Math.max(T * 0.5, W * 0.24) * (0.25 + 0.75 * volume)
          : T * 0.5 * (0.3 + 0.7 * volume);

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / ny; // 0 = bottom, 1 = top
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / nx; // 0 = left, 1 = right
      const idx = iy * cols + ix;

      const inTopSeal = v >= 1.0 - topFrac;
      const inBotSeal = v <= botFrac;
      const inSideSeal = u <= sideFrac || u >= 1.0 - sideFrac;

      if (inTopSeal || (bagKind !== 'doypack' && inBotSeal) || (bagKind !== 'gusseted' && inSideSeal)) {
        pinned[idx] = 1;
        zFront[idx] = 0.02;
        zBack[idx] = -0.02;
      } else if (bagKind === 'doypack' && v < 0.18) {
        // Doypack standing oval bottom gusset expands widely near base (v -> 0)!
        const arch = Math.sin(u * Math.PI);
        const baseFade = 1.0 - v / 0.18;
        const gDepth = maxHalfT * 1.05 * Math.pow(arch, 0.55) * baseFade;
        gussetPin[idx] = gDepth;
        zFront[idx] = Math.max(0.05, gDepth);
        zBack[idx] = -Math.max(0.05, gDepth);
        if (iy === 0) pinned[idx] = 1;
      } else if (bagKind === 'gusseted' && (u < 0.08 || u > 0.92)) {
        // Side gusset pleats maintain box-like side thickness T/2
        const vMask = Math.sin(Math.min(1, Math.max(0, (v - botFrac) / (1 - topFrac - botFrac))) * Math.PI);
        const gDepth = maxHalfT * Math.pow(vMask, 0.35);
        gussetPin[idx] = gDepth;
        zFront[idx] = gDepth;
        zBack[idx] = -gDepth;
      } else {
        zFront[idx] = 0.04;
        zBack[idx] = -0.04;
      }
    }
  }

  // Iterative Zero-Gravity Soft-Body Membrane Pressure Solver (kLST = 0.5, kBend = 0.1)
  const tmpF = new Float32Array(count);
  const tmpB = new Float32Array(count);
  const kLST = 0.5;
  const kBend = 0.1;
  const pressure = (maxHalfT / Math.max(10, simSteps)) * 1.48;

  for (let step = 0; step < simSteps; step++) {
    for (let iy = 1; iy < rows - 1; iy++) {
      const v = iy / ny;
      // Gravity-like settle bias in Doypack (heavier lower belly)
      const bellyProfile = bagKind === 'doypack' ? 1.35 - 0.85 * v : 1.0;
      for (let ix = 1; ix < cols - 1; ix++) {
        const idx = iy * cols + ix;
        if (pinned[idx]) {
          tmpF[idx] = zFront[idx];
          tmpB[idx] = zBack[idx];
          continue;
        }
        const avgF = 0.25 * (zFront[idx - 1] + zFront[idx + 1] + zFront[idx - cols] + zFront[idx + cols]);
        const avgB = 0.25 * (zBack[idx - 1] + zBack[idx + 1] + zBack[idx - cols] + zBack[idx + cols]);
        // Distance-2 bending neighbor average
        const ix2L = Math.max(0, ix - 2);
        const ix2R = Math.min(nx, ix + 2);
        const iy2D = Math.max(0, iy - 2);
        const iy2U = Math.min(ny, iy + 2);
        const bendF = 0.25 * (zFront[iy * cols + ix2L] + zFront[iy * cols + ix2R] + zFront[iy2D * cols + ix] + zFront[iy2U * cols + ix]);
        const bendB = 0.25 * (zBack[iy * cols + ix2L] + zBack[iy * cols + ix2R] + zBack[iy2D * cols + ix] + zBack[iy2U * cols + ix]);

        const nextF = (1 - kLST - kBend) * zFront[idx] + kLST * avgF + kBend * bendF + pressure * bellyProfile;
        const nextB = (1 - kLST - kBend) * zBack[idx] + kLST * avgB + kBend * bendB - pressure * bellyProfile;
        tmpF[idx] = Math.max(gussetPin[idx], Math.min(maxHalfT * 1.25, nextF));
        tmpB[idx] = -Math.max(gussetPin[idx], Math.min(maxHalfT * 1.25, -nextB));
      }
    }
    for (let iy = 1; iy < rows - 1; iy++) {
      for (let ix = 1; ix < cols - 1; ix++) {
        const idx = iy * cols + ix;
        if (!pinned[idx]) {
          zFront[idx] = tmpF[idx];
          zBack[idx] = tmpB[idx];
        }
      }
    }
  }

  // Apply deterministic wrinkle harmonics + asymmetry + X-foreshortening (inextensible film pull-in!)
  const posF = new Float32Array(count * 3);
  const posB = new Float32Array(count * 3);
  let maxDepth = 0;

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / ny;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / nx;
      const idx = iy * cols + ix;
      const env = pinned[idx] ? 0 : Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      const wrinkle =
        deformation *
        env *
        maxHalfT *
        0.16 *
        (Math.sin(u * 11 + v * 7 + phases[0]) +
          0.6 * Math.cos(u * 17 - v * 13 + phases[1]) +
          0.4 * Math.sin(v * 23 + phases[2]));
      const asym = asymShift * env * maxHalfT * 0.22 * (u - 0.5);

      const zf = zFront[idx] + wrinkle + asym;
      const zb = zBack[idx] - wrinkle * 0.85 + asym * 0.6;
      maxDepth = Math.max(maxDepth, zf - zb);

      // Inextensible width pull-in as bag inflates (conservation of film perimeter!)
      const zMag = 0.5 * (zf - zb);
      const shrinkX = 1.0 - Math.min(0.14, (zMag / Math.max(1, W)) * 0.42);
      const x = (u - 0.5) * W * shrinkX;
      const y = v * H;

      posF[idx * 3] = x;
      posF[idx * 3 + 1] = y;
      posF[idx * 3 + 2] = zf;

      posB[idx * 3] = x;
      posB[idx * 3 + 1] = y;
      posB[idx * 3 + 2] = zb;
    }
  }

  // Exact midpoint heat-seal seam welding along outer perimeter (0.5*(vA + vB))
  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      const idx = iy * cols + ix;
      if (ix === 0 || ix === nx || iy === ny || (bagKind !== 'doypack' && iy === 0)) {
        const mz = 0.5 * (posF[idx * 3 + 2] + posB[idx * 3 + 2]);
        posF[idx * 3 + 2] = mz + 0.015;
        posB[idx * 3 + 2] = mz - 0.015;
      }
    }
  }

  const buildHalf = (positions: Float32Array, flip: boolean, matMain: THREE.Material): THREE.Group => {
    const grp = new THREE.Group();
    const uvs = new Float32Array(count * 2);
    for (let iy = 0; iy < rows; iy++) {
      for (let ix = 0; ix < cols; ix++) {
        const idx = iy * cols + ix;
        uvs[idx * 2] = flip ? 1 - ix / nx : ix / nx;
        uvs[idx * 2 + 1] = iy / ny;
      }
    }
    const bodyIdx: number[] = [];
    const sealIdx: number[] = [];
    for (let iy = 0; iy < ny; iy++) {
      const vMid = (iy + 0.5) / ny;
      for (let ix = 0; ix < nx; ix++) {
        const uMid = (ix + 0.5) / nx;
        const a = iy * cols + ix;
        const b = a + 1;
        const c = a + cols + 1;
        const d = a + cols;
        const isSeal =
          vMid >= 1.0 - topFrac ||
          (bagKind !== 'doypack' && vMid <= botFrac) ||
          (bagKind !== 'gusseted' && (uMid <= sideFrac || uMid >= 1.0 - sideFrac));
        const target = isSeal ? sealIdx : bodyIdx;
        if (!flip) target.push(a, b, c, a, c, d);
        else target.push(a, c, b, a, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex([...bodyIdx, ...sealIdx]);
    geo.addGroup(0, bodyIdx.length, 0);
    geo.addGroup(bodyIdx.length, sealIdx.length, 1);
    geo.computeVertexNormals();
    grp.add(new THREE.Mesh(geo, [matMain, mats.pouchSeal]));
    return grp;
  };

  const root = new THREE.Group();
  root.add(buildHalf(posF, false, mats.pouchFront));
  root.add(buildHalf(posB, true, mats.pouchBack));

  // Doypack oval bottom gusset floor cap + PillowBag / GussetedBag center back fin seal
  if (bagKind === 'doypack') {
    const botPos: number[] = [];
    const botUv: number[] = [];
    const botIdx: number[] = [];
    for (let ix = 0; ix <= nx; ix++) {
      const idx = ix;
      const u = ix / nx;
      botPos.push(posF[idx * 3], 0.0, posF[idx * 3 + 2]);
      botUv.push(u, 1.0);
      botPos.push(posB[idx * 3], 0.0, posB[idx * 3 + 2]);
      botUv.push(u, 0.0);
    }
    for (let ix = 0; ix < nx; ix++) {
      const a = ix * 2, b = a + 1, c = a + 3, d = a + 2;
      botIdx.push(a, b, c, a, c, d);
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(botPos, 3));
    bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(botUv, 2));
    bGeo.setIndex(botIdx);
    bGeo.computeVertexNormals();
    root.add(new THREE.Mesh(bGeo, mats.pouchSeal));
  } else if (bagKind === 'pillow' || bagKind === 'gusseted') {
    // Signature vertical back fin seal anchored onto the actual solved back membrane surface
    const finDepth = Math.max(0.5, sideSeal * 0.9);
    const midIdx = Math.floor(ny * 0.5) * cols + Math.floor(nx * 0.5);
    const midBackZ = posB[midIdx * 3 + 2];
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, H * 0.94, finDepth), mats.pouchSeal);
    fin.position.set(0, H * 0.5, midBackZ - finDepth * 0.35);
    fin.rotation.y = 0.25;
    root.add(fin);
  }

  // 2D YZ Mid-plane cross-section blueprint (shows pouch inflation profile!)
  const midIx = Math.floor(nx * 0.5);
  const frontCurve: { x: number; y: number }[] = [];
  const backCurve: { x: number; y: number }[] = [];
  for (let iy = 0; iy < rows; iy++) {
    const idx = iy * cols + midIx;
    frontCurve.push({ x: posF[idx * 3 + 2], y: posF[idx * 3 + 1] });
    backCurve.push({ x: posB[idx * 3 + 2], y: posB[idx * 3 + 1] });
  }
  const blueprint: Blueprint2DScene = {
    title: `YZ INFLATION PROFILE · ${bagKind.toUpperCase()} (steps=${simSteps})`,
    layers: [
      { label: 'Front Film', color: '#38bdf8', width: 2.2, points: frontCurve },
      { label: 'Back Film', color: '#f59e0b', width: 2.2, points: backCurve },
    ],
    showZeroLine: true,
  };

  return { group: root, blueprint, simSteps, maxDepth };
}

export const flexiblePouchSpec: ModelSpec = {
  id: 'flexible-pouch',
  category: 'flexibles',
  name: 'Flexible Pouch (自立/风琴/枕式/小袋)',
  pluginTag: 'Flexibles · SoftBody',
  defaultParams: () => ({
    bagKind: 'doypack',
    width: 14.0,
    height: 21.0,
    thickness: 7.0,
    topSeal: 2.0,
    bottomSeal: 1.4,
    sideSeal: 1.0,
    volume: 0.72,
    asymmetry: 0.25,
    deformation: 0.35,
    seed: 100,
  }),
  controls: [
    {
      kind: 'select',
      key: 'bagKind',
      label: 'Pouch Type',
      group: 'Soft-Body Pouch',
      options: [
        { value: 'doypack', label: 'Doypack (自立袋 · 4 Patches)' },
        { value: 'gusseted', label: 'GussetedBag (风琴袋 · 6 Patches)' },
        { value: 'pillow', label: 'PillowBag (枕式袋 · 2 Patches)' },
        { value: 'sachet', label: 'SachetBag (四边封小袋 · 2 Patches)' },
      ],
    },
    { kind: 'slider', key: 'volume', label: 'Inflation Volume (t ∈ [0, 5s])', min: 0.05, max: 1.0, step: 0.02, group: 'Soft-Body Pouch' },
    { kind: 'slider', key: 'width', label: 'Width (W)', min: 6, max: 26, step: 0.5, unit: 'cm', group: 'Dimensions & Seals' },
    { kind: 'slider', key: 'height', label: 'Height (H)', min: 8, max: 32, step: 0.5, unit: 'cm', group: 'Dimensions & Seals' },
    {
      kind: 'slider',
      key: 'thickness',
      label: 'Gusset Thickness (T)',
      min: 3,
      max: 14,
      step: 0.5,
      unit: 'cm',
      group: 'Dimensions & Seals',
      showIf: (p) => p.bagKind === 'doypack' || p.bagKind === 'gusseted',
    },
    { kind: 'slider', key: 'topSeal', label: 'Top Heat Seal', min: 0.4, max: 4.5, step: 0.1, unit: 'cm', group: 'Dimensions & Seals' },
    {
      kind: 'slider',
      key: 'bottomSeal',
      label: 'Bottom Heat Seal',
      min: 0.4,
      max: 4.0,
      step: 0.1,
      unit: 'cm',
      group: 'Dimensions & Seals',
      showIf: (p) => p.bagKind !== 'doypack',
    },
    { kind: 'slider', key: 'sideSeal', label: 'Side / Back Seal', min: 0.3, max: 2.5, step: 0.1, unit: 'cm', group: 'Dimensions & Seals' },
    { kind: 'slider', key: 'asymmetry', label: 'Asymmetry', min: 0, max: 1, step: 0.05, group: 'Deterministic Wrinkles' },
    { kind: 'slider', key: 'deformation', label: 'Wrinkle Deformation', min: 0, max: 1, step: 0.05, group: 'Deterministic Wrinkles' },
    { kind: 'slider', key: 'seed', label: 'Random Seed', min: 1, max: 500, step: 1, group: 'Deterministic Wrinkles' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const res = buildInflatedPouch(
      String(p.bagKind) as 'doypack' | 'gusseted' | 'pillow' | 'sachet',
      Number(p.width),
      Number(p.height),
      Number(p.thickness),
      Number(p.topSeal),
      Number(p.bottomSeal),
      Number(p.sideSeal),
      Number(p.volume),
      Number(p.asymmetry),
      Number(p.deformation),
      Number(p.seed),
      mats,
    );
    return finalizeModel(
      res.group,
      t0,
      [
        { label: 'Sim t', value: `${(Number(p.volume) * 5.0).toFixed(2)} s` },
        { label: 'Steps', value: String(res.simSteps) },
        { label: 'Inflated D', value: `${res.maxDepth.toFixed(2)} cm` },
        { label: 'kLST/kBend', value: '0.5 / 0.1' },
      ],
      res.blueprint,
    );
  },
};

export const paperBagSpec: ModelSpec = {
  id: 'paper-bag',
  category: 'flexibles',
  name: 'Paper Shopping Bag (手提纸袋)',
  pluginTag: 'Bags · PaperBag',
  defaultParams: () => ({
    width: 18.0,
    height: 24.0,
    thickness: 9.0,
    spread: 0.35,
    bagType: 'handles-up',
    showHandles: true,
  }),
  controls: [
    { kind: 'slider', key: 'width', label: 'Width (W)', min: 8, max: 32, step: 0.5, unit: 'cm', group: 'Bag Dimensions' },
    { kind: 'slider', key: 'height', label: 'Height (H)', min: 10, max: 36, step: 0.5, unit: 'cm', group: 'Bag Dimensions' },
    { kind: 'slider', key: 'thickness', label: 'Gusset Depth (T)', min: 4, max: 18, step: 0.5, unit: 'cm', group: 'Bag Dimensions' },
    { kind: 'slider', key: 'spread', label: 'Top Spread (1 - t_anim)', min: 0, max: 1, step: 0.05, group: 'Bag Dimensions' },
    {
      kind: 'select',
      key: 'bagType',
      label: 'Handle Style',
      group: 'Handles',
      options: [
        { value: 'handles-up', label: 'Twisted Rope Handles Up' },
        { value: 'paper-handles', label: 'Flat Paper Tape Handles' },
        { value: 'handles-down', label: 'Handles Folded Down' },
      ],
    },
    { kind: 'checkbox', key: 'showHandles', label: 'Show Handles', group: 'Handles' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const W = Number(p.width);
    const H = Number(p.height);
    const T = Number(p.thickness);
    const spread = Number(p.spread);
    const bagType = String(p.bagType);
    const showHandles = Boolean(p.showHandles);

    // Top gusset pinch decreases as spread increases (1 - spread controls fold)
    const pinch = (1.0 - spread) * T * 0.36;
    const ny = 12;
    // Closed perimeter loop with pleated V-gussets on left & right sides (8 control stations)
    const ringAt = (v: number): [number, number][] => {
      const hW = W * 0.5;
      const hT = T * 0.5 * (1.0 - (1.0 - spread) * 0.28 * v);
      const gusIn = pinch * (0.35 + 0.65 * v);
      return [
        [-hW, +hT],
        [+hW, +hT],
        [+hW - gusIn, 0],
        [+hW, -hT],
        [-hW, -hT],
        [-hW + gusIn, 0],
      ];
    };

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const nSeg = 6;
    for (let iy = 0; iy <= ny; iy++) {
      const v = iy / ny;
      const ring = ringAt(v);
      for (let s = 0; s <= nSeg; s++) {
        const [x, z] = ring[s % nSeg];
        positions.push(x, v * H, z);
        uvs.push(s / nSeg, v);
      }
    }
    const stride = nSeg + 1;
    for (let iy = 0; iy < ny; iy++) {
      for (let s = 0; s < nSeg; s++) {
        const a = iy * stride + s;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        indices.push(a, b, c, a, c, d);
      }
    }
    const bodyGeo = new THREE.BufferGeometry();
    bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    bodyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    bodyGeo.setIndex(indices);
    bodyGeo.computeVertexNormals();

    const flatGeo = bodyGeo.toNonIndexed();
    flatGeo.computeVertexNormals();
    bodyGeo.dispose();

    const root = new THREE.Group();
    root.add(new THREE.Mesh(flatGeo, mats.paperBag));

    // Bottom cardboard base inset slightly inside tapered lower wall
    const base = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.5, W - 0.08), 0.24, Math.max(0.5, T - 0.1)), mats.paperBag);
    base.position.set(0, 0.12, 0);
    root.add(base);

    // Front artwork panel tilted to match exact slanted front wall z(y) = T/2 * (1 - (1 - spread)*0.28*(y/H))
    const frontDz = T * 0.5 * (1 - spread) * 0.28;
    const frontTilt = Math.atan2(frontDz, H);
    const artFracY = 0.48;
    const artZOnWall = T * 0.5 - frontDz * artFracY;
    const frontArt = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.72, H * 0.64), mats.book.frontCover);
    frontArt.rotation.x = -frontTilt;
    frontArt.position.set(0, H * artFracY + 0.035 * Math.sin(frontTilt), artZOnWall + 0.035 * Math.cos(frontTilt));
    root.add(frontArt);

    if (showHandles) {
      const hSpan = Math.min(W * 0.42, 8.5);
      const hArch = Math.min(H * 0.34, 7.5);
      const hRad = bagType === 'paper-handles' ? 0.35 : 0.2;
      const topHalfT = T * 0.5 * (1.0 - (1.0 - spread) * 0.28);

      for (const sideZ of [-1, 1]) {
        const curve =
          bagType === 'handles-down'
            ? new THREE.CubicBezierCurve3(
                new THREE.Vector3(-hSpan * 0.5, H - 0.6, sideZ * topHalfT),
                new THREE.Vector3(-hSpan * 0.5, H - 0.8, sideZ * (topHalfT + hArch * 0.85)),
                new THREE.Vector3(+hSpan * 0.5, H - 0.8, sideZ * (topHalfT + hArch * 0.85)),
                new THREE.Vector3(+hSpan * 0.5, H - 0.6, sideZ * topHalfT),
              )
            : new THREE.CubicBezierCurve3(
                new THREE.Vector3(-hSpan * 0.5, H - 0.8, sideZ * topHalfT),
                new THREE.Vector3(-hSpan * 0.5, H + hArch, sideZ * topHalfT * 0.9),
                new THREE.Vector3(+hSpan * 0.5, H + hArch, sideZ * topHalfT * 0.9),
                new THREE.Vector3(+hSpan * 0.5, H - 0.8, sideZ * topHalfT),
              );
        const hGeo = new THREE.TubeGeometry(curve, 28, hRad, bagType === 'paper-handles' ? 4 : 10, false);
        root.add(new THREE.Mesh(hGeo, mats.ropeHandle));
      }
    }

    return finalizeModel(root, t0, [
      { label: 't_anim', value: (1.0 - spread).toFixed(2) },
      { label: 'Handles', value: showHandles ? bagType : 'Hidden' },
    ]);
  },
};

export const FLEXIBLE_MODEL_SPECS: ModelSpec[] = [flexiblePouchSpec, paperBagSpec];
