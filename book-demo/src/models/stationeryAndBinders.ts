/**
 * Binders, Stationery, Cards & Gallery Canvas Builders:
 * 1. RingBinder (Coil / Wire / Comb / AngleD):
 *    - Exact 3D Modular Integer-Pitch Tiling: N = max(2, floor((H - 2*margin) / pitch))
 *      guarantees loops/rings NEVER stretch into ovals when height varies!
 *    - Articulated coverAngle hinge around spine + punched holes along binding edge.
 * 2. FoldingBooklet (Booklet & BookletOnTheFloor):
 *    - Standing articulated multi-panel brochure (2..6 frames) with independent angles angle0..angle4,
 *      PLUS smooth arched BookletOnTheFloor 2-fold / 3-fold mode!
 * 3. EaselBackDisplayStand:
 *    - Rounded-rect display board + trig-grounded 25°/60° rear cardboard easel wing touching Y=0.
 * 4. Cards & Prints (Image / Fan / Stack / StackPlus1):
 *    - Single bent print (bend ∈ [-100, 100]), fanned spread, disordered stack, and StackPlus1 leaning
 *      card at exact analytical angle θ = arcsin(H_stack / L_card)!
 * 5. GalleryCanvas (Stretched Canvas):
 *    - Exact arc-length gallery-wrap UV: U_span = W + 2T + (π-4)r, V_span = H + 2T + (π-4)r
 *      wrapping artwork smoothly around all 4 rounded corners onto the side walls + wood stretcher frame!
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

export const binderSpec: ModelSpec = {
  id: 'stationery-binder',
  category: 'stationery',
  name: 'Spiral / Wire / Comb Binder (整数步距平铺装订本)',
  pluginTag: 'Binders · Coil / Wire / Comb / AngleD',
  defaultParams: () => ({
    binderType: 'wire',
    width: 15.0,
    height: 21.0,
    thickness: 1.6,
    coverAngle: 35,
    showCover: true,
    pitch: 1.15,
  }),
  controls: [
    {
      kind: 'select',
      key: 'binderType',
      label: 'Binding Mechanism',
      group: 'Binder Mechanism',
      options: [
        { value: 'wire', label: 'Double-Loop Wire-O (双线圈)' },
        { value: 'coil', label: 'Continuous Spiral Coil (螺旋铁丝)' },
        { value: 'comb', label: 'Plastic Comb Binding (塑料梳)' },
        { value: 'angle-d', label: 'Angle-D Ring Binder (D型夹)' },
      ],
    },
    { kind: 'slider', key: 'width', label: 'Page Width (W)', min: 10, max: 24, step: 0.5, unit: 'cm', group: 'Notebook Geometry' },
    { kind: 'slider', key: 'height', label: 'Spine Height (H)', min: 10, max: 30, step: 0.5, unit: 'cm', group: 'Notebook Geometry' },
    { kind: 'slider', key: 'thickness', label: 'Page Block Thickness (T)', min: 0.6, max: 4.0, step: 0.1, unit: 'cm', group: 'Notebook Geometry' },
    { kind: 'slider', key: 'pitch', label: 'Modular Ring Pitch', min: 0.7, max: 2.2, step: 0.05, unit: 'cm', group: 'Binder Mechanism' },
    { kind: 'slider', key: 'coverAngle', label: 'Front Cover Open Angle', min: 0, max: 145, step: 5, unit: '°', group: 'Cover Pose' },
    { kind: 'checkbox', key: 'showCover', label: 'Show Front & Back Covers', group: 'Cover Pose' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const kind = String(p.binderType);
    const W = Number(p.width);
    const H = Number(p.height);
    const T = Number(p.thickness);
    const pitch = Number(p.pitch);
    const coverAngle = (Number(p.coverAngle) * Math.PI) / 180;
    const showCover = Boolean(p.showCover);
    const covT = 0.22;

    // 3D Modular Integer-Pitch Tiling (exact count along H so loops NEVER stretch!)
    const margin = Math.max(0.8, pitch * 0.75);
    const ringCount = kind === 'angle-d' ? (H > 22 ? 4 : 3) : Math.max(2, Math.floor((H - 2 * margin) / pitch) + 1);
    const ringRadius = Math.max(0.65, T * 0.68 + covT);

    const root = new THREE.Group();
    // Place notebook lying flat on studio table with spine along Z at X = -W/2!
    const spineX = -W * 0.5;
    const baseY = covT;

    // 1. Page block resting on back cover
    const pages = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, T, H - 0.4), mats.book.leaves);
    pages.position.set(0.15, baseY + T * 0.5, 0);
    root.add(pages);

    // Top printed page face
    const topPage = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.34, H - 0.44), mats.book.page2);
    topPage.rotation.x = -Math.PI / 2;
    topPage.position.set(0.15, baseY + T + 0.015, 0);
    root.add(topPage);

    // 2. Back & articulated Front Cover
    if (showCover) {
      const backCov = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, covT, H + 0.3), mats.cartonAccent);
      backCov.position.set(0.15, covT * 0.5, 0);
      root.add(backCov);

      const frontPivot = new THREE.Group();
      frontPivot.position.set(spineX, baseY + T + covT * 0.5, 0);
      frontPivot.rotation.z = coverAngle;
      const frontCov = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, covT, H + 0.3), mats.book.frontCover);
      frontCov.position.set((W + 0.3) * 0.5, 0, 0);
      frontPivot.add(frontCov);
      root.add(frontPivot);
    }

    // 3. Modular Binding Rings / Spiral Coil / Plastic Comb / Angle-D Clip
    const hingeY = baseY + T * 0.5;
    const spanZ = (ringCount - 1) * (kind === 'angle-d' ? (H - 4.0) / Math.max(1, ringCount - 1) : pitch);

    if (kind === 'coil') {
      // True continuous 3D helical wire with exact pitch (ringCount turns!)
      const totalPts = Math.min(720, ringCount * 22);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= totalPts; i++) {
        const f = i / totalPts;
        const ang = f * ringCount * Math.PI * 2;
        const z = -spanZ * 0.5 + f * spanZ;
        const x = spineX - ringRadius * 0.35 + Math.cos(ang) * ringRadius;
        const y = hingeY + Math.sin(ang) * ringRadius;
        pts.push(new THREE.Vector3(x, y, z));
      }
      const helixCurve = new THREE.CatmullRomCurve3(pts);
      root.add(new THREE.Mesh(new THREE.TubeGeometry(helixCurve, totalPts, 0.085, 8, false), mats.binderMetal));
    } else if (kind === 'wire') {
      // Double-loop Wire-O tiles spaced by exact integer pitch
      const wireGeo = new THREE.TorusGeometry(ringRadius, 0.075, 10, 24);
      for (let i = 0; i < ringCount; i++) {
        const z = -spanZ * 0.5 + i * pitch;
        for (const dz of [-0.11, +0.11]) {
          const ring = new THREE.Mesh(wireGeo, mats.binderMetal);
          ring.position.set(spineX - ringRadius * 0.3, hingeY, z + dz);
          root.add(ring);
        }
      }
    } else if (kind === 'comb') {
      // Plastic spine bar + curled rectangular teeth
      const spineBar = new THREE.Mesh(new THREE.CylinderGeometry(ringRadius * 0.45, ringRadius * 0.45, H, 16, 1, false, Math.PI * 0.6, Math.PI * 0.8), mats.binderPlastic);
      spineBar.rotation.x = Math.PI / 2;
      spineBar.position.set(spineX - ringRadius * 0.9, hingeY, 0);
      root.add(spineBar);

      const toothGeo = new THREE.TorusGeometry(ringRadius, 0.14, 8, 20, Math.PI * 1.65);
      for (let i = 0; i < ringCount; i++) {
        const z = -spanZ * 0.5 + i * pitch;
        const tooth = new THREE.Mesh(toothGeo, mats.binderPlastic);
        tooth.rotation.z = Math.PI * 0.18;
        tooth.scale.set(1, 1, 0.55);
        tooth.position.set(spineX - ringRadius * 0.25, hingeY, z);
        root.add(tooth);
      }
    } else {
      // Angle-D heavy metal spine plate + 3/4 D-rings
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.35, T + 0.8, H - 1.2), mats.binderMetal);
      plate.position.set(spineX - ringRadius * 0.95, hingeY, 0);
      root.add(plate);
      for (let i = 0; i < ringCount; i++) {
        const frac = ringCount === 1 ? 0.5 : i / (ringCount - 1);
        const z = -spanZ * 0.5 + frac * spanZ;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(ringRadius * 1.05, 0.14, 10, 26), mats.binderMetal);
        ring.scale.set(1.15, 0.92, 1.0);
        ring.position.set(spineX - ringRadius * 0.18, hingeY, z);
        root.add(ring);
      }
    }

    return finalizeModel(root, t0, [
      { label: 'Mechanism', value: kind },
      { label: 'Tiled Units N', value: `${ringCount} (pitch ${pitch.toFixed(2)} cm)` },
      { label: 'Ring Radius', value: `${ringRadius.toFixed(2)} cm` },
    ]);
  },
};

export const bookletSpec: ModelSpec = {
  id: 'stationery-booklet',
  category: 'stationery',
  name: 'Multi-Fold Brochure / Booklet (折页宣传册)',
  pluginTag: 'Stationery · Booklet & BookletOnTheFloor',
  defaultParams: () => ({
    layout: 'standing',
    frames: 3,
    panelWidth: 9.5,
    height: 21.0,
    angle0: 68,
    angle1: -88,
    angle2: 72,
    angle3: -65,
    angle4: 60,
    archHeight: 1.6,
  }),
  controls: [
    {
      kind: 'select',
      key: 'layout',
      label: 'Display Mode',
      group: 'Brochure Mode',
      options: [
        { value: 'standing', label: 'Standing Articulated Accordion/Tri-Fold (立式折页)' },
        { value: 'floor', label: 'Booklet On The Floor (卧式拱形折页)' },
      ],
    },
    { kind: 'slider', key: 'frames', label: 'Panel Count (2–6)', min: 2, max: 6, step: 1, group: 'Brochure Mode' },
    { kind: 'slider', key: 'panelWidth', label: 'Single Panel Width', min: 5, max: 16, step: 0.5, unit: 'cm', group: 'Panel Dimensions' },
    { kind: 'slider', key: 'height', label: 'Brochure Height', min: 10, max: 30, step: 0.5, unit: 'cm', group: 'Panel Dimensions' },
    {
      kind: 'slider',
      key: 'angle0',
      label: 'Crease 1 Angle',
      min: -165,
      max: 165,
      step: 5,
      unit: '°',
      group: 'Articulated Hinges',
      showIf: (p) => p.layout === 'standing' && Number(p.frames) >= 2,
    },
    {
      kind: 'slider',
      key: 'angle1',
      label: 'Crease 2 Angle',
      min: -165,
      max: 165,
      step: 5,
      unit: '°',
      group: 'Articulated Hinges',
      showIf: (p) => p.layout === 'standing' && Number(p.frames) >= 3,
    },
    {
      kind: 'slider',
      key: 'angle2',
      label: 'Crease 3 Angle',
      min: -165,
      max: 165,
      step: 5,
      unit: '°',
      group: 'Articulated Hinges',
      showIf: (p) => p.layout === 'standing' && Number(p.frames) >= 4,
    },
    {
      kind: 'slider',
      key: 'angle3',
      label: 'Crease 4 Angle',
      min: -165,
      max: 165,
      step: 5,
      unit: '°',
      group: 'Articulated Hinges',
      showIf: (p) => p.layout === 'standing' && Number(p.frames) >= 5,
    },
    {
      kind: 'slider',
      key: 'angle4',
      label: 'Crease 5 Angle',
      min: -165,
      max: 165,
      step: 5,
      unit: '°',
      group: 'Articulated Hinges',
      showIf: (p) => p.layout === 'standing' && Number(p.frames) >= 6,
    },
    {
      kind: 'slider',
      key: 'archHeight',
      label: 'Floor Crease Arch Lift',
      min: 0.2,
      max: 4.5,
      step: 0.1,
      unit: 'cm',
      group: 'Floor Arch',
      showIf: (p) => p.layout === 'floor',
    },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const layout = String(p.layout);
    const frames = Math.round(Number(p.frames));
    const pw = Number(p.panelWidth);
    const H = Number(p.height);
    const paperT = 0.06;

    const root = new THREE.Group();
    const bpPts: { x: number; y: number }[] = [];

    if (layout === 'standing') {
      const angles = [Number(p.angle0), Number(p.angle1), Number(p.angle2), Number(p.angle3), Number(p.angle4)];
      let curX = 0;
      let curZ = 0;
      let heading = 0;
      bpPts.push({ x: curX, y: curZ });

      for (let i = 0; i < frames; i++) {
        if (i > 0) heading += (angles[i - 1] * Math.PI) / 180;
        const dx = Math.cos(heading) * pw;
        const dz = Math.sin(heading) * pw;
        const nx = curX + dx;
        const nz = curZ + dz;

        const panelGroup = new THREE.Group();
        panelGroup.position.set(0.5 * (curX + nx), H * 0.5, 0.5 * (curZ + nz));
        panelGroup.rotation.y = -heading;
        // Thin panel core + crisp front/back printed artwork
        panelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(pw, H, paperT), mats.cardBoard));
        const front = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.04, H - 0.04), i % 2 === 0 ? mats.brochureFront : mats.brochureBack);
        front.position.set(0, 0, paperT * 0.5 + 0.008);
        panelGroup.add(front);
        const back = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.04, H - 0.04), i % 2 === 0 ? mats.brochureBack : mats.brochureFront);
        back.rotation.y = Math.PI;
        back.position.set(0, 0, -paperT * 0.5 - 0.008);
        panelGroup.add(back);

        // Smooth crease spine cylinder between consecutive panels
        if (i > 0) {
          const hinge = new THREE.Mesh(new THREE.CylinderGeometry(paperT * 0.75, paperT * 0.75, H, 10), mats.cardBoard);
          hinge.position.set(-pw * 0.5, 0, 0);
          panelGroup.add(hinge);
        }
        root.add(panelGroup);
        curX = nx;
        curZ = nz;
        bpPts.push({ x: curX, y: curZ });
      }
    } else {
      // BookletOnTheFloor: smooth continuous sinusoidal-arched paper resting along Y=0
      const totalW = pw * frames;
      const arch = Number(p.archHeight);
      const nX = frames * 20;
      const geo = new THREE.PlaneGeometry(totalW, H, nX, 4);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const u = (x + totalW * 0.5) / totalW; // 0..1 across all frames
        const wave = Math.abs(Math.sin(u * frames * Math.PI));
        const y = Math.pow(wave, 0.75) * arch;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      // Slight double-sided solid sheet
      root.add(new THREE.Mesh(geo, mats.brochureFront));
      const backGeo = geo.clone();
      const idx = backGeo.getIndex()!;
      for (let i = 0; i < idx.count; i += 3) {
        const tmp = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, tmp);
      }
      backGeo.translate(0, -0.04, 0);
      backGeo.computeVertexNormals();
      root.add(new THREE.Mesh(backGeo, mats.brochureBack));

      for (let k = 0; k <= 48; k++) {
        const u = k / 48;
        bpPts.push({ x: (u - 0.5) * totalW, y: Math.pow(Math.abs(Math.sin(u * frames * Math.PI)), 0.75) * arch });
      }
    }

    const blueprint: Blueprint2DScene = {
      title: layout === 'standing' ? 'BOOKLET TOP-DOWN FOLD KINEMATICS (XZ)' : 'FLOOR BOOKLET ARCH PROFILE (XY)',
      showZeroLine: true,
      layers: [{ label: 'Folded Sheet', color: '#38bdf8', width: 2.2, points: bpPts }],
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: 'Panels', value: String(frames) },
        { label: 'Flat Unfolded W', value: `${(pw * frames).toFixed(1)} cm` },
      ],
      blueprint,
    );
  },
};

export const easelStandSpec: ModelSpec = {
  id: 'stationery-easel',
  category: 'stationery',
  name: 'Easel Back Display Stand (三角立式展板)',
  pluginTag: 'Stationery · EaselBackDisplayStand',
  defaultParams: () => ({
    width: 18.0,
    height: 25.0,
    cornerRadius: 0.9,
    paperThickness: 0.35,
    tiltAngle: 14,
    easelHeightRatio: 0.74,
  }),
  controls: [
    { kind: 'slider', key: 'width', label: 'Display Width', min: 8, max: 32, step: 0.5, unit: 'cm', group: 'Display Board' },
    { kind: 'slider', key: 'height', label: 'Display Height', min: 10, max: 38, step: 0.5, unit: 'cm', group: 'Display Board' },
    { kind: 'slider', key: 'cornerRadius', label: 'Corner Radius', min: 0.05, max: 3.5, step: 0.1, unit: 'cm', group: 'Display Board' },
    { kind: 'slider', key: 'paperThickness', label: 'Foamboard Thickness', min: 0.15, max: 1.0, step: 0.05, unit: 'cm', group: 'Display Board' },
    { kind: 'slider', key: 'tiltAngle', label: 'Board Back Tilt Angle', min: 4, max: 32, step: 1, unit: '°', group: 'Rear Cardboard Easel' },
    { kind: 'slider', key: 'easelHeightRatio', label: 'Easel Wing Height Ratio', min: 0.45, max: 0.9, step: 0.02, group: 'Rear Cardboard Easel' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const W = Number(p.width);
    const H = Number(p.height);
    const cr = Math.min(Number(p.cornerRadius), Math.min(W, H) * 0.42);
    const th = Number(p.paperThickness);
    const tilt = (Number(p.tiltAngle) * Math.PI) / 180;
    const easelH = H * Number(p.easelHeightRatio);

    const root = new THREE.Group();

    // 1. Rounded-rectangle display board pivoted at bottom edge (Y=0) tilting backward by tiltAngle!
    const boardPivot = new THREE.Group();
    boardPivot.rotation.x = -tilt;

    const rShape = new THREE.Shape();
    const hw = W * 0.5;
    rShape.moveTo(-hw + cr, 0);
    rShape.lineTo(hw - cr, 0);
    rShape.quadraticCurveTo(hw, 0, hw, cr);
    rShape.lineTo(hw, H - cr);
    rShape.quadraticCurveTo(hw, H, hw - cr, H);
    rShape.lineTo(-hw + cr, H);
    rShape.quadraticCurveTo(-hw, H, -hw, H - cr);
    rShape.lineTo(-hw, cr);
    rShape.quadraticCurveTo(-hw, 0, -hw + cr, 0);

    const boardGeo = new THREE.ExtrudeGeometry(rShape, { depth: th, bevelEnabled: false, curveSegments: 12 });
    boardGeo.translate(0, 0, -th);
    boardPivot.add(new THREE.Mesh(boardGeo, mats.cardBoard));

    // Front artwork face
    const art = new THREE.Mesh(new THREE.PlaneGeometry(W - cr * 0.5, H - cr * 0.5), mats.easelFront);
    art.position.set(0, H * 0.5, 0.015);
    boardPivot.add(art);

    // 2. Trig-grounded cardboard rear easel wing!
    // Hinge attaches to back of board at height easelH along board -> vertical drop to Y=0 is easelH * cos(tilt)
    // Wing extends behind board with bottom cut parallel to studio floor (exact grounding!)
    const wingW = W * 0.34;
    const wingBaseZ = -(easelH * Math.sin(tilt) + easelH * 0.36);
    const wingShape = new THREE.Shape();
    // In board-local YZ plane (projected cleanly into world space instead for exact floor cut!)
    const topWorldY = easelH * Math.cos(tilt);
    const topWorldZ = -easelH * Math.sin(tilt) - th;
    const botBoardZ = -th;
    wingShape.moveTo(botBoardZ, 0);
    wingShape.lineTo(wingBaseZ, 0);
    wingShape.lineTo(topWorldZ - 0.6, topWorldY * 0.86);
    wingShape.lineTo(topWorldZ, topWorldY);
    wingShape.closePath();

    // Glue back mounting tab on board
    const backTab = new THREE.Mesh(new THREE.BoxGeometry(wingW, easelH * 0.82, 0.14), mats.cardBoard);
    backTab.position.set(0, easelH * 0.5, -th - 0.07);
    boardPivot.add(backTab);
    root.add(boardPivot);

    // Folded symmetric rear prop fin anchored directly along the centered board spine (never drifts or clips into board!)
    const finGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.22, bevelEnabled: false });
    // ExtrudeGeometry builds in XY (here X=worldZ, Y=worldY); rotateY(-PI/2) maps +X -> +Z!
    finGeo.rotateY(-Math.PI / 2);
    finGeo.translate(0.11, 0, 0);
    const finMesh = new THREE.Mesh(finGeo, mats.cardBoard);
    root.add(finMesh);

    // Triangular cardboard stabilizer foot bar at base of rear prop fin for realistic standing support
    const footSpan = Math.min(wingW * 0.9, Math.abs(wingBaseZ) * 0.85);
    const footBar = new THREE.Mesh(new THREE.BoxGeometry(footSpan, 0.22, 0.35), mats.cardBoard);
    footBar.position.set(0, 0.11, wingBaseZ + 0.18);
    root.add(footBar);

    const blueprint: Blueprint2DScene = {
      title: 'EASEL STAND SIDE TRIGONOMETRY (YZ)',
      showZeroLine: true,
      layers: [
        {
          label: 'Display Board',
          color: '#38bdf8',
          width: 2.5,
          points: [
            { x: 0, y: 0 },
            { x: -H * Math.sin(tilt), y: H * Math.cos(tilt) },
          ],
        },
        {
          label: 'Rear Easel Wing (Grounded)',
          color: '#f59e0b',
          width: 2.0,
          points: [
            { x: topWorldZ, y: topWorldY },
            { x: wingBaseZ, y: 0 },
            { x: botBoardZ, y: 0 },
          ],
        },
      ],
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: 'Tilt', value: `${Number(p.tiltAngle)}°` },
        { label: 'Easel Foot', value: `${Math.abs(wingBaseZ).toFixed(1)} cm` },
      ],
      blueprint,
    );
  },
};

export const cardsSpec: ModelSpec = {
  id: 'stationery-cards',
  category: 'stationery',
  name: 'Cards, Fan & StackPlus1 (卡片/扇形/斜靠堆叠)',
  pluginTag: 'Prints · Image / Fan / Stack / StackPlus1',
  defaultParams: () => ({
    mode: 'stack-plus-1',
    width: 9.0,
    height: 5.4,
    cardCount: 28,
    bend: 28,
    fanAngle: 110,
    disorder: 0.45,
    seed: 17,
  }),
  controls: [
    {
      kind: 'select',
      key: 'mode',
      label: 'Arrangement Mode',
      group: 'Card Layout',
      options: [
        { value: 'stack-plus-1', label: 'Stack + 1 Leaning Card (arcsin(H/L))' },
        { value: 'fan', label: 'Fanned Card Spread (扇形展开)' },
        { value: 'stack', label: 'Disordered Card Stack (自然堆叠)' },
        { value: 'single-bent', label: 'Single Curved Print (弯曲单图)' },
      ],
    },
    { kind: 'slider', key: 'width', label: 'Card Width', min: 5, max: 18, step: 0.5, unit: 'cm', group: 'Card Dimensions' },
    { kind: 'slider', key: 'height', label: 'Card Depth / Length', min: 4, max: 16, step: 0.5, unit: 'cm', group: 'Card Dimensions' },
    {
      kind: 'slider',
      key: 'cardCount',
      label: 'Number of Cards',
      min: 6,
      max: 60,
      step: 2,
      group: 'Mode Parameters',
      showIf: (p) => p.mode !== 'single-bent',
    },
    {
      kind: 'slider',
      key: 'bend',
      label: 'Print Bend Curvature',
      min: -90,
      max: 90,
      step: 5,
      unit: '°',
      group: 'Mode Parameters',
      showIf: (p) => p.mode === 'single-bent',
    },
    {
      kind: 'slider',
      key: 'fanAngle',
      label: 'Fan Sweep Angle',
      min: 30,
      max: 170,
      step: 5,
      unit: '°',
      group: 'Mode Parameters',
      showIf: (p) => p.mode === 'fan',
    },
    {
      kind: 'slider',
      key: 'disorder',
      label: 'Stack Micro-Twist Disorder',
      min: 0,
      max: 1,
      step: 0.05,
      group: 'Mode Parameters',
      showIf: (p) => p.mode === 'stack' || p.mode === 'stack-plus-1',
    },
    { kind: 'slider', key: 'seed', label: 'Random Seed', min: 1, max: 200, step: 1, group: 'Mode Parameters' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const mode = String(p.mode);
    const W = Number(p.width);
    const L = Number(p.height);
    const count = Math.round(Number(p.cardCount));
    const cardT = 0.095;
    const rng = seededRng(Math.round(Number(p.seed)) * 53 + 11);

    const root = new THREE.Group();
    let leanAngleDeg = 0;

    if (mode === 'single-bent') {
      const bendDeg = Number(p.bend);
      const geo = new THREE.PlaneGeometry(W, L, 32, 8);
      geo.rotateX(-Math.PI / 2);
      if (Math.abs(bendDeg) > 0.5) {
        const theta = (bendDeg * Math.PI) / 180;
        const R = W / theta;
        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const ang = x / R;
          pos.setX(i, Math.sin(ang) * R);
          pos.setY(i, R - Math.cos(ang) * R);
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
      }
      root.add(new THREE.Mesh(geo, mats.book.frontCover));
    } else if (mode === 'fan') {
      const fanRad = (Number(p.fanAngle) * Math.PI) / 180;
      const shown = Math.min(count, 18);
      const cardGeo = new THREE.BoxGeometry(W, cardT, L);
      const topArtGeo = new THREE.PlaneGeometry(W - 0.16, L - 0.16);
      topArtGeo.rotateX(-Math.PI / 2);

      for (let i = 0; i < shown; i++) {
        const f = shown === 1 ? 0.5 : i / (shown - 1);
        const a = -fanRad * 0.5 + f * fanRad;
        const card = new THREE.Group();
        card.position.set(0, i * (cardT + 0.025), 0);
        card.rotation.y = -a;
        const body = new THREE.Mesh(cardGeo, mats.cardBoard);
        body.position.set(W * 0.25, 0, -L * 0.25);
        card.add(body);
        const art = new THREE.Mesh(topArtGeo, i % 2 === 0 ? mats.book.frontCover : mats.book.page2);
        art.position.set(W * 0.25, cardT * 0.5 + 0.008, -L * 0.25);
        card.add(art);
        root.add(card);
      }
    } else {
      // Stack or StackPlus1
      const disorder = Number(p.disorder);
      const cardGeo = new THREE.BoxGeometry(W, cardT, L);
      const topArtGeo = new THREE.PlaneGeometry(W - 0.14, L - 0.14);
      topArtGeo.rotateX(-Math.PI / 2);

      for (let i = 0; i < count; i++) {
        const yaw = (rng() - 0.5) * 0.26 * disorder;
        const ox = (rng() - 0.5) * 0.35 * disorder;
        const oz = (rng() - 0.5) * 0.35 * disorder;
        const c = new THREE.Mesh(cardGeo, mats.cardBoard);
        c.position.set(ox, (i + 0.5) * cardT, oz);
        c.rotation.y = yaw;
        root.add(c);
        if (i === count - 1) {
          const topArt = new THREE.Mesh(topArtGeo, mats.book.frontCover);
          topArt.position.set(ox, count * cardT + 0.008, oz);
          topArt.rotation.y = yaw;
          root.add(topArt);
        }
      }

      if (mode === 'stack-plus-1') {
        // Exact analytical leaning angle: theta = arcsin(min(0.92, H_stack / L))
        const stackH = count * cardT;
        const sinT = Math.min(0.92, stackH / Math.max(0.5, L));
        const leanRad = Math.asin(sinT);
        leanAngleDeg = (leanRad * 180) / Math.PI;

        const leanPivot = new THREE.Group();
        // Bottom edge rests on studio floor in front of stack at +Z = L/2 + L*cos(theta)
        leanPivot.position.set(0, cardT * 0.5, L * 0.5 + L * Math.cos(leanRad));
        leanPivot.rotation.x = leanRad;
        const leanBody = new THREE.Mesh(cardGeo, mats.cardBoard);
        leanBody.position.set(0, 0, -L * 0.5);
        leanPivot.add(leanBody);
        const leanArt = new THREE.Mesh(topArtGeo, mats.book.frontCover);
        leanArt.position.set(0, cardT * 0.5 + 0.01, -L * 0.5);
        leanPivot.add(leanArt);
        root.add(leanPivot);
      }
    }

    return finalizeModel(root, t0, [
      { label: 'Mode', value: mode },
      ...(mode === 'stack-plus-1'
        ? [{ label: 'arcsin(H/L)', value: `${leanAngleDeg.toFixed(1)}°` }]
        : [{ label: 'Cards', value: mode === 'single-bent' ? '1' : String(count) }]),
    ]);
  },
};

export const canvasSpec: ModelSpec = {
  id: 'stationery-canvas',
  category: 'stationery',
  name: 'Gallery Wrap Canvas (弧长包边无拉伸画框)',
  pluginTag: 'Canvas · Gallery Wrap',
  defaultParams: () => ({
    width: 20.0,
    height: 20.0,
    thickness: 3.4,
    edgeRadius: 0.45,
    showBackStretcher: true,
  }),
  controls: [
    { kind: 'slider', key: 'width', label: 'Canvas Width (W)', min: 10, max: 32, step: 0.5, unit: 'cm', group: 'Gallery Canvas' },
    { kind: 'slider', key: 'height', label: 'Canvas Height (H)', min: 10, max: 32, step: 0.5, unit: 'cm', group: 'Gallery Canvas' },
    { kind: 'slider', key: 'thickness', label: 'Stretcher Depth (T)', min: 1.5, max: 6.5, step: 0.2, unit: 'cm', group: 'Gallery Canvas' },
    { kind: 'slider', key: 'edgeRadius', label: 'Wrap Edge Radius (r)', min: 0.1, max: 1.2, step: 0.05, unit: 'cm', group: 'Gallery Canvas' },
    { kind: 'checkbox', key: 'showBackStretcher', label: 'Show Wooden Stretcher Bars', group: 'Gallery Canvas' },
  ],
  build(p: ParamMap, mats: StudioMaterialLibrary) {
    const t0 = performance.now();
    const W = Number(p.width);
    const H = Number(p.height);
    const T = Number(p.thickness);
    const r = Math.min(Number(p.edgeRadius), T * 0.45, W * 0.15, H * 0.15);

    // Gallery-Wrap Arc-Length Span Formulas:
    // U_span = W + 2*T + (pi - 4)*r
    // V_span = H + 2*T + (pi - 4)*r
    const uSpan = W + 2 * T + (Math.PI - 4) * r;
    const vSpan = H + 2 * T + (Math.PI - 4) * r;

    // Build 1D rounded-edge gallery wrap profile along X and Y:
    // Flat side wall -> quarter-circle corner r -> front face -> quarter-circle corner r -> opposite flat side wall
    const buildWrapAxis = (span: number): { coord: number; depth: number; arcS: number }[] => {
      const halfFlat = span * 0.5 - r;
      const sideFlat = Math.max(0.05, T - r);
      const pts: { coord: number; depth: number; arcS: number }[] = [];
      let s = 0;
      const push = (coord: number, depth: number) => {
        if (pts.length > 0) {
          const prev = pts[pts.length - 1];
          s += Math.hypot(coord - prev.coord, depth - prev.depth);
        }
        pts.push({ coord, depth, arcS: s });
      };
      // Left/bottom side wall (from back Z=0 forward to Z=T-r)
      push(-span * 0.5, 0);
      push(-span * 0.5, sideFlat);
      // Quarter circle around (-halfFlat, sideFlat)
      for (let i = 1; i <= 6; i++) {
        const a = Math.PI - (i / 6) * (Math.PI * 0.5);
        push(-halfFlat + Math.cos(a) * r, sideFlat + Math.sin(a) * r);
      }
      // Front face subdivisions
      for (let i = 1; i <= 8; i++) {
        push(-halfFlat + (i / 8) * (2 * halfFlat), T);
      }
      // Opposite quarter circle around (+halfFlat, sideFlat)
      for (let i = 1; i <= 6; i++) {
        const a = Math.PI * 0.5 - (i / 6) * (Math.PI * 0.5);
        push(halfFlat + Math.cos(a) * r, sideFlat + Math.sin(a) * r);
      }
      // Right/top side wall back to Z=0
      push(+span * 0.5, 0);
      return pts;
    };

    const xs = buildWrapAxis(W);
    const ys = buildWrapAxis(H);
    const totalU = xs[xs.length - 1].arcS;
    const totalV = ys[ys.length - 1].arcS;

    // Combine orthogonal gallery-wrap profiles into a seamless 3D rounded box cap!
    // Each grid vertex sits on min(depthX, depthY) so side walls drop cleanly to Z=0 and corners round smoothly!
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const nx = xs.length;
    const ny = ys.length;

    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const px = xs[ix];
        const py = ys[iy];
        // Smooth radial corner depth blending when BOTH ix and iy are in bevel/side region
        const z = Math.min(px.depth, py.depth);
        positions.push(px.coord, py.coord + H * 0.5, z);
        uvs.push(px.arcS / totalU, py.arcS / totalV);
      }
    }
    for (let iy = 0; iy < ny - 1; iy++) {
      for (let ix = 0; ix < nx - 1; ix++) {
        const a = iy * nx + ix;
        const b = a + 1;
        const c = a + nx + 1;
        const d = a + nx;
        indices.push(a, b, c, a, c, d);
      }
    }

    const wrapGeo = new THREE.BufferGeometry();
    wrapGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    wrapGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    wrapGeo.setIndex(indices);
    wrapGeo.computeVertexNormals();
    // Sanitize the 4 degenerate back corner vertices where min(depthX, depthY) collapses corner quads onto Z=0
    const wNorm = wrapGeo.getAttribute('normal') as THREE.BufferAttribute;
    const wPos = wrapGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < wNorm.count; i++) {
      const nxv = wNorm.getX(i);
      const nyv = wNorm.getY(i);
      const nzv = wNorm.getZ(i);
      if (nxv * nxv + nyv * nyv + nzv * nzv < 1e-6) {
        const sx = wPos.getX(i) >= 0 ? 1 : -1;
        const sy = wPos.getY(i) >= H * 0.5 ? 1 : -1;
        const inv = Math.SQRT1_2;
        wNorm.setXYZ(i, sx * inv, sy * inv, 0);
      }
    }
    wNorm.needsUpdate = true;

    const root = new THREE.Group();
    root.add(new THREE.Mesh(wrapGeo, mats.galleryCanvas));

    // Back stretcher frame & raw linen canvas backing
    if (Boolean(p.showBackStretcher)) {
      const backSheet = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.6, H - 0.6), mats.canvasBack);
      backSheet.rotation.y = Math.PI;
      backSheet.position.set(0, H * 0.5, 0.35);
      root.add(backSheet);

      const barW = Math.min(2.2, Math.min(W, H) * 0.14);
      const barD = Math.max(0.6, T * 0.55);
      const addBar = (bw: number, bh: number, x: number, y: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, barD), mats.woodPallet);
        m.position.set(x, y, barD * 0.5 + 0.04);
        root.add(m);
      };
      addBar(W - 0.3, barW, 0, barW * 0.5 + 0.15);
      addBar(W - 0.3, barW, 0, H - barW * 0.5 - 0.15);
      addBar(barW, H - barW * 2 - 0.3, -W * 0.5 + barW * 0.5 + 0.15, H * 0.5);
      addBar(barW, H - barW * 2 - 0.3, +W * 0.5 - barW * 0.5 - 0.15, H * 0.5);
    }

    const blueprint: Blueprint2DScene = {
      title: 'GALLERY WRAP UV BLEED (W + 2T + (π-4)r)',
      layers: [
        {
          label: 'Total Canvas Print Bleed',
          color: '#38bdf8',
          width: 2.0,
          points: [
            { x: -uSpan * 0.5, y: -vSpan * 0.5 },
            { x: +uSpan * 0.5, y: -vSpan * 0.5 },
            { x: +uSpan * 0.5, y: +vSpan * 0.5 },
            { x: -uSpan * 0.5, y: +vSpan * 0.5 },
          ],
          closed: true,
        },
        {
          label: 'Front Visible Face (W × H)',
          color: '#f59e0b',
          width: 1.8,
          dash: [5, 3],
          points: [
            { x: -W * 0.5, y: -H * 0.5 },
            { x: +W * 0.5, y: -H * 0.5 },
            { x: +W * 0.5, y: +H * 0.5 },
            { x: -W * 0.5, y: +H * 0.5 },
          ],
          closed: true,
        },
      ],
    };

    return finalizeModel(
      root,
      t0,
      [
        { label: 'U_span', value: `${uSpan.toFixed(2)} cm` },
        { label: 'V_span', value: `${vSpan.toFixed(2)} cm` },
        { label: 'Arc Offset', value: `${((Math.PI - 4) * r).toFixed(2)} cm` },
      ],
      blueprint,
    );
  },
};

export const STATIONERY_MODEL_SPECS: ModelSpec[] = [binderSpec, canvasSpec, bookletSpec, easelStandSpec, cardsSpec];
