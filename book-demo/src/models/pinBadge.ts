/**
 * Parametric Round Metal Pin Badge (`pin-badge` · 圆形金属徽章 · 全系列):
 *  Supports all 3 flagship round metal badge constructions in one unified parametric engine:
 *   1. `tin-pin`       — Classic 58mm Tinplate Button Pin (马口铁别针吧唧):
 *                        Smooth curved mylar dome wrapped over a rolled edge into a stamped crimped
 *                        metal back shell, complete with full 3D coiled steel safety-pin clasp.
 *   2. `hard-bezel`    — Hard-Edge Smooth Bezel Badge (硬边滑面小包边徽章):
 *                        Crisp smooth machined cylindrical metal side wall (no gear teeth) with a
 *                        delicate raised small metallic lip framing the front artwork + selectable clasp.
 *   3. `magnetic`      — Precision Magnetic Metal Badge (磁吸金属徽章):
 *                        Machined metallic chamfer bezel, low-profile domed face, and recessed
 *                        two-part neodymium magnetic backing puck (collar + bright nickel magnet).
 *   4. `enamel-relief` — Thick Enamel & Relief Medallion (厚浮雕齿纹纪念章):
 *                        Heavy cast metal coin body with optional 72-tooth milled reeded edge,
 *                        raised chamfered outer metal bezel rim, recessed glossy enamel field,
 *                        and rear butterfly clutch (蝴蝶扣) pin post + twin spring wings.
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { ControlDef, finalizeModel, ModelBuildOutput, ModelSpec, ParamMap } from './types';

interface FinishPreset {
  frontRoughness: number;
  frontMetalness: number;
  frontClearcoat: number;
  frontClearcoatRoughness: number;
  metalColor: number;
  metalRoughness: number;
  metalMetalness: number;
  secondaryMetalColor: number;
}

const BADGE_FINISH_PRESETS: Record<string, FinishPreset> = {
  glossy: {
    frontRoughness: 0.14,
    frontMetalness: 0.04,
    frontClearcoat: 1.0,
    frontClearcoatRoughness: 0.045,
    metalColor: 0xdde3eb,
    metalRoughness: 0.2,
    metalMetalness: 0.95,
    secondaryMetalColor: 0xc5cdd8,
  },
  matte: {
    frontRoughness: 0.62,
    frontMetalness: 0.02,
    frontClearcoat: 0.06,
    frontClearcoatRoughness: 0.45,
    metalColor: 0xd0d7e1,
    metalRoughness: 0.36,
    metalMetalness: 0.88,
    secondaryMetalColor: 0xb9c2ce,
  },
  'brushed-metal': {
    frontRoughness: 0.26,
    frontMetalness: 0.68,
    frontClearcoat: 0.35,
    frontClearcoatRoughness: 0.18,
    metalColor: 0xe3e9f1,
    metalRoughness: 0.24,
    metalMetalness: 0.97,
    secondaryMetalColor: 0xcad3df,
  },
  'gold-metal': {
    frontRoughness: 0.15,
    frontMetalness: 0.14,
    frontClearcoat: 0.96,
    frontClearcoatRoughness: 0.05,
    metalColor: 0xe8c167,
    metalRoughness: 0.18,
    metalMetalness: 0.97,
    secondaryMetalColor: 0xcfa54c,
  },
  'rose-gold': {
    frontRoughness: 0.16,
    frontMetalness: 0.14,
    frontClearcoat: 0.92,
    frontClearcoatRoughness: 0.06,
    metalColor: 0xe3a58f,
    metalRoughness: 0.2,
    metalMetalness: 0.95,
    secondaryMetalColor: 0xc78973,
  },
  'dark-gunmetal': {
    frontRoughness: 0.18,
    frontMetalness: 0.12,
    frontClearcoat: 0.88,
    frontClearcoatRoughness: 0.07,
    metalColor: 0x414959,
    metalRoughness: 0.24,
    metalMetalness: 0.93,
    secondaryMetalColor: 0x2f3542,
  },
};

/**
 * Build a smooth surface of revolution around the +Z axis (front faces +Z, back faces -Z)
 * from a 2D meridian profile `Array<[radius, z]>`, with Blender-style Auto-Smooth meridian
 * crease splitting (`creaseDeg`) so curved domes stay silky-smooth while machined metal chamfers
 * keep razor-crisp edges, and 360° welded circumferential normals with zero 3-o'clock seam.
 */
function buildRevolutionZ(
  profile: Array<[number, number]>,
  radialSegs: number,
  uvMode: 'planar-front' | 'wrap-uv',
  uvRadius: number,
  creaseDeg = 28,
): THREE.BufferGeometry {
  // Split meridian profile into smooth-shaded strips wherever bend angle exceeds creaseDeg
  const cosCrease = Math.cos(THREE.MathUtils.degToRad(creaseDeg));
  const strips: Array<Array<[number, number]>> = [];
  let current: Array<[number, number]> = [profile[0]];

  for (let j = 1; j < profile.length; j++) {
    current.push(profile[j]);
    if (j < profile.length - 1) {
      const dr0 = profile[j][0] - profile[j - 1][0];
      const dz0 = profile[j][1] - profile[j - 1][1];
      const dr1 = profile[j + 1][0] - profile[j][0];
      const dz1 = profile[j + 1][1] - profile[j][1];
      const l0 = Math.hypot(dr0, dz0);
      const l1 = Math.hypot(dr1, dz1);
      if (l0 > 1e-6 && l1 > 1e-6) {
        const dot = (dr0 * dr1 + dz0 * dz1) / (l0 * l1);
        if (dot < cosCrease) {
          strips.push(current);
          current = [profile[j]];
        }
      }
    }
  }
  if (current.length >= 2) strips.push(current);

  // Total meridian arc length for continuous wrap-uv mapping
  let totalArc = 0;
  for (let j = 1; j < profile.length; j++) {
    totalArc += Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]);
  }
  totalArc = Math.max(1e-6, totalArc);

  const cols = radialSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const stripRowStarts: number[] = [];

  let rowOffset = 0;
  let runningArc = 0;

  for (const strip of strips) {
    const nStrip = strip.length;
    for (let j = 0; j < nStrip; j++) {
      if (j > 0) {
        runningArc += Math.hypot(strip[j][0] - strip[j - 1][0], strip[j][1] - strip[j - 1][1]);
      }
      const [rBase, z] = strip[j];
      stripRowStarts.push(rowOffset + j);
      for (let i = 0; i <= radialSegs; i++) {
        const frac = i / radialSegs;
        const theta = frac * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        positions.push(rBase * cosT, rBase * sinT, z);
        if (uvMode === 'planar-front') {
          const rClamp = Math.min(rBase, uvRadius);
          const u = 0.5 + (rClamp * cosT) / (2 * Math.max(1e-4, uvRadius));
          const v = 0.5 + (rClamp * sinT) / (2 * Math.max(1e-4, uvRadius));
          uvs.push(THREE.MathUtils.clamp(u, 0.002, 0.998), THREE.MathUtils.clamp(v, 0.002, 0.998));
        } else {
          uvs.push(frac, runningArc / totalArc);
        }
      }
    }

    for (let j = 0; j < nStrip - 1; j++) {
      const r0 = (rowOffset + j) * cols;
      const r1 = (rowOffset + j + 1) * cols;
      for (let i = 0; i < radialSegs; i++) {
        const a = r0 + i;
        const b = a + 1;
        const c = r1 + i;
        const d = c + 1;
        indices.push(a, c, d, a, d, b);
      }
    }
    rowOffset += nStrip;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld seam normals across i=0 and i=radialSegs on every row so 360° reflections have ZERO seam!
  const nAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (const row of stripRowStarts) {
    const a = row * cols;
    const b = row * cols + radialSegs;
    const nx = nAttr.getX(a) + nAttr.getX(b);
    const ny = nAttr.getY(a) + nAttr.getY(b);
    const nz = nAttr.getZ(a) + nAttr.getZ(b);
    const len = Math.hypot(nx, ny, nz) || 1;
    nAttr.setXYZ(a, nx / len, ny / len, nz / len);
    nAttr.setXYZ(b, nx / len, ny / len, nz / len);
  }
  nAttr.needsUpdate = true;
  return geo;
}

/**
 * Precision CNC-milled reeded coin rim with crisp flat-shaded trapezoidal teeth (HARD normals,
 * never smooth-shaded into blobby sawtooth artifacts!) + watertight top/bottom collar caps.
 */
function buildReededCoinRim(
  rOuter: number,
  zTop: number,
  zBot: number,
  teeth: number,
  depth: number,
): THREE.BufferGeometry {
  const rInner = Math.max(0.1, rOuter - depth);
  const rCore = Math.max(0.05, rInner - 0.015);
  // Per-tooth angular pattern (4 crisp flat facets per tooth: outer crest, flank down, groove floor, flank up)
  const subPattern: Array<[number, number]> = [
    [0.0, rOuter],
    [0.34, rOuter],
    [0.48, rInner],
    [0.86, rInner],
  ];
  const ringPts: Array<[number, number]> = [];
  for (let t = 0; t < teeth; t++) {
    for (const [subFrac, r] of subPattern) {
      const ang = ((t + subFrac) / teeth) * Math.PI * 2;
      ringPts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
    }
  }
  const n = ringPts.length;
  const positions: number[] = [];
  const uvs: number[] = [];

  const pushQuad = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    dx: number,
    dy: number,
    dz: number,
  ) => {
    // Non-indexed quad -> crisp hard faceted normals per machined tooth flank & crest!
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  };

  for (let i = 0; i < n; i++) {
    const [x0, y0] = ringPts[i];
    const [x1, y1] = ringPts[(i + 1) % n];

    // 1. Crisp outer reeded vertical wall (outward normal)
    pushQuad(x0, y0, zTop, x0, y0, zBot, x1, y1, zBot, x1, y1, zTop);

    // 2. Top & bottom watertight tooth cap ledges tucking cleanly into the smooth circular bezel core
    const l0 = Math.hypot(x0, y0) || 1;
    const l1 = Math.hypot(x1, y1) || 1;
    const ix0 = (x0 / l0) * rCore;
    const iy0 = (y0 / l0) * rCore;
    const ix1 = (x1 / l1) * rCore;
    const iy1 = (y1 / l1) * rCore;
    // Top cap (+Z normal)
    pushQuad(ix0, iy0, zTop, x0, y0, zTop, x1, y1, zTop, ix1, iy1, zTop);
    // Bottom cap (-Z normal)
    pushQuad(x0, y0, zBot, ix0, iy0, zBot, ix1, iy1, zBot, x1, y1, zBot);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Build authentic 3D coiled steel safety-pin clasp mounted on the rear of a tinplate button badge */
function buildSafetyPinHardware(R: number, backZ: number, metalMat: THREE.Material, darkMetalMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.name = 'badgeSafetyPin';
  const pinLen = R * 1.28;
  const xL = -pinLen * 0.5;
  const xR = pinLen * 0.5;
  const wireR = Math.max(0.032, R * 0.022);
  const lift = Math.max(0.11, R * 0.068);

  // Recessed horizontal pin-anchor channel groove pressed across back plate
  const channel = new THREE.Mesh(
    new THREE.BoxGeometry(pinLen * 1.08, wireR * 3.6, wireR * 1.5),
    darkMetalMat,
  );
  channel.position.set(0, 0, backZ - wireR * 0.35);
  g.add(channel);

  // Fixed anchor wire nestled inside the back slot
  const fixedBar = new THREE.Mesh(
    new THREE.CylinderGeometry(wireR * 0.85, wireR * 0.85, pinLen * 0.92, 12),
    metalMat,
  );
  fixedBar.rotation.z = Math.PI * 0.5;
  fixedBar.position.set(0, 0, backZ - wireR * 1.15);
  g.add(fixedBar);

  // Coiled spring loop on the left (-X)
  const coilR = Math.max(0.095, R * 0.058);
  const coilPts: THREE.Vector3[] = [];
  const turns = 1.65;
  const steps = 36;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * Math.PI * 2 * turns;
    coilPts.push(
      new THREE.Vector3(
        xL - coilR * 0.35 + Math.cos(ang) * coilR,
        Math.sin(ang) * coilR * 0.92,
        backZ - wireR * 1.1 - t * lift * 1.05,
      ),
    );
  }
  const coilCurve = new THREE.CatmullRomCurve3(coilPts);
  const coilMesh = new THREE.Mesh(new THREE.TubeGeometry(coilCurve, 36, wireR, 10, false), metalMat);
  coilMesh.castShadow = true;
  g.add(coilMesh);

  // Active spring-loaded pin needle running from coil across to the C-clasp catch
  const needleCurve = new THREE.CatmullRomCurve3([
    coilPts[coilPts.length - 1],
    new THREE.Vector3(xL * 0.35, wireR * 0.8, backZ - lift * 1.55),
    new THREE.Vector3(xR * 0.35, wireR * 0.4, backZ - lift * 1.48),
    new THREE.Vector3(xR + coilR * 0.55, 0, backZ - lift * 1.15),
  ]);
  const needleMesh = new THREE.Mesh(new THREE.TubeGeometry(needleCurve, 28, wireR * 0.92, 10, false), metalMat);
  needleMesh.castShadow = true;
  g.add(needleMesh);

  // Tapered needle tip extending slightly past the catch
  const tip = new THREE.Mesh(new THREE.ConeGeometry(wireR * 0.9, wireR * 4.5, 10), metalMat);
  tip.rotation.z = -Math.PI * 0.5;
  tip.position.set(xR + coilR * 0.55 + wireR * 2.1, 0, backZ - lift * 1.15);
  g.add(tip);

  // Curled C-hook clasp catch on the right (+X)
  const hookPts = [
    new THREE.Vector3(xR - wireR * 1.5, -wireR * 1.2, backZ - wireR * 0.8),
    new THREE.Vector3(xR + wireR * 0.8, -wireR * 1.2, backZ - lift * 1.45),
    new THREE.Vector3(xR + wireR * 1.4, wireR * 0.9, backZ - lift * 1.65),
    new THREE.Vector3(xR - wireR * 0.8, wireR * 2.2, backZ - lift * 1.15),
  ];
  const hookCurve = new THREE.CatmullRomCurve3(hookPts);
  const hookMesh = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 20, wireR * 1.25, 10, false), metalMat);
  hookMesh.castShadow = true;
  g.add(hookMesh);

  return g;
}

/** Build authentic recessed two-part neodymium magnetic backing puck */
function buildMagneticBackingHardware(R: number, backZ: number, metalMat: THREE.Material, accentMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.name = 'badgeMagnetPuck';

  const outerR = R * 0.48;
  const magnetR = R * 0.36;
  const puckDepth = Math.max(0.16, R * 0.085);

  // Outer machined retention collar
  const collarProfile: Array<[number, number]> = [
    [outerR, backZ + 0.02],
    [outerR, backZ - puckDepth * 0.42],
    [outerR - 0.04, backZ - puckDepth * 0.56],
    [magnetR + 0.03, backZ - puckDepth * 0.56],
    [magnetR + 0.03, backZ - puckDepth * 0.15],
  ];
  const collarGeo = buildRevolutionZ(collarProfile, 48, 'wrap-uv', outerR);
  const collar = new THREE.Mesh(collarGeo, accentMat);
  collar.castShadow = true;
  collar.receiveShadow = true;
  g.add(collar);

  // Inner bright nickel-plated neodymium magnet disc
  const magProfile: Array<[number, number]> = [
    [magnetR, backZ - puckDepth * 0.1],
    [magnetR, backZ - puckDepth * 0.84],
    [magnetR - 0.055, backZ - puckDepth],
    [0.001, backZ - puckDepth],
  ];
  const magGeo = buildRevolutionZ(magProfile, 48, 'wrap-uv', magnetR);
  const magnet = new THREE.Mesh(magGeo, metalMat);
  magnet.castShadow = true;
  magnet.receiveShadow = true;
  g.add(magnet);

  return g;
}

/** Build authentic rear butterfly clutch (蝴蝶扣) pin post + twin spring-release wings */
function buildButterflyClutchHardware(R: number, backZ: number, metalMat: THREE.Material, accentMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.name = 'badgeButterflyClutch';

  const capR = Math.max(0.45, Math.min(0.68, R * 0.25));
  const capH = Math.max(0.24, capR * 0.52);

  // Pin post base collar welded to badge back
  const postBase = new THREE.Mesh(new THREE.CylinderGeometry(capR * 0.22, capR * 0.32, capH * 0.6, 20), accentMat);
  postBase.rotation.x = Math.PI * 0.5;
  postBase.position.set(0, 0, backZ - capH * 0.3);
  g.add(postBase);

  // Round machined butterfly clutch cap
  const clutchCap = new THREE.Mesh(new THREE.CylinderGeometry(capR * 0.92, capR, capH, 32), metalMat);
  clutchCap.rotation.x = Math.PI * 0.5;
  clutchCap.position.set(0, 0, backZ - capH * 0.92);
  clutchCap.castShadow = true;
  g.add(clutchCap);

  // Center raised dome hub over pin tip
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(capR * 0.34, capR * 0.42, capH * 0.35, 20), accentMat);
  hub.rotation.x = Math.PI * 0.5;
  hub.position.set(0, 0, backZ - capH * 1.5);
  g.add(hub);

  // Twin pinched butterfly spring-release wings (left & right)
  const wingW = capR * 0.62;
  const wingH = capR * 0.78;
  const wingT = Math.max(0.045, capR * 0.11);
  for (const s of [-1, 1] as const) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(wingW, wingH, wingT), metalMat);
    wing.position.set(s * (capR * 0.82), 0, backZ - capH * 1.28);
    wing.rotation.y = s * -0.52;
    wing.castShadow = true;
    g.add(wing);
  }

  return g;
}

function buildPinBadge(params: ParamMap, mats: StudioMaterialLibrary): ModelBuildOutput {
  const t0 = performance.now();

  const badgeStyle = String(params.badgeStyle ?? 'tin-pin') as
    | 'tin-pin'
    | 'hard-bezel'
    | 'magnetic'
    | 'enamel-relief';
  const backHardware = String(params.backHardware ?? 'butterfly') as 'butterfly' | 'safety-pin' | 'magnet';
  const finishKey = String(params.finish ?? 'glossy');
  const diameter = Math.max(2.5, Math.min(12.0, Number(params.diameter ?? 5.8)));
  const thickness = Math.max(0.22, Math.min(1.1, Number(params.thickness ?? 0.46)));
  const domeInput = Math.max(0, Math.min(0.65, Number(params.domeHeight ?? 0.24)));
  const rimWidth = Math.max(0.08, Math.min(0.65, Number(params.rimWidth ?? 0.24)));
  const reliefDepth = Math.max(0.04, Math.min(0.28, Number(params.reliefDepth ?? 0.12)));
  const reededEdge = params.reededEdge !== false;

  const R = diameter * 0.5;
  const preset = BADGE_FINISH_PRESETS[finishKey] ?? BADGE_FINISH_PRESETS.glossy;

  // Respect user PBR / artwork overrides on badgeFront while applying finish presets cleanly
  const frontCustomPbr = Boolean(mats.badgeFront.userData?.isCustomPbr);
  const frontMat = mats.badgeFront.clone();
  if (!frontCustomPbr) {
    frontMat.roughness = preset.frontRoughness;
    frontMat.metalness = preset.frontMetalness;
    frontMat.clearcoat = preset.frontClearcoat;
    frontMat.clearcoatRoughness = preset.frontClearcoatRoughness;
    if ((badgeStyle === 'enamel-relief' || badgeStyle === 'hard-bezel') && finishKey !== 'matte') {
      // Hard enamel / smooth bezel well has deep glossy resin/glass reflection
      frontMat.clearcoat = Math.max(frontMat.clearcoat, 0.96);
      frontMat.clearcoatRoughness = Math.min(frontMat.clearcoatRoughness, 0.04);
    }
  }
  frontMat.needsUpdate = true;

  const metalCustomPbr = Boolean(mats.badgeMetal.userData?.isCustomPbr);
  const metalMat = mats.badgeMetal.clone();
  if (!metalCustomPbr) {
    metalMat.color.setHex(preset.metalColor);
    metalMat.roughness = preset.metalRoughness;
    metalMat.metalness = preset.metalMetalness;
  }
  metalMat.needsUpdate = true;

  const secondaryMetalMat = metalMat.clone();
  secondaryMetalMat.color.setHex(preset.secondaryMetalColor);
  secondaryMetalMat.roughness = Math.min(0.55, metalMat.roughness + 0.1);
  secondaryMetalMat.needsUpdate = true;

  const badgeInner = new THREE.Group();
  badgeInner.name = `pin-badge-${badgeStyle}`;
  // High-resolution 128-segment circular smoothness for all round faces & bezels
  const radialSegs = 128;

  if (badgeStyle === 'tin-pin') {
    // 1. Classic 58mm Tinplate Button Pin: smooth dome rolling seamlessly over edge into crimped back!
    const domeH = domeInput;
    const bodyT = thickness;
    const rimRoll = Math.min(bodyT * 0.55, R * 0.16);
    const rFlat = Math.max(R * 0.65, R - rimRoll);

    const frontProf: Array<[number, number]> = [];
    // Smooth spherical-cap dome from center (r=0) out to shoulder (r=rFlat)
    const domeSteps = 20;
    for (let k = 0; k <= domeSteps; k++) {
      const s = k / domeSteps;
      const r = s * rFlat;
      const z = bodyT * 0.5 + domeH * Math.pow(Math.max(0, 1 - s * s), 0.92);
      frontProf.push([r, z]);
    }
    // Smooth quarter+ roll over outer perimeter tucking cleanly to the rear crimp lip
    const rollSteps = 12;
    const zShoulder = bodyT * 0.5;
    for (let k = 1; k <= rollSteps; k++) {
      const a = (k / rollSteps) * (Math.PI * 0.92);
      const r = rFlat + Math.sin(a) * rimRoll;
      const z = zShoulder - (1 - Math.cos(a)) * (bodyT * 0.48);
      frontProf.push([r, z]);
    }
    // Tuck slightly inward underneath the back rim
    const rTuck = Math.max(rFlat * 0.92, R - rimRoll * 1.15);
    const zBackRim = -bodyT * 0.44;
    frontProf.push([rTuck, zBackRim]);

    const frontGeo = buildRevolutionZ(frontProf, radialSegs, 'planar-front', R);
    const frontMesh = new THREE.Mesh(frontGeo, frontMat);
    frontMesh.name = 'badgeFront';
    frontMesh.castShadow = true;
    frontMesh.receiveShadow = true;
    badgeInner.add(frontMesh);

    // Stamped tinplate metallic back shell with authentic crimped lip + concentric ridge
    const backRecessZ = -bodyT * 0.28;
    const backProf: Array<[number, number]> = [
      [rTuck + 0.015, zBackRim],
      [rTuck - 0.05, zBackRim - 0.03],
      [rTuck - 0.12, backRecessZ],
      [rTuck * 0.86, backRecessZ - 0.025],
      [rTuck * 0.81, backRecessZ + 0.015],
      [0.001, backRecessZ + 0.02],
    ];
    const backGeo = buildRevolutionZ(backProf, radialSegs, 'wrap-uv', R);
    const backMesh = new THREE.Mesh(backGeo, metalMat);
    backMesh.name = 'badgeBackShell';
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    badgeInner.add(backMesh);

    badgeInner.add(buildSafetyPinHardware(R, backRecessZ + 0.01, metalMat, secondaryMetalMat));
  } else if (badgeStyle === 'hard-bezel') {
    // 2. Hard-Edge Smooth Bezel Badge: mirror-smooth machined wall (NO gear teeth!) + delicate raised small metal bezel lip
    const bodyT = Math.max(thickness * 1.02, 0.34);
    const halfT = bodyT * 0.5;
    const lipW = Math.min(R * 0.16, Math.max(0.08, rimWidth * 0.65));
    const rArt = R - lipW;
    const lipStep = Math.min(Math.max(0.04, reliefDepth * 0.65), bodyT * 0.25);
    const wellZ = halfT - lipStep;
    const epoxyDome = Math.min(lipStep * 0.85 + domeInput * 0.22, domeInput * 0.38 + 0.04);

    // Smooth glossy front artwork field neatly nested inside the slim metallic bezel lip
    const frontProf: Array<[number, number]> = [];
    const steps = 18;
    for (let k = 0; k <= steps; k++) {
      const s = k / steps;
      const r = s * (rArt + 0.01);
      const z = wellZ + epoxyDome * (1 - s * s);
      frontProf.push([r, z]);
    }
    const frontGeo = buildRevolutionZ(frontProf, radialSegs, 'planar-front', rArt);
    const frontMesh = new THREE.Mesh(frontGeo, frontMat);
    frontMesh.name = 'badgeFront';
    frontMesh.castShadow = true;
    frontMesh.receiveShadow = true;
    badgeInner.add(frontMesh);

    // Crisp smooth cylindrical metallic body with delicate small raised lip bezel (zero teeth!)
    const innerBev = Math.min(lipW * 0.26, lipStep * 0.55);
    const outerBev = Math.min(lipW * 0.28, bodyT * 0.16);
    const backZ = -halfT;
    const shellProf: Array<[number, number]> = [
      [rArt - 0.01, wellZ - 0.015],
      [rArt, wellZ + 0.01],
      [rArt + innerBev, halfT],
      [R - outerBev, halfT],
      [R, halfT - outerBev],
      [R, -halfT + outerBev],
      [R - outerBev, backZ],
      [rArt, backZ],
      [rArt - 0.04, backZ + 0.025],
      [0.001, backZ + 0.025],
    ];
    const shellGeo = buildRevolutionZ(shellProf, radialSegs, 'wrap-uv', R);
    const shellMesh = new THREE.Mesh(shellGeo, metalMat);
    shellMesh.name = 'badgeHardBezelBody';
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    badgeInner.add(shellMesh);

    if (backHardware === 'safety-pin') {
      badgeInner.add(buildSafetyPinHardware(R, backZ + 0.02, metalMat, secondaryMetalMat));
    } else if (backHardware === 'magnet') {
      badgeInner.add(buildMagneticBackingHardware(R, backZ + 0.02, metalMat, secondaryMetalMat));
    } else {
      badgeInner.add(buildButterflyClutchHardware(R, backZ + 0.02, metalMat, secondaryMetalMat));
    }
  } else if (badgeStyle === 'magnetic') {
    // 2. Precision Machined Magnetic Badge: crisp chamfered metallic rim + low-profile dome + neodymium puck
    const bezelW = Math.min(R * 0.18, Math.max(0.09, rimWidth * 0.55));
    const rArt = R - bezelW;
    const domeH = domeInput * 0.45;
    const halfT = thickness * 0.5;

    // Front artwork disc with silky subtle micro-dome
    const frontProf: Array<[number, number]> = [];
    const steps = 18;
    for (let k = 0; k <= steps; k++) {
      const s = k / steps;
      const r = s * rArt;
      const z = halfT + domeH * (1 - s * s);
      frontProf.push([r, z]);
    }
    const frontGeo = buildRevolutionZ(frontProf, radialSegs, 'planar-front', rArt);
    const frontMesh = new THREE.Mesh(frontGeo, frontMat);
    frontMesh.name = 'badgeFront';
    frontMesh.castShadow = true;
    frontMesh.receiveShadow = true;
    badgeInner.add(frontMesh);

    // Machined metallic outer bezel + cylindrical wall + satin recessed rear plate
    const bevel = Math.min(halfT * 0.42, bezelW * 0.72);
    const backZ = -halfT;
    const shellProf: Array<[number, number]> = [
      [rArt - 0.01, halfT - 0.015],
      [rArt + 0.01, halfT + 0.02],
      [R - bevel, halfT + 0.02],
      [R, halfT - bevel],
      [R, -halfT + bevel],
      [R - bevel, backZ],
      [R * 0.52, backZ],
      [R * 0.48, backZ + 0.04],
      [0.001, backZ + 0.04],
    ];
    const shellGeo = buildRevolutionZ(shellProf, radialSegs, 'wrap-uv', R);
    const shellMesh = new THREE.Mesh(shellGeo, metalMat);
    shellMesh.name = 'badgeMachinedShell';
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    badgeInner.add(shellMesh);

    badgeInner.add(buildMagneticBackingHardware(R, backZ + 0.03, metalMat, secondaryMetalMat));
  } else {
    // 3. Thick Enamel & Relief Medallion: cast metal body + raised chamfered bezel + optional reeded edge + butterfly clutch
    const bodyT = Math.max(thickness * 1.15, 0.36);
    const halfT = bodyT * 0.5;
    const effRimW = Math.min(R * 0.28, Math.max(0.12, rimWidth));
    const rWell = R - effRimW;
    const wellFloorZ = halfT - Math.min(reliefDepth, bodyT * 0.42);
    const enamelDome = Math.min(reliefDepth * 0.45, domeInput * 0.25);

    // Recessed glossy hard-enamel artwork well inside the raised metal bezel
    const frontProf: Array<[number, number]> = [];
    const steps = 18;
    for (let k = 0; k <= steps; k++) {
      const s = k / steps;
      const r = s * (rWell + 0.012);
      const z = wellFloorZ + enamelDome * (1 - s * s);
      frontProf.push([r, z]);
    }
    const frontGeo = buildRevolutionZ(frontProf, radialSegs, 'planar-front', rWell);
    const frontMesh = new THREE.Mesh(frontGeo, frontMat);
    frontMesh.name = 'badgeFront';
    frontMesh.castShadow = true;
    frontMesh.receiveShadow = true;
    badgeInner.add(frontMesh);

    // Thick cast metal medallion bezel + smooth circular core (128-seg Smooth Shading)
    // + optional separate CNC-milled reeded coin rim (crisp Hard/Flat normals — zero smooth-shading smear!)
    const innerChamfer = Math.min(effRimW * 0.28, reliefDepth * 0.6);
    const outerChamfer = Math.min(effRimW * 0.32, bodyT * 0.24);
    const backZ = -halfT;
    const reedDepth = reededEdge ? Math.max(0.032, R * 0.015) : 0;
    const rBodyWall = R - reedDepth;

    const shellProf: Array<[number, number]> = [
      [rWell - 0.01, wellFloorZ - 0.02],
      [rWell, wellFloorZ + 0.01],
      [rWell + innerChamfer, halfT],
      [rBodyWall - outerChamfer, halfT],
      [rBodyWall, halfT - outerChamfer],
      [rBodyWall, -halfT + outerChamfer],
      [rBodyWall - outerChamfer, backZ],
      [rWell, backZ],
      [rWell - 0.06, backZ + 0.035],
      [0.001, backZ + 0.035],
    ];
    const shellGeo = buildRevolutionZ(shellProf, radialSegs, 'wrap-uv', R, 26);
    const shellMesh = new THREE.Mesh(shellGeo, metalMat);
    shellMesh.name = 'badgeMedallionBody';
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    badgeInner.add(shellMesh);

    if (reededEdge) {
      const reedGeo = buildReededCoinRim(
        R,
        halfT - outerChamfer * 0.92,
        -halfT + outerChamfer * 0.92,
        64,
        reedDepth + 0.01,
      );
      const reedMesh = new THREE.Mesh(reedGeo, metalMat);
      reedMesh.name = 'badgeReededRim';
      reedMesh.castShadow = true;
      reedMesh.receiveShadow = true;
      badgeInner.add(reedMesh);
    }

    badgeInner.add(buildButterflyClutchHardware(R, backZ + 0.03, metalMat, secondaryMetalMat));
  }

  // Canonical neutral upright badge facing +Z; pose & tilt live cleanly on item.transform!
  const root = new THREE.Group();
  root.name = 'pin-badge-root';
  root.add(badgeInner);

  return finalizeModel(root, t0, [
    { label: 'Diameter', value: `Ø${(diameter * 10).toFixed(0)} mm` },
    { label: 'Type', value: badgeStyle },
    { label: 'Finish', value: finishKey },
  ]);
}

const PIN_BADGE_CONTROLS: ControlDef[] = [
  {
    kind: 'select',
    key: 'badgeStyle',
    label: 'Badge Type (徽章结构)',
    group: 'Badge Style',
    options: [
      { value: 'tin-pin', label: 'Tinplate Safety Pin (马口铁别针吧唧)' },
      { value: 'hard-bezel', label: 'Hard-Edge Smooth Bezel (硬边滑面小包边)' },
      { value: 'magnetic', label: 'Magnetic Metal Badge (磁吸金属徽章)' },
      { value: 'enamel-relief', label: 'Enamel Relief Medallion (厚浮雕齿纹纪念章)' },
    ],
  },
  {
    kind: 'select',
    key: 'backHardware',
    label: 'Back Fastener (背面配件)',
    group: 'Badge Style',
    showIf: (p) => p.badgeStyle === 'hard-bezel',
    options: [
      { value: 'butterfly', label: 'Butterfly Clutch (金属蝴蝶扣)' },
      { value: 'safety-pin', label: 'Safety Pin (经典别针)' },
      { value: 'magnet', label: 'Neodymium Magnet (钕磁铁吸扣)' },
    ],
  },
  {
    kind: 'select',
    key: 'finish',
    label: 'Surface Finish (表面工艺)',
    group: 'Badge Style',
    options: [
      { value: 'glossy', label: 'Glossy Mylar (亮面覆膜)' },
      { value: 'matte', label: 'Matte Soft-Touch (哑光磨砂)' },
      { value: 'brushed-metal', label: 'Brushed Silver (拉丝金属银)' },
      { value: 'gold-metal', label: 'Polished Gold (电镀香槟金)' },
      { value: 'rose-gold', label: 'Rose Gold (电镀玫瑰金)' },
      { value: 'dark-gunmetal', label: 'Dark Gunmetal (枪黑钛灰)' },
    ],
  },
  {
    kind: 'action-row',
    key: 'quickPose',
    label: 'Quick Pose (一键摆放姿态)',
    group: 'Badge Style',
    buttons: [
      { action: 'pose:angled', label: 'Angled (斜立)' },
      { action: 'pose:upright', label: 'Upright (直立)' },
      { action: 'pose:flat', label: 'Flat (平放)' },
      { action: 'pose:back', label: 'Back (背面)' },
    ],
  },
  { kind: 'slider', key: 'diameter', label: 'Diameter (直径)', min: 2.5, max: 12.0, step: 0.1, unit: 'cm', group: 'Dimensions' },
  { kind: 'slider', key: 'thickness', label: 'Thickness (厚度)', min: 0.22, max: 1.0, step: 0.02, unit: 'cm', group: 'Dimensions' },
  { kind: 'slider', key: 'domeHeight', label: 'Front Dome (正面拱起弧度)', min: 0, max: 0.6, step: 0.02, unit: 'cm', group: 'Dimensions' },
  {
    kind: 'slider',
    key: 'rimWidth',
    label: 'Metal Rim Width (金属边框宽度)',
    min: 0.08,
    max: 0.6,
    step: 0.02,
    unit: 'cm',
    group: 'Relief & Edge',
    showIf: (p) => p.badgeStyle !== 'tin-pin',
  },
  {
    kind: 'slider',
    key: 'reliefDepth',
    label: 'Bezel Lip Depth (包边凹槽深度)',
    min: 0.04,
    max: 0.26,
    step: 0.01,
    unit: 'cm',
    group: 'Relief & Edge',
    showIf: (p) => p.badgeStyle === 'enamel-relief' || p.badgeStyle === 'hard-bezel',
  },
  {
    kind: 'checkbox',
    key: 'reededEdge',
    label: 'Reeded Coin Edge (浮雕章齿纹边)',
    group: 'Relief & Edge',
    showIf: (p) => p.badgeStyle === 'enamel-relief',
  },
];

export const PIN_BADGE_MODEL_SPEC: ModelSpec = {
  id: 'pin-badge',
  category: 'media',
  name: 'Round Metal Badge (圆形金属徽章)',
  pluginTag: 'Merch · MetalBadge',
  defaultParams: () => ({
    badgeStyle: 'tin-pin',
    backHardware: 'butterfly',
    finish: 'glossy',
    diameter: 5.8,
    thickness: 0.46,
    domeHeight: 0.24,
    rimWidth: 0.24,
    reliefDepth: 0.12,
    reededEdge: true,
  }),
  controls: PIN_BADGE_CONTROLS,
  build: buildPinBadge,
};
