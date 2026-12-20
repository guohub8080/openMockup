/**
 * Slim 28px Pro DCC Status Bar.
 * Subscribes independently to `liveTransformStore` so 60fps 3D Gizmo dragging updates
 * XYZ/Rot telemetry without touching any other React subtree!
 */
import { useSelector } from '@tanstack/react-store';
import { Code2, Download, Images, ListVideo, Spline } from 'lucide-react';
import { localizeItemName, useBi } from '../studio/i18n';
import { studioController } from '../studio/studioController';
import {
  StudioModalTab,
  liveTransformStore,
  studioStore,
} from '../studio/studioStore';

export function StatusBar({
  onOpenModal,
}: {
  onOpenModal: (tab: StudioModalTab) => void;
}) {
  const { lang, t } = useBi();
  const statusToast = useSelector(studioStore, (s) => s.statusToast);
  const sceneItems = useSelector(studioStore, (s) => s.sceneItems);
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  const totalTriangles = useSelector(studioStore, (s) => s.totalTriangles);
  const selectedMetrics = useSelector(studioStore, (s) => s.selectedMetrics);
  const hasSvg = useSelector(studioStore, (s) => s.hasSvg);
  const hasBlueprint = useSelector(studioStore, (s) => s.hasBlueprint);
  const isBookBlueprint = useSelector(studioStore, (s) => s.isBookBlueprint);
  const bottomDockOpen = useSelector(studioStore, (s) => s.bottomDockOpen);
  const bottomTab = useSelector(studioStore, (s) => s.bottomTab);
  const jobsCount = useSelector(studioStore, (s) => s.renderJobs.length);

  const liveTr = useSelector(liveTransformStore, (s) => s.transform);

  const selectedItem = selectedUid ? sceneItems.find((i) => i.uid === selectedUid) ?? null : null;

  return (
    <footer className="statusbar">
      <div className="sb-left" id="sb-telemetry">
        {statusToast ? (
          <span className={`sb-toast sb-toast-${statusToast.kind}`}>{statusToast.text}</span>
        ) : selectedItem && liveTr ? (
          <>
            <strong className="sb-obj-name">{localizeItemName(selectedItem, lang)}</strong>
            <span className="sb-dot">·</span>
            <span>
              {totalTriangles.toLocaleString()} {t('三角面', 'tris')}
            </span>
            <span className="sb-dot">·</span>
            <span>
              {t('位置', 'Pos')} ({liveTr.x.toFixed(1)}, {liveTr.y.toFixed(1)}, {liveTr.z.toFixed(1)})
            </span>
            <span className="sb-dot">·</span>
            <span>
              {t('旋转', 'Rot')} ({liveTr.rx.toFixed(0)}°, {liveTr.ry.toFixed(0)}°, {liveTr.rz.toFixed(0)}°)
            </span>
            {selectedMetrics.slice(0, 2).map((m) => (
              <span key={m.label} className="sb-metric">
                <span className="sb-dot">·</span>
                {m.label}: {m.value}
              </span>
            ))}
          </>
        ) : (
          <span className="sb-muted">
            {sceneItems.length === 0
              ? t(
                  '空白舞台 · 从左侧形状库或顶部「开始」功能区添加模型，或拖入 .glb/.obj/.stl/.fbx',
                  'Empty Stage · Add from Shapes / Home Ribbon, or drop .glb/.obj/.stl/.fbx onto stage',
                )
              : t(
                  `场景 (${sceneItems.length} 个节点) · 点击任意物体查看属性`,
                  `Scene (${sceneItems.length} nodes) · Click any object to inspect`,
                )}
          </span>
        )}
      </div>

      <div className="sb-right">
        <button
          type="button"
          className="sb-btn"
          title={t('场景图片资产管理器', 'Scene Image Asset Manager')}
          onClick={() => onOpenModal('images')}
        >
          <Images size={12} />
          <span>{t('图片资产', 'Images')}</span>
        </button>
        <button
          type="button"
          id="sb-script-btn"
          className="sb-btn"
          title={t('JavaScript 脚本自动化控制台', 'Script Runner (openMockup JS Automation)')}
          onClick={() => onOpenModal('script')}
        >
          <Code2 size={12} />
          <span>{t('脚本', 'Script')}</span>
        </button>
        <button
          type="button"
          id="sb-queue-btn"
          className="sb-btn"
          title={t('批量渲染队列', 'Batch Render Job Queue')}
          onClick={() => onOpenModal('jobs')}
        >
          <ListVideo size={12} />
          <span>
            {t('渲染队列', 'Queue')}
            {jobsCount > 0 ? ` (${jobsCount})` : ''}
          </span>
        </button>
        {hasSvg && (
          <button
            type="button"
            id="sb-svg-btn"
            className="sb-btn sb-btn-warm"
            onClick={() => studioController.exportSvg()}
          >
            <Download size={12} />
            <span>{t('导出 SVG', 'Export SVG')}</span>
          </button>
        )}
        <button
          type="button"
          id="sb-dock-btn"
          className={`sb-btn${bottomDockOpen && bottomTab === 'blueprint' && hasBlueprint ? ' active' : ''}`}
          disabled={!hasBlueprint}
          title={t('切换 2D 蓝图 / 书籍贝塞尔曲线编辑器 (B)', 'Toggle 2D Blueprint / Book Bezier Curve Editor (B)')}
          onClick={() =>
            studioController.setBottomDockOpen(!(bottomDockOpen && bottomTab === 'blueprint'), 'blueprint')
          }
        >
          <Spline size={12} />
          <span>{isBookBlueprint ? t('2D 曲线编辑器', '2D Curve Editor') : t('2D 刀版蓝图', '2D Blueprint')}</span>
        </button>
      </div>
    </footer>
  );
}
