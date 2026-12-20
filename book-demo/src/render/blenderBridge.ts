/**
 * One-Click Blender 3.6 / 4.x / 5.x (OptiX / CUDA / CPU) Export, GUI Launch & Cycles/EEVEE Render Bridge:
 * 1. Exports the exact active Three.js parametric model (with procedural Canvas PBR textures embedded)
 *    into a self-contained binary `.glb` via Three.js `GLTFExporter`.
 * 2. Preserves ALL parametric model parameters + lighting + camera pose in `scene_params.json` AND embeds
 *    them into Blender's Scene & Object Custom Properties inside `studio_scene.blend`.
 * 3. Generates a Blender 3.6 / 4.x / 5.3.1+ compatible `render_in_blender.py` studio Cycles/EEVEE script:
 *    - Auto-enables NVIDIA OptiX / CUDA / HIP / ONEAPI / Metal GPU rendering (GPU-only so CPU doesn't throttle OptiX!)
 *    - Supports `--no-render` flag to build & save `studio_scene.blend` (preserving full Blender Layout UI + Camera View)
 *      for instant `Open in Blender GUI` launching!
 *    - Supports all 5 Backdrop modes: Obsidian / White / Cream Cyclorama, Transparent Alpha Shadow Catcher,
 *      and Real-Scene 360° (Blender 5.x `MULTIPLE_SCATTERING` / 4.x `NISHITA` physical sky + procedural Cycles PBR
 *      European Oak / Travertine / Terrazzo / Cyber Slate tabletop with smooth radial feathering!).
 * 4. Includes a zero-dependency pure-TypeScript ZIP archive builder (`model.glb` + `scene_params.json` +
 *    `render_in_blender.py` + `run_blender_render.bat` + `open_in_blender.bat` + `README_BLENDER.txt`).
 * 5. Communicates with Vite's local `/api/blender/status` & `/api/blender/render` bridge endpoints for:
 *    - `render`: Headless Cycles/EEVEE render → displays production PNG directly in browser + saves `.blend`
 *    - `open-gui`: Builds `studio_scene.blend` (~1s) and launches local Blender GUI directly!
 *    - `save-bundle`: Saves full project folder into `book-demo/exports/` (and mirrors into `exports/latest/`).
 */
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { EnvPresetId, StudioBackdropId, StudioLightParams } from '../book/types';
import { ParamMap } from '../models/types';
import { kelvinToRgb01 } from '../scene/environments';
import { NodeTransform, SceneItemState, SlotMaterialOverride } from '../scene/sceneTypes';
import { PhotoRenderSettings } from './photoRenderer';

export interface BlenderSceneItemMeta {
  uid: string;
  name: string;
  modelId: string;
  visible: boolean;
  transform: NodeTransform;
  params: ParamMap;
  /** Lightweight artwork metadata (full image textures are already embedded inside model.glb!) */
  artworks?: Record<string, { filename: string; width: number; height: number }>;
  materialOverrides?: Record<string, SlotMaterialOverride>;
}

export type BlenderEngineId = 'CYCLES' | 'EEVEE';
export type BlenderBridgeMode = 'render' | 'open-gui' | 'save-bundle';

export interface BlenderRenderSettings {
  engine: BlenderEngineId;
  samples: number;
  width: number;
  height: number;
  backdrop: StudioBackdropId;
  dofEnabled: boolean;
  fStop: number;
  useDenoise: boolean;
  exposure: number;
  customBlenderPath: string;
}

export const DEFAULT_BLENDER_SETTINGS: BlenderRenderSettings = {
  engine: 'CYCLES',
  samples: 128,
  width: 1920,
  height: 1080,
  backdrop: 'transparent',
  dofEnabled: true,
  fStop: 4.0,
  useDenoise: true,
  exposure: 0.0,
  customBlenderPath: '',
};

export interface BlenderSceneDescriptor {
  modelId: string;
  modelName: string;
  modelParams: ParamMap;
  sceneItems?: BlenderSceneItemMeta[];
  cameraPos: [number, number, number]; // Three.js Y-up coords
  cameraTarget: [number, number, number];
  cameraFovDeg: number;
  boundCenter: [number, number, number];
  boundRadius: number;
  sunEnabled: boolean;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunIntensity: number;
  sunColorTemp: number;
  envPreset: EnvPresetId;
  envIntensity: number;
  envRotationDeg: number;
  showFloor: boolean;
  blender: BlenderRenderSettings;
}

export interface BlenderStatusResponse {
  installed: boolean;
  executable: string | null;
  version: string | null;
  searched: string[];
}

export interface BlenderRenderResponse {
  ok: boolean;
  mode: BlenderBridgeMode;
  exportDir: string;
  latestDir?: string;
  blendPath?: string;
  paramsPath?: string;
  imagePath?: string;
  imageDataUrl?: string;
  elapsedMs?: number;
  stdout?: string;
  error?: string;
}

function withLightNodesHidden<T>(root: THREE.Object3D, fn: () => T): T {
  const hidden: THREE.Object3D[] = [];
  root.traverse((o) => {
    if ((o.userData.isLightNode || o.userData.isLightHelper) && o.visible) {
      o.visible = false;
      hidden.push(o);
    }
  });
  try {
    return fn();
  } finally {
    for (const h of hidden) h.visible = true;
  }
}

/** Export a Three.js Object3D (with CanvasTexture PBR maps) into binary GLB ArrayBuffer (excluding light helper cages!) */
export function exportModelToGlb(root: THREE.Object3D): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const hidden: THREE.Object3D[] = [];
    root.traverse((o) => {
      if ((o.userData.isLightNode || o.userData.isLightHelper) && o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const restore = () => {
      for (const h of hidden) h.visible = true;
    };
    const exporter = new GLTFExporter();
    exporter.parse(
      root,
      (res) => {
        restore();
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          reject(new Error('GLTFExporter returned JSON instead of binary GLB'));
        }
      },
      (err) => {
        restore();
        reject(err instanceof Error ? err : new Error(String(err)));
      },
      {
        binary: true,
        onlyVisible: true,
        embedImages: true,
        maxTextureSize: 2048,
      },
    );
  });
}

/** Multi-format 3D Export: Download scene as Wavefront .OBJ */
export function downloadSceneAsObj(root: THREE.Object3D, filename = 'openmockup-scene.obj'): void {
  const objText = withLightNodesHidden(root, () => {
    const exporter = new OBJExporter();
    return exporter.parse(root);
  });
  const blob = new Blob([objText], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Multi-format 3D Export: Download scene as binary .STL */
export function downloadSceneAsStl(root: THREE.Object3D, filename = 'openmockup-scene.stl'): void {
  const dv = withLightNodesHidden(root, () => {
    const exporter = new STLExporter();
    return exporter.parse(root, { binary: true }) as DataView;
  });
  const blob = new Blob([dv.buffer as ArrayBuffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Serialize full parametric recipe + lighting + camera + Blender config as clean JSON */
export function serializeSceneParamsJson(desc: BlenderSceneDescriptor): string {
  return JSON.stringify(
    {
      schema: 'openmockup/v2-scene',
      exportedAt: new Date().toISOString(),
      modelId: desc.modelId,
      modelName: desc.modelName,
      params: desc.modelParams,
      sceneItems: desc.sceneItems ?? [],
      camera: {
        positionThreeYUp: desc.cameraPos,
        targetThreeYUp: desc.cameraTarget,
        fovDeg: desc.cameraFovDeg,
      },
      lighting: {
        envPreset: desc.envPreset,
        envIntensity: desc.envIntensity,
        envRotationDeg: desc.envRotationDeg,
        sunEnabled: desc.sunEnabled,
        sunElevationDeg: desc.sunElevationDeg,
        sunAzimuthDeg: desc.sunAzimuthDeg,
        sunIntensity: desc.sunIntensity,
        sunColorTemp: desc.sunColorTemp,
        showFloor: desc.showFloor,
      },
      blender: desc.blender,
    },
    null,
    2,
  );
}

/** Build native Cycles Procedural PBR Tabletop Shader Python snippet matching our 5 Real-Scene presets */
function buildCyclesRealTabletopSnippet(preset: EnvPresetId): string {
  if (preset === 'daylight-loft') {
    return `
        # Warm Sunlit European Oak Hardwood Planks (staggered Brick planks + stretched fine wood grain + bump)
        t_tc = nodes.new("ShaderNodeTexCoord")
        t_brick = nodes.new("ShaderNodeTexBrick")
        t_brick.offset = 0.42
        t_brick.offset_frequency = 2
        t_brick.inputs["Scale"].default_value = 0.085
        t_brick.inputs["Mortar Size"].default_value = 0.008
        t_brick.inputs["Mortar Smooth"].default_value = 0.25
        t_brick.inputs["Bias"].default_value = 0.0
        t_brick.inputs["Brick Width"].default_value = 2.6
        t_brick.inputs["Row Height"].default_value = 0.26
        t_brick.inputs["Color1"].default_value = (0.145, 0.082, 0.040, 1.0)
        t_brick.inputs["Color2"].default_value = (0.215, 0.128, 0.064, 1.0)
        t_brick.inputs["Mortar"].default_value = (0.045, 0.025, 0.012, 1.0)
        # Fine organic wood grain stretched along plank axis (X)
        t_gmap = nodes.new("ShaderNodeMapping")
        t_gmap.inputs["Scale"].default_value = (0.08, 1.45, 0.2)
        t_noise = nodes.new("ShaderNodeTexNoise")
        t_noise.inputs["Scale"].default_value = 4.2
        t_noise.inputs["Detail"].default_value = 8.0
        t_noise.inputs["Roughness"].default_value = 0.62
        t_noise.inputs["Distortion"].default_value = 1.15
        t_mix = nodes.new("ShaderNodeMix")
        t_mix.data_type = 'RGBA'
        t_mix.blend_type = 'MULTIPLY'
        t_mix.inputs["Factor"].default_value = 0.36
        t_gramp = nodes.new("ShaderNodeValToRGB")
        t_gramp.color_ramp.elements[0].position = 0.22
        t_gramp.color_ramp.elements[0].color = (0.58, 0.52, 0.46, 1.0)
        t_gramp.color_ramp.elements[1].position = 0.82
        t_gramp.color_ramp.elements[1].color = (1.0, 0.97, 0.92, 1.0)
        t_bump = nodes.new("ShaderNodeBump")
        t_bump.inputs["Strength"].default_value = 0.10
        t_bump.inputs["Distance"].default_value = 0.015
        links.new(t_tc.outputs["Object"], t_brick.inputs["Vector"])
        links.new(t_tc.outputs["Object"], t_gmap.inputs["Vector"])
        links.new(t_gmap.outputs["Vector"], t_noise.inputs["Vector"])
        links.new(t_noise.outputs["Fac"], t_gramp.inputs["Fac"])
        links.new(t_brick.outputs["Color"], t_mix.inputs[6])
        links.new(t_gramp.outputs["Color"], t_mix.inputs[7])
        links.new(t_mix.outputs[2], bsdf.inputs["Base Color"])
        links.new(t_brick.outputs["Fac"], t_bump.inputs["Height"])
        links.new(t_bump.outputs["Normal"], bsdf.inputs["Normal"])
        bsdf.inputs["Roughness"].default_value = 0.42
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.18
            bsdf.inputs["Coat Roughness"].default_value = 0.22`;
  }
  if (preset === 'sunset-terrace') {
    return `
        # Warm Mediterranean Travertine Limestone Terrace (procedural Cycles stone + bump)
        t_tc = nodes.new("ShaderNodeTexCoord")
        t_noise = nodes.new("ShaderNodeTexNoise")
        t_noise.inputs["Scale"].default_value = 0.22
        t_noise.inputs["Detail"].default_value = 8.0
        t_noise.inputs["Roughness"].default_value = 0.65
        t_ramp = nodes.new("ShaderNodeValToRGB")
        t_ramp.color_ramp.elements[0].position = 0.25
        t_ramp.color_ramp.elements[0].color = (0.34, 0.25, 0.18, 1.0)
        t_ramp.color_ramp.elements[1].position = 0.78
        t_ramp.color_ramp.elements[1].color = (0.58, 0.46, 0.35, 1.0)
        t_bump = nodes.new("ShaderNodeBump")
        t_bump.inputs["Strength"].default_value = 0.14
        t_bump.inputs["Distance"].default_value = 0.02
        links.new(t_tc.outputs["Object"], t_noise.inputs["Vector"])
        links.new(t_noise.outputs["Fac"], t_ramp.inputs["Fac"])
        links.new(t_ramp.outputs["Color"], bsdf.inputs["Base Color"])
        links.new(t_noise.outputs["Fac"], t_bump.inputs["Height"])
        links.new(t_bump.outputs["Normal"], bsdf.inputs["Normal"])
        bsdf.inputs["Roughness"].default_value = 0.64`;
  }
  if (preset === 'gallery-white') {
    return `
        # Minimalist Architectural Micro-Cement Terrazzo Plinth
        t_tc = nodes.new("ShaderNodeTexCoord")
        t_noise = nodes.new("ShaderNodeTexNoise")
        t_noise.inputs["Scale"].default_value = 0.35
        t_noise.inputs["Detail"].default_value = 6.0
        t_ramp = nodes.new("ShaderNodeValToRGB")
        t_ramp.color_ramp.elements[0].position = 0.2
        t_ramp.color_ramp.elements[0].color = (0.58, 0.60, 0.63, 1.0)
        t_ramp.color_ramp.elements[1].position = 0.85
        t_ramp.color_ramp.elements[1].color = (0.76, 0.78, 0.81, 1.0)
        links.new(t_tc.outputs["Object"], t_noise.inputs["Vector"])
        links.new(t_noise.outputs["Fac"], t_ramp.inputs["Fac"])
        links.new(t_ramp.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.44
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.14`;
  }
  if (preset === 'neon-cyber') {
    return `
        # Wet Dark Basalt / Brushed Obsidian Tabletop (catches crisp neon reflections)
        t_tc = nodes.new("ShaderNodeTexCoord")
        t_noise = nodes.new("ShaderNodeTexNoise")
        t_noise.inputs["Scale"].default_value = 0.4
        t_noise.inputs["Detail"].default_value = 7.0
        t_ramp = nodes.new("ShaderNodeValToRGB")
        t_ramp.color_ramp.elements[0].position = 0.2
        t_ramp.color_ramp.elements[0].color = (0.015, 0.02, 0.032, 1.0)
        t_ramp.color_ramp.elements[1].position = 0.8
        t_ramp.color_ramp.elements[1].color = (0.045, 0.055, 0.085, 1.0)
        links.new(t_tc.outputs["Object"], t_noise.inputs["Vector"])
        links.new(t_noise.outputs["Fac"], t_ramp.inputs["Fac"])
        links.new(t_ramp.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.16
        bsdf.inputs["Metallic"].default_value = 0.18
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.45
            bsdf.inputs["Coat Roughness"].default_value = 0.08`;
  }
  return `
        # Matte Charcoal Commercial Studio Tabletop
        bsdf.inputs["Base Color"].default_value = (0.045, 0.055, 0.075, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.42
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.18`;
}

/** Generate a rock-solid Blender 3.6 / 4.x / 5.3.1+ Cycles & EEVEE studio rendering & GUI setup Python script */
export function generateBlenderPythonScript(desc: BlenderSceneDescriptor): string {
  const b = desc.blender;
  const isCycles = b.engine === 'CYCLES';
  const isTransparent = b.backdrop === 'transparent';
  const isRealScene = b.backdrop === 'real-scene';

  // Three.js Y-up (x, y, z) -> Blender glTF-imported Z-up (x, -z, y)
  const toBl = (v: [number, number, number]): [number, number, number] => [v[0], -v[2], v[1]];
  const camBl = toBl(desc.cameraPos);
  const tgtBl = toBl(desc.cameraTarget);
  const ctrBl = toBl(desc.boundCenter);

  const elevRad = (desc.sunElevationDeg * Math.PI) / 180;
  const azimRad = (desc.sunAzimuthDeg * Math.PI) / 180;
  const sunDirThree: [number, number, number] = [
    Math.cos(elevRad) * Math.sin(azimRad),
    Math.sin(elevRad),
    Math.cos(elevRad) * Math.cos(azimRad),
  ];
  const sunDirBl = toBl(sunDirThree);
  const sunRgb = kelvinToRgb01(desc.sunColorTemp);

  const bgRgb: Record<StudioBackdropId, [number, number, number]> = {
    obsidian: [0.018, 0.023, 0.036],
    white: [0.9, 0.92, 0.95],
    cream: [0.76, 0.69, 0.58],
    'real-scene': [0.22, 0.24, 0.28],
    transparent: [0.05, 0.06, 0.08],
  };
  const cycCol = bgRgb[b.backdrop];
  const paramsJsonEscaped = JSON.stringify(serializeSceneParamsJson(desc));

  // Blender 3.6 / 4.x / 5.3.1+ compatible World Shader block (handles MULTIPLE_SCATTERING vs NISHITA dynamically!)
  const worldBlock = isRealScene
    ? desc.envPreset === 'sunset-terrace' || desc.envPreset === 'daylight-loft'
      ? `w_sky = wnodes.new("ShaderNodeTexSky")
sky_enums = {e.identifier for e in w_sky.bl_rna.properties["sky_type"].enum_items}
for cand_sky in ("MULTIPLE_SCATTERING", "NISHITA", "SINGLE_SCATTERING", "HOSEK_WILKIE"):
    if cand_sky in sky_enums:
        w_sky.sky_type = cand_sky
        break
if hasattr(w_sky, "sun_disc"):
    w_sky.sun_disc = True
if hasattr(w_sky, "sun_elevation"):
    w_sky.sun_elevation = math.radians(${desc.envPreset === 'sunset-terrace' ? '11.5' : '38.0'})
if hasattr(w_sky, "sun_rotation"):
    w_sky.sun_rotation = math.radians(${(desc.envRotationDeg + 35).toFixed(1)})
if hasattr(w_sky, "air_density"):
    w_sky.air_density = ${desc.envPreset === 'sunset-terrace' ? '1.8' : '1.0'}
if hasattr(w_sky, "dust_density"):
    w_sky.dust_density = ${desc.envPreset === 'sunset-terrace' ? '2.2' : '1.1'}
if hasattr(w_sky, "ozone_density"):
    w_sky.ozone_density = ${desc.envPreset === 'sunset-terrace' ? '1.6' : '1.0'}
w_bg.inputs["Strength"].default_value = ${(desc.envIntensity * (desc.envPreset === 'sunset-terrace' ? 0.11 : 0.055)).toFixed(4)}
wlinks.new(w_sky.outputs["Color"], w_bg.inputs["Color"])`
      : `w_tc = wnodes.new("ShaderNodeTexCoord")
w_map = wnodes.new("ShaderNodeMapping")
w_map.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(${desc.envRotationDeg.toFixed(1)}))
w_sep = wnodes.new("ShaderNodeSeparateXYZ")
w_ramp = wnodes.new("ShaderNodeValToRGB")
${
  desc.envPreset === 'gallery-white'
    ? `w_ramp.color_ramp.elements[0].position = 0.0
w_ramp.color_ramp.elements[0].color = (0.58, 0.60, 0.64, 1.0)
w_ramp.color_ramp.elements[1].position = 0.85
w_ramp.color_ramp.elements[1].color = (0.94, 0.96, 1.0, 1.0)`
    : desc.envPreset === 'neon-cyber'
      ? `w_ramp.color_ramp.elements[0].position = 0.0
w_ramp.color_ramp.elements[0].color = (0.03, 0.14, 0.24, 1.0)
w_ramp.color_ramp.elements[1].position = 0.65
w_ramp.color_ramp.elements[1].color = (0.28, 0.03, 0.22, 1.0)`
      : `w_ramp.color_ramp.elements[0].position = 0.0
w_ramp.color_ramp.elements[0].color = (0.06, 0.08, 0.12, 1.0)
w_ramp.color_ramp.elements[1].position = 0.72
w_ramp.color_ramp.elements[1].color = (0.28, 0.34, 0.44, 1.0)`
}
w_bg.inputs["Strength"].default_value = ${(desc.envIntensity * 0.95).toFixed(3)}
wlinks.new(w_tc.outputs["Generated"], w_map.inputs["Vector"])
wlinks.new(w_map.outputs["Vector"], w_sep.inputs["Vector"])
wlinks.new(w_sep.outputs["Z"], w_ramp.inputs["Fac"])
wlinks.new(w_ramp.outputs["Color"], w_bg.inputs["Color"])`
    : `w_bg.inputs["Color"].default_value = (${b.backdrop === 'white' ? '0.88, 0.90, 0.94' : b.backdrop === 'cream' ? '0.52, 0.46, 0.39' : '0.12, 0.15, 0.21'}, 1.0)
w_bg.inputs["Strength"].default_value = ${(desc.envIntensity * 0.65).toFixed(3)}`;

  const tabletopSnippet = buildCyclesRealTabletopSnippet(desc.envPreset);

  return `#!/usr/bin/env python3
"""
Auto-generated Blender 3.6 / 4.x / 5.x Commercial Studio Render & Scene Builder Script
Exported from openMockup — Parametric 3D Mockup Studio
Model: ${desc.modelName} (${desc.modelId})

Usage:
  blender -b -P render_in_blender.py              # Build studio_scene.blend AND render render.png
  blender -b -P render_in_blender.py -- --no-render  # Build studio_scene.blend ONLY (for opening in Blender GUI)
"""
import json
import math
import os
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
GLB_PATH = os.path.join(SCRIPT_DIR, "model.glb")
BLEND_OUT = os.path.join(SCRIPT_DIR, "studio_scene.blend")
PNG_OUT = os.path.join(SCRIPT_DIR, "render.png")
NO_RENDER = "--no-render" in sys.argv
PARAMS_JSON = ${paramsJsonEscaped}

def ensure_node_tree(id_block):
    if getattr(id_block, "node_tree", None) is None and hasattr(id_block, "use_nodes"):
        id_block.use_nodes = True
    return id_block.node_tree

# 1. Start from standard factory UI (preserves Layout/Shading/Rendering workspaces when opened in Blender GUI!)
bpy.ops.wm.read_factory_settings(use_empty=False)
scene = bpy.context.scene
for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
for col_name in ("Mesh", "Light", "Camera"):
    pass

# Store full parametric recipe directly on the Blender Scene for complete reproducibility
scene["openmockup_model_id"] = ${JSON.stringify(desc.modelId)}
scene["openmockup_model_name"] = ${JSON.stringify(desc.modelName)}
scene["openmockup_params_json"] = PARAMS_JSON

# 2. Import exported GLB model (preserving crisp custom split normals & embedded procedural PBR textures!)
if not os.path.exists(GLB_PATH):
    raise FileNotFoundError(f"Missing GLB file: {GLB_PATH}")
bpy.ops.import_scene.gltf(filepath=GLB_PATH)

# Attach individual parametric Custom Properties to imported root(s) AND per-item multi-object nodes
try:
    parsed_meta = json.loads(PARAMS_JSON)
    param_dict = parsed_meta.get("params", {})
    scene_items_meta = {
        str(it.get("name", "")): it
        for it in (parsed_meta.get("sceneItems") or [])
        if isinstance(it, dict)
    }
    for obj in bpy.data.objects:
        if obj.parent is None:
            obj["openmockup_model_id"] = ${JSON.stringify(desc.modelId)}
            for k, v in param_dict.items():
                if isinstance(v, (int, float, bool, str)):
                    obj[f"param_{k}"] = v
        item_meta = scene_items_meta.get(obj.name)
        if item_meta is not None:
            obj["openmockup_model_id"] = str(item_meta.get("modelId", ""))
            obj["openmockup_transform_json"] = json.dumps(item_meta.get("transform", {}))
            for k, v in (item_meta.get("params") or {}).items():
                if isinstance(v, (int, float, bool, str)):
                    obj[f"param_{k}"] = v
except Exception as exc:
    print(f"[Studio] Custom property note: {exc}")

# 3. Configure Render Engine (Cycles RTX OptiX/CUDA/HIP/ONEAPI/Metal GPU-only auto-detect or EEVEE)
def configure_cycles_gpu():
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = ${Math.max(16, Math.round(b.samples))}
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = ${b.useDenoise ? 'True' : 'False'}
    scene.cycles.max_bounces = 10
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 8
    scene.cycles.transparent_max_bounces = 8
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for dev_type in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
            try:
                prefs.compute_device_type = dev_type
                prefs.get_devices()
                # Enable ONLY matching GPU backend devices (avoid CPU bottlenecking RTX OptiX!)
                gpu_devs = [d for d in prefs.devices if d.type == dev_type]
                if gpu_devs:
                    for d in prefs.devices:
                        d.use = (d.type == dev_type)
                    scene.cycles.device = 'GPU'
                    if ${b.useDenoise ? 'True' : 'False'}:
                        try:
                            scene.cycles.denoiser = 'OPTIX' if dev_type == 'OPTIX' else 'OPENIMAGEDENOISE'
                        except Exception:
                            pass
                    print(f"[Studio] Cycles GPU enabled via {dev_type}: {[d.name for d in gpu_devs]}")
                    return
            except Exception:
                continue
    except Exception:
        pass
    scene.cycles.device = 'CPU'
    print("[Studio] Cycles using CPU + OpenImageDenoise")

if ${isCycles ? 'True' : 'False'}:
    configure_cycles_gpu()
else:
    available = {e.identifier for e in scene.render.bl_rna.properties['engine'].enum_items}
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in available else 'BLENDER_EEVEE'
    if hasattr(scene.eevee, 'taa_render_samples'):
        scene.eevee.taa_render_samples = ${Math.max(16, Math.round(b.samples))}

# Output Resolution & AgX / Filmic Color Management
scene.render.resolution_x = ${Math.round(b.width)}
scene.render.resolution_y = ${Math.round(b.height)}
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA' if ${isTransparent ? 'True' : 'False'} else 'RGB'
scene.render.image_settings.color_depth = '8'
scene.render.film_transparent = ${isTransparent ? 'True' : 'False'}

try:
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        scene.view_settings.look = 'None'
except Exception:
    scene.view_settings.view_transform = 'Filmic'
scene.view_settings.exposure = ${b.exposure.toFixed(3)}

# 4. Exact Camera Matching Three.js Viewport
cam_pos = Vector((${camBl[0].toFixed(4)}, ${camBl[1].toFixed(4)}, ${camBl[2].toFixed(4)}))
cam_tgt = Vector((${tgtBl[0].toFixed(4)}, ${tgtBl[1].toFixed(4)}, ${tgtBl[2].toFixed(4)}))
ctr = Vector((${ctrBl[0].toFixed(4)}, ${ctrBl[1].toFixed(4)}, ${ctrBl[2].toFixed(4)}))
bound_r = max(5.0, ${desc.boundRadius.toFixed(4)})

cam_data = bpy.data.cameras.new("StudioCamera")
cam_data.sensor_fit = 'VERTICAL'
cam_data.angle_y = math.radians(${desc.cameraFovDeg.toFixed(3)})
cam_data.clip_start = 0.2
cam_data.clip_end = 1000.0
if ${b.dofEnabled ? 'True' : 'False'}:
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = max(1.0, (ctr - cam_pos).length)
    cam_data.dof.aperture_fstop = ${b.fStop.toFixed(2)}

cam_obj = bpy.data.objects.new("StudioCamera", cam_data)
scene.collection.objects.link(cam_obj)
cam_obj.location = cam_pos
cam_obj.rotation_euler = (cam_tgt - cam_pos).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam_obj

# 5. Studio Backdrop: Transparent Alpha Shadow Catcher / Real-Scene Procedural Tabletop / Studio Cyclorama
if ${desc.showFloor ? 'True' : 'False'}:
    if ${isTransparent ? 'True' : 'False'}:
        bpy.ops.mesh.primitive_plane_add(size=bound_r * 16.0, location=(ctr.x, ctr.y, -0.015))
        catcher = bpy.context.active_object
        catcher.name = "AlphaShadowCatcher"
        catcher.is_shadow_catcher = True
    elif ${isRealScene ? 'True' : 'False'}:
        # Infinite-resolution Cycles Procedural Real-Scene Tabletop smoothly feathered into 360° World Dome
        bpy.ops.mesh.primitive_plane_add(size=bound_r * 11.0, location=(ctr.x, ctr.y, -0.015))
        table_obj = bpy.context.active_object
        table_obj.name = "RealSceneTabletop"
        mat = bpy.data.materials.new("RealSceneTabletopMat")
        nt = ensure_node_tree(mat)
        nodes = nt.nodes
        links = nt.links
        nodes.clear()
        out_n = nodes.new("ShaderNodeOutputMaterial")
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        transp = nodes.new("ShaderNodeBsdfTransparent")
        mix_sh = nodes.new("ShaderNodeMixShader")
        # Smooth radial edge feather so tabletop dissolves seamlessly into 360° sky/room background
        f_tc = nodes.new("ShaderNodeTexCoord")
        f_map = nodes.new("ShaderNodeMapping")
        f_map.inputs["Location"].default_value = (-1.0, -1.0, 0.0)
        f_map.inputs["Scale"].default_value = (2.0, 2.0, 1.0)
        f_grad = nodes.new("ShaderNodeTexGradient")
        f_grad.gradient_type = 'QUADRATIC_SPHERE'
        f_ramp = nodes.new("ShaderNodeValToRGB")
        f_ramp.color_ramp.elements[0].position = 0.04
        f_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        f_ramp.color_ramp.elements[1].position = 0.55
        f_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        links.new(f_tc.outputs["UV"], f_map.inputs["Vector"])
        links.new(f_map.outputs["Vector"], f_grad.inputs["Vector"])
        links.new(f_grad.outputs["Fac"], f_ramp.inputs["Fac"])
        links.new(f_ramp.outputs["Color"], mix_sh.inputs["Fac"])
        links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
        links.new(bsdf.outputs["BSDF"], mix_sh.inputs[2])
        links.new(mix_sh.outputs["Shader"], out_n.inputs["Surface"])
${tabletopSnippet}
        table_obj.data.materials.append(mat)
    else:
        # Smooth L-curved studio infinity cyclorama aligned strictly behind the camera
        mesh = bpy.data.meshes.new("StudioCycloramaMesh")
        cyc_obj = bpy.data.objects.new("StudioCyclorama", mesh)
        scene.collection.objects.link(cyc_obj)
        W = bound_r * 18.0
        D = bound_r * 7.5
        R = bound_r * 2.8
        H = bound_r * 10.0
        profile = [(D, -0.015), (-D * 0.35, -0.015)]
        for i in range(1, 25):
            a = (i / 24.0) * (math.pi * 0.5)
            profile.append((-D * 0.35 - math.sin(a) * R, -0.015 + R - math.cos(a) * R))
        profile.append((-D * 0.35 - R, -0.015 + R + H))
        verts = []
        faces = []
        for idx, (y_loc, z_loc) in enumerate(profile):
            verts.append((-W * 0.5, y_loc, z_loc))
            verts.append((+W * 0.5, y_loc, z_loc))
            if idx > 0:
                p0 = (idx - 1) * 2
                faces.append((p0, p0 + 1, p0 + 3, p0 + 2))
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        for poly in mesh.polygons:
            poly.use_smooth = True
        cam_xy = Vector((cam_pos.x - ctr.x, cam_pos.y - ctr.y))
        cyc_yaw = math.atan2(cam_xy.y, cam_xy.x) - math.pi * 0.5
        cyc_obj.location = (ctr.x, ctr.y, 0.0)
        cyc_obj.rotation_euler = (0.0, 0.0, cyc_yaw)

        mat = bpy.data.materials.new("StudioBackdropMat")
        nt = ensure_node_tree(mat)
        bsdf = nt.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (${cycCol[0]}, ${cycCol[1]}, ${cycCol[2]}, 1.0)
        bsdf.inputs["Roughness"].default_value = ${b.backdrop === 'obsidian' ? '0.32' : '0.68'}
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = ${b.backdrop === 'obsidian' ? '0.28' : '0.06'}
        cyc_obj.data.materials.append(mat)

# 6. Commercial 3-Point Softbox Area Lighting + 360° World Dome (Preset: ${desc.envPreset} | Backdrop: ${b.backdrop})
world = bpy.data.worlds.new("StudioWorld")
scene.world = world
wnt = ensure_node_tree(world)
wnodes = wnt.nodes
wlinks = wnt.links
wnodes.clear()
w_out = wnodes.new("ShaderNodeOutputWorld")
w_bg = wnodes.new("ShaderNodeBackground")
${worldBlock}
wlinks.new(w_bg.outputs["Background"], w_out.inputs["Surface"])

def add_softbox(name, pos, look_at, energy, size_x, size_y, color):
    ldata = bpy.data.lights.new(name=name, type='AREA')
    ldata.shape = 'RECTANGLE'
    ldata.size = size_x
    ldata.size_y = size_y
    ldata.energy = energy
    ldata.color = color
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    scene.collection.objects.link(lobj)
    lobj.location = pos
    lobj.rotation_euler = (look_at - pos).to_track_quat('-Z', 'Y').to_euler()
    return lobj

dist = bound_r * 3.8
sun_dir = Vector((${sunDirBl[0].toFixed(4)}, ${sunDirBl[1].toFixed(4)}, ${sunDirBl[2].toFixed(4)})).normalized()
# Calibrated inverse-square studio energy so white paper typography stays crisp with zero blowout
watt_scale = (dist * dist) * ${isRealScene ? '0.32' : b.backdrop === 'white' ? '0.45' : '0.62'}

if ${desc.sunEnabled ? 'True' : 'False'}:
    add_softbox(
        "KeySoftbox",
        ctr + sun_dir * dist,
        ctr,
        energy=watt_scale * ${(desc.sunIntensity * 1.45).toFixed(3)},
        size_x=bound_r * 1.9,
        size_y=bound_r * 1.9,
        color=(${sunRgb[0].toFixed(3)}, ${sunRgb[1].toFixed(3)}, ${sunRgb[2].toFixed(3)}),
    )

fill_dir = Vector((-sun_dir.x * 0.85, -sun_dir.y * 0.45 + 0.5, max(0.55, sun_dir.z * 0.8))).normalized()
add_softbox(
    "FillStripbox",
    ctr + fill_dir * (dist * 1.1),
    ctr,
    energy=watt_scale * 0.95,
    size_x=bound_r * 2.6,
    size_y=bound_r * 1.6,
    color=(0.86, 0.93, 1.0),
)

add_softbox(
    "OverheadScrim",
    ctr + Vector((0.0, 0.0, dist * 1.15)),
    ctr,
    energy=watt_scale * 1.1,
    size_x=bound_r * 3.4,
    size_y=bound_r * 2.4,
    color=(1.0, 0.99, 0.97),
)

rim_dir = Vector((-sun_dir.x * 0.65, -sun_dir.y * 0.95, 0.48)).normalized()
add_softbox(
    "RimKicker",
    ctr + rim_dir * (dist * 1.05),
    ctr,
    energy=watt_scale * ${b.backdrop === 'obsidian' ? '1.35' : '0.65'},
    size_x=bound_r * 1.4,
    size_y=bound_r * 2.4,
    color=(1.0, 0.92, 0.82),
)

# 6b. Export all custom User Scene Light Nodes (Omni / Spot / Softbox Area) into native Cycles/EEVEE lights!
def hex_to_rgb01(h):
    h = str(h or "#ffffff").lstrip("#")
    if len(h) != 6:
        return (1.0, 1.0, 1.0)
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)

try:
    for item_meta in (json.loads(PARAMS_JSON).get("sceneItems") or []):
        mid = str(item_meta.get("modelId", ""))
        if not mid.startswith("light-") or not item_meta.get("visible", True):
            continue
        tr = item_meta.get("transform") or {}
        p = item_meta.get("params") or {}
        lx, ly, lz = float(tr.get("x", 0.0)), float(tr.get("y", 18.0)), float(tr.get("z", 0.0))
        bl_pos = Vector((lx, -lz, ly))
        col_rgb = hex_to_rgb01(p.get("color", "#fff4e0"))
        lname = str(item_meta.get("name", mid))
        if mid == "light-omni":
            ld = bpy.data.lights.new(name=lname, type='POINT')
            ld.energy = max(1.0, float(p.get("intensity", 340)) * 4.5)
            ld.shadow_soft_size = max(0.1, float(p.get("radius", 1.8)))
            ld.color = col_rgb
            lo = bpy.data.objects.new(name=lname, object_data=ld)
            scene.collection.objects.link(lo)
            lo.location = bl_pos
        elif mid == "light-spot":
            ld = bpy.data.lights.new(name=lname, type='SPOT')
            ld.energy = max(1.0, float(p.get("intensity", 720)) * 5.0)
            ld.spot_size = math.radians(min(170.0, float(p.get("angle", 34)) * 2.0))
            ld.spot_blend = max(0.0, min(1.0, float(p.get("penumbra", 0.45))))
            ld.shadow_soft_size = max(0.1, float(p.get("radius", 2.0)))
            ld.color = col_rgb
            lo = bpy.data.objects.new(name=lname, object_data=ld)
            scene.collection.objects.link(lo)
            lo.location = bl_pos
            lo.rotation_euler = (ctr - bl_pos).to_track_quat('-Z', 'Y').to_euler()
        elif mid == "light-area":
            ld = bpy.data.lights.new(name=lname, type='AREA')
            ld.shape = 'RECTANGLE'
            ld.size = max(1.0, float(p.get("width", 22)))
            ld.size_y = max(1.0, float(p.get("height", 14)))
            ld.energy = max(1.0, float(p.get("intensity", 6.5)) * ld.size * ld.size_y * 2.2)
            ld.color = col_rgb
            lo = bpy.data.objects.new(name=lname, object_data=ld)
            scene.collection.objects.link(lo)
            lo.location = bl_pos
            lo.rotation_euler = (ctr - bl_pos).to_track_quat('-Z', 'Y').to_euler()
except Exception as exc:
    print(f"[Studio] Custom scene light export note: {exc}")

# 7. Align default 3D Viewport to StudioCamera + Material Preview so opening studio_scene.blend looks instant!
try:
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                for space in area.spaces:
                    if space.type == 'VIEW_3D':
                        space.region_3d.view_perspective = 'CAMERA'
                        space.shading.type = 'MATERIAL'
                        space.clip_start = 0.2
                        space.clip_end = 1000.0
except Exception:
    pass

# 8. Save editable studio_scene.blend AND optionally render production PNG!
bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
print(f"[Studio] Saved editable Blender project: {BLEND_OUT}")

if not NO_RENDER:
    scene.render.filepath = PNG_OUT
    bpy.ops.render.render(write_still=True)
    print(f"[Studio] Render complete: {PNG_OUT}")
else:
    print("[Studio] --no-render active: ready to open in Blender GUI.")
`;
}

export function generateWindowsLauncherBat(): string {
  return `@echo off
setlocal
echo ====================================================================
echo  Parametric Studio - One-Click Blender Cycles Renderer
echo ====================================================================
set "BLENDER_EXE="
where blender >nul 2>nul && for /f "delims=" %%i in ('where blender') do set "BLENDER_EXE=%%i"
if not defined BLENDER_EXE (
  for /d %%d in ("C:\\Program Files\\Blender Foundation\\Blender*") do (
    if exist "%%d\\blender.exe" set "BLENDER_EXE=%%d\\blender.exe"
  )
)
if not defined BLENDER_EXE (
  echo [ERROR] Blender not found in PATH or C:\\Program Files\\Blender Foundation\\
  echo Install Blender: winget install BlenderFoundation.Blender
  pause
  exit /b 1
)
echo Using Blender: "%BLENDER_EXE%"
"%BLENDER_EXE%" -b -P "%~dp0render_in_blender.py"
if %ERRORLEVEL% EQU 0 (
  echo.
  echo [DONE] Rendered image: "%~dp0render.png"
  echo [DONE] Editable scene: "%~dp0studio_scene.blend"
  start "" "%~dp0render.png"
) else (
  echo [FAILED] Blender exited with code %ERRORLEVEL%
  pause
)
`;
}

export function generateOpenInBlenderBat(): string {
  return `@echo off
setlocal
set "BLENDER_EXE="
where blender >nul 2>nul && for /f "delims=" %%i in ('where blender') do set "BLENDER_EXE=%%i"
if not defined BLENDER_EXE (
  for /d %%d in ("C:\\Program Files\\Blender Foundation\\Blender*") do (
    if exist "%%d\\blender.exe" set "BLENDER_EXE=%%d\\blender.exe"
  )
)
if not defined BLENDER_EXE (
  echo [ERROR] Blender not found!
  pause
  exit /b 1
)
if not exist "%~dp0studio_scene.blend" (
  "%BLENDER_EXE%" -b -P "%~dp0render_in_blender.py" -- --no-render
)
start "" "%BLENDER_EXE%" "%~dp0studio_scene.blend"
`;
}

/** Tiny zero-dependency ZIP archive builder (Store method + exact IEEE CRC32) */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function createZipBlob(entries: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const crc = crc32(e.data);
    const size = e.data.length;

    const lh = new Uint8Array(30 + nameBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true);
    lhv.setUint16(4, 20, true);
    lhv.setUint16(6, 0x0800, true);
    lhv.setUint16(8, 0, true);
    lhv.setUint32(14, crc, true);
    lhv.setUint32(18, size, true);
    lhv.setUint32(22, size, true);
    lhv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    localChunks.push(lh, e.data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const chv = new DataView(ch.buffer);
    chv.setUint32(0, 0x02014b50, true);
    chv.setUint16(4, 20, true);
    chv.setUint16(6, 20, true);
    chv.setUint16(8, 0x0800, true);
    chv.setUint16(10, 0, true);
    chv.setUint32(16, crc, true);
    chv.setUint32(20, size, true);
    chv.setUint32(24, size, true);
    chv.setUint16(28, nameBytes.length, true);
    chv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralChunks.push(ch);

    offset += lh.length + size;
  }

  const centralSize = centralChunks.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localChunks, ...centralChunks, eocd] as BlobPart[], { type: 'application/zip' });
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

export function buildBlenderDescriptor(
  modelId: string,
  modelName: string,
  modelParams: ParamMap,
  modelGroup: THREE.Group,
  camera: THREE.PerspectiveCamera,
  target: THREE.Vector3,
  light: StudioLightParams,
  blender: BlenderRenderSettings,
  sceneItems?: SceneItemState[],
): BlenderSceneDescriptor {
  modelGroup.updateMatrixWorld(true);
  const box = new THREE.Box3();
  modelGroup.traverseVisible((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry && !obj.userData.isLightHelper && !obj.userData.isLightBulb) {
      obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) {
        box.union(obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld));
      }
    }
  });
  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 10, 10));
  }
  const center = new THREE.Vector3();
  const sphere = new THREE.Sphere();
  box.getCenter(center);
  box.getBoundingSphere(sphere);

  const sanitizedItems: BlenderSceneItemMeta[] | undefined = sceneItems
    ? sceneItems.map((it) => {
        const artMeta: Record<string, { filename: string; width: number; height: number }> = {};
        for (const [k, v] of Object.entries(it.artworks ?? {})) {
          artMeta[k] = { filename: v.filename, width: v.width, height: v.height };
        }
        const ovMeta: Record<string, SlotMaterialOverride> = {};
        for (const [k, v] of Object.entries(it.materialOverrides ?? {})) {
          const { bumpDataUrl: _omit, ...rest } = v;
          ovMeta[k] = rest;
        }
        return {
          uid: it.uid,
          name: it.name,
          modelId: it.modelId,
          visible: it.visible,
          transform: { ...it.transform },
          params: { ...it.params },
          ...(Object.keys(artMeta).length > 0 ? { artworks: artMeta } : {}),
          ...(Object.keys(ovMeta).length > 0 ? { materialOverrides: ovMeta } : {}),
        };
      })
    : undefined;

  return {
    modelId,
    modelName,
    modelParams: { ...modelParams },
    sceneItems: sanitizedItems,
    cameraPos: [camera.position.x, camera.position.y, camera.position.z],
    cameraTarget: [target.x, target.y, target.z],
    cameraFovDeg: camera.fov,
    boundCenter: [center.x, center.y, center.z],
    boundRadius: Math.max(5.0, sphere.radius),
    sunEnabled: light.sunEnabled,
    sunElevationDeg: light.sunHeight,
    sunAzimuthDeg: light.sunRotation,
    sunIntensity: light.sunIntensity,
    sunColorTemp: light.sunColorTemp,
    envPreset: light.envPreset,
    envIntensity: light.environmentIntensity,
    envRotationDeg: light.environmentOffsetH,
    showFloor: light.showFloor,
    blender,
  };
}

/** Package complete Blender studio project (.glb + scene_params.json + render_in_blender.py + BATs + README) */
export async function downloadBlenderProjectZip(
  modelGroup: THREE.Group,
  desc: BlenderSceneDescriptor,
): Promise<{ filename: string; glbBytes: number; zipBytes: number }> {
  const glbBuf = await exportModelToGlb(modelGroup);
  const paramsJson = serializeSceneParamsJson(desc);
  const pyScript = generateBlenderPythonScript(desc);
  const batScript = generateWindowsLauncherBat();
  const openBatScript = generateOpenInBlenderBat();
  const readme = [
    `Parametric Packaging & CAD Studio -> Blender Studio Package`,
    `Model: ${desc.modelName} (${desc.modelId})`,
    `Engine: ${desc.blender.engine} | Samples: ${desc.blender.samples} | Resolution: ${desc.blender.width}x${desc.blender.height}`,
    `Backdrop: ${desc.blender.backdrop} | HDRI Preset: ${desc.envPreset}`,
    ``,
    `Quick Start (Windows):`,
    `  1. Extract this ZIP into a folder.`,
    `  2. Double-click "run_blender_render.bat" to render render.png + studio_scene.blend (Cycles RTX OptiX/CUDA/CPU).`,
    `  3. Or double-click "open_in_blender.bat" to open studio_scene.blend directly in Blender GUI!`,
    `  4. All exact parametric model & lighting parameters are stored in "scene_params.json" AND Blender Custom Properties.`,
    ``,
    `Command Line (Windows / macOS / Linux):`,
    `  blender -b -P render_in_blender.py`,
  ].join('\r\n');

  const enc = new TextEncoder();
  const zipBlob = createZipBlob([
    { name: 'model.glb', data: new Uint8Array(glbBuf) },
    { name: 'scene_params.json', data: enc.encode(paramsJson) },
    { name: 'render_in_blender.py', data: enc.encode(pyScript) },
    { name: 'run_blender_render.bat', data: enc.encode(batScript) },
    { name: 'open_in_blender.bat', data: enc.encode(openBatScript) },
    { name: 'README_BLENDER.txt', data: enc.encode(readme) },
  ]);

  const safeId = desc.modelId.replace(/[^a-z0-9-_]/gi, '_');
  const filename = `blender-studio-${safeId}.zip`;
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { filename, glbBytes: glbBuf.byteLength, zipBytes: zipBlob.size };
}

/** Query local Vite middleware for installed Blender binary status */
export async function queryLocalBlenderStatus(customPath = ''): Promise<BlenderStatusResponse> {
  try {
    const q = customPath.trim() ? `?customPath=${encodeURIComponent(customPath.trim())}` : '';
    const res = await fetch(`/api/blender/status${q}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as BlenderStatusResponse;
  } catch {
    return { installed: false, executable: null, version: null, searched: ['Vite dev server API unavailable'] };
  }
}

/** Send active GLB + scene_params.json + Blender script to local Vite bridge ('render' | 'open-gui' | 'save-bundle') */
export async function invokeLocalBlenderBridge(
  modelGroup: THREE.Group,
  desc: BlenderSceneDescriptor,
  mode: BlenderBridgeMode,
): Promise<BlenderRenderResponse> {
  const glbBuf = await exportModelToGlb(modelGroup);
  const payload = {
    mode,
    modelId: desc.modelId,
    glbBase64: arrayBufferToBase64(glbBuf),
    paramsJson: serializeSceneParamsJson(desc),
    pythonScript: generateBlenderPythonScript(desc),
    batScript: generateWindowsLauncherBat(),
    openBatScript: generateOpenInBlenderBat(),
    customBlenderPath: desc.blender.customBlenderPath.trim(),
  };

  const res = await fetch('/api/blender/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as BlenderRenderResponse;
}

/** Convenience helper to sync Backdrop/Exposure/DoF from PhotoRenderSettings into Blender defaults */
export function syncBlenderFromPhoto(photo: PhotoRenderSettings, prev: BlenderRenderSettings): BlenderRenderSettings {
  let width = prev.width;
  let height = prev.height;
  if (photo.resolution === '1920x1080') {
    width = 1920;
    height = 1080;
  } else if (photo.resolution === '2560x1440') {
    width = 2560;
    height = 1440;
  } else if (photo.resolution === '3840x2160') {
    width = 3840;
    height = 2160;
  }
  return {
    ...prev,
    backdrop: photo.backdrop,
    dofEnabled: photo.dofEnabled,
    exposure: Math.round(Math.log2(Math.max(0.25, photo.exposure)) * 20) / 20,
    width,
    height,
  };
}
