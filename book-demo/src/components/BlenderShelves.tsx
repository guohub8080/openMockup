/**
 * Blender 4.x Right-Top Multi-View Pane (`Outliner` | `Assets` | `Snapshots`):
 *  - `outliner`  — Scene Collection hierarchy (multi-select, visibility, duplicate, delete)
 *  - `assets`    — Visual 42+ parametric shapes catalog (shadcn category select + isometric cards, drag onto 3D stage!)
 *  - `snapshots` — Saved camera/scene bookmarks + batch render queue trigger
 */
import { useMemo, useRef, useState } from 'react';
import { useSelector } from '@tanstack/react-store';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Aperture,
  Box,
  Camera,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Layers,
  LayoutGrid,
  Lightbulb,
  Plus,
  Trash2,
} from 'lucide-react';
import { ALL_MODELS, getModelsByCategory } from '../models/registry';
import { ModelCategoryId, ParamMap } from '../models/types';
import { isLightModelId } from '../scene/sceneTypes';
import { FREE_3D_DEVICE_LIBRARIES } from '../studio/externalModelLibraries';
import { localizeItemName, localizeModelName, useBi } from '../studio/i18n';
import { studioController } from '../studio/studioController';
import { TopRightPaneTab, studioStore } from '../studio/studioStore';
import { ShapeThumbSvg, iconKeyForModel } from './ShapeIcons';
import { DccEmptyState } from './ui/DccControls';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

interface ShapeGridEntry {
  key: string;
  labelZh: string;
  labelEn: string;
  modelId: string;
  iconKey: string;
  params?: ParamMap;
  standing?: boolean;
  subtitle?: string;
}

const PARAMETRIC_BOOKS_GRID: ShapeGridEntry[] = [
  {
    key: 'paperback-closed',
    labelZh: '平装书',
    labelEn: 'Paperback',
    modelId: 'book-paperback',
    iconKey: 'paperback-standing',
    params: { preset: 'Closed', width: 15.01, height: 20.98, thickness: 1.43, coverThickness: 0.02 },
    standing: true,
    subtitle: 'Parametric Book · Paperback (Closed)',
  },
  {
    key: 'paperback-spread',
    labelZh: '平装书展开',
    labelEn: 'Paperback Open',
    modelId: 'book-paperback',
    iconKey: 'paperback-spread',
    params: { preset: 'SpreadMiddle', width: 15.0, height: 21.0, thickness: 1.5 },
    standing: false,
    subtitle: 'Parametric Book · Paperback Spread',
  },
  {
    key: 'magazine-closed',
    labelZh: '杂志',
    labelEn: 'Magazine',
    modelId: 'book-magazine',
    iconKey: 'magazine-standing',
    params: { preset: 'Closed', width: 21.0, height: 28.5, thickness: 0.6 },
    standing: true,
    subtitle: 'Parametric Book · Magazine (Closed)',
  },
  {
    key: 'magazine-spread',
    labelZh: '杂志展开',
    labelEn: 'Magazine Open',
    modelId: 'book-magazine',
    iconKey: 'magazine-spread',
    params: { preset: 'SpreadMiddle', width: 21.0, height: 28.5, thickness: 0.6 },
    standing: false,
    subtitle: 'Parametric Book · Magazine Spread',
  },
  {
    key: 'hardcover-closed',
    labelZh: '精装书',
    labelEn: 'Hardcover',
    modelId: 'book-hardcover',
    iconKey: 'hardcover-standing',
    params: { preset: 'Closed', width: 15.0, height: 22.0, thickness: 2.6 },
    standing: true,
    subtitle: 'Parametric Book · Hardcover (Closed)',
  },
  {
    key: 'hardcover-spread',
    labelZh: '精装书展开',
    labelEn: 'Hardcover Open',
    modelId: 'book-hardcover',
    iconKey: 'hardcover-spread',
    params: { preset: 'SpreadMiddle', width: 15.0, height: 22.0, thickness: 2.6 },
    standing: false,
    subtitle: 'Parametric Book · Hardcover Spread',
  },
  {
    key: 'book-stepback',
    labelZh: '错层短封面',
    labelEn: 'Stepback Book',
    modelId: 'book-stepback',
    iconKey: 'paperback-standing',
    standing: true,
    subtitle: 'Specialty Book · Stepback Short Front Cover',
  },
  {
    key: 'book-paperback-round',
    labelZh: '圆角平装',
    labelEn: 'Round-Corner Book',
    modelId: 'book-paperback-round',
    iconKey: 'paperback-standing',
    standing: true,
    subtitle: 'Specialty Book · Rounded Corners Paperback',
  },
  {
    key: 'paper-sheet',
    labelZh: '一页纸',
    labelEn: 'Paper Sheet',
    modelId: 'paper-sheet',
    iconKey: 'paper-sheet',
    standing: false,
    subtitle: 'Single Paper Sheet · 4-Corner Curl & Blank Back',
  },
];

const FLAGSHIP_PHONE_CARDS: ShapeGridEntry[] = [
  {
    key: 'phone-star-ring',
    labelZh: '星环三孔旗舰',
    labelEn: 'Star-Ring Triple-Hole',
    modelId: 'device-phone',
    iconKey: 'device-phone-star-ring',
    params: {
      phoneStyle: 'star-ring',
      chassisColor: 'emerald',
      cutoutStyle: 'auto',
      screenShape: 'quad-curved',
      width: 7.95,
      height: 16.4,
      bezelWidth: 0.18,
    },
    subtitle: 'Equal-Depth Quad-Curved Display + Triple Punch-Hole + Star-Ring Halo',
  },
  {
    key: 'phone-pura-triangle',
    labelZh: '风向标三角旗舰',
    labelEn: 'Wind-Vane Triangle',
    modelId: 'device-phone',
    iconKey: 'device-phone-pura',
    params: {
      phoneStyle: 'pura-triangle',
      chassisColor: 'silver',
      cutoutStyle: 'auto',
      screenShape: 'quad-curved',
      width: 7.9,
      height: 16.3,
      bezelWidth: 0.18,
    },
    subtitle: 'Equal-Depth Quad-Curved Display + Concentric Triangular 3-Lens Flagship',
  },
  {
    key: 'phone-mate-octa',
    labelZh: '八角星钻旗舰',
    labelEn: 'Octagon Star-Cut',
    modelId: 'device-phone',
    iconKey: 'device-phone-octa',
    params: {
      phoneStyle: 'mate-octa',
      chassisColor: 'midnight',
      cutoutStyle: 'auto',
      screenShape: 'quad-curved',
      width: 7.95,
      height: 16.4,
      bezelWidth: 0.18,
    },
    subtitle: 'Equal-Depth Quad-Curved Display + Octagonal 4-Lens + Triple Punch-Hole',
  },
  {
    key: 'phone-pro-plateau',
    labelZh: '全宽相机台旗舰',
    labelEn: 'Full-Width Plateau',
    modelId: 'device-phone',
    iconKey: 'device-phone-plateau',
    params: { phoneStyle: 'pro-plateau', chassisColor: 'cosmic-orange', cutoutStyle: 'auto' },
    subtitle: 'Full-Width Anodized Aluminum Camera Plateau + Dynamic Pill',
  },
  {
    key: 'phone-pro-tri',
    labelZh: '经典方岛三摄',
    labelEn: 'Pro Tri-Lens',
    modelId: 'device-phone',
    iconKey: 'device-phone',
    params: { phoneStyle: 'pro-tri', chassisColor: 'titanium', cutoutStyle: 'auto' },
    subtitle: 'Classic Pro Tri-Lens Square Plateau + Dynamic Pill',
  },
  {
    key: 'phone-ultra-vertical',
    labelZh: '方正商务五孔',
    labelEn: 'Ultra Boxy Vertical',
    modelId: 'device-phone',
    iconKey: 'device-phone-ultra',
    params: { phoneStyle: 'ultra-vertical', chassisColor: 'titanium', cutoutStyle: 'auto' },
    subtitle: 'Sharp Boxy Monolith + Island-less Vertical Rings + Stylus Dock',
  },
  {
    key: 'phone-quad-square',
    labelZh: '方形矩阵四摄',
    labelEn: 'Quad Square Matrix',
    modelId: 'device-phone',
    iconKey: 'device-phone-quad',
    params: { phoneStyle: 'quad-square', chassisColor: 'space-black', cutoutStyle: 'auto' },
    subtitle: 'Rounded Square 2×2 Circular Quad-Lens + Edge Strip Flash',
  },
  {
    key: 'phone-circle-camera',
    labelZh: '居中大圆环旗舰',
    labelEn: 'Cosmos Ring Quad',
    modelId: 'device-phone',
    iconKey: 'device-phone-circle',
    params: { phoneStyle: 'circle-camera', chassisColor: 'space-black', cutoutStyle: 'auto' },
    subtitle: 'Centered Circular Imaging Module + 4 Circular Lenses',
  },
];

export const SHAPE_CATEGORY_OPTIONS: { value: ModelCategoryId | 'all'; zh: string; en: string }[] = [
  { value: 'books', zh: '书籍与单页', en: 'Books & Sheets' },
  { value: 'boxes', zh: '盒子与刀版', en: 'Boxes & Dielines' },
  { value: 'flexibles', zh: '帆布袋、软袋与纸袋', en: 'Tote, Pouches & Bags' },
  { value: 'pharma', zh: '医药与软管', en: 'Pharma & Tubes' },
  { value: 'food', zh: '食品罐桶与贴标', en: 'Cans, Jars & Labels' },
  { value: 'cad', zh: 'CAD / 3D 文字 / 热缩', en: 'CAD / 3D Text / Shrink' },
  { value: 'stationery', zh: '装订、画框与文具', en: 'Binding & Stationery' },
  { value: 'media', zh: '电子设备、徽章与周边', en: 'Devices, Badges & Merch' },
  { value: 'lights-import', zh: '灯光与外部 3D 模型', en: 'Lights & 3D Import' },
  { value: 'primitives', zh: '基础几何体', en: 'Primitives' },
  { value: 'all', zh: '全部形状 (49)', en: 'All Shapes (49)' },
];

export function BlenderOutliner({
  height,
  onOpenToolsTab,
  onOpenJobsModal,
}: {
  height: number;
  onOpenToolsTab: () => void;
  onOpenJobsModal: () => void;
}) {
  const { t } = useBi();
  const activeTab = useSelector(studioStore, (s) => s.topRightTab);
  const itemCount = useSelector(studioStore, (s) => s.sceneItems.length);
  const snapCount = useSelector(studioStore, (s) => s.snapshots.length);
  const multiSelected = useSelector(studioStore, (s) => s.multiSelectedUids);

  const tabs: { id: TopRightPaneTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'outliner', label: t('大纲', 'Outliner'), icon: <Layers size={12} />, badge: itemCount },
    { id: 'assets', label: t('资产库', 'Assets'), icon: <LayoutGrid size={12} /> },
    {
      id: 'snapshots',
      label: t('快照', 'Snaps'),
      icon: <Aperture size={12} />,
      badge: snapCount > 0 ? snapCount : undefined,
    },
  ];

  return (
    <section className="bl-outliner" id="bl-outliner" style={{ height: `${height}px` }}>
      <div className="bl-editor-header bl-tr-header">
        <div className="bl-tr-tabs" role="tablist" aria-label={t('场景大纲与资产', 'Outliner & Assets')}>
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-topright-tab={tab.id}
                className={`bl-tr-tab${isActive ? ' active' : ''}`}
                onClick={() => studioController.setTopRightTab(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge !== undefined && <span className="bl-editor-count">{tab.badge}</span>}
              </button>
            );
          })}
        </div>

        <div className="bl-editor-acts">
          {activeTab === 'outliner' && multiSelected.length >= 2 && (
            <button type="button" className="bl-mini-btn accent" onClick={onOpenToolsTab}>
              {t('对齐', 'Align')}
            </button>
          )}
          {activeTab === 'outliner' && (
            <button
              type="button"
              className="bl-mini-btn"
              title={t('浏览 49 款参数化形状资产库', 'Browse 49 Parametric Shapes')}
              onClick={() => studioController.setTopRightTab('assets')}
            >
              <Plus size={11} />
            </button>
          )}
        </div>
      </div>

      {activeTab === 'outliner' && <OutlinerTreeBody />}
      {activeTab === 'assets' && <AssetsPaneBody />}
      {activeTab === 'snapshots' && <SnapshotsPaneBody onOpenJobsModal={onOpenJobsModal} />}
    </section>
  );
}

export function OutlinerTreeBody() {
  const { lang, t } = useBi();
  const items = useSelector(studioStore, (s) => s.sceneItems);
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  const multiSelected = useSelector(studioStore, (s) => s.multiSelectedUids);
  const scrollRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 26,
    overscan: 10,
  });

  return (
    <>
      <div className="bl-collection-row">
        <FolderOpen size={12} className="bl-ic-muted" />
        <span>{t('场景集合', 'Scene Collection')}</span>
        {multiSelected.length >= 2 && (
          <span className="bl-col-meta">{t(`多选 ${multiSelected.length}`, `${multiSelected.length} sel`)}</span>
        )}
      </div>

      <div ref={scrollRef} className="bl-outliner-list">
        {items.length === 0 ? (
          <div className="bl-outliner-empty">
            {t('空白场景 — 切换到「资产库」或顶部「添加」菜单放入模型', 'Empty scene — switch to Assets tab or Add menu')}
          </div>
        ) : (
          <div style={{ height: `${virtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}>
            {virtualizer.getVirtualItems().map((vRow) => {
              const item = items[vRow.index];
              if (!item) return null;
              const isSelected = item.uid === selectedUid || multiSelected.includes(item.uid);
              const isLight = isLightModelId(item.modelId);
              return (
                <div
                  key={item.uid}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '26px',
                    transform: `translateY(${vRow.start}px)`,
                  }}
                >
                  <div
                    className={`bl-tree-row${isSelected ? ' selected' : ''}${item.visible ? '' : ' dimmed'}`}
                    data-item-uid={item.uid}
                    onClick={(e) => studioController.selectItem(item.uid, e.ctrlKey || e.metaKey || e.shiftKey)}
                  >
                    <span className="bl-tree-indent" />
                    <span className={`bl-tree-kind${isLight ? ' light' : ' mesh'}`}>
                      {isLight ? <Lightbulb size={12} /> : <Box size={12} />}
                    </span>
                    <span className="bl-tree-name">{localizeItemName(item, lang)}</span>
                    <div className="bl-tree-tools">
                      <button
                        type="button"
                        className="bl-tree-btn"
                        title={t('复制', 'Duplicate')}
                        onClick={(e) => {
                          e.stopPropagation();
                          studioController.duplicateItem(item.uid);
                        }}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        type="button"
                        className="bl-tree-btn del"
                        title={t('删除', 'Delete')}
                        onClick={(e) => {
                          e.stopPropagation();
                          studioController.deleteItem(item.uid);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                      <button
                        type="button"
                        className="bl-tree-btn"
                        title={item.visible ? t('隐藏', 'Hide') : t('显示', 'Show')}
                        onClick={(e) => {
                          e.stopPropagation();
                          studioController.toggleVisibility(item.uid);
                        }}
                      >
                        {item.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

export function AssetsPaneBody() {
  const { lang, t } = useBi();
  const [category, setCategory] = useState<ModelCategoryId | 'all'>('books');
  const [activeKey, setActiveKey] = useState<string>('paperback-closed');
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  const items = useSelector(studioStore, (s) => s.sceneItems);

  const selectedItem = selectedUid ? items.find((i) => i.uid === selectedUid) ?? null : null;

  const entries = useMemo<ShapeGridEntry[]>(() => {
    if (category === 'books') return PARAMETRIC_BOOKS_GRID;
    const specs = category === 'all' ? ALL_MODELS : getModelsByCategory(category);
    const mapped = specs.flatMap((spec): ShapeGridEntry[] => {
      if (category === 'media' && spec.id === 'device-phone') {
        return FLAGSHIP_PHONE_CARDS;
      }
      return [
        {
          key: spec.id,
          labelZh: localizeModelName(spec.name, 'zh', spec.id),
          labelEn: localizeModelName(spec.name, 'en', spec.id),
          modelId: spec.id,
          iconKey: iconKeyForModel(spec.id, spec.category),
          subtitle: localizeModelName(spec.name, 'en', spec.id),
        },
      ];
    });
    return mapped;
  }, [category]);

  const effectiveActiveKey = useMemo(() => {
    if (!selectedItem) return activeKey;
    if (category === 'books') {
      const isClosed = selectedItem.params.preset === 'Closed';
      if (selectedItem.modelId === 'book-paperback') return isClosed ? 'paperback-closed' : 'paperback-spread';
      if (selectedItem.modelId === 'book-magazine') return isClosed ? 'magazine-closed' : 'magazine-spread';
      if (selectedItem.modelId === 'book-hardcover') return isClosed ? 'hardcover-closed' : 'hardcover-spread';
      if (selectedItem.modelId === 'book-stepback') return 'book-stepback';
      if (selectedItem.modelId === 'book-paperback-round') return 'book-paperback-round';
      if (selectedItem.modelId === 'paper-sheet') return 'paper-sheet';
    }
    if (category === 'media' && selectedItem.modelId === 'device-phone') {
      const ps = String(selectedItem.params.phoneStyle ?? 'pro-tri');
      const matched = FLAGSHIP_PHONE_CARDS.find((c) => c.params?.phoneStyle === ps);
      if (matched) return matched.key;
    }
    return selectedItem.modelId;
  }, [selectedItem, category, activeKey]);

  return (
    <div className="bl-tr-assets">
      <div className="bl-tr-assets-bar">
        <Select value={category} onValueChange={(v) => setCategory(v as ModelCategoryId | 'all')}>
          <SelectTrigger aria-label={t('资产分类', 'Asset Category')} className="bl-tr-cat-trigger">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SHAPE_CATEGORY_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {lang === 'zh' ? opt.zh : opt.en}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="bl-tr-assets-scroll">
        <div className="bl-tr-asset-grid">
          {entries.map((entry) => {
            const isSelected = entry.key === effectiveActiveKey;
            const label = lang === 'zh' ? entry.labelZh : entry.labelEn;
            return (
              <div
                key={entry.key}
                className={`bl-asset-card compact${isSelected ? ' selected' : ''}`}
                draggable
                data-model-id={entry.modelId}
                title={`${lang === 'zh' ? label : (entry.subtitle ?? label)}\n${t(
                  '单击替换当前物体 · 拖入左侧 3D 视口或点 + 添加新物体',
                  'Click to swap selected · Drag onto 3D viewport or click + to add new',
                )}`}
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-openmockup-model', entry.modelId);
                  e.dataTransfer.setData(
                    'application/x-openmockup-variant',
                    JSON.stringify({ params: entry.params, standing: entry.standing }),
                  );
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => {
                  setActiveKey(entry.key);
                  studioController.spawnShapeVariant(entry.modelId, {
                    params: entry.params,
                    standing: entry.standing,
                    replaceSelected: Boolean(selectedUid),
                  });
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setActiveKey(entry.key);
                  studioController.spawnShapeVariant(entry.modelId, {
                    params: entry.params,
                    standing: entry.standing,
                    replaceSelected: false,
                  });
                }}
              >
                <button
                  type="button"
                  className="bl-asset-add"
                  title={t('添加到场景', 'Add to scene')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveKey(entry.key);
                    studioController.spawnShapeVariant(entry.modelId, {
                      params: entry.params,
                      standing: entry.standing,
                      replaceSelected: false,
                    });
                  }}
                >
                  <Plus size={11} />
                </button>
                <div className="bl-asset-thumb compact">
                  <ShapeThumbSvg iconKey={entry.iconKey} />
                </div>
                <div className="bl-asset-label">{label}</div>
              </div>
            );
          })}
        </div>

        {(category === 'media' || category === 'lights-import') && (
          <div className="bl-cc0-card" style={{ marginTop: 8 }} aria-label={t('免费 3D 设备模型站直达', 'Free 3D Device Model Libraries')}>
            <div className="bl-cc0-head">
              <span>{t('免费实机 3D 模型站直达', 'Free 3D Device Libraries')}</span>
              <span className="bl-cc0-badge">GLB / CC0</span>
            </div>
            {FREE_3D_DEVICE_LIBRARIES.map((grp) => (
              <div key={grp.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div className="bl-cc0-hint" style={{ fontWeight: 560, color: 'var(--text-secondary)' }}>
                  {t(grp.titleZh, grp.titleEn)}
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
              {t('下载 .glb/.fbx/.obj 直接拖入左侧 3D 视口即可换屏并开启防反光磨砂镀膜。', 'Drag downloaded .glb/.fbx/.obj onto the 3D stage for screen swap & anti-glare coating.')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SnapshotsPaneBody({ onOpenJobsModal }: { onOpenJobsModal: () => void }) {
  const { t } = useBi();
  const snapshots = useSelector(studioStore, (s) => s.snapshots);
  const [restoreFull, setRestoreFull] = useState(false);

  return (
    <div className="bl-tr-snaps">
      <div className="bl-tr-snaps-bar">
        <button type="button" className="bl-mini-btn primary" onClick={() => studioController.captureSnapshot()}>
          <Camera size={11} />
          <span>{t('拍摄快照', 'Capture')}</span>
        </button>
        <button
          type="button"
          className="bl-mini-btn"
          disabled={snapshots.length === 0}
          onClick={() => {
            studioController.queueAllSnapshots();
            onOpenJobsModal();
          }}
        >
          <span>{t('全部入队', 'Queue All')}</span>
        </button>
        <label className="bl-inline-check" style={{ marginLeft: 'auto' }}>
          <input type="checkbox" checked={restoreFull} onChange={(e) => setRestoreFull(e.target.checked)} />
          <span>{t('含变换', 'Full')}</span>
        </label>
      </div>

      <div className="bl-outliner-list" style={{ padding: '6px 8px' }}>
        {snapshots.length === 0 ? (
          <DccEmptyState
            icon={<Aperture size={16} />}
            title={t('暂无相机快照', 'No Snapshots')}
            subtitle={t('点击上方「拍摄快照」保存当前机位。', 'Click Capture above to save a camera view.')}
          />
        ) : (
          <div className="snap-list">
            {snapshots.map((snap) => (
              <div key={snap.id} className="snap-card">
                <img className="snap-thumb" src={snap.thumbnailDataUrl} alt={snap.name} />
                <div className="snap-info">
                  <div className="snap-title">{snap.name}</div>
                  <div className="snap-acts">
                    <button
                      type="button"
                      className="bl-mini-btn accent"
                      onClick={() => studioController.restoreSnapshot(snap.id, restoreFull)}
                    >
                      {t('恢复', 'Restore')}
                    </button>
                    <button
                      type="button"
                      className="bl-mini-btn del"
                      onClick={() => studioController.deleteSnapshot(snap.id)}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
