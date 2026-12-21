/**
 * Right Contextual Properties Inspector ("How to Tune What's Active"):
 *  - Preview Mode — Clean 2-Scope Switcher:
 *      - Object Scope (`物体属性 / Object`):
 *          - `shape`     — Selected object geometry & Book2 parameters
 *          - `materials` — Quick PBR finishes, local textures, Fit to Images, Bump & UV
 *          - `decals`    — Surface decals & 3D click-to-place stickers
 *          - `transform` — 60fps live XYZ / Rot / Scale & Put on Floor
 *          - `tools`     — Align, Distribute, Linear/Circular Repeat & Export
 *      - Studio Scope (`影棚环境 / Studio`):
 *          - `lighting`  — Add Scene Lights, HDRI preset, custom .hdr/.exr, Sun key & Fill
 *          - `scene`     — Backdrop, Floor shadow catcher, Grid & Wireframe
 *          - `camera`    — Quick views, Projection, FOV↔mm, XYZ/Target & Depth of Field
 *  - Photo Mode:   Photo Render settings sidebar
 *  - Blender Mode: Blender Cycles / EEVEE export & bridge settings sidebar
 */
import React, { useMemo, useRef, useState } from 'react';
import { useForm } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-store';
import {
  ArrowDownToLine,
  Box,
  Camera,
  Code2,
  Contrast,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Images,
  Lightbulb,
  ListVideo,
  Maximize2,
  Move3d,
  Package,
  Palette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Sticker,
  Trash2,
  Upload,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import { BookType, EnvPresetId, PRESETS_BY_TYPE, StudioBackdropId } from '../book/types';
import { getModelById } from '../models/registry';
import { ControlDef } from '../models/types';
import {
  MATERIAL_PBR_PRESETS,
  getArtworkSlotsForModel,
  getBaseSlotPbrDefaults,
} from '../scene/artworkManager';
import { BACKDROP_OPTIONS, ENV_PRESET_OPTIONS } from '../scene/environments';
import {
  NodeTransform,
  SceneItemState,
  SlotMaterialOverride,
  createDefaultTransform,
  isLightModelId,
} from '../scene/sceneTypes';
import {
  BACKDROP_LABELS,
  BOOK_PRESET_LABELS,
  ENV_PRESET_LABELS,
  MATERIAL_PRESET_LABELS,
  localizeBiText,
  localizeGroupTitle,
  localizeItemName,
  localizeSlotHint,
  useBi,
} from '../studio/i18n';
import { FREE_3D_DEVICE_LIBRARIES } from '../studio/externalModelLibraries';
import { studioController } from '../studio/studioController';
import {
  RightPanelTab,
  StudioModalTab,
  StudioMode,
  liveCameraStore,
  liveTransformStore,
  studioStore,
} from '../studio/studioStore';
import { BlenderOutliner } from './BlenderShelves';
import {
  DccActionRow,
  DccAxisScrubber,
  DccButton,
  DccColorPicker,
  DccEmptyState,
  DccNotice,
  DccSection,
  DccSegmented,
  DccSelect,
  DccSlider,
  DccSplitter,
  DccTextInput,
  DccToggle,
} from './ui/DccControls';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface RailTabItem {
  id: RightPanelTab;
  labelZh: string;
  labelEn: string;
  icon: React.ReactNode;
  tone: 'green' | 'red' | 'violet' | 'orange' | 'blue' | 'amber' | 'indigo' | 'cyan' | 'emerald';
  sepBefore?: boolean;
}

const BLENDER_PROP_RAIL: RailTabItem[] = [
  { id: 'shape', labelZh: '物体形状参数', labelEn: 'Shape & Data Properties', icon: <Box size={15} />, tone: 'green' },
  { id: 'materials', labelZh: '材质与贴图', labelEn: 'Material Properties', icon: <Palette size={15} />, tone: 'red' },
  { id: 'decals', labelZh: '表面贴花', labelEn: 'Surface Decals', icon: <Sticker size={15} />, tone: 'violet' },
  { id: 'transform', labelZh: '位置与变换', labelEn: 'Object Transform', icon: <Move3d size={15} />, tone: 'orange' },
  { id: 'tools', labelZh: '对齐与阵列修改器', labelEn: 'Align & Array Modifiers', icon: <Wrench size={15} />, tone: 'blue' },
  { id: 'lighting', labelZh: '世界光照与 HDRI', labelEn: 'World & Lighting', icon: <Lightbulb size={15} />, tone: 'amber', sepBefore: true },
  { id: 'shadow', labelZh: '地面阴影', labelEn: 'Floor Shadow', icon: <Contrast size={15} />, tone: 'indigo' },
  { id: 'scene', labelZh: '场景背景与网格', labelEn: 'Scene & Backdrop', icon: <Settings size={15} />, tone: 'cyan' },
  { id: 'camera', labelZh: '摄像机与景深', labelEn: 'Camera & DoF', icon: <Video size={15} />, tone: 'emerald' },
];

export function RightDock({
  mode,
  activeTab,
  width,
  onSelectTab,
  onOpenModal,
  onSetMode,
}: {
  mode: StudioMode;
  activeTab: RightPanelTab;
  width: number;
  onSelectTab: (tab: RightPanelTab) => void;
  onOpenModal: (tab: StudioModalTab) => void;
  onSetMode: (mode: StudioMode) => void;
}) {
  const { lang, t } = useBi();
  const outlinerHeight = useSelector(studioStore, (s) => s.outlinerHeight);
  const activeMeta = BLENDER_PROP_RAIL.find((r) => r.id === activeTab) ?? BLENDER_PROP_RAIL[0];

  return (
    <aside className="right-dock bl-right-column" id="right-dock" style={{ width: `${width}px` }}>
      {mode === 'preview' && (
        <>
          {/* Top Pane: Authentic Blender Outliner + Assets + Snapshots */}
          <BlenderOutliner
            height={outlinerHeight}
            onOpenToolsTab={() => onSelectTab('tools')}
            onOpenJobsModal={() => onOpenModal('jobs')}
          />

          <DccSplitter
            direction="horizontal"
            onDelta={(dy) => {
              const next = Math.max(110, Math.min(380, studioStore.state.outlinerHeight + dy));
              studioController.setDockSizes({ outlinerHeight: next });
            }}
          />

          {/* Bottom Pane: Authentic Blender Properties Editor with Color-Coded Vertical Icon Rail */}
          <section className="bl-props-editor" id="bl-props-editor">
            <div className="bl-editor-header">
              <div className="bl-editor-title">
                <span className={`bl-rail-ic-inline tone-${activeMeta.tone}`}>{activeMeta.icon}</span>
                <span>{lang === 'zh' ? activeMeta.labelZh : activeMeta.labelEn}</span>
              </div>
              <span className="bl-editor-sub">{t('属性', 'Properties')}</span>
            </div>

            <div className="bl-props-split">
              <nav className="bl-props-rail" role="tablist" aria-label={t('属性分类图标轨', 'Properties Categories')}>
                {BLENDER_PROP_RAIL.map((item) => {
                  const isActive = activeTab === item.id;
                  const tip = lang === 'zh' ? item.labelZh : item.labelEn;
                  return (
                    <React.Fragment key={item.id}>
                      {item.sepBefore && <span className="bl-rail-sep" />}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-label={tip}
                            data-inspector-tab={item.id}
                            className={`bl-rail-btn tone-${item.tone}${isActive ? ' active' : ''}`}
                            onClick={() => onSelectTab(item.id)}
                          >
                            {item.icon}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="left">{tip}</TooltipContent>
                      </Tooltip>
                    </React.Fragment>
                  );
                })}
              </nav>

              <div className="bl-props-content">
                {activeTab === 'shape' && <ShapeInspectorTab />}
                {activeTab === 'materials' && <MaterialsInspectorTab onOpenImages={() => onOpenModal('images')} />}
                {activeTab === 'decals' && <DecalsInspectorTab />}
                {activeTab === 'transform' && <TransformInspectorTab />}
                {activeTab === 'tools' && <ToolsInspectorTab onOpenModal={onOpenModal} />}
                {activeTab === 'lighting' && <LightingInspectorTab />}
                {activeTab === 'shadow' && <ShadowInspectorTab />}
                {activeTab === 'scene' && <SceneInspectorTab onOpenShadowTab={() => onSelectTab('shadow')} />}
                {activeTab === 'camera' && <CameraInspectorTab />}
              </div>
            </div>
          </section>
        </>
      )}
      {(mode === 'photo' || mode === 'blender') && (
        <RenderSidebar mode={mode} onSetMode={onSetMode} onOpenModal={onOpenModal} />
      )}
    </aside>
  );
}

function useSelectedItem(): SceneItemState | null {
  const items = useSelector(studioStore, (s) => s.sceneItems);
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  return useMemo(() => (selectedUid ? items.find((i) => i.uid === selectedUid) ?? null : null), [items, selectedUid]);
}

const BOOK_TYPE_BY_MODEL_ID: Record<string, BookType> = {
  'book-hardcover': 'hardcover',
  'book-paperback': 'paperback',
  'book-magazine': 'magazine',
  'book-stepback': 'stepback',
  'book-paperback-round': 'paperback-round',
};

function useLocalizedBackdropOptions() {
  const { lang } = useBi();
  return useMemo(
    () =>
      BACKDROP_OPTIONS.map((o) => ({
        value: o.value,
        label: BACKDROP_LABELS[o.value]?.[lang] ?? o.label,
      })),
    [lang],
  );
}

function useLocalizedEnvOptions() {
  const { lang } = useBi();
  return useMemo(
    () =>
      ENV_PRESET_OPTIONS.map((o) => ({
        value: o.value,
        label: ENV_PRESET_LABELS[o.value]?.[lang] ?? o.label,
      })),
    [lang],
  );
}

// -----------------------------------------------------------------------------
// 1. Shape Tab — Object Geometry & Book2 Inspector
// -----------------------------------------------------------------------------
export function ShapeInspectorTab() {
  const { lang, t } = useBi();
  const sel = useSelectedItem();
  const hasSvg = useSelector(studioStore, (s) => s.hasSvg);
  const import3dRef = useRef<HTMLInputElement>(null);
  const [fitMsg, setFitMsg] = useState<{ uid: string; text: string; kind: 'ok' | 'warn' } | null>(null);

  if (!sel) {
    return (
      <div className="panel-scroll">
        <DccEmptyState
          icon={<Box size={22} />}
          title={t('未选中物体', 'No Object Selected')}
          subtitle={t(
            '在左侧「形状库」或顶部「开始」功能区添加模型，或在画布中点击任意物体查看参数。',
            'Add a model from the Left Shapes browser or Home Ribbon, or click any object on stage.',
          )}
        />
      </div>
    );
  }

  const bookType = BOOK_TYPE_BY_MODEL_ID[sel.modelId];
  if (bookType) {
    return <BookShapeInspector sel={sel} bookType={bookType} fitMsg={fitMsg} setFitMsg={setFitMsg} />;
  }

  const model = getModelById(sel.modelId);
  const params = sel.params;

  const groups: [string, ControlDef[]][] = [];
  const gMap = new Map<string, ControlDef[]>();
  for (const c of model.controls) {
    let arr = gMap.get(c.group);
    if (!arr) {
      arr = [];
      gMap.set(c.group, arr);
      groups.push([c.group, arr]);
    }
    arr.push(c);
  }

  const handleAction = (actionKey: string) => {
    if (actionKey === 'browseExternalModel') {
      import3dRef.current?.click();
    } else if (actionKey === 'loadSampleGlb') {
      void studioController.loadSampleGlb(sel.uid);
    } else if (actionKey === 'clearExternalModel') {
      studioController.clearExternalModel(sel.uid);
    }
  };

  return (
    <div className="bx-panel-shell">
      <input
        ref={import3dRef}
        type="file"
        accept=".glb,.gltf,.obj,.stl,.fbx,.dae,.ply"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void studioController.loadExternal3DFile(sel.modelId === 'embedded-model' ? sel.uid : null, f);
        }}
      />

      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{localizeItemName(sel, lang)}</h2>

        {sel.modelId === 'embedded-model' && sel.embeddedModel && (
          <DccNotice kind="ok">
            {sel.embeddedModel.filename} ({sel.embeddedModel.format.toUpperCase()}) ·{' '}
            {sel.embeddedModel.triangleCount.toLocaleString()} {t('三角面', 'tris')} ·{' '}
            {sel.embeddedModel.materialNames.length} {t('个材质', 'mat(s)')}
          </DccNotice>
        )}

        {groups.map(([groupName, defs], idx) => {
          const visibleDefs = defs.filter((d) => !d.showIf || d.showIf(params));
          if (visibleDefs.length === 0) return null;
          return (
            <DccSection key={`${sel.uid}:${groupName}`} title={localizeGroupTitle(groupName, lang)} defaultOpen={idx < 3}>
              {visibleDefs.map((def, i) => {
                if (def.kind === 'slider') {
                  return (
                    <DccSlider
                      key={def.key}
                      label={localizeBiText(def.label, lang)}
                      value={Number(params[def.key] ?? def.min)}
                      min={def.min}
                      max={def.max}
                      step={def.step}
                      unit={def.unit}
                      onChange={(v) => studioController.updateSelectedParam(def.key, v, false)}
                    />
                  );
                }
                if (def.kind === 'checkbox') {
                  return (
                    <DccToggle
                      key={def.key}
                      label={localizeBiText(def.label, lang)}
                      checked={Boolean(params[def.key])}
                      onChange={(v) => studioController.updateSelectedParam(def.key, v, false)}
                    />
                  );
                }
                if (def.kind === 'select') {
                  const shouldReframe =
                    def.key === 'preset' ||
                    def.key === 'shapeType' ||
                    def.key === 'deviceType' ||
                    def.key === 'caseType' ||
                    def.key === 'payload';
                  return (
                    <DccSelect
                      key={def.key}
                      label={localizeBiText(def.label, lang)}
                      value={String(params[def.key] ?? '')}
                      options={def.options.map((o) => ({ value: o.value, label: localizeBiText(o.label, lang) }))}
                      onChange={(v) => studioController.updateSelectedParam(def.key, v, shouldReframe)}
                    />
                  );
                }
                if (def.kind === 'segmented') {
                  return (
                    <DccSegmented
                      key={def.key}
                      label={localizeBiText(def.label, lang)}
                      value={String(params[def.key] ?? '')}
                      options={def.options.map((o) => ({ value: o.value, label: localizeBiText(o.label, lang) }))}
                      onChange={(v) => studioController.updateSelectedParam(def.key, v, false)}
                    />
                  );
                }
                if (def.kind === 'text') {
                  return (
                    <DccTextInput
                      key={def.key}
                      label={localizeBiText(def.label, lang)}
                      value={String(params[def.key] ?? '')}
                      placeholder={def.placeholder ? localizeBiText(def.placeholder, lang) : undefined}
                      onChange={(v) => studioController.updateSelectedParam(def.key, v, false)}
                    />
                  );
                }
                if (def.kind === 'color') {
                  return (
                    <DccColorPicker
                      key={def.key}
                      label={localizeBiText(def.label, lang)}
                      value={String(params[def.key] ?? '#ffffff')}
                      onChange={(v) => studioController.updateSelectedParam(def.key, v, false)}
                    />
                  );
                }
                if (def.kind === 'action') {
                  return (
                    <DccButton
                      key={def.key}
                      variant={def.variant === 'accent' ? 'slate' : 'soft'}
                      data-shape-action={def.key}
                      onClick={() => handleAction(def.key)}
                    >
                      {localizeBiText(def.label, lang)}
                    </DccButton>
                  );
                }
                if (def.kind === 'action-row') {
                  return (
                    <DccActionRow
                      key={def.key}
                      label={localizeBiText(def.label, lang)}
                      buttons={def.buttons.map((b) => ({ action: b.action, label: localizeBiText(b.label, lang) }))}
                      onAction={(act) => studioController.applyQuickPose(sel.uid, act)}
                    />
                  );
                }
                return (
                  <div key={`note-${i}`} className="ctrl-hint">
                    {localizeBiText(def.text, lang)}
                  </div>
                );
              })}
            </DccSection>
          );
        })}

        {(sel.modelId === 'embedded-model' || sel.modelId.startsWith('device-')) && (
          <DccSection
            key={`${sel.uid}:external-3d-libs`}
            title={
              sel.modelId === 'embedded-model'
                ? t('免费设备 3D 模型站直达', 'Free 3D Device Model Libraries')
                : t('导入更多品牌 3D 实机 (.GLB / .FBX)', 'Import Brand 3D Models (.GLB / .FBX)')
            }
            defaultOpen={sel.modelId === 'embedded-model'}
          >
            {sel.modelId.startsWith('device-') && (
              <DccButton variant="slate" onClick={() => import3dRef.current?.click()}>
                <Upload size={12} />
                <span>{t('导入本地 3D 实机 (.glb / .fbx / .obj)', 'Import Local 3D (.glb / .fbx / .obj)')}</span>
              </DccButton>
            )}
            <div className="bl-cc0-card" aria-label={t('免费 3D 设备模型资源站', 'Free 3D Device Libraries')}>
              {FREE_3D_DEVICE_LIBRARIES.map((grp) => (
                <div key={grp.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div className="bl-cc0-head">
                    <span>{t(grp.titleZh, grp.titleEn)}</span>
                    <span className="bl-cc0-badge">{grp.id === 'general' ? 'CC0 / FREE' : 'GLB'}</span>
                  </div>
                  <div className="bl-cc0-grid">
                    {grp.links.map((link) => (
                      <a
                        key={link.url}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bl-cc0-link"
                        title={t(link.tipZh, link.tipEn)}
                      >
                        <span>{t(link.nameZh, link.nameEn)}</span>
                        <ExternalLink size={10} />
                      </a>
                    ))}
                  </div>
                </div>
              ))}
              <div className="bl-cc0-hint">
                {t(
                  '下载手机 / 笔记本 / 平板 / 显示器 .glb/.fbx/.obj 后直接拖入 3D 视口；再到「材质」面板选中屏幕槽位，可换图并一键开启防反光磨砂屏与自发光。',
                  'Download .glb/.fbx/.obj for phones, laptops, tablets or monitors and drop onto the 3D stage; enable Anti-Glare / Matte screen & emissive glow in Materials.',
                )}
              </div>
            </div>
          </DccSection>
        )}

        {hasSvg && (
          <DccButton variant="slate" onClick={() => studioController.exportSvg()}>
            <Download size={13} />
            <span>{t('导出矢量刀版 SVG', 'Export Dieline SVG')}</span>
          </DccButton>
        )}

        <DccButton variant="soft" onClick={() => studioController.resetSelectedModel()}>
          <span>{t('恢复默认尺寸', 'Reset Dimensions')}</span>
        </DccButton>
      </div>
    </div>
  );
}

function BookShapeInspector({
  sel,
  bookType,
  fitMsg,
  setFitMsg,
}: {
  sel: SceneItemState;
  bookType: BookType;
  fitMsg: { uid: string; text: string; kind: 'ok' | 'warn' } | null;
  setFitMsg: React.Dispatch<React.SetStateAction<{ uid: string; text: string; kind: 'ok' | 'warn' } | null>>;
}) {
  const { lang, t } = useBi();
  const p = sel.params;
  const presets = PRESETS_BY_TYPE[bookType];
  const presetOpts = presets.map((pr) => ({
    value: pr.id,
    label: BOOK_PRESET_LABELS[pr.id]?.[lang] ?? pr.label,
  }));
  const isManual = p.preset === 'Manual';
  const isComplexLeaves = Boolean(p.complexLeaves);

  const setP = (key: string, val: string | number | boolean, reframe = false) =>
    studioController.updateSelectedParam(key, val, reframe);

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{localizeItemName(sel, lang)}</h2>

        <div className="bx-core-block">
          <DccSlider
            label={t('宽度', 'Width')}
            value={Number(p.width ?? 15)}
            min={6}
            max={30}
            step={0.01}
            unit="cm"
            onChange={(v) => setP('width', v)}
          />
          <DccSlider
            label={t('高度', 'Height')}
            value={Number(p.height ?? 21)}
            min={8}
            max={36}
            step={0.01}
            unit="cm"
            onChange={(v) => setP('height', v)}
          />
          <DccSlider
            label={t('厚度', 'Thickness')}
            value={Number(p.thickness ?? 1.43)}
            min={0.25}
            max={8}
            step={0.01}
            unit="cm"
            onChange={(v) => setP('thickness', v)}
          />
          <DccToggle
            label={t('包裹封面图像', 'Wrap cover artwork')}
            checked={Boolean(p.wrapCover)}
            onChange={(v) => setP('wrapCover', v)}
          />

          <DccButton
            variant="slate"
            id="insp-fit-images-btn"
            onClick={() => {
              const summary = studioController.fitToImages(sel.uid);
              if (summary) {
                setFitMsg({ uid: sel.uid, text: summary, kind: 'ok' });
              } else {
                setFitMsg({
                  uid: sel.uid,
                  text:
                    Object.keys(sel.artworks ?? {}).length === 0
                      ? t(
                          '请先切到「材质」标签上传封面图片，再点击适应图像。',
                          'Upload a cover texture in Materials first, then click Fit to Images.',
                        )
                      : t('当前比例已与图片匹配，无需调整尺寸。', 'Dimensions already match uploaded artwork aspect ratio.'),
                  kind: 'warn',
                });
              }
            }}
          >
            {t('适应图像', 'Fit to Images')}
          </DccButton>
          {fitMsg && fitMsg.uid === sel.uid && <DccNotice kind={fitMsg.kind}>{fitMsg.text}</DccNotice>}
        </div>

        <DccSection title={t('形状', 'Shape')} defaultOpen>
          <DccSelect
            label={t('预设', 'Preset')}
            value={String(p.preset ?? 'Closed')}
            options={presetOpts}
            onChange={(v) => setP('preset', v, true)}
          />

          {isManual && (
            <div className="bx-manual-sub">
              <DccSelect
                label={t('页面分块数', 'Page Blocks')}
                value={String(p.splitCount ?? 2)}
                options={[
                  { value: '1', label: t('1 块 · 仅开封面', '1 Block · Cover Only') },
                  { value: '2', label: t('2 块 · 任意位置部分翻开', '2 Blocks · Partial Open') },
                  { value: '3', label: t('3 块 · 局部悬空翻页', '3 Blocks · Floating Page') },
                ]}
                onChange={(v) => setP('splitCount', Number(v))}
              />
              <DccSlider
                label={t('封面张开角', 'Front Cover Angle')}
                value={Number(p.frontCoverAngle ?? 115)}
                min={0}
                max={180}
                step={1}
                unit="°"
                onChange={(v) => setP('frontCoverAngle', v)}
              />
              {Number(p.splitCount ?? 2) >= 2 && (
                <>
                  <DccSlider
                    label={t('翻起页角度', 'Lifted Pages Angle')}
                    value={Number(p.liftedPagesAngle ?? 102)}
                    min={0}
                    max={175}
                    step={1}
                    unit="°"
                    onChange={(v) => setP('liftedPagesAngle', v)}
                  />
                  <DccSlider
                    label={t('翻开页位', 'Split Ratio')}
                    value={Number(p.openSplitRatio ?? 0.35)}
                    min={0.05}
                    max={0.95}
                    step={0.02}
                    onChange={(v) => setP('openSplitRatio', v)}
                  />
                </>
              )}
              {Number(p.splitCount ?? 2) >= 3 && (
                <DccSlider
                  label={t('悬空页角度', 'Floating Page Angle')}
                  value={Number(p.floatingPageAngle ?? 56)}
                  min={10}
                  max={165}
                  step={1}
                  unit="°"
                  onChange={(v) => setP('floatingPageAngle', v)}
                />
              )}
              <DccSlider
                label={t('封底抬角', 'Back Cover Lift')}
                value={Number(p.backCoverAngle ?? 0)}
                min={0}
                max={55}
                step={1}
                unit="°"
                onChange={(v) => setP('backCoverAngle', v)}
              />
              <DccSlider
                label={t('纸页弧度', 'Page Arch Curl')}
                value={Number(p.pageArchCurl ?? 0.45)}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => setP('pageArchCurl', v)}
              />
            </div>
          )}

          <DccButton
            variant="soft"
            id="insp-open-curve-editor"
            onClick={() => studioController.setBottomDockOpen(true)}
          >
            {t('编辑书 · 2D 曲线', 'Edit Book · 2D Curve')}
          </DccButton>
        </DccSection>

        <DccSection title={t('封面', 'Cover')} defaultOpen>
          <DccSlider
            label={t('封面厚度', 'Cover Thickness')}
            value={Number(p.coverThickness ?? 0.02)}
            min={0.01}
            max={0.5}
            step={0.005}
            unit="cm"
            onChange={(v) => setP('coverThickness', v)}
          />

          {bookType !== 'hardcover' && (
            <DccToggle
              label={t('将图稿包裹到封面边缘', 'Wrap artwork to cover edge')}
              checked={Boolean(p.wrapArtworkToCoverEdge)}
              onChange={(v) => setP('wrapArtworkToCoverEdge', v)}
            />
          )}

          {bookType === 'hardcover' && (
            <>
              <DccToggle label={t('平脊书背', 'Flat Spine')} checked={Boolean(p.flatSpine)} onChange={(v) => setP('flatSpine', v)} />
              <DccSlider label={t('书壳圆角', 'Cover Radius')} value={Number(p.coverRadius ?? 0.1)} min={0.01} max={0.3} step={0.01} unit="cm" onChange={(v) => setP('coverRadius', v)} />
              <DccSlider label={t('包边翻折', 'Wrapped Artwork')} value={Number(p.wrappedArtwork ?? 0.01)} min={0} max={2.5} step={0.05} unit="cm" onChange={(v) => setP('wrappedArtwork', v)} />
              <DccSlider label={t('书槽宽度', 'Joint Width')} value={Number(p.jointWidth ?? 0.3)} min={0.1} max={2.0} step={0.05} unit="cm" onChange={(v) => setP('jointWidth', v)} />
              <DccSlider label={t('书槽深度', 'Joint Depth')} value={Number(p.jointDepth ?? 0.05)} min={0} max={0.3} step={0.01} unit="cm" onChange={(v) => setP('jointDepth', v)} />
              <DccSlider label={t('书槽偏移', 'Joint Offset')} value={Number(p.jointOffset ?? 0)} min={0} max={3.0} step={0.05} unit="cm" onChange={(v) => setP('jointOffset', v)} />
              <DccSlider label={t('飘口间隙', 'Leaves-Cover Gap')} value={Number(p.leavesCoverGap ?? 0.3)} min={0} max={1.0} step={0.05} unit="cm" onChange={(v) => setP('leavesCoverGap', v)} />
            </>
          )}

          {bookType === 'stepback' && (
            <DccSlider label={t('错层短封面宽', 'Stepback Width')} value={Number(p.stepbackWidth ?? 11.4)} min={4} max={26} step={0.2} unit="cm" onChange={(v) => setP('stepbackWidth', v)} />
          )}

          {(bookType === 'paperback' || bookType === 'paperback-round' || bookType === 'stepback') && (
            <>
              <DccSlider label={t('外角圆角半径', 'Corner Radius')} value={Number(p.cornerRadius ?? 0)} min={0} max={3.0} step={0.1} unit="cm" onChange={(v) => setP('cornerRadius', v)} />
              <DccSlider label={t('书脊拱弧调节', 'Leaves Adjustment')} value={Number(p.leavesAdjustment ?? 0)} min={-1} max={1} step={0.05} onChange={(v) => setP('leavesAdjustment', v)} />
            </>
          )}
        </DccSection>

        {bookType === 'hardcover' && (
          <DccSection title={t('护封与堵头布', 'Dust Jacket & Headband')} defaultOpen={Boolean(p.showDustJacket)}>
            <DccToggle label={t('显示护封', 'Show Dust Jacket')} checked={Boolean(p.showDustJacket)} onChange={(v) => setP('showDustJacket', v)} />
            {Boolean(p.showDustJacket) && (
              <>
                <DccSlider label={t('护封展开总宽', 'Jacket Width')} value={Number(p.dustJacketWidth ?? 48)} min={34} max={72} step={1} unit="cm" onChange={(v) => setP('dustJacketWidth', v)} />
                <DccSlider label={t('护封厚度', 'Jacket Thickness')} value={Number(p.dustJacketThickness ?? 0.01)} min={0.005} max={0.06} step={0.005} unit="cm" onChange={(v) => setP('dustJacketThickness', v)} />
              </>
            )}
            <DccSlider label={t('堵头布厚度', 'Headband Thickness')} value={Number(p.headbandThickness ?? 0.075)} min={0.02} max={0.25} step={0.01} unit="cm" onChange={(v) => setP('headbandThickness', v)} />
            <DccSlider label={t('堵头布高度', 'Headband Height')} value={Number(p.headbandHeight ?? 0.1)} min={0.05} max={0.4} step={0.01} unit="cm" onChange={(v) => setP('headbandHeight', v)} />
          </DccSection>
        )}

        <DccSection title={t('书页', 'Pages')} defaultOpen>
          <DccSlider label={t('每厘米书脊的书页数', 'Pages per cm')} value={Number(p.leavesPerCm ?? 100)} min={20} max={260} step={10} onChange={(v) => setP('leavesPerCm', v)} />
          <DccToggle label={t('随机化书页', 'Randomize pages')} checked={isComplexLeaves} onChange={(v) => setP('complexLeaves', v)} />
          <DccSlider label={t('水平偏移限制', 'Horizontal offset limit')} value={Number(p.leavesOffsetH ?? 0.01)} min={0.005} max={0.16} step={0.005} unit="cm" disabled={!isComplexLeaves} onChange={(v) => setP('leavesOffsetH', v)} />
          <DccSlider label={t('垂直偏移限制', 'Vertical offset limit')} value={Number(p.leavesOffsetV ?? 0.01)} min={0.005} max={0.12} step={0.005} unit="cm" disabled={!isComplexLeaves} onChange={(v) => setP('leavesOffsetV', v)} />
          <DccToggle label={t('三面书口包裹贴图', 'Wrap page-edge mapping')} checked={Boolean(p.leavesWrapMapping)} onChange={(v) => setP('leavesWrapMapping', v)} />
          <DccSlider label={t('网格精度 (LOD)', 'Mesh Detail (LOD)')} value={Number(p.lod ?? 1.0)} min={0.4} max={2.5} step={0.1} onChange={(v) => setP('lod', v)} />
        </DccSection>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 2. Materials Tab (with Built-in Quick PBR Swatches + Local Textures + UV)
// -----------------------------------------------------------------------------
export function MaterialsInspectorTab({ onOpenImages }: { onOpenImages: () => void }) {
  const { lang, t } = useBi();
  const sel = useSelectedItem();
  const [notice, setNotice] = useState<{ uid: string; text: string; kind: 'ok' | 'warn' } | null>(null);
  const baseMats = studioController.getBaseMaterials();

  if (!sel) {
    return (
      <div className="panel-scroll">
        <DccEmptyState
          icon={<Palette size={22} />}
          title={t('未选中物体', 'No Object Selected')}
          subtitle={t('请先选中任意物体，以上传本地贴图与调节 PBR 材质。', 'Select any object to upload textures and edit PBR materials.')}
        />
      </div>
    );
  }

  const slots = getArtworkSlotsForModel(sel.modelId, sel.params, sel.embeddedModel);
  const artCount = Object.keys(sel.artworks ?? {}).length;
  const ovCount = Object.keys(sel.materialOverrides ?? {}).length;

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{t('材质与贴图', 'Materials')}</h2>
        <div className="bx-panel-sub">
          {localizeItemName(sel, lang)} · {artCount} {t('张贴图', 'maps')} · {ovCount} {t('项覆盖', 'overrides')}
        </div>

        {isLightModelId(sel.modelId) ? (
          <DccEmptyState
            title={t('灯光节点', 'Light Node')}
            subtitle={t('请在「形状」标签调节灯光颜色、功率与光束角度。', 'Adjust light color, power & beam angle in the Shape tab.')}
          />
        ) : slots.length === 0 ? (
          <DccEmptyState
            title={t('暂无材质槽位', 'No Material Slots')}
            subtitle={t('导入 3D 模型或切换变体后可在此上传材质贴图。', 'Import a 3D model or choose a variant to edit material slots.')}
          />
        ) : (
          <>
            <DccSection title={t('快捷质感预设', 'Quick PBR Finishes')} defaultOpen={false}>
              <div className="mat-preset-row">
                {MATERIAL_PBR_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="mat-preset-pill"
                    onClick={() => studioController.applyMaterialPresetToSelected(p.label, p.override)}
                  >
                    {MATERIAL_PRESET_LABELS[p.label]?.[lang] ?? p.label}
                  </button>
                ))}
              </div>
            </DccSection>

            <div className="btn-grid-2">
              <DccButton
                variant="slate"
                disabled={artCount === 0}
                onClick={() => {
                  const summary = studioController.fitToImages(sel.uid);
                  setNotice(
                    summary
                      ? { uid: sel.uid, text: summary, kind: 'ok' }
                      : { uid: sel.uid, text: t('当前尺寸已与图片比例一致。', 'Dimensions already match image ratio.'), kind: 'warn' },
                  );
                }}
              >
                <Maximize2 size={12} />
                <span>{t('适应图像', 'Fit to Images')}</span>
              </DccButton>
              <DccButton
                variant="soft"
                disabled={artCount === 0 && ovCount === 0}
                onClick={() => {
                  setNotice(null);
                  studioController.resetAllMaterials(sel.uid);
                }}
              >
                <span>{t('重置材质', 'Reset All')}</span>
              </DccButton>
            </div>

            <DccButton variant="flat" onClick={onOpenImages}>
              <Images size={13} />
              <span>{t('场景图片资产管理器', 'Scene Image Asset Manager')}</span>
            </DccButton>

            {notice && notice.uid === sel.uid && <DccNotice kind={notice.kind}>{notice.text}</DccNotice>}

            {slots.map((slot) => {
              const entry = sel.artworks?.[slot.key];
              const ov = sel.materialOverrides?.[slot.key];
              const basePbr = baseMats
                ? getBaseSlotPbrDefaults(baseMats, slot)
                : { color: '#ffffff', roughness: 0.5, metalness: 0.05 };
              return (
                <MaterialSlotCard
                  key={`${sel.uid}:${slot.key}`}
                  uid={sel.uid}
                  slot={slot}
                  entry={entry}
                  ov={ov}
                  basePbr={basePbr}
                  onNotice={(text, kind) => setNotice({ uid: sel.uid, text, kind })}
                />
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

function MaterialSlotCard({
  uid,
  slot,
  entry,
  ov,
  basePbr,
  onNotice,
}: {
  uid: string;
  slot: ReturnType<typeof getArtworkSlotsForModel>[number];
  entry: SceneItemState['artworks'][string] | undefined;
  ov: SlotMaterialOverride | undefined;
  basePbr: { color: string; roughness: number; metalness: number };
  onNotice: (text: string, kind: 'ok' | 'warn') => void;
}) {
  const { lang, t } = useBi();
  const fileRef = useRef<HTMLInputElement>(null);
  const bumpRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const effectiveColor = ov?.color ?? (entry ? '#ffffff' : basePbr.color);
  const effectiveRough = ov?.roughness ?? basePbr.roughness;
  const effectiveMetal = ov?.metalness ?? basePbr.metalness;
  const slotTitle = localizeBiText(slot.label, lang);
  const slotHint = localizeSlotHint(slot.hint, lang);

  const emitPbr = (patch: Partial<SlotMaterialOverride>) => {
    studioController.updateMaterialOverride(uid, slot.key, { ...(ov ?? {}), ...patch });
  };

  const handleImageFile = async (f: File) => {
    try {
      const msg = await studioController.uploadArtwork(uid, slot.key, f);
      onNotice(msg, 'ok');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : `Failed to load ${f.name}`, 'warn');
    }
  };

  return (
    <div
      className={`mat-slot-card${entry ? ' has-artwork' : ''}${dragOver ? ' drag-over' : ''}`}
      data-slot-key={slot.key}
      onDragOver={(e) => {
        if (e.dataTransfer?.types.includes('Files')) {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'copy';
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(e) => {
        setDragOver(false);
        const files = e.dataTransfer?.files;
        if (!files || files.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const imgFile = Array.from(files).find(
          (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|svg|bmp)$/i.test(f.name),
        );
        if (imgFile) void handleImageFile(imgFile);
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml,image/bmp,image/*"
        data-slot-upload={slot.key}
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleImageFile(f);
        }}
      />

      <div className="mat-slot-top">
        <div className="mat-thumb" title={t('点击或拖入本地图片', 'Click or drop image file')} onClick={() => fileRef.current?.click()}>
          {entry ? (
            <img src={entry.dataUrl} alt={slotTitle} />
          ) : (
            <div className="mat-thumb-empty" style={{ background: effectiveColor }}>
              <ImageIcon size={13} />
            </div>
          )}
        </div>
        <div className="mat-slot-info">
          <div className="mat-slot-title">{slotTitle}</div>
          <div className="mat-slot-meta">
            {entry ? `${entry.filename} · ${entry.width}×${entry.height}` : slotHint}
          </div>
        </div>
        <div className="mat-slot-btns">
          <button type="button" className="dcc-mini-chip" onClick={() => fileRef.current?.click()}>
            {entry ? t('替换', 'Swap') : t('上传', 'Load')}
          </button>
          {entry && (
            <button type="button" className="dcc-mini-chip del" onClick={() => studioController.clearArtwork(uid, slot.key)}>
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      <div className="mat-pbr-stack">
        <div className="mat-pbr-tint-row">
          <div className="mat-pbr-tint-picker">
            <DccColorPicker
              label={t('基础色调', 'Base Tint')}
              value={effectiveColor}
              onChange={(hex) => emitPbr({ color: hex })}
            />
          </div>
          {ov && Object.keys(ov).length > 0 && (
            <button
              type="button"
              className="mat-pbr-reset"
              title={t('重置此槽位 PBR', 'Reset slot PBR')}
              onClick={() => studioController.updateMaterialOverride(uid, slot.key, null)}
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
        <DccSlider
          label={t('粗糙度', 'Roughness')}
          value={effectiveRough}
          min={0}
          max={1}
          step={0.02}
          onChange={(v) => emitPbr({ roughness: v })}
        />
        <DccSlider
          label={t('金属度', 'Metalness')}
          value={effectiveMetal}
          min={0}
          max={1}
          step={0.02}
          onChange={(v) => emitPbr({ metalness: v })}
        />
        {slot.key.startsWith('emb_') && (
          <>
            <DccSelect
              label={t('屏幕防反光镀膜', 'Screen Coating')}
              value={ov?.screenCoating ?? 'default'}
              options={[
                { value: 'default', label: t('默认材质', 'Default Material') },
                { value: 'glossy', label: t('高清镜面玻璃', 'Glossy Glass') },
                { value: 'anti-glare', label: t('防反光纳米蚀刻', 'Anti-Glare Nano-Texture') },
                { value: 'matte-paper', label: t('重度磨砂类纸膜', 'Matte Frosted / Paper') },
              ]}
              onChange={(v) =>
                emitPbr({
                  screenCoating: v as SlotMaterialOverride['screenCoating'],
                  ...(v !== 'default' && ov?.emissiveScreen === undefined ? { emissiveScreen: true, emissiveIntensity: 0.55 } : {}),
                })
              }
            />
            <DccToggle
              label={t('屏幕自发光（导入屏幕防发黑）', 'Emissive Screen Glow')}
              checked={Boolean(ov?.emissiveScreen)}
              onChange={(v) => emitPbr({ emissiveScreen: v, ...(v && ov?.emissiveIntensity === undefined ? { emissiveIntensity: 0.55 } : {}) })}
            />
            {ov?.emissiveScreen && (
              <DccSlider
                label={t('自发光亮度', 'Screen Luminance')}
                value={ov.emissiveIntensity ?? 0.55}
                min={0}
                max={1.6}
                step={0.05}
                onChange={(v) => emitPbr({ emissiveIntensity: v })}
              />
            )}
          </>
        )}
      </div>

      <details className="mat-adv-details">
        <summary>{t('高级 PBR · 凹凸贴图 · UV 裁切', 'Advanced PBR · Bump · UV')}</summary>
        <div className="mat-adv-body">
          <div className="mat-preset-row">
            {MATERIAL_PBR_PRESETS.map((p) => (
              <button key={p.label} type="button" className="mat-preset-pill" onClick={() => emitPbr(p.override)}>
                {MATERIAL_PRESET_LABELS[p.label]?.[lang] ?? p.label}
              </button>
            ))}
          </div>
          {!slot.key.startsWith('emb_') && (
            <>
              <DccSelect
                label={t('屏幕防反光镀膜', 'Screen Coating')}
                value={ov?.screenCoating ?? 'default'}
                options={[
                  { value: 'default', label: t('默认材质', 'Default Material') },
                  { value: 'glossy', label: t('高清镜面玻璃', 'Glossy Glass') },
                  { value: 'anti-glare', label: t('防反光纳米蚀刻', 'Anti-Glare Nano-Texture') },
                  { value: 'matte-paper', label: t('重度磨砂类纸膜', 'Matte Frosted / Paper') },
                ]}
                onChange={(v) => emitPbr({ screenCoating: v as SlotMaterialOverride['screenCoating'] })}
              />
              <DccToggle
                label={t('屏幕自发光', 'Emissive Screen Glow')}
                checked={Boolean(ov?.emissiveScreen)}
                onChange={(v) => emitPbr({ emissiveScreen: v, ...(v && ov?.emissiveIntensity === undefined ? { emissiveIntensity: 0.55 } : {}) })}
              />
              {ov?.emissiveScreen && (
                <DccSlider
                  label={t('自发光亮度', 'Screen Luminance')}
                  value={ov.emissiveIntensity ?? 0.55}
                  min={0}
                  max={1.6}
                  step={0.05}
                  onChange={(v) => emitPbr({ emissiveIntensity: v })}
                />
              )}
            </>
          )}
          <DccSlider label={t('清漆光油', 'Clearcoat')} value={ov?.clearcoat ?? 0} min={0} max={1} step={0.02} onChange={(v) => emitPbr({ clearcoat: v })} />
          <DccSlider label={t('玻璃透射', 'Transmission')} value={ov?.transmission ?? 0} min={0} max={1} step={0.02} onChange={(v) => emitPbr({ transmission: v })} />
          <DccSlider label={t('折射率 (IOR)', 'IOR')} value={ov?.ior ?? 1.5} min={1.0} max={2.4} step={0.02} onChange={(v) => emitPbr({ ior: v })} />
          <DccSlider label={t('不透明度', 'Opacity')} value={ov?.opacity ?? 1} min={0.05} max={1} step={0.02} onChange={(v) => emitPbr({ opacity: v })} />

          <input
            ref={bumpRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void studioController.uploadBumpMap(uid, slot.key, f);
            }}
          />
          <div className="mat-bump-row">
            <span className="mat-slot-meta">
              {ov?.bumpFilename ? `${t('凹凸图', 'Bump')}: ${ov.bumpFilename}` : t('凹凸 / 浮雕贴图: 无', 'Bump Map: None')}
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" className="dcc-mini-chip" onClick={() => bumpRef.current?.click()}>
                {ov?.bumpDataUrl ? t('替换', 'Swap') : t('上传', 'Load')}
              </button>
              {ov?.bumpDataUrl && (
                <button type="button" className="dcc-mini-chip del" onClick={() => studioController.clearBumpMap(uid, slot.key)}>
                  <X size={11} />
                </button>
              )}
            </div>
          </div>
          {ov?.bumpDataUrl && (
            <DccSlider label={t('凹凸深度', 'Bump Scale')} value={ov.bumpScale ?? 0.06} min={0} max={0.2} step={0.01} onChange={(v) => emitPbr({ bumpScale: v })} />
          )}

          <DccSlider label={t('UV 偏移 X', 'UV Offset X')} value={ov?.uvOffsetX ?? 0} min={-1} max={1} step={0.02} onChange={(v) => emitPbr({ uvOffsetX: v })} />
          <DccSlider label={t('UV 偏移 Y', 'UV Offset Y')} value={ov?.uvOffsetY ?? 0} min={-1} max={1} step={0.02} onChange={(v) => emitPbr({ uvOffsetY: v })} />
          <DccSlider label={t('UV 缩放 X', 'UV Scale X')} value={ov?.uvScaleX ?? 1} min={0.2} max={4} step={0.05} unit="×" onChange={(v) => emitPbr({ uvScaleX: v })} />
          <DccSlider label={t('UV 缩放 Y', 'UV Scale Y')} value={ov?.uvScaleY ?? 1} min={0.2} max={4} step={0.05} unit="×" onChange={(v) => emitPbr({ uvScaleY: v })} />
          <DccSlider label={t('UV 旋转', 'UV Rotation')} value={ov?.uvRotation ?? 0} min={-180} max={180} step={5} unit="°" onChange={(v) => emitPbr({ uvRotation: v })} />
          <DccToggle label={t('UV 平铺重复', 'UV Tile Repeat')} checked={Boolean(ov?.uvRepeat)} onChange={(v) => emitPbr({ uvRepeat: v })} />
        </div>
      </details>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 3. Decals Tab
// -----------------------------------------------------------------------------
export function DecalsInspectorTab() {
  const { lang, t } = useBi();
  const sel = useSelectedItem();
  const decalPickActive = useSelector(studioStore, (s) => s.decalPickActive);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!sel) {
    return (
      <div className="panel-scroll">
        <DccEmptyState
          icon={<Sticker size={22} />}
          title={t('未选中物体', 'No Object Selected')}
          subtitle={t('请先选中任意 3D 产品模型，再添加表面贴花。', 'Select any 3D product mesh to attach surface decals.')}
        />
      </div>
    );
  }

  const decals = sel.decals ?? [];

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{t('表面贴花', 'Surface Decals')}</h2>
        <div className="bx-panel-sub">
          {localizeItemName(sel, lang)} · {decals.length} {t('张贴花', 'decal(s)')}
        </div>

        {isLightModelId(sel.modelId) ? (
          <DccEmptyState
            title={t('灯光节点', 'Light Node')}
            subtitle={t('贴花仅适用于 3D 产品模型。', 'Decals apply to 3D product meshes only.')}
          />
        ) : (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/svg+xml,image/webp,image/*"
              data-decal-upload="true"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void studioController.addDecalFile(sel.uid, f);
              }}
            />

            <div className="btn-grid-2">
              <DccButton variant="slate" onClick={() => fileRef.current?.click()}>
                <Upload size={12} />
                <span>{t('上传贴纸', 'Upload PNG')}</span>
              </DccButton>
              <DccButton variant="soft" id="insp-add-sample-decal" onClick={() => studioController.addSampleDecal(sel.uid)}>
                <Sparkles size={12} />
                <span>{t('烫金印章', 'Foil Seal')}</span>
              </DccButton>
            </div>

            <DccButton
              variant={decalPickActive ? 'primary' : 'accent'}
              onClick={() => studioController.toggleDecalPickMode(!decalPickActive)}
            >
              <Crosshair size={13} />
              <span>
                {decalPickActive
                  ? t('请在 3D 模型表面点击贴附 (点击取消)', 'Click 3D surface to place (click to cancel)')
                  : t('在 3D 模型表面点选贴附位置', 'Click-to-Place Decal on 3D Surface')}
              </span>
            </DccButton>

            {decals.length === 0 ? (
              <DccEmptyState
                icon={<Sticker size={20} />}
                title={t('暂无表面贴花', 'No Decals Attached')}
                subtitle={t(
                  '上传透明 PNG/SVG 贴纸或点击「烫金印章」快速试贴。',
                  'Upload a transparent PNG/SVG sticker or click Foil Seal to test.',
                )}
              />
            ) : (
              decals.map((dec) => (
                <div key={dec.id} className="decal-item-card">
                  <div className="mat-slot-top">
                    <img className="decal-mini-thumb" src={dec.dataUrl} alt={dec.filename} />
                    <div className="mat-slot-info">
                      <div className="mat-slot-title">{dec.filename}</div>
                      <div className="mat-slot-meta">
                        {dec.width.toFixed(1)}×{dec.height.toFixed(1)} cm
                      </div>
                    </div>
                    <button type="button" className="dcc-mini-chip del" onClick={() => studioController.deleteDecal(sel.uid, dec.id)}>
                      <Trash2 size={11} />
                    </button>
                  </div>
                  <DccSlider
                    label={t('尺寸', 'Size')}
                    value={dec.width}
                    min={0.8}
                    max={16}
                    step={0.2}
                    unit="cm"
                    onChange={(v) => {
                      const ratio = dec.height / Math.max(0.2, dec.width);
                      studioController.updateDecal(sel.uid, dec.id, {
                        width: v,
                        height: Math.round(v * ratio * 10) / 10,
                      });
                    }}
                  />
                  <DccSlider
                    label={t('旋转角', 'Rotation')}
                    value={dec.rotation[2]}
                    min={-180}
                    max={180}
                    step={5}
                    unit="°"
                    onChange={(v) =>
                      studioController.updateDecal(sel.uid, dec.id, {
                        rotation: [dec.rotation[0], dec.rotation[1], v],
                      })
                    }
                  />
                  <DccSlider
                    label={t('不透明度', 'Opacity')}
                    value={dec.opacity}
                    min={0.1}
                    max={1}
                    step={0.05}
                    onChange={(v) => studioController.updateDecal(sel.uid, dec.id, { opacity: v })}
                  />
                </div>
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 4. Transform Tab (60fps `liveTransformStore`)
// -----------------------------------------------------------------------------
export function TransformInspectorTab() {
  const { lang, t } = useBi();
  const sel = useSelectedItem();
  const liveState = useSelector(liveTransformStore, (s) => s);

  if (!sel) {
    return (
      <div className="panel-scroll">
        <DccEmptyState
          icon={<Move3d size={22} />}
          title={t('未选中物体', 'No Object Selected')}
          subtitle={t('选中任意物体即可调节位置、旋转与缩放。', 'Select any object to edit Position, Rotation & Scale.')}
        />
      </div>
    );
  }

  const cur: NodeTransform = liveState.uid === sel.uid && liveState.transform ? liveState.transform : sel.transform;

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{t('变换', 'Transform')}</h2>
        <div className="bx-panel-sub">
          {localizeItemName(sel, lang)} · {t('ZYX 欧拉角', 'ZYX Euler')}
        </div>

        <div className="btn-grid-3">
          <DccButton variant="slate" size="sm" onClick={() => studioController.putItemOnFloor(sel.uid)}>
            {t('放地面', 'On Floor')}
          </DccButton>
          <DccButton variant="soft" size="sm" onClick={() => studioController.updateTransform(sel.uid, { x: 0, z: 0 }, true)}>
            {t('居中 XZ', 'Center XZ')}
          </DccButton>
          <DccButton variant="soft" size="sm" onClick={() => studioController.updateTransform(sel.uid, createDefaultTransform(), true)}>
            {t('重置', 'Reset')}
          </DccButton>
        </div>

        <DccSection title={t('位置 (cm)', 'Position (cm)')} defaultOpen>
          <div className="tr-xyz-grid">
            <DccAxisScrubber axisLabel="X" axis="x" value={cur.x} step={0.1} decimals={2} unit="cm" onChange={(v) => studioController.updateTransform(sel.uid, { x: v })} />
            <DccAxisScrubber axisLabel="Y" axis="y" value={cur.y} step={0.1} decimals={2} unit="cm" onChange={(v) => studioController.updateTransform(sel.uid, { y: v })} />
            <DccAxisScrubber axisLabel="Z" axis="z" value={cur.z} step={0.1} decimals={2} unit="cm" onChange={(v) => studioController.updateTransform(sel.uid, { z: v })} />
          </div>
        </DccSection>

        <DccSection title={t('旋转 (deg)', 'Rotation (deg)')} defaultOpen>
          <div className="tr-xyz-grid">
            <DccAxisScrubber axisLabel="X" axis="x" value={cur.rx} step={0.5} decimals={1} unit="°" onChange={(v) => studioController.updateTransform(sel.uid, { rx: v })} />
            <DccAxisScrubber axisLabel="Y" axis="y" value={cur.ry} step={0.5} decimals={1} unit="°" onChange={(v) => studioController.updateTransform(sel.uid, { ry: v })} />
            <DccAxisScrubber axisLabel="Z" axis="z" value={cur.rz} step={0.5} decimals={1} unit="°" onChange={(v) => studioController.updateTransform(sel.uid, { rz: v })} />
          </div>
        </DccSection>

        <DccSection title={t('缩放 (×)', 'Scale (×)')} defaultOpen>
          <DccToggle
            label={t('等比例缩放', 'Uniform Scale')}
            checked={cur.uniformScale}
            onChange={(checked) =>
              studioController.updateTransform(
                sel.uid,
                checked ? { uniformScale: true, sy: cur.sx, sz: cur.sx } : { uniformScale: false },
                true,
              )
            }
          />
          {cur.uniformScale ? (
            <DccAxisScrubber
              axisLabel="XYZ"
              axis="u"
              value={cur.sx}
              step={0.01}
              decimals={2}
              minVal={0.05}
              unit="×"
              onChange={(v) => {
                const s = Math.max(0.05, v);
                studioController.updateTransform(sel.uid, { sx: s, sy: s, sz: s });
              }}
            />
          ) : (
            <div className="tr-xyz-grid">
              <DccAxisScrubber axisLabel="X" axis="x" value={cur.sx} step={0.01} decimals={2} minVal={0.05} unit="×" onChange={(v) => studioController.updateTransform(sel.uid, { sx: Math.max(0.05, v) })} />
              <DccAxisScrubber axisLabel="Y" axis="y" value={cur.sy} step={0.01} decimals={2} minVal={0.05} unit="×" onChange={(v) => studioController.updateTransform(sel.uid, { sy: Math.max(0.05, v) })} />
              <DccAxisScrubber axisLabel="Z" axis="z" value={cur.sz} step={0.01} decimals={2} minVal={0.05} unit="×" onChange={(v) => studioController.updateTransform(sel.uid, { sz: Math.max(0.05, v) })} />
            </div>
          )}
        </DccSection>

        {!isLightModelId(sel.modelId) && (
          <DccSection title={t('地面投影', 'Floor Shadow')} defaultOpen>
            <DccToggle
              label={t('投射阴影到地面', 'Cast Shadow onto Floor')}
              checked={sel.castFloorShadow !== false}
              onChange={(v) => studioController.setItemFloorShadow(sel.uid, v)}
            />
            <div className="bl-shadow-hint">
              {t(
                '仅控制此物体是否向地面投影，物体之间的互相投影始终保持不变。',
                'Controls floor projection for this object only; inter-object shadows always remain intact.',
              )}
            </div>
          </DccSection>
        )}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 5. Tools Tab (`@tanstack/react-form` Align / Repeat)
// -----------------------------------------------------------------------------
export function ToolsInspectorTab({ onOpenModal }: { onOpenModal: (tab: StudioModalTab) => void }) {
  const { t } = useBi();
  const sel = useSelectedItem();
  const items = useSelector(studioStore, (s) => s.sceneItems);
  const multiSelected = useSelector(studioStore, (s) => s.multiSelectedUids);
  const [notice, setNotice] = useState<{ text: string; kind: 'ok' | 'warn' } | null>(null);

  const visibleProducts = items.filter((i) => i.visible && !isLightModelId(i.modelId)).length;
  const scopeLabel =
    multiSelected.length >= 2
      ? t(`已多选 ${multiSelected.length} 项`, `${multiSelected.length} selected`)
      : t(`全部 ${visibleProducts} 个可见物体`, `All ${visibleProducts} visible objects`);

  const linearForm = useForm({
    defaultValues: { countX: 3, countY: 1, countZ: 1, spacingX: 18, spacingY: 16, spacingZ: 18 },
    onSubmit: ({ value }) => {
      const total = value.countX * value.countY * value.countZ;
      if (total <= 1) {
        setNotice({
          text: t('至少将一个方向的数量设为 > 1 才能生成阵列。', 'Set at least one axis count > 1 to repeat.'),
          kind: 'warn',
        });
        return;
      }
      const created = studioController.linearRepeat(value);
      setNotice({
        text: t(`已生成 ${created} 个线性阵列物体`, `Generated ${created} linear repeat instances`),
        kind: 'ok',
      });
    },
  });

  const circularForm = useForm({
    defaultValues: { count: 6, radius: 20, startAngleDeg: 0, arcAngleDeg: 360, faceCenter: true },
    onSubmit: ({ value }) => {
      const created = studioController.circularRepeat(value);
      setNotice({
        text: t(`已生成 ${created} 个环形阵列物体`, `Generated ${created} circular repeat instances`),
        kind: 'ok',
      });
    },
  });

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{t('对齐与阵列', 'Align & Repeat')}</h2>
        <div className="bx-panel-sub">
          {t('作用范围：', 'Scope: ')}
          {scopeLabel}
        </div>

        {notice && <DccNotice kind={notice.kind}>{notice.text}</DccNotice>}

        <DccSection title={t('对齐与等距分布', 'Align & Distribute')} defaultOpen>
          <div className="btn-grid-3">
            <DccButton size="sm" onClick={() => studioController.align('x', 'min')}>{t('左 X', 'Min X')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.align('x', 'center')}>{t('中 X', 'Ctr X')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.align('x', 'max')}>{t('右 X', 'Max X')}</DccButton>
          </div>
          <div className="btn-grid-3">
            <DccButton size="sm" onClick={() => studioController.align('y', 'min')}>{t('底 Y', 'Min Y')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.align('y', 'center')}>{t('中 Y', 'Ctr Y')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.align('y', 'max')}>{t('顶 Y', 'Max Y')}</DccButton>
          </div>
          <div className="btn-grid-3">
            <DccButton size="sm" onClick={() => studioController.align('z', 'min')}>{t('后 Z', 'Min Z')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.align('z', 'center')}>{t('中 Z', 'Ctr Z')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.align('z', 'max')}>{t('前 Z', 'Max Z')}</DccButton>
          </div>
          <div className="btn-grid-3">
            <DccButton size="sm" onClick={() => studioController.distribute('x')}>{t('均分 X', 'Dist X')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.distribute('y')}>{t('均分 Y', 'Dist Y')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.distribute('z')}>{t('均分 Z', 'Dist Z')}</DccButton>
          </div>
          <DccButton
            variant="slate"
            onClick={() => {
              studioController.putAllOnFloor();
              setNotice({ text: t('已将所有可见物体落地至 Y = 0', 'All visible objects snapped to floor Y = 0'), kind: 'ok' });
            }}
          >
            <ArrowDownToLine size={13} />
            <span>{t('全部放到地面', 'Put All on Floor')}</span>
          </DccButton>
        </DccSection>

        <DccSection title={t('3D 线性阵列', 'Linear Step & Repeat')} defaultOpen>
          <form
            className="dcc-form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void linearForm.handleSubmit();
            }}
          >
            <linearForm.Field name="countX">
              {(f) => <DccSlider label={t('数量 X', 'Count X')} value={f.state.value} min={1} max={8} step={1} onChange={(v) => f.handleChange(Math.round(v))} />}
            </linearForm.Field>
            <linearForm.Field name="countY">
              {(f) => <DccSlider label={t('数量 Y', 'Count Y')} value={f.state.value} min={1} max={6} step={1} onChange={(v) => f.handleChange(Math.round(v))} />}
            </linearForm.Field>
            <linearForm.Field name="countZ">
              {(f) => <DccSlider label={t('数量 Z', 'Count Z')} value={f.state.value} min={1} max={8} step={1} onChange={(v) => f.handleChange(Math.round(v))} />}
            </linearForm.Field>
            <linearForm.Field name="spacingX">
              {(f) => <DccSlider label={t('间距 X', 'Spacing X')} value={f.state.value} min={-40} max={40} step={0.5} unit="cm" onChange={(v) => f.handleChange(v)} />}
            </linearForm.Field>
            <linearForm.Field name="spacingY">
              {(f) => <DccSlider label={t('间距 Y', 'Spacing Y')} value={f.state.value} min={-30} max={30} step={0.5} unit="cm" onChange={(v) => f.handleChange(v)} />}
            </linearForm.Field>
            <linearForm.Field name="spacingZ">
              {(f) => <DccSlider label={t('间距 Z', 'Spacing Z')} value={f.state.value} min={-40} max={40} step={0.5} unit="cm" onChange={(v) => f.handleChange(v)} />}
            </linearForm.Field>
            <linearForm.Subscribe selector={(s) => s.values}>
              {(vals) => (
                <button type="submit" className="dcc-btn dcc-btn-slate dcc-btn-md" disabled={!sel}>
                  {sel
                    ? `${t('应用线性阵列', 'Apply Linear Repeat')} (${vals.countX}×${vals.countY}×${vals.countZ})`
                    : t('请先选中物体', 'Select an object first')}
                </button>
              )}
            </linearForm.Subscribe>
          </form>
        </DccSection>

        <DccSection title={t('环形阵列', 'Circular Step & Repeat')} defaultOpen={false}>
          <form
            className="dcc-form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void circularForm.handleSubmit();
            }}
          >
            <circularForm.Field name="count">
              {(f) => <DccSlider label={t('环阵数量', 'Count')} value={f.state.value} min={2} max={16} step={1} onChange={(v) => f.handleChange(Math.round(v))} />}
            </circularForm.Field>
            <circularForm.Field name="radius">
              {(f) => <DccSlider label={t('环阵半径', 'Radius')} value={f.state.value} min={4} max={60} step={1} unit="cm" onChange={(v) => f.handleChange(v)} />}
            </circularForm.Field>
            <circularForm.Field name="arcAngleDeg">
              {(f) => <DccSlider label={t('扇形角度', 'Arc Angle')} value={f.state.value} min={45} max={360} step={15} unit="°" onChange={(v) => f.handleChange(v)} />}
            </circularForm.Field>
            <circularForm.Field name="faceCenter">
              {(f) => <DccToggle label={t('朝向圆心 / 外侧', 'Face Center / Outward')} checked={f.state.value} onChange={(v) => f.handleChange(v)} />}
            </circularForm.Field>
            <circularForm.Subscribe selector={(s) => s.values.count}>
              {(cnt) => (
                <button type="submit" className="dcc-btn dcc-btn-slate dcc-btn-md" disabled={!sel}>
                  {sel ? `${t('应用环形阵列', 'Apply Circular Repeat')} (${cnt}×)` : t('请先选中物体', 'Select an object first')}
                </button>
              )}
            </circularForm.Subscribe>
          </form>
        </DccSection>

        <DccSection title={t('材质批处理与快捷工具', 'Batch & Utilities')} defaultOpen>
          <DccButton
            variant="soft"
            disabled={!sel}
            onClick={() => {
              const n = studioController.copyMaterialsToAll();
              setNotice(
                n > 0
                  ? { text: t(`已复制材质到 ${n} 个同类物体`, `Copied materials to ${n} matching objects`), kind: 'ok' }
                  : { text: t('场景中没有其他相同类型的物体。', 'No other matching objects in scene.'), kind: 'warn' },
              );
            }}
          >
            <Copy size={12} />
            <span>{t('复制材质到同类物体', 'Copy Materials to Same Type')}</span>
          </DccButton>
          <div className="btn-grid-3">
            <DccButton size="sm" onClick={() => onOpenModal('images')}>
              <Images size={11} />
              <span>{t('资产', 'Images')}</span>
            </DccButton>
            <DccButton size="sm" onClick={() => onOpenModal('script')}>
              <Code2 size={11} />
              <span>{t('脚本', 'Script')}</span>
            </DccButton>
            <DccButton size="sm" onClick={() => onOpenModal('jobs')}>
              <ListVideo size={11} />
              <span>{t('队列', 'Queue')}</span>
            </DccButton>
          </div>
        </DccSection>
      </div>
    </div>
  );
}

const CC0_HDRI_SOURCES: { nameZh: string; nameEn: string; url: string; tipZh: string; tipEn: string }[] = [
  {
    nameZh: 'Poly Haven 影棚',
    nameEn: 'Poly Haven Studio',
    url: 'https://polyhaven.com/hdris/studio',
    tipZh: '免费 CC0 商业柔光箱 / 棚拍 HDRI（支持 1K–16K .hdr / .exr）',
    tipEn: 'Free CC0 studio softbox HDRIs (.hdr / .exr, 1K–16K)',
  },
  {
    nameZh: 'Poly Haven 实景',
    nameEn: 'Poly Haven All',
    url: 'https://polyhaven.com/hdris',
    tipZh: '免费 CC0 室内外 360° 全景 HDRI 图库',
    tipEn: 'Free CC0 indoor & outdoor 360° HDRI library',
  },
  {
    nameZh: 'ambientCG',
    nameEn: 'ambientCG',
    url: 'https://ambientcg.com/list?type=HDRI',
    tipZh: '免费 CC0 公共领域 HDRI 环境光贴图库',
    tipEn: 'Free CC0 public-domain HDRI environment library',
  },
  {
    nameZh: '3Dassets.one',
    nameEn: '3Dassets.one',
    url: 'https://3dassets.one/',
    tipZh: 'CC0 开源 3D 贴图 / HDRI 聚合搜索引擎',
    tipEn: 'CC0 open 3D texture & HDRI search aggregator',
  },
];

// -----------------------------------------------------------------------------
// 6. Studio Scope -> Lighting Tab (`lighting`)
// -----------------------------------------------------------------------------
export function LightingInspectorTab() {
  const { t } = useBi();
  const light = useSelector(studioStore, (s) => s.light);
  const customHdriLabel = useSelector(studioStore, (s) => s.customHdriLabel);
  const envOpts = useLocalizedEnvOptions();
  const hdriRef = useRef<HTMLInputElement>(null);

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{t('光照与环境', 'Lighting & HDRI')}</h2>

        <DccSection title={t('添加场景灯光', 'Add Studio Light')} defaultOpen>
          <div className="btn-grid-3">
            <DccButton variant="flat" size="sm" onClick={() => studioController.addModelItem('light-omni', undefined, undefined, false)}>
              <Plus size={11} />
              <span>{t('点光', 'Omni')}</span>
            </DccButton>
            <DccButton variant="flat" size="sm" onClick={() => studioController.addModelItem('light-spot', undefined, undefined, false)}>
              <Plus size={11} />
              <span>{t('聚光', 'Spot')}</span>
            </DccButton>
            <DccButton variant="flat" size="sm" onClick={() => studioController.addModelItem('light-area', undefined, undefined, false)}>
              <Plus size={11} />
              <span>{t('柔光箱', 'Area')}</span>
            </DccButton>
          </div>
        </DccSection>

        <DccSection title={t('环境光 (HDRI)', 'Environment (HDRI)')} defaultOpen>
          <DccSelect
            label={t('HDRI 预设', 'HDRI Preset')}
            value={light.envPreset}
            options={envOpts}
            onChange={(v) => studioController.updateLight({ envPreset: v as EnvPresetId })}
          />
          <input
            ref={hdriRef}
            type="file"
            accept=".hdr,.exr,image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void studioController.uploadCustomHdri(f);
            }}
          />
          <div className="mat-bump-row">
            <span className="mat-slot-meta" title={customHdriLabel || t('内置免费程序化 Float32 HDRI', 'Built-in Free Procedural Float32 HDRI')}>
              {customHdriLabel ? customHdriLabel : t('本地 .hdr / .exr: 内置', 'Custom .hdr / .exr: Built-in')}
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" className="dcc-mini-chip" onClick={() => hdriRef.current?.click()}>
                <Upload size={11} />
                <span>{t('加载', 'Load')}</span>
              </button>
              {customHdriLabel && (
                <button type="button" className="dcc-mini-chip del" onClick={() => studioController.clearCustomHdri()}>
                  <X size={11} />
                </button>
              )}
            </div>
          </div>

          <div className="bl-cc0-card" aria-label={t('免费 CC0 HDRI 资源库', 'Free CC0 HDRI Libraries')}>
            <div className="bl-cc0-head">
              <span>{t('免费 HDRI 素材站', 'Free HDRI Libraries')}</span>
              <span className="bl-cc0-badge">CC0</span>
            </div>
            <div className="bl-cc0-grid">
              {CC0_HDRI_SOURCES.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bl-cc0-link"
                  title={t(src.tipZh, src.tipEn)}
                >
                  <span>{t(src.nameZh, src.nameEn)}</span>
                  <ExternalLink size={10} />
                </a>
              ))}
            </div>
            <div className="bl-cc0-hint">
              {t('下载 .hdr / .exr 后点击上方「加载」，预览与光追同步生效。', 'Download .hdr / .exr and click Load above for Preview & Path Trace.')}
            </div>
          </div>

          <DccSlider label={t('环境光强度', 'Env Intensity')} value={light.environmentIntensity} min={0} max={2.5} step={0.05} onChange={(v) => studioController.updateLight({ environmentIntensity: v })} />
          <DccSlider label={t('环境旋转', 'Env Rotation')} value={light.environmentOffsetH} min={-180} max={180} step={5} unit="°" onChange={(v) => studioController.updateLight({ environmentOffsetH: v })} />
          <DccSlider label={t('曝光', 'Exposure')} value={light.exposure} min={0.5} max={2.0} step={0.04} unit="EV" onChange={(v) => studioController.updateLight({ exposure: v })} />
        </DccSection>

        <DccSection title={t('主太阳光与补光', 'Key Sun & Fill Light')} defaultOpen>
          <DccToggle label={t('启用太阳光', 'Enable Key Sun')} checked={light.sunEnabled} onChange={(v) => studioController.updateLight({ sunEnabled: v })} />
          <DccSlider label={t('太阳高度角', 'Sun Elevation')} value={light.sunHeight} min={8} max={88} step={1} unit="°" disabled={!light.sunEnabled} onChange={(v) => studioController.updateLight({ sunHeight: v })} />
          <DccSlider label={t('太阳方位角', 'Sun Azimuth')} value={light.sunRotation} min={-180} max={180} step={5} unit="°" disabled={!light.sunEnabled} onChange={(v) => studioController.updateLight({ sunRotation: v })} />
          <DccSlider label={t('太阳强度', 'Sun Intensity')} value={light.sunIntensity} min={0} max={4.0} step={0.1} disabled={!light.sunEnabled} onChange={(v) => studioController.updateLight({ sunIntensity: v })} />
          <DccSlider label={t('色温', 'Color Temp')} value={light.sunColorTemp} min={2800} max={8000} step={100} unit="K" disabled={!light.sunEnabled} onChange={(v) => studioController.updateLight({ sunColorTemp: v })} />
          <DccToggle label={t('暖色辅助补光', 'Warm Fill Omni')} checked={light.omniEnabled} onChange={(v) => studioController.updateLight({ omniEnabled: v })} />
          <DccSlider label={t('补光强度', 'Fill Intensity')} value={light.omniIntensity} min={20} max={400} step={10} disabled={!light.omniEnabled} onChange={(v) => studioController.updateLight({ omniIntensity: v })} />
        </DccSection>

        <DccButton variant="flat" onClick={() => studioController.resetLight()}>
          <RotateCcw size={12} />
          <span>{t('恢复默认光照', 'Reset Lighting')}</span>
        </DccButton>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 6b. Studio Scope -> Dedicated Floor Shadow Tab (`shadow`)
// -----------------------------------------------------------------------------
const FLOOR_SHADOW_PRESETS = [
  {
    id: 'studio',
    labelZh: '标准影棚',
    labelEn: 'Studio',
    patch: {
      showFloor: true,
      floorShadowOpacity: 1.0,
      floorShadowContact: 1.05,
      floorShadowHalo: 1.05,
      floorShadowSoftness: 0.85,
      floorShadowSpread: 1.0,
      floorShadowDirectional: 0.45,
      floorShadowColor: '#0a0e17',
    },
  },
  {
    id: 'deep',
    labelZh: '深沉厚重',
    labelEn: 'Deep Hero',
    patch: {
      showFloor: true,
      floorShadowOpacity: 1.32,
      floorShadowContact: 1.35,
      floorShadowHalo: 1.25,
      floorShadowSoftness: 0.72,
      floorShadowSpread: 1.08,
      floorShadowDirectional: 0.55,
      floorShadowColor: '#05070c',
    },
  },
  {
    id: 'airy',
    labelZh: '柔白微影',
    labelEn: 'Soft Airy',
    patch: {
      showFloor: true,
      floorShadowOpacity: 0.65,
      floorShadowContact: 0.76,
      floorShadowHalo: 0.68,
      floorShadowSoftness: 1.35,
      floorShadowSpread: 1.15,
      floorShadowDirectional: 0.15,
      floorShadowColor: '#141a24',
    },
  },
  {
    id: 'crisp',
    labelZh: '锐利方向',
    labelEn: 'Crisp Cast',
    patch: {
      showFloor: true,
      floorShadowOpacity: 1.18,
      floorShadowContact: 1.22,
      floorShadowHalo: 0.96,
      floorShadowSoftness: 0.42,
      floorShadowSpread: 1.15,
      floorShadowDirectional: 1.25,
      floorShadowColor: '#080b12',
    },
  },
] as const;

export function ShadowInspectorTab() {
  const { lang, t } = useBi();
  const light = useSelector(studioStore, (s) => s.light);
  const items = useSelector(studioStore, (s) => s.sceneItems);
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  const productItems = useMemo(() => items.filter((i) => !isLightModelId(i.modelId)), [items]);
  const disabled = !light.showFloor;

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{t('地面阴影', 'Floor Shadow')}</h2>

        <DccSection title={t('快速预设', 'Quick Presets')} defaultOpen>
          <DccToggle
            label={t('启用地面阴影', 'Enable Floor Shadow')}
            checked={light.showFloor}
            onChange={(v) => studioController.updateLight({ showFloor: v })}
          />
          <div className="btn-grid-2">
            {FLOOR_SHADOW_PRESETS.map((preset) => (
              <DccButton
                key={preset.id}
                size="sm"
                data-shadow-preset={preset.id}
                onClick={() => studioController.updateLight(preset.patch)}
              >
                {lang === 'zh' ? preset.labelZh : preset.labelEn}
              </DccButton>
            ))}
          </div>
        </DccSection>

        <DccSection title={t('物体地面投影开关', 'Per-Object Floor Projection')} defaultOpen>
          {productItems.length === 0 ? (
            <div className="bl-shadow-hint">{t('当前场景暂无 3D 物体。', 'No 3D objects in scene.')}</div>
          ) : (
            <div className="bl-shadow-obj-list">
              {productItems.map((it) => (
                <div
                  key={it.uid}
                  className={`bl-shadow-obj-row${it.uid === selectedUid ? ' selected' : ''}`}
                  data-object-floor-shadow={it.uid}
                >
                  <DccToggle
                    label={localizeItemName(it, lang)}
                    checked={it.castFloorShadow !== false}
                    disabled={disabled || !it.visible}
                    onChange={(v) => studioController.setItemFloorShadow(it.uid, v)}
                  />
                </div>
              ))}
            </div>
          )}
          <div className="bl-shadow-hint">
            {t(
              '仅控制单个物体是否投射到地面；物体之间的互相投影无论如何都不受影响。',
              'Controls floor projection per object only; inter-object shadows are always unaffected.',
            )}
          </div>
        </DccSection>

        <DccSection title={t('阴影浓淡与层次', 'Intensity & Layers')} defaultOpen>
          <DccSlider
            label={t('阴影总强度', 'Master Intensity')}
            value={light.floorShadowOpacity}
            min={0}
            max={1.6}
            step={0.02}
            disabled={disabled}
            onChange={(v) => studioController.updateLight({ floorShadowOpacity: v })}
          />
          <DccSlider
            label={t('贴地接缝深浅', 'Contact Seam')}
            value={light.floorShadowContact}
            min={0}
            max={1.6}
            step={0.02}
            disabled={disabled}
            onChange={(v) => studioController.updateLight({ floorShadowContact: v })}
          />
          <DccSlider
            label={t('四周柔光漫影', 'Softbox Halo')}
            value={light.floorShadowHalo}
            min={0}
            max={1.6}
            step={0.02}
            disabled={disabled}
            onChange={(v) => studioController.updateLight({ floorShadowHalo: v })}
          />
        </DccSection>

        <DccSection title={t('形态、扩散与色调', 'Softness, Spread & Tint')} defaultOpen>
          <DccSlider
            label={t('边缘柔化半径', 'Edge Softness')}
            value={light.floorShadowSoftness}
            min={0.2}
            max={2.0}
            step={0.05}
            disabled={disabled}
            onChange={(v) => studioController.updateLight({ floorShadowSoftness: v })}
          />
          <DccSlider
            label={t('阴影扩散范围', 'Shadow Spread')}
            value={light.floorShadowSpread}
            min={0.4}
            max={1.8}
            step={0.05}
            disabled={disabled}
            onChange={(v) => studioController.updateLight({ floorShadowSpread: v })}
          />
          <DccSlider
            label={t('主光方向偏移', 'Directional Cast')}
            value={light.floorShadowDirectional}
            min={0}
            max={1.5}
            step={0.05}
            disabled={disabled}
            onChange={(v) => studioController.updateLight({ floorShadowDirectional: v })}
          />
          <DccColorPicker
            label={t('阴影色调', 'Shadow Tint')}
            value={light.floorShadowColor || '#0a0e17'}
            onChange={(hex) => studioController.updateLight({ floorShadowColor: hex })}
          />
        </DccSection>

        <DccButton variant="flat" onClick={() => studioController.resetFloorShadow()}>
          <RotateCcw size={12} />
          <span>{t('恢复默认阴影', 'Reset Floor Shadow')}</span>
        </DccButton>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 7. Studio Scope -> Scene & Backdrop Tab (`scene`)
// -----------------------------------------------------------------------------
export function SceneInspectorTab({ onOpenShadowTab }: { onOpenShadowTab: () => void }) {
  const { t } = useBi();
  const light = useSelector(studioStore, (s) => s.light);
  const backdropOpts = useLocalizedBackdropOptions();

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{t('场景与背景', 'Scene & Backdrop')}</h2>

        <DccSection title={t('背景', 'Backdrop')} defaultOpen>
          <DccSelect
            label={t('背景模式', 'Backdrop Mode')}
            value={light.backdrop}
            options={backdropOpts}
            onChange={(v) => {
              const nextBackdrop = v as StudioBackdropId;
              studioController.updateLight({
                backdrop: nextBackdrop,
                showGrid: nextBackdrop !== 'real-scene' && nextBackdrop !== 'transparent' && nextBackdrop !== 'white',
              });
            }}
          />
          {light.backdrop === 'real-scene' && (
            <DccSlider
              label={t('实景背景虚化', 'Backdrop Blur')}
              value={light.envBgBlur}
              min={0}
              max={0.55}
              step={0.02}
              onChange={(v) => studioController.updateLight({ envBgBlur: v })}
            />
          )}
        </DccSection>

        <DccSection title={t('地板与显示', 'Floor & Viewport Guides')} defaultOpen>
          <DccToggle label={t('地板阴影捕捉器', 'Floor Shadow Catcher')} checked={light.showFloor} onChange={(v) => studioController.updateLight({ showFloor: v })} />
          <DccSlider label={t('阴影总强度', 'Shadow Intensity')} value={light.floorShadowOpacity} min={0} max={1.6} step={0.02} disabled={!light.showFloor} onChange={(v) => studioController.updateLight({ floorShadowOpacity: v })} />
          <DccButton variant="soft" size="sm" onClick={onOpenShadowTab}>
            <Contrast size={12} />
            <span>{t('精细调节地面阴影', 'Fine-Tune Floor Shadow')}</span>
          </DccButton>
          <DccToggle label={t('参考网格', 'Ground Grid')} checked={light.showGrid} onChange={(v) => studioController.updateLight({ showGrid: v })} />
          <DccToggle label={t('线框叠加', 'Wireframe Overlay')} checked={light.wireframe} onChange={(v) => studioController.updateLight({ wireframe: v })} />
        </DccSection>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 8. Studio Scope -> Camera Tab (`camera`)
// -----------------------------------------------------------------------------
export function CameraInspectorTab() {
  const { t } = useBi();
  const cam = useSelector(liveCameraStore, (s) => s);
  const fovMm = Math.round(24 / (2 * Math.tan((Math.max(10, cam.fov) * Math.PI) / 360)));

  return (
    <div className="bx-panel-shell">
      <div className="panel-scroll bx-insp-scroll">
        <h2 className="bx-insp-title">{t('摄像机', 'Camera')}</h2>

        <DccSection title={t('快捷视角', 'Quick Views')} defaultOpen>
          <div className="btn-grid-2">
            <DccButton size="sm" onClick={() => studioController.setCameraPreset('studio')}>{t('3/4 视角', '3/4 Studio')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.setCameraPreset('top')}>{t('顶视图', 'Top View')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.setCameraPreset('spine')}>{t('侧视图', 'Side / Spine')}</DccButton>
            <DccButton size="sm" onClick={() => studioController.setCameraPreset('foreEdge')}>{t('正视图', 'Front View')}</DccButton>
          </div>
          <div className="btn-grid-2">
            <DccButton variant="flat" size="sm" onClick={() => studioController.frameStage()}>
              <Maximize2 size={12} />
              <span>{t('适配全场景', 'Frame All')}</span>
            </DccButton>
            <DccButton variant="accent" size="sm" onClick={() => studioController.focusSelectedCamera()}>
              <Crosshair size={12} />
              <span>{t('聚焦选中', 'Focus Sel')}</span>
            </DccButton>
          </div>
        </DccSection>

        <DccSection title={t('镜头与投影', 'Lens & Projection')} defaultOpen>
          <DccSelect
            label={t('投影模式', 'Projection')}
            value={cam.projection}
            options={[
              { value: 'perspective', label: t('透视相机', 'Perspective Camera') },
              { value: 'orthographic', label: t('正交工程视图', 'Orthographic CAD View') },
            ]}
            onChange={(v) => studioController.updateCamera({ projection: v as 'perspective' | 'orthographic' })}
          />
          <DccSlider
            label={t(`视场角 FOV (≈${fovMm}mm)`, `Field of View (≈${fovMm}mm)`)}
            value={cam.fov}
            min={12}
            max={90}
            step={1}
            unit="°"
            onChange={(v) => studioController.updateCamera({ fov: v })}
          />
        </DccSection>

        <DccSection title={t('相机坐标 (cm)', 'Camera Coordinates (cm)')} defaultOpen>
          <div className="dcc-field">
            <span className="dcc-label">{t('相机位置', 'Position')}</span>
            <div className="tr-xyz-grid">
              <DccAxisScrubber axisLabel="X" axis="x" value={cam.position[0]} step={0.5} decimals={1} unit="cm" onChange={(v) => studioController.updateCamera({ position: [v, cam.position[1], cam.position[2]] })} />
              <DccAxisScrubber axisLabel="Y" axis="y" value={cam.position[1]} step={0.5} decimals={1} unit="cm" onChange={(v) => studioController.updateCamera({ position: [cam.position[0], v, cam.position[2]] })} />
              <DccAxisScrubber axisLabel="Z" axis="z" value={cam.position[2]} step={0.5} decimals={1} unit="cm" onChange={(v) => studioController.updateCamera({ position: [cam.position[0], cam.position[1], v] })} />
            </div>
          </div>

          <div className="dcc-field">
            <span className="dcc-label">{t('注视目标', 'Target')}</span>
            <div className="tr-xyz-grid">
              <DccAxisScrubber axisLabel="X" axis="x" value={cam.target[0]} step={0.5} decimals={1} unit="cm" onChange={(v) => studioController.updateCamera({ target: [v, cam.target[1], cam.target[2]] })} />
              <DccAxisScrubber axisLabel="Y" axis="y" value={cam.target[1]} step={0.5} decimals={1} unit="cm" onChange={(v) => studioController.updateCamera({ target: [cam.target[0], v, cam.target[2]] })} />
              <DccAxisScrubber axisLabel="Z" axis="z" value={cam.target[2]} step={0.5} decimals={1} unit="cm" onChange={(v) => studioController.updateCamera({ target: [cam.target[0], cam.target[1], v] })} />
            </div>
          </div>
        </DccSection>

        <DccSection title={t('光学景深', 'Depth of Field')} defaultOpen>
          <DccToggle label={t('启用景深（渲染模式生效）', 'Enable DoF (Photo / Blender)')} checked={cam.dofEnabled} onChange={(v) => studioController.updateCamera({ dofEnabled: v })} />
          <DccSlider label={t('光圈 (f/Stop)', 'Aperture (f/Stop)')} value={cam.fStop} min={1.4} max={22} step={0.2} unit="f/" disabled={!cam.dofEnabled} onChange={(v) => studioController.updateCamera({ fStop: v })} />
          <DccSlider label={t('对焦距离', 'Focus Distance')} value={cam.focusDistance} min={4} max={150} step={0.5} unit="cm" disabled={!cam.dofEnabled} onChange={(v) => studioController.updateCamera({ focusDistance: v })} />
        </DccSection>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Unified Render Mode Sidebar (3-Engine Switch: Studio HD | GPU Path Trace | Blender)
// -----------------------------------------------------------------------------
export function RenderSidebar({
  mode,
  onSetMode,
  onOpenModal,
}: {
  mode: 'photo' | 'blender';
  onSetMode: (mode: StudioMode) => void;
  onOpenModal: (tab: StudioModalTab) => void;
}) {
  const { t } = useBi();
  const photoSettings = useSelector(studioStore, (s) => s.photoSettings);
  const blenderSettings = useSelector(studioStore, (s) => s.blenderSettings);
  const light = useSelector(studioStore, (s) => s.light);
  const customHdriLabel = useSelector(studioStore, (s) => s.customHdriLabel);
  const backdropOpts = useLocalizedBackdropOptions();
  const envOpts = useLocalizedEnvOptions();
  const queryClient = useQueryClient();
  const renderHdriRef = useRef<HTMLInputElement>(null);

  const activeEngine: 'studio' | 'pathtracer' | 'blender' =
    mode === 'blender' ? 'blender' : photoSettings.engine === 'pathtracer' ? 'pathtracer' : 'studio';

  const selectEngine = (next: 'studio' | 'pathtracer' | 'blender') => {
    if (next === 'blender') {
      if (mode !== 'blender') onSetMode('blender');
      return;
    }
    if (photoSettings.engine !== next) {
      studioController.updatePhotoSettings({ engine: next });
    }
    if (mode !== 'photo') {
      onSetMode('photo');
    }
  };

  return (
    <div className="sidebar-view bl-render-sidebar">
      {/* Sharp 0px 3-Engine Segmented Tab Bar */}
      <div className="bl-render-engine-tabs" role="tablist" aria-label={t('渲染引擎切换', 'Render Engine')}>
        <button
          type="button"
          role="tab"
          aria-selected={activeEngine === 'studio'}
          data-render-engine="studio"
          className={`bl-render-engine-tab${activeEngine === 'studio' ? ' active' : ''}`}
          onClick={() => selectEngine('studio')}
        >
          <span>{t('高清光栅', 'Studio HD')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeEngine === 'pathtracer'}
          data-render-engine="pathtracer"
          className={`bl-render-engine-tab${activeEngine === 'pathtracer' ? ' active' : ''}`}
          onClick={() => selectEngine('pathtracer')}
        >
          <Sparkles size={11} />
          <span>{t('GPU 光追', 'Path Trace')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeEngine === 'blender'}
          data-render-engine="blender"
          className={`bl-render-engine-tab${activeEngine === 'blender' ? ' active' : ''}`}
          onClick={() => selectEngine('blender')}
        >
          <span>Blender</span>
        </button>
      </div>

      <div className="panel-scroll bx-insp-scroll">
        {activeEngine !== 'blender' ? (
          <>
            <div className="bx-panel-sub">
              {activeEngine === 'pathtracer'
                ? t('浏览器 WebGL2 GPU BVH 物理路径追踪（多反弹全局光照）', 'Browser WebGL2 GPU BVH Path Tracer (Multi-Bounce GI)')
                : t('2× 超采样 HD/4K + 4096 软影 + CAS 照片锐化', '2× SSAA HD/4K + 4096 Softbox Shadows + CAS Sharpening')}
            </div>

            <DccButton variant="primary" onClick={() => studioController.startPhotoRender()}>
              <Camera size={13} />
              <span>
                {activeEngine === 'pathtracer'
                  ? t('开始浏览器 GPU 光追', 'Start GPU Path Trace')
                  : t('开始高清写真渲染', 'Start HD Photo Render')}
              </span>
            </DccButton>
            <div className="btn-grid-2">
              <DccButton variant="slate" onClick={() => studioController.downloadPhotoPng()}>
                <Download size={12} />
                <span>{t('下载 PNG', 'Save PNG')}</span>
              </DccButton>
              <DccButton variant="soft" onClick={() => onOpenModal('jobs')}>
                <ListVideo size={12} />
                <span>{t('批量队列', 'Batch Queue')}</span>
              </DccButton>
            </div>

            <DccSection title={t('输出与采样', 'Output & Sampling')} defaultOpen>
              <DccSelect
                label={t('输出分辨率', 'Resolution')}
                value={photoSettings.resolution}
                options={[
                  { value: 'viewport', label: t('适配视口（高分 2× HiDPI）', 'Match Viewport (2× HiDPI)') },
                  { value: '1920x1080', label: t('1080P 全高清 1920×1080', 'Full HD 1920×1080') },
                  { value: '2560x1440', label: t('2K 超清 2560×1440', 'QHD 2560×1440 (2K)') },
                  { value: '3840x2160', label: t('4K 超高清 3840×2160', '4K UHD 3840×2160') },
                  { value: '4096x4096', label: t('4K 正方形 4096×4096', '4K Square 4096×4096') },
                ]}
                onChange={(v) => studioController.updatePhotoSettings({ resolution: v as typeof photoSettings.resolution })}
              />
              <DccSlider
                label={t('采样次数', 'Samples')}
                value={photoSettings.samples}
                min={16}
                max={256}
                step={8}
                unit="spp"
                onChange={(v) => studioController.updatePhotoSettings({ samples: v })}
              />
              {activeEngine === 'studio' ? (
                <>
                  <DccToggle
                    label={t('2× 超采样抗锯齿 (SSAA)', '2× Supersampling (SSAA)')}
                    checked={photoSettings.supersample === 2}
                    onChange={(v) => studioController.updatePhotoSettings({ supersample: v ? 2 : 1 })}
                  />
                  <DccSlider
                    label={t('画面锐化 (CAS)', 'Sharpness (CAS)')}
                    value={photoSettings.sharpness}
                    min={0}
                    max={1.0}
                    step={0.04}
                    onChange={(v) => studioController.updatePhotoSettings({ sharpness: v })}
                  />
                </>
              ) : (
                <>
                  <DccSlider
                    label={t('光线最大反弹', 'Max Ray Bounces')}
                    value={photoSettings.ptBounces}
                    min={2}
                    max={10}
                    step={1}
                    onChange={(v) => studioController.updatePhotoSettings({ ptBounces: v })}
                  />
                  <DccSlider
                    label={t('玻璃透射反弹', 'Glass Transmission Bounces')}
                    value={photoSettings.ptTransmissiveBounces}
                    min={2}
                    max={10}
                    step={1}
                    onChange={(v) => studioController.updatePhotoSettings({ ptTransmissiveBounces: v })}
                  />
                </>
              )}
              <DccSelect
                label={t('色调映射', 'Tone Mapping')}
                value={photoSettings.toneMapping}
                options={[
                  { value: 'agx', label: t('AgX 电影色调 (Blender 4.x)', 'AgX Filmic (Blender 4.x)') },
                  { value: 'aces', label: t('ACES 电影色调', 'ACES Filmic') },
                ]}
                onChange={(v) => studioController.updatePhotoSettings({ toneMapping: v as typeof photoSettings.toneMapping })}
              />
              <DccSlider
                label={t('曝光', 'Exposure')}
                value={photoSettings.exposure}
                min={0.6}
                max={2.0}
                step={0.04}
                unit="EV"
                onChange={(v) => studioController.updatePhotoSettings({ exposure: v })}
              />
            </DccSection>

            <DccSection title={t('光学景深', 'Depth of Field (DoF)')} defaultOpen={false}>
              <DccToggle
                label={t('启用大光圈景深虚化', 'Enable Optical Bokeh DoF')}
                checked={photoSettings.dofEnabled}
                onChange={(v) => studioController.updatePhotoSettings({ dofEnabled: v })}
              />
              <DccSlider
                label={t('光圈虚化半径', 'Aperture Radius')}
                value={photoSettings.aperture}
                min={0.02}
                max={1.0}
                step={0.02}
                unit="cm"
                disabled={!photoSettings.dofEnabled}
                onChange={(v) => studioController.updatePhotoSettings({ aperture: v })}
              />
              <DccSlider
                label={t('焦点前后微调', 'Focus Offset')}
                value={photoSettings.focusOffset}
                min={-15}
                max={15}
                step={0.5}
                unit="cm"
                disabled={!photoSettings.dofEnabled}
                onChange={(v) => studioController.updatePhotoSettings({ focusOffset: v })}
              />
            </DccSection>

            <DccSection title={t('背景与柔光箱', 'Backdrop & Softbox')} defaultOpen>
              <DccSelect
                label={t('渲染背景', 'Backdrop')}
                value={photoSettings.backdrop}
                options={backdropOpts}
                onChange={(v) => studioController.updatePhotoSettings({ backdrop: v as StudioBackdropId })}
              />
              <DccSelect
                label={t('HDRI 环境', 'HDRI Rig')}
                value={light.envPreset}
                options={envOpts}
                onChange={(v) => studioController.updateLight({ envPreset: v as EnvPresetId })}
              />
              <input
                ref={renderHdriRef}
                type="file"
                accept=".hdr,.exr,image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void studioController.uploadCustomHdri(f);
                }}
              />
              <div className="mat-bump-row">
                <span className="mat-slot-meta" title={customHdriLabel || t('内置免费程序化 HDRI', 'Built-in Free Procedural HDRI')}>
                  {customHdriLabel ? customHdriLabel : t('本地 .hdr / .exr: 内置', 'Custom .hdr / .exr: Built-in')}
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="dcc-mini-chip" onClick={() => renderHdriRef.current?.click()}>
                    <Upload size={11} />
                    <span>{t('加载', 'Load')}</span>
                  </button>
                  {customHdriLabel && (
                    <button type="button" className="dcc-mini-chip del" onClick={() => studioController.clearCustomHdri()}>
                      <X size={11} />
                    </button>
                  )}
                </div>
              </div>
              <div className="bl-cc0-inline">
                <span className="bl-cc0-badge">CC0</span>
                <a href="https://polyhaven.com/hdris/studio" target="_blank" rel="noopener noreferrer">
                  Poly Haven <ExternalLink size={9} />
                </a>
                <span className="bl-cc0-dot">·</span>
                <a href="https://ambientcg.com/list?type=HDRI" target="_blank" rel="noopener noreferrer">
                  ambientCG <ExternalLink size={9} />
                </a>
                <span className="bl-cc0-dot">·</span>
                <a href="https://3dassets.one/" target="_blank" rel="noopener noreferrer">
                  3Dassets <ExternalLink size={9} />
                </a>
              </div>
              <DccSlider
                label={t('柔光箱软影半径', 'Softbox Radius')}
                value={photoSettings.softboxRadius}
                min={0}
                max={18}
                step={0.5}
                unit="cm"
                onChange={(v) => studioController.updatePhotoSettings({ softboxRadius: v })}
              />
              <DccSlider
                label={t('桌面反射', 'Floor Reflection')}
                value={photoSettings.floorReflection}
                min={0}
                max={0.6}
                step={0.02}
                onChange={(v) => studioController.updatePhotoSettings({ floorReflection: v })}
              />
              {activeEngine === 'studio' && (
                <DccSlider
                  label={t('高光辉光', 'Bloom')}
                  value={photoSettings.bloomStrength}
                  min={0}
                  max={0.45}
                  step={0.02}
                  onChange={(v) => studioController.updatePhotoSettings({ bloomStrength: v })}
                />
              )}
            </DccSection>

            <DccSection title={t('地面阴影', 'Floor Shadow')} defaultOpen>
              <DccToggle
                label={t('启用地面阴影', 'Enable Floor Shadow')}
                checked={light.showFloor}
                onChange={(v) => studioController.updateLight({ showFloor: v })}
              />
              <DccSlider
                label={t('阴影总强度', 'Master Intensity')}
                value={light.floorShadowOpacity}
                min={0}
                max={1.6}
                step={0.02}
                disabled={!light.showFloor}
                onChange={(v) => studioController.updateLight({ floorShadowOpacity: v })}
              />
              <DccSlider
                label={t('贴地接缝深浅', 'Contact Seam')}
                value={light.floorShadowContact}
                min={0}
                max={1.6}
                step={0.02}
                disabled={!light.showFloor}
                onChange={(v) => studioController.updateLight({ floorShadowContact: v })}
              />
              <DccSlider
                label={t('四周柔光漫影', 'Softbox Halo')}
                value={light.floorShadowHalo}
                min={0}
                max={1.6}
                step={0.02}
                disabled={!light.showFloor}
                onChange={(v) => studioController.updateLight({ floorShadowHalo: v })}
              />
              <DccSlider
                label={t('边缘柔化半径', 'Edge Softness')}
                value={light.floorShadowSoftness}
                min={0.2}
                max={2.0}
                step={0.05}
                disabled={!light.showFloor}
                onChange={(v) => studioController.updateLight({ floorShadowSoftness: v })}
              />
              <DccSlider
                label={t('主光方向偏移', 'Directional Cast')}
                value={light.floorShadowDirectional}
                min={0}
                max={1.5}
                step={0.05}
                disabled={!light.showFloor}
                onChange={(v) => studioController.updateLight({ floorShadowDirectional: v })}
              />
            </DccSection>
          </>
        ) : (
          <>
            <div className="bx-panel-sub">
              {t('完整同步场景 GLB + 相机 + 灯光 + .blend，本机 Cycles/EEVEE 出图', 'Full sync: GLB + Camera + Lights + .blend via local Cycles/EEVEE')}
            </div>

            <DccButton variant="primary" onClick={() => void studioController.invokeLocalBlender('render')}>
              <Play size={12} />
              <span>{t('一键 Blender 光追出图', 'Render in Blender')}</span>
            </DccButton>
            <div className="btn-grid-2">
              <DccButton variant="slate" onClick={() => void studioController.invokeLocalBlender('open-gui')}>
                <ExternalLink size={12} />
                <span>{t('打开 .blend', 'Open GUI')}</span>
              </DccButton>
              <DccButton variant="soft" onClick={() => void studioController.downloadBlenderZip()}>
                <Package size={12} />
                <span>{t('导出 ZIP', 'Export ZIP')}</span>
              </DccButton>
            </div>

            <DccSection title={t('引擎与采样', 'Engine & Samples')} defaultOpen>
              <DccSelect
                label={t('Blender 后端', 'Blender Backend')}
                value={blenderSettings.engine}
                options={[
                  { value: 'CYCLES', label: t('Cycles 光线追踪 (OptiX / CUDA)', 'Cycles Ray Tracing (OptiX / CUDA)') },
                  { value: 'EEVEE', label: t('EEVEE Next (极速 GPU)', 'EEVEE Next (Fast GPU)') },
                ]}
                onChange={(v) => studioController.updateBlenderSettings({ engine: v as typeof blenderSettings.engine })}
              />
              <DccSlider
                label={t('Cycles 采样数', 'Samples')}
                value={blenderSettings.samples}
                min={16}
                max={512}
                step={16}
                unit="spp"
                onChange={(v) => studioController.updateBlenderSettings({ samples: v })}
              />
              <DccSlider
                label={t('曝光', 'Exposure')}
                value={blenderSettings.exposure}
                min={0.5}
                max={2.0}
                step={0.05}
                unit="EV"
                onChange={(v) => studioController.updateBlenderSettings({ exposure: v })}
              />
              <DccToggle
                label={t('OpenImageDenoise 降噪', 'OpenImageDenoise')}
                checked={blenderSettings.useDenoise}
                onChange={(v) => studioController.updateBlenderSettings({ useDenoise: v })}
              />
              <DccSelect
                label={t('分辨率', 'Resolution')}
                value={`${blenderSettings.width}x${blenderSettings.height}`}
                options={[
                  { value: '1280x720', label: t('720P 高清 1280×720', 'HD 1280×720') },
                  { value: '1920x1080', label: t('1080P 全高清 1920×1080', 'Full HD 1920×1080') },
                  { value: '2048x2048', label: t('2K 正方形 2048×2048', 'Square 2048×2048') },
                  { value: '3840x2160', label: t('4K 超高清 3840×2160', '4K UHD 3840×2160') },
                ]}
                onChange={(v) => {
                  const [w, h] = v.split('x').map(Number);
                  studioController.updateBlenderSettings({ width: w, height: h });
                }}
              />
            </DccSection>

            <DccSection title={t('背景与环境', 'Backdrop & World')} defaultOpen>
              <DccSelect
                label={t('背景模式', 'Backdrop')}
                value={blenderSettings.backdrop}
                options={backdropOpts}
                onChange={(v) => studioController.updateBlenderSettings({ backdrop: v as StudioBackdropId })}
              />
              <DccSelect
                label={t('HDRI 环境', 'HDRI Rig')}
                value={light.envPreset}
                options={envOpts}
                onChange={(v) => studioController.updateLight({ envPreset: v as EnvPresetId })}
              />
              <input
                ref={renderHdriRef}
                type="file"
                accept=".hdr,.exr,image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void studioController.uploadCustomHdri(f);
                }}
              />
              <div className="mat-bump-row">
                <span className="mat-slot-meta" title={customHdriLabel || t('内置免费程序化 HDRI', 'Built-in Free Procedural HDRI')}>
                  {customHdriLabel ? customHdriLabel : t('本地 .hdr / .exr: 内置', 'Custom .hdr / .exr: Built-in')}
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="dcc-mini-chip" onClick={() => renderHdriRef.current?.click()}>
                    <Upload size={11} />
                    <span>{t('加载', 'Load')}</span>
                  </button>
                  {customHdriLabel && (
                    <button type="button" className="dcc-mini-chip del" onClick={() => studioController.clearCustomHdri()}>
                      <X size={11} />
                    </button>
                  )}
                </div>
              </div>
              <div className="bl-cc0-inline">
                <span className="bl-cc0-badge">CC0</span>
                <a href="https://polyhaven.com/hdris/studio" target="_blank" rel="noopener noreferrer">
                  Poly Haven <ExternalLink size={9} />
                </a>
                <span className="bl-cc0-dot">·</span>
                <a href="https://ambientcg.com/list?type=HDRI" target="_blank" rel="noopener noreferrer">
                  ambientCG <ExternalLink size={9} />
                </a>
                <span className="bl-cc0-dot">·</span>
                <a href="https://3dassets.one/" target="_blank" rel="noopener noreferrer">
                  3Dassets <ExternalLink size={9} />
                </a>
              </div>
              <DccToggle
                label={t('启用光学景深', 'Enable DoF (f-Stop)')}
                checked={blenderSettings.dofEnabled}
                onChange={(v) => studioController.updateBlenderSettings({ dofEnabled: v })}
              />
              <DccSlider
                label={t('光圈', 'Aperture')}
                value={blenderSettings.fStop}
                min={1.4}
                max={16}
                step={0.2}
                unit="f/"
                disabled={!blenderSettings.dofEnabled}
                onChange={(v) => studioController.updateBlenderSettings({ fStop: v })}
              />
            </DccSection>

            <DccSection title={t('本机 Blender 路径', 'Local Blender Path')} defaultOpen={false}>
              <DccTextInput
                label={t('自定义 blender.exe 路径（可选）', 'Custom blender.exe path (optional)')}
                value={blenderSettings.customBlenderPath}
                placeholder="C:\Program Files\Blender Foundation\Blender 4.3\blender.exe"
                onChange={(v) => studioController.updateBlenderSettings({ customBlenderPath: v })}
              />
              <DccButton
                variant="soft"
                size="sm"
                onClick={() => void queryClient.invalidateQueries({ queryKey: ['blender-status'] })}
              >
                <RefreshCw size={12} />
                <span>{t('重新检测本机 Blender', 'Re-detect Local Blender')}</span>
              </DccButton>
            </DccSection>
          </>
        )}
      </div>
    </div>
  );
}
