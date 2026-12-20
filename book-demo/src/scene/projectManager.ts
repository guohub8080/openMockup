/**
 * Studio Undo / Redo History Stack (with continuous-drag coalescing)
 * and Self-Contained `.openmockup.json` Project Save / Open Serializer.
 *
 * Preserves every scene item (modelId, name, visible, NodeTransform, full parametric recipe,
 * uploaded local artwork dataUrls, per-slot PBR overrides, 2D ManualBookGraph curves),
 * plus studio lighting/HDRI settings and camera pose!
 */
import { DEFAULT_LIGHT_PARAMS, StudioLightParams } from '../book/types';
import { getModelById } from '../models/registry';
import {
  CameraState,
  EmbeddedModelPayload,
  ItemArtworkEntry,
  NodeTransform,
  SceneItemState,
  SceneSnapshotCard,
  SlotMaterialOverride,
  SurfaceDecalSpec,
  createDefaultTransform,
} from './sceneTypes';

export interface StudioSnapshot {
  sceneItems: SceneItemState[];
  selectedUid: string | null;
  light: StudioLightParams;
}

export interface OpenMockupProjectFile {
  schema: 'openmockup/project-v1';
  savedAt: string;
  sceneItems: SceneItemState[];
  selectedUid: string | null;
  light: StudioLightParams;
  camera?: Partial<CameraState> & {
    position: [number, number, number];
    target: [number, number, number];
  };
  snapshots?: SceneSnapshotCard[];
}

export function cloneSceneItem(item: SceneItemState): SceneItemState {
  const artworks: Record<string, ItemArtworkEntry> = {};
  for (const [k, v] of Object.entries(item.artworks ?? {})) {
    artworks[k] = { ...v };
  }
  const materialOverrides: Record<string, SlotMaterialOverride> = {};
  for (const [k, v] of Object.entries(item.materialOverrides ?? {})) {
    materialOverrides[k] = { ...v };
  }
  const decals: SurfaceDecalSpec[] = (item.decals ?? []).map((d) => ({
    ...d,
    position: [...d.position] as [number, number, number],
    rotation: [...d.rotation] as [number, number, number],
  }));
  const embeddedModel: EmbeddedModelPayload | undefined = item.embeddedModel
    ? {
        ...item.embeddedModel,
        animations: [...item.embeddedModel.animations],
        materialNames: [...item.embeddedModel.materialNames],
      }
    : undefined;
  return {
    uid: item.uid,
    name: item.name,
    modelId: item.modelId,
    visible: item.visible,
    castFloorShadow: item.castFloorShadow !== false,
    transform: { ...item.transform },
    params: { ...item.params },
    artworks,
    materialOverrides,
    ...(embeddedModel ? { embeddedModel } : {}),
    decals,
  };
}

export function cloneSnapshot(snap: StudioSnapshot): StudioSnapshot {
  return {
    sceneItems: snap.sceneItems.map(cloneSceneItem),
    selectedUid: snap.selectedUid,
    light: { ...snap.light },
  };
}

export class StudioHistory {
  private stack: StudioSnapshot[] = [];
  private cursor = -1;
  private lastCoalesceKey = '';
  private lastPushTime = 0;

  constructor(private readonly maxDepth = 50) {}

  reset(initial: StudioSnapshot): void {
    this.stack = [cloneSnapshot(initial)];
    this.cursor = 0;
    this.lastCoalesceKey = '';
    this.lastPushTime = 0;
  }

  /**
   * Push a new studio state onto the history stack.
   * Passing a `coalesceKey` (e.g. `param:item-1:width`, `tr:item-1`, `light`) collapses rapid
   * continuous slider/gizmo drags within 450ms into a single crisp undo step!
   */
  push(snap: StudioSnapshot, coalesceKey?: string): void {
    const now = Date.now();
    if (
      coalesceKey &&
      coalesceKey === this.lastCoalesceKey &&
      now - this.lastPushTime < 450 &&
      this.cursor >= 0 &&
      this.cursor === this.stack.length - 1
    ) {
      this.stack[this.cursor] = cloneSnapshot(snap);
      this.lastPushTime = now;
      return;
    }

    if (this.cursor < this.stack.length - 1) {
      this.stack.length = this.cursor + 1;
    }
    this.stack.push(cloneSnapshot(snap));
    if (this.stack.length > this.maxDepth) {
      this.stack.shift();
    }
    this.cursor = this.stack.length - 1;
    this.lastCoalesceKey = coalesceKey ?? '';
    this.lastPushTime = now;
  }

  canUndo(): boolean {
    return this.cursor > 0;
  }

  canRedo(): boolean {
    return this.cursor >= 0 && this.cursor < this.stack.length - 1;
  }

  undo(): StudioSnapshot | null {
    if (!this.canUndo()) return null;
    this.cursor -= 1;
    this.lastCoalesceKey = '';
    this.lastPushTime = 0;
    return cloneSnapshot(this.stack[this.cursor]);
  }

  redo(): StudioSnapshot | null {
    if (!this.canRedo()) return null;
    this.cursor += 1;
    this.lastCoalesceKey = '';
    this.lastPushTime = 0;
    return cloneSnapshot(this.stack[this.cursor]);
  }

  getDepthInfo(): { undoSteps: number; redoSteps: number } {
    return {
      undoSteps: Math.max(0, this.cursor),
      redoSteps: Math.max(0, this.stack.length - 1 - this.cursor),
    };
  }
}

export function buildProjectFile(
  sceneItems: SceneItemState[],
  selectedUid: string | null,
  light: StudioLightParams,
  cameraPos: [number, number, number],
  cameraTarget: [number, number, number],
  cameraExtra?: Partial<CameraState>,
  snapshots?: SceneSnapshotCard[],
): OpenMockupProjectFile {
  return {
    schema: 'openmockup/project-v1',
    savedAt: new Date().toISOString(),
    sceneItems: sceneItems.map(cloneSceneItem),
    selectedUid,
    light: { ...light },
    camera: {
      ...(cameraExtra ?? {}),
      position: [...cameraPos],
      target: [...cameraTarget],
    },
    ...(snapshots && snapshots.length > 0 ? { snapshots } : {}),
  };
}

export function downloadProjectFile(project: OpenMockupProjectFile, filename?: string): string {
  const safeName =
    filename ||
    `openmockup-scene-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.openmockup.json`;
  const json = JSON.stringify(project, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return safeName;
}

function isVec3Tuple(v: unknown): v is [number, number, number] {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

function sanitizeTransform(raw: unknown): NodeTransform {
  const def = createDefaultTransform();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  const num = (k: keyof NodeTransform, fallback: number): number => {
    const val = r[k];
    return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  };
  return {
    x: num('x', def.x),
    y: num('y', def.y),
    z: num('z', def.z),
    rx: num('rx', def.rx),
    ry: num('ry', def.ry),
    rz: num('rz', def.rz),
    sx: Math.max(0.05, num('sx', def.sx)),
    sy: Math.max(0.05, num('sy', def.sy)),
    sz: Math.max(0.05, num('sz', def.sz)),
    uniformScale: typeof r.uniformScale === 'boolean' ? r.uniformScale : def.uniformScale,
  };
}

export async function parseProjectFile(file: File): Promise<OpenMockupProjectFile> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Invalid JSON project file: ${file.name}`);
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Unrecognized project structure in ${file.name}`);
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.sceneItems)) {
    throw new Error(`Missing "sceneItems" array in ${file.name}`);
  }

  const sanitizedItems: SceneItemState[] = [];
  const usedUids = new Set<string>();
  let fallbackIdx = 1;

  for (const rawItem of obj.sceneItems) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const it = rawItem as Record<string, unknown>;
    const spec = getModelById(typeof it.modelId === 'string' ? it.modelId : 'book-hardcover');
    let uid = typeof it.uid === 'string' && it.uid.trim() ? it.uid.trim() : `item-${fallbackIdx++}`;
    while (usedUids.has(uid)) {
      uid = `item-${fallbackIdx++}`;
    }
    usedUids.add(uid);

    const name =
      typeof it.name === 'string' && it.name.trim()
        ? it.name.trim()
        : spec.name.replace(/\s*\([^)]*\)/g, '').trim();

    const mergedParams = {
      ...spec.defaultParams(),
      ...(it.params && typeof it.params === 'object' ? (it.params as Record<string, string | number | boolean>) : {}),
    };

    const artworks: Record<string, ItemArtworkEntry> = {};
    if (it.artworks && typeof it.artworks === 'object') {
      for (const [k, rawArt] of Object.entries(it.artworks as Record<string, unknown>)) {
        if (!rawArt || typeof rawArt !== 'object') continue;
        const a = rawArt as Record<string, unknown>;
        if (typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:image/')) {
          artworks[k] = {
            dataUrl: a.dataUrl,
            filename: typeof a.filename === 'string' ? a.filename : `${k}.png`,
            width: typeof a.width === 'number' && a.width > 0 ? a.width : 512,
            height: typeof a.height === 'number' && a.height > 0 ? a.height : 512,
          };
        }
      }
    }

    const materialOverrides: Record<string, SlotMaterialOverride> = {};
    if (it.materialOverrides && typeof it.materialOverrides === 'object') {
      for (const [k, rawOv] of Object.entries(it.materialOverrides as Record<string, unknown>)) {
        if (!rawOv || typeof rawOv !== 'object') continue;
        const o = rawOv as Record<string, unknown>;
        const cleanOv: SlotMaterialOverride = {};
        if (typeof o.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.color)) {
          cleanOv.color = o.color;
        }
        if (typeof o.roughness === 'number' && Number.isFinite(o.roughness)) {
          cleanOv.roughness = Math.max(0, Math.min(1, o.roughness));
        }
        if (typeof o.metalness === 'number' && Number.isFinite(o.metalness)) {
          cleanOv.metalness = Math.max(0, Math.min(1, o.metalness));
        }
        if (typeof o.transmission === 'number' && Number.isFinite(o.transmission)) {
          cleanOv.transmission = Math.max(0, Math.min(1, o.transmission));
        }
        if (typeof o.ior === 'number' && Number.isFinite(o.ior)) {
          cleanOv.ior = Math.max(1.0, Math.min(2.4, o.ior));
        }
        if (typeof o.opacity === 'number' && Number.isFinite(o.opacity)) {
          cleanOv.opacity = Math.max(0.05, Math.min(1, o.opacity));
        }
        if (typeof o.clearcoat === 'number' && Number.isFinite(o.clearcoat)) {
          cleanOv.clearcoat = Math.max(0, Math.min(1, o.clearcoat));
        }
        if (typeof o.bumpDataUrl === 'string' && o.bumpDataUrl.startsWith('data:image/')) {
          cleanOv.bumpDataUrl = o.bumpDataUrl;
          cleanOv.bumpFilename = typeof o.bumpFilename === 'string' ? o.bumpFilename : 'bump.png';
        }
        if (typeof o.bumpScale === 'number' && Number.isFinite(o.bumpScale)) {
          cleanOv.bumpScale = Math.max(0, Math.min(0.25, o.bumpScale));
        }
        if (typeof o.uvOffsetX === 'number' && Number.isFinite(o.uvOffsetX)) cleanOv.uvOffsetX = o.uvOffsetX;
        if (typeof o.uvOffsetY === 'number' && Number.isFinite(o.uvOffsetY)) cleanOv.uvOffsetY = o.uvOffsetY;
        if (typeof o.uvScaleX === 'number' && Number.isFinite(o.uvScaleX)) cleanOv.uvScaleX = o.uvScaleX;
        if (typeof o.uvScaleY === 'number' && Number.isFinite(o.uvScaleY)) cleanOv.uvScaleY = o.uvScaleY;
        if (typeof o.uvRotation === 'number' && Number.isFinite(o.uvRotation)) cleanOv.uvRotation = o.uvRotation;
        if (typeof o.uvRepeat === 'boolean') cleanOv.uvRepeat = o.uvRepeat;
        if (Object.keys(cleanOv).length > 0) {
          materialOverrides[k] = cleanOv;
        }
      }
    }

    let embeddedModel: EmbeddedModelPayload | undefined;
    if (it.embeddedModel && typeof it.embeddedModel === 'object') {
      const em = it.embeddedModel as Record<string, unknown>;
      if (typeof em.dataUrl === 'string' && typeof em.filename === 'string' && typeof em.format === 'string') {
        embeddedModel = {
          filename: em.filename,
          format: em.format as EmbeddedModelPayload['format'],
          dataUrl: em.dataUrl,
          animations: Array.isArray(em.animations) ? em.animations.map(String) : [],
          materialNames: Array.isArray(em.materialNames) ? em.materialNames.map(String) : [],
          vertexCount: typeof em.vertexCount === 'number' ? em.vertexCount : 0,
          triangleCount: typeof em.triangleCount === 'number' ? em.triangleCount : 0,
        };
      }
    }

    const decals: SurfaceDecalSpec[] = [];
    if (Array.isArray(it.decals)) {
      for (const rawD of it.decals) {
        if (!rawD || typeof rawD !== 'object') continue;
        const d = rawD as Record<string, unknown>;
        if (typeof d.dataUrl === 'string' && isVec3Tuple(d.position) && isVec3Tuple(d.rotation)) {
          decals.push({
            id: typeof d.id === 'string' ? d.id : `decal-${decals.length + 1}`,
            filename: typeof d.filename === 'string' ? d.filename : 'decal.png',
            dataUrl: d.dataUrl,
            position: d.position,
            rotation: d.rotation,
            width: typeof d.width === 'number' ? d.width : 4,
            height: typeof d.height === 'number' ? d.height : 4,
            depth: typeof d.depth === 'number' ? d.depth : 2,
            opacity: typeof d.opacity === 'number' ? d.opacity : 1,
            roughness: typeof d.roughness === 'number' ? d.roughness : 0.35,
            visible: typeof d.visible === 'boolean' ? d.visible : true,
          });
        }
      }
    }

    sanitizedItems.push({
      uid,
      name,
      modelId: spec.id,
      visible: typeof it.visible === 'boolean' ? it.visible : true,
      transform: sanitizeTransform(it.transform),
      params: mergedParams,
      artworks,
      materialOverrides,
      ...(embeddedModel ? { embeddedModel } : {}),
      decals,
    });
  }

  const light: StudioLightParams = {
    ...DEFAULT_LIGHT_PARAMS,
    ...(obj.light && typeof obj.light === 'object' ? (obj.light as Partial<StudioLightParams>) : {}),
  };

  let camera: OpenMockupProjectFile['camera'];
  if (obj.camera && typeof obj.camera === 'object') {
    const cam = obj.camera as Record<string, unknown>;
    if (isVec3Tuple(cam.position) && isVec3Tuple(cam.target)) {
      camera = {
        position: cam.position,
        target: cam.target,
        projection: cam.projection === 'orthographic' ? 'orthographic' : 'perspective',
        fov: typeof cam.fov === 'number' ? cam.fov : 34,
        dofEnabled: Boolean(cam.dofEnabled),
        focusDistance: typeof cam.focusDistance === 'number' ? cam.focusDistance : 35,
        fStop: typeof cam.fStop === 'number' ? cam.fStop : 4.0,
      };
    }
  }

  const snapshots: SceneSnapshotCard[] = Array.isArray(obj.snapshots)
    ? (obj.snapshots as SceneSnapshotCard[]).filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string')
    : [];

  const selectedUid =
    typeof obj.selectedUid === 'string' && sanitizedItems.some((i) => i.uid === obj.selectedUid)
      ? obj.selectedUid
      : sanitizedItems[0]?.uid ?? null;

  return {
    schema: 'openmockup/project-v1',
    savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
    sceneItems: sanitizedItems,
    selectedUid,
    light,
    camera,
    ...(snapshots.length > 0 ? { snapshots } : {}),
  };
}
