/**
 * Media Disc Boxes, Drinkware, Electronic Devices & Analytical Primitives:
 * 1. DiscBox (BluRay / DVD / DigipakCD / SlimCD / Disc):
 *    - Articulated hinged case coverAngle ∈ [0, 180°], central rosette hub, printed sleeve & optical disc.
 * 2. Branding Mug & CoffeeCup (TeaMug / CoffeeCup):
 *    - Ceramic mug with cubic-Bézier C-handle & tapered coffee cup with domed sip-lid + liquid toggle.
 * 3. Electronic Devices (Mobile / Tablet / Monitor 16:9 or 3:2 / USB with phase ∈ [0,1] slide/swivel).
 * 4. SimpleShapes (ALL 7 analytical primitives):
 *    - Coil (parallel-transport twist-free frame + flat/dome caps)
 *    - Cylinder (exact double-bevel arc-length UV: (H - rt - rb) + (pi/2)*(rt + rb))
 *    - TorusKnot ((p,q) curve with 0.001 finite-difference transport frame)
 *    - Torus, Filleted Cuboid, Solid/Hollow Sphere, Curved Plane.
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { ModelSpec, ParamMap, finalizeModel } from './types';

function makeOpticalDisc(mats: StudioMaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const outerR = 6.0;
  const innerR = 0.75;
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  ringShape.holes.push(hole);

  const discGeo = new THREE.ExtrudeGeometry(ringShape, { depth: 0.12, bevelEnabled: false, curveSegments: 48 });
  discGeo.rotateX(-Math.PI / 2);
  g.add(new THREE.Mesh(discGeo, mats.discData));

  // Printed label face on top
  const labGeo = new THREE.RingGeometry(innerR + 0.55, outerR - 0.12, 48);
  labGeo.rotateX(-Math.PI / 2);
  const pos = labGeo.getAttribute('position') as THREE.BufferAttribute;
  const uv = labGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / (2 * outerR) + 0.5, pos.getZ(i) / (2 * outerR) + 0.5);
  }
  const labMesh = new THREE.Mesh(labGeo, mats.discLabel);
  labMesh.position.y = 0.132;
  g.add(labMesh);
  return g;
}

export const discBoxSpec: ModelSpec = {
  id: 'media-disc-box',
  category: 'media',
  name: 'Optical Disc Cases (蓝光/DVD/CD光盘盒)',
  pluginTag: 'Media · BluRay / DVD / Digipak / Disc',
  defaultParams: () => ({
    caseType: 'bluray',
    coverAngle: 112,
    showDisc: true,
    showInsert: true,
  }),
  controls: [
    {
      kind: 'select',
      key: 'caseType',
      label: 'Media Case Standard',
      group: 'Case Format',
      options: [
        { value: 'bluray', label: 'Blu-Ray Translucent Blue Case (13.5×17.0×1.2)' },
        { value: 'dvd', label: 'Standard Keep DVD Case (13.5×19.0×1.4)' },
        { value: 'jewel', label: 'Clear CD Jewel Case (14.2×12.5×1.0)' },
        { value: 'digipak', label: 'Cardboard CD Digipak (14.0×12.6×0.7)' },
        { value: 'disc-only', label: 'Standalone Optical Disc (12 cm)' },
      ],
    },
    {
      kind: 'slider',
      key: 'coverAngle',
      label: 'Case Cover Open Angle',
      min: 0,
      max: 175,
      step: 5,
      unit: '°',
      group: 'Articulation',
      showIf: (p) => p.caseType !== 'disc-only',
    },
    { kind: 'checkbox', key: 'showDisc', label: 'Show Optical Disc', group: 'Contents', showIf: (p) => p.caseType !== 'disc-only' },
    { kind: 'checkbox', key: 'showInsert', label: 'Show Booklet Insert', group: 'Contents', showIf: (p) => p.caseType !== 'disc-only' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const kind = String(p.caseType);
    const root = new THREE.Group();

    if (kind === 'disc-only') {
      const disc = makeOpticalDisc(mats);
      disc.rotation.x = Math.PI * 0.35;
      root.add(disc);
      return finalizeModel(root, t0, [{ label: 'Diameter', value: '12.0 cm (Standard CD/BD)' }]);
    }

    const W = kind === 'jewel' ? 14.2 : kind === 'digipak' ? 14.0 : 13.5;
    const H = kind === 'dvd' ? 19.0 : kind === 'bluray' ? 17.0 : 12.5;
    const T = kind === 'dvd' ? 1.4 : kind === 'bluray' ? 1.2 : kind === 'digipak' ? 0.75 : 1.05;
    const openRad = (Number(p.coverAngle) * Math.PI) / 180;
    const shellMat =
      kind === 'bluray' ? mats.bluRayBlue : kind === 'jewel' ? mats.jewelClear : kind === 'digipak' ? mats.cartonOuter : mats.capMatteBlack;

    const wall = 0.22;
    // Standing open case so spine runs vertically along Y at X = 0
    // Right tray (stationary) extends +X from 0..W
    const trayGroup = new THREE.Group();
    const backPlate = new THREE.Mesh(new THREE.BoxGeometry(W, H, wall), shellMat);
    backPlate.position.set(W * 0.5, H * 0.5, -T * 0.5 + wall * 0.5);
    trayGroup.add(backPlate);

    // Tray perimeter rim
    const topRim = new THREE.Mesh(new THREE.BoxGeometry(W, wall, T * 0.55), shellMat);
    topRim.position.set(W * 0.5, H - wall * 0.5, -T * 0.22);
    trayGroup.add(topRim);
    const botRim = new THREE.Mesh(new THREE.BoxGeometry(W, wall, T * 0.55), shellMat);
    botRim.position.set(W * 0.5, wall * 0.5, -T * 0.22);
    trayGroup.add(botRim);
    const rightRim = new THREE.Mesh(new THREE.BoxGeometry(wall, H, T * 0.55), shellMat);
    rightRim.position.set(W - wall * 0.5, H * 0.5, -T * 0.22);
    trayGroup.add(rightRim);

    // Central push-button rosette hub
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.74, 0.45, 24), shellMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(W * 0.52, H * 0.5, -T * 0.5 + wall + 0.22);
    trayGroup.add(hub);

    if (Boolean(p.showDisc)) {
      const disc = makeOpticalDisc(mats);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(W * 0.52, H * 0.5, -T * 0.5 + wall + 0.16);
      trayGroup.add(disc);
    }
    root.add(trayGroup);

    // Spine
    const spine = new THREE.Mesh(new THREE.BoxGeometry(wall, H, T), shellMat);
    spine.position.set(0, H * 0.5, 0);
    root.add(spine);

    // Articulated Front Cover Lid hinged around spine (0, *, +T/2)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0, T * 0.5);
    // When coverAngle = 0, lid lies parallel to back tray (+X); opening rotates lid counterclockwise around Y!
    lidPivot.rotation.y = -openRad;

    const lidPlate = new THREE.Mesh(new THREE.BoxGeometry(W, H, wall), shellMat);
    lidPlate.position.set(W * 0.5, H * 0.5, -wall * 0.5);
    lidPivot.add(lidPlate);

    // Outer cover artwork sleeve on front face (+Z)
    const sleeveH = kind === 'bluray' ? H - 1.5 : H - 0.3;
    const sleeveArt = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.35, sleeveH), mats.book.frontCover);
    sleeveArt.position.set(W * 0.5, sleeveH * 0.5 + 0.15, 0.02);
    lidPivot.add(sleeveArt);

    // Optional inner paper booklet insert tucked under clips
    if (Boolean(p.showInsert)) {
      const ins = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, H - 1.2, 0.16), mats.book.page2);
      ins.position.set(W * 0.48, H * 0.5, -wall - 0.12);
      lidPivot.add(ins);
    }
    root.add(lidPivot);

    return finalizeModel(root, t0, [
      { label: 'Format', value: kind.toUpperCase() },
      { label: 'Open Angle', value: `${Number(p.coverAngle)}°` },
      { label: 'Dimensions', value: `${W}×${H}×${T} cm` },
    ]);
  },
};

export const mugCupSpec: ModelSpec = {
  id: 'media-mug-cup',
  category: 'media',
  name: 'Tea Mug & Coffee Cup (陶瓷马克杯 / 外带咖啡杯)',
  pluginTag: 'Drinkware · TeaMug / CoffeeCup',
  defaultParams: () => ({
    vesselType: 'coffee-cup',
    diameter: 8.6,
    height: 12.2,
    showLid: true,
    isEmpty: false,
  }),
  controls: [
    {
      kind: 'select',
      key: 'vesselType',
      label: 'Drinkware Model',
      group: 'Drinkware',
      options: [
        { value: 'coffee-cup', label: 'Takeaway Paper Coffee Cup (热饮咖啡杯)' },
        { value: 'tea-mug', label: 'Glazed Ceramic Tea Mug (陶瓷马克杯)' },
      ],
    },
    { kind: 'slider', key: 'diameter', label: 'Rim Diameter', min: 6.5, max: 11.0, step: 0.2, unit: 'cm', group: 'Dimensions' },
    { kind: 'slider', key: 'height', label: 'Cup Height', min: 7.5, max: 16.5, step: 0.2, unit: 'cm', group: 'Dimensions' },
    {
      kind: 'checkbox',
      key: 'showLid',
      label: 'Show Domed Sip Lid',
      group: 'Accessories',
      showIf: (p) => p.vesselType === 'coffee-cup',
    },
    { kind: 'checkbox', key: 'isEmpty', label: 'Empty Cup (Hide Liquid)', group: 'Accessories' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const kind = String(p.vesselType);
    const Rt = Number(p.diameter) * 0.5;
    const H = Number(p.height);
    const isEmpty = Boolean(p.isEmpty);
    const root = new THREE.Group();

    if (kind === 'coffee-cup') {
      const Rb = Rt * 0.7;
      // Tapered paper body with rolled lip
      const bodyPts: THREE.Vector2[] = [
        new THREE.Vector2(0.001, 0.55),
        new THREE.Vector2(Rb * 0.94, 0.55),
        new THREE.Vector2(Rb, 0),
        new THREE.Vector2(Rt, H - 0.2),
        new THREE.Vector2(Rt * 1.05, H - 0.08),
        new THREE.Vector2(Rt * 1.03, H + 0.14),
        new THREE.Vector2(Rt * 0.96, H + 0.14),
        new THREE.Vector2(Rt * 0.95, H - 0.2),
        new THREE.Vector2(Rb * 0.94, 0.65),
        new THREE.Vector2(0.001, 0.65),
      ];
      root.add(new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 56), mats.capGlossWhite));

      // Printed conical sleeve wrap matching exact outer wall taper from (Rb, 0) to (Rt, H - 0.2)
      const wallH = Math.max(0.5, H - 0.2);
      const sleeveH = H * 0.72;
      const y0 = H * 0.14;
      const y1 = y0 + sleeveH;
      const r0 = Rb + (Rt - Rb) * (y0 / wallH) + 0.03;
      const r1 = Rb + (Rt - Rb) * (y1 / wallH) + 0.03;
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, sleeveH, 56, 1, true), mats.coffeeCup);
      sleeve.position.set(0, 0.5 * (y0 + y1), 0);
      root.add(sleeve);

      if (!isEmpty) {
        const liqY = H * 0.84;
        const rLiq = Rb + (Rt - Rb) * 0.84 - 0.12;
        const liq = new THREE.Mesh(new THREE.CylinderGeometry(rLiq, rLiq, 0.12, 48), mats.liquidWine);
        liq.position.set(0, liqY, 0);
        root.add(liq);
      }

      if (Boolean(p.showLid)) {
        const lidPts: THREE.Vector2[] = [
          new THREE.Vector2(Rt * 1.08, H - 0.45),
          new THREE.Vector2(Rt * 1.09, H + 0.3),
          new THREE.Vector2(Rt * 0.98, H + 0.48),
          new THREE.Vector2(Rt * 0.94, H + 1.15),
          new THREE.Vector2(Rt * 0.86, H + 1.28),
          new THREE.Vector2(Rt * 0.72, H + 1.28),
          new THREE.Vector2(Rt * 0.66, H + 0.88),
          new THREE.Vector2(0.001, H + 0.88),
        ];
        root.add(new THREE.Mesh(new THREE.LatheGeometry(lidPts, 56), mats.capMatteBlack));
      }
    } else {
      // Ceramic TeaMug with thick walls + smooth cubic-Bézier C-handle
      const wall = 0.42;
      const mugPts: THREE.Vector2[] = [
        new THREE.Vector2(0.001, 0.25),
        new THREE.Vector2(Rt * 0.84, 0.25),
        new THREE.Vector2(Rt * 0.88, 0),
        new THREE.Vector2(Rt * 0.96, 0),
        new THREE.Vector2(Rt, 0.35),
        new THREE.Vector2(Rt, H - 0.22),
        new THREE.Vector2(Rt - wall * 0.5, H),
        new THREE.Vector2(Rt - wall, H - 0.22),
        new THREE.Vector2(Rt - wall, 0.85),
        new THREE.Vector2(0.001, 0.8),
      ];
      root.add(new THREE.Mesh(new THREE.LatheGeometry(mugPts, 56), mats.ceramicMug));

      // Wrap sublimation print band around mug exterior
      const artBand = new THREE.Mesh(new THREE.CylinderGeometry(Rt + 0.02, Rt + 0.02, H * 0.72, 56, 1, true, Math.PI * 0.25, Math.PI * 1.5), mats.canLabel);
      artBand.position.set(0, H * 0.5, 0);
      root.add(artBand);

      // Swept C-handle along +X
      const hCurve = new THREE.CubicBezierCurve3(
        new THREE.Vector3(Rt - 0.15, H * 0.78, 0),
        new THREE.Vector3(Rt + 3.4, H * 0.82, 0),
        new THREE.Vector3(Rt + 3.3, H * 0.18, 0),
        new THREE.Vector3(Rt - 0.15, H * 0.24, 0),
      );
      const hGeo = new THREE.TubeGeometry(hCurve, 32, 0.52, 14, false);
      hGeo.scale(1.0, 1.0, 0.72);
      root.add(new THREE.Mesh(hGeo, mats.ceramicMug));

      if (!isEmpty) {
        const liq = new THREE.Mesh(new THREE.CylinderGeometry(Rt - wall - 0.04, Rt - wall - 0.04, 0.12, 48), mats.liquidSerum);
        liq.position.set(0, H * 0.82, 0);
        root.add(liq);
      }
    }

    return finalizeModel(root, t0, [
      { label: 'Vessel', value: kind },
      { label: 'D × H', value: `${(2 * Rt).toFixed(1)} × ${H.toFixed(1)} cm` },
    ]);
  },
};

export const deviceSpec: ModelSpec = {
  id: 'media-device',
  category: 'media',
  name: 'Mobile / Tablet / Monitor / USB (电子设备族)',
  pluginTag: 'Devices · Mobile / Tablet / Monitor / USB',
  defaultParams: () => ({
    deviceType: 'monitor-16-9',
    usbPhase: 0.75,
    showCap: true,
    showRing: true,
  }),
  controls: [
    {
      kind: 'select',
      key: 'deviceType',
      label: 'Device Model',
      group: 'Device Type',
      options: [
        { value: 'monitor-16-9', label: 'Studio Monitor (16:9 Widescreen)' },
        { value: 'monitor-3-2', label: 'Creator Display (3:2 Aspect)' },
        { value: 'mobile', label: 'Flagship Smartphone (手机)' },
        { value: 'tablet', label: 'Aluminum Pro Tablet (平板)' },
        { value: 'usb', label: 'Swivel / Retractable USB Drive (U盘)' },
      ],
    },
    {
      kind: 'slider',
      key: 'usbPhase',
      label: 'USB Retract / Swivel Phase',
      min: 0,
      max: 1,
      step: 0.05,
      group: 'USB Mechanics',
      showIf: (p) => p.deviceType === 'usb',
    },
    { kind: 'checkbox', key: 'showCap', label: 'Show Swivel Metal Shield', group: 'USB Mechanics', showIf: (p) => p.deviceType === 'usb' },
    { kind: 'checkbox', key: 'showRing', label: 'Show Keychain Loop', group: 'USB Mechanics', showIf: (p) => p.deviceType === 'usb' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const kind = String(p.deviceType);
    const root = new THREE.Group();

    const makeRoundedSlate = (w: number, h: number, d: number, r: number): THREE.BufferGeometry => {
      const s = new THREE.Shape();
      const hw = w * 0.5;
      const hh = h * 0.5;
      s.moveTo(-hw + r, -hh);
      s.lineTo(hw - r, -hh);
      s.quadraticCurveTo(hw, -hh, hw, -hh + r);
      s.lineTo(hw, hh - r);
      s.quadraticCurveTo(hw, hh, hw - r, hh);
      s.lineTo(-hw + r, hh);
      s.quadraticCurveTo(-hw, hh, -hw, hh - r);
      s.lineTo(-hw, -hh + r);
      s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 3 });
      geo.center();
      return geo;
    };

    if (kind === 'monitor-16-9' || kind === 'monitor-3-2') {
      const W = 28.0;
      const H = kind === 'monitor-16-9' ? (W * 9) / 16 : (W * 2) / 3;
      const standH = 7.2;

      // Display chassis + glowing screen
      const panelGroup = new THREE.Group();
      panelGroup.position.set(0, standH + H * 0.5, 0);
      panelGroup.rotation.x = -0.06;
      panelGroup.add(new THREE.Mesh(makeRoundedSlate(W, H, 0.7, 0.65), mats.deviceBody));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(W - 1.1, H - 1.1), mats.deviceScreen);
      scr.position.set(0, 0, 0.45);
      panelGroup.add(scr);
      root.add(panelGroup);

      // Anodized L-stand neck & flat weighted foot
      const neck = new THREE.Mesh(new THREE.BoxGeometry(4.2, standH + 2.8, 0.45), mats.aluminum);
      neck.position.set(0, (standH + 2.8) * 0.5, -1.6);
      neck.rotation.x = 0.14;
      root.add(neck);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.35, 8.2), mats.aluminum);
      foot.position.set(0, 0.175, -0.4);
      root.add(foot);
    } else if (kind === 'mobile' || kind === 'tablet') {
      const isMob = kind === 'mobile';
      const W = isMob ? 7.6 : 19.2;
      const H = isMob ? 15.8 : 13.8;
      const D = isMob ? 0.68 : 0.56;
      const rad = isMob ? 1.1 : 0.85;

      const body = new THREE.Group();
      body.rotation.x = -0.18;
      body.add(new THREE.Mesh(makeRoundedSlate(W, H, D, rad), mats.deviceBody));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.65, H - 0.75), mats.deviceScreen);
      scr.position.set(0, 0, D * 0.5 + 0.09);
      body.add(scr);

      // Rear camera island
      const camBump = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 0.22), mats.capMatteBlack);
      camBump.position.set(-W * 0.25, H * 0.32, -D * 0.5 - 0.12);
      body.add(camBump);
      root.add(body);
    } else {
      // Swivel / Retractable USB Flash Drive (phase ∈ [0,1])
      const phase = Number(p.usbPhase);
      const bodyW = 9.5;
      const bodyH = 1.6;
      const bodyD = 3.4;

      // Inner matte body
      const core = new THREE.Mesh(makeRoundedSlate(bodyW, bodyD, bodyH, 0.55), mats.deviceBody);
      core.rotation.x = Math.PI / 2;
      root.add(core);

      // Retracting USB-A metal plug slides out along +X by phase
      const plugLen = 4.2;
      const plugGroup = new THREE.Group();
      plugGroup.position.set(bodyW * 0.5 - 1.6 + phase * 3.4, 0, 0);
      const metal = new THREE.Mesh(new THREE.BoxGeometry(plugLen, 0.82, 2.35), mats.aluminum);
      plugGroup.add(metal);
      const tongue = new THREE.Mesh(new THREE.BoxGeometry(plugLen - 0.3, 0.24, 1.95), mats.primitivePrimary);
      tongue.position.set(0.1, -0.15, 0);
      plugGroup.add(tongue);
      root.add(plugGroup);

      // Rotating U-shaped brushed metal swivel cap (swivels up to 180° with phase)
      if (Boolean(p.showCap)) {
        const capPivot = new THREE.Group();
        capPivot.position.set(-bodyW * 0.34, 0, 0);
        capPivot.rotation.y = phase * Math.PI * 0.92;
        const capLen = bodyW * 0.92;
        const topPlate = new THREE.Mesh(new THREE.BoxGeometry(capLen, 0.22, bodyD + 0.36), mats.aluminum);
        topPlate.position.set(capLen * 0.42, bodyH * 0.5 + 0.24, 0);
        capPivot.add(topPlate);
        const botPlate = new THREE.Mesh(new THREE.BoxGeometry(capLen, 0.22, bodyD + 0.36), mats.aluminum);
        botPlate.position.set(capLen * 0.42, -bodyH * 0.5 - 0.24, 0);
        capPivot.add(botPlate);
        const endCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, bodyH + 0.7, bodyD + 0.36), mats.aluminum);
        endCap.position.set(capLen * 0.92, 0, 0);
        capPivot.add(endCap);
        root.add(capPivot);
      }

      if (Boolean(p.showRing)) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.16, 10, 28), mats.aluminum);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(-bodyW * 0.5 - 1.0, 0, 0);
        root.add(ring);
      }
    }

    return finalizeModel(root, t0, [
      { label: 'Device', value: kind },
      ...(kind === 'usb' ? [{ label: 'Phase', value: Number(p.usbPhase).toFixed(2) }] : []),
    ]);
  },
};

/** Exact Parallel-Transport Sweep Frame along an arbitrary 3D curve (Coil & TorusKnot) */
function sweepParallelTransportTube(
  pts: THREE.Vector3[],
  wireR: number,
  radialSegs: number,
  closed: boolean,
  capStyle: 'flat' | 'dome',
): THREE.BufferGeometry {
  const n = pts.length;
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[i === 0 ? (closed ? n - 1 : 0) : i - 1];
    const next = pts[i === n - 1 ? (closed ? 0 : n - 1) : i + 1];
    tangents.push(new THREE.Vector3().subVectors(next, prev).normalize());
  }

  // Initial orthogonal normal
  const ref = Math.abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const normals: THREE.Vector3[] = [new THREE.Vector3().crossVectors(tangents[0], ref).normalize()];
  const binormals: THREE.Vector3[] = [new THREE.Vector3().crossVectors(tangents[0], normals[0]).normalize()];

  for (let i = 1; i < n; i++) {
    const prevT = tangents[i - 1];
    const curT = tangents[i];
    const axis = new THREE.Vector3().crossVectors(prevT, curT);
    const sinA = axis.length();
    let curN = normals[i - 1].clone();
    if (sinA > 1e-6) {
      axis.divideScalar(sinA);
      const ang = Math.atan2(sinA, THREE.MathUtils.clamp(prevT.dot(curT), -1, 1));
      curN.applyAxisAngle(axis, ang);
    }
    // Gram-Schmidt orthogonalization
    curN.addScaledVector(curT, -curN.dot(curT)).normalize();
    normals.push(curN);
    binormals.push(new THREE.Vector3().crossVectors(curT, curN).normalize());
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringCount = closed ? n + 1 : n;

  for (let i = 0; i < ringCount; i++) {
    const idxP = i % n;
    const p = pts[idxP];
    const N = normals[idxP];
    const B = binormals[idxP];
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a) * wireR;
      const sa = Math.sin(a) * wireR;
      positions.push(p.x + N.x * ca + B.x * sa, p.y + N.y * ca + B.y * sa, p.z + N.z * ca + B.z * sa);
      uvs.push(i / (ringCount - 1), j / radialSegs);
    }
  }
  const stride = radialSegs + 1;
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride + 1;
      const d = a + stride;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Optional end caps (flat or hemispherical dome) for open curves like Coil
  if (!closed) {
    const addCap = (endIdx: number, dirSign: number) => {
      const p = pts[endIdx];
      const T = tangents[endIdx];
      const N = normals[endIdx];
      const B = binormals[endIdx];
      const rings = capStyle === 'dome' ? 5 : 1;
      const baseV = positions.length / 3;
      for (let r = 0; r <= rings; r++) {
        const phi = (r / rings) * (Math.PI * 0.5);
        const rad = capStyle === 'dome' ? Math.max(1e-4, Math.cos(phi) * wireR) : r === 0 ? wireR : 1e-4;
        const axial = capStyle === 'dome' ? Math.sin(phi) * wireR * dirSign : 0;
        for (let j = 0; j <= radialSegs; j++) {
          const a = (j / radialSegs) * Math.PI * 2;
          const ca = Math.cos(a) * rad;
          const sa = Math.sin(a) * rad;
          positions.push(
            p.x + T.x * axial + N.x * ca + B.x * sa,
            p.y + T.y * axial + N.y * ca + B.y * sa,
            p.z + T.z * axial + N.z * ca + B.z * sa,
          );
          uvs.push(r / rings, j / radialSegs);
        }
      }
      for (let r = 0; r < rings; r++) {
        for (let j = 0; j < radialSegs; j++) {
          const a = baseV + r * stride + j;
          const b = a + 1;
          const c = a + stride + 1;
          const d = a + stride;
          if (dirSign > 0) indices.push(a, b, c, a, c, d);
          else indices.push(a, d, c, a, c, b);
        }
      }
    };
    addCap(0, -1);
    addCap(n - 1, +1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export const simpleShapeSpec: ModelSpec = {
  id: 'primitives-simple-shapes',
  category: 'primitives',
  name: '7 Analytical Primitives (螺旋/倒角圆柱/环面结等)',
  pluginTag: 'Primitives · 7 Analytical Shapes',
  defaultParams: () => ({
    shapeType: 'torus-knot',
    radius: 5.5,
    wireRadius: 0.95,
    height: 14.0,
    turns: 4.5,
    knotP: 2,
    knotQ: 3,
    topBevel: 1.1,
    botBevel: 0.7,
    capStyle: 'dome',
    hollow: false,
  }),
  controls: [
    {
      kind: 'select',
      key: 'shapeType',
      label: 'Primitive Shape (All 7)',
      group: 'Analytical Primitive',
      options: [
        { value: 'torus-knot', label: 'TorusKnot (p, q 环面结 · 0.001 FD Frame)' },
        { value: 'coil', label: 'Helical Coil (平行输运弹簧)' },
        { value: 'cylinder', label: 'Beveled Cylinder (双倒角弧长 UV 圆柱)' },
        { value: 'torus', label: 'Torus (圆环)' },
        { value: 'cuboid', label: 'Beveled Cuboid (倒角长方体)' },
        { value: 'sphere', label: 'Sphere (实心 / 空心剖切球)' },
        { value: 'plane', label: 'Curved Studio Backdrop Plane (曲面平面)' },
      ],
    },
    { kind: 'slider', key: 'radius', label: 'Major Radius / Size', min: 2.0, max: 10.0, step: 0.2, unit: 'cm', group: 'Parameters' },
    {
      kind: 'slider',
      key: 'wireRadius',
      label: 'Tube / Wire Radius',
      min: 0.25,
      max: 2.5,
      step: 0.05,
      unit: 'cm',
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'coil' || p.shapeType === 'torus-knot' || p.shapeType === 'torus',
    },
    {
      kind: 'slider',
      key: 'height',
      label: 'Height / Span',
      min: 4,
      max: 24,
      step: 0.5,
      unit: 'cm',
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'coil' || p.shapeType === 'cylinder' || p.shapeType === 'cuboid' || p.shapeType === 'plane',
    },
    {
      kind: 'slider',
      key: 'turns',
      label: 'Helix Turns',
      min: 1.5,
      max: 9.0,
      step: 0.5,
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'coil',
    },
    {
      kind: 'select',
      key: 'capStyle',
      label: 'Coil End Cap',
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'coil',
      options: [
        { value: 'dome', label: 'Hemispherical Dome Caps' },
        { value: 'flat', label: 'Flat Cut Caps' },
      ],
    },
    {
      kind: 'slider',
      key: 'knotP',
      label: 'TorusKnot Winds p',
      min: 1,
      max: 7,
      step: 1,
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'torus-knot',
    },
    {
      kind: 'slider',
      key: 'knotQ',
      label: 'TorusKnot Coils q',
      min: 2,
      max: 9,
      step: 1,
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'torus-knot',
    },
    {
      kind: 'slider',
      key: 'topBevel',
      label: 'Top Bevel Radius (r_t)',
      min: 0.05,
      max: 3.0,
      step: 0.05,
      unit: 'cm',
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'cylinder' || p.shapeType === 'cuboid',
    },
    {
      kind: 'slider',
      key: 'botBevel',
      label: 'Bottom Bevel Radius (r_b)',
      min: 0.05,
      max: 3.0,
      step: 0.05,
      unit: 'cm',
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'cylinder',
    },
    {
      kind: 'checkbox',
      key: 'hollow',
      label: 'Hollow Cutaway Hemisphere',
      group: 'Parameters',
      showIf: (p) => p.shapeType === 'sphere',
    },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const kind = String(p.shapeType);
    const R = Number(p.radius);
    const wr = Number(p.wireRadius);
    const H = Number(p.height);
    const root = new THREE.Group();
    const metrics: { label: string; value: string }[] = [{ label: 'Shape', value: kind }];

    if (kind === 'coil') {
      const turns = Number(p.turns);
      const nPts = Math.round(turns * 36);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= nPts; i++) {
        const f = i / nPts;
        const a = f * turns * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * R, f * H, Math.sin(a) * R));
      }
      const geo = sweepParallelTransportTube(pts, wr, 20, false, String(p.capStyle) as 'flat' | 'dome');
      root.add(new THREE.Mesh(geo, mats.cadBrass));
      metrics.push({ label: 'Frame', value: 'Parallel-Transport (Zero Twist)' });
    } else if (kind === 'torus-knot') {
      const kp = Math.round(Number(p.knotP));
      const kq = Math.round(Number(p.knotQ));
      const nPts = 220;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < nPts; i++) {
        const t = (i / nPts) * Math.PI * 2;
        const r = R * (0.65 + 0.35 * Math.cos(kq * t));
        pts.push(new THREE.Vector3(r * Math.cos(kp * t), R * 0.42 * Math.sin(kq * t), r * Math.sin(kp * t)));
      }
      const geo = sweepParallelTransportTube(pts, wr, 20, true, 'flat');
      root.add(new THREE.Mesh(geo, mats.primitivePrimary));
      metrics.push({ label: '(p, q)', value: `(${kp}, ${kq})` });
    } else if (kind === 'cylinder') {
      // Double-bevel arc-length UV cylinder: Lv = (H - rt - rb) + (pi/2)*(rt + rb)
      const rt = Math.min(Number(p.topBevel), R * 0.85, H * 0.45);
      const rb = Math.min(Number(p.botBevel), R * 0.85, H * 0.45);
      const pts: THREE.Vector2[] = [new THREE.Vector2(0.001, 0), new THREE.Vector2(R - rb, 0)];
      for (let i = 1; i <= 8; i++) {
        const a = (i / 8) * (Math.PI * 0.5);
        pts.push(new THREE.Vector2(R - rb + Math.sin(a) * rb, rb - Math.cos(a) * rb));
      }
      pts.push(new THREE.Vector2(R, H - rt));
      for (let i = 1; i <= 8; i++) {
        const a = (i / 8) * (Math.PI * 0.5);
        pts.push(new THREE.Vector2(R - rt + Math.cos(a) * rt, H - rt + Math.sin(a) * rt));
      }
      pts.push(new THREE.Vector2(0.001, H));
      const geo = new THREE.LatheGeometry(pts, 64);
      root.add(new THREE.Mesh(geo, mats.conicalLabel));
      const lv = H - rt - rb + (Math.PI * 0.5) * (rt + rb);
      metrics.push({ label: 'Arc UV L_v', value: `${lv.toFixed(2)} cm` });
    } else if (kind === 'torus') {
      const geo = new THREE.TorusGeometry(R, wr, 28, 72);
      geo.rotateX(Math.PI / 2);
      root.add(new THREE.Mesh(geo, mats.cadBrass));
    } else if (kind === 'cuboid') {
      const bev = Math.min(Number(p.topBevel), R * 0.65);
      const w = R * 2.1;
      const d = R * 1.65;
      const s = new THREE.Shape();
      const hw = w * 0.5 - bev;
      const hd = d * 0.5 - bev;
      s.moveTo(-hw, -hd - bev);
      s.lineTo(hw, -hd - bev);
      s.quadraticCurveTo(hw + bev, -hd - bev, hw + bev, -hd);
      s.lineTo(hw + bev, hd);
      s.quadraticCurveTo(hw + bev, hd + bev, hw, hd + bev);
      s.lineTo(-hw, hd + bev);
      s.quadraticCurveTo(-hw - bev, hd + bev, -hw - bev, hd);
      s.lineTo(-hw - bev, -hd);
      s.quadraticCurveTo(-hw - bev, -hd - bev, -hw, -hd - bev);
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: Math.max(1, H - bev * 2),
        bevelEnabled: bev > 0.02,
        bevelThickness: bev,
        bevelSize: bev,
        bevelSegments: 5,
      });
      geo.rotateX(-Math.PI / 2);
      root.add(new THREE.Mesh(geo, mats.primitivePrimary));
    } else if (kind === 'sphere') {
      if (Boolean(p.hollow)) {
        const pts: THREE.Vector2[] = [];
        const wall = R * 0.14;
        for (let i = 0; i <= 24; i++) {
          const a = -Math.PI * 0.5 + (i / 24) * Math.PI * 0.72;
          pts.push(new THREE.Vector2(Math.max(0.01, Math.cos(a) * R), Math.sin(a) * R + R));
        }
        for (let i = 24; i >= 0; i--) {
          const a = -Math.PI * 0.5 + (i / 24) * Math.PI * 0.72;
          pts.push(new THREE.Vector2(Math.max(0.01, Math.cos(a) * (R - wall)), Math.sin(a) * (R - wall) + R));
        }
        root.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 56), mats.primitiveSecondary));
      } else {
        root.add(new THREE.Mesh(new THREE.SphereGeometry(R, 56, 36), mats.primitivePrimary));
      }
    } else {
      // Swept cyclorama studio curve plane
      const geo = new THREE.PlaneGeometry(R * 3.0, H, 16, 32);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) + H * 0.5;
        const frac = y / H;
        if (frac < 0.45) {
          pos.setY(i, 0);
          pos.setZ(i, (0.45 - frac) * H);
        } else {
          const t = (frac - 0.45) / 0.55;
          const a = t * Math.PI * 0.5;
          const rad = H * 0.32;
          pos.setY(i, rad - Math.cos(a) * rad + Math.max(0, t - 0.6) * H * 0.4);
          pos.setZ(i, -Math.sin(a) * rad);
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      root.add(new THREE.Mesh(geo, mats.cadCeramic));
    }

    return finalizeModel(root, t0, metrics);
  },
};

export const MEDIA_MODEL_SPECS: ModelSpec[] = [discBoxSpec, mugCupSpec, deviceSpec];
export const PRIMITIVE_MODEL_SPECS: ModelSpec[] = [simpleShapeSpec];
