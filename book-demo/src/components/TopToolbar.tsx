/**
 * Clean 32px Single-Row Blender 4.x Topbar:
 *  - Left: Studio Emblem + Native Radix Menubar (`File | Edit | Add | Tools | Window`)
 *  - Center-Left: Crystal-Clear 2-Mode Switch (`Edit / 编辑` | `Render / 渲染`)
 *    - Edit Mode: Live 3D Viewport + Full Right Outliner/Assets/Snaps + 8-Icon Properties Rail
 *    - Render Mode: Final Studio Output Stage + Unified 3-Engine Render Sidebar (Studio HD / GPU Path Trace / Blender Cycles)
 *  - Right: Undo/Redo + Scene Count Badge + Right Sidebar Toggle
 */
import React, { useRef } from 'react';
import { useSelector } from '@tanstack/react-store';
import {
  Camera,
  PanelRight,
  Redo2,
  Sliders,
  Undo2,
} from 'lucide-react';
import { useBi } from '../studio/i18n';
import { studioController } from '../studio/studioController';
import {
  StudioModalTab,
  StudioMode,
  studioStore,
} from '../studio/studioStore';
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
} from './ui/menubar';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

function TipIconBtn({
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

export function TopToolbar({
  mode,
  onEnterEdit,
  onEnterRender,
  onOpenModal,
}: {
  mode: StudioMode;
  onEnterEdit: () => void;
  onEnterRender: () => void;
  onOpenModal: (m: StudioModalTab) => void;
}) {
  const { lang, t } = useBi();
  const projectInputRef = useRef<HTMLInputElement>(null);
  const import3dInputRef = useRef<HTMLInputElement>(null);

  const rightDockOpen = useSelector(studioStore, (s) => s.rightDockOpen);
  const bottomDockOpen = useSelector(studioStore, (s) => s.bottomDockOpen);
  const toolShelfOpen = useSelector(studioStore, (s) => s.toolShelfOpen);
  const canUndo = useSelector(studioStore, (s) => s.canUndo);
  const canRedo = useSelector(studioStore, (s) => s.canRedo);
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  const itemCount = useSelector(studioStore, (s) => s.sceneItems.length);
  const light = useSelector(studioStore, (s) => s.light);
  const hasSvg = useSelector(studioStore, (s) => s.hasSvg);

  const isEditMode = mode === 'preview';
  const isRenderMode = mode === 'photo' || mode === 'blender';

  return (
    <header className="bl-topbar" id="bl-topbar">
      <input
        ref={projectInputRef}
        id="tb-open-project-input"
        type="file"
        accept=".json,.openmockup.json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void studioController.openProjectFile(f);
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
          if (f) void studioController.loadExternal3DFile(null, f);
        }}
      />

      {/* Left: Emblem + Native Menus + Clean 2-Mode Switch (Edit | Render) */}
      <div className="bl-topbar-left">
        <div className="bl-brand-badge" title="openMockup · Parametric 3D Mockup Studio">
          <img src="./favicon.svg" alt="openMockup" width={22} height={22} draggable={false} />
        </div>

        <Menubar className="bl-menubar" aria-label={t('主菜单', 'Main Menu')}>
          {/* File */}
          <MenubarMenu>
            <MenubarTrigger>{t('文件', 'File')}</MenubarTrigger>
            <MenubarContent>
              <MenubarItem onSelect={() => studioController.clearScene(true)}>
                <span>{t('新建空白场景', 'New Empty Scene')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.loadStudioDemoCombo()}>
                <span>{t('加载三件套演示组合', 'Load Studio Trio Demo')}</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => projectInputRef.current?.click()}>
                <span>{t('打开工程 (.openmockup.json)...', 'Open Project (.openmockup.json)...')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.saveProject()}>
                <span>{t('保存工程 (.openmockup.json)', 'Save Project')}</span>
                <MenubarShortcut>Ctrl+S</MenubarShortcut>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => import3dInputRef.current?.click()}>
                <span>{t('导入 3D 模型 (.glb/.obj/.stl/.fbx)...', 'Import 3D (.glb/.obj/.stl/.fbx)...')}</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => void studioController.exportGlb()}>
                <span>{t('导出 .GLB', 'Export .GLB')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.exportObj()}>
                <span>{t('导出 .OBJ', 'Export .OBJ')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.exportStl()}>
                <span>{t('导出 .STL', 'Export .STL')}</span>
              </MenubarItem>
              <MenubarItem disabled={!hasSvg} onSelect={() => studioController.exportSvg()}>
                <span>{t('导出刀版 .SVG', 'Export Dieline .SVG')}</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem
                id="menu-lang-toggle"
                data-lang={lang}
                onSelect={() => studioController.setLang(lang === 'zh' ? 'en' : 'zh')}
              >
                <span>{t('界面语言：切换为 English', 'Language: Switch to Chinese')}</span>
                <MenubarShortcut>{lang === 'zh' ? 'EN' : '中文'}</MenubarShortcut>
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>

          {/* Edit */}
          <MenubarMenu>
            <MenubarTrigger>{t('编辑', 'Edit')}</MenubarTrigger>
            <MenubarContent>
              <MenubarItem disabled={!canUndo} onSelect={() => studioController.undo()}>
                <span>{t('撤销', 'Undo')}</span>
                <MenubarShortcut>Ctrl+Z</MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled={!canRedo} onSelect={() => studioController.redo()}>
                <span>{t('重做', 'Redo')}</span>
                <MenubarShortcut>Ctrl+Y</MenubarShortcut>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem disabled={!selectedUid} onSelect={() => selectedUid && studioController.duplicateItem(selectedUid)}>
                <span>{t('复制物体', 'Duplicate')}</span>
              </MenubarItem>
              <MenubarItem disabled={!selectedUid} onSelect={() => selectedUid && studioController.deleteItem(selectedUid)}>
                <span>{t('删除物体', 'Delete')}</span>
                <MenubarShortcut>Del</MenubarShortcut>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem disabled={!selectedUid} onSelect={() => selectedUid && studioController.putItemOnFloor(selectedUid)}>
                <span>{t('放到地面', 'Put on Floor')}</span>
              </MenubarItem>
              <MenubarItem disabled={itemCount === 0} onSelect={() => studioController.putAllOnFloor()}>
                <span>{t('全部放到地面', 'Put All on Floor')}</span>
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>

          {/* Add */}
          <MenubarMenu>
            <MenubarTrigger>{t('添加', 'Add')}</MenubarTrigger>
            <MenubarContent>
              <MenubarItem
                onSelect={() =>
                  studioController.spawnShapeVariant('book-paperback', {
                    params: { preset: 'Closed', width: 15.01, height: 20.98, thickness: 1.43, coverThickness: 0.02 },
                    standing: true,
                    replaceSelected: false,
                  })
                }
              >
                <span>{t('平装书', 'Paperback Book')}</span>
              </MenubarItem>
              <MenubarItem
                onSelect={() =>
                  studioController.spawnShapeVariant('book-hardcover', {
                    params: { preset: 'SpreadMiddle', width: 15.0, height: 22.0, thickness: 2.6 },
                    standing: false,
                    replaceSelected: false,
                  })
                }
              >
                <span>{t('精装书展开', 'Hardcover Spread')}</span>
              </MenubarItem>
              <MenubarItem
                onSelect={() =>
                  studioController.spawnShapeVariant('book-magazine', {
                    params: { preset: 'Closed', width: 21.0, height: 28.5, thickness: 0.6 },
                    standing: true,
                    replaceSelected: false,
                  })
                }
              >
                <span>{t('杂志', 'Magazine')}</span>
              </MenubarItem>
              <MenubarItem
                onSelect={() =>
                  studioController.spawnShapeVariant('paper-sheet', {
                    standing: false,
                    replaceSelected: false,
                  })
                }
              >
                <span>{t('一页纸', 'Single Paper Sheet')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('tote-bag', { replaceSelected: false })}>
                <span>{t('有底帆布手提袋', 'Gusseted Tote Bag')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('tote-bag-flat', { replaceSelected: false })}>
                <span>{t('无底扁平帆布袋', 'Flat No-Gusset Tote')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('pin-badge', { replaceSelected: false })}>
                <span>{t('圆形金属徽章', 'Round Metal Badge')}</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('device-phone', { replaceSelected: false })}>
                <span>{t('现代旗舰手机', 'Flagship Smartphone')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('device-tablet', { replaceSelected: false })}>
                <span>{t('全面屏平板电脑', 'Pro Aluminum Tablet')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('device-laptop', { replaceSelected: false })}>
                <span>{t('轻薄铝合金笔记本', 'Slim Aluminum Laptop')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('device-monitor', { replaceSelected: false })}>
                <span>{t('影棚桌面显示器', 'Studio Desktop Display')}</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('dieline-box', { replaceSelected: false })}>
                <span>{t('折叠纸盒', 'Dieline Folding Box')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('food-beverage-can', { replaceSelected: false })}>
                <span>{t('易拉罐', 'Beverage Can')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.spawnShapeVariant('media-mug-cup', { replaceSelected: false })}>
                <span>{t('马克杯', 'Ceramic Mug')}</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => studioController.addModelItem('light-area', undefined, undefined, false)}>
                <span>{t('区域柔光箱', 'Area Softbox Light')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.addModelItem('light-omni', undefined, undefined, false)}>
                <span>{t('点光源', 'Point / Omni Light')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => studioController.addModelItem('light-spot', undefined, undefined, false)}>
                <span>{t('聚光灯', 'Spot Light')}</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => import3dInputRef.current?.click()}>
                <span>{t('外部 3D 模型...', 'External 3D Mesh...')}</span>
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>

          {/* Tools */}
          <MenubarMenu>
            <MenubarTrigger>{t('工具', 'Tools')}</MenubarTrigger>
            <MenubarContent>
              <MenubarItem onSelect={() => onOpenModal('jobs')}>
                <span>{t('批量渲染队列...', 'Batch Render Queue...')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => onOpenModal('script')}>
                <span>{t('JS 脚本自动化控制台...', 'JS Scripting Console...')}</span>
              </MenubarItem>
              <MenubarItem onSelect={() => onOpenModal('images')}>
                <span>{t('场景图片资产管理器...', 'Image Asset Manager...')}</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => onOpenModal('mcp')}>
                <span>{t('MCP 与本地控制 API...', 'MCP & Local Control Server...')}</span>
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>

          {/* Window */}
          <MenubarMenu>
            <MenubarTrigger>{t('窗口', 'Window')}</MenubarTrigger>
            <MenubarContent>
              <MenubarCheckboxItem checked={toolShelfOpen} onSelect={() => studioController.setToolShelfOpen(!toolShelfOpen)}>
                <span>{t('显示左侧悬浮工具栏', 'Show Viewport Tool Shelf')}</span>
                <MenubarShortcut>T</MenubarShortcut>
              </MenubarCheckboxItem>
              <MenubarCheckboxItem checked={bottomDockOpen} onSelect={() => studioController.setBottomDockOpen(!bottomDockOpen, 'blueprint')}>
                <span>{t('显示 2D 书页曲线编辑器', 'Show 2D Curve Editor')}</span>
                <MenubarShortcut>B</MenubarShortcut>
              </MenubarCheckboxItem>
              <MenubarCheckboxItem checked={rightDockOpen} onSelect={() => studioController.setRightDockOpen(!rightDockOpen)}>
                <span>{t('显示右侧控制栏', 'Show Right Inspector')}</span>
              </MenubarCheckboxItem>
              <MenubarSeparator />
              <MenubarCheckboxItem checked={light.showGrid} onSelect={() => studioController.updateLight({ showGrid: !light.showGrid })}>
                <span>{t('显示地面网格', 'Show Viewport Grid')}</span>
              </MenubarCheckboxItem>
              <MenubarCheckboxItem checked={light.showFloor} onSelect={() => studioController.updateLight({ showFloor: !light.showFloor })}>
                <span>{t('显示地板阴影', 'Show Floor Shadow')}</span>
              </MenubarCheckboxItem>
            </MenubarContent>
          </MenubarMenu>
        </Menubar>

        <span className="bl-topbar-sep" />

        {/* Clean 2-Mode Switcher: Edit (3D Viewport) | Render (Studio Output) */}
        <nav className="bl-ws-tabs" role="tablist" aria-label={t('工作模式', 'Workspace Mode')}>
          <button
            type="button"
            role="tab"
            aria-selected={isEditMode}
            data-mode-tab="edit"
            className={`bl-ws-tab${isEditMode ? ' active' : ''}`}
            onClick={onEnterEdit}
          >
            <Sliders size={12} />
            <span>{t('编辑', 'Edit')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isRenderMode}
            data-mode-tab="render"
            className={`bl-ws-tab${isRenderMode ? ' active' : ''}`}
            onClick={onEnterRender}
          >
            <Camera size={12} />
            <span>{t('渲染', 'Render')}</span>
          </button>
        </nav>
      </div>

      {/* Right: Undo/Redo + Scene Badge + Sidebar Toggle */}
      <div className="bl-topbar-right">
        <div className="bl-top-group">
          <TipIconBtn
            tooltip={t('撤销 (Ctrl+Z)', 'Undo (Ctrl+Z)')}
            className="bl-top-ic"
            disabled={!canUndo}
            onClick={() => studioController.undo()}
          >
            <Undo2 size={13} />
          </TipIconBtn>
          <TipIconBtn
            tooltip={t('重做 (Ctrl+Y)', 'Redo (Ctrl+Y)')}
            className="bl-top-ic"
            disabled={!canRedo}
            onClick={() => studioController.redo()}
          >
            <Redo2 size={13} />
          </TipIconBtn>
        </div>

        <span className="bl-scene-pill" title={t('当前场景节点数', 'Active Scene Nodes')}>
          {t('场景', 'Scene')} · {itemCount}
        </span>

        <div className="bl-top-group">
          <TipIconBtn
            tooltip={rightDockOpen ? t('隐藏右侧控制栏', 'Hide Right Inspector') : t('显示右侧控制栏', 'Show Right Inspector')}
            className={`bl-top-ic${rightDockOpen ? ' active' : ''}`}
            onClick={() => studioController.setRightDockOpen(!rightDockOpen)}
          >
            <PanelRight size={14} />
          </TipIconBtn>
        </div>
      </div>
    </header>
  );
}
