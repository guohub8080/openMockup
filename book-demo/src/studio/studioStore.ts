/**
 * Fine-grained Reactive State Layer powered by `@tanstack/react-store`.
 *
 * Three isolated stores ensure 60fps 3D Gizmo dragging and OrbitControls camera
 * motion NEVER trigger React tree re-renders in unrelated panels:
 *  - `studioStore`        -> Scene items, selection, lighting, UI dock layout, modals, render queue
 *  - `liveTransformStore` -> 60fps live XYZ/Rot/Scale of the active selection (subscribed only by Transform & StatusBar)
 *  - `liveCameraStore`    -> Throttled live CameraState (subscribed only by Left Camera panel)
 */
import { createStore } from '@tanstack/react-store';
import { DEFAULT_LIGHT_PARAMS, StudioBackdropId, StudioLightParams } from '../book/types';
import { ModelMetric } from '../models/types';
import {
  BlenderRenderResponse,
  BlenderRenderSettings,
  DEFAULT_BLENDER_SETTINGS,
} from '../render/blenderBridge';
import {
  DEFAULT_PHOTO_RENDER_SETTINGS,
  PhotoRenderProgress,
  PhotoRenderSettings,
} from '../render/photoRenderer';
import {
  CameraState,
  GizmoMode,
  NodeTransform,
  SceneItemState,
  SceneSnapshotCard,
} from '../scene/sceneTypes';

export type StudioMode = 'preview' | 'photo' | 'blender';
export type RibbonTabId = 'home' | 'appearance' | 'studio' | 'tools' | 'render';
export type BottomShelfTab = 'assets' | 'blueprint' | 'snapshots';
export type TopRightPaneTab = 'outliner' | 'assets' | 'snapshots';
export type LeftPanelTab = 'shapes' | 'tree' | 'snapshots';
export type RightPanelTab =
  | 'shape'
  | 'materials'
  | 'decals'
  | 'transform'
  | 'tools'
  | 'lighting'
  | 'shadow'
  | 'scene'
  | 'camera';
export type StudioModalTab = 'images' | 'script' | 'jobs' | 'mcp';

export interface RemoteCommandLogItem {
  id: string;
  tool: string;
  ok: boolean;
  elapsedMs: number;
  at: string;
  error?: string;
}
export type StudioTheme = 'light' | 'dark';
export type StudioLang = 'zh' | 'en';

function readInitialLang(): StudioLang {
  try {
    const saved = window.localStorage.getItem('openmockup-lang');
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'zh';
}

export interface RenderQueueJob {
  id: string;
  name: string;
  camera: CameraState;
  backdrop: StudioBackdropId;
  width: number;
  height: number;
  samples: number;
  status: 'queued' | 'rendering' | 'done' | 'error';
  progress: number;
  resultDataUrl?: string;
  error?: string;
}

export interface StudioState {
  sceneItems: SceneItemState[];
  selectedUid: string | null;
  multiSelectedUids: string[];
  light: StudioLightParams;
  customHdriLabel: string;
  snapshots: SceneSnapshotCard[];
  gizmoMode: GizmoMode;

  ribbonTab: RibbonTabId;
  ribbonCollapsed: boolean;
  bottomTab: BottomShelfTab;
  topRightTab: TopRightPaneTab;
  toolShelfOpen: boolean;
  outlinerHeight: number;
  leftDockOpen: boolean;
  rightDockOpen: boolean;
  bottomDockOpen: boolean;
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  theme: StudioTheme;
  lang: StudioLang;
  decalPickActive: boolean;

  hasSvg: boolean;
  hasBlueprint: boolean;
  isBookBlueprint: boolean;
  totalTriangles: number;
  selectedMetrics: ModelMetric[];

  canUndo: boolean;
  canRedo: boolean;
  undoSteps: number;
  redoSteps: number;

  statusToast: { text: string; kind: 'info' | 'ok' | 'warn'; id: number } | null;

  photoSettings: PhotoRenderSettings;
  photoProgress: PhotoRenderProgress | null;
  photoStatusText: string;

  blenderSettings: BlenderRenderSettings;
  blenderResult: BlenderRenderResponse | null;
  blenderScriptPreview: string;
  blenderSummary: string;

  renderJobs: RenderQueueJob[];
  queueRunning: boolean;

  scriptCode: string;
  scriptLogs: string[];

  remoteConnected: boolean;
  remoteClientId: string;
  remoteBridgeUrl: string;
  remoteLogs: RemoteCommandLogItem[];

  /** Monotonic revision incremented when geometry/materials rebuild */
  sceneRevision: number;
}

export const DEFAULT_SCRIPT_CODE = `// openMockup JS Automation — Product Trio + Studio Softbox + Snapshot
studio.clear();
studio.add('book-hardcover', { preset: 'Manual', splitCount: 3, frontCoverAngle: 118, liftedPagesAngle: 98, floatingPageAngle: 52 }, { x: -12, y: 0, z: 2, ry: 18 });
studio.add('media-mug-cup', {}, { x: 8, y: 0, z: -6, ry: -28 });
studio.add('dieline-box', {}, { x: 18, y: 0, z: 6, ry: 22 });
studio.addLight('area', { color: '#fff3e2', intensity: 16, width: 16, height: 12 }, { x: -24, y: 24, z: 16, rx: -34, ry: -48 });
studio.putAllOnFloor();
studio.frame();
studio.snapshot('Scripted Hero Composition');
studio.log('Built 3 products + Softbox Area Light and saved snapshot.');`;

export const studioStore = createStore<StudioState>({
  sceneItems: [],
  selectedUid: null,
  multiSelectedUids: [],
  light: { ...DEFAULT_LIGHT_PARAMS },
  customHdriLabel: '',
  snapshots: [],
  gizmoMode: 'off',

  ribbonTab: 'home',
  ribbonCollapsed: false,
  bottomTab: 'blueprint',
  topRightTab: 'outliner',
  toolShelfOpen: true,
  outlinerHeight: 256,
  leftDockOpen: true,
  rightDockOpen: true,
  bottomDockOpen: false,
  leftWidth: 274,
  rightWidth: 332,
  bottomHeight: 256,
  theme: 'dark',
  lang: readInitialLang(),
  decalPickActive: false,

  hasSvg: false,
  hasBlueprint: false,
  isBookBlueprint: false,
  totalTriangles: 0,
  selectedMetrics: [],

  canUndo: false,
  canRedo: false,
  undoSteps: 0,
  redoSteps: 0,

  statusToast: null,

  photoSettings: { ...DEFAULT_PHOTO_RENDER_SETTINGS },
  photoProgress: null,
  photoStatusText: 'Ready to render',

  blenderSettings: { ...DEFAULT_BLENDER_SETTINGS },
  blenderResult: null,
  blenderScriptPreview: '# Syncing studio scene...',
  blenderSummary: 'Syncing composed 3D scene, camera FOV, custom lights & AgX grading',

  renderJobs: [],
  queueRunning: false,

  scriptCode: DEFAULT_SCRIPT_CODE,
  scriptLogs: ['// Ready — press Run Script or load an openMockup automation preset.'],

  remoteConnected: false,
  remoteClientId: '',
  remoteBridgeUrl: '',
  remoteLogs: [],

  sceneRevision: 0,
});

export interface LiveTransformState {
  uid: string | null;
  transform: NodeTransform | null;
}

export const liveTransformStore = createStore<LiveTransformState>({
  uid: null,
  transform: null,
});

export const liveCameraStore = createStore<CameraState>({
  projection: 'perspective',
  fov: 34,
  position: [16, 26, 36],
  target: [0, 1.5, 0],
  dofEnabled: false,
  focusDistance: 35,
  fStop: 4.0,
});
