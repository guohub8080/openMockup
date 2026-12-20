/**
 * Browser-side Live Remote Control & MCP Bridge Client.
 *
 * Connects automatically to the local openMockup server SSE stream (`/api/remote/events`),
 * dispatches incoming MCP / HTTP REST commands directly onto `studioController` (live 3D WebGL),
 * and posts execution results (including rendered PNG / GLB buffers) back to `/api/remote/result`.
 */
import type { StudioLightParams } from '../book/types';
import { ALL_MODELS } from '../models/registry';
import type { ParamMap } from '../models/types';
import type { PhotoRenderSettings } from '../render/photoRenderer';
import { getArtworkSlotsForModel } from '../scene/artworkManager';
import type { NodeTransform, SlotMaterialOverride } from '../scene/sceneTypes';
import type { CameraAxisView } from '../scene/studio';
import { studioController } from './studioController';
import { studioStore } from './studioStore';

interface IncomingRemoteCommand {
  id: string;
  tool: string;
  args?: Record<string, unknown>;
  mirror?: boolean;
}

let activeSource: EventSource | null = null;
let currentBridgeUrl = '';
let currentClientId = '';
let started = false;
let lastStatePostAt = 0;

function reportClientState(bridgeUrl: string, clientId: string, force = false): void {
  if (!bridgeUrl || !clientId || typeof document === 'undefined') return;
  const now = Date.now();
  if (!force && now - lastStatePostAt < 800) return;
  lastStatePostAt = now;
  void fetch(`${bridgeUrl}/api/remote/client-state`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clientId,
      visible: document.visibilityState === 'visible',
      focused: typeof document.hasFocus === 'function' ? document.hasFocus() : true,
    }),
  }).catch(() => {});
}

const BRIDGE_STORAGE_KEY = 'openmockup-bridge-url';
export const DEFAULT_LOCAL_BRIDGE_URL = 'http://127.0.0.1:17321';

function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

function normalizeBridgeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function readQueryBridgeParam(): string | null {
  try {
    const topParam = new URLSearchParams(window.location.search).get('bridge');
    if (topParam && /^https?:\/\//i.test(topParam.trim())) {
      return normalizeBridgeUrl(topParam);
    }
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const hashParam = new URLSearchParams(hash.slice(qIdx + 1)).get('bridge');
      if (hashParam && /^https?:\/\//i.test(hashParam.trim())) {
        return normalizeBridgeUrl(hashParam);
      }
    }
  } catch {
    // ignore malformed URL params
  }
  return null;
}

export function getDefaultBridgeUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_LOCAL_BRIDGE_URL;
  return isLocalHostname(window.location.hostname) ? window.location.origin : DEFAULT_LOCAL_BRIDGE_URL;
}

function resolveInitialBridgeConfig(): { url: string; explicit: boolean } {
  const fromQuery = readQueryBridgeParam();
  if (fromQuery) {
    try {
      window.localStorage.setItem(BRIDGE_STORAGE_KEY, fromQuery);
    } catch {
      // ignore storage restrictions
    }
    return { url: fromQuery, explicit: true };
  }
  try {
    const saved = window.localStorage.getItem(BRIDGE_STORAGE_KEY);
    if (saved && /^https?:\/\//i.test(saved.trim())) {
      return { url: normalizeBridgeUrl(saved), explicit: true };
    }
  } catch {
    // ignore storage restrictions
  }
  return { url: getDefaultBridgeUrl(), explicit: false };
}

function resolveTargetUid(args: Record<string, unknown>): string {
  if (typeof args.uid === 'string' && args.uid.trim()) {
    return args.uid.trim();
  }
  const sel = studioStore.state.selectedUid;
  if (sel) return sel;
  const first = studioStore.state.sceneItems[0]?.uid;
  if (first) return first;
  throw new Error('Scene has no objects. Call add_object first.');
}

async function dispatchRemoteTool(tool: string, rawArgs: Record<string, unknown> = {}): Promise<unknown> {
  const args = rawArgs ?? {};

  switch (tool) {
    case 'get_scene_state':
      return studioController.getRemoteSceneState();

    case 'list_models': {
      const cat = typeof args.category === 'string' ? args.category.trim() : '';
      const filtered = cat ? ALL_MODELS.filter((m) => m.category === cat) : ALL_MODELS;
      return {
        count: filtered.length,
        models: filtered.map((m) => {
          const defParams = m.defaultParams();
          return {
            id: m.id,
            category: m.category,
            name: m.name,
            defaultParams: defParams,
            artworkSlots: getArtworkSlotsForModel(m.id, defParams).map((s) => ({
              key: s.key,
              label: s.label,
            })),
          };
        }),
      };
    }

    case 'clear_scene':
      studioController.clearScene(true);
      return { ok: true, sceneCount: 0 };

    case 'add_object': {
      const modelId = String(args.modelId || '').trim();
      if (!modelId || !ALL_MODELS.some((m) => m.id === modelId)) {
        throw new Error(`Unknown modelId "${modelId}". Call list_models to see valid IDs.`);
      }
      const params = args.params && typeof args.params === 'object' ? (args.params as ParamMap) : undefined;
      const transform =
        args.transform && typeof args.transform === 'object'
          ? (args.transform as Partial<NodeTransform>)
          : undefined;
      const standing = Boolean(args.standing);
      const replaceSelected = Boolean(args.replaceSelected);
      const frameAll = args.frameAll !== false;

      let targetUid: string;
      if (replaceSelected && studioStore.state.selectedUid) {
        studioController.spawnShapeVariant(modelId, {
          params,
          standing,
          replaceSelected: true,
        });
        targetUid = studioStore.state.selectedUid!;
        if (transform) {
          studioController.updateTransform(targetUid, transform, true);
        }
      } else {
        const mergedTr = standing ? { rx: -90, ...(transform ?? {}) } : transform;
        const added = studioController.addModelItem(modelId, params, mergedTr, frameAll);
        targetUid = added.uid;
        if (standing || args.putOnFloor) {
          studioController.putItemOnFloor(targetUid, true);
        }
      }

      if (typeof args.castFloorShadow === 'boolean') {
        studioController.setItemFloorShadow(targetUid, args.castFloorShadow);
      }
      if (frameAll) {
        studioController.frameStage();
      }

      const state = studioController.getRemoteSceneState();
      const item = state.sceneItems.find((i) => i.uid === targetUid);
      return { uid: targetUid, item, camera: state.camera };
    }

    case 'select_object': {
      const items = studioStore.state.sceneItems;
      let targetUid: string | null = null;
      if (typeof args.uid === 'string' && args.uid.trim()) {
        targetUid = args.uid.trim();
      } else if (typeof args.index === 'number') {
        targetUid = items[args.index]?.uid ?? null;
      }
      if (!targetUid || !items.some((i) => i.uid === targetUid)) {
        throw new Error(`Object not found for select_object (${JSON.stringify(args)})`);
      }
      studioController.selectItem(targetUid);
      return { selectedUid: targetUid };
    }

    case 'delete_object': {
      const uid = resolveTargetUid(args);
      studioController.deleteItem(uid);
      return { deletedUid: uid, remainingCount: studioStore.state.sceneItems.length };
    }

    case 'update_object_params': {
      const uid = resolveTargetUid(args);
      const patch = args.params && typeof args.params === 'object' ? (args.params as ParamMap) : {};
      const reframe = Boolean(args.reframe);
      studioController.updateObjectParams(uid, patch, reframe);
      const item = studioController.getRemoteSceneState().sceneItems.find((i) => i.uid === uid);
      return { uid, item };
    }

    case 'update_object_transform': {
      const uid = resolveTargetUid(args);
      const patch: Partial<NodeTransform> = {};
      for (const k of ['x', 'y', 'z', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz'] as const) {
        if (typeof args[k] === 'number') patch[k] = args[k] as number;
      }
      if (typeof args.uniformScale === 'boolean') patch.uniformScale = args.uniformScale;
      if (Object.keys(patch).length > 0) {
        studioController.updateTransform(uid, patch, true);
      }
      if (args.putOnFloor) {
        studioController.putItemOnFloor(uid, true);
      }
      const item = studioController.getRemoteSceneState().sceneItems.find((i) => i.uid === uid);
      return { uid, transform: item?.transform };
    }

    case 'set_object_floor_shadow': {
      const uid = resolveTargetUid(args);
      const enabled = Boolean(args.castFloorShadow);
      studioController.setItemFloorShadow(uid, enabled);
      return { uid, castFloorShadow: enabled };
    }

    case 'set_material_artwork': {
      const uid = resolveTargetUid(args);
      const slotKey = String(args.slotKey || '').trim();
      if (!slotKey) throw new Error('slotKey is required');
      if (args.clear) {
        studioController.clearArtwork(uid, slotKey);
        return { uid, slotKey, cleared: true };
      }
      const dataUrl = typeof args.dataUrl === 'string' ? args.dataUrl : '';
      if (!dataUrl) throw new Error('Provide either imagePath (local file) or dataUrl (data:image/...)');
      const filename = typeof args.filename === 'string' && args.filename.trim() ? args.filename.trim() : 'remote-artwork.png';
      const entry = await studioController.setArtworkFromDataUrl(uid, slotKey, dataUrl, filename);
      return { uid, slotKey, filename: entry.filename, width: entry.width, height: entry.height };
    }

    case 'set_material_pbr': {
      const uid = resolveTargetUid(args);
      const slotKey = String(args.slotKey || '').trim();
      if (!slotKey) throw new Error('slotKey is required');
      if (args.reset) {
        studioController.updateMaterialOverride(uid, slotKey, null);
        return { uid, slotKey, reset: true };
      }
      const ov =
        args.override && typeof args.override === 'object'
          ? (args.override as SlotMaterialOverride)
          : {};
      const item = studioStore.state.sceneItems.find((i) => i.uid === uid);
      const prevOv = item?.materialOverrides?.[slotKey] ?? {};
      studioController.updateMaterialOverride(uid, slotKey, { ...prevOv, ...ov });
      return { uid, slotKey, override: { ...prevOv, ...ov } };
    }

    case 'fit_to_images': {
      const uid = resolveTargetUid(args);
      const summary = studioController.fitToImages(uid);
      const item = studioController.getRemoteSceneState().sceneItems.find((i) => i.uid === uid);
      return { uid, summary: summary ?? 'No changes needed', params: item?.params };
    }

    case 'set_lighting': {
      const patch = args.patch && typeof args.patch === 'object' ? (args.patch as Partial<StudioLightParams>) : {};
      studioController.updateLight(patch, true);
      return { light: studioStore.state.light };
    }

    case 'set_camera': {
      if (args.frameAll) {
        studioController.frameStage();
      }
      if (typeof args.preset === 'string') {
        studioController.setCameraPreset(args.preset as 'studio' | 'top' | 'spine' | 'foreEdge');
      }
      if (typeof args.axis === 'string') {
        studioController.snapCameraAxis(args.axis as CameraAxisView);
      }
      const camPatch: {
        position?: [number, number, number];
        target?: [number, number, number];
        fov?: number;
        projection?: 'perspective' | 'orthographic';
      } = {};
      if (Array.isArray(args.position) && args.position.length === 3) {
        camPatch.position = args.position.map(Number) as [number, number, number];
      }
      if (Array.isArray(args.target) && args.target.length === 3) {
        camPatch.target = args.target.map(Number) as [number, number, number];
      }
      if (typeof args.fov === 'number') camPatch.fov = args.fov;
      if (args.projection === 'perspective' || args.projection === 'orthographic') {
        camPatch.projection = args.projection;
      }
      if (Object.keys(camPatch).length > 0) {
        studioController.updateCamera(camPatch);
      }
      if (Array.isArray(args.panDelta) && args.panDelta.length === 2) {
        studioController.panCameraByScreenDelta(Number(args.panDelta[0]), Number(args.panDelta[1]));
      }
      return { camera: studioController.getRemoteSceneState().camera };
    }

    case 'capture_viewport_png':
      return studioController.captureViewportPngBase64();

    case 'render_photo_png': {
      const opts: Partial<PhotoRenderSettings> = {};
      if (typeof args.resolution === 'string') opts.resolution = args.resolution as PhotoRenderSettings['resolution'];
      if (typeof args.samples === 'number') opts.samples = Math.max(4, Math.min(256, Math.round(args.samples)));
      if (typeof args.backdrop === 'string') opts.backdrop = args.backdrop as PhotoRenderSettings['backdrop'];
      if (args.supersample === 1 || args.supersample === 2) opts.supersample = args.supersample;
      if (typeof args.sharpness === 'number') opts.sharpness = args.sharpness;
      if (typeof args.exposure === 'number') opts.exposure = args.exposure;
      if (args.toneMapping === 'agx' || args.toneMapping === 'aces') opts.toneMapping = args.toneMapping;
      return await studioController.renderPhotoPngBase64(opts);
    }

    case 'export_glb':
      return await studioController.exportGlbBase64();

    case 'run_script': {
      const code = String(args.code || '');
      studioController.runScript(code);
      return { ok: true, logs: studioStore.state.scriptLogs };
    }

    default:
      throw new Error(`Unsupported remote tool "${tool}"`);
  }
}

async function postCommandResult(
  bridgeUrl: string,
  payload: { id: string; ok: boolean; result?: unknown; error?: string },
): Promise<void> {
  await fetch(`${bridgeUrl}/api/remote/result`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

function appendRemoteLog(item: {
  id: string;
  tool: string;
  ok: boolean;
  elapsedMs: number;
  error?: string;
}): void {
  const entry = { ...item, at: new Date().toLocaleTimeString() };
  studioStore.setState((s) => ({
    ...s,
    remoteLogs: [entry, ...s.remoteLogs].slice(0, 24),
  }));
}

function openEventStream(bridgeUrl: string): void {
  if (activeSource) {
    activeSource.close();
    activeSource = null;
  }
  currentBridgeUrl = bridgeUrl;
  studioStore.setState((s) => ({
    ...s,
    remoteBridgeUrl: bridgeUrl,
    remoteConnected: false,
    remoteClientId: '',
  }));

  try {
    const es = new EventSource(`${bridgeUrl}/api/remote/events`);
    activeSource = es;

    es.addEventListener('connected', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { clientId?: string };
        currentClientId = data.clientId || '';
        studioStore.setState((s) => ({
          ...s,
          remoteConnected: true,
          remoteClientId: currentClientId || 'connected',
          remoteBridgeUrl: bridgeUrl,
        }));
        reportClientState(bridgeUrl, currentClientId, true);
      } catch {
        currentClientId = '';
        studioStore.setState((s) => ({
          ...s,
          remoteConnected: true,
          remoteClientId: 'connected',
          remoteBridgeUrl: bridgeUrl,
        }));
      }
    });

    es.addEventListener('command', (ev) => {
      void (async () => {
        const t0 = performance.now();
        let cmdId = '';
        let tool = 'unknown';
        let isMirror = false;
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as IncomingRemoteCommand;
          cmdId = parsed.id;
          tool = parsed.tool;
          isMirror = Boolean(parsed.mirror);
          const result = await dispatchRemoteTool(tool, parsed.args ?? {});
          const elapsedMs = Math.round(performance.now() - t0);
          if (!isMirror) {
            await postCommandResult(bridgeUrl, { id: cmdId, ok: true, result });
          }
          appendRemoteLog({ id: cmdId, tool, ok: true, elapsedMs });
        } catch (err) {
          const elapsedMs = Math.round(performance.now() - t0);
          const message = err instanceof Error ? err.message : String(err);
          if (cmdId && !isMirror) {
            try {
              await postCommandResult(bridgeUrl, { id: cmdId, ok: false, error: message });
            } catch {
              // ignore network error posting failure back
            }
          }
          appendRemoteLog({ id: cmdId || `err-${Date.now()}`, tool, ok: false, elapsedMs, error: message });
        }
      })();
    });

    es.onerror = () => {
      studioStore.setState((s) => ({ ...s, remoteConnected: false }));
    };
  } catch {
    studioStore.setState((s) => ({ ...s, remoteConnected: false }));
  }
}

export function connectRemoteBridge(customUrl?: string, persist = true): void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  const target = normalizeBridgeUrl(customUrl || currentBridgeUrl || getDefaultBridgeUrl());
  if (!/^https?:\/\//i.test(target)) return;
  if (persist) {
    try {
      window.localStorage.setItem(BRIDGE_STORAGE_KEY, target);
    } catch {
      // ignore storage errors
    }
  }
  openEventStream(target);
}

export function disconnectRemoteBridge(): void {
  if (activeSource) {
    activeSource.close();
    activeSource = null;
  }
  studioStore.setState((s) => ({
    ...s,
    remoteConnected: false,
    remoteClientId: '',
  }));
}

export function startRemoteControlBridge(): void {
  if (started || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  started = true;

  const syncFocus = (force = false) => {
    if (currentBridgeUrl && currentClientId) {
      reportClientState(currentBridgeUrl, currentClientId, force);
    }
  };
  window.addEventListener('focus', () => syncFocus(true));
  window.addEventListener('blur', () => syncFocus(true));
  document.addEventListener('visibilitychange', () => syncFocus(true));
  window.addEventListener('pointerdown', () => syncFocus(false), { passive: true });

  const { url, explicit } = resolveInitialBridgeConfig();
  currentBridgeUrl = url;
  studioStore.setState((s) => ({ ...s, remoteBridgeUrl: url }));

  const onLocalhost = isLocalHostname(window.location.hostname);
  if (onLocalhost || explicit) {
    openEventStream(url);
    return;
  }

  // On remote static hosts (e.g. GitHub Pages): probe once quietly so casual visitors get zero retry spam,
  // while users already running `npm run bridge` or MCP stdio auto-connect immediately!
  void (async () => {
    try {
      const resp = await fetch(`${url}/api/remote/status`, { mode: 'cors' });
      if (resp.ok && !activeSource) {
        openEventStream(url);
      }
    } catch {
      // Local bridge not running yet — user can click Connect inside Tools -> MCP & Local Control Server
    }
  })();
}

export function stopRemoteControlBridge(): void {
  disconnectRemoteBridge();
  started = false;
}
