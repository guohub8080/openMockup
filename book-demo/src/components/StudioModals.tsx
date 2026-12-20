/**
 * Studio Productivity Modals:
 *  - Image Asset Manager — powered by `@tanstack/react-table` v9
 *  - Script Runner       — sandboxed JS studio automation console
 *  - Batch Render Queue  — powered by `@tanstack/react-table` v9
 */
import React, { useMemo, useRef, useState } from 'react';
import { useSelector } from '@tanstack/react-store';
import {
  type ColumnDef,
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFns,
  flexRender,
  globalFilteringFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import {
  ArrowUpDown,
  Camera,
  Check,
  Code2,
  Copy,
  Download,
  Images,
  ListVideo,
  Package,
  Play,
  Plug,
  Plus,
  RotateCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { loadArtworkFile } from '../scene/artworkManager';
import { localizeItemName, useBi } from '../studio/i18n';
import {
  DEFAULT_LOCAL_BRIDGE_URL,
  connectRemoteBridge,
  disconnectRemoteBridge,
  getDefaultBridgeUrl,
} from '../studio/remoteControlBridge';
import { SCRIPT_PRESETS, studioController } from '../studio/studioController';
import { RenderQueueJob, StudioModalTab, studioStore } from '../studio/studioStore';
import { DccButton, DccEmptyState } from './ui/DccControls';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

const modalTableFeatures = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns,
  filterFns,
});

interface ImageAssetRow {
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
  pixels: number;
  usageCount: number;
  usages: string[];
}

export function StudioModals({
  activeTab,
  onSelectTab,
  onClose,
}: {
  activeTab: StudioModalTab | undefined;
  onSelectTab: (tab: StudioModalTab) => void;
  onClose: () => void;
}) {
  const { t } = useBi();
  const queueRunning = useSelector(studioStore, (s) => s.queueRunning);

  const tabs: { id: StudioModalTab; label: string; icon: React.ReactNode }[] = [
    { id: 'images', label: t('图片资产', 'Image Manager'), icon: <Images size={13} /> },
    { id: 'script', label: t('脚本控制台', 'Script Runner'), icon: <Code2 size={13} /> },
    { id: 'jobs', label: t('批量渲染队列', 'Render Queue'), icon: <ListVideo size={13} /> },
    { id: 'mcp', label: t('MCP / 本地控制', 'MCP / Local API'), icon: <Plug size={13} /> },
  ];

  return (
    <Dialog
      open={Boolean(activeTab)}
      onOpenChange={(open) => {
        if (!open && !queueRunning) onClose();
      }}
    >
      <DialogContent className="studio-modal-card" id="studio-modal-backdrop">
        <DialogTitle className="sr-only">openMockup Studio Tools</DialogTitle>
        <DialogDescription className="sr-only">
          Manage scene image assets, run JavaScript automation scripts, or execute batch render jobs.
        </DialogDescription>
        <div className="studio-modal-head">
          <div className="studio-modal-tabs">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`studio-modal-tab${activeTab === t.id ? ' active' : ''}`}
                onClick={() => onSelectTab(t.id)}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            className="tb-icon-btn"
            disabled={queueRunning}
            title={t('关闭 (Esc)', 'Close (Esc)')}
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        <div className="studio-modal-body">
          {activeTab === 'images' && <ImageManagerTableView />}
          {activeTab === 'script' && <ScriptRunnerView />}
          {activeTab === 'jobs' && <RenderQueueTableView />}
          {activeTab === 'mcp' && <McpControlModalView />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// -----------------------------------------------------------------------------
// 1. Image Manager (`@tanstack/react-table` v9)
// -----------------------------------------------------------------------------
const imgCol = createColumnHelper<typeof modalTableFeatures, ImageAssetRow>();

function ImageManagerTableView() {
  const { lang, t } = useBi();
  const items = useSelector(studioStore, (s) => s.sceneItems);
  const [globalFilter, setGlobalFilter] = useState('');
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef<string | null>(null);

  const data = useMemo<ImageAssetRow[]>(() => {
    const map = new Map<string, ImageAssetRow>();
    const addRef = (
      dataUrl: string,
      filename: string,
      width: number,
      height: number,
      usageLabel: string,
    ) => {
      let row = map.get(dataUrl);
      if (!row) {
        row = {
          dataUrl,
          filename,
          width,
          height,
          pixels: width * height,
          usageCount: 0,
          usages: [],
        };
        map.set(dataUrl, row);
      }
      row.usageCount++;
      row.usages.push(usageLabel);
    };

    for (const it of items) {
      const displayName = localizeItemName(it, lang);
      for (const [slotKey, art] of Object.entries(it.artworks ?? {})) {
        addRef(art.dataUrl, art.filename, art.width, art.height, `${displayName} · ${slotKey}`);
      }
      for (const [slotKey, ov] of Object.entries(it.materialOverrides ?? {})) {
        if (ov.bumpDataUrl) {
          addRef(ov.bumpDataUrl, ov.bumpFilename || 'bump-map.png', 512, 512, `${displayName} · ${slotKey} (${t('凹凸图', 'Bump')})`);
        }
      }
      for (const dec of it.decals ?? []) {
        addRef(dec.dataUrl, dec.filename, 512, 512, `${displayName} · ${t('贴花', 'Decal')}`);
      }
    }
    return Array.from(map.values());
  }, [items, lang]);

  const columns = useMemo(
    (): ColumnDef<typeof modalTableFeatures, ImageAssetRow, any>[] => [
      imgCol.display({
        id: 'thumb',
        header: t('预览', 'Preview'),
        cell: ({ row }) => (
          <img className="tbl-thumb" src={row.original.dataUrl} alt={row.original.filename} />
        ),
      }),
      imgCol.accessor('filename', {
        header: t('图片名称', 'Asset Name'),
        cell: (info) => (
          <div>
            <div className="tbl-primary">{info.getValue()}</div>
            <div className="tbl-sub">{info.row.original.usages.slice(0, 2).join(', ')}</div>
          </div>
        ),
      }),
      imgCol.accessor('pixels', {
        header: t('分辨率', 'Dimensions'),
        cell: ({ row }) => (
          <span className="tbl-mono">
            {row.original.width}×{row.original.height}
          </span>
        ),
      }),
      imgCol.accessor('usageCount', {
        header: t('引用数', 'Refs'),
        cell: (info) => (
          <span className="tbl-badge">
            {info.getValue()} {t('处', info.getValue() === 1 ? 'slot' : 'slots')}
          </span>
        ),
      }),
      imgCol.display({
        id: 'actions',
        header: t('操作', 'Actions'),
        cell: ({ row }) => (
          <div className="tbl-actions">
            <button
              type="button"
              className="dcc-mini-chip accent"
              onClick={() => {
                replaceTargetRef.current = row.original.dataUrl;
                replaceInputRef.current?.click();
              }}
            >
              <Upload size={11} />
              <span>{t('全局替换', 'Replace All')}</span>
            </button>
            <button
              type="button"
              className="dcc-mini-chip"
              onClick={() => {
                const a = document.createElement('a');
                a.href = row.original.dataUrl;
                a.download = row.original.filename;
                a.click();
              }}
            >
              <Download size={11} />
            </button>
          </div>
        ),
      }),
    ],
    [lang],
  );

  const table = useTable({
    features: modalTableFeatures,
    data,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
  });

  return (
    <div className="modal-stack">
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          const oldUrl = replaceTargetRef.current;
          if (!f || !oldUrl) return;
          const entry = await loadArtworkFile(f, '#ffffff');
          studioController.replaceImageGlobally(oldUrl, entry);
        }}
      />

      <div className="modal-toolbar">
        <div>
          <div className="modal-sec-title">
            {t(`场景图片资产管理器 (${data.length} 张)`, `Scene Image Asset Manager (${data.length} unique asset${data.length === 1 ? '' : 's'})`)}
          </div>
          <div className="modal-sec-sub">
            {t('查看全部已上传贴图、凹凸图与贴花，支持跨物体一键全局替换。', 'Inspect every uploaded artwork, bump map & decal — swap any texture across all objects in one click.')}
          </div>
        </div>
        <div className="dcc-search-box compact">
          <Search size={12} className="dcc-search-icon" />
          <input
            type="search"
            className="dcc-search-input"
            placeholder={t('筛选图片...', 'Filter assets...')}
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
          />
        </div>
      </div>

      {data.length === 0 ? (
        <DccEmptyState
          icon={<Images size={24} />}
          title={t('场景中暂无自定义图片资产', 'No Custom Image Assets in Scene')}
          subtitle={t('在右侧「材质」面板上传本地封面/凹凸贴图，或在「贴花」面板添加贴纸后即可在此统一管理。', 'Upload local artwork in the Right Materials tab, add a Bump Map, or attach a Sticker in Decals to manage them here.')}
        />
      ) : (
        <div className="dcc-table-wrap">
          <table className="dcc-table">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th key={header.id}>
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          className="tbl-sort-btn"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <ArrowUpDown size={11} />
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id}>
                  {row.getAllCells().map((cell) => (
                    <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// 2. Script Runner
// -----------------------------------------------------------------------------
function ScriptRunnerView() {
  const { t } = useBi();
  const code = useSelector(studioStore, (s) => s.scriptCode);
  const logs = useSelector(studioStore, (s) => s.scriptLogs);

  return (
    <div className="modal-stack">
      <div className="modal-toolbar">
        <div>
          <div className="modal-sec-title">{t('openMockup JavaScript 自动化脚本控制台', 'openMockup JavaScript Automation Console')}</div>
          <div className="modal-sec-sub">
            API: <code>studio.clear()</code>, <code>add(id, params, tr)</code>, <code>addLight(kind, p, tr)</code>,{' '}
            <code>circularRepeat()</code>, <code>snapshot()</code>, <code>queueRender()</code>
          </div>
        </div>
        <DccButton variant="primary" onClick={() => studioController.runScript(code)}>
          <Play size={13} />
          <span>{t('运行脚本', 'Run Script')}</span>
        </DccButton>
      </div>

      <div className="script-preset-row">
        {SCRIPT_PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            className="dcc-mini-chip"
            title={p.description}
            onClick={() => studioController.setScriptCode(p.code)}
          >
            {p.name}
          </button>
        ))}
      </div>

      <textarea
        className="script-textarea"
        spellCheck={false}
        value={code}
        onChange={(e) => studioController.setScriptCode(e.target.value)}
      />

      <pre className="script-console">{logs.join('\n')}</pre>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 3. Batch Render Job Queue (`@tanstack/react-table` v9)
// -----------------------------------------------------------------------------
const jobCol = createColumnHelper<typeof modalTableFeatures, RenderQueueJob>();

function RenderQueueTableView() {
  const { lang, t } = useBi();
  const jobs = useSelector(studioStore, (s) => s.renderJobs);
  const snapshots = useSelector(studioStore, (s) => s.snapshots);
  const queueRunning = useSelector(studioStore, (s) => s.queueRunning);
  const [globalFilter, setGlobalFilter] = useState('');

  const doneCount = jobs.filter((j) => j.status === 'done').length;

  const columns = useMemo(
    (): ColumnDef<typeof modalTableFeatures, RenderQueueJob, any>[] => [
      jobCol.display({
        id: 'preview',
        header: t('输出', 'Output'),
        cell: ({ row }) =>
          row.original.resultDataUrl ? (
            <img className="tbl-thumb" src={row.original.resultDataUrl} alt={row.original.name} />
          ) : (
            <div className="tbl-thumb placeholder">
              <Camera size={14} />
            </div>
          ),
      }),
      jobCol.accessor('name', {
        header: t('渲染任务', 'Render Job'),
        cell: ({ row }) => (
          <div>
            <div className="tbl-primary">{row.original.name}</div>
            <div className="tbl-sub">
              {row.original.width}×{row.original.height} · {row.original.backdrop}
            </div>
          </div>
        ),
      }),
      jobCol.accessor('samples', {
        header: 'SPP',
        cell: (info) => <span className="tbl-mono">{info.getValue()}</span>,
      }),
      jobCol.accessor('status', {
        header: t('状态', 'Status'),
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="job-status-cell">
              <span className={`job-pill job-pill-${j.status}`}>
                {j.status === 'rendering'
                  ? `${t('渲染中', 'Rendering')} ${j.progress}%`
                  : j.status === 'done'
                    ? t('已完成', 'DONE')
                    : j.status === 'error'
                      ? t('失败', 'ERROR')
                      : t('等待中', 'PENDING')}
              </span>
              {j.status === 'rendering' && (
                <div className="job-mini-bar">
                  <div style={{ width: `${j.progress}%` }} />
                </div>
              )}
            </div>
          );
        },
      }),
      jobCol.display({
        id: 'actions',
        header: t('操作', 'Actions'),
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="tbl-actions">
              {j.resultDataUrl && (
                <button
                  type="button"
                  className="dcc-mini-chip accent"
                  onClick={() => {
                    const a = document.createElement('a');
                    a.href = j.resultDataUrl!;
                    a.download = `${j.name.replace(/[^a-z0-9-_]/gi, '_')}.png`;
                    a.click();
                  }}
                >
                  <Download size={11} />
                  <span>PNG</span>
                </button>
              )}
              <button
                type="button"
                className="dcc-mini-chip del"
                disabled={queueRunning}
                onClick={() => studioController.deleteRenderJob(j.id)}
              >
                <Trash2 size={11} />
              </button>
            </div>
          );
        },
      }),
    ],
    [queueRunning, lang],
  );

  const table = useTable({
    features: modalTableFeatures,
    data: jobs,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
  });

  return (
    <div className="modal-stack">
      <div className="modal-toolbar">
        <div>
          <div className="modal-sec-title">
            {t(`批量渲染队列 (${jobs.length} 个任务)`, `Batch Render Queue (${jobs.length} job${jobs.length === 1 ? '' : 's'})`)}
          </div>
          <div className="modal-sec-sub">
            {t('将当前机位、全部视角快照或 360° 环拍加入队列，一键批量渲染并打包 ZIP。', 'Queue camera views, snapshots, or 360° turntables and batch-export HDR PNGs as a ZIP.')}
          </div>
        </div>
        <div className="dcc-search-box compact">
          <Search size={12} className="dcc-search-icon" />
          <input
            type="search"
            className="dcc-search-input"
            placeholder={t('筛选任务...', 'Filter jobs...')}
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
          />
        </div>
      </div>

      <div className="jobs-toolbar">
        <DccButton size="sm" disabled={queueRunning} onClick={() => studioController.queueCurrentView()}>
          <Plus size={12} />
          <span>{t('当前视角', 'Current View')}</span>
        </DccButton>
        <DccButton
          size="sm"
          disabled={queueRunning || snapshots.length === 0}
          onClick={() => studioController.queueAllSnapshots()}
        >
          <Camera size={12} />
          <span>{t(`全部快照 (${snapshots.length})`, `All Snapshots (${snapshots.length})`)}</span>
        </DccButton>
        <DccButton size="sm" disabled={queueRunning} onClick={() => studioController.queueTurntable8()}>
          <RotateCw size={12} />
          <span>{t('360° 八视角 (8)', '360° Turntable (8)')}</span>
        </DccButton>
        <DccButton
          variant="primary"
          size="sm"
          disabled={queueRunning || jobs.length === 0}
          onClick={() => void studioController.runRenderQueue()}
        >
          <Play size={12} />
          <span>{queueRunning ? t('正在渲染...', 'Rendering...') : t('开始队列渲染', 'Run Queue')}</span>
        </DccButton>
        <DccButton
          variant="accent"
          size="sm"
          disabled={queueRunning || doneCount === 0}
          onClick={() => void studioController.downloadAllDoneJobsZip()}
        >
          <Package size={12} />
          <span>ZIP ({doneCount})</span>
        </DccButton>
        <DccButton
          variant="danger"
          size="sm"
          disabled={queueRunning || jobs.length === 0}
          onClick={() => studioController.clearRenderJobs()}
        >
          <Trash2 size={12} />
        </DccButton>
      </div>

      {jobs.length === 0 ? (
        <DccEmptyState
          icon={<ListVideo size={24} />}
          title={t('渲染队列为空', 'Render Queue Is Empty')}
          subtitle={t('点击上方「当前视角」「全部快照」或「360° 八视角」即可组建批量渲染队列。', 'Click Current View, All Snapshots, or 360° Turntable (8) above to build a batch rendering queue.')}
        />
      ) : (
        <div className="dcc-table-wrap">
          <table className="dcc-table">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th key={header.id}>
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          className="tbl-sort-btn"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <ArrowUpDown size={11} />
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id}>
                  {row.getAllCells().map((cell) => (
                    <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// 4. MCP & Local HTTP Control Server View
// -----------------------------------------------------------------------------
const MCP_TOOL_SUMMARY: readonly [string, string, string][] = [
  ['get_scene_state', '获取当前 3D 场景状态（物体、参数、相机、光照）', 'Read current 3D scene state (objects, params, camera, lighting)'],
  ['list_models', '列出全部 49 款参数化样机与贴图槽位', 'List all 49 parametric mockup models and texture slots'],
  ['add_object / delete_object / clear_scene', '新增、替换、删除或清空 3D 样机', 'Add, swap, delete, or clear 3D mockup objects'],
  ['update_object_params / update_object_transform', '实时调整尺寸、四角卷曲、翻页姿态与 XYZ 变换', 'Update dimensions, curls, poses, and XYZ transforms live'],
  ['set_object_floor_shadow', '单物体独立开关地面投影（不影响物体间投影）', 'Toggle per-object floor shadow independently of inter-object shadows'],
  ['set_material_artwork / set_material_pbr / fit_to_images', '按本机路径加载贴图、覆盖 PBR 与自适应尺寸', 'Load local textures, override PBR finishes, and auto-fit dimensions'],
  ['set_lighting / set_camera', '控制透明/纯白/暗黑背景、HDRI、阴影与视角平移', 'Control backdrop, HDRI, floor shadows, and camera framing'],
  ['capture_viewport_png / render_photo_png / export_glb', '即时截屏、高清多采样出图与 GLB 导出到本地', 'Capture viewport PNG, high-res multi-sample photo, or export GLB'],
];

function McpControlModalView() {
  const { t } = useBi();
  const remoteConnected = useSelector(studioStore, (s) => s.remoteConnected);
  const remoteClientId = useSelector(studioStore, (s) => s.remoteClientId);
  const remoteBridgeUrl = useSelector(studioStore, (s) => s.remoteBridgeUrl);
  const remoteLogs = useSelector(studioStore, (s) => s.remoteLogs);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState<string>(() => remoteBridgeUrl || getDefaultBridgeUrl());

  const activeBridge = (remoteBridgeUrl || getDefaultBridgeUrl()).replace(/\/+$/, '');
  const mcpHttpUrl = `${activeBridge}/mcp`;
  const httpCmdUrl = `${activeBridge}/api/remote/command`;
  const sameOriginUrl = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:5173';
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const stdioConfig = JSON.stringify(
    {
      mcpServers: {
        openmockup: {
          command: 'node',
          args: ['mcp/openmockup-mcp.mjs'],
          cwd: '<path-to-book-demo>',
        },
      },
    },
    null,
    2,
  );

  const curlExample = `curl -X POST ${httpCmdUrl} \\\n  -H "Content-Type: application/json" \\\n  -d '{"tool":"add_object","args":{"modelId":"paper-sheet","replaceSelected":true,"params":{"curlBottomRight":0.75}}}'`;

  const copySnippet = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
  };

  const applyBridgeUrl = (nextUrl: string) => {
    setUrlInput(nextUrl);
    connectRemoteBridge(nextUrl, true);
  };

  return (
    <div className="modal-pane mcp-modal-pane">
      <div className="mcp-status-banner">
        <span className={`mcp-status-dot${remoteConnected ? ' on' : ''}`} />
        <div className="mcp-status-copy">
          <strong>
            {remoteConnected
              ? t(
                  `本地 MCP / HTTP 控制桥已在线 (${remoteClientId} · ${activeBridge})`,
                  `Local MCP & HTTP Control Bridge Online (${remoteClientId} · ${activeBridge})`,
                )
              : t(
                  `未连接到本地桥接 (${activeBridge})`,
                  `Disconnected from Local Bridge (${activeBridge})`,
                )}
          </strong>
          <span className="mcp-status-sub">
            {t(
              '支持 GitHub Pages 纯静态部署跨域直连本机 MCP（启动 openmockup-mcp.mjs 或 npm run bridge 后自动监听 127.0.0.1:17321），亦支持 URL 参数 ?bridge=http://127.0.0.1:17321。',
              'Works on static GitHub Pages via cross-origin localhost bridge (run openmockup-mcp.mjs or npm run bridge on 127.0.0.1:17321, or pass ?bridge=http://127.0.0.1:17321).',
            )}
          </span>
        </div>
      </div>

      <div className="mcp-bridge-bar">
        <span className="mcp-bridge-label">{t('本地桥接地址', 'Bridge URL')}</span>
        <input
          type="text"
          className="mcp-bridge-input"
          data-mcp-bridge-input="true"
          value={urlInput}
          placeholder={DEFAULT_LOCAL_BRIDGE_URL}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyBridgeUrl(urlInput);
          }}
        />
        <DccButton variant="primary" size="sm" onClick={() => applyBridgeUrl(urlInput)}>
          {remoteConnected ? t('重连', 'Reconnect') : t('连接', 'Connect')}
        </DccButton>
        {remoteConnected && (
          <DccButton variant="flat" size="sm" onClick={() => disconnectRemoteBridge()}>
            {t('断开', 'Disconnect')}
          </DccButton>
        )}
        <button
          type="button"
          className="dcc-mini-chip"
          title={t('GitHub Pages 静态站专用本机桥接端口', 'Default local bridge port for GitHub Pages')}
          onClick={() => applyBridgeUrl(DEFAULT_LOCAL_BRIDGE_URL)}
        >
          :17321
        </button>
        {isLocalHost && (
          <button
            type="button"
            className="dcc-mini-chip"
            title={t('使用当前本地同源服务', 'Use current local same-origin server')}
            onClick={() => applyBridgeUrl(sameOriginUrl)}
          >
            {t('同源', 'Same-Origin')}
          </button>
        )}
      </div>

      <div className="mcp-grid">
        <div className="mcp-card">
          <div className="mcp-card-head">
            <span>{t('1. MCP Streamable HTTP 端点', '1. MCP Streamable HTTP Endpoint')}</span>
            <button type="button" className="dcc-mini-chip" onClick={() => copySnippet('http', mcpHttpUrl)}>
              {copiedKey === 'http' ? <Check size={11} /> : <Copy size={11} />}
              <span>{copiedKey === 'http' ? t('已复制', 'Copied') : t('复制', 'Copy')}</span>
            </button>
          </div>
          <pre className="mcp-code">{mcpHttpUrl}</pre>

          <div className="mcp-card-head" style={{ marginTop: 8 }}>
            <span>{t('2. MCP stdio 配置 (Claude / Cursor / Antigravity)', '2. MCP stdio Config (Claude / Cursor / Antigravity)')}</span>
            <button type="button" className="dcc-mini-chip" onClick={() => copySnippet('stdio', stdioConfig)}>
              {copiedKey === 'stdio' ? <Check size={11} /> : <Copy size={11} />}
              <span>{copiedKey === 'stdio' ? t('已复制', 'Copied') : t('复制', 'Copy')}</span>
            </button>
          </div>
          <pre className="mcp-code">{stdioConfig}</pre>

          <div className="mcp-card-head" style={{ marginTop: 8 }}>
            <span>{t('3. 本地 HTTP REST 调用示例', '3. Direct Local HTTP REST Example')}</span>
            <button type="button" className="dcc-mini-chip" onClick={() => copySnippet('curl', curlExample)}>
              {copiedKey === 'curl' ? <Check size={11} /> : <Copy size={11} />}
              <span>{copiedKey === 'curl' ? t('已复制', 'Copied') : t('复制', 'Copy')}</span>
            </button>
          </div>
          <pre className="mcp-code">{curlExample}</pre>
        </div>

        <div className="mcp-card">
          <div className="mcp-card-head">
            <span>{t('已暴露的 18 个控制工具', '18 Exposed Control Tools')}</span>
          </div>
          <div className="mcp-tools-list">
            {MCP_TOOL_SUMMARY.map(([name, descZh, descEn]) => (
              <div key={name} className="mcp-tool-row">
                <code>{name}</code>
                <span>{t(descZh, descEn)}</span>
              </div>
            ))}
          </div>

          <div className="mcp-card-head" style={{ marginTop: 10 }}>
            <span>{t(`实时远程调用日志 (${remoteLogs.length})`, `Live Remote Command Log (${remoteLogs.length})`)}</span>
          </div>
          <div className="mcp-log-box">
            {remoteLogs.length === 0 ? (
              <div className="mcp-log-empty">
                {t('等待外部 MCP 客户端或本地脚本发来控制指令…', 'Waiting for external MCP client or local HTTP commands...')}
              </div>
            ) : (
              remoteLogs.map((log) => (
                <div key={log.id} className={`mcp-log-row${log.ok ? '' : ' err'}`}>
                  <span className="mcp-log-time">{log.at}</span>
                  <code>{log.tool}</code>
                  <span className="mcp-log-ms">{log.ok ? `${log.elapsedMs}ms` : log.error}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
