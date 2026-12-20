/**
 * Authentic Full-Height Blender 4.x Main 3D Viewport Area (`bl-main-area`):
 *  - ZERO full-width second header bar & ZERO bottom bar — full unobstructed 3D canvas!
 *  - Floating Left `T` Tool Shelf (`Q / W / E / R` + Floor + 2D Curve + Duplicate / Delete)
 *  - Subtle Top-Left Blender Viewport Info HUD (Perspective/Ortho + Active Object)
 *  - Compact Floating Top-Right Overlays & 5 Shading Spheres Pill
 *  - Interactive Blender 4.x 3D XYZ Axis Orientation Gizmo + Vertical Nav Button Stack
 *  - On-demand 2D Book Bezier Curve / Dieline Drawer (opens only when user clicks Edit Book / `B`)
 *  - Photo Render & Blender Cycles Full-Viewport Overlays
 */
import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-store';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderDown,
  Grid3x3,
  Hand,
  Layers,
  MousePointer,
  Move,
  Package,
  Play,
  RefreshCw,
  Scaling,
  Spline,
  Trash2,
  X,
} from 'lucide-react';
import { ALL_MODELS } from '../models/registry';
import {
  BlenderBridgeMode,
  queryLocalBlenderStatus,
} from '../render/blenderBridge';
import { detectModelFormat } from '../scene/embeddedModelManager';
import { GizmoMode, isLightModelId } from '../scene/sceneTypes';
import { useBi } from '../studio/i18n';
import { studioController } from '../studio/studioController';
import {
  StudioMode,
  liveCameraStore,
  studioStore,
} from '../studio/studioStore';
import { DccSplitter } from './ui/DccControls';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { ViewportAxisGizmo } from './ViewportAxisGizmo';

/** Unmistakable 3D DCC spindle-axis rotation icon (avoids confusion with Refresh / Restore) */
function Rotate3dAxisIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="8" y1="2" x2="8" y2="6.1" />
      <line x1="8" y1="12.1" x2="8" y2="14.2" />
      <path d="M11.7 5.5 C13.4 6.1 14.5 7.1 14.5 8.3 C14.5 10.1 11.6 11.5 8 11.5 C4.4 11.5 1.5 10.1 1.5 8.3 C1.5 7.1 2.6 6.1 4.3 5.5" />
      <polyline points="6.6 9.9 8.7 11.5 6.6 13.1" />
    </svg>
  );
}

function VpTipBtn({
  tooltip,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tooltip: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={tooltip} {...rest}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{tooltip}</TooltipContent>
    </Tooltip>
  );
}

function HeaderTipBtn({
  tooltip,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tooltip: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={tooltip} {...rest}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}

export function ViewportCanvasLayer({ mode }: { mode: StudioMode }) {
  const { t } = useBi();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const sceneCount = useSelector(studioStore, (s) => s.sceneItems.length);

  useEffect(() => {
    if (viewportRef.current) {
      studioController.mountViewport(viewportRef.current);
    }
  }, []);

  const handleDragOver = (e: React.DragEvent) => {
    if (mode !== 'preview') return;
    const types = e.dataTransfer?.types;
    if (types?.includes('application/x-openmockup-model') || types?.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!dragOver) setDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    setDragOver(false);
    if (mode !== 'preview') return;
    const modelId = e.dataTransfer?.getData('application/x-openmockup-model') || '';
    if (modelId && ALL_MODELS.some((m) => m.id === modelId)) {
      e.preventDefault();
      const rawVar = e.dataTransfer?.getData('application/x-openmockup-variant') || '';
      let parsedVar: { params?: Record<string, string | number | boolean>; standing?: boolean } | null = null;
      if (rawVar) {
        try {
          parsedVar = JSON.parse(rawVar);
        } catch {
          parsedVar = null;
        }
      }
      const floorPt = studioController.raycastFloorPosition(e.clientX, e.clientY);
      const standing = Boolean(parsedVar?.standing);
      const dropTr = floorPt
        ? isLightModelId(modelId)
          ? { x: floorPt.x, y: 22, z: floorPt.z }
          : { x: floorPt.x, y: 0, z: floorPt.z, ...(standing ? { rx: -90 } : {}) }
        : standing
          ? { rx: -90 }
          : undefined;
      const added = studioController.addModelItem(modelId, parsedVar?.params, dropTr, sceneCount === 0);
      if (standing) studioController.putItemOnFloor(added.uid, false);
      return;
    }

    const droppedFiles = e.dataTransfer?.files;
    if (droppedFiles && droppedFiles.length > 0) {
      e.preventDefault();
      const f = droppedFiles[0];
      if (detectModelFormat(f.name)) {
        const floorPt = studioController.raycastFloorPosition(e.clientX, e.clientY);
        void studioController.loadExternal3DFile(null, f, floorPt);
      } else if (/\.json$/i.test(f.name)) {
        void studioController.openProjectFile(f);
      }
    }
  };

  return (
    <div
      className="ws-webgl-layer"
      id="viewport-wrap"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="viewport-canvas" id="viewport" ref={viewportRef} />
      {dragOver && (
        <div className="drop-overlay">
          {t(
            '松手将形状、外部 3D 模型 (.glb/.obj/.stl/.fbx) 或工程放到 3D 视口',
            'Drop shape, 3D model (.glb / .obj / .stl / .fbx) or project into 3D Viewport',
          )}
        </div>
      )}
    </div>
  );
}

export function ViewportStage({
  mode,
  onBackToPreview,
}: {
  mode: StudioMode;
  onBackToPreview: () => void;
}) {
  const { t } = useBi();

  const photoCanvasRef = useRef<HTMLCanvasElement>(null);
  const photoFrameRef = useRef<HTMLDivElement>(null);
  const bottomDockRef = useRef<HTMLElement>(null);
  const blueprintCanvasRef = useRef<HTMLCanvasElement>(null);

  const bottomDockOpen = useSelector(studioStore, (s) => s.bottomDockOpen);
  const bottomHeight = useSelector(studioStore, (s) => s.bottomHeight);
  const toolShelfOpen = useSelector(studioStore, (s) => s.toolShelfOpen);
  const gizmoMode = useSelector(studioStore, (s) => s.gizmoMode);
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  const light = useSelector(studioStore, (s) => s.light);
  const hasBlueprint = useSelector(studioStore, (s) => s.hasBlueprint);
  const isBookBlueprint = useSelector(studioStore, (s) => s.isBookBlueprint);
  const camProjection = useSelector(liveCameraStore, (s) => s.projection);

  const photoSettings = useSelector(studioStore, (s) => s.photoSettings);
  const photoProgress = useSelector(studioStore, (s) => s.photoProgress);
  const photoStatusText = useSelector(studioStore, (s) => s.photoStatusText);
  const blenderSettings = useSelector(studioStore, (s) => s.blenderSettings);
  const blenderResult = useSelector(studioStore, (s) => s.blenderResult);
  const blenderScriptPreview = useSelector(studioStore, (s) => s.blenderScriptPreview);
  const blenderSummary = useSelector(studioStore, (s) => s.blenderSummary);

  useEffect(() => {
    if (photoCanvasRef.current && photoFrameRef.current) {
      studioController.mountPhotoCanvas(photoCanvasRef.current, photoFrameRef.current);
    }
  }, []);

  useEffect(() => {
    if (bottomDockRef.current && blueprintCanvasRef.current) {
      studioController.mountBlueprintDock(bottomDockRef.current, blueprintCanvasRef.current);
    }
    return () => {
      studioController.unmountBlueprintDock();
    };
  }, []);

  const showCurveDrawer = mode === 'preview' && bottomDockOpen && hasBlueprint;
  useEffect(() => {
    if (showCurveDrawer) {
      requestAnimationFrame(() => studioController.renderBlueprintIfOpen());
    }
  }, [showCurveDrawer, bottomHeight]);

  const blenderStatusQuery = useQuery({
    queryKey: ['blender-status', blenderSettings.customBlenderPath],
    queryFn: () => queryLocalBlenderStatus(blenderSettings.customBlenderPath),
    enabled: mode === 'blender',
    staleTime: 15_000,
  });

  const blenderActionMutation = useMutation({
    mutationFn: (actionMode: BlenderBridgeMode) => studioController.invokeLocalBlender(actionMode),
  });

  const blenderZipMutation = useMutation({
    mutationFn: () => studioController.downloadBlenderZip(),
  });

  const photoPct = photoProgress
    ? Math.min(100, Math.round((photoProgress.sample / Math.max(1, photoProgress.totalSamples)) * 100))
    : 0;

  const gizmoTools: { id: GizmoMode; icon: React.ReactNode; tip: string }[] = [
    { id: 'off', icon: <MousePointer size={15} />, tip: t('选择与旋转视角 (Q)', 'Select & Orbit (Q)') },
    { id: 'pan', icon: <Hand size={15} />, tip: t('平移画面 · 保持视角不变 (H / 鼠标中键 / 按住空格)', 'Pan View · Move Camera Without Rotating (H / Middle-Mouse / Hold Space)') },
    { id: 'translate', icon: <Move size={15} />, tip: t('移动物体 (W)', 'Move / Translate (W)') },
    { id: 'rotate', icon: <Rotate3dAxisIcon />, tip: t('旋转物体 (E)', 'Rotate Object (E)') },
    { id: 'scale', icon: <Scaling size={15} />, tip: t('缩放物体 (R)', 'Scale Object (R)') },
  ];

  return (
    <main className={`bl-main-area${mode === 'preview' ? ' pass-through' : ''}`}>
      {/* Full-Height 3D Viewport Area (NO second horizontal bar, NO bottom bar!) */}
      <div className="bl-vp-chrome-layer">
        <ViewportCanvasLayer mode={mode} />

        {mode === 'preview' && (
          <>
            {/* Left Floating Blender T-Panel Tool Shelf */}
            {toolShelfOpen && (
              <aside className="bl-tshelf" id="bl-tshelf" aria-label={t('工具架 (T)', 'Tool Shelf (T)')}>
                {gizmoTools.map((g) => (
                  <VpTipBtn
                    key={g.id}
                    tooltip={g.tip}
                    data-gizmo-hud={g.id}
                    className={`bl-tbtn${gizmoMode === g.id ? ' active' : ''}`}
                    onClick={() => studioController.setGizmoMode(g.id)}
                  >
                    {g.icon}
                  </VpTipBtn>
                ))}
                <span className="bl-tsep" />
                <VpTipBtn
                  tooltip={t('放到地面', 'Put on Floor')}
                  id="tb-floor-btn"
                  className="bl-tbtn"
                  disabled={!selectedUid}
                  onClick={() => selectedUid && studioController.putItemOnFloor(selectedUid)}
                >
                  <ArrowDownToLine size={15} />
                </VpTipBtn>
                <VpTipBtn
                  tooltip={t('2D 贝塞尔曲线编辑器 (B)', '2D Bezier Curve Editor (B)')}
                  className={`bl-tbtn${showCurveDrawer ? ' active' : ''}`}
                  disabled={!hasBlueprint}
                  onClick={() => studioController.setBottomDockOpen(!bottomDockOpen, 'blueprint')}
                >
                  <Spline size={15} />
                </VpTipBtn>
                <span className="bl-tsep" />
                <VpTipBtn
                  tooltip={t('复制选中物体', 'Duplicate Selected')}
                  className="bl-tbtn"
                  disabled={!selectedUid}
                  onClick={() => selectedUid && studioController.duplicateItem(selectedUid)}
                >
                  <Copy size={14} />
                </VpTipBtn>
                <VpTipBtn
                  tooltip={t('删除选中物体 (Del)', 'Delete Selected (Del)')}
                  className="bl-tbtn del"
                  disabled={!selectedUid}
                  onClick={() => selectedUid && studioController.deleteItem(selectedUid)}
                >
                  <Trash2 size={14} />
                </VpTipBtn>
              </aside>
            )}

            {/* Top-Right Compact Floating Blender Overlays + Shading Spheres + 3D Axis Orientation Gizmo */}
            <div className="bl-vp-topright">
              <div className="bl-shading-pill" role="toolbar" aria-label={t('视口叠加与着色', 'Viewport Overlays & Shading')}>
                <HeaderTipBtn
                  tooltip={t('切换参考网格', 'Toggle Ground Grid')}
                  className={`bl-vp-ic-btn${light.showGrid ? ' active' : ''}`}
                  onClick={() => studioController.updateLight({ showGrid: !light.showGrid })}
                >
                  <Grid3x3 size={13} />
                </HeaderTipBtn>
                <HeaderTipBtn
                  tooltip={t('切换地板阴影捕捉', 'Toggle Floor Shadow Catcher')}
                  className={`bl-vp-ic-btn${light.showFloor ? ' active' : ''}`}
                  onClick={() => studioController.updateLight({ showFloor: !light.showFloor })}
                >
                  <Layers size={13} />
                </HeaderTipBtn>

                <span className="bl-vp-sep" />

                <div className="bl-shading-group" role="group" aria-label={t('视口着色与背景', 'Viewport Shading')}>
                  <HeaderTipBtn
                    tooltip={t('线框叠加', 'Wireframe Overlay')}
                    className={`bl-sphere-btn${light.wireframe ? ' active' : ''}`}
                    onClick={() => studioController.updateLight({ wireframe: !light.wireframe })}
                  >
                    <span className="bl-sphere wire" />
                  </HeaderTipBtn>
                  <HeaderTipBtn
                    tooltip={t('暗黑影棚着色', 'Dark Obsidian Studio')}
                    className={`bl-sphere-btn${light.backdrop === 'obsidian' ? ' active' : ''}`}
                    onClick={() => studioController.updateLight({ backdrop: 'obsidian' })}
                  >
                    <span className="bl-sphere solid-dark" />
                  </HeaderTipBtn>
                  <HeaderTipBtn
                    tooltip={t('纯白无影棚', 'Pure White Cyclorama')}
                    className={`bl-sphere-btn${light.backdrop === 'white' ? ' active' : ''}`}
                    onClick={() => studioController.updateLight({ backdrop: 'white', showGrid: false })}
                  >
                    <span className="bl-sphere solid-white" />
                  </HeaderTipBtn>
                  <HeaderTipBtn
                    tooltip={t('360° 实景环境', '360° Real-Scene HDRI')}
                    className={`bl-sphere-btn${light.backdrop === 'real-scene' ? ' active' : ''}`}
                    onClick={() => studioController.updateLight({ backdrop: 'real-scene', showGrid: false })}
                  >
                    <span className="bl-sphere hdri" />
                  </HeaderTipBtn>
                  <HeaderTipBtn
                    tooltip={t('透明背景', 'Transparent Alpha Backdrop')}
                    className={`bl-sphere-btn${light.backdrop === 'transparent' ? ' active' : ''}`}
                    onClick={() => studioController.updateLight({ backdrop: 'transparent', showGrid: false })}
                  >
                    <span className="bl-sphere alpha" />
                  </HeaderTipBtn>
                </div>
              </div>

              <ViewportAxisGizmo
                camProjection={camProjection}
                selectedUid={selectedUid}
                gizmoMode={gizmoMode}
              />
            </div>
          </>
        )}

        {/* Photo Render Mode Overlay */}
        <div className={`render-stage${mode !== 'photo' ? ' hidden' : ''}`} id="photo-stage">
          <div
            ref={photoFrameRef}
            className={`photo-canvas-frame${photoSettings.backdrop === 'transparent' ? ' checkerboard' : ''}`}
            id="photo-canvas-frame"
          >
            <canvas ref={photoCanvasRef} id="photo-canvas" />
          </div>
          <div className="photo-progress-bar">
            <div className="photo-prog-track">
              <div
                className={`photo-prog-fill${photoProgress?.done ? ' done' : ''}`}
                style={{ width: `${Math.max(photoProgress ? 2 : 0, photoPct)}%` }}
              />
            </div>
            <div className="photo-prog-row">
              <span className="photo-prog-text" title={photoStatusText}>
                {photoStatusText}
              </span>
              <div className="photo-prog-actions">
                <button type="button" className="tb-btn" onClick={() => studioController.startPhotoRender()}>
                  <RefreshCw size={12} />
                  <span>{t('重新渲染', 'Re-Render')}</span>
                </button>
                <button type="button" className="tb-btn accent" onClick={() => studioController.downloadPhotoPng()}>
                  <Download size={12} />
                  <span>{t('下载 PNG', 'Download PNG')}</span>
                </button>
                <button type="button" className="tb-btn" onClick={onBackToPreview}>
                  <ArrowLeft size={12} />
                  <span>{t('返回编辑', 'Back to Edit')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Blender Cycles / EEVEE Studio Bridge Overlay */}
        <div className={`render-stage${mode !== 'blender' ? ' hidden' : ''}`} id="blender-stage">
          <div className="blender-card">
            <div className="blender-card-head">
              <div>
                <div className="blender-card-title">{t('Blender Cycles / EEVEE 本地渲染桥', 'Blender Cycles / EEVEE Studio Bridge')}</div>
                <div className="blender-card-sub">{blenderSummary}</div>
              </div>
              <button type="button" className="tb-btn" onClick={onBackToPreview}>
                <ArrowLeft size={12} />
                <span>{t('返回编辑', 'Back to Edit')}</span>
              </button>
            </div>

            <div
              className={`blender-status-banner ${
                blenderActionMutation.isPending
                  ? ''
                  : blenderStatusQuery.data?.installed
                    ? 'ok'
                    : blenderStatusQuery.isFetched
                      ? 'warn'
                      : ''
              }`}
            >
              {blenderActionMutation.isPending ? (
                <span>
                  {t(
                    `正在运行 Blender (${blenderSettings.engine} · ${blenderSettings.samples} 采样 · ${blenderSettings.width}×${blenderSettings.height})...`,
                    `Running Blender (${blenderSettings.engine} · ${blenderSettings.samples} spp · ${blenderSettings.width}×${blenderSettings.height})...`,
                  )}
                </span>
              ) : blenderStatusQuery.isLoading ? (
                <span>{t('正在检测本机 Blender 安装...', 'Checking local Blender installation...')}</span>
              ) : blenderStatusQuery.data?.installed ? (
                <span className="bl-banner-inline">
                  <CheckCircle2 size={14} />
                  <strong>{blenderStatusQuery.data.version}</strong>
                  <span>
                    ({blenderStatusQuery.data.executable}) —{' '}
                    {t('已就绪，支持一键 Cycles 渲染或打开界面。', 'Ready for 1-click Cycles render or GUI open.')}
                  </span>
                </span>
              ) : (
                <span className="bl-banner-inline">
                  <AlertTriangle size={14} />
                  <strong>{t('未检测到本机 Blender', 'Local Blender not found')}</strong>
                  <span>
                    —{' '}
                    {t(
                      '仍可随时导出完整 ZIP 工程包（GLB + 参数 JSON + Python 渲染脚本）。',
                      'Export a self-contained ZIP (GLB + scene_params.json + render_in_blender.py) anytime.',
                    )}
                  </span>
                </span>
              )}
            </div>

            <div className="blender-actions-row">
              <button
                type="button"
                className="dcc-btn dcc-btn-primary"
                disabled={blenderActionMutation.isPending}
                onClick={() => blenderActionMutation.mutate('render')}
              >
                <Play size={13} />
                <span>{t('一键 Blender 光追出图', 'Render in Blender')}</span>
              </button>
              <button
                type="button"
                className="dcc-btn dcc-btn-warm"
                disabled={blenderActionMutation.isPending}
                onClick={() => blenderActionMutation.mutate('open-gui')}
              >
                <ExternalLink size={13} />
                <span>{t('在 Blender 界面打开 (.blend)', 'Open in Blender GUI (.blend)')}</span>
              </button>
              <button
                type="button"
                className="dcc-btn dcc-btn-accent"
                disabled={blenderZipMutation.isPending}
                onClick={() => blenderZipMutation.mutate()}
              >
                <Package size={13} />
                <span>{t('导出工程包 (.zip)', 'Export Bundle (.zip)')}</span>
              </button>
              <button
                type="button"
                className="dcc-btn dcc-btn-flat"
                disabled={blenderActionMutation.isPending}
                onClick={() => blenderActionMutation.mutate('save-bundle')}
              >
                <FolderDown size={13} />
                <span>{t('保存本地', 'Save Local')}</span>
              </button>
            </div>

            <div className="blender-output-area">
              {blenderResult?.ok && blenderResult.imageDataUrl ? (
                <>
                  <div className="blender-script-head">
                    <span>
                      ✓{' '}
                      {t(
                        `Blender ${blenderSettings.engine} 渲染完成 (${((blenderResult.elapsedMs || 0) / 1000).toFixed(1)}秒) · 已同步至 `,
                        `Blender ${blenderSettings.engine} Render Complete (${((blenderResult.elapsedMs || 0) / 1000).toFixed(1)}s) · synced to `,
                      )}
                      <code>exports/latest/</code>
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {blenderResult.blendPath && (
                        <button
                          type="button"
                          className="tb-btn"
                          onClick={async () => {
                            await fetch('/api/blender/open-blend', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                blendPath: blenderResult.blendPath,
                                customBlenderPath: blenderSettings.customBlenderPath.trim(),
                              }),
                            });
                          }}
                        >
                          {t('打开 .blend', 'Open .blend')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="tb-btn accent"
                        onClick={() => {
                          const a = document.createElement('a');
                          a.href = blenderResult.imageDataUrl!;
                          a.download = `blender-${blenderSettings.engine.toLowerCase()}.png`;
                          a.click();
                        }}
                      >
                        {t('下载 PNG', 'Download PNG')}
                      </button>
                    </div>
                  </div>
                  <div
                    className={`blender-img-wrap${blenderSettings.backdrop === 'transparent' ? ' checkerboard' : ''}`}
                  >
                    <img src={blenderResult.imageDataUrl} alt="Blender Cycles Render" />
                  </div>
                </>
              ) : (
                <>
                  {blenderResult && !blenderResult.ok && (
                    <div className="dcc-notice dcc-notice-warn">
                      {blenderResult.error || t('Blender 渲染未能完成', 'Blender operation did not complete')}
                    </div>
                  )}
                  {blenderResult?.ok && blenderResult.mode === 'open-gui' && (
                    <div className="dcc-notice dcc-notice-ok">
                      {t('已在本机 Blender 中打开 ', 'Opened ')}
                      <code>{blenderResult.blendPath}</code> ({((blenderResult.elapsedMs || 0) / 1000).toFixed(1)}s)
                    </div>
                  )}
                  {blenderResult?.ok && blenderResult.mode === 'save-bundle' && (
                    <div className="dcc-notice dcc-notice-ok">
                      {t('已导出工程包至 ', 'Exported bundle to ')}
                      <code>{blenderResult.exportDir}</code>
                    </div>
                  )}
                  <div className="blender-script-head">
                    <span>render_in_blender.py</span>
                    <span className="hud-badge">
                      {blenderSettings.engine} · {blenderSettings.width}×{blenderSettings.height} ·{' '}
                      {blenderSettings.samples} SPP
                    </span>
                  </div>
                  <pre className="blender-code">{blenderScriptPreview}</pre>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* On-Demand 2D Book Curve / Dieline Drawer — completely invisible when closed! */}
      {showCurveDrawer && (
        <DccSplitter
          direction="horizontal"
          onDelta={(dy) => {
            const next = Math.max(180, Math.min(440, studioStore.state.bottomHeight - dy));
            studioController.setDockSizes({ bottomHeight: next });
          }}
        />
      )}
      <div
        className={`bl-curve-drawer${showCurveDrawer ? '' : ' hidden'}`}
        style={showCurveDrawer ? { height: `${bottomHeight}px` } : undefined}
      >
        <div className="bl-curve-drawer-bar">
          <div className="bl-editor-title">
            <Spline size={12} className="bl-ic-orange" />
            <span>{isBookBlueprint ? t('2D 书页贝塞尔曲线编辑器', '2D Book Bezier Curve Editor') : t('2D 刀版蓝图', '2D Dieline Blueprint')}</span>
          </div>
          <button
            type="button"
            className="bl-mini-btn"
            title={t('关闭 2D 曲线编辑器 (B)', 'Close 2D Curve Editor (B)')}
            onClick={() => studioController.setBottomDockOpen(false)}
          >
            <X size={12} />
            <span>{t('关闭', 'Close')}</span>
          </button>
        </div>
        <section
          ref={bottomDockRef}
          id="bottom-dock"
          className={`bottom-dock bl-curve-pane${isBookBlueprint ? ' book-editor-mode' : ''}`}
        >
          <canvas ref={blueprintCanvasRef} id="blueprint-canvas" />
        </section>
      </div>
    </main>
  );
}
