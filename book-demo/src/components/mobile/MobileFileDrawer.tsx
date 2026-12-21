/**
 * Touch-First Slide-Over Project & Tools Drawer for the Mobile Studio Shell.
 * Mirrors Desktop `TopToolbar` File / Export / Language / Tools / Viewport toggles
 * without modifying or blocking the Desktop implementation.
 */
import { useRef } from 'react';
import { useSelector } from '@tanstack/react-store';
import {
  Code2,
  Download,
  FileJson,
  FilePlus2,
  FolderOpen,
  Globe,
  Grid3x3,
  Images,
  Layers,
  ListVideo,
  Monitor,
  Package,
  Plug,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useBi } from '../../studio/i18n';
import { studioController } from '../../studio/studioController';
import { StudioModalTab, studioStore } from '../../studio/studioStore';

export function MobileFileDrawer({
  open,
  safeAreaEnabled,
  onToggleSafeArea,
  onClose,
  onOpenModal,
  onSwitchToDesktop,
}: {
  open: boolean;
  safeAreaEnabled: boolean;
  onToggleSafeArea: () => void;
  onClose: () => void;
  onOpenModal: (tab: StudioModalTab) => void;
  onSwitchToDesktop: () => void;
}) {
  const { lang, t } = useBi();
  const projectInputRef = useRef<HTMLInputElement>(null);
  const import3dInputRef = useRef<HTMLInputElement>(null);

  const hasSvg = useSelector(studioStore, (s) => s.hasSvg);
  const light = useSelector(studioStore, (s) => s.light);
  const itemCount = useSelector(studioStore, (s) => s.sceneItems.length);

  if (!open) return null;

  const runAndClose = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      className="om-m-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('工程与菜单', 'Project & Menu')}
      onClick={onClose}
    >
      <input
        ref={projectInputRef}
        type="file"
        accept=".json,.openmockup.json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            void studioController.openProjectFile(f);
            onClose();
          }
        }}
      />
      <input
        ref={import3dInputRef}
        type="file"
        accept=".glb,.gltf,.obj,.stl,.fbx,.dae,.ply"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            void studioController.loadExternal3DFile(null, f);
            onClose();
          }
        }}
      />

      <aside className="om-m-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="om-m-drawer-head">
          <div className="om-m-drawer-brand">
            <img src="./favicon.svg" alt="openMockup" width={28} height={28} draggable={false} />
            <div>
              <div className="om-m-drawer-title">openMockup</div>
              <div className="om-m-drawer-sub">
                {t(`移动工作室 · 场景 ${itemCount} 项`, `Mobile Studio · ${itemCount} items`)}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="om-m-icon-btn"
            aria-label={t('关闭菜单', 'Close Menu')}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="om-m-drawer-scroll">
          {/* Scene & Project */}
          <div className="om-m-drawer-group">
            <div className="om-m-drawer-glabel">{t('场景与工程', 'Scene & Project')}</div>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => studioController.clearScene(true))}
            >
              <span className="om-m-drawer-item-l">
                <FilePlus2 size={16} />
                <span>{t('新建空白场景', 'New Empty Scene')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => studioController.loadStudioDemoCombo())}
            >
              <span className="om-m-drawer-item-l">
                <Sparkles size={16} />
                <span>{t('加载三件套演示组合', 'Load Studio Trio Demo')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => projectInputRef.current?.click()}
            >
              <span className="om-m-drawer-item-l">
                <FolderOpen size={16} />
                <span>{t('打开工程 (.openmockup.json)', 'Open Project (.openmockup.json)')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => studioController.saveProject())}
            >
              <span className="om-m-drawer-item-l">
                <FileJson size={16} />
                <span>{t('保存工程文件', 'Save Project')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => import3dInputRef.current?.click()}
            >
              <span className="om-m-drawer-item-l">
                <Upload size={16} />
                <span>{t('导入外部 3D 模型 (.glb/.obj/.stl)', 'Import 3D Mesh (.glb/.obj/.stl)')}</span>
              </span>
            </button>
          </div>

          {/* Export */}
          <div className="om-m-drawer-group">
            <div className="om-m-drawer-glabel">{t('模型与刀版导出', 'Export 3D & Dieline')}</div>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => void studioController.exportGlb())}
            >
              <span className="om-m-drawer-item-l">
                <Package size={16} />
                <span>{t('导出 .GLB 场景', 'Export .GLB')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => studioController.exportObj())}
            >
              <span className="om-m-drawer-item-l">
                <Download size={16} />
                <span>{t('导出 .OBJ 网格', 'Export .OBJ')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => studioController.exportStl())}
            >
              <span className="om-m-drawer-item-l">
                <Download size={16} />
                <span>{t('导出 .STL 打印模型', 'Export .STL')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              disabled={!hasSvg}
              onClick={() => runAndClose(() => studioController.exportSvg())}
            >
              <span className="om-m-drawer-item-l">
                <Download size={16} />
                <span>{t('导出矢量刀版 .SVG', 'Export Dieline .SVG')}</span>
              </span>
            </button>
          </div>

          {/* Viewport Guides */}
          <div className="om-m-drawer-group">
            <div className="om-m-drawer-glabel">{t('视口辅助显示', 'Viewport Guides')}</div>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => studioController.updateLight({ showGrid: !light.showGrid })}
            >
              <span className="om-m-drawer-item-l">
                <Grid3x3 size={16} />
                <span>{t('显示参考网格', 'Show Ground Grid')}</span>
              </span>
              <span className={`om-m-drawer-pill${light.showGrid ? '' : ' muted'}`}>
                {light.showGrid ? t('已开', 'On') : t('已关', 'Off')}
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => studioController.updateLight({ showFloor: !light.showFloor })}
            >
              <span className="om-m-drawer-item-l">
                <Layers size={16} />
                <span>{t('显示地面阴影', 'Show Floor Shadow')}</span>
              </span>
              <span className={`om-m-drawer-pill${light.showFloor ? '' : ' muted'}`}>
                {light.showFloor ? t('已开', 'On') : t('已关', 'Off')}
              </span>
            </button>
          </div>

          {/* Advanced Tools */}
          <div className="om-m-drawer-group">
            <div className="om-m-drawer-glabel">{t('效率工具', 'Productivity Tools')}</div>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => onOpenModal('images'))}
            >
              <span className="om-m-drawer-item-l">
                <Images size={16} />
                <span>{t('图片资产管理器', 'Image Asset Manager')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => onOpenModal('jobs'))}
            >
              <span className="om-m-drawer-item-l">
                <ListVideo size={16} />
                <span>{t('批量渲染队列', 'Batch Render Queue')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => onOpenModal('script'))}
            >
              <span className="om-m-drawer-item-l">
                <Code2 size={16} />
                <span>{t('JS 脚本控制台', 'JS Scripting Console')}</span>
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(() => onOpenModal('mcp'))}
            >
              <span className="om-m-drawer-item-l">
                <Plug size={16} />
                <span>{t('MCP 与本地控制 API', 'MCP & Local Control API')}</span>
              </span>
            </button>
          </div>

          {/* Preferences */}
          <div className="om-m-drawer-group">
            <div className="om-m-drawer-glabel">{t('界面设置', 'Preferences')}</div>
            <button
              type="button"
              id="mobile-menu-lang-toggle"
              data-lang={lang}
              className="om-m-drawer-item"
              onClick={() => studioController.setLang(lang === 'zh' ? 'en' : 'zh')}
            >
              <span className="om-m-drawer-item-l">
                <Globe size={16} />
                <span>{t('界面语言', 'Language')}</span>
              </span>
              <span className="om-m-drawer-pill">{lang === 'zh' ? '切换 English' : '切换中文'}</span>
            </button>
            <button
              type="button"
              id="mobile-safe-area-toggle"
              aria-pressed={safeAreaEnabled}
              className="om-m-drawer-item"
              onClick={onToggleSafeArea}
            >
              <span className="om-m-drawer-item-l">
                <Smartphone size={16} />
                <span className="om-m-drawer-item-text">
                  <span>{t('避开刘海与底部手势条', 'Safe-Area Insets')}</span>
                  <span className="om-m-drawer-item-sub">
                    {t('浏览器内通常无需开启，全屏/PWA 可打开', 'Off in normal browser; enable for fullscreen/PWA')}
                  </span>
                </span>
              </span>
              <span className={`om-m-drawer-pill${safeAreaEnabled ? '' : ' muted'}`}>
                {safeAreaEnabled ? t('已开', 'On') : t('已关', 'Off')}
              </span>
            </button>
            <button
              type="button"
              className="om-m-drawer-item"
              onClick={() => runAndClose(onSwitchToDesktop)}
            >
              <span className="om-m-drawer-item-l">
                <Monitor size={16} />
                <span>{t('临时切换为桌面版界面', 'Switch to Desktop UI')}</span>
              </span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
