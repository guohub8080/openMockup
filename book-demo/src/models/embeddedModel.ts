/**
 * Interactive external 3D model host node (.glb / .gltf / .obj / .stl / .fbx / .dae / .ply).
 */
import * as THREE from 'three';
import { StudioMaterialLibrary } from './materials';
import { ModelBuildOutput, ModelSpec, ParamMap, finalizeModel } from './types';

function buildEmptyImportPlaceholder(): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'EmbeddedModelPlaceholder';

  // Sleek translucent 3D drop-pedestal indicating an empty Embedded 3D Model slot ready for file import
  const pedGeo = new THREE.BoxGeometry(12, 12, 12);
  const pedMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.35,
    metalness: 0.15,
    transparent: true,
    opacity: 0.16,
  });
  const ped = new THREE.Mesh(pedGeo, pedMat);
  ped.position.y = 6;
  grp.add(ped);

  const edgeGeo = new THREE.EdgesGeometry(pedGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x60a5fa });
  const wire = new THREE.LineSegments(edgeGeo, edgeMat);
  wire.position.y = 6;
  grp.add(wire);

  // Inner reference plinth disc
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(4.6, 5.0, 0.35, 36),
    new THREE.MeshStandardMaterial({ color: 0x263143, roughness: 0.65, metalness: 0.25 }),
  );
  disc.position.y = 0.175;
  grp.add(disc);

  return grp;
}

export const EMBEDDED_MODEL_SPEC: ModelSpec = {
  id: 'embedded-model',
  category: 'lights-import',
  name: 'Embedded 3D Model (导入外部3D模型)',
  pluginTag: '3D Import · GLB / OBJ / STL / FBX',
  defaultParams: () => ({
    autoNormalize: true,
    targetSize: 18,
    autoGround: true,
    animationIndex: 0,
    animationProgress: 0,
  }),
  controls: [
    {
      kind: 'action',
      key: 'browseExternalModel',
      label: '📂 Browse 3D Model (.glb / .obj / .stl / .fbx)',
      variant: 'accent',
      group: 'External 3D File',
    },
    {
      kind: 'action',
      key: 'loadSampleGlb',
      label: '✦ Load Built-In Sample 3D Asset',
      variant: 'flat',
      group: 'External 3D File',
    },
    {
      kind: 'action',
      key: 'clearExternalModel',
      label: 'Clear Loaded Model',
      variant: 'flat',
      group: 'External 3D File',
    },
    {
      kind: 'note',
      group: 'External 3D File',
      text: 'Supports GLB, GLTF, OBJ, STL, FBX, DAE, PLY. Drag & drop any 3D file directly onto the viewport! Imported meshes embed cleanly into .openmockup.json and expose every sub-material in the Materials tab.',
    },
    {
      kind: 'checkbox',
      key: 'autoNormalize',
      label: 'Auto-Normalize Scale (cm)',
      group: 'Import Fit & Grounding',
    },
    {
      kind: 'slider',
      key: 'targetSize',
      label: 'Target Max Dimension',
      min: 3,
      max: 60,
      step: 0.5,
      unit: 'cm',
      group: 'Import Fit & Grounding',
      showIf: (p) => Boolean(p.autoNormalize),
    },
    {
      kind: 'checkbox',
      key: 'autoGround',
      label: 'Auto-Ground onto Floor (Y=0)',
      group: 'Import Fit & Grounding',
    },
    {
      kind: 'slider',
      key: 'animationIndex',
      label: 'Animation Clip Index',
      min: 0,
      max: 10,
      step: 1,
      group: 'Animation (GLB / FBX)',
    },
    {
      kind: 'slider',
      key: 'animationProgress',
      label: 'Animation Progress',
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      group: 'Animation (GLB / FBX)',
    },
  ],
  build(_params: ParamMap, _mats: StudioMaterialLibrary): ModelBuildOutput {
    const t0 = performance.now();
    const grp = buildEmptyImportPlaceholder();
    return finalizeModel(grp, t0, [
      { label: 'Status', value: 'Drop or Browse 3D file' },
      { label: 'Formats', value: 'GLB / OBJ / STL / FBX / DAE / PLY' },
    ]);
  },
};
