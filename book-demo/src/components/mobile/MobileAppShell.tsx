/**
 * Dedicated Narrow-Screen / Mobile Studio Shell (`MobileAppShell`).
 *
 * Dynamically lazy-loaded ONLY on narrow viewports (or `?ui=mobile`), keeping the
 * desktop `AppShell` completely untouched while sharing `studioController`,
 * `studioStore`, WebGL stage, bilingual `i18n`, and all 49 parametric generators.
 */
import './mobile.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import {
  ArrowDownToLine,
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Contrast,
  Copy,
  Grid3x3,
  Hand,
  Layers,
  LayoutGrid,
  Lightbulb,
  Maximize2,
  Menu,
  MousePointer,
  Move,
  Palette,
  Redo2,
  Scaling,
  Settings,
  Sliders,
  SlidersHorizontal,
  Spline,
  Sticker,
  Sun,
  Trash2,
  Undo2,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import { GizmoMode } from '../../scene/sceneTypes';
import { localizeItemName, useBi } from '../../studio/i18n';
import { studioController } from '../../studio/studioController';
import {
  LeftPanelTab,
  RightPanelTab,
  StudioModalTab,
  StudioMode,
  liveCameraStore,
  studioStore,
} from '../../studio/studioStore';
import { AssetsPaneBody, SnapshotsPaneBody } from '../BlenderShelves';
import {
  CameraInspectorTab,
  DecalsInspectorTab,
  LightingInspectorTab,
  MaterialsInspectorTab,
  RenderSidebar,
  SceneInspectorTab,
  ShadowInspectorTab,
  ShapeInspectorTab,
  ToolsInspectorTab,
  TransformInspectorTab,
} from '../RightDock';
import { StudioModals } from '../StudioModals';
import { TooltipProvider } from '../ui/tooltip';
import { ViewportAxisGizmo } from '../ViewportAxisGizmo';
import { ViewportCanvasLayer } from '../ViewportStage';
import { MobileFileDrawer } from './MobileFileDrawer';
import { MobileOutlinerPane } from './MobileOutlinerPane';
import { MobileRenderStage } from './MobileRenderStage';

type MobileDockTab = 'models' | 'shape' | 'look' | 'studio' | 'render';
type ModelsSubTab = 'assets' | 'outliner' | 'snapshots';
type ShapeSubTab = 'shape' | 'transform' | 'tools';
type LookSubTab = 'materials' | 'decals';
type StudioSubTab = 'lighting' | 'shadow' | 'scene' | 'camera';
type SheetSnap = 'closed' | 'half' | 'full';

const SAFE_AREA_STORAGE_KEY = 'openmockup:mobile-safe-area';

function readInitialSafeArea(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.localStorage.getItem(SAFE_AREA_STORAGE_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch {
    /* ignore */
  }
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    Boolean((window.navigator as { standalone?: boolean }).standalone);
  return isStandalone;
}

function Rotate3dAxisIcon() {
  return (
    <svg
      width="16"
      height="16"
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

export default function MobileAppShell({
  onSwitchToDesktop,
}: {
  onSwitchToDesktop: () => void;
}) {
  const { lang, t } = useBi();
  const search = useSearch({ from: '__root__' });
  const navigate = useNavigate();

  const mode = search.mode;
  const activeModal = search.modal;
  const isEditMode = mode === 'preview';
  const isRenderMode = mode === 'photo' || mode === 'blender';

  const [menuOpen, setMenuOpen] = useState(false);
  const [safeAreaEnabled, setSafeAreaEnabled] = useState<boolean>(readInitialSafeArea);
  const [activeTab, setActiveTab] = useState<MobileDockTab>('shape');
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('closed');
  const [modelsSub, setModelsSub] = useState<ModelsSubTab>('assets');
  const [shapeSub, setShapeSub] = useState<ShapeSubTab>('shape');
  const [lookSub, setLookSub] = useState<LookSubTab>('materials');
  const [studioSub, setStudioSub] = useState<StudioSubTab>('lighting');

  const lastRenderModeRef = useRef<'photo' | 'blender'>('photo');
  const dragStartYRef = useRef<number | null>(null);
  const curveDockRef = useRef<HTMLElement>(null);
  const curveCanvasRef = useRef<HTMLCanvasElement>(null);

  const canUndo = useSelector(studioStore, (s) => s.canUndo);
  const canRedo = useSelector(studioStore, (s) => s.canRedo);
  const sceneItems = useSelector(studioStore, (s) => s.sceneItems);
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  const snapshotsCount = useSelector(studioStore, (s) => s.snapshots.length);
  const gizmoMode = useSelector(studioStore, (s) => s.gizmoMode);
  const light = useSelector(studioStore, (s) => s.light);
  const hasBlueprint = useSelector(studioStore, (s) => s.hasBlueprint);
  const isBookBlueprint = useSelector(studioStore, (s) => s.isBookBlueprint);
  const bottomDockOpen = useSelector(studioStore, (s) => s.bottomDockOpen);
  const statusToast = useSelector(studioStore, (s) => s.statusToast);
  const camProjection = useSelector(liveCameraStore, (s) => s.projection);

  const selectedItem = useMemo(
    () => (selectedUid ? sceneItems.find((i) => i.uid === selectedUid) ?? null : null),
    [sceneItems, selectedUid],
  );

  const patchSearch = (patch: Partial<typeof search>) => {
    void navigate({
      to: '/',
      search: (prev) => ({
        mode: prev.mode ?? 'preview',
        left: prev.left ?? 'shapes',
        right: prev.right ?? 'shape',
        modal: prev.modal,
        ...patch,
      }),
      replace: false,
    });
  };

  // Mark document body so portaled Radix Dialogs/Selects adopt mobile sizing without touching desktop CSS
  useEffect(() => {
    document.documentElement.dataset.theme = 'dark';
    document.body.classList.add('om-mobile-active');
    return () => {
      document.body.classList.remove('om-mobile-active');
    };
  }, []);

  // Sync viewport-fit=cover ONLY when user enables Safe-Area avoidance (normal browsers handle bars natively)
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    meta.setAttribute(
      'content',
      safeAreaEnabled
        ? 'width=device-width, initial-scale=1.0, viewport-fit=cover'
        : 'width=device-width, initial-scale=1.0',
    );
    return () => {
      meta.setAttribute('content', 'width=device-width, initial-scale=1.0');
    };
  }, [safeAreaEnabled]);

  const handleToggleSafeArea = () => {
    setSafeAreaEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SAFE_AREA_STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title =
      lang === 'zh'
        ? 'openMockup — 参数化 3D 样机工作室'
        : 'openMockup — Parametric 3D Mockup Studio';
  }, [lang]);

  useEffect(() => {
    studioController.setRouterHooks({
      getMode: () => mode,
      setMode: (nextMode: StudioMode) => patchSearch({ mode: nextMode }),
      setLeftTab: (nextLeft: LeftPanelTab) => patchSearch({ left: nextLeft }),
      setRightTab: (nextRight: RightPanelTab) => {
        patchSearch({ right: nextRight });
        if (nextRight === 'shape' || nextRight === 'transform' || nextRight === 'tools') {
          setActiveTab('shape');
          setShapeSub(nextRight);
        } else if (nextRight === 'materials' || nextRight === 'decals') {
          setActiveTab('look');
          setLookSub(nextRight);
        } else {
          setActiveTab('studio');
          setStudioSub(nextRight);
        }
        setSheetSnap((cur) => (cur === 'closed' ? 'half' : cur));
      },
      openModal: (nextModal: StudioModalTab | undefined) => patchSearch({ modal: nextModal }),
    });
  }, [mode, activeModal]);

  useEffect(() => {
    if (mode === 'photo' || mode === 'blender') {
      lastRenderModeRef.current = mode;
      setActiveTab('render');
    } else if (activeTab === 'render') {
      setActiveTab('shape');
    }
    studioController.onModeChanged(mode);
  }, [mode]);

  // Mount / unmount mobile 2D Curve / Dieline editor cleanly
  useEffect(() => {
    if (curveDockRef.current && curveCanvasRef.current) {
      studioController.mountBlueprintDock(curveDockRef.current, curveCanvasRef.current);
    }
    return () => {
      studioController.unmountBlueprintDock();
    };
  }, []);

  const showCurveSheet = isEditMode && bottomDockOpen && hasBlueprint;
  useEffect(() => {
    if (showCurveSheet) {
      requestAnimationFrame(() => studioController.renderBlueprintIfOpen());
    }
  }, [showCurveSheet]);

  const handleDockTap = (tab: MobileDockTab) => {
    if (tab === 'render') {
      if (!isRenderMode) {
        setSheetSnap('closed');
        patchSearch({ mode: lastRenderModeRef.current });
      } else {
        setSheetSnap((cur) => (cur === 'closed' ? 'half' : 'closed'));
      }
      setActiveTab('render');
      return;
    }

    if (isRenderMode) {
      patchSearch({ mode: 'preview' });
      setActiveTab(tab);
      setSheetSnap('half');
      return;
    }

    if (activeTab === tab) {
      setSheetSnap((cur) => (cur === 'closed' ? 'half' : 'closed'));
    } else {
      setActiveTab(tab);
      if (sheetSnap === 'closed') setSheetSnap('half');
    }
  };

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartYRef.current = e.clientY;
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const startY = dragStartYRef.current;
    dragStartYRef.current = null;
    if (startY === null) return;
    const dy = e.clientY - startY;
    if (dy < -36) {
      setSheetSnap('full');
    } else if (dy > 42) {
      setSheetSnap((cur) => (cur === 'full' ? 'half' : 'closed'));
    } else {
      // Tap on handle cycles half <-> full
      setSheetSnap((cur) => (cur === 'half' ? 'full' : 'half'));
    }
  };

  const gizmoTools: { id: GizmoMode; icon: React.ReactNode; label: string }[] = [
    { id: 'off', icon: <MousePointer size={16} />, label: t('选择与旋转视角', 'Select & Orbit') },
    { id: 'pan', icon: <Hand size={16} />, label: t('单指平移画面', 'Pan Camera') },
    { id: 'translate', icon: <Move size={16} />, label: t('移动物体', 'Move Object') },
    { id: 'rotate', icon: <Rotate3dAxisIcon />, label: t('旋转物体', 'Rotate Object') },
    { id: 'scale', icon: <Scaling size={16} />, label: t('缩放物体', 'Scale Object') },
  ];

  const sheetTitle = useMemo(() => {
    if (activeTab === 'models') return t('模型与场景', 'Models & Scene');
    if (activeTab === 'shape') return t('物体参数', 'Object Parameters');
    if (activeTab === 'look') return t('材质与贴花', 'Materials & Decals');
    if (activeTab === 'studio') return t('影棚环境', 'Studio & Camera');
    return t('渲染设置', 'Render Settings');
  }, [activeTab, lang]);

  return (
    <TooltipProvider delayDuration={400}>
      <div
        className="om-mobile-root"
        data-theme="dark"
        data-ui-shell="mobile"
        data-safe-area={safeAreaEnabled ? 'on' : 'off'}
      >
        {/* Compact Touch Top Bar */}
        <header className="om-m-topbar" id="mobile-topbar">
          <div className="om-m-top-left">
            <button
              type="button"
              className="om-m-icon-btn"
              aria-label={t('打开主菜单', 'Open Main Menu')}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={18} />
            </button>
            <span className="om-m-brand-dot" aria-hidden="true">
              <img src="./favicon.svg" alt="" width={22} height={22} draggable={false} />
            </span>
          </div>

          <nav className="om-m-mode-switch" role="tablist" aria-label={t('工作模式', 'Workspace Mode')}>
            <button
              type="button"
              role="tab"
              aria-selected={isEditMode}
              data-mode-tab="edit"
              className={`om-m-mode-btn${isEditMode ? ' active' : ''}`}
              onClick={() => patchSearch({ mode: 'preview' })}
            >
              <Sliders size={13} />
              <span>{t('编辑', 'Edit')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRenderMode}
              data-mode-tab="render"
              className={`om-m-mode-btn${isRenderMode ? ' active' : ''}`}
              onClick={() => {
                setSheetSnap('closed');
                patchSearch({ mode: lastRenderModeRef.current });
              }}
            >
              <Camera size={13} />
              <span>{t('渲染', 'Render')}</span>
            </button>
          </nav>

          <div className="om-m-top-right">
            <button
              type="button"
              className="om-m-icon-btn"
              aria-label={t('撤销', 'Undo')}
              disabled={!canUndo}
              onClick={() => studioController.undo()}
            >
              <Undo2 size={16} />
            </button>
            <button
              type="button"
              className="om-m-icon-btn"
              aria-label={t('重做', 'Redo')}
              disabled={!canRedo}
              onClick={() => studioController.redo()}
            >
              <Redo2 size={16} />
            </button>
            <button
              type="button"
              className="om-m-icon-btn"
              aria-label={t('适配全场景', 'Frame All')}
              onClick={() => studioController.frameStage()}
            >
              <Maximize2 size={15} />
            </button>
          </div>
        </header>

        {/* Central Stage (3D Canvas + Floating Overlays + Render Stage + Resizable Bottom Sheet) */}
        <div className="om-m-stage-shell">
          <div className="om-m-viewport-box">
            <ViewportCanvasLayer mode={mode} />

            {isEditMode && (
              <>
                {/* Left Compact Floating Gesture & Gizmo Rail */}
                {sheetSnap !== 'full' && (
                  <aside
                    className={`om-m-tool-rail${sheetSnap === 'half' ? ' compact' : ''}`}
                    aria-label={t('视口操作模式', 'Viewport Tools')}
                  >
                    {gizmoTools.map((tool) => (
                      <button
                        key={tool.id}
                        type="button"
                        aria-label={tool.label}
                        data-gizmo-hud={tool.id}
                        className={`om-m-tool-btn${gizmoMode === tool.id ? ' active' : ''}`}
                        onClick={() => studioController.setGizmoMode(tool.id)}
                      >
                        {tool.icon}
                      </button>
                    ))}
                    <span className="om-m-tool-sep" />
                    <button
                      type="button"
                      aria-label={t('放到地面', 'Put on Floor')}
                      className="om-m-tool-btn"
                      disabled={!selectedUid}
                      onClick={() => selectedUid && studioController.putItemOnFloor(selectedUid)}
                    >
                      <ArrowDownToLine size={16} />
                    </button>
                    {hasBlueprint && (
                      <button
                        type="button"
                        aria-label={t('2D 书页曲线编辑器', '2D Curve Editor')}
                        className={`om-m-tool-btn${showCurveSheet ? ' active' : ''}`}
                        onClick={() => {
                          setSheetSnap('closed');
                          studioController.setBottomDockOpen(!bottomDockOpen, 'blueprint');
                        }}
                      >
                        <Spline size={16} />
                      </button>
                    )}
                  </aside>
                )}

                {/* Top-Right Compact Shading Spheres + Optional Scaled 3D Axis Orb */}
                {sheetSnap !== 'full' && (
                  <div className="om-m-vp-top-right">
                    <div className="om-m-shading-bar" role="toolbar" aria-label={t('背景与辅助显示', 'Shading & Guides')}>
                      <button
                        type="button"
                        aria-label={t('参考网格', 'Grid')}
                        className={`om-m-mini-ic${light.showGrid ? ' active' : ''}`}
                        onClick={() => studioController.updateLight({ showGrid: !light.showGrid })}
                      >
                        <Grid3x3 size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label={t('地面阴影', 'Floor Shadow')}
                        className={`om-m-mini-ic${light.showFloor ? ' active' : ''}`}
                        onClick={() => studioController.updateLight({ showFloor: !light.showFloor })}
                      >
                        <Layers size={14} />
                      </button>
                      <span className="om-m-vsep" />
                      <button
                        type="button"
                        aria-label={t('暗黑影棚', 'Dark Obsidian')}
                        className={`om-m-sphere-btn${light.backdrop === 'obsidian' ? ' active' : ''}`}
                        onClick={() => studioController.updateLight({ backdrop: 'obsidian' })}
                      >
                        <span className="bl-sphere solid-dark" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('纯白影棚', 'Pure White')}
                        className={`om-m-sphere-btn${light.backdrop === 'white' ? ' active' : ''}`}
                        onClick={() => studioController.updateLight({ backdrop: 'white', showGrid: false })}
                      >
                        <span className="bl-sphere solid-white" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('360° 实景', '360° Real Scene')}
                        className={`om-m-sphere-btn${light.backdrop === 'real-scene' ? ' active' : ''}`}
                        onClick={() => studioController.updateLight({ backdrop: 'real-scene', showGrid: false })}
                      >
                        <span className="bl-sphere hdri" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('透明背景', 'Transparent Backdrop')}
                        className={`om-m-sphere-btn${light.backdrop === 'transparent' ? ' active' : ''}`}
                        onClick={() => studioController.updateLight({ backdrop: 'transparent', showGrid: false })}
                      >
                        <span className="bl-sphere alpha" />
                      </button>
                    </div>

                    {sheetSnap === 'closed' && (
                      <div className="om-m-orb-wrap">
                        <ViewportAxisGizmo
                          camProjection={camProjection}
                          selectedUid={selectedUid}
                          gizmoMode={gizmoMode}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom Floating Active Object Pill (visible when inspector sheet is collapsed) */}
                {sheetSnap === 'closed' && !showCurveSheet && selectedItem && (
                  <div className="om-m-sel-pill">
                    <button
                      type="button"
                      className="om-m-sel-main"
                      onClick={() => {
                        setActiveTab('shape');
                        setSheetSnap('half');
                      }}
                    >
                      <span className="om-m-sel-dot" />
                      <span className="om-m-sel-name">{localizeItemName(selectedItem, lang)}</span>
                      <span className="om-m-sel-hint">{t('点此调参', 'Tap to edit')}</span>
                    </button>
                    <div className="om-m-sel-acts">
                      <button
                        type="button"
                        className="om-m-sel-act"
                        aria-label={t('复制物体', 'Duplicate')}
                        onClick={() => studioController.duplicateItem(selectedItem.uid)}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        type="button"
                        className="om-m-sel-act del"
                        aria-label={t('删除物体', 'Delete')}
                        onClick={() => studioController.deleteItem(selectedItem.uid)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Mobile Render Preview Stage */}
            <MobileRenderStage
              mode={mode}
              settingsOpen={sheetSnap !== 'closed'}
              onOpenSettings={() => {
                setActiveTab('render');
                setSheetSnap('half');
              }}
            />
          </div>

          {/* Mobile 2D Curve / Dieline Bottom Sheet */}
          <section className={`om-m-curve-sheet${showCurveSheet ? '' : ' hidden'}`}>
            <div className="om-m-sheet-head">
              <div className="om-m-sheet-title-row">
                <div className="om-m-sheet-title">
                  <Spline size={15} className="bl-ic-orange" />
                  <span>
                    {isBookBlueprint
                      ? t('2D 书页曲线编辑器', '2D Book Curve Editor')
                      : t('2D 刀版蓝图', '2D Dieline Blueprint')}
                  </span>
                </div>
                <button
                  type="button"
                  className="om-m-sheet-btn"
                  onClick={() => studioController.setBottomDockOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <section
              ref={curveDockRef}
              className={`om-m-curve-body bottom-dock bl-curve-pane${isBookBlueprint ? ' book-editor-mode' : ''}`}
            >
              <canvas ref={curveCanvasRef} id="mobile-blueprint-canvas" />
            </section>
          </section>

          {/* Snap-Height Inspector & Catalog Bottom Sheet */}
          {sheetSnap !== 'closed' && (
            <section
              className={`om-m-sheet snap-${sheetSnap}`}
              id="mobile-inspector-sheet"
              aria-label={sheetTitle}
            >
              <div className="om-m-sheet-head">
                <div
                  className="om-m-drag-handle-hit"
                  onPointerDown={handleDragStart}
                  onPointerUp={handleDragEnd}
                  onPointerCancel={() => {
                    dragStartYRef.current = null;
                  }}
                >
                  <span className="om-m-drag-pill" />
                </div>

                <div className="om-m-sheet-title-row">
                  <div className="om-m-sheet-title">
                    <span>{sheetTitle}</span>
                    {selectedItem && (activeTab === 'shape' || activeTab === 'look') && (
                      <span className="om-m-sheet-title-sub">
                        · {localizeItemName(selectedItem, lang)}
                      </span>
                    )}
                  </div>
                  <div className="om-m-sheet-head-acts">
                    <button
                      type="button"
                      className="om-m-sheet-btn"
                      aria-label={sheetSnap === 'full' ? t('半屏显示', 'Half Height') : t('全屏展开', 'Full Height')}
                      onClick={() => setSheetSnap((cur) => (cur === 'full' ? 'half' : 'full'))}
                    >
                      {sheetSnap === 'full' ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                    </button>
                    <button
                      type="button"
                      className="om-m-sheet-btn"
                      aria-label={t('收起面板', 'Collapse Sheet')}
                      onClick={() => setSheetSnap('closed')}
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>

                {/* Contextual Sub-Tab Chips */}
                {activeTab === 'models' && (
                  <div className="om-m-subtabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={modelsSub === 'assets'}
                      className={`om-m-subtab${modelsSub === 'assets' ? ' active' : ''}`}
                      onClick={() => setModelsSub('assets')}
                    >
                      <LayoutGrid size={13} />
                      <span>{t('资产库 (49)', 'Catalog (49)')}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={modelsSub === 'outliner'}
                      className={`om-m-subtab${modelsSub === 'outliner' ? ' active' : ''}`}
                      onClick={() => setModelsSub('outliner')}
                    >
                      <Layers size={13} />
                      <span>{t('场景大纲', 'Scene')}</span>
                      <span className="om-m-subtab-badge">{sceneItems.length}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={modelsSub === 'snapshots'}
                      className={`om-m-subtab${modelsSub === 'snapshots' ? ' active' : ''}`}
                      onClick={() => setModelsSub('snapshots')}
                    >
                      <Camera size={13} />
                      <span>{t('视角快照', 'Snaps')}</span>
                      {snapshotsCount > 0 && <span className="om-m-subtab-badge">{snapshotsCount}</span>}
                    </button>
                  </div>
                )}

                {activeTab === 'shape' && (
                  <div className="om-m-subtabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={shapeSub === 'shape'}
                      className={`om-m-subtab${shapeSub === 'shape' ? ' active' : ''}`}
                      onClick={() => setShapeSub('shape')}
                    >
                      <Box size={13} />
                      <span>{t('形状尺寸', 'Shape')}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={shapeSub === 'transform'}
                      className={`om-m-subtab${shapeSub === 'transform' ? ' active' : ''}`}
                      onClick={() => setShapeSub('transform')}
                    >
                      <Move size={13} />
                      <span>{t('位置变换', 'Transform')}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={shapeSub === 'tools'}
                      className={`om-m-subtab${shapeSub === 'tools' ? ' active' : ''}`}
                      onClick={() => setShapeSub('tools')}
                    >
                      <Wrench size={13} />
                      <span>{t('对齐阵列', 'Align & Array')}</span>
                    </button>
                  </div>
                )}

                {activeTab === 'look' && (
                  <div className="om-m-subtabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={lookSub === 'materials'}
                      className={`om-m-subtab${lookSub === 'materials' ? ' active' : ''}`}
                      onClick={() => setLookSub('materials')}
                    >
                      <Palette size={13} />
                      <span>{t('材质与贴图', 'Materials & Artwork')}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={lookSub === 'decals'}
                      className={`om-m-subtab${lookSub === 'decals' ? ' active' : ''}`}
                      onClick={() => setLookSub('decals')}
                    >
                      <Sticker size={13} />
                      <span>{t('表面贴花', 'Surface Decals')}</span>
                    </button>
                  </div>
                )}

                {activeTab === 'studio' && (
                  <div className="om-m-subtabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studioSub === 'lighting'}
                      className={`om-m-subtab${studioSub === 'lighting' ? ' active' : ''}`}
                      onClick={() => setStudioSub('lighting')}
                    >
                      <Lightbulb size={13} />
                      <span>{t('光照 HDRI', 'Lighting')}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studioSub === 'shadow'}
                      className={`om-m-subtab${studioSub === 'shadow' ? ' active' : ''}`}
                      onClick={() => setStudioSub('shadow')}
                    >
                      <Contrast size={13} />
                      <span>{t('地面阴影', 'Shadow')}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studioSub === 'scene'}
                      className={`om-m-subtab${studioSub === 'scene' ? ' active' : ''}`}
                      onClick={() => setStudioSub('scene')}
                    >
                      <Settings size={13} />
                      <span>{t('背景网格', 'Scene')}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studioSub === 'camera'}
                      className={`om-m-subtab${studioSub === 'camera' ? ' active' : ''}`}
                      onClick={() => setStudioSub('camera')}
                    >
                      <Video size={13} />
                      <span>{t('摄像机', 'Camera')}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="om-m-sheet-body">
                {activeTab === 'models' && modelsSub === 'assets' && <AssetsPaneBody />}
                {activeTab === 'models' && modelsSub === 'outliner' && (
                  <MobileOutlinerPane onAddModel={() => setModelsSub('assets')} />
                )}
                {activeTab === 'models' && modelsSub === 'snapshots' && (
                  <SnapshotsPaneBody onOpenJobsModal={() => patchSearch({ modal: 'jobs' })} />
                )}

                {activeTab === 'shape' && shapeSub === 'shape' && <ShapeInspectorTab />}
                {activeTab === 'shape' && shapeSub === 'transform' && <TransformInspectorTab />}
                {activeTab === 'shape' && shapeSub === 'tools' && (
                  <ToolsInspectorTab onOpenModal={(tab) => patchSearch({ modal: tab })} />
                )}

                {activeTab === 'look' && lookSub === 'materials' && (
                  <MaterialsInspectorTab onOpenImages={() => patchSearch({ modal: 'images' })} />
                )}
                {activeTab === 'look' && lookSub === 'decals' && <DecalsInspectorTab />}

                {activeTab === 'studio' && studioSub === 'lighting' && <LightingInspectorTab />}
                {activeTab === 'studio' && studioSub === 'shadow' && <ShadowInspectorTab />}
                {activeTab === 'studio' && studioSub === 'scene' && (
                  <SceneInspectorTab onOpenShadowTab={() => setStudioSub('shadow')} />
                )}
                {activeTab === 'studio' && studioSub === 'camera' && <CameraInspectorTab />}

                {activeTab === 'render' && (
                  <RenderSidebar
                    mode={mode === 'blender' ? 'blender' : 'photo'}
                    onSetMode={(nextMode) => patchSearch({ mode: nextMode })}
                    onOpenModal={(tab) => patchSearch({ modal: tab })}
                  />
                )}
              </div>
            </section>
          )}
        </div>

        {/* Bottom 5-Tab Mobile Navigation Bar */}
        <nav className="om-m-bottom-nav" role="tablist" aria-label={t('移动端主导航', 'Mobile Navigation')}>
          <button
            type="button"
            role="tab"
            data-mobile-tab="models"
            aria-selected={isEditMode && activeTab === 'models' && sheetSnap !== 'closed'}
            className={`om-m-nav-item${isEditMode && activeTab === 'models' && sheetSnap !== 'closed' ? ' active' : ''}`}
            onClick={() => handleDockTap('models')}
          >
            <LayoutGrid size={19} />
            <span>{t('模型', 'Models')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-mobile-tab="shape"
            aria-selected={isEditMode && activeTab === 'shape' && sheetSnap !== 'closed'}
            className={`om-m-nav-item${isEditMode && activeTab === 'shape' && sheetSnap !== 'closed' ? ' active' : ''}`}
            onClick={() => handleDockTap('shape')}
          >
            <SlidersHorizontal size={19} />
            <span>{t('参数', 'Shape')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-mobile-tab="look"
            aria-selected={isEditMode && activeTab === 'look' && sheetSnap !== 'closed'}
            className={`om-m-nav-item${isEditMode && activeTab === 'look' && sheetSnap !== 'closed' ? ' active' : ''}`}
            onClick={() => handleDockTap('look')}
          >
            <Palette size={19} />
            <span>{t('材质', 'Look')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-mobile-tab="studio"
            aria-selected={isEditMode && activeTab === 'studio' && sheetSnap !== 'closed'}
            className={`om-m-nav-item${isEditMode && activeTab === 'studio' && sheetSnap !== 'closed' ? ' active' : ''}`}
            onClick={() => handleDockTap('studio')}
          >
            <Sun size={19} />
            <span>{t('影棚', 'Studio')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-mobile-tab="render"
            aria-selected={isRenderMode}
            className={`om-m-nav-item render-accent${isRenderMode ? ' active' : ''}`}
            onClick={() => handleDockTap('render')}
          >
            <Camera size={19} />
            <span>{t('渲染', 'Render')}</span>
          </button>
        </nav>

        {/* Floating Toast */}
        {statusToast && (
          <div className={`om-m-toast ${statusToast.kind}`} role="status">
            {statusToast.text}
          </div>
        )}

        {/* Slide-Over Project & Tools Menu */}
        <MobileFileDrawer
          open={menuOpen}
          safeAreaEnabled={safeAreaEnabled}
          onToggleSafeArea={handleToggleSafeArea}
          onClose={() => setMenuOpen(false)}
          onOpenModal={(tab) => patchSearch({ modal: tab })}
          onSwitchToDesktop={onSwitchToDesktop}
        />

        {/* Shared Productivity Modals (Image Manager / Batch Queue / JS Script / MCP) */}
        <StudioModals
          activeTab={activeModal}
          onSelectTab={(tab) => patchSearch({ modal: tab })}
          onClose={() => patchSearch({ modal: undefined })}
        />
      </div>
    </TooltipProvider>
  );
}
