/**
 * Studio Scene Light Nodes:
 *   - `light-omni`: OmniLight sphere emitter (radius, color, intensity, lightVisible, castShadow)
 *   - `light-spot`: Aimable Studio SpotLight with snoot housing, beam angle, penumbra & soft shadow radius
 *   - `light-area`: Studio RectAreaLight Softbox panel (width, height, color, intensity, frosted diffuser)
 *
 * Every light node is a first-class SceneItemState in the multi-object stage:
 * - Selectable in 3D viewport & Scene tree, movable/rotatable with 3D Gizmo
 * - Synchronized seamlessly to WebGL Preview, Studio Photo Render (with soft-radius Monte Carlo jitter),
 *   AND native Blender Cycles / EEVEE POINT / SPOT / AREA lights!
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { ModelBuildOutput, ModelSpec, ParamMap } from './types';

export interface SceneLightMeta {
  kind: 'omni' | 'spot' | 'area';
  color: string;
  intensity: number;
  radius: number;
  distance: number;
  angleDeg: number;
  penumbra: number;
  width: number;
  height: number;
  lightVisible: boolean;
  castShadow: boolean;
}

function makeLightBuildOutput(
  group: THREE.Group,
  t0: number,
  meta: SceneLightMeta,
  metrics: { label: string; value: string }[],
): ModelBuildOutput {
  group.userData.isLightNode = true;
  group.userData.sceneLightMeta = meta;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  let vertices = 0;
  let triangles = 0;
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geo = obj.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      if (pos) vertices += pos.count;
      if (geo.index) triangles += geo.index.count / 3;
      else if (pos) triangles += pos.count / 3;
    }
  });
  return {
    group,
    boundingBox: box,
    stats: {
      vertices,
      triangles: Math.round(triangles),
      buildMs: performance.now() - t0,
      metrics,
    },
  };
}

export const SCENE_LIGHT_SPECS: ModelSpec[] = [
  {
    id: 'light-omni',
    category: 'lights-import',
    name: 'Omni Light (球形点光源)',
    pluginTag: 'Studio Lights · Light Node',
    defaultParams: () => ({
      color: '#fff4e0',
      intensity: 340,
      radius: 1.8,
      distance: 140,
      lightVisible: true,
      castShadow: true,
    }),
    controls: [
      { kind: 'color', key: 'color', label: 'Light Color (光源颜色)', group: 'Omni Light (node.light)' },
      { kind: 'slider', key: 'intensity', label: 'Intensity (光强)', min: 0, max: 2500, step: 10, group: 'Omni Light (node.light)' },
      { kind: 'slider', key: 'radius', label: 'Emitter Radius (发光球半径)', min: 0.2, max: 12.0, step: 0.1, unit: 'cm', group: 'Omni Light (node.light)' },
      { kind: 'slider', key: 'distance', label: 'Attenuation Range (0=∞)', min: 0, max: 260, step: 5, unit: 'cm', group: 'Omni Light (node.light)' },
      { kind: 'checkbox', key: 'lightVisible', label: 'Visible Emitter Bulb (显示灯球)', group: 'Omni Light (node.light)' },
      { kind: 'checkbox', key: 'castShadow', label: 'Cast Soft Shadows (投射阴影)', group: 'Omni Light (node.light)' },
      {
        kind: 'note',
        group: 'Omni Light (node.light)',
        text: 'Use Move Gizmo (W) or Transform tab to position freely in 3D space. Syncs to Preview, Photo Render (soft sphere jitter), and Blender Cycles POINT light.',
      },
    ],
    build(params: ParamMap, _mats: StudioMaterialLibrary): ModelBuildOutput {
      const t0 = performance.now();
      const colorHex = String(params.color || '#fff4e0');
      const intensity = Math.max(0, Number(params.intensity ?? 340));
      const radius = Math.max(0.2, Number(params.radius ?? 1.8));
      const distance = Math.max(0, Number(params.distance ?? 140));
      const lightVisible = params.lightVisible !== false;
      const castShadow = params.castShadow !== false;

      const grp = new THREE.Group();
      grp.name = 'OmniLightNode';

      const light = new THREE.PointLight(new THREE.Color(colorHex), intensity, distance, 1.85);
      light.castShadow = castShadow;
      if (castShadow) {
        light.shadow.mapSize.set(1024, 1024);
        light.shadow.bias = -0.0008;
        light.shadow.normalBias = 0.03;
        light.shadow.radius = Math.max(1.5, radius * 1.4);
      }
      grp.add(light);

      // Emissive sphere emitter (visible in Photo Render when lightVisible=true!)
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 24, 18),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) }),
      );
      bulb.name = 'OmniBulbMesh';
      bulb.visible = lightVisible;
      bulb.userData.isLightBulb = true;
      bulb.userData.lightVisible = lightVisible;
      bulb.castShadow = false;
      bulb.receiveShadow = false;
      grp.add(bulb);

      // Subtle always-clickable preview wireframe cage (hidden in Photo Render & GLB export)
      const helperRing = new THREE.Mesh(
        new THREE.IcosahedronGeometry(Math.max(1.2, radius * 1.25), 1),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(colorHex),
          wireframe: true,
          transparent: true,
          opacity: lightVisible ? 0.24 : 0.65,
        }),
      );
      helperRing.name = 'OmniHelperCage';
      helperRing.userData.isLightHelper = true;
      helperRing.castShadow = false;
      helperRing.receiveShadow = false;
      grp.add(helperRing);

      return makeLightBuildOutput(
        grp,
        t0,
        {
          kind: 'omni',
          color: colorHex,
          intensity,
          radius,
          distance,
          angleDeg: 360,
          penumbra: 0,
          width: radius * 2,
          height: radius * 2,
          lightVisible,
          castShadow,
        },
        [
          { label: 'Type', value: 'Omni Sphere' },
          { label: 'Power', value: `${intensity.toFixed(0)} · R=${radius.toFixed(1)}cm` },
        ],
      );
    },
  },

  {
    id: 'light-spot',
    category: 'lights-import',
    name: 'Spot Light (聚光灯)',
    pluginTag: 'Studio Lighting Rig · Spot Emitter',
    defaultParams: () => ({
      color: '#fff8ef',
      intensity: 720,
      angle: 34,
      penumbra: 0.45,
      radius: 2.0,
      distance: 180,
      lightVisible: true,
      castShadow: true,
    }),
    controls: [
      { kind: 'color', key: 'color', label: 'Light Color (灯光颜色)', group: 'Spot Light' },
      { kind: 'slider', key: 'intensity', label: 'Intensity (光强)', min: 0, max: 4000, step: 20, group: 'Spot Light' },
      { kind: 'slider', key: 'angle', label: 'Beam Cone Angle (光束角)', min: 8, max: 80, step: 1, unit: '°', group: 'Spot Light' },
      { kind: 'slider', key: 'penumbra', label: 'Edge Softness (柔边)', min: 0, max: 1, step: 0.05, group: 'Spot Light' },
      { kind: 'slider', key: 'radius', label: 'Lens Radius (灯口半径)', min: 0.5, max: 10, step: 0.2, unit: 'cm', group: 'Spot Light' },
      { kind: 'slider', key: 'distance', label: 'Range (0=∞)', min: 0, max: 300, step: 10, unit: 'cm', group: 'Spot Light' },
      { kind: 'checkbox', key: 'lightVisible', label: 'Show Snoot & Lens (显示灯头)', group: 'Spot Light' },
      { kind: 'checkbox', key: 'castShadow', label: 'Cast Shadows (投射阴影)', group: 'Spot Light' },
      {
        kind: 'note',
        group: 'Spot Light',
        text: 'Beam shoots along local -Y axis. Use Move (W) and Rotate (E) Gizmo to aim precisely. Syncs to Blender Cycles SPOT light.',
      },
    ],
    build(params: ParamMap, _mats: StudioMaterialLibrary): ModelBuildOutput {
      const t0 = performance.now();
      const colorHex = String(params.color || '#fff8ef');
      const intensity = Math.max(0, Number(params.intensity ?? 720));
      const angleDeg = Math.max(8, Math.min(80, Number(params.angle ?? 34)));
      const penumbra = Math.max(0, Math.min(1, Number(params.penumbra ?? 0.45)));
      const radius = Math.max(0.5, Number(params.radius ?? 2.0));
      const distance = Math.max(0, Number(params.distance ?? 180));
      const lightVisible = params.lightVisible !== false;
      const castShadow = params.castShadow !== false;

      const grp = new THREE.Group();
      grp.name = 'SpotLightNode';

      const spot = new THREE.SpotLight(
        new THREE.Color(colorHex),
        intensity,
        distance,
        THREE.MathUtils.degToRad(angleDeg),
        penumbra,
        1.75,
      );
      spot.position.set(0, 0, 0);
      spot.castShadow = castShadow;
      if (castShadow) {
        spot.shadow.mapSize.set(1024, 1024);
        spot.shadow.bias = -0.0005;
        spot.shadow.normalBias = 0.025;
      }
      const target = new THREE.Object3D();
      target.name = 'SpotTarget';
      target.position.set(0, -12, 0);
      grp.add(target);
      spot.target = target;
      grp.add(spot);

      // Matte studio snoot housing + emissive lens
      const housing = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.65, radius * 1.12, radius * 2.2, 24),
        new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.55, metalness: 0.65 }),
      );
      housing.position.y = radius * 1.1;
      housing.visible = lightVisible;
      housing.userData.isLightBulb = true;
      housing.userData.lightVisible = lightVisible;
      grp.add(housing);

      const lens = new THREE.Mesh(
        new THREE.CircleGeometry(radius * 1.02, 24),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex), side: THREE.DoubleSide }),
      );
      lens.rotation.x = Math.PI * 0.5;
      lens.position.y = -0.02;
      lens.visible = lightVisible;
      lens.userData.isLightBulb = true;
      lens.userData.lightVisible = lightVisible;
      grp.add(lens);

      // Preview aim cone helper (excluded from Photo Render & GLB export)
      const coneH = 14;
      const coneR = Math.tan(THREE.MathUtils.degToRad(angleDeg)) * coneH;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(Math.min(18, coneR), coneH, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(colorHex),
          wireframe: true,
          transparent: true,
          opacity: 0.28,
        }),
      );
      cone.position.y = -coneH * 0.5;
      cone.userData.isLightHelper = true;
      grp.add(cone);

      return makeLightBuildOutput(
        grp,
        t0,
        {
          kind: 'spot',
          color: colorHex,
          intensity,
          radius,
          distance,
          angleDeg,
          penumbra,
          width: radius * 2,
          height: radius * 2,
          lightVisible,
          castShadow,
        },
        [
          { label: 'Type', value: 'Studio Spot' },
          { label: 'Beam', value: `${angleDeg}° · ${intensity.toFixed(0)}` },
        ],
      );
    },
  },

  {
    id: 'light-area',
    category: 'lights-import',
    name: 'Softbox Area Light (摄影棚柔光箱)',
    pluginTag: 'Studio Lighting Rig · RectAreaLight',
    defaultParams: () => ({
      color: '#f2f7ff',
      intensity: 6.5,
      width: 22,
      height: 14,
      lightVisible: true,
    }),
    controls: [
      { kind: 'color', key: 'color', label: 'Softbox Tint (色温颜色)', group: 'Studio Softbox' },
      { kind: 'slider', key: 'intensity', label: 'Luminance (发光强度)', min: 0, max: 35, step: 0.5, group: 'Studio Softbox' },
      { kind: 'slider', key: 'width', label: 'Panel Width (宽度)', min: 4, max: 64, step: 1, unit: 'cm', group: 'Studio Softbox' },
      { kind: 'slider', key: 'height', label: 'Panel Height (高度)', min: 4, max: 64, step: 1, unit: 'cm', group: 'Studio Softbox' },
      { kind: 'checkbox', key: 'lightVisible', label: 'Visible Softbox Panel (显示柔光箱)', group: 'Studio Softbox' },
      {
        kind: 'note',
        group: 'Studio Softbox',
        text: 'Emits wide studio specular highlights along local -Z. Rotate (E) and Move (W) to sculpt glossy book & packaging reflections. Syncs natively to Blender Cycles AREA Softbox!',
      },
    ],
    build(params: ParamMap, _mats: StudioMaterialLibrary): ModelBuildOutput {
      const t0 = performance.now();
      const colorHex = String(params.color || '#f2f7ff');
      const intensity = Math.max(0, Number(params.intensity ?? 6.5));
      const width = Math.max(4, Number(params.width ?? 22));
      const height = Math.max(4, Number(params.height ?? 14));
      const lightVisible = params.lightVisible !== false;

      const grp = new THREE.Group();
      grp.name = 'AreaSoftboxNode';

      // Real Three.js RectAreaLight (emits along local -Z)
      const areaLight = new THREE.RectAreaLight(new THREE.Color(colorHex), intensity, width, height);
      areaLight.position.set(0, 0, 0);
      grp.add(areaLight);

      // Front frosted glowing diffuser panel
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex), side: THREE.FrontSide }),
      );
      panel.rotation.y = Math.PI; // face local -Z (emission direction)
      panel.position.z = -0.05;
      panel.visible = lightVisible;
      panel.userData.isLightBulb = true;
      panel.userData.lightVisible = lightVisible;
      grp.add(panel);

      // Dark studio fabric softbox baffle backing
      const backBox = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.6, height + 0.6, 1.4),
        new THREE.MeshStandardMaterial({ color: 0x181d26, roughness: 0.78, metalness: 0.25 }),
      );
      backBox.position.z = 0.72;
      backBox.visible = lightVisible;
      backBox.userData.isLightBulb = true;
      backBox.userData.lightVisible = lightVisible;
      grp.add(backBox);

      // Preview aim arrow + frame (hidden in Photo Render & GLB export)
      const frame = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(width, height)),
        new THREE.LineBasicMaterial({ color: new THREE.Color(colorHex) }),
      );
      frame.userData.isLightHelper = true;
      grp.add(frame);

      const aimPts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -8)];
      const aimLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(aimPts),
        new THREE.LineBasicMaterial({ color: 0xfbbf24 }),
      );
      aimLine.userData.isLightHelper = true;
      grp.add(aimLine);

      return makeLightBuildOutput(
        grp,
        t0,
        {
          kind: 'area',
          color: colorHex,
          intensity,
          radius: Math.sqrt(width * height) * 0.25,
          distance: 0,
          angleDeg: 180,
          penumbra: 1,
          width,
          height,
          lightVisible,
          castShadow: false,
        },
        [
          { label: 'Type', value: 'Softbox Area' },
          { label: 'Panel', value: `${width}×${height}cm · ${intensity.toFixed(1)}` },
        ],
      );
    },
  },
];
