/**
 * External & Embedded 3D Model Manager.
 *
 * Supports importing real local 3D assets:
 *   .glb, .gltf, .obj, .stl, .fbx, .dae (Collada), .ply
 * - Embeds binary payloads cleanly into `.openmockup.json` via base64 dataUrl (offline reproducible!)
 * - Evaluates GLTF/FBX AnimationClips at arbitrary normalized progress (0..100%)
 * - Automatically discovers all named material slots inside the imported model so the user can swap
 *   local textures and full PBR material settings per sub-mesh in the Materials tab!
 * - Auto-normalizes scale (cm), centers XZ, and grounds Y = 0 on demand.
 */
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { ParamMap } from '../models/types';
import { applyMaterialOverrideToStandard } from './artworkManager';
import {
  EmbeddedModelPayload,
  ExternalModelFormat,
  ItemArtworkEntry,
  SlotMaterialOverride,
} from './sceneTypes';

export interface CachedEmbeddedModel {
  template: THREE.Group;
  clips: THREE.AnimationClip[];
  materialSlots: { key: string; label: string; defaultColor: string; roughness: number; metalness: number }[];
  vertexCount: number;
  triangleCount: number;
}

const modelCache = new Map<string, CachedEmbeddedModel>();

export function detectModelFormat(filename: string): ExternalModelFormat | null {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'glb' || ext === 'gltf' || ext === 'obj' || ext === 'stl' || ext === 'fbx' || ext === 'dae' || ext === 'ply') {
    return ext;
  }
  return null;
}

function arrayBufferToDataUrl(buf: ArrayBuffer, mime = 'application/octet-stream'): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return `data:${mime};base64,${btoa(parts.join(''))}`;
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

function normalizeLoadedGroup(
  rawGroup: THREE.Object3D,
): {
  template: THREE.Group;
  materialSlots: { key: string; label: string; defaultColor: string; roughness: number; metalness: number }[];
  vertexCount: number;
  triangleCount: number;
} {
  const template = new THREE.Group();
  template.name = 'EmbeddedModelRoot';
  template.add(rawGroup);

  const slotMap = new Map<
    string,
    { key: string; label: string; defaultColor: string; roughness: number; metalness: number }
  >();
  let slotSeq = 0;
  let vertexCount = 0;
  let triangleCount = 0;

  const registerMat = (mat: THREE.Material, fallbackLabel: string): THREE.MeshStandardMaterial => {
    let std: THREE.MeshStandardMaterial;
    if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
      std = mat;
    } else {
      const anyMat = mat as unknown as {
        color?: THREE.Color;
        map?: THREE.Texture | null;
        opacity?: number;
        transparent?: boolean;
        side?: THREE.Side;
      };
      std = new THREE.MeshStandardMaterial({
        color: anyMat.color ? anyMat.color.clone() : new THREE.Color(0xd8dde6),
        map: anyMat.map ?? null,
        roughness: 0.48,
        metalness: 0.08,
        opacity: anyMat.opacity ?? 1,
        transparent: Boolean(anyMat.transparent),
        side: anyMat.side ?? THREE.FrontSide,
      });
      std.name = mat.name || fallbackLabel;
    }

    const cleanName = (std.name || fallbackLabel || `Material_${slotSeq + 1}`)
      .replace(/[^\w\u4e00-\u9fa5 .-]/g, '_')
      .trim()
      .slice(0, 32);
    let slotKey = std.userData?.embeddedSlotKey as string | undefined;
    if (!slotKey) {
      // Deduplicate by exact material instance or label
      const existing = Array.from(slotMap.values()).find((s) => s.label === cleanName);
      if (existing) {
        slotKey = existing.key;
      } else {
        slotKey = `emb_${slotSeq++}`;
        slotMap.set(slotKey, {
          key: slotKey,
          label: cleanName || `Part ${slotSeq}`,
          defaultColor: `#${std.color.getHexString()}`,
          roughness: Number(std.roughness.toFixed(2)),
          metalness: Number(std.metalness.toFixed(2)),
        });
      }
      std.userData.embeddedSlotKey = slotKey;
    }
    return std;
  };

  template.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const geo = obj.geometry as THREE.BufferGeometry;
      if (geo) {
        if (!geo.getAttribute('normal')) {
          geo.computeVertexNormals();
        }
        const pos = geo.getAttribute('position');
        if (pos) vertexCount += pos.count;
        if (geo.index) triangleCount += geo.index.count / 3;
        else if (pos) triangleCount += pos.count / 3;
      }

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m, idx) => registerMat(m, `${obj.name || 'Mesh'}_${idx + 1}`));
      } else if (obj.material) {
        obj.material = registerMat(obj.material, obj.name || 'Surface');
      } else {
        const defMat = new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.45, metalness: 0.1 });
        defMat.name = obj.name || 'Surface';
        obj.material = registerMat(defMat, obj.name || 'Surface');
      }
    }
  });

  if (slotMap.size === 0) {
    slotMap.set('emb_0', {
      key: 'emb_0',
      label: 'Model Surface',
      defaultColor: '#d8dde6',
      roughness: 0.45,
      metalness: 0.1,
    });
  }

  return {
    template,
    materialSlots: Array.from(slotMap.values()),
    vertexCount,
    triangleCount: Math.round(triangleCount),
  };
}

async function parseBufferByFormat(
  buf: ArrayBuffer,
  format: ExternalModelFormat,
  filename: string,
): Promise<{ root: THREE.Object3D; clips: THREE.AnimationClip[] }> {
  if (format === 'glb' || format === 'gltf') {
    const loader = new GLTFLoader();
    return new Promise((resolve, reject) => {
      loader.parse(
        buf,
        '',
        (gltf) => resolve({ root: gltf.scene || new THREE.Group(), clips: gltf.animations ?? [] }),
        (err) => reject(err instanceof Error ? err : new Error(`Failed to parse ${filename}: ${String(err)}`)),
      );
    });
  }
  if (format === 'obj') {
    const text = new TextDecoder('utf-8').decode(buf);
    const loader = new OBJLoader();
    const grp = loader.parse(text);
    return { root: grp, clips: [] };
  }
  if (format === 'stl') {
    const loader = new STLLoader();
    const geo = loader.parse(buf);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xd9e0eb,
      roughness: 0.36,
      metalness: 0.12,
      name: 'STL_Solid',
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = filename.replace(/\.[^.]+$/, '');
    const grp = new THREE.Group();
    grp.add(mesh);
    return { root: grp, clips: [] };
  }
  if (format === 'fbx') {
    const loader = new FBXLoader();
    const grp = loader.parse(buf, '');
    return { root: grp, clips: grp.animations ?? [] };
  }
  if (format === 'dae') {
    const text = new TextDecoder('utf-8').decode(buf);
    const loader = new ColladaLoader();
    const collada = loader.parse(text, '');
    return { root: collada.scene, clips: (collada.scene as unknown as { animations?: THREE.AnimationClip[] }).animations ?? [] };
  }
  if (format === 'ply') {
    const loader = new PLYLoader();
    const geo = loader.parse(buf);
    geo.computeVertexNormals();
    const hasVertColors = Boolean(geo.getAttribute('color'));
    const mat = new THREE.MeshStandardMaterial({
      color: hasVertColors ? 0xffffff : 0xd9e0eb,
      vertexColors: hasVertColors,
      roughness: 0.42,
      metalness: 0.08,
      name: 'PLY_Mesh',
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = filename.replace(/\.[^.]+$/, '');
    const grp = new THREE.Group();
    grp.add(mesh);
    return { root: grp, clips: [] };
  }
  throw new Error(`Unsupported 3D model format: ${format}`);
}

function storeCache(key: string, entry: CachedEmbeddedModel): void {
  if (modelCache.size >= 16) {
    const oldest = modelCache.keys().next().value;
    if (oldest && oldest !== key) modelCache.delete(oldest);
  }
  modelCache.set(key, entry);
}

/** Load & parse a local 3D File (.glb/.gltf/.obj/.stl/.fbx/.dae/.ply) into an embeddable payload + GPU cache */
export async function loadExternal3DModelFile(file: File): Promise<EmbeddedModelPayload> {
  const format = detectModelFormat(file.name);
  if (!format) {
    throw new Error(`Unsupported 3D file "${file.name}". Supported: .glb, .gltf, .obj, .stl, .fbx, .dae, .ply`);
  }
  const buf = await file.arrayBuffer();
  const { root, clips } = await parseBufferByFormat(buf, format, file.name);
  const normalized = normalizeLoadedGroup(root);
  const dataUrl = arrayBufferToDataUrl(buf);

  storeCache(dataUrl, {
    template: normalized.template,
    clips,
    materialSlots: normalized.materialSlots,
    vertexCount: normalized.vertexCount,
    triangleCount: normalized.triangleCount,
  });

  return {
    filename: file.name,
    format,
    dataUrl,
    animations: clips.map((c, idx) => c.name || `Clip ${idx + 1}`),
    materialNames: normalized.materialSlots.map((s) => s.label),
    vertexCount: normalized.vertexCount,
    triangleCount: normalized.triangleCount,
  };
}

/** Pre-decode an embedded model payload from a saved `.openmockup.json` project before mounting the scene */
export async function preloadEmbeddedModel(payload: EmbeddedModelPayload): Promise<void> {
  if (!payload?.dataUrl || modelCache.has(payload.dataUrl)) return;
  const buf = dataUrlToArrayBuffer(payload.dataUrl);
  const { root, clips } = await parseBufferByFormat(buf, payload.format, payload.filename);
  const normalized = normalizeLoadedGroup(root);
  storeCache(payload.dataUrl, {
    template: normalized.template,
    clips,
    materialSlots: normalized.materialSlots,
    vertexCount: normalized.vertexCount,
    triangleCount: normalized.triangleCount,
  });
}

export function getCachedEmbeddedModel(dataUrl?: string): CachedEmbeddedModel | null {
  if (!dataUrl) return null;
  return modelCache.get(dataUrl) ?? null;
}

/**
 * Instantiate an isolated, animated, scaled, grounded clone of a cached external 3D model,
 * applying per-slot custom textures and full PBR material overrides without mutating the template!
 */
export function instantiateEmbeddedModel(
  payload: EmbeddedModelPayload,
  params: ParamMap,
  artworks: Record<string, ItemArtworkEntry>,
  materialOverrides: Record<string, SlotMaterialOverride>,
  onTextureReady?: () => void,
): {
  group: THREE.Group;
  disposables: THREE.Material[];
  vertices: number;
  triangles: number;
  dims: [number, number, number];
} | null {
  const cached = modelCache.get(payload.dataUrl);
  if (!cached) return null;

  const clone = cached.template.clone(true);
  const disposables: THREE.Material[] = [];

  // Clone every geometry & material cleanly so per-item editing and disposal never corrupt the cached template
  const clonedMatBySrc = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const getClonedMat = (src: THREE.Material): THREE.MeshStandardMaterial => {
    const existing = clonedMatBySrc.get(src);
    if (existing) return existing;

    const stdSrc =
      src instanceof THREE.MeshStandardMaterial
        ? src
        : new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.48, metalness: 0.08 });
    const slotKey = (stdSrc.userData?.embeddedSlotKey as string) || 'emb_0';
    const entry = artworks[slotKey];
    const ov = materialOverrides[slotKey];
    const matOut = applyMaterialOverrideToStandard(stdSrc, entry, ov, onTextureReady);
    matOut.userData.embeddedSlotKey = slotKey;
    clonedMatBySrc.set(src, matOut);
    disposables.push(matOut);
    return matOut;
  };

  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry = obj.geometry.clone();
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => getClonedMat(m));
      } else if (obj.material) {
        obj.material = getClonedMat(obj.material);
      }
    }
  });

  // Evaluate GLTF/FBX AnimationClip at exact normalized progress (0..100%)
  const animIdx = Math.floor(Number(params.animationIndex ?? 0));
  const animProgress = Math.max(0, Math.min(100, Number(params.animationProgress ?? 0)));
  if (cached.clips.length > 0 && animIdx >= 0 && animIdx < cached.clips.length) {
    const clip = cached.clips[animIdx];
    const mixer = new THREE.AnimationMixer(clone);
    const action = mixer.clipAction(clip);
    action.play();
    const targetSec = (animProgress / 100) * Math.max(1e-4, clip.duration);
    mixer.setTime(targetSec);
    clone.updateMatrixWorld(true);
    mixer.stopAllAction();
  }

  // Normalize scale to targetSize (cm) & center/ground cleanly onto Y = 0
  clone.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  rawBox.getSize(size);
  rawBox.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
  const autoNormalize = params.autoNormalize !== false;
  const targetSize = Math.max(1, Number(params.targetSize ?? 18));
  const scaleFactor = autoNormalize ? targetSize / maxDim : 1;

  const wrapper = new THREE.Group();
  wrapper.name = `Embedded_${payload.filename}`;
  clone.scale.multiplyScalar(scaleFactor);
  clone.position.set(
    -center.x * scaleFactor,
    params.autoGround !== false ? -rawBox.min.y * scaleFactor : -center.y * scaleFactor,
    -center.z * scaleFactor,
  );
  wrapper.add(clone);
  wrapper.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(wrapper);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);

  return {
    group: wrapper,
    disposables,
    vertices: cached.vertexCount,
    triangles: cached.triangleCount,
    dims: [finalSize.x, finalSize.y, finalSize.z],
  };
}

/**
 * Synthesize a real binary `.glb` sample asset (luxury multi-part glass perfume bottle + brass collar + cap)
 * in-memory via GLTFExporter and load it back through the exact GLTFLoader pipeline for 1-click testing!
 */
export async function createBuiltInSampleGlbPayload(): Promise<EmbeddedModelPayload> {
  const sample = new THREE.Group();
  sample.name = 'LuxuryFlaconSample';

  const bodyMat = new THREE.MeshStandardMaterial({
    name: 'CrystalBody',
    color: 0xdbeafe,
    roughness: 0.14,
    metalness: 0.08,
  });
  const labelMat = new THREE.MeshStandardMaterial({
    name: 'FrontPlaque',
    color: 0xfefce8,
    roughness: 0.42,
    metalness: 0.05,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    name: 'BrassCollarCap',
    color: 0xd4a853,
    roughness: 0.22,
    metalness: 0.92,
  });

  // Faceted octagonal glass bottle body
  const body = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 11.5, 8, 1), bodyMat);
  body.position.y = 5.75;
  body.name = 'CrystalBody';
  sample.add(body);

  // Recessed front label plaque
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(4.8, 6.2, 0.22), labelMat);
  plaque.position.set(0, 5.8, 4.28);
  plaque.name = 'FrontPlaque';
  sample.add(plaque);

  // Tapered shoulder + brass crimp collar + heavy cap
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 4.2, 2.0, 24), bodyMat);
  shoulder.position.y = 12.5;
  sample.add(shoulder);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 1.6, 28), goldMat);
  collar.position.y = 14.3;
  collar.name = 'BrassCollar';
  sample.add(collar);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.15, 3.6, 28), goldMat);
  cap.position.y = 16.9;
  cap.name = 'BrassCap';
  sample.add(cap);

  const exporter = new GLTFExporter();
  const glbBuf = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      sample,
      (res) => (res instanceof ArrayBuffer ? resolve(res) : reject(new Error('Expected GLB ArrayBuffer'))),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      { binary: true },
    );
  });

  const file = new File([glbBuf], 'luxury-flacon-sample.glb', { type: 'model/gltf-binary' });
  return loadExternal3DModelFile(file);
}

