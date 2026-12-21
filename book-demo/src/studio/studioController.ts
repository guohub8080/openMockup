/**
 * Imperative 3D Engine & Command Controller (`StudioController`).
 *
 * Keeps ALL Three.js WebGL objects (`BookStudio`, `StudioPhotoRenderer`, `BlueprintRenderer`),
 * Undo/Redo history, file I/O, ScriptRunner sandbox, and Blender Bridge builders cleanly
 * separated from React UI components while pushing reactive snapshots into `@tanstack/react-store`.
 */
import * as THREE from 'three';
import {
  adaptGraphToThickness,
  adaptGraphToWidth,
  parseManualBookGraph,
  stringifyManualBookGraph,
} from '../book/manualGraph';
import { DEFAULT_LIGHT_PARAMS, StudioBackdropId, StudioLightParams } from '../book/types';
import type { StudioMaterialLibrary } from '../models/materials';
import { ALL_MODELS, getModelById } from '../models/registry';
import { ModelBuildOutput, ParamMap } from '../models/types';
import {
  BlenderBridgeMode,
  BlenderRenderResponse,
  BlenderRenderSettings,
  buildBlenderDescriptor,
  createZipBlob,
  downloadBlenderProjectZip,
  downloadSceneAsObj,
  downloadSceneAsStl,
  exportModelToGlb,
  generateBlenderPythonScript,
  invokeLocalBlenderBridge,
  syncBlenderFromPhoto,
} from '../render/blenderBridge';
import { StudioGpuPathTracer } from '../render/gpuPathTracer';
import { PhotoRenderSettings, StudioPhotoRenderer } from '../render/photoRenderer';
import {
  buildItemMaterialOverlay,
  computeFitToImagesParams,
  getArtworkSlotsForModel,
  loadArtworkFile,
  preloadArtworkTexture,
} from '../scene/artworkManager';
import {
  buildDecalSpecFromLocalHit,
  buildDecalsOverlayGroup,
  buildDefaultFrontDecal,
  createBuiltInSampleDecal,
  loadDecalImageFile,
} from '../scene/decalManager';
import {
  createBuiltInSampleGlbPayload,
  instantiateEmbeddedModel,
  loadExternal3DModelFile,
  preloadEmbeddedModel,
} from '../scene/embeddedModelManager';
import { clearCustomEquirectEnvironment, loadCustomHdriFile } from '../scene/environments';
import {
  StudioHistory,
  StudioSnapshot,
  buildProjectFile,
  cloneSceneItem,
  downloadProjectFile,
  parseProjectFile,
} from '../scene/projectManager';
import {
  CameraState,
  EmbeddedModelPayload,
  GizmoMode,
  ItemArtworkEntry,
  NodeTransform,
  SceneItemState,
  SceneSnapshotCard,
  SlotMaterialOverride,
  SurfaceDecalSpec,
  applyNodeTransform,
  createDefaultTransform,
  isLightModelId,
  readNodeTransform,
} from '../scene/sceneTypes';
import { BookStudio, CameraAxisView } from '../scene/studio';
import { startRemoteControlBridge } from './remoteControlBridge';
import {
  AlignAxis,
  AlignMode,
  CircularRepeatOptions,
  ItemBoxInfo,
  LinearRepeatOptions,
  computeAlignedTransforms,
  computeCircularRepeatTransforms,
  computeDistributedTransforms,
  computeLinearRepeatTransforms,
  copyMaterialsBetweenItems,
} from '../scene/toolsEngine';
import { BlueprintRenderer } from '../ui/blueprint2d';
import {
  BottomShelfTab,
  LeftPanelTab,
  RenderQueueJob,
  RibbonTabId,
  RightPanelTab,
  StudioLang,
  StudioModalTab,
  StudioMode,
  TopRightPaneTab,
  liveCameraStore,
  liveTransformStore,
  studioStore,
} from './studioStore';

export interface ScriptPreset {
  name: string;
  description: string;
  code: string;
}

export const SCRIPT_PRESETS: ScriptPreset[] = [
  {
    name: 'Hero Book + 3-Point Lights',
    description: 'Manual 3-block open HardCover book with warm Omni + cool Softbox Area light',
    code: `// openMockup ScriptRunner: Build a hero Hardcover book with custom Omni & Softbox lights
studio.clear();
studio.add('book-hardcover', { preset: 'Manual', splitCount: 3, frontCoverAngle: 120, liftedPagesAngle: 104, floatingPageAngle: 52, wrappedArtwork: 1.0 }, { x: 0, y: 0, z: 0, ry: 12 });
studio.addLight('omni', { color: '#ffdfb0', intensity: 420, radius: 2.2 }, { x: 18, y: 20, z: 16 });
studio.addLight('area', { color: '#dceeff', intensity: 7.5, width: 24, height: 14 }, { x: -22, y: 22, z: 14, rx: -32, ry: -48 });
studio.frame();
studio.snapshot('Hero 3-Point View');
studio.log('Created hero book + 2 custom studio lights!');`,
  },
  {
    name: 'Circular 6-Can Retail Display',
    description: 'Circular Step & Repeat beverage cans topped with 3D extruded typography',
    code: `// openMockup ScriptRunner: Circular Step & Repeat retail carousel
studio.clear();
studio.add('food-beverage-can', { variant: 'standard-330' }, { x: 0, y: 0, z: 0 });
studio.circularRepeat(6, 11, true);
studio.add('cad-text3d', { text: 'FRESH', fontSize: 4.0, depth: 1.2 }, { x: 0, y: 12.6, z: 0 });
studio.frame();
studio.log('Generated 6-can circular retail display + 3D header!');`,
  },
  {
    name: '360° 8-Angle Batch Queue',
    description: 'Queues 8 evenly spaced turntable camera angles into Batch Render Queue',
    code: `// Queue 8 evenly spaced turntable camera angles into JobManager
const R = 42, H = 22;
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * Math.PI * 2;
  studio.setCamera([Math.sin(a) * R, H, Math.cos(a) * R], [0, 6, 0], 34);
  studio.queueRender(\`Turntable_\${String(i * 45).padStart(3, '0')}deg\`, { samples: 24 });
}
studio.log('Queued 8 turntable angles — switch to Render Queue tab and click Run Queue!');`,
  },
  {
    name: 'Pharma Packaging Suite',
    description: 'Coordinated dieline box, pharma bottle, dropper vial & injection vial lineup',
    code: `// Assemble a coordinated pharmaceutical packaging suite
studio.clear();
studio.add('dieline-box', {}, { x: -12, y: 0, z: -2, ry: 18 });
studio.add('pharma-bottle', {}, { x: 2, y: 0, z: 2, ry: -12 });
studio.add('pharma-vial', { itemMode: 'dropper-vial' }, { x: 11, y: 0, z: 4, ry: -24 });
studio.add('pharma-vial', { itemMode: 'injection-vial' }, { x: 16.5, y: 0, z: 5.5, ry: 10 });
studio.putAllOnFloor();
studio.frame();
studio.log('Pharma suite ready!');`,
  },
  {
    name: 'Merch + Badge + 3D Logo',
    description: 'Branding showcase combining canvas tote bag, metal pin badge & 3D header',
    code: `// Branding showcase combining Canvas Tote, Metal Pin Badge & 3D Typography
studio.clear();
studio.add('tote-bag', { fabricColor: 'natural' }, { x: -10, y: 0, z: -2, ry: 14 });
studio.add('pin-badge', { badgeStyle: 'hard-bezel' }, { x: 10, y: 0, z: 6, ry: -16 });
studio.add('cad-text3d', { text: 'BRAND', fontSize: 4.8, depth: 1.4 }, { x: 11, y: 0, z: -6, ry: -10 });
studio.frame();
studio.log('Branding showcase ready!');`,
  },
];

function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function shortModelLabel(modelId: string): string {
  const spec = getModelById(modelId);
  return spec.name.replace(/\s*\([^)]*\)/g, '').trim();
}

/** Default initial showcase transform for models whose pose lives cleanly on item.transform */
function defaultSpawnTransformForModel(modelId: string): Partial<NodeTransform> | null {
  if (modelId === 'device-phone') return { rx: 16, ry: 0, rz: 0 };
  if (modelId === 'device-tablet') return { rx: 18, ry: 0, rz: 0 };
  if (modelId === 'pin-badge') return { rx: 26, ry: 0, rz: 0 };
  return null;
}

export interface RouterHooks {
  getMode(): StudioMode;
  setMode(mode: StudioMode): void;
  setLeftTab(tab: LeftPanelTab): void;
  setRightTab(tab: RightPanelTab): void;
  openModal(tab: StudioModalTab | undefined): void;
}

class StudioControllerImpl {
  private studio: BookStudio | null = null;
  private photoRenderer: StudioPhotoRenderer | null = null;
  private gpuPathTracer: StudioGpuPathTracer | null = null;
  private blueprint: BlueprintRenderer | null = null;
  private photoFrameEl: HTMLElement | null = null;

  private readonly history = new StudioHistory(50);
  private readonly itemResults = new Map<string, ModelBuildOutput>();
  private sceneItems: SceneItemState[] = [];
  private selectedUid: string | null = null;
  private multiSelectedUids = new Set<string>();
  private snapshots: SceneSnapshotCard[] = [];
  private uidSeq = 1;
  private toastSeq = 1;
  private toastTimer = 0;

  private activeMode: StudioMode = 'preview';
  private pendingRaf = 0;
  private pendingReframe = false;
  private photoDebounce = 0;
  private pendingDecalEntry: ItemArtworkEntry | null = null;
  private initialized = false;
  private routerHooks: RouterHooks | null = null;

  setRouterHooks(hooks: RouterHooks): void {
    this.routerHooks = hooks;
  }

  getBaseMaterials(): StudioMaterialLibrary | null {
    return this.studio?.materials ?? null;
  }

  mountViewport(viewportEl: HTMLElement): void {
    if (this.studio) {
      this.studio.reattachContainer(viewportEl);
      return;
    }
    const studio = new BookStudio(viewportEl);
    this.studio = studio;

    studio.setSelectionCallbacks({
      onSelectUid: (uid) => {
        this.selectedUid = uid;
        this.multiSelectedUids.clear();
        if (uid) this.multiSelectedUids.add(uid);
        this.blueprint?.resetViewport();
        this.publishState();
      },
      onGizmoTransform: (uid, nextTr) => {
        const item = this.sceneItems.find((i) => i.uid === uid);
        if (!item) return;
        item.transform = nextTr;
        // 60fps fast path: ONLY update isolated liveTransformStore (ZERO full-tree React re-renders!)
        liveTransformStore.setState(() => ({ uid, transform: { ...nextTr } }));
      },
      onGizmoTransformCommit: (uid, finalTr) => {
        const item = this.sceneItems.find((i) => i.uid === uid);
        if (!item) return;
        item.transform = finalTr;
        liveTransformStore.setState(() => ({ uid, transform: { ...finalTr } }));
        this.publishState();
        this.commitHistory();
      },
      onDecalSurfacePick: (uid, localPoint, localNormal) => {
        const item = this.sceneItems.find((i) => i.uid === uid);
        if (!item || isLightModelId(item.modelId)) return;
        const entry = this.pendingDecalEntry ?? createBuiltInSampleDecal();
        const dec = buildDecalSpecFromLocalHit(localPoint, localNormal, entry, 4.4);
        item.decals = [...(item.decals ?? []), dec];
        studio.setDecalPickMode(false);
        studioStore.setState((s) => ({ ...s, decalPickActive: false }));
        this.buildSceneItem(item);
        this.publishState();
        this.commitHistory();
        this.toast(`Placed decal "${dec.filename}" onto ${item.name}`, 'ok');
      },
      onCameraChanged: (camState) => {
        liveCameraStore.setState(() => ({
          ...camState,
          position: [...camState.position],
          target: [...camState.target],
        }));
      },
    });

    if (!this.initialized) {
      this.initialized = true;
      studio.applyLighting(studioStore.state.light);
      // Default startup scene: crisp standing Paperback Book on studio floor
      const initItem = this.addModelItem(
        'book-paperback',
        { preset: 'Closed', width: 15.01, height: 20.98, thickness: 1.43, coverThickness: 0.02, complexLeaves: false },
        { ...createDefaultTransform(0, 0, 0, 0), rx: -90 },
        false,
        undefined,
        undefined,
        false,
      );
      this.putItemOnFloor(initItem.uid, false);
      // Subtle 3/4 studio camera framing (pull back proportionally on narrow portrait mobile screens so cover fits cleanly)
      const initAspect =
        viewportEl.clientWidth > 0 && viewportEl.clientHeight > 0
          ? viewportEl.clientWidth / viewportEl.clientHeight
          : 1.5;
      const portraitZoom = initAspect < 1 ? 1 / Math.max(0.56, initAspect) : 1;
      const tY = 10.5;
      this.updateCamera({
        position: [13.5 * portraitZoom, tY + (14.5 - tY) * portraitZoom, 42 * portraitZoom],
        target: [0, tY, 0],
        fov: 32,
      });
      this.setGizmoMode('off');
      this.history.reset(this.captureHistorySnapshot());
      this.syncHistoryMeta();
      this.installDebugHelpers();
      startRemoteControlBridge();
    }
  }

  mountPhotoCanvas(canvas: HTMLCanvasElement, frameEl: HTMLElement): void {
    this.photoFrameEl = frameEl;
    if (!this.gpuPathTracer) {
      this.gpuPathTracer = new StudioGpuPathTracer(canvas);
    } else {
      this.gpuPathTracer.setDisplayCanvas(canvas);
    }
    if (!this.studio) return;
    if (!this.photoRenderer) {
      this.photoRenderer = new StudioPhotoRenderer(this.studio.renderer, canvas);
    } else {
      this.photoRenderer.setDisplayCanvas(canvas);
    }
  }

  mountBlueprintDock(dockEl: HTMLElement, canvasEl: HTMLCanvasElement): void {
    if (this.blueprint) return;
    this.blueprint = new BlueprintRenderer(dockEl, canvasEl, {
      onGraphChange: (nextGraph) => {
        const sel = this.getSelectedItem();
        if (!sel) return;
        const wasManual = sel.params.preset === 'Manual';
        sel.params = {
          ...sel.params,
          preset: 'Manual',
          manualGraphJson: stringifyManualBookGraph(nextGraph),
        };
        this.scheduleSelectedRebuild(false);
        if (!wasManual) this.publishState();
        this.commitHistory(`curve:${sel.uid}`);
      },
      onGraphReset: () => {
        const sel = this.getSelectedItem();
        if (!sel) return;
        sel.params = { ...sel.params, manualGraphJson: '' };
        this.rebuildSelectedNow(false);
        this.publishState();
        this.commitHistory();
      },
      onRequestClose: () => this.setBottomDockOpen(false),
    });
    this.renderBlueprintIfOpen();
  }

  unmountBlueprintDock(): void {
    this.blueprint?.dispose();
    this.blueprint = null;
  }

  // ---------------------------------------------------------------------------
  // State Publication & History
  // ---------------------------------------------------------------------------
  toast(text: string, kind: 'info' | 'ok' | 'warn' = 'info'): void {
    const id = this.toastSeq++;
    clearTimeout(this.toastTimer);
    studioStore.setState((s) => ({ ...s, statusToast: { text, kind, id } }));
    this.toastTimer = window.setTimeout(() => {
      studioStore.setState((s) => (s.statusToast?.id === id ? { ...s, statusToast: null } : s));
    }, 3400);
  }

  private captureHistorySnapshot(): StudioSnapshot {
    return {
      sceneItems: this.sceneItems,
      selectedUid: this.selectedUid,
      light: studioStore.state.light,
    };
  }

  private syncHistoryMeta(): void {
    const { undoSteps, redoSteps } = this.history.getDepthInfo();
    studioStore.setState((s) => ({
      ...s,
      canUndo: undoSteps > 0,
      canRedo: redoSteps > 0,
      undoSteps,
      redoSteps,
    }));
  }

  private commitHistory(coalesceKey?: string): void {
    this.history.push(this.captureHistorySnapshot(), coalesceKey);
    this.syncHistoryMeta();
  }

  private syncUidSeqFromItems(): void {
    for (const it of this.sceneItems) {
      const m = /^item-(\d+)$/.exec(it.uid);
      if (m) this.uidSeq = Math.max(this.uidSeq, parseInt(m[1], 10) + 1);
    }
  }

  getSelectedItem(): SceneItemState | null {
    if (!this.selectedUid) return null;
    return this.sceneItems.find((i) => i.uid === this.selectedUid) ?? null;
  }

  getSelectedResult(): ModelBuildOutput | null {
    return this.selectedUid ? this.itemResults.get(this.selectedUid) ?? null : null;
  }

  private publishState(): void {
    let totalTriangles = 0;
    for (const it of this.sceneItems) {
      const r = this.itemResults.get(it.uid);
      if (it.visible && r) totalTriangles += r.stats.triangles;
    }
    const sel = this.getSelectedItem();
    const selRes = this.getSelectedResult();

    // Shallow-copy item references so React selectors re-render cleanly when properties mutate
    const itemsCopy = this.sceneItems.map((it) => ({ ...it }));

    studioStore.setState((s) => ({
      ...s,
      sceneItems: itemsCopy,
      selectedUid: this.selectedUid,
      multiSelectedUids: Array.from(this.multiSelectedUids),
      snapshots: [...this.snapshots],
      hasSvg: Boolean(selRes?.svgExport),
      hasBlueprint: Boolean(selRes?.blueprint),
      isBookBlueprint: Boolean(selRes?.blueprint?.bookGraph),
      totalTriangles,
      selectedMetrics: selRes?.stats.metrics ?? [],
      sceneRevision: s.sceneRevision + 1,
    }));

    liveTransformStore.setState(() => ({
      uid: sel?.uid ?? null,
      transform: sel ? { ...sel.transform } : null,
    }));

    this.renderBlueprintIfOpen();
  }

  renderBlueprintIfOpen(): void {
    const st = studioStore.state;
    const res = this.getSelectedResult();
    if (this.activeMode === 'preview' && st.bottomDockOpen && res?.blueprint && this.blueprint) {
      this.blueprint.render(res.blueprint);
    }
  }

  // ---------------------------------------------------------------------------
  // Scene Building & Item Lifecycle
  // ---------------------------------------------------------------------------
  private buildSceneItem(item: SceneItemState): ModelBuildOutput {
    const studio = this.studio!;
    const spec = getModelById(item.modelId);
    const onTexReady = () => {
      if (this.activeMode === 'photo') this.schedulePhotoRender();
    };
    let res: ModelBuildOutput;
    const disposables: THREE.Material[] = [];

    if (item.modelId === 'embedded-model' && item.embeddedModel) {
      const t0 = performance.now();
      const inst = instantiateEmbeddedModel(
        item.embeddedModel,
        item.params,
        item.artworks,
        item.materialOverrides,
        onTexReady,
      );
      if (inst) {
        disposables.push(...inst.disposables);
        res = {
          group: inst.group,
          boundingBox: new THREE.Box3().setFromObject(inst.group),
          stats: {
            vertices: inst.vertices,
            triangles: inst.triangles,
            buildMs: performance.now() - t0,
            metrics: [
              { label: 'Asset', value: item.embeddedModel.filename },
              {
                label: 'Size',
                value: `${inst.dims[0].toFixed(1)}×${inst.dims[1].toFixed(1)}×${inst.dims[2].toFixed(1)} cm`,
              },
            ],
          },
        };
      } else {
        res = spec.build(item.params, studio.materials);
      }
    } else {
      const overlay = buildItemMaterialOverlay(
        studio.materials,
        item.modelId,
        item.params,
        item.artworks,
        item.materialOverrides,
        onTexReady,
      );
      disposables.push(...overlay.disposables);
      res = spec.build(item.params, overlay.materials);
    }

    if (!isLightModelId(item.modelId) && (item.decals ?? []).length > 0) {
      const { decalGroup, disposables: dMats } = buildDecalsOverlayGroup(res.group, item.decals!, onTexReady);
      res.group.add(decalGroup);
      disposables.push(...dMats);
    }

    this.itemResults.set(item.uid, res);
    studio.upsertSceneItem(
      item.uid,
      item.name,
      res.group,
      item.transform,
      item.visible,
      disposables,
      item.castFloorShadow !== false,
    );
    return res;
  }

  private applyDimensionCurveAdaptation(prev: ParamMap, nextParams: ParamMap): ParamMap {
    if (!prev.manualGraphJson) return nextParams;
    const poseResetKeys = [
      'preset',
      'splitCount',
      'frontCoverAngle',
      'backCoverAngle',
      'openSplitRatio',
      'liftedPagesAngle',
      'floatingPageAngle',
      'pageArchCurl',
      'flatSpine',
      'stepbackWidth',
    ];
    if (poseResetKeys.some((k) => prev[k] !== nextParams[k])) {
      return { ...nextParams, manualGraphJson: '' };
    }
    const thickChanged = prev.thickness !== nextParams.thickness;
    const widthChanged = prev.width !== nextParams.width;
    if (!thickChanged && !widthChanged) return nextParams;

    let graph = parseManualBookGraph(String(prev.manualGraphJson));
    if (!graph) return { ...nextParams, manualGraphJson: '' };
    if (thickChanged) graph = adaptGraphToThickness(graph, Number(nextParams.thickness ?? 2.4));
    if (widthChanged) graph = adaptGraphToWidth(graph, Number(nextParams.width ?? 15), Number(prev.width ?? 15));
    return { ...nextParams, manualGraphJson: stringifyManualBookGraph(graph) };
  }

  addModelItem(
    modelId: string,
    customParams?: ParamMap,
    customTransform?: Partial<NodeTransform>,
    reframe = true,
    customArtworks?: Record<string, ItemArtworkEntry>,
    customOverrides?: Record<string, SlotMaterialOverride>,
    recordHistory = true,
    customEmbedded?: EmbeddedModelPayload,
    customDecals?: SurfaceDecalSpec[],
  ): SceneItemState {
    const studio = this.studio!;
    const spec = getModelById(modelId);
    const canonicalId = spec.id;
    const uid = `item-${this.uidSeq++}`;
    const baseLabel = customEmbedded
      ? customEmbedded.filename.replace(/\.[^.]+$/, '')
      : shortModelLabel(canonicalId);
    const existingNames = new Set(this.sceneItems.map((i) => i.name));
    let name = baseLabel;
    let suffix = 2;
    while (existingNames.has(name)) {
      name = `${baseLabel} #${suffix++}`;
    }

    const params: ParamMap = { ...spec.defaultParams(), ...(customParams ?? {}) };
    const artworks: Record<string, ItemArtworkEntry> = {};
    for (const [k, v] of Object.entries(customArtworks ?? {})) artworks[k] = { ...v };
    const materialOverrides: Record<string, SlotMaterialOverride> = {};
    for (const [k, v] of Object.entries(customOverrides ?? {})) materialOverrides[k] = { ...v };

    let baseTr = createDefaultTransform(0, 0, 0, 0);
    const modelSpawnTr = defaultSpawnTransformForModel(canonicalId);
    if (modelSpawnTr) {
      baseTr = { ...baseTr, ...modelSpawnTr };
    }
    const lightCount = this.sceneItems.filter((i) => isLightModelId(i.modelId)).length;
    if (canonicalId === 'light-omni') {
      baseTr = createDefaultTransform(16 + lightCount * 5, 22, 14 - lightCount * 4, 0);
    } else if (canonicalId === 'light-spot') {
      baseTr = { ...createDefaultTransform(-18 + lightCount * 6, 26, 16, -38), rx: -32 };
    } else if (canonicalId === 'light-area') {
      baseTr = { ...createDefaultTransform(-22 + lightCount * 6, 24, 14, -50), rx: -35 };
    }

    const prevStageMaxX =
      !isLightModelId(canonicalId) &&
      this.sceneItems.some((i) => !isLightModelId(i.modelId)) &&
      customTransform?.x === undefined
        ? studio.getStageBoundingBox().max.x
        : null;

    const transform: NodeTransform = { ...baseTr, ...(customTransform ?? {}) };
    const item: SceneItemState = {
      uid,
      name,
      modelId: canonicalId,
      visible: true,
      castFloorShadow: true,
      transform,
      params,
      artworks,
      materialOverrides,
      ...(customEmbedded ? { embeddedModel: customEmbedded } : {}),
      decals: customDecals
        ? customDecals.map((d) => ({ ...d, position: [...d.position], rotation: [...d.rotation] }))
        : [],
    };
    this.sceneItems.push(item);
    const res = this.buildSceneItem(item);
    if (modelSpawnTr && customTransform?.y === undefined) {
      this.putItemOnFloor(item.uid, false);
    }
    if (prevStageMaxX !== null) {
      res.group.updateMatrixWorld(true);
      const localBox = new THREE.Box3().setFromObject(res.group);
      const leftHalf = localBox.isEmpty() ? 10 : Math.max(4, -localBox.min.x);
      const nextX = Math.round((prevStageMaxX + 3.0 + leftHalf) * 2) / 2;
      item.transform = { ...item.transform, x: nextX };
      studio.updateItemTransform(item.uid, item.transform);
    }
    if (customParams) {
      this.applyLegacyPoseParams(item.uid, customParams);
    }
    this.selectedUid = uid;
    this.multiSelectedUids.clear();
    this.multiSelectedUids.add(uid);
    studio.setSelectedItem(uid);
    if (reframe && !isLightModelId(canonicalId)) studio.frameStage();
    this.publishState();
    if (recordHistory) this.commitHistory();
    return item;
  }

  /** Add or replace with a shape variant (supports standing vs spread book presets) */
  spawnShapeVariant(
    modelId: string,
    opts?: { params?: ParamMap; standing?: boolean; replaceSelected?: boolean },
  ): void {
    const standing = Boolean(opts?.standing);
    const presetParams = opts?.params;
    const modelSpawn = defaultSpawnTransformForModel(modelId);
    const baseTr = standing
      ? { ...createDefaultTransform(0, 0, 0, 0), rx: -90 }
      : modelSpawn
        ? { ...createDefaultTransform(0, 0, 0, 0), ...modelSpawn }
        : createDefaultTransform(0, 0, 0, 0);
    const needsGround = standing || Boolean(modelSpawn);

    if (opts?.replaceSelected && this.selectedUid) {
      const prevModelId = this.getSelectedItem()?.modelId;
      this.replaceSelectedModel(modelId);
      const sel = this.getSelectedItem();
      if (sel) {
        if (presetParams) sel.params = { ...sel.params, ...presetParams };
        // Preserve user's custom rotation when swapping flagship variants of the SAME model (e.g. switching phone styles)
        if (prevModelId !== sel.modelId || standing) {
          sel.transform = {
            ...sel.transform,
            rx: baseTr.rx,
            ry: baseTr.ry,
            rz: baseTr.rz,
            y: 0,
          };
        }
        this.buildSceneItem(sel);
        if (needsGround || prevModelId === sel.modelId) this.putItemOnFloor(sel.uid, false);
        else this.studio?.updateItemTransform(sel.uid, sel.transform);
        this.studio?.frameStage();
        liveCameraStore.setState(() => this.studio!.getCameraState());
        this.publishState();
        this.commitHistory();
      }
      return;
    }

    const item = this.addModelItem(modelId, presetParams, baseTr, false, undefined, undefined, false);
    if (needsGround) {
      this.putItemOnFloor(item.uid, false);
    }
    this.studio?.frameStage();
    liveCameraStore.setState(() => this.studio!.getCameraState());
    this.publishState();
    this.commitHistory();
  }

  /** Apply a Material Library preset (Materials Library left tab) across primary slots of selected object */
  applyMaterialPresetToSelected(presetLabel: string, override: SlotMaterialOverride): void {
    const sel = this.getSelectedItem();
    if (!sel || isLightModelId(sel.modelId)) {
      this.toast('Select a 3D object first to apply a material preset', 'warn');
      return;
    }
    const slots = getArtworkSlotsForModel(sel.modelId, sel.params, sel.embeddedModel);
    if (slots.length === 0) return;
    const nextOverrides = { ...sel.materialOverrides };
    // Apply to primary outer shell slots (first 2 slots or cover slots)
    const primaryKeys = slots
      .filter((s) => /cover|front|back|spine|outer|body|label|shell|jar|bottle|can|box|bag|cup|fabric|mesh/i.test(s.key))
      .map((s) => s.key);
    const targetKeys = primaryKeys.length > 0 ? primaryKeys : [slots[0].key];
    for (const k of targetKeys) {
      nextOverrides[k] = { ...(nextOverrides[k] ?? {}), ...override };
    }
    sel.materialOverrides = nextOverrides;
    this.buildSceneItem(sel);
    this.publishState();
    this.commitHistory();
    this.toast(`Applied "${presetLabel}" material finish to ${sel.name}`, 'ok');
  }

  setRightDockOpen(open: boolean): void {
    studioStore.setState((s) => ({ ...s, rightDockOpen: open }));
  }

  setRibbonTab(ribbonTab: RibbonTabId): void {
    studioStore.setState((s) => ({ ...s, ribbonTab, ribbonCollapsed: false }));
  }

  setRibbonCollapsed(ribbonCollapsed: boolean): void {
    studioStore.setState((s) => ({ ...s, ribbonCollapsed }));
  }

  setBottomTab(bottomTab: BottomShelfTab, ensureOpen = true): void {
    studioStore.setState((s) => ({
      ...s,
      bottomTab,
      bottomDockOpen: ensureOpen ? true : s.bottomDockOpen,
      bottomHeight: bottomTab === 'blueprint' && s.bottomHeight < 230 ? 252 : s.bottomHeight,
    }));
    if (bottomTab === 'blueprint') {
      this.blueprint?.resetViewport();
      requestAnimationFrame(() => this.renderBlueprintIfOpen());
    }
  }

  setToolShelfOpen(toolShelfOpen: boolean): void {
    studioStore.setState((s) => ({ ...s, toolShelfOpen }));
  }

  setTopRightTab(topRightTab: TopRightPaneTab): void {
    studioStore.setState((s) => ({ ...s, topRightTab, rightDockOpen: true }));
  }

  setTheme(theme: 'light' | 'dark'): void {
    studioStore.setState((s) => ({ ...s, theme }));
  }

  setLang(lang: StudioLang): void {
    try {
      window.localStorage.setItem('openmockup-lang', lang);
    } catch {
      // ignore storage errors
    }
    studioStore.setState((s) => ({ ...s, lang }));
  }

  replaceSelectedModel(modelId: string): void {
    const sel = this.getSelectedItem();
    if (!sel) {
      this.addModelItem(modelId, undefined, undefined, true);
      return;
    }
    const spec = getModelById(modelId);
    const baseLabel = shortModelLabel(spec.id);
    const existingNames = new Set(this.sceneItems.filter((i) => i.uid !== sel.uid).map((i) => i.name));
    let nextName = baseLabel;
    let suffix = 2;
    while (existingNames.has(nextName)) nextName = `${baseLabel} #${suffix++}`;
    const nextParams = spec.defaultParams();
    const validKeys = new Set(getArtworkSlotsForModel(spec.id, nextParams).map((s) => s.key));
    const keptArtworks: Record<string, ItemArtworkEntry> = {};
    for (const [k, v] of Object.entries(sel.artworks)) if (validKeys.has(k)) keptArtworks[k] = v;
    const keptOverrides: Record<string, SlotMaterialOverride> = {};
    for (const [k, v] of Object.entries(sel.materialOverrides)) if (validKeys.has(k)) keptOverrides[k] = v;

    sel.modelId = spec.id;
    sel.name = nextName;
    sel.params = nextParams;
    sel.artworks = keptArtworks;
    sel.materialOverrides = keptOverrides;
    sel.embeddedModel = undefined;
    sel.decals = [];
    this.buildSceneItem(sel);
    this.blueprint?.resetViewport();
    this.studio?.frameStage();
    this.publishState();
    this.commitHistory();
  }

  selectItem(uid: string | null, additive = false): void {
    if (additive && uid) {
      if (this.multiSelectedUids.has(uid) && this.multiSelectedUids.size > 1) {
        this.multiSelectedUids.delete(uid);
        if (this.selectedUid === uid) this.selectedUid = Array.from(this.multiSelectedUids)[0] ?? null;
      } else {
        this.multiSelectedUids.add(uid);
        this.selectedUid = uid;
      }
    } else {
      this.selectedUid = uid;
      this.multiSelectedUids.clear();
      if (uid) this.multiSelectedUids.add(uid);
    }
    this.studio?.setSelectedItem(this.selectedUid);
    this.blueprint?.resetViewport();
    this.publishState();
  }

  toggleVisibility(uid: string): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) return;
    item.visible = !item.visible;
    this.studio?.updateItemVisibility(uid, item.visible);
    this.publishState();
    this.commitHistory();
  }

  /** Enable or disable floor shadow projection strictly for one object (inter-object shadows remain untouched!) */
  setItemFloorShadow(uid: string, enabled: boolean): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item || isLightModelId(item.modelId)) return;
    item.castFloorShadow = enabled;
    this.studio?.updateItemFloorShadow(uid, enabled);
    if (this.activeMode === 'photo') this.schedulePhotoRender();
    this.publishState();
    this.commitHistory();
  }

  duplicateItem(uid: string): void {
    const src = this.sceneItems.find((i) => i.uid === uid);
    if (!src) return;
    const dup = this.addModelItem(
      src.modelId,
      { ...src.params },
      { ...src.transform, x: Math.round((src.transform.x + 12) * 2) / 2 },
      true,
      src.artworks,
      src.materialOverrides,
      false,
      src.embeddedModel,
      src.decals,
    );
    if (src.castFloorShadow === false) {
      dup.castFloorShadow = false;
      this.studio?.updateItemFloorShadow(dup.uid, false);
      this.publishState();
    }
    this.commitHistory();
  }

  deleteItem(uid: string): void {
    const idx = this.sceneItems.findIndex((i) => i.uid === uid);
    if (idx < 0) return;
    this.sceneItems.splice(idx, 1);
    this.itemResults.delete(uid);
    this.multiSelectedUids.delete(uid);
    this.studio?.removeSceneItem(uid);
    const nextUid = this.sceneItems.length > 0 ? this.sceneItems[Math.min(idx, this.sceneItems.length - 1)].uid : null;
    this.selectItem(nextUid);
    this.commitHistory();
  }

  clearScene(recordHistory = true): void {
    this.sceneItems.length = 0;
    this.itemResults.clear();
    this.multiSelectedUids.clear();
    this.selectedUid = null;
    this.studio?.clearScene();
    this.publishState();
    if (recordHistory) this.commitHistory();
  }

  loadStudioDemoCombo(): void {
    this.clearScene(false);
    this.addModelItem(
      'book-hardcover',
      {
        preset: 'Manual',
        splitCount: 3,
        frontCoverAngle: 122,
        liftedPagesAngle: 108,
        openSplitRatio: 0.36,
        floatingPageAngle: 56,
        pageArchCurl: 0.55,
        jointWidth: 0.65,
        jointDepth: 0.16,
      },
      { x: -11, y: 0, z: 3, ry: 14 },
      false,
      undefined,
      undefined,
      false,
    );
    this.addModelItem('media-mug-cup', {}, { x: 4.5, y: 0, z: -14.0, ry: -28 }, false, undefined, undefined, false);
    this.addModelItem('dieline-box', {}, { x: 16.5, y: 0, z: 5.5, ry: 24 }, false, undefined, undefined, false);
    this.selectItem(this.sceneItems[0].uid);
    this.studio?.frameStage();
    this.commitHistory();
    this.toast('Loaded 3-object studio composition', 'ok');
  }

  // ---------------------------------------------------------------------------
  // Parameters, Transforms & Undo/Redo
  // ---------------------------------------------------------------------------
  private rebuildSelectedNow(reframe: boolean): void {
    const sel = this.getSelectedItem();
    if (!sel) return;
    this.buildSceneItem(sel);
    if (reframe) this.studio?.frameStage();
    this.publishState();
  }

  private scheduleSelectedRebuild(reframe: boolean): void {
    if (reframe) this.pendingReframe = true;
    if (this.pendingRaf) return;
    this.pendingRaf = requestAnimationFrame(() => {
      this.pendingRaf = 0;
      const shouldReframe = this.pendingReframe;
      this.pendingReframe = false;
      this.rebuildSelectedNow(shouldReframe);
    });
  }

  updateSelectedParam(key: string, val: string | number | boolean, reframe = false): void {
    const sel = this.getSelectedItem();
    if (!sel) return;
    const nextRaw: ParamMap = { ...sel.params, [key]: val };
    sel.params = this.applyDimensionCurveAdaptation(sel.params, nextRaw);
    // Keep tablet stand cleanly flat on Y=0 when toggled ON, or angled freestanding when toggled OFF
    if (sel.modelId === 'device-tablet' && key === 'showStand') {
      sel.transform = { ...sel.transform, rx: val ? 0 : 18, ry: 0, rz: 0, y: 0 };
      this.buildSceneItem(sel);
      this.putItemOnFloor(sel.uid, false);
      this.publishState();
      this.commitHistory(`param:${sel.uid}`);
      return;
    }
    this.publishState();
    this.scheduleSelectedRebuild(reframe);
    this.commitHistory(`param:${sel.uid}`);
  }

  /** Backward-compatible adapter if external MCP/scripts pass legacy pose/orientation/standing params */
  private applyLegacyPoseParams(uid: string, patch: ParamMap): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) return;
    if (typeof patch.pose === 'string' && (item.modelId === 'device-phone' || item.modelId === 'device-tablet' || item.modelId === 'pin-badge')) {
      const map: Record<string, string> = {
        angled: 'pose:angled',
        standing: 'pose:upright',
        upright: 'pose:upright',
        flat: 'pose:flat',
        'back-view': 'pose:back',
        back: 'pose:back',
      };
      if (map[patch.pose]) this.applyQuickPose(uid, map[patch.pose], false);
    }
    if (typeof patch.orientation === 'string' && (item.modelId === 'device-phone' || item.modelId === 'device-tablet')) {
      if (patch.orientation === 'landscape') this.applyQuickPose(uid, 'orient:landscape', false);
      else if (patch.orientation === 'portrait') this.applyQuickPose(uid, 'orient:portrait', false);
    }
    if (typeof patch.standing === 'boolean' && item.modelId === 'paper-sheet') {
      this.applyQuickPose(uid, patch.standing ? 'sheet:upright' : 'sheet:flat', false);
    }
  }

  /**
   * Stateless one-shot pose / orientation preset actions (`pose:*`, `orient:*`, `sheet:*`).
   * Writes directly to `item.transform` (`rx/ry/rz`) + grounds onto `Y = 0` so the user can freely
   * rotate/edit afterward with Gizmo or Transform sliders without fighting any locked parameter state!
   */
  applyQuickPose(uid: string, action: string, recordHist = true): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item || !this.studio) return;

    // 1. Single Paper Sheet one-shot posture actions
    if (action.startsWith('sheet:')) {
      const rx = action === 'sheet:upright' ? -90 : action === 'sheet:angled' ? -72 : 0;
      item.transform = { ...item.transform, rx, ry: 0, rz: 0, y: 0 };
      this.studio.updateItemTransform(uid, item.transform);
      this.putItemOnFloor(uid, recordHist);
      return;
    }

    const isTablet = item.modelId === 'device-tablet';
    const isPhone = item.modelId === 'device-phone';
    const angledDeg = isPhone ? 16 : isTablet ? 18 : 26;

    const tmp = new THREE.Object3D();
    applyNodeTransform(tmp, item.transform);
    const qCur = tmp.quaternion.clone();
    const nWorld = new THREE.Vector3(0, 0, 1).applyQuaternion(qCur);

    const longAxisLocal = isTablet ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const longWorld = longAxisLocal.applyQuaternion(qCur);
    const isFlatNow = Math.abs(nWorld.y) > 0.7;
    const curLandscape = isFlatNow
      ? Math.abs(longWorld.x) > Math.abs(longWorld.z)
      : Math.abs(longWorld.x) > Math.abs(longWorld.y);

    const makeRollQuat = (wantLandscape: boolean): THREE.Quaternion => {
      if (isPhone) {
        return wantLandscape
          ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.5)
          : new THREE.Quaternion();
      }
      if (isTablet) {
        return wantLandscape
          ? new THREE.Quaternion()
          : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.5);
      }
      return new THREE.Quaternion();
    };

    const qRx = (deg: number) =>
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(deg));
    const qRy = (deg: number) =>
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));

    const hadStand = isTablet && Boolean(item.params.showStand);
    let qTarget = new THREE.Quaternion();

    if (action === 'pose:angled') {
      if (hadStand) {
        qTarget.identity();
      } else {
        qTarget.copy(qRx(-angledDeg)).multiply(makeRollQuat(curLandscape));
      }
    } else if (action === 'pose:upright') {
      if (hadStand) {
        item.params = { ...item.params, showStand: false };
        this.buildSceneItem(item);
      }
      qTarget.copy(qRx(-4)).multiply(makeRollQuat(curLandscape));
    } else if (action === 'pose:flat') {
      if (hadStand) {
        item.params = { ...item.params, showStand: false };
        this.buildSceneItem(item);
      }
      qTarget.copy(qRx(-90)).multiply(makeRollQuat(curLandscape));
    } else if (action === 'pose:back') {
      if (hadStand) {
        item.params = { ...item.params, showStand: false };
        this.buildSceneItem(item);
      }
      qTarget.copy(qRx(-angledDeg)).multiply(qRy(180)).multiply(makeRollQuat(curLandscape));
    } else if (action === 'orient:portrait' || action === 'orient:landscape') {
      const wantLandscape = action === 'orient:landscape';
      if (hadStand) {
        item.params = { ...item.params, showStand: false };
        this.buildSceneItem(item);
        qTarget.copy(qRx(-angledDeg)).multiply(makeRollQuat(wantLandscape));
      } else {
        let qPose: THREE.Quaternion;
        if (nWorld.y > 0.72) {
          qPose = qRx(-90);
        } else if (nWorld.y < -0.72) {
          qPose = qRx(90);
        } else if (nWorld.z < -0.35) {
          qPose = qRx(-angledDeg).multiply(qRy(180));
        } else {
          const yawDeg = THREE.MathUtils.radToDeg(Math.atan2(nWorld.x, nWorld.z));
          const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(nWorld.y, -0.7, 0.7)));
          qPose = qRy(yawDeg).multiply(qRx(-pitchDeg));
        }
        qTarget.copy(qPose).multiply(makeRollQuat(wantLandscape));
      }
    } else {
      return;
    }

    const outObj = new THREE.Object3D();
    outObj.position.set(item.transform.x, item.transform.y, item.transform.z);
    outObj.scale.set(item.transform.sx, item.transform.sy, item.transform.sz);
    outObj.quaternion.copy(qTarget);
    // Do NOT pass prev here so one-shot poses always yield crisp canonical Euler angles (e.g. rx=16, ry=0, rz=0 instead of -164, 180, 180)
    const nextTr = readNodeTransform(outObj, item.transform.uniformScale);

    item.transform = {
      ...item.transform,
      rx: nextTr.rx,
      ry: nextTr.ry,
      rz: nextTr.rz,
      y: 0,
    };
    this.studio.updateItemTransform(uid, item.transform);
    this.putItemOnFloor(uid, recordHist);
  }

  resetSelectedModel(): void {
    const sel = this.getSelectedItem();
    if (!sel) return;
    sel.params = getModelById(sel.modelId).defaultParams();
    this.blueprint?.resetViewport();
    this.rebuildSelectedNow(true);
    this.commitHistory();
    this.toast(`Reset ${sel.name} shape defaults`, 'info');
  }

  updateTransform(uid: string, patch: Partial<NodeTransform>, commitImmediately = false): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) return;
    const next: NodeTransform = { ...item.transform, ...patch };
    item.transform = next;
    this.studio?.updateItemTransform(uid, next);
    liveTransformStore.setState(() => ({ uid, transform: { ...next } }));
    if (commitImmediately) {
      this.publishState();
      this.commitHistory();
    } else {
      this.commitHistory(`tr:${uid}`);
    }
  }

  putItemOnFloor(uid: string, recordHist = true): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item || isLightModelId(item.modelId) || !this.studio) return;
    const nextY = this.studio.computePutOnFloorY(uid);
    if (nextY === null) return;
    item.transform = { ...item.transform, y: nextY };
    this.studio.updateItemTransform(uid, item.transform);
    liveTransformStore.setState(() => ({ uid, transform: { ...item.transform } }));
    this.publishState();
    if (recordHist) this.commitHistory();
  }

  putAllOnFloor(): void {
    for (const it of this.sceneItems) {
      if (!isLightModelId(it.modelId) && it.visible) {
        this.putItemOnFloor(it.uid, false);
      }
    }
    this.commitHistory();
    this.toast('Grounded all visible objects onto Y = 0', 'ok');
  }

  private restoreHistorySnapshot(
    snap: StudioSnapshot,
    cameraExtra?: Partial<CameraState> & { position: [number, number, number]; target: [number, number, number] },
  ): void {
    if (!this.studio) return;
    this.sceneItems.length = 0;
    this.itemResults.clear();
    this.studio.clearScene();

    for (const srcItem of snap.sceneItems) {
      const cloned = cloneSceneItem(srcItem);
      this.sceneItems.push(cloned);
      this.buildSceneItem(cloned);
    }
    this.syncUidSeqFromItems();

    this.selectedUid =
      snap.selectedUid && this.sceneItems.some((i) => i.uid === snap.selectedUid)
        ? snap.selectedUid
        : this.sceneItems[0]?.uid ?? null;
    this.multiSelectedUids.clear();
    if (this.selectedUid) this.multiSelectedUids.add(this.selectedUid);
    this.studio.setSelectedItem(this.selectedUid);

    const nextLight = { ...DEFAULT_LIGHT_PARAMS, ...snap.light };
    studioStore.setState((s) => ({
      ...s,
      light: nextLight,
      photoSettings: { ...s.photoSettings, backdrop: nextLight.backdrop, exposure: nextLight.exposure },
      blenderSettings: { ...s.blenderSettings, backdrop: nextLight.backdrop },
    }));
    this.studio.applyLighting(nextLight);

    if (cameraExtra) {
      this.studio.applyCameraState(cameraExtra);
      liveCameraStore.setState(() => this.studio!.getCameraState());
    }
    this.blueprint?.resetViewport();
    this.publishState();
    this.syncHistoryMeta();
  }

  undo(): void {
    const snap = this.history.undo();
    if (!snap) return;
    this.restoreHistorySnapshot(snap);
    this.toast('Undid last action', 'info');
  }

  redo(): void {
    const snap = this.history.redo();
    if (!snap) return;
    this.restoreHistorySnapshot(snap);
    this.toast('Redid action', 'info');
  }

  // ---------------------------------------------------------------------------
  // Lighting, Camera & Dock Layout
  // ---------------------------------------------------------------------------
  updateLight(patch: Partial<StudioLightParams>, recordHist = true): void {
    const prev = studioStore.state.light;
    const next: StudioLightParams = { ...prev, ...patch };
    studioStore.setState((s) => ({
      ...s,
      light: next,
      photoSettings: { ...s.photoSettings, backdrop: next.backdrop, exposure: next.exposure },
      blenderSettings: { ...s.blenderSettings, backdrop: next.backdrop },
    }));
    this.studio?.applyLighting(next);
    if (this.activeMode === 'photo') this.schedulePhotoRender();
    if (this.activeMode === 'blender') this.refreshBlenderScript();
    if (recordHist) this.commitHistory('light');
  }

  resetLight(): void {
    this.updateLight({ ...DEFAULT_LIGHT_PARAMS }, true);
    this.toast('Reset studio lighting defaults', 'info');
  }

  resetFloorShadow(): void {
    this.updateLight(
      {
        showFloor: DEFAULT_LIGHT_PARAMS.showFloor,
        floorShadowOpacity: DEFAULT_LIGHT_PARAMS.floorShadowOpacity,
        floorShadowContact: DEFAULT_LIGHT_PARAMS.floorShadowContact,
        floorShadowHalo: DEFAULT_LIGHT_PARAMS.floorShadowHalo,
        floorShadowSoftness: DEFAULT_LIGHT_PARAMS.floorShadowSoftness,
        floorShadowSpread: DEFAULT_LIGHT_PARAMS.floorShadowSpread,
        floorShadowDirectional: DEFAULT_LIGHT_PARAMS.floorShadowDirectional,
        floorShadowColor: DEFAULT_LIGHT_PARAMS.floorShadowColor,
      },
      true,
    );
    this.toast('Reset floor shadow defaults', 'info');
  }

  async uploadCustomHdri(file: File): Promise<void> {
    if (!this.studio) return;
    try {
      const { envTexture, label } = await loadCustomHdriFile(this.studio.renderer, file);
      this.studio.setCustomEnvironment(envTexture, label);
      studioStore.setState((s) => ({ ...s, customHdriLabel: label }));
      this.studio.applyLighting(studioStore.state.light);
      if (this.activeMode === 'photo') this.schedulePhotoRender();
      this.toast(`Loaded custom HDRI: ${label}`, 'ok');
    } catch (err) {
      this.toast(err instanceof Error ? err.message : 'Failed to load HDRI', 'warn');
    }
  }

  clearCustomHdri(): void {
    if (!this.studio) return;
    clearCustomEquirectEnvironment();
    this.studio.setCustomEnvironment(null, '');
    studioStore.setState((s) => ({ ...s, customHdriLabel: '' }));
    this.studio.applyLighting(studioStore.state.light);
    if (this.activeMode === 'photo') this.schedulePhotoRender();
    this.toast('Reverted to built-in procedural HDRI', 'info');
  }

  updateCamera(patch: Partial<CameraState>): void {
    if (!this.studio) return;
    this.studio.applyCameraState(patch);
    const st = this.studio.getCameraState();
    liveCameraStore.setState(() => ({
      ...st,
      position: [...st.position],
      target: [...st.target],
    }));
    if (patch.dofEnabled !== undefined || patch.fStop !== undefined) {
      studioStore.setState((s) => ({
        ...s,
        photoSettings: {
          ...s.photoSettings,
          ...(patch.dofEnabled !== undefined ? { dofEnabled: st.dofEnabled } : {}),
          ...(patch.fStop !== undefined ? { aperture: Math.max(0.05, Math.min(1.0, 2.2 / st.fStop)) } : {}),
        },
        blenderSettings: {
          ...s.blenderSettings,
          ...(patch.dofEnabled !== undefined ? { dofEnabled: st.dofEnabled } : {}),
          ...(patch.fStop !== undefined ? { fStop: st.fStop } : {}),
        },
      }));
    }
  }

  getCameraQuaternion(): [number, number, number, number] | null {
    return this.studio ? this.studio.getCameraQuaternion() : null;
  }

  snapCameraAxis(axis: CameraAxisView): void {
    if (!this.studio) return;
    this.studio.snapCameraAxis(axis);
    liveCameraStore.setState(() => this.studio!.getCameraState());
  }

  orbitCameraByScreenDelta(dx: number, dy: number): void {
    if (!this.studio) return;
    this.studio.orbitCameraByScreenDelta(dx, dy);
  }

  panCameraByScreenDelta(dx: number, dy: number): void {
    if (!this.studio) return;
    this.studio.panCameraByScreenDelta(dx, dy);
  }

  setCameraPreset(view: 'studio' | 'top' | 'spine' | 'foreEdge'): void {
    if (!this.studio) return;
    this.studio.setCameraPreset(view);
    liveCameraStore.setState(() => this.studio!.getCameraState());
  }

  frameStage(): void {
    if (!this.studio) return;
    this.studio.frameStage();
    liveCameraStore.setState(() => this.studio!.getCameraState());
  }

  focusSelectedCamera(): void {
    if (!this.studio) return;
    this.studio.focusSelectedItem();
    liveCameraStore.setState(() => this.studio!.getCameraState());
    this.toast('Centered & focused camera on selection', 'info');
  }

  setGizmoMode(mode: GizmoMode): void {
    this.studio?.setGizmoMode(mode);
    studioStore.setState((s) => ({ ...s, gizmoMode: mode }));
  }

  setLeftDockOpen(open: boolean): void {
    studioStore.setState((s) => ({ ...s, leftDockOpen: open }));
  }

  setBottomDockOpen(open: boolean, targetTab?: BottomShelfTab): void {
    studioStore.setState((s) => {
      const nextTab = targetTab ?? (open ? 'blueprint' : s.bottomTab);
      return {
        ...s,
        bottomDockOpen: open,
        bottomTab: nextTab,
        bottomHeight: open && nextTab === 'blueprint' && s.bottomHeight < 230 ? 252 : s.bottomHeight,
      };
    });
    if (open) {
      this.blueprint?.resetViewport();
      requestAnimationFrame(() => this.renderBlueprintIfOpen());
    }
  }

  setDockSizes(patch: { leftWidth?: number; rightWidth?: number; bottomHeight?: number; outlinerHeight?: number }): void {
    studioStore.setState((s) => ({ ...s, ...patch }));
  }

  raycastFloorPosition(clientX: number, clientY: number): { x: number; z: number } | null {
    return this.studio?.raycastFloorPosition(clientX, clientY) ?? null;
  }

  // ---------------------------------------------------------------------------
  // Materials, Artworks, Decals & Embedded 3D Models
  // ---------------------------------------------------------------------------
  async uploadArtwork(uid: string, slotKey: string, file: File): Promise<string> {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) throw new Error('Object not found');
    const slotDef = getArtworkSlotsForModel(item.modelId, item.params, item.embeddedModel).find((s) => s.key === slotKey);
    const entry = await loadArtworkFile(file, slotDef?.substrateHex ?? '#ffffff');
    const live = this.sceneItems.find((i) => i.uid === uid);
    if (!live) throw new Error('Object removed');
    live.artworks = { ...live.artworks, [slotKey]: entry };
    if (slotDef?.autoEnableParams) {
      live.params = { ...live.params, ...slotDef.autoEnableParams };
    }
    this.buildSceneItem(live);
    this.publishState();
    this.commitHistory();
    const msg = `Loaded "${entry.filename}" (${entry.width}×${entry.height})`;
    this.toast(msg, 'ok');
    return msg;
  }

  clearArtwork(uid: string, slotKey: string): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item || !item.artworks[slotKey]) return;
    const nextArt = { ...item.artworks };
    delete nextArt[slotKey];
    item.artworks = nextArt;
    this.buildSceneItem(item);
    this.publishState();
    this.commitHistory();
  }

  async uploadBumpMap(uid: string, slotKey: string, file: File): Promise<void> {
    const entry = await loadArtworkFile(file, '#808080');
    const live = this.sceneItems.find((i) => i.uid === uid);
    if (!live) return;
    const cur = live.materialOverrides[slotKey] ?? {};
    live.materialOverrides = {
      ...live.materialOverrides,
      [slotKey]: {
        ...cur,
        bumpDataUrl: entry.dataUrl,
        bumpFilename: entry.filename,
        bumpScale: cur.bumpScale ?? 0.06,
      },
    };
    this.buildSceneItem(live);
    this.publishState();
    this.commitHistory();
    this.toast(`Loaded bump map "${entry.filename}"`, 'ok');
  }

  clearBumpMap(uid: string, slotKey: string): void {
    const live = this.sceneItems.find((i) => i.uid === uid);
    if (!live || !live.materialOverrides[slotKey]) return;
    const next = { ...live.materialOverrides[slotKey] };
    delete next.bumpDataUrl;
    delete next.bumpFilename;
    live.materialOverrides = { ...live.materialOverrides, [slotKey]: next };
    this.buildSceneItem(live);
    this.publishState();
    this.commitHistory();
  }

  updateMaterialOverride(uid: string, slotKey: string, nextOv: SlotMaterialOverride | null): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) return;
    const nextMap = { ...item.materialOverrides };
    if (nextOv === null) {
      delete nextMap[slotKey];
      item.materialOverrides = nextMap;
      this.buildSceneItem(item);
      this.publishState();
      this.commitHistory();
    } else {
      nextMap[slotKey] = nextOv;
      item.materialOverrides = nextMap;
      this.publishState();
      this.scheduleSelectedRebuild(false);
      this.commitHistory(`pbr:${uid}:${slotKey}`);
    }
  }

  fitToImages(uid: string): string | null {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) return null;
    const fit = computeFitToImagesParams(item.modelId, item.params, item.artworks);
    if (!fit) return null;
    item.params = this.applyDimensionCurveAdaptation(item.params, fit.nextParams);
    this.buildSceneItem(item);
    if (fit.quickAction) {
      this.applyQuickPose(uid, fit.quickAction, false);
    }
    this.studio?.frameStage();
    this.publishState();
    this.commitHistory();
    this.toast(fit.summary, 'ok');
    return fit.summary;
  }

  resetAllMaterials(uid: string): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) return;
    item.artworks = {};
    item.materialOverrides = {};
    this.buildSceneItem(item);
    this.publishState();
    this.commitHistory();
  }

  replaceImageGlobally(
    oldDataUrl: string,
    newEntry: { dataUrl: string; filename: string; width: number; height: number },
  ): number {
    let replaced = 0;
    for (const it of this.sceneItems) {
      let dirty = false;
      for (const [k, art] of Object.entries(it.artworks)) {
        if (art.dataUrl === oldDataUrl) {
          it.artworks[k] = { ...newEntry };
          dirty = true;
          replaced++;
        }
      }
      for (const [k, ov] of Object.entries(it.materialOverrides)) {
        if (ov.bumpDataUrl === oldDataUrl) {
          it.materialOverrides[k] = { ...ov, bumpDataUrl: newEntry.dataUrl, bumpFilename: newEntry.filename };
          dirty = true;
          replaced++;
        }
      }
      for (const dec of it.decals ?? []) {
        if (dec.dataUrl === oldDataUrl) {
          dec.dataUrl = newEntry.dataUrl;
          dec.filename = newEntry.filename;
          dirty = true;
          replaced++;
        }
      }
      if (dirty) this.buildSceneItem(it);
    }
    if (replaced > 0) {
      this.publishState();
      this.commitHistory();
      this.toast(`Replaced image across ${replaced} material slot(s)`, 'ok');
    }
    return replaced;
  }

  async addDecalFile(uid: string, file: File): Promise<void> {
    const entry = await loadDecalImageFile(file);
    this.pendingDecalEntry = entry;
    const live = this.sceneItems.find((i) => i.uid === uid);
    const res = this.itemResults.get(uid);
    if (!live || !res) return;
    const dec = buildDefaultFrontDecal(res.group, entry);
    live.decals = [...(live.decals ?? []), dec];
    this.buildSceneItem(live);
    this.publishState();
    this.commitHistory();
    this.toast(`Added surface decal "${entry.filename}"`, 'ok');
  }

  addSampleDecal(uid: string): void {
    const live = this.sceneItems.find((i) => i.uid === uid);
    const res = this.itemResults.get(uid);
    if (!live || !res) return;
    const entry = createBuiltInSampleDecal();
    this.pendingDecalEntry = entry;
    const dec = buildDefaultFrontDecal(res.group, entry);
    live.decals = [...(live.decals ?? []), dec];
    this.buildSceneItem(live);
    this.publishState();
    this.commitHistory();
    this.toast(`Placed Gold Foil Seal decal on ${live.name}`, 'ok');
  }

  toggleDecalPickMode(enabled: boolean): void {
    this.studio?.setDecalPickMode(enabled);
    studioStore.setState((s) => ({ ...s, decalPickActive: enabled }));
    if (enabled) this.toast('Click anywhere on the selected 3D model to stick a decal', 'info');
  }

  updateDecal(uid: string, decalId: string, patch: Partial<SurfaceDecalSpec>): void {
    const live = this.sceneItems.find((i) => i.uid === uid);
    if (!live) return;
    live.decals = (live.decals ?? []).map((d) => (d.id === decalId ? { ...d, ...patch } : d));
    this.publishState();
    this.scheduleSelectedRebuild(false);
    this.commitHistory(`decal:${uid}:${decalId}`);
  }

  deleteDecal(uid: string, decalId: string): void {
    const live = this.sceneItems.find((i) => i.uid === uid);
    if (!live) return;
    live.decals = (live.decals ?? []).filter((d) => d.id !== decalId);
    this.buildSceneItem(live);
    this.publishState();
    this.commitHistory();
  }

  async loadExternal3DFile(uid: string | null, file: File, dropPt?: { x: number; z: number } | null): Promise<void> {
    try {
      this.toast(`Loading 3D asset "${file.name}"...`, 'info');
      const payload = await loadExternal3DModelFile(file);
      const existing = uid ? this.sceneItems.find((i) => i.uid === uid && i.modelId === 'embedded-model') : null;
      if (existing) {
        existing.embeddedModel = payload;
        existing.name = payload.filename.replace(/\.[^.]+$/, '');
        existing.artworks = {};
        existing.materialOverrides = {};
        this.buildSceneItem(existing);
        this.studio?.frameStage();
        this.publishState();
        this.commitHistory();
      } else {
        this.addModelItem(
          'embedded-model',
          undefined,
          dropPt ? { x: dropPt.x, y: 0, z: dropPt.z } : undefined,
          true,
          undefined,
          undefined,
          true,
          payload,
        );
      }
      this.toast(
        `Imported "${payload.filename}" (${payload.triangleCount.toLocaleString()} tris · ${payload.materialNames.length} mat)`,
        'ok',
      );
    } catch (err) {
      this.toast(err instanceof Error ? err.message : 'Failed to load 3D file', 'warn');
    }
  }

  async loadSampleGlb(uid: string): Promise<void> {
    try {
      const payload = await createBuiltInSampleGlbPayload();
      const target = this.sceneItems.find((i) => i.uid === uid);
      if (!target) return;
      target.embeddedModel = payload;
      target.name = 'Luxury Flacon (GLB)';
      target.artworks = {};
      target.materialOverrides = {};
      this.buildSceneItem(target);
      this.studio?.frameStage();
      this.publishState();
      this.commitHistory();
      this.toast(
        `Loaded built-in GLB sample (${payload.triangleCount.toLocaleString()} tris · ${payload.materialNames.length} materials)`,
        'ok',
      );
    } catch (err) {
      this.toast(err instanceof Error ? err.message : 'Failed to create sample GLB', 'warn');
    }
  }

  clearExternalModel(uid: string): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) return;
    item.embeddedModel = undefined;
    item.artworks = {};
    item.materialOverrides = {};
    this.buildSceneItem(item);
    this.publishState();
    this.commitHistory();
  }

  // ---------------------------------------------------------------------------
  // Snapshots, Tools & Exports
  // ---------------------------------------------------------------------------
  captureSnapshot(customName?: string): SceneSnapshotCard | null {
    if (!this.studio) return null;
    const thumb = this.studio.captureThumbnailDataUrl(240, 148);
    const snap: SceneSnapshotCard = {
      id: `snap-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: customName || `Snapshot #${this.snapshots.length + 1}`,
      createdAt: new Date().toISOString(),
      thumbnailDataUrl: thumb,
      camera: this.studio.getCameraState(),
      light: { ...studioStore.state.light },
      itemsState: this.sceneItems.map((it) => ({
        uid: it.uid,
        visible: it.visible,
        castFloorShadow: it.castFloorShadow !== false,
        transform: { ...it.transform },
      })),
    };
    this.snapshots.push(snap);
    this.publishState();
    this.toast(`Captured "${snap.name}"`, 'ok');
    return snap;
  }

  restoreSnapshot(snapId: string, fullScene: boolean): void {
    const snap = this.snapshots.find((s) => s.id === snapId);
    if (!snap || !this.studio) return;
    this.studio.applyCameraState(snap.camera);
    liveCameraStore.setState(() => this.studio!.getCameraState());
    if (fullScene) {
      const nextLight = { ...DEFAULT_LIGHT_PARAMS, ...snap.light };
      studioStore.setState((s) => ({
        ...s,
        light: nextLight,
        photoSettings: { ...s.photoSettings, backdrop: nextLight.backdrop, exposure: nextLight.exposure },
        blenderSettings: { ...s.blenderSettings, backdrop: nextLight.backdrop },
      }));
      this.studio.applyLighting(nextLight);
      for (const st of snap.itemsState) {
        const it = this.sceneItems.find((x) => x.uid === st.uid);
        if (!it) continue;
        it.visible = st.visible;
        it.castFloorShadow = st.castFloorShadow !== false;
        it.transform = { ...st.transform };
        this.studio.updateItemVisibility(it.uid, it.visible);
        this.studio.updateItemFloorShadow(it.uid, it.castFloorShadow);
        this.studio.updateItemTransform(it.uid, it.transform);
      }
      this.publishState();
      this.commitHistory();
    }
    this.toast(`Restored "${snap.name}"`, 'info');
  }

  deleteSnapshot(snapId: string): void {
    const idx = this.snapshots.findIndex((s) => s.id === snapId);
    if (idx >= 0) {
      this.snapshots.splice(idx, 1);
      this.publishState();
    }
  }

  private getToolTargetBoxes(): ItemBoxInfo[] {
    if (!this.studio) return [];
    const targetItems =
      this.multiSelectedUids.size >= 2
        ? this.sceneItems.filter((i) => this.multiSelectedUids.has(i.uid) && i.visible)
        : this.sceneItems.filter((i) => i.visible && !isLightModelId(i.modelId));
    const infos: ItemBoxInfo[] = [];
    for (const it of targetItems) {
      const box = this.studio.getItemWorldBox(it.uid);
      if (box) infos.push({ uid: it.uid, box, transform: { ...it.transform } });
    }
    return infos;
  }

  private applyTransformMap(updates: Map<string, NodeTransform>): void {
    if (updates.size === 0 || !this.studio) return;
    for (const [uid, nextTr] of updates.entries()) {
      const it = this.sceneItems.find((x) => x.uid === uid);
      if (!it) continue;
      it.transform = nextTr;
      this.studio.updateItemTransform(uid, nextTr);
    }
    this.publishState();
    this.commitHistory();
  }

  align(axis: AlignAxis, mode: AlignMode): void {
    this.applyTransformMap(computeAlignedTransforms(this.getToolTargetBoxes(), axis, mode));
  }

  distribute(axis: AlignAxis): void {
    this.applyTransformMap(computeDistributedTransforms(this.getToolTargetBoxes(), axis));
  }

  linearRepeat(opts: LinearRepeatOptions): number {
    const sel = this.getSelectedItem();
    if (!sel) return 0;
    const trs = computeLinearRepeatTransforms(sel.transform, opts);
    for (const tr of trs) {
      this.addModelItem(
        sel.modelId,
        { ...sel.params },
        tr,
        false,
        sel.artworks,
        sel.materialOverrides,
        false,
        sel.embeddedModel,
        sel.decals,
      );
    }
    this.selectItem(sel.uid);
    this.studio?.frameStage();
    this.commitHistory();
    return trs.length + 1;
  }

  circularRepeat(opts: CircularRepeatOptions): number {
    const sel = this.getSelectedItem();
    if (!sel) return 0;
    const trs = computeCircularRepeatTransforms(sel.transform, opts);
    if (trs.length === 0) return 0;
    sel.transform = trs[0];
    this.studio?.updateItemTransform(sel.uid, trs[0]);
    for (let i = 1; i < trs.length; i++) {
      this.addModelItem(
        sel.modelId,
        { ...sel.params },
        trs[i],
        false,
        sel.artworks,
        sel.materialOverrides,
        false,
        sel.embeddedModel,
        sel.decals,
      );
    }
    this.selectItem(sel.uid);
    this.studio?.frameStage();
    this.commitHistory();
    return trs.length;
  }

  copyMaterialsToAll(): number {
    const sel = this.getSelectedItem();
    if (!sel) return 0;
    let count = 0;
    for (let i = 0; i < this.sceneItems.length; i++) {
      const dst = this.sceneItems[i];
      if (dst.uid === sel.uid || dst.modelId !== sel.modelId) continue;
      this.sceneItems[i] = copyMaterialsBetweenItems(sel, dst);
      this.buildSceneItem(this.sceneItems[i]);
      count++;
    }
    if (count > 0) {
      this.publishState();
      this.commitHistory();
    }
    return count;
  }

  exportSvg(): void {
    const exp = this.getSelectedResult()?.svgExport;
    if (!exp) return;
    downloadBlob(new Blob([exp.content], { type: 'image/svg+xml;charset=utf-8' }), exp.filename);
    this.toast(`Exported vector die-cut: ${exp.filename}`, 'ok');
  }

  async exportGlb(): Promise<void> {
    const grp = this.studio?.getActiveModelGroup();
    if (!grp) return;
    const buf = await exportModelToGlb(grp);
    downloadBlob(new Blob([buf], { type: 'model/gltf-binary' }), 'openmockup-scene.glb');
    this.toast('Exported scene as .GLB', 'ok');
  }

  exportObj(): void {
    const grp = this.studio?.getActiveModelGroup();
    if (!grp) return;
    downloadSceneAsObj(grp, 'openmockup-scene.obj');
    this.toast('Exported scene as .OBJ', 'ok');
  }

  exportStl(): void {
    const grp = this.studio?.getActiveModelGroup();
    if (!grp) return;
    downloadSceneAsStl(grp, 'openmockup-scene.stl');
    this.toast('Exported scene as .STL', 'ok');
  }

  // ---------------------------------------------------------------------------
  // Project Save / Open (.openmockup.json)
  // ---------------------------------------------------------------------------
  saveProject(): void {
    if (!this.studio) return;
    const camState = this.studio.getCameraState();
    const project = buildProjectFile(
      this.sceneItems,
      this.selectedUid,
      studioStore.state.light,
      camState.position,
      camState.target,
      camState,
      this.snapshots,
    );
    const filename = downloadProjectFile(project);
    this.toast(`Saved project: ${filename}`, 'ok');
  }

  async openProjectFile(file: File): Promise<void> {
    try {
      const proj = await parseProjectFile(file);
      const statusMsg = `Opened "${file.name}" (${proj.sceneItems.length} node${proj.sceneItems.length === 1 ? '' : 's'})`;

      const preloadPromises: Promise<unknown>[] = [];
      for (const it of proj.sceneItems) {
        for (const art of Object.values(it.artworks ?? {})) {
          if (art.dataUrl) preloadPromises.push(preloadArtworkTexture(art.dataUrl));
        }
        for (const ov of Object.values(it.materialOverrides ?? {})) {
          if (ov.bumpDataUrl) preloadPromises.push(preloadArtworkTexture(ov.bumpDataUrl));
        }
        for (const dec of it.decals ?? []) {
          if (dec.dataUrl) preloadPromises.push(preloadArtworkTexture(dec.dataUrl));
        }
        if (it.embeddedModel) {
          preloadPromises.push(preloadEmbeddedModel(it.embeddedModel));
        }
      }
      if (preloadPromises.length > 0) await Promise.all(preloadPromises);

      this.snapshots.length = 0;
      if (proj.snapshots) this.snapshots.push(...proj.snapshots);

      this.restoreHistorySnapshot(
        { sceneItems: proj.sceneItems, selectedUid: proj.selectedUid, light: proj.light },
        proj.camera,
      );
      if (!proj.camera && proj.sceneItems.length > 0) {
        this.frameStage();
      }
      this.history.reset(this.captureHistorySnapshot());
      this.syncHistoryMeta();
      this.toast(statusMsg, 'ok');
    } catch (err) {
      this.toast(err instanceof Error ? err.message : 'Failed to open project file', 'warn');
    }
  }

  // ---------------------------------------------------------------------------
  // Mode Transitions, Photo Render & Blender Bridge
  // ---------------------------------------------------------------------------
  onModeChanged(nextMode: StudioMode): void {
    if (this.activeMode === nextMode) return;
    if (this.activeMode === 'photo') {
      this.photoRenderer?.cancel();
      this.gpuPathTracer?.cancel();
    }
    this.activeMode = nextMode;

    if (!this.studio) return;
    const st = studioStore.state;

    if (nextMode === 'preview') {
      this.studio.setPreviewPaused(false);
      this.studio.applyLighting(st.light);
      requestAnimationFrame(() => this.renderBlueprintIfOpen());
    } else if (nextMode === 'photo') {
      this.studio.setPreviewPaused(true);
      studioStore.setState((s) => ({
        ...s,
        photoSettings: { ...s.photoSettings, backdrop: s.light.backdrop, exposure: s.light.exposure },
      }));
      requestAnimationFrame(() => this.startPhotoRender());
    } else {
      this.studio.setPreviewPaused(true);
      studioStore.setState((s) => {
        const nextPhoto = { ...s.photoSettings, backdrop: s.light.backdrop, exposure: s.light.exposure };
        return {
          ...s,
          photoSettings: nextPhoto,
          blenderSettings: syncBlenderFromPhoto(nextPhoto, s.blenderSettings),
          blenderResult: null,
        };
      });
      this.refreshBlenderScript();
    }
  }

  updatePhotoSettings(patch: Partial<PhotoRenderSettings>): void {
    const prev = studioStore.state.photoSettings;
    const next: PhotoRenderSettings = { ...prev, ...patch };
    studioStore.setState((s) => {
      let nextLight = s.light;
      if (patch.backdrop !== undefined && s.light.backdrop !== patch.backdrop) {
        const autoGrid = patch.backdrop !== 'real-scene' && patch.backdrop !== 'transparent';
        nextLight = { ...nextLight, backdrop: patch.backdrop, showGrid: autoGrid };
      }
      if (patch.exposure !== undefined && Math.abs(s.light.exposure - patch.exposure) > 1e-4) {
        nextLight = { ...nextLight, exposure: patch.exposure };
      }
      return {
        ...s,
        photoSettings: next,
        light: nextLight,
        blenderSettings: { ...s.blenderSettings, backdrop: next.backdrop },
      };
    });
    if (patch.dofEnabled !== undefined && this.studio) {
      this.studio.applyCameraState({ dofEnabled: patch.dofEnabled });
      liveCameraStore.setState(() => this.studio!.getCameraState());
    }
    this.studio?.applyLighting(studioStore.state.light);
    this.schedulePhotoRender();
  }

  schedulePhotoRender(): void {
    if (this.activeMode !== 'photo') return;
    clearTimeout(this.photoDebounce);
    this.photoDebounce = window.setTimeout(() => this.startPhotoRender(), 120);
  }

  startPhotoRender(): void {
    if (!this.studio || !this.photoRenderer) return;
    this.photoRenderer.cancel();
    this.gpuPathTracer?.cancel();

    const group = this.studio.getActiveModelGroup();
    const visibleCount = this.sceneItems.filter((i) => i.visible).length;
    if (!group || visibleCount === 0) {
      studioStore.setState((s) => ({
        ...s,
        photoProgress: null,
        photoStatusText:
          this.sceneItems.length === 0
            ? 'Empty scene — add at least one shape in Preview before rendering.'
            : 'All scene objects are currently hidden — unhide at least one object in Tree.',
      }));
      return;
    }

    const { photoSettings, light } = studioStore.state;
    const isPathTracer = photoSettings.engine === 'pathtracer' && this.gpuPathTracer !== null;
    studioStore.setState((s) => ({
      ...s,
      photoStatusText: isPathTracer
        ? `Building GPU BVH Path Tracer (${visibleCount} nodes · ${photoSettings.samples} spp · ${photoSettings.ptBounces} bounces)...`
        : `Initializing HD Studio Render (${visibleCount} nodes · ${photoSettings.samples} spp)...`,
    }));

    const frameW = Math.max(320, this.photoFrameEl?.clientWidth || 1000);
    const frameH = Math.max(240, this.photoFrameEl?.clientHeight || 680);

    const onProg = (prog: import('../render/photoRenderer').PhotoRenderProgress) => {
      const pct = Math.min(100, Math.round((prog.sample / Math.max(1, prog.totalSamples)) * 100));
      const sec = (prog.elapsedMs / 1000).toFixed(2);
      const engTag = prog.engine === 'pathtracer' ? 'GPU PathTrace' : 'Studio HD';
      const tag = `${engTag} · ${prog.width}×${prog.height} · ${photoSettings.toneMapping.toUpperCase()} · ${photoSettings.backdrop}`;
      studioStore.setState((s) => ({
        ...s,
        photoProgress: prog,
        photoStatusText: prog.phaseLabel
          ? `${prog.phaseLabel} · ${prog.width}×${prog.height}`
          : prog.done
            ? `Converged ${prog.sample}/${prog.totalSamples} spp · ${tag} · ${sec}s`
            : `Rendering ${prog.sample}/${prog.totalSamples} spp (${pct}%) · ${tag} · ${sec}s`,
      }));
    };

    if (isPathTracer && this.gpuPathTracer) {
      this.gpuPathTracer.renderProgressive(
        group,
        this.studio.camera,
        this.studio.controls.target,
        light,
        photoSettings,
        frameW,
        frameH,
        onProg,
      );
    } else {
      this.photoRenderer.renderProgressive(
        group,
        this.studio.scene,
        this.studio.camera,
        this.studio.controls.target,
        light,
        photoSettings,
        frameW,
        frameH,
        onProg,
      );
    }
  }

  downloadPhotoPng(): void {
    if (!this.photoRenderer) return;
    const sel = this.getSelectedItem();
    const safeId = (
      this.sceneItems.length > 1 ? `scene-${this.sceneItems.length}objs` : sel?.modelId || 'studio'
    ).replace(/[^a-z0-9-_]/gi, '_');
    downloadDataUrl(
      this.photoRenderer.toPngDataUrl(),
      `studio-render-${safeId}-${studioStore.state.photoSettings.backdrop}.png`,
    );
  }

  updateBlenderSettings(patch: Partial<BlenderRenderSettings>): void {
    studioStore.setState((s) => {
      const next = { ...s.blenderSettings, ...patch };
      let nextLight = s.light;
      let nextPhoto = s.photoSettings;
      if (patch.backdrop !== undefined && s.light.backdrop !== patch.backdrop) {
        const autoGrid = patch.backdrop !== 'real-scene' && patch.backdrop !== 'transparent';
        nextLight = { ...nextLight, backdrop: patch.backdrop, showGrid: autoGrid };
        nextPhoto = { ...nextPhoto, backdrop: patch.backdrop };
      }
      return { ...s, blenderSettings: next, light: nextLight, photoSettings: nextPhoto };
    });
    this.studio?.applyLighting(studioStore.state.light);
    this.refreshBlenderScript();
  }

  private buildBlenderDesc() {
    if (!this.studio) return null;
    const group = this.studio.getActiveModelGroup();
    const visibleItems = this.sceneItems.filter((i) => i.visible);
    if (!group || visibleItems.length === 0) return null;
    const sel = (this.getSelectedItem()?.visible ? this.getSelectedItem() : visibleItems[0]) ?? visibleItems[0];
    const spec = sel ? getModelById(sel.modelId) : ALL_MODELS[0];
    const sceneLabel =
      visibleItems.length > 1 ? `Multi-Object Studio Scene (${visibleItems.length} nodes)` : spec.name;
    const sceneId = visibleItems.length > 1 ? `studio-scene-${visibleItems.length}objs` : spec.id;
    return buildBlenderDescriptor(
      sceneId,
      sceneLabel,
      sel ? sel.params : {},
      group,
      this.studio.camera,
      this.studio.controls.target,
      studioStore.state.light,
      studioStore.state.blenderSettings,
      visibleItems,
    );
  }

  refreshBlenderScript(): void {
    const desc = this.buildBlenderDesc();
    if (!desc) {
      studioStore.setState((s) => ({
        ...s,
        blenderSummary: 'Empty scene — return to Preview and add at least one shape first.',
        blenderScriptPreview: '# Empty scene',
      }));
      return;
    }
    const bs = studioStore.state.blenderSettings;
    studioStore.setState((s) => ({
      ...s,
      blenderSummary: `${desc.modelName} · Camera FOV ${this.studio?.camera.fov ?? 34}° · ${bs.engine} ${bs.samples} spp (${bs.width}×${bs.height})`,
      blenderScriptPreview: generateBlenderPythonScript(desc),
    }));
  }

  async invokeLocalBlender(mode: BlenderBridgeMode): Promise<BlenderRenderResponse> {
    const group = this.studio?.getActiveModelGroup();
    const desc = this.buildBlenderDesc();
    if (!group || !desc) {
      const emptyRes: BlenderRenderResponse = {
        ok: false,
        mode,
        exportDir: '',
        error: 'Empty scene — add at least one shape in Preview first.',
      };
      studioStore.setState((s) => ({ ...s, blenderResult: emptyRes }));
      return emptyRes;
    }
    const res = await invokeLocalBlenderBridge(group, desc, mode);
    studioStore.setState((s) => ({ ...s, blenderResult: res }));
    return res;
  }

  async downloadBlenderZip(): Promise<void> {
    const group = this.studio?.getActiveModelGroup();
    const desc = this.buildBlenderDesc();
    if (!group || !desc) return;
    const info = await downloadBlenderProjectZip(group, desc);
    this.toast(
      `Downloaded ${info.filename} (GLB ${(info.glbBytes / 1024).toFixed(0)} KB · ZIP ${(info.zipBytes / 1024).toFixed(0)} KB)`,
      'ok',
    );
  }

  // ---------------------------------------------------------------------------
  // Script Runner & Batch Render Job Queue
  // ---------------------------------------------------------------------------
  setScriptCode(code: string): void {
    studioStore.setState((s) => ({ ...s, scriptCode: code }));
  }

  runScript(code: string): void {
    const logs: string[] = [];
    const logFn = (...args: unknown[]) => {
      logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
    };

    const ctx = {
      clear: () => this.clearScene(true),
      add: (modelId: string, p?: ParamMap, tr?: Partial<NodeTransform>) =>
        this.addModelItem(modelId, p, tr, false).uid,
      addLight: (kind: 'omni' | 'spot' | 'area', p?: ParamMap, tr?: Partial<NodeTransform>) =>
        this.addModelItem(`light-${kind}`, p, tr, false).uid,
      select: (uidOrIdx: string | number) => {
        if (typeof uidOrIdx === 'number') {
          const it = this.sceneItems[uidOrIdx];
          if (it) this.selectItem(it.uid);
        } else {
          this.selectItem(uidOrIdx);
        }
      },
      setParam: (key: string, val: string | number | boolean) => this.updateSelectedParam(key, val, false),
      setTransform: (patch: Partial<NodeTransform>) => {
        if (this.selectedUid) this.updateTransform(this.selectedUid, patch, true);
      },
      setLight: (patch: Partial<StudioLightParams>) => this.updateLight(patch, true),
      setCamera: (pos: [number, number, number], tgt: [number, number, number], fov?: number) => {
        this.updateCamera({ position: pos, target: tgt, ...(fov ? { fov } : {}) });
      },
      frame: () => this.frameStage(),
      putAllOnFloor: () => this.putAllOnFloor(),
      circularRepeat: (count: number, radius: number, faceCenter = true) => {
        this.circularRepeat({ count, radius, startAngleDeg: 0, arcAngleDeg: 360, faceCenter });
      },
      snapshot: (name?: string) => this.captureSnapshot(name),
      queueRender: (name: string, opts?: { backdrop?: StudioBackdropId; samples?: number }) => {
        this.addRenderJob(name, liveCameraStore.state, opts?.backdrop ?? studioStore.state.light.backdrop, opts?.samples ?? 24);
      },
      log: logFn,
    };

    try {
      const fn = new Function('studio', code);
      fn(ctx);
      if (logs.length === 0) logs.push('Script executed successfully (no log output).');
      studioStore.setState((s) => ({ ...s, scriptLogs: logs }));
      this.toast('Script completed', 'ok');
    } catch (err) {
      logs.push(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
      studioStore.setState((s) => ({ ...s, scriptLogs: logs }));
      this.toast('Script threw an error — check console output', 'warn');
    }
  }

  addRenderJob(
    name: string,
    camera: CameraState,
    backdrop: StudioBackdropId,
    samples = 24,
    width = 1280,
    height = 720,
  ): void {
    const job: RenderQueueJob = {
      id: `job-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      name,
      camera: { ...camera, position: [...camera.position], target: [...camera.target] },
      backdrop,
      width,
      height,
      samples,
      status: 'queued',
      progress: 0,
    };
    studioStore.setState((s) => ({ ...s, renderJobs: [...s.renderJobs, job] }));
  }

  queueCurrentView(samples = 24, width = 1280, height = 720): void {
    const count = studioStore.state.renderJobs.length + 1;
    this.addRenderJob(
      `Camera_View_${String(count).padStart(2, '0')}`,
      this.studio ? this.studio.getCameraState() : liveCameraStore.state,
      studioStore.state.light.backdrop,
      samples,
      width,
      height,
    );
    this.toast(`Queued Camera_View_${String(count).padStart(2, '0')}`, 'ok');
  }

  queueAllSnapshots(samples = 24): number {
    let added = 0;
    for (const snap of this.snapshots) {
      this.addRenderJob(snap.name, snap.camera, snap.light.backdrop, samples);
      added++;
    }
    if (added > 0) this.toast(`Queued ${added} snapshot(s) for batch render`, 'ok');
    return added;
  }

  queueTurntable8(samples = 24): void {
    const cam = this.studio ? this.studio.getCameraState() : liveCameraStore.state;
    const dx = cam.position[0] - cam.target[0];
    const dz = cam.position[2] - cam.target[2];
    const r = Math.max(18, Math.hypot(dx, dz));
    const y = Math.max(8, cam.position[1]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.addRenderJob(
        `Turntable_${String(i * 45).padStart(3, '0')}deg`,
        {
          ...cam,
          position: [cam.target[0] + Math.sin(a) * r, y, cam.target[2] + Math.cos(a) * r],
          target: [...cam.target],
        },
        studioStore.state.light.backdrop,
        samples,
      );
    }
    this.toast('Queued 8-angle 360° turntable', 'ok');
  }

  deleteRenderJob(jobId: string): void {
    studioStore.setState((s) => ({
      ...s,
      renderJobs: s.renderJobs.filter((j) => j.id !== jobId),
    }));
  }

  clearRenderJobs(): void {
    studioStore.setState((s) => ({ ...s, renderJobs: [] }));
  }

  async runRenderQueue(): Promise<void> {
    if (!this.studio || !this.photoRenderer || studioStore.state.queueRunning) return;
    const grp = this.studio.getActiveModelGroup();
    if (!grp) {
      this.toast('Empty scene — add a model before running render queue', 'warn');
      return;
    }

    studioStore.setState((s) => ({ ...s, queueRunning: true }));
    const savedCam = this.studio.getCameraState();
    const wasPaused = this.activeMode !== 'preview';
    this.studio.setPreviewPaused(true);

    try {
      const snapshotJobs = studioStore.state.renderJobs.filter((j) => j.status !== 'done');
      for (const job of snapshotJobs) {
        studioStore.setState((s) => ({
          ...s,
          renderJobs: s.renderJobs.map((j) => (j.id === job.id ? { ...j, status: 'rendering', progress: 2 } : j)),
        }));
        try {
          this.studio.applyCameraState(job.camera);
          const jobPhotoSettings: PhotoRenderSettings = {
            ...studioStore.state.photoSettings,
            backdrop: job.backdrop,
            samples: job.samples,
            resolution: job.width >= 1920 ? '1920x1080' : 'viewport',
          };
          const png = await this.photoRenderer.renderToPngPromise(
            grp,
            this.studio.scene,
            this.studio.camera,
            this.studio.controls.target,
            { ...studioStore.state.light, backdrop: job.backdrop },
            jobPhotoSettings,
            job.width,
            job.height,
            (p) => {
              const pct = Math.min(100, Math.round((p.sample / p.totalSamples) * 100));
              studioStore.setState((s) => ({
                ...s,
                renderJobs: s.renderJobs.map((j) => (j.id === job.id ? { ...j, progress: pct } : j)),
              }));
            },
          );
          studioStore.setState((s) => ({
            ...s,
            renderJobs: s.renderJobs.map((j) =>
              j.id === job.id ? { ...j, status: 'done', progress: 100, resultDataUrl: png } : j,
            ),
          }));
        } catch (err) {
          studioStore.setState((s) => ({
            ...s,
            renderJobs: s.renderJobs.map((j) =>
              j.id === job.id
                ? { ...j, status: 'error', error: err instanceof Error ? err.message : String(err) }
                : j,
            ),
          }));
        }
      }
      this.toast('Batch render queue finished', 'ok');
    } finally {
      this.studio.applyCameraState(savedCam);
      this.studio.setPreviewPaused(wasPaused);
      studioStore.setState((s) => ({ ...s, queueRunning: false }));
    }
  }

  async downloadAllDoneJobsZip(): Promise<void> {
    const done = studioStore.state.renderJobs.filter((j) => j.status === 'done' && j.resultDataUrl);
    if (done.length === 0) return;
    const files: { name: string; data: Uint8Array }[] = [];
    for (const j of done) {
      const b64 = j.resultDataUrl!.split(',')[1] || '';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const safe = j.name.replace(/[^a-z0-9-_]/gi, '_');
      files.push({ name: `${safe}.png`, data: bytes });
    }
    const zipBlob = createZipBlob(files);
    downloadBlob(zipBlob, `openmockup-batch-renders-${done.length}.zip`);
    this.toast(`Downloaded ${done.length} renders as ZIP`, 'ok');
  }

  // ---------------------------------------------------------------------------
  // Remote Control / MCP Bridge Execution APIs
  // ---------------------------------------------------------------------------
  getRemoteSceneState() {
    return {
      mode: this.activeMode,
      selectedUid: this.selectedUid,
      camera: this.studio ? this.studio.getCameraState() : liveCameraStore.state,
      light: { ...studioStore.state.light },
      sceneItems: this.sceneItems.map((it) => ({
        uid: it.uid,
        name: it.name,
        modelId: it.modelId,
        visible: it.visible,
        castFloorShadow: it.castFloorShadow !== false,
        transform: { ...it.transform },
        params: { ...it.params },
        artworkKeys: Object.keys(it.artworks ?? {}),
        artworkSlots: getArtworkSlotsForModel(it.modelId, it.params, it.embeddedModel).map((s) => ({
          key: s.key,
          label: s.label,
        })),
      })),
    };
  }

  updateObjectParams(uid: string, patch: ParamMap, reframe = false): void {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) throw new Error(`Object not found: ${uid}`);
    const prev = { ...item.params };
    item.params = this.applyDimensionCurveAdaptation(prev, { ...prev, ...patch });
    this.buildSceneItem(item);
    this.applyLegacyPoseParams(uid, patch);
    if (reframe) this.studio?.frameStage();
    this.publishState();
    this.commitHistory(`param:${uid}`);
  }

  async setArtworkFromDataUrl(
    uid: string,
    slotKey: string,
    dataUrl: string,
    filename = 'artwork.png',
  ): Promise<ItemArtworkEntry> {
    const item = this.sceneItems.find((i) => i.uid === uid);
    if (!item) throw new Error(`Object not found: ${uid}`);
    const slotDef = getArtworkSlotsForModel(item.modelId, item.params, item.embeddedModel).find((s) => s.key === slotKey);
    if (!slotDef) {
      const valid = getArtworkSlotsForModel(item.modelId, item.params, item.embeddedModel).map((s) => s.key).join(', ');
      throw new Error(`Invalid slotKey "${slotKey}" for ${item.modelId}. Available slots: ${valid || 'none'}`);
    }

    const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth || 1024, height: img.naturalHeight || 1024 });
      img.onerror = () => reject(new Error(`Failed to decode artwork image "${filename}"`));
      img.src = dataUrl;
    });

    await preloadArtworkTexture(dataUrl);
    const live = this.sceneItems.find((i) => i.uid === uid);
    if (!live) throw new Error(`Object removed: ${uid}`);
    const entry: ItemArtworkEntry = { dataUrl, filename, width: dims.width, height: dims.height };
    live.artworks = { ...live.artworks, [slotKey]: entry };
    if (slotDef.autoEnableParams) {
      live.params = { ...live.params, ...slotDef.autoEnableParams };
    }
    this.buildSceneItem(live);
    this.publishState();
    this.commitHistory();
    return entry;
  }

  captureViewportPngBase64(): { pngBase64: string; width: number; height: number } {
    if (!this.studio) throw new Error('3D viewport not mounted');
    return this.studio.captureViewportPngBase64();
  }

  async renderPhotoPngBase64(
    opts: Partial<PhotoRenderSettings> = {},
  ): Promise<{ pngBase64: string; width: number; height: number; elapsedMs: number }> {
    if (!this.studio || !this.photoRenderer) {
      throw new Error('Photo renderer not mounted');
    }
    const grp = this.studio.getActiveModelGroup();
    if (!grp) throw new Error('Empty scene — add at least one model before rendering');

    const t0 = performance.now();
    const curLight = studioStore.state.light;
    const settings: PhotoRenderSettings = {
      ...studioStore.state.photoSettings,
      engine: 'studio',
      backdrop: opts.backdrop ?? curLight.backdrop,
      samples: opts.samples ?? 32,
      ...opts,
    };
    const vpW = Math.max(640, this.studio.renderer.domElement.clientWidth || 1280);
    const vpH = Math.max(480, this.studio.renderer.domElement.clientHeight || 720);
    const wasPaused = this.activeMode !== 'preview';
    this.studio.setPreviewPaused(true);

    let outW = vpW;
    let outH = vpH;
    try {
      const dataUrl = await this.photoRenderer.renderToPngPromise(
        grp,
        this.studio.scene,
        this.studio.camera,
        this.studio.controls.target,
        { ...curLight, backdrop: settings.backdrop },
        settings,
        vpW,
        vpH,
        (prog) => {
          outW = prog.width;
          outH = prog.height;
        },
      );
      const comma = dataUrl.indexOf(',');
      return {
        pngBase64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
        width: outW,
        height: outH,
        elapsedMs: Math.round(performance.now() - t0),
      };
    } finally {
      this.studio.setPreviewPaused(wasPaused);
    }
  }

  async exportGlbBase64(): Promise<{ glbBase64: string; bytes: number }> {
    const grp = this.studio?.getActiveModelGroup();
    if (!grp) throw new Error('Empty scene — add at least one model before exporting GLB');
    const buf = await exportModelToGlb(grp);
    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return { glbBase64: btoa(bin), bytes: bytes.length };
  }

  // ---------------------------------------------------------------------------
  // E2E / Console Debug Helpers (compatible with previous hooks)
  // ---------------------------------------------------------------------------
  private installDebugHelpers(): void {
    const win = window as unknown as Record<string, unknown>;
    win.__STUDIO_SELECT__ = (id: string) => this.replaceSelectedModel(id);
    win.__STUDIO_ADD__ = (id: string) => this.addModelItem(id, undefined, undefined, true);
    win.__STUDIO_MODE__ = (mode: StudioMode) => this.routerHooks?.setMode(mode);
    win.__STUDIO_TAB__ = (tab: RightPanelTab) => this.routerHooks?.setRightTab(tab);
    win.__STUDIO_LEFT_TAB__ = (tab: LeftPanelTab) => this.routerHooks?.setLeftTab(tab);
    win.__STUDIO_DOCK__ = (open: boolean) => this.setBottomDockOpen(open);
    win.__STUDIO_MODAL__ = (tab: StudioModalTab) => this.routerHooks?.openModal(tab);
    win.__STUDIO_COMBO__ = () => this.loadStudioDemoCombo();
    win.__STUDIO_CLEAR__ = () => this.clearScene(true);
    win.__STUDIO_UNDO__ = () => this.undo();
    win.__STUDIO_REDO__ = () => this.redo();
    win.__STUDIO_SNAP__ = (name?: string) => this.captureSnapshot(name);
    win.__STUDIO_STATE__ = () => {
      const sel = this.getSelectedItem();
      const st = studioStore.state;
      return {
        itemCount: this.sceneItems.length,
        lightCount: this.sceneItems.filter((i) => isLightModelId(i.modelId)).length,
        snapshotCount: this.snapshots.length,
        selectedUid: this.selectedUid,
        selectedName: sel?.name ?? null,
        selectedModelId: sel?.modelId ?? null,
        selectedParams: sel ? { ...sel.params } : null,
        selectedArtworkKeys: sel ? Object.keys(sel.artworks) : [],
        selectedOverrideKeys: sel ? Object.keys(sel.materialOverrides) : [],
        selectedDecalCount: sel?.decals?.length ?? 0,
        embeddedFilename: sel?.embeddedModel?.filename ?? null,
        cameraState: liveCameraStore.state,
        canUndo: st.canUndo,
        canRedo: st.canRedo,
      };
    };
  }
}

export const studioController = new StudioControllerImpl();
